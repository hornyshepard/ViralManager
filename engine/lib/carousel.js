// Carousels: a TikTok photo post made in the platform, for a Radar photo post remade with the brand's own pictures
// (system/CONTENT-BRAIN.md, phase 3). The team brings the pictures (its own, or free-to-use ones it has the rights to)
// and the words for each slide. Each slide is drawn on this laptop by headless Chrome, in TikTok's classic text style
// (TikTok Sans, white, black outline; lib/text-looks.js) over the picture, at 1080×1440 (3:4) or 1080×1920 (9:16). Free. The sound is a TikTok sound
// added when posting. A carousel is a production of kind 'carousel'; its slides are a JSON list on the row.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { brandFile, brandFileForRead } from './brand-files.js';
import { one, run, json, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { bin } from './videopack.js';
import { fileStem } from './statics.js';
import * as production from './production.js';
import * as ledger from './ledger.js';
import { DEFAULT_LOOK, isLook, look as lookNamed, pieceLook, fontFaceCss, paintCss, boxCss, emojiHtml, hasEmoji, EMOJI_CSS } from './text-looks.js';
// A brand upload (lib/brand-files.js): upFile to read (brand 1 falls back to the old folder during the one-week window), newFile to write.
const upFile = name => brandFileForRead('uploads', path.basename(String(name)));
const newFile = name => brandFile('uploads', name);

addColumn('productions', 'slides', 'TEXT');
addColumn('productions', 'frame', 'TEXT');

export const SLIDES_MAX = 35; // TikTok takes up to 35 pictures in a photo post
export const FRAMES = { '3:4': [1080, 1440], '9:16': [1080, 1920] };
export const FITS = { auto: 'Auto', fill: 'Fill the frame', fit: 'Whole picture' };
export const PLACES = { middle: 'Middle', top: 'Top', bottom: 'Bottom' };
const log = (...a) => console.log('[carousel]', ...a);

// `look` is the slide's own text look (lib/text-looks.js), when the team picked one for it; else the carousel's.
const blank = () => ({ file: null, w: null, h: null, text: '', credit: '', ai: false, fit: 'auto', place: 'middle' });
export const slidesOf = p => (json(p?.slides, []) || []).map(s => ({ ...blank(), ...s }));
const frameOf = p => (FRAMES[p?.frame] ? p.frame : '3:4');
const saveSlides = (id, slides) => run('UPDATE productions SET slides = ? WHERE id = ? AND brand_id = ?', JSON.stringify(slides), id, B());
// Any change after a render makes the carousel a draft again: the last render stays until the next one replaces it.
const edited = id => run(`UPDATE productions SET status = 'draft', stage = NULL, error = NULL WHERE id = ? AND brand_id = ? AND status IN ('done', 'error')`, id, B());

function own(id) {
  const p = production.get(id);
  if (!p || p.kind !== 'carousel') throw new Error('This carousel does not exist.');
  if (p.status === 'running') throw new Error('The slides are being drawn. Wait a few seconds.');
  return p;
}

// ---------------------------------------------------------------- making one
// From a Radar save: as many slides as its photo post had (up to the maximum), or the slides of an adaptation written
// in detail as a carousel, with its on-screen words already in them. Without a save: `count` empty slides.
export function create({ radarItemId = null, adaptation = null, count = null, title = '', userId = null } = {}) {
  const item = radarItemId ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(radarItemId), B()) : null;
  if (radarItemId && !item) throw new Error('This save does not exist.');
  const found = item && adaptation !== null && adaptation !== '' ? production.adaptationOf(item, adaptation) : null;
  const pack = json(item?.pack, null);
  const beats = found?.adaptation?.timed_beats || [];
  const n = Math.min(SLIDES_MAX, Math.max(1, Math.round(Number(count)) || beats.length || (pack?.kind === 'photo' ? pack.slides_total : 0) || 6));
  const slides = Array.from({ length: n }, (_, i) => ({ ...blank(), text: String(beats[i]?.on_screen || '').trim().slice(0, 300) }));
  const name = String(title || '').trim().slice(0, 120) || found?.adaptation.title
    || (json(item?.analysis, null)?.format_name ? `${json(item.analysis).format_name}, ${brandCtx().core.name} version` : 'Carousel');
  const id = Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, adaptation, title, brief, slides, frame, status, created_by)
    VALUES (?, 'carousel', ?, ?, ?, ?, ?, '3:4', 'draft', ?)`, B(), item?.id ?? null, found ? Number(adaptation) : null, name,
  found ? JSON.stringify(found.adaptation) : null, JSON.stringify(slides), userId).lastInsertRowid);
  if (found) production.recordPick('carousel', id, { shown: found.analysis.adaptations, chosen: Number(adaptation), what: x => x?.title || x?.hook, userId, extra: { radar_item: item.id } });
  return id;
}

// ---------------------------------------------------------------- pictures
// A picture from the upload form: an iPhone HEIC becomes a JPEG (sips on macOS, heif-convert from libheif-examples on
// Linux), then its size is read. The statics (lib/statics.js) read their pictures the same way.
const sh = (cmd, args, timeout = 60000) => new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout },
  (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`)) : resolve(stdout))));

