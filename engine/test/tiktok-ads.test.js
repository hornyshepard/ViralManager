// TikTok Ads in plan-only mode (lib/tiktok-ads.js, routes/units.js /units/:id/ad-plan, system/TIKTOK-ADS.md).
// A unit with two finished pieces, one of them posted, and an ad set whose first split test runs on both. The plan is
// built and shown; nothing reaches TikTok: any call to the API for Business fails the test. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-ads-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '',
  TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const tiktokCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (/tiktok/i.test(String(url))) { tiktokCalls.push(String(url)); throw new Error('no TikTok call in this test'); }
  return realFetch(url, opts);
};

const { createApp } = await import('../server.js');
const { run, addColumn } = await import('../lib/db.js');
const ads = await import('../lib/ads.js');
const tta = await import('../lib/tiktok-ads.js');
const { cleanAds } = await import('../lib/claude.js');
const { latestMetrics, rate } = await import('../lib/evaluate.js');

// Where a piece's post id will live is still open (TIKTOK-ADS.md section 8); the test gives it one.
addColumn('productions', 'tiktok_video_id', 'TEXT');
const itemId = Number(run(`INSERT INTO radar_items (url, why, analysis, analysis_status) VALUES ('https://www.tiktok.com/@a/video/1', 'test', ?, 'done')`,
  JSON.stringify({ format_name: 'Swipe walk', adaptations: [{ title: 'Walk', hook: 'one swipe', beats: 'walk', why: 'pain' }] })).lastInsertRowid);
const prod = cols => { const k = Object.keys(cols); return Number(run(`INSERT INTO productions (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`, ...Object.values(cols)).lastInsertRowid); };
const video = f => JSON.stringify([{ kind: 'video', file: f, label: 'Video 9:16' }]);
const P1 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Posted cut', status: 'done', outputs: video('a.mp4'), tiktok_video_id: '7300000000000000001' });
const P2 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Second cut', status: 'done', outputs: video('b.mp4'), tiktok_video_id: '7300000000000000002' });
const P3 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Not posted', status: 'done', outputs: video('c.mp4') });

const ad = (use, extra = {}) => ({ funnel: 'MOFU', objective: 'app installs', angle: 'pain', hook: `hook on #${use}`, primary_text: 'p', headline: 'h', cta_button: 'Download',
  voucher: null, creative: { use, spark: true }, test: { variable: 'hook', against: 'the organic post', metric: 'hook rate' }, ...extra });
const setRow = (data) => Number(run(`INSERT INTO ad_suggestions (radar_item_id, status, count, data, mode, finished_at) VALUES (?, 'done', ?, ?, 'demo', CURRENT_TIMESTAMP)`,
  itemId, data.ads.length, JSON.stringify(data)).lastInsertRowid);
// The ads as lib/claude.js cleanAds keeps them, as a real set stores them.
const DATA = cleanAds({ ads: [ad(P1), ad(P2, { creative: { use: P2, spark: false } }), ad('new', { creative: { use: 'new', brief: 'a screen recording' } }), ad(P3)],
  plan: { first: [1, 2], why: 'two hooks, one body', order: [3, 4] } }, { pieces: [P1, P2, P3].map(id => ({ id, finished: true, ai: false })) });
const SET = setRow(DATA);
const setOf = id => ({ id, data: JSON.parse(ads.get(id).data) });

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); assert.deepEqual(tiktokCalls, [], 'nothing was sent to TikTok'); });
const get = async (u, withCookie = true) => { const r = await fetch(base + u, { redirect: 'manual', headers: withCookie ? { cookie } : {} }); return { status: r.status, text: await r.text(), location: r.headers.get('location') }; };

