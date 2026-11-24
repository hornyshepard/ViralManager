// Members (lib/members.js, routes/members.js at /settings/members): the owner invites, changes roles and removes people;
// a platform admin may give any role, an owner may give owner, editor and viewer, nobody else gives any. A brand always
// keeps one owner. With no email key (dev) the invitation link comes back once, on the answer to the invite, and is never
// logged. An invitation link opens only for the code sent to the invited email, whoever is signed in.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-members-'));
process.env.ENGINE_DATA_DIR = dir;
delete process.env.EMAIL_API_KEY;

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const members = await import('../lib/members.js');
const { inviteEmail } = await import('../lib/mail.js');
const inv = await import('../lib/invitations.js');
const { addPeople, addAdmin, signIn } = await import('./people.js');

const owner = { id: 1, role: 'owner' };
let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  addPeople();
  addAdmin();
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const go = (m, p, cookie, form) => fetch(base + p, { method: m, redirect: 'manual',
  headers: { cookie, accept: 'text/html', ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
  body: form ? new URLSearchParams(form).toString() : undefined });
// Every line written to the console while fn runs.
async function quiet(fn) {
  const lines = [], keep = {};
  for (const k of ['log', 'error', 'warn', 'info']) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(' ')); }
  try { return { value: await fn(), lines }; } finally { Object.assign(console, keep); }
}
const roleOf = (userId, brandId = 1) => one('SELECT role FROM memberships WHERE user_id = ? AND brand_id = ? AND removed_at IS NULL', userId, brandId)?.role || null;

test('canInvite: a platform admin gives any role, an owner gives owner, editor and viewer, nobody else gives one', () => {
  assert.ok(members.canInvite('admin', 'owner'));
  assert.ok(members.canInvite('owner', 'owner'));
  assert.ok(members.canInvite('owner', 'editor'));
  assert.ok(members.canInvite('owner', 'viewer'));
  assert.ok(!members.canInvite('editor', 'viewer'));
  assert.ok(!members.canInvite('viewer', 'viewer'));
  assert.ok(!members.canInvite('owner', 'admin'), 'not a role on a brand');
  assert.ok(!members.canInvite(null, 'viewer'));
});

test('the invitation email names the brand, who invited, the role and the 7 days, with the link', () => {
  const m = inviteEmail({ brandName: 'Brand X', inviterName: 'Owner One', role: 'editor', link: 'https://x.test/join/abc', days: 7 });
  assert.match(m.subject, /Brand X/);
  for (const part of [m.text, m.html]) {
    assert.match(part, /https:\/\/x\.test\/join\/abc/);
    assert.match(part, /7 days/);
    assert.match(part, /an editor/);
    assert.match(part, /Owner One/);
  }
});

test('owner invites with an email key: the email goes to the invited address, no link comes back', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  process.env.EMAIL_API_KEY = 'test-key-not-real';
  globalThis.fetch = async (url, opts) => { sent.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ id: 'm1' }), { status: 200 }); };
  try {
    const r = await members.invite({ brandId: 1, email: 'Mail@Example.com', role: 'editor', actor: owner });
    assert.equal(r.sent, true);
    assert.equal(r.link, null);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ['mail@example.com']);
    assert.match(sent[0].text, /\/join\/[A-Za-z0-9_-]{20,}/);
    assert.match(sent[0].text, /7 days/);
    assert.match(sent[0].subject, /FeedMe/);
  } finally { globalThis.fetch = realFetch; delete process.env.EMAIL_API_KEY; }
});

test('no email key: the link comes back once, the invitation is open, and nothing is logged', async () => {
  const { value: r, lines } = await quiet(() => members.invite({ brandId: 1, email: 'new@example.com', role: 'viewer', actor: owner }));
  assert.equal(r.sent, false);
  assert.match(r.link, /\/join\/[A-Za-z0-9_-]{20,}$/);
  assert.ok(inv.openInvitation(r.link.split('/join/')[1]), 'the link opens the invitation');
  assert.ok(!lines.some(l => l.includes(r.link) || l.includes(r.link.split('/join/')[1]) || l.includes('new@example.com')), lines.join('\n'));
  assert.deepEqual(members.openInvites(1).filter(i => i.email === 'new@example.com').map(i => i.role), ['viewer']);
});

