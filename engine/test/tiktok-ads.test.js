// TikTok Ads in plan-only mode (lib/tiktok-ads.js, routes/units.js /units/:id/ad-plan, system/TIKTOK-ADS.md).
// A unit with two finished pieces, one of them posted, and an ad set whose first split test runs on both. The plan is
// built and shown; nothing reaches TikTok: any call to the API for Business fails the test. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-ads-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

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

// Where a piece's post id will live is still open (TIKTOK-ADS.md section 9); the test gives it one.
addColumn('productions', 'tiktok_video_id', 'TEXT');
addColumn('productions', 'tiktok_share_url', 'TEXT');
const itemId = Number(run(`INSERT INTO radar_items (brand_id, url, why, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'test', ?, 'done')`,
  JSON.stringify({ format_name: 'Swipe walk', adaptations: [{ title: 'Walk', hook: 'one swipe', beats: 'walk', why: 'pain' }] })).lastInsertRowid);
const prod = cols => { const k = Object.keys(cols); return Number(run(`INSERT INTO productions (brand_id, ${k.join(', ')}) VALUES (1, ${k.map(() => '?').join(', ')})`, ...Object.values(cols)).lastInsertRowid); };
const video = f => JSON.stringify([{ kind: 'video', file: f, label: 'Video 9:16' }]);
const P1 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Posted cut', status: 'done', outputs: video('a.mp4'), tiktok_video_id: '7300000000000000001',
  tiktok_share_url: 'https://www.tiktok.com/@feedmeplzthanks/video/7300000000000000001' });
const P2 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Second cut', status: 'done', outputs: video('b.mp4'), tiktok_video_id: '7300000000000000002',
  tiktok_share_url: 'https://www.tiktok.com/@weareextremelyhongry/video/7300000000000000002' });
// Posted on an account the Business Center has not linked.
const P4 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Frank cut', status: 'done', outputs: video('d.mp4'), tiktok_video_id: '7300000000000000004',
  tiktok_share_url: 'https://www.tiktok.com/@frankmay/video/7300000000000000004' });
const P3 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Not posted', status: 'done', outputs: video('c.mp4') });

const ad = (use, extra = {}) => ({ funnel: 'MOFU', objective: 'app installs', angle: 'pain', hook: `hook on #${use}`, primary_text: 'p', headline: 'h', cta_button: 'Download',
  voucher: null, creative: { use, spark: true }, test: { variable: 'hook', against: 'the organic post', metric: 'hook rate' }, ...extra });
const setRow = (data) => Number(run(`INSERT INTO ad_suggestions (brand_id, radar_item_id, status, count, data, mode, finished_at) VALUES (1, ?, 'done', ?, ?, 'demo', CURRENT_TIMESTAMP)`,
  itemId, data.ads.length, JSON.stringify(data)).lastInsertRowid);
// The ads as lib/claude.js cleanAds keeps them, as a real set stores them.
const DATA = cleanAds({ ads: [ad(P1), ad(P2, { creative: { use: P2, spark: false } }), ad('new', { creative: { use: 'new', brief: 'a screen recording' } }), ad(P3), ad(P4)],
  plan: { first: [1, 2], why: 'two hooks, one body', order: [3, 4] } }, { pieces: [P1, P2, P3, P4].map(id => ({ id, finished: true, ai: false })) });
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

