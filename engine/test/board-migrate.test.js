// A batch board made before 27 Oct 2026, when a unit's "format" (Meme, UGC, Offer…) was what is now its tactic: the
// values move to the new name, the team's own tactics come along, and each unit gets the start of a new one: its
// tactic's type (none for a tactic of the team's own) and a short video.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-board-migrate-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });
const { db, all } = await import('../lib/db.js');
db.exec(`
CREATE TABLE board_units (batch_id INTEGER NOT NULL, n INTEGER NOT NULL, format TEXT NOT NULL DEFAULT '', ref_link TEXT NOT NULL DEFAULT '',
  ref_file TEXT, script TEXT NOT NULL DEFAULT '', final_link TEXT NOT NULL DEFAULT '', final_file TEXT, owner_id INTEGER,
  status TEXT NOT NULL DEFAULT 'idea', posted_on TEXT, PRIMARY KEY (batch_id, n));
CREATE TABLE board_formats (id INTEGER PRIMARY KEY, level TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT, UNIQUE (level, name));
INSERT INTO board_units (batch_id, n, format, script) VALUES (1, 1, 'Green screen', 'Line one'), (1, 2, 'Utility', '');
INSERT INTO board_formats (level, name) VALUES ('TOFU', 'Green screen');
`);
const board = await import('../lib/board.js');
// as server.js does once every module has made its tables: the old tables made above get their brand (FeedMe's)
(await import('../lib/brand-migrate.js')).migrateBrands(db, { backupDir: path.join(dir, 'backups'), quiet: true });
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('the old format is the tactic; the team’s own tactics stay; each unit starts like a new one', () => {
  assert.deepEqual(all('SELECT tactic, type, format, script FROM board_units ORDER BY n').map(r => ({ ...r })), [
    { tactic: 'Green screen', type: '', format: 'short_video', script: 'Line one' }, { tactic: 'Utility', type: 'educational', format: 'short_video', script: '' }]);
  assert.ok(board.tactics().TOFU.includes('Green screen'));
  assert.equal(board.addedLevel('Green screen'), 'TOFU');
  assert.deepEqual(all("SELECT name FROM sqlite_master WHERE name = 'board_formats'"), [], 'the old list has its new name');
});

test('the new fields come in empty, added beside the old ones: nothing is dropped', () => {
  const cols = t => all(`PRAGMA table_info(${t})`).map(c => c.name);
  for (const c of ['on_camera', 'prep', 'post_at', 'caption', 'removed_at', 'tactic', 'script']) assert.ok(cols('board_units').includes(c), c);
  for (const c of ['film_on', 'film_at', 'film_place', 'film_by']) assert.ok(cols('board_batches').includes(c), c);
  assert.deepEqual(all('SELECT on_camera, prep, caption, post_at, removed_at FROM board_units ORDER BY n').map(r => ({ ...r })),
    [{ on_camera: '', prep: '', caption: '', post_at: null, removed_at: null }, { on_camera: '', prep: '', caption: '', post_at: null, removed_at: null }]);
});