export const HEIC_MISSING = 'This machine cannot convert HEIC pictures: it needs sips (macOS) or heif-convert (Linux: apt install libheif-examples). Export the picture as JPEG instead.';
export const heicTool = (find = bin) => (find('sips') ? 'sips' : find('heif-convert') ? 'heif-convert' : null);

export async function readPicture(file) {
  let f = file.path;
  if (/hei[cf]/i.test(file.mimetype) || /\.hei[cf]$/i.test(file.originalname || '')) {
    const tool = heicTool();
    if (!tool) throw new Error(HEIC_MISSING);
    const stem = f.replace(/\.[^.]+$/, '');
    const jpg = `${stem}.jpg`;
    await sh(tool, tool === 'sips' ? ['-s', 'format', 'jpeg', f, '--out', jpg] : ['-q', '92', f, jpg]);
    if (tool === 'heif-convert') {
      // It numbers the pictures of a file that holds several (name-1.jpg) and may write a depth map beside them.
      const dir = path.dirname(f), base = path.basename(stem);
      if (!fs.existsSync(jpg) && fs.existsSync(`${stem}-1.jpg`)) fs.renameSync(`${stem}-1.jpg`, jpg);
      for (const x of fs.readdirSync(dir)) if (x.startsWith(`${base}-`)) fs.rmSync(path.join(dir, x), { force: true });
    }
    fs.rmSync(f, { force: true });
    f = jpg;
  }
  const { width, height } = await production.probe(f);
  return { file: path.basename(f), w: width, h: height };
}
const dropFile = name => { if (name) fs.rmSync(newFile(path.basename(name)), { force: true }); };

// Several pictures at once, in the order chosen: they fill the empty slides first, then come after the last one.
export async function addPictures(id, files = []) {
  const p = own(id);
  const slides = slidesOf(p);
  let placed = 0;
  const refused = [];
  for (const f of files) {
    try {
      const pic = await readPicture(f);
      const k = slides.findIndex(s => !s.file);
      if (k >= 0) Object.assign(slides[k], pic);
      else if (slides.length < SLIDES_MAX) slides.push({ ...blank(), ...pic });
      else { dropFile(pic.file); refused.push(`${f.originalname || 'a picture'}: a photo post takes ${SLIDES_MAX} pictures at most`); continue; }
      placed++;
    } catch (e) {
      dropFile(f.filename || f.path);
      refused.push(`${f.originalname || 'a picture'}: ${e.message}`);
    }
  }
  saveSlides(p.id, slides);
  if (placed) edited(p.id);
  return { placed, refused };
}

export async function replacePicture(id, n, file) {
  const p = own(id);
  const slides = slidesOf(p);
  if (!slides[n]) { dropFile(file?.filename); throw new Error('This slide does not exist.'); }
  let pic;
  try { pic = await readPicture(file); } catch (e) { dropFile(file.filename || file.path); throw e; }
  dropFile(slides[n].file);
  Object.assign(slides[n], pic, slides[n].generated ? { generated: null, ai: false } : {});
  saveSlides(p.id, slides);
  edited(p.id);
}

