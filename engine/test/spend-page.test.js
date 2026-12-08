// Stage → Spend (/stage/spend): the brand's month against its cap, the parts, the trend sub-cap, unpriced calls, cost by
// task, and the admin form that sets the caps for this brand only. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-spend-page-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run, db } = await import('../lib/db.js');
const spend = await import('../lib/spend.js');
(await import('../lib/trends.js')).ensureTables(db);

let server, base, admin, editor;
const form = body => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
const login = async uid => (await fetch(`${base}/login`, form(`uid=${uid}&password=test-password-only`))).headers.get('set-cookie').split(';')[0];
const get = async (u, cookie = admin) => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const post = (body, cookie = admin) => fetch(`${base}/stage/spend`, { ...form(body), headers: { ...form(body).headers, cookie, accept: 'text/html' } });
const reset = () => {
  for (const t of ['generations', 'spent_builds', 'productions', 'trend_scans', 'picture_jobs']) run(`DELETE FROM ${t}`);
  run(`DELETE FROM brand_settings WHERE key IN ('spend_warn_share', 'spend_subcaps')`);
  run('UPDATE brands SET monthly_cap_usd = 200');
};
const gen = (usd, task = 'test', brand = 1) => run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (?, ?, 'any/model', ?)`, brand, task, usd);
const built = usd => run(`INSERT INTO spent_builds (brand_id, production_id, usd, outcome, approved_at) VALUES (1, NULL, ?, 'done', CURRENT_TIMESTAMP)`, usd);
const scanned = usd => run(`INSERT INTO trend_scans (brand_id, term, cost_usd, ok, created_at) VALUES (1, 'desk setup', ?, 1, unixepoch())`, usd);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Eddie', 'editor', 'tok-eddie-spend', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'editor', 'm-eddie-spend')`, uid);
  await (await import('../lib/auth.js')).setPassword(uid, 'test-password-only');
  editor = await login(uid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('spend tab is on Stage', async () => {
  assert.match(await get('/stage/store'), /href="\/stage\/spend"/);
});

test('page shows month, cap and parts', async () => {
  reset();
  gen(0.40, 'hooks'); gen(0.10, 'hooks'); built(1.00); scanned(0.02);
  spend.setLimits(1, { cap: 10 });
  const t = await get('/stage/spend');
  for (const s of ['$1.52', '$10.00', 'Trend data', '$25.00', 'Text', 'Media', 'Cost by task', 'hooks', 'counted at the highest known rate']) assert.ok(t.includes(s), s);
  assert.match(t, /OK/);
});

test('page shows level in words', async () => {
  reset();
  gen(9); spend.setLimits(1, { cap: 10 });
  assert.match(await get('/stage/spend'), /Near the cap/);
  gen(2);
  assert.match(await get('/stage/spend'), /Over the cap/);
});

test('a brand with no cap of its own shows the $200 default', async () => {
  reset();
  spend.setLimits(1, { cap: null });
  assert.match(await get('/stage/spend'), /of \$200\.00 · warns at 80%/);
});

test('cost by task counts this brand only', async () => {
  reset();
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('spend-page-two', 'Spend Page Two')`).lastInsertRowid);
  gen(0.5, 'mine'); gen(7, 'theirs', other);
  const t = await get('/stage/spend');
  assert.ok(t.includes('mine') && !t.includes('theirs'));
});

test('admin can change caps for this brand only', async () => {
  reset();
  const other = Number(one(`SELECT id FROM brands WHERE slug = 'spend-page-two'`)?.id
    ?? run(`INSERT INTO brands (slug, name) VALUES ('spend-page-two', 'Spend Page Two')`).lastInsertRowid);
  const before2 = one('SELECT monthly_cap_usd AS c FROM brands WHERE id = ?', other).c;
  const r = await post('cap=50&warn_percent=75&trend_cap=12');
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /ok=/);
  const l = spend.limits(1);
  assert.equal(l.cap, 50); assert.equal(l.warnShare, 0.75); assert.equal(l.subcaps.trend, 12);
  assert.equal(one('SELECT monthly_cap_usd AS c FROM brands WHERE id = ?', other).c, before2);
});

test('an empty cap field means the default cap, an empty trend field no sub-cap', async () => {
  reset();
  assert.equal((await post('cap=&warn_percent=80&trend_cap=')).status, 302);
  const l = spend.limits(1);
  assert.equal(l.cap, 200); assert.equal(l.subcaps.trend, null);
});

test('a brand cap of 0 is refused and nothing is stored', async () => {
  reset();
  spend.setLimits(1, { cap: 30 });
  const r = await post('cap=0&warn_percent=80&trend_cap=10');
  assert.equal(r.status, 400);
  assert.match(await r.text(), /Leave the field empty for the default, \$200/);
  assert.deepEqual(spend.limits(1), { cap: 30, warnShare: 0.8, subcaps: { trend: 25 } });
  assert.match(await get('/stage/spend'), /name="cap"[^>]*min="0.01"/);
});

test('the page says what the cap stops today', async () => {
  reset();
  assert.match(await get('/stage/spend'), /At the cap, text, media and trend calls stop until the month ends or the cap is raised\./);
});

test('bad values are refused', async () => {
  reset();
  spend.setLimits(1, { cap: 30 });
  for (const body of ['cap=50&warn_percent=0&trend_cap=25', 'cap=-5&warn_percent=80&trend_cap=25', 'cap=abc&warn_percent=80&trend_cap=25', 'cap=50&warn_percent=101&trend_cap=25']) {
    const r = await post(body);
    assert.equal(r.status, 400, body);
    assert.match(await r.text(), /class="flash bad"/);
  }
  assert.deepEqual(spend.limits(1), { cap: 30, warnShare: 0.8, subcaps: { trend: 25 } });
});

test('non-admin cannot change caps', async () => {
  reset();
  const r = await post('cap=1&warn_percent=80&trend_cap=25', editor);
  assert.equal(r.status, 403);
  assert.equal(spend.limits(1).cap, 200);
  assert.equal((await fetch(`${base}/stage/spend`, { headers: { cookie: editor } })).status, 200);
});

// The audit of 8 Dec 2026: caps set here are a decision in the one log, with the amounts and the owner's words.
test('the caps saved here are a decision: the amounts and the words, said on the page', async () => {
  const { listDecisions } = await import('../lib/decisions.js');
  assert.match(await get('/stage/spend'), /name="words"[^>]*placeholder="Yes, these caps"/, 'the caps form asks for their words');
  const r = await post('cap=60&warn_percent=80&trend_cap=&ads_cap=25&words=Sixty%20a%20month%2C%20ads%20at%2025');
  assert.equal(r.status, 302);
  const d = listDecisions({ brand: 1, about: 'spend' }).find(x => x.kind === 'caps');
  assert.deepEqual([d.what, d.words, d.said_in, d.verdict], ['caps set: 60 USD a month, 25 USD for ads', 'Sixty a month, ads at 25', 'page', 'yes']);
  assert.ok(d.who?.id, 'who set them');
  // a refused value is no decision
  const n = listDecisions({ brand: 1, about: 'spend' }).filter(x => x.kind === 'caps').length;
  await post('cap=0&warn_percent=80');
  assert.equal(listDecisions({ brand: 1, about: 'spend' }).filter(x => x.kind === 'caps').length, n);
});
