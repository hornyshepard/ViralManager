// The trace (lib/runs.js, routes/trace.js; VETTO.md phase 2). Every request that changes something is a run with its
// steps. The proof of phase 2: the same request made in the platform and through the MCP shows the same action and the
// same steps. Also: reads leave no run, a brand never sees another brand's runs, the readable and the full view.
// No test reaches the web.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-trace-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { withBrand } = await import('../lib/brand-context.js');
const stages = await import('../lib/stages.js');
const runs = await import('../lib/runs.js');
const { actionOf, ACTIONS } = await import('../lib/parity.js');

let server, base, T, ownerId;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const inBrand = fn => withBrand({ id: T, slug: 'testbrand', name: 'Test Brand' }, fn);
const webDecide = (stage, form) => fetch(`${base}/b/testbrand/core/test/${stage}/decide`, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookies.owner, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
const mcpDecide = (stage, body, requestId) => fetch(`${base}/api/v1/stages/${stage}/decide`, { method: 'POST',
  headers: { authorization: 'Bearer m-trace-owner', 'content-type': 'application/json', 'x-vetto-client': 'vetto-mcp/0.7.1', 'x-vetto-request': requestId },
  body: JSON.stringify(body) });
const page = (url, who = 'owner') => fetch(`${base}/b/testbrand${url}`, { headers: { cookie: cookies[who] } }).then(async r => ({ status: r.status, text: await r.text() }));

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  ownerId = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Trace owner', 'member', 'tok-trace', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', ownerId, T, 'owner', 'm-trace-owner');
  cookies.owner = await login(ownerId);
  run('INSERT OR IGNORE INTO memberships (user_id, brand_id, role) VALUES (1, ?, ?)', T, 'viewer');
  cookies.admin = await login(1);
  inBrand(() => {
    stages.save('research', { summary: 'A first look', body: { scope: ['brand'], findings: { brand: [{ text: 'Sells bread' }] } } });
    stages.save('profile', { summary: 'Office lunch', body: { product: 'Bread', segments: [{ name: 'Office', who: 'Desk people', pain: 'No time' }] } });
  });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('phase 2 proof: a veto in the platform and a veto through the MCP show the same action and the same steps', async t => {
  const before = new Set(all('SELECT id FROM runs').map(r => r.id));
  const w = await webDecide('research', { verdict: 'vetoed', reason: 'No competitors', version: '1' });
  assert.equal(w.status, 302);
  const webId = w.headers.get('x-vetto-request');
  assert.ok(webId && !before.has(webId), 'the web answer carries its request id');

  const m = await mcpDecide('profile', { verdict: 'vetoed', reason: 'Too narrow', version: 1 }, 'mcp-call-0001');
  assert.equal(m.status, 200, await m.clone().text());
  assert.equal(m.headers.get('x-vetto-request'), 'mcp-call-0001', 'the MCP keeps the id it sent');

  const web = one('SELECT * FROM runs WHERE id = ?', webId);
  const mcp = one('SELECT * FROM runs WHERE id = ?', 'mcp-call-0001');
  assert.equal(web.path, 'web');
  assert.equal(mcp.path, 'mcp');
  assert.equal(mcp.client, 'vetto-mcp/0.7.1');
  assert.equal(web.actor_id, ownerId);
  assert.equal(mcp.actor_id, ownerId, 'the key names the same person');
  assert.equal(web.brand_id, T);
  assert.equal(mcp.brand_id, T);
  assert.equal(web.route, 'POST /core/test/:stage/decide');
  assert.equal(mcp.route, 'POST /api/v1/stages/:stage/decide');

  const a = runs.shape(webId), b = runs.shape('mcp-call-0001');
  assert.equal(a.action, 'stage.decide');
  assert.deepEqual(b, a, 'same action, same steps in the same order');
  assert.ok(a.steps.length >= 1, `the veto left steps: ${a.steps.join(', ')}`);
  assert.ok(a.steps.some(s => s.startsWith('decide:')), 'a decision step');
  t.diagnostic(`steps: ${a.steps.join(' → ')}`);
});

test('a read leaves no run; a run is only for requests that change something', async () => {
  const n = one('SELECT COUNT(*) AS n FROM runs').n;
  await page('/core/test');
  await fetch(`${base}/api/v1/stages`, { headers: { authorization: 'Bearer m-trace-owner' } });
  assert.equal(one('SELECT COUNT(*) AS n FROM runs').n, n);
});

test('a step outside any request is skipped, and a step never throws', () => {
  assert.equal(runs.step({ kind: 'claude', name: 'script' }), null);
  assert.equal(runs.start({ path: 'job', action: 'test.job' }, () => runs.step({ kind: 'claude', name: 'x' })), null, 'no brand, no run');
  assert.ok(inBrand(() => runs.start({ path: 'job', action: 'test.job' }, () => runs.step({ kind: 'claude', name: 'x'.repeat(500), usd: 0.01, ms: 12 }))) > 0);
});

test('/core/trace: the readable view in words; the full view only for an admin', async () => {
  const p = await page('/core/trace');
  assert.equal(p.status, 200);
  assert.match(p.text, /<h1[^>]*>What Vetto did<\/h1>/);
  assert.match(p.text, /From Claude \(MCP\)[\s\S]*?Decided on a stage/);
  assert.match(p.text, /In the app[\s\S]*?Decided on a stage/);
  assert.match(p.text, /veil-curtab[^>]*>What Vetto did/, 'the tab sits in Core');
  const one1 = await page('/core/trace/mcp-call-0001');
  assert.equal(one1.status, 200);
  assert.match(one1.text, /Recorded a veto|Recorded a decision/);
  assert.ok(!one1.text.includes('view=full'), 'an owner sees only the readable view');
  const full = await page('/core/trace/mcp-call-0001?view=full', 'admin');
  assert.match(full.text, /<code>decide\/[a-z]+<\/code>/);
  assert.match(full.text, /POST \/api\/v1\/stages\/:stage\/decide/);
});

test('another brand never sees these runs', async () => {
  const f = await fetch(`${base}/b/feedme/core/trace/mcp-call-0001`, { headers: { cookie: cookies.admin } });
  assert.equal(f.status, 404);
});

test('the parity table: one action per route, no route under two actions, every MCP tool once', () => {
  const routes = ACTIONS.flatMap(([, w, a]) => [...w, ...a]);
  assert.equal(new Set(routes).size, routes.length);
  const tools = ACTIONS.map(x => x[3]).filter(Boolean);
  assert.equal(new Set(tools).size, tools.length);
  assert.equal(actionOf('POST /core/test/:stage/decide'), actionOf('POST /api/v1/stages/:stage/decide'));
  const server = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'tools', 'vetto-mcp', 'server.mjs'), 'utf8');
  for (const t of tools) assert.match(server, new RegExp(`name: '${t}'`), `${t} is a tool of the MCP`);
});

test('system/PARITY.md is what the code says (npm run parity --prefix engine rewrites it)', async () => {
  const { build } = await import('../scripts/parity.js');
  const file = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'system', 'PARITY.md'), 'utf8');
  assert.equal(file, build().text);
});