// An AI picture made in the platform (lib/pictures.js) is meant for one slide, which may move while it is made: the
// slide gets a key of its own, kept through moves. The picture fills that slide, replacing what was there, and stays
// marked AI. A slide removed meanwhile gets its picture back as a new last slide, so nothing paid is lost.
export function slideKey(id, n) {
  const p = production.get(id);
  const slides = p?.kind === 'carousel' ? slidesOf(p) : [];
  if (!slides[n]) throw new Error('This slide does not exist.');
  slides[n].key ||= crypto.randomBytes(6).toString('hex');
  saveSlides(p.id, slides);
  return slides[n].key;
}
export function setGenerated(id, key, pic) {
  const p = production.get(id);
  if (p?.kind !== 'carousel') throw new Error('This carousel does not exist.');
  const slides = slidesOf(p);
  let s = slides.find(x => x.key === key);
  if (!s) {
    if (slides.length >= SLIDES_MAX) throw new Error('The slide was removed and the carousel is full.');
    s = { ...blank(), key };
    slides.push(s);
  }
  if (s.file !== pic.file) dropFile(s.file);
  Object.assign(s, pic, { ai: true });
  saveSlides(p.id, slides);
  edited(p.id);
}

// The picture check of one slide (lib/finals.js), found by its key as setGenerated does; a slide removed meanwhile is skipped.
export function setCheck(id, key, check) {
  const p = production.get(id);
  if (p?.kind !== 'carousel') throw new Error('This carousel does not exist.');
  const slides = slidesOf(p);
  const s = slides.find(x => x.key === key);
  if (!s) return;
  s.check = check;
  saveSlides(p.id, slides);
}

// ---------------------------------------------------------------- words and order
const clean = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
// The whole form: each slide's words, credit, AI tick, fit and place, the frame and the title.
export function save(id, body = {}, userId = null) {
  const p = own(id);
  const was = slidesOf(p);
  const slides = slidesOf(p).map((s, i) => ({ ...s,
    text: clean(body[`text_${i}`] ?? s.text, 300), credit: clean(body[`credit_${i}`] ?? s.credit, 200),
    ai: s.generated ? true : body[`text_${i}`] === undefined ? s.ai : body[`ai_${i}`] === '1',
    fit: Object.hasOwn(FITS, body[`fit_${i}`]) ? body[`fit_${i}`] : s.fit,
    place: Object.hasOwn(PLACES, body[`place_${i}`]) ? body[`place_${i}`] : s.place,
    look: body[`look_${i}`] === undefined ? s.look : isLook(body[`look_${i}`]) ? body[`look_${i}`] : undefined }));
  const frame = FRAMES[body.frame] ? body.frame : frameOf(p);
  const title = clean(body.title, 120) || p.title;
  run('UPDATE productions SET slides = ?, frame = ?, title = ? WHERE id = ? AND brand_id = ?', JSON.stringify(slides), frame, title, p.id, B());
  edited(p.id);
  try {   // the write is done: a ledger fault never reaches the caller
    const changes = [];
    slides.forEach((s, i) => { for (const f of SLIDE_FIELDS) if (!(f === 'ai' && s.generated) && (was[i][f] ?? null) !== (s[f] ?? null)) changes.push({ field: `slides[${i}].${f}`, before: was[i][f] ?? null, after: s[f] ?? null }); });
    if (frameOf(p) !== frame) changes.push({ field: 'frame', before: frameOf(p), after: frame });
    if (p.title !== title) changes.push({ field: 'title', before: p.title ?? null, after: title });
    if (changes.length) ledger.record({ userId }, { kind: 'change', action: 'edit', subject: { type: 'carousel', id: p.id }, payload: { changes } });
  } catch { /* see above */ }
}
const SLIDE_FIELDS = ['text', 'credit', 'ai', 'fit', 'place', 'look'];

