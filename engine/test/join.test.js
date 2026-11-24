// Stage S6, the joining half (PLAN-CONTURI-BRANDURI.md): /join/<token> from an invitation, a join code to that email
// only, then the account, the brand membership and a session. Only the token's SHA-256 is stored; a link works once and
// 7 days; a dead link of any kind gets the same page; a join code never signs in, and a login code never joins.
// Nothing leaves the machine: no mail provider is set, so the code is shown on the page of this local copy.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-join-'));
process.env.ENGINE_DATA_DIR = dir;

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
(await import('./people.js')).formerSeed();   // the two people the code seeded before PR4
const inv = await import('../lib/invitations.js');
const auth = await import('../lib/auth.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run(`UPDATE users SET email = 'dumitru@example.test' WHERE id = 1`);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function browser(ip = `198.51.100.${Math.floor(Math.random() * 200) + 2}`) {
  const jar = new Map();
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const go = async (method, url, form) => {
    const h = { cookie: cookie(), 'x-forwarded-for': ip, accept: 'text/html' };
    let body;
    if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [kv, ...attrs] = c.split(';');
      const [k, ...v] = kv.split('=');
      if (attrs.some(a => /max-age=0/i.test(a.trim()))) jar.delete(k.trim()); else jar.set(k.trim(), v.join('='));
    }
    return { status: res.status, location: res.headers.get('location') || '', text: await res.text() };
  };
  return { get: u => go('GET', u), post: (u, f) => go('POST', u, f) };
}
const devCode = t => (/so the code is here: <b>(\d{6})<\/b>/.exec(t) || [])[1];
const invite = (email, role = 'editor') => inv.createInvitation({ email, brandId: 1, role, invitedBy: 1 });

test('the link names the brand, who invited and the email; only the token\'s hash is stored', async () => {
  const { id, token } = invite('newcomer@example.test');
  const row = one('SELECT * FROM invitations WHERE id = ?', id);
  assert.notEqual(row.token_hash, token);
  assert.ok(!JSON.stringify(row).includes(token), 'the token itself is nowhere in the row');
  const t = (await browser().get(`/join/${token}`)).text;
  assert.match(t, /<h1>Join FeedMe<\/h1>/);
  assert.match(t, /Dumitru invited <b>newcomer@example\.test<\/b>/);
  assert.match(t, /name="name"/, 'a newcomer types a name');
  assert.match(t, /data-si="join"/);
});

test('a newcomer joins: name, join code, then an account, the brand and a session', async () => {
  const { id, token } = invite('maria@example.test', 'viewer');
  const b = browser();
  const empty = await b.post(`/join/${token}`, { name: '  ' });
  assert.match(decodeURIComponent(empty.location), /Type your name/);
  const sent = await b.post(`/join/${token}`, { name: 'Maria' });
  assert.equal(sent.location, '/login?step=code');
  const page = (await b.get('/login?step=code')).text;
  assert.match(page, /Back to the invitation/);
  const code = devCode(page);
  assert.ok(code, 'the code shows on this local copy');
  assert.equal(one('SELECT purpose FROM login_codes ORDER BY id DESC LIMIT 1').purpose, `join:${id}`);
  const done = await b.post('/login/verify', { code });
  assert.equal(done.location, '/b/feedme/hub');
  const user = one('SELECT * FROM users WHERE email = ?', 'maria@example.test');
  assert.equal(user.name, 'Maria');
  assert.ok(user.email_verified_at);
  assert.equal(one('SELECT role FROM memberships WHERE user_id = ? AND brand_id = 1', user.id).role, 'viewer');
  assert.ok(one('SELECT accepted_at FROM invitations WHERE id = ?', id).accepted_at);
  assert.ok(one('SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL', user.id), 'signed in');
  // the link works once
  assert.match((await browser().get(`/join/${token}`)).text, /This link does not work/);
});

test('a dead link, a replaced one and an unknown one all get the same page', async () => {
  const old = invite('twice@example.test');
  invite('twice@example.test');   // a new invitation ends the open one
  const late = invite('late@example.test');
  run('UPDATE invitations SET expires_at = ? WHERE id = ?', '2000-01-01 00:00:00', late.id);
  for (const t of [old.token, late.token, 'not-a-token']) {
    const r = await browser().get(`/join/${t}`);
    assert.equal(r.status, 200);
    assert.match(r.text, /This link does not work/);
    assert.doesNotMatch(r.text, /twice@|late@/, 'a dead link shows no email');
  }
  const r = await browser().post(`/join/${old.token}`, { name: 'X' });
  assert.equal(r.location, `/join/${old.token}`, 'a dead link sends no code');
});

test('a person who already has an account joins another brand with a code, no name asked', async () => {
  run(`INSERT INTO brands (id, slug, name, timezone) VALUES (2, 'second', 'Second', 'Europe/Amsterdam')`);
  const { token } = inv.createInvitation({ email: 'dumitru@example.test', brandId: 2, role: 'editor', invitedBy: 1 });
  const b = browser();
  const t = (await b.get(`/join/${token}`)).text;
  assert.doesNotMatch(t, /name="name"/);
  assert.match(t, /Join Second/);
  await b.post(`/join/${token}`, {});
  const code = devCode((await b.get('/login?step=code')).text);
  const done = await b.post('/login/verify', { code });
  assert.equal(done.location, '/b/second/hub');
  assert.equal(one(`SELECT COUNT(*) AS n FROM users WHERE email = 'dumitru@example.test'`).n, 1, 'no second account');
  assert.equal(one('SELECT role FROM memberships WHERE user_id = 1 AND brand_id = 2').role, 'editor');
});

test('a join code never signs in, and a login code never joins', async () => {
  const { id } = invite('mixed@example.test');
  const joinCode = auth.issueJoinCode('mixed@example.test', id);
  assert.equal(auth.checkCode('mixed@example.test', joinCode).error, auth.WRONG_CODE);
  const loginCode = auth.issueCode('dumitru@example.test');
  assert.equal(auth.checkJoinCode('dumitru@example.test', loginCode, id), false);
  assert.ok(auth.checkCode('dumitru@example.test', loginCode).user, 'the login code still signs in');
});

test('a wrong join code makes nothing; the fifth wrong one ends it', async () => {
  const { id, token } = invite('careful@example.test');
  const b = browser();
  await b.post(`/join/${token}`, { name: 'Careful' });
  const code = devCode((await b.get('/login?step=code')).text);
  const wrong = String((Number(code) + 1) % 1e6).padStart(6, '0');
  for (let i = 0; i < 5; i++) await b.post('/login/verify', { code: wrong });
  assert.equal(one('SELECT id FROM users WHERE email = ?', 'careful@example.test'), undefined);
  const late = await b.post('/login/verify', { code });
  assert.match(decodeURIComponent(late.location), /That code does not work/);
  assert.equal(one('SELECT accepted_at FROM invitations WHERE id = ?', id).accepted_at, null);
});
