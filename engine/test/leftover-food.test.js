// Leftover check for food (the FeedMe audit, 9 Dec 2026, group C): a food or restaurant word in shipped code or in the
// MCP's text reads as if every brand sold food. Each one left is named in leftover-food-allow.json with a count, a reason
// and why it stays (a feature that only acts when a piece shows food, a detector among other topics, old stored text
// still read, or a note of what happened). A count above its max, or a word with no entry, fails; an entry whose word is
// gone also fails, so the list only shrinks. Brand 1's own kit and import (scripts/brand1-*) are its data and are skipped.
// Whole words, any case. Comments count (raw text).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FOOD = ['food', 'foods', 'meal', 'meals', 'dinner', 'lunch', 'restaurant', 'restaurants', 'pizza', 'burger', 'burgers',
  'hungry', 'fridge', 'snack', 'snacks', 'takeaway'];
const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(ENGINE, '..');
const ROOTS = ['engine/lib', 'engine/routes', 'engine/public', 'engine/scripts', 'engine/server.js', 'tools/vetto-mcp/server.mjs', 'tools/vetto-mcp/skill'];
const SKIP_DIRS = new Set(['node_modules', 'vendor']);
const SKIP_FILES = new Set(['engine/scripts/brand1-kit.js', 'engine/scripts/brand1-import.js', 'engine/scripts/brand1-accounts.json']);
const KINDS = new Set(['feature', 'detect', 'compat', 'record']);

function* walk(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) throw new Error(`food leftover check: ${rel} does not exist; update ROOTS`);
  if (fs.statSync(abs).isFile()) { yield rel; return; }
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const r = `${rel}/${e.name}`;
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) yield* walk(r); }
    else if (!SKIP_FILES.has(r)) yield r;
  }
}

function counts() {
  const out = new Map(); // "file\0term" -> n
  for (const root of ROOTS) for (const f of walk(root)) {
    const buf = fs.readFileSync(path.join(ROOT, f));
    if (buf.includes(0)) continue; // binary
    const text = buf.toString('utf8');
    for (const term of FOOD) { const n = (text.match(new RegExp(`\\b${term}\\b`, 'gi')) || []).length; if (n) out.set(`${f}\0${term}`, n); }
  }
  return out;
}

const allow = JSON.parse(fs.readFileSync(path.join(ENGINE, 'test/leftover-food-allow.json'), 'utf8'));

test('food allow-list entries are well formed and unique', () => {
  const seen = new Set();
  for (const e of allow) {
    assert.ok(e.file && FOOD.includes(e.term), `bad entry ${JSON.stringify(e)}`);
    assert.ok(Number.isInteger(e.max) && e.max >= 1, `max of ${e.file} ${e.term}`);
    assert.ok(typeof e.reason === 'string' && e.reason.length > 10, `reason of ${e.file} ${e.term}`);
    assert.ok(KINDS.has(e.kind), `kind of ${e.file} ${e.term}`);
    const k = `${e.file}\0${e.term}`;
    assert.ok(!seen.has(k), `duplicate ${e.file} ${e.term}`);
    seen.add(k);
  }
});

test('no food word outside the allow-list, none above its max, none stale', () => {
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
