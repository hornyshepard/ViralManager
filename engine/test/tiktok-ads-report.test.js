// The paid pull (lib/tiktok-ads.js pullReport): the report call's parameters, the token only in the header, a second pull
// updating and never duplicating, missing fields as null, boosted posts, and a TikTok error code inside a 200 answer.
// Every test stubs globalThis.fetch; nothing reaches TikTok.
import './as-feedme.js';
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-report-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const store = await import('../lib/tiktok-store.js');
const conns = await import('../lib/connections.js');
const tta = await import('../lib/tiktok-ads.js');
createApp();
after(() => fs.rmSync(dir, { recursive: true, force: true }));
run(`INSERT INTO brands (slug, name) VALUES ('second', 'Second')`);
const B1 = 1, B2 = Number(one(`SELECT id FROM brands WHERE slug = 'second'`).id);
const TOKEN = 'secret-token-value-123';
const NOW = new Date('2026-11-10T12:00:00Z');
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });

let calls;
const answer = (list, extra = {}) => ({ code: 0, message: 'OK', data: { list, page_info: { page: 1, total_page: 1, ...extra } } });
const stub = respond => { calls = []; globalThis.fetch = async (url, opts = {}) => { const u = new URL(url); calls.push({ url: u, headers: opts.headers || {}, method: opts.method || 'GET' }); const body = respond(u, calls.length); return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }; }; };
const row = (ad, day, m = {}) => ({ dimensions: { ad_id: ad, stat_time_day: `${day} 00:00:00` }, metrics: { ad_name: `Ad ${ad}`, campaign_name: 'C1', objective_type: 'APP_PROMOTION', currency: 'EUR', impressions: '1,000', clicks: '20', spend: '12.50', video_play_actions: '600', video_watched_2s: '400', video_watched_6s: '150', reach: '800', likes: '10', comments: '2', shares: '1', ...m } });
const days = b => all('SELECT * FROM paid_ad_days WHERE brand_id = ? ORDER BY ad_id, day', b);

beforeEach(() => {
  run('DELETE FROM paid_ad_days'); run('DELETE FROM tiktok_videos'); run('DELETE FROM brand_connections');
  conns.saveConnection(B1, 'tiktok_ads', { config: { advertiser_ids: ['111'] }, secret: TOKEN });
});

test('the call carries the right parameters and the token only in the header', async () => {
  stub(() => answer([row('a1', '2026-11-09')]));
  await tta.pullReport(B1, { now: NOW });
  assert.equal(calls.length, 1);
  const { url, headers } = calls[0];
  assert.equal(url.origin + url.pathname, 'https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/');
  const p = url.searchParams;
  assert.equal(p.get('advertiser_id'), '111');
  assert.equal(p.get('report_type'), 'BASIC');
  assert.equal(p.get('data_level'), 'AUCTION_AD');
  assert.deepEqual(JSON.parse(p.get('dimensions')), ['ad_id', 'stat_time_day']);
  assert.equal(p.get('start_date'), '2026-10-14', '28 days up to and including 2026-11-10');
  assert.equal(p.get('end_date'), '2026-11-10');
  assert.equal(p.get('page'), '1');
  assert.ok(JSON.parse(p.get('metrics')).includes('video_watched_6s'));
  assert.equal(headers['Access-Token'], TOKEN);
  assert.ok(!url.href.includes(TOKEN), 'never in the URL');
  const r = days(B1)[0];
  assert.deepEqual([r.platform, r.ad_id, r.day, r.impressions, r.clicks, r.spend, r.currency, r.source, r.objective], ['tiktok', 'a1', '2026-11-09', 1000, 20, 12.5, 'EUR', 'api', 'app']);
  assert.deepEqual([r.reach, r.video_views, r.video_watched_2s, r.video_watched_6s, r.likes, r.comments, r.shares], [800, 600, 400, 150, 10, 2, 1]);
  assert.equal(conns.getConnection(B1, 'tiktok_ads').last_error, null);
  assert.equal(conns.health(conns.getConnection(B1, 'tiktok_ads')), 'ok');
});

test('every advertiser is pulled and every page is read', async () => {
  conns.saveConnection(B1, 'tiktok_ads', { config: { advertiser_ids: ['111', '222'] }, secret: TOKEN });
  stub(u => answer([row(`${u.searchParams.get('advertiser_id')}-${u.searchParams.get('page')}`, '2026-11-09')], { page: Number(u.searchParams.get('page')), total_page: 2 }));
  const out = await tta.pullReport(B1, { now: NOW });
  assert.equal(calls.length, 4);
  assert.deepEqual(days(B1).map(r => r.ad_id), ['111-1', '111-2', '222-1', '222-2']);
  assert.equal(out.rows, 4);
});

