// The team's material in the adaptation chat (5 Oct 2026): photos, videos and sound files sent with a message.
// Claude sees them (a photo itself, six frames of a video, a sound file by its name and length) and places them in its
// plan as `media`: which file, when, where on the frame and how loud. They go ON TOP of the footage the video is made
// from (the original video, the team's own footage or AI footage), which stays: a picture in a card over it, a full-frame
// cut-in only when the team asks, a sound mixed over its own sound. Rendered by Hypit on this laptop (hypit-source.js
// layer parts), so it costs nothing.
// Each file gets a number per save, M1, M2…, so the team and Claude can name it in the chat. The files belong to the
// chat: deleting a production keeps them, deleting the save removes them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { UPLOAD_DIR } from './config.js';
import { bin } from './videopack.js';
import { db, one, all, run, json } from './db.js';
import { probe, pictureFor } from './production.js';
import { MATERIAL } from './claude.js';
import * as song from './song.js';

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
  const last = one('SELECT COALESCE(MAX(n), 0) AS n FROM adapt_files WHERE radar_item_id = ?', itemId).n;
  rows.forEach((r, k) => run(`INSERT INTO adapt_files (radar_item_id, message_id, n, kind, file, name, mime, meta, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    itemId, messageId, last + k + 1, r.kind, r.file, r.name, r.mime, JSON.stringify(r.meta), userId));
}

export const forItem = itemId => all('SELECT * FROM adapt_files WHERE radar_item_id = ? ORDER BY n', itemId).map(f => ({ ...f, ref: ref(f.n), meta: json(f.meta, {}) }));
export const fileOf = (itemId, name) => one('SELECT * FROM adapt_files WHERE radar_item_id = ? AND file = ?', itemId, path.basename(String(name)));

// Deleting a save removes its material.
export function removeFor(itemId) {
  for (const f of all('SELECT file FROM adapt_files WHERE radar_item_id = ?', itemId)) fs.rmSync(path.join(UPLOAD_DIR, path.basename(f.file)), { force: true });
  run('DELETE FROM adapt_files WHERE radar_item_id = ?', itemId);
}

// One line per file, as Claude and the pages name it: "M2 · video · 4.2 s, with sound · 1080×1920 · lunch.mov".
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
        images.push(...await pictureFor(path.join(UPLOAD_DIR, path.basename(f.file)), f.kind, f.meta.duration || 1));
        seen = f.kind === 'photo' ? ` (attached image ${offset + images.length})` : ` (attached image ${offset + images.length}: six frames of it)`;
      } catch { seen = ' (could not be shown)'; }
    }
    lines.push(`${describe(f)}${seen}`);
  }
  return { list: list.map(f => ({ ref: f.ref, kind: f.kind, name: f.name, meta: f.meta })), images, lines };
}

// ---------------------------------------------------------------- placing the material in a production
// The plan's media placements with their files, timed to the production's length (`duration`): the plan's times are
// in its own timeline (its pacing), scaled like the words. A video or a sound plays from `from_s` and stops when it
// runs out. A file that is gone is left out, and said in the log.
export function layersFor(itemId, ad, duration) {
  const media = ad?.media || [];
  if (!itemId || !media.length || !(duration > 0)) return [];
  const files = new Map(forItem(itemId).map(f => [f.ref, f]));
  const planned = Number(ad?.pacing?.duration_s) || duration;
  const k = planned > 0 ? duration / planned : 1;
  const out = [];
  for (const m of media) {
    const f = files.get(m.ref);
    if (!f || !fs.existsSync(path.join(UPLOAD_DIR, path.basename(f.file)))) { console.log('[material]', itemId, m.ref, 'is missing: left out'); continue; }
    const length = f.meta.duration || null;
    const from = f.kind === 'photo' ? 0 : Math.max(0, Math.min(Number(m.from_s) || 0, Math.max(0, (length || 0) - 0.5)));
    const start = tenths(Math.min(Math.max(0, (Number(m.start) || 0) * k), Math.max(0, duration - 0.5)));
    let end = m.end === null || m.end === undefined || m.end === '' ? duration : Number(m.end) * k;
    if (length) end = Math.min(end, start + (length - from));
    end = tenths(Math.min(duration, end));
    if (!(end - start >= 0.3)) continue;
    const audible = f.kind === 'audio' || (f.kind === 'video' && f.meta.audio && m.sound === true);
    out.push({ ref: f.ref, kind: f.kind, file: path.basename(f.file), name: f.name, width: f.meta.width || null, height: f.meta.height || null,
      length, start, end, from: tenths(from), position: MATERIAL.positions.includes(m.position) ? m.position : 'center',
      size: MATERIAL.sizes.includes(m.size) ? m.size : 'medium', style: MATERIAL.styles.includes(m.style) ? m.style : f.meta.alpha ? 'plain' : 'card', sound: audible, gain: audible ? VOLUMES[m.volume] || VOLUMES.normal : 0 });
  }
  return out;
}

// The layers' files copied into a Hypit project's assets; `src` is relative to its Source.
export function copyInto(layers, assetsDir) {
  return layers.map((l, i) => {
    const name = `layer-${i + 1}${path.extname(l.file)}`;
    fs.copyFileSync(path.join(UPLOAD_DIR, l.file), path.join(assetsDir, name));
    return { ...l, src: `../assets/${name}` };
  });
}
