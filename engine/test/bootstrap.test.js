// PR4: no person is made by code. A fresh database has nobody; the first platform admin comes in through Cloudflare
// Access, with an email listed in PLATFORM_ADMINS (a secret, read from the environment). An Access email that is not
// listed and not a user makes nobody: the sign-in page says an invitation is needed. scripts/bootstrap-admin.js does
// the same by hand on a database file (--dry-run writes nothing).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-bootstrap-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ACCESS_AUD: 'aud-bootstrap-test', ACCESS_TEAM_DOMAIN: 'https://team.example.test' });
delete process.env.PLATFORM_ADMINS;

const { createApp } = await import('../server.js');
const { one, db } = await import('../lib/db.js');
const { config, ROOT } = await import('../lib/config.js');
const { accessUser, bootstrapAdmin } = await import('../lib/auth.js');
const access = await import('../lib/access.js');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
access.resetKeys({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
function jwt(email) {
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const body = enc({ iss: 'https://team.example.test', aud: ['aud-bootstrap-test'], exp: now + 600, iat: now, email });
  return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}
const withAccess = email => ({ headers: { 'cf-access-jwt-assertion': jwt(email) } });

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); delete process.env.PLATFORM_ADMINS; fs.rmSync(dir, { recursive: true, force: true }); });

test('a fresh database has no people', () => assert.equal(one('SELECT COUNT(*) AS n FROM users').n, 0));

test('brand 1 still has its seed rulebook', () => assert.ok(one('SELECT COUNT(*) AS n FROM brand_rules WHERE brand_id = 1').n > 0));

test('PLATFORM_ADMINS is read from the environment, lower case, by commas', () => {
  process.env.PLATFORM_ADMINS = ' Boss@Example.com , ,second@example.com';
  assert.deepEqual(config.platformAdmins, ['boss@example.com', 'second@example.com']);
  delete process.env.PLATFORM_ADMINS;
  assert.deepEqual(config.platformAdmins, []);
});

test('an unlisted Access email makes nobody, and its page says an invitation is needed', async () => {
  assert.equal(await accessUser(withAccess('x@example.com')), null);
  const r = await fetch(`${base}/login`, withAccess('x@example.com'));
  assert.match(await r.text(), /You need an invitation to use Vetto\./);
  assert.equal(one('SELECT COUNT(*) AS n FROM users').n, 0);
});

test('a listed Access email becomes the platform admin, once', async () => {
  process.env.PLATFORM_ADMINS = 'Boss@Example.com';
  try {
    const u = await accessUser(withAccess('boss@example.com'));
    assert.equal(u.platform_admin, 1);
    assert.equal(u.name, 'boss');
    assert.ok(u.email_verified_at);
    await accessUser(withAccess('BOSS@example.com'));
    assert.equal(one("SELECT COUNT(*) AS n FROM users WHERE email = 'boss@example.com'").n, 1);
    assert.equal(bootstrapAdmin('boss@example.com'), null, 'a user already has it');
    assert.equal(bootstrapAdmin('other@example.com'), null, 'not listed');
    // through the app: the Access header alone signs the admin in, and the people page opens
    const page = await fetch(`${base}/admin/users`, withAccess('boss@example.com'));
    assert.equal(page.status, 200);
  } finally { delete process.env.PLATFORM_ADMINS; }
});

test('a disabled listed admin is not made again', async () => {
  process.env.PLATFORM_ADMINS = 'gone@example.com';
  try {
    db.prepare(`INSERT INTO users (name, role, api_token, email, platform_admin, disabled_at) VALUES ('Gone', 'member', 'tok-gone', 'gone@example.com', 1, CURRENT_TIMESTAMP)`).run();
    assert.equal(await accessUser(withAccess('gone@example.com')), null);
    assert.equal(one("SELECT COUNT(*) AS n FROM users WHERE email = 'gone@example.com'").n, 1);
  } finally { delete process.env.PLATFORM_ADMINS; }
});

test('bootstrap-admin: --dry-run writes nothing; --apply makes the admin once', () => {
  const file = path.join(dir, 'copy.db');
  db.exec(`VACUUM INTO '${file}'`);
  const count = () => { const c = new DatabaseSync(file); try { return c.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'new@example.com'").get().n; } finally { c.close(); } };
  const script = path.join(ROOT, 'scripts', 'bootstrap-admin.js');
  const out = execFileSync(process.execPath, [script, '--email', 'New@Example.com', '--db', file, '--dry-run'], { encoding: 'utf8' });
  assert.match(out, /Would make/);
  assert.equal(count(), 0);
  execFileSync(process.execPath, [script, '--email', 'new@example.com', '--db', file, '--apply'], { encoding: 'utf8' });
  assert.equal(count(), 1);
  const again = execFileSync(process.execPath, [script, '--email', 'new@example.com', '--db', file, '--apply'], { encoding: 'utf8' });
  assert.match(again, /already/);
  assert.equal(count(), 1);
  assert.throws(() => execFileSync(process.execPath, [script, '--email', 'new@example.com', '--apply'], { stdio: 'pipe' }), /--db/);
});
