// The trace behind every Claude answer: the task, the model, tokens, cost, time, and which notes went in and
// which came back. A job opens a context (sprint, skills arm, the knowledge-base notes it offered, the slip-box notes
// in the prompt); ask() records each answer into it, and the job adds what Claude cited once the answer is cleaned.
// `npm run gen:report` sums it up and `npm run gen:show -- <id>` prints one generation with its prompt.
import { AsyncLocalStorage } from 'node:async_hooks';
import { db, one, all, run, json } from './db.js';
import { currentBrand } from './brand-context.js';
import { record as ledgerRecord } from './ledger.js';

db.exec(`CREATE TABLE IF NOT EXISTS generations (
  id INTEGER PRIMARY KEY, task TEXT NOT NULL, arm TEXT, sprint_id INTEGER, ref_id INTEGER, test_id INTEGER,
  model TEXT, stop_reason TEXT, error TEXT, input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
  cache_write_tokens INTEGER, cost_usd REAL, ms INTEGER, attempts INTEGER, images INTEGER NOT NULL DEFAULT 0,
  kb_offered TEXT NOT NULL DEFAULT '[]', kb_cited TEXT NOT NULL DEFAULT '[]', playbook_version TEXT,
  playbook_notes TEXT NOT NULL DEFAULT '[]', items INTEGER, prompt TEXT, response TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

// USD per million tokens: input, output, cache read, cache write (5 minutes, 1.25 × input). Thinking is billed as output.
// Anthropic list prices, September 2026. A model that is not listed gets no cost rather than a wrong one.
export const PRICES = {
  'claude-opus-5-5': [4, 20, 0.2, 5],
  'claude-sonnet-5-5': [2, 10, 0.2, 2.5],
  'claude-sonnet-5': [2, 10, 0.2, 2.5],
  'claude-haiku-4-5': [1, 5, 0.1, 1.25],
  // OpenRouter's list (openrouter.ai/api/v1/models, read 19 Nov 2026). Haiku 5.5 costs 5 times this above 100k prompt
  // tokens, which this table does not model. Flux 3 Klein is billed per image token ($1.916 per million); how many tokens
  // one image counts is not checked, so its cost here is an estimate. OpenRouter's own usage.cost is used when it comes.
  'anthropic/claude-haiku-5.5': [0.1, 0.5, 0.01, 0.125],
  'black-forest-labs/flux-3-image-klein': [0, 1.916, 0, 0],
};
export function cost(model, u = {}) {
  if (Number.isFinite(u?.cost)) return u.cost;   // OpenRouter sends what it charged
  const p = PRICES[model];
  if (!p) return null;
  return ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1]
    + (u.cache_read_input_tokens || 0) * p[2] + (u.cache_creation_input_tokens || 0) * p[3]) / 1e6;
}
// USD per token for a call with no price (a model not in PRICES): the highest input and the highest output rate listed,
// so the brand cap (lib/spend.js) counts it high rather than free.
export function unpricedRate() {
  const list = Object.values(PRICES);
  return { input: Math.max(...list.map(p => p[0])) / 1e6, output: Math.max(...list.map(p => p[1])) / 1e6 };
}

const als = new AsyncLocalStorage();
// Runs fn with a trace context: every answer recorded inside it carries these fields.
export const context = (ctx, fn) => als.run({ ...ctx, ids: [] }, fn);

// One answer from Claude, recorded by ask() before it is parsed. Returns the row id. It carries the brand it was for, or
// none for a machine call outside any brand (lib/brand.js).
export function record({ task, model, usage = {}, ms = null, attempts = 1, stop_reason = null, prompt = '', response = '', images = 0 }) {
  const c = als.getStore() || {};
  const id = Number(run(`INSERT INTO generations (brand_id, task, arm, sprint_id, ref_id, test_id, model, stop_reason, input_tokens, output_tokens,
      cache_read_tokens, cache_write_tokens, cost_usd, ms, attempts, images, kb_offered, playbook_version, playbook_notes, prompt, response)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  currentBrand()?.id ?? null, task || c.task || 'other', c.arm || null, c.sprint_id ?? null, c.ref_id ?? null, c.test_id ?? null, model, stop_reason,
  usage.input_tokens ?? null, usage.output_tokens ?? null, usage.cache_read_input_tokens ?? null, usage.cache_creation_input_tokens ?? null,
  cost(model, usage), ms, attempts, images, JSON.stringify(c.kb_offered || []), c.playbook_version || null,
  JSON.stringify(c.playbook_notes || []), prompt, response).lastInsertRowid);
  c.ids?.push(id);
  // The learning ledger gets the cost, never the prompt or the answer. A machine call with no brand has no ledger.
  if (currentBrand()) {
    ledgerRecord({ vetto: true }, { kind: 'cost', action: 'generation', subject: { type: 'generation', id }, dedupeKey: `generations:${id}`,
      payload: { task: task || c.task || 'other', ref_id: c.ref_id ?? null, model, usd: cost(model, usage), usage: { input: usage.input_tokens ?? null, output: usage.output_tokens ?? null }, ms, stop_reason, generation_id: id },
      provenance: { model, generation_ids: [id] } });
  }
  return id;
}

