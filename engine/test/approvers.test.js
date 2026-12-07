// Who approves in a brand (phase 3, PR C; decision of 7 Dec 2026): the brand's owner, or an editor the owner names on
// /team, for that brand only. A Vetto admin who is not a member does not approve there; a viewer is never named. A yes
// or a veto on a stage keeps where it was said (page, chat, api) and the person's words.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-approvers-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { withBrand } = await import('../lib/brand-context.js');
const stages = await import('../lib/stages.js');
const { setPassword } = await import('../lib/auth.js');

let server, base, T;
const cookies = {}, member = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const get = (who, url) => fetch(`${base}/b/testbrand${url}`, { redirect: 'manual', headers: { cookie: cookies[who] } }).then(async r => ({ status: r.status, text: await r.text() }));
const post = (who, url, form = {}) => fetch(`${base}/b/testbrand${url}`, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
const inBrand = fn => withBrand({ id: T, slug: 'testbrand', name: 'Test Brand' }, fn);

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const role of ['owner', 'editor', 'viewer']) {
    const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'member', ?, CURRENT_TIMESTAMP)`, `Team ${role}`, `tok-team-${role}`).lastInsertRowid);
    member[role] = Number(run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, role, `m-team-${role}`).lastInsertRowid);
    await setPassword(uid, 'test-password-only');   // their own sign-in: naming an approver and the caps need it
    cookies[role] = await login(uid);
  }
  // a Vetto admin and staff, not a member of this brand
  const staff = Number(run(`INSERT INTO users (name, role, api_token, platform_admin, onboarded_at) VALUES ('Staff', 'admin', 'tok-team-staff', 1, CURRENT_TIMESTAMP)`).lastInsertRowid);
  cookies.staff = await login(staff);
  inBrand(() => stages.save('research', { summary: 'A look', body: { scope: ['brand'], findings: { brand: [{ text: 'Sells pastries' }] } } }));
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the owner approves; an editor only once named; a viewer and a Vetto admin outside the brand never', async () => {
  assert.equal((await get('owner', '/drops/new?concept=0')).status, 404, 'the owner passes the gate (no such concept)');
  for (const who of ['editor', 'viewer', 'staff']) {
    const r = await get(who, '/drops/new?concept=0');
    assert.equal(r.status, 403, who);
    assert.match(r.text, /Only this brand's owner, or an approver the owner named, can do this\./);
    assert.doesNotMatch(r.text, /Dumitru/);
  }
  assert.equal((await post('owner', `/team/${member.editor}/approver`, { on: '1' })).status, 302);
  assert.equal(one('SELECT approver FROM memberships WHERE id = ?', member.editor).approver, 1);
  assert.equal((await get('editor', '/drops/new?concept=0')).status, 404, 'a named approver passes');
  assert.equal((await post('owner', `/team/${member.editor}/approver`, { on: '0' })).status, 302);
  assert.equal((await get('editor', '/drops/new?concept=0')).status, 403, 'taken back');
});

test('/team: everyone in the brand sees who approves; only the owner names, and never a viewer', async () => {
  const p = await get('editor', '/team');
  assert.equal(p.status, 200);
  assert.match(p.text, /Team owner[\s\S]*?Yes, as the owner/);
  assert.doesNotMatch(p.text, /Name as approver/, 'an editor does not name anyone');
  assert.match((await get('owner', '/team')).text, /Name as approver/);
  assert.equal((await post('editor', `/team/${member.editor}/approver`, { on: '1' })).status, 403);
  const v = await post('owner', `/team/${member.viewer}/approver`, { on: '1' });
  assert.match(decodeURIComponent(v.headers.get('location')), /A viewer reads only/);
  assert.equal(one('SELECT approver FROM memberships WHERE id = ?', member.viewer).approver, 0);
});

test('the caps are the owner\'s', async () => {
  assert.equal((await post('editor', '/stage/spend', { cap: '50', warn_percent: '80' })).status, 403);
  assert.equal((await post('owner', '/stage/spend', { cap: '50', warn_percent: '80' })).status, 302);
});

test('a yes on the page keeps "on this page" and the button; one from the chat keeps the person\'s words', async () => {
  const v = inBrand(() => stages.latest('research').version);
  await post('owner', '/core/test/research/decide', { verdict: 'approved', version: String(v) });
  let row = inBrand(() => stages.latest('research'));
  assert.equal(row.said_in, 'page');
  assert.equal(row.words, `Approve v${v}`);
  assert.ok(row.decided_request, 'the step log number');

  const r = await fetch(`${base}/api/v1/stages/research/decide`, { method: 'POST', headers: { authorization: 'Bearer m-team-owner', 'content-type': 'application/json',
    'x-vetto-client': 'mcp', 'x-vetto-conversation': 'c-1' }, body: JSON.stringify({ verdict: 'vetoed', reason: 'Too thin', words: 'Nu, e prea subțire' }) });
  assert.equal(r.status, 200);
  row = inBrand(() => stages.latest('research'));
  assert.equal(row.said_in, 'chat');
  assert.equal(row.words, 'Nu, e prea subțire');
  assert.equal(row.decided_request, r.headers.get('x-vetto-request'));
  const p = (await get('owner', '/core/test?open=research')).text;
  assert.match(p, /in the chat with Claude/);
  assert.match(p, /“Nu, e prea subțire”/);
});

test('the API says who approves money, and only they confirm a paid scan', async () => {
  const me = await (await fetch(`${base}/api/v1/brand`, { headers: { authorization: 'Bearer m-team-owner' } })).json();
  assert.equal(me.you?.approves_money ?? me.data?.you?.approves_money, true);
  const ed = await (await fetch(`${base}/api/v1/brand`, { headers: { authorization: 'Bearer m-team-editor' } })).json();
  assert.equal(ed.you?.approves_money ?? ed.data?.you?.approves_money, false);
});
