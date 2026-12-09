// Brands, stage S1 (lib/brand-migrate.js, .claude/board/PLAN-CONTURI-BRANDURI.md 2.1): every table the code makes has a
// class in lib/brand.js; a fresh database and one shaped like 3 Nov 2026 both end with brand_id on every brand table,
// FeedMe as brand 1, the same rows with the same ids, per-brand keys, and the people as FeedMe members; a second run
// changes nothing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const { createApp } = await import('../server.js');
const { db } = await import('../lib/db.js');
const brand = await import('../lib/brand.js');
const mig = await import('../lib/brand-migrate.js');

const ENGINE = path.resolve(import.meta.dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-migrate-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const quiet = () => {};

// Every CREATE TABLE in the app's code (lib/, routes/, server.js) , in scripts/ and in research/evals/kb-eval/, with the file it is in.
function createdInCode() {
  const found = new Map();
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); continue; }
      if (!/\.(m?js)$/.test(e.name)) continue;
      for (const m of fs.readFileSync(p, 'utf8').matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?(\w+)/gi)) {
        if (!/_new$/.test(m[1])) found.set(m[1], path.relative(ENGINE, p));   // *_new: the temporary copy of a rebuild
      }
    }
  };
  for (const d of ['lib', 'routes', 'scripts']) walk(path.join(ENGINE, d));
  walk(path.join(ENGINE, '..', 'research', 'evals', 'kb-eval'));   // the kb-eval study (moved out of scripts/) still makes its tables in a copy of the database
  for (const m of fs.readFileSync(path.join(ENGINE, 'server.js'), 'utf8').matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?(\w+)/gi)) found.set(m[1], 'server.js');
  return found;
}

test('every table the code makes has a class in lib/brand.js, and the classes name only tables the code makes', () => {
  const code = createdInCode();
  const unclassified = [...code].filter(([t]) => !brand.CLASS_OF[t]).map(([t, f]) => `${t} (${f})`);
  assert.deepEqual(unclassified, [], `add these tables to a list in lib/brand.js (B, PB, P, G…): ${unclassified.join(', ')}`);
  const unknown = Object.keys(brand.CLASS_OF).filter(t => !code.has(t));
  assert.deepEqual(unknown, [], `lib/brand.js names tables no code makes: ${unknown.join(', ')}`);
  const lists = [brand.BRAND_TABLES, brand.PERSON_BRAND_TABLES, brand.PERSON_TABLES, brand.GLOBAL_TABLES, brand.ACCOUNT_TABLES, brand.SCRIPT_TABLES];
  const every = lists.flat();
  assert.equal(new Set(every).size, every.length, 'a table is in one list only');
  assert.equal(brand.SCOPED_TABLES.length, brand.BRAND_TABLES.length + brand.PERSON_BRAND_TABLES.length);
});

test('a fresh database: every table classified, brand_id on every brand table, FeedMe and its members', () => {
  createApp();
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all().map(r => r.name);
  assert.deepEqual(tables.filter(t => !brand.CLASS_OF[t]), [], 'every table in the database has a class');
  const c = mig.check(db);
  // the log of Claude calls may hold the machine's own rows, with no brand: it is not counted (lib/brand.js)
  assert.equal(c.tables, brand.SCOPED_TABLES.length - brand.NULLABLE_BRAND_TABLES.length);
  assert.deepEqual({ nulls: c.nulls, noColumn: c.noColumn, missing: c.missing }, { nulls: 0, noColumn: [], missing: [] });
  assert.deepEqual(mig.pending(db), []);
  assert.deepEqual({ ...db.prepare('SELECT id, slug, name FROM brands').get() }, { id: 1, slug: 'feedme', name: 'FeedMe' });
  const members = db.prepare('SELECT u.name, m.role, m.api_token = u.api_token AS same FROM memberships m JOIN users u ON u.id = m.user_id ORDER BY u.id').all().map(r => ({ ...r }));
  assert.deepEqual(members.slice(0, 2), [{ name: 'Dumitru', role: 'owner', same: 1 }, { name: 'Alina', role: 'editor', same: 1 }]);
  // A row that names no brand is refused (PR1f), on insert and on update; one that names it goes in.
  assert.throws(() => db.prepare(`INSERT INTO radar_items (url) VALUES ('https://www.tiktok.com/@a/video/1')`).run(), /radar_items: a row needs its brand/);
  const id = Number(db.prepare(`INSERT INTO radar_items (brand_id, url) VALUES (1, 'https://www.tiktok.com/@a/video/1')`).run().lastInsertRowid);
  assert.throws(() => db.prepare('UPDATE radar_items SET brand_id = NULL WHERE id = ?').run(id), /radar_items: a row keeps its brand/);
  // The log of Claude calls takes a row of the machine's own work, with no brand.
  assert.equal(db.prepare(`INSERT INTO generations (task, model) VALUES ('machine', 'm')`).run().changes, 1);
  assert.equal(mig.migrateBrands(db, { backupDir: path.join(dir, 'fresh-backups'), log: quiet }).ran, false, 'a second start does nothing');
  assert.ok(!fs.existsSync(path.join(dir, 'fresh-backups')), 'and makes no backup');
});