test('the plan: one paused Smart+ campaign, equal paused ad groups and paused Spark Ads on the posted pieces', () => {
  const plan = tta.build(ads.unit(itemId), setOf(SET), { daily: 30, days: 5, cap: 500, start: new Date('2026-10-10T00:00:00Z') });
  assert.equal(plan.dry_run, true);
  assert.equal(plan.sends, false);
  assert.deepEqual(plan.test.ads, [1, 2]);
  assert.deepEqual(plan.blockers, []);
  assert.equal(plan.identity, 'BC_AUTH_TT', 'the linked accounts need no post code');
  const by = (step, p) => plan.requests.filter(r => r.step === step && (!p || r.path === p));
  assert.equal(plan.requests[0].step, 'find', 'it looks for the key before it creates anything');
  assert.equal(plan.requests[0].path, '/smart_plus/campaign/get/');
  assert.equal(plan.requests[0].query.filtering.campaign_name, plan.name);
  assert.ok(plan.name.includes(plan.key));
  assert.ok(!plan.requests.some(r => /^\/(campaign|adgroup|ad)\/create\/$/.test(r.path)), 'no legacy manual endpoint');

  const [campaign] = by('create', '/smart_plus/campaign/create/');
  assert.equal(campaign.body.objective_type, 'APP_PROMOTION');
  assert.equal(campaign.body.app_promotion_type, 'APP_INSTALL');
  assert.equal(campaign.body.budget_optimize_on, false, 'no campaign budget: the ad groups keep equal budgets');
  assert.equal(campaign.body.budget_mode, 'BUDGET_MODE_INFINITE');
  assert.match(campaign.body.request_id, /^\d+$/, 'a 64-bit request_id makes a retry run once');
  const groups = by('create', '/smart_plus/adgroup/create/');
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map(g => [g.body.budget_mode, g.body.budget]), [['BUDGET_MODE_DYNAMIC_DAILY_BUDGET', 30], ['BUDGET_MODE_DYNAMIC_DAILY_BUDGET', 30]]);
  assert.deepEqual(groups.map(g => [g.body.schedule_start_time, g.body.schedule_end_time])[0], ['2026-10-10 00:00:00', '2026-10-15 00:00:00']);
  assert.deepEqual(groups[0].body.targeting_spec, { location_ids: ['2750405'] }, 'the Netherlands');
  assert.deepEqual([groups[0].body.promotion_type, groups[0].body.app_id, groups[0].body.optimization_goal], ['APP_IOS', '7690876184833474612', 'INSTALL']);
  assert.equal(new Set([campaign, ...groups].map(r => r.body.request_id)).size, 3, 'each create has its own request_id');
  const sparks = by('create', '/smart_plus/ad/create/');
  const infos = sparks.map(s => s.body.creative_list[0].creative_info);
  assert.deepEqual(infos.map(c => c.tiktok_item_id), ['7300000000000000001', '7300000000000000002']);
  assert.deepEqual(infos.map(c => c.identity_id), ['7b83c261-b4fb-53db-bb27-2fa0de22898f', '8400189e-8dfc-5711-a885-886261832515'], 'each post runs on its own account');
  for (const [k, s] of sparks.entries()) {
    const c = infos[k];
    assert.equal(c.identity_type, 'BC_AUTH_TT');
    assert.equal(c.identity_authorized_bc_id, '7677533796392271888');
    assert.equal(c.ad_format, 'SINGLE_VIDEO');
    assert.equal(s.body.ad_configuration.call_to_action_id, '{{CTA portfolio id}}', 'a Spark Ad on TikTok takes a CTA portfolio');
    assert.ok(!('ad_text_list' in s.body) && !('video_info' in c) && !('call_to_action_list' in s.body), 'a Spark Ad runs on the post: no ad text, no upload');
  }
  const [button] = by('button');
  assert.equal(button.path, '/creative/portfolio/create/');
  assert.deepEqual(button.body.portfolio_content.map(x => x.asset_content), ['Download now']);
  for (const r of plan.requests.filter(x => x.step === 'create')) assert.equal(r.body.operation_status, 'DISABLE', `${r.path} is created paused`);
  assert.equal(by('authorize').length, 0, 'no post codes with a Business Center identity');
  assert.deepEqual(by('read').map(r => r.path), ['/smart_plus/campaign/get/', '/smart_plus/adgroup/get/', '/smart_plus/ad/get/']);
  assert.equal(plan.turn_on.at(-1).path, '/smart_plus/campaign/status/update/', 'the campaign is turned on last');
  assert.equal(plan.turn_on.at(-1).body.operation_status, 'ENABLE');
  assert.ok(plan.turn_on[0].body.smart_plus_ad_ids);
  assert.ok(!plan.requests.some(r => r.body?.operation_status === 'ENABLE'), 'nothing in the plan turns anything on');
  assert.equal(plan.rollback[0].body.operation_status, 'DISABLE', 'the rollback stops the spend first');

  assert.deepEqual(plan.budget, { currency: 'EUR', daily_per_ad_group: 30, ad_groups: 2, days: 5, ceiling: 300, cap: 500, within_cap: true });
  assert.deepEqual([plan.before.spend_per_day, plan.after.spend_per_day, plan.after.ads], [0, 0, 2]);
  assert.equal(plan.approver.name, 'Dumitru');
  assert.equal(plan.approver.role, 'admin');
  assert.equal(plan.advertiser, null);
  assert.ok(plan.notes.some(x => /ad account is not chosen/.test(x)));
  assert.ok(plan.notes.some(x => /measurement partner/.test(x)));
  assert.ok(plan.notes.some(x => /Ad 2 was not marked Spark/.test(x)));
  assert.ok(plan.checks.some(x => /Display API video id/.test(x)));
  assert.ok(plan.checks.some(x => /minimum daily budget in EUR/.test(x)));

  const chosen = tta.build(ads.unit(itemId), setOf(SET), { daily: 30, days: 5, advertiserId: '7677533817220186113' });
  assert.equal(chosen.advertiser, 'MIH AI BV');
  assert.equal(chosen.requests[0].query.advertiser_id, '7677533817220186113');
});

