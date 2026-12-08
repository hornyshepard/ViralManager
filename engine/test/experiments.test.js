// Experiments (lib/experiments.js, routes/experiments.js): the three tests on one number, revenue per ad dollar, and the
// A/B call of a round by the rule fixed before the ads (both arms past 1,000 impressions, 1.5× the clicks per dollar).
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-experiments-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const ex = await import('../lib/experiments.js');
const { createApp } = await import('../server.js');
const { one, run, today, addDays } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { for (const t of ['experiment_days', 'experiment_arms', 'experiments', 'link_clicks', 'tracked_links']) run(`DELETE FROM ${t}`); });

const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const tap = (link, day, times = 1) => { for (let i = 0; i < times; i++) run('INSERT INTO link_clicks (brand_id, link_id, day) VALUES (1, ?, ?)', link, day); };
const t = (impressions, spend, clicks) => ({ impressions, spend, clicks, clicksPerUsd: spend ? clicks / spend : null });

test('the A/B rule: too early under 1,000 impressions, a winner at 1.5×, otherwise the cheaper arm stays', () => {
  const arm = (id, label, tt) => ({ id, label, kind: 'ad', t: tt });
  assert.equal(ex.call([arm(1, 'A', t(900, 5, 20)), arm(2, 'B', t(1200, 5, 5))]).verdict, 'wait');
  assert.equal(ex.call([arm(1, 'A', t(1000, 5, 15))]).verdict, 'single');
  const w = ex.call([arm(1, 'A', t(1000, 5, 15)), arm(2, 'B', t(1000, 5, 10))]);
  assert.deepEqual([w.verdict, w.winner, w.ratio], ['winner', 1, 1.5]);
  const nw = ex.call([arm(1, 'A', t(1000, 5, 14)), arm(2, 'B', t(1000, 4, 10))]);
  assert.equal(nw.verdict, 'no_winner');
  assert.equal(nw.keep, 1, 'A costs 0.36 a click, B 0.40: A is the cheaper arm');
  // organic arms are not in the A/B
  assert.equal(ex.call([arm(1, 'A', t(1000, 5, 15)), { ...arm(2, 'Posts', t(5000, 0, 40)), kind: 'organic' }]).verdict, 'single');
});

test('an arm counts its own link taps; a typed number replaces them for that day; revenue is the count × the worth of one', () => {
  const e = ex.create({ name: 'Shop', outcome: 'Buy with an email', value_each: 29 });
  const a = ex.addArm(e.id, { label: 'A · character', code: 'hr_r1_a' });
  const b = ex.addArm(e.id, { label: 'B · product', code: 'hr_r1_b' });
  assert.ok(a.link_id && b.link_id, 'the codes were made as links');
  const d1 = addDays(-1), d2 = today();
  tap(a.link_id, d1, 6); tap(a.link_id, d2, 5); tap(b.link_id, d1, 4);
  ex.saveDay(a.id, { day: d1, spend: 5, impressions: 600, outcomes: 1 });
  ex.saveDay(a.id, { day: d2, spend: 5, impressions: 600 });
  ex.saveDay(b.id, { day: d1, spend: '5,00', impressions: 1300, clicks: 2, outcomes: 0, revenue: 0 });
  const r = ex.report(e.id);
  const A = r.arms.find(x => x.id === a.id), B = r.arms.find(x => x.id === b.id);
  assert.deepEqual([A.t.clicks, A.t.spend, A.t.impressions, A.t.revenue, A.t.outcomes], [11, 10, 1200, 29, 1]);
  assert.equal(B.t.clicks, 2, 'the typed 2 replaces the 4 taps');
  assert.equal(r.total.spend, 15);
  assert.equal(Math.round(r.total.roas * 100) / 100, 1.93);
  assert.equal(r.rounds[0].call.verdict, 'winner');
  assert.equal(r.rounds[0].call.winner, a.id);
  // a field left out keeps its number; the day typed again replaces the rest
  ex.saveDay(a.id, { day: d2, outcomes: 2 });
  assert.equal(one('SELECT spend FROM experiment_days WHERE arm_id = ? AND day = ?', a.id, d2).spend, 5);
  assert.throws(() => ex.saveDay(a.id, { day: addDays(1) }), /today or before/);
  assert.throws(() => ex.saveDay(a.id, { spend: -3 }), /0 or more/);
  assert.throws(() => ex.addArm(e.id, { label: 'C', code: 'hr_r1_a' }), /already measures another arm/);
});

