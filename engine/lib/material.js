// The team's material in the adaptation chat (5 Oct 2026): photos, videos and sound files sent with a message.
// Claude sees them (a photo itself, six frames of a video, a sound file by its name and length) and places them in its
// plan as `media`: which file, when, where on the frame and how loud. They go ON TOP of the footage the video is made
// from (the original video, the team's own footage or AI footage), which stays: a picture in a card over it, a full-frame
// cut-in only when the team asks, a sound mixed over its own sound. Rendered by Hypit on this laptop (hypit-source.js
// layer parts), so it costs nothing.
// Each file gets a number per save, M1, M2…, so the team and Claude can name it in the chat. The files belong to the
// chat: deleting a production keeps them, deleting the save removes them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { brandFile, brandFileForRead } from './brand-files.js';
import { bin, photoPostId } from './videopack.js';
import * as clean from './clean.js';
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import { probe, pictureFor } from './production.js';
import { MATERIAL, oneCopy } from './claude.js';
import * as song from './song.js';
import { LAYER_FONTS } from './text-looks.js';

db.exec(`CREATE TABLE IF NOT EXISTS adapt_files (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, message_id INTEGER, n INTEGER NOT NULL, kind TEXT NOT NULL,
  file TEXT NOT NULL, name TEXT, mime TEXT, meta TEXT, user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

export const FILES_MAX = 4;
export const FILE_MAX_MB = 300;
// What Claude is shown per answer: the newest files of the save.
export const SHOWN_MAX = 8;
export const VOLUMES = { low: 0.35, normal: 0.7, high: 1 };
const PHOTO = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const VIDEO = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm' };

export const kindOf = file => (PHOTO[file?.mimetype] ? 'photo' : VIDEO[file?.mimetype] ? 'video' : song.audioExt(file) ? 'audio' : null);
export const extOf = file => PHOTO[file?.mimetype] || VIDEO[file?.mimetype] || song.audioExt(file) || '';
export const fileName = file => `mat-${crypto.randomBytes(12).toString('hex')}${extOf(file)}`;
export const ref = n => `M${n}`;
export const ACCEPT = [...Object.keys(PHOTO), ...Object.keys(VIDEO), 'audio/*', '.mp3', '.m4a', '.wav', '.aac'].join(',');

const tenths = v => Math.round(Number(v) * 10) / 10;
const dropAll = files => { for (const f of files || []) fs.rmSync(f.path, { force: true }); };

// The files multer kept, checked one by one: each must hold a picture or a sound. Returns the rows to store; on a bad
// file every file of the message is deleted and the error says which one.
export async function inspect(files = []) {
  if (files.length > FILES_MAX) { dropAll(files); throw new Error(`Send at most ${FILES_MAX} files with one message.`); }
  const out = [];
  for (const f of files) {
    const kind = kindOf(f);
    const name = String(f.originalname || path.basename(f.path)).slice(0, 120);
    try {
      if (!kind) throw new Error('send a photo (JPG, PNG, WebP), a video (MP4, MOV, WebM) or a sound (MP3, M4A, WAV, AAC)');
      let meta;
      if (kind === 'audio') {
        const info = await song.audioInfo(f.path);
        if (!info.audio) throw new Error('it has no sound in it');
        meta = { duration: tenths(info.duration), audio: true };
      } else {
        await mustBe(kind, f.path);
        const m = await probe(f.path);
        if (kind === 'video' && m.duration < 0.5) throw new Error('the video is shorter than half a second');
        meta = { width: m.width, height: m.height, ...(kind === 'video' ? { duration: tenths(m.duration), audio: m.audio } : {}),
          ...(kind === 'photo' ? { alpha: await hasAlpha(f.path) } : {}) };
      }
      out.push({ kind, file: path.basename(f.path), name, mime: f.mimetype, meta });
    } catch (e) {
      dropAll(files);
      throw new Error(`${name}: ${e.message.replace(/^No picture found in the file\.$/, 'no picture found in it')}.`);
    }
  }
  return out;
}

// A PNG or WebP with transparency (a logo, a sticker): it sits on the video without a card behind it.
// ffprobe opens almost anything (a text file is a "tty" video; any file named .png is a PNG to it): a photo must be a
// JPEG, PNG or WebP picture and a video an MP4, MOV or WebM file, and its first picture must decode.
const PHOTO_CODECS = ['mjpeg', 'png', 'webp'];
const VIDEO_FORMATS = /mov|mp4|webm|matroska/;
const tool = (cmd, args) => new Promise(resolve => execFile(bin(cmd) || cmd, args, { timeout: 60000, maxBuffer: 8 * 1024 * 1024 },
  (err, stdout) => resolve(err ? null : String(stdout))));
async function mustBe(kind, file) {
  let out = null;
  try { out = JSON.parse(await tool('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name:format=format_name', '-of', 'json', file])); } catch { /* below */ }
  const codec = out?.streams?.[0]?.codec_name;
  const known = kind === 'photo' ? PHOTO_CODECS.includes(codec) : Boolean(codec) && VIDEO_FORMATS.test(out?.format?.format_name || '');
  const decodes = known && (await tool('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-frames:v', '1', '-f', 'null', '-'])) !== null;
  if (!decodes) throw new Error(kind === 'photo' ? 'it is not a JPG, PNG or WebP picture' : 'it is not an MP4, MOV or WebM video');
}
const ALPHA = /^(rgba|bgra|argb|abgr|ya|yuva|gbrap|pal8)/;
const hasAlpha = file => new Promise(resolve => execFile(bin('ffprobe') || 'ffprobe',
  ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt', '-of', 'csv=p=0', file], { timeout: 30000 },
  (err, stdout) => resolve(!err && ALPHA.test(String(stdout).trim()))));

// Stored with the message they came with, numbered after the save's earlier files. Called inside the message's transaction.
export function attach(itemId, messageId, userId, rows) {
  const last = one('SELECT COALESCE(MAX(n), 0) AS n FROM adapt_files WHERE radar_item_id = ? AND brand_id = ?', itemId, B()).n;
  rows.forEach((r, k) => run(`INSERT INTO adapt_files (brand_id, radar_item_id, message_id, n, kind, file, name, mime, meta, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), itemId, messageId, last + k + 1, r.kind, r.file, r.name, r.mime, JSON.stringify(r.meta), userId));
}