// Brand 1's plan, captured before the ads account moved into the kit (PR3). The kit must give the same JSON.
const GOLDEN = path.join(import.meta.dirname, 'fixtures', 'tiktok-ads-brand1-build.json');
test('brand 1 build is unchanged', () => {
  const opts = { start: new Date('2026-10-10T00:00:00Z') };
  const plans = {
    install: tta.build(ads.unit(itemId), setOf(SET), { ...opts, daily: 30, days: 5, cap: 500 }),
    chosen: tta.build(ads.unit(itemId), setOf(SET), { ...opts, advertiserId: '7677533817220186113' }),
    traffic: tta.build(ads.unit(itemId), setOf(setRow({ ads: DATA.ads.map(x => ({ ...x, objective: 'traffic' })), plan: { first: [1, 2], why: '', order: [] } })), opts),
  };
  assert.deepEqual(JSON.parse(JSON.stringify(plans)), JSON.parse(fs.readFileSync(GOLDEN, 'utf8')));
});

test('the key and the blockers: the same plan gives the same key, and a piece without a post id, an unlinked account, a high budget or a new creative are named', () => {
  const u = ads.unit(itemId);
  const a = tta.build(u, setOf(SET), { daily: 30, days: 5 });
  assert.equal(tta.build(u, setOf(SET), { daily: 30, days: 5 }).key, a.key);
  assert.equal(tta.build(u, setOf(SET), { daily: 30, days: 5 }).requests.find(r => r.step === 'create').body.request_id,
    a.requests.find(r => r.step === 'create').body.request_id, 'the same plan sends the same request_id');
  assert.notEqual(tta.build(u, setOf(SET), { daily: 31, days: 5 }).key, a.key, 'a new budget is a new plan');

  const other = setRow({ ads: DATA.ads, plan: { first: [3, 4], why: '', order: [] } });
  const b = tta.build(u, setOf(other), { daily: 50, days: 10, cap: 200, identity: 'TT_USER' });
  assert.ok(b.skipped.some(x => /Ad 3: a new creative/.test(x)));
  assert.ok(b.blockers.some(x => new RegExp(`piece #${P3} has no TikTok post id`).test(x)));
  assert.ok(b.blockers.some(x => /needs 2 Spark Ads/.test(x)));
  assert.ok(b.blockers.some(x => /above the cap/.test(x)), '50 × 1 × 10 is above 200');
  const [spark] = b.requests.filter(r => r.path === '/smart_plus/ad/create/');
  assert.equal(spark.body.creative_list[0].creative_info.tiktok_item_id, `{{post id of piece #${P3}}}`);
  assert.ok(!('identity_authorized_bc_id' in spark.body.creative_list[0].creative_info), 'no Business Center with TT_USER');

  const frank = setRow({ ads: DATA.ads, plan: { first: [1, 5], why: '', order: [] } });
  const c = tta.build(u, setOf(frank), { daily: 30, days: 5 });
  assert.ok(c.blockers.some(x => /Ad 5: @frankmay is not linked to the ad account/.test(x)), 'an account the Business Center has not linked is named');

  const codes = tta.build(u, setOf(SET), { daily: 30, days: 5, identity: 'AUTH_CODE' });
  assert.equal(codes.requests.filter(r => r.step === 'authorize').length, 2, 'one post code per piece with AUTH_CODE');
  assert.equal(codes.requests.find(r => r.step === 'authorize').path, '/tt_video/authorize/');

  const traffic = setRow({ ads: DATA.ads.map(x => ({ ...x, objective: 'traffic' })), plan: { first: [1, 2], why: '', order: [] } });
  const t = tta.build(u, setOf(traffic), { daily: 30, days: 5 });
  const tc = t.requests.find(r => r.path === '/smart_plus/campaign/create/');
  assert.deepEqual([tc.body.objective_type, tc.body.sales_destination], ['WEB_CONVERSIONS', 'WEBSITE'], 'Smart+ has no TRAFFIC objective');
  assert.ok(t.requests.find(r => r.path === '/smart_plus/ad/create/').body.landing_page_url_list[0].landing_page_url.includes('feedmeplzthanks.com/link'));

  assert.deepEqual(tta.build(u, setOf(SET), { daily: 20 }).blockers, [], '20 a day ran in Oct 2026');
  assert.ok(tta.build(u, setOf(SET), { daily: 19 }).blockers.some(x => /at least 20/.test(x)));
});

