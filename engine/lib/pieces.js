// Pieces and their states (phase 4, part A, 8 Dec 2026; VETTO.md sections 5, 8 and 11). A piece is one piece of content
// (video, static, carousel, story, page) in a batch: Brand → Goal → Strategy → Workflow → Batch → Piece → Post → Result.
// It is not a new table: a piece IS a unit of the batch board (lib/board.js, board_units), so a piece saved from Claude
// shows on Studio → Batches next to the ones the team made by hand, and a posted one goes into Numbers the board's way.
// What a piece adds to a unit:
//   uid        the piece's own id, for the API and the MCP (a unit's batch and number change when it joins another batch)
//   kind       video · static · carousel · story · page
//   made_in    engine · claude · figma · hand, and made_with: the skill (or tool) that made it, when one did
//   files      links to its files [{ url, name, role, at, by }]: large files may stay on a Mac, Vetto keeps the link
//   state      one of the words of VETTO.md section 8, never "done"; state_at: when it got there
// Its cost is what was paid for it, as rows of outside_costs (lib/stages.js addCost) that name the piece: the same rows
// the brand's spend and its cap count, so a piece's cost is never counted twice or apart.
// Every change of state is a row of the learning ledger (lib/ledger.js, append-only): who, when, from and to, and the
// words (a yes keeps the person's exact words and where they were said; a step back is a no and keeps its reason).
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as pictures from './brand-pictures.js';
import { db, one, all, run, json, today, tx, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as board from './board.js';
import * as social from './social-accounts.js';
import * as stages from './stages.js';
import * as ledger from './ledger.js';
import * as decisions from './decisions.js';
import * as posted from './posted.js';
import { detect } from './platforms.js';
import * as records from './post-records.js';
import { MARKS } from './checkpoints.js';
import * as briefs from './briefs.js';

for (const c of ['uid', 'kind', 'made_in', 'made_with', 'files', 'state', 'state_at']) addColumn('board_units', c, 'TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS board_units_uid ON board_units (uid)');
addColumn('outside_costs', 'piece', 'TEXT');   // the piece a cost was paid for (its uid), or null
// Only a person approves (8 Dec 2026): through the API or the MCP an agent may only propose an approval. The proposal is
// kept on the piece ({ words, by, at, said_in }) and shown until a person approves the piece, or sends it back, in their
// own words: in the app (the batch board's sheet), or in the chat, where the agent passes on the person's quoted words
// marked said_by 'person'.
addColumn('board_units', 'proposal', 'TEXT');
// A piece's posts (phase 4, part C, 8 Dec 2026): one row per post, wherever it went out. social-mcp records its own posts
// here after they went out (job_id: its plan id, so the same job is never recorded twice); a post made by hand on any
// channel (LinkedIn, Facebook, Google Business…) is recorded the same way, and old social-mcp jobs come in as "import".
db.exec(`CREATE TABLE IF NOT EXISTS piece_posts (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), piece TEXT NOT NULL, platform TEXT NOT NULL,
  account_id INTEGER, account TEXT NOT NULL, url TEXT, post_id TEXT, posted_at TEXT NOT NULL, job_id TEXT, source TEXT NOT NULL,
  production_id INTEGER, recorded_by INTEGER, recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
db.exec('CREATE INDEX IF NOT EXISTS piece_posts_piece ON piece_posts (brand_id, piece)');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS piece_posts_job ON piece_posts (brand_id, source, job_id) WHERE job_id IS NOT NULL');
// Since M3 (9 Dec 2026) piece_posts is no longer written: a piece's post is a row of `posts` with its piece (lib/post-records.js),
// one row per post, whether it is also in Numbers or not. Its rows are copied in once (each keeps its pp<id> checkpoint key).
records.migratePosts();

// The states, in order, in VETTO.md's words (section 8). Measured is three states: at 24 h, 48 h and 7 days.
export const STATES = [
  ['script_written', 'script written'],
  ['reference_found', 'reference found'],
  ['sent_to_generation', 'sent to generation'],
  ['generated', 'generated'],
  ['approved', 'approved'],
  ['posted', 'posted'],
  ['boosted', 'boosted'],
  ['measured_24h', 'measured (24 h)'],
  ['measured_48h', 'measured (48 h)'],
  ['measured_7d', 'measured (7 days)'],
];
const STATE_KEYS = STATES.map(([k]) => k);
export const stateLabel = k => STATES.find(([s]) => s === k)?.[1] || null;
const rank = k => STATE_KEYS.indexOf(k);
export const KINDS = ['video', 'static', 'carousel', 'story', 'page'];
export const MADE_IN = ['engine', 'claude', 'figma', 'hand'];
// Other words a person or a chat uses for "hand", the same as a post's source (SOURCE_ALIAS below); "hand" is stored.
const HAND_ALIAS = { 'by hand': 'hand', manual: 'hand', manually: 'hand' };
const madeInOf = v => { const k = lower(v); return HAND_ALIAS[k] || k; };
export const ROLES = ['final', 'reference', 'source', 'other'];
const SAID_IN = ['page', 'chat', 'api'];
// Whose words a move carries, when an agent sends it: the person's (quoted, passed on) or the agent's own.
export const SAID_BY = ['person', 'agent'];
const saidByOf = v => {
  const k = lower(v);
  if (!k) return null;
  if (!SAID_BY.includes(k)) throw bad(`said_by: ${SAID_BY.join(' or ')}: whose words these are.`);
  return k;
};
// Who writes in the app is the person; through the API or the MCP, an agent with a person's key.
const writerOf = said_in => (said_in === 'page' ? 'person' : 'agent');
// An approval needs a person: in the app, or the person's own words passed on by an agent (said_by 'person').
const byPerson = (said_in, saidBy) => said_in === 'page' || saidBy === 'person';
// The board's format for a kind (the form it ships in, lib/board.js FORMATS); the kind itself is kept too.
const FORMAT_OF = { video: 'short_video', static: 'poster', carousel: 'carousel', story: 'short_video', page: 'article' };
// The board's own four steps follow the piece forward, never back: a step back on a piece is a no, not a new stage.
const BOARD_OF = { script_written: 'scripted', reference_found: 'idea', sent_to_generation: 'scripted', generated: 'made', approved: 'made',
  posted: 'posted', boosted: 'posted', measured_24h: 'posted', measured_48h: 'posted', measured_7d: 'posted' };
const BOARD_RANK = board.STATUSES.map(([k]) => k);
const MAX = { words: 500, url: 1000, name: 120, what: 200, script: 6000, subject: 120, code: 64, files: 30 };

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);
const lower = v => String(v ?? '').trim().toLowerCase();

// Units made before pieces (and by the board's own forms) get their uid the first time pieces are read.
function ensureUids() {
  board.fillGoals();   // a batch made before batches had a goal takes the main goal (lib/board.js)
  run("UPDATE board_units SET uid = 'pc_' || lower(hex(randomblob(6))) WHERE uid IS NULL AND brand_id = ?", B());
}

const COST_SQL = 'SELECT COALESCE(SUM(usd), 0) AS usd, COUNT(*) AS n FROM outside_costs WHERE piece = ? AND brand_id = ?';
const round = n => Math.round(n * 10000) / 10000;

// An agent's proposal to approve, as the API shows it: { words, by (the key's owner), at, said_in }, or null.
function proposalOut(v) {
  const p = json(v, null);
  if (!p || typeof p !== 'object') return null;
  return { words: p.words || '', by: p.by ? one('SELECT name FROM users WHERE id = ?', Number(p.by))?.name || null : null, at: p.at || null, said_in: p.said_in || null,
    note: 'Proposed by an agent: the piece is approved only when a person says yes in their own words.' };
}
// The goal a piece counts for: its batch's (lib/board.js), { id, name } or null when the brand has no goal yet.
const goalOut = id => { const g = id ? board.goalOf({ goal_id: id }) : null; return g ? { id: g.id, name: g.name } : null; };
// A unit of the board as a piece: what the API and the MCP answer.
function out(row, { history = false } = {}) {
  const c = one(COST_SQL, row.uid, B());
  const files = json(row.files, []);
  const posts = postsOf(row.uid);
  const piece = {
    id: row.uid, code: codeOf(row),
    batch: { id: row.batch_id, name: board.batchName({ subject: row.subject, code: row.batch_code, created_at: row.batch_created_at }), code: row.batch_code || null, subject: row.subject || '', level: board.levelLabel(row.level), account: row.account_name || null, goal: goalOut(row.batch_goal) },
    kind: row.kind || null, made_in: row.made_in || null, made_with: row.made_with || null,
    state: row.state || null, state_label: stateLabel(row.state), state_at: row.state_at || null,
    board_status: row.status, script: row.script || '', reference: row.ref_link || '',
    post: board.isPostLink(row.final_link) ? row.final_link : posts.find(x => x.url)?.url || null, posts,
    files: Array.isArray(files) ? files : [], cost_usd: round(c.usd), costs: c.n,
    proposal: proposalOut(row.proposal),
    brief: briefs.pieceLine({ id: row.uid, kind: row.kind }),
  };
  if (history) {
    piece.history = stateHistory(row.uid);
    piece.cost_rows = all('SELECT id, what, provider, usd, created_at FROM outside_costs WHERE piece = ? AND brand_id = ? ORDER BY id', row.uid, B());
  }
  return piece;
}

const ROW_SQL = `SELECT u.*, b.letter, b.level, b.subject, b.code AS batch_code, b.created_at AS batch_created_at, b.goal_id AS batch_goal, b.account_id, a.name AS account_name
  FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id
  LEFT JOIN social_accounts a ON a.id = b.account_id AND a.brand_id = b.brand_id
  WHERE u.brand_id = ? AND b.deleted_at IS NULL AND u.removed_at IS NULL`;
// A piece's name: its batch's name and its number, "Ce mâncăm? #2" (lib/board.js batchName).
const codeOf = r => board.pieceCode({ subject: r.subject, code: r.batch_code, created_at: r.batch_created_at }, r.n);
const row = uid => one(`${ROW_SQL} AND u.uid = ?`, B(), String(uid || ''));

export function get(uid, { history = true } = {}) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand. List them with GET /api/v1/pieces.`, 404);
  return out(r, { history });
}

