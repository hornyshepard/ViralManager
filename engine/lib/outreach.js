// Outreach (Stage → Outreach, 9 Dec 2026; PR 2 of research/strategy-next/PLAN.md). The way "Outreach to 15 people who
// matter" (lib/intake.js WAYS.outreach) promised a list: journalists, partners or buyers written to one by one, with a
// link Vetto can count. This is that list, kept per brand:
//   outreach_lists   one list per push: its name, the goal it serves, the tracked link code the pitch carries, and the
//                    campaign's key messages (1 main + up to 3 more), written before anyone is written to, so the
//                    coverage that comes back can be checked against them (research/strategy-next/pr-coverage.md §1)
//   outreach_people  who is on it: name, outlet, tier (1 = the outlets the push aims at), how to reach them, and where
//                    it stands (to write → written to → answered / covered it / declined), with the day and a note
// Vetto sends nothing (VETTO.md §3.2): the person writes to each one; Vetto keeps the record.
import { db, one, all, run, today } from './db.js';
import { B } from './brand-context.js';

db.exec(`CREATE TABLE IF NOT EXISTS outreach_lists (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), name TEXT NOT NULL, goal_id INTEGER,
  link_code TEXT, messages TEXT NOT NULL DEFAULT '[]', created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  archived_at TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS outreach_people (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), list_id INTEGER NOT NULL REFERENCES outreach_lists(id),
  name TEXT NOT NULL, outlet TEXT, tier INTEGER NOT NULL DEFAULT 1, contact TEXT, state TEXT NOT NULL DEFAULT 'to_write',
  written_on TEXT, note TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT)`);
db.exec('CREATE INDEX IF NOT EXISTS outreach_people_list ON outreach_people (list_id)');

export const STATES = { to_write: 'to write', written: 'written to', answered: 'answered', covered: 'covered it', declined: 'declined' };
export const TIERS = { 1: 'Tier 1: the outlets this push aims at', 2: 'Tier 2', 3: 'Tier 3' };
export const MAX_MESSAGES = 4;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CODE = /^[a-z0-9_]{1,30}$/;

const fail = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const parse = (v, d) => { try { return JSON.parse(v); } catch { return d; } };

// The key messages: 1 to 4 concrete claims, the first is the main one. A message is a sentence a journalist could
// repeat ("Opens 7 March in Lisbon, free for the first month"), not one word ("innovation"): at least three words.
export function cleanMessages(list) {
  const arr = (Array.isArray(list) ? list : String(list ?? '').split('\n')).map(m => text(typeof m === 'object' ? m?.text : m, 200)).filter(Boolean);
  if (!arr.length) fail('messages: at least one key message, the main one first, written before anyone is written to.');
  if (arr.length > MAX_MESSAGES) fail(`messages: at most ${MAX_MESSAGES}, the main one first.`);
  const vague = arr.filter(m => m.split(' ').length < 3);
  if (vague.length) fail(`messages: each one a claim someone could repeat, at least three words ("${vague[0]}" is too short to check in coverage).`);
  return arr;
}

const listOut = l => l && ({ id: l.id, name: l.name, goal_id: l.goal_id, link_code: l.link_code, archived: Boolean(l.archived_at),
  created_at: l.created_at, messages: parse(l.messages, []).map((t, i) => ({ n: i + 1, main: i === 0, text: t })) });
const personOut = p => ({ id: p.id, list_id: p.list_id, name: p.name, outlet: p.outlet, tier: p.tier, contact: p.contact,
  state: p.state, state_label: STATES[p.state] || p.state, written_on: p.written_on, note: p.note, updated_at: p.updated_at || p.created_at });

const row = (id, brandId = B()) => one('SELECT * FROM outreach_lists WHERE id = ? AND brand_id = ?', Number(id), brandId) || null;

export function people(listId, brandId = B()) {
  return all('SELECT * FROM outreach_people WHERE list_id = ? AND brand_id = ? ORDER BY tier, id', Number(listId), brandId).map(personOut);
}
export function counts(list) {
  const c = Object.fromEntries(Object.keys(STATES).map(k => [k, 0]));
  for (const p of list) c[p.state] = (c[p.state] || 0) + 1;
  return { people: list.length, ...c };
}

// One list with its people and where they stand.
export function get(id, brandId = B()) {
  const l = row(id, brandId);
  if (!l) return null;
  const ps = people(l.id, brandId);
  return { ...listOut(l), people: ps, counts: counts(ps) };
}
// Every list of the brand, the open ones first, newest first.
export function lists({ archived = false, brandId = B() } = {}) {
  return all(`SELECT * FROM outreach_lists WHERE brand_id = ? ${archived ? '' : 'AND archived_at IS NULL'} ORDER BY archived_at IS NOT NULL, id DESC`, brandId)
    .map(l => { const ps = people(l.id, brandId); return { ...listOut(l), people: ps, counts: counts(ps) }; });
}
// The key messages of the brand's open lists, for the coverage that comes back (PR 3).
export const messagesOf = (brandId = B()) => lists({ brandId }).flatMap(l => l.messages.map(m => ({ list_id: l.id, ...m })));

