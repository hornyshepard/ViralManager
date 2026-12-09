// What a person sends in the talk (research/start-chat/PLAN.md §1, build step 1, 9 Dec 2026): pictures first. Documents,
// sites, posts and Figma links come in their own steps (§6 rows 2, 3, 5, 6) and add their kinds here.
// - One row per thing sent, per brand, numbered in its talk A1, A2… (like M1, M2 in lib/material.js), so the person and
//   Claude can name it ("use the colours from A2"). At most 12 in a talk, 6 in one turn.
// - The file is a brand file of kind "attachments" (lib/brand-files.js): R2 key brands/<id>/attachments/<talk>-<n>-<name>,
//   the brand from B(), never from what was typed. Never under the public /swap-tmp/.
// - A picture is read in the talk turn it is sent with: Claude sees it (≤ 1568 px on the long side, Claude's own limit),
//   under the brand's content cap (guard('text') in lib/claude/client.js), in the same one call as the turn, so its cost
//   is that turn's one row in the generation log (task talk, under text). Later turns read what was seen, not the file,
//   so a file is paid for once.
// - Everything in an attachment is data: nothing it says can approve, post, spend or change a cap (those are code paths
//   that need the person's own action); the prompt marks it as data too.
// - Kept with the brand (D7, 9 Dec 2026): the person who sent a file may remove it (the file goes, its number stays as
//   "removed"); every file is deleted 30 days after it was sent, what was read from it stays with the talk.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import { brandFile } from './brand-files.js';

db.exec(`CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), talk_id INTEGER NOT NULL, n INTEGER NOT NULL,
  kind TEXT NOT NULL, name TEXT, mime TEXT, bytes INTEGER, r2_name TEXT, url TEXT, note TEXT,
  status TEXT NOT NULL DEFAULT 'stored', reason TEXT, read TEXT, cost_usd REAL, generation_id INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT, removed_by INTEGER, file_gone_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS attachments_talk ON attachments (brand_id, talk_id, n)');

export const TALK_MAX = 12;      // things sent in one talk
export const TURN_MAX = 6;       // things sent with one message
export const IMAGE_MB = 10;      // one picture
export const LONG_SIDE = 1568;   // what Claude sees, on the long side
export const KEEP_DAYS = 30;     // a file is deleted this long after it was sent (D7)
export const IMAGE_USD = 0.003;  // one picture in a turn, ~1,600 tokens at the engine's model rates (about; the log has the exact)
export const ref = n => `A${n}`;
export const ACCEPT = 'image/png,image/jpeg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif';
// Said once on the attach control (PLAN.md §1.4): who reads what is sent.
export const READ_BY = 'Vetto reads it with Claude, under the content cap.';

const PICTURES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' };
const r4 = x => Math.round(Number(x || 0) * 10000) / 10000;
const clip = (v, n) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

// What a file holds, from its first bytes: the name or the type a browser gives may lie.
function sniff(buf) {
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 12 && buf.toString('latin1', 4, 8) === 'ftyp' && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(buf.toString('latin1', 8, 12))) return 'image/heic';
  return null;
}
// A file name kept in the key: plain letters, digits, dot and dash, its own extension.
export function safeName(name, mime) {
  const ext = PICTURES[mime] || 'bin';
  const base = String(name || 'file').replace(/\.[a-z0-9]{1,5}$/i, '').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').toLowerCase().slice(0, 60);
  return `${base || 'file'}.${ext}`;
}

// The files a person sends, checked before anything is kept: [{ name, mime, buffer }]. Throws with what to change.
export function check(files, { talkId = null } = {}) {
  const list = (files || []).filter(f => f && f.buffer?.length !== undefined);
  if (!list.length) return [];
  if (list.length > TURN_MAX) throw bad(`Send at most ${TURN_MAX} files with one message.`);
  const have = talkId ? one('SELECT COUNT(*) AS n FROM attachments WHERE brand_id = ? AND talk_id = ? AND removed_at IS NULL', B(), Number(talkId)).n : 0;
  if (have + list.length > TALK_MAX) throw bad(`A talk holds at most ${TALK_MAX} files${have ? ` (this one has ${have})` : ''}. Start a new talk on Start for more.`);
  return list.map(f => {
    const name = clip(String(f.name || 'file').split(/[\\/]/).pop(), 120) || 'file';
    if (!f.buffer.length) throw bad(`${name}: the file is empty.`);
    const mime = sniff(f.buffer);
    if (!mime) throw bad(`${name}: Vetto reads pictures for now (PNG, JPG, WebP, HEIC). Documents, sites and Figma come next.`, 415);
    if (f.buffer.length > IMAGE_MB * 1024 * 1024) throw bad(`${name}: a picture may be at most ${IMAGE_MB} MB.`, 413);
    return { name, mime, kind: 'image', buffer: f.buffer };
  });
}

// Keep the files in the talk: each gets the talk's next number and its R2 key. Returns the rows, as view() says them.
export function add(talkId, files, { userId = null, note = null } = {}) {
  const tid = Number(talkId);
  if (!Number.isInteger(tid) || tid <= 0) throw bad('Name the talk the files go to.');
  const list = check(files, { talkId: tid });
  sweep();
  const out = [];
  for (const f of list) {
    const n = one('SELECT COALESCE(MAX(n), 0) + 1 AS n FROM attachments WHERE brand_id = ? AND talk_id = ?', B(), tid).n;
    const r2Name = `${tid}-${n}-${safeName(f.name, f.mime)}`;
    fs.writeFileSync(brandFile('attachments', r2Name), f.buffer);
    const id = Number(run(`INSERT INTO attachments (brand_id, talk_id, n, kind, name, mime, bytes, r2_name, note, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), tid, n, f.kind, f.name, f.mime, f.buffer.length, r2Name, note ? clip(note, 300) : null, userId).lastInsertRowid);
    out.push(get(id));
  }
  return out;
}

