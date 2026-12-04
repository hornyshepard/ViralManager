// The learning ledger: an append-only, brand-scoped record of what people and Vetto decided (keep, veto, why, pick,
// edit, send, posted…). Rows are never updated or deleted: a correction is a new row that points at the old one
// (parent_id). record() writes; it never throws, so a ledger problem can never break the user's action.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { currentBrand, B } from './brand-context.js';
import { step as runStep } from './runs.js';

db.exec(`
CREATE TABLE IF NOT EXISTS learning_events (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id),          -- no DEFAULT: a default trips defaultDue's rebuild
  kind TEXT NOT NULL CHECK (kind IN ('decide','change','say','ignore','outcome','world','cost','predict')),
  action TEXT NOT NULL,                                      -- keep|veto|why|undo|pick|edit|reorder|repaint|regenerate|send|posted|message|generation|sprint_decision (decide; key decisions:<id>, live capture of sprint decisions must reuse both)|...
  subject_type TEXT NOT NULL,                                -- not "subject": that name is in the isolation test's SHOWN list
  subject_id TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('person','vetto')),
  actor_id INTEGER,                                          -- users.id when person
  parent_id INTEGER REFERENCES learning_events(id),          -- why/undo -> the keep/veto it belongs to
  payload TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload) AND length(payload) <= 16384),
  provenance TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(provenance) AND length(provenance) <= 4096),
  source TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live','backfill')),
  dedupe_key TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),          -- when it happened (backfill: original time)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))   -- when the row was written
);
CREATE INDEX IF NOT EXISTS learning_events_kind ON learning_events (brand_id, kind, at);
CREATE INDEX IF NOT EXISTS learning_events_subject ON learning_events (brand_id, subject_type, subject_id);
CREATE UNIQUE INDEX IF NOT EXISTS learning_events_dedupe ON learning_events (brand_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS learning_events_no_update BEFORE UPDATE ON learning_events
  BEGIN SELECT RAISE(ABORT, 'learning_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS learning_events_no_delete BEFORE DELETE ON learning_events
  BEGIN SELECT RAISE(ABORT, 'learning_events is append-only'); END;
`);

const KINDS = new Set(['decide', 'change', 'say', 'ignore', 'outcome', 'world', 'cost', 'predict']);
// Required payload keys, by "kind/action". Actions not listed here are not checked.
const REQUIRED = {
  'decide/keep': ['what'], 'decide/veto': ['what'], 'decide/why': ['reason'], 'decide/undo': ['undid'],
  'decide/pick': ['chosen', 'shown', 'losers'], 'decide/send': ['channel'],
  'change/edit': ['changes'], 'change/reorder': ['before', 'after'], 'change/remove': ['before', 'after'], 'change/add': ['before', 'after'],
  'change/repaint': ['target', 'mode', 'instruction', 'usd'], 'change/regenerate': ['what'],
  'outcome/posted': ['posted', 'how'], 'say/message': ['channel', 'text'], 'cost/generation': ['task'],
  'predict/rank': ['set', 'options', 'top'], 'predict/score': ['checkpoint'], 'outcome/checkpoint': ['mark', 'views'],
};
const SECRET_KEY = /token|secret|password|api[_-]?key|authorization|cookie|session|refresh|credential/i;
const ENV_NAME = /KEY|TOKEN|SECRET|PASSWORD/;
const STR_MAX = 2000, ARR_MAX = 50, DEPTH_MAX = 4, PAYLOAD_MAX = 16 * 1024, PROV_MAX = 4096;

const warned = new Set();
const warnOnce = (msg) => { if (!warned.has(msg)) { warned.add(msg); console.warn(`[ledger] ${msg}`); } };

const envSecrets = () => Object.entries(process.env).filter(([k, v]) => ENV_NAME.test(k) && v != null && String(v).length >= 8).map(([, v]) => String(v));

