// The three gaps the phase 5 proof checker found on 8 Dec 2026 (board/PROOF-PHASE5-2026-12-09.md):
// the goal's number reads the same from Signal and from the API, /api/v1/stages agrees with the test file page, and the goal
// view says what the latest number moved.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-phase5-gaps2-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run, token } = await import('../lib/db.js');
const goals = await import('../lib/goals.js');
const goalView = await import('../lib/goal-view.js');
const steps = await import('../lib/steps.js');

let server, base, key, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()), request: r.headers.get('x-vetto-request') };
};
const settle = () => new Promise(r => setTimeout(r, 40));

test('1. the goal\'s number typed on the goal\'s page and through the API leaves the same step, in the same words and reads', async () => {
  goals.add({ name: 'Orders a week', metric: 'custom', label: 'orders a week', unit: 'orders', baseline: 20, target: 40, from: new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10), until: '2030-03-31' }, { isMain: true });
  const viaApi = await api('/goal/number', { method: 'POST', body: { value: 22, note: 'test value' } });
  assert.equal(viaApi.status, 200, viaApi.error);
  // the one place in the app to type it (M11, 9 Dec 2026): the goal's page, /downloads, named after the goal
  const viaApp = await fetch(`${base}/downloads`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'value=22&note=test+value' });
  assert.equal(viaApp.status, 302);
  await settle();
  const a = steps.byRequest(1, viaApi.request), b = steps.byRequest(1, viaApp.headers.get('x-vetto-request'));
  assert.ok(a && b, 'both leave a step');
  const words = s => steps.say({ method: s.method, action: s.action, status: 'done', writes: [] });
  assert.equal(words(b), words(a));
  assert.equal(words(b), 'Typed the goal\'s number of a day');
  assert.deepEqual([...b.reads].sort(), [...a.reads].sort(), 'the same tables read');
  assert.deepEqual(b.writes.map(w => w.table), a.writes.map(w => w.table), 'the same tables written');
});

test('2. a confirmed goal shows the Goals stage as approved in GET /api/v1/stages, as the test file page counts it', async () => {
  const saved = await api('/stages/goals', { method: 'POST', body: { summary: 'Goals again.', body: { goals: [] } } });
  assert.equal(saved.status, 200, saved.error);
  const o = await api('/stages');
  const g = o.stages.find(s => s.stage === 'goals');
  assert.equal(g.status, 'approved');
  assert.notEqual(o.next?.stage, 'goals');
  const text = await (await fetch(`${base}/core/test`, { headers: { cookie } })).text();
  assert.match(text, /<b>1 of 8<\/b><span>stages approved/);
});

test('3. the goal view says what the latest number moved, and still says when it is not tied to a post', async () => {
  // 22 was typed above for the baseline of 20 (the start)
  let v = await goalView.view('main');
  assert.match(v.why, /22 orders a week is the total typed by .+ on the goal's page for .+, up 2 from 20 \(the start\)/, v.why);
  assert.match(v.why, /\(note: test value\)/);
  assert.match(v.why, /does not tie the number to one of them|does not come from Vetto's pieces/);
  assert.deepEqual([v.latest.previous.value, v.latest.previous.at], [20, null]);
  // a lower number a later day reads "down"; the day before is the reference then
  // days counted from the brand's own today (its timezone, as the API types it), never UTC's: they differ near midnight
  const today = (await import('../lib/downloads.js')).todayOf();
  const day = d => new Date(Date.parse(`${today}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
  const first = await api('/goal/number', { method: 'POST', body: { value: 25, day: day(-1) } });
  assert.equal(first.status, 200, first.error);
  const second = await api('/goal/number', { method: 'POST', body: { value: 24, day: day(0) } });
  assert.equal(second.status, 200, second.error);
  v = await goalView.view('main');
  assert.match(v.why, /24 orders a week is the total typed .*, down 1 from 25 \(/, v.why);
});