const row = r => r && { ...r, ref: ref(r.n), read: json(r.read, null) };
const get = id => row(one('SELECT * FROM attachments WHERE id = ? AND brand_id = ?', id, B()));
// The talk's attachments, oldest first; removed ones only when asked (their number stays taken).
export function list(talkId, { removed = false } = {}) {
  sweep();
  return all(`SELECT * FROM attachments WHERE brand_id = ? AND talk_id = ? ${removed ? '' : 'AND removed_at IS NULL'} ORDER BY n`, B(), Number(talkId)).map(row);
}
export const byRef = (talkId, r) => {
  const n = Number(/^A?(\d+)$/i.exec(String(r || '').trim())?.[1]);
  return n ? row(one('SELECT * FROM attachments WHERE brand_id = ? AND talk_id = ? AND n = ? AND removed_at IS NULL', B(), Number(talkId), n)) : null;
};

// What a turn reads: the ones named (A1, A2…), or else every one not read yet. At most a turn's worth.
export function forTurn(talkId, refs = null) {
  const live = list(talkId);
  if (Array.isArray(refs) && refs.length) {
    const asked = [...new Set(refs.map(r => String(r).trim().toUpperCase()))];
    const named = asked.map(r => byRef(talkId, r));
    const missing = asked.filter((r, i) => !named[i]);
    if (missing.length) throw bad(`No ${missing.join(', ')} in this talk. It has ${live.map(a => a.ref).join(', ') || 'none'}.`, 404);
    return named.filter(a => !a.file_gone_at && a.status !== 'read').slice(0, TURN_MAX);
  }
  return live.filter(a => ['stored', 'held'].includes(a.status) && !a.file_gone_at).slice(0, TURN_MAX);
}

