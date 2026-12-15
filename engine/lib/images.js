// The image client: one still from flux-3-image-klein, through the same OpenRouter key as the text calls. Every try, good
// or failed, is a row in image_calls with what it may have cost, and the rows count as media under the brand cap
// (lib/spend.js). paint() checks no cap: the caller asks spend.guard('media', usd) first.
// The real painter uses OpenRouter's Image API (POST /api/v1/images, openrouter.ai/docs/guides/overview/multimodal/
// image-generation): {model, prompt, aspect_ratio, resolution, seed} gives {data: [{b64_json, media_type}], usage: {cost}}.
// The painter is replaceable (setProvider's pattern in lib/character-swap.js): the tests pay nothing.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { brandFile } from './brand-files.js';
import { db, one, run } from './db.js';
import { B } from './brand-context.js';
import * as spend from './spend.js';
import * as router from './router.js';
import { logoAllowed, promptRules } from './rules.js';

db.exec(`CREATE TABLE IF NOT EXISTS image_calls (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), production_id INTEGER,
  purpose TEXT CHECK (purpose IN ('draft', 'final')), model TEXT, seed INTEGER, usd REAL NOT NULL, ok INTEGER, error TEXT, ms INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
db.exec('CREATE INDEX IF NOT EXISTS image_calls_brand_created ON image_calls (brand_id, created_at)');

// The model (ENGINE_IMAGE_MODEL, else Flux 3 Klein) and the estimate for a cap check and for a try whose outcome is
// unknown (ENGINE_IMAGE_USD, else 0.02; flux-3-image-klein lists $0.011 at 1.5K), through the router (lib/router.js).
export const MODEL = router.route('image.carousel').model;
export const IMAGE_USD = router.route('image.carousel').usd;
const URL = 'https://openrouter.ai/api/v1/images';
const TRIES = 3;

export class ImageError extends Error {
  // charged false: the call was refused before any picture was made, so it cost nothing.
  constructor(message, { charged = true, retry = true } = {}) { super(message); this.charged = charged; this.retry = retry; }
}

// The picture's size for a frame, both sides a multiple of 16: the long side is fixed, the short one follows the ratio.
const LONG = { '3:4': 1440, '9:16': 1920 };
export function sizeFor(frame) {
  const [w, h] = String(frame).split(':').map(Number);
  if (!(w > 0 && h > 0)) throw new ImageError(`Not a frame: ${frame}`, { charged: false, retry: false });
  const height = LONG[frame] ?? 1440;
  return [Math.round(height * w / h / 16) * 16, height];
}

// What every picture prompt ends with: the band for the words, and no text drawn. Adapted from Reel Mill's config/prompts.json.
export const IMAGE_SUFFIX = 'Leave calm empty space in the upper third for words. No text, no letters, no numbers, no words, no logos, no watermarks, no signs.';
export const NO_PEOPLE = 'No people, no faces, no hands, no characters.';
// ctx (the brand's kit): its logo switch decides whether "no logos" ends the prompt, and its own rules for pictures follow (lib/rules.js).
// Without ctx nothing of the brand is read.
export const imagePrompt = (text, { people = false, ctx = null } = {}) => [String(text).trim(),
  ctx && logoAllowed(ctx) ? IMAGE_SUFFIX.replace(' no logos,', '') : IMAGE_SUFFIX, people ? '' : NO_PEOPLE, ctx ? promptRules(ctx, 'image') : ''].filter(Boolean).join(' ');

// A month's image calls, for the caps: a good call counts as made, a failed one as what it may have been charged. With no
// arguments, this month for the machine; with a month key and a brand, that brand's (as lib/pictures.js).
spend.countAlso((key, brandId) => {
  const [when, at] = spend.inMonth('created_at', key);
  return one(`SELECT COALESCE(SUM(CASE WHEN ok = 1 THEN usd ELSE 0 END), 0) AS made,
    COALESCE(SUM(CASE WHEN ok = 0 THEN usd ELSE 0 END), 0) AS charged
  FROM image_calls WHERE ${when} AND (? IS NULL OR brand_id = ?) /* every brand */`, ...at, ...spend.brandSql(brandId));
});

// ---------------------------------------------------------------- the painters
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
// The aspect ratio closest to a size, from the ones the model lists.
const RATIOS = ['3:4', '9:16', '1:1', '4:5', '2:3', '1:2'];
const ratioOf = (w, h) => RATIOS.reduce((a, r) => { const [x, y] = r.split(':'); return Math.abs(x / y - w / h) < Math.abs(a.split(':')[0] / a.split(':')[1] - w / h) ? r : a; });

// The real one: OpenRouter's Image API. 4xx means nothing was made (not charged, no retry except 408 and 429).
async function openrouter({ model, prompt, seed, width, height }) {
  const key = config.openrouter.apiKey;
  if (!key) throw new ImageError('No OpenRouter key on this machine.', { charged: false, retry: false });
  const body = { model, prompt, aspect_ratio: ratioOf(width, height), resolution: '1.5K', output_format: 'png' };
  if (Number.isInteger(seed)) body.seed = seed;
  let res;
  try {
    res = await fetch(URL, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
  } catch (e) { throw new ImageError(`OpenRouter did not answer: ${e.message}`); }
  const j = await res.json().catch(() => null);
  if (!res.ok) {
    const never = res.status >= 400 && res.status < 500 && ![408, 429].includes(res.status);
    throw new ImageError(`OpenRouter ${res.status}: ${j?.error?.message || res.statusText}`, { charged: !never, retry: !never });
  }
  const img = j?.data?.[0];
  if (!img?.b64_json) throw new ImageError('OpenRouter answered with no picture.');
  const cost = Number(j.usage?.cost);
  return { bytes: Buffer.from(img.b64_json, 'base64'), mediaType: img.media_type || 'image/png', usd: Number.isFinite(cost) ? cost : IMAGE_USD };
}
let painter = null;
export const setPainter = fn => { painter = fn || null; };

// ---------------------------------------------------------------- paint
const wait = ms => new Promise(r => setTimeout(r, ms));
const backoff = n => Number(process.env.ENGINE_IMAGE_RETRY_MS ?? 2000) * 3 ** (n - 1);

// Makes one picture into the uploads folder: { file, usd }, file being its name there. Every try is a row. Throws ImageError
// after the third failed try.
export async function paint({ prompt, seed = null, frame, productionId = null, purpose }) {
  const brand = B();
  const [width, height] = sizeFor(frame);
  const paintOnce = painter || openrouter;
  if (!painter && !config.openrouter.apiKey) throw new ImageError('No OpenRouter key on this machine.');
  let last;
  for (let n = 1; n <= TRIES; n++) {
    const t0 = Date.now();
    const row = (usd, ok, error = null) => run(`INSERT INTO image_calls (brand_id, production_id, purpose, model, seed, usd, ok, error, ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, brand, productionId, purpose, MODEL, seed, usd, ok, error, Date.now() - t0);
    try {
      const out = await paintOnce({ model: MODEL, prompt, seed, width, height, frame });
      const ext = EXT[out.mediaType];
      if (!out?.bytes?.length || !ext) throw new ImageError(`The painter gave no usable picture (${out?.mediaType}).`);
      const file = `ai-${crypto.randomBytes(8).toString('hex')}.${ext}`;
      fs.writeFileSync(brandFile('uploads', file, brand), out.bytes);
      const usd = Number.isFinite(out.usd) ? out.usd : IMAGE_USD;
      row(usd, 1);
      return { file, usd };
    } catch (e) {
      last = e;
      row(e.charged === false ? 0 : IMAGE_USD, 0, String(e.message).slice(0, 500));
      if (e.retry === false || n === TRIES) break;
      await wait(backoff(n));
    }
  }
  throw last instanceof ImageError ? last : new ImageError(last?.message || 'The picture was not made.');
}