export const forItem = itemId => all('SELECT * FROM adapt_files WHERE radar_item_id = ? AND brand_id = ? ORDER BY n', itemId, B()).map(f => ({ ...f, ref: ref(f.n), meta: json(f.meta, {}) }));
// A brand upload (lib/brand-files.js): upFile to read (brand 1 falls back to the old folder during the one-week window), newFile to write.
const upFile = name => brandFileForRead('uploads', path.basename(String(name)));
const newFile = name => brandFile('uploads', name);
export const fileOf = (itemId, name) => one('SELECT * FROM adapt_files WHERE radar_item_id = ? AND brand_id = ? AND file = ?', itemId, B(), path.basename(String(name)));

// Deleting a save removes its material.
export function removeFor(itemId) {
  for (const f of all('SELECT file FROM adapt_files WHERE radar_item_id = ? AND brand_id = ?', itemId, B())) fs.rmSync(newFile(path.basename(f.file)), { force: true });
  run('DELETE FROM adapt_files WHERE radar_item_id = ? AND brand_id = ?', itemId, B());
}

// One line per file, as Claude and the pages name it: "M2 · video · 4.2 s, with sound · 1080×1920 · take2.mov".
export function describe(f) {
  const m = f.meta || {};
  return [f.ref, f.kind, m.duration ? `${m.duration} s${f.kind === 'video' ? (m.audio ? ', with sound' : ', silent') : ''}` : '',
    m.width && m.height ? `${m.width}×${m.height}` : '', m.alpha ? 'transparent background (a logo or sticker)' : '', `"${f.name}"`].filter(Boolean).join(' · ');
}

// What Claude sees: the newest files, with an image for each photo and video, attached after `offset` other images.
export async function forClaude(itemId, offset = 0) {
  const list = forItem(itemId).slice(-SHOWN_MAX);
  const images = [];
  const lines = [];
  for (const f of list) {
    let seen = '';
    if (f.kind !== 'audio') {
      try {
        images.push(...await pictureFor(upFile(f.file), f.kind, f.meta.duration || 1));
        seen = f.kind === 'photo' ? ` (attached image ${offset + images.length})` : ` (attached image ${offset + images.length}: six frames of it)`;
      } catch { seen = ' (could not be shown)'; }
    }
    lines.push(`${describe(f)}${seen}`);
  }
  return { list: list.map(f => ({ ref: f.ref, kind: f.kind, name: f.name, meta: f.meta })), images, lines };
}

