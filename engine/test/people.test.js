// New people in Vetto (24 Nov 2026): a platform admin invites someone to their own new brand or to a brand with a role,
// or accepts a request made on the sign-in page; the invited person joins (with a code, or with the email Cloudflare
// Access already checked), lands in the onboarding, and names their brand, which then gets its own address.
// Nothing leaves the machine: no mail provider is set, so codes show on the page of this local copy.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-people-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ACCESS_AUD: 'aud-people-test', ACCESS_TEAM_DOMAIN: 'https://team.example.test' });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const inv = await import('../lib/invitations.js');
const access = await import('../lib/access.js');
const onb = await import('../lib/onboarding.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run(`UPDATE users SET email = 'dumitru@example.test', platform_admin = 1 WHERE id = 1`);
  run(`UPDATE users SET email = 'alina@example.test', platform_admin = 0 WHERE id = 2`);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function browser(ip = `198.51.100.${Math.floor(Math.random() * 200) + 2}`, extra = {}) {
  const jar = new Map();
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const go = async (method, url, form) => {
    const h = { cookie: cookie(), 'x-forwarded-for': ip, accept: 'text/html', ...extra };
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
const signedIn = new Map();
async function signIn(email) {
  if (signedIn.has(email)) return signedIn.get(email);
  const b = browser();
  await b.post('/login/code', { email });
  const code = devCode((await b.get('/login?step=code')).text);
  assert.ok(code, `a code for ${email}`);
  await b.post('/login/verify', { code });
  signedIn.set(email, b);
  return b;
}
const linkOn = t => (/value="(http[^"]+\/join\/[^"]+)"/.exec(t) || [])[1];

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
access.resetKeys({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
function jwt(email) {
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const now = Math.floor(Date.now() / 1000);
  const body = enc({ iss: 'https://team.example.test', aud: ['aud-people-test'], exp: now + 600, iat: now, email });
  return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}

test('only a platform admin opens People; the menu shows it to them', async () => {
  const alina = await signIn('alina@example.test');
  assert.equal((await alina.get('/admin/people')).status, 403);
  const d = await signIn('dumitru@example.test');
  const t = (await d.get('/b/feedme/admin/people')).text;
  assert.match(t, /<h1[^>]*>People<\/h1>/);
  assert.match(t, /Asked for access/);
  assert.match(t, /Their own new brand \(full onboarding\)/);
  assert.match(t, /href="\/admin\/people"[^>]*><span class="me-n">People</);
});

test('an invitation to their own brand: join, onboarding, then the brand gets its name and address', async () => {
  const d = await signIn('dumitru@example.test');
  const sent = await d.post('/b/feedme/admin/people/invite', { email: 'Ioana@Example.test', where: 'own' });
  assert.match(decodeURIComponent(sent.location), /Invitation made/);
  const page = (await d.get('/b/feedme/admin/people')).text;
  const link = linkOn(page);
  assert.ok(link, 'the link shows once');
  assert.match(page, /ioana@example\.test/);
  assert.equal(linkOn((await d.get('/b/feedme/admin/people')).text), undefined, 'and only once');
  const row = one('SELECT * FROM invitations WHERE email = ? ORDER BY id DESC', 'ioana@example.test');
  assert.equal(row.brand_id, null);
  assert.equal(row.role, null);

  const token = link.split('/join/')[1];
  const b = browser();
  const j = (await b.get(`/join/${token}`)).text;
  assert.match(j, /<h1>Join Vetto<\/h1>/);
  assert.match(j, /set up your own brand/);
  await b.post(`/join/${token}`, { name: 'Ioana' });
  const code = devCode((await b.get('/login?step=code')).text);
  const done = await b.post('/login/verify', { code });
  assert.match(done.location, /^\/b\/new-[0-9a-f]{8}\/light$/);
  const user = one('SELECT * FROM users WHERE email = ?', 'ioana@example.test');
  const m = one('SELECT m.role, b.slug, b.name, b.onboarded_at FROM memberships m JOIN brands b ON b.id = m.brand_id WHERE m.user_id = ?', user.id);
  assert.equal(m.role, 'owner');
  assert.equal(m.name, "Ioana's brand");
  assert.equal(m.onboarded_at, null);
  // the gate: the account first, then the brand
  assert.equal((await b.get(done.location)).location, '/onboarding/account');
  assert.equal(onb.brandState(user, {}).name, '', 'the working name is not offered as the brand\'s name');
  onb.saveAccount(user, { name: 'Ioana' }, {});
  assert.equal(onb.due(user, {}), 'brand');
  onb.saveBrand(user, { name: 'Café Ștefan' }, {});
  const after = one('SELECT b.slug, b.name FROM memberships m JOIN brands b ON b.id = m.brand_id WHERE m.user_id = ?', user.id);
  assert.equal(after.slug, 'cafe-stefan');
  assert.equal(after.name, 'Café Ștefan');
  assert.equal(onb.due(user, {}), null);
  // FeedMe's data is not theirs
  assert.equal((await b.get('/b/feedme/hub')).status, 404);
});

test('asking for access: kept, the same answer for anyone, accepted from People into FeedMe as a viewer', async () => {
  const b = browser();
  const ask = (await b.get('/login?step=ask')).text;
  assert.match(ask, /<h1>Ask for access<\/h1>/);
  assert.match((await b.get('/login')).text, /href="\/login\?step=ask">ask for access/);
  const bad = await b.post('/login/ask', { email: 'nope', name: 'X' });
  assert.match(decodeURIComponent(bad.location), /does not look like an email/);
  assert.equal((await b.post('/login/ask', { email: 'radu@example.test', name: 'Radu', note: 'A bakery in Iasi' })).location, '/login?step=ask&sent=1');
  assert.equal((await b.post('/login/ask', { email: 'alina@example.test', name: 'Alina' })).location, '/login?step=ask&sent=1', 'a known email gets the same answer');
  assert.equal(one('SELECT COUNT(*) AS n FROM access_requests WHERE email = ?', 'alina@example.test').n, 0, 'and nothing is kept');
  await b.post('/login/ask', { email: 'radu@example.test', name: 'Radu', note: 'A bakery in Iasi, again' });
  assert.equal(one('SELECT COUNT(*) AS n FROM access_requests WHERE email = ?', 'radu@example.test').n, 1, 'one open request per email');

  const d = await signIn('dumitru@example.test');
  const page = (await d.get('/b/feedme/admin/people')).text;
  assert.match(page, /Radu/);
  assert.match(page, /A bakery in Iasi, again/);
  const r = one('SELECT id FROM access_requests WHERE email = ?', 'radu@example.test');
  const ok = await d.post(`/b/feedme/admin/people/requests/${r.id}/accept`, { where: '1:viewer' });
  assert.match(decodeURIComponent(ok.location), /Radu is accepted/);
  const req = one('SELECT * FROM access_requests WHERE id = ?', r.id);
  assert.equal(req.decision, 'accepted');
  const i = one('SELECT * FROM invitations WHERE id = ?', req.invitation_id);
  assert.equal(i.brand_id, 1);
  assert.equal(i.role, 'viewer');
  assert.ok(linkOn((await d.get('/b/feedme/admin/people')).text));
  assert.match(decodeURIComponent((await d.post(`/b/feedme/admin/people/requests/${r.id}/accept`, { where: 'own' })).location), /already answered/);
});

test('declining sends nothing; cancelling an invitation kills its link', async () => {
  const b = browser();
  await b.post('/login/ask', { email: 'spam@example.test', name: 'Spam' });
  const d = await signIn('dumitru@example.test');
  const r = one('SELECT id FROM access_requests WHERE email = ?', 'spam@example.test');
  assert.match(decodeURIComponent((await d.post(`/b/feedme/admin/people/requests/${r.id}/decline`, {})).location), /declined/);
  assert.equal(one('SELECT decision FROM access_requests WHERE id = ?', r.id).decision, 'declined');
  assert.equal(one('SELECT COUNT(*) AS n FROM invitations WHERE email = ?', 'spam@example.test').n, 0);

  const { id, token } = inv.createInvitation({ email: 'gone@example.test', invitedBy: 1 });
  await d.post(`/b/feedme/admin/people/invitations/${id}/cancel`, {});
  assert.match((await browser().get(`/join/${token}`)).text, /This link does not work/);
});

test('behind Access, the invitation\'s own email joins without a code', async () => {
  const { token } = inv.createInvitation({ email: 'vlad@example.test', brandId: 1, role: 'editor', invitedBy: 1 });
  const b = browser(undefined, { 'cf-access-jwt-assertion': jwt('vlad@example.test') });
  const page = (await b.get(`/join/${token}`)).text;
  assert.match(page, /no code is needed/);
  const done = await b.post(`/join/${token}`, { name: 'Vlad' });
  assert.equal(done.location, '/b/feedme/light');
  const user = one('SELECT * FROM users WHERE email = ?', 'vlad@example.test');
  assert.equal(one('SELECT role FROM memberships WHERE user_id = ? AND brand_id = 1', user.id).role, 'editor');
  assert.equal(one('SELECT via FROM sessions WHERE user_id = ? ORDER BY created_at DESC', user.id).via, 'access');
  // another Access email still needs the code sent to the invited inbox
  const { token: t2 } = inv.createInvitation({ email: 'other@example.test', brandId: 1, role: 'viewer', invitedBy: 1 });
  const c = browser(undefined, { 'cf-access-jwt-assertion': jwt('someone-else@example.test') });
  assert.equal((await c.post(`/join/${t2}`, { name: 'Other' })).location, '/login?step=code');
});

test('closing a person\'s access signs them out; giving it back lets them in again', async () => {
  const d = await signIn('dumitru@example.test');
  const alina = await signIn('alina@example.test');
  const before = await alina.get('/b/feedme/hub');
  assert.ok(!before.location.startsWith('/login'), `signed in: ${before.status} ${before.location}`);
  await d.post('/b/feedme/admin/people/2/disable', {});
  assert.ok(one('SELECT disabled_at FROM users WHERE id = 2').disabled_at);
  assert.match((await alina.get('/b/feedme/hub')).location, /^\/login/);
  assert.match(decodeURIComponent((await d.post('/b/feedme/admin/people/1/disable', {})).location), /own access/);
  await d.post('/b/feedme/admin/people/2/enable', {});
  assert.equal(one('SELECT disabled_at FROM users WHERE id = 2').disabled_at, null);
});
