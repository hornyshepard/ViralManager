// PR1f on a database file, by hand (scripts/brands-migrate.js, scripts/brands-refuse-rollback.js): the rollback brings
// back the transitional trigger and DEFAULT 1, the migration takes them away again, each with a dry run first, a backup,
// and the same rows in every table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brands-refuse-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { createApp } = await import('../server.js');
const { db } = await import('../lib/db.js');
const { rowCounts } = await import('../lib/brand-migrate.js');
const migrate = await import('../scripts/brands-migrate.js');
const rollback = await import('../scripts/brands-refuse-rollback.js');

createApp();   // every module's tables, as on a running engine
db.exec(`INSERT INTO radar_items (brand_id, url) VALUES (1, 'https://www.tiktok.com/@a/video/1');
  INSERT INTO daily_downloads (brand_id, day, downloads) VALUES (1, '2026-11-01', 4);`);
const copy = path.join(dir, 'copy', 'engine.db');
fs.mkdirSync(path.dirname(copy));
db.exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`);
const open = () => new DatabaseSync(copy);
const insertWithout = conn => () => conn.prepare(`INSERT INTO radar_items (url) VALUES ('https://www.tiktok.com/@a/video/2')`).run();

test('the rollback: a dry run changes nothing; then a row without a brand is FeedMe\'s again, DEFAULT 1 is back, same rows', () => {
  const before = rowCounts(open());
  const dry = rollback.run(copy, { dryRun: true });
  assert.ok(dry.steps.includes('transitional trigger on radar_items') && dry.steps.includes('default brand on daily_downloads'), dry.steps.join(', '));
  assert.throws(insertWithout(open()), /a row needs its brand/, 'the dry run changed nothing');
  const r = rollback.run(copy, { dryRun: false });
  assert.ok(fs.existsSync(r.backup), 'a backup first');
  const conn = open();
  assert.deepEqual(rowCounts(conn), before);
  const id = Number(insertWithout(conn)().lastInsertRowid);
  assert.equal(conn.prepare('SELECT brand_id FROM radar_items WHERE id = ?').get(id).brand_id, 1);
  assert.equal(conn.prepare(`INSERT INTO daily_downloads (day, downloads) VALUES ('2026-11-02', 1)`).run().changes, 1);
  conn.prepare('DELETE FROM radar_items WHERE id = ?').run(id);
  conn.prepare(`DELETE FROM daily_downloads WHERE day = '2026-11-02'`).run();
  conn.close();
  assert.deepEqual(rollback.run(copy, { dryRun: true }).steps, [], 'run again: nothing to undo');
});

test('the migration again: a dry run lists the steps; then a row without a brand is refused everywhere, same rows', () => {
  const before = rowCounts(open());
  const dry = migrate.run(copy, { dryRun: true });
  assert.ok(dry.steps.includes('brand_id on radar_items') && dry.steps.includes('no default brand on daily_downloads'), dry.steps.join(', '));
  const r = migrate.run(copy, { dryRun: false, log: () => {} });
  assert.equal(r.ran, true);
  assert.ok(fs.existsSync(r.backup), 'a backup first');
  const conn = open();
  assert.deepEqual(rowCounts(conn), before);
  assert.throws(insertWithout(conn), /radar_items: a row needs its brand/);
  assert.throws(() => conn.prepare(`INSERT INTO daily_downloads (day, downloads) VALUES ('2026-11-03', 1)`).run(), /NOT NULL|a row needs its brand/);
  assert.equal(conn.prepare(`INSERT INTO generations (task, model) VALUES ('machine', 'm')`).run().changes, 1, 'the machine\'s own Claude calls');
  assert.deepEqual(conn.prepare('PRAGMA integrity_check').all().map(x => x.integrity_check), ['ok']);
  conn.close();
  assert.deepEqual(migrate.run(copy, { dryRun: true }).steps, [], 'run again: nothing to do');
});
