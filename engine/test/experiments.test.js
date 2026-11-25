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

test('each test is its own brand: Add a brand makes one you own, opens it and sends you through its whole onboarding', async () => {
  const before = one('SELECT COUNT(*) AS n FROM brands').n;
  const r = await post('/onboarding/new-brand', {});
  assert.equal(r.status, 302);
  assert.equal(new URL(r.headers.get('location'), base).pathname, '/onboarding/brand');
  assert.equal(one('SELECT COUNT(*) AS n FROM brands').n, before + 1);
  const b = one('SELECT * FROM brands ORDER BY id DESC LIMIT 1');
  assert.match(b.slug, /^new-/);
  assert.equal(b.onboarded_at, null);
  assert.equal(one('SELECT role FROM memberships WHERE user_id = 1 AND brand_id = ?', b.id).role, 'owner');
  // it opens like In focus: the reeded glass already down over your brands, the step as a sheet, no Heatmap
  assert.equal(new URL(r.headers.get('location'), base).searchParams.get('in'), 'focus');
  const onbPage = await (await fetch(`${base}/onboarding/brand?in=focus`, { headers: { cookie } })).text();
  assert.match(onbPage, /class="onb-page onb-focus"/);
  assert.match(onbPage, /class="lf-reeds is-down"/);
  assert.match(onbPage, /<ul class="onb-shelf"[^>]*>[\s\S]*FeedMe[\s\S]*New brand/);
  assert.doesNotMatch(onbPage, /onboarding-glass\.js|class="onb-stage"/);
  assert.match(await (await fetch(`${base}/onboarding/brand`, { headers: { cookie } })).text(), /class="lf-reeds"/, 'opened another way, the glass drops here');
  // any page now goes to the brand onboarding first, as for an invited newcomer
  const home = await fetch(`${base}/`, { redirect: 'manual', headers: { cookie, accept: 'text/html' } });
  assert.match(home.headers.get('location') || '', /\/onboarding\/brand/);
  const { withBrand } = await import('../lib/brand-context.js');
  // the onboarding is the test's brief: what Vetto understood, and the website its links send to
  run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, 'understood', ?), (?, 'link', 'hongryroyalty.com')`,
    b.id, JSON.stringify([{ key: 'what', label: 'What you sell', text: 'Merch for people who are always hungry', by: 'vetto' }]), b.id);
  withBrand({ id: b.id }, () => {
    assert.deepEqual(ex.brief(), { lines: [{ key: 'what', label: 'What you sell', text: 'Merch for people who are always hungry', by: 'vetto' }], site: 'https://hongryroyalty.com' });
    const e = ex.create({ name: 'Hongry Royalty', outcome: 'Buy with an email', value_each: 29 });
    const a = ex.addArm(e.id, { label: 'A · character', code: 'hr_brief_a' });
    assert.equal(one('SELECT target FROM tracked_links WHERE id = ?', a.link_id).target, 'https://hongryroyalty.com', 'the link sends to the website from the onboarding');
  });
  run('UPDATE sessions SET brand_id = 1'); run('UPDATE users SET last_brand_id = 1 WHERE id = 1');
});
