// Static ads (system/CONTENT-BRAIN.md, phase 4: "statics in 8 to 10 layouts of our own"; section 3: our own static
// layouts, never a vendor's). A static is a production of kind 'static'. Its words come from an ad suggestion
// (lib/ads.js: hook, headline, button, voucher) or are typed; its picture is an upload or a still from a finished video.
// A person picks the layouts and the sizes, edits the words, then draws them. Each layout is a small HTML page in the
// the brand's codes (lib/brandbook.js: its typefaces and colours; the face only when ticked), screenshotted by
// headless Chrome like a carousel slide
// (lib/carousel.js), at 1080×1920, 1080×1350 and 1080×1080, words inside each frame's safe zone. Free.
// A text look picked for the static (POST /productions/:id/look, lib/text-looks.js) draws the headline, the big number and
// the line under it in that look, such as TikTok Classic over the photo; without one, the layouts keep the brand book's.
// The team decides and always has a veto (the team, 5 Oct 2026): the content checks warn, they never forbid. Another
// amount than the voucher, "up to", words that read as a review, a comment reply not ticked as real or over an AI photo,
// a still from another creator's video, and an AI picture without the "no AI customer" tick are cautions: the page shows them above the button, which becomes
// "Draw anyway", and drawing past them is recorded (lib/overrides.js). What stays hard: the mascot comes in only when a person
// ticks it, and the technical checks (a layout and a size, the words and pictures a layout needs, the files there).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { brandFile, brandFileForRead } from './brand-files.js';
import { one, all, run, json, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { VOUCHERS } from './prompts/shared.js';
import { esc } from './html.js';
import { bin } from './videopack.js';
import { lint } from './copylint.js';
import * as ads from './ads.js';
import * as carousel from './carousel.js';
import * as production from './production.js';
import * as ledger from './ledger.js';
import { recordOverride } from './overrides.js';
import * as textcheck from './textcheck.js';
import { colour, faceOf, fontsOf, nameOf, emWidth } from './brandbook.js';
import { money, currencySymbol } from './market.js';
import { mascotOf } from './shots.js';
import { isLook, light, look as lookNamed, widthOf, fontFaceCss, paintCss, boxCss, emojiHtml, hasEmoji, EMOJI_CSS } from './text-looks.js';
// A brand upload (lib/brand-files.js): upFile to read (brand 1 falls back to the old folder during the one-week window), newFile to write.
const upFile = name => brandFileForRead('uploads', path.basename(String(name)));
const newFile = name => brandFile('uploads', name);

// The static's design: words, pictures, layouts, sizes and options, as one JSON object on the row.
addColumn('productions', 'design', 'TEXT');
const log = (...a) => console.log('[statics]', ...a);

// The brand's colours from its kit (lib/brandbook.js colour): the ground ("cream"), the structure ("ink") and the impulse
// ("pink"), read when a static is drawn. Coral #FF5C5C, guessed from the site before the book, is gone.
export const brandColours = (ctx = brandCtx()) => ({ ink: colour('structure', ctx), cream: colour('ground', ctx), pink: colour('impulse', ctx) });
// The mascot's reference sheet (production.sheetPath, in production/hypit/assets): 3 poses across, 4 down. The sticker is
// the last pose, the thumbs up. A brand with no mascot has no sheet, and mascotReady is false.
export const mascotReady = (ctx = brandCtx()) => { const sheet = production.sheetPath(ctx); return Boolean(sheet && fs.existsSync(sheet)); };
const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The frames, and their safe zones in pixels from the top, right, bottom and left. In 9:16 the words stay out of the top
// 14% and the bottom 35% and clear of the buttons on the right (claude.AD_FORMATS); the feed sizes keep a margin.
export const SIZES = {
  '9:16': { w: 1080, h: 1920, safe: [270, 140, 672, 72], label: '9:16, 1080×1920', use: 'TikTok, Reels, Stories' },
  '4:5': { w: 1080, h: 1350, safe: [72, 72, 72, 72], label: '4:5, 1080×1350', use: 'Meta feed' },
  '1:1': { w: 1080, h: 1080, safe: [64, 64, 64, 64], label: '1:1, 1080×1080', use: 'Meta feed and right column' },
};
// Our own layouts. `needs` is what each one cannot be drawn without.
export const LAYOUTS = {
  headline: { name: 'Big headline', hint: 'big words over your photo', needs: ['headline', 'main'] },
  voucher: { name: 'Voucher badge', hint: 'the headline over your photo, and a badge with this ad\'s own voucher', needs: ['headline', 'main', 'voucher'] },
  split: { name: 'Before and after', hint: 'two photos, one above the other, a label on each and the headline between them', needs: ['headline', 'main', 'second'] },
  reasons: { name: 'Three reasons', hint: 'the headline and three numbered reasons on cream', needs: ['headline', 'points'] },
  number: { name: 'One big number', hint: 'one big number or short statement on ink, the headline under it', needs: ['big'] },
  phone: { name: 'Phone', hint: 'a phone around an app screenshot, on pink', needs: ['headline', 'screen'] },
  comment: { name: 'Comment reply', hint: 'a real comment, pasted as it is, and our answer', needs: ['headline', 'comment'] },
  minimal: { name: 'Minimal', hint: 'a few words on a brand colour', needs: ['headline'] },
};
export const SLOTS = { main: 'Photo', second: 'Second photo (the "after")', screen: 'App screenshot' };
export const COLOURS = { cream: 'Cream', pink: 'Pink', ink: 'Ink' };
const MAX = { headline: 120, sub: 120, cta: 24, big: 16, point: 70, label: 24, comment: 220, handle: 30, title: 120 };
// What a voucher means, said wherever it shows: given when the account is made in the app, usable at once.
export const voucherLine = (v, ctx = brandCtx()) => `${money(v, ctx.market)} voucher when you create your account in the app. Activate it right away.`;
// The download names inside the zip: the brand's name without spaces, then the production and the layout. A name with no
// ASCII letter or digit gives its slug instead (lib/carousel.js and routes/productions.js name their downloads the same way).
export const fileStem = (ctx) => ctx.core.name.replace(/\W+/g, '') || ctx.core.slug;
export const fileName = (ctx, id, suffix) => `${fileStem(ctx)}-${id}-${suffix}.jpg`;

const blank = () => ({
  words: { headline: '', sub: '', cta: 'Download', voucher: null, big: '', points: ['', '', ''], before: 'Before', after: 'After' },
  comment: { handle: '', text: '', real: false }, pictures: { main: null, second: null, screen: null },
  layouts: [], sizes: Object.keys(SIZES), colour: 'cream', mascot: false, wordmark: true, face: false, no_ai_customer: false, ad: null,
});
// A static saved before the brand book has the Minimal layout on 'coral': it is drawn on pink.
export function designOf(p) {
  const d = json(p?.design, null) || {};
  const b = blank();
  return { ...b, ...d, words: { ...b.words, ...d.words, points: [0, 1, 2].map(i => d.words?.points?.[i] ?? '') },
    comment: { ...b.comment, ...d.comment }, pictures: { ...b.pictures, ...d.pictures }, ...(d.colour === 'coral' ? { colour: 'pink' } : {}) };
}
const saveDesign = (id, d) => run('UPDATE productions SET design = ? WHERE id = ? AND brand_id = ?', JSON.stringify(d), id, B());
// Any change after a draw makes the static a draft again: the last images stay until the next draw replaces them.
const edited = id => run(`UPDATE productions SET status = 'draft', stage = NULL, error = NULL WHERE id = ? AND brand_id = ? AND status IN ('done', 'error')`, id, B());
const voucherOf = v => (VOUCHERS().includes(Number(v)) ? Number(v) : null);
export const anyAi = d => Object.values(d.pictures).some(x => x?.ai);

function own(id) {
  const p = production.get(id);
  if (!p || p.kind !== 'static') throw new Error('This static does not exist.');
  if (p.status === 'running') throw new Error('The statics are being drawn. Wait a few seconds.');
  return p;
}

// The Offer section's own lines (the rulebook, "Offer: what only <brand> does"): the reasons a static may give. The section
// is prose, so it is cut into sentences; the rulebook's own notes ("(Confirmed, 4 Oct 2026.)", "(to confirm) ...") and a
// leading label ("Group ordering: ") never reach a picture, and the lines about the section itself (where, how ads compare)
// are left out. Fewer than three is fine: the person writes the rest.
export function offerLines(ctx = brandCtx()) {
  const r = one(`SELECT rule FROM brand_rules WHERE brand_id = ? AND section LIKE 'Offer: what only %'`, B());
  const rivals = ctx.words.competitors ? new RegExp(`\\bother ${reEsc(ctx.words.competitors)}\\b`, 'i') : null;
  return String(r?.rule || '').replace(/\((?:confirmed|verified)[^)]*\)/gi, '').split(/\n|;|(?<=[.!?])\s+/)
    .map(l => l.replace(/^\s*[-•*\d.)]+\s*/, '').trim())
    .filter(l => l && !/\(to confirm\)/i.test(l) && !/^(where|in ads|since)\b/i.test(l) && !rivals?.test(l))
    .map(l => l.replace(/^[A-Z][\w ]{0,30}:\s+/, ''))
    .map(l => l[0].toUpperCase() + l.slice(1))
    .filter(l => l.length <= MAX.point);
}
const offerText = () => all(`SELECT rule FROM brand_rules WHERE brand_id = ? AND section LIKE 'Offer%'`, B()).map(r => r.rule).join('\n');

