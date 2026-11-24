// The team's raw footage, sent from a phone (PLAN-CONTURI, 8 Oct 2026): the editor films, the owner edits the clips and picks
// the account of each piece at "Make a piece" (27 Oct 2026: the accounts got their names, and none of them is the one
// for footage). A send is one or more clips, with an optional note. No Radar save, no Claude, nothing paid: the files
// are checked (each must hold a picture), kept as they are, with a small poster, and wait on /footage until someone
// makes a piece from one (the upload path of lib/production.js, which then writes the words), or sets it aside.
// A clip is never cut or deleted here: it keeps its full length; a piece made from it keeps what the upload path keeps.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { brandFile, brandFileForRead } from './brand-files.js';
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import { bin } from './videopack.js';
import * as production from './production.js';

db.exec(`CREATE TABLE IF NOT EXISTS footage (
  id INTEGER PRIMARY KEY, batch TEXT NOT NULL, file TEXT NOT NULL, poster TEXT, name TEXT, mime TEXT, kind TEXT NOT NULL,
  meta TEXT, size INTEGER, note TEXT, sent_by INTEGER, via TEXT, status TEXT NOT NULL DEFAULT 'new', production_id INTEGER,
  done_by INTEGER, done_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

// What a send may hold. A phone video of a minute is 100-400 MB; the cap is the one of "Adapt your own footage".
export const FILES_MAX = 10;
export const FILE_MAX_MB = 500;
// Clips sent through the Shortcut one at a time, by the same person within this long of each other, are one send.
export const SEND_GAP_MIN = 10;

const VIDEO = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'video/x-m4v': '.m4v' };
const PHOTO = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif' };
const BY_EXT = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.m4v': 'video/x-m4v',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' };
// The type a file came with or, when a phone or a Shortcut sends a generic one, the type its name says.
export const mimeOf = file => (VIDEO[file?.mimetype] || PHOTO[file?.mimetype] ? file.mimetype
  : BY_EXT[path.extname(String(file?.originalname || '')).toLowerCase()] || null);
export const kindOf = file => { const m = mimeOf(file); return VIDEO[m] ? 'video' : PHOTO[m] ? 'photo' : null; };
export const fileName = file => `foot-${crypto.randomBytes(12).toString('hex')}${VIDEO[mimeOf(file)] || PHOTO[mimeOf(file)] || ''}`;
export const ACCEPT = 'video/*,image/jpeg,image/png,image/webp,image/heic,.mov,.mp4,.m4v,.heic';
export const newBatch = () => crypto.randomBytes(6).toString('hex');

const tenths = v => Math.round(Number(v) * 10) / 10;
const dropAll = files => { for (const f of files || []) fs.rmSync(f.path, { force: true }); };
const sh = (cmd, args) => new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout: 60000 },
  (err, stdout, stderr) => (err ? reject(new Error(String(stderr).trim().split('\n').pop() || err.message)) : resolve(stdout))));

// A small poster for the list (one frame, 360 px wide), so a phone does not load a whole video to show it. Best effort.
async function posterFor(file, kind, duration) {
  const out = file.replace(/\.[^.]+$/, '') + '-poster.jpg';
  const at = kind === 'video' ? String(Math.min(0.5, Math.max(0, duration / 3))) : '0';
  try {
    await sh('ffmpeg', ['-v', 'error', '-y', ...(kind === 'video' ? ['-ss', at] : []), '-i', file, '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', out]);
    return fs.existsSync(out) ? path.basename(out) : null;
  } catch { return null; }
}

// The files multer kept, checked one by one: each must be a video or a photo whose picture can be read. Returns the rows
// to store; on a bad file every file of the send is deleted and the error names it.
export async function inspect(files = []) {
  if (!files.length) throw new Error('Pick at least one clip.');
  if (files.length > FILES_MAX) { dropAll(files); throw new Error(`Send at most ${FILES_MAX} clips at a time.`); }
  const out = [];
  for (const f of files) {
    const name = String(f.originalname || path.basename(f.path)).slice(0, 120);
    let file = f.path;
    try {
      const kind = kindOf(f);
      if (!kind) throw new Error('send a video (MOV, MP4, WebM) or a photo (JPG, PNG, WebP, HEIC)');
      if (kind === 'photo' && /hei[cf]/.test(mimeOf(f))) {
        // An iPhone photo becomes a JPEG in its place, as on the carousels (sips on macOS, heif-convert on Linux).
        const carousel = await import('./carousel.js');
        file = path.join(path.dirname(f.path), (await carousel.readPicture({ ...f, mimetype: mimeOf(f) })).file);
      }
      const m = await production.probe(file).catch(() => { throw new Error('no picture found in it'); });
      if (kind === 'video' && !(m.duration >= 0.5)) throw new Error('the video is shorter than half a second');
      const meta = { width: m.width, height: m.height, ...(kind === 'video' ? { duration: tenths(m.duration), audio: m.audio } : {}) };
      const size = fs.statSync(file).size;
      out.push({ kind, file: path.basename(file), name, mime: kind === 'photo' && file !== f.path ? 'image/jpeg' : mimeOf(f), meta, size,
        poster: await posterFor(file, kind, meta.duration || 0) });
    } catch (e) {
      dropAll(files);
      if (file !== f.path) fs.rmSync(file, { force: true });
      for (const r of out) removeFiles(r);
      throw new Error(`${name}: ${e.message}.`);
    }
  }
  return out;
}

const removeFiles = r => { for (const f of [r.file, r.poster]) if (f) fs.rmSync(brandFile('uploads', path.basename(f)), { force: true }); };

// The send a clip from the Shortcut joins: the sender's last one if it came within SEND_GAP_MIN minutes and still
// waits whole, else a new one. The web form sends its clips together, as one new send.
export function batchFor(userId, now = Date.now()) {
  const last = one(`SELECT batch, created_at FROM footage WHERE brand_id = ? AND sent_by IS ? AND via = 'shortcut' ORDER BY id DESC LIMIT 1`, B(), userId ?? null);
  const at = last ? Date.parse(`${String(last.created_at).replace(' ', 'T')}Z`) : 0;
  const open = last && now - at < SEND_GAP_MIN * 60 * 1000 && !one(`SELECT 1 FROM footage WHERE batch = ? AND brand_id = ? AND status != 'new'`, last.batch, B());
  return open ? last.batch : newBatch();
}

// Stored in the order they were picked. Returns the ids.
export function add(rows, { userId = null, note = '', batch = newBatch(), via = 'web' } = {}) {
  const text = String(note || '').trim().slice(0, 300);
  return rows.map(r => Number(run(`INSERT INTO footage (brand_id, batch, file, poster, name, mime, kind, meta, size, note, sent_by, via) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), batch, r.file, r.poster || null, r.name, r.mime, r.kind, JSON.stringify(r.meta || {}), r.size || null, text || null, userId, via).lastInsertRowid));
}