test('a role outside owner, editor and viewer is refused', () => {
  assert.throws(() => db.prepare(`INSERT INTO memberships (user_id, brand_id, role) VALUES (1, 1, 'admin')`).run(), /CHECK/);
});

// A database as the engine left it on 3 Nov 2026, with rows in the tables that change most.
function oldDatabase(file) {
  const old = new DatabaseSync(file);
  old.exec('PRAGMA foreign_keys = ON');
  old.exec(fs.readFileSync(path.join(ENGINE, 'test', 'fixtures', 'schema-2026-11-03.sql'), 'utf8'));
  old.exec(`
    ALTER TABLE users ADD COLUMN email TEXT;   -- a column another stage may add first: it must survive the rebuild
    INSERT INTO users (id, name, role, api_token, password_hash, email) VALUES (1, 'Dumitru', 'admin', 'tok-d', 'h1', 'd@x'),
      (2, 'Alina', 'editor', 'tok-a', NULL, NULL), (4, 'Toyesh', 'editor', 'tok-t', 'h4', 't@x');
    INSERT INTO board_angles (id, name, created_by) VALUES (5, 'Fun', 1), (9, 'Cringe', 2);
    INSERT INTO board_tactics (id, level, name) VALUES (3, 'TOFU', 'Green screen');
    INSERT INTO board_picks (user_id, tab, who) VALUES (1, 'status', 'me'), (2, 'ideas', 'all');
    INSERT INTO brand_profiles (rowid, key, status) VALUES (7, 'acct:a', 'done'), (8, 'acct:b', 'pending');
    INSERT INTO daily_downloads (day, downloads) VALUES ('2026-10-30', 40), ('2026-10-31', 55);
    INSERT INTO precedents (id, kind, value, source) VALUES (3, 'hook', 'POV', 'team'), (7, 'sound', 'original', 'team');
    CREATE INDEX precedents_kind ON precedents (kind);
    INSERT INTO social_account_picks (user_id, pick) VALUES (2, 'all');
    INSERT INTO radar_items (id, url) VALUES (11, 'https://a'), (12, 'https://b');
    INSERT INTO productions (id, title, kind) VALUES (21, 'One', 'video');
    INSERT INTO settings (key, value) VALUES ('brand_end_clip', '{"on":true}'), ('paid_measurement', '{"on":false}'),
      ('layout:1:core', '["a"]'), ('r16:seen:2', '{"day":"2026-11-02"}'), ('last_seen:1', '2026-11-02T10:00:00Z'),
      ('layout:99:core', '["gone"]'), ('last_backup_day', '2026-11-02');`);
  return old;
}

