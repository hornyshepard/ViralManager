// AI pictures: one still made by Nano Banana Pro, for a static's picture slot (lib/statics.js) or a carousel slide
// (lib/carousel.js), so the team can make statics and slides without a shoot. It goes the way the generated videos'
// first frames go (lib/hypit-source.js): a small Hypit Source, built by Hypit, which sends it to the brand's Cloudflare
// Provider (production/hypit/packages/provider-cloudflare). The engine never calls Cloudflare: Hypit holds the token.
// - The prompt is written here with the realism notes (creative/4-create/create-shot-realism.md): a phone photo, one
//   natural light, real food at true size, people as original adults never shown as customers, no text at all, and a calm
//   band where the words go, so they read. The words are typeset afterwards, as always.
// - Its inputs: what the slot or slide is for, the words that go on it (the band they need), the branding level the
//   team picks, whether the piece is a campaign ad, the team's short description, and at most one reference: one of the
//   piece's own pictures or a frame of a finished piece. The mascot's sheet only when a person ticks the mascot for this picture.
// - The brand's colours start in the picture only for a branded piece or a campaign ad (BRAND_LOOK below); a human or light
//   picture keeps the place's own colours.
// - "Change this picture" is Nano Banana Pro's edit: the current picture goes in as the first reference, with a short
//   instruction, instead of a new picture. It costs the same.
// Every picture is paid (production.RATES.image, about $0.14 at 2K): the approver approves each one (or one batch) with its
// cost on the button, it counts toward the monthly cap (lib/spend.js), and it runs in the background, one at a time.
// The result fills the slot or slide, marked AI for good. Generating again replaces it and pays again.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { brandFile, brandFileForRead } from './brand-files.js';
import { db, one, all, run } from './db.js';
import { B } from './brand-context.js';
import { bin } from './videopack.js';
import * as production from './production.js';
import * as spend from './spend.js';
import './images.js';   // image_calls: made with the pictures, counted with them
import * as statics from './statics.js';
import * as carousel from './carousel.js';
import * as ledger from './ledger.js';
import { brandingOf, wantsBrandLook } from './claude.js';
import { colour, lookOf as kitLook } from './brandbook.js';
import { brandCtx } from './brand-kit-store.js';
import { KitError } from './brand-kit.js';
import { FILLER, POLISH, mascotOf } from './shots.js';

// One row per picture approved: what it was for, its prompt, its Hypit build, and what it cost at published rates.
// 'queued' waits for its turn in a batch; 'running' is with Hypit; 'done' filled its slot; 'error' did not.
db.exec(`CREATE TABLE IF NOT EXISTS picture_jobs (
  id INTEGER PRIMARY KEY, production_id INTEGER NOT NULL, target TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'new',
  note TEXT, prompt TEXT, run_file TEXT, status TEXT NOT NULL DEFAULT 'queued', stage TEXT, error TEXT, build_id TEXT,
  usd REAL NOT NULL, file TEXT, approved_by INTEGER, approved_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
)`);
const log = (...a) => console.log('[pictures]', ...a);

export const MODEL = 'Nano Banana Pro';
export const OUTPUT = 'picture.image';
export const rate = () => production.RATES.image;
const usd = x => `$${(Math.round(x * 100) / 100).toFixed(2)}`;
export const COST = `${MODEL}, about ${usd(production.RATES.image)}`;
// The cost of a batch, said before the click: "8 slides × $0.14 = $1.12".
export function batch(n) {
  const total = Math.round(n * rate() * 100) / 100;
  return { count: n, usd: total, text: `${n} slide${n === 1 ? '' : 's'} × ${usd(rate())} = ${usd(total)}` };
}

// A month's pictures, for the caps: approved and not failed counts in full; failed after Hypit started its build may
// have been charged; failed before it, nothing was sent. With no arguments, this month for the machine (one Cloudflare
// account pays); with a month key and a brand, that brand's (lib/spend.js brandMonth).
spend.countAlso((key, brandId) => {
  const [when, at] = spend.inMonth('approved_at', key);
  return one(`SELECT
    COALESCE(SUM(CASE WHEN status IN ('queued', 'running', 'done') THEN usd ELSE 0 END), 0) AS made,
    COALESCE(SUM(CASE WHEN status = 'error' AND build_id IS NOT NULL THEN usd ELSE 0 END), 0) AS charged
  FROM picture_jobs WHERE ${when} AND (? IS NULL OR brand_id = ?) /* every brand */`, ...at, ...spend.brandSql(brandId));
});

