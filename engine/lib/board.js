// The batch board (27 Oct 2026): the team's own artifact "FeedMe batch board" (claude.ai, Alina and Dumitru, 26 Oct),
// brought into Vetto as a tab of Ideas, with the same structure. One tab per account, plus a weekly calendar.
// - A batch is one subject at one level of the funnel (TOFU, MOFU, BOFU), with an angle, made as three units. Its
//   letter names the units: P1, P2, P3. It belongs to one account (lib/social-accounts.js, the Accounts of Posting).
// - A unit has a format, a reference (a link, a Radar save or a file), the script adapted to the account and its level,
//   the final content (the posted link or a file), an owner (Alina or Dumitru) and a status: Idea, Scripted, Made,
//   Posted (with the day it was posted).
// - Angles are one list for every batch; formats start from the level's three and the team adds its own.
// - The calendar plans, per day, how many videos each account posts and from which batch; it says how many units of
//   that batch are ready (Made or Posted) and, for a day that has come, how many were posted.
// Everything saves on its own (public/board.js); without JavaScript a card's Save sends it. Deleting is undone with Undo,
// not asked twice. Nothing here spends money or calls a model.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, one, all, run, json, today, tx } from './db.js';
import { UPLOAD_DIR } from './config.js';
import * as social from './social-accounts.js';
import * as characters from './characters.js';
import * as plans from './account-plans.js';

db.exec(`
CREATE TABLE IF NOT EXISTS board_batches (
  id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, letter TEXT NOT NULL DEFAULT 'P', level TEXT NOT NULL DEFAULT 'TOFU',
  subject TEXT NOT NULL DEFAULT '', angle TEXT NOT NULL DEFAULT '', copied_from INTEGER, copied_from_account INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS board_units (
  batch_id INTEGER NOT NULL REFERENCES board_batches(id), n INTEGER NOT NULL, format TEXT NOT NULL DEFAULT '',
  ref_link TEXT NOT NULL DEFAULT '', ref_file TEXT, script TEXT NOT NULL DEFAULT '', final_link TEXT NOT NULL DEFAULT '', final_file TEXT,
  owner_id INTEGER, status TEXT NOT NULL DEFAULT 'idea', posted_on TEXT, PRIMARY KEY (batch_id, n)
);
CREATE TABLE IF NOT EXISTS board_angles (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS board_formats (
  id INTEGER PRIMARY KEY, level TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT, UNIQUE (level, name)
);
CREATE TABLE IF NOT EXISTS board_days (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, account_id INTEGER NOT NULL, videos INTEGER NOT NULL DEFAULT 1, batch_id INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS board_days_day ON board_days (day);
CREATE INDEX IF NOT EXISTS board_batches_account ON board_batches (account_id, deleted_at);
CREATE TABLE IF NOT EXISTS board_picks (user_id INTEGER PRIMARY KEY, tab TEXT, who TEXT);
`);
// The angles the team had already written in the artifact (26 Oct 2026), so the list does not start empty.
if (!one('SELECT 1 FROM board_angles LIMIT 1')) {
  for (const name of ['Cringe', 'Dark humour', 'Fun', 'PS2 / Y2K nostalgia', 'This vs that']) run('INSERT OR IGNORE INTO board_angles (name) VALUES (?)', name);
}

// The three levels of the funnel, in the team's words: what the audience feels, what to measure, and the three formats
// a new batch starts from (one per unit). The letter names the batch's units when nobody types another.
export const LEVELS = {
  TOFU: { letter: 'P', feel: 'I know · they know you exist. Reach: views, % watched to the end, shares.', formats: ['Meme', 'TikTok trend', 'Meme on a trend sound'] },
  MOFU: { letter: 'C', feel: 'I like · they like you. Follows and saves.', formats: ['UGC', 'Utility', 'Lifehack'] },
  BOFU: { letter: 'A', feel: 'I love · they are fans. Link clicks and sign-ups.', formats: ['Offer', 'Buy now', 'Sign up'] },
};
export const LEVEL_KEYS = Object.keys(LEVELS);
export const STATUSES = [['idea', 'Idea'], ['scripted', 'Scripted'], ['made', 'Made'], ['posted', 'Posted']];
export const statusLabel = s => STATUSES.find(([k]) => k === s)?.[1] || 'Idea';
const READY = new Set(['made', 'posted']);
export const UNITS = [1, 2, 3];
export const SLOTS = { ref: 'reference', final: 'final file' };
const MAX = { letter: 2, subject: 120, angle: 60, format: 60, link: 500, script: 6000 };
export const VIDEOS_MAX = 20;
export const FILE_MAX_MB = 100;