// One slide's text look (lib/look-choice.js); nothing goes back to the carousel's own look.
export function setSlideLook(id, n, look = null, userId = null) {
  const p = own(id);
  const slides = slidesOf(p);
  if (!slides[n]) throw new Error('This slide does not exist.');
  const was = slides[n].look ?? null;
  if (isLook(look)) slides[n].look = look; else delete slides[n].look;
  saveSlides(p.id, slides);
  edited(p.id);
  if (was !== (slides[n].look ?? null)) ledger.record({ userId }, { kind: 'change', action: 'edit', subject: { type: 'carousel', id: p.id }, payload: { changes: [{ field: `slides[${n}].look`, before: was, after: slides[n].look ?? null }] } });
}

// Written slides (lib/daily-set.js): slide i gets the text and background description (bg) of slides[i]; its other
// fields stay. Slides past the list are left as they are.
export function fillSlides(id, slides = []) {
  const p = own(id);
  const out = slidesOf(p);
  slides.slice(0, out.length).forEach((s, i) => Object.assign(out[i], { text: clean(s?.text, 300), bg: clean(s?.bg, 300) }));
  saveSlides(p.id, out);
  edited(p.id);
}
// Whether every slide has its picture, so the slides can be drawn now.
export const drawable = p => p?.kind === 'carousel' && p.status !== 'running' && ready() && slidesOf(p).every(s => s.file && fs.existsSync(upFile(s.file)));

// The ledger's order of slides: each slide's position before the change, in its new place ('new' for an added one).
export function move(id, n, dir, userId = null) {
  const p = own(id);
  const slides = slidesOf(p);
  const to = n + (dir === 'up' ? -1 : 1);
  if (!slides[n] || !slides[to]) return;
  const order = slides.map((_, i) => i);
  [slides[n], slides[to]] = [slides[to], slides[n]];
  saveSlides(p.id, slides);
  edited(p.id);
  const after = [...order];
  [after[n], after[to]] = [after[to], after[n]];
  ledger.record({ userId }, { kind: 'change', action: 'reorder', subject: { type: 'carousel', id: p.id }, payload: { before: order, after } });
}

export function remove(id, n, userId = null) {
  const p = own(id);
  const slides = slidesOf(p);
  if (!slides[n]) return;
  if (slides.length === 1) throw new Error('A carousel keeps at least one slide.');
  dropFile(slides[n].file);
  const before = slides.map((_, i) => i), text = slides[n].text || '';
  slides.splice(n, 1);
  saveSlides(p.id, slides);
  edited(p.id);
  ledger.record({ userId }, { kind: 'change', action: 'remove', subject: { type: 'carousel', id: p.id }, payload: { before, after: before.filter(i => i !== n), removed_text: String(text).slice(0, 300) } });
}

export function addSlide(id, userId = null) {
  const p = own(id);
  const slides = slidesOf(p);
  if (slides.length >= SLIDES_MAX) throw new Error(`A photo post takes ${SLIDES_MAX} pictures at most.`);
  const before = slides.map((_, i) => i);
  slides.push(blank());
  saveSlides(p.id, slides);
  edited(p.id);
  ledger.record({ userId }, { kind: 'change', action: 'add', subject: { type: 'carousel', id: p.id }, payload: { before, after: [...before, 'new'] } });
}

