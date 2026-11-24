// The static brand check (multi-brand plan, PR1; .claude/board/PLAN-CONTURI-BRANDURI.md 3.2, layer 1). Every SQL
// string in lib/, routes/, scripts/ and server.js that reads or writes a brand table (lib/brand.js, B and PB) must
// name brand_id. brand-scope-baseline.json counts, per file, the statements not converted yet: a file may never go
// above its count, and a file that went below must lower its count in the same PR, so the list only shrinks. It is empty
// since PR1e: every statement names its brand, and since PR1f the database refuses a row without one (lib/brand-migrate.js)
// and lib/db.js checks each statement as it runs, SQL built from pieces too.
// It reads string and template literals only: SQL built from pieces (`FROM ${table}`) is the runtime guard's job.
// A statement meant for every brand at once (the resets after a restart) says so in its SQL: /* every brand */.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SCOPED_TABLES, BRAND_KEYED_TABLES } from '../lib/brand.js';

const ENGINE = path.resolve(import.meta.dirname, '..');
const BASELINE = path.join(import.meta.dirname, 'brand-scope-baseline.json');

function files() {
  const out = [];
  const walk = d => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (f.name !== 'node_modules') walk(p); } else if (/\.(m?js)$/.test(f.name)) out.push(p);
    }
  };
  for (const d of ['lib', 'routes', 'scripts']) walk(path.join(ENGINE, d));
  out.push(path.join(ENGINE, 'server.js'));
  return out.sort();
}

// SQL here is written in capitals (FROM, INTO…), so copy on a page ("turns it into concepts") is not read as SQL.
const TOUCH = new RegExp(`\\b(?:FROM|JOIN|INTO|UPDATE|DELETE\\s+FROM)\\s+(?:${[...SCOPED_TABLES, ...BRAND_KEYED_TABLES].join('|')})\\b`);
const EVERY = /\/\* every brand \*\//;
const LITERAL = /`(?:\\[\s\S]|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g;

// Per file: the statements that touch a brand table without naming brand_id, with their line.
export function unscoped() {
  const found = {};
  for (const f of files()) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(LITERAL)) {
      const s = m[0];
      if (!TOUCH.test(s) || /\bbrand_id\b/.test(s) || EVERY.test(s)) continue;
      const rel = path.relative(ENGINE, f);
      (found[rel] ||= []).push(src.slice(0, m.index).split('\n').length);
    }
  }
  return found;
}

test('every SQL statement on a brand table names brand_id, or is counted in the baseline (which only shrinks)', () => {
  const now = Object.fromEntries(Object.entries(unscoped()).map(([f, lines]) => [f, lines.length]));
  const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8')).files;
  const over = [], under = [];
  for (const f of new Set([...Object.keys(now), ...Object.keys(base)])) {
    const n = now[f] || 0, b = base[f] || 0;
    if (n > b) over.push(`${f}: ${n} unscoped statements, the baseline allows ${b} (lines ${unscoped()[f].join(', ')}). Add "AND brand_id = ?" with B() (lib/brand-context.js), or name brand_id in the INSERT.`);
    if (n < b) under.push(`${f}: ${n} now, the baseline says ${b}. Lower it in test/brand-scope-baseline.json.`);
  }
  assert.deepEqual(over, [], 'new statements without brand_id');
  assert.deepEqual(under, [], 'the baseline must follow the conversion down');
});

test('the baseline total is written down, so the PR shows how many are left', () => {
  const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  assert.equal(base.total, Object.values(base.files).reduce((a, n) => a + n, 0));
});

test('the lint scans brand_settings', () => {
  assert.ok(TOUCH.test("SELECT value FROM brand_settings WHERE key = ?"));
});
