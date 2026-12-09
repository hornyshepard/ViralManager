// Ready for a public server (system/DEPLOY.md): own passwords with the shared one only for the move, the admin's own
// login for spending and for people, login limits per address and person behind a proxy, the cookie's flags,
// TikTok tokens encrypted at rest, the doctor, and the Linux paths of the carousels and of npm run up.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-server-'));
const KEY = crypto.randomBytes(32).toString('base64');
const SHARED = 'shared-password-for-tests';
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, APP_PASSWORD: SHARED, PUBLIC_BASE_URL: 'https://engine.example.test', ENGINE_SECRET_KEY: KEY, ENGINE_SHARED_PASSWORD: '',
  ENGINE_CHROME_NO_SANDBOX: '',
});
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { config } = await import('../lib/config.js');
const auth = await import('../lib/auth.js');
const secrets = await import('../lib/secrets.js');
const tiktok = await import('../lib/tiktok.js');
const carousel = await import('../lib/carousel.js');
const doctor = await import('../lib/doctor.js');

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

async function req(method, url, { cookie, form, ip } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (ip) headers['x-forwarded-for'] = ip;  // as Caddy sets it; the test client is on loopback, like Caddy
  let body;
  if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
  const res = await fetch(base + url, { method, headers, body, redirect: 'manual' });
  const setCookie = res.headers.get('set-cookie') || '';
  return { status: res.status, location: res.headers.get('location') || '', text: await res.text(), setCookie, cookie: setCookie.split(';')[0] || null };
}
const get = (url, cookie) => req('GET', url, { cookie });
const post = (url, cookie, form, ip) => req('POST', url, { cookie, form, ip });
const login = (uid, password, ip) => post('/login', null, { uid: String(uid), password }, ip);
const msg = r => decodeURIComponent((/[?&](?:ok|err)=([^&]*)/.exec(r.location) || [])[1] || '');
const loggedIn = async cookie => (await get('/light', cookie)).status === 200;

test('own passwords: scrypt with a salt each; the shared password only until a person has their own', async () => {
  const [h1, h2] = [await auth.hashPassword('correct horse battery'), await auth.hashPassword('correct horse battery')];
  assert.match(h1, /^scrypt:15:8:1:[\w-]{22}:[\w-]{86}$/);
  assert.notEqual(h1, h2, 'a salt of its own each time');
  assert.equal(await auth.verifyPassword('correct horse battery', h2), true);
  assert.equal(await auth.verifyPassword('correct horse batterY', h2), false);
  assert.equal(await auth.verifyPassword('anything', 'not-a-hash'), false);
  assert.match(auth.passwordProblem('short'), /at least 10/);

  // Alina has no password yet: the shared one lets her in, and she is asked to set her own.
  const shared = await login(2, SHARED);
  assert.equal(shared.status, 302);
  assert.equal(shared.location, '/account?next=%2Flight');
  assert.match(shared.setCookie, /HttpOnly/);
  assert.match(shared.setCookie, /SameSite=Lax/);
  assert.match(shared.setCookie, /Secure/, 'PUBLIC_BASE_URL is https');
  assert.ok(await loggedIn(shared.cookie));
  assert.match((await get('/account?next=%2F', shared.cookie)).text, /logged in with the team's shared password/);

  assert.match(msg(await post('/account', shared.cookie, { current: 'wrong', password: 'alina-own-password', again: 'alina-own-password' })), /current password is wrong/);
  assert.match(msg(await post('/account', shared.cookie, { current: SHARED, password: 'too short', again: 'too short' })), /at least 10/);
  assert.match(msg(await post('/account', shared.cookie, { current: SHARED, password: 'alina-own-password', again: 'alina-other-one' })), /differ/);
  const saved = await post('/account', shared.cookie, { current: SHARED, password: 'alina-own-password', again: 'alina-own-password', next: '/radar' });
  assert.equal(saved.location.split('?')[0], '/radar');
  assert.ok(await loggedIn(saved.cookie), 'this session goes on, now as her own');
  assert.equal(await loggedIn(shared.cookie), false, 'the old shared session ends');
  const row = one('SELECT password_hash, password_set_at FROM users WHERE id = 2');
  assert.match(row.password_hash, /^scrypt:/);
  assert.ok(!row.password_hash.includes('alina-own-password'));

  // From now on only her own password works for her.
  assert.match(msg(await login(2, SHARED)), /Wrong password/);
  const own = await login(2, 'alina-own-password');
  assert.equal(own.location, '/light', 'no page asked for: Start');
  assert.ok(await loggedIn(own.cookie));
  assert.ok(!(await get('/', own.cookie)).text.includes('scrypt:'), 'the hash never reaches a page');
});

test('a cookie from before own passwords counts as a shared login', async () => {
  const guest = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Guest', 'editor', ?)`, crypto.randomBytes(12).toString('hex')).lastInsertRowid);
  const legacy = uid => {
    const body = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 3600e3 })).toString('base64url');
    return `fm_session=${body}.${crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url')}`;
  };
  assert.ok(await loggedIn(legacy(guest)), 'no password of her own yet: the shared session stands');
  assert.equal(await loggedIn(legacy(2)), false, 'Alina has her own password now');
  // ENGINE_SHARED_PASSWORD=off ends every shared session and the shared login.
  config.sharedPassword = false;
  try {
    assert.equal(await loggedIn(legacy(guest)), false);
    assert.match(msg(await login(guest, SHARED)), /Wrong password/);
    assert.match((await get('/login?step=other')).text, /Password/);
  } finally { config.sharedPassword = true; }
  run('DELETE FROM users WHERE id = ?', guest);
});