// ---------------------------------------------------------------- placing the material in a production
// The plan's media items, timed to the production's length (`duration`): the plan's times are in its own timeline (its
// pacing), scaled like the words. A video or a sound plays from `from_s` and stops when it runs out. A file that is gone
// is left out, and said in the log. Words (kind "text") need no file. On a still picture (`still`), every picture and
// word stays for the whole length: a picture shows everything at once.
const place = m => ({ box: m.box || null, ...(m.over?.length ? { over: m.over } : {}), position: MATERIAL.positions.includes(m.position) ? m.position : 'center', size: MATERIAL.sizes.includes(m.size) ? m.size : 'medium' });
export function layersFor(itemId, ad, duration, { still = false } = {}) {
  const media = oneCopy(ad?.media || []);
  if (!itemId || !media.length || !(duration > 0)) return [];
  const files = new Map(forItem(itemId).map(f => [f.ref, f]));
  const planned = Number(ad?.pacing?.duration_s) || duration;
  const k = planned > 0 ? duration / planned : 1;
  const span = (m, length = null, from = 0, whole = still) => {
    if (whole) return [0, duration];
    const start = tenths(Math.min(Math.max(0, (Number(m.start) || 0) * k), Math.max(0, duration - 0.5)));
    let end = m.end === null || m.end === undefined || m.end === '' ? duration : Number(m.end) * k;
    if (length) end = Math.min(end, start + (length - from));
    return [start, tenths(Math.min(duration, end))];
  };
  const out = [];
  for (const m of media) {
    if (m.kind === 'text') {
      const [start, end] = span(m);
      if (end - start >= 0.3 && String(m.text || '').trim()) out.push({ kind: 'text', text: String(m.text).trim(), start, end, ...place(m),
        color: m.color || '#FFFFFF', bg: m.bg || '', align: m.align || 'center', outline: m.outline === true, ...(LAYER_FONTS.includes(m.font) ? { font: m.font } : {}) });
      continue;
    }
    const f = files.get(m.ref);
    if (!f || !fs.existsSync(upFile(f.file))) { console.log('[material]', itemId, m.ref, 'is missing: left out'); continue; }
    const length = f.meta.duration || null;
    const from = f.kind === 'photo' ? 0 : Math.max(0, Math.min(Number(m.from_s) || 0, Math.max(0, (length || 0) - 0.5)));
    // A sound keeps its own timing on a still picture too.
    const [start, end] = span(m, length, from, still && f.kind !== 'audio');
    if (!(end - start >= 0.3)) continue;
    const audible = f.kind === 'audio' || (f.kind === 'video' && f.meta.audio && m.sound === true);
    out.push({ ref: f.ref, kind: f.kind, file: path.basename(f.file), name: f.name, width: f.meta.width || null, height: f.meta.height || null,
      length, start, end, from: tenths(from), ...place(m), bg: m.over?.length ? m.bg || '' : '', style: MATERIAL.styles.includes(m.style) ? m.style : f.meta.alpha ? 'plain' : 'card',
      sound: audible, gain: audible ? VOLUMES[m.volume] || VOLUMES.normal : 0 });
  }
  return out;
}