// ---------------------------------------------------------------- making one
// From an ad suggestion (`setId` and its ad's index `n`), from a finished production (a still of its video), or from
// typed words with an uploaded picture (`file`, from multer). A still is taken at once when the ad runs on a finished
// piece, or when it starts from a production.
export async function create({ setId = null, n = null, fromProduction = null, title = '', headline = '', voucher = null, file = null, ai = false, userId = null } = {}) {
  const ctx = brandCtx();
  const d = blank();
  let radar = null;
  let still = null;
  if (setId !== null && setId !== '') {
    const set = ads.get(setId);
    const a = set?.status === 'done' ? json(set.data, {})?.ads?.[Number(n)] : null;
    if (!a) throw new Error('This ad suggestion does not exist.');
    radar = set.radar_item_id;
    Object.assign(d.words, { headline: clean(a.hook, MAX.headline), sub: clean(a.headline, MAX.sub), cta: clean(a.cta_button, MAX.cta) || 'Download',
      voucher: voucherOf(a.voucher), big: voucherOf(a.voucher) ? money(voucherOf(a.voucher), ctx.market) : '' });
    d.ad = { set: set.id, n: Number(n), funnel: a.funnel, primary_text: a.primary_text, headline: a.headline, cta_button: a.cta_button };
    if (Number.isInteger(a.creative?.use)) still = a.creative.use;
    title = title || a.headline || a.hook;
  } else if (fromProduction) {
    const src = production.get(fromProduction);
    if (!src) throw new Error('This production does not exist.');
    radar = src.radar_item_id;
    still = src.id;
    title = title || `${src.title || `Production #${src.id}`}, static`;
  }
  if (headline) d.words.headline = clean(headline, MAX.headline);
  if (voucherOf(voucher)) Object.assign(d.words, { voucher: voucherOf(voucher), big: d.words.big || money(voucherOf(voucher), ctx.market) });
  const reasons = offerLines(ctx);
  d.words.points = [0, 1, 2].map(i => reasons[i] || '');
  const id = Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, title, design, status, created_by) VALUES (?, 'static', ?, ?, ?, 'draft', ?)`,
    B(), radar, clean(title, MAX.title) || 'Static ad', JSON.stringify(d), userId).lastInsertRowid);
  if (file) {
    try { await setPicture(id, 'main', file, { ai }); } catch (e) { run('DELETE FROM productions WHERE id = ? AND brand_id = ?', id, B()); throw e; }
  } else if (still) {
    try { await takeStill(id, 'main', { from: still, at: 1 }); } catch (e) { log(id, 'still', e.message); }
  }
  pickDefaults(id);
  if (d.ad) production.recordPick('static', id, { shown: json(ads.get(d.ad.set)?.data, {})?.ads || [], chosen: d.ad.n, what: a => a?.hook || a?.headline, userId, extra: { ad_set: d.ad.set } });
  return id;
}

// The layouts a new static starts with: what its words and picture can fill. The person changes them freely.
function pickDefaults(id) {
  const d = designOf(production.get(id));
  const has = d.pictures.main ? ['headline'] : [];
  d.layouts = [...(d.words.voucher && d.pictures.main ? ['voucher'] : []), ...has, ...(d.words.voucher ? ['number'] : []), 'minimal'];
  saveDesign(id, d);
}

// ---------------------------------------------------------------- pictures
const dropFile = name => { if (name) fs.rmSync(newFile(path.basename(name)), { force: true }); };
function sh(cmd, args, timeout = 60000) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`)) : resolve(stdout))));
}

// A picture from the form (multer): read like a carousel's, with the AI tick it was sent with.
export async function setPicture(id, slot, file, { ai = false } = {}) {
  if (!Object.hasOwn(SLOTS, slot)) { dropFile(file?.filename); throw new Error('This picture slot does not exist.'); }
  const p = own(id);
  let pic;
  try { pic = await carousel.readPicture(file); } catch (e) { dropFile(file.filename || file.path); throw e; }
  const d = designOf(p);
  dropFile(d.pictures[slot]?.file);
  d.pictures[slot] = { ...pic, ai: Boolean(ai), from: null };
  saveDesign(p.id, d);
  edited(p.id);
}

// A picture made with AI in the platform (lib/pictures.js) fills the slot and replaces what was there. It stays marked
// AI: no tick can take that off. `pic` is { file, w, h, generated }.
export function setGenerated(id, slot, pic) {
  const p = production.get(id);
  if (p?.kind !== 'static' || !Object.hasOwn(SLOTS, slot)) throw new Error('This picture slot does not exist.');
  const d = designOf(p);
  if (d.pictures[slot]?.file !== pic.file) dropFile(d.pictures[slot]?.file);
  d.pictures[slot] = { ...pic, ai: true, from: null };
  saveDesign(p.id, d);
  edited(p.id);
}

export function removePicture(id, slot) {
  const p = own(id);
  const d = designOf(p);
  if (!d.pictures[slot]) return;
  dropFile(d.pictures[slot].file);
  d.pictures[slot] = null;
  saveDesign(p.id, d);
  edited(p.id);
}