test('a second pull updates the days and never duplicates, and the last 3 days are pulled again', async () => {
  stub(() => answer([row('a1', '2026-11-08'), row('a1', '2026-11-09')]));
  await tta.pullReport(B1, { now: NOW });
  stub(() => answer([row('a1', '2026-11-08', { spend: '99.00' }), row('a1', '2026-11-09', { clicks: '33' })]));
  await tta.pullReport(B1, { now: new Date('2026-11-11T12:00:00Z') });
  assert.equal(calls[0].url.searchParams.get('start_date'), '2026-11-06', 'latest stored day 2026-11-09 minus 3 days');
  const d = days(B1);
  assert.equal(d.length, 2);
  assert.equal(d[0].spend, 99);
  assert.equal(d[1].clicks, 33);
});

test('fields TikTok leaves out are null, not 0; a "-" is no data', async () => {
  stub(() => answer([{ dimensions: { ad_id: 'a2', stat_time_day: '2026-11-09 00:00:00' }, metrics: { impressions: '10', clicks: '1', spend: '0.5', reach: '-', video_watched_6s: '' } }]));
  await tta.pullReport(B1, { now: NOW });
  const r = days(B1)[0];
  for (const k of ['reach', 'video_views', 'video_watched_2s', 'video_watched_6s', 'avg_play_s', 'follows', 'profile_visits', 'likes', 'shares', 'comments', 'post_id', 'conversions']) assert.equal(r[k], null, k);
  assert.equal(r.objective, 'unmapped');
});

test('a later pull that lacks a number keeps the one already stored', async () => {
  stub(() => answer([row('a1', '2026-11-09')]));
  await tta.pullReport(B1, { now: NOW });
  stub(() => answer([row('a1', '2026-11-09', { reach: '-' })]));
  await tta.pullReport(B1, { now: NOW });
  assert.equal(days(B1)[0].reach, 800);
});

test('an ad whose post is one of the brand\'s videos marks it boosted; another brand\'s video stays', async () => {
  store.upsertVideo(B1, { video_id: 'v100' });
  store.upsertVideo(B1, { video_id: 'v200' });
  store.upsertVideo(B2, { video_id: 'v300' });
  stub(() => answer([row('a1', '2026-11-09', { tiktok_item_id: 'v100' }), row('a2', '2026-11-09', { tiktok_item_id: 'v300' }), row('a3', '2026-11-09', { tiktok_item_id: 'unknown' })]));
  const out = await tta.pullReport(B1, { now: NOW });
  const boosted = b => all('SELECT video_id FROM tiktok_videos WHERE brand_id = ? AND boosted = 1', b).map(r => r.video_id);
  assert.deepEqual(boosted(B1), ['v100']);
  assert.deepEqual(boosted(B2), []);
  assert.equal(out.boosted, 1);
});

test('brand 2 never overwrites brand 1\'s ad days', async () => {
  stub(() => answer([row('a1', '2026-11-09')]));
  await tta.pullReport(B1, { now: NOW });
  conns.saveConnection(B2, 'tiktok_ads', { config: { advertiser_ids: ['999'] }, secret: 'other-token' });
  stub(() => answer([row('a1', '2026-11-09', { spend: '777' })]));
  const out2 = await tta.pullReport(B2, { now: NOW });
  assert.equal(days(B1)[0].spend, 12.5);
  assert.equal(calls[0].headers['Access-Token'], 'other-token');
  assert.equal(days(B2).length, 0, 'an ad id already owned by another brand is not taken over');
  assert.equal(out2.skipped, 1);
  assert.equal(out2.rows, 0);
  const c2 = conns.getConnection(B2, 'tiktok_ads');
  assert.equal(conns.health(c2), 'failing');
  assert.match(c2.last_error, /another brand/);
});

test('a TikTok error code inside a 200 answer is an error: nothing saved, the connection shows failing, no token in the reason', async () => {
  stub(() => ({ code: 40105, message: `Access token is invalid ${TOKEN}`, data: {} }));
  await assert.rejects(() => tta.pullReport(B1, { now: NOW }), e => !e.message.includes(TOKEN) && /40105/.test(e.message));
  assert.equal(days(B1).length, 0);
  const c = conns.getConnection(B1, 'tiktok_ads');
  assert.equal(conns.health(c), 'failing');
  assert.ok(!c.last_error.includes(TOKEN));
});

test('an HTTP failure is an error too', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 502, json: async () => ({}), text: async () => 'bad gateway' });
  await assert.rejects(() => tta.pullReport(B1, { now: NOW }), /502/);
  assert.equal(conns.health(conns.getConnection(B1, 'tiktok_ads')), 'failing');
});

test('no ads connection: not enabled, and no call', async () => {
  run('DELETE FROM brand_connections');
  stub(() => answer([]));
  assert.equal(tta.enabled(B1), false);
  await assert.rejects(() => tta.pullReport(B1, { now: NOW }), { message: tta.NOT_ENABLED });
  assert.equal(calls.length, 0);
});