test('a database shaped like 3 Nov 2026: same rows and ids, brand_id everywhere, per-brand keys, members, settings', () => {
  const old = oldDatabase(path.join(dir, 'old.db'));
  const before = mig.rowCounts(old);
  const backups = path.join(dir, 'backups');
  const lines = [];
  const r = mig.migrateBrands(old, { backupDir: backups, log: (...a) => lines.push(a.join(' ')) });
  assert.equal(r.ran, true);
  assert.ok(r.backup && fs.existsSync(r.backup) && /engine-before-brands-/.test(r.backup), 'a backup first');
  assert.equal(new DatabaseSync(r.backup).prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'brands'`).get().n, 0, 'the backup is the database before');
  assert.ok(lines.some(l => /62 brand tables, 0 rows without a brand/.test(l)), lines.join('\n'));

  const after = mig.rowCounts(old);
  // no row is added or lost (the $200 cap marker is written only where ENGINE_CAP_200_MOVE is on)
  for (const t of Object.keys(before)) assert.equal(after[t], before[t], `rows of ${t}`);
  const ids = (t, col = 'id') => old.prepare(`SELECT ${col} AS v FROM ${t} ORDER BY 1`).all().map(x => x.v);
  assert.deepEqual(ids('users'), [1, 2, 4]);
  assert.deepEqual({ ...old.prepare('SELECT name, api_token, password_hash, email FROM users WHERE id = 4').get() },
    { name: 'Toyesh', api_token: 'tok-t', password_hash: 'h4', email: 't@x' });
  assert.deepEqual(ids('board_angles'), [5, 9]);
  assert.deepEqual(ids('precedents'), [3, 7]);
  assert.deepEqual(ids('brand_profiles', 'rowid'), [7, 8]);
  assert.deepEqual(ids('board_picks', 'user_id'), [1, 2]);
  assert.deepEqual(ids('radar_items'), [11, 12]);

  const c = mig.check(old);
  assert.deepEqual({ tables: c.tables, nulls: c.nulls, noColumn: c.noColumn }, { tables: 62, nulls: 0, noColumn: [] });
  // a table made after 3 Nov is not in this database: it gets its brand_id when the engine makes it, at start
  for (const t of brand.SCOPED_TABLES.filter(t => old.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t))) {
    assert.ok(old.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?`).get(mig.indexName(t)), `index on ${t}`);
    assert.equal(Boolean(old.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`).get(mig.triggerName(t))),
      !brand.NULLABLE_BRAND_TABLES.includes(t), `the refusing trigger on ${t}`);
    assert.ok(!old.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`).get(mig.oldTriggerName(t)), `no transitional trigger on ${t}`);
    assert.ok(old.prepare(`PRAGMA table_info(${t})`).all().every(col => col.name !== 'brand_id' || col.dflt_value === null), `no default brand on ${t}`);
  }
  assert.ok(old.prepare(`SELECT 1 FROM sqlite_master WHERE name = 'precedents_kind'`).get(), 'an index of a rebuilt table is made again');
  assert.equal(old.prepare('SELECT COUNT(*) AS n FROM productions WHERE brand_id = 1').get().n, 1);
  assert.deepEqual(old.prepare('PRAGMA integrity_check').all().map(x => x.integrity_check), ['ok']);

  // The people: FeedMe members with their Shortcut tokens; the name is no longer unique.
  assert.deepEqual(old.prepare('SELECT user_id, brand_id, role, api_token FROM memberships ORDER BY user_id').all().map(x => ({ ...x })), [
    { user_id: 1, brand_id: 1, role: 'owner', api_token: 'tok-d' }, { user_id: 2, brand_id: 1, role: 'editor', api_token: 'tok-a' },
    { user_id: 4, brand_id: 1, role: 'editor', api_token: 'tok-t' }]);
  old.prepare(`INSERT INTO users (name, role, api_token) VALUES ('Alina', 'editor', 'tok-a2')`).run();

  // Settings: the brand's and the people's keys copied (a person who is gone is left out); the old rows stay.
  assert.deepEqual(old.prepare("SELECT brand_id, key, value FROM brand_settings WHERE key NOT LIKE 'kit:%' ORDER BY key").all().map(x => ({ ...x })), [
    { brand_id: 1, key: 'brand_end_clip', value: '{"on":true}' }, { brand_id: 1, key: 'kit_fields_version', value: String(mig.KIT_FIELDS_VERSION) },
    { brand_id: 1, key: 'paid_measurement', value: '{"on":false}' }]);
  assert.deepEqual(old.prepare('SELECT user_id, brand_id, key FROM user_settings ORDER BY user_id, key').all().map(x => ({ ...x })), [
    { user_id: 1, brand_id: 1, key: 'last_seen' }, { user_id: 1, brand_id: 1, key: 'layout:core' }, { user_id: 2, brand_id: 1, key: 'r16:seen' }]);
  assert.equal(old.prepare('SELECT COUNT(*) AS n FROM settings').get().n, 7, 'the 7 old rows (no cap marker without ENGINE_CAP_200_MOVE=on)');

  // The keys are per brand now: a second brand may reuse FeedMe's names, days and picks, one brand may not repeat them.
  old.exec(`INSERT INTO brands (id, slug, name) VALUES (2, 'other', 'Other')`);
  const n = (sql, ...p) => Number(old.prepare(sql).run(...p).changes);
  assert.equal(n(`INSERT OR IGNORE INTO board_angles (name, brand_id) VALUES ('fun', 1)`), 0, 'same brand, same name (any case): ignored');
  assert.equal(n(`INSERT INTO board_angles (name, brand_id) VALUES ('Fun', 2)`), 1);
  assert.equal(n(`INSERT INTO board_tactics (level, name, brand_id) VALUES ('TOFU', 'Green screen', 2)`), 1);
  assert.equal(n(`INSERT INTO precedents (kind, value, source, brand_id) VALUES ('hook', 'POV', 'team', 2)`), 1);
  assert.throws(() => old.prepare(`INSERT INTO precedents (kind, value, source, brand_id) VALUES ('hook', 'POV', 'team', 1)`).run(), /UNIQUE/);
  assert.equal(n(`INSERT INTO daily_downloads (day, downloads, brand_id) VALUES ('2026-10-31', 3, 2)`), 1);
  assert.equal(n(`INSERT INTO board_picks (user_id, tab, brand_id) VALUES (1, 'x', 2)`), 1);
  assert.equal(n(`INSERT INTO social_account_picks (user_id, pick, brand_id) VALUES (2, 'none', 2)`), 1);
  assert.equal(n(`INSERT INTO brand_profiles (key, status, brand_id) VALUES ('acct:a', 'pending', 2)`), 1);
  // An upsert names its brand, and lands on that brand's row.
  old.prepare(`INSERT INTO daily_downloads (day, downloads, brand_id) VALUES ('2026-10-31', 60, 1) ON CONFLICT(brand_id, day) DO UPDATE SET downloads = excluded.downloads`).run();
  assert.deepEqual(old.prepare(`SELECT brand_id, downloads FROM daily_downloads WHERE day = '2026-10-31' ORDER BY brand_id`).all().map(x => ({ ...x })),
    [{ brand_id: 1, downloads: 60 }, { brand_id: 2, downloads: 3 }]);
  old.prepare(`INSERT INTO board_picks (user_id, tab, who, brand_id) VALUES (1, 'ideas', 'all', 1) ON CONFLICT (user_id, brand_id) DO UPDATE SET tab = excluded.tab`).run();
  assert.equal(old.prepare('SELECT tab FROM board_picks WHERE user_id = 1 AND brand_id = 1').get().tab, 'ideas');
  // No default brand any more, where a rebuild had one (NOT NULL DEFAULT 1) or a trigger filled it.
  assert.throws(() => old.prepare(`INSERT INTO daily_downloads (day, downloads) VALUES ('2026-11-01', 5)`).run(), /NOT NULL|a row needs its brand/);
  assert.throws(() => old.prepare(`INSERT INTO radar_items (url) VALUES ('https://c')`).run(), /radar_items: a row needs its brand/);

  // A second start: nothing to do, no backup, nothing changed; a person added later is not made a FeedMe member here.
  old.prepare(`INSERT INTO users (id, name, role, api_token) VALUES (9, 'Guest', 'editor', 'tok-g')`).run();
  const counts = mig.rowCounts(old), files = fs.readdirSync(backups).length;
  const again = mig.migrateBrands(old, { backupDir: backups, log: quiet });
  assert.equal(again.ran, false);
  assert.deepEqual(again.steps, []);
  assert.equal(fs.readdirSync(backups).length, files);
  assert.deepEqual(mig.rowCounts(old), counts);
  assert.equal(old.prepare('SELECT COUNT(*) AS n FROM memberships WHERE user_id = 9').get().n, 0);
  old.close();
});