// Generated footage is AI; an upload is not; a variant follows the piece it varies. Unknown counts as AI.
export function isAi(p, seen = new Set()) {
  if (!p) return true;
  if (p.kind === 'generate') return true;
  if (p.kind === 'upload') return false;
  if (p.kind === 'variant' && p.parent_id && !seen.has(p.id)) { seen.add(p.id); return isAi(production.get(p.parent_id), seen); }
  return true;
}
// Another creator's video (a production on the Radar original, `upload_source = 'original'`), or a variant of one.
function onOriginal(p, seen = new Set()) {
  if (!p) return false;
  if (p.upload_source === 'original') return true;
  if (p.parent_id && !seen.has(p.id)) { seen.add(p.id); return onOriginal(production.get(p.parent_id), seen); }
  return false;
}
// What a still is taken from: the footage without words when there is one, so the static's words are not drawn over the
// video's own; else the finished video. A photo upload gives its photo. A still from another creator's video is the
// team's call: it is marked `original`, and the checks add a caution to check the rights first.
export function stillSource(p) {
  if (p?.status !== 'done' || ['carousel', 'static'].includes(p.kind)) return null;
  const original = onOriginal(p);
  const footage = production.footageOf(p);
  if (footage && fs.existsSync(upFile(footage))) return { file: footage, photo: p.upload_kind === 'photo' && footage === p.upload, original };
  const video = production.baseVideo(p);
  return video ? { file: video.file, photo: false, original } : null;
}
// The finished pieces a still can come from: this static's own content unit first, then the newest.
export const stillChoices = radarId => all(`SELECT * FROM productions WHERE brand_id = ? AND status = 'done' AND kind IN ('generate', 'upload', 'variant')
  ORDER BY (radar_item_id IS ? AND radar_item_id IS NOT NULL) DESC, id DESC LIMIT 40`, B(), radarId ?? null).filter(p => stillSource(p));

export async function takeStill(id, slot, { from, at = 1 } = {}) {
  if (!Object.hasOwn(SLOTS, slot)) throw new Error('This picture slot does not exist.');
  const p = own(id);
  const src = production.get(from);
  const source = stillSource(src);
  if (!source) throw new Error('Pick a finished video to take the still from.');
  const file = upFile(source.file);
  const name = `still-${p.id}-${crypto.randomBytes(8).toString('hex')}.jpg`;
  const to = newFile(name);
  let t = 0;
  if (!source.photo) {
    const { duration } = await production.probe(file);
    t = Math.round(Math.min(Math.max(0, Number(at) || 0), Math.max(0, duration - 0.1)) * 10) / 10;
  }
  await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...(source.photo ? [] : ['-ss', String(t)]), '-i', file, '-frames:v', '1', '-q:v', '2', to]);
  if (!fs.existsSync(to)) throw new Error('No picture at that moment of the video.');
  const { width, height } = await production.probe(to);
  const d = designOf(production.get(p.id));
  dropFile(d.pictures[slot]?.file);
  d.pictures[slot] = { file: name, w: width, h: height, ai: isAi(src), ...(source.original ? { original: true } : {}), from: { production: src.id, at: t } };
  saveDesign(p.id, d);
  edited(p.id);
}

// ---------------------------------------------------------------- words and choices
const clean = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const line = (v, max) => clean(v, max).replace(/\s*\n+\s*/g, ' ');
const handleOf = v => String(v ?? '').trim().replace(/^@+/, '').replace(/[^\w.]/g, '').slice(0, MAX.handle);
const listOf = (v, keys) => [...new Set([v].flat().map(String).filter(k => keys.includes(k)))];

// The whole form: words, comment, layouts, sizes, colour and ticks.
// What the form can change, flat, for the ledger's before and after.
const flat = (d, title) => ({ title, ...Object.fromEntries(Object.entries(d.words).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x, i) => [`words.${k}[${i}]`, x]) : [[`words.${k}`, v]]))),
  'comment.handle': d.comment?.handle ?? '', 'comment.text': d.comment?.text ?? '', 'comment.real': Boolean(d.comment?.real),
  layouts: [...(d.layouts || [])].join(','), sizes: [...(d.sizes || [])].join(','), mascot: Boolean(d.mascot), wordmark: Boolean(d.wordmark), face: Boolean(d.face),
  no_ai_customer: Boolean(d.no_ai_customer), colour: d.colour ?? null, ...Object.fromEntries(Object.entries(d.pictures || {}).map(([k, x]) => [`pictures.${k}.ai`, Boolean(x?.ai)])) });
export function save(id, body = {}, userId = null) {
  const p = own(id);
  const d = designOf(p);
  const was = flat(d, p.title);
  const w = d.words;
  Object.assign(w, {
    headline: clean(body.headline ?? w.headline, MAX.headline), sub: line(body.sub ?? w.sub, MAX.sub), cta: line(body.cta ?? w.cta, MAX.cta),
    voucher: body.voucher === undefined ? w.voucher : voucherOf(body.voucher), big: line(body.big ?? w.big, MAX.big),
    points: [0, 1, 2].map(i => line(body[`point_${i}`] ?? w.points[i], MAX.point)),
    before: line(body.before ?? w.before, MAX.label), after: line(body.after ?? w.after, MAX.label),
  });
  if (body.comment_text !== undefined) {
    d.comment = { handle: handleOf(body.comment_handle), text: clean(body.comment_text, MAX.comment), real: body.comment_real === '1' };
  }
  if (body.layouts_sent) {
    d.layouts = listOf(body.layout ?? [], Object.keys(LAYOUTS));
    d.sizes = listOf(body.size ?? [], Object.keys(SIZES));
    d.mascot = body.mascot === '1';
    d.wordmark = body.wordmark === '1';
    d.face = body.face === '1';
    d.no_ai_customer = body.no_ai_customer === '1';
    for (const [slot, pic] of Object.entries(d.pictures)) if (pic && !pic.from && !pic.generated) pic.ai = body[`ai_${slot}`] === '1';
  }
  if (Object.hasOwn(COLOURS, body.colour)) d.colour = body.colour;
  const title = clean(body.title, MAX.title) || p.title;
  run('UPDATE productions SET design = ?, title = ? WHERE id = ? AND brand_id = ?', JSON.stringify(d), title, p.id, B());
  edited(p.id);
  try {   // the write is done: a ledger fault never reaches the caller
    const now = flat(d, title);
    const changes = Object.keys({ ...was, ...now }).filter(f => (was[f] ?? null) !== (now[f] ?? null)).map(f => ({ field: f, before: was[f] ?? null, after: now[f] ?? null }));
    if (changes.length) ledger.record({ userId }, { kind: 'change', action: 'edit', subject: { type: 'static', id: p.id }, payload: { changes } });
  } catch { /* see above */ }
}

// ---------------------------------------------------------------- checks
const moneyIn = text => [...new Set([...String(text).matchAll(ads.MONEY())].map(m => Number(String(m[1] ?? m[2]).replace(',', '.'))))];
// The words each picked layout draws: the checks read only what goes on the picture.
function drawnWords(d) {
  const w = d.words;
  const on = k => d.layouts.includes(k);
  return [w.headline, w.sub, w.cta, on('number') && w.big, on('reasons') && w.points.join('\n'), on('split') && `${w.before}\n${w.after}`]
    .filter(Boolean).join('\n');
}

