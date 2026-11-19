// Taste kinds renamed in PR5 (lib/brand-migrate.js renameTasteKinds, scripts/taste-kinds-rollback.js): a reason stored
// under the old "more brand" kind moves to brand_rewrite at start, once; its undo still finds it; the rollback's dry run
// writes nothing and --apply turns it back, with a backup first.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const { db } = await import('../lib/db.js');
const taste = await import('../lib/taste.js');
const { renameTasteKinds, OLD_KINDS } = await import('../lib/brand-migrate.js');

const ENGINE = path.resolve(import.meta.dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-taste-kinds-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const [OLD] = Object.keys(OLD_KINDS);

test('old rewrite reasons become brand_rewrite, once', () => {
  db.prepare(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id, reason_at) VALUES (1, ?, 9, 'no', 'x', '', NULL, NULL)`).run(OLD);
  assert.equal(OLD_KINDS[OLD], 'brand_rewrite');
  assert.equal(renameTasteKinds(db), 1);
  assert.equal(renameTasteKinds(db), 0, 'the second run changes nothing');
  assert.deepEqual(db.prepare('SELECT kind FROM taste_reasons WHERE ref_id = 9').all().map(r => r.kind), ['brand_rewrite']);
  assert.match(taste.kindLabel('brand_rewrite'), /more brand/);
});

test('undo finds a migrated reason', () => {
  assert.equal(taste.withdraw('brand_rewrite', 9), true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM taste_reasons WHERE ref_id = 9').get().n, 0);
});

test('rollback: --dry-run writes nothing, --apply turns the kinds back after a backup', () => {
  const file = path.join(dir, 'copy.db');
  const c = new DatabaseSync(file);
  c.exec(`CREATE TABLE taste_reasons (id INTEGER PRIMARY KEY, brand_id INTEGER, kind TEXT, ref_id INTEGER)`);
  c.exec(`INSERT INTO taste_reasons (brand_id, kind, ref_id) VALUES (1, 'brand_rewrite', 1), (2, 'brand_rewrite', 2), (1, 'ad', 3)`);
  c.close();
  const kinds = () => { const d = new DatabaseSync(file); try { return d.prepare('SELECT kind FROM taste_reasons ORDER BY id').all().map(r => r.kind); } finally { d.close(); } };
  const script = path.join(ENGINE, 'scripts/taste-kinds-rollback.js');
  const dry = spawnSync(process.execPath, [script, '--db', file, '--dry-run'], { encoding: 'utf8' });
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /Would change 2 rows/);
  assert.deepEqual(kinds(), ['brand_rewrite', 'brand_rewrite', 'ad']);
  assert.ok(!fs.existsSync(path.join(dir, 'backups')), 'no backup on a dry run');
  const apply = spawnSync(process.execPath, [script, '--db', file, '--apply'], { encoding: 'utf8' });
  assert.equal(apply.status, 0, apply.stderr);
  assert.match(apply.stdout, /Changed 2 rows/);
  assert.deepEqual(kinds(), [OLD, OLD, 'ad']);
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).length, 1);
  const none = spawnSync(process.execPath, [script, '--db', file], { encoding: 'utf8' });
  assert.notEqual(none.status, 0, 'one of --dry-run or --apply is required');
});