const text = (v, n) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, n);
const line = (v, n) => text(v, n).replace(/\s+/g, ' ');
const cleanLetter = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX.letter);
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(new Date(`${v}T12:00:00`).getTime());
const users = () => all('SELECT id, name FROM users ORDER BY id');

// ---------------------------------------------------------------- the accounts, as the board shows them
// The accounts of Posting → Accounts, in their order. Each says what kind it is: a character's account when it carries
// the name of one of our characters (Fred May, Frank Mey), else its plan's starter, else how it is posted.
export function accounts() {
  const cast = characters.list();
  return social.list().map(a => {
    const character = characters.mentioned(a.name, cast)[0] || null;
    const starter = plans.STARTERS[plans.get(a.id)?.plan.starter];
    const kind = character ? 'Character account' : starter ? starter.label : social.howText(a);
    return { ...a, character, kind };
  });
}
export const people = users;

// ---------------------------------------------------------------- batches
const unitRow = (batchId, n) => one('SELECT * FROM board_units WHERE batch_id = ? AND n = ?', batchId, n);
function shape(b) {
  if (!b) return null;
  const units = UNITS.map(n => {
    const u = unitRow(b.id, n) || { batch_id: b.id, n, format: '', ref_link: '', script: '', final_link: '', status: 'idea' };
    return { ...u, ref_file: json(u.ref_file, null), final_file: json(u.final_file, null), code: `${b.letter || '?'}${n}` };
  });
  return { ...b, units };
}
export const get = (id, { deleted = false } = {}) => shape(one(`SELECT * FROM board_batches WHERE id = ? ${deleted ? '' : 'AND deleted_at IS NULL'}`, Number(id) || 0));
// An account's batches, the newest first. `who`: a person's id, to keep the batches where one unit is theirs.
export function list(accountId, { who = null } = {}) {
  const rows = all('SELECT * FROM board_batches WHERE account_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC', Number(accountId) || 0).map(shape);
  return who ? rows.filter(b => owns(b, who)) : rows;
}
export const owns = (b, who) => b.units.some(u => Number(u.owner_id) === Number(who));
export const counts = () => new Map(all('SELECT account_id, COUNT(*) n FROM board_batches WHERE deleted_at IS NULL GROUP BY account_id').map(r => [r.account_id, r.n]));
export const readyCount = b => (b ? b.units.filter(u => READY.has(u.status)).length : 0);

export function create(accountId, userId) {
  const a = social.get(accountId);
  if (!a || a.archived_at) throw new Error('Pick an account first.');
  const L = LEVELS.TOFU;
  return tx(() => {
    const id = Number(run('INSERT INTO board_batches (account_id, letter, level, created_by) VALUES (?, ?, ?, ?)', a.id, L.letter, 'TOFU', userId || null).lastInsertRowid);
    UNITS.forEach((n, i) => run('INSERT INTO board_units (batch_id, n, format) VALUES (?, ?, ?)', id, n, L.formats[i]));
    return id;
  });
}

// The values of a batch's fields, by the names of its form (letter, subject, angle, level, u1_format, u1_status, …).
export function values(b) {
  const out = { letter: b.letter, subject: b.subject, angle: b.angle, level: b.level };
  for (const u of b.units) {
    for (const k of ['format', 'ref_link', 'script', 'final_link', 'status']) out[`u${u.n}_${k}`] = u[k] ?? '';
    out[`u${u.n}_owner`] = u.owner_id ? String(u.owner_id) : '';
    out[`u${u.n}_posted_on`] = u.posted_on || '';
  }
  return out;
}

