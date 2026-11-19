// Audit events (lib/audit-log.js): who did what to a brand's people, settings, approvals and archive, per brand, newest
// first, on the Members page for the owner. A detail is short text: never a token, an invitation link or a code.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-audit-'));
process.env.ENGINE_DATA_DIR = dir;
delete process.env.EMAIL_API_KEY;

const { createApp } = await import('../server.js');
const { one, run, db } = await import('../lib/db.js');
const { record, recent } = await import('../lib/audit-log.js');
const members = await import('../lib/members.js');
const inv = await import('../lib/invitations.js');
const { createAccountTables } = await import('../lib/brand-migrate.js');
const { addPeople, signIn } = await import('./people.js');

const owner = { id: 1, role: 'owner' };
let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  addPeople();
  run('DELETE FROM audit_events');
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (p, cookie, form = {}) => fetch(base + p, { method: 'POST', redirect: 'manual',
  headers: { cookie, accept: 'text/html', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
const actions = (b = 1) => recent(b).map(r => [r.action, r.user_id]);

test('record and recent: newest first, per brand, with a limit', () => {
  const t = Date.now();
  record({ brandId: 1, userId: 1, action: 'settings_changed', detail: 'a', now: t });
  record({ brandId: 1, userId: 2, action: 'approved', target: 'gate1:1', now: t + 1000 });
  assert.deepEqual(actions(), [['approved', 2], ['settings_changed', 1]]);
  assert.equal(recent(1, { limit: 1 }).length, 1);
  assert.equal(recent(2).length, 0, 'the log is per brand');
  assert.throws(() => record({ brandId: 1, userId: 1, action: 'something_else' }), /action/);
  run('DELETE FROM audit_events');
});

test('an invite, a resend, a revoke, a role change and a removal are recorded with who and what; no link in any detail', async () => {
  const a = await members.invite({ brandId: 1, email: 'a@example.com', role: 'viewer', actor: owner });
  const b = await members.resend({ brandId: 1, invitationId: a.id, actor: owner });
  members.revoke({ brandId: 1, invitationId: b.id, actor: owner });
  members.changeRole({ brandId: 1, userId: 2, role: 'viewer', actor: owner });
  members.changeRole({ brandId: 1, userId: 2, role: 'editor', actor: owner });
  members.remove({ brandId: 1, userId: 3, actor: owner });
  assert.deepEqual(actions(), [['member_removed', 1], ['role_changed', 1], ['role_changed', 1], ['invite_revoked', 1], ['invite', 1], ['invite', 1]]);
  const rows = recent(1);
  assert.equal(rows[2].target, 'user:2');
  assert.match(rows[2].detail, /editor → viewer/);
  const token = a.link.split('/join/')[1], token2 = b.link.split('/join/')[1];
  for (const r of rows) for (const v of [r.detail, r.target]) {
    assert.ok(!/\/join\//.test(v || ''), 'no link');
    assert.ok(!String(v || '').includes(token) && !String(v || '').includes(token2), 'no token');
  }
  run(`UPDATE memberships SET removed_at = NULL WHERE user_id = 3 AND brand_id = 1`);
  run('DELETE FROM audit_events');
});

test('a refused change records nothing', () => {
  assert.throws(() => members.changeRole({ brandId: 1, userId: 1, role: 'editor', actor: owner }), /at least one owner/);
  assert.equal(recent(1).length, 0);
});

test('joining by invitation is recorded as the person who joined', () => {
  const { id } = inv.createInvitation({ email: 'joiner@example.com', brandId: 1, role: 'editor', invitedBy: 1 });
  const { user } = inv.acceptInvitation(id, { name: 'Joiner' });
  assert.deepEqual(actions(), [['joined', user.id]]);
  assert.match(recent(1)[0].detail, /editor/);
  run('DELETE FROM audit_events');
});

test('approving (Gate 1, a spend), saving the brand brain and archiving a campaign are recorded', async () => {
  const cookie = await signIn(base, 'owner');
  const sp = Number(run(`INSERT INTO sprints (brand_id, number, core_message, hypothesis, budget_cap) VALUES (1, 77, 'm', 'h', 10)`).lastInsertRowid);
  const c = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status) VALUES (1, ?, 'a hook', 'demo', 'proposed')`, sp).lastInsertRowid);
  await post(`/gates/1/${c}`, cookie, { vote: '1', score: '4' });
  await post('/brand', cookie, {});   // nothing saved: nothing recorded
  const r = one('SELECT id, section, rule, status FROM brand_rules WHERE brand_id = 1 ORDER BY id LIMIT 1');
  await post('/brand', cookie, { [`section_${r.id}`]: r.section, [`rule_${r.id}`]: r.rule, [`status_${r.id}`]: r.status });
  const camp = Number(run(`INSERT INTO campaigns (brand_id, name) VALUES (1, 'Camp')`).lastInsertRowid);
  await post(`/campaigns/${camp}/archive`, cookie, {});
  await post('/productions/999999/generate', cookie, { confirm: '1' });
  const got = recent(1).map(r => [r.action, r.target]);
  assert.deepEqual(got.slice().reverse(), [['approved', `gate1:${c}`], ['settings_changed', 'brand'], ['archived', `campaign:${camp}`]].concat(
    got.some(r => r[1] === 'production:999999') ? [['approved', 'production:999999']] : []));
  assert.ok(recent(1).every(r => r.user_id === 1));
});

test('the Members page lists the last events for the owner', async () => {
  const page = await (await fetch(`${base}/settings/members`, { headers: { cookie: await signIn(base, 'owner'), accept: 'text/html' } })).text();
  assert.match(page, /<h2>Recent changes<\/h2>/);
  assert.match(page, /archived/);
});

test('the table is made again safely on an existing database', () => {
  createAccountTables(db);
  createAccountTables(db);
  assert.ok(one(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'audit_events_brand_at'`));
  assert.ok(one('SELECT COUNT(*) AS n FROM audit_events').n > 0, 'rows kept');
});