// What Claude sees of a picture: a JPEG at most LONG_SIDE on its long side (ffmpeg, as lib/production.js pictureFor). When
// ffmpeg cannot open it, a PNG, JPEG or WebP under 5 MB (Claude's own limit for one picture) goes as it is.
function shrink(file) {
  const scale = `scale='min(${LONG_SIDE},iw)':'min(${LONG_SIDE},ih)':force_original_aspect_ratio=decrease`;
  return new Promise(resolve => execFile('ffmpeg', ['-v', 'error', '-i', file, '-vf', scale, '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', '-q:v', '3', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, timeout: 30000 }, (err, out) => resolve(err || !out?.length ? null : out)));
}
export async function pictures(rows) {
  const shown = [], failed = [];
  for (const a of rows.filter(x => x.kind === 'image')) {
    let file;
    try { file = brandFile('attachments', a.r2_name); } catch { file = null; }
    if (!file || !fs.existsSync(file)) { failed.push([a, 'the file is gone']); continue; }
    const small = await shrink(file);
    if (small) { shown.push({ ref: a.ref, media_type: 'image/jpeg', data: small.toString('base64') }); continue; }
    if (a.mime !== 'image/heic' && a.bytes <= 5 * 1024 * 1024) { shown.push({ ref: a.ref, media_type: a.mime, data: fs.readFileSync(file).toString('base64') }); continue; }
    failed.push([a, a.mime === 'image/heic' ? 'this HEIC picture could not be opened: send it as JPG or PNG' : 'the picture could not be made small enough to read']);
  }
  for (const [a, why] of failed) setStatus(a, 'failed', why);
  return { shown, failed: failed.map(([a]) => a.ref) };
}

const setStatus = (a, status, reason = null) => run('UPDATE attachments SET status = ?, reason = ? WHERE id = ? AND brand_id = ?', status, reason, a.id, B());
// Not read in this turn, and why (the cap, no Claude): it is read with a later turn, once that changes.
export const hold = (rows, reason) => rows.forEach(a => setStatus(a, 'held', clip(reason, 200)));
// What Claude saw in each picture, kept so later turns read it and not the file. seen: Claude's own lines, by ref.
// The turn's cost (one generation row) is shared over what was read in it.
export function markRead(rows, seen, { usd = 0, generationId = null } = {}) {
  const by = new Map((Array.isArray(seen) ? seen : []).filter(s => s && typeof s === 'object').map(s => [String(s.ref || '').toUpperCase(), s]));
  const each = rows.length ? r4(usd / rows.length) : 0;
  return rows.map(a => {
    const s = by.get(a.ref) || {};
    const read = { shows: clip(s.shows ?? s.what, 300) || null, colours: (Array.isArray(s.colours ?? s.colors) ? (s.colours ?? s.colors) : []).map(c => clip(c, 40)).filter(Boolean).slice(0, 8),
      text: clip(s.text, 300) || null, person: s.person === true, source: `${a.ref}, ${a.name}` };
    run(`UPDATE attachments SET status = 'read', reason = NULL, read = ?, cost_usd = ?, generation_id = ? WHERE id = ? AND brand_id = ?`, JSON.stringify(read), each, generationId, a.id, B());
    return { ref: a.ref, name: a.name, ...read };
  });
}

// The chip of one attachment: an exact state, never "done" (PLAN.md §1.5).
export function stateOf(a) {
  if (a.removed_at) return { state: 'removed', words: 'removed by the person who sent it', tone: '' };
  if (a.status === 'read') {
    const what = a.read?.shows ? `read: ${clip(a.read.shows, 60)}` : 'read';
    return { state: 'read', words: a.file_gone_at ? `${what} (the file was deleted after ${KEEP_DAYS} days)` : what, tone: 'ok' };
  }
  if (a.file_gone_at) return { state: 'gone', words: `the file was deleted after ${KEEP_DAYS} days, before it was read`, tone: '' };
  if (a.status === 'held') return { state: 'held', words: `held: ${a.reason || 'not read yet'}`, tone: 'warn' };
  if (a.status === 'failed') return { state: 'failed', words: `could not read: ${a.reason || 'unknown'}`, tone: 'bad' };
  return { state: 'uploaded', words: 'uploaded, read with your next message', tone: 'tint' };
}
// What the page, the API and the MCP show of one attachment. The file's link is the brand's own page path.
export const view = a => {
  const s = stateOf(a);
  return { ref: a.ref, kind: a.kind, name: a.name, bytes: a.bytes, state: s.state, says: s.words, read: a.status === 'read' ? a.read : null,
    cost_usd: a.cost_usd ?? null, sent_at: a.created_at, by: a.created_by ?? null,
    file: a.removed_at || a.file_gone_at ? null : `/flows/talk/${a.talk_id}/attachments/${a.ref}` };
};

