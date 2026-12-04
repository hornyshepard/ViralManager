// The trace of every request (VETTO.md section 13, phase 2): a run is one request that changes something, from the
// platform or from the MCP; its steps are what ran inside it, in order: each Claude answer (lib/trace.js), each thing
// saved or decided (the learning ledger, lib/ledger.js), each picture call (lib/images.js), each outside cost.
// A step says what ran, what it read and saved, what it cost, how long it took and whether it stopped there.
// Two views read it (routes/trace.js): the full one for Vetto, and the readable one for the person.
//
// The run lives in an AsyncLocalStorage, like the brand (lib/brand-context.js): a job a request starts keeps adding
// steps to the same run after the answer has gone. Nothing here throws: a trace problem never breaks the person's action.
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { db } from './db.js';
import { currentBrand } from './brand-context.js';
import { actionOf } from './parity.js';

db.exec(`
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,                       -- the request id: the MCP's X-Vetto-Request when it sends one, else made here
  brand_id INTEGER,
  path TEXT NOT NULL CHECK (path IN ('web','mcp','api','job')),
  client TEXT,                               -- X-Vetto-Client, e.g. "vetto-mcp/0.7.1"
  actor_id INTEGER,                          -- users.id
  action TEXT NOT NULL,                      -- the action's name, the same on both paths (lib/parity.js)
  route TEXT,                                -- the matched route, e.g. "POST /core/test/:stage/decide"
  status INTEGER,                            -- the HTTP answer
  usd REAL NOT NULL DEFAULT 0,
  ms INTEGER,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ended_at TEXT
);
CREATE INDEX IF NOT EXISTS runs_brand ON runs (brand_id, started_at);
CREATE TABLE IF NOT EXISTS run_steps (
  id INTEGER PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id),
  brand_id INTEGER,
  n INTEGER NOT NULL,                        -- order inside the run
  kind TEXT NOT NULL,                        -- claude | picture | decide | change | save | cost | outcome | other
  name TEXT NOT NULL,                        -- what ran: a task, "decide/keep", "cost/outside"...
  subject TEXT,                              -- what it worked on: "stage:research", "generation:12"
  read TEXT,                                 -- what it read, short
  saved TEXT,                                -- what it saved, short
  usd REAL,
  ms INTEGER,
  ok INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  ref TEXT,                                  -- the row behind it: "generations:12", "learning_events:40"
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS run_steps_run ON run_steps (run_id, n);
`);

const als = new AsyncLocalStorage();
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const short = (v, max = 300) => (v == null || v === '' ? null : String(typeof v === 'string' ? v : JSON.stringify(v)).slice(0, max));
const warned = new Set();
const warn = (e) => { const m = e?.message || String(e); if (!warned.has(m)) { warned.add(m); console.warn(`[runs] ${m}`); } };

export const newId = () => crypto.randomBytes(9).toString('base64url');
export const current = () => als.getStore() ?? null;

// Opens a run and runs fn inside it. Returns fn's result. { id, path, client, actorId, action, route }
export function start(r, fn) {
  if (!currentBrand()) return fn();   // no brand yet (sign-in, sign-up): nothing of a brand's to trace
  const id = ID.test(String(r.id || '')) ? String(r.id) : newId();
  const ctx = { id, n: 0, t0: Date.now(), brandId: currentBrand().id };
  try {
    db.prepare(`INSERT INTO runs (id, brand_id, path, client, actor_id, action, route) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING`).run(id, currentBrand()?.id ?? null, r.path || 'web', short(r.client, 80),
      Number.isInteger(r.actorId) ? r.actorId : null, r.action || 'other', short(r.route, 160));
    ctx.n = db.prepare('SELECT COALESCE(MAX(n), 0) AS n FROM run_steps /* every brand */ WHERE run_id = ?').get(id).n;
  } catch (e) { warn(e); }
  return als.run(ctx, fn);
}

// Closes the current run (or the one named): its answer, its time, who it was, its name once the route is known.
export function end({ id = current()?.id, status = null, actorId = null, action = null, route = null } = {}) {
  if (!id) return;
  try {
    const t0 = als.getStore()?.id === id ? als.getStore().t0 : null;
    db.prepare(`UPDATE runs /* every brand */ SET status = ?, ended_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), ms = COALESCE(?, ms),
      actor_id = COALESCE(actor_id, ?), action = COALESCE(?, action), route = COALESCE(?, route),
      brand_id = COALESCE(brand_id, ?) WHERE id = ?`)
      .run(status, t0 ? Date.now() - t0 : null, Number.isInteger(actorId) ? actorId : null, action, short(route, 160),
        currentBrand()?.id ?? null, id);
  } catch (e) { warn(e); }
}

