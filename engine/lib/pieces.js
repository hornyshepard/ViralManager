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
import { db, one, all, run, json, today, tx, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as board from './board.js';
import * as social from './social-accounts.js';
import * as stages from './stages.js';
import * as ledger from './ledger.js';

for (const c of ['uid', 'kind', 'made_in', 'made_with', 'files', 'state', 'state_at']) addColumn('board_units', c, 'TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS board_units_uid ON board_units (uid)');
addColumn('outside_costs', 'piece', 'TEXT');   // the piece a cost was paid for (its uid), or null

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
export const ROLES = ['final', 'reference', 'source', 'other'];
const SAID_IN = ['page', 'chat', 'api'];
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
  run("UPDATE board_units SET uid = 'pc_' || lower(hex(randomblob(6))) WHERE uid IS NULL AND brand_id = ?", B());
}

const COST_SQL = 'SELECT COALESCE(SUM(usd), 0) AS usd, COUNT(*) AS n FROM outside_costs WHERE piece = ? AND brand_id = ?';
const round = n => Math.round(n * 10000) / 10000;

// A unit of the board as a piece: what the API and the MCP answer.
function out(row, { history = false } = {}) {
  const c = one(COST_SQL, row.uid, B());
  const files = json(row.files, []);
  const piece = {
    id: row.uid, code: `${row.letter || '?'}${row.n}`,
    batch: { id: row.batch_id, code: row.batch_code || null, subject: row.subject || '', level: row.level, account: row.account_name || null },
    kind: row.kind || null, made_in: row.made_in || null, made_with: row.made_with || null,
    state: row.state || null, state_label: stateLabel(row.state), state_at: row.state_at || null,
    board_status: row.status, script: row.script || '', reference: row.ref_link || '', post: board.isPostLink(row.final_link) ? row.final_link : null,
    files: Array.isArray(files) ? files : [], cost_usd: round(c.usd), costs: c.n,
  };
  if (history) {
    piece.history = stateHistory(row.uid);
    piece.cost_rows = all('SELECT id, what, provider, usd, created_at FROM outside_costs WHERE piece = ? AND brand_id = ? ORDER BY id', row.uid, B());
  }
  return piece;
}

const ROW_SQL = `SELECT u.*, b.letter, b.level, b.subject, b.code AS batch_code, b.account_id, a.name AS account_name
  FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id
  LEFT JOIN social_accounts a ON a.id = b.account_id AND a.brand_id = b.brand_id
  WHERE u.brand_id = ? AND b.deleted_at IS NULL AND u.removed_at IS NULL`;
const row = uid => one(`${ROW_SQL} AND u.uid = ?`, B(), String(uid || ''));

export function get(uid, { history = true } = {}) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand. List them with GET /api/v1/pieces.`, 404);
  return out(r, { history });
}

// The brand's pieces, the newest batch first. batch: its id or its code; state: one state; made_in: where they were made.
export function list({ batch = null, state = null, made_in = null, limit = 50 } = {}) {
  ensureUids();
  const n = Math.max(1, Math.min(200, Number(limit) || 50));
  const where = [], args = [B()];
  if (batch !== null && batch !== undefined && batch !== '') {
    const b = batchOf(batch);
    where.push('u.batch_id = ?'); args.push(b.id);
  }
  if (state) { if (!STATE_KEYS.includes(state)) throw bad(`state: one of ${STATE_KEYS.join(', ')}.`); where.push('u.state = ?'); args.push(state); }
  if (made_in) { if (!MADE_IN.includes(made_in)) throw bad(`made_in: one of ${MADE_IN.join(', ')}.`); where.push('u.made_in = ?'); args.push(made_in); }
  const rows = all(`${ROW_SQL} ${where.map(w => `AND ${w}`).join(' ')} ORDER BY b.id DESC, u.n LIMIT ?`, ...args, n);
  return { pieces: rows.map(r => out(r)), states: STATES.map(([key, label]) => ({ key, label })) };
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
  if (!Array.isArray(list)) throw bad('files: a list of { url, name?, role? }.');
  return list.slice(0, MAX.files).map((f, i) => {
    const url = str(typeof f === 'string' ? f : f?.url, MAX.url);
    if (!url) throw bad(`files[${i}]: url is the file's link (https, figma, or a path on a Mac).`);
    const role = ROLES.includes(f?.role) ? f.role : 'final';
    return { url, name: str(f?.name, MAX.name) || url.split(/[/\\]/).filter(Boolean).pop()?.slice(0, MAX.name) || 'file', role, at: new Date().toISOString(), by: userId };
  });
}