// Saves the fields a form sent, and only those: the page saves one field at a time, the Save button all of them.
// Changing the level changes the letter and the formats that were still the old level's, as the artifact did.
// A new angle or format ("__new" with its *_new field, or the *_new field alone) joins the shared list.
export function update(id, body = {}, userId = null) {
  const b = get(id);
  if (!b) throw new Error('This batch was deleted.');
  const has = k => Object.hasOwn(body, k);
  return tx(() => {
    const set = {};
    let level = b.level;
    if (has('level') && LEVELS[body.level] && body.level !== b.level) level = set.level = body.level;
    let letter = has('letter') ? cleanLetter(body.letter) : b.letter;
    if (level !== b.level && (!b.letter || b.letter === LEVELS[b.level].letter) && (!letter || letter === b.letter)) letter = LEVELS[level].letter;
    if (letter !== b.letter) set.letter = letter || LEVELS[level].letter;
    if (has('subject')) set.subject = line(body.subject, MAX.subject);
    const newAngle = line(body.angle_new, MAX.angle);
    if (newAngle && (!has('angle') || !body.angle || body.angle === '__new')) set.angle = addAngle(newAngle, userId);
    else if (has('angle') && body.angle !== '__new') set.angle = line(body.angle, MAX.angle);
    if (Object.keys(set).length) {
      run(`UPDATE board_batches SET ${Object.keys(set).map(k => `${k} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, ...Object.values(set), b.id);
    }
    b.units.forEach((u, i) => {
      const k = f => `u${u.n}_${f}`;
      const up = {};
      const newFormat = line(body[k('format_new')], MAX.format);
      if (newFormat && (!has(k('format')) || !body[k('format')] || body[k('format')] === '__new')) up.format = addFormat(level, newFormat, userId);
      else if (has(k('format')) && body[k('format')] !== '__new') up.format = line(body[k('format')], MAX.format);
      if (level !== b.level) {
        const f = up.format ?? u.format;
        if (!f || f === LEVELS[b.level].formats[i]) up.format = LEVELS[level].formats[i];
      }
      for (const f of ['ref_link', 'final_link']) if (has(k(f))) up[f] = line(body[k(f)], MAX.link);
      if (has(k('script'))) up.script = text(body[k('script')], MAX.script);
      if (has(k('owner'))) up.owner_id = users().some(p => String(p.id) === String(body[k('owner')])) ? Number(body[k('owner')]) : null;
      let status = u.status;
      if (has(k('status')) && STATUSES.some(([s]) => s === body[k('status')])) status = up.status = body[k('status')];
      if (has(k('posted_on'))) up.posted_on = isDay(body[k('posted_on')]) ? body[k('posted_on')] : null;
      // Posted on: today when it is marked posted with no day; nothing when it is not posted.
      const postedOn = Object.hasOwn(up, 'posted_on') ? up.posted_on : u.posted_on;
      if (status === 'posted' && !postedOn) up.posted_on = today();
      if (status !== 'posted' && postedOn) up.posted_on = null;
      if (Object.keys(up).length) run(`UPDATE board_units SET ${Object.keys(up).map(c => `${c} = ?`).join(', ')} WHERE batch_id = ? AND n = ?`, ...Object.values(up), b.id, u.n);
    });
    run('UPDATE board_batches SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', b.id);
    return get(b.id);
  });
}

