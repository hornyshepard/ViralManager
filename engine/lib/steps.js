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

// ------------------------------------------------------------------------- the face for a person
// One plain sentence per step, from a fixed table (never written by a model: exact and free). The key is the method and
// the route pattern; a step that is not in the table says which part of the app it touched.
const SAY = {
  'GET /api/v1/brand': 'Read who you are in this brand and its money',
  'GET /api/v1/links': 'Read the tracked links and their taps',
  'POST /api/v1/links': 'Made a tracked link',
  'GET /api/v1/experiments': 'Read the experiments and their numbers',
  'POST /api/v1/experiments': 'Started an experiment',
  'POST /api/v1/experiments/:id': 'Changed an experiment',
  'POST /api/v1/experiments/:id/arms': 'Added an arm to an experiment',
  'POST /api/v1/arms/:id/stop': 'Stopped an arm',
  'POST /api/v1/days': 'Saved a day of numbers',
  'GET /api/v1/stages': 'Read the test file',
  'GET /api/v1/stages/:stage/method': 'Read Vetto\'s method for a stage',
  'GET /api/v1/stages/:stage': 'Read a stage',
  'POST /api/v1/stages/:stage': 'Saved a new version of a stage',
  'POST /api/v1/stages/:stage/decide': 'Recorded a yes or a veto on a stage',
  'POST /api/v1/stages/:stage/recommend': 'Asked Vetto to write a stage',
  'GET /api/v1/insights': 'Read what Vetto sees in its data',
  'GET /api/v1/spend': 'Read this month\'s spend against the cap',
  'POST /api/v1/spend/check': 'Checked whether the cap allows a paid call',
  'POST /api/v1/costs': 'Recorded a cost paid outside Vetto',
  'POST /api/v1/scan': 'Started a brand scan',
  'GET /api/v1/scan': 'Read the latest brand scan',
  'GET /api/v1/scan/:id': 'Read a brand scan',
  'POST /api/v1/scan/:id/mark': 'Marked something the scan found',
  'POST /api/v1/scan/:id/update': 'Updated a brand scan',
  'GET /api/v1/lens': 'Read what Lens has',
  'GET /api/v1/lens/trends': 'Read the rising videos',
  'GET /api/v1/lens/saves': 'Read the saves',
  'GET /api/v1/lens/saves/:id': 'Read one save',
  'GET /api/v1/lens/patterns': 'Read the patterns in the saves',
  'GET /api/v1/lens/tensions': 'Read the audience\'s tensions',
  'GET /api/v1/lens/accounts': 'Read the accounts the saves come from',
  'GET /api/v1/lens/accounts/:key': 'Read one account',
  'GET /api/v1/lens/ads': 'Read the winning ads',
  'GET /api/v1/lens/suggest': 'Read what Lens suggests watching',
  'POST /api/v1/lens/watch': 'Changed what Lens watches',
  'POST /api/v1/lens/scan': 'Asked Lens for a scan',
  'GET /api/v1/questions': 'Read the onboarding questions',
  'POST /api/v1/brands': 'Made a new brand',
  'GET /api/v1/steps': 'Read what Vetto did',
};
// The app's own forms that do what an API call does say the same sentence, so one action reads the same from either face.
Object.assign(SAY, {
  'POST /core/test/:stage/decide': SAY['POST /api/v1/stages/:stage/decide'],
  'POST /core/scan': SAY['POST /api/v1/scan'],
  'POST /core/scan/:id/mark': SAY['POST /api/v1/scan/:id/mark'],
  'POST /core/scan/:id/update': SAY['POST /api/v1/scan/:id/update'],
  'POST /links': SAY['POST /api/v1/links'],
  'POST /experiments': SAY['POST /api/v1/experiments'],
  'POST /experiments/:id': SAY['POST /api/v1/experiments/:id'],
  'POST /experiments/:id/arms': SAY['POST /api/v1/experiments/:id/arms'],
  'POST /experiments/arms/:id/stop': SAY['POST /api/v1/arms/:id/stop'],
  'POST /experiments/days': SAY['POST /api/v1/days'],
  'POST /onboarding/new-brand': SAY['POST /api/v1/brands'],
  'POST /brand': 'Changed the brand brain',
  'POST /flows/chat': 'Wrote in a flow\'s chat',
  'POST /flows/new': 'Started a flow',
  'POST /stage/spend': 'Changed the spend',
  'POST /campaigns/:id/steps/:step/approve': 'Approved a campaign step',
  'POST /campaigns/:id/steps/:step/edit': 'Edited a campaign step',
  'POST /radar/:id/chat/:mid/save': 'Kept a chat answer on a save',
  'POST /to-post/tonight': 'Saved tonight\'s numbers',
  'POST /productions/:id/song': 'Picked the song of a production',
});
// Any other app action: what it did (the route's last word) to what (its first part), never the raw path.
const THING = {
  productions: 'a production', batches: 'a batch', batch: 'the batch', campaigns: 'a campaign', radar: 'a save', ideas: 'an idea',
  experiments: 'an experiment', links: 'a link', footage: 'footage', concepts: 'a concept', sprints: 'a sprint', variants: 'a variant',
  units: 'a content unit', 'to-post': 'a post', characters: 'a character swap', flows: 'a flow', brand: 'the brand brain',
  library: 'the ads library', studio: 'the studio', downloads: 'the downloads', drops: 'a drop', gates: 'a gate', publications: 'a publication',
  'skill-tests': 'a skill test', statics: 'a static', design: 'the design', paid: 'paid ads', stage: 'the stage', today: 'today\'s plan',
  onboarding: 'the onboarding', account: 'your account', 'account-plans': 'an account plan', connect: 'a connection', taste: 'a taste note',
  learning: 'a learning', signal: 'the numbers', tiktok: 'TikTok', core: 'the core',
};
const VERB = {
  delete: 'Removed', remove: 'Removed', archive: 'Archived', restore: 'Restored', undo: 'Undid a change on', decide: 'Decided on',
  approve: 'Approved', reject: 'Rejected', generate: 'Generated', upload: 'Uploaded', save: 'Saved', edit: 'Edited', new: 'Made',
  add: 'Added to', close: 'Closed', mark: 'Marked', stop: 'Stopped', pick: 'Picked for', choose: 'Chose for', iterate: 'Iterated on',
  again: 'Remade', redo: 'Redid part of', make: 'Made something from', produce: 'Produced', publish: 'Published', send: 'Sent',
  start: 'Started', reset: 'Reset', answer: 'Answered in', rules: 'Changed the rules of', copy: 'Copied', pull: 'Pulled numbers for',
  status: 'Changed the status of', name: 'Renamed', kill: 'Dropped a route in', revive: 'Brought back a route in', skip: 'Skipped a slot in',
  unskip: 'Brought back a slot in', propose: 'Proposed a step in', reopen: 'Reopened', analyze: 'Analysed', chat: 'Wrote in the chat of',
  vote: 'Voted on', posted: 'Marked as posted', numbers: 'Saved numbers for', link: 'Linked', lock: 'Locked', launch: 'Launched',
  pause: 'Paused', on: 'Turned on', toggle: 'Switched', import: 'Imported into', pin: 'Pinned', unpin: 'Unpinned', script: 'Wrote the script of',
};
const ENDED = { refused: 'refused', stopped: 'stopped', failed: 'failed', cut: 'cut off', running: 'still running' };
const words = p => p.replace(/^\/(api\/v1\/)?/, '').replace(/\/:\w+/g, '').split('/').filter(Boolean).join(' › ').replace(/[-_]/g, ' ');
function plain(method, action) {
  if (method === 'GET') return `Read ${words(action) || 'the app'}`;
  const parts = action.replace(/^\/api\/v1\//, '/').split('/').filter(p => p && !p.startsWith(':') && !p.startsWith('$'));
  const thing = THING[parts[0]];
  const last = parts.length > 1 ? parts[parts.length - 1] : null;
  if (thing && last && VERB[last]) return `${VERB[last]} ${thing}`;
  if (thing) return `${method === 'DELETE' ? 'Removed' : 'Changed'} ${thing}${parts.length > 1 ? ` (${parts.slice(1).join(' ').replace(/[-_]/g, ' ')})` : ''}`;
  return `${method === 'DELETE' ? 'Removed something in' : 'Changed'} ${words(action) || 'the app'}`;
}
export function say(s) {
  const base = SAY[`${s.method} ${s.action}`] || plain(s.method, s.action);
  const saved = (s.writes || []).filter(w => w.id).length;
  const bits = [base];
  if (s.status === 'done' && saved && s.method !== 'GET') bits.push(`${saved} ${saved === 1 ? 'thing' : 'things'} saved`);
  if (s.cost_usd) bits.push(`$${s.cost_usd < 0.01 ? s.cost_usd.toFixed(4) : s.cost_usd.toFixed(2)}`);
  if (s.status !== 'done') bits.push(`${ENDED[s.status] || s.status}${s.stop ? `: ${s.stop}` : ''}`);
  return bits.join(' · ');
}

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