test('the plan: one paused campaign, equal paused ad groups and paused Spark Ads on the posted pieces', () => {
  const plan = tta.build(ads.unit(itemId), setOf(SET), { daily: 30, days: 5, cap: 500, start: new Date('2026-10-10T00:00:00Z') });
  assert.equal(plan.dry_run, true);
  assert.equal(plan.sends, false);
  assert.deepEqual(plan.test.ads, [1, 2]);
  assert.deepEqual(plan.blockers, []);
  const by = (step, p) => plan.requests.filter(r => r.step === step && (!p || r.path === p));
  assert.equal(plan.requests[0].step, 'find', 'it looks for the key before it creates anything');
  assert.equal(plan.requests[0].query.filtering.campaign_name, plan.name);
  assert.ok(plan.name.includes(plan.key));

  const [campaign] = by('create', '/campaign/create/');
  assert.equal(campaign.body.objective_type, 'APP_PROMOTION');
  assert.equal(campaign.body.app_promotion_type, 'APP_INSTALL');
  assert.equal(campaign.body.budget_mode, 'BUDGET_MODE_INFINITE', 'no campaign budget: the ad groups keep equal budgets');
  const groups = by('create', '/adgroup/create/');
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map(g => [g.body.budget_mode, g.body.budget]), [['BUDGET_MODE_DAY', 30], ['BUDGET_MODE_DAY', 30]]);
  assert.deepEqual(groups.map(g => [g.body.schedule_start_time, g.body.schedule_end_time])[0], ['2026-10-10 00:00:00', '2026-10-15 00:00:00']);
  const sparks = by('create', '/ad/create/');
  assert.deepEqual(sparks.map(s => s.body.creatives[0].tiktok_item_id), ['7300000000000000001', '7300000000000000002']);
  for (const s of sparks) {
    const c = s.body.creatives[0];
    assert.equal(c.identity_type, 'AUTH_CODE');
    assert.equal(c.ad_format, 'SINGLE_VIDEO');
    assert.equal(c.call_to_action, 'DOWNLOAD_NOW');
    assert.ok(!('ad_text' in c) && !('video_id' in c), 'a Spark Ad runs on the post: no ad text, no upload');
  }
  for (const r of plan.requests.filter(x => x.step === 'create')) assert.equal(r.body.operation_status, 'DISABLE', `${r.path} is created paused`);
  assert.equal(by('authorize').length, 2, 'one post code per piece with AUTH_CODE');
  assert.deepEqual(by('read').map(r => r.path), ['/campaign/get/', '/adgroup/get/', '/ad/get/']);
  assert.equal(plan.turn_on.at(-1).path, '/campaign/status/update/', 'the campaign is turned on last');
  assert.equal(plan.turn_on.at(-1).body.operation_status, 'ENABLE');
  assert.ok(!plan.requests.some(r => r.body?.operation_status === 'ENABLE'), 'nothing in the plan turns anything on');
  assert.equal(plan.rollback[0].body.operation_status, 'DISABLE', 'the rollback stops the spend first');

  assert.deepEqual(plan.budget, { currency: 'EUR', daily_per_ad_group: 30, ad_groups: 2, days: 5, ceiling: 300, cap: 500, within_cap: true });
  assert.deepEqual([plan.before.spend_per_day, plan.after.spend_per_day, plan.after.ads], [0, 0, 2]);
  assert.equal(plan.approver.name, 'Dumitru');
  assert.equal(plan.approver.role, 'admin');
  assert.ok(plan.notes.some(x => /Ad 2 was not marked Spark/.test(x)));
  assert.ok(plan.checks.some(x => /Display API video id/.test(x)));
  assert.ok(plan.checks.some(x => /Apply an authorization code/.test(x)));
});

test('the key and the blockers: the same plan gives the same key, and a piece without a post id, a high budget or a new creative are named', () => {
  const u = ads.unit(itemId);
  const a = tta.build(u, setOf(SET), { daily: 30, days: 5 });
  assert.equal(tta.build(u, setOf(SET), { daily: 30, days: 5 }).key, a.key);
  assert.notEqual(tta.build(u, setOf(SET), { daily: 31, days: 5 }).key, a.key, 'a new budget is a new plan');

  const other = setRow({ ads: DATA.ads, plan: { first: [3, 4], why: '', order: [] } });
  const b = tta.build(u, setOf(other), { daily: 50, days: 10, cap: 200, identity: 'BC_AUTH_TT' });
  assert.ok(b.skipped.some(x => /Ad 3: a new creative/.test(x)));
  assert.ok(b.blockers.some(x => new RegExp(`piece #${P3} has no TikTok post id`).test(x)));
  assert.ok(b.blockers.some(x => /needs 2 Spark Ads/.test(x)));
  assert.ok(b.blockers.some(x => /above the cap/.test(x)), '50 × 1 × 10 is above 200');
  const [spark] = b.requests.filter(r => r.path === '/ad/create/');
  assert.equal(spark.body.creatives[0].tiktok_item_id, `{{post id of piece #${P3}}}`);
  assert.equal(spark.body.creatives[0].identity_authorized_bc_id, '{{Business Center id}}');
  assert.equal(b.requests.filter(r => r.step === 'authorize').length, 0, 'no post codes with a Business Center identity');
  assert.ok(tta.build(u, setOf(SET), { daily: 20 }).blockers.some(x => /above 20/.test(x)));
});

