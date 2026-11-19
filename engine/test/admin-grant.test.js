// PR4, staging lockout made two-way (owner's answer 3): with passwords gone, the admin pages follow users.platform_admin,
// not users.role. A one-shot step at start gives platform_admin = 1 to every user whose role is 'admin', so no admin of
// an existing database loses access; it remembers whom it gave it to, and scripts/platform-admin-rollback.js takes
// exactly that back. Passwords stay in the table, unread: nothing here touches password_hash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-admin-grant-'));
process.env.ENGINE_DATA_DIR = dir;
const { grantPlatformAdmins, ADMIN_GRANT_KEY } = await import('../lib/brand-migrate.js');
const rollback = await import('../scripts/platform-admin-rollback.js');

// A staging-like database: two old admins (one already staff), a member, a disabled admin, and their password hashes.
function staging(file) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, api_token TEXT NOT NULL UNIQUE,
    password_hash TEXT, platform_admin INTEGER NOT NULL DEFAULT 0, disabled_at TEXT);
    INSERT INTO users (id, name, role, api_token, password_hash, platform_admin, disabled_at) VALUES
      (1, 'Admin', 'admin', 't1', 'scrypt:h1', 0, NULL), (2, 'Member', 'member', 't2', 'scrypt:h2', 0, NULL),
      (3, 'Staff', 'admin', 't3', NULL, 1, NULL), (4, 'Gone', 'admin', 't4', 'scrypt:h4', 0, '2026-01-01');`);
  return db;
}
const flags = db => db.prepare('SELECT id, platform_admin AS p FROM users ORDER BY id').all().map(r => [r.id, r.p]);
const hashes = db => db.prepare('SELECT id, password_hash AS h FROM users ORDER BY id').all().map(r => [r.id, r.h]);

test('every admin by users.role becomes a platform admin, once; passwords stay as they are', () => {
  const db = staging(path.join(dir, 'a.db'));
  const before = hashes(db);
  assert.deepEqual(grantPlatformAdmins(db), [1, 4], 'the admins who were not staff yet, disabled ones too (they stay disabled)');
  assert.deepEqual(flags(db), [[1, 1], [2, 0], [3, 1], [4, 1]]);
  assert.deepEqual(JSON.parse(db.prepare('SELECT value FROM settings WHERE key = ?').get(ADMIN_GRANT_KEY).value).ids, [1, 4]);
  // one-shot: a later change by hand is not undone at the next start
  db.exec('UPDATE users SET platform_admin = 0 WHERE id = 1');
  assert.deepEqual(grantPlatformAdmins(db), []);
  assert.deepEqual(flags(db), [[1, 0], [2, 0], [3, 1], [4, 1]]);
  assert.deepEqual(hashes(db), before, 'password_hash is neither cleared nor changed');
  db.close();
});

test('a database without a users.role admin, or without the column yet, is left alone', () => {
  const db = new DatabaseSync(path.join(dir, 'b.db'));
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, api_token TEXT NOT NULL UNIQUE)`);
  assert.deepEqual(grantPlatformAdmins(db), [], 'no platform_admin column: nothing, and no marker');
  assert.equal(db.prepare(`SELECT name FROM sqlite_master WHERE name = 'settings'`).get(), undefined);
  db.close();
});

test('the rollback: a dry run changes nothing; --apply takes back exactly what the grant gave', () => {
  const file = path.join(dir, 'c.db');
  const db = staging(file);
  grantPlatformAdmins(db);
  db.close();
  const dry = rollback.run(file, { dryRun: true });
  assert.deepEqual(dry.ids, [1, 4]);
  const look = new DatabaseSync(file);
  assert.deepEqual(flags(look), [[1, 1], [2, 0], [3, 1], [4, 1]], 'the dry run wrote nothing');
  look.close();
  const done = rollback.run(file, { dryRun: false });
  assert.deepEqual(done.ids, [1, 4]);
  assert.ok(fs.existsSync(done.backup), 'a backup first');
  const after = new DatabaseSync(file);
  assert.deepEqual(flags(after), [[1, 0], [2, 0], [3, 1], [4, 0]], 'staff from before keeps it');
  assert.equal(after.prepare('SELECT value FROM settings WHERE key = ?').get(ADMIN_GRANT_KEY), undefined, 'the marker goes');
  assert.deepEqual(hashes(after), [[1, 'scrypt:h1'], [2, 'scrypt:h2'], [3, null], [4, 'scrypt:h4']]);
  after.close();
  assert.deepEqual(rollback.run(file, { dryRun: false }).ids, [], 'twice is harmless');
  assert.throws(() => rollback.args(['--db', file]), /--dry-run or --apply/);
  assert.throws(() => rollback.args(['--apply']), /--db/);
});