test('the Members page: the link shows on the answer to the invite only, never in a URL, never in a log', async () => {
  const cookie = await signIn(base, 'owner');
  const { value: res, lines } = await quiet(async () => {
    const r = await go('POST', '/settings/members/invite', cookie, { email: 'page@example.com', role: 'editor' });
    return { status: r.status, location: r.headers.get('location'), text: await r.text() };
  });
  assert.equal(res.status, 200);
  assert.equal(res.location, null);
  const link = (/value="([^"]*\/join\/[^"]+)"/.exec(res.text) || [])[1];
  assert.ok(link, 'the link in a copy field');
  assert.match(res.text, /Email is not set up here/);
  assert.ok(!lines.some(l => l.includes(link.split('/join/')[1]) || l.includes('page@example.com')), lines.join('\n'));
  const again = await (await go('GET', '/settings/members', cookie)).text();
  assert.ok(!again.includes(link), 'shown once');
  assert.match(again, /page@example\.com/, 'listed with the open invitations');
  assert.match(again, /Owner One/);
  assert.match(again, /Editor Two/);
});

test('editors and viewers cannot open Members or invite; an owner can', async () => {
  for (const who of ['editor', 'viewer']) {
    const c = await signIn(base, who);
    assert.equal((await go('GET', '/settings/members', c)).status, 403, who);
    assert.equal((await go('POST', '/settings/members/invite', c, { email: 'x@example.com', role: 'viewer' })).status, 403, who);
  }
  assert.equal(one(`SELECT COUNT(*) AS n FROM invitations WHERE email = 'x@example.com'`).n, 0);
  assert.equal((await go('GET', '/settings/members', await signIn(base, 'owner'))).status, 200);
  assert.equal((await go('GET', '/settings/members', await signIn(base, 'admin'))).status, 200, 'a platform admin too');
});

test('the account menu: Members is the owner\'s', async () => {
  const has = async who => (await (await go('GET', '/help', await signIn(base, who))).text()).includes('href="/settings/members"');
  assert.equal(await has('owner'), true);
  assert.equal(await has('editor'), false);
});

test('a role not yours to give, and a person already on the brand, are refused', async () => {
  await assert.rejects(members.invite({ brandId: 1, email: 'y@example.com', role: 'viewer', actor: { id: 2, role: 'editor' } }), /That role is not yours to give\./);
  await assert.rejects(members.invite({ brandId: 1, email: 'editor@example.com', role: 'viewer', actor: owner }), /That person already works on this brand\./);
  assert.throws(() => members.changeRole({ brandId: 1, userId: 3, role: 'owner', actor: { id: 2, role: 'editor' } }), /That role is not yours to give\./);
  const r = await go('POST', '/settings/members/invite', await signIn(base, 'owner'), { email: 'editor@example.com', role: 'viewer' });
  assert.match(decodeURIComponent(r.headers.get('location') || ''), /err=That person already works on this brand\./);
});

test('the last owner cannot leave or be made an editor; with a second owner they can', () => {
  assert.throws(() => members.remove({ brandId: 1, userId: 1, actor: owner }), /A brand needs at least one owner\./);
  assert.throws(() => members.changeRole({ brandId: 1, userId: 1, role: 'editor', actor: owner }), /A brand needs at least one owner\./);
  assert.equal(roleOf(1), 'owner');
  members.changeRole({ brandId: 1, userId: 2, role: 'owner', actor: owner });   // an owner makes another owner
  members.changeRole({ brandId: 1, userId: 1, role: 'editor', actor: owner });
  assert.equal(roleOf(1), 'editor');
  assert.throws(() => members.remove({ brandId: 1, userId: 2, actor: { id: 2, role: 'owner' } }), /A brand needs at least one owner\./);
  members.changeRole({ brandId: 1, userId: 1, role: 'owner', actor: { id: 2, role: 'owner' } });
  members.changeRole({ brandId: 1, userId: 2, role: 'editor', actor: owner });
  assert.deepEqual([roleOf(1), roleOf(2)], ['owner', 'editor']);
});