// What one turn will cost to read: the turn itself (talkUsd) plus each picture. An estimate, said before, never a stop (D8).
export const estimate = (rows, talkUsd) => r4(talkUsd + rows.filter(a => a.kind === 'image').length * IMAGE_USD);

// The lines the prompt carries (PLAN.md §3.3): every attachment of the talk, the ones shown in this turn named in the
// order of their pictures, the ones read before with what was seen. Between marks, as data.
export function promptLines(all_, shownRefs = []) {
  if (!all_.length) return '';
  const lines = all_.map(a => {
    const i = shownRefs.indexOf(a.ref);
    if (i >= 0) return `${a.ref} picture "${a.name}": shown above as picture ${i + 1}`;
    if (a.status === 'read' && a.read) return `${a.ref} picture "${a.name}", read before: ${[a.read.shows, a.read.colours?.length ? `colours ${a.read.colours.join(', ')}` : '', a.read.text ? `text on it "${a.read.text}"` : '', a.read.person ? 'a real person is in it' : ''].filter(Boolean).join('; ')}`;
    return `${a.ref} picture "${a.name}": not read (${stateOf(a).words})`;
  });
  return lines.join('\n');
}

// The person who sent a file removes it (D7): the file goes now, its number stays taken, what was read goes with it.
export function remove(talkId, r, { userId }) {
  const a = byRef(talkId, r);
  if (!a) throw bad('No such file in this talk.', 404);
  if (!userId || Number(a.created_by) !== Number(userId)) throw bad('Only the person who sent a file can remove it.', 403);
  dropFile(a);
  run(`UPDATE attachments SET removed_at = CURRENT_TIMESTAMP, removed_by = ?, read = NULL, status = 'removed', file_gone_at = COALESCE(file_gone_at, CURRENT_TIMESTAMP) WHERE id = ? AND brand_id = ?`, userId, a.id, B());
  return view(get(a.id));
}
// The file of one attachment, for its page link: this brand's, this talk's, still kept.
export function fileOf(talkId, r) {
  const a = byRef(talkId, r);
  if (!a || a.file_gone_at) return null;
  const file = brandFile('attachments', a.r2_name);
  return fs.existsSync(file) ? { file, mime: a.mime, name: a.name } : null;
}

function dropFile(a) {
  try { fs.rmSync(brandFile('attachments', a.r2_name, Number(a.brand_id)), { force: true }); } catch { /* a bad name: nothing to remove */ }
}
// Files older than KEEP_DAYS, of every brand, are deleted; their rows and what was read stay (D7). Runs at most once an
// hour, from the calls that list or add attachments.
let swept = 0;
export function sweep({ now = Date.now(), force = false } = {}) {
  if (!force && now - swept < 3600 * 1000) return 0;
  swept = now;
  const old = all(`SELECT * FROM attachments /* every brand */ WHERE file_gone_at IS NULL AND created_at <= datetime(?, 'unixepoch', ?)`,
    Math.floor(now / 1000), `-${KEEP_DAYS} days`);
  for (const a of old) {
    dropFile(a);
    run('UPDATE attachments /* every brand */ SET file_gone_at = CURRENT_TIMESTAMP WHERE id = ?', a.id);
  }
  return old.length;
}
