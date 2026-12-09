// Precedents, not rules (the team, 7 Oct 2026; production plan, step 1.1). For content and marketing the team keeps no
// rules, only precedents: what it tried, on which pieces, how it went, and how strong that makes it. A precedent can be
// followed, adapted or broken; breaking one is an experiment, not a mistake. Fixed are only the team's own guardrails
// (money with a yes, the mascot and the logo with a tick, technical safety), and those are not precedents.
//
// One shape, two homes:
// - the brand brain's entries (brand_rules, edited on /brand) stay where they are. Each row reads as a precedent here
//   (entries()): its status is its strength (db.strengthOf), its dates come from the brand brain's versions, and its
//   reactions from the suggestions made for it (used, edited, dismissed). Nothing is migrated, so nothing can be lost,
//   and db.brandText() reads the same rows as before.
// - the precedents the pieces make (the tables below): a voice choice (how the lines start, the name's spelling, the
//   hook's length), a text look, a font, a branding level, a recipe, a format, a territory and the like, each with the
//   pieces it was tried on, their posts and numbers, and how the team reacted. Vetto reads the voice ones from every
//   finished or posted piece's words (syncPieces, with the same reading as the text check's hints, textcheck.styleOf, so
//   both always count alike); production records the rest (record, recordPiece); publishing adds posts and numbers
//   (attachResult). The linked posts and metric_snapshots are read as they are: numbers already measured count with no
//   second call.
// A new precedent starts as an experiment. Vetto never changes a strength by itself: a person sets it on the Brand brain.
import { db, one, all, run, tx, json, strengthOf, brandVersion, pieceRows } from './db.js';
import { B, currentBrand } from './brand-context.js';
import { mascotOf } from './shots.js';
import { itemsOfProduction, styleOf } from './textcheck.js';
import { BRANDING } from './claude.js';
import * as ledger from './ledger.js';
import * as records from './post-records.js';

// A precedent is unique per brand (brand_id, lib/brand-migrate.js rebuilds an older table at start).
db.exec(`
CREATE TABLE IF NOT EXISTS precedents (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  strength TEXT NOT NULL DEFAULT 'experiment', source TEXT NOT NULL, set_by INTEGER, set_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  brand_id INTEGER NOT NULL REFERENCES brands(id), UNIQUE (brand_id, kind, value)
);
CREATE TABLE IF NOT EXISTS precedent_evidence (
  id INTEGER PRIMARY KEY, precedent_id INTEGER NOT NULL REFERENCES precedents(id), production_id INTEGER,
  reaction TEXT, source TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', measure REAL, recorded_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS precedent_evidence_piece ON precedent_evidence (precedent_id, production_id) WHERE production_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS precedent_evidence_production ON precedent_evidence (production_id);
CREATE TABLE IF NOT EXISTS piece_results (
  production_id INTEGER PRIMARY KEY, posts TEXT NOT NULL DEFAULT '[]', numbers TEXT NOT NULL DEFAULT '{}',
  note TEXT NOT NULL DEFAULT '', updated_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);`);
// Since M3 (9 Dec 2026) the posts part of piece_results is no longer written: a link attached to a result is a row of
// `posts` (lib/post-records.js, kind 'result' unless the post is already there), read from there. The numbers part and the
// note stay here: they are what a result adds. The old lists are copied in once.
records.migratePosts();

// ---------------------------------------------------------------- the words
export const STRENGTH_LABELS = { strong: 'Strong precedent', experiment: 'Experiment', open: 'Open', didnt_work: "Didn't work" };
export const STRENGTH_ORDER = ['strong', 'experiment', 'open', 'didnt_work'];
// Where a precedent comes from: a person chose it on a piece, numbers showed it, a suggestion the team used, or Vetto read
// it from the finished pieces' words.
export const SOURCES = ['team choice', 'result', 'proposal', 'pieces'];
// How the team reacted to it: kept it as proposed, changed it, or turned it down.
export const REACTIONS = ['used', 'edited', 'dismissed'];
// Hook length: the first line's words, grouped (the starting point is 3 to 8 words, creative/4-create).
export const HOOK_BUCKETS = [[1, 4, '1-4 words'], [5, 8, '5-8 words'], [9, Infinity, '9 or more words']];
const hookBucket = n => HOOK_BUCKETS.find(([a, b]) => n >= a && n <= b)?.[2];