test('a table that does not look as expected stops the rebuild before anything changes', () => {
  const r = mig.REBUILDS.find(x => x.table === 'daily_downloads');
  assert.throws(() => mig.rebuiltSql('CREATE TABLE daily_downloads (id INTEGER PRIMARY KEY, day TEXT UNIQUE)', r, 'x'), /does not look as expected/);
  assert.match(mig.rebuiltSql('CREATE TABLE daily_downloads (day TEXT PRIMARY KEY, downloads INTEGER, brand_id INTEGER REFERENCES brands(id))', r, 'x'),
    /^CREATE TABLE "x" \(day TEXT NOT NULL, downloads INTEGER, brand_id INTEGER NOT NULL REFERENCES brands\(id\), PRIMARY KEY \(brand_id, day\)\)$/);
});

test('a failed rebuild is rolled back: the table keeps its rows and its old key', () => {
  const old = oldDatabase(path.join(dir, 'broken.db'));
  // A second Fun in another case cannot exist under the old key; force a duplicate the new key refuses, by hand.
  old.exec(`DROP TABLE board_angles; CREATE TABLE board_angles (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_by INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP); INSERT INTO board_angles (id, name) VALUES (1, 'Fun');`);
  const bad = { table: 'board_angles', old: ['name'], key: ['brand_id', 'name'], edits: [[/\bname TEXT NOT NULL UNIQUE COLLATE NOCASE/i, 'name TEXT NOT NULL CHECK (name != \'Fun\')']] };
  assert.throws(() => mig.migrateBrands(old, { log: quiet, rebuilds: [bad] }), /CHECK/);
  assert.equal(old.prepare('SELECT COUNT(*) AS n FROM board_angles').get().n, 1);
  assert.ok(mig.pending(old).includes('key of board_angles'), 'still to do on the next start');
  old.close();
});