test('weeks run Monday to Sunday', () => {
  assert.equal(ex.weekOf('2026-11-25'), '2026-11-23');
  assert.equal(ex.weekOf('2026-11-29'), '2026-11-23');
  assert.equal(ex.weekOf('2026-11-30'), '2026-11-30');
});

test('the page: start an experiment, add its arms, type a day, see the call', async () => {
  let r = await post('/experiments', { name: 'App · Nine of Cups', outcome: 'Start Plus tap', value_each: '4.99', question: 'Do people start a paid plan?' });
  assert.match(msg(r), /Started App · Nine of Cups/);
  const e = one('SELECT id FROM experiments').id;
  r = await post(`/experiments/${e}/arms`, { label: 'A · today', round: 1, kind: 'ad', code: 'nc_r1_a', target: 'https://example.com/app' });
  assert.match(msg(r), /Added A · today with nc_r1_a/);
  r = await post(`/experiments/${e}/arms`, { label: 'B · planner', round: 1, kind: 'ad', code: 'nc_r1_a' });
  assert.match(msg(r), /already measures another arm/);
  const a = one('SELECT id FROM experiment_arms').id;
  r = await post('/experiments/days', { arm: a, day: today(), spend: '5', impressions: '800', outcomes: '2', revenue: '', clicks: '' });
  assert.match(msg(r), /Saved A · today/);
  const page = await (await fetch(`${base}/experiments`, { headers: { cookie } })).text();
  assert.match(page, /App · Nine of Cups/);
  assert.match(page, /One arm/);
  assert.match(page, /nc_r1_a/);
  assert.match(page, /2×/, 'ROAS: 2 taps × 4.99 ÷ 5 = 2.00×');
  r = await post(`/experiments/arms/${a}/stop`, {});
  assert.match(msg(r), /Stopped A · today/);
});