// The brand's pieces, the newest batch first. batch: its id or its code; state: one state; made_in: where they were made.
export function list({ batch = null, state = null, made_in = null, goal = null, limit = 50 } = {}) {
  ensureUids();
  const n = Math.max(1, Math.min(200, Number(limit) || 50));
  const where = [], args = [B()];
  if (batch !== null && batch !== undefined && batch !== '') {
    const b = batchOf(batch);
    where.push('u.batch_id = ?'); args.push(b.id);
  }
  if (state) { if (!STATE_KEYS.includes(state)) throw bad(`state: one of ${STATE_KEYS.join(', ')}.`); where.push('u.state = ?'); args.push(state); }
  if (goal !== null && goal !== undefined && goal !== '') { where.push('b.goal_id = ?'); args.push(Number(goal) || 0); }
  if (made_in) made_in = madeInOf(made_in);
  if (made_in) { if (!MADE_IN.includes(made_in)) throw bad(`made_in: one of ${MADE_IN.join(', ')}.`); where.push('u.made_in = ?'); args.push(made_in); }
  const rows = all(`${ROW_SQL} ${where.map(w => `AND ${w}`).join(' ')} ORDER BY b.id DESC, u.n LIMIT ?`, ...args, n);
  return { pieces: rows.map(r => out(r)), states: STATES.map(([key, label]) => ({ key, label })) };
}