const shape = r => (r ? { ...r, meta: json(r.meta, {}) } : null);
export const get = id => shape(one('SELECT f.*, u.name AS sender FROM footage f LEFT JOIN users u ON u.id = f.sent_by WHERE f.id = ? AND f.brand_id = ?', Number(id), B()));

// The sends, newest first, each with its clips in the order sent. `waiting`: only the clips no one has used or set aside.
export function sends({ waiting = false, days = 14 } = {}) {
  const rows = all(`SELECT f.*, u.name AS sender FROM footage f LEFT JOIN users u ON u.id = f.sent_by
    WHERE f.brand_id = ? AND ${waiting ? `f.status = 'new'` : `(f.status = 'new' OR f.created_at >= datetime('now', ?))`} ORDER BY f.id`, B(), ...(waiting ? [] : [`-${Number(days)} days`])).map(shape);
  const out = new Map();
  for (const r of rows) {
    if (!out.has(r.batch)) out.set(r.batch, { batch: r.batch, sender: r.sender || 'Someone', sentBy: r.sent_by, at: r.created_at, note: r.note || '', clips: [] });
    const s = out.get(r.batch);
    s.clips.push(r);
    s.note ||= r.note || '';
  }
  return [...out.values()].reverse();
}

// What waits, for Home: the clips and the sends they came in, oldest send first.
export function waiting() {
  const list = sends({ waiting: true }).reverse();
  return { clips: list.reduce((n, s) => n + s.clips.length, 0), sends: list };
}

// "Make a piece": the clip goes into the upload path of lib/production.js under a name of its own (a hard link, or a
// copy where links do not work), so the piece and the footage never share a file. The upload path writes the words
// (a Claude call) and renders here; the caller starts it (production.runUpload). Returns the production's id.
export async function makePiece(id, { userId = null, branding = null } = {}) {
  const f = get(id);
  if (!f) throw new Error('That clip is gone.');
  if (f.status !== 'new') throw new Error(f.production_id ? `A piece was made from it already: #${f.production_id}.` : 'It was set aside. Bring it back first.');
  const from = brandFileForRead('uploads', path.basename(f.file));
  if (!fs.existsSync(from)) throw new Error('The clip\'s file is missing.');
  const to = brandFile('uploads', `src-${crypto.randomBytes(12).toString('hex')}${path.extname(f.file)}`);
  try { fs.linkSync(from, to); } catch { fs.copyFileSync(from, to); }
  try {
    const pid = await production.createUpload({ path: to, mimetype: f.mime }, { userId, branding });
    run(`UPDATE footage SET status = 'used', production_id = ?, done_by = ?, done_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, pid, userId, f.id, B());
    return pid;
  } catch (e) { fs.rmSync(to, { force: true }); throw e; }
}

// Set aside (edited elsewhere, or not wanted): out of the list to edit, kept, and brought back with one click.
export function setAside(id, userId = null) {
  return run(`UPDATE footage SET status = 'aside', done_by = ?, done_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND status = 'new'`, userId, Number(id), B()).changes > 0;
}
export function bringBack(id) {
  return run(`UPDATE footage SET status = 'new', done_by = NULL, done_at = NULL WHERE id = ? AND brand_id = ? AND status = 'aside'`, Number(id), B()).changes > 0;
}

// One line about a clip: "0:42 · 1080×1920 · with sound · 84 MB".
const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export function describe(f) {
  const m = f.meta || {};
  return [f.kind === 'video' ? clock(Number(m.duration) || 0) : 'photo', m.width && m.height ? `${m.width}×${m.height}` : '',
    f.kind === 'video' ? (m.audio ? 'with sound' : 'silent') : '', f.size ? `${Math.max(1, Math.round(f.size / 1e6))} MB` : ''].filter(Boolean).join(' · ');
}