test("spending and managing people need the admin's own login", async () => {
  const D = (await login(1, SHARED)).cookie;
  const A = (await login(2, 'alina-own-password')).cookie;
  const spend = await post('/productions/999/generate', D, { confirm: '1' });
  assert.equal(spend.status, 403);
  assert.match(spend.text, /own password/);
  assert.equal((await get('/admin/users', D)).status, 403);
  assert.equal((await get('/admin/users', A)).status, 403, 'Alina is not the admin');
  assert.equal((await post('/productions/999/generate', A, { confirm: '1' })).status, 403);
  assert.equal((await get('/admin/doctor', A)).status, 403);

  const mine = await post('/account', D, { current: SHARED, password: 'dumitru-own-password', again: 'dumitru-own-password' });
  const D2 = mine.cookie;
  assert.equal(await loggedIn(D), false);
  const spend2 = await post('/productions/999/generate', D2, { confirm: '1' });
  assert.equal(spend2.status, 302, 'past the login check: the production itself is missing');
  assert.notEqual(spend2.status, 403);

  const users = await get('/admin/users', D2);
  assert.equal(users.status, 200);
  assert.match(users.text, /Alina/);
  assert.ok(!users.text.includes('scrypt:'));
  assert.match(users.text, /set <code>ENGINE_SHARED_PASSWORD=off<\/code>/, 'everyone has their own now');
  assert.match(msg(await post('/admin/users/2/password', D2, { password: 'short' })), /at least 10/);
  assert.match(msg(await post('/admin/users/2/password', D2, { password: 'alina-reset-password' })), /Alina has a new password/);
  assert.equal(await loggedIn(A), false, 'a reset logs her out everywhere');
  assert.ok(await loggedIn((await login(2, 'alina-reset-password')).cookie));
  assert.match(msg(await post('/admin/users/1/password', D2, { password: 'dumitru-second-password' })), /Dumitru has a new password/);
  assert.equal(await loggedIn(D2), false);
  assert.ok(await loggedIn((await login(1, 'dumitru-second-password')).cookie));
});

test("login limits: a few tries per address and person, then a short lockout; the proxy's client address counts", async () => {
  for (let i = 0; i < 5; i++) assert.match(msg(await login(2, 'nope', '203.0.113.7')), /Wrong password/);
  assert.match(msg(await login(2, 'alina-reset-password', '203.0.113.7')), /Too many wrong passwords. Try again in 10 minutes/);
  assert.ok(await loggedIn((await login(1, 'dumitru-second-password', '203.0.113.7')).cookie), 'another person from the same address');
  assert.ok(await loggedIn((await login(2, 'alina-reset-password', '203.0.113.8')).cookie), 'the same person from another address');
  // Many people tried from one address: the whole address waits.
  for (let uid = 100; uid < 120; uid++) await login(uid, 'nope', '203.0.113.9');
  assert.match(msg(await login(1, 'dumitru-second-password', '203.0.113.9')), /Too many wrong passwords/);
});

test('the session cookie: Secure, HttpOnly and SameSite when PUBLIC_BASE_URL is https, also when it is cleared', async () => {
  const r = await login(1, 'dumitru-second-password', '198.51.100.1');
  for (const c of [r.setCookie, (await post('/logout', r.cookie)).setCookie]) {
    assert.match(c, /; HttpOnly/);
    assert.match(c, /; SameSite=Lax/);
    assert.match(c, /; Secure/);
  }
});