// The brand's batches, the newest first, each with its name, level, account, goal and how many pieces it holds; goal: only
// the batches of that goal. What GET /api/v1/batches and the MCP's vetto_batches answer.
export function batches({ goal = null, limit = 50 } = {}) {
  ensureUids();
  const n = Math.max(1, Math.min(200, Number(limit) || 50));
  const byGoal = goal !== null && goal !== undefined && goal !== '';
  const rows = all(`SELECT b.*, a.name AS account_name, (SELECT COUNT(*) FROM board_units u WHERE u.batch_id = b.id AND u.brand_id = b.brand_id AND u.removed_at IS NULL) AS units
    FROM board_batches b LEFT JOIN social_accounts a ON a.id = b.account_id AND a.brand_id = b.brand_id
    WHERE b.brand_id = ? AND b.deleted_at IS NULL ${byGoal ? 'AND b.goal_id = ?' : ''} ORDER BY b.id DESC LIMIT ?`, B(), ...(byGoal ? [Number(goal) || 0] : []), n);
  return { batches: rows.map(r => ({ id: r.id, name: board.batchName(r), code: r.code || null, subject: r.subject || '', level: board.levelLabel(r.level),
    account: r.account_name || null, goal: goalOut(r.goal_id), pieces: r.units, created_at: r.created_at })) };
}
// A batch moved to another goal (lib/board.js setGoal): its pieces count for that goal from now on.
export function setBatchGoal(id, goal) {
  const b = batchOf(id);
  board.setGoal(b.id, goal);
  return batches({ limit: 200 }).batches.find(x => x.id === b.id);
}

// A batch by its id or its code (the code an approved Content stage gave it, or the one given when it was made here).
function batchOf(v) {
  const s = String(v ?? '').trim();
  const r = /^\d+$/.test(s) ? one('SELECT id FROM board_batches WHERE id = ? AND brand_id = ? AND deleted_at IS NULL', Number(s), B())
    : one('SELECT id FROM board_batches WHERE code = ? AND brand_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', s, B());
  if (!r) throw bad(`No batch ${str(s, 64)} in this brand. Give a batch id or code from GET /api/v1/pieces, or leave batch out and give subject (and account) for a new one.`, 404);
  return board.get(r.id);
}

// The account a piece goes out on matters only when it is posted (VETTO.md section 5: Brand → Batch → Piece → Post). A
// batch made here without an account is the brand's own (account_id 0, BRAND_LEVEL): its pieces are made, moved and
// approved like any other, and the batch takes its account when its first piece is posted.
export const BRAND_LEVEL = 0;
const accountsText = accounts => accounts.map(x => (x.handle ? `@${x.handle}` : x.name)).join(', ');
// A named account, by id, handle or name; null when none is named.
function accountOf(v) {
  const s = String(v ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!s) return null;
  const accounts = social.list();
  const a = accounts.find(x => String(x.id) === s || String(x.handle || '').toLowerCase() === s || String(x.name || '').toLowerCase() === s);
  if (!a) throw bad(`account: no account "${str(v, 60)}". The brand's accounts: ${accountsText(accounts) || 'none yet (add one on Posting → Accounts)'}.`);
  return a;
}
// The account a post went out on, asked for when a piece of a brand-level batch reaches posted: the one named, else the
// brand's only account; with none, or several and none named, Vetto asks (409: nothing changed).
function postAccount(v) {
  const named = accountOf(v);
  if (named) return named;
  const accounts = social.list();
  if (accounts.length === 1) return accounts[0];
  if (!accounts.length) throw bad('Posted needs the account the piece went out on, and this brand has no account yet. Add it on Posting → Accounts, then move the piece to posted with account (its @handle). Nothing was changed.', 409);
  throw bad(`Posted needs the account the piece went out on: send account, one of ${accountsText(accounts)}. Nothing was changed.`, 409);
}
const postedOrLater = state => rank(state) >= rank('posted');

function cleanFiles(list, userId) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw bad('files: a list of { url, name?, role?, made_in?, made_with? }.');
  return list.slice(0, MAX.files).map((f, i) => {
    const url = str(typeof f === 'string' ? f : f?.url, MAX.url);
    if (!url) throw bad(`files[${i}]: url is the file's link (https, figma, or a path on a Mac).`);
    const role = ROLES.includes(f?.role) ? f.role : 'final';
    // where this file was made, kept per file: two makers of one piece (the Figma plugin and Claude) keep both links
    const madeIn = f?.made_in ? madeInOf(f.made_in) : null;
    if (madeIn && !MADE_IN.includes(madeIn)) throw bad(`files[${i}].made_in: one of ${MADE_IN.join(', ')}.`);
    const madeWith = str(f?.made_with, 60);
    return { url, name: str(f?.name, MAX.name) || url.split(/[/\\]/).filter(Boolean).pop()?.slice(0, MAX.name) || 'file', role,
      ...(madeIn ? { made_in: madeIn } : {}), ...(madeWith ? { made_with: madeWith } : {}), at: new Date().toISOString(), by: userId };
  });
}

// The state's rules (the decision log, VETTO.md section 3.11 and 9): approved is the person's yes, so it keeps their
// exact words; a step back is a no, so it keeps the reason.
function checkMove(from, to, { words, reason }) {
  if (!STATE_KEYS.includes(to)) throw bad(`state: one of ${STATE_KEYS.join(', ')} (VETTO.md, section 8).`);
  if (to === 'approved' && !words) throw bad('approved is the person\'s yes: send words, what they said, quoted.');
  if (from && rank(to) < rank(from) && !reason) throw bad(`From ${stateLabel(from)} back to ${stateLabel(to)} is a no: send reason, in the person's words.`);
}