// importKit mode 'fields': new kit fields reach rows stored before they existed, set values stay.
const { importKit } = await import('../lib/brand-kit-write.js');
const { BRAND1_KIT } = await import('../scripts/brand1-kit.js');
const { run: importRun } = await import('../scripts/brand1-import.js');
function kitDb() {
  const c = new DatabaseSync(':memory:');
  c.exec('PRAGMA foreign_keys = ON; CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)');
  mig.createAccountTables(c);
  c.prepare(`INSERT INTO brands (id, slug, name, timezone) VALUES (2, 'other', 'Other', 'UTC')`).run();
  return c;
}
const rowsOf = (c, id) => c.prepare(`SELECT key, value FROM brand_settings WHERE brand_id = ? ORDER BY key`).all(id).map(x => ({ ...x }));
// A PR2a-shaped identity row: no site, no mascot.draw, a custom end card.
function oldIdentity() {
  const { site, ...rest } = BRAND1_KIT.identity;
  const { draw, ...mascot } = rest.mascot;
  return { ...rest, mascot, end_card: 'Custom' };
}
const putRow = (c, id, g, v) => c.prepare('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?)').run(id, `kit:${g}`, JSON.stringify(v));

test('fields mode adds new keys and keeps set values', () => {
  const c = kitDb();
  putRow(c, 1, 'identity', oldIdentity());
  const r = importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  const row = JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:identity'`).get().value);
  assert.equal(row.site, 'feedmeplzthanks.com');
  assert.equal(row.end_card, 'Custom');
  assert.equal(row.mascot.draw, BRAND1_KIT.identity.mascot.draw);
  assert.ok(r.filled.includes('identity.site'));
  assert.ok(r.filled.includes('identity.mascot.draw'));
  assert.ok(!r.filled.includes('identity.end_card'));
});

