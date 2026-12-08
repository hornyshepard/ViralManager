// The step log (lib/steps.js): one row per request that changes something, or per call to the brand API.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-steps-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, all } = await import('../lib/db.js');
const steps = await import('../lib/steps.js');

let server, base, cookie, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, { method = 'GET', body, headers = {} } = {}) => fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
  headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
// The row is written when the answer ends: wait a tick for it.
const settle = () => new Promise(r => setTimeout(r, 30));
const stepOf = async res => { await settle(); return steps.byRequest(1, res.headers.get('x-vetto-request')); };

test('an action in the app leaves one row: where from, who, which action, what it wrote', async () => {
  const r = await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  assert.equal(r.status, 302);
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
  const s = await stepOf(r);
  assert.ok(s, 'the answer names its request, and the row is there');
  assert.equal(s.source, 'app');
  assert.equal(s.method, 'POST');
  assert.equal(s.action, '/experiments/key');
  assert.equal(s.user_id, 1);
  assert.equal(s.status, 'done');
});

test('a page that only shows something is not logged', async () => {
  const before = one('SELECT COUNT(*) AS n FROM steps WHERE brand_id = 1').n;
  const r = await fetch(`${base}/experiments`, { headers: { cookie } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-vetto-request'), null);
  await settle();
  assert.equal(one('SELECT COUNT(*) AS n FROM steps WHERE brand_id = 1').n, before);
});

test('an MCP call that pays: the tool, the conversation, the cost row it wrote and what it cost', async () => {
  const r = await api('/costs', { method: 'POST', body: { what: 'Kling swap, 5 s', provider: 'replicate', usd: 0.85 },
    headers: { 'x-vetto-client': 'mcp', 'x-vetto-tool': 'vetto_cost', 'x-vetto-conversation': 'conv-1', 'x-vetto-skill': 'vetto-studio' } });
  assert.equal(r.status, 200);
  const s = await stepOf(r);
  assert.equal(s.source, 'mcp');
  assert.equal(s.tool, 'vetto_cost');
  assert.equal(s.skill, 'vetto-studio');
  assert.equal(s.conversation, 'conv-1');
  assert.equal(s.action, '/api/v1/costs');
  assert.equal(s.membership_id, one('SELECT id FROM memberships WHERE user_id = 1 AND brand_id = 1').id);
  const cost = s.writes.find(w => w.table === 'outside_costs');
  assert.ok(cost?.id, 'the cost row is named with its id');
  assert.ok(s.writes.some(w => w.table === 'learning_events'), 'the ledger row too');
  assert.equal(s.cost_usd, 0.85);
  assert.equal(steps.forRow(1, 'outside_costs', cost.id).request, s.request, 'from the cost back to the request');
});

test('a read through the API is logged with the tables it read', async () => {
  const r = await api('/brand');
  assert.equal(r.status, 200);
  const s = await stepOf(r);
  assert.equal(s.source, 'api');
  assert.equal(s.method, 'GET');
  assert.equal(s.status, 'done');
  assert.deepEqual(s.writes, []);
  assert.ok(s.reads.length > 0, 'it names what it read');
  assert.ok(!s.reads.includes('steps') && !s.reads.includes('sessions'));
});

test('a refused call says why, in the words the caller got', async () => {
  const r = await api('/costs', { method: 'POST', body: { usd: 1 } });
  assert.equal(r.status, 400);
  const s = await stepOf(r);
  assert.equal(s.status, 'refused');
  assert.match(s.stop, /what: say what was paid for/);
  assert.deepEqual(s.writes, []);
});

test('a call with no valid key has no brand and leaves no row', async () => {
  const before = one('SELECT COUNT(*) AS n FROM steps WHERE brand_id = 1').n;
  const r = await fetch(`${base}/api/v1/brand`, { headers: { authorization: 'Bearer nope' } });
  assert.equal(r.status, 401);
  await settle();
  assert.equal(one('SELECT COUNT(*) AS n FROM steps WHERE brand_id = 1').n, before);
});

test('recent() lists the newest first and filters by where it came from', () => {
  const list = steps.recent(1, { limit: 10 });
  assert.ok(list.length >= 4);
  assert.ok(list[0].id > list[1].id);
  assert.ok(steps.recent(1, { source: 'mcp' }).every(s => s.source === 'mcp'));
  assert.equal(all('SELECT * FROM steps WHERE brand_id = 2').length, 0, 'another brand sees none of it');
});

test('Core → What Vetto did: one Claude conversation is one piece of work, in plain words', async () => {
  const page = await (await fetch(`${base}/core/steps`, { headers: { cookie } })).text();
  assert.match(page, /What Vetto did/);
  assert.match(page, /A conversation in Claude · 1 step/);
  assert.match(page, /Recorded a cost paid outside Vetto · \d+ things? saved · \$0\.85/);
  assert.match(page, /vetto-studio/, 'the skill it followed');
  const mcpOnly = await (await fetch(`${base}/core/steps?source=app`, { headers: { cookie } })).text();
  assert.doesNotMatch(mcpOnly, /A conversation in Claude · /);
});

test('GET /api/v1/steps gives the same work to Claude', async () => {
  const r = await (await api('/steps?conversation=conv-1')).json();
  assert.equal(r.work.length, 1);
  assert.equal(r.work[0].conversation, 'conv-1');
  assert.equal(r.work[0].steps[0].tool, 'vetto_cost');
});

test('an app action reads in plain words, the same as its API twin, never as a raw path', async () => {
  const { say } = await import('../lib/steps.js');
  const s = (method, action) => say({ method, action, status: 'done', writes: [] });
  assert.equal(s('POST', '/core/test/:stage/decide'), s('POST', '/api/v1/stages/:stage/decide'));
  assert.equal(s('POST', '/experiments/days'), s('POST', '/api/v1/days'));
  assert.equal(s('POST', '/productions/:id/delete'), 'Removed a production');
  assert.equal(s('POST', '/flows/api/:id/start'), 'Started a flow');
  assert.equal(s('POST', '/batches/api/:id/unit/add'), 'Added to a batch');
  assert.doesNotMatch(s('POST', '/campaigns/:id/name'), /›|:id|\//);
});

// Phase 2, the audit of 8 Dec 2026: the phase 4 and 5 actions read the same from the app and from Claude.
test('an app request and its API twin leave steps with identical words: a checkpoint, a post, a talk and its pick', async () => {
  const { say, TWINS, hasWords } = await import('../lib/step-words.js');
  const words = s => say({ method: s.method, action: s.action, status: 'done', writes: [] });
  const pairs = [
    [['/to-post/checkpoints', { post: 'p999:tiktok', mark: '24h', views: '5' }], ['/checkpoints', { post: 'p999:tiktok', mark: '24h', views: 5 }], 'Entered a post\'s numbers at a checkpoint'],
    [['/to-post/999/posted', { url: 'https://www.tiktok.com/@x/video/7400000000000000001' }], ['/pieces/pc_000000000000/post', { url: 'https://www.tiktok.com/@x/video/7400000000000000001' }], 'Recorded a post of a piece'],
    [['/flows/talk/999/say', { text: 'Carousels' }], ['/talks', { talk: 999, text: 'Carousels' }], 'Talked a request through with Vetto'],
    [['/flows/talk/999/pick', { way: 'a' }], ['/talks/999/pick', { way: 'a' }], 'Picked a way, and Vetto drew its plan'],
  ];
  for (const [[appPath, appBody], [apiPath, apiBody], said] of pairs) {
    const app = await stepOf(await fetch(`${base}${appPath}`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(appBody) }));
    const mcp = await stepOf(await api(apiPath, { method: 'POST', body: apiBody, headers: { 'x-vetto-client': 'mcp', 'x-vetto-tool': 'vetto_any' } }));
    assert.ok(app && mcp, `${appPath} and ${apiPath} both leave a step`);
    assert.equal(TWINS[`POST ${app.action}`], `POST ${mcp.action}`, `${app.action} is paired with ${mcp.action}`);
    assert.equal(words(app), said, appPath);
    assert.equal(words(mcp), said, apiPath);
  }
  // every API route has its own sentence: nothing reads as "Changed checkpoints" or "Changed talks › pick"
  const routes = [...fs.readFileSync(new URL('../routes/api.js', import.meta.url), 'utf8').matchAll(/apiRouter\.(get|post)\('([^']+)'/g)].map(m => [m[1].toUpperCase(), m[2]]);
  assert.ok(routes.length > 60);
  assert.deepEqual(routes.filter(([m, r]) => !hasWords(m, r)).map(x => x.join(' ')), []);
});