test('sending is not enabled', () => {
  assert.throws(() => tta.send(), { message: tta.NOT_ENABLED });
  assert.throws(() => tta.pullReport(), { message: tta.NOT_ENABLED });
  assert.equal(tta.NOT_ENABLED, 'Not enabled: needs the server and an approved TikTok Ads app');
});

test('report rows become metric_snapshots rows with source tiktok_ads, and the hook rate reads them', () => {
  const req = tta.reportRequest({ adIds: ['111'], from: '2026-10-10', to: '2026-10-15' });
  assert.equal(req.path, '/report/integrated/get/');
  assert.deepEqual([req.query.report_type, req.query.data_level, req.query.dimensions], ['BASIC', 'AUCTION_AD', ['ad_id']]);
  for (const m of ['impressions', 'clicks', 'ctr', 'spend', 'cost_per_conversion', 'video_play_actions', 'video_watched_2s', 'video_watched_6s']) assert.ok(req.query.metrics.includes(m), m);

  const sprint = Number(run(`INSERT INTO sprints (number, core_message) VALUES (1, 'x')`).lastInsertRowid);
  const concept = Number(run(`INSERT INTO concepts (sprint_id, hook, source) VALUES (?, 'h', 'test')`, sprint).lastInsertRowid);
  const variant = Number(run(`INSERT INTO variants (sprint_id, concept_id, channel, label) VALUES (?, ?, 'TikTok Ads', 'A')`, sprint, concept).lastInsertRowid);
  const rows = [
    { dimensions: { ad_id: '111' }, metrics: { impressions: '10,000', clicks: '150', ctr: '1.50', spend: '42.75', conversion: '12', cost_per_conversion: '3.56',
      video_play_actions: '9000', video_watched_2s: '3100', video_watched_6s: '1200', likes: '80', comments: '-', shares: '9' } },
    { dimensions: { ad_id: '999' }, metrics: { impressions: '5' } },
    { metrics: {} },
  ];
  const { snapshots, skipped } = tta.toSnapshots(rows, new Map([['111', variant]]));
  assert.deepEqual(skipped, ['999', '(no ad_id)'], 'an unknown ad is skipped, never guessed');
  assert.deepEqual(snapshots[0], { variant_id: variant, source: 'tiktok_ads', impressions: 10000, views: 9000, views_2s: 3100, likes: 80, comments: null,
    shares: 9, saves: null, clicks: 150, results: 12, spend: 42.75 });
  assert.equal(tta.saveSnapshots(snapshots).length, 1);
  const m = latestMetrics(variant);
  assert.equal(rate(m, 'hook_rate').value, 0.31);
  assert.equal(rate(m, 'ctr').value, 0.015);
});

test('the unit page links the dry run, and the plan page shows the requests and needs a login', async () => {
  const unitPage = await get(`/units/${itemId}`);
  assert.equal(unitPage.status, 200);
  assert.match(unitPage.text, new RegExp(`href="/units/${itemId}/ad-plan\\?set=\\d+">Ad plan \\(dry run\\)`));

  const r = await get(`/units/${itemId}/ad-plan?set=${SET}`);
  assert.equal(r.status, 200);
  for (const want of ['Ad plan (dry run)', 'nothing is sent', 'POST /campaign/create/', 'POST /adgroup/create/', 'POST /ad/create/', 'GET /campaign/get/',
    '7300000000000000001', '&quot;operation_status&quot;: &quot;DISABLE&quot;', 'Rollback', 'Turn on, after approval', 'Dumitru', 'Idempotency key', 'To check:']) {
    assert.ok(r.text.includes(want), want);
  }
  assert.doesNotMatch(r.text, /<form[^>]*ad-plan/, 'the page has no form: it is read-only');
  assert.match((await get(`/units/${itemId}/ad-plan`, false)).location, /^\/login/);
  const empty = Number(run(`INSERT INTO radar_items (url, why) VALUES ('https://www.tiktok.com/@e/video/2', 'empty')`).lastInsertRowid);
  assert.match((await get(`/units/${empty}/ad-plan`)).text, /No ad suggestions yet/);
  assert.equal((await get('/units/999999/ad-plan')).status, 404);
});