test('TikTok tokens: AES-256-GCM at rest, rows in clear sealed at start, and without the key the app keeps working', async () => {
  const s1 = secrets.seal('abc', 'f'), s2 = secrets.seal('abc', 'f');
  assert.match(s1, /^enc:v1:/);
  assert.notEqual(s1, s2, 'a new IV each time');
  assert.equal(secrets.open(s1, 'f'), 'abc');
  assert.equal(secrets.open('plain', 'f'), 'plain', 'a value in clear reads as it is');
  assert.throws(() => secrets.open(s1, 'g'), secrets.SecretError, 'bound to its field');
  assert.throws(() => secrets.open(s1.slice(0, -2) + (s1.endsWith('AA') ? 'BB' : 'AA'), 'f'), secrets.SecretError, 'a changed value fails');

  // A row written before the key was set.
  const far = Math.floor(Date.now() / 1000) + 86400;
  run(`DELETE FROM tiktok_accounts`);
  run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope) VALUES (1, 'real', 'oid', 'at-plain', 'rt-plain', ?, ?, 'video.list')`, far, far);
  assert.equal(tiktok.tokensInClear(), 1);
  assert.match(tiktok.sealStoredTokens(), /encrypted on 1 account row/);
  assert.equal(tiktok.sealStoredTokens(), null, 'nothing left to do');
  const stored = tiktok.account();
  assert.match(stored.access_token, /^enc:v2:/);
  assert.match(stored.refresh_token, /^enc:v2:/);
  assert.ok(!JSON.stringify(stored).includes('at-plain') && !JSON.stringify(stored).includes('rt-plain'));
  assert.equal(tiktok.tokensInClear(), 0);

  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, opts = {}) => {
    seen.push({ url: String(url), auth: opts.headers?.Authorization, body: String(opts.body || '') });
    const body = String(url).includes('/v2/oauth/token/')
      ? { access_token: 'at2', refresh_token: 'rt2', open_id: 'oid', expires_in: 86400, refresh_expires_in: 31536000, scope: 'video.list' }
      : { data: { videos: [] }, error: { code: 'ok' } };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    await tiktok.listVideos();
    assert.equal(seen.at(-1).auth, 'Bearer at-plain', 'opened only for the call');
    run('UPDATE tiktok_accounts SET expires_at = 0');
    await tiktok.listVideos();
    assert.match(seen.find(x => x.url.includes('/v2/oauth/token/')).body, /refresh_token=rt-plain/);
    assert.equal(seen.at(-1).auth, 'Bearer at2');
    const refreshed = tiktok.account();
    assert.match(refreshed.access_token, /^enc:v2:/);
    assert.equal(secrets.open(refreshed.refresh_token, 'tiktok.refresh_token', `${refreshed.brand_id}:${refreshed.open_id}`), 'rt2');

    // Without the key: a warning, tokens in clear for new rows, and a clear error for the sealed ones.
    delete process.env.ENGINE_SECRET_KEY;
    assert.equal(secrets.keyStatus(), 'missing');
    assert.match(tiktok.sealStoredTokens(), /WARNING: ENGINE_SECRET_KEY is not set/);
    await assert.rejects(tiktok.listVideos(), /ENGINE_SECRET_KEY is not set/);
    assert.equal(secrets.seal('x', 'f'), 'x');
    process.env.ENGINE_SECRET_KEY = 'too-short';
    assert.equal(secrets.keyStatus(), 'invalid');
    assert.throws(() => secrets.seal('x', 'f'), /32 bytes in base64/);
    assert.match(tiktok.sealStoredTokens(), /not 32 bytes/);
  } finally {
    globalThis.fetch = realFetch;
    process.env.ENGINE_SECRET_KEY = KEY;
    run(`DELETE FROM tiktok_accounts`);
  }
});

test('doctor: a missing ENGINE_SECRET_KEY is bad when posting is on, a warning otherwise', async () => {
  const grade = async () => Object.fromEntries((await doctor.report()).sections.flatMap(s => s.items).map(i => [i.name, i.state]));
  delete process.env.ENGINE_SECRET_KEY;
  try {
    delete process.env.POSTING_MODE;
    const off = await grade();
    assert.equal(off.ENGINE_SECRET_KEY, 'warn');
    assert.equal(off['TikTok tokens'], 'warn');
    process.env.POSTING_MODE = 'inbox';
    const on = await grade();
    assert.equal(on.ENGINE_SECRET_KEY, 'bad');
    assert.equal(on['TikTok tokens'], 'bad');
  } finally { process.env.ENGINE_SECRET_KEY = KEY; delete process.env.POSTING_MODE; }
});

test('doctor: tools and versions, env names never values, data folders, Hypit, Chrome; the same list on /admin/doctor', async () => {
  process.env.CLOUDFLARE_API_TOKEN = 'sentinel-cloudflare-value-7f3a';
  try {
    const r = await doctor.report();
    const titles = r.sections.map(s => s.title);
    for (const t of ['Machine', 'Tools', 'Video, transcripts and carousels', 'Hypit (paid videos)', 'Data', 'Logins and secrets', 'Environment (names only, never values)']) assert.ok(titles.includes(t), t);
    const items = Object.fromEntries(r.sections.flatMap(s => s.items).map(i => [i.name, i]));
    assert.equal(items.Node.state, 'ok');
    assert.match(items.ffmpeg.detail, /^\d+\.\d+/, 'a version, from ffmpeg -version');
    assert.equal(items['Data folder'].state, 'ok');
    assert.match(items['Data folder'].detail, /^writable/);
    assert.equal(items.CLOUDFLARE_API_TOKEN.detail, 'set');
    assert.equal(items.TIKTOK_CLIENT_KEY.state, 'warn');
    assert.match(items['TikTok tokens'].detail, /encrypted at rest/);
    assert.match(items['Login cookie'].detail, /Secure/);
    assert.ok(items['Paid videos'], 'Hypit readiness');
    assert.ok(items['Chrome for carousels'] && items['Whisper transcripts'] && items['HEIC pictures']);
    const out = JSON.stringify(r) + doctor.text(r);
    for (const secret of ['sentinel-cloudflare-value-7f3a', KEY, SHARED]) assert.ok(!out.includes(secret), 'no value is ever printed');
    assert.match(doctor.text(r), /missing, \d+ to look at\./);

    const D = (await login(1, 'dumitru-second-password', '198.51.100.2')).cookie;
    const pageText = (await get('/admin/doctor', D)).text;
    assert.match(pageText, /This machine/);
    assert.match(pageText, /CLOUDFLARE_API_TOKEN/);
    for (const secret of ['sentinel-cloudflare-value-7f3a', KEY, SHARED]) assert.ok(!pageText.includes(secret));
    assert.match((await get('/light', D)).text, /href="\/admin\/doctor"/, 'in the account menu');
  } finally { delete process.env.CLOUDFLARE_API_TOKEN; }

  // npm run doctor prints the same list and changes nothing.
  const out = await new Promise((resolve, reject) => execFile(process.execPath, ['scripts/doctor.js'], {
    cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, CLOUDFLARE_API_TOKEN: 'sentinel-cloudflare-value-7f3a' }, timeout: 60000,
  }, (err, stdout) => (err ? reject(err) : resolve(stdout))));
  assert.match(out, /^Vetto doctor/);
  assert.match(out, /CLOUDFLARE_API_TOKEN: set/);
  assert.ok(!out.includes('sentinel-cloudflare-value-7f3a') && !out.includes(KEY));
});

test('npm run password sets an own password from the terminal', async () => {
  const out = await new Promise((resolve, reject) => {
    const child = execFile(process.execPath, ['scripts/password.js', 'alina'], { cwd: path.resolve(import.meta.dirname, '..'), env: process.env, timeout: 30000 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)));
    child.stdin.end('alina-from-terminal\nalina-from-terminal\n');
  });
  assert.match(out, /Alina has a new password/);
  assert.ok(!out.includes('alina-from-terminal'));
  assert.ok(await loggedIn((await login(2, 'alina-from-terminal', '198.51.100.3')).cookie));
});

test('Linux: Chrome without its sandbox only as root or when asked; HEIC through heif-convert when sips is missing', () => {
  assert.equal(carousel.noSandbox(0), true, 'root');
  assert.equal(carousel.noSandbox(1000), false);
  process.env.ENGINE_CHROME_NO_SANDBOX = '1';
  try { assert.equal(carousel.noSandbox(1000), true); } finally { delete process.env.ENGINE_CHROME_NO_SANDBOX; }

  const fake = path.join(dir, 'chrome');
  fs.writeFileSync(fake, '#!/bin/sh\n');
  process.env.ENGINE_CHROME = fake;
  try { assert.equal(carousel.chromePath(), fake); } finally { delete process.env.ENGINE_CHROME; }

  assert.equal(carousel.heicTool(() => '/usr/bin/x'), 'sips', 'macOS first');
  assert.equal(carousel.heicTool(n => (n === 'heif-convert' ? '/usr/bin/heif-convert' : null)), 'heif-convert');
  assert.equal(carousel.heicTool(() => null), null);
  assert.match(carousel.HEIC_MISSING, /libheif-examples/);
});

test('npm run up on a server: no ngrok, no stay-awake, the app starts', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-up-'));
  const child = spawn(process.execPath, ['scripts/up.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, ENGINE_DATA_DIR: data, PORT: '0', ENGINE_TUNNEL: 'off', ENGINE_ALLOW_SLEEP: '1', PUBLIC_BASE_URL: 'https://engine.example.test' },
  });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  try {
    const t0 = Date.now();
    while (!/FeedMe Engine is running/.test(out)) {
      if (Date.now() - t0 > 20000) throw new Error(`the app did not start:\n${out}`);
      await new Promise(r => setTimeout(r, 50));
    }
    assert.match(out, /\[tunnel\] off/);
    assert.doesNotMatch(out, /\[power\]/);
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => child.once('exit', r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});