function record(uid, code, { from, to, words, reason, said_in, said_by = null, request, post }, userId) {
  // who wrote the move (a person in the app, an agent through the API or the MCP) and whose words it keeps
  const writtenBy = writerOf(said_in), wordsBy = writtenBy === 'person' ? 'person' : said_by || 'agent';
  const id = ledger.record({ userId }, { kind: 'change', action: 'piece_state', subject: { type: 'piece', id: uid },
    payload: { code, from: from || null, to, words: words || null, reason: reason || null, said_in, written_by: writtenBy, words_by: wordsBy, request: request || null, ...(post ? { post } : {}) } });
  if (!id) throw bad('The change of state could not be written in the decision log, so nothing was changed. Try again.', 500);
  // the person's yes (approved, their words) or no (a step back, their reason): the one decision log (lib/decisions.js)
  if (to === 'approved' || (from && rank(to) < rank(from))) {
    decisions.record({ about: 'piece', kind: 'piece_state', subject: { type: 'piece', id: uid }, what: `${code}: ${from || 'new'} → ${to}`,
      verdict: to === 'approved' ? 'yes' : 'no', words: words || null, reason: reason || '', said_in, request, userId, origin: `learning_events:${id}`, writtenBy, wordsBy });
  }
  return id;
}

// The piece's states, oldest first: { at, from, to, label, by, words, reason, said_in }.
export function stateHistory(uid) {
  return all(`SELECT e.at, e.payload, e.actor_id, u.name FROM learning_events e LEFT JOIN users u ON u.id = e.actor_id
    WHERE e.brand_id = ? AND e.subject_type = 'piece' AND e.subject_id = ? AND e.action = 'piece_state' ORDER BY e.id`, B(), String(uid))
    .map(r => { const p = json(r.payload, {}); const written = p.written_by || (p.said_in === 'page' ? 'person' : ['api', 'chat'].includes(p.said_in) ? 'agent' : null);
      return { at: r.at, from: p.from, to: p.to, label: stateLabel(p.to), by: decisions.byLine({ written, wordsBy: p.words_by, name: r.name }) || r.name || null,
        written_by: written, words_by: p.words_by || null, words_note: decisions.wordsLine({ written, wordsBy: p.words_by, name: r.name }), words: p.words, reason: p.reason, said_in: p.said_in, ...(p.post ? { post: p.post } : {}) }; });
}

// The board's step for a state: forward only.
const boardStep = (now, state) => {
  const want = BOARD_OF[state];
  return want && BOARD_RANK.indexOf(want) > BOARD_RANK.indexOf(now) ? want : null;
};

