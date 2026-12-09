// The eval's note vectors (approaches vec, hybrid, curated-vec): bge-m3 on Cloudflare Workers AI, a multilingual model,
// so an English task finds a Romanian note by meaning. Each note is embedded once and kept in the eval database with a
// hash of its text; a refresh re-embeds only the notes whose text changed. At query time one call embeds the task, then
// cosine over the cached vectors. About $0.012 per million tokens: the whole base is under a cent.
// Not used by the app: Claude picking the notes won the eval (results/REPORT.md); this stays for re-running it.
import crypto from 'node:crypto';
import { db, all, run, tx } from '../../../engine/lib/db.js';

export const MODEL = '@cf/baai/bge-m3';
export const PRICE_PER_M = 0.0118;   // USD per million input tokens, Cloudflare's published rate (20 Oct 2026)
const BATCH = 50;

db.exec('CREATE TABLE IF NOT EXISTS kb_vectors (id TEXT PRIMARY KEY, hash TEXT NOT NULL, vec BLOB NOT NULL)');

export const enabled = () => process.env.ENGINE_KB_VECTORS !== 'off'
  && Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);

// What a note is embedded from: its claim, the one-line idea, how to apply it, and its tags.
export const textOf = n => [n.title, n.idea, n.application, JSON.parse(n.tags || '[]').join(', ')].filter(Boolean).join('\n').slice(0, 2400);
const hashOf = t => crypto.createHash('sha1').update(`${MODEL}\n${t}`).digest('hex').slice(0, 16);
// A rough token count for the cost line (bge-m3's tokenizer averages about 3.5 characters a token on this base).
export const tokensOf = texts => Math.ceil(texts.reduce((a, t) => a + t.length, 0) / 3.5);

const unit = v => {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s) || 1;
  return Float32Array.from(v, x => x / n);
};

export async function embed(texts, { timeoutMs = 30000 } = {}) {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error('No Cloudflare key on this machine.');
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text: texts }), signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await res.json().catch(() => null);
  const data = body?.result?.data;
  if (!res.ok || !Array.isArray(data) || data.length !== texts.length) {
    const why = (body?.errors || []).map(e => e?.message || String(e)).join('; ') || `HTTP ${res.status}`;
    throw new Error(`${MODEL}: ${why.slice(0, 200)}`);
  }
  return data.map(unit);
}

let cache = null;   // id -> { hash, vec }, read once from SQLite
function load() {
  if (!cache) cache = new Map(all('SELECT id, hash, vec FROM kb_vectors').map(r => [r.id, { hash: r.hash, vec: new Float32Array(new Uint8Array(r.vec).buffer) }]));
  return cache;
}

// Notes whose vector is missing or stale (their text changed since it was made).
export const stale = notes => notes.filter(n => load().get(n.id)?.hash !== hashOf(textOf(n)));

// Embeds what is missing or changed and drops the vectors of notes that left the base. Returns what it did.
export async function refresh(notes) {
  const todo = stale(notes);
  for (let i = 0; i < todo.length; i += BATCH) {
    const part = todo.slice(i, i + BATCH);
    const vecs = await embed(part.map(textOf));
    tx(() => part.forEach((n, j) => run('INSERT OR REPLACE INTO kb_vectors (id, hash, vec) VALUES (?, ?, ?)',
      n.id, hashOf(textOf(n)), Buffer.from(vecs[j].buffer))));
  }
  const keep = new Set(notes.map(n => n.id));
  const gone = [...load().keys()].filter(id => !keep.has(id));
  tx(() => gone.forEach(id => run('DELETE FROM kb_vectors WHERE id = ?', id)));
  cache = null;
  return { embedded: todo.length, removed: gone.length, tokens: tokensOf(todo.map(textOf)) };
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// Every note that has a vector, by cosine to the task, best first. `vec` skips the call when the task is embedded already.
export async function rank(notes, query, { vec = null } = {}) {
  const q = vec || (await embed([String(query).slice(0, 8000)]))[0];
  const vs = load();
  return notes.filter(n => vs.has(n.id)).map(n => ({ n, s: dot(q, vs.get(n.id).vec) })).sort((a, c) => c.s - a.s);
}

export const count = () => load().size;