// Words that do not fit their place even at the smallest size, one line per part: where, and how much to cut.
const PART = { headline: 'The headline', big: 'The big number or statement', comment: 'The comment', point_0: 'Reason 1', point_1: 'Reason 2', point_2: 'Reason 3' };
function tooLong(d, look) {
  const found = new Map();
  const add = (key, part, layout, size, more) => {
    const x = found.get(key) || { part, over: 0, wide: null, where: new Map() };
    found.set(key, { ...x, ...more(x) });
    x.where.set(layout, [...(x.where.get(layout) || []), size]);
  };
  for (const layout of d.layouts) for (const size of d.sizes) {
    const tight = [];
    pageHtml(d, layout, size, isLook(look) ? look : null, tight);
    for (const { part, over, wide } of tight) {
      if (over) add(part, part, layout, size, x => ({ over: Math.max(x.over, over) }));
      if (wide) add(`${part} ${wide}`, part, layout, size, () => ({ wide }));
    }
  }
  return [...found.values()].map(({ part, over, wide, where }) => {
    const at = [...where].map(([l, sizes]) => `${LAYOUTS[l].name} ${sizes.join(', ')}`).join(' and ');
    if (wide) return `${PART[part]}: "${wide}" is wider than its place in ${at} and breaks in two. Use a shorter word, or untick that layout or size.`;
    return `${PART[part]} is too long for ${at}: ${part === 'comment' ? `it is about ${over} characters over. Pick a shorter comment` : `cut about ${over} characters`}, or untick that layout or size.`;
  });
}

// What stops the draw, and what only warns. `blocking` is technical: nothing can be drawn without it. `cautions` are the
// content risks the team may draw past with "Draw anyway" (recorded); `warnings` only inform, as an ad suggestion's do;
// `notes` are precedents, shown as plain information.
export function checks(d, look = null) {
  const ctx = brandCtx();
  const sym = reEsc(currencySymbol(ctx.market));
  const blocking = [];
  const cautions = [];
  const warnings = [];
  const notes = [];
  const w = d.words;
  if (!d.layouts.length) blocking.push('Pick at least one layout.');
  if (!d.sizes.length) blocking.push('Pick at least one size.');
  const has = {
    headline: Boolean(w.headline), main: Boolean(d.pictures.main), second: Boolean(d.pictures.second),
    screen: Boolean(d.pictures.screen || d.pictures.main), voucher: Boolean(w.voucher), big: Boolean(w.big),
    points: w.points.every(Boolean), comment: Boolean(d.comment.text && d.comment.handle),
  };
  const NEED = { headline: 'the headline', main: 'a photo', second: 'the second photo', screen: 'an app screenshot (or a photo)', voucher: 'a voucher',
    big: 'the big number or statement', points: 'all three reasons', comment: 'the comment and its writer\'s handle' };
  for (const k of d.layouts) {
    const missing = LAYOUTS[k].needs.filter(x => !has[x]);
    if (missing.length) blocking.push(`${LAYOUTS[k].name} needs ${missing.map(x => NEED[x]).join(' and ')}.`);
  }
  for (const [slot, pic] of Object.entries(d.pictures)) {
    if (pic && !fs.existsSync(upFile(pic.file))) blocking.push(`The ${SLOTS[slot].toLowerCase()} file is missing: add it again.`);
  }
  const words = drawnWords(d);
  const comment = d.layouts.includes('comment') ? d.comment.text : '';
  const values = moneyIn(`${words}\n${comment}`);
  const other = values.filter(v => v !== w.voucher);
  const named = other.map(v => money(v, ctx.market)).join(' and ');
  if (other.length) cautions.push(w.voucher ? `The words name ${named}, but this ad's voucher is ${money(w.voucher, ctx.market)}: an ad usually names only its own value.`
    : `The words name ${named}, but this static has no voucher: check that the amount is live.`);
  if (new RegExp(`\\bup to\\s*(?:${sym})?\\s*\\d`, 'i').test(words) || (values.length && /\bup to\b/i.test(words))) cautions.push('The words say "up to": it can read as a promise the voucher does not keep.');
  if (ads.FAKE_PEOPLE.test(words)) cautions.push('The words sound like a testimonial or a review: a made-up customer can mislead viewers. Check before you use it.');
  if (d.layouts.includes('comment')) {
    if (!d.comment.real) cautions.push('Comment reply: the comment is not ticked as real. A made-up comment can mislead viewers.');
    if (d.pictures.main?.ai) cautions.push('Comment reply: the photo is AI-made, and someone could take it for the person who commented.');
  }
  if (Object.values(d.pictures).some(x => x?.original)) cautions.push('A picture is a still from another creator\'s video: check the rights first.');
  if (anyAi(d) && !d.no_ai_customer) cautions.push('A picture is AI-made and not ticked as showing no AI person as a customer: an AI person shown as a customer can mislead viewers.');
  cautions.push(...tooLong(d, look));
  // Claims and the rest only warn, like an ad suggestion's checks: a person decides.
  const offer = offerText().toLowerCase();
  for (const [re, what] of ads.CLAIMS()) {
    const m = re.exec(words);
    if (m && !offer.includes(m[0].toLowerCase())) warnings.push(`It claims ${what} ("${m[0]}"), which the Offer section does not list.`);
  }
  const rival = ads.rivalIn(words, undefined, { codes: false });
  if (rival) warnings.push(`It names a competitor ("${rival}"): say "${ctx.words.competitors}".`);
  for (const x of lint(w.headline, { onScreen: true })) warnings.push(`Headline: ${x}.`);
  for (const x of lint(w.sub, { onScreen: true })) warnings.push(`Line under it: ${x}.`);
  // Typos and grammar on every word drawn (lib/textcheck.js), as warnings with a fix; the precedents (casing, the name,
  // the headline's length) as notes, information only.
  const onScreen = textcheck.screenText(textcheck.itemsOfStatic(d), { campaign: Boolean(d.ad) });
  for (const x of onScreen.warnings) warnings.push(textcheck.line(x));
  notes.push(...onScreen.hints.map(textcheck.line));
  if (w.voucher && !new RegExp(`(voucher|${sym}|deal|sign.?up|bonus)`, 'i').test(all(`SELECT rule FROM brand_rules WHERE brand_id = ? AND section = 'Offer: deals and call to action'`, B()).map(r => r.rule).join(' '))) {
    warnings.push('The Offer section lists no deals yet: check that the voucher is live before the ad runs.');
  }
  return { blocking, cautions, warnings, notes };
}