// A new piece. batch: an id or a code; without one, subject (and account, when the brand has more than one) makes a new
// batch. kind and made_in are required; state defaults to script written (with a script) or reference found (with one).
export function create(body = {}, userId = null, { said_in = 'api', request = null } = {}) {
  const kind = lower(body.kind), madeIn = madeInOf(body.made_in);
  if (!KINDS.includes(kind)) throw bad(`kind: one of ${KINDS.join(', ')}.`);
  if (!MADE_IN.includes(madeIn)) throw bad(`made_in: one of ${MADE_IN.join(', ')} (where the piece was made).`);
  const script = str(body.script, MAX.script);
  const reference = str(body.reference, MAX.url);
  const asked = lower(body.state) || (script ? 'script_written' : reference ? 'reference_found' : '');
  if (!asked) throw bad(`state: where the piece is now, one of ${STATE_KEYS.join(', ')}.`);
  const words = str(body.words, MAX.words), reason = str(body.reason, MAX.words);
  const saidBy = saidByOf(body.said_by);
  checkMove(null, asked, { words, reason });
  // an agent cannot save a piece as approved: it is saved generated, with the approval proposed (only a person approves)
  const proposed = asked === 'approved' && !byPerson(said_in, saidBy);
  const state = proposed ? 'generated' : asked;
  const files = cleanFiles(body.files, userId);
  const where = SAID_IN.includes(said_in) ? said_in : 'api';
  if (kind === 'page' && rank(state) >= rank(briefs.GATE_FROM)) throw bad(briefs.CANNOT_PAGE, 422);
  // a design piece is made only after its brief is approved (lib/briefs.js); one made by hand may skip it, with a reason
  const skip = briefs.gate({ kind, madeIn, to: state, rankOf: rank, skipReason: body.skip_brief, said_in: where, userId, request });
  const uid = tx(() => {
    let b;
    if (body.batch !== undefined && body.batch !== null && body.batch !== '') {
      b = batchOf(body.batch);
      // a piece counts for its batch's goal: another goal is a batch of its own, or the batch moved (POST /api/v1/batches/:id)
      if (body.goal !== undefined && body.goal !== null && body.goal !== '' && Number(body.goal) !== Number(b.goal_id ?? board.mainGoalId()))
        throw bad(`goal: batch ${board.batchName(b)} is for goal ${b.goal_id ?? 'none'}, and a piece counts for its batch's goal. Leave goal out, start a new batch (subject and goal), or move the batch with POST /api/v1/batches/${b.id} { goal }.`);
    } else {
      const subject = str(body.subject, MAX.subject);
      if (!subject) throw bad('batch: the batch the piece belongs to (its id or code), or subject (and account) to start a new one.');
      const a = accountOf(body.account) || (postedOrLater(state) ? postAccount(null) : null);
      const lv = board.levelKey(body.level) || 'TOFU';
      const code = str(body.batch_code, MAX.code) || null;
      const id = Number(run('INSERT INTO board_batches (brand_id, account_id, letter, level, subject, created_by, code, goal_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        B(), a ? a.id : BRAND_LEVEL, board.LEVELS[lv].letter, lv, subject, userId, code, board.goalFor(body.goal)).lastInsertRowid);
      b = board.get(id);
    }
    if (postedOrLater(state) && !b.account_id) {
      const a = postAccount(body.account);
      run('UPDATE board_batches SET account_id = ? WHERE id = ? AND brand_id = ?', a.id, b.id, B());
    }
    if (b.units.length >= board.UNITS_MAX) throw bad(`Batch ${board.batchName(b)} already holds ${board.UNITS_MAX} pieces, the most a batch holds. Start a new batch (subject) for more.`);
    const n = (one('SELECT MAX(n) n FROM board_units WHERE batch_id = ? AND brand_id = ?', b.id, B())?.n || 0) + 1;
    const id = `pc_${crypto.randomBytes(6).toString('hex')}`;
    const status = boardStep('idea', state) || 'idea';
    run(`INSERT INTO board_units (brand_id, batch_id, n, tactic, type, format, script, ref_link, status, posted_on, owner_id, uid, kind, made_in, made_with, files, state, state_at, proposal)
      VALUES (?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), ?)`,
    B(), b.id, n, FORMAT_OF[kind], script, reference, status, status === 'posted' ? today() : null, userId, id, kind, madeIn,
    str(body.made_with, 60) || null, JSON.stringify(files), state, proposed ? proposalJson(words, userId, where) : null);
    run('UPDATE board_batches SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', b.id, B());
    record(id, board.pieceCode(b, n), { from: null, to: state, words: proposed ? null : words, reason, said_in: where, said_by: saidBy, request }, userId);
    if (proposed) proposeLog(id, board.pieceCode(b, n), words, where, request, userId);
    briefs.recordSkip(id, skip && { ...skip, code: board.pieceCode(b, n) });
    return id;
  });
  return proposed ? { ...get(uid), proposed: true } : get(uid);
}

// ---------------------------------------------------------------- an agent's proposal to approve
const proposalJson = (words, userId, said_in) => JSON.stringify({ words, by: userId ?? null, at: new Date().toISOString(), said_in });
// The proposal is kept in the ledger too (not in the decision log: it is no decision), with the key's owner.
function proposeLog(uid, code, words, said_in, request, userId) {
  ledger.record({ userId }, { kind: 'change', action: 'piece_proposal', subject: { type: 'piece', id: uid },
    payload: { code, words, said_in, written_by: 'agent', request: request || null } });
}
export const PROPOSED_NOTE = 'Only a person approves a piece. It stays as it is, with your proposal shown, until a person says yes in their own words: on Studio → Batches, or in the chat (send their words, quoted, with said_by "person").';

// Moves a piece to a state. A post link (post) with posted puts the post on the unit; the board then counts it in Numbers.
export async function move(uid, { state, words, reason, post, account, said_in = 'api', said_by = null, request = null, skip_brief = '' } = {}, userId = null, { follow } = {}) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand.`, 404);
  const to = lower(state);
  const w = str(words, MAX.words), why = str(reason, MAX.words);
  const where = SAID_IN.includes(said_in) ? said_in : 'api';
  const saidBy = saidByOf(said_by);
  checkMove(r.state, to, { words: w, reason: why });
  if (r.kind === 'page' && rank(to) >= rank(briefs.GATE_FROM) && rank(r.state) < rank(briefs.GATE_FROM)) throw bad(briefs.CANNOT_PAGE, 422);
  const skip = briefs.gate({ uid: r.uid, kind: r.kind, madeIn: r.made_in, from: r.state, to, rankOf: rank, skipReason: skip_brief, said_in: where, userId, request, code: codeOf(r) });
  // only a person approves: an agent's approved is a proposal, and the piece stays where it is
  if (to === 'approved' && !byPerson(where, saidBy)) {
    if (rank(r.state) >= rank('approved')) throw bad(`Piece ${codeOf(r)} is already ${stateLabel(r.state)}. Nothing was changed.`, 409);
    tx(() => {
      run('UPDATE board_units SET proposal = ? WHERE uid = ? AND brand_id = ?', proposalJson(w, userId, where), r.uid, B());
      proposeLog(r.uid, codeOf(r), w, where, request, userId);
    });
    return { piece: get(r.uid), proposed: true, note: PROPOSED_NOTE };
  }
  const link = str(post, MAX.url);
  if (link && !board.isPostLink(link)) throw bad('post: the link of the TikTok or Instagram post.');
  if (link && rank(to) < rank('posted')) throw bad('post: a post link goes with posted (or a later state).');
  const code = codeOf(r);
  // a brand-level batch takes the account its first post went out on (asked for here, never invented)
  const goesOut = postedOrLater(to) && !r.account_id ? postAccount(account) : null;
  tx(() => {
    if (goesOut) run('UPDATE board_batches SET account_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', goesOut.id, r.batch_id, B());
    const up = { state: to };
    // a person's yes or no answers the proposal: it goes
    if (to === 'approved' || rank(to) < rank(r.state)) up.proposal = null;
    const step = boardStep(r.status, to);
    if (step) up.status = step;
    if ((step || r.status) === 'posted' && !r.posted_on) up.posted_on = today();
    if (link) up.final_link = link;
    const cols = Object.keys(up).map(k => `${k} = ?`).join(', ');
    run(`UPDATE board_units SET ${cols}, state_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE uid = ? AND brand_id = ?`,
      ...Object.values(up), r.uid, B());
    record(r.uid, code, { from: r.state, to, words: w, reason: why, said_in: where, said_by: saidBy, request, post: link || null }, userId);
    briefs.recordSkip(r.uid, skip);
  });
  // the board's own path into Numbers (lib/board.js toNumbers): once per link, a post already in Vetto is tied, not added
  let counted = null;
  if (link) {
    try { counted = (await board.toNumbers(r.batch_id, { userId, follow })).find(x => x.n === r.n) || null; } catch (e) { counted = { error: e.message }; }
  }
  return { piece: get(r.uid), ...(counted ? { numbers: counted.error ? { error: counted.error } : { production_id: counted.productionId, added: counted.added } } : {}) };
}

// Adds links to a piece's files (a large file stays where it is; Vetto keeps the link).
export function addFiles(uid, files, userId = null) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand.`, 404);
  const add = cleanFiles(files, userId);
  if (!add.length) throw bad('files: at least one { url, name?, role? }.');
  const now = json(r.files, []);
  const all0 = [...(Array.isArray(now) ? now : []), ...add.filter(f => !now.some(x => x.url === f.url))].slice(-MAX.files);
  run('UPDATE board_units SET files = ? WHERE uid = ? AND brand_id = ?', JSON.stringify(all0), r.uid, B());
  // a piece not made yet is made where its first final file says (the Figma plugin's frame: figma, figma-plugin); a piece
  // already made keeps its own, and the file keeps where it came from
  const maker = add.find(f => f.role === 'final' && f.made_in);
  if (maker && rank(r.state) < rank('generated'))
    run('UPDATE board_units SET made_in = ?, made_with = ? WHERE uid = ? AND brand_id = ?', maker.made_in, maker.made_with || null, r.uid, B());
  return get(r.uid);
}

