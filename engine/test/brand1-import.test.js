import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';

const { createAccountTables, migrateBrands } = await import('../lib/brand-migrate.js');
const { validateKit, GROUPS } = await import('../lib/brand-kit.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const { money } = await import('../lib/market.js');
const { BRAND1_KIT } = await import('../scripts/brand1-kit.js');
const { run: importRun } = await import('../scripts/brand1-import.js');
const { TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
const { findForbidden } = await import('./brand1-words.js');
import { readFileSync } from 'node:fs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brand1-import-'));
// A small database: the account tables (brand 1 is FeedMe) and the rule table the context reads the Voice row from.
function tmpDb(name) {
  const file = path.join(tmp, name);
  const c = new DatabaseSync(file);
  c.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)');
  createAccountTables(c);
  c.exec(`CREATE TABLE brand_rules (id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL, position INTEGER NOT NULL, section TEXT NOT NULL, rule TEXT NOT NULL DEFAULT '')`);
  c.close();
  return file;
}
const kitRows = (file) => { const c = new DatabaseSync(file); try { return c.prepare(`SELECT key, value FROM brand_settings WHERE key LIKE 'kit:%' ORDER BY key`).all(); } finally { c.close(); } };

test('BRAND1_KIT validates', () => {
  assert.doesNotThrow(() => validateKit(BRAND1_KIT));
  assert.deepEqual(Object.keys(BRAND1_KIT).sort(), [...GROUPS].sort());
});

test('TESTBRAND_KIT validates and contains no forbidden word', () => {
  assert.doesNotThrow(() => validateKit(TESTBRAND_KIT));
  assert.deepEqual(findForbidden(JSON.stringify(TESTBRAND_KIT)), []);
  assert.deepEqual(findForbidden('FeedMe pays in €5 in NL'), ['FeedMe', 'NL', '€']);
  assert.deepEqual(findForbidden('SPANNLER and EUROPE'), []);
});

test('brand 1 kit carries the identity', () => {
  const kit = validateKit(BRAND1_KIT);
  assert.equal(kit.look.colours.length, 11);
  assert.equal(kit.look.colours.find(c => c.role === 'impulse').hex, '#FF2F89');
  assert.equal(kit.book.chapters.length, 12);
  assert.equal(kit.identity.mascot.sheet, 'blob-sheet.png');
  assert.deepEqual(kit.book.chapters, JSON.parse(readFileSync(new URL('./fixtures/brand1-book-chapters.json', import.meta.url), 'utf8')));
  assert.equal(kit.look.logo.dir, 'feedme');
});

test('import dry-run prints plan and writes nothing', () => {
  const f = tmpDb('dry.db');
  const r = importRun(f, { dryRun: true });
  assert.equal(r.written.length, 17);
  assert.equal(kitRows(f).length, 0);
});

// The script must not load lib/db.js: that opens ENGINE_DATA_DIR/engine.db and runs the start migration (the kit backfill
// included) on it, so a dry run against that file would write.
test('the script dry run writes nothing, even to the database in ENGINE_DATA_DIR', () => {
  const dataDir = fs.mkdtempSync(path.join(tmp, 'data-'));
  const f = path.join(dataDir, 'engine.db');
  fs.renameSync(tmpDb('marker1.db'), f);
  const c = new DatabaseSync(f);
  c.prepare(`INSERT INTO brand_settings (brand_id, key, value) VALUES (1, 'kit:goal', ?)`).run(JSON.stringify({ primary: 'Mine', kpis: [] }));
  c.prepare(`INSERT INTO brand_settings (brand_id, key, value) VALUES (1, 'kit_fields_version', '1')`).run();
  const all = () => c.prepare('SELECT brand_id, key, value FROM brand_settings ORDER BY brand_id, key').all();
  const before = all();
  const out = execFileSync(process.execPath, ['scripts/brand1-import.js', '--db', f, '--mode=fields', '--dry-run'],
    { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, ENGINE_DATA_DIR: dataDir }, encoding: 'utf8' });
  assert.match(out, /Would fill: .*goal\.target/);
  assert.deepEqual(all(), before);
  assert.deepEqual(fs.readdirSync(dataDir).filter(x => !x.startsWith('engine.db')), [], 'nothing else made in the data folder');
  c.close();
});

test('import apply then re-apply is idempotent', () => {
  const f = tmpDb('apply.db');
  assert.equal(importRun(f, { dryRun: false }).written.length, 17);
  const first = kitRows(f);
  assert.equal(first.length, 17);
  importRun(f, { dryRun: false });
  assert.deepEqual(kitRows(f), first);
});

test('rollback removes kit rows only', () => {
  const f = tmpDb('rollback.db');
  const c = new DatabaseSync(f);
  c.prepare(`INSERT INTO brand_settings (brand_id, key, value) VALUES (1, 'link', 'x')`).run();
  c.close();
  importRun(f, { dryRun: false });
  assert.equal(importRun(f, { rollback: true, dryRun: true }).removed, 17);
  assert.equal(kitRows(f).length, 17, 'a dry-run rollback removes nothing');
  assert.equal(importRun(f, { rollback: true, dryRun: false }).removed, 17);
  assert.equal(kitRows(f).length, 0);
  const d = new DatabaseSync(f);
  assert.equal(d.prepare(`SELECT value FROM brand_settings WHERE key = 'link'`).get().value, 'x');
  d.close();
});

test('brand 1 context round-trips', () => {
  const f = tmpDb('ctx.db');
  importRun(f, { dryRun: false });
  const c = new DatabaseSync(f);
  try {
    const ctx = getBrandContext(1, c);
    assert.deepEqual(ctx.offer.vouchers.amounts, [5, 10, 15]);
    assert.equal(money(5, ctx.market), '€5');
    assert.equal(ctx.identity.end_card, 'Stop scrolling. Just eat.');
  } finally { c.close(); }
});

test('startup import is insert-missing', () => {
  const f = tmpDb('startup.db');
  const c = new DatabaseSync(f);
  try {
    migrateBrands(c, { quiet: true });
    assert.equal(c.prepare(`SELECT COUNT(*) AS n FROM brand_settings WHERE key LIKE 'kit:%'`).get().n, 17);
    c.prepare(`UPDATE brand_settings SET value = ? WHERE brand_id = 1 AND key = 'kit:goal'`).run(JSON.stringify({ primary: 'changed by hand', kpis: [] }));
    c.prepare(`DELETE FROM brand_settings WHERE brand_id = 1 AND key = 'kit:people'`).run();
    migrateBrands(c, { quiet: true });
    assert.equal(JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE key = 'kit:goal'`).get().value).primary, 'changed by hand');
    assert.ok(c.prepare(`SELECT 1 FROM brand_settings WHERE key = 'kit:people'`).get(), 'a missing group is put back');
  } finally { c.close(); }
});

test('brand 1 has no daily set', () => {
  assert.equal(BRAND1_KIT.content.daily_options, 0);
});
