// The batch board (27 Oct 2026): the team's own batch board artifact (claude.ai, 26 Oct),
// brought into Vetto as a tab of Ideas, with the same structure. One tab per account, plus a weekly calendar.
// - A batch is one subject at one level of the funnel (TOFU, MOFU, BOFU), with an angle, made as three units. Its
//   name names the units: "Subject #1", "#2", "#3" (batchName). It belongs to one account (lib/social-accounts.js, the Accounts of Posting).
// - A unit has a type (why it is made), a format (the form it ships in), a tactic (Meme, UGC, Offer…), a reference (a
//   link, a Radar save or a file), the script adapted to the account and its level, the final content (the posted link
//   or a file), an owner (a person of the team) and a status: Idea, Scripted, Made, Posted (with the day it was posted).
// - Angles are one list for every batch; tactics start from the level's three and the team adds its own. Types and
//   formats are fixed lists, in the team's words (27 Oct 2026); an account's tab shows the mix of its types.
// - The calendar plans, per day, how many videos each account posts and from which batch; it says how many units of
//   that batch are ready (Made or Posted) and, for a day that has come, how many were posted.
// - Status (27 Oct 2026, the team: "when each idea is made and at what stage it is"): every unit of every account on one
//   list, each with the day it is planned for and its status. The calendar lists a unit on its planned day; a planned
//   day that has passed with the unit not posted makes it Late.
// - Posted, with the post's link (the team, 28 Oct 2026): the post goes into Posting → Numbers on its own (toNumbers).
// Everything saves on its own (public/board.js); without JavaScript a card's Save sends it. Deleting is undone with Undo,
// not asked twice. Nothing here spends money or calls a model.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, one, all, run, json, today, tx, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { money } from './market.js';
import { FEEDME_BRAND_ID } from './brand.js';
import { BRAND1_BOARD_ANGLES } from '../scripts/brand1-kit.js';
import { brandFile, brandFileForRead } from './brand-files.js';
import * as social from './social-accounts.js';
import * as characters from './characters.js';
import * as plans from './account-plans.js';
import * as posted from './posted.js';
import * as results from './results-log.js';

// 27 Oct 2026: what the artifact called a unit's format (Meme, UGC, Offer…) is its tactic; "format" is now the form a
// unit ships in (video, carousel…). A board made before keeps its values under the new name.
const columns = t => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
const renamed = columns('board_units').includes('format') && !columns('board_units').includes('tactic');
if (renamed) db.exec('ALTER TABLE board_units RENAME COLUMN format TO tactic');
if (columns('board_formats').length && !columns('board_tactics').length) db.exec('ALTER TABLE board_formats RENAME TO board_tactics');
// Angles, tactics and each person's pick are keyed per brand (brand_id, lib/brand-migrate.js rebuilds an older table at start).
db.exec(`
CREATE TABLE IF NOT EXISTS board_batches (
  id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, letter TEXT NOT NULL DEFAULT 'P', level TEXT NOT NULL DEFAULT 'TOFU',
  subject TEXT NOT NULL DEFAULT '', angle TEXT NOT NULL DEFAULT '', copied_from INTEGER, copied_from_account INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS board_units (
  batch_id INTEGER NOT NULL REFERENCES board_batches(id), n INTEGER NOT NULL, tactic TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '', format TEXT NOT NULL DEFAULT '',
  ref_link TEXT NOT NULL DEFAULT '', ref_file TEXT, script TEXT NOT NULL DEFAULT '', final_link TEXT NOT NULL DEFAULT '', final_file TEXT,
  owner_id INTEGER, status TEXT NOT NULL DEFAULT 'idea', posted_on TEXT, PRIMARY KEY (batch_id, n)
);
CREATE TABLE IF NOT EXISTS board_angles (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  brand_id INTEGER NOT NULL REFERENCES brands(id), UNIQUE (brand_id, name)
);
CREATE TABLE IF NOT EXISTS board_tactics (
  id INTEGER PRIMARY KEY, level TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT, brand_id INTEGER NOT NULL REFERENCES brands(id),
  UNIQUE (brand_id, level, name)
);
CREATE TABLE IF NOT EXISTS board_days (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, account_id INTEGER NOT NULL, videos INTEGER NOT NULL DEFAULT 1, batch_id INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS board_days_day ON board_days (day);
CREATE INDEX IF NOT EXISTS board_batches_account ON board_batches (account_id, deleted_at);
CREATE TABLE IF NOT EXISTS board_picks (user_id INTEGER NOT NULL, tab TEXT, who TEXT, brand_id INTEGER NOT NULL REFERENCES brands(id), PRIMARY KEY (user_id, brand_id));
`);
for (const c of ['type', 'format']) addColumn('board_units', c, "TEXT NOT NULL DEFAULT ''");
addColumn('board_units', 'plan_on', 'TEXT'); // the day the unit is planned for (Status, 27 Oct 2026)
// The post a Posted unit became in Numbers (toNumbers, 28 Oct 2026): its piece, the final link it was counted from, and
// whether the board added the post (1) or found it already in Vetto (0).
addColumn('board_units', 'production_id', 'INTEGER');
addColumn('board_units', 'counted_link', 'TEXT');
addColumn('board_units', 'post_made', 'INTEGER NOT NULL DEFAULT 0');
// The team's content plan (2 Nov 2026), round 16: a filming session per batch (the whole batch is filmed in one go: its day,
// time, place and who films), and per unit who is on camera, what to prepare, the time it posts and its caption. A batch
// can hold more than three videos (P4...); a video taken off keeps its row (removed_at), so Undo brings it back.
addColumn('board_batches', 'film_on', 'TEXT');
addColumn('board_batches', 'film_at', 'TEXT');
addColumn('board_batches', 'film_place', "TEXT NOT NULL DEFAULT ''");
addColumn('board_batches', 'film_by', "TEXT NOT NULL DEFAULT ''");
for (const c of ['on_camera', 'prep', 'caption']) addColumn('board_units', c, "TEXT NOT NULL DEFAULT ''");
addColumn('board_units', 'post_at', 'TEXT');
addColumn('board_units', 'removed_at', 'TEXT');
// The board (9 Nov 2026, the team's review of the Batches redesign): per unit, where it is filmed when that is not the
// batch's place, and what to prepare as a checklist ([{ t, done }]); `prep` keeps the same items as one line.
addColumn('board_units', 'place', "TEXT NOT NULL DEFAULT ''");
addColumn('board_units', 'prep_items', 'TEXT');
// A batch the approved Content stage put on the board (phase 3, PR F): its arm's link code, which ties it to its
// experiment (lib/experiments.js armByCode), and which stage batch it came from, so approving again adds no copy.
addColumn('board_batches', 'code', 'TEXT');
addColumn('board_batches', 'from_stage', 'TEXT');
// Brand 1's angles, made before brands, so its list does not start empty. They are brand 1's data and live with its kit
// (scripts/brand1-kit.js); this runs at import, with no brand behind it. A new brand starts with none and writes its own.
if (!one('SELECT 1 FROM board_angles WHERE brand_id = ? LIMIT 1', FEEDME_BRAND_ID)) {
  for (const name of BRAND1_BOARD_ANGLES) run('INSERT OR IGNORE INTO board_angles (brand_id, name) VALUES (?, ?)', FEEDME_BRAND_ID, name);
}

