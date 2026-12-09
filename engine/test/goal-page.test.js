// The goal's page (phase 6 cleanup PR-11, 9 Dec 2026: M5, M11, F4 and Dumitru's A2). Every brand's daily goal number
// lives on /downloads, FeedMe's old Downloads page: FeedMe keeps "Downloads", another brand sees its own goal's name
// ("Orders a week" for Café Bica). It is the one place in the app to type the number: Numbers and the Signal dashboard
// link to it. A day left out is the brand's today, on the page and through the MCP alike, and both leave the same step
// in /core/steps. The reads that speak of downloads ask first whether the brand counts them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-goal-page-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run, one, all, today } = await import('../lib/db.js');
const { FEEDME_BRAND_ID: F } = await import('../lib/brand.js');
const { withBrand } = await import('../lib/brand-context.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const downloads = await import('../lib/downloads.js');
const { goalPageOf } = await import('../lib/goal-page.js');
const { week } = await import('../lib/measure.js');
const steps = await import('../lib/steps.js');

let server, base, T, uid, cookie;
// A time zone a day ahead of most servers, so "today" is the brand's own and not the server's
const ZONE = 'Pacific/Kiritimati';
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('cafebica', 'Café Bica', CURRENT_TIMESTAMP)`).lastInsertRowid);
  uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Rita', 'admin', 'tok-rita', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-rita')`, uid, T);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
  run('UPDATE brands SET timezone = ? WHERE id = ?', ZONE, T);
  // Café Bica's goal on staging: orders a week, 20 → 30 by 7 Mar 2027, a number of its own, typed by the team
  const g = await postJson('/signal/goal.json', { metric: 'custom', name: 'orders a week', value: '30', until: '2027-03-07' });
  assert.equal(g.status, 200, g.error);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => (await fetch(`${base}/b/cafebica${u}`, { headers: { cookie } })).text();
