// The step log (phase 2 of the ordering plan, research/calls/prosus-nv-15/plan-faza-2.md): one row per request that
// changes something in a brand, from the app (any POST, PUT, PATCH, DELETE) or from the brand API that the MCP uses (every
// /api/v1 call, reads too, so what an agent read shows). The row says where the request came from, who sent it, which
// action ran, which tables it read, what it saved (table and id), what it cost, how long it took and how it ended:
// done, refused or stopped by a gate (with the reason the answer gave) or failed.
// It only watches: it never changes what a request does, and a problem in the log never breaks the request.
// Work a request starts and that goes on after the answer (a job) keeps adding to the same row.
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { db, sqlWatch, one, run, json } from './db.js';
import { currentBrand } from './brand-context.js';

db.exec(`CREATE TABLE IF NOT EXISTS steps (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), request TEXT NOT NULL UNIQUE,
  conversation TEXT, source TEXT NOT NULL, user_id INTEGER, membership_id INTEGER, method TEXT NOT NULL, action TEXT NOT NULL,
  tool TEXT, skill TEXT, status TEXT NOT NULL DEFAULT 'running', stop TEXT, http INTEGER,
  reads TEXT NOT NULL DEFAULT '[]', writes TEXT NOT NULL DEFAULT '[]', cost_usd REAL, ms INTEGER,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
)`);
db.exec('CREATE INDEX IF NOT EXISTS steps_brand_at ON steps (brand_id, at)');

const store = new AsyncLocalStorage();
// The step of the request this code runs for, or null.
export const current = () => store.getStore() ?? null;
// A request that works for another brand than the page's (a brand being set up in place, from Add a brand): its step
// goes to that brand's log, not the page's. Only before anything is saved.
export function forBrand(id) {
  const step = store.getStore();
  if (step && Number(id) > 0 && !step.saved) step.brand_id = Number(id);
}

// Tables that say nothing about the work: the log itself, sign-in, sessions.
const QUIET = new Set(['steps', 'sessions', 'login_codes', 'users', 'memberships', 'brands', 'brand_settings', 'user_settings']);
const MAX_READS = 40, MAX_WRITES = 100;
const WRITE_SQL = /^\s*(?:WITH\b[\s\S]*?\)\s*)?(INSERT|REPLACE|UPDATE|DELETE)\b[\s\S]*?\b(?:INTO|UPDATE|FROM)\s+"?(\w+)"?/i;
const UPDATE_SQL = /^\s*UPDATE\s+(?:OR\s+\w+\s+)?"?(\w+)"?/i;
const READ_TABLES = /\b(?:FROM|JOIN)\s+"?(\w+)"?/gi;

// Called by lib/db.js for every statement that runs inside a step.
function note(step, sql, method, result) {
  try {
    const s = String(sql);
    const upd = UPDATE_SQL.exec(s);
    const w = upd ? ['UPDATE', upd[1]] : (WRITE_SQL.exec(s) || []).slice(1);
    if (w[0] && method === 'run') {
      const [verb, table] = [w[0].toUpperCase(), w[1]];
      if (QUIET.has(table) || !result?.changes) return;
      if ((verb === 'INSERT' || verb === 'REPLACE') && result.changes === 1 && result.lastInsertRowid) {
        if (step.writes.length < MAX_WRITES) step.writes.push({ table, id: Number(result.lastInsertRowid) });
        else step.more += 1;
      } else {
        const op = verb === 'DELETE' ? 'delete' : verb === 'UPDATE' ? 'update' : 'insert';
        const e = step.writes.find(x => x.table === table && x.op === op);
        if (e) e.n += Number(result.changes); else if (step.writes.length < MAX_WRITES) step.writes.push({ table, op, n: Number(result.changes) });
      }
    } else if (!w[0]) {
      for (const [, t] of s.matchAll(READ_TABLES)) {
        if (!QUIET.has(t) && !step.reads.includes(t) && step.reads.length < MAX_READS && !/^(select|json_each|pragma_\w+)$/i.test(t)) step.reads.push(t);
      }
    }
    if (step.saved) later(step);
  } catch { /* the log never breaks the work */ }
}