// Jobs live in memory, so a picture still waiting or running when the app stopped is marked here, at start.
// Hypit may still finish a build that started; its picture is not picked up, so generating again pays again. Every brand.
run(`UPDATE picture_jobs SET status = 'error', stage = NULL, error = 'Interrupted by a restart.' || CASE WHEN build_id IS NULL
  THEN ' Nothing was sent to Cloudflare.' ELSE ' Hypit build ' || build_id || ' may have been charged.' END WHERE status IN ('queued', 'running') /* every brand */`);

// ---------------------------------------------------------------- readiness
// What the machine needs, so the button can say why it is off: Hypit, its Runtime Profile and the Cloudflare key.
// The mascot also needs its reference sheet.
export function readiness() {
  const r = production.readiness();
  const missing = [!r.hypit && 'the Hypit CLI (npm install --global @hypit/hypit)', !r.profile && 'production/hypit/hypit.runtime.json',
    !r.cloudflare && 'CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in engine/.env'].filter(Boolean);
  return { ok: !missing.length, sheet: r.sheet, missing, reason: missing.length ? `Not set up on this machine yet: ${missing.join(', ')}.` : null };
}

// ---------------------------------------------------------------- the prompt
// Plain sentences only, as for the first frames: a "Label: value" line or a quoted line can come back drawn as text.
const plain = s => String(s ?? '').replace(/["“”«»]/g, '').replace(/\s+/g, ' ').trim().replace(/:\s+/g, ', ').replace(/[.;,!?]+$/, '');
const sentence = s => { const t = plain(s); return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : ''; };
const lower = s => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const NOTE_MAX = 200;

const PHOTO = 'A photo taken on a phone, real rather than glossy: slightly uneven exposure, faint grain and deep focus, the background sharp.';
const LIGHT = 'The only light is natural, from one window or one lamp, with no fill light and a visible falloff.';
const FOOD = 'Any food is real food at true size next to a hand, a fork or a glass, natural, not over-styled, with visible moisture, steam, caramelised edges or crumbs where they fit.';
const PEOPLE = 'Any person is an original adult, not a celebrity, ordinary-looking, with real skin texture, not model-like or retouched, in everyday clothes, seen as they are, never posed as a customer or a reviewer.';
const BLANK = 'Any packaging, cup or bag is blank, with no label, no text and no markings.';
export const NO_TEXT = 'No text anywhere: no words, no letters, no numbers, no logos, no readable labels, no signs, no phone screens, no watermark.';
const NOT_AD = 'Not studio, not commercial.';
// How branded the picture looks. The 90/10 starting point (the team, 7 Oct 2026): most pieces look made by a person, so a
// human or light picture is an everyday phone photo in the colours the place really has, with nothing of the brand in it.
// The brand's colours come from the brand book only for a branded piece or a campaign ad (claude.wantsBrandLook, as for
// the shot list's words), as a starting point: a light campaign ad starts from one quiet touch of pink, a branded piece
// from the whole palette. The team picks the level per picture. The name and the face are not drawn: they are typeset
// afterwards, when a person ticks them.
// Only the level asked for is read (getters), so a palette without one role fails only the level that needs it. The
// colours are said in the kit's own words (look.colours[].look); a brand without a palette keeps the native look.
const said = (role, ctx) => {
  const hex = colour(role, ctx);
  const all = kitLook(ctx).colours;
  const c = all.find(x => x.name === role) || all.find(x => x.role === role);
  return `${c.look || c.name} (${hex})`;
};
const NATIVE = 'Nothing in it points to a brand: an everyday moment as it is, in the colours the place really has.';
const noPalette = ctx => !(ctx?.look?.colours || []).length;
export const BRAND_LOOK = (ctx = brandCtx()) => ({
  native: NATIVE,
  get light() { return noPalette(ctx) ? NATIVE : `At most one quiet touch of ${ctx.core.name}'s ${said('impulse', ctx)} in one prop, such as a napkin or a cup, or none.`; },
  get branded() { return noPalette(ctx) ? NATIVE : `${ctx.core.name}'s colours are clearly in the picture: a ${said('ground', ctx)} and a ${said('structure', ctx)}, with ${said('impulse', ctx)} in one or two props, such as a cup, a napkin or a bag. Still no logo and no name.`; },
});
// Which of the looks above a picture starts from: its branding level, and whether the piece is a campaign ad.
export function lookOf(branding, { campaign = false } = {}) {
  const level = brandingOf(branding);
  if (!wantsBrandLook(level, { campaign })) return 'native';
  return level === 'branded' ? 'branded' : 'light';
}
// A campaign ad: a video made for an ad set (lib/ad-video.js), or a static made from an ad suggestion (lib/statics.js).
export const isCampaign = p => (p?.ad_set_id !== null && p?.ad_set_id !== undefined) || (p?.kind === 'static' && Boolean(statics.designOf(p).ad));
// What each attached image is for, by its number in the order it is attached. The mascot's sheet is described by the
// brand's kit (identity.mascot.sheet_role).
const ROLES = {
  current: n => `Attached image ${n} is the picture to change.`,
  upload: n => `Attached image ${n} is one of the team's own pictures. Keep its place, light and palette, and the same people, clothes and food.`,
  frame: (n, ctx) => `Attached image ${n} is a frame of a finished ${ctx.core.name} video. Keep its place, light and palette, and the same people, clothes and food.`,
  sheet: (n, ctx, m) => m.sheet_role.replace(/\{n\}/g, n),
};
const SHAPE = { '9:16': 'Vertical 9:16', '3:4': 'Vertical 3:4', '4:5': 'Vertical 4:5', '1:1': 'Square 1:1' };

// The band the words need, as plain sentences: none, or where they sit and how much room they take. The words themselves
// are said only as what they are about, never quoted, and the picture is told to draw none of them.
export function roomFor(words, where, extra = '') {
  const n = String(words || '').split(/\s+/).filter(Boolean).length;
  if (!n) return ['No words go on it: the picture may use the whole frame.', extra].filter(Boolean).join(' ');
  const about = String(words).split(/\n+/).map(plain).filter(Boolean).join(', ');
  return [`The picture goes with words about ${lower(about)}.`,
    `About ${n} word${n === 1 ? '' : 's'} are typeset on it afterwards, ${where}: keep that part calm and plain, a wall, a table top or a soft shadow, with nothing important in it.`, extra].filter(Boolean).join(' ');
}

// The whole prompt. `refs` are the attached images' roles in order; `change` makes it an edit of the first one;
// `campaign` says the piece is a campaign ad, which starts from the brand's colours unless the team made it human.
// `blob` ticks the brand's mascot; a brand without one has none to draw.
export function promptFor({ purpose = '', note = '', room = '', branding = null, campaign = false, refs = [], blob = false, change = '', aspect = '4:5', ctx = brandCtx() } = {}) {
  const edit = Boolean(String(change || '').trim());
  const m = blob || refs.includes('sheet') ? mascotOf(ctx) : null;
  if ((blob || refs.includes('sheet')) && !m) throw new KitError(`brand ${ctx.core.slug} (${ctx.core.id}): kit:identity: mascot.name missing`);
  return [
    `${SHAPE[aspect] || SHAPE['4:5']}. ${PHOTO}`,
    sentence(purpose),
    ...refs.map((r, k) => ROLES[r](k + 1, ctx, m)),
    edit ? `Change only this: ${lower(plain(change))}. Keep everything else as it is: the place, the light, the people, the food and the framing.`
      : note ? `It shows this: ${lower(plain(note))}.` : 'It shows an everyday moment with food, at home, at work or out with friends.',
    blob ? m.draw : '',
    room,
    LIGHT, FOOD, PEOPLE, BRAND_LOOK(ctx)[lookOf(branding, { campaign })], BLANK, NO_TEXT, NOT_AD,
  ].filter(Boolean).join('\n');
}

// Words in the team's description that pull the picture toward an advert (lib/shots.js): warnings, never a block.
export function notes(text) {
  const t = String(text || '');
  const found = list => list.filter(w => new RegExp(`(^|[^\\p{L}\\p{N}])${w}($|[^\\p{L}\\p{N}])`, 'iu').test(t));
  return [...found(FILLER).map(w => `"${w}" says nothing visible; name what is seen`), ...found(POLISH).map(w => `"${w}" pulls the picture toward an advert`)];
}

// ---------------------------------------------------------------- the Hypit Source
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// One Nano Banana Pro image at 2K, with its references (the files copied into the project's assets, `src` relative to the
// Source). Cloudflare returns JPEG only and takes at most 3 references (the Provider's support check).
export function pictureSource({ prompt, aspect = '4:5', refs = [], title = '' }) {
  const assets = refs.map((r, i) => `  <asset:Image id="ref-${i + 1}" src="${esc(r.src)}"/>`);
  const svml = `<?svml using="@hypit/markup@1"?>

<svml>
  <import as="text" from="@hypit/text@1"/>
  <import as="asset" from="@hypit/media@1"/>
  <import as="nano" from="@hypit/nano-banana@1"/>
  <!-- ${esc(title || `${brandCtx().core.name} picture`)}: one ${aspect} picture with ${refs.length || 'no'} reference${refs.length === 1 ? '' : 's'}. Written by the engine. -->
${assets.length ? `${assets.join('\n')}\n` : ''}  <text:Value id="picture-prompt">${esc(prompt)}</text:Value>
  <nano:ProImage id="picture" prompt={picture-prompt} aspect-ratio="${aspect}" resolution="2K" output-format="jpg"${refs.length
    ? `>\n${refs.map((_, i) => `    <nano:Reference image={ref-${i + 1}}/>`).join('\n')}\n  </nano:ProImage>` : '/>'}
</svml>
`;
  const runFile = `<?svml using="@hypit/run-markup@1"?>

<svrun version="1">
  <author source="../authors/main.svml"/>
  <target output="${OUTPUT}"/>
</svrun>
`;
  return { svml, run: runFile };
}

// ---------------------------------------------------------------- what a picture is for
// A static: the photo goes under the headline, at the bottom of the safe zone over a dark fade, in every size picked
// (lib/statics.js SIZES, the picture cropped to each); the second photo is the "after" half of Before and after. The app
// screenshot is never made: it must be the real app, so it is uploaded.
export const STATIC_SLOTS = { main: 'the photo of a static ad, under its headline', second: 'the "after" photo of a before-and-after static ad' };
export const canStatic = slot => Object.hasOwn(STATIC_SLOTS, slot);
function staticSpec(p, slot) {
  const d = statics.designOf(p);
  const sizes = d.sizes.length ? d.sizes : Object.keys(statics.SIZES);
  const aspect = slot === 'second' ? '1:1' : sizes.length === 1 ? sizes[0] : '4:5';
  const crop = slot === 'main' && sizes.length > 1 ? `The picture is cropped to ${sizes.join(', ')}, so the subject sits in the upper middle, away from the edges.` : '';
  const words = [d.words.headline, d.words.sub].filter(Boolean).join('\n');
  const where = slot === 'second' ? 'across the top of the picture, on a dark band' : 'in the lower half of the frame, over a dark fade';
  return { aspect, purpose: `It is ${STATIC_SLOTS[slot]}`, room: roomFor(words, where, crop), current: d.pictures[slot]?.file || null,
    label: statics.SLOTS[slot], branding: production.brandingOf(p), campaign: isCampaign(p) };
}
// A carousel slide: its words in TikTok's classic style, at the slide's place or spread from top to bottom.
function slideSpec(p, n) {
  const slides = carousel.slidesOf(p);
  const s = slides[n];
  if (!s) throw new Error('This slide does not exist.');
  const frame = carousel.FRAMES[p.frame] ? p.frame : '3:4';
  const blocks = carousel.blocksOf(s);
  const band = { top: 'across the top fifth', middle: 'across the middle', bottom: 'across the lower fifth' }[s.place] || 'across the middle';
  const where = blocks.length > 1 ? `in ${blocks.length} bands from the top to the bottom, in white with a black outline` : `${band}, in white with a black outline`;
  const tiktok = frame === '9:16' ? 'TikTok shows its caption over the bottom fifth: keep it free of anything important.' : '';
  return { aspect: frame, purpose: `It is slide ${n + 1} of ${slides.length} of a TikTok photo post${n === 0 ? ', the one that stops the scroll' : ''}`,
    room: roomFor(s.text, where, tiktok), current: s.file || null, label: `Slide ${n + 1}`, branding: production.brandingOf(p), campaign: isCampaign(p) };
}

// ---------------------------------------------------------------- references
const sh = (cmd, args) => new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout: 60000 },
  (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`)) : resolve(stdout))));
const inUploads = name => brandFileForRead('uploads', path.basename(String(name)));
// The choices for the reference, as { value, label }: the piece's own pictures, then frames of finished pieces.
export function referenceChoices(p, exclude = null) {
  const own = p.kind === 'static'
    ? Object.entries(statics.designOf(p).pictures).filter(([k, x]) => x?.file && k !== exclude).map(([k]) => ({ value: `slot:${k}`, label: `This static's ${statics.SLOTS[k].toLowerCase()}` }))
    : carousel.slidesOf(p).map((s, i) => (s.file && i !== exclude ? { value: `slide:${i}`, label: `Slide ${i + 1}'s picture` } : null)).filter(Boolean);
  const pieces = statics.stillChoices(p.radar_item_id).slice(0, 12).map(x => ({ value: `piece:${x.id}`, label: `A frame of #${x.id} ${x.title || 'Untitled'}` }));
  return [...own, ...pieces];
}
// Copies the chosen reference into `dir` and says its role: one of the piece's pictures is the team's, a finished
// piece gives the frame at 1 s (or its photo).
async function copyReference(p, value, dir, name) {
  const [kind, key] = String(value || '').split(':');
  let from = null;
  if (kind === 'slot' && p.kind === 'static') from = statics.designOf(p).pictures[key]?.file;
  if (kind === 'slide' && p.kind === 'carousel') from = carousel.slidesOf(p)[Number(key)]?.file;
  if (from) {
    if (!fs.existsSync(inUploads(from))) throw new Error('The reference picture is missing: pick another one.');
    const to = path.join(dir, `${name}${path.extname(from) || '.jpg'}`);
    fs.copyFileSync(inUploads(from), to);
    return { file: to, role: 'upload' };
  }
  if (kind === 'piece') {
    const src = statics.stillSource(production.get(Number(key)));
    if (!src) throw new Error('That piece has no finished video or photo to take a frame from.');
    const to = path.join(dir, `${name}.jpg`);
    if (src.photo) fs.copyFileSync(inUploads(src.file), to);
    else await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', '1', '-i', inUploads(src.file), '-frames:v', '1', '-q:v', '2', to]);
    if (!fs.existsSync(to)) throw new Error('No frame came from that piece: pick another one.');
    return { file: to, role: 'frame' };
  }
  if (value) throw new Error('This reference does not exist.');
  return null;
}

// ---------------------------------------------------------------- jobs
export const jobsFor = id => all('SELECT * FROM picture_jobs WHERE production_id = ? AND brand_id = ? ORDER BY id DESC', Number(id), B());
export const activeFor = id => all(`SELECT * FROM picture_jobs WHERE production_id = ? AND brand_id = ? AND status IN ('queued', 'running') ORDER BY id`, Number(id), B());
export const busy = id => activeFor(id).length > 0;
// The last picture asked for a target, for its line on the page. A slide's target is its key.
export const lastFor = (id, target) => one('SELECT * FROM picture_jobs WHERE production_id = ? AND target = ? AND brand_id = ? ORDER BY id DESC LIMIT 1', Number(id), String(target), B());
const projectDir = jobId => path.join(production.HYPIT_DIR, 'productions', 'engine', `pic-${jobId}`);

// Approves and starts one or more pictures for a static or a carousel. Each request is { target, note, ref, blob,
// branding, change }: target is a static's slot name or a slide's index; `change` makes it an edit of the picture
// there. All are checked first (the slot, readiness, the mascot's sheet, the cap for their total), then written as Hypit
// projects with their references copied in, so later changes to the piece do not change what was approved.
// Returns { ids, done } where done settles when all are made.
export async function start(productionId, requests, { userId = null } = {}) {
  const p = production.get(productionId);
  if (!p || !['static', 'carousel'].includes(p.kind)) throw new Error('Pictures are generated for a static or a carousel.');
  if (!requests.length) throw new Error('There is no picture to generate.');
  const ready = readiness();
  if (!ready.ok) throw new Error(ready.reason);
  if (requests.some(r => r.blob)) {
    const m = mascotOf();
    if (!m) throw new Error('This brand has no mascot: untick it.');
    if (!ready.sheet) throw new Error(`${m.name}'s reference sheet is missing: copy it to production/hypit/assets/${m.sheet}, or untick ${m.name}.`);
  }
  const active = activeFor(p.id);
  const specs = requests.map(r => {
    const spec = p.kind === 'static' ? (canStatic(r.target) ? staticSpec(p, r.target) : null) : slideSpec(p, Number(r.target));
    if (!spec) throw new Error('This picture slot cannot be generated: an app screenshot must be the real app.');
    const target = p.kind === 'static' ? r.target : carousel.slideKey(p.id, Number(r.target));
    if (active.some(j => j.target === target)) throw new Error(`${spec.label} is already being generated.`);
    if (r.change && !String(r.change).trim()) throw new Error('Say what to change.');
    if (r.change && (!spec.current || !fs.existsSync(inUploads(spec.current)))) throw new Error(`${spec.label} has no picture to change yet.`);
    return { ...spec, ...r, key: target };
  });
  const each = rate();
  const total = Math.round(each * specs.length * 100) / 100;
  const spent = production.monthSpent();
  if (spent + total > production.MONTHLY_CAP_USD) {
    throw new Error(`This month's cap is $${production.MONTHLY_CAP_USD}: $${spent.toFixed(2)} is spent or running and ${specs.length === 1 ? 'this picture needs' : 'these pictures need'} about $${total.toFixed(2)}.`);
  }
  spend.guard('media', total);   // the brand's own cap (lib/spend.js)
  const ids = [];
  for (const s of specs) {
    const note = String(s.change || s.note || '').trim().slice(0, NOTE_MAX);
    const id = Number(run(`INSERT INTO picture_jobs (brand_id, production_id, target, mode, note, status, stage, usd, approved_by) VALUES (?, ?, ?, ?, ?, 'queued', 'waiting its turn', ?, ?)`,
      B(), p.id, s.key, s.change ? 'edit' : 'new', note || null, each, userId).lastInsertRowid);
    try {
      await writeProject(p, id, s);
    } catch (e) {
      run(`UPDATE picture_jobs SET status = 'error', stage = NULL, error = ? WHERE id = ? AND brand_id = ?`, `Not started: ${e.message}`, id, B());
      for (const x of ids) run(`UPDATE picture_jobs SET status = 'error', stage = NULL, error = 'Not started: another picture in the batch could not be prepared.' WHERE id = ? AND brand_id = ?`, x, B());
      throw e;
    }
    ids.push(id);
  }
  // Recorded once every job is prepared: a batch that fails part-way marks its jobs failed and records nothing.
  ids.forEach((id, i) => ledger.record({ userId }, { kind: 'change', action: 'repaint', subject: { type: 'picture_job', id }, dedupeKey: `picture_jobs:${id}`,
    payload: { target: specs[i].key, mode: specs[i].change ? 'edit' : 'new', instruction: String(specs[i].change || specs[i].note || '').trim().slice(0, NOTE_MAX), usd: each, production: p.id } }));
  return { ids, done: Promise.all(ids.map(enqueue)) };
}

// The Hypit project of one picture: its references copied in (the current picture first for an edit, then the
// reference picked, then the mascot's sheet), the Source and its Run. Saves the prompt and the Run file on the job.
async function writeProject(p, id, s) {
  const dir = projectDir(id);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const d of ['authors', 'runs', 'assets']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const assets = path.join(dir, 'assets');
  const refs = [];
  if (s.change) {
    const to = path.join(assets, `current${path.extname(s.current) || '.jpg'}`);
    fs.copyFileSync(inUploads(s.current), to);
    refs.push({ file: to, role: 'current' });
  }
  const picked = await copyReference(p, s.ref, assets, 'reference');
  if (picked) refs.push(picked);
  if (s.blob) {
    const from = production.sheetPath();
    const to = path.join(assets, path.basename(from));
    fs.copyFileSync(from, to);
    refs.push({ file: to, role: 'sheet' });
  }
  const prompt = promptFor({ purpose: s.purpose, note: s.note, room: s.room, branding: s.branding ?? null, campaign: Boolean(s.campaign), refs: refs.map(r => r.role), blob: Boolean(s.blob), change: s.change, aspect: s.aspect });
  const src = pictureSource({ prompt, aspect: s.aspect, title: `${p.title || `#${p.id}`}, ${s.label}`, refs: refs.map(r => ({ src: `../assets/${path.basename(r.file)}` })) });
  fs.writeFileSync(path.join(dir, 'authors', 'main.svml'), src.svml);
  fs.writeFileSync(path.join(dir, 'runs', 'picture.svrun'), src.run);
  run('UPDATE picture_jobs SET prompt = ?, run_file = ? WHERE id = ? AND brand_id = ?', prompt, path.relative(production.HYPIT_DIR, path.join(dir, 'runs', 'picture.svrun')), id, B());
}

// One build at a time: the Provider runs one call at a time anyway, and a batch shows its progress slide by slide.
// The queue is the machine's, for every brand; each job keeps the brand it was approved in (its promise carries it).
let chain = Promise.resolve();
function enqueue(id) {
  const p = chain.then(() => make(id));
  chain = p.catch(() => {});
  return p;
}
const stage = (id, s) => run('UPDATE picture_jobs SET stage = ? WHERE id = ? AND brand_id = ?', s, id, B());

// A PNG or a JPEG, and its size, read from the file itself.
export function imageInfo(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { ext: '.png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { ext: '.jpg', w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return { ext: '.jpg', w: null, h: null };
  }
  return null;
}

async function make(id) {
  const job = one('SELECT * FROM picture_jobs WHERE id = ? AND brand_id = ?', id, B());
  if (job?.status !== 'queued') return;
  run(`UPDATE picture_jobs SET status = 'running', stage = 'starting' WHERE id = ? AND brand_id = ?`, id, B());
  const runner = production.currentRunner();
  const tmp = brandFile('uploads', `aipic-${job.production_id}-${crypto.randomBytes(8).toString('hex')}.part`);
  try {
    const buildId = await runner.build({ runFile: job.run_file, onBuild: b => run('UPDATE picture_jobs SET build_id = ? WHERE id = ? AND brand_id = ?', b, id, B()),
      onProgress: s => stage(id, s) });
    stage(id, 'exporting the picture');
    await runner.get({ build: buildId, output: OUTPUT, to: tmp });
    const info = fs.existsSync(tmp) ? imageInfo(fs.readFileSync(tmp)) : null;
    if (!info) throw new Error('Hypit gave no picture back.');
    const name = path.basename(tmp).replace(/\.part$/, info.ext);
    fs.renameSync(tmp, brandFile('uploads', name));
    const pic = { file: name, w: info.w, h: info.h, generated: { model: MODEL, job: id, mode: job.mode, note: job.note || '', at: new Date().toISOString() } };
    const p = production.get(job.production_id);
    try {
      if (p?.kind === 'carousel') carousel.setGenerated(p.id, job.target, pic);
      else statics.setGenerated(job.production_id, job.target, pic);
    } catch (e) { fs.rmSync(brandFile('uploads', name), { force: true }); throw e; }
    run(`UPDATE picture_jobs SET status = 'done', stage = NULL, error = NULL, file = ?, build_id = COALESCE(?, build_id), finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, name, buildId, id, B());
    fs.rmSync(projectDir(id), { recursive: true, force: true });
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    log(id, e.message);
    run(`UPDATE picture_jobs SET status = 'error', stage = NULL, error = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), id, B());
  }
}

// What the page says about the last picture of a target: on its way, or why it did not come.
export function statusLine(job) {
  if (!job) return null;
  if (job.status === 'queued') return { busy: true, text: 'Waiting its turn to be generated.' };
  if (job.status === 'running') return { busy: true, text: `Generating the picture: ${job.stage || 'starting'}…` };
  if (job.status === 'error') return { bad: true, text: `The last picture did not come: ${job.error}${job.build_id && !/may have been charged/.test(job.error || '') ? ` It may have been charged (about ${usd(job.usd)}).` : ''}` };
  return null;
}