function checkCode(code, brandId) {
  const c = text(code, 30).toLowerCase();
  if (!c) return null;
  if (!CODE.test(c)) fail('link_code: a tracked link code, lower-case letters, digits and "_" (make it on Signal → Links).');
  if (!one('SELECT 1 FROM tracked_links WHERE code = ? AND brand_id = ? AND archived_at IS NULL', c, brandId)) fail(`link_code: ${c} is not a tracked link of this brand; make it first (Signal → Links, or vetto_make_link).`, 404);
  return c;
}
function checkGoal(goal, brandId) {
  if (goal === undefined || goal === null || goal === '') return null;
  const g = one('SELECT id FROM goals WHERE id = ? AND brand_id = ?', Number(goal), brandId);
  if (!g) fail('goal: not a goal of this brand.', 404);
  return g.id;
}

// A new list: { name, messages, goal?, link_code? }.
export function create({ name, messages, goal, link_code } = {}, userId = null, brandId = B()) {
  const n = text(name, 80);
  if (!n) fail('name: what this push is, e.g. "Launch week, Lisbon tech press".');
  const msgs = cleanMessages(messages);
  const id = Number(run('INSERT INTO outreach_lists (brand_id, name, goal_id, link_code, messages, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    brandId, n, checkGoal(goal, brandId), checkCode(link_code, brandId), JSON.stringify(msgs), userId).lastInsertRowid);
  return get(id, brandId);
}

// Change a list: name, messages, goal, link_code, archived (true archives it, false opens it again). What is not sent stays.
export function update(id, b = {}, brandId = B()) {
  const l = row(id, brandId);
  if (!l) fail('That outreach list is not in Vetto.', 404);
  const set = [], vals = [];
  if (b.name !== undefined) { const n = text(b.name, 80); if (!n) fail('name: it cannot be empty.'); set.push('name = ?'); vals.push(n); }
  if (b.messages !== undefined) { set.push('messages = ?'); vals.push(JSON.stringify(cleanMessages(b.messages))); }
  if (b.goal !== undefined) { set.push('goal_id = ?'); vals.push(checkGoal(b.goal, brandId)); }
  if (b.link_code !== undefined) { set.push('link_code = ?'); vals.push(checkCode(b.link_code, brandId)); }
  if (b.archived !== undefined) set.push(b.archived === true || b.archived === 'true' || b.archived === '1' ? 'archived_at = COALESCE(archived_at, CURRENT_TIMESTAMP)' : 'archived_at = NULL');
  if (set.length) run(`UPDATE outreach_lists SET ${set.join(', ')} WHERE id = ? AND brand_id = ?`, ...vals, l.id, brandId);
  return get(l.id, brandId);
}

// Someone to write to: { name, outlet?, tier?, contact?, note? }. The same name at the same outlet is on a list once.
export function addPerson(listId, { name, outlet, tier, contact, note } = {}, userId = null, brandId = B()) {
  const l = row(listId, brandId);
  if (!l) fail('That outreach list is not in Vetto.', 404);
  if (l.archived_at) fail('That list is archived; open it again first.', 409);
  const n = text(name, 80);
  if (!n) fail('name: who is written to.');
  const o = text(outlet, 80) || null;
  const t = Number(tier ?? 1);
  if (!TIERS[t]) fail('tier: 1, 2 or 3 (1 = the outlets this push aims at).');
  if (one('SELECT 1 FROM outreach_people WHERE brand_id = ? AND list_id = ? AND lower(name) = lower(?) AND lower(COALESCE(outlet, \'\')) = lower(?)', brandId, l.id, n, o || '')) fail(`${n}${o ? ` (${o})` : ''} is already on this list.`, 409);
  const id = Number(run('INSERT INTO outreach_people (brand_id, list_id, name, outlet, tier, contact, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    brandId, l.id, n, o, t, text(contact, 120) || null, text(note, 300) || null, userId).lastInsertRowid);
  return personOut(one('SELECT * FROM outreach_people WHERE id = ? AND brand_id = ?', id, brandId));
}

// Where someone stands: { state, on?, note? }. "written" keeps the day it was written (today unless on is given).
export function setState(personId, { state, on, note } = {}, brandId = B()) {
  const p = one('SELECT * FROM outreach_people WHERE id = ? AND brand_id = ?', Number(personId), brandId);
  if (!p) fail('That person is not on an outreach list of this brand.', 404);
  if (!STATES[state]) fail(`state: one of ${Object.keys(STATES).join(', ')}.`);
  const day = on === undefined || on === null || on === '' ? null : String(on);
  if (day && (!DAY.test(day) || day > today())) fail('on: a day, YYYY-MM-DD, not in the future.');
  const written = state === 'to_write' ? null : (state === 'written' ? day || p.written_on || today() : p.written_on || day);
  run('UPDATE outreach_people SET state = ?, written_on = ?, note = COALESCE(?, note), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?',
    state, written, note === undefined ? null : text(note, 300) || null, p.id, brandId);
  return personOut(one('SELECT * FROM outreach_people WHERE id = ? AND brand_id = ?', p.id, brandId));
}

// The way "outreach" was confirmed (lib/intake.js confirm): the brand gets its first list, empty, waiting for its key
// messages and its people. Messages are the person's, so a placeholder is not invented: the list asks for them.
export function ensureFor(brandId, { name = 'Outreach to 15 people who matter', userId = null } = {}) {
  const open = one('SELECT id FROM outreach_lists WHERE brand_id = ? AND archived_at IS NULL ORDER BY id LIMIT 1', brandId);
  if (open) return open.id;
  return Number(run('INSERT INTO outreach_lists (brand_id, name, messages, created_by) VALUES (?, ?, \'[]\', ?)', brandId, text(name, 80), userId).lastInsertRowid);
}