test('the page refuses the last owner too, with the message', async () => {
  const cookie = await signIn(base, 'owner');
  const r = await go('POST', '/settings/members/1/role', cookie, { role: 'viewer' });
  assert.match(decodeURIComponent(r.headers.get('location') || ''), /err=A brand needs at least one owner\./);
  const x = await go('POST', '/settings/members/1/remove', cookie, {});
  assert.match(decodeURIComponent(x.headers.get('location') || ''), /err=A brand needs at least one owner\./);
  assert.equal(roleOf(1), 'owner');
});

test('remove and come back: a removed person loses the brand; an invitation brings them back', async () => {
  run(`INSERT INTO users (id, name, role, api_token, email, email_verified_at) VALUES (9, 'Nine', 'member', 'tok-nine', 'nine@example.com', CURRENT_TIMESTAMP)`);
  run(`INSERT INTO memberships (user_id, brand_id, role) VALUES (9, 1, 'viewer')`);
  members.remove({ brandId: 1, userId: 9, actor: owner });
  assert.equal(roleOf(9), null);
  assert.ok(!members.list(1).some(m => m.userId === 9));
  const r = await members.invite({ brandId: 1, email: 'nine@example.com', role: 'editor', actor: owner });
  assert.ok(r.link, 'a removed person can be invited again');
});

test('revoke and resend: the old link stops, a resend makes a new one', async () => {
  const a = await members.invite({ brandId: 1, email: 'rev@example.com', role: 'viewer', actor: owner });
  const id = a.id;
  const b = await members.resend({ brandId: 1, invitationId: id, actor: owner });
  assert.equal(inv.openInvitation(a.link.split('/join/')[1]), null, 'the old link is ended');
  assert.ok(inv.openInvitation(b.link.split('/join/')[1]), 'the new one works');
  members.revoke({ brandId: 1, invitationId: b.id, actor: owner });
  assert.equal(inv.openInvitation(b.link.split('/join/')[1]), null);
  assert.ok(!members.openInvites(1).some(i => i.email === 'rev@example.com'));
  assert.throws(() => members.revoke({ brandId: 1, invitationId: b.id, actor: { id: 2, role: 'editor' } }), /not yours/);
});

test('a used or expired invitation is no longer open, and its link says so', async () => {
  const used = inv.createInvitation({ email: 'used@example.com', brandId: 1, role: 'viewer', invitedBy: 1 });
  inv.acceptInvitation(used.id, { name: 'Used' });
  assert.equal(inv.openInvitation(used.token), null);
  const old = inv.createInvitation({ email: 'old@example.com', brandId: 1, role: 'viewer', invitedBy: 1 });
  assert.ok(inv.openInvitation(old.token));
  assert.equal(inv.openInvitation(old.token, { now: Date.now() + inv.INVITE_DAYS * 24 * 3600 * 1000 + 1000 }), null);
  for (const t of [used.token]) assert.match(await (await go('GET', `/join/${t}`, '')).text(), /This link does not work/);
});

test('accepting needs the code sent to the invited email: another person\'s session does not accept it', async () => {
  const { token } = inv.createInvitation({ email: 'invited@example.com', brandId: 1, role: 'editor', invitedBy: 1 });
  const cookie = await signIn(base, 'viewer');
  const page = await (await go('GET', `/join/${token}`, cookie)).text();
  assert.match(page, /invited@example\.com/);
  assert.match(page, /name="name"/, 'the invited email still has to be proven');
  const before = all('SELECT user_id, role FROM memberships WHERE brand_id = 1 ORDER BY user_id');
  const r = await go('POST', `/join/${token}`, cookie, { name: 'Somebody' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/login?step=code');
  assert.deepEqual(all('SELECT user_id, role FROM memberships WHERE brand_id = 1 ORDER BY user_id'), before, 'nobody joined yet');
  assert.equal(roleOf(3), 'viewer', 'the signed-in viewer is not made an editor');
  assert.ok(inv.openInvitation(token), 'still open until the code');
});