// The kinds a piece can record. `under` is the brand brain section the evidence shows under, when there is one; `derived`
// kinds are read from the piece's words by Vetto; `many`: a piece can have several values at once (the name, written two
// ways). Any other short slug is a kind too (first_frame, end_card, song...): consistency with room to try new things.
export const KINDS = {
  casing: { label: 'How the lines start', under: 'Voice', derived: true },
  name: { label: "The name's spelling", under: 'Voice', derived: true, many: true },
  hook_length: { label: 'Hook length', under: 'Voice', derived: true },
  voice: { label: 'Tone of voice', under: 'Voice' },
  look: { label: 'Text look', under: 'Code: typeface' },
  font: { label: 'Font', under: 'Code: typeface' },
  branding: { label: 'Branding level' },
  recipe: { label: 'Recipe', under: 'Code: recurring format' },
  format: { label: 'Format', under: 'Code: recurring format' },
  // The content format a post was made in, as the team types it in the daily log (lib/results-log.js): POV, a skit,
  // "This vs that". Not the medium above ("video 9:16"), which production records by itself.
  content_format: { label: 'Content format', under: 'Code: recurring format' },
  territory: { label: 'Territory', under: 'Territories' },
  humour: { label: 'Humour', under: 'Humour' },
  // Labelled with the brand's mascot's name (its kit); 'Mascot' outside a brand or for a brand without one.
  mascot: { get label() { return (currentBrand() && mascotOf()?.name) || 'Mascot'; }, under: 'Code: mascot' },
  // A small experiment from the content method (method/TESTS.md, lib/methodtests.js): its value is the test's id ("T08").
  // `own`: it has its own group on the Brand brain (Tests), not a line in "What our pieces show".
  method_test: { label: 'Method test', own: true },
};
// The brand brain's sections, read as kinds (an entry is a precedent of its kind).
const SECTION_KINDS = [[/^voice$/i, 'voice'], [/^humou?r$/i, 'humour'], [/^territor/i, 'territory'],
  [/^(trait|personality|positioning|big idea|icp)\b/i, 'persona'], [/^code: colou?rs?$/i, 'look'], [/^code: (typefaces?|fonts?)$/i, 'font'],
  [/^code: mascot/i, 'mascot'], [/^code: (slogan|name)/i, 'message'], [/^code: recurring format/i, 'format'], [/^content:/i, 'recipe'],
  [/^real life/i, 'activation'], [/^(caution|red line|final test)/i, 'caution'], [/^offer:/i, 'offer'], [/^audience:/i, 'audience']];
export const kindOfSection = section => SECTION_KINDS.find(([re]) => re.test(String(section ?? '').trim()))?.[1] || 'other';
export const kindLabel = k => KINDS[k]?.label || `${String(k)[0].toUpperCase()}${String(k).slice(1).replace(/_/g, ' ')}`;

const CASING = { lowercase: 'lowercase', capital: 'a capital' };
const describe = (kind, value) => ({
  casing: () => (value === 'lowercase' ? 'Lines start in lowercase' : 'Lines start with a capital'),
  name: () => `The name written "${value}"`,
  hook_length: () => `A hook of ${value} on its first line`,
  branding: () => `Branding: ${BRANDING[value] || value}`,
}[kind]?.() || `${kindLabel(kind)}: ${value}`);
// How a value reads in a sentence ("started their lines in lowercase").
const valueLabel = (kind, value) => (kind === 'casing' ? CASING[value] || value : kind === 'branding' ? BRANDING[value] || value : value);

// ---------------------------------------------------------------- small helpers
const clean = (v, n = 1000) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, n);
const hasTable = name => Boolean(one(`SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?`, name));
const columns = table => new Set(all(`PRAGMA table_info(${table})`).map(c => c.name));
// A write that joins the caller's transaction when there is one (production records inside its own).
const atomic = fn => (db.isTransaction ? fn() : tx(fn));
const marks = list => list.map(() => '?').join(', ');
const fmt = n => Number(n).toLocaleString('en');
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function kindKey(kind) {
  const k = String(kind ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(k)) throw new Error('A precedent needs its kind: casing, name, hook_length, look, font, branding, recipe, format, territory, or another short word.');
  return k;
}
function sourceKey(source) {
  const s = String(source ?? 'team choice').trim().toLowerCase();
  if (!SOURCES.includes(s)) throw new Error(`Say where it comes from: ${SOURCES.join(', ')}.`);
  return s;
}
function pieceId(piece, { required = false } = {}) {
  const id = piece && typeof piece === 'object' ? piece.id : piece;
  if (id === null || id === undefined || id === '') {
    if (required) throw new Error('Say which piece.');
    return null;
  }
  if (!Number.isInteger(Number(id)) || !hasTable('productions') || !one('SELECT id FROM productions WHERE id = ? AND brand_id = ?', Number(id), B())) throw new Error('This piece does not exist.');
  return Number(id);
}
// A piece's value (or, for a `many` kind, its whole set): [{ value, measure }]. A hook length is a number of words.
function valuesOf(kind, value) {
  const list = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];
  if (list.length > 1 && !KINDS[kind]?.many) throw new Error(`One value per piece for ${kindLabel(kind).toLowerCase()}.`);
  if (kind === 'hook_length') {
    return list.map(v => {
      const n = Math.round(Number(String(v).match(/\d+/)?.[0]));
      if (!Number.isFinite(n) || n < 1) throw new Error('A hook length is its number of words.');
      return { value: hookBucket(n), measure: n };
    });
  }
  return [...new Set(list.map(v => clean(v, 200)).filter(Boolean))].map(v => ({ value: v, measure: null }));
}
function cleanNumbers(numbers) {
  if (numbers === null || numbers === undefined) return {};
  if (typeof numbers !== 'object' || Array.isArray(numbers)) throw new Error('Numbers are an object, such as { views: 1200, shares: 14 }.');
  const out = {};
  for (const [k, v] of Object.entries(numbers).slice(0, 20)) {
    if (/^[a-z][a-z0-9_]{0,29}$/.test(k) && v !== null && v !== '' && Number.isFinite(Number(v))) out[k] = Number(v);
  }
  return out;
}
function cleanUrl(u) {
  const s = clean(u, 500);
  if (!/^https?:\/\/\S+$/i.test(s)) throw new Error('A post link starts with https://.');
  return s;
}

