// studio: the finals of a photo carousel. After the cover is picked, every slide with no picture is painted in the cover's
// style, looked at by the vision check, and repainted up to FINAL_ATTEMPTS times when it breaks a picture rule or shows the
// wrong thing. A final that still fails is kept and flagged "Check before posting": rules flag, they never forbid.
// A real photo (file, not ai) is never touched. One run at a time per carousel, on the machine's queue as lib/cover-drafts.js.
import fs from 'node:fs';
import path from 'node:path';
import { brandFile, brandFileForRead } from './brand-files.js';
import { one } from './db.js';
import { B, withBrand } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as spend from './spend.js';
import * as production from './production.js';
import * as carousel from './carousel.js';
import { paint, imagePrompt, sizeFor, IMAGE_USD } from './images.js';
import { inspectImage } from './prompts/carousel-ai.js';
import { checkImage, checkText, flagLine } from './hard-rules.js';
import { INSPECT_USD, MEDIA } from './cover-drafts.js';
import { record } from './ledger.js';
import { aiPeopleAllowed } from './rules.js';

export const FINAL_ATTEMPTS = 3;

// The slides to paint: those with no picture.
const toPaint = p => carousel.slidesOf(p).filter(s => !s.file).length;

// The worst case: every slide to paint takes every attempt, each attempt painted and inspected.
export const estimate = p => Math.round(toPaint(p) * FINAL_ATTEMPTS * (IMAGE_USD + INSPECT_USD) * 1e4) / 1e4;

// Called when a final is painted again: {productionId, slide, attempt, failed: string[], usd}. It goes to the ledger as the
// checker's repaint; slide is 0-based, attempt is the one that failed.
const toLedger = ({ productionId, slide, attempt, failed, usd }) => record({ vetto: true }, { kind: 'change', action: 'repaint',
  subject: { type: 'carousel', id: productionId }, dedupeKey: `finals:${productionId}:${slide}:${attempt}`,
  payload: { target: slide, mode: 'checker', instruction: failed.join(','), usd } });
let onRepaint = toLedger;
export const setOnRepaint = fn => { onRepaint = fn || toLedger; };

// The runs in progress, as brand:production keys. In memory: a restart ends a run, and the person may start it again.
const active = new Set();
let chain = Promise.resolve();
const keyOf = id => `${B()}:${Number(id)}`;
export const running = id => active.has(keyOf(id));

// Starts the finals in the background. Refuses before any money is spent.
export function start(productionId, { userId = null } = {}) {
  const p = production.get(productionId);
  if (p?.kind !== 'carousel') throw new Error('This carousel does not exist.');
  if (!p.cover_draft_id) throw new Error('Pick a cover first.');
  if (active.has(keyOf(p.id))) throw new Error('Finals are being painted.');
  spend.guard('media', estimate(p));
  active.add(keyOf(p.id));
  const brand = B();
  const job = chain.then(() => withBrand(brand, () => paintFinals(p.id))).catch(e => console.error('[finals]', e.message))
    .finally(() => active.delete(`${brand}:${p.id}`));
  chain = job;
  return { done: job };
}

const failedOf = c => [...c.results.filter(r => !r.passed).map(r => r.rule), ...(c.matches ? [] : ['matches_slide'])];