// ---------------------------------------------------------------- drawing
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The picture fills the frame when its shape is close to the frame's (it loses at most a sliver), else it shows whole
// on black, the way TikTok shows a wide picture in a photo post.
export function fitOf(s, [w, h]) {
  if (s.fit === 'fill' || s.fit === 'fit') return s.fit;
  if (!s.w || !s.h) return 'fit';
  return Math.abs((s.w / s.h) / (w / h) - 1) <= 0.15 ? 'fill' : 'fit';
}
// Text blocks are separated by an empty line. One block sits at the slide's place; two or more spread top to bottom.
export function blocksOf(s) {
  const blocks = String(s.text || '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const at = blocks.length === 1 ? [{ top: 18, middle: 50, bottom: 80 }[s.place] || 50]
    : blocks.map((_, i) => Math.round(15 + (70 * i) / (blocks.length - 1)));
  const longest = Math.max(0, ...blocks.map(b => b.length));
  const size = longest <= 40 ? 68 : longest <= 80 ? 60 : longest <= 140 ? 52 : 44;
  return blocks.map((text, i) => ({ text, top: at[i], size }));
}

// The words are in the slide's text look (lib/text-looks.js): the slide's own when the team picked one, else the
// carousel's, by default TikTok Classic in TikTok Sans itself (the file in public/fonts, so Chrome does not fall back to
// Helvetica); the brand look (Lilita One) by default when the carousel is "Branded". The outline is painted under the
// letters, as TikTok draws it; a look with a box puts each line on it; emoji are drawn in Noto Color Emoji, without the
// outline. A native look's face sets its size against TikTok Sans (a script runs larger, a monospace smaller).
const cssUrl = file => pathToFileURL(file).href.replace(/['"()\\\s]/g, c => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
const fontUrl = f => cssUrl(f.file);
export function slideHtml(s, frame = '3:4', src = '', look = DEFAULT_LOOK) {
  const [w, h] = FRAMES[frame] || FRAMES['3:4'];
  const fit = fitOf(s, [w, h]) === 'fill' ? 'cover' : 'contain';
  const L = lookNamed(isLook(s.look) ? s.look : look);
  const part = L.slide;
  const scale = L.group === 'brand' ? 1 : part.size / 0.067;
  const blocks = blocksOf(s).map(b => ({ ...b, size: Math.round(b.size * scale) }));
  const size = blocks[0]?.size || 68;
  const emoji = hasEmoji(s.text);
  const words = t => (part.box ? `<span class="bx">${emojiHtml(t)}</span>` : emojiHtml(t));
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaceCss([part.face, ...(emoji ? ['emoji'] : [])], fontUrl)}
html,body{margin:0;width:${w}px;height:${h}px;background:#000;overflow:hidden}body{position:relative}
img{position:absolute;inset:0;width:${w}px;height:${h}px;object-fit:${fit}}
.t{position:absolute;left:6%;width:88%;text-align:center;transform:translateY(-50%);white-space:pre-line;overflow-wrap:break-word;line-height:${part.lineHeight || 1.12};
${paintCss(part, size)}}
${part.box ? `.bx{${boxCss(part, size)}}\n` : ''}${emoji ? `${EMOJI_CSS}\n` : ''}</style></head><body>${src ? `<img src="${esc(src)}" alt="">` : ''}${blocks.map(b => `<div class="t" style="top:${b.top}%;font-size:${b.size}px">${words(b.text)}</div>`).join('')}</body></html>`;
}

const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
const LINUX_CHROME = ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser'];
// Ubuntu's Chromium is a snap: it has a /tmp of its own and cannot read the slide pages written to ours, so it is
// skipped (the doctor says so). Its /usr/bin/chromium-browser is a small script that starts the snap.
const isSnap = p => { try { return fs.realpathSync(p).startsWith('/snap/') || (fs.statSync(p).size < 8192 && fs.readFileSync(p, 'utf8').includes('/snap/')); } catch { return false; } };
export const snapChrome = () => LINUX_CHROME.map(n => bin(n)).find(p => p && isSnap(p)) || null;
export const chromePath = () => (process.env.ENGINE_CHROME && fs.existsSync(process.env.ENGINE_CHROME) ? process.env.ENGINE_CHROME : null)
  || CHROME.find(f => fs.existsSync(f)) || LINUX_CHROME.map(n => bin(n)).find(p => p && !isSnap(p)) || null;
// Chrome will not start as root with its sandbox on. The engine should run as its own user (system/DEPLOY.md); when it
// runs as root anyway, or ENGINE_CHROME_NO_SANDBOX=1 says the host cannot give Chrome a sandbox (a container, or
// Ubuntu 24.04 blocking the user namespaces a Chrome without an AppArmor profile needs), the sandbox is turned off.
// Acceptable here only because Chrome opens nothing but the slide pages this engine wrote, never a website.
export const noSandbox = (uid = process.getuid?.()) => uid === 0 || process.env.ENGINE_CHROME_NO_SANDBOX === '1';
export const ready = () => Boolean(chromePath());

// One screenshot of a local page. Chrome draws it on load, then does not always exit by itself, so the file is waited
// for and the whole process group is stopped once its size stops changing. Each slide gets its own empty profile.
// The statics (lib/statics.js) are drawn the same way.
export function shoot(page, out, [w, h], profile) {
  return new Promise((resolve, reject) => {
    const child = spawn(chromePath(), [...(noSandbox() ? ['--no-sandbox'] : []), '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--no-first-run',
      '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--mute-audio', `--user-data-dir=${profile}`,
      `--window-size=${w},${h}`, `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'ignore', detached: true });
    let last = -1;
    const t0 = Date.now();
    const stop = () => { clearInterval(timer); try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
    const timer = setInterval(() => {
      const size = fs.existsSync(out) ? fs.statSync(out).size : 0;
      if (size > 0 && size === last) { stop(); resolve(out); } else if (Date.now() - t0 > 30000) { stop(); reject(new Error('Chrome did not draw the slide within 30 s.')); }
      last = size;
    }, 150);
    child.on('error', e => { stop(); reject(new Error(`Chrome could not start: ${e.message}`)); });
  });
}

