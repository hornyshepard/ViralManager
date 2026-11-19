// Ready for a public server (system/DEPLOY.md): sign-in by email code only (PR4: no passwords, the old hashes never
// read), the owner for spending and a platform admin for the people pages, the cookie's flags, TikTok tokens encrypted
// at rest, the doctor, and the Linux paths of the carousels and of npm run up.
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
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, PUBLIC_BASE_URL: 'https://engine.example.test', ENGINE_SECRET_KEY: KEY,
  ENGINE_CHROME_NO_SANDBOX: '',
});
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const secrets = await import('../lib/secrets.js');
const tiktok = await import('../lib/tiktok.js');
const carousel = await import('../lib/carousel.js');
const doctor = await import('../lib/doctor.js');
const { addPeople, addAdmin, signIn, codeSignIn, PEOPLE } = await import('./people.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  addPeople();
  addAdmin();
});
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
const loggedIn = async cookie => (await get('/', cookie)).status === 200;

test('sign-in is an email code: no password opens a session, an old hash is never read or shown', async () => {
  run(`UPDATE users SET password_hash = 'scrypt:15:8:1:old-salt:old-hash', password_set_at = '2026-10-01 10:00:00' WHERE id = 2`);
  for (const password of ['anything', 'shared-password-for-tests']) {
    const r = await post('/login', null, { uid: '2', password });
    assert.equal(r.cookie && r.cookie.startsWith('fm_session=') ? r.cookie.split('=')[1] : '', '', 'no session cookie');
  }
  const { cookie, setCookies } = await codeSignIn(base, PEOPLE.editor.email);
  const c = setCookies.find(x => x.startsWith('fm_session='));
  assert.match(c, /; HttpOnly/);
  assert.match(c, /; SameSite=Lax/);
  assert.match(c, /; Secure/, 'PUBLIC_BASE_URL is https');
  assert.ok(await loggedIn(cookie));
  for (const u of ['/', '/account']) {
    const t = (await get(u, cookie)).text;
    assert.ok(!t.includes('scrypt:') && !t.includes('old-hash'), `${u}: the hash never reaches a page`);
    assert.doesNotMatch(t, /type="password"/);
  }
  assert.match((await get('/account', cookie)).text, /one-time code sent to editor@example\.com/);
  const out = (await post('/logout', cookie)).setCookie;
  assert.match(out, /; HttpOnly/);
  assert.match(out, /; SameSite=Lax/);
  assert.match(out, /; Secure/);
  assert.equal(one('SELECT password_hash FROM users WHERE id = 2').password_hash, 'scrypt:15:8:1:old-salt:old-hash', 'kept, unread');
});

test('spending is the owner\'s; the people pages are a platform admin\'s, with no password forms', async () => {
  const [O, E, P] = [await signIn(base, 'owner'), await signIn(base, 'editor', { fresh: true }), await signIn(base, 'admin')];
  const spend = await post('/productions/999/generate', O, { confirm: '1' });
  assert.equal(spend.status, 302, 'past the login check: the production itself is missing');
  assert.equal((await post('/productions/999/generate', E, { confirm: '1' })).status, 403, 'an editor does not spend');
  assert.equal((await get('/admin/users', O)).status, 403, 'an owner is not a platform admin');
  assert.equal((await get('/admin/doctor', E)).status, 403);

  const users = await get('/admin/users', P);
  assert.equal(users.status, 200);
  assert.match(users.text, /Editor Two/);
  assert.match(users.text, /editor@example\.com/);
  assert.ok(!users.text.includes('scrypt:'));
  assert.doesNotMatch(users.text, /type="password"|\/password"/);
  assert.equal((await post('/admin/users/2/password', P, { password: 'a-new-password-1' })).status, 404, 'the reset route is gone');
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
    for (const secret of ['sentinel-cloudflare-value-7f3a', KEY]) assert.ok(!out.includes(secret), 'no value is ever printed');
    assert.equal(items['Email sign-in'].state, 'warn', 'no EMAIL_API_KEY here');
    assert.ok(!items.APP_PASSWORD && !items['Shared password'], 'no password rows');
    assert.match(doctor.text(r), /missing, \d+ to look at\./);

    const D = await signIn(base, 'admin');
    const pageText = (await get('/admin/doctor', D)).text;
    assert.match(pageText, /This machine/);
    assert.match(pageText, /CLOUDFLARE_API_TOKEN/);
    for (const secret of ['sentinel-cloudflare-value-7f3a', KEY]) assert.ok(!pageText.includes(secret));
    assert.match((await get('/', D)).text, /href="\/admin\/doctor"/, 'in the account menu');
  } finally { delete process.env.CLOUDFLARE_API_TOKEN; }

  // npm run doctor prints the same list and changes nothing.
  const out = await new Promise((resolve, reject) => execFile(process.execPath, ['scripts/doctor.js'], {
    cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, CLOUDFLARE_API_TOKEN: 'sentinel-cloudflare-value-7f3a' }, timeout: 60000,
  }, (err, stdout) => (err ? reject(err) : resolve(stdout))));
  assert.match(out, /^Vetto doctor/);
  assert.match(out, /CLOUDFLARE_API_TOKEN: set/);
  assert.ok(!out.includes('sentinel-cloudflare-value-7f3a') && !out.includes(KEY));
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