// ---------------------------------------------------------------- the layouts
// Words are measured with the typefaces' own widths (lib/brandbook.js emWidth, lib/text-looks.js widthOf for a look's face):
// Lilita One for the headline and the big
// number (`font: 'display'`), Onest for the reasons and the comment (`font: 'reading'`), with 5% to spare for kerning.
// The size is the biggest at which the lines fit the box.
// `cap` keeps a native look's headline near the size the apps draw their text at.
export function fit(text, boxW, boxH, { max = 200, min = 24, lh = 1, font = 'display', cap = null } = {}) {
  if (cap) max = Math.min(max, cap);
  const paras = String(text || '').split('\n').map(p => p.split(/\s+/).filter(Boolean));
  const ctx = font === 'display' || font === 'reading' ? brandCtx() : null;
  const measure = t => (ctx ? emWidth(t, font, ctx) : widthOf(t, font));
  const space = measure(' ');
  // The lines the words take at size `s`, and the first word wider than the box, if any (Chrome breaks it in two).
  const wrap = (rows, s) => {
    const room = boxW / s;
    let lines = 0;
    let wide = null;
    for (const words of rows) {
      let cur = 0;
      lines++;
      for (const word of words) {
        const ww = measure(word) * 1.05;
        if (ww > room) {
          wide ||= word;
          if (cur) lines++;
          lines += Math.ceil(ww / room) - 1;
          cur = ww % room;
        } else if (cur && cur + space + ww > room) { lines++; cur = ww; } else cur += (cur ? space : 0) + ww;
      }
    }
    return { lines, wide, tall: lines * s * lh > boxH };
  };
  for (let s = max; s > min; s -= 2) {
    const { lines, wide, tall } = wrap(paras, s);
    if (!wide && !tall) return { size: s, lines, height: Math.ceil(lines * s * lh), over: 0, wide: null };
  }
  // Nothing fits above the smallest size. What is drawn is told as it is, with the characters to cut (`over`: the last words
  // are dropped until the rest fits) and the word that breaks (`wide`). Before 28 Dec 2026 this said one line whatever the text, and long words ran out unseen.
  const last = wrap(paras, min);
  const length = rows => rows.reduce((n, words) => n + words.join(' ').length, 0) + Math.max(0, rows.length - 1);
  const left = paras.map(words => [...words]);
  while (left.length && wrap(left, min).tall) {
    left.at(-1).pop();
    if (!left.at(-1).length) left.pop();
  }
  return { size: min, lines: last.lines, height: Math.ceil(last.lines * min * lh), over: last.tall ? length(paras) - length(left) : 0, wide: last.wide };
}