test('fields mode creates missing groups', () => {
  const c = kitDb();
  putRow(c, 1, 'identity', oldIdentity());
  const r = importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  assert.ok(r.written.includes('look'));
  assert.ok(r.filled.includes('look'));
  assert.deepEqual(JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:look'`).get().value).colours.length, 11);
});

test('fields mode keeps a non-keyed stored list whole, merges a keyed one element by element, and keeps a stored boolean', () => {
  const c = kitDb();
  importKit(c, 1, BRAND1_KIT, { mode: 'replace' });
  const look = JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:look'`).get().value);
  look.colours = [look.colours[0]];
  c.prepare(`UPDATE brand_settings SET value = ? WHERE brand_id = 1 AND key = 'kit:look'`).run(JSON.stringify(look));
  const r = importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  assert.deepEqual(r.written, []);
  assert.equal(JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:look'`).get().value).colours.length, 1);
  // territories are matched by key: a stored value is never overwritten (a changed label, a short a person cleared), an
  // absent field is filled, a stored element the kit lacks stays, and a kit element the row lacks is not added back
  const content = JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:content'`).get().value);
  const [first, , , , , mood] = content.territories;
  const { short, ...noShort } = first;
  content.territories = [{ ...noShort, label: 'Mine' }, { ...mood, short: '' }, { key: 'Extra', label: 'Extra', hint: '' }];
  c.prepare(`UPDATE brand_settings SET value = ? WHERE brand_id = 1 AND key = 'kit:content'`).run(JSON.stringify(content));
  assert.deepEqual(importKit(c, 1, BRAND1_KIT, { mode: 'fields' }).written, ['content']);
  assert.deepEqual(JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:content'`).get().value).territories, [
    { ...noShort, label: 'Mine', short }, { ...mood, short: '' }, { key: 'Extra', label: 'Extra', hint: '' },
  ]);
  // a stored false is a set value: the kit says true, the row keeps false
  const cap = { ...BRAND1_KIT.capabilities, downloads: false };
  c.prepare(`UPDATE brand_settings SET value = ? WHERE brand_id = 1 AND key = 'kit:capabilities'`).run(JSON.stringify(cap));
  assert.deepEqual(importKit(c, 1, BRAND1_KIT, { mode: 'fields' }).written, []);
  assert.equal(JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:capabilities'`).get().value).downloads, false);
});

// The kit:content row PR2a wrote (test/fixtures/pr2a-kit-content.json): BRAND1_KIT.content of commit 6431890, through that
// commit's validateGroup. Its territories have no short label.
test('fields mode fills the short labels of the PR2a kit:content row, element by element', () => {
  const c = kitDb();
  putRow(c, 1, 'content', JSON.parse(fs.readFileSync(path.join(ENGINE, 'test/fixtures/pr2a-kit-content.json'), 'utf8')));
  const r = importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  const t = JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:content'`).get().value).territories;
  assert.deepEqual(t.filter(x => x.short !== undefined).map(x => [x.key, x.short]), [
    ['Indecision: what do we eat?', 'What do we eat?'], ['Food as mood / identity', 'Food as mood'],
    ['Life in Amsterdam / NL', 'Amsterdam'], ['Exams and deadlines', 'Exams'],
  ]);
  assert.equal(t.length, 10);
  assert.ok(r.filled.includes('content.territories[0].short'), r.filled.join());
});

test('fields mode drops a stored unknown key and still backfills', () => {
  const c = kitDb();
  putRow(c, 1, 'identity', { ...oldIdentity(), stray: 'x' });
  const r = importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  const row = JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:identity'`).get().value);
  assert.equal(row.site, 'feedmeplzthanks.com');
  assert.equal(row.stray, undefined);
  assert.deepEqual(r.invalid, []);
});

test('fields mode leaves a row that does not validate untouched, reports it and does not throw', () => {
  const c = kitDb();
  putRow(c, 1, 'identity', { ...oldIdentity(), end_card: 'x'.repeat(5000) });
  c.prepare(`INSERT INTO brand_settings (brand_id, key, value) VALUES (1, 'kit:goal', '{bad json')`).run();
  const before = rowsOf(c, 1);
  let r;
  assert.doesNotThrow(() => { r = importKit(c, 1, BRAND1_KIT, { mode: 'fields' }); });
  assert.equal(r.invalid.length, 2);
  assert.match(r.invalid.find(x => x.startsWith('identity:')), /too long/);
  const after = rowsOf(c, 1);
  for (const k of ['kit:identity', 'kit:goal']) assert.deepEqual(after.find(x => x.key === k), before.find(x => x.key === k));
  assert.ok(!r.written.includes('identity') && !r.written.includes('goal'));
});

test('the start (migrateBrands) backfills a PR2a-shaped kit:identity row and logs an invalid one', () => {
  const c = kitDb();
  putRow(c, 1, 'identity', oldIdentity());
  const logs = [];
  mig.migrateBrands(c, { log: (m) => logs.push(m), quiet: true });
  assert.equal(JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:identity'`).get().value).site, 'feedmeplzthanks.com');
  c.prepare(`UPDATE brand_settings SET value = '{bad' WHERE brand_id = 1 AND key = 'kit:goal'`).run();
  // the backfill runs once per kit-fields version: the next version reads the bad row
  mig.migrateBrands(c, { log: (m) => logs.push(m), quiet: true, kitFieldsVersion: mig.KIT_FIELDS_VERSION + 1 });
  assert.ok(logs.some(m => /brand 1: kit row left as it is.*goal/.test(m)));
});

// A brand 1 database the start brought to kit-fields version 1 (PR2b): goal and ads rows without the version 2 fields.
test('the start brings a version 1 brand 1 kit to version 2: goal.target and ads.advertisers come in, set values stay', () => {
  const c = kitDb();
  putRow(c, 1, 'goal', { primary: 'Mine', kpis: ['downloads'] });
  putRow(c, 1, 'ads', { formats: ['9:16'] });
  c.prepare(`INSERT INTO brand_settings (brand_id, key, value) VALUES (1, ?, '1')`).run(mig.KIT_FIELDS_KEY);
  mig.migrateBrands(c, { log: quiet, quiet: true });
  const row = (g) => JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = ?`).get(`kit:${g}`).value);
  assert.deepEqual(row('goal').target, BRAND1_KIT.goal.target);
  assert.equal(row('goal').primary, 'Mine');
  assert.deepEqual(row('ads').advertisers, BRAND1_KIT.ads.advertisers);
  assert.deepEqual(row('ads').formats, ['9:16']);
  assert.equal(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = ?`).get(mig.KIT_FIELDS_KEY).value, String(mig.KIT_FIELDS_VERSION));
});

test('the start backfills once per kit-fields version: a cleared field stays cleared until the version goes up', () => {
  const c = kitDb();
  const identity = () => JSON.parse(c.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'kit:identity'`).get().value);
  mig.migrateBrands(c, { log: quiet, quiet: true });
  assert.equal(identity().mascot.name, BRAND1_KIT.identity.mascot.name);
  const cleared = identity();
  cleared.mascot.name = '';
  cleared.default_tags = [];
  c.prepare(`UPDATE brand_settings SET value = ? WHERE brand_id = 1 AND key = 'kit:identity'`).run(JSON.stringify(cleared));
  mig.migrateBrands(c, { log: quiet, quiet: true });
  assert.equal(identity().mascot.name, '', 'a person cleared it: the next start leaves it cleared');
  assert.deepEqual(identity().default_tags, []);
  mig.migrateBrands(c, { log: quiet, quiet: true, kitFieldsVersion: mig.KIT_FIELDS_VERSION + 1 });
  assert.equal(identity().mascot.name, BRAND1_KIT.identity.mascot.name, 'a new kit-fields version backfills again');
  assert.deepEqual(identity().default_tags, BRAND1_KIT.identity.default_tags);
});

test('fields mode is idempotent and writes nothing the second time', () => {
  const c = kitDb();
  putRow(c, 1, 'identity', oldIdentity());
  importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  const before = rowsOf(c, 1);
  const r = importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  assert.deepEqual(r.filled, []);
  assert.deepEqual(r.written, []);
  assert.deepEqual(rowsOf(c, 1), before);   // brand_settings has no updated_at: the stored text is the whole row
});

test('fields mode never touches another brand', () => {
  const c = kitDb();
  putRow(c, 2, 'identity', oldIdentity());
  const before = rowsOf(c, 2);
  importKit(c, 1, BRAND1_KIT, { mode: 'fields' });
  assert.deepEqual(rowsOf(c, 2), before);
});

test('fields mode dry run writes nothing, through importKit and the script', () => {
  const c = kitDb();
  putRow(c, 1, 'identity', oldIdentity());
  const before = rowsOf(c, 1);
  const r = importKit(c, 1, BRAND1_KIT, { mode: 'fields', dryRun: true });
  assert.ok(r.filled.includes('identity.site'));
  assert.deepEqual(rowsOf(c, 1), before);
  const f = path.join(dir, 'fields-dry.db');
  const d = new DatabaseSync(f);
  d.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)'); mig.createAccountTables(d); putRow(d, 1, 'identity', oldIdentity()); d.close();
  const s = importRun(f, { mode: 'fields', dryRun: true });
  assert.ok(s.filled.includes('identity.site'));
  const e = new DatabaseSync(f);
  assert.equal(JSON.parse(e.prepare(`SELECT value FROM brand_settings WHERE key = 'kit:identity'`).get().value).site, undefined);
  e.close();
});

test('importKit refuses an unknown mode', () => {
  assert.throws(() => importKit(kitDb(), 1, BRAND1_KIT, { mode: 'fieldz' }), /unknown mode/);
});

// The default brand cap went from $30 to $200 a month (lib/spend.js): once per database, a brand still at exactly $30
// moves to $200, and a cap set after that, $30 included, is never changed again.
test('the start moves brands at the old $30 default cap to $200, once, only where ENGINE_CAP_200_MOVE is on', (t) => {
  const c = kitDb();
  c.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
  c.prepare('UPDATE brands SET monthly_cap_usd = 30 WHERE id = 1').run();
  c.prepare('UPDATE brands SET monthly_cap_usd = 50 WHERE id = 2').run();
  const caps = () => c.prepare('SELECT id, monthly_cap_usd AS cap FROM brands ORDER BY id').all().map(x => [x.id, x.cap]);
  delete process.env.ENGINE_CAP_200_MOVE;
  mig.migrateBrands(c, { log: quiet, quiet: true });
  assert.deepEqual(caps(), [[1, 30], [2, 50]], 'without ENGINE_CAP_200_MOVE=on (production) no cap moves');
  process.env.ENGINE_CAP_200_MOVE = 'on';
  t.after(() => { delete process.env.ENGINE_CAP_200_MOVE; });
  mig.migrateBrands(c, { log: quiet, quiet: true });
  assert.deepEqual(caps(), [[1, 200], [2, 50]]);
  assert.ok(c.prepare('SELECT 1 FROM settings WHERE key = ?').get(mig.CAP_200_KEY), 'the marker is written');
  c.prepare('UPDATE brands SET monthly_cap_usd = 30 WHERE id = 1').run();
  mig.migrateBrands(c, { log: quiet, quiet: true });
  assert.deepEqual(caps(), [[1, 30], [2, 50]], 'a $30 cap set later stays');
  const fresh = new DatabaseSync(':memory:');
  fresh.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)');
  mig.createAccountTables(fresh);
  assert.equal(fresh.prepare('SELECT monthly_cap_usd AS cap FROM brands WHERE id = 1').get().cap, 200, 'a new brand starts at $200');
});

test('the downloads source of the brand\'s own data becomes \'own\': the dry run lists the rows and changes nothing', () => {
  const c = kitDb();
  c.exec(`CREATE TABLE daily_downloads (day TEXT NOT NULL, downloads INTEGER NOT NULL, source TEXT, brand_id INTEGER NOT NULL REFERENCES brands(id), PRIMARY KEY (brand_id, day))`);
  c.exec(`INSERT INTO daily_downloads VALUES ('2026-10-01', 5, 'feedme', 1), ('2026-10-02', 6, 'asc', 1), ('2026-10-01', 7, 'feedme', 2)`);
  const sources = () => c.prepare('SELECT brand_id, day, source FROM daily_downloads ORDER BY brand_id, day').all().map(r => [r.brand_id, r.day, r.source]);
  const dry = mig.renameOwnSource(c, { dryRun: true });
  assert.deepEqual(dry.rows.map(r => [r.brand_id, r.day]), [[1, '2026-10-01'], [2, '2026-10-01']]);
  assert.equal(dry.changed, 0);
  assert.deepEqual(sources(), [[1, '2026-10-01', 'feedme'], [1, '2026-10-02', 'asc'], [2, '2026-10-01', 'feedme']]);
  const logs = [];
  mig.migrateBrands(c, { log: (m) => logs.push(m), quiet: true });
  assert.deepEqual(sources(), [[1, '2026-10-01', 'own'], [1, '2026-10-02', 'asc'], [2, '2026-10-01', 'own']]);
  assert.ok(logs.some(m => /downloads: 2 rows/.test(m)));
  assert.equal(mig.renameOwnSource(c).changed, 0, 'the second start changes nothing');
});