const postJson = async (p, body) => {
  const r = await fetch(`${base}/b/cafebica${p}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const typeOnPage = fields => fetch(`${base}/b/cafebica/downloads`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
// the MCP's own call (tools/vetto-mcp sends these headers)
const viaMcp = async body => {
  const r = await fetch(`${base}/api/v1/goal/number`, { method: 'POST', headers: { authorization: 'Bearer m-rita', 'content-type': 'application/json', 'x-vetto-client': 'mcp', 'x-vetto-tool': 'vetto_goal_number' }, body: JSON.stringify(body) });
  return { status: r.status, request: r.headers.get('x-vetto-request'), ...(await r.json()) };
};
const brandToday = () => withBrand(T, () => downloads.todayOf());
const settle = () => new Promise(r => setTimeout(r, 40));

test('the goal\'s page carries the goal\'s own name for Café Bica; FeedMe keeps Downloads', async () => {
  assert.deepEqual(withBrand(T, () => goalPageOf(getBrandContext(T))), { on: true, mode: 'goal', title: 'Orders a week', metric: 'custom' });
  assert.deepEqual(withBrand(F, () => goalPageOf(getBrandContext(F))).title, 'Downloads');
  const page = await get('/downloads');
  assert.match(page, /<h1[^>]*>Orders a week<\/h1>/);
  assert.match(page, /<a href="\/downloads" aria-current="page">Orders a week<\/a>/, 'the Signal tab is named after the goal');
  assert.match(page, /Orders a week, one number a day\. Goal: 30 by 7 Mar\./);
  assert.match(page, /<label>Total so far<input name="value"/);
  assert.match(page, /No day typed yet\./);
  assert.doesNotMatch(page, /name="downloads"|App Store Connect|>Downloads</, 'no word of downloads for a café');
  // the old address of every other place still answers: Numbers and Signal stay, and link here
  const numbers = await get('/to-post/tonight');
  assert.match(numbers, /id="goal-number"[\s\S]*?<b>Orders a week<\/b><span class="n-meta">not typed today<\/span>[\s\S]*?href="\/downloads#type">Type the number</);
  assert.doesNotMatch(numbers, /name="app_downloads"|Downloads this month/);
  assert.match(await get('/signal'), /href="\/downloads"[^>]*><span class="veil-n">Orders a week</);
});

test('one place to type it: the page saves, Signal refuses and says where, Numbers ignores an old field', async () => {
  // no day on the page: the brand's today (its time zone), not the server's
  let r = await typeOnPage({ value: '21', note: 'from the till' });
  assert.equal(r.status, 302);
  assert.match(decodeURIComponent(r.headers.get('location')), /Saved: .*, 21 so far\./);
  assert.deepEqual({ ...one('SELECT day, value, note FROM goal_days WHERE brand_id = ?', T) }, { day: brandToday(), value: 21, note: 'from the till' });
  const page = await get('/downloads');
  assert.match(page, /<b>21<\/b><span>of 30 orders a week, counted from/);
  assert.match(page, /from the till/);
  assert.match(page, /<td class="num">21<\/td><td>Rita/);

  const no = await postJson('/signal/numbers.json', { goal: '99' });
  assert.equal(no.status, 400);
  assert.match(no.error, /The goal's number is typed on its own page now: Orders a week, at \/downloads\. Nothing was saved\./);
  r = await fetch(`${base}/b/cafebica/to-post/tonight`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'app_downloads=99' });
  assert.match(decodeURIComponent(r.headers.get('location')), /Nothing typed, so nothing saved/);
  assert.equal(one('SELECT COUNT(*) n FROM goal_days WHERE brand_id = ?', T).n, 1);
  assert.equal(one('SELECT COUNT(*) n FROM daily_downloads WHERE brand_id = ?', T).n, 0, 'nothing in the downloads table for a café');

  // a bad number keeps what was typed and says why
  r = await typeOnPage({ value: 'lots' });
  assert.equal(r.status, 400);
  const bad = await r.text();
  assert.match(bad, /Orders a week: type a whole number/);
  assert.match(bad, /name="value" inputmode="numeric" maxlength="12" required value="lots"/);
});

test('a day left out is the brand\'s today on the page and through the MCP; the same step shows in /core/steps', async () => {
  const before = one('SELECT MAX(id) AS id FROM steps').id || 0;
  const app = await typeOnPage({ value: '23' });
  const mcp = await viaMcp({ value: 24 });
  assert.equal(mcp.status, 200, mcp.error);
  assert.equal(mcp.day, brandToday(), 'the MCP files it under the brand\'s today');
  assert.deepEqual(all('SELECT day, value FROM goal_days WHERE brand_id = ?', T).map(r => ({ ...r })), [{ day: brandToday(), value: 24 }], 'the same day: the MCP replaced the page\'s number');
  await settle();
  const a = steps.byRequest(T, app.headers.get('x-vetto-request')), m = steps.byRequest(T, mcp.request);
  assert.ok(a && m, 'both leave a step');
  assert.deepEqual([a.source, m.source], ['app', 'mcp']);
  const words = s => steps.say({ method: s.method, action: s.action, status: 'done', writes: [] });
  assert.equal(words(a), 'Typed the goal\'s number of a day');
  assert.equal(words(m), words(a));
  assert.deepEqual([...a.reads].sort(), [...m.reads].sort(), 'the same tables read');
  assert.deepEqual(a.writes.map(w => w.table), m.writes.map(w => w.table), 'the same tables written');
  // what the person reads in Core → What Vetto did
  const page = await get('/core/steps');
  for (const from of ['In the app', 'From Claude (MCP)']) {
    assert.match(page, new RegExp(`<span class="pill ok">Done</span> <span>Typed the goal&#39;s number of a day · 1 thing saved</span>\\s*<small class="muted">${from.replace(/[()]/g, '\\$&')} ·`), `${from}: the same sentence`);
  }
  assert.ok(one('SELECT COUNT(*) n FROM steps WHERE id > ? AND brand_id = ?', before, T).n >= 2);
});

test('the reads that spoke of downloads ask first (F4): a café sees its goal, never a Downloads row', async () => {
  const rows = withBrand(T, () => week());
  assert.ok(!rows.rows.some(r => r.key === 'downloads'), 'no "Downloads typed" row');
  const g = rows.rows.find(r => r.key === 'goal');
  assert.deepEqual([g.label, g.href], ['Orders a week typed', '/downloads']);
  const d = (await (await fetch(`${base}/b/cafebica/r16/data.json`, { headers: { cookie } })).json()).data;
  assert.deepEqual([d.metrics.downloads, d.tonight.downloads, d.downloadDays], [null, null, []]);
  assert.deepEqual([d.goalPage.title, d.goalPage.href, d.tonight.day], ['Orders a week', '/downloads', brandToday()]);
  // FeedMe's week keeps its row
  assert.ok(withBrand(F, () => week()).rows.some(r => r.key === 'downloads'));
  // an unknown metric reads nothing, not downloads
  const { progressOf } = await import('../lib/goal-metrics.js');
  assert.equal(progressOf({ metric: 'likes', from: '2026-01-01', until: '2026-12-31' }, { brandId: T, today: today() }), null);
});
