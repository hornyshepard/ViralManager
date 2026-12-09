// Leftover check (multi-brand plan 7.3): every FeedMe-specific word still in shipped code is named in
// leftover-allow.json with a count, a reason and the slice that removes it. A count above its max, or a word with no
// entry, fails; an entry whose word is gone also fails, so the list only shrinks. Comments count (raw text).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN } from './brand1-words.js';

const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(ENGINE, '..');
const ROOTS = ['engine/lib', 'engine/routes', 'engine/public', 'engine/scripts', 'engine/server.js', 'engine/package.json', 'cloudflare'];
const SKIP_FILES = new Set(['engine/scripts/brand1-kit.js', 'engine/scripts/brand1-import.js', 'engine/scripts/brand1-accounts.json']);
const WHOLE = new Set(['NL', 'EUR']);
const SLICES = new Set(['PR2b', 'PR3', 'PR4', 'PR5', 'demo', 'import-data', 'permanent']);

function* walk(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) throw new Error(`leftover check: ${rel} does not exist; update ROOTS`);
  if (fs.statSync(abs).isFile()) { yield rel; return; }
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const r = `${rel}/${e.name}`;
    if (e.isDirectory()) { if (e.name !== 'node_modules') yield* walk(r); }
    else if (!SKIP_FILES.has(r)) yield r;
  }
}

function countOf(text, term) {
  const re = new RegExp((WHOLE.has(term) ? `\\b${term}\\b` : term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'g');
  return (text.match(re) || []).length;
}

function counts() {
  const out = new Map(); // "file\0term" -> n
  for (const root of ROOTS) for (const f of walk(root)) {
    const buf = fs.readFileSync(path.join(ROOT, f));
    if (buf.includes(0)) continue; // binary
    const text = buf.toString('utf8');
    for (const term of FORBIDDEN) { const n = countOf(text, term); if (n) out.set(`${f}\0${term}`, n); }
  }
  return out;
}

const allow = JSON.parse(fs.readFileSync(path.join(ENGINE, 'test/leftover-allow.json'), 'utf8'));

test('allow-list entries are well formed and unique', () => {
  const seen = new Set();
  for (const e of allow) {
    assert.ok(e.file && FORBIDDEN.includes(e.term), `bad entry ${JSON.stringify(e)}`);
    assert.ok(Number.isInteger(e.max) && e.max >= 1, `max of ${e.file} ${e.term}`);
    assert.ok(typeof e.reason === 'string' && e.reason.length > 10, `reason of ${e.file} ${e.term}`);
    assert.ok(SLICES.has(e.slice), `slice of ${e.file} ${e.term}`);
    const k = `${e.file}\0${e.term}`;
    assert.ok(!seen.has(k), `duplicate ${e.file} ${e.term}`);
    seen.add(k);
  }
});

test('no FeedMe word outside the allow-list, none above its max, none stale', () => {
  const found = counts();
  const max = new Map(allow.map(e => [`${e.file}\0${e.term}`, e.max]));
  const bad = [];
  for (const [k, n] of found) {
    const m = max.get(k) ?? 0;
    if (n > m) { const [f, t] = k.split('\0'); bad.push(`${f} ${JSON.stringify(t)} ${n} (allowed ${m})`); }
  }
  for (const k of max.keys()) if (!found.has(k)) { const [f, t] = k.split('\0'); bad.push(`${f} ${JSON.stringify(t)} 0 (stale entry, remove it)`); }
  assert.deepEqual(bad, [], `\n${bad.join('\n')}`);
});