const SPARE = 160;
const drawing = new Set();
export const busy = id => drawing.has(Number(id));
// Every slide is drawn, then they are put in one zip. Free, a second or two per slide. The checks run here, so the
// page can say at once what is missing; the drawing runs in the background (the returned promise).
export function startRender(id) {
  const p = own(id);
  const slides = slidesOf(p);
  const missing = slides.map((s, i) => (s.file && fs.existsSync(upFile(s.file)) ? null : i + 1)).filter(Boolean);
  if (missing.length) throw new Error(`${missing.length === 1 ? 'Slide' : 'Slides'} ${missing.join(', ')} ${missing.length === 1 ? 'has' : 'have'} no picture yet.`);
  if (!ready()) throw new Error('Drawing the slides needs Google Chrome on this machine.');
  if (drawing.has(p.id)) throw new Error('The slides are already being drawn.');
  drawing.add(p.id);
  run(`UPDATE productions SET status = 'running', stage = 'drawing the slides', error = NULL WHERE id = ? AND brand_id = ?`, p.id, B());
  return draw(p, slides).catch(() => null);
}

async function draw(p, slides) {
  const frame = frameOf(p);
  const size = FRAMES[frame];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `carousel-${p.id}-`));
  const made = [];
  try {
    for (const [i, s] of slides.entries()) {
      run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ? AND status = ?', `drawing slide ${i + 1} of ${slides.length}`, p.id, B(), 'running');
      const page = path.join(tmp, `slide-${i + 1}.html`);
      fs.writeFileSync(page, slideHtml(s, frame, pathToFileURL(upFile(s.file)).href, pieceLook(p)));
      // Headless Chrome now and then leaves the last strip of the window blank, so the window is taller than the slide and
      // the slide is cut from its top (as lib/statics.js does).
      const png = await shoot(page, path.join(tmp, `slide-${i + 1}.png`), [size[0], size[1] + SPARE], path.join(tmp, `profile-${i + 1}`));
      const name = `car-${p.id}-${String(i + 1).padStart(2, '0')}-${crypto.randomBytes(6).toString('hex')}.jpg`;
      await sh('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', `crop=${size[0]}:${size[1]}:0:0`, '-q:v', '2', newFile(name)]);
      made.push({ kind: 'image', file: name, label: `Slide ${i + 1}`, mime: 'image/jpeg', slide: i + 1 });
    }
    const outputs = [...made];
    if (bin('zip')) {
      const dir = path.join(tmp, 'zip');
      fs.mkdirSync(dir);
      const stem = fileStem(brandCtx());
      for (const o of made) fs.copyFileSync(upFile(o.file), path.join(dir, `${stem}-${p.id}-slide-${String(o.slide).padStart(2, '0')}.jpg`));
      const zipName = `car-${p.id}-all-${crypto.randomBytes(6).toString('hex')}.zip`;
      await sh('zip', ['-j', '-q', newFile(zipName), ...fs.readdirSync(dir).sort().map(f => path.join(dir, f))]);
      outputs.push({ kind: 'zip', file: zipName, label: 'All slides (zip)', mime: 'application/zip' });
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

// ---------------------------------------------------------------- the video version
// A TikTok photo post cannot take an uploaded sound file, so a carousel with the team's own song is posted as a
// video: the drawn slides one after another, each for the same time, at 1080×1920 on black, then the song mixed in
// (production.mixSong, as for any video). Free, here. Drawing the slides again drops the old video.
export const SECONDS = [1.5, 2, 2.5, 3, 4];
const videoing = new Set();
export const MOTIONS = ['none', 'panzoom'];
const FIT = 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black';
// The ffmpeg arguments for the video. 'none': the concat list (list.txt) as today. 'panzoom': one looped input per
// slide; even slides zoom in to the centre, odd slides pan left to right at full zoom, joined with concat.
export function videoArgs(slides, { seconds = 2.5, motion = 'none', out, list } = {}) {
  const tail = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', out];
  if (motion !== 'panzoom') {
    return ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list,
      '-vf', `${FIT},fps=30,format=yuv420p`, '-t', String(seconds * slides.length), ...tail];
  }
  const frames = Math.round(seconds * 30);
  const step = 0.08 / frames;
  const chains = slides.map((_, i) => {
    // trim to one frame first: zoompan makes `frames` pictures from every input frame
    const zoom = i % 2 === 0
      ? `z='min(zoom+${step},1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`
      : `z='1.08':x='(iw-iw/zoom)*on/${Math.max(frames - 1, 1)}':y='ih/2-(ih/zoom/2)'`;
    return `[${i}:v]${FIT},scale=2160:-1,trim=end_frame=1,zoompan=${zoom}:d=${frames}:s=1080x1920:fps=30,setsar=1,format=yuv420p[v${i}]`;
  });
  const join = `${slides.map((_, i) => `[v${i}]`).join('')}concat=n=${slides.length}:v=1:a=0[v]`;
  return ['-v', 'error', '-y', ...slides.flatMap(f => ['-loop', '1', '-t', String(seconds), '-i', f]),
    '-filter_complex', [...chains, join].join(';'), '-map', '[v]', ...tail];
}
export async function makeVideo(id, { seconds = 2.5, motion = 'none' } = {}) {
  const p = production.get(id);
  if (!p || p.kind !== 'carousel') throw new Error('This carousel does not exist.');
  const slides = json(p.outputs, []).filter(o => o.slide);
  if (p.status !== 'done' || !slides.length) throw new Error('Draw the slides first.');
  if (videoing.has(p.id)) throw new Error('The video is already being made.');
  const each = SECONDS.includes(Number(seconds)) ? Number(seconds) : 2.5;
  videoing.add(p.id);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `carousel-video-${p.id}-`));
  try {
    const list = path.join(tmp, 'list.txt');
    // The concat demuxer needs the last picture twice, or it is shown for one frame only.
    const lines = slides.map(o => `file '${upFile(o.file)}'\nduration ${each}`);
    fs.writeFileSync(list, [...lines, `file '${upFile(slides.at(-1).file)}'`].join('\n'));
    const name = `car-${p.id}-video-${crypto.randomBytes(6).toString('hex')}.mp4`;
    await sh('ffmpeg', videoArgs(slides.map(o => upFile(o.file)),
      { seconds: each, motion: motion === 'panzoom' ? 'panzoom' : 'none', out: newFile(name), list }), 300000);
    const now = production.get(p.id);
    const kept = json(now.outputs, []).filter(o => o.kind !== 'video' || (dropFile(o.file), false));
    run('UPDATE productions SET outputs = ?, duration = ? WHERE id = ? AND brand_id = ?',
      JSON.stringify([...kept, { kind: 'video', file: name, label: 'Video version', mime: 'video/mp4', seconds: each }]), each * slides.length, p.id, B());
    if (now.song_kind === 'file' && now.song_file) await production.mixSong(p.id);
    return name;
  } finally {
    videoing.delete(p.id);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
export const videoBusy = id => videoing.has(Number(id));

export const credits = p => slidesOf(p).map((s, i) => (s.credit ? `Slide ${i + 1}: ${s.credit}` : null)).filter(Boolean);
export const anyAi = p => slidesOf(p).some(s => s.ai);
