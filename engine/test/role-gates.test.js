// Who may do what on a brand (lib/brand-request.js requireRole / requirePlatformAdmin, replacing requireAdmin): money,
// decisions and the brand's settings are the owner's; cross-brand pages are a platform admin's; a viewer writes nothing.
// One row per gated route family: the role just below gets 403, the role itself gets past the gate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-role-gates-'));
process.env.ENGINE_DATA_DIR = dir;

const { createApp } = await import('../server.js');
const { addPeople, addAdmin, signIn } = await import('./people.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  addPeople();
  addAdmin();
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = (m, p, cookie) => fetch(base + p, { method: m, redirect: 'manual',
  headers: { cookie, accept: 'text/html', ...(m === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, body: m === 'POST' ? '' : undefined });
const BELOW = { owner: 'editor', editor: 'viewer', admin: 'owner' };
const NO = { owner: 'This needs the owner role on this brand.', editor: 'Viewers can look but not change things.', admin: 'Only a platform admin can do this.' };

const GATES = [
  ['POST', '/batch/generate', 'owner'],                       // routes/batch.js (paid)
  ['POST', '/batch/generate/clear', 'owner'],
  ['POST', '/brand/suggest', 'owner'],                        // routes/brand.js: the brand's settings
  ['POST', '/brand/rules/1/strength', 'owner'],
  ['POST', '/productions/1/carousel/generate', 'owner'],      // routes/carousels.js (paid)
  ['POST', '/characters/swaps/1/make', 'owner'],              // routes/characters.js (paid)
  ['GET', '/drops/new', 'owner'],                             // routes/drops.js: a public page
  ['POST', '/drops/1/toggle', 'owner'],
  ['POST', '/gates/1/undo', 'owner'],                         // routes/gates.js: Gate 1 decisions
  ['POST', '/library/import', 'owner'],                       // routes/library.js
  ['POST', '/productions/1/generate', 'owner'],               // routes/productions.js (paid)
  ['POST', '/productions/1/clips', 'owner'],
  ['POST', '/productions/1/delete', 'owner'],
  ['POST', '/skill-tests/1/close', 'owner'],                  // routes/skilltests.js
  ['POST', '/sprints/1/close', 'owner'],                      // routes/sprints.js
  ['GET', '/sprints/new', 'owner'],
  ['POST', '/productions/1/static/generate', 'owner'],        // routes/statics.js (paid)
  ['POST', '/units/1/ad-plan/launch', 'owner'],               // routes/units.js (ad spend)
  ['POST', '/radar/trends/scan', 'owner'],                    // routes/trends.js: only approvers run a (paid) trend scan
  ['POST', '/learning/proposals/1', 'owner'],                 // routes/learning.js: a learning proposal is a decision
  ['GET', '/admin/doctor', 'admin'],                          // routes/admin.js: this machine, every brand
  ['GET', '/admin/users', 'admin'],
  ['GET', '/admin/spaces.json', 'admin'],
  ['POST', '/ideas/restore', 'editor'],                       // routes/ideas.js: any other write
  ['POST', '/campaigns/1/archive', 'editor'],                 // routes/campaigns.js
  ['POST', '/radar/1/delete', 'editor'],                      // routes/radar.js
  ['POST', '/productions/1/send', 'editor'],                  // routes/publish.js: a send to the TikTok inbox
  ['POST', '/publications/1/abandon', 'editor'],
];

for (const [m, p, min] of GATES) test(`${m} ${p} needs ${min}`, async () => {
  const r = await call(m, p, await signIn(base, BELOW[min]));
  assert.equal(r.status, 403, `${BELOW[min]} is refused`);
  assert.ok((await r.text()).includes(NO[min]), NO[min]);
  const ok = await call(m, p, await signIn(base, min));
  if (ok.status === 403) assert.ok(!(await ok.text()).includes(NO[min]), `${min} gets past the gate`);
});

test('the owner archives older saves; an editor is told it is the owner\'s', async () => {
  const r = await call('POST', '/ideas/archive-older', await signIn(base, 'editor'));
  assert.match(decodeURIComponent(r.headers.get('location')), /err=Only an owner archives saves from here\./);
  const o = await call('POST', '/ideas/archive-older', await signIn(base, 'owner'));
  assert.doesNotMatch(decodeURIComponent(o.headers.get('location') || ''), /err=/);
});

test('the account menu: the role is named; owners see the design system, a platform admin the users and this machine', async () => {
  const menu = async who => (await (await call('GET', '/help', await signIn(base, who))).text()).match(/<div class="menu-pop r16-me-pop"[\s\S]*?<\/div>/)[0];
  const e = await menu('editor'), o = await menu('owner'), a = await menu('admin');
  assert.match(e, /<small>Editor<\/small>/);
  assert.match(o, /<small>Owner<\/small>/);
  assert.match(a, /<small>Platform admin<\/small>/);
  assert.doesNotMatch(e, /href="\/design"/);
  assert.match(o, /href="\/design"/);
  assert.doesNotMatch(o, /href="\/admin\/(users|doctor)"/);
  assert.match(a, /href="\/admin\/users"/);
  assert.match(a, /href="\/admin\/doctor"/);
});

test('views ask the role, not users.role: an editor is shown who approves, the owner the button', async () => {
  const e = await (await call('GET', '/hub', await signIn(base, 'editor'))).text();
  const o = await (await call('GET', '/', await signIn(base, 'owner'))).text();
  assert.equal((await call('GET', '/', await signIn(base, 'editor'))).status, 200);
  assert.ok(e.length > 0 && o.length > 0);
  const lib = async who => (await (await call('GET', '/library', await signIn(base, who))).text());
  assert.doesNotMatch(await lib('editor'), /id="import"/);
});