function cleanString(s, secrets) {
  let t = s;
  for (const v of secrets) t = t.split(v).join('[redacted]');   // first, so no regex can split a secret
  t = t.replace(/\bdata:[a-z]+\/[\w.+-]+[;,][^\s"']*/gi, '[redacted]').replace(/Bearer\s+\S+/g, '[redacted]')
    .replace(/sk-[A-Za-z0-9_-]{16,}/g, '[redacted]').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]');
  return t.length > STR_MAX ? t.slice(0, STR_MAX - 1) + '…' : t;
}

// Caps and redacts in one pass. Throws on a cycle or a BigInt, which record() turns into null.
function walk(v, secrets, depth = 0, seen = new Set()) {
  if (typeof v === 'string') return cleanString(v, secrets);
  if (typeof v === 'bigint') throw new Error('bigint');
  if (v === null || typeof v !== 'object') return typeof v === 'function' || typeof v === 'symbol' ? undefined : v;
  if (seen.has(v)) throw new Error('cycle');
  if (depth >= DEPTH_MAX) return '[deep]';
  seen.add(v);
  let out;
  if (Array.isArray(v)) out = v.slice(0, ARR_MAX).map((x) => walk(x, secrets, depth + 1, seen));
  else {
    out = {};
    for (const [k, x] of Object.entries(v)) out[cleanString(k, secrets)] = SECRET_KEY.test(k) ? '[redacted]' : walk(x, secrets, depth + 1, seen);
  }
  seen.delete(v);
  return out;
}

let promptsVersion = null;
function getPromptsVersion() {
  if (promptsVersion) return promptsVersion;
  const lib = path.dirname(fileURLToPath(import.meta.url));
  const dir = path.join(lib, 'prompts');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(dir, f));
  files.push(path.join(lib, 'claude', 'client.js'));
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(fs.readFileSync(f));
  return (promptsVersion = h.digest('hex').slice(0, 12));
}

let failNext = false;
let failCount = false;
export const _failNext = () => { failNext = true; };   // test seam: the next record() fails inside
export const _failNextCount = () => { failCount = true; };   // test seam: the next countSafe() fails inside

// -> new row id, or null (invalid, duplicate, no brand, or any error). Call it after the caller's tx() returns.
export function record({ userId = null, vetto = false } = {}, ev = {}) {
  try {
    if (failNext) { failNext = false; throw new Error('forced'); }
    const brand = currentBrand();
    if (!brand) return warnOnce('record skipped: no brand'), null;
    const { kind, action, subject, payload = {}, parent = null, dedupeKey = null, at = null, provenance = {}, source = 'live' } = ev;
    if (!KINDS.has(kind)) return warnOnce('record skipped: bad kind'), null;
    if (typeof action !== 'string' || !/^[a-z][a-z_]{1,31}$/.test(action)) return warnOnce('record skipped: bad action'), null;
    const sType = subject?.type, sId = subject?.id;
    const okPart = (x) => (typeof x === 'string' && x !== '') || Number.isFinite(x);
    if (!okPart(sType) || !okPart(sId)) return warnOnce('record skipped: bad subject'), null;
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return warnOnce('record skipped: bad payload'), null;
    const need = REQUIRED[`${kind}/${action}`];
    const missing = need?.filter((k) => payload[k] === undefined);
    if (missing?.length) return warnOnce(`record skipped: ${kind}/${action} lacks ${missing.join(',')}`), null;
    if (!['live', 'backfill'].includes(source)) return warnOnce('record skipped: bad source'), null;

    const secrets = envSecrets();
    let pj = JSON.stringify(walk(payload, secrets));
    if (pj.length > PAYLOAD_MAX) pj = JSON.stringify({ truncated: true, keys: Object.keys(payload).slice(0, ARR_MAX).map((k) => cleanString(k, secrets)) });
    const callerProv = provenance && typeof provenance === 'object' && !Array.isArray(provenance) ? walk(provenance, secrets) : {};
    const prov = { prompts_version: getPromptsVersion(), ...callerProv, source };
    let vj = JSON.stringify(prov);
    if (vj.length > PROV_MAX) vj = JSON.stringify({ prompts_version: prov.prompts_version, truncated: true });

    let parentId = null;
    if (Number.isInteger(parent)) parentId = db.prepare('SELECT id FROM learning_events WHERE id = ? AND brand_id = ?').get(parent, brand.id)?.id ?? null;
    else if (typeof parent === 'string' && parent) parentId = db.prepare('SELECT id FROM learning_events WHERE brand_id = ? AND dedupe_key = ?').get(brand.id, parent)?.id ?? null;

    const atIso = at && !Number.isNaN(new Date(at).getTime()) ? new Date(at).toISOString() : null;
    const r = db.prepare(`INSERT INTO learning_events
      (brand_id, kind, action, subject_type, subject_id, actor_type, actor_id, parent_id, payload, provenance, source, dedupe_key, at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, strftime('%Y-%m-%dT%H:%M:%fZ','now')))
      ON CONFLICT (brand_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`)
      .run(brand.id, kind, action, String(sType), String(sId), vetto ? 'vetto' : 'person', vetto ? null : (Number.isInteger(userId) ? userId : null),
        parentId, pj, vj, source, dedupeKey == null ? null : String(dedupeKey), atIso);
    if (!r.changes) return null;
    const rowId = Number(r.lastInsertRowid);
    // the trace of the request (lib/runs.js): what was decided, changed or paid, as one step. A generation's cost is
    // already the Claude step itself (lib/trace.js).
    if (!(kind === 'cost' && action === 'generation')) {
      runStep({ kind: ['decide', 'change', 'cost', 'outcome'].includes(kind) ? kind : 'save', name: `${kind}/${action}`,
        subject: `${sType}:${sId}`, saved: payload.what ?? payload.reason ?? payload.chosen ?? null,
        usd: kind === 'cost' && Number.isFinite(payload.usd) ? payload.usd : null, ref: `learning_events:${rowId}` });
    }
    return rowId;
  } catch (e) {
    warnOnce(`record failed: ${/^(CHECK|NOT NULL|FOREIGN KEY) constraint failed/.test(e?.message) ? e.message.slice(0, 120) : (e?.name || 'Error')}`);
    return null;
  }
}