// The state's rules (the decision log, VETTO.md section 3.11 and 9): approved is the person's yes, so it keeps their
// exact words; a step back is a no, so it keeps the reason.
function checkMove(from, to, { words, reason }) {
  if (!STATE_KEYS.includes(to)) throw bad(`state: one of ${STATE_KEYS.join(', ')} (VETTO.md, section 8).`);
  if (to === 'approved' && !words) throw bad('approved is the person\'s yes: send words, what they said, quoted.');
  if (from && rank(to) < rank(from) && !reason) throw bad(`From ${stateLabel(from)} back to ${stateLabel(to)} is a no: send reason, in the person's words.`);
}

function record(uid, code, { from, to, words, reason, said_in, request, post }, userId) {
  const id = ledger.record({ userId }, { kind: 'change', action: 'piece_state', subject: { type: 'piece', id: uid },
    payload: { code, from: from || null, to, words: words || null, reason: reason || null, said_in, request: request || null, ...(post ? { post } : {}) } });
  if (!id) throw bad('The change of state could not be written in the decision log, so nothing was changed. Try again.', 500);
  return id;
}

// The piece's states, oldest first: { at, from, to, label, by, words, reason, said_in }.
export function stateHistory(uid) {
  return all(`SELECT e.at, e.payload, e.actor_id, u.name FROM learning_events e LEFT JOIN users u ON u.id = e.actor_id
    WHERE e.brand_id = ? AND e.subject_type = 'piece' AND e.subject_id = ? AND e.action = 'piece_state' ORDER BY e.id`, B(), String(uid))
    .map(r => { const p = json(r.payload, {}); return { at: r.at, from: p.from, to: p.to, label: stateLabel(p.to), by: r.name || null, words: p.words, reason: p.reason, said_in: p.said_in, ...(p.post ? { post: p.post } : {}) }; });
}

// The board's step for a state: forward only.
const boardStep = (now, state) => {
  const want = BOARD_OF[state];
  return want && BOARD_RANK.indexOf(want) > BOARD_RANK.indexOf(now) ? want : null;
};