test('demo mode: simulated ads on the brand\'s own videos, boosted, no fetch, and again changes nothing', async () => {
  conns.saveConnection(B1, 'tiktok_ads', { config: { demo: true, advertiser_ids: [] } });
  store.upsertVideo(B1, { video_id: 'dv1' });
  store.upsertVideo(B1, { video_id: 'dv2' });
  stub(() => { throw new Error('demo must not call TikTok'); });
  assert.equal(tta.enabled(B1), true);
  await tta.pullReport(B1, { now: NOW });
  const first = days(B1);
  assert.equal(calls.length, 0);
  assert.ok(first.length > 0 && first.every(r => r.source === 'demo' && r.ad_id.startsWith('demo-')));
  assert.deepEqual(new Set(first.map(r => r.post_id)), new Set(['dv1', 'dv2']));
  assert.equal(all('SELECT * FROM tiktok_videos WHERE brand_id = ? AND boosted = 1', B1).length, 2);
  await tta.pullReport(B1, { now: NOW });
  assert.equal(days(B1).length, first.length);
  assert.equal(conns.health(conns.getConnection(B1, 'tiktok_ads')), 'ok');
});

test('demo ads never boost a real video, and a later pull clears a flag that came from demo data', async () => {
  run('DELETE FROM metric_snapshots WHERE video_id IS NOT NULL');
  const dash = await import('../lib/tiktok-dashboard.js');
  // Two real Display videos (oldest first) and one demo video.
  for (const [id, source, at] of [['7001', 'display', '2026-10-01T10:00:00Z'], ['7002', 'display', '2026-10-02T10:00:00Z'], ['demo-x', 'demo', '2026-10-03T10:00:00Z']]) {
    store.upsertVideo(B1, { video_id: id, account_ref: 'acct', created_at: at });
    store.addSnapshot(B1, id, { source, taken_at: '2026-11-09T12:00:00Z', views: 100 });
  }
  conns.saveConnection(B1, 'tiktok_ads', { config: { demo: true, advertiser_ids: [] } });
  await tta.pullReport(B1, { now: NOW });
  const boosted = () => all('SELECT video_id FROM tiktok_videos WHERE brand_id = ? AND boosted = 1 ORDER BY video_id', B1).map(v => v.video_id);
  assert.deepEqual(boosted(), ['demo-x'], 'only the demo video');
  assert.ok(days(B1).every(r => r.post_id === null || r.post_id === 'demo-x'));
  const posts = dash.load(B1, 'all', NOW).posts;
  assert.ok(posts.filter(p => p.video_id !== 'demo-x').every(p => p.label !== 'boosted'));
  // A flag stuck from an older demo pull (a demo ad day naming a real video) is cleared by the next pull, demo or real.
  run(`UPDATE paid_ad_days SET post_id = '7001' WHERE brand_id = ? AND ad_id = (SELECT MIN(ad_id) FROM paid_ad_days WHERE brand_id = ?)`, B1, B1);
  store.markBoosted(B1, '7001');
  await tta.pullReport(B1, { now: NOW });
  assert.deepEqual(boosted(), ['demo-x']);
  run(`UPDATE paid_ad_days SET post_id = '7001' WHERE brand_id = ? AND ad_id = (SELECT MIN(ad_id) FROM paid_ad_days WHERE brand_id = ?)`, B1, B1);
  store.markBoosted(B1, '7001');
  conns.saveConnection(B1, 'tiktok_ads', { config: { advertiser_ids: ['111'] }, secret: TOKEN });
  stub(() => answer([row('a1', '2026-11-09', { tiktok_item_id: '7002' })]));
  await tta.pullReport(B1, { now: NOW });
  assert.deepEqual(boosted(), ['7002', 'demo-x'], 'the demo flag on a real video is gone; a real ad still boosts its post');
  run('DELETE FROM metric_snapshots WHERE video_id IS NOT NULL');
});

test('demo mode with no videos: ads with no post, nothing boosted', async () => {
  conns.saveConnection(B1, 'tiktok_ads', { config: { demo: true, advertiser_ids: [] } });
  await tta.pullReport(B1, { now: NOW });
  assert.ok(days(B1).length > 0);
  assert.ok(days(B1).every(r => r.post_id === null));
});

test('two brands in demo mode both get ad days', async () => {
  for (const b of [B1, B2]) conns.saveConnection(b, 'tiktok_ads', { config: { demo: true, advertiser_ids: [] } });
  const a = await tta.pullReport(B1, { now: NOW }), b = await tta.pullReport(B2, { now: NOW });
  assert.ok(days(B1).length > 0 && days(B2).length === days(B1).length);
  assert.equal(a.skipped + b.skipped, 0);
  assert.equal(conns.health(conns.getConnection(B2, 'tiktok_ads')), 'ok');
});

test('demo rows never reach the Paid page readers (ads, hasData, plan)', async () => {
  const paid = await import('../lib/paid.js');
  conns.saveConnection(B1, 'tiktok_ads', { config: { demo: true, advertiser_ids: [] } });
  await tta.pullReport(B1, { now: NOW });
  assert.ok(days(B1).length > 0);
  assert.equal(paid.hasData(), false);
  assert.deepEqual(paid.ads(), []);
  const p = await paid.plan([{ name: 'x.json', text: JSON.stringify([{ platform: 'tiktok', ad_id: 'demo-1-1', day: '2026-11-09', impressions: 5, clicks: 1, spend: 1 }]) }]);
  assert.equal(p.rows[0].action, 'new');
});