// A Claude call that was sent and failed after Anthropic took it (no answer in time, an answer cut off) may have been
// billed: it is written too, with the tokens known, else the prompt's own size as its input, and marked failed, so the
// brand's month (lib/spend.js) counts it. A call refused before it ran (an HTTP 4xx, no connection) is not written.
export function billedFailure({ task, model, usage = null, prompt = '', images = 0, ms = null, attempts = 1, error = 'no answer in time' }) {
  const u = usage?.input_tokens ? usage : { input_tokens: Math.ceil(String(prompt).length / 4) + images * 1600 };
  const id = record({ task, model, usage: u, ms, attempts, stop_reason: 'failed', prompt, response: '', images });
  fail(id, error);
  return id;
}
// For a fetch to Claude: .catch(trace.onTimeout({ task, model, prompt })) writes a timed-out call, then throws on.
export const onTimeout = ({ t0 = Date.now(), ...call }) => e => {
  if (e?.name === 'TimeoutError') billedFailure({ ...call, ms: Date.now() - t0, error: `no answer in time: ${e.message}` });
  throw e;
};

// The answer was paid for but not usable (cut off, refused, not JSON).
export const fail = (id, error) => run('UPDATE generations /* every brand */ SET error = ? WHERE id = ?', String(error).slice(0, 300), id);

// After the answer is cleaned: the notes Claude cited (only ids it was offered survive cleaning) and how many items it gave.
export function finish({ kb_cited = [], items = null } = {}) {
  for (const id of als.getStore()?.ids || []) {
    run('UPDATE generations /* every brand */ SET kb_cited = ?, items = ? WHERE id = ?', JSON.stringify([...new Set(kb_cited)]), items, id);
  }
}

// The machine's own log, for the admin pages and the scripts: every brand's generations.
export const get = id => one('SELECT * FROM generations /* every brand */ WHERE id = ?', id);
export const recent = (n = 20) => all('SELECT * FROM generations /* every brand */ ORDER BY id DESC LIMIT ?', n);

export const median = xs => {
  const s = xs.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = xs => { const s = xs.filter(x => x !== null && x !== undefined); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; };

// Generations grouped by task, skills arm and model: how many, how long, how many tokens, what they cost.
// Failed answers count in the cost (they were paid for) but not in the item and citation averages. The machine's report
// (scripts/generations.js) reads every brand; a skills test's page passes its test, which is one brand's own.
export function summary({ testId = null, since = null } = {}) {
  const where = [testId !== null && 'test_id = ?', since && 'created_at >= ?'].filter(Boolean);
  const rows = all(`SELECT * FROM generations /* every brand */ ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id`,
    ...[testId, since].filter(x => x !== null && x !== undefined));
  const groups = new Map();
  for (const r of rows) {
    const k = `${r.task}|${r.arm || ''}|${r.model}`;
    (groups.get(k) || groups.set(k, []).get(k)).push(r);
  }
  return [...groups.values()].map(list => {
    const ok = list.filter(r => !r.error);
    const costs = list.map(r => r.cost_usd);
    return {
      task: list[0].task, arm: list[0].arm, model: list[0].model, n: list.length, failed: list.length - ok.length,
      ms: median(list.map(r => r.ms)), msMax: Math.max(...list.map(r => r.ms || 0)),
      input: mean(list.map(r => r.input_tokens)), output: mean(list.map(r => r.output_tokens)),
      cost: costs.some(c => c === null) ? null : mean(costs), total: costs.some(c => c === null) ? null : costs.reduce((a, b) => a + b, 0),
      items: mean(ok.map(r => r.items)), offered: mean(ok.map(r => json(r.kb_offered, []).length)),
      cited: mean(ok.map(r => json(r.kb_cited, []).length)),
    };
  }).sort((a, b) => a.task.localeCompare(b.task) || String(a.arm).localeCompare(String(b.arm)));
}

export const usd = x => (x === null || x === undefined ? '–' : x < 0.01 ? `$${x.toFixed(4)}` : `$${x.toFixed(3)}`);
export const secs = ms => (ms === null || ms === undefined ? '–' : `${Math.round(ms / 1000)} s`);