// The three levels of the funnel, in the team's words: what the audience feels, what to measure, and the three tactics
// a new batch starts from (one per unit). The letter names the batch's units when nobody types another.
export const LEVELS = {
  TOFU: { letter: 'P', feel: 'I know · they know you exist. Reach: views, % watched to the end, shares.', tactics: ['Meme', 'TikTok trend', 'Meme on a trend sound'] },
  MOFU: { letter: 'C', feel: 'I like · they like you. Follows and saves.', tactics: ['UGC', 'Utility', 'Lifehack'] },
  BOFU: { letter: 'A', feel: 'I love · they are fans. Link clicks and sign-ups.', tactics: ['Offer', 'Buy now', 'Sign up'] },
};
export const LEVEL_KEYS = Object.keys(LEVELS);
// How a level is written to people (8 Dec 2026, the team: "TOF/MOF/BOF, without the U at the end"): the stored value stays
// TOFU / MOFU / BOFU, so old rows and plans read the same; every page, API and MCP answer shows the short label, and
// every input takes either form (levelKey).
export const LEVEL_LABEL = { TOFU: 'TOF', MOFU: 'MOF', BOFU: 'BOF' };
export const levelLabel = k => LEVEL_LABEL[k] || k || '';
export function levelKey(v) {
  const k = String(v ?? '').trim().toUpperCase();
  if (LEVELS[k]) return k;
  return LEVEL_KEYS.find(x => LEVEL_LABEL[x] === k) || null;
}

// Why a unit is made (its type) and the form it ships in (its format), as the team set them on 27 Oct 2026. One type can
// ship in many formats and one format can carry many types; the type is chosen first, then the format that serves it.
export const TYPES = [
  ['educational', 'Educational', 'answers a question or solves a problem: a how-to, a tutorial, an FAQ'],
  ['inspirational', 'Inspirational', 'moves people toward what they want: a success story, a quote, a tip to grow'],
  ['entertainment', 'Entertainment', 'the experience before the information: a meme, humour, something relatable'],
  ['promotional', 'Promotional', 'asks for one action: buy, sign up, download, book'],
  ['community', 'Community', 'customers in their own words: their stories, testimonials, social proof'],
  ['newsworthy', 'Newsworthy', 'something new: a launch, news, a moment of the season'],
];
export const FORMATS = [
  ['Video', [['short_video', 'Short video'], ['long_video', 'Long video', 'YouTube'], ['live', 'Live']]],
  ['Visual', [['carousel', 'Carousel'], ['meme', 'Meme'], ['infographic', 'Infographic'], ['poster', 'Poster']]],
  ['Text', [['thread', 'Thread'], ['newsletter', 'Newsletter'], ['article', 'Blog article'], ['ebook', 'Ebook']]],
  ['Audio', [['podcast', 'Podcast'], ['voice_note', 'Voice note'], ['webinar', 'Webinar']]],
  ['Interactive', [['poll', 'Poll'], ['quiz', 'Quiz'], ['game', 'Game'], ['ar_filter', 'AR filter']]],
];
const FORMAT_KEYS = new Set(FORMATS.flatMap(([, list]) => list.map(([k]) => k)));
export const typeLabel = k => TYPES.find(([t]) => t === k)?.[1] || '';
// The rough mix one of the team's sources gives for social media: a reference to compare with, not a rule.
export const MIX_GUIDE = [['educational', '35–40%'], ['entertainment', '20–25%'], ['promotional', '10–15%']];
// The type each of the levels' own tactics usually serves, so a new unit starts with one; a new unit ships as a short
// video, what the accounts post. Both are only a start: anyone changes them, and a type chosen by hand stays.
const TACTIC_TYPE = { Meme: 'entertainment', 'TikTok trend': 'entertainment', 'Meme on a trend sound': 'entertainment',
  UGC: 'community', Utility: 'educational', Lifehack: 'educational', Offer: 'promotional', 'Buy now': 'promotional', 'Sign up': 'promotional' };
// Only the tactics above have a type: a name the team types (even "constructor") has none.
const suggested = tactic => (Object.hasOwn(TACTIC_TYPE, tactic) ? TACTIC_TYPE[tactic] : '');
const FIRST_FORMAT = 'short_video';
// The units of a board made before get the same start as a new one: their tactic's type, as a short video.
if (renamed) {
  for (const [tactic, type] of Object.entries(TACTIC_TYPE)) run("UPDATE board_units SET type = ? WHERE type = '' AND tactic = ? /* every brand */", type, tactic);
  run("UPDATE board_units SET format = ? WHERE format = '' /* every brand */", FIRST_FORMAT);
}
export const STATUSES = [['idea', 'Idea'], ['scripted', 'Scripted'], ['made', 'Made'], ['posted', 'Posted']];
export const statusLabel = s => STATUSES.find(([k]) => k === s)?.[1] || 'Idea';
const READY = new Set(['made', 'posted']);
export const UNITS = [1, 2, 3]; // a new batch's videos
export const UNITS_MAX = 12;
export const UNITS_NEW = 6; // the most a new batch starts with; more are added one by one
// What a caption does at each level (the team's content plan, 2 Nov 2026): a hint under the field, never a rule.
// The BOFU hint names the biggest sign-up voucher of the brand, in its own money; a brand without vouchers names none.
export const CAPTION_HINT = (ctx = brandCtx()) => {
  const top = ctx.capabilities.vouchers ? Math.max(0, ...ctx.offer.vouchers.amounts) : 0;
  return { TOFU: 'TOF: a short hook, no link.', MOFU: 'MOF: ask for a follow or a save.',
    BOFU: `BOF: the download link${top ? `, and ${money(top, ctx.market)} off the first order` : ''}.` };
};
export const SLOTS = { ref: 'reference', final: 'final file' };
const MAX = { letter: 2, subject: 120, angle: 60, tactic: 60, link: 500, script: 6000, caption: 2200, onCamera: 200, prep: 300, place: 120, by: 60, prepItem: 80, prepItems: 20 };
export const VIDEOS_MAX = 20;
export const FILE_MAX_MB = 100;

const text = (v, n) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, n);
const line = (v, n) => text(v, n).replace(/\s+/g, ' ');
// "a = ?, b = ?" for an UPDATE of the fields in `o` (kept out of the SQL, so the brand check reads it whole).
const sets = o => Object.keys(o).map(k => `${k} = ?`).join(', ');
const cleanLetter = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX.letter);
const isTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(new Date(`${v}T12:00:00`).getTime());
// The people of the board: the brand's own members, each once (the audit of 8 Dec 2026: the filter listed every account
// of every brand, so a person with two accounts showed twice). A member removed, or an account closed, leaves the list.
const users = () => all(`SELECT DISTINCT u.id, u.name FROM memberships m JOIN users u ON u.id = m.user_id
  WHERE m.brand_id = ? AND m.removed_at IS NULL AND u.disabled_at IS NULL ORDER BY u.id`, B());