const json = (u, body, method = 'POST') => fetch(base + u, { method, redirect: 'manual', headers: { cookie, accept: 'application/json', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

test('each test is its own brand: Add a brand opens its onboarding over the page you are on, and makes it at its name', async () => {
  const before = one('SELECT COUNT(*) AS n FROM brands').n;
  // the card starts from nothing made yet: the ten questions, no brand
  let r = await fetch(`${base}/onboarding/brand.json`, { headers: { cookie, accept: 'application/json' } });
  let d = await r.json();
  assert.deepEqual([d.kind, d.inPlace, d.id, d.name], ['brand', true, null, '']);
  assert.ok(d.questions.length >= 10);
  assert.equal(one('SELECT COUNT(*) AS n FROM brands').n, before, 'opening the card makes nothing');
  // the name step makes it, named, yours, not set up yet; the page you are on keeps its brand
  assert.equal((await json('/onboarding/new-brand', { name: '  ' })).status, 400);
  r = await json('/onboarding/new-brand', { name: 'Hongry Royalty' });
  const made = await r.json();
  const b = one('SELECT * FROM brands WHERE id = ?', made.id);
  assert.deepEqual([b.name, b.slug, b.onboarded_at], ['Hongry Royalty', 'hongry-royalty', null]);
  assert.equal(one('SELECT role FROM memberships WHERE user_id = 1 AND brand_id = ?', b.id).role, 'owner');
  assert.equal(one('SELECT brand_id FROM sessions LIMIT 1').brand_id, 1, 'the session stays on the page\'s brand');
  // closed half way: nothing is held back, and the menu has it to finish
  const home = await fetch(`${base}/`, { redirect: 'manual', headers: { cookie, accept: 'text/html' } });
  assert.doesNotMatch(home.headers.get('location') || '', /onboarding/);
  const page = await (await fetch(`${base}/experiments`, { headers: { cookie } })).text();
  assert.match(page, new RegExp(`data-onb-brand="${b.id}"[^>]*><span class="me-n">Hongry Royalty</span><small class="me-here">Finish setting up</small>`));
  assert.match(page, /\/static\/fx\/add-brand\.js/);
  d = await (await fetch(`${base}/onboarding/brand.json?brand=${b.id}`, { headers: { cookie, accept: 'application/json' } })).json();
  assert.deepEqual([d.id, d.name, d.inPlace], [b.id, 'Hongry Royalty', true]);
  assert.equal((await fetch(`${base}/onboarding/brand.json?brand=1`, { headers: { cookie } })).status, 404, 'a brand already set up is not reopened');
  // What we found scans the brand being set up, named in the call, not the page's brand (brand 1, set up already)
  assert.equal((await json('/onboarding/scan', { brand: b.id, answers: {} })).status, 200);
  assert.equal((await json('/onboarding/scan', { answers: {} })).status, 403, 'the page\'s brand is set up: no scan');
  assert.equal((await json('/onboarding/scan', { brand: 1, answers: {} })).status, 403);
  // the last step names the brand, sets it up and opens it
  r = await json('/onboarding/brand', { brand: b.id, name: 'Hongry Royalty', answers: { have: { pick: ['website'], text: 'hongryroyalty.com' } }, needs: {} });
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  assert.ok(one('SELECT onboarded_at FROM brands WHERE id = ?', b.id).onboarded_at);
  assert.equal(one('SELECT brand_id FROM sessions LIMIT 1').brand_id, b.id, 'the last step opens it');
  assert.equal((await json('/onboarding/brand', { brand: 999, name: 'X', needs: {} })).status, 404);
  // the work of setting it up is in its own step log, not in the log of the page it opened over (proof of phase 3)
  await new Promise(r => setTimeout(r, 30));
  const logged = id => one("SELECT COUNT(*) AS n FROM steps WHERE brand_id = ? AND action IN ('/onboarding/new-brand', '/onboarding/scan', '/onboarding/brand')", id).n;
  assert.ok(logged(b.id) >= 3, 'the new brand\'s log has its making, its scan and its last step');
  assert.equal(one("SELECT COUNT(*) AS n FROM steps WHERE brand_id = 1 AND action IN ('/onboarding/new-brand', '/onboarding/brand') AND status = 'done'").n, 0, 'the page\'s brand logs none of it');
  const { withBrand } = await import('../lib/brand-context.js');
  // the onboarding is the test's brief: what Vetto understood, and the website its links send to
  withBrand({ id: b.id }, () => {
    assert.equal(ex.brief().site, 'https://hongryroyalty.com');
    const e = ex.create({ name: 'Hongry Royalty', outcome: 'Buy with an email', value_each: 29 });
    const a = ex.addArm(e.id, { label: 'A · character', code: 'hr_brief_a' });
    assert.equal(one('SELECT target FROM tracked_links WHERE id = ?', a.link_id).target, 'https://hongryroyalty.com', 'the link sends to the website from the onboarding');
  });
  run('UPDATE sessions SET brand_id = 1'); run('UPDATE users SET last_brand_id = 1 WHERE id = 1');
});

test('without JavaScript, Add a brand still works: the brand opens and its onboarding is its own page', async () => {
  const r = await post('/onboarding/new-brand', {});
  assert.equal(r.status, 302);
  assert.equal(new URL(r.headers.get('location'), base).pathname, '/onboarding/brand');
  const b = one('SELECT * FROM brands ORDER BY id DESC LIMIT 1');
  assert.match(b.slug, /^new-/);
  const p = await fetch(`${base}/onboarding/brand`, { redirect: 'manual', headers: { cookie } });
  assert.equal(p.status, 200);
  assert.match(await p.text(), /id="onb-data"/);
  run('UPDATE sessions SET brand_id = 1'); run('UPDATE users SET last_brand_id = 1 WHERE id = 1');
});