// A new piece. batch: an id or a code; without one, subject (and account, when the brand has more than one) makes a new
// batch. kind and made_in are required; state defaults to script written (with a script) or reference found (with one).
export function create(body = {}, userId = null, { said_in = 'api', request = null } = {}) {
  const kind = lower(body.kind), madeIn = lower(body.made_in);
  if (!KINDS.includes(kind)) throw bad(`kind: one of ${KINDS.join(', ')}.`);
  if (!MADE_IN.includes(madeIn)) throw bad(`made_in: one of ${MADE_IN.join(', ')} (where the piece was made).`);
  const script = str(body.script, MAX.script);
  const reference = str(body.reference, MAX.url);
  const state = lower(body.state) || (script ? 'script_written' : reference ? 'reference_found' : '');
  if (!state) throw bad(`state: where the piece is now, one of ${STATE_KEYS.join(', ')}.`);
  const words = str(body.words, MAX.words), reason = str(body.reason, MAX.words);
  checkMove(null, state, { words, reason });
  const files = cleanFiles(body.files, userId);
  const where = SAID_IN.includes(said_in) ? said_in : 'api';
  const uid = tx(() => {
    let b;
    if (body.batch !== undefined && body.batch !== null && body.batch !== '') b = batchOf(body.batch);
    else {
      const subject = str(body.subject, MAX.subject);
      if (!subject) throw bad('batch: the batch the piece belongs to (its id or code), or subject (and account) to start a new one.');
      const a = accountOf(body.account) || (postedOrLater(state) ? postAccount(null) : null);
      const lv = board.LEVELS[String(body.level || '').toUpperCase()] ? String(body.level).toUpperCase() : 'TOFU';
      const code = str(body.batch_code, MAX.code) || null;
      const id = Number(run('INSERT INTO board_batches (brand_id, account_id, letter, level, subject, created_by, code) VALUES (?, ?, ?, ?, ?, ?, ?)',
        B(), a ? a.id : BRAND_LEVEL, board.LEVELS[lv].letter, lv, subject, userId, code).lastInsertRowid);
      b = board.get(id);
    }
    if (postedOrLater(state) && !b.account_id) {
      const a = postAccount(body.account);
      run('UPDATE board_batches SET account_id = ? WHERE id = ? AND brand_id = ?', a.id, b.id, B());
    }
    if (b.units.length >= board.UNITS_MAX) throw bad(`Batch ${b.letter} already holds ${board.UNITS_MAX} pieces, the most a batch holds. Start a new batch (subject) for more.`);
    const n = (one('SELECT MAX(n) n FROM board_units WHERE batch_id = ? AND brand_id = ?', b.id, B())?.n || 0) + 1;
    const id = `pc_${crypto.randomBytes(6).toString('hex')}`;
    const status = boardStep('idea', state) || 'idea';
    run(`INSERT INTO board_units (brand_id, batch_id, n, tactic, type, format, script, ref_link, status, posted_on, owner_id, uid, kind, made_in, made_with, files, state, state_at)
      VALUES (?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,
    B(), b.id, n, FORMAT_OF[kind], script, reference, status, status === 'posted' ? today() : null, userId, id, kind, madeIn,
    str(body.made_with, 60) || null, JSON.stringify(files), state);
    run('UPDATE board_batches SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', b.id, B());
    record(id, `${b.letter || '?'}${n}`, { from: null, to: state, words, reason, said_in: where, request }, userId);
    return id;
  });
  return get(uid);
}

// Moves a piece to a state. A post link (post) with posted puts the post on the unit; the board then counts it in Numbers.
export async function move(uid, { state, words, reason, post, account, said_in = 'api', request = null } = {}, userId = null, { follow } = {}) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand.`, 404);
  const to = lower(state);
  const w = str(words, MAX.words), why = str(reason, MAX.words);
  checkMove(r.state, to, { words: w, reason: why });
  const link = str(post, MAX.url);
  if (link && !board.isPostLink(link)) throw bad('post: the link of the TikTok or Instagram post.');
  if (link && rank(to) < rank('posted')) throw bad('post: a post link goes with posted (or a later state).');
  const code = `${r.letter || '?'}${r.n}`;
  // a brand-level batch takes the account its first post went out on (asked for here, never invented)
  const goesOut = postedOrLater(to) && !r.account_id ? postAccount(account) : null;
  tx(() => {
    if (goesOut) run('UPDATE board_batches SET account_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', goesOut.id, r.batch_id, B());
    const up = { state: to };
    const step = boardStep(r.status, to);
    if (step) up.status = step;
    if ((step || r.status) === 'posted' && !r.posted_on) up.posted_on = today();
    if (link) up.final_link = link;
    const cols = Object.keys(up).map(k => `${k} = ?`).join(', ');
    run(`UPDATE board_units SET ${cols}, state_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE uid = ? AND brand_id = ?`,
      ...Object.values(up), r.uid, B());
    record(r.uid, code, { from: r.state, to, words: w, reason: why, said_in: SAID_IN.includes(said_in) ? said_in : 'api', request, post: link || null }, userId);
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
  return get(r.uid);
}

// What was paid for a piece: a row of the brand's outside costs (counted under its cap), naming the piece.
export function addCost(uid, { usd, what, provider = '' } = {}, userId = null) {
  ensureUids();
  const r = row(uid);
  if (!r) throw bad(`No piece ${str(uid, 40)} in this brand.`, 404);
  const label = str(what, MAX.what);
  if (!label) throw bad('what: say what was paid for (e.g. "Seedance 2.0 mini, 8 s at 720p").');
  const code = `${r.letter || '?'}${r.n}`;
  const c = stages.addCost({ what: `${code} · ${label}`.slice(0, MAX.what), provider, usd }, userId);
  run('UPDATE outside_costs SET piece = ? WHERE id = ? AND brand_id = ?', r.uid, c.id, B());
  return { cost: { id: c.id, usd: round(Number(usd)), month_usd: c.month_usd }, piece: get(r.uid, { history: false }) };
}

// What the board shows of a unit's piece: its state in words and its cost (null when the unit is no piece yet).
export function onBoard(u) {
  if (!u?.state) return null;
  const usd = u.uid ? one(COST_SQL, u.uid, B()).usd : 0;
  return { state: u.state, label: stateLabel(u.state), cost: round(usd), madeIn: u.made_in || '', madeWith: u.made_with || '', kind: u.kind || '' };
}