// The layers' files copied into a Hypit project's assets; `src` is relative to its Source. Words with a background get
// a small square of that colour (`bgSrc`), stretched over their box to cover what was there.
const ffmpegColor = hex => `0x${String(hex).replace('#', '')}`;
export function copyInto(layers, assetsDir) {
  return layers.map((l, i) => {
    if (l.kind === 'text' || (l.over?.length && l.bg && !l.cleared)) {
      if (!l.bg) return l;
      const name = `layer-${i + 1}-bg.png`;
      execFileSync(bin('ffmpeg') || 'ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${ffmpegColor(l.bg)}:s=64x64`, '-frames:v', '1', path.join(assetsDir, name)], { timeout: 30000 });
      if (l.kind === 'text') return { ...l, bgSrc: `../assets/${name}` };
      const file = `layer-${i + 1}${path.extname(l.file)}`;
      fs.copyFileSync(upFile(l.file), path.join(assetsDir, file));
      return { ...l, bgSrc: `../assets/${name}`, src: `../assets/${file}` };
    }
    const name = `layer-${i + 1}${path.extname(l.file)}`;
    fs.copyFileSync(upFile(l.file), path.join(assetsDir, name));
    return { ...l, src: `../assets/${name}` };
  });
}

// ---------------------------------------------------------------- the grid frame
// One frame of the original as the video's 1080×1920 frame (cropped the way the render covers it), with a line every
// 5% (stronger every 10%) and the numbers 10…90 on all four edges: Claude reads the boxes of the team's files and words
// from it. Drawn by headless Chrome (lib/carousel.js) when the laptop has it, else lines only (ffmpeg). Made once per
// save from the clean copy (lib/clean.js, kept with the save), at a third of its length. Null when there is no video.
export const GRID_FILE = 'grid.jpg';

// The things in the original's picture, found by their colour against its background: pictures (dense blocks, such as
// a photo pasted in a template) and words or lines (ink, grouped into lines). Each is { id: "R1"…, kind, box, ink, bg }
// in % of the 9:16 frame. Claude names one to cover it ("over"), so a box need not be guessed (5 Oct 2026: Claude's own
// boxes were off by 10-15%). Black bars across the whole width are left out.
const hexOf = c => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
export function findRegions(raw, W, H) {
  const counts = new Map();
  for (let i = 0; i < raw.length; i += 3) { const k = ((raw[i] >> 5) << 6) | ((raw[i + 1] >> 5) << 3) | (raw[i + 2] >> 5); counts.set(k, (counts.get(k) || 0) + 1); }
  const bgKey = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  // The background: the most common exact colour within the most common range of colours.
  const exact = new Map();
  for (let i = 0; i < raw.length; i += 3) {
    if ((((raw[i] >> 5) << 6) | ((raw[i + 1] >> 5) << 3) | (raw[i + 2] >> 5)) !== bgKey) continue;
    const k = (raw[i] << 16) | (raw[i + 1] << 8) | raw[i + 2];
    exact.set(k, (exact.get(k) || 0) + 1);
  }
  const top = [...exact].sort((a, b) => b[1] - a[1])[0][0];
  const bg = [(top >> 16) & 255, (top >> 8) & 255, top & 255];
  const ink = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) ink[p] = Math.abs(raw[p * 3] - bg[0]) + Math.abs(raw[p * 3 + 1] - bg[1]) + Math.abs(raw[p * 3 + 2] - bg[2]) > 90 ? 1 : 0;
  const components = (mask, rx, ry = rx) => {
    const seen = new Uint8Array(W * H);
    const out = [];
    for (let start = 0; start < W * H; start++) {
      if (!mask[start] || seen[start]) continue;
      const stack = [start]; seen[start] = 1;
      const c = { x0: W, y0: H, x1: 0, y1: 0, pixels: [] };
      while (stack.length) {
        const p = stack.pop(); const x = p % W; const y = (p - x) / W;
        c.pixels.push(p); c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
        for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
          const nx = x + dx; const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx;
          if (mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
        }
      }
      out.push(c);
    }
    return out;
  };
  const area = c => (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1);
  const bar = c => c.x1 - c.x0 + 1 >= W * 0.95 && (c.y0 <= H * 0.02 || c.y1 >= H * 0.98);
  // Pictures first: dense blocks, large both ways (bold words are dense too, but low). Their pixels are then left out of
  // the words, which are grouped into lines and lines into labels (a gap of a letter across, a third of a line down).
  const pictures = components(ink, 1).filter(c => !bar(c) && c.x1 - c.x0 + 1 >= W * 0.08 && c.y1 - c.y0 + 1 >= H * 0.05 && c.pixels.length / area(c) >= 0.5);
  const rest = Uint8Array.from(ink);
  for (const c of pictures) for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) rest[y * W + x] = 0;
  const words = components(rest, 4, 3).filter(c => !bar(c) && c.pixels.length >= 25);
  // The ink's colour: the quarter of its pixels furthest from the background (the edges are blended with it).
  const off = p => Math.abs(raw[p * 3] - bg[0]) + Math.abs(raw[p * 3 + 1] - bg[1]) + Math.abs(raw[p * 3 + 2] - bg[2]);
  const colour = c => {
    const core = [...c.pixels].sort((a, b) => off(b) - off(a)).slice(0, Math.max(1, Math.ceil(c.pixels.length / 4)));
    const t = [0, 0, 0];
    for (const p of core) { t[0] += raw[p * 3]; t[1] += raw[p * 3 + 1]; t[2] += raw[p * 3 + 2]; }
    return hexOf(t.map(v => v / core.length));
  };
  const pct = (v, of) => Math.round((v / of) * 1000) / 10;
  const list = [...pictures.map(c => ({ c, kind: 'picture' })), ...words.map(c => ({ c, kind: 'words or lines' }))]
    .sort((a, b) => area(b.c) - area(a.c)).slice(0, 14)
    .sort((a, b) => a.c.y0 - b.c.y0 || a.c.x0 - b.c.x0);
  return list.map(({ c, kind }, k) => ({ id: `R${k + 1}`, kind,
    box: { x: pct(c.x0, W), y: pct(c.y0, H), w: pct(c.x1 - c.x0 + 1, W), h: pct(c.y1 - c.y0 + 1, H) },
    ink: kind === 'picture' ? null : colour(c), bg: hexOf(bg) }));
}