const url = file => esc(pathToFileURL(file).href);
// A file in CSS (the fonts, the mascot's sheet): no quote, bracket or space left that could end the url('…').
const cssUrl = file => pathToFileURL(file).href.replace(/['"()\\\s]/g, c => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
const pic = (d, slot) => (d.pictures[slot] ? url(upFile(d.pictures[slot].file)) : '');
// Emoji are drawn in Noto Color Emoji (lib/text-looks.js emojiHtml), so every machine has them.
const text = s => emojiHtml(s);

// The parts every layout shares: the name, the face, the mascot and the button, and the voucher's meaning. The name, the face
// and the mascot are each a person's tick, never required (the team, 5 Oct 2026): the brand's name typeset is ticked by default, as
// before; the face (the brand book's logo, lib/brandbook.js) and the mascot are not. The face shows as it is on a light ground
// (`ink`: the words are ink), and as the app icon, on a cream tile, over a photo or on ink, where its ink would not show.
// It is the original vector, never redrawn.
function foot(d, f, { ink = false, pinkBg = false } = {}) {
  const w = d.words;
  const face = d.face ? faceOf(f.ctx) : null;   // null for a brand with no logo: nothing to sign with
  const mark = `${face ? `<span class="face ${ink ? '' : 'tile'}"><img src="${url(face.file)}" alt=""></span>` : ''}${d.wordmark ? text(nameOf(f.ctx).everyday) : ''}`;
  return `<div class="foot">${mark ? `<span class="mark ${ink ? 'ink' : ''}">${mark}</span>` : ''}${w.cta ? `<span class="cta ${pinkBg ? 'on-pink' : ''}">${text(w.cta)}</span>` : ''}
    ${d.mascot && f.blob ? '<i class="blob"></i>' : ''}</div>
    ${w.voucher ? `<p class="fine ${ink ? 'ink' : ''}">${text(voucherLine(w.voucher, f.ctx))}</p>` : ''}`;
}
// Room the foot takes: the row (taller with the mascot) and the voucher line.
const footH = (d, s) => (d.mascot ? s.blobH : s.markH) + 24 + (d.words.voucher ? s.fine * 2.6 : 0);

function pageCss(f, s) {
  const [top, right, bottom, left] = f.safe;
  const ctx = f.ctx;
  const FONTS = fontsOf(ctx);
  const BRAND = brandColours(ctx);
  return `@font-face{font-family:'${FONTS.display.family}';src:url('${cssUrl(FONTS.display.file)}') format('truetype');font-weight:400}
@font-face{font-family:'${FONTS.reading.family}';src:url('${cssUrl(FONTS.reading.file)}') format('truetype');font-weight:100 900}
:root{--ink:${BRAND.ink};--cream:${BRAND.cream};--pink:${BRAND.pink}}
*{box-sizing:border-box}
html,body{margin:0;width:${f.w}px;height:${f.h}px;overflow:hidden;background:var(--ink)}
body{position:relative;font-family:'${FONTS.reading.family}',sans-serif;font-weight:600;font-synthesis:none;color:var(--cream);-webkit-font-smoothing:antialiased}
h1,.mark,.cta,.big,.badge b,.tag,li b{font-family:'${FONTS.display.family}',sans-serif;font-weight:400}
p,h1,h2{margin:0}
.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.safe{position:absolute;top:${top}px;right:${right}px;bottom:${bottom}px;left:${left}px;display:flex;flex-direction:column}
h1{line-height:${s.lh};text-wrap:balance;overflow-wrap:break-word;white-space:pre-line}
.sub{font-weight:600;font-size:${s.sub}px;line-height:1.1;margin-top:${Math.round(s.sub * 0.45)}px}
.foot{display:flex;flex-wrap:wrap;align-items:flex-end;gap:${Math.round(s.markH * 0.3)}px;margin-top:24px;min-height:${s.markH}px}
.mark{display:inline-flex;align-items:center;gap:${Math.round(s.mark * 0.3)}px;font-size:${s.mark}px;line-height:1;padding-bottom:4px;white-space:nowrap}
.mark.ink{color:var(--ink)}
.face{display:block;flex:none;height:${Math.round(s.mark * 0.9)}px}
.face img{display:block;height:100%;width:auto}
.face.tile{width:${s.markH}px;height:${s.markH}px;padding:0 ${Math.round(s.markH * 0.17)}px;border-radius:${Math.round(s.markH * 0.24)}px;background:var(--cream);display:flex;align-items:center}
.face.tile img{width:100%;height:auto}
.cta{background:var(--pink);color:var(--ink);font-size:${s.cta}px;line-height:1;padding:${Math.round(s.cta * 0.28)}px ${Math.round(s.cta * 0.7)}px;border-radius:999px;margin-bottom:6px;white-space:nowrap}
.cta.on-pink{background:var(--ink);color:var(--cream)}
.blob{margin-left:auto;width:${Math.round(s.blobH * 0.89)}px;height:${s.blobH}px;border-radius:24px;border:5px solid var(--ink);background-color:#E9EAE5;
background-size:300% 400%;background-position:100% 100%;background-repeat:no-repeat;transform:rotate(4deg);flex:none${f.blob ? `;background-image:url('${f.blob}')` : ''}}
.fine{font-weight:500;font-size:${s.fine}px;line-height:1.2;margin-top:14px;opacity:.92}
.fine.ink{color:var(--ink)}`;
}

// Sizes that depend on the frame: the 9:16 frame has the least room inside its safe zone.
const scaleOf = f => (f.h === 1920 ? { lh: 0.95, sub: 44, mark: 60, markH: 70, cta: 42, blobH: 210, fine: 28 }
  : { lh: 0.95, sub: 40, mark: 54, markH: 64, cta: 38, blobH: 180, fine: 26 });

const LAYOUT_HTML = {
  // Big words over the photo, at the bottom of the safe zone, on a dark fade so they read on any picture.
  headline(d, f, s, box) {
    const h = f.fit('headline', d.words.headline, box.w, box.h * (f.h === 1920 ? 0.6 : 0.5) - (d.words.sub ? s.sub * 2.4 : 0), { max: 150, min: 48, lh: s.lh, font: s.face, cap: s.cap });
    const fade = scrim(f, box, h.height + footH(d, s) + (d.words.sub ? s.sub * 2.4 : 0));
    return { css: `.scrim{position:absolute;inset:0;background:${fade}}`,
      body: `<img class="bg" src="${pic(d, 'main')}" alt=""><div class="scrim"></div><div class="safe"><div style="flex:1"></div>
        <h1 style="font-size:${h.size}px">${s.hl(d.words.headline)}</h1>${d.words.sub ? `<p class="sub">${text(d.words.sub)}</p>` : ''}${foot(d, f)}</div>` };
  },
  // The headline over the photo and a round pink badge with this ad's own voucher.
  voucher(d, f, s, box) {
    const v = d.words.voucher;
    const r = Math.round(Math.min(box.w * 0.46, box.h * 0.36));
    const h = f.fit('headline', d.words.headline, box.w, box.h - r - footH(d, s) - (d.words.sub ? s.sub * 2.4 : 0) - 40, { max: 130, min: 44, lh: s.lh, font: s.face, cap: s.cap });
    const fade = scrim(f, box, h.height + footH(d, s) + (d.words.sub ? s.sub * 2.4 : 0));
    return { css: `.scrim{position:absolute;inset:0;background:${fade}}
.badge{align-self:flex-end;width:${r}px;height:${r}px;border-radius:50%;background:var(--pink);color:var(--ink);border:${Math.round(r * 0.035)}px solid var(--cream);
display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;transform:rotate(-8deg);box-shadow:0 12px 40px rgba(22,16,12,.35);flex:none}
.badge b{font-size:${Math.round(r * 0.4)}px;line-height:.9}
.badge span{font-weight:700;font-size:${Math.round(r * 0.11)}px;line-height:1;letter-spacing:.08em;text-transform:uppercase}
.badge small{font-weight:600;font-size:${Math.round(r * 0.075)}px;line-height:1.1;margin-top:${Math.round(r * 0.04)}px;max-width:70%}`,
    body: `<img class="bg" src="${pic(d, 'main')}" alt=""><div class="scrim"></div><div class="safe">
      <div class="badge"><b>${money(v, f.ctx.market)}</b><span>voucher</span><small>when you create your account</small></div><div style="flex:1"></div>
      <h1 style="font-size:${h.size}px">${s.hl(d.words.headline)}</h1>${d.words.sub ? `<p class="sub">${text(d.words.sub)}</p>` : ''}${foot(d, f)}</div>` };
  },
  // Two photos, one above the other, split in the middle of the safe zone; the headline on an ink band across the seam.
  split(d, f, s, box) {
    const [top] = f.safe;
    const pad = 32;
    const h = f.fit('headline', d.words.headline, box.w - pad * 2, box.h * (f.h === 1920 ? 0.3 : 0.22), { max: 110, min: 40, lh: s.lh, font: s.face, cap: s.cap });
    const band = h.height + footH(d, s) + pad * 2 + 10;
    const seam = Math.round(top + box.h / 2);
    const bandTop = Math.round(seam - band / 2);
    const label = Math.round(s.sub * 1.05);
    return { css: `.half{position:absolute;left:0;width:100%;object-fit:cover}
.band{position:absolute;left:0;right:0;top:${bandTop}px;padding:${pad}px ${f.safe[1] + pad}px ${pad}px ${f.safe[3] + pad}px;background:var(--ink)}
.tag{position:absolute;left:${f.safe[3]}px;font-size:${label}px;line-height:1;padding:${Math.round(label * 0.25)}px ${Math.round(label * 0.5)}px;border-radius:12px}
.tag.before{top:${bandTop - label * 1.5 - 24}px;background:var(--cream);color:var(--ink)}
.tag.after{top:${bandTop + band + 24}px;background:var(--pink);color:var(--ink)}`,
    body: `<img class="half" style="top:0;height:${seam}px" src="${pic(d, 'main')}" alt=""><img class="half" style="top:${seam}px;height:${f.h - seam}px" src="${pic(d, 'second')}" alt="">
      <span class="tag before">${text(d.words.before)}</span><span class="tag after">${text(d.words.after)}</span>
      <div class="band"><h1 style="font-size:${h.size}px">${s.hl(d.words.headline)}</h1>${foot(d, f)}</div>` };
  },
  // The headline and three numbered reasons on cream; in 9:16 the photo fills the bottom, where no words go.
  reasons(d, f, s, box) {
    const n = Math.round(s.sub * 1.5);
    const rows = d.words.points.map((t, i) => f.fit(`point_${i}`, t, box.w - n - 28, (box.h * 0.42) / 3 - 24, { max: Math.round(s.sub * 1.9), min: 26, lh: 1.05, font: 'reading' }));
    const size = Math.min(...rows.map(r => r.size));
    const h = f.fit('headline', d.words.headline, box.w, box.h - footH(d, s) - rows.reduce((a, r) => a + r.height + 28, 0) - 40, { max: 130, min: 40, lh: s.lh, font: s.face, cap: s.cap });
    const photo = f.h === 1920 && d.pictures.main;
    return { css: `body{background:var(--cream);color:var(--ink)}
.strip{position:absolute;left:0;right:0;bottom:0;top:${f.h - f.safe[2] + 40}px;width:100%;height:${f.safe[2] - 40}px;object-fit:cover;border-radius:36px 36px 0 0}
ol{list-style:none;margin:${Math.round(s.sub * 0.8)}px 0 0;padding:0;display:grid;gap:28px}
li{display:flex;align-items:center;gap:28px;font-weight:600;font-size:${size}px;line-height:1.05;text-wrap:pretty}
li b{flex:none;width:${n}px;height:${n}px;border-radius:50%;background:var(--pink);color:var(--ink);display:grid;place-items:center;font-size:${Math.round(n * 0.6)}px}`,
    body: `${photo ? `<img class="strip" src="${pic(d, 'main')}" alt="">` : ''}<div class="safe">
      <h1 style="font-size:${h.size}px">${s.hl(d.words.headline)}</h1>
      <ol>${d.words.points.map((t, i) => `<li><b>${i + 1}</b><span>${text(t)}</span></li>`).join('')}</ol><div style="flex:1"></div>${foot(d, f, { ink: true })}</div>` };
  },
  // One big number or statement in pink on ink, the headline under it.
  number(d, f, s, box) {
    const big = f.fit('big', d.words.big, box.w, box.h * 0.42, { max: 520, min: 80, lh: 0.88, font: s.face });
    const h = d.words.headline ? f.fit('headline', d.words.headline, box.w, box.h - big.height - footH(d, s) - (d.words.sub ? s.sub * 2.4 : 0) - 60, { max: 120, min: 40, lh: s.lh, font: s.face, cap: s.cap }) : null;
    return { css: `.big{color:var(--pink);line-height:.88;font-size:${big.size}px;white-space:pre-line}`,
      body: `<div class="safe"><div style="flex:1"></div><p class="big">${s.hl(d.words.big)}</p>
        ${h ? `<h1 style="font-size:${h.size}px;margin-top:24px">${s.hl(d.words.headline)}</h1>` : ''}${d.words.sub ? `<p class="sub">${text(d.words.sub)}</p>` : ''}
        <div style="flex:1"></div>${foot(d, f)}</div>` };
  },
  // A phone around the app screenshot, rising from the bottom edge, on pink. In 9:16 the words sit above it; in the feed
  // sizes, beside it, so the phone stays big.
  phone(d, f, s, box) {
    const tall = f.h === 1920;
    const side = tall ? 0 : Math.round(Math.min(box.w * 0.48, (f.h - f.safe[0]) * 0.9 * 0.49));
    const textW = box.w - (side ? side + 48 : 0);
    const h = f.fit('headline', d.words.headline, textW, box.h * (tall ? 0.26 : 0.5), { max: 120, min: 40, lh: s.lh, font: s.face, cap: s.cap });
    const phoneTop = tall ? f.safe[0] + h.height + (d.words.sub ? s.sub * 2.4 : 0) + footH(d, s) + 40 : f.h - Math.round((side / 0.49) * 0.86);
    const ph = tall ? Math.round((f.h - phoneTop) * 1.12) : Math.round(side / 0.49);
    const pw = tall ? Math.round(Math.min(ph * 0.49, f.w * 0.62)) : side;
    const left = tall ? Math.round((f.w - pw) / 2) : f.w - f.safe[1] - pw;
    return { css: `body{background:var(--pink);color:var(--ink)}
.phone{position:absolute;left:${left}px;top:${Math.round(phoneTop)}px;width:${pw}px;height:${ph}px;border-radius:${Math.round(pw * 0.14)}px;
background:var(--ink);padding:${Math.round(pw * 0.035)}px;box-shadow:0 30px 80px rgba(22,16,12,.35)}
.phone img{width:100%;height:100%;object-fit:cover;object-position:top;border-radius:${Math.round(pw * 0.11)}px;display:block;background:var(--cream)}
.phone i{position:absolute;top:${Math.round(pw * 0.06)}px;left:50%;transform:translateX(-50%);width:${Math.round(pw * 0.3)}px;height:${Math.round(pw * 0.085)}px;border-radius:999px;background:var(--ink)}
.l-phone .safe{right:${f.safe[1] + (side ? side + 48 : 0)}px}`,
    body: `<div class="phone"><img src="${pic(d, d.pictures.screen ? 'screen' : 'main')}" alt=""><i></i></div><div class="safe">
      ${tall ? '' : '<div style="flex:1"></div>'}<h1 style="font-size:${h.size}px">${s.hl(d.words.headline)}</h1>${d.words.sub ? `<p class="sub">${text(d.words.sub)}</p>` : ''}
      ${tall ? '' : '<div style="flex:1"></div>'}${foot(d, f, { ink: true, pinkBg: true })}</div>` };
  },
  // A real comment as TikTok shows a reply ("Reply to @name's comment"), pasted as it was written, then our answer.
  comment(d, f, s, box) {
    const c = d.comment;
    const cs = f.fit('comment', c.text, box.w - 100, box.h * 0.26, { max: Math.round(s.sub * 1.5), min: 26, lh: 1.15, font: 'reading' });
    const head = Math.round(cs.size * 0.62);
    const card = cs.height + head * 1.4 + 80;
    const h = f.fit('headline', d.words.headline, box.w, box.h - card - footH(d, s) - (d.words.sub ? s.sub * 2.4 : 0) - 80, { max: 130, min: 40, lh: s.lh, font: s.face, cap: s.cap });
    const photo = Boolean(d.pictures.main);
    const fade = scrim(f, box, h.height + footH(d, s) + (d.words.sub ? s.sub * 2.4 : 0));
    return { css: `${photo ? '' : 'body{background:var(--cream);color:var(--ink)}'}.scrim{position:absolute;inset:0;background:${fade},linear-gradient(rgba(22,16,12,.3),rgba(22,16,12,.3))}
.reply{align-self:flex-start;max-width:${box.w - 40}px;background:#fff;color:${brandColours().ink};border-radius:28px;padding:34px 42px 38px;box-shadow:0 16px 50px rgba(22,16,12,.3);transform:rotate(-2deg)}
.reply small{display:block;font-weight:600;font-size:${head}px;color:#6E6862;margin-bottom:${Math.round(head * 0.4)}px}
.reply p{font-weight:600;font-size:${cs.size}px;line-height:1.15;white-space:pre-line}`,
    body: `${photo ? `<img class="bg" src="${pic(d, 'main')}" alt=""><div class="scrim"></div>` : ''}<div class="safe">
      <div class="reply"><small>Reply to @${text(c.handle)}'s comment</small><p>${text(c.text)}</p></div><div style="flex:1"></div>
      <h1 style="font-size:${h.size}px">${s.hl(d.words.headline)}</h1>${d.words.sub ? `<p class="sub">${text(d.words.sub)}</p>` : ''}${foot(d, f, { ink: !photo })}</div>` };
  },
  // A few words on one brand colour, with a pink mark under the headline.
  minimal(d, f, s, box) {
    const bg = Object.hasOwn(COLOURS, d.colour) ? d.colour : 'cream';
    const fg = bg === 'ink' ? 'var(--cream)' : 'var(--ink)';
    const accent = bg === 'pink' ? 'var(--ink)' : 'var(--pink)';
    const h = f.fit('headline', d.words.headline, box.w, box.h * 0.6, { max: 190, min: 48, lh: s.lh, font: s.face, cap: s.cap });
    return { css: `body{background:var(--${bg});color:${fg}}.mark{color:${fg}}.rule{width:${Math.round(box.w * 0.18)}px;height:14px;border-radius:7px;background:${accent};margin-top:${Math.round(h.size * 0.3)}px}`,
      body: `<div class="safe"><div style="flex:1"></div><h1 style="font-size:${h.size}px">${s.hl(d.words.headline)}</h1><i class="rule"></i>
        ${d.words.sub ? `<p class="sub">${text(d.words.sub)}</p>` : ''}<div style="flex:1"></div>${foot(d, f, { ink: bg !== 'ink', pinkBg: bg === 'pink' })}</div>` };
  },
};

// A dark fade from the bottom of the safe zone up to just above the words, light at the top for the wordmark's sake.
function scrim(f, box, wordsH) {
  const end = (f.h - f.safe[2]) / f.h;
  const start = Math.max(0.05, end - (wordsH + 140) / f.h);
  const pct = x => `${(x * 100).toFixed(1)}%`;
  const after = f.h === 1920 ? 'rgba(22,16,12,.6) 100%' : 'rgba(22,16,12,.9) 100%';
  return `linear-gradient(180deg,rgba(22,16,12,.25) 0%,rgba(22,16,12,0) ${pct(Math.max(0.04, start - 0.2))},rgba(22,16,12,.78) ${pct(start + 0.06)},rgba(22,16,12,.88) ${pct(end)},${after})`;
}

// One layout in one size, as a page Chrome can draw.
// `look` is the text look picked for the static, or nothing for the brand book's type. With a look, its face sets the
// headline's size and its paint (outline, shadow, glow, a box behind each line) is drawn in ems, at any size.
// `tight`, when given, collects the words too long for their place ({ part, over, wide }).
export function pageHtml(d, layout, size, look = null, tight = null) {
  const f = SIZES[size];
  const ctx = brandCtx();
  // A brand with no mascot or no vouchers draws neither, whatever an older design says.
  d = { ...d, mascot: Boolean(d.mascot && mascotOf(ctx)), words: { ...d.words, voucher: ctx.capabilities.vouchers ? d.words.voucher : null } };
  // The brand look is the layouts' own type (Lilita One and Onest in the brand colours): nothing to change.
  const L = isLook(look) && lookNamed(look).group !== 'brand' ? lookNamed(look).slide : null;
  // A native look's headline stays near the size the apps draw it at (1.4 times its size in a video), not a poster's.
  const base = scaleOf(f);
  // The size is worked out with the line height the look is drawn with (the CSS below), not the brand type's.
  const s = { ...base, lh: L ? (L.box ? 1.34 : L.lineHeight) : base.lh, face: L ? L.face : 'display', cap: L && lookNamed(look).group !== 'brand' ? Math.round(L.size * 1080 * 1.4) : null,
    hl: t => (L?.box ? `<span class="bx">${text(t)}</span>` : text(t)) };
  const box = { w: f.w - f.safe[1] - f.safe[3], h: f.h - f.safe[0] - f.safe[2] };
  const fitPart = (part, ...args) => {
    const r = fit(...args);
    if (r.over || r.wide) tight?.push({ part, over: r.over, wide: r.wide });
    return r;
  };
  const frame = { ...f, ctx, fit: fitPart, blob: d.mascot && mascotReady(ctx) ? cssUrl(production.sheetPath(ctx)) : '' };
  const out = LAYOUT_HTML[layout](d, frame, s, box);
  const emoji = hasEmoji(`${drawnWords(d)}\n${d.comment?.text || ''}`);
  const faces = [...(L ? [L.face] : []), ...(emoji ? ['emoji'] : [])];
  return `<!doctype html><html><head><meta charset="utf-8"><style>${pageCss(frame, s)}
${faces.length ? `${fontFaceCss(faces, x => cssUrl(x.file))}\n` : ''}${L ? `h1,.big,.sub{${paintCss(L, null)};line-height:${L.lineHeight}}\n.sub{-webkit-text-stroke-width:0;text-shadow:none${L.box ? `;color:${light(L.box.color) ? L.box.color.slice(0, 7) : '#FFFFFF'}` : ''}}\n` : ''}${L?.box ? `.bx{${boxCss(L, null)}}\nh1,.big{line-height:1.34;margin-bottom:0.2em}\n` : ''}${emoji ? `${EMOJI_CSS}\n` : ''}${out.css}</style></head><body class="l-${layout}">${out.body}</body></html>`;
}

// ---------------------------------------------------------------- drawing
const drawing = new Set();
const SPARE = 200;
export const busy = id => drawing.has(Number(id));
// The checks run here, so the page can say at once what is missing; the drawing runs in the background (the promise).
// With cautions, a plain "Draw" waits for the team to see them; "Draw anyway" (`anyway`) draws and records who chose it.
export const ANYWAY = 'You decide: press "Draw anyway" to draw it as it is.';
export function startDraw(id, { anyway = false, userId = null } = {}) {
  const p = own(id);
  const ctx = brandCtx();
  const d = designOf(p);
  const { blocking, cautions } = checks(d, p.look);
  if (blocking.length) throw new Error(blocking.join(' '));
  if (cautions.length && !anyway) throw new Error(`Not drawn yet. ${cautions.join(' ')} ${ANYWAY}`);
  const mascot = mascotOf(ctx);
  if (d.mascot && mascot && !mascotReady(ctx)) throw new Error(`${mascot.name}'s reference sheet is missing: copy it to production/hypit/assets/${mascot.sheet}, or untick ${mascot.name}.`);
  if (!carousel.ready()) throw new Error('Drawing the statics needs Google Chrome on this machine.');
  if (drawing.has(p.id)) throw new Error('The statics are already being drawn.');
  drawing.add(p.id);
  if (cautions.length) recordOverride({ kind: 'static_draw', refId: p.id, userId, note: cautions.join(' ') });
  run(`UPDATE productions SET status = 'running', stage = 'drawing the statics', error = NULL WHERE id = ? AND brand_id = ?`, p.id, B());
  return draw(p, d).catch(() => null);
}

// Every layout in every size, in the order picked, then one zip. Free, a second or two per picture.
async function draw(p, d) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `static-${p.id}-`));
  const jobs = d.layouts.flatMap(layout => d.sizes.map(size => ({ layout, size, tag: size.replace(':', 'x') })));
  const made = [];
  try {
    for (const [i, j] of jobs.entries()) {
      run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ? AND status = ?', `drawing ${i + 1} of ${jobs.length}`, p.id, B(), 'running');
      const page = path.join(tmp, `${j.layout}-${j.tag}.html`);
      fs.writeFileSync(page, pageHtml(d, j.layout, j.size, isLook(p.look) ? p.look : null));
      // Headless Chrome now and then paints a viewport some 80 px shorter than its window, leaving the bottom of the frame
      // blank. The window is taller than the frame, and the frame is cut from its top.
      const { w, h } = SIZES[j.size];
      const png = await carousel.shoot(page, path.join(tmp, `${j.layout}-${j.tag}.png`), [w, h + SPARE], path.join(tmp, `profile-${i}`));
      const name = `stat-${p.id}-${j.layout}-${j.tag}-${crypto.randomBytes(6).toString('hex')}.jpg`;
      await sh('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', `crop=${w}:${h}:0:0`, '-q:v', '2', newFile(name)]);
      made.push({ kind: 'image', file: name, label: `${LAYOUTS[j.layout].name} ${j.size}`, mime: 'image/jpeg', layout: j.layout, ratio: j.size, suffix: `${j.layout}-${j.tag}` });
    }
    const outputs = [...made];
    if (bin('zip')) {
      const dir = path.join(tmp, 'zip');
      fs.mkdirSync(dir);
      for (const o of made) fs.copyFileSync(upFile(o.file), path.join(dir, fileName(brandCtx(), p.id, o.suffix)));
      const zipName = `stat-${p.id}-all-${crypto.randomBytes(6).toString('hex')}.zip`;
      await sh('zip', ['-j', '-q', newFile(zipName), ...fs.readdirSync(dir).sort().map(f => path.join(dir, f))]);
      outputs.push({ kind: 'zip', file: zipName, label: 'All statics (zip)', mime: 'application/zip', suffix: 'statics' });
    }
    for (const o of json(production.get(p.id).outputs, [])) dropFile(o.file);
    run(`UPDATE productions SET status = 'done', stage = NULL, error = NULL, outputs = ?, cost_usd = 0, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
      JSON.stringify(outputs), p.id, B());
    production.recordPrecedents(p.id);
    return outputs;
  } catch (e) {
    for (const o of made) dropFile(o.file);
    log(p.id, e.message);
    run(`UPDATE productions SET status = 'error', stage = NULL, error = ? WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), p.id, B());
    throw e;
  } finally {
    drawing.delete(p.id);
    // Chrome's helpers may still be closing their files for a moment.
    setTimeout(() => fs.rmSync(tmp, { recursive: true, force: true }), 2000).unref();
  }
}