// Keeps the pictures the person picked for a piece, with the brand (lib/brand-pictures.js: type read from the bytes, at most
// 8 MB), and adds them to the piece's files: the card shows them. files: [{ name, buffer }]; role as in addFiles.
export function addPictures(uid, files, { role = 'final', madeIn = null, madeWith = null } = {}, userId = null) {
  ensureUids();
  if (!row(uid)) throw bad(`No piece ${str(uid, 40)} in this brand.`, 404);
  if (!Array.isArray(files) || !files.length) throw bad('Send at least one picture as file.');
  // a piece keeps at most MAX.files files: past that addFiles would drop the oldest links and leave their pictures stored
  const have = (json(row(uid).files, []) || []).length;
  if (have + files.length > MAX.files) throw bad(`A piece holds at most ${MAX.files} files (this one has ${have}): send at most ${Math.max(0, MAX.files - have)} more pictures. Nothing was stored.`, 409);
  const saved = [];
  try { for (const f of files) saved.push(pictures.savePicture(f, 'pc')); }
  catch (e) { for (const s of saved) fs.rmSync(pictures.picturePath(s.file) || '', { force: true }); throw e; }
  const piece = addFiles(uid, saved.map(s => ({ url: s.url, name: s.name, role: ROLES.includes(role) ? role : 'final', made_in: madeIn || undefined, made_with: madeWith || undefined })), userId);
  return { piece, pictures: saved.map(s => ({ url: s.url, name: s.name, bytes: s.bytes })) };
}