// ---------------------------------------------------------------- writing
function upsertPrecedent(kind, value, source, description = '') {
  const row = one('SELECT id FROM precedents WHERE brand_id = ? AND kind = ? AND value = ?', B(), kind, value);
  if (row) {
    if (description) run('UPDATE precedents SET description = ? WHERE id = ? AND brand_id = ?', clean(description, 300), row.id, B());
    return row.id;
  }
  return Number(run('INSERT INTO precedents (brand_id, kind, value, description, strength, source) VALUES (?, ?, ?, ?, ?, ?)',
    B(), kind, value, clean(description, 300) || describe(kind, value), 'experiment', source).lastInsertRowid);
}
const touch = id => run('UPDATE precedents SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', id, B());

// A piece's evidence of one kind becomes exactly `next`: the piece's other values of that kind go (a piece has one value
// per kind, or one set for the name).
function setPieceValues(kind, next, piece, source, { note = '', reaction = null, userId = null, description = '' } = {}) {
  const keep = [];
  for (const v of next) {
    const pid = upsertPrecedent(kind, v.value, source, description);
    const row = one('SELECT id FROM precedent_evidence WHERE brand_id = ? AND precedent_id = ? AND production_id = ?', B(), pid, piece);
    if (row) {
      run(`UPDATE precedent_evidence SET source = ?, reaction = COALESCE(?, reaction), note = CASE WHEN ? != '' THEN ? ELSE note END,
        measure = ?, recorded_by = COALESCE(?, recorded_by), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
      source, reaction, note, note, v.measure, userId, row.id, B());
    } else {
      run('INSERT INTO precedent_evidence (brand_id, precedent_id, production_id, reaction, source, note, measure, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        B(), pid, piece, reaction, source, note, v.measure, userId);
    }
    touch(pid);
    keep.push(pid);
  }
  const others = all(`SELECT e.id, e.precedent_id FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id
    WHERE p.brand_id = ? AND p.kind = ? AND e.production_id = ?${keep.length ? ` AND e.precedent_id NOT IN (${marks(keep)})` : ''}`, B(), kind, piece, ...keep);
  for (const o of others) { run('DELETE FROM precedent_evidence WHERE id = ? AND brand_id = ?', o.id, B()); touch(o.precedent_id); }
  return keep;
}

// RECORD a precedent (vetto-production when a piece is finished or posted; anyone with evidence):
//   precedents.record({ kind, value, piece, source, note })
// kind: casing, name, hook_length, voice, look, font, branding, recipe, format, territory, humour, mascot, or another
//   short slug. value: a string; for `name` a list (the piece's whole set); for hook_length the number of words.
// piece: a production id (or the row). With a piece, its value of that kind is replaced, so recording again is safe.
//   Without one, the evidence is a note on the precedent ("lowercase hooks had twice the share rate in week 41").
// source: 'team choice' (the default), 'result', 'proposal' or 'pieces'. note: a short line, kept with the evidence.
// Optional: reaction ('used' | 'edited' | 'dismissed': how the team took it), post and numbers (as attachResult),
//   description (the precedent's own short line), userId.
// Returns { kind, precedents: [ids], piece }. It never changes a strength: a new precedent starts as an experiment.
export function record({ kind, value, piece = null, source = 'team choice', note = '', reaction = null, post = null, numbers = null, description = '', userId = null } = {}) {
  const k = kindKey(kind);
  const src = sourceKey(source);
  const id = pieceId(piece);
  if (reaction !== null && !REACTIONS.includes(reaction)) throw new Error(`A reaction is ${REACTIONS.join(', ')}.`);
  const next = valuesOf(k, value);
  if (!next.length && id === null) throw new Error('A precedent needs its value.');
  if ((post || numbers) && id === null) throw new Error('A post and its numbers belong to a piece.');
  const text = clean(note, 500);
  return atomic(() => {
    let ids;
    if (id !== null) ids = setPieceValues(k, next, id, src, { note: text, reaction, userId, description });
    else {
      ids = next.map(v => {
        const pid = upsertPrecedent(k, v.value, src, description);
        run('INSERT INTO precedent_evidence (brand_id, precedent_id, production_id, reaction, source, note, measure, recorded_by) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)',
          B(), pid, reaction, src, text, v.measure, userId);
        touch(pid);
        return pid;
      });
    }
    if (post || numbers) attachResult({ piece: id, post, numbers, userId });
    return { kind: k, precedents: ids, piece: id };
  });
}

// ATTACH what a posted piece did (vetto-publish): a post link and its numbers. Numbers merge with what is there (the
// newest value of each wins); the link goes into the one post record (lib/post-records.js), once.
// The answer's posts: every link of the piece's posts, as the evidence reads them (postUrls). The TikTok link and metric_snapshots are read as they are, so this is for what
// they do not hold: an Instagram post, downloads from a tracked link, an ad's results.
//   precedents.attachResult({ piece, post: 'https://…', numbers: { views: 1200, shares: 14, downloads: 9 }, note })
// Returns { piece, posts, numbers }.
export function attachResult({ piece, post = null, numbers = null, note = '', userId = null } = {}) {
  const id = pieceId(piece, { required: true });
  const url = post ? cleanUrl(post) : null;
  const nums = cleanNumbers(numbers);
  const text = clean(note, 500);
  if (!url && !Object.keys(nums).length && !text) throw new Error('Attach a post link, numbers or a note.');
  const was = one('SELECT * FROM piece_results WHERE production_id = ? AND brand_id = ?', id, B());
  const merged = { ...json(was?.numbers, {}), ...nums };
  if (url && !one('SELECT id FROM posts WHERE brand_id = ? AND production_id = ? AND url = ? AND removed_at IS NULL', B(), id, url)) {
    records.add({ kind: 'result', production_id: id, platform: records.platformOfUrl(url) || 'other', url, posted_by: userId, source: 'result' });
  }
  // the posts column keeps what it held before M3, unwritten
  run(`INSERT INTO piece_results (brand_id, production_id, numbers, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (production_id) DO UPDATE SET numbers = excluded.numbers,
    note = CASE WHEN excluded.note != '' THEN excluded.note ELSE piece_results.note END, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`,
  B(), id, JSON.stringify(merged), text, userId);
  return { piece: id, posts: postUrls(id), numbers: merged };
}

// The voice of one piece, read from its words: how its lines start, the name as it writes it, its hook's length.
// A kind a person recorded for this piece by hand is left as they recorded it. Returns the changes.
function syncPiece(p, { dryRun = false } = {}) {
  const s = styleOf(itemsOfProduction(p));
  const want = { casing: s.casing ? [s.casing] : [], name: s.names, hook_length: s.hookWords !== null ? [s.hookWords] : [] };
  const changes = [];
  for (const [kind, vals] of Object.entries(want)) {
    const next = valuesOf(kind, vals);
    const have = all(`SELECT e.source, e.measure, p.value FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id
      WHERE p.brand_id = ? AND p.kind = ? AND e.production_id = ?`, B(), kind, p.id);
    if (have.some(h => h.source !== 'pieces')) continue;
    const same = have.length === next.length && next.every(n => have.some(h => h.value === n.value && (h.measure ?? null) === (n.measure ?? null)));
    if (same) continue;
    changes.push({ piece: p.id, kind, from: have.map(h => h.value), to: next.map(n => n.value), measure: next[0]?.measure ?? null });
    if (!dryRun) setPieceValues(kind, next, p.id, 'pieces');
  }
  return changes;
}

// The finished and posted pieces, read from the database as they are.
function finishedPieces() {
  if (!hasTable('productions')) return [];
  const cols = columns('productions');
  const or = [cols.has('tiktok_video_id') && 'tiktok_video_id IS NOT NULL',
    hasTable('posts') && 'id IN (SELECT production_id FROM posts WHERE brand_id = productions.brand_id AND removed_at IS NULL AND production_id IS NOT NULL)'].filter(Boolean);
  return all(`SELECT * FROM productions WHERE brand_id = ? AND (status = 'done' OR ${or.join(' OR ')}) ORDER BY id`, B());
}

// SEED and keep current: the voice precedents of every finished or posted piece (how the lines start, the name's spelling,
// the hook's length), recorded as evidence with the source 'pieces'. Safe to run any number of times: it changes only what
// differs, and never a strength, a brand brain entry or what a person recorded. The app runs it by itself on its own
// database when the pieces change (syncIfChanged); `npm run precedents:sync` runs it by hand (--dry-run records nothing).
// Returns { pieces, changes: [{ piece, kind, from, to }] }.
export function syncPieces({ dryRun = false } = {}) {
  const pieces = finishedPieces();
  const changes = [];
  const go = () => { for (const p of pieces) changes.push(...syncPiece(p, { dryRun })); };
  if (dryRun) go(); else atomic(go);
  return { pieces: pieces.length, changes };
}

// What the finished and posted pieces look like now, in one line: when it changes, the voice is read again.
const lastSignature = new Map(); // per brand
function signature() {
  if (!hasTable('productions')) return '';
  const cols = columns('productions');
  const text = ['script', 'overlay', 'slides', 'design', 'layers'].filter(c => cols.has(c)).map(c => `LENGTH(COALESCE(${c}, ''))`).join(' + ') || '0';
  const posted = cols.has('tiktok_video_id') ? 'tiktok_video_id IS NOT NULL' : '0';
  const r = one(`SELECT COUNT(*) AS n, MAX(id) AS m, ${cols.has('finished_at') ? 'MAX(finished_at)' : 'NULL'} AS f, SUM(${text}) AS t, SUM(${posted}) AS p
    FROM productions WHERE brand_id = ? AND (status = 'done' OR ${posted})`, B());
  const manual = hasTable('posts') ? one('SELECT COUNT(*) AS n, MAX(id) AS m FROM posts WHERE brand_id = ? AND removed_at IS NULL AND production_id IS NOT NULL', B()) : null;
  const results = one(`SELECT COUNT(*) AS n, MAX(updated_at) AS u FROM piece_results WHERE brand_id = ?`, B());
  return JSON.stringify([r, manual, results]);
}
export function syncIfChanged() {
  const s = signature();
  if (s === lastSignature.get(B())) return null;
  const out = syncPieces();
  lastSignature.set(B(), s);
  return out;
}

// RECORD A PIECE in one call (vetto-production, when a piece is finished or posted): its voice is read from its words
// now, its branding level is taken from the piece, and what it passes is recorded as the team's choice.
//   precedents.recordPiece(p, { look: 'tiktok-classic', font: 'TikTok Sans', recipe: 'meme-on-original', format: 'video 9:16' })
// Any kind can be passed the same way (territory, first_frame...). Returns { [kind]: record() result }.
export function recordPiece(piece, extra = {}) {
  const id = pieceId(piece, { required: true });
  const { source = 'team choice', userId = null, note = '', ...given } = extra || {};
  return atomic(() => {
    const p = one('SELECT * FROM productions WHERE id = ? AND brand_id = ?', id, B());
    syncPiece(p);
    const out = {};
    const branding = given.branding ?? p.branding;
    delete given.branding;
    if (branding) out.branding = record({ kind: 'branding', value: branding, piece: id, source, userId });
    for (const [k, v] of Object.entries(given)) {
      if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
      out[k] = record({ kind: k, value: v, piece: id, source, note, userId });
    }
    return out;
  });
}

// PROPOSE a precedent nobody has tried yet (lib/methodtests.js seeds the content method's tests this way):
//   precedents.propose({ kind: 'method_test', value: 'T08', description: 'Does …?' })
// A new one starts Open: a question, with no evidence. One that is there keeps its strength, its evidence and its source;
// only its short line follows the given one. Safe to run any number of times. Returns { id, added, changed }.
export function propose({ kind, value, description = '', source = 'proposal' } = {}) {
  const k = kindKey(kind);
  const src = sourceKey(source);
  const v = clean(value, 200);
  if (!v) throw new Error('A precedent needs its value.');
  const text = clean(description, 300) || describe(k, v);
  const row = one('SELECT id, description FROM precedents WHERE brand_id = ? AND kind = ? AND value = ?', B(), k, v);
  if (row) {
    if (row.description === text) return { id: row.id, added: false, changed: false };
    run('UPDATE precedents SET description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', text, row.id, B());
    return { id: row.id, added: false, changed: true };
  }
  const id = Number(run('INSERT INTO precedents (brand_id, kind, value, description, strength, source) VALUES (?, ?, ?, ?, ?, ?)', B(), k, v, text, 'open', src).lastInsertRowid);
  return { id, added: true, changed: false };
}

// A person sets a piece precedent's strength (the Brand brain). Returns true when it changed.
export function setStrength(id, strength, userId = null) {
  if (!STRENGTH_LABELS[strength]) throw new Error(`A strength is one of: ${STRENGTH_ORDER.join(', ')}.`);
  const p = one('SELECT * FROM precedents WHERE id = ? AND brand_id = ?', Number(id), B());
  if (!p) throw new Error('This precedent does not exist.');
  if (p.strength === strength) return false;
  run('UPDATE precedents SET strength = ?, set_by = ?, set_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', strength, userId, p.id, B());
  ledger.record({ userId }, { kind: 'decide', action: 'approve', subject: { type: 'precedent', id: p.id }, payload: { what: p.description || p.value, from: p.strength, to: strength, taste_kind: p.kind } });
  return true;
}

// ---------------------------------------------------------------- reading
// The pieces, as evidence: where they are (finished, posted), their posts and their numbers, with nothing copied: the
// linked TikTok post, the manual posts, what was attached here, and the newest metric snapshot (its best views).
function postedSet() {
  const out = new Set();
  if (!hasTable('productions')) return out;
  if (columns('productions').has('tiktok_video_id')) for (const r of all('SELECT id FROM productions WHERE brand_id = ? AND tiktok_video_id IS NOT NULL', B())) out.add(r.id);
  if (hasTable('posts')) for (const r of all('SELECT DISTINCT production_id AS id FROM posts WHERE brand_id = ? AND removed_at IS NULL AND production_id IS NOT NULL', B())) out.add(r.id);
  return out;
}
function piecesInfo(ids, posted) {
  const out = new Map();
  const list = [...new Set(ids)].filter(x => x !== null && x !== undefined);
  if (!list.length || !hasTable('productions')) return out;
  const cols = columns('productions');
  const share = cols.has('tiktok_share_url') ? ', tiktok_share_url' : '';
  for (const p of all(`SELECT id, title, status${share} FROM productions WHERE brand_id = ? AND id IN (${marks(list)})`, B(), ...list)) {
    out.set(p.id, { id: p.id, href: `/productions/${p.id}`, title: p.title || `#${p.id}`, stage: posted.has(p.id) ? 'posted' : p.status === 'done' ? 'finished' : 'in the works',
      posts: p.tiktok_share_url ? [p.tiktok_share_url] : [], numbers: {}, views: null });
  }
  const found = [...out.keys()];
  if (!found.length) return out;
  // the posts' links: the linked TikTok post as its production has it (above), every other one from the one record
  if (hasTable('posts')) for (const m of all(`SELECT production_id, url FROM posts WHERE brand_id = ? AND production_id IN (${marks(found)}) AND url IS NOT NULL
    AND removed_at IS NULL AND kind != 'linked' ORDER BY id`, B(), ...found)) out.get(m.production_id).posts.push(m.url);
  if (hasTable('metric_snapshots') && columns('metric_snapshots').has('production_id')) {
    for (const s of all(`SELECT s.* FROM metric_snapshots s WHERE s.brand_id = ? AND s.production_id IN (${marks(found)})
      AND s.id = (SELECT MAX(id) FROM metric_snapshots x WHERE x.brand_id = s.brand_id AND x.production_id = s.production_id AND ${pieceRows('x')})`, B(), ...found)) {
      const x = out.get(s.production_id);
      for (const k of ['views', 'likes', 'comments', 'shares', 'saves', 'clicks', 'results']) if (s[k] !== null && s[k] !== undefined) x.numbers[k] = s[k];
    }
    for (const s of all(`SELECT production_id, MAX(views) AS v FROM metric_snapshots WHERE brand_id = ? AND production_id IN (${marks(found)}) AND ${pieceRows()} GROUP BY production_id`, B(), ...found)) out.get(s.production_id).views = s.v;
  }
  for (const r of all(`SELECT * FROM piece_results WHERE brand_id = ? AND production_id IN (${marks(found)})`, B(), ...found)) {
    const x = out.get(r.production_id);
    Object.assign(x.numbers, json(r.numbers, {}));
    if (Number.isFinite(x.numbers.views)) x.views = Math.max(x.views ?? 0, x.numbers.views);
  }
  for (const x of out.values()) x.posts = [...new Set(x.posts)];
  return out;
}
// Every link of a piece's posts, as the evidence reads them: { posts } of piecesInfo.
const postUrls = id => piecesInfo([id], postedSet()).get(id)?.posts || [];
const bestViews = list => { const v = list.map(x => x.views).filter(n => n !== null && n !== undefined); return v.length ? Math.max(...v) : null; };

// How one kind's evidence reads in a sentence, on the pieces the evidence counts.
function summaryOf(kind, basis, total, values) {
  const counted = values.filter(v => v.count);
  if (!counted.length) return `Nothing ${basis} to show yet.`;
  const views = v => (v.bestViews !== null ? ` (best ${fmt(v.bestViews)} views)` : '');
  if (kind === 'hook_length') {
    const hooks = counted.flatMap(v => v.pieces);
    const ms = hooks.map(x => x.measure).filter(n => n !== null && n !== undefined);
    const top = hooks.filter(x => x.views !== null).sort((a, b) => b.views - a.views)[0];
    return `${basis[0].toUpperCase()}${basis.slice(1)} hooks: ${median(ms)} words in the middle (${Math.min(...ms)} to ${Math.max(...ms)}), on ${plural(ms.length, 'piece')}${top ? `; the best-viewed had ${top.measure} (${fmt(top.views)} views)` : ''}.`;
  }
  if (KINDS[kind]?.many) return `${counted.map((v, i) => `"${v.value}" on ${i ? v.count : plural(v.count, `${basis} piece`)}${views(v)}`).join(', ')}.`;
  const say = (v, first) => (kind === 'casing' ? `${first ? 'started their lines ' : ''}${v.value === 'lowercase' ? 'in lowercase' : 'with a capital'}`
    : `${first ? 'used ' : ''}${kind === 'branding' ? valueLabel(kind, v.value) : `"${v.value}"`}`);
  const [top, ...rest] = counted;
  return `${top.count} of ${total} ${basis} pieces ${say(top, true)}${views(top)}${rest.length ? `, ${rest.map(v => `${v.count} ${say(v)}${views(v)}`).join(', ')}` : ''}.`;
}

// EVIDENCE for one kind (any agent, before choosing; the Brand brain):
//   precedents.evidenceFor(kind)
// Counts the posted pieces once anything is posted, the finished ones before that (the same as the text check's hints).
// Returns { kind, label, under, basis: 'posted' | 'finished', total, lean, summary, values: [{ id, value, label,
//   description, strength, strengthLabel, source, count, pieces: [{ id, href, title, stage, posts, views, numbers,
//   reaction, note, measure, at }], others, notes: [{ note, reaction, source, at }], bestViews, since, updated }] }.
// `lean` is the value on the most pieces, or null on a tie; it is a precedent to follow, adapt or break, never a rule.
export function evidenceFor(kind, { sync = true, posted = null } = {}) {
  const k = kindKey(kind);
  if (sync) syncIfChanged();
  const done = posted || postedSet();
  const basis = done.size ? 'posted' : 'finished';
  const heads = all('SELECT * FROM precedents WHERE brand_id = ? AND kind = ? ORDER BY id', B(), k);
  const rows = heads.length ? all(`SELECT * FROM precedent_evidence WHERE brand_id = ? AND precedent_id IN (${marks(heads)}) ORDER BY id`, B(), ...heads.map(h => h.id)) : [];
  const info = piecesInfo(rows.map(r => r.production_id), done);
  const onBasis = x => (basis === 'posted' ? x.stage === 'posted' : x.stage !== 'in the works');
  const values = heads.map(h => {
    const mine = rows.filter(r => r.precedent_id === h.id);
    const withPiece = mine.filter(r => r.production_id !== null && info.has(r.production_id))
      .map(r => ({ ...info.get(r.production_id), reaction: r.reaction, note: r.note, measure: r.measure, source: r.source, at: r.created_at }));
    const pieces = withPiece.filter(onBasis);
    return { id: h.id, value: h.value, label: valueLabel(k, h.value), description: h.description, strength: h.strength,
      strengthLabel: STRENGTH_LABELS[h.strength] || h.strength, source: h.source, count: pieces.length, pieces,
      others: withPiece.length - pieces.length, notes: mine.filter(r => r.production_id === null).map(r => ({ note: r.note, reaction: r.reaction, source: r.source, at: r.created_at })),
      bestViews: bestViews(pieces), since: h.created_at, updated: h.updated_at, setAt: h.set_at };
  }).filter(v => v.count || v.others || v.notes.length).sort((a, b) => b.count - a.count || a.id - b.id);
  const total = new Set(values.flatMap(v => v.pieces.map(x => x.id))).size;
  const lean = values[0]?.count && values[0].count > (values[1]?.count || 0) ? values[0].value : null;
  return { kind: k, label: kindLabel(k), under: KINDS[k]?.under || null, basis, total, lean, summary: summaryOf(k, basis, total, values), values };
}

// The brand brain's history, from its versions: when each entry first appeared and when it last changed. An entry is
// matched by its section (and which one, when a section repeats, such as Caution). Read again only after a new version.
const history = new Map(); // per brand: { version, map }
function ruleHistory() {
  const v = brandVersion();
  const had = history.get(B());
  if (had && had.version === v) return had.map;
  const map = new Map();
  for (const s of all('SELECT id, snapshot, created_at FROM brand_versions WHERE brand_id = ? ORDER BY id', B())) {
    const seen = new Map();
    for (const r of json(s.snapshot, []) || []) {
      const n = seen.get(r.section) || 0;
      seen.set(r.section, n + 1);
      const key = `${r.section}#${n}`;
      const sig = JSON.stringify([r.rule, r.yes_example, r.no_example, r.status]);
      const h = map.get(key);
      if (!h) map.set(key, { since: s.created_at, sinceVersion: s.id, changed: s.created_at, changedVersion: s.id, sig });
      else if (h.sig !== sig) Object.assign(h, { changed: s.created_at, changedVersion: s.id, sig });
    }
  }
  history.set(B(), { version: v, map });
  return map;
}

// How the team took the suggestions made for each entry (lib/proposals.js): used as proposed, edited, or dismissed.
function proposalReactions() {
  const out = new Map();
  if (!hasTable('brand_proposals')) return out;
  const cols = columns('brand_proposals');
  const how = cols.has('decided_how') ? 'decided_how' : 'NULL';
  // A summary for the page (kind 'summary') is not a reaction to the precedent itself.
  const entryOnly = cols.has('kind') ? ' AND kind IS NULL' : '';
  for (const r of all(`SELECT rule_id, status, ${how} AS how FROM brand_proposals WHERE brand_id = ? AND status != 'pending' AND rule_id IS NOT NULL${entryOnly}`, B())) {
    const e = out.get(r.rule_id) || out.set(r.rule_id, { used: 0, edited: 0, dismissed: 0 }).get(r.rule_id);
    e[r.how === 'edit' ? 'edited' : r.how === 'dismiss' || r.status === 'dismissed' ? 'dismissed' : 'used']++;
  }
  return out;
}

// THE BRAND BRAIN'S ENTRIES as precedents, in their order: { key, ruleId, kind, value (its text), description (its
// section), yes, no, strength, strengthLabel, source, reactions: { used, edited, dismissed }, since, sinceVersion,
// changed, changedVersion, kinds (the piece kinds whose evidence shows under it) }.
export function entries() {
  const h = ruleHistory();
  const reactions = proposalReactions();
  const seen = new Map();
  return all('SELECT * FROM brand_rules WHERE brand_id = ? ORDER BY position', B()).map(r => {
    const n = seen.get(r.section) || 0;
    seen.set(r.section, n + 1);
    const at = h.get(`${r.section}#${n}`) || {};
    const strength = strengthOf(r.status);
    const took = reactions.get(r.id) || { used: 0, edited: 0, dismissed: 0 };
    const section = r.section.trim().toLowerCase();
    return { key: `rule:${r.id}`, ruleId: r.id, kind: kindOfSection(r.section), value: r.rule, description: r.section, yes: r.yes_example, no: r.no_example,
      strength, strengthLabel: STRENGTH_LABELS[strength], source: took.used || took.edited ? 'proposal' : 'team choice', reactions: took,
      since: at.since || null, sinceVersion: at.sinceVersion || null, changed: at.changed || null, changedVersion: at.changedVersion || null,
      kinds: Object.keys(KINDS).filter(k => KINDS[k].under?.toLowerCase() === section) };
  });
}

// Everything the Brand brain shows: the entries, each with the evidence of its kinds, and every kind the pieces made.
// The piece kinds come in a fixed order (the voice first), then any new kind by name. A kind with its own group (the
// method's tests) stays out.
export function overview() {
  syncIfChanged();
  const posted = postedSet();
  const order = Object.keys(KINDS);
  const kinds = all('SELECT DISTINCT kind FROM precedents WHERE brand_id = ?', B()).map(r => r.kind).filter(k => !KINDS[k]?.own)
    .sort((a, b) => (order.includes(a) ? order.indexOf(a) : order.length) - (order.includes(b) ? order.indexOf(b) : order.length) || a.localeCompare(b));
  const evidence = new Map(kinds.map(k => [k, evidenceFor(k, { sync: false, posted })]).filter(([, ev]) => ev.values.length));
  return { basis: posted.size ? 'posted' : 'finished', kinds: [...evidence.values()],
    entries: entries().map(e => ({ ...e, evidence: e.kinds.map(k => evidence.get(k)).filter(Boolean) })) };
}