sqlWatch.fn = (sql, st) => new Proxy(st, {
  get(target, key) {
    const v = target[key];
    if (typeof v !== 'function') return v;
    if (key !== 'run' && key !== 'get' && key !== 'all' && key !== 'iterate') return v.bind(target);
    return (...args) => {
      const r = v.apply(target, args);
      const step = store.getStore();
      if (step) note(step, sql, key, r);
      return r;
    };
  },
});

// What the rows it wrote cost: Claude calls, outside costs, pictures, media builds.
const COSTS = { generations: 'cost_usd', outside_costs: 'usd', image_calls: 'usd', spent_builds: 'usd' };
function costOf(step) {
  let usd = null;
  for (const [table, col] of Object.entries(COSTS)) {
    const ids = step.writes.filter(x => x.table === table && x.id).map(x => x.id);
    if (!ids.length) continue;
    const scope = table === 'generations' || table === 'spent_builds' ? '/* every brand */' : 'AND brand_id = ?';
    const args = scope.startsWith('AND') ? [...ids, step.brand_id] : ids;
    const r = one(`SELECT SUM(${col}) AS usd FROM ${table} WHERE id IN (${ids.map(() => '?').join(',')}) ${scope}`, ...args);
    if (r?.usd !== null && r?.usd !== undefined) usd = (usd || 0) + r.usd;
  }
  return usd;
}

const writesJson = step => JSON.stringify(step.more ? [...step.writes, { more: step.more }] : step.writes);