// What was paid for a piece: a row of the brand's outside costs (counted under its cap), naming the piece.
export function addCost(uid, { usd, what, provider = '', model = null, task = null } = {}, userId = null) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand.`, 404);
  const label = str(what, MAX.what);
  if (!label) throw bad('what: say what was paid for (e.g. "Seedance 2.0 mini, 8 s at 720p").');
  const code = codeOf(r);
  const c = stages.addCost({ what: `${code} · ${label}`.slice(0, MAX.what), provider, usd, model, task }, userId);
  run('UPDATE outside_costs SET piece = ? WHERE id = ? AND brand_id = ?', r.uid, c.id, B());
  return { cost: { id: c.id, usd: round(Number(usd)), month_usd: c.month_usd }, piece: get(r.uid, { history: false }) };
}

// What the board shows of a unit's piece: its state in words, its cost and the links to its files (null when the unit is no
// piece yet). cost is null when no cost was recorded, and 0 when one was recorded at $0: the board shows "$0" for that.
export function onBoard(u) {
  if (!u?.state) return null;
  const c = u.uid ? one(COST_SQL, u.uid, B()) : { usd: 0, n: 0 };
  const files = json(u.files, []);
  return { uid: u.uid, state: u.state, label: stateLabel(u.state), cost: c.n ? round(c.usd) : null, madeIn: u.made_in || '', madeWith: u.made_with || '', kind: u.kind || '',
    brief: u.uid ? briefs.pieceLine({ id: u.uid, kind: u.kind }) : null,
    proposal: proposalOut(u.proposal),
    files: (Array.isArray(files) ? files : []).filter(f => f?.url).map(f => ({ url: String(f.url), name: String(f.name || ''), role: String(f.role || '') })) };
}

// A piece whose post reached a checkpoint (lib/post-checkpoints.js) moves to measured at that mark: forward only, never
// over a later state, and each move is a row of the decision log like any other. Returns true when it moved.
export function markMeasured(uid, mark, { userId = null, said_in = 'vetto' } = {}) {
  const to = `measured_${mark}`;
  if (!STATE_KEYS.includes(to)) throw bad('mark: one of 24h, 48h or 7d.');
  ensureUids();
  const r = row(uid);
  if (!r || rank(r.state) >= rank(to)) return false;
  tx(() => {
    run(`UPDATE board_units SET state = ?, status = ?, state_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE uid = ? AND brand_id = ?`,
      to, boardStep(r.status, to) || r.status, r.uid, B());
    record(r.uid, codeOf(r), { from: r.state, to, said_in }, userId);
  });
  return true;
}

// ---------------------------------------------------------------- a piece's posts (phase 4, part C)
// Where a post can go out. TikTok and Instagram are the brand's accounts in Vetto (Posting → Accounts) and go into
// Numbers; on any other channel the account is the page or profile's name, as the person says it.
export const POST_PLATFORMS = ['tiktok', 'instagram', 'linkedin', 'facebook', 'google_business', 'youtube', 'x', 'other'];
const ON_ACCOUNTS = ['tiktok', 'instagram'];
const PLATFORM_NAME = { tiktok: 'TikTok', instagram: 'Instagram', linkedin: 'LinkedIn', facebook: 'Facebook', google_business: 'Google Business', youtube: 'YouTube', x: 'X', other: 'another channel' };
// Who recorded it: social-mcp after it posted, a person by hand, or the one-off import of social-mcp's old jobs.
export const POST_SOURCES = ['social-mcp', 'hand', 'import'];
// Other words a person or a chat uses for them; the canonical one is what is stored.
const SOURCE_ALIAS = { ...HAND_ALIAS, 'social mcp': 'social-mcp' };
const FUTURE_MS = 10 * 60000;   // a post's time may be a little ahead of Vetto's clock, never more

// The posts recorded on this piece (the one record, lib/post-records.js), with the times as ISO, as piece_posts kept them.
// A post kept by hand with no account name of its own (filled in from Numbers) shows its account's.
function postsOf(uid) {
  return all(`SELECT id, platform, account, account_id, url, post_id, posted_at, job_id, source, production_id, recorded_at FROM posts
    WHERE brand_id = ? AND piece = ? AND removed_at IS NULL ORDER BY posted_at, id`, B(), String(uid))
    .map(({ account_id, ...r }) => {
      const a = !r.account && account_id ? social.get(account_id) : null;
      return { ...r, account: r.account || (a ? (a.handle ? `@${a.handle}` : a.name) : null), posted_at: records.isoAt(r.posted_at), recorded_at: records.isoAt(r.recorded_at),
        channel: PLATFORM_NAME[r.platform] || r.platform };
    });
}

// The channel of a link, when none is named.
const platformOfUrl = records.platformOfUrl;

// The post's link and id, from what was sent: a link, an id, or both.
function postLink(platform, { url, post_id }, handle) {
  const full = /^(www\.|m\.)?(tiktok|instagram)\.com\//i.test(url) ? `https://${url}` : url;
  if (platform === 'tiktok') {
    if (full) {
      if (!board.isPostLink(full) || !/tiktok\.com\//i.test(full)) throw bad('url: the link of the TikTok post (https://www.tiktok.com/@account/video/…).');
      const id = /\/(?:video|photo)\/(\d+)/.exec(full)?.[1] || post_id || null;
      return { url: full.split(/[?#]/)[0], post_id: id };
    }
    if (/^\d{15,25}$/.test(post_id) && handle) return { url: `https://www.tiktok.com/@${handle}/video/${post_id}`, post_id };
    throw bad('url: the link of the TikTok post. A video id alone is enough only with the account\'s @handle.');
  }
  if (platform === 'instagram') {
    const ig = full && detect(full);
    if (!ig || ig.platform !== 'instagram') throw bad('url: the link of the Instagram post (https://www.instagram.com/reel/… or /p/…).');
    return { url: ig.url, post_id: post_id || ig.shortcode };
  }
  if (!/^https?:\/\/\S+$/i.test(full)) throw bad(`url: the link of the post on ${PLATFORM_NAME[platform]} (https://…).`);
  return { url: full, post_id: post_id || null };
}

// The brand's account a TikTok or Instagram post went out on: the one named, else the one in the link, else the batch's,
// else the brand's only account on that platform. With none, Vetto says so and nothing changes (409).
function socialAccount(platform, named, url, batchAccountId) {
  const accounts = social.list().filter(a => a.platform === platform);
  const others = social.list().filter(a => a.platform !== platform);
  if (named) {
    const a = accountOf(named);
    if (a.platform !== platform) throw bad(`account: ${a.handle ? `@${a.handle}` : a.name} is ${PLATFORM_NAME[a.platform]}, and this post is on ${PLATFORM_NAME[platform]}. Nothing was changed.`);
    return a;
  }
  const inLink = social.handleOf(url);
  const byLink = inLink && accounts.find(a => a.handle === inLink);
  if (byLink) return byLink;
  const ofBatch = accounts.find(a => a.id === batchAccountId);
  if (ofBatch) return ofBatch;
  if (accounts.length === 1) return accounts[0];
  if (!accounts.length) {
    throw bad(`This post is on ${PLATFORM_NAME[platform]}, and the brand has no ${PLATFORM_NAME[platform]} account in Vetto yet${others.length ? ` (it has ${accountsText(others)})` : ''}. Add it on Posting → Accounts, then record the post again. Nothing was changed.`, 409);
  }
  throw bad(`Which ${PLATFORM_NAME[platform]} account did it go out on? Send account, one of ${accountsText(accounts)}. Nothing was changed.`, 409);
}

// How the post will be measured, said plainly. Every post gets its 24 h, 48 h and 7 days checkpoints
// (lib/post-checkpoints.js): a TikTok video on an account connected through the API is pulled; every other post asks for
// its numbers when a checkpoint is due, typed on Posting → Numbers or sent with vetto_checkpoint.
function measurementOf(platform, account, linked, postedAt) {
  const at = Date.parse(postedAt);
  const marks = { checkpoints: Object.keys(MARKS), due: Object.fromEntries(Object.entries(MARKS).map(([m, h]) => [m, new Date(at + h * 3600000).toISOString()])) };
  if (linked) return { ...marks, numbers_from: 'pulled', how: 'Vetto pulls this post\'s numbers from TikTok every 6 hours and keeps them at 24 h, 48 h and 7 days against the account\'s usual.' };
  const why = ON_ACCOUNTS.includes(platform) ? `${account} is posted by hand in Vetto (not connected through the TikTok API)` : `Vetto does not read numbers from ${PLATFORM_NAME[platform]}`;
  return { ...marks, numbers_from: 'hand', how: `${why}, so each checkpoint asks for the numbers when it is due, at 24 h, 48 h and 7 days: type them on Posting → Numbers, or send them with vetto_checkpoint (POST /api/v1/checkpoints). They are kept as typed by hand.` };
}

// Records a post of a piece: platform, account, the post's link (or id), when it went out and, from a tool that posted
// it, the job id. The piece moves to posted (never back: a piece already boosted or measured keeps its state). A TikTok
// or Instagram post goes on the piece and into Numbers the board's way; a TikTok video on a connected account is linked so
// its 24 h / 48 h / 7 days checkpoints run. The same job, or the same link, recorded twice is not added twice.
export async function recordPost(uid, body = {}, userId = null, { said_in = 'api', request = null, follow } = {}) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand. List them with GET /api/v1/pieces.`, 404);
  const typedUrl = str(body.url ?? body.post, MAX.url);
  const platform = lower(body.platform) || platformOfUrl(typedUrl) || '';
  if (!POST_PLATFORMS.includes(platform)) throw bad(`platform: one of ${POST_PLATFORMS.join(', ')}.`);
  const typedSource = lower(body.source).replace(/[\s_-]+/g, ' ');
  const source = SOURCE_ALIAS[typedSource] || typedSource || (body.job_id ? 'social-mcp' : 'hand');
  if (!POST_SOURCES.includes(source)) throw bad(`source: one of ${POST_SOURCES.join(', ')}.`);
  const jobId = str(body.job_id, 80) || null;
  let at = new Date();
  if (body.posted_at !== undefined && body.posted_at !== null && body.posted_at !== '') {
    const t = Date.parse(String(body.posted_at));
    if (!Number.isFinite(t)) throw bad('posted_at: when it went out, as an ISO time (2026-12-08T14:30:00Z).');
    if (t > Date.now() + FUTURE_MS) throw bad('posted_at is in the future: record a post after it went out.');
    at = new Date(t);
  }
  const postedAt = at.toISOString();
  const named = str(body.account, 120);
  const onAccounts = ON_ACCOUNTS.includes(platform);
  if (!onAccounts && !named) throw bad(`account: the page or profile it went out on, as the person says it (e.g. "${r.subject || 'the brand'} on ${PLATFORM_NAME[platform]}").`);
  const acct = onAccounts ? socialAccount(platform, named, typedUrl, r.account_id) : null;
  const link = postLink(platform, { url: typedUrl, post_id: str(body.post_id, 100) }, acct?.handle || null);
  const accountName = acct ? (acct.handle ? `@${acct.handle}` : acct.name) : named;

  // the same job, or the same post, recorded twice on a piece: the first record stands. The same post kept in Numbers with
  // no piece yet is this piece's: its row is filled in below (lib/post-records.js, the duplicate rule)
  const same = (jobId && one('SELECT * FROM posts WHERE brand_id = ? AND source = ? AND job_id = ?', B(), source, jobId))
    || [...(link.post_id ? all('SELECT * FROM posts WHERE brand_id = ? AND platform = ? AND post_id = ? AND removed_at IS NULL ORDER BY id', B(), platform, String(link.post_id)) : []),
      ...all('SELECT * FROM posts WHERE brand_id = ? AND platform = ? AND url = ? AND removed_at IS NULL ORDER BY id', B(), platform, link.url)].find(x => x.piece) || null;
  if (same) {
    if (same.piece !== r.uid) throw bad(`This post is already recorded on another piece (${same.piece}). Nothing was changed.`, 409);
    return { piece: get(r.uid), post: postsOf(r.uid).find(x => x.id === same.id), already: true,
      measurement: measurementOf(platform, accountName, Boolean(same.production_id && one('SELECT tiktok_video_id FROM productions WHERE id = ? AND brand_id = ?', same.production_id, B())?.tiktok_video_id), same.posted_at) };
  }

  const to = rank(r.state) < rank('posted') ? 'posted' : r.state;
  const moves = to !== r.state;
  const hasLink = board.isPostLink(r.final_link);
  const setLink = onAccounts && !hasLink;   // the piece's own post (and its line in Numbers) is its first TikTok or Instagram post
  const code = codeOf(r);
  const where = SAID_IN.includes(said_in) ? said_in : 'api';
  const postId = tx(() => {
    if (acct && !r.account_id) run('UPDATE board_batches SET account_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', acct.id, r.batch_id, B());
    const up = {};
    if (moves) {
      up.state = to;
      const step = boardStep(r.status, to);
      if (step) up.status = step;
    }
    if ((up.status || r.status) === 'posted' && !r.posted_on) up.posted_on = postedAt.slice(0, 10);
    if (setLink) up.final_link = link.url;
    if (Object.keys(up).length) {
      const cols = [...Object.keys(up).map(k => `${k} = ?`), ...(moves ? ["state_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')"] : [])].join(', ');
      run(`UPDATE board_units SET ${cols} WHERE uid = ? AND brand_id = ?`, ...Object.values(up), r.uid, B());
    }
    const id = records.add({ kind: 'piece', piece: r.uid, platform, account_id: acct?.id ?? null, account: accountName, url: link.url, post_id: link.post_id,
      posted_at: postedAt, job_id: jobId, source, posted_by: userId }).id;
    const post = { url: link.url, platform, account: accountName, posted_at: postedAt, ...(jobId ? { job_id: jobId } : {}), source };
    if (moves) record(r.uid, code, { from: r.state, to, said_in: where, request, post: link.url }, userId);
    if (!ledger.record({ userId }, { kind: 'outcome', action: 'piece_post', subject: { type: 'piece', id: r.uid }, dedupeKey: `posts:${B()}:${id}:piece:${r.uid}`,
      payload: { code, ...post, said_in: where, request } })) throw bad('The post could not be written in the decision log, so nothing was changed. Try again.', 500);
    return id;
  });

  // into Numbers the board's way (lib/board.js toNumbers), then, for a TikTok video on a connected account, linked so the
  // 6-hour run pulls it and keeps its checkpoints (lib/posted.js addLink: the row kept by hand becomes the linked post)
  let numbers = null, linked = false, postRow = postId;
  if (setLink) {
    try {
      const c = (await board.toNumbers(r.batch_id, { userId, follow })).find(x => x.n === r.n) || null;
      if (c?.error) numbers = { error: c.error };
      else if (c) {
        numbers = { production_id: c.productionId, added: c.added };
        postRow = records.onProduction(postId, c.productionId);
        if (platform === 'tiktok' && social.isLinked(acct)) {
          const p = one('SELECT tiktok_video_id FROM productions WHERE id = ? AND brand_id = ?', c.productionId, B());
          if (p?.tiktok_video_id) linked = true;
          else {
            // posted.link() checks the post is on the connected account (TikTok's Display API, free); if it is not, the
            // post stays kept by hand and the answer says why
            // the row (kept by hand, with this piece) becomes the linked post: no longer deleted (lib/post-records.js linked)
            await posted.link(c.productionId, link.url, { follow, accountId: acct.id, userId, row: postRow });
            linked = true;
          }
        }
      }
    } catch (e) { numbers = { ...(numbers || {}), error: e.message }; }
  }
  return { piece: get(r.uid), post: postsOf(r.uid).find(x => x.id === postRow), moved: moves ? { from: r.state, to } : null,
    measurement: measurementOf(platform, accountName, linked, postedAt), ...(numbers ? { numbers } : {}) };
}