// Paints and checks every empty slide; slide 1 holds the picked cover and is only checked, once. Returns how many slides
// were painted and the 0-based slides whose picture still fails.
export async function paintFinals(productionId) {
  const p = production.get(productionId);
  if (p?.kind !== 'carousel') throw new Error('This carousel does not exist.');
  const draft = p.cover_draft_id && one('SELECT * FROM cover_drafts WHERE id = ? AND production_id = ? AND brand_id = ?', p.cover_draft_id, p.id, B());
  if (!draft) throw new Error('Pick a cover first.');
  const ctx = brandCtx();
  const frame = p.frame === '9:16' ? '9:16' : '3:4';
  const [w, h] = sizeFor(frame);
  const people = aiPeopleAllowed(ctx);
  const look = async (file, s, background) => {
    const data = fs.readFileSync(brandFileForRead('uploads', path.basename(file))).toString('base64');
    const seen = await inspectImage({ image: { data, media_type: MEDIA[path.extname(file)] || 'image/png' }, slideText: s.text, background, ctx });
    return checkImage(seen.facts, { ctx });
  };
  let painted = 0;
  const flagged = [];
  const slides = carousel.slidesOf(p);
  // The keys are taken before the first await: a slide moved or changed meanwhile is found again by its key, never by its place.
  const keys = slides.map((_, n) => carousel.slideKey(p.id, n));
  const current = key => carousel.slidesOf(production.get(p.id)).find(x => x.key === key);
  for (const [n, s0] of slides.entries()) {
    const key = keys[n];
    if (s0.file) {
      // The cover: it passed the draft check, so one look and no repaint.
      if (n !== 0 || !s0.ai) continue;
      let check;
      try { const c = await look(s0.file, s0, draft.prompt); check = { passed: c.passed, matches: c.matches, results: c.results, attempts: 1, file: s0.file }; } catch (e) {
        check = { passed: false, matches: false, results: [], attempts: 1, file: s0.file, error: String(e.message).slice(0, 300) };
      }
      if (current(key)?.file !== s0.file) continue; // the person changed the cover meanwhile
      carousel.setCheck(p.id, key, check);
      if (!check.passed) flagged.push(n);
      continue;
    }
    const background = `${s0.bg || `A background that fits: ${s0.text}`}. Same visual style as: ${draft.prompt}`;
    let file = null;
    let check = null;
    let attempts = 0;
    let error = null;
    for (let attempt = 0; attempt < FINAL_ATTEMPTS; attempt++) {
      attempts = attempt + 1;
      let usd = IMAGE_USD;
      let c = null;
      try {
        const made = await paint({ prompt: imagePrompt(background, { people, ctx }), seed: (draft.seed + n + attempt * 7919) % 2147483647, frame, productionId: p.id, purpose: 'final' });
        // A picture painted again replaces the last one; the first is not kept on disk.
        if (file) fs.rmSync(brandFile('uploads', path.basename(file)), { force: true });
        file = made.file; usd = made.usd;
        c = await look(file, s0, background);
        error = null;
      } catch (e) { error = String(e.message).slice(0, 300); }
      if (c) check = { passed: c.passed, matches: c.matches, results: c.results };
      if (c && !c.repaint) break;
      if (attempt < FINAL_ATTEMPTS - 1) {
        onRepaint({ productionId: p.id, slide: n, attempt: attempts, failed: c ? failedOf(c) : ['error'], usd });
      }
    }
    // The slide may be gone, or hold a picture the person added meanwhile: that one is never replaced, and ours is dropped.
    const now = current(key);
    if (!now || now.file) { if (file) fs.rmSync(brandFile('uploads', path.basename(file)), { force: true }); continue; }
    if (file) { carousel.setGenerated(p.id, key, { file, w, h }); painted++; }
    // No usable answer on the last attempt (a throw): the slide is flagged with the error.
    if (!check || error) check = { passed: false, matches: false, results: check?.results || [] };
    check = { ...check, attempts, file, ...(error ? { error } : {}) };
    carousel.setCheck(p.id, key, check);
    if (!check.passed) flagged.push(n);
  }
  return { painted, flagged };
}

// 'Check before posting: slide 3 (text in the picture)' or null. The words are checked too, and a failed picture counts
// whatever its reason. The publishing port and the Hub read it.
export function flagOf(p, ctx = brandCtx()) {
  const slides = carousel.slidesOf(p);
  const fails = [];
  slides.forEach((s, slide) => {
    // A check belongs to the picture it was made on: a picture put there since has not failed.
    if (s.check?.passed !== false || (s.check.file ?? null) !== (s.file ?? null)) return;
    const bad = (s.check.results || []).filter(r => !r.passed);
    if (!bad.length) fails.push({ slide, rule: 'the picture could not be checked' });
    for (const r of bad) fails.push({ slide, rule: r.rule });
  });
  return flagLine([...fails, ...checkText(slides, ctx)]);
}
