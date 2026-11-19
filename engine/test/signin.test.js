// Stage S2 (PLAN-CONTURI-BRANDURI.md; decision of 3 Nov 2026): sign in with an email and a one-time code, sessions in a
// table, "Log out everywhere" and the Cloudflare Access bridge. PR4: no other way (no passwords, no shared password).
// The code: 6 digits, stored only as an HMAC, 10 minutes, 5 tries, one alive per email, a new one after 30 s,
// 3 per email per 15 minutes and 10 per address per hour, the same neutral answer for every email. Nothing is paid and
// nothing leaves the machine: the mail provider is a local stub, the Access keys are made here.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-signin-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ACCESS_AUD: 'aud-staging-test', ACCESS_TEAM_DOMAIN: 'https://team.example.test' });

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const { config, ROOT } = await import('../lib/config.js');
const auth = await import('../lib/auth.js');
const access = await import('../lib/access.js');

// a local stand-in for Resend: it keeps every email it is asked to send
const mails = [];
const stub = http.createServer((req, res) => {
  let b = '';
  req.on('data', c => (b += c));
  req.on('end', () => { mails.push({ auth: req.headers.authorization, ...JSON.parse(b) }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"id":"m1"}'); });
});

let server, base;
before(async () => {
  server = createApp().listen(0);
  stub.listen(0);
  await Promise.all([new Promise(r => server.once('listening', r)), new Promise(r => stub.once('listening', r))]);
  base = `http://127.0.0.1:${server.address().port}`;
  // nobody is made by code (PR4): the two people of these tests are made here
  run(`INSERT INTO users (id, name, role, api_token, email) VALUES (1, 'Dumitru', 'member', 'signin-t1', 'dumitru@example.test'), (2, 'Alina', 'member', 'signin-t2', 'alina@example.test')`);
  run(`UPDATE users SET onboarded_at = CURRENT_TIMESTAMP WHERE id IN (1, 2)`);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (1, 1, 'owner', 'signin-m1'), (2, 1, 'editor', 'signin-m2')`);
});
after(() => { server.close(); stub.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const withMail = async f => {
  Object.assign(process.env, { EMAIL_API_KEY: 're_test_only', EMAIL_API_URL: `http://127.0.0.1:${stub.address().port}/emails`, EMAIL_FROM: 'Vetto <login@mail.vetto.world>' });
  try { return await f(); } finally { for (const k of ['EMAIL_API_KEY', 'EMAIL_API_URL', 'EMAIL_FROM']) delete process.env[k]; }
};
// Moves the clock of the rate limits and of the codes.
const realNow = Date.now;
const shift = ms => { const t = realNow() + ms; Date.now = () => t; };
const unshift = () => { Date.now = realNow; };

// A small cookie jar per browser.
function browser(ip = `198.51.100.${Math.floor(Math.random() * 200) + 2}`) {
  const jar = new Map();
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const keep = res => {
    for (const c of res.headers.getSetCookie()) {
      const [kv, ...attrs] = c.split(';');
      const [k, ...v] = kv.split('=');
      if (attrs.some(a => /max-age=0/i.test(a.trim()))) jar.delete(k.trim()); else jar.set(k.trim(), v.join('='));
    }
    return res;
  };
  const go = async (method, url, { form, headers = {} } = {}) => {
    const h = { cookie: cookie(), 'x-forwarded-for': ip, accept: 'text/html', ...headers };
    let body;
    if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const res = keep(await fetch(base + url, { method, headers: h, body, redirect: 'manual' }));
    return { status: res.status, location: res.headers.get('location') || '', text: await res.text() };
  };
  return { jar, ip, get: (u, o) => go('GET', u, o), post: (u, form, o) => go('POST', u, { ...o, form }) };
}
const errOf = r => decodeURIComponent((/[?&]err=([^&]*)/.exec(r.location) || [])[1] || '');
const signedIn = async b => (await b.get('/hub')).status === 200;
const devCode = t => (/so the code is here: <b>(\d{6})<\/b>/.exec(t) || [])[1];

// Asks for a code and returns it (shown on the page: a copy on localhost without email).
async function askCode(b, email) {
  const r = await b.post('/login/code', { email });
  assert.equal(r.location, '/login?step=code');
  return devCode((await b.get('/login?step=code')).text);
}

test('the code: 6 digits, kept only as an HMAC with SESSION_SECRET, one alive per email', () => {
  for (let i = 0; i < 50; i++) assert.match(auth.newCode(), /^\d{6}$/);
  const h = auth.codeHash('Dumitru@Example.test', '123456');
  assert.equal(h, crypto.createHmac('sha256', config.sessionSecret).update('dumitru@example.test\n123456').digest('hex'));
  assert.notEqual(h, auth.codeHash('alina@example.test', '123456'), 'the email is part of the hash');
  const code = auth.issueCode('dumitru@example.test', { ip: '203.0.113.1' });
  const row = one(`SELECT * FROM login_codes WHERE email = 'dumitru@example.test' ORDER BY id DESC LIMIT 1`);
  assert.ok(!JSON.stringify(row).includes(code), 'never the code itself');
  assert.equal(row.purpose, 'login');
  assert.equal(row.expires_at - row.created_at, 10 * 60 * 1000);
  const second = auth.issueCode('dumitru@example.test');
  assert.equal(all(`SELECT id FROM login_codes WHERE email = 'dumitru@example.test' AND used_at IS NULL`).length, 1, 'a new code ends the old');
  if (second !== code) assert.ok(auth.checkCode('dumitru@example.test', code).error, 'the old code no longer works');
  assert.ok(auth.checkCode('dumitru@example.test', second).user, 'the new one does');
  assert.ok(auth.checkCode('dumitru@example.test', second).error, 'a code works once');
});

test('a code dies after 10 minutes', () => {
  const t0 = realNow();
  const code = auth.issueCode('alina@example.test', { now: t0 - 11 * 60 * 1000 });
  assert.equal(auth.checkCode('alina@example.test', code, { now: t0 }).error, auth.WRONG_CODE);
  const fresh = auth.issueCode('alina@example.test', { now: t0 - 9 * 60 * 1000 });
  assert.ok(auth.checkCode('alina@example.test', fresh, { now: t0 }).user, 'still inside the 10 minutes');
});

test('five wrong tries end the code: the sixth fails even with the right digits', () => {
  const code = auth.issueCode('alina@example.test');
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal(auth.checkCode('alina@example.test', wrong).error, auth.WRONG_CODE);
  assert.equal(auth.checkCode('alina@example.test', code).error, auth.WRONG_CODE);
  assert.equal(one(`SELECT attempts FROM login_codes WHERE email = 'alina@example.test' ORDER BY id DESC LIMIT 1`).attempts, 5);
});

test('sign in with a code: the email goes out through the provider, the session is a row, via code', async () => {
  const b = browser();
  await withMail(async () => {
    const r = await b.post('/login/code', { email: '  Alina@Example.TEST ', next: '/radar' });
    assert.equal(r.location, '/login?step=code');
  });
  const mail = mails.at(-1);
  assert.equal(mail.auth, 'Bearer re_test_only');
  assert.deepEqual(mail.to, ['alina@example.test']);
  assert.equal(mail.from, 'Vetto <login@mail.vetto.world>');
  const code = /Your Vetto code is (\d{6})/.exec(mail.text)[1];
  const page = (await b.get('/login?step=code')).text;
  assert.match(page, /If <b>alina@example.test<\/b> has access to Vetto, a 6-digit code is on its way/);
  assert.equal(devCode(page), undefined, 'with a mail key the code is never on the page');
  assert.equal((await b.post('/login/verify', { d: code.split('') })).location, '/radar');
  assert.ok(await signedIn(b));
  const s = one(`SELECT * FROM sessions WHERE user_id = 2 ORDER BY rowid DESC LIMIT 1`);
  assert.equal(s.via, 'code');
  assert.equal(s.brand_id, 1, 'the session keeps the brand it is working in (lib/brand-request.js)');
  assert.equal(s.expires_at - s.created_at, 14 * 24 * 3600 * 1000);
  assert.equal(s.ip, b.ip);
  const cookie = b.jar.get('fm_session');
  assert.ok(!Buffer.from(cookie.split('.')[0], 'base64url').toString().includes('"uid"'), 'the cookie holds the session id, not the user');
  const u = one('SELECT email_verified_at, last_login_at FROM users WHERE id = 2');
  assert.ok(u.email_verified_at && u.last_login_at);
  // a code login is the person's own: spending checks pass the login step
  assert.doesNotMatch((await b.post('/productions/999/generate', { confirm: '1' })).text, /own email code/);
});

// Everything the app writes to the console while f runs.
async function logged(f) {
  const lines = [];
  const keep = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  for (const k of Object.keys(keep)) console[k] = (...a) => { lines.push(a.map(String).join(' ')); };
  try { await f(); } finally { Object.assign(console, keep); }
  return lines;
}

test('without a mail key neither the code nor the email reaches the logs; the code shows on the page only on localhost', async () => {
  const b = browser();
  let code;
  const lines = await logged(async () => { code = await askCode(b, 'dumitru@example.test'); });
  assert.match(code, /^\d{6}$/, 'a copy on this machine (127.0.0.1, PUBLIC_BASE_URL localhost) shows it');
  assert.ok(lines.some(l => /no EMAIL_API_KEY/.test(l)), 'the log says no code was sent');
  assert.ok(!lines.some(l => l.includes(code) || l.includes('dumitru@example.test')), 'no code and no email in the log');
  // the same request to a public host: never shown
  const saved = config.baseUrl;
  config.baseUrl = 'https://staging.vetto.world';
  try {
    shift(31_000);
    const c = browser();
    const lines2 = await logged(() => c.post('/login/code', { email: 'dumitru@example.test' }, { headers: { 'x-forwarded-host': 'staging.vetto.world' } }));
    const page = (await c.get('/login?step=code')).text;
    assert.equal(devCode(page), undefined);
    assert.match(page, /Email sign-in is not set up here\. Use the Access sign-in\./);
    const live = one(`SELECT code_hash FROM login_codes WHERE email = 'dumitru@example.test' AND used_at IS NULL ORDER BY id DESC LIMIT 1`);
    assert.ok(!lines2.some(l => /\b\d{6}\b/.test(l) || l.includes('dumitru@example.test') || (live && l.includes(live.code_hash))));
  } finally { config.baseUrl = saved; unshift(); }
});

test('the answer is the same for every email; unknown and disabled people get no code and no email', async () => {
  const sent = mails.length;
  const before = one('SELECT COUNT(*) n FROM login_codes').n;
  const [known, unknown] = [browser(), browser()];
  await withMail(async () => {
    shift(62_000);
    try {
      const a = await known.post('/login/code', { email: 'alina@example.test' });
      const z = await unknown.post('/login/code', { email: 'nobody@example.test' });
      assert.equal(a.location, z.location);
      assert.equal(a.status, z.status);
    } finally { unshift(); }
  });
  const line = t => /<p class="si-line">([\s\S]*?)<\/p>/.exec(t)[1].replace(/<b>[^<]*<\/b>/, '<b>EMAIL</b>');
  assert.equal(line((await known.get('/login?step=code')).text), line((await unknown.get('/login?step=code')).text));
  assert.equal(mails.length, sent + 1, 'only the known email got one');
  assert.equal(one('SELECT COUNT(*) n FROM login_codes').n, before + 1);
  assert.equal(errOf(await unknown.post('/login/verify', { code: '123456' })), auth.WRONG_CODE, 'a code for an unknown email fails with the same words');

  // disabled: no code, the session ends
  const d = browser();
  shift(93_000);
  let code;
  try { code = await askCode(d, 'alina@example.test'); } finally { unshift(); }
  await d.post('/login/verify', { code });
  assert.ok(await signedIn(d));
  run(`UPDATE users SET disabled_at = CURRENT_TIMESTAMP WHERE id = 2`);
  try {
    assert.equal(await signedIn(d), false, 'a disabled person is out on the next click');
    assert.equal(auth.issueCode('alina@example.test'), null);
  } finally { run('UPDATE users SET disabled_at = NULL WHERE id = 2'); }
});

test('a new code only after 30 s; at most 3 per email in 15 minutes', async () => {
  const b = browser();
  const email = 'dumitru@example.test';
  shift(15 * 60 * 1000 + 1000);   // past every window opened above
  try {
    assert.equal((await b.post('/login/code', { email })).location, '/login?step=code');
    const page = (await b.get('/login?step=code')).text;
    assert.match(page, /data-wait="(2\d|30)" disabled/, 'the button waits about 30 s');
    assert.match(errOf(await b.post('/login/resend', {})), /A new code can be sent in \d+ s/);
  } finally { unshift(); }
  shift(15 * 60 * 1000 + 32_000);
  try { assert.equal(errOf(await b.post('/login/resend', {})), '', 'after 30 s it goes'); } finally { unshift(); }
  shift(15 * 60 * 1000 + 64_000);
  try { assert.equal(errOf(await b.post('/login/resend', {})), '', 'the third in 15 minutes'); } finally { unshift(); }
  shift(15 * 60 * 1000 + 96_000);
  try { assert.match(errOf(await b.post('/login/resend', {})), /Three codes in 15 minutes is the most/); } finally { unshift(); }
});

test('at most 10 codes an hour from one address, whatever the emails', async () => {
  const ip = '203.0.113.55';
  for (let i = 0; i < 10; i++) assert.equal(errOf(await browser(ip).post('/login/code', { email: `someone${i}@example.test` })), '');
  assert.match(errOf(await browser(ip).post('/login/code', { email: 'someone-else@example.test' })), /Too many codes from this network/);
  assert.equal(errOf(await browser('203.0.113.56').post('/login/code', { email: 'someone-new@example.test' })), '', 'another address is free');
  assert.match(errOf(await browser().post('/login/code', { email: 'not an email' })), /does not look like an email/);
});

test('log out ends this session; "Log out everywhere" ends every one, old cookies too', async () => {
  const [one1, two] = [browser(), browser()];
  shift(31 * 60 * 1000);
  try {
    await one1.post('/login/verify', { code: await askCode(one1, 'dumitru@example.test') });
  } finally { unshift(); }
  shift(32 * 60 * 1000);
  try {
    await two.post('/login/verify', { code: await askCode(two, 'dumitru@example.test') });
  } finally { unshift(); }
  const legacy = browser();
  const body = Buffer.from(JSON.stringify({ uid: 1, via: 'shared', sv: one('SELECT session_version FROM users WHERE id = 1').session_version, exp: realNow() + 3600e3 })).toString('base64url');
  legacy.jar.set('fm_session', `${body}.${crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url')}`);
  assert.ok(await signedIn(one1) && await signedIn(two), 'two browsers in');
  assert.equal(await signedIn(legacy), false, 'an old shared-password cookie is not accepted');
  assert.match((await one1.get('/hub')).text, /action="\/logout\/everywhere"/, 'in the account menu');

  const sid = auth.getSession({ headers: { cookie: `fm_session=${two.jar.get('fm_session')}` } }).sid;
  assert.equal((await two.post('/logout', {})).location, '/login?out=1');
  assert.ok(one('SELECT revoked_at FROM sessions WHERE id = ?', sid).revoked_at, 'the row is revoked');
  assert.equal(await signedIn(two), false);
  assert.ok(await signedIn(one1), 'the other browser stays in');

  assert.equal((await one1.post('/logout/everywhere', {})).location, '/login?out=all');
  assert.equal(await signedIn(one1), false);
  assert.equal(auth.liveSessions(1).length, 0);
  assert.match((await one1.get('/login?out=all')).text, /You signed out on every device/);
});

test('passwords are gone: POST /login opens nothing, and there is no other way on the page', async () => {
  const b = browser();
  const r = await b.post('/login', { uid: '1', password: 'an-old-password', next: '/radar' });
  assert.notEqual(r.location, '/radar');
  assert.equal(b.jar.get('fm_session'), undefined, 'no session cookie');
  assert.equal(await signedIn(b), false);
  const page = (await b.get('/login')).text;
  assert.doesNotMatch(page, /type="password"|step=other|Other ways/);
  assert.doesNotMatch((await b.get('/login?step=other')).text, /type="password"/);
});

test('an old password cookie, or a password or shared session row, signs out quietly; the rows stay', async () => {
  const mk = s => { const body = Buffer.from(JSON.stringify(s)).toString('base64url'); return `${body}.${crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url')}`; };
  const b = browser();
  b.jar.set('fm_session', mk({ uid: 1, via: 'own', sv: one('SELECT session_version FROM users WHERE id = 1').session_version, exp: realNow() + 3600e3 }));
  const r = await b.get('/hub');
  assert.equal(r.status, 302);
  assert.match(r.location, /^\/login/);
  const now = realNow();
  for (const via of ['password', 'shared']) {
    const sid = `test-${via}-row`;
    run(`INSERT INTO sessions (id, user_id, via, created_at, last_seen_at, expires_at) VALUES (?, 1, ?, ?, ?, ?)`, sid, via, now, now, now + 3600e3);
    const c = browser();
    c.jar.set('fm_session', mk({ sid, exp: now + 3600e3 }));
    assert.equal(await signedIn(c), false, `a ${via} session no longer signs in`);
    assert.ok(one('SELECT id FROM sessions WHERE id = ?', sid), 'the row is kept (going back to the old code keeps it)');
  }
  assert.equal(typeof auth.verifyLogin, 'undefined');
  assert.equal(typeof auth.hashPassword, 'undefined');
});

test('/login never lists the people', async () => {
  const names = all('SELECT name FROM users').map(u => u.name);
  const b = browser();
  for (const u of ['/login', '/login?step=other', '/login?step=code', '/login?out=1']) {
    const t = (await b.get(u)).text;
    assert.ok(!/<select/.test(t), `${u}: no list to pick from`);
    for (const n of names) assert.ok(!t.includes(`>${n}<`) && !t.includes(`>${n} (`), `${u} does not show ${n}`);
  }
  const t = (await b.get('/login')).text;
  assert.match(t, /<span class="lockup">vetto<\/span>/);
  assert.match(t, /<canvas class="si-bg" aria-hidden="true">/, 'the clips behind the fluted glass');
  assert.match(t, /Email me a code/);
});

// ---------------------------------------------------------------- the Cloudflare Access bridge
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const KID = 'test-kid-1';
access.resetKeys({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256', use: 'sig' }] });
function jwt(claims, { key = privateKey, kid = KID, alg = 'RS256' } = {}) {
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg, kid, typ: 'JWT' });
  const body = enc({ iss: 'https://team.example.test', aud: ['aud-staging-test'], exp: Math.floor(realNow() / 1000) + 600, iat: Math.floor(realNow() / 1000), ...claims });
  return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}

test('Access JWT: a valid one gives its email; a bad signature, a wrong audience, an expired one or another key do not', async () => {
  const why = {};
  assert.equal(await access.verifyAccessJwt(jwt({ email: 'Alina@Example.test' })), 'alina@example.test');
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  assert.equal(await access.verifyAccessJwt(jwt({ email: 'alina@example.test' }, { key: other }), { why }), null);
  assert.equal(why.reason, 'bad signature');
  assert.equal(await access.verifyAccessJwt(jwt({ email: 'alina@example.test', aud: ['aud-production'] }), { why }), null);
  assert.equal(why.reason, 'wrong audience');
  assert.equal(await access.verifyAccessJwt(jwt({ email: 'alina@example.test', exp: Math.floor(realNow() / 1000) - 5 }), { why }), null);
  assert.equal(why.reason, 'expired');
  assert.equal(await access.verifyAccessJwt(jwt({ email: 'alina@example.test', iss: 'https://evil.example.test' }), { why }), null);
  assert.equal(why.reason, 'wrong issuer');
  assert.equal(await access.verifyAccessJwt(jwt({ email: 'alina@example.test' }, { alg: 'HS256' }), { why }), null);
  assert.equal(why.reason, 'wrong algorithm');
  assert.equal(await access.verifyAccessJwt('not.a-jwt', { why }), null);
  const aud = process.env.ACCESS_AUD;
  delete process.env.ACCESS_AUD;
  try { assert.equal(await access.verifyAccessJwt(jwt({ email: 'alina@example.test' }), { why }), null); assert.equal(why.reason, 'ACCESS_AUD is not set'); }
  finally { process.env.ACCESS_AUD = aud; }
});

test('the bridge: a valid Access header of a live user opens a session (via access); after Log out it waits for "Continue"', async () => {
  const b = browser();
  const h = { headers: { 'cf-access-jwt-assertion': jwt({ email: 'alina@example.test' }) } };
  assert.equal((await b.get('/hub', h)).status, 200, 'one login: the Access code');
  assert.equal(one('SELECT via FROM sessions WHERE user_id = 2 ORDER BY rowid DESC LIMIT 1').via, 'access');
  assert.ok(b.jar.get('fm_session'));
  assert.equal((await b.get('/hub')).status, 200, 'the session goes on without the header');

  await b.post('/logout', {}, h);
  assert.equal((await b.get('/hub', h)).status, 302, 'after Log out the header alone does not sign in again');
  const page = (await b.get('/login', h)).text;
  assert.match(page, /Continue as alina@example.test/);
  assert.match((await b.get('/login')).text, /Email me a code/);
  assert.ok(!(await b.get('/login')).text.includes('Continue as'), 'without the header, no one is named');
  await b.post('/login/access', { next: '/radar' }, h);
  assert.equal((await b.get('/hub')).status, 200);

  for (const [token, what] of [[jwt({ email: 'nobody@example.test' }), 'an email that is no user'], [jwt({ email: 'alina@example.test', aud: 'x' }), 'a wrong audience'],
    [jwt({ email: 'alina@example.test', exp: 1 }), 'an expired token']]) {
    assert.equal((await browser().get('/hub', { headers: { 'cf-access-jwt-assertion': token } })).status, 302, what);
  }
  run(`UPDATE users SET disabled_at = CURRENT_TIMESTAMP WHERE id = 2`);
  try { assert.equal((await browser().get('/hub', h)).status, 302, 'a disabled person'); }
  finally { run('UPDATE users SET disabled_at = NULL WHERE id = 2'); }
});

test('the scheduler clears codes and ended sessions older than 7 days', () => {
  const old = realNow() - 8 * 24 * 3600 * 1000;
  run(`INSERT INTO login_codes (email, code_hash, created_at, expires_at) VALUES ('old@example.test', 'x', ?, ?)`, old, old + 600000);
  run(`INSERT INTO sessions (id, user_id, via, created_at, last_seen_at, expires_at, revoked_at) VALUES ('old-session', 1, 'code', ?, ?, ?, ?)`, old, old, old + 1000, old + 10);
  const r = auth.pruneAuth();
  assert.ok(r.codes >= 1 && r.sessions >= 1);
  assert.equal(one(`SELECT id FROM login_codes WHERE email = 'old@example.test'`), undefined);
  assert.equal(one(`SELECT id FROM sessions WHERE id = 'old-session'`), undefined);
});

test('scripts/link-emails.js: a dry run writes nothing; bad rows stop --apply', async () => {
  const run2 = (...a) => new Promise(r => execFile(process.execPath, [path.join(ROOT, 'scripts', 'link-emails.js'), ...a], { env: process.env }, (e, out, err) => r({ code: e?.code || 0, out: out + err })));
  const file = path.join(dir, 'emails.csv');
  fs.writeFileSync(file, 'name,email,platform_admin\nDumitru,dumitru.new@example.test,1\n');
  const dry = await run2('--dry-run', file);
  assert.equal(dry.code, 0, dry.out);
  assert.match(dry.out, /Dumitru +dumitru@example.test → dumitru.new@example.test +\(platform admin\)/);
  assert.equal(one('SELECT email FROM users WHERE id = 1').email, 'dumitru@example.test', 'nothing written');
  fs.writeFileSync(file, JSON.stringify({ Dumitru: 'not-an-email', Ghost: 'ghost@example.test' }));
  const bad = await run2('--apply', file);
  assert.equal(bad.code, 2);
  assert.match(bad.out, /"Ghost" is not a user here/);
  assert.match(bad.out, /"not-an-email" is not an email/);
  fs.writeFileSync(file, JSON.stringify([{ name: 'Dumitru', email: 'Dumitru.New@Example.test', platform_admin: true }]));
  const ok = await run2('--apply', file);
  assert.equal(ok.code, 0, ok.out);
  assert.deepEqual({ ...one('SELECT email, platform_admin FROM users WHERE id = 1') }, { email: 'dumitru.new@example.test', platform_admin: 1 });
  assert.equal((await run2('--dry-run')).code, 1, 'no file: usage');
});