export function gridHtml(frameSrc, regions = []) {
  const lines = [];
  for (let k = 5; k < 100; k += 5) {
    const strong = k % 10 === 0;
    const style = `stroke="${k === 50 ? '#1E5BFF' : '#FF2020'}" stroke-width="${strong ? 3 : 1.5}" stroke-opacity="${strong ? 0.85 : 0.45}"`;
    lines.push(`<line x1="${k}%" y1="0" x2="${k}%" y2="100%" ${style}/>`, `<line x1="0" y1="${k}%" x2="100%" y2="${k}%" ${style}/>`);
  }
  const labels = [];
  for (let k = 10; k < 100; k += 10) {
    for (const [x, y] of [[`${k}%`, '22'], [`${k}%`, '1902'], ['30', `${k}%`], ['1050', `${k}%`]]) {
      labels.push(`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle">${k}</text>`);
    }
  }
  const marks = regions.map(r => `<rect x="${r.box.x}%" y="${r.box.y}%" width="${r.box.w}%" height="${r.box.h}%" fill="none" stroke="#00C853" stroke-width="4"/>`
    + `<text class="r" x="${r.box.x + 0.6}%" y="${Math.max(1.2, r.box.y + 1.1)}%">${r.id}</text>`);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;background:#000}
.f{position:relative;width:1080px;height:1920px;background:url("${frameSrc}") center/cover no-repeat}
svg{position:absolute;inset:0;width:1080px;height:1920px}
text{font:700 30px/1 Arial,Helvetica,sans-serif;fill:#000;paint-order:stroke;stroke:#fff;stroke-width:9px;stroke-linejoin:round}
text.r{font-size:34px;fill:#00A040;dominant-baseline:hanging}
</style></head><body><div class="f"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">${lines.join('')}${labels.join('')}${marks.join('')}</svg></div></body></html>`;
}

export async function gridFrame(item, { packDir }) {
  if (!item?.url || (item.platform === 'tiktok' && photoPostId(item.url))) return null;
  const dir = path.join(packDir, String(item.id));
  const file = path.join(dir, GRID_FILE);
  const metaFile = path.join(dir, 'grid.json');
  try {
    if (fs.existsSync(file) && fs.existsSync(metaFile)) return { ...JSON.parse(fs.readFileSync(metaFile, 'utf8')), file };
    const m = await clean.get(clean.radarKey(item.id), item.url, item.platform);
    const video = m.files.find(f => f.mime === 'video/mp4');
    if (!video) return null;
    const t = tenths(Math.max(0, (Number(m.duration) || 3) / 3));
    fs.mkdirSync(dir, { recursive: true });
    // Loaded here: lib/carousel.js adds columns to the productions table, which lib/production.js creates first.
    const carousel = await import('./carousel.js');
    const ff = args => execFileSync(bin('ffmpeg') || 'ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60000 });
    const cover = 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920';
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `grid-${item.id}-`));
    let regions = [];
    try {
      const still = path.join(tmp, 'frame.jpg');
      ff(['-ss', String(t), '-i', path.join(clean.CLEAN_DIR, video.file), '-frames:v', '1', '-vf', cover, '-q:v', '2', still]);
      const raw = execFileSync(bin('ffmpeg') || 'ffmpeg', ['-v', 'error', '-i', still, '-vf', 'scale=216:384:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
        { timeout: 60000, maxBuffer: 8 * 1024 * 1024 });
      regions = findRegions(raw, 216, 384);
      if (carousel.ready()) {
        const page = path.join(tmp, 'grid.html');
        fs.writeFileSync(page, gridHtml('frame.jpg', regions));
        // Chrome may paint a viewport a little shorter than its window: the window is taller and the frame is cut from its top.
        const png = await carousel.shoot(page, path.join(tmp, 'grid.png'), [1080, 2080], path.join(tmp, 'profile'));
        ff(['-i', png, '-vf', 'crop=1080:1920:0:0,scale=720:1280', '-q:v', '3', file]);
      } else {
        ff(['-i', still, '-vf', 'drawgrid=w=108:h=192:t=2:c=red@0.75,drawbox=x=538:y=0:w=4:h=1920:c=blue@0.85:t=fill,drawbox=x=0:y=958:w=1080:h=4:c=blue@0.85:t=fill,scale=720:1280', '-q:v', '3', file]);
      }
    } finally { setTimeout(() => fs.rmSync(tmp, { recursive: true, force: true }), 2000).unref(); }
    fs.writeFileSync(metaFile, JSON.stringify({ t, regions }));
    return { t, regions, file };
  } catch (e) {
    console.log('[material] grid frame', item.id, e.message);
    return null;
  }
}