// One step in the current run. Outside a run (a scheduler round, a script) it is skipped: those have no request.
export function step({ kind = 'other', name, subject = null, read = null, saved = null, usd = null, ms = null, ok = true, error = null, ref = null } = {}) {
  const ctx = als.getStore();
  if (!ctx || !name) return null;
  try {
    ctx.n += 1;
    const r = db.prepare(`INSERT INTO run_steps (run_id, brand_id, n, kind, name, subject, read, saved, usd, ms, ok, error, ref)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(ctx.id, currentBrand()?.id ?? ctx.brandId, ctx.n, kind, short(name, 80), short(subject, 120),
      short(read), short(saved), Number.isFinite(usd) ? usd : null, Number.isFinite(ms) ? Math.round(ms) : null, ok ? 1 : 0,
      short(error, 300), short(ref, 80));
    if (Number.isFinite(usd) && usd) db.prepare('UPDATE runs /* every brand */ SET usd = usd + ? WHERE id = ?').run(usd, ctx.id);
    return Number(r.lastInsertRowid);
  } catch (e) { warn(e); return null; }
}

// A paid step that failed after it was recorded (lib/trace.js fail()): the step says it stopped there.
export function failRef(ref, error) {
  try { db.prepare('UPDATE run_steps /* every brand */ SET ok = 0, error = ? WHERE ref = ?').run(short(error, 300), ref); } catch (e) { warn(e); }
}

// ---------------------------------------------------------------- reading (routes/trace.js, the tests)
export function list({ brandId, limit = 50, path = null } = {}) {
  const n = Math.min(Math.max(Number(limit) || 50, 1), 200);
  return db.prepare(`SELECT r.*, (SELECT COUNT(*) FROM run_steps s WHERE s.run_id = r.id AND s.brand_id IS r.brand_id) AS steps FROM runs r
    WHERE r.brand_id = ? ${path ? 'AND r.path = ?' : ''} ORDER BY r.started_at DESC, r.rowid DESC LIMIT ?`)
    .all(...[brandId, path, n].filter(x => x !== null));
}
export const get = (id, brandId) => db.prepare('SELECT * FROM runs WHERE id = ? AND brand_id = ?').get(id, brandId) || null;
export const steps = id => db.prepare('SELECT * FROM run_steps /* every brand */ WHERE run_id = ? ORDER BY n').all(id);

// The shape two runs are compared by (the phase 2 proof): the action and its steps' kind and name, in order.
export const shape = id => {
  const r = db.prepare('SELECT action FROM runs /* every brand */ WHERE id = ?').get(id);
  return r ? { action: r.action, steps: steps(id).map(s => `${s.kind}:${s.name}`) } : null;
};

// ---------------------------------------------------------------- the request side (server.js)
// Every request that changes something opens a run: a POST, PUT, PATCH or DELETE. The MCP (tools/vetto-mcp) sends
// X-Vetto-Client and its own X-Vetto-Request id, so a call from Claude says it came through the MCP and can be found by
// the id the chat saw; the answer carries the id back either way. Reads (GET) leave no run.
const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export function pathOf(req) {
  if (!req.path.startsWith('/api/v1/')) return 'web';
  return /mcp/i.test(String(req.get('x-vetto-client') || '')) ? 'mcp' : 'api';
}
const routeOf = req => (req.route?.path ? `${req.method} ${req.baseUrl || ''}${req.route.path}` : null);

export function runMiddleware(req, res, next) {
  if (!WRITE.has(req.method)) return next();
  const id = ID.test(String(req.get('x-vetto-request') || '')) ? String(req.get('x-vetto-request')) : newId();
  res.set('X-Vetto-Request', id);
  start({ id, path: pathOf(req), client: req.get('x-vetto-client') || null, actorId: req.user?.id ?? null, action: `${req.method} ${req.path}`.toLowerCase() }, () => {
    res.on('finish', () => {
      const route = routeOf(req);
      end({ id, status: res.statusCode, actorId: req.user?.id ?? req.member?.user_id ?? null, route, action: route ? actionOf(route) : null });
    });
    next();
  });
}