// A copy for another account: the level, subject, angle, formats, references and scripts, never the final content or
// the posted day. Its units go back to Scripted (or Idea, with no script): each script is adapted to the new account.
export function copy(id, toAccountId, userId) {
  const b = get(id);
  const to = social.get(toAccountId);
  if (!b) throw new Error('This batch was deleted.');
  if (!to || to.archived_at) throw new Error('Pick the account to copy it to.');
  return tx(() => {
    const nid = Number(run(`INSERT INTO board_batches (account_id, letter, level, subject, angle, copied_from, copied_from_account, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, to.id, b.letter, b.level, b.subject, b.angle, b.id, b.account_id, userId || null).lastInsertRowid);
    for (const u of b.units) {
      run(`INSERT INTO board_units (batch_id, n, format, ref_link, ref_file, script, owner_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        nid, u.n, u.format, u.ref_link, u.ref_file ? JSON.stringify(u.ref_file) : null, u.script, u.owner_id ?? null, u.script ? 'scripted' : 'idea');
    }
    return nid;
  });
}

// Deleting hides the batch and keeps everything, so Undo brings it back as it was.
export function remove(id) {
  const b = get(id);
  if (!b) throw new Error('This batch was already deleted.');
  run('UPDATE board_batches SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?', b.id);
  return b;
}
export function restore(id) {
  const b = get(id, { deleted: true });
  if (!b) throw new Error('This batch is gone.');
  run('UPDATE board_batches SET deleted_at = NULL WHERE id = ?', b.id);
  return b;
}

// ---------------------------------------------------------------- angles and formats, shared by every batch
export const angles = () => all('SELECT name FROM board_angles ORDER BY name COLLATE NOCASE').map(r => r.name);
export function addAngle(name, userId = null) {
  const n = line(name, MAX.angle);
  if (!n) return '';
  run('INSERT OR IGNORE INTO board_angles (name, created_by) VALUES (?, ?)', n, userId);
  return one('SELECT name FROM board_angles WHERE name = ?', n)?.name || n;
}
// Every level's formats: its own three, then the ones the team added, by name.
export function formats() {
  const added = all('SELECT level, name FROM board_formats WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE');
  return Object.fromEntries(LEVEL_KEYS.map(k => [k, [...LEVELS[k].formats, ...added.filter(f => f.level === k && !LEVELS[k].formats.includes(f.name)).map(f => f.name)]]));
}
export const isAdded = (level, name) => Boolean(one('SELECT 1 FROM board_formats WHERE level = ? AND name = ? AND deleted_at IS NULL', level, name));
// The level a format the team added belongs to, or null (one of the levels' own, or unknown).
export const addedLevel = name => one('SELECT level FROM board_formats WHERE name = ? AND deleted_at IS NULL ORDER BY id LIMIT 1', String(name || ''))?.level || null;
export function addFormat(level, name, userId = null) {
  const lv = LEVELS[level] ? level : 'TOFU';
  const n = line(name, MAX.format);
  if (!n) return '';
  const known = LEVELS[lv].formats.find(f => f.toLowerCase() === n.toLowerCase());
  if (known) return known;
  run(`INSERT INTO board_formats (level, name, created_by) VALUES (?, ?, ?)
    ON CONFLICT (level, name) DO UPDATE SET deleted_at = NULL`, lv, n, userId);
  return one('SELECT name FROM board_formats WHERE level = ? AND name = ?', lv, n)?.name || n;
}
// Taking a format off the list keeps it on the units that use it (shown as it is), so nothing is lost; Undo puts it back.
export function removeFormat(level, name) {
  const r = run('UPDATE board_formats SET deleted_at = CURRENT_TIMESTAMP WHERE level = ? AND name = ? AND deleted_at IS NULL', String(level), String(name));
  if (!r.changes) throw new Error('Only a format the team added can be deleted.');
}
export const restoreFormat = (level, name) => run('UPDATE board_formats SET deleted_at = NULL WHERE level = ? AND name = ?', String(level), String(name));

// ---------------------------------------------------------------- files: a reference or the final content
// Kept in the uploads folder as board-<random>.<ext>; the unit holds { file, name, type, size }. A new file replaces the
// old one, which is deleted; deleting a batch keeps its files (Undo).
const TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/heic': '.heic',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'application/pdf': '.pdf' };
export const ACCEPT = Object.keys(TYPES).join(',');
export const typeOk = mime => Object.hasOwn(TYPES, String(mime || '').toLowerCase());
export const fileName = mime => `board-${crypto.randomBytes(12).toString('hex')}${TYPES[String(mime || '').toLowerCase()] || ''}`;
const fileColumn = which => (which === 'final' ? 'final_file' : which === 'ref' ? 'ref_file' : null);
// The slot a form names: "u2_ref" → { n: 2, which: 'ref' }.
export function slotOf(s) {
  const m = /^u([123])_(ref|final)$/.exec(String(s || ''));
  return m ? { n: Number(m[1]), which: m[2] } : null;
}
export function setFile(batchId, slot, f) {
  const s = slotOf(slot);
  const b = get(batchId);
  if (!s || !b) throw new Error('This batch was deleted.');
  const col = fileColumn(s.which);
  const old = b.units[s.n - 1][col];
  const val = f ? { file: path.basename(f.filename), name: String(f.originalname || '').slice(0, 120), type: String(f.mimetype || ''), size: Number(f.size) || 0 } : null;
  run(`UPDATE board_units SET ${col} = ? WHERE batch_id = ? AND n = ?`, val ? JSON.stringify(val) : null, b.id, s.n);
  // the old file goes, unless a copy of the batch still shows it
  if (old?.file && !one('SELECT 1 FROM board_units WHERE ref_file LIKE ? OR final_file LIKE ?', `%"${old.file}"%`, `%"${old.file}"%`)) {
    fs.rmSync(path.join(UPLOAD_DIR, old.file), { force: true });
  }
  return val;
}
// The path of a file the board holds, or null: only names a unit points at are served.
export function filePath(name) {
  const n = path.basename(String(name || ''));
  if (!/^board-[\w-]+\.\w+$/.test(n)) return null;
  if (!one('SELECT 1 FROM board_units WHERE ref_file LIKE ? OR final_file LIKE ?', `%"${n}"%`, `%"${n}"%`)) return null;
  const p = path.join(UPLOAD_DIR, n);
  return fs.existsSync(p) ? p : null;
}

// A reference that is one of the Radar's saves: its link, or "#72". Returns { id, title } or null.
export function saveOf(ref) {
  const s = String(ref || '').trim();
  if (!s) return null;
  const num = /^#?(\d{1,7})$/.exec(s)?.[1];
  const vid = /\/(?:video|reel|p)\/([\w-]+)/.exec(s)?.[1];
  const r = num ? one('SELECT id, author_name, title FROM radar_items WHERE id = ?', Number(num))
    : one('SELECT id, author_name, title FROM radar_items WHERE url = ? OR (? IS NOT NULL AND video_id = ?) ORDER BY id LIMIT 1', s, vid || null, vid || null);
  return r ? { id: r.id, title: r.author_name || r.title || '' } : null;
}

// ---------------------------------------------------------------- the calendar
const dayDate = d => { const [y, m, x] = String(d).split('-').map(Number); return new Date(y, m - 1, x); };
export const ymd = d => d.toLocaleDateString('sv-SE');
export const mondayOf = (d = today()) => { const x = dayDate(isDay(d) ? d : today()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x); };
export const plusDays = (d, n) => { const x = dayDate(d); x.setDate(x.getDate() + n); return ymd(x); };

// The units posted on a day (marked Posted, with that day), across the accounts.
export function postedOn(day) {
  return all(`SELECT b.id batch_id, b.account_id, b.letter, b.subject, u.n, u.owner_id FROM board_units u JOIN board_batches b ON b.id = u.batch_id
    WHERE b.deleted_at IS NULL AND u.status = 'posted' AND u.posted_on = ? ORDER BY b.account_id, b.id, u.n`, day)
    .map(r => ({ ...r, code: `${r.letter || '?'}${r.n}` }));
}
// The seven days from `monday`: { day, entries, posted } each. An entry is one account on that day: how many videos, and
// from which batch (null, or the batch, or { deleted: true } when it was deleted since).
export function week(monday) {
  const days = Array.from({ length: 7 }, (_, i) => plusDays(monday, i));
  const rows = all('SELECT * FROM board_days WHERE day BETWEEN ? AND ? ORDER BY day, id', days[0], days[6]);
  return days.map(day => ({
    day,
    entries: rows.filter(r => r.day === day).map(r => ({ ...r, batch: r.batch_id ? get(r.batch_id) || { deleted: true } : null })),
    posted: postedOn(day),
  }));
}
export const entry = id => one('SELECT * FROM board_days WHERE id = ?', Number(id) || 0) || null;
// A new line on a day: the first account not on it yet, one video, no batch.
export function addEntry(day, userId) {
  if (!isDay(day)) throw new Error('Pick a day.');
  const used = new Set(all('SELECT account_id FROM board_days WHERE day = ?', day).map(r => r.account_id));
  const list = social.list();
  const pick = list.find(a => !used.has(a.id)) || list[0];
  if (!pick) throw new Error('Add an account first, on Posting → Accounts.');
  return Number(run('INSERT INTO board_days (day, account_id, videos, created_by) VALUES (?, ?, 1, ?)', day, pick.id, userId || null).lastInsertRowid);
}
// Changes a line. A new account empties the batch, which belonged to the old one.
export function setEntry(id, body = {}) {
  const e = entry(id);
  if (!e) throw new Error('This line was removed.');
  const up = {};
  if (Object.hasOwn(body, 'account') && Number(body.account) !== e.account_id) {
    const a = social.get(body.account);
    if (!a || a.archived_at) throw new Error('Pick an account.');
    up.account_id = a.id;
    up.batch_id = null;
  }
  if (Object.hasOwn(body, 'videos')) up.videos = Math.max(0, Math.min(VIDEOS_MAX, Number.parseInt(body.videos, 10) || 0));
  if (Object.hasOwn(body, 'batch') && !Object.hasOwn(up, 'batch_id')) {
    const b = body.batch ? get(body.batch) : null;
    up.batch_id = b && b.account_id === e.account_id ? b.id : null;
  }
  if (Object.keys(up).length) run(`UPDATE board_days SET ${Object.keys(up).map(c => `${c} = ?`).join(', ')} WHERE id = ?`, ...Object.values(up), e.id);
  return entry(e.id);
}
export const removeEntry = id => run('DELETE FROM board_days WHERE id = ?', Number(id) || 0);

// ---------------------------------------------------------------- what each person last looked at
// tab: an account's id or "calendar"; who: a person's id, or "" for everyone.
export const pick = userId => one('SELECT tab, who FROM board_picks WHERE user_id = ?', userId) || { tab: null, who: '' };
export function setPick(userId, { tab, who } = {}) {
  if (!userId) return;
  const p = pick(userId);
  run(`INSERT INTO board_picks (user_id, tab, who) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET tab = excluded.tab, who = excluded.who`,
    userId, tab === undefined ? p.tab : tab, who === undefined ? p.who || '' : who);
}