// ---- Read API (for the learners; no learning logic here) ----
const LIMIT_DEFAULT = 500, LIMIT_MAX = 1000;
const parsed = (s) => { try { return JSON.parse(s); } catch { return s; } };   // bad JSON comes back as the raw string, never throws

function where({ kind, action, subjectType, subjectId, since, afterId } = {}) {
  const sql = [], args = [];
  const add = (cond, v) => { if (v != null) { sql.push(cond); args.push(v); } };
  add('kind = ?', kind); add('action = ?', action); add('subject_type = ?', subjectType);
  add('subject_id = ?', subjectId == null ? null : String(subjectId)); add('at >= ?', since == null ? null : new Date(since).toISOString());
  add('id > ?', afterId);
  return { sql: sql.map((c) => ` AND ${c}`).join(''), args };
}

// Current brand's rows, id ascending. since is a time (Date or ISO string); afterId pages strictly after that id.
export function events({ limit = LIMIT_DEFAULT, ...filter } = {}) {
  const w = where(filter);
  const n = Math.min(Math.max(Math.floor(Number(limit)) || LIMIT_DEFAULT, 1), LIMIT_MAX);
  return db.prepare(`SELECT * FROM learning_events WHERE brand_id = ?${w.sql} ORDER BY id ASC LIMIT ?`).all(B(), ...w.args, n)
    .map((r) => ({ ...r, payload: parsed(r.payload), provenance: parsed(r.provenance) }));
}

export function count({ limit, ...filter } = {}) {
  const w = where(filter);
  return db.prepare(`SELECT COUNT(*) n FROM learning_events WHERE brand_id = ?${w.sql}`).get(B(), ...w.args).n;
}
// count() for a caller that must not break on a ledger fault (the numbering of its dedupe keys): 0 on any error.
export function countSafe(filter) {
  try {
    if (failCount) { failCount = false; throw new Error('forced'); }
    return count(filter);
  } catch { return 0; }
}

// The newest n generation ids for this brand's task and ref (what a row's provenance points at), newest first.
export function generationsFor(task, refId, n = 5) {
  return db.prepare('SELECT id FROM generations WHERE brand_id = ? AND task = ? AND ref_id = ? ORDER BY id DESC LIMIT ?')
    .all(B(), task, refId, Math.min(Math.max(Math.floor(Number(n)) || 5, 1), LIMIT_MAX)).map((r) => r.id);
}
