// The learning ledger (lib/ledger.js): an append-only, brand-scoped record of what people and Vetto decided.
// Task 1: the table, its triggers, and its place in the brand and space registries.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

await import('../server.js');
const { db } = await import('../lib/db.js');
const brand = await import('../lib/brand.js');
const spaces = await import('../lib/spaces.js');
const mig = await import('../lib/brand-migrate.js');

const insert = () => db.prepare(`INSERT INTO learning_events (brand_id, kind, action, subject_type, subject_id, actor_type) VALUES (1, 'decide', 'keep', 'idea', '7', 'person')`).run();

test('learning_events exists, is scoped, and is in core', () => {
  assert.ok(brand.SCOPED_TABLES.includes('learning_events'), 'the isolation test reads SCOPED_TABLES');
  assert.equal(brand.CLASS_OF.learning_events, 'B');
  assert.equal(spaces.TABLE_SPACE.learning_events, 'core');
  assert.equal(spaces.spaceOf('learning_events').home, 'core');
});

test('rows cannot be updated or deleted', () => {
  insert();
  assert.throws(() => db.prepare(`UPDATE learning_events SET action='x' WHERE brand_id = ?`).run(1), /append-only/);
  assert.throws(() => db.prepare('DELETE FROM learning_events WHERE brand_id = ?').run(1), /append-only/);
});

test('an insert with no brand is refused by the brand trigger, not NOT NULL', () => {
  assert.throws(() => db.exec('INSERT INTO learning_events DEFAULT VALUES /* every brand */'), /a row needs its brand/);
});

test('migrateBrands leaves the ledger alone', () => {
  assert.doesNotThrow(() => mig.migrateBrands(db, { backupDir: path.join(dir, 'backups'), log: () => {} }));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM learning_events').get().n, 1);
});