function save(step) {
  try {
    store.exit(() => {
      run(`INSERT INTO steps (brand_id, request, conversation, source, user_id, membership_id, method, action, tool, skill, status, stop, http,
          reads, writes, cost_usd, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      step.brand_id, step.request, step.conversation, step.source, step.user_id, step.membership_id, step.method, step.action,
      step.tool, step.skill, step.status, step.stop, step.http, JSON.stringify(step.reads), writesJson(step), costOf(step), step.ms);
    });
    step.saved = true;
  } catch (e) { console.warn('[steps] not saved:', e.message); }
}

// A job the request started writes after the answer: the row follows, at most once per tick.
function later(step) {
  if (step.pending) return;
  step.pending = true;
  setImmediate(() => {
    step.pending = false;
    try {
      store.exit(() => run('UPDATE steps SET reads = ?, writes = ?, cost_usd = ? WHERE request = ? AND brand_id = ?',
        JSON.stringify(step.reads), writesJson(step), costOf(step), step.request, step.brand_id));
    } catch (e) { console.warn('[steps] not updated:', e.message); }
  });
}

// The answer's own words when it refused or failed: what the person or the agent was told.
const short = s => (s === null || s === undefined ? null : String(s).replace(/\s+/g, ' ').trim().slice(0, 300) || null);
// The route's pattern (/api/v1/stages/:stage), or the path with its numbers taken out.
const actionOf = req => (req.route?.path && typeof req.route.path === 'string'
  ? `${req.baseUrl || ''}${req.route.path}` : req.path.replace(/\/\d+(?=\/|$)/g, '/:id'));
// From the MCP (tools/vetto-mcp sends these), or a call to the API by hand, or the app.
const header = (req, name) => short(req.get(name))?.slice(0, 120) || null;

export function middleware(req, res, next) {
  const api = req.path.startsWith('/api/v1/') && !req.path.startsWith('/api/v1/mcp/');
  const brand = currentBrand();
  if (!brand || (!api && ['GET', 'HEAD', 'OPTIONS'].includes(req.method))) return next();
  const started = Date.now();
  const client = header(req, 'x-vetto-client');
  const step = {
    request: crypto.randomUUID(), brand_id: brand.id, method: req.method, action: req.path,
    source: api ? (client === 'mcp' ? 'mcp' : 'api') : 'app',
    conversation: header(req, 'x-vetto-conversation'), tool: header(req, 'x-vetto-tool'), skill: header(req, 'x-vetto-skill'),
    user_id: req.user?.id ?? null, membership_id: null, reads: [], writes: [], more: 0,
    status: 'running', stop: null, http: null, ms: null, saved: false, pending: false,
  };
  res.set('X-Vetto-Request', step.request);
  let error = null;
  const json0 = res.json.bind(res);
  res.json = body => { if (body && typeof body === 'object' && (body.ok === false || res.statusCode >= 400) && body.error) error = body.error; return json0(body); };
  const send0 = res.send.bind(res);
  res.send = body => { if (res.statusCode >= 400 && typeof body === 'string' && !error) error = body; return send0(body); };
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    step.http = res.statusCode;
    step.ms = Date.now() - started;
    step.action = actionOf(req);
    step.user_id = req.member?.user_id ?? req.user?.id ?? step.user_id;
    step.membership_id = req.member?.membership_id ?? null;
    const c = res.statusCode;
    step.status = !res.writableFinished ? 'cut' : c >= 500 ? 'failed' : c === 402 || c === 409 || c === 423 || c === 428 ? 'stopped' : c >= 400 ? 'refused' : 'done';
    if (step.status !== 'done') step.stop = short(error) || `HTTP ${c}`;
    // An API call whose key named nobody is no brand's work.
    if (api && !req.member) return;
    save(step);
  };
  res.on('finish', end);
  res.on('close', end);
  store.run(step, next);
}

// ------------------------------------------------------------------------- reading the log

const rowOut = r => ({ ...r, reads: json(r.reads, []), writes: json(r.writes, []) });
// The newest steps of one brand.
export function recent(brandId, { limit = 50, source = null } = {}) {
  const n = Math.max(1, Math.min(500, Number(limit) || 50));
  return db.prepare(`SELECT * FROM steps WHERE brand_id = ? ${source ? 'AND source = ?' : ''} ORDER BY id DESC LIMIT ?`)
    .all(...[brandId, source, n].filter(x => x !== null)).map(rowOut);
}
// One request, by its number (the X-Vetto-Request header of its answer).
export function byRequest(brandId, request) {
  const r = one('SELECT * FROM steps WHERE request = ? AND brand_id = ?', String(request), brandId);
  return r ? rowOut(r) : null;
}
// The step that wrote a row: from a Claude call, a ledger row or a cost back to the request behind it.
export function forRow(brandId, table, id) {
  const r = one(`SELECT s.* FROM steps s, json_each(s.writes) w
    WHERE s.brand_id = ? AND json_extract(w.value, '$.table') = ? AND json_extract(w.value, '$.id') = ? ORDER BY s.id DESC LIMIT 1`,
  brandId, String(table), Number(id));
  return r ? rowOut(r) : null;
}

// The face for a person: one plain sentence per step (lib/step-words.js).
export { say, TWINS } from './step-words.js';
import { say } from './step-words.js';

// The steps grouped as work: the calls of one Claude conversation together, an app action on its own. Newest first.
export function work(brandId, { limit = 30, conversation = null, source = null } = {}) {
  const n = Math.max(1, Math.min(200, Number(limit) || 30));
  const rows = db.prepare(`SELECT * FROM steps WHERE brand_id = ? ${conversation ? 'AND conversation = ?' : ''} ${source ? 'AND source = ?' : ''}
    ORDER BY id DESC LIMIT ?`).all(...[brandId, conversation, source].filter(x => x !== null), n * 20).map(rowOut);
  const groups = [], byKey = new Map();
  for (const s of rows) {
    const key = s.conversation ? `c:${s.conversation}` : `r:${s.request}`;
    let g = byKey.get(key);
    if (!g) {
      if (groups.length >= n) continue;
      g = { key, conversation: s.conversation, source: s.source, skills: [], user_id: s.user_id, from: s.at, to: s.at, cost_usd: 0, ended: 'done', steps: [] };
      byKey.set(key, g); groups.push(g);
    }
    g.steps.unshift({ ...s, says: say(s) });
    g.from = s.at;
    if (s.skill && !g.skills.includes(s.skill)) g.skills.push(s.skill);
    g.cost_usd += s.cost_usd || 0;
    if (s.status !== 'done' && g.ended === 'done') g.ended = s.status;
  }
  for (const g of groups) g.cost_usd = Math.round(g.cost_usd * 10000) / 10000;
  return groups;
}