test('the report pull needs a brand with an ads connection', async () => {
  await assert.rejects(() => tta.pullReport(1), { message: tta.NOT_ENABLED });
  assert.equal(tta.NOT_ENABLED, 'Not enabled: needs the server and an approved TikTok Ads app');
});

test('report rows become metric_snapshots rows with source tiktok_ads, and the hook rate reads them', () => {
  const req = tta.reportRequest({ adIds: ['111'], from: '2026-10-10', to: '2026-10-15' });
  assert.equal(req.path, '/report/integrated/get/');
  assert.deepEqual([req.query.report_type, req.query.data_level, req.query.dimensions], ['BASIC', 'AUCTION_AD', ['ad_id']]);
  for (const m of ['impressions', 'clicks', 'ctr', 'spend', 'cost_per_conversion', 'video_play_actions', 'video_watched_2s', 'video_watched_6s']) assert.ok(req.query.metrics.includes(m), m);

  const sprint = Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (1, 1, 'x')`).lastInsertRowid);
  const concept = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source) VALUES (1, ?, 'h', 'test')`, sprint).lastInsertRowid);
  const variant = Number(run(`INSERT INTO variants (brand_id, sprint_id, concept_id, channel, label) VALUES (1, ?, ?, 'TikTok Ads', 'A')`, sprint, concept).lastInsertRowid);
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
  assert.match(unitPage.text, new RegExp(`href="/units/${itemId}/ad-plan\\?set=\\d+">Ad plan</a> The TikTok Ads requests for this split test, all paused. Nothing is sent.`));

  const r = await get(`/units/${itemId}/ad-plan?set=${SET}`);
  assert.equal(r.status, 200);
  for (const want of ['Ad plan', 'nothing is sent', 'as a dry run', 'ENGINE_TIKTOK_ADS_TOKEN', 'Upgraded Smart+', 'POST /smart_plus/campaign/create/', 'POST /smart_plus/adgroup/create/', 'POST /smart_plus/ad/create/',
    'GET /smart_plus/campaign/get/', 'POST /creative/portfolio/create/', 'The button, once per ad account', 'not chosen yet',
    '7300000000000000001', '&quot;operation_status&quot;: &quot;DISABLE&quot;', 'Rollback', 'Turn on, after approval', 'Dumitru', 'Idempotency key', 'To check:']) {
    assert.ok(r.text.includes(want), want);
  }
  assert.doesNotMatch(r.text, /<form method="post"[^>]*ad-plan/, 'without the TikTok Ads token the page sends nothing');
  assert.match((await get(`/units/${itemId}/ad-plan`, false)).location, /^\/login/);
  const empty = Number(run(`INSERT INTO radar_items (brand_id, url, why) VALUES (1, 'https://www.tiktok.com/@e/video/2', 'empty')`).lastInsertRowid);
  assert.match((await get(`/units/${empty}/ad-plan`)).text, /No ad suggestions yet/);
  assert.equal((await get('/units/999999/ad-plan')).status, 404);
});

test('another brand plans with its own kit: its locations, its currency, its name, and no other brand\'s ad account', async () => {
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  const u = ads.unit(itemId), set = setOf(SET);   // brand 1's unit and set, planned under the other brand's kit
  await withTestBrand(() => {
    const plan = tta.build(u, set, { daily: 30, days: 5 });
    const [group] = plan.requests.filter(r => r.path === '/smart_plus/adgroup/create/');
    assert.deepEqual(group.body.targeting_spec, { location_ids: ['2276'] });
    assert.equal(plan.budget.currency, 'USD');
    assert.ok(plan.name.startsWith('Test Brand · unit'), plan.name);
    assert.ok(plan.checks.some(x => /minimum daily budget in USD/.test(x)));
    assert.equal(plan.advertiser, null);
    assert.ok(plan.blockers.includes(tta.NO_ADVERTISER));
    assert.deepEqual(Object.keys(tta.accountOf().advertisers), []);
  });
});