// ---------------------------------------------------------------- the accounts, as the board shows them
// The accounts of Posting → Accounts, in their order. Each says what kind it is: a character's account when it carries
// the name of one of the brand's characters (lib/characters.js), else its plan's starter, else how it is posted.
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

// ---------------------------------------------------------------- a batch's goal (8 Dec 2026, VETTO.md section 5)
// Brand → Goal → … → Batch → Piece: a batch belongs to one goal, and its pieces count for that goal only (the goal view,
// lib/goal-view.js). A new batch takes the goal it is given, else the brand's main goal; a batch made before batches had
// a goal takes the main goal the first time pieces are read (fillGoals), so nothing made before is lost to a goal.
addColumn('board_batches', 'goal_id', 'INTEGER');
const hasGoals = () => Boolean(one(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'goals'`));
export const mainGoalId = () => (hasGoals()
  ? one(`SELECT id FROM goals WHERE brand_id = ? AND main = 1 AND status = 'approved' ORDER BY id DESC LIMIT 1`, B())?.id ?? null : null);
// The goal a batch is for: the one named (its id), which must be a goal of the brand that has not ended; none named, the
// main goal (null when the brand has none yet).
export function goalFor(v) {
  if (v === null || v === undefined || v === '') return mainGoalId();
  const g = hasGoals() ? one(`SELECT id, status FROM goals WHERE id = ? AND brand_id = ?`, Number(v) || 0, B()) : null;
  if (!g || g.status === 'ended') {
    const live = hasGoals() ? all(`SELECT id, name FROM goals WHERE brand_id = ? AND status = 'approved' ORDER BY main DESC, id`, B()) : [];
    throw Object.assign(new Error(`goal: no goal ${String(v).slice(0, 20)} in this brand${g ? ' that is still running' : ''}. ${live.length ? `Its goals: ${live.map(x => `${x.id} (${x.name})`).join(', ')}.` : 'It has no goal yet.'}`), { status: 400 });
  }
  return g.id;
}
export function fillGoals() {
  const m = mainGoalId();
  if (m) run('UPDATE board_batches SET goal_id = ? WHERE brand_id = ? AND goal_id IS NULL', m, B());
}
// A batch moved to another goal: its pieces count for that goal from now on.
export function setGoal(id, goal) {
  const b = get(id);
  if (!b) throw Object.assign(new Error(`No batch ${String(id).slice(0, 20)} in this brand.`), { status: 404 });
  const goalId = goalFor(goal);
  run('UPDATE board_batches SET goal_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', goalId, b.id, B());
  return get(b.id);
}
export const goalOf = b => (b?.goal_id && hasGoals() ? one('SELECT id, name, status, main FROM goals WHERE id = ? AND brand_id = ?', b.goal_id, B()) || null : null);

// ---------------------------------------------------------------- a batch's name, and its pieces' names
// A piece is named after its batch: the batch's name and the piece's number, "Ce mâncăm? #2" (the team, 8 Dec 2026: the
// batch letters, P1 or PB1, were too complicated for the people using it). The batch's name is its subject; an old batch
// with no subject keeps its code (P4 on the first brand), so its history reads the same; a batch with neither is "Batch 9 Dec",
// after the day it was made. The level (TOFU, MOFU, BOFU) stays a label of its own. The letter column is kept, unused.
const NAME_MAX = 60;
const dayName = s => {
  const t = Date.parse(String(s || '').includes('T') ? s : `${String(s || '').replace(' ', 'T')}Z`);
  return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};
export function batchName(b) {
  const own = line(b?.subject, MAX.subject) || line(b?.code ?? b?.batch_code, MAX.subject);
  if (own) return own.length > NAME_MAX ? `${own.slice(0, NAME_MAX - 1).trimEnd()}…` : own;
  const day = dayName(b?.created_at ?? b?.batch_created_at);
  return day ? `Batch ${day}` : 'Batch';
}
export const pieceCode = (b, n) => `${batchName(b)} #${n}`;

// ---------------------------------------------------------------- batches
// A batch's videos still on it, in their order (P1, P2, P3, P4...).
function shape(b) {
  if (!b) return null;
  const units = all('SELECT * FROM board_units WHERE batch_id = ? AND brand_id = ? AND removed_at IS NULL ORDER BY n', b.id, B())
    .map(u => ({ ...u, ref_file: json(u.ref_file, null), final_file: json(u.final_file, null), code: pieceCode(b, u.n) }));
  return { ...b, units };
}
export const get = (id, { deleted = false } = {}) => shape(one(`SELECT * FROM board_batches WHERE id = ? AND brand_id = ? ${deleted ? '' : 'AND deleted_at IS NULL'}`, Number(id) || 0, B()));
// An account's batches, the newest first. `who`: a person's id, to keep the batches where one unit is theirs.
export function list(accountId, { who = null } = {}) {
  const rows = all('SELECT * FROM board_batches WHERE account_id = ? AND brand_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC', Number(accountId) || 0, B()).map(shape);
  return who ? rows.filter(b => owns(b, who)) : rows;
}
export const owns = (b, who) => b.units.some(u => Number(u.owner_id) === Number(who));
export const counts = () => new Map(all('SELECT account_id, COUNT(*) n FROM board_batches WHERE brand_id = ? AND deleted_at IS NULL GROUP BY account_id', B()).map(r => [r.account_id, r.n]));
// The units with a script and nothing made yet, across the live batches: the hub's "scripts ready to make" (GET /hub).
export const scriptedCount = () => one(`SELECT COUNT(*) AS n FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id
  WHERE u.brand_id = ? AND b.deleted_at IS NULL AND u.status = 'scripted'`, B()).n;
export const readyCount = b => (b ? b.units.filter(u => READY.has(u.status)).length : 0);

export function create(accountId, userId) {
  const a = social.get(accountId);
  if (!a || a.archived_at) throw new Error('Pick an account first.');
  const L = LEVELS.TOFU;
  return tx(() => {
    const id = Number(run('INSERT INTO board_batches (brand_id, account_id, letter, level, created_by, goal_id) VALUES (?, ?, ?, ?, ?, ?)', B(), a.id, L.letter, 'TOFU', userId || null, goalFor(null)).lastInsertRowid);
    UNITS.forEach((n, i) => run('INSERT INTO board_units (brand_id, batch_id, n, tactic, type, format) VALUES (?, ?, ?, ?, ?, ?)', B(), id, n, L.tactics[i], suggested(L.tactics[i]), FIRST_FORMAT));
    return id;
  });
}

// The values of a batch's fields, by the names of its form (letter, subject, angle, level, u1_type, u1_status, …).
export function values(b) {
  const out = { letter: b.letter, subject: b.subject, angle: b.angle, level: b.level,
    film_on: b.film_on || '', film_at: b.film_at || '', film_place: b.film_place || '', film_by: b.film_by || '' };
  for (const u of b.units) {
    for (const k of ['type', 'format', 'tactic', 'ref_link', 'script', 'final_link', 'status', 'on_camera', 'prep', 'caption']) out[`u${u.n}_${k}`] = u[k] ?? '';
    out[`u${u.n}_post_at`] = u.post_at || '';
    out[`u${u.n}_owner`] = u.owner_id ? String(u.owner_id) : '';
    out[`u${u.n}_posted_on`] = u.posted_on || '';
    out[`u${u.n}_plan_on`] = u.plan_on || '';
  }
  return out;
}

// Saves the fields a form sent, and only those: the page saves one field at a time, the Save button all of them.
// Changing the level changes the letter and the tactics that were still the old level's, as the artifact did; a new
// tactic brings its type while the type is still the one the old tactic brought (or none). A type or a format outside
// the lists is ignored. A new angle or tactic ("__new" with its *_new field, or the *_new field alone) joins the list.
export function update(id, body = {}, userId = null) {
  const b = get(id);
  if (!b) throw new Error('This batch was deleted.');
  const has = k => Object.hasOwn(body, k);
  return tx(() => {
    const set = {};
    let level = b.level;
    const asked = has('level') ? levelKey(body.level) : null;
    if (asked && asked !== b.level) level = set.level = asked;
    let letter = has('letter') ? cleanLetter(body.letter) : b.letter;
    if (level !== b.level && (!b.letter || b.letter === LEVELS[b.level].letter) && (!letter || letter === b.letter)) letter = LEVELS[level].letter;
    if (letter !== b.letter) set.letter = letter || LEVELS[level].letter;
    if (has('subject')) set.subject = line(body.subject, MAX.subject);
    const newAngle = line(body.angle_new, MAX.angle);
    if (newAngle && (!has('angle') || !body.angle || body.angle === '__new')) set.angle = addAngle(newAngle, userId);
    else if (has('angle') && body.angle !== '__new') set.angle = line(body.angle, MAX.angle);
    if (has('film_on')) set.film_on = isDay(body.film_on) ? body.film_on : null;
    if (has('film_at')) set.film_at = isTime(body.film_at) ? body.film_at : null;
    if (has('film_place')) set.film_place = line(body.film_place, MAX.place);
    if (has('film_by')) set.film_by = line(body.film_by, MAX.by);
    if (Object.keys(set).length) {
      run(`UPDATE board_batches SET ${sets(set)}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, ...Object.values(set), b.id, B());
    }
    b.units.forEach((u, i) => {
      const k = f => `u${u.n}_${f}`;
      const up = {};
      const newTactic = line(body[k('tactic_new')], MAX.tactic);
      if (newTactic && (!has(k('tactic')) || !body[k('tactic')] || body[k('tactic')] === '__new')) up.tactic = addTactic(level, newTactic, userId);
      else if (has(k('tactic')) && body[k('tactic')] !== '__new') up.tactic = line(body[k('tactic')], MAX.tactic);
      if (level !== b.level && i < 3) {
        const t = up.tactic ?? u.tactic;
        if (!t || t === LEVELS[b.level].tactics[i]) up.tactic = LEVELS[level].tactics[i];
      }
      // the whole card (its Save, an upload) sends every type back as it was: only a changed one is a choice
      const sent = has(k('type')) && (!body[k('type')] || typeLabel(body[k('type')])) ? String(body[k('type')] || '') : null;
      const tactic = up.tactic ?? u.tactic;
      if (sent !== null && sent !== u.type) up.type = sent;
      else if (tactic !== u.tactic && suggested(tactic) && (!u.type || u.type === suggested(u.tactic))) up.type = suggested(tactic);
      if (has(k('format')) && (!body[k('format')] || FORMAT_KEYS.has(body[k('format')]))) up.format = String(body[k('format')] || '');
      for (const f of ['ref_link', 'final_link']) if (has(k(f))) up[f] = line(body[k(f)], MAX.link);
      if (has(k('script'))) up.script = text(body[k('script')], MAX.script);
      if (has(k('caption'))) up.caption = text(body[k('caption')], MAX.caption);
      if (has(k('on_camera'))) up.on_camera = line(body[k('on_camera')], MAX.onCamera);
      if (has(k('prep'))) up.prep = line(body[k('prep')], MAX.prep);
      if (has(k('prep_items'))) {
        const items = cleanPrep(body[k('prep_items')]);
        up.prep_items = JSON.stringify(items);
        up.prep = line(items.map(x => x.t).join(', '), MAX.prep);
      }
      if (has(k('place'))) up.place = line(body[k('place')], MAX.place);
      if (has(k('post_at'))) up.post_at = isTime(body[k('post_at')]) ? body[k('post_at')] : null;
      if (has(k('owner'))) up.owner_id = users().some(p => String(p.id) === String(body[k('owner')])) ? Number(body[k('owner')]) : null;
      let status = u.status;
      if (has(k('status')) && STATUSES.some(([s]) => s === body[k('status')])) status = up.status = body[k('status')];
      if (has(k('posted_on'))) up.posted_on = isDay(body[k('posted_on')]) ? body[k('posted_on')] : null;
      if (has(k('plan_on'))) up.plan_on = isDay(body[k('plan_on')]) ? body[k('plan_on')] : null;
      // Posted on: today when it is marked posted with no day; nothing when it is not posted.
      const postedOn = Object.hasOwn(up, 'posted_on') ? up.posted_on : u.posted_on;
      if (status === 'posted' && !postedOn) up.posted_on = today();
      if (status !== 'posted' && postedOn) up.posted_on = null;
      if (Object.keys(up).length) run(`UPDATE board_units SET ${sets(up)} WHERE batch_id = ? AND n = ? AND brand_id = ?`, ...Object.values(up), b.id, u.n, B());
    });
    run('UPDATE board_batches SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', b.id, B());
    return get(b.id);
  });
}

// What to prepare, as the board shows it: the checklist, or the line typed before it existed, one item per comma.
export function prepItems(u) {
  const items = json(u.prep_items, null);
  if (Array.isArray(items)) return cleanPrep(items);
  return String(u.prep || '').split(/[,;\n]/).map(t => t.trim()).filter(Boolean).map(t => ({ t, done: false }));
}
function cleanPrep(v) {
  let list = v;
  if (typeof v === 'string') { try { list = JSON.parse(v); } catch { list = []; } }
  return (Array.isArray(list) ? list : []).map(x => ({ t: line(x?.t, MAX.prepItem), done: Boolean(x?.done) })).filter(x => x.t).slice(0, MAX.prepItems);
}

// A new batch from the board's two steps: its level, subject and angle, and one unit per tactic (1 to UNITS_NEW). A
// tactic the level does not have joins the list; each unit starts with its tactic's type, as a short video.
export function createBatch(accountId, { level, subject, angle, tactics: ts, goal = null } = {}, userId = null) {
  const a = social.get(accountId);
  if (!a || a.archived_at) throw new Error('Pick an account first.');
  const lv = levelKey(level) || 'TOFU';
  const name = line(subject, MAX.subject);
  if (!name) throw new Error('Type the subject first.');
  const list = (Array.isArray(ts) && ts.length ? ts : LEVELS[lv].tactics).slice(0, UNITS_NEW).map(t => line(t, MAX.tactic));
  const goalId = goalFor(goal);
  return tx(() => {
    const an = angle ? addAngle(angle, userId) : '';
    const id = Number(run('INSERT INTO board_batches (brand_id, account_id, letter, level, subject, angle, created_by, goal_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      B(), a.id, LEVELS[lv].letter, lv, name, an, userId, goalId).lastInsertRowid);
    list.forEach((t0, i) => {
      const t = t0 ? addTactic(lv, t0, userId) : LEVELS[lv].tactics[i % 3];
      run('INSERT INTO board_units (brand_id, batch_id, n, tactic, type, format, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?)', B(), id, i + 1, t, suggested(t), FIRST_FORMAT, userId);
    });
    return get(id);
  });
}

// A batch from the approved Content stage (lib/stage-handoff.js): its level, subject and angle, one unit per piece with its
// format and its hook and what it shows as the script, each planned for the batch's first day, and the arm's code. Its
// units start as Scripted (or Idea, with nothing written): the team takes them from there.
export const FROM_STAGE = key => one('SELECT id FROM board_batches WHERE from_stage = ? AND brand_id = ? AND deleted_at IS NULL', String(key), B())?.id || null;
const FORMAT_WORDS = [[/carousel|slides?/i, 'carousel'], [/meme/i, 'meme'], [/poster|static|image|picture/i, 'poster'], [/live/i, 'live'],
  [/long|youtube/i, 'long_video'], [/video|reel|tiktok|clip|ugc|short/i, 'short_video']];
const formatOf = v => { const k = String(v || '').trim().toLowerCase().replace(/\s+/g, '_'); return FORMAT_KEYS.has(k) ? k : FORMAT_WORDS.find(([re]) => re.test(String(v || '')))?.[1] || FIRST_FORMAT; };
export function fromPlan(accountId, { level, subject, angle = '', units: us = [], from = null, code = null, key, goal = null }, userId = null) {
  const a = social.get(accountId);
  if (!a || a.archived_at) throw new Error('Pick an account first.');
  const lv = levelKey(level) || 'TOFU';
  const name = line(subject, MAX.subject);
  if (!name) throw new Error('A batch needs its subject.');
  const list = (Array.isArray(us) && us.length ? us : [{}]).slice(0, UNITS_MAX);
  const goalId = goalFor(goal);
  return tx(() => {
    const an = line(angle, MAX.angle) ? addAngle(angle, userId) : '';
    const id = Number(run('INSERT INTO board_batches (brand_id, account_id, letter, level, subject, angle, created_by, code, from_stage, goal_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      B(), a.id, LEVELS[lv].letter, lv, name, an, userId, code ? String(code).slice(0, 64) : null, String(key), goalId).lastInsertRowid);
    list.forEach((u, i) => {
      const t = LEVELS[lv].tactics[i % 3];
      const script = text([u?.hook, u?.what].map(x => String(x ?? '').trim()).filter(Boolean).join('\n'), MAX.script);
      run('INSERT INTO board_units (brand_id, batch_id, n, tactic, type, format, script, status, plan_on, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        B(), id, i + 1, t, suggested(t), formatOf(u?.format), script, script ? 'scripted' : 'idea', isDay(from) ? from : null, userId);
    });
    return get(id);
  });
}

// A copy for another account: the level, subject, angle, types, formats, tactics, references and scripts, never the final
// content, the planned day or the posted day. Its units go back to Scripted (or Idea, with no script): each script is
// adapted to the new account.
export function copy(id, toAccountId, userId) {
  const b = get(id);
  const to = social.get(toAccountId);
  if (!b) throw new Error('This batch was deleted.');
  if (!to || to.archived_at) throw new Error('Pick the account to copy it to.');
  return tx(() => {
    const nid = Number(run(`INSERT INTO board_batches (brand_id, account_id, letter, level, subject, angle, copied_from, copied_from_account, created_by, goal_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), to.id, b.letter, b.level, b.subject, b.angle, b.id, b.account_id, userId || null, b.goal_id ?? goalFor(null)).lastInsertRowid);
    for (const u of b.units) {
      run(`INSERT INTO board_units (brand_id, batch_id, n, tactic, type, format, ref_link, ref_file, script, owner_id, status, on_camera, prep, caption, place, prep_items) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        B(), nid, u.n, u.tactic, u.type, u.format, u.ref_link, u.ref_file ? JSON.stringify(u.ref_file) : null, u.script, u.owner_id ?? null, u.script ? 'scripted' : 'idea', u.on_camera || '', u.prep || '', u.caption || '', u.place || '', u.prep_items ?? null);
    }
    return nid;
  });
}

// Deleting hides the batch and keeps everything, so Undo brings it back as it was.
export function remove(id) {
  const b = get(id);
  if (!b) throw new Error('This batch was already deleted.');
  run('UPDATE board_batches SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', b.id, B());
  return b;
}
export function restore(id) {
  const b = get(id, { deleted: true });
  if (!b) throw new Error('This batch is gone.');
  run('UPDATE board_batches SET deleted_at = NULL WHERE id = ? AND brand_id = ?', b.id, B());
  return b;
}

// ---------------------------------------------------------------- more videos in a batch (P4...)
// A new video takes the number after the highest the batch ever had, so codes never shift (a removed P4 stays P4 for its
// Undo). It starts like the batch's first: the level's first tactic and its type, as a short video.
export function addUnit(id) {
  const b = get(id);
  if (!b) throw new Error('This batch was deleted.');
  if (b.units.length >= UNITS_MAX) throw new Error(`A batch holds at most ${UNITS_MAX} videos. Start a new batch for more.`);
  const n = (one('SELECT MAX(n) n FROM board_units WHERE batch_id = ? AND brand_id = ?', b.id, B())?.n || 0) + 1;
  const tactic = LEVELS[b.level]?.tactics[0] || '';
  run('INSERT INTO board_units (brand_id, batch_id, n, tactic, type, format) VALUES (?, ?, ?, ?, ?, ?)', B(), b.id, n, tactic, suggested(tactic), FIRST_FORMAT);
  run('UPDATE board_batches SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', b.id, B());
  return n;
}
// Taking a video off keeps it, so Undo puts it back as it was; the last video of a batch stays (delete the batch instead).
export function removeUnit(id, n) {
  const b = get(id);
  if (!b) throw new Error('This batch was deleted.');
  if (!b.units.some(u => u.n === Number(n))) throw new Error('This video was already removed.');
  if (b.units.length <= 1) throw new Error('A batch keeps at least one video. Delete the batch instead.');
  run('UPDATE board_units SET removed_at = CURRENT_TIMESTAMP WHERE batch_id = ? AND n = ? AND brand_id = ?', b.id, Number(n), B());
  return b;
}
export function restoreUnit(id, n) {
  const b = get(id);
  if (!b) throw new Error('This batch was deleted.');
  const r = run('UPDATE board_units SET removed_at = NULL WHERE batch_id = ? AND n = ? AND brand_id = ? AND removed_at IS NOT NULL', b.id, Number(n), B());
  if (!r.changes) throw new Error('This video is already back.');
  return b;
}

// A video dropped on a video of another batch joins that batch (12 Nov 2026, the team's ask): it takes the next number
// there and keeps everything it had (script, files, day, its post in Numbers). Only within one account. A batch left
// with no video is deleted, so Undo (unjoin) brings both back as they were.
export function joinUnit(fromId, n, toId) {
  const from = get(fromId), to = get(toId);
  if (!from || !to) throw new Error('This batch was deleted. Reload the page.');
  if (from.id === to.id) throw new Error('This video is already in that batch.');
  if (from.account_id !== to.account_id) throw new Error('Only videos of the same account join one batch.');
  if (!from.units.some(u => u.n === Number(n))) throw new Error('This video is no longer in its batch. Reload the page.');
  if (to.units.length >= UNITS_MAX) throw new Error(`A batch holds at most ${UNITS_MAX} videos.`);
  const at = (one('SELECT MAX(n) n FROM board_units WHERE batch_id = ? AND brand_id = ?', to.id, B())?.n || 0) + 1;
  run('UPDATE board_units SET batch_id = ?, n = ? WHERE batch_id = ? AND n = ? AND brand_id = ?', to.id, at, from.id, Number(n), B());
  const emptied = from.units.length === 1;
  if (emptied) run('UPDATE board_batches SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', from.id, B());
  run('UPDATE board_batches SET updated_at = CURRENT_TIMESTAMP WHERE id IN (?, ?) AND brand_id = ?', from.id, to.id, B());
  return { from: from.id, n: Number(n), to: to.id, at, emptied };
}
export function unjoinUnit(m) {
  const from = get(m?.from, { deleted: true }), to = get(m?.to);
  if (!from || !to || !to.units.some(u => u.n === Number(m.at))) throw new Error('This video has moved since. Reload the page.');
  if (one('SELECT 1 x FROM board_units WHERE batch_id = ? AND n = ? AND brand_id = ?', from.id, Number(m.n), B())) throw new Error('Its old place is taken. Move it by hand.');
  run('UPDATE board_units SET batch_id = ?, n = ? WHERE batch_id = ? AND n = ? AND brand_id = ?', from.id, Number(m.n), to.id, Number(m.at), B());
  if (m.emptied) run('UPDATE board_batches SET deleted_at = NULL WHERE id = ? AND brand_id = ?', from.id, B());
  return { from: from.id, to: to.id };
}

// ---------------------------------------------------------------- moving a batch to another day (the calendar)
// kind 'film': its filming day; kind 'post': its videos planned for `from` and not posted yet (a person's drag). Returns what
// moved, so moveBack (Undo) puts exactly those back: { kind, batch, from, to, units: [n] }.
export function moveBatch(id, kind, from, to) {
  const b = get(id);
  if (!b) throw new Error('This batch was deleted.');
  if (!isDay(to)) throw new Error('Pick the day to move it to.');
  if (kind === 'film') {
    const was = b.film_on || '';
    run('UPDATE board_batches SET film_on = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', to, b.id, B());
    return { kind, batch: b.id, from: was, to, units: [] };
  }
  if (!isDay(from)) throw new Error('Pick the day to move it from.');
  const units = b.units.filter(u => u.plan_on === from && u.status !== 'posted').map(u => u.n);
  for (const n of units) run('UPDATE board_units SET plan_on = ? WHERE batch_id = ? AND n = ? AND brand_id = ?', to, b.id, n, B());
  return { kind: 'post', batch: b.id, from, to, units };
}
export function moveBack(m) {
  const b = get(m.batch);
  if (!b) throw new Error('This batch was deleted.');
  if (m.kind === 'film') run('UPDATE board_batches SET film_on = ? WHERE id = ? AND brand_id = ?', isDay(m.from) ? m.from : null, b.id, B());
  else if (!isDay(m.from) || !isDay(m.to)) throw new Error('Pick the day to move it from.');
  else for (const n of m.units || []) run('UPDATE board_units SET plan_on = ? WHERE batch_id = ? AND n = ? AND brand_id = ? AND plan_on = ?', m.from, b.id, Number(n), B(), m.to);
  return b;
}
// The batches filmed between two days, on the accounts the board shows.
export function filming(from, to) {
  const shown = new Set(social.list().map(a => a.id));
  return all('SELECT id FROM board_batches WHERE brand_id = ? AND deleted_at IS NULL AND film_on BETWEEN ? AND ? ORDER BY film_on, film_at, id', B(), from, to)
    .map(r => get(r.id)).filter(b => b && shown.has(b.account_id));
}

// ---------------------------------------------------------------- angles and tactics, shared by every batch
export const angles = () => all('SELECT name FROM board_angles WHERE brand_id = ? ORDER BY name COLLATE NOCASE', B()).map(r => r.name);
// The angles the team typed (the five it started with have no author), which the board lets it delete; Undo adds it back.
export const ownAngles = () => all('SELECT name FROM board_angles WHERE brand_id = ? AND created_by IS NOT NULL ORDER BY name COLLATE NOCASE', B()).map(r => r.name);
export function removeAngle(name) {
  const r = run('DELETE FROM board_angles WHERE name = ? AND brand_id = ? AND created_by IS NOT NULL', String(name || ''), B());
  if (!r.changes) throw new Error('Only an angle the team added can be deleted.');
}
export function addAngle(name, userId = null) {
  const n = line(name, MAX.angle);
  if (!n) return '';
  run('INSERT OR IGNORE INTO board_angles (brand_id, name, created_by) VALUES (?, ?, ?)', B(), n, userId);
  return one('SELECT name FROM board_angles WHERE name = ? AND brand_id = ?', n, B())?.name || n;
}
// Every level's tactics: its own three, then the ones the team added, by name.
export function tactics() {
  const added = all('SELECT level, name FROM board_tactics WHERE brand_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE', B());
  return Object.fromEntries(LEVEL_KEYS.map(k => [k, [...LEVELS[k].tactics, ...added.filter(t => t.level === k && !LEVELS[k].tactics.includes(t.name)).map(t => t.name)]]));
}
// The level a tactic the team added belongs to, or null (one of the levels' own, or unknown).
export const addedLevel = name => one('SELECT level FROM board_tactics WHERE name = ? AND brand_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1', String(name || ''), B())?.level || null;
export function addTactic(level, name, userId = null) {
  const lv = levelKey(level) || 'TOFU';
  const n = line(name, MAX.tactic);
  if (!n) return '';
  const known = LEVELS[lv].tactics.find(t => t.toLowerCase() === n.toLowerCase());
  if (known) return known;
  run(`INSERT INTO board_tactics (brand_id, level, name, created_by) VALUES (?, ?, ?, ?)
    ON CONFLICT (brand_id, level, name) DO UPDATE SET deleted_at = NULL`, B(), lv, n, userId);
  return one('SELECT name FROM board_tactics WHERE level = ? AND name = ? AND brand_id = ?', lv, n, B())?.name || n;
}
// Taking a tactic off the list keeps it on the units that use it (shown as it is), so nothing is lost; Undo puts it back.
export function removeTactic(level, name) {
  const r = run('UPDATE board_tactics SET deleted_at = CURRENT_TIMESTAMP WHERE level = ? AND name = ? AND brand_id = ? AND deleted_at IS NULL', String(level), String(name), B());
  if (!r.changes) throw new Error('Only a tactic the team added can be deleted.');
}
export const restoreTactic = (level, name) => run('UPDATE board_tactics SET deleted_at = NULL WHERE level = ? AND name = ? AND brand_id = ?', String(level), String(name), B());

// The mix of an account's types: why its units are made, across its batches. { total, untyped, types: [{ key, label,
// n, pct }] } in the list's order, with only the types it has; pct is of the units that have a type.
export function mix(accountId) {
  const by = new Map(all(`SELECT u.type, COUNT(*) n FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id
    WHERE b.account_id = ? AND u.brand_id = ? AND b.deleted_at IS NULL AND u.removed_at IS NULL GROUP BY u.type`, Number(accountId) || 0, B()).map(r => [r.type, r.n]));
  const total = [...by.values()].reduce((s, n) => s + n, 0);
  const typed = TYPES.reduce((s, [k]) => s + (by.get(k) || 0), 0);
  const types = TYPES.filter(([k]) => by.get(k)).map(([key, label]) => ({ key, label, n: by.get(key), pct: Math.round((by.get(key) * 100) / typed) }));
  return { total, untyped: total - typed, types };
}

// ---------------------------------------------------------------- files: a reference or the final content
// Kept in the uploads folder as board-<random>.<ext>; the unit holds { file, name, type, size }. A new file replaces the
// old one, which is deleted; deleting a batch keeps its files (Undo).
const MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/heic': '.heic',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'application/pdf': '.pdf' };
export const ACCEPT = Object.keys(MIME).join(',');
export const fileOk = mime => Object.hasOwn(MIME, String(mime || '').toLowerCase());
export const fileName = mime => `board-${crypto.randomBytes(12).toString('hex')}${MIME[String(mime || '').toLowerCase()] || ''}`;
const fileColumn = which => (which === 'final' ? 'final_file' : which === 'ref' ? 'ref_file' : null);
// The slot a form names: "u2_ref" → { n: 2, which: 'ref' }.
export function slotOf(s) {
  const m = /^u(\d{1,2})_(ref|final)$/.exec(String(s || ''));
  return m ? { n: Number(m[1]), which: m[2] } : null;
}
export function setFile(batchId, slot, f) {
  const s = slotOf(slot);
  const b = get(batchId);
  if (!s || !b) throw new Error('This batch was deleted.');
  const col = fileColumn(s.which);
  const unit = b.units.find(u => u.n === s.n);
  if (!unit) throw new Error('This video was removed from the batch.');
  const old = unit[col];
  const val = f ? { file: path.basename(f.filename), name: String(f.originalname || '').slice(0, 120), type: String(f.mimetype || ''), size: Number(f.size) || 0 } : null;
  run(`UPDATE board_units SET ${col} = ? WHERE batch_id = ? AND n = ? AND brand_id = ?`, val ? JSON.stringify(val) : null, b.id, s.n, B());
  // the old file goes, unless a copy of the batch still shows it
  if (old?.file && !one('SELECT 1 FROM board_units WHERE brand_id = ? AND (ref_file LIKE ? OR final_file LIKE ?)', B(), `%"${old.file}"%`, `%"${old.file}"%`)) {
    fs.rmSync(brandFile('uploads', path.basename(old.file)), { force: true });
  }
  return val;
}
// The path of a file the board holds, or null: only names a unit points at are served.
export function filePath(name) {
  const n = path.basename(String(name || ''));
  if (!/^board-[\w-]+\.\w+$/.test(n)) return null;
  if (!one('SELECT 1 FROM board_units WHERE brand_id = ? AND (ref_file LIKE ? OR final_file LIKE ?)', B(), `%"${n}"%`, `%"${n}"%`)) return null;
  const p = brandFileForRead('uploads', n);
  return fs.existsSync(p) ? p : null;
}

// A reference that is one of the Radar's saves: its link, or "#72". Returns { id, title } or null.
export function saveOf(ref) {
  const s = String(ref || '').trim();
  if (!s) return null;
  const num = /^#?(\d{1,7})$/.exec(s)?.[1];
  const vid = /\/(?:video|reel|p)\/([\w-]+)/.exec(s)?.[1];
  const r = num ? one('SELECT id, author_name, title FROM radar_items WHERE id = ? AND brand_id = ?', Number(num), B())
    : one('SELECT id, author_name, title FROM radar_items WHERE brand_id = ? AND (url = ? OR (? IS NOT NULL AND video_id = ?)) ORDER BY id LIMIT 1', B(), s, vid || null, vid || null);
  return r ? { id: r.id, title: r.author_name || r.title || '' } : null;
}

// ---------------------------------------------------------------- Posted, with its link: the post in Numbers
// "Posted" on the board puts the post in Posting → Numbers, with no step more for the team (28 Oct 2026). Once a
// unit is Posted and its final content is the link of a TikTok or Instagram post, the post comes in the way one added on
// Numbers does (lib/results-log.js addPost): on the batch's account and the unit's posted day, from the Radar save its
// reference points at, named by its code and the batch's subject. Its numbers are typed (or pulled) like any post's, and
// the unit keeps the piece it became, so what a subject did can be read back. Once per link: a post already in Vetto is
// tied, never added twice, and a changed link moves the post the board added (posted.addLink). Going back from Posted
// leaves the post (it was posted; Posted → Unmark removes one by mistake). A link that is not a post's is not counted,
// and the card says why (countState).
export const isPostLink = v => /^(https?:\/\/)?((www|m|vm|vt)\.)?(tiktok\.com\/|instagram\.com\/(reels?|p|tv)\/)/i.test(String(v || '').trim());
const toCount = u => u.status === 'posted' && isPostLink(u.final_link) && u.final_link !== u.counted_link;

// Counts a batch's units that are due. Returns one entry per unit it tried: { n, code, productionId, added }, or
// { n, code, error } with a sentence a person can act on. `follow` reads a short link (the tests pass their own).
export async function toNumbers(id, { userId = null, follow, now = new Date() } = {}) {
  const b = get(id);
  const out = [];
  for (const u of b?.units.filter(toCount) || []) {
    try {
      const r = await countUnit(b, u, { userId, follow, now });
      run('UPDATE board_units SET production_id = ?, counted_link = ?, post_made = ? WHERE batch_id = ? AND n = ? AND brand_id = ?', r.id, u.final_link, r.made ? 1 : 0, b.id, u.n, B());
      out.push({ n: u.n, code: u.code, productionId: r.id, added: r.added });
    } catch (e) { out.push({ n: u.n, code: u.code, error: e.message }); }
  }
  return out;
}
async function countUnit(b, u, { userId, follow, now }) {
  // the post the board added, from a link changed since: the same piece, on the new link
  const kept = u.post_made && u.production_id ? one('SELECT id FROM hand_posts WHERE production_id = ? AND brand_id = ? ORDER BY id LIMIT 1', u.production_id, B()) : null;
  if (kept) {
    await posted.addLink(kept.id, u.final_link, { follow });
    return { id: u.production_id, made: true, added: false };
  }
  const { platform, post } = await posted.parsePost(u.final_link, { follow });
  const there = results.pieceOfPost(platform, post.id);
  if (there) return { id: there, made: false, added: false };
  const r = await results.addPost({ url: post.url || u.final_link, account: String(b.account_id), day: u.posted_on || '', save: saveOf(u.ref_link)?.id || '' },
    { userId, follow, now });
  run('UPDATE productions SET title = ? WHERE id = ? AND brand_id = ?', b.subject ? u.code : `${u.code} · ${r.account?.name || 'Batches'}`, r.productionId, B());
  return { id: r.productionId, made: true, added: true };
}

// The units Posted before this came in, or whose save could not count them: what scripts/board-to-numbers.js counts.
export const uncounted = () => units().filter(toCount);

// What a unit's final link did, for its card and its line on Status: 'counted' (its post is in Numbers), 'nolink'
// (Posted, with no link yet), 'notpost' (Posted, with a link or a file that is not a post's), 'waiting' (a post's link
// not counted yet; the save said why), or '' (nothing to say).
export function countState(u) {
  if (u.production_id && u.counted_link && u.counted_link === u.final_link) return 'counted';
  if (u.status !== 'posted') return '';
  if (!String(u.final_link || '').trim()) return u.final_file ? 'notpost' : 'nolink';
  return isPostLink(u.final_link) ? 'waiting' : 'notpost';
}

// ---------------------------------------------------------------- status: every unit, its day and its status
// Every unit of the batches that are not deleted, on the accounts the board shows, in the order they are planned: the
// planned day first (none last), then the account's place on the board, the batch and the unit. `who`: a person's id,
// to keep only their units.
export function units({ who = null } = {}) {
  const order = new Map(social.list().map((a, i) => [a.id, i]));
  return all(`SELECT b.id batch_id, b.account_id, b.letter, b.level, b.subject, b.code batch_code, b.created_at batch_created_at, b.angle, u.n, u.type, u.format, u.tactic, u.owner_id, u.status, u.plan_on, u.posted_on,
      u.final_link, u.final_file, u.production_id, u.counted_link, u.post_at, b.film_on
    FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id WHERE u.brand_id = ? AND b.deleted_at IS NULL AND u.removed_at IS NULL ORDER BY b.id, u.n`, B())
    .filter(r => order.has(r.account_id) && (!who || String(r.owner_id || '') === String(who)))
    .map(r => ({ ...r, code: pieceCode(r, r.n) }))
    .sort((a, b) => (a.plan_on || '9999').localeCompare(b.plan_on || '9999') || order.get(a.account_id) - order.get(b.account_id) || a.batch_id - b.batch_id || a.n - b.n);
}
// Where a unit is in time: posted; late (its planned day has passed and it is not posted); today; this week (the days
// left until Sunday); later; or none (no day yet).
export function timing(u, now = today()) {
  if (u.status === 'posted') return 'posted';
  if (!u.plan_on) return 'none';
  if (u.plan_on < now) return 'late';
  if (u.plan_on === now) return 'today';
  return u.plan_on <= plusDays(mondayOf(now), 6) ? 'week' : 'later';
}
export const daysLate = (u, now = today()) => Math.round((dayDate(now) - dayDate(u.plan_on)) / 86400000);

// ---------------------------------------------------------------- the calendar
const dayDate = d => { const [y, m, x] = String(d).split('-').map(Number); return new Date(y, m - 1, x); };
export const ymd = d => d.toLocaleDateString('sv-SE');
export const mondayOf = (d = today()) => { const x = dayDate(isDay(d) ? d : today()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x); };
export const plusDays = (d, n) => { const x = dayDate(d); x.setDate(x.getDate() + n); return ymd(x); };

// The units posted on a day (marked Posted, with that day), across the accounts.
export function postedOn(day) {
  return all(`SELECT b.id batch_id, b.account_id, b.letter, b.subject, b.code batch_code, b.created_at batch_created_at, u.n, u.owner_id, u.status, u.post_at FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id
    WHERE u.brand_id = ? AND b.deleted_at IS NULL AND u.removed_at IS NULL AND u.status = 'posted' AND u.posted_on = ? ORDER BY b.account_id, b.id, u.n`, B(), day)
    .map(r => ({ ...r, code: pieceCode(r, r.n) }));
}
// The units planned for a day and not posted yet, on the accounts the board shows (as Status: an archived account's
// units are not work to do).
export function plannedOn(day) {
  const shown = new Set(social.list().map(a => a.id));
  return all(`SELECT b.id batch_id, b.account_id, b.letter, b.subject, b.code batch_code, b.created_at batch_created_at, u.n, u.owner_id, u.status, u.post_at FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id
    WHERE u.brand_id = ? AND b.deleted_at IS NULL AND u.removed_at IS NULL AND u.status != 'posted' AND u.plan_on = ? ORDER BY b.account_id, b.id, u.n`, B(), day)
    .filter(r => shown.has(r.account_id))
    .map(r => ({ ...r, code: pieceCode(r, r.n) }));
}
// The seven days from `monday`: { day, entries, posted } each. An entry is one account on that day: how many videos, and
// from which batch (null, or the batch, or { deleted: true } when it was deleted since).
export function week(monday) {
  const days = Array.from({ length: 7 }, (_, i) => plusDays(monday, i));
  const rows = all('SELECT * FROM board_days WHERE brand_id = ? AND day BETWEEN ? AND ? ORDER BY day, id', B(), days[0], days[6]);
  return days.map(day => ({
    day,
    entries: rows.filter(r => r.day === day).map(r => ({ ...r, batch: r.batch_id ? get(r.batch_id) || { deleted: true } : null })),
    posted: postedOn(day),
    planned: plannedOn(day),
  }));
}
export const entry = id => one('SELECT * FROM board_days WHERE id = ? AND brand_id = ?', Number(id) || 0, B()) || null;
// A new line on a day: the first account not on it yet, one video, no batch.
export function addEntry(day, userId) {
  if (!isDay(day)) throw new Error('Pick a day.');
  const used = new Set(all('SELECT account_id FROM board_days WHERE day = ? AND brand_id = ?', day, B()).map(r => r.account_id));
  const list = social.list();
  const pick = list.find(a => !used.has(a.id)) || list[0];
  if (!pick) throw new Error('Add an account first, on Posting → Accounts.');
  return Number(run('INSERT INTO board_days (brand_id, day, account_id, videos, created_by) VALUES (?, ?, ?, 1, ?)', B(), day, pick.id, userId || null).lastInsertRowid);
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
  if (Object.keys(up).length) run(`UPDATE board_days SET ${sets(up)} WHERE id = ? AND brand_id = ?`, ...Object.values(up), e.id, B());
  return entry(e.id);
}
export const removeEntry = id => run('DELETE FROM board_days WHERE id = ? AND brand_id = ?', Number(id) || 0, B());

// ---------------------------------------------------------------- what each person last looked at
// tab: an account's id, "status" or "calendar"; who: a person's id, or "" for everyone.
export const pick = userId => one('SELECT tab, who FROM board_picks WHERE user_id = ? AND brand_id = ?', userId, B()) || { tab: null, who: '' };
export function setPick(userId, { tab, who } = {}) {
  if (!userId) return;
  const p = pick(userId);
  run(`INSERT INTO board_picks (user_id, brand_id, tab, who) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, brand_id) DO UPDATE SET tab = excluded.tab, who = excluded.who`,
    userId, B(), tab === undefined ? p.tab : tab, who === undefined ? p.who || '' : who);
}
