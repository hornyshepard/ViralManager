// The organic pull (lib/tiktok-organic.js) with a stubbed fetch: every page is read, Display snapshots have no reach,
// a Business token is renewed once and saved, a failed renewal keeps the old data, productions are linked, brands stay
// apart, and demo mode makes no call.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-organic-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const conns = await import('../lib/connections.js');
const { pullOrganic } = await import('../lib/tiktok-organic.js');
createApp();
after(() => fs.rmSync(dir, { recursive: true, force: true }));
run(`INSERT INTO brands (slug, name) VALUES ('second', 'Second')`);
const B1 = 1, B2 = Number(one(`SELECT id FROM brands WHERE slug = 'second'`).id);
const NOW = Date.parse('2026-11-10T12:00:00Z');
const realFetch = globalThis.fetch;
let calls, routes;
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => {
  calls = []; routes = {};
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, search: u.searchParams, init });
    const r = routes[u.pathname];
    if (!r) throw new Error(`unexpected fetch ${u.pathname}`);
    return r({ u, init });
  };
  for (const t of ['tiktok_accounts', 'tiktok_videos', 'tiktok_video_snapshots', 'tiktok_account_days', 'brand_connections', 'productions']) run(`DELETE FROM ${t}`);
  run('DELETE FROM metric_snapshots');   // a video's snapshots are rows of metric_snapshots since phase 6 (M1)
});
after(() => { globalThis.fetch = realFetch; });

const addDisplay = (brand, openId, scope = 'user.info.basic,video.list', mode = 'real') =>
  run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name, access_token, refresh_token, expires_at, refresh_expires_at, scope)
       VALUES (?, ?, ?, ?, 'at', 'rt', ?, ?, ?)`, brand, mode, openId, `Name ${openId}`, Math.floor(Date.now() / 1000) + 3600, Math.floor(Date.now() / 1000) + 86400, scope);
const vid = (id, n) => ({ id, video_description: `cap ${id}`, create_time: 1762000000 + n, share_url: `https://t/${id}`, duration: 10, view_count: 100 * n, like_count: 10 * n, comment_count: n, share_count: 2 * n });

test('Display: every page is read; snapshots have views, likes, comments, shares and null reach; no scope, no followers', async () => {
  addDisplay(B1, 'oid1');
  routes['/v2/video/list/'] = ({ init }) => {
    const b = JSON.parse(init.body);
    assert.equal(init.headers.Authorization, 'Bearer at');
    return b.cursor === undefined ? json({ data: { videos: [vid('a', 1), vid('b', 2)], cursor: 20, has_more: true }, error: { code: 'ok' } })
      : b.cursor === 20 ? json({ data: { videos: [vid('c', 3)], cursor: 40, has_more: true }, error: { code: 'ok' } })
        : json({ data: { videos: [vid('d', 4)], cursor: 60, has_more: false }, error: { code: 'ok' } });
  };
  const r = await pullOrganic(B1, { now: NOW });
  assert.deepEqual([r.videos, r.snapshots, r.errors.length], [4, 4, 0]);
  assert.equal(calls.length, 3, 'three pages, no user info call');
  const s = one(`SELECT * FROM metric_snapshots WHERE brand_id = ? AND video_id = 'b'`, B1);
  assert.equal(s.source, 'display');
  assert.deepEqual([s.views, s.likes, s.comments, s.shares], [200, 20, 2, 4]);
  for (const k of ['saves', 'reach', 'avg_watch_s', 'completion_rate', 'for_you_share']) assert.equal(s[k], null, k);
  assert.equal(one(`SELECT format FROM tiktok_videos WHERE video_id = 'a'`).format, 'video');
  assert.equal(all('SELECT * FROM tiktok_account_days').length, 0, 'followers stay unknown without the scope');
});

test('Display: with user.info.stats the followers are read', async () => {
  addDisplay(B1, 'oid1', 'user.info.basic,user.info.stats,video.list');
  routes['/v2/video/list/'] = () => json({ data: { videos: [], has_more: false }, error: { code: 'ok' } });
  routes['/v2/user/info/'] = () => json({ data: { user: { follower_count: 321 } }, error: { code: 'ok' } });
  const r = await pullOrganic(B1, { now: NOW });
  assert.equal(r.accounts[0].followers, 321);
  assert.equal(one('SELECT followers, source FROM tiktok_account_days WHERE brand_id = ? AND day = ?', B1, '2026-11-10').followers, 321);
});

test('Display: an error inside a 200 answer is listed, with no token in it', async () => {
  addDisplay(B1, 'oid1');
  routes['/v2/video/list/'] = () => json({ data: {}, error: { code: 'access_token_invalid', message: 'The token is invalid' } });
  const r = await pullOrganic(B1, { now: NOW });
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].error, /access_token_invalid/);
  assert.doesNotMatch(JSON.stringify(r), /"at"|Bearer/);
});

test('Display: a failed pull shows the Display source failing with its reason; the next good pull clears it', async () => {
  const dash = await import('../lib/tiktok-dashboard.js');
  addDisplay(B1, 'oid1');
  routes['/v2/video/list/'] = () => json({ data: { videos: [vid('a', 1)], has_more: false }, error: { code: 'ok' } });
  await pullOrganic(B1, { now: NOW - 3600e3 });
  routes['/v2/video/list/'] = () => json({ data: {}, error: { code: 'access_token_invalid', message: 'The token is invalid' } });
  await pullOrganic(B1, { now: NOW });
  const display = () => dash.load(B1, '7d', NOW + 60e3).sources.find(s => s.kind === 'tiktok_display');
  const bad = display();
  assert.equal(bad.health, 'failing');
  assert.match(bad.error, /access_token_invalid/);
  assert.equal(bad.last_sync_at, new Date(NOW).toISOString());
  assert.doesNotMatch(JSON.stringify(bad), /"at"|Bearer|\brt\b/);
  routes['/v2/video/list/'] = () => json({ data: { videos: [vid('a', 2)], has_more: false }, error: { code: 'ok' } });
  await pullOrganic(B1, { now: NOW + 30e3 });
  const good = display();
  assert.deepEqual([good.health, good.error], ['ok', null]);
});

const connectBusiness = (brand, expiresAt, extra = {}) => conns.saveConnection(brand, 'tiktok_business', {
  config: { accounts: [{ open_id: 'biz1', display_name: 'Biz One', expires_at: expiresAt }] },
  secret: { biz1: { access_token: 'bat', refresh_token: 'brt' } },
}, 5);
const bizRoutes = () => {
  routes['/open_api/v1.3/business/get/'] = () => json({ code: 0, data: { display_name: 'Biz One', followers_count: 500, metrics: [
    { date: '2026-11-08', followers_count: 480, new_followers: 30, lost_followers: 5, profile_views: 90 },
    { date: '2026-11-09', followers_count: 500, new_followers: 25, lost_followers: 5, profile_views: 80 }] } });
  routes['/open_api/v1.3/business/video/list/'] = ({ u }) => u.searchParams.get('cursor') === null
    ? json({ code: 0, data: { videos: [{ item_id: 'x1', create_time: 1762000000, caption: 'one', video_views: 1000, likes: 100, comments: 10, shares: 20, favorites: 30, reach: 800, average_time_watched: 5.5, full_video_watched_rate: 0.3, media_type: 'VIDEO' }], cursor: 1, has_more: true } })
    : json({ code: 0, data: { videos: [{ item_id: 'x2', create_time: 1762100000, video_views: 2000, media_type: 'CAROUSEL' }], cursor: 2, has_more: false } });
};

test('Business: days and richer snapshots; gaps are not filled; pulling twice adds no day', async () => {
  connectBusiness(B1, new Date(NOW + 3600000).toISOString());
  bizRoutes();
  const r = await pullOrganic(B1, { now: NOW });
  assert.deepEqual([r.videos, r.snapshots, r.errors.length], [2, 2, 0]);
  const days = all('SELECT * FROM tiktok_account_days WHERE brand_id = ? ORDER BY day', B1);
  assert.deepEqual(days.map(d => d.day), ['2026-11-08', '2026-11-09'], 'no row for 10 Nov: the data lags');
  assert.deepEqual([days[0].followers_gained, days[0].followers_lost, days[0].profile_views], [30, 5, 90]);
  const s = one(`SELECT * FROM metric_snapshots WHERE video_id = 'x1'`);
  assert.deepEqual([s.source, s.saves, s.reach, s.avg_watch_s, s.completion_rate], ['business', 30, 800, 5.5, 0.3]);
  assert.equal(one(`SELECT saves FROM metric_snapshots WHERE video_id = 'x2'`).saves, null);
  assert.equal(one(`SELECT format FROM tiktok_videos WHERE video_id = 'x2'`).format, 'carousel');
  assert.equal(conns.getConnection(B1, 'tiktok_business').last_error, null);
  assert.equal(conns.listConnections(B1, NOW)[0].health === 'failing', false);
  await pullOrganic(B1, { now: NOW });
  assert.equal(all('SELECT * FROM tiktok_account_days').length, 2);
  assert.equal(all('SELECT * FROM tiktok_videos').length, 2);
  assert.equal(all('SELECT * FROM metric_snapshots').length, 4, 'one snapshot per pull');
});

test('a cursor that never ends stops at the page cap and says so; an empty cursor ends the paging', async () => {
  addDisplay(B1, 'oid1');
  let n = 0;
  routes['/v2/video/list/'] = () => json({ data: { videos: [vid(`p${n}`, ++n)], cursor: n, has_more: true }, error: { code: 'ok' } });
  const r = await pullOrganic(B1, { now: NOW });
  assert.equal(calls.length, 200);
  assert.match(r.errors[0].error, /stopped after 200 pages/);
  calls.length = 0;
  routes['/v2/video/list/'] = () => json({ data: { videos: [vid('e1', 1)], cursor: '', has_more: true }, error: { code: 'ok' } });
  const r2 = await pullOrganic(B1, { now: NOW });
  assert.equal(calls.length, 1);
  assert.equal(r2.errors.length, 0);
});

test('Business: an expired token is renewed once and saved sealed; a failed renewal marks the connection failing and keeps data', async () => {
  connectBusiness(B1, new Date(NOW - 1000).toISOString());
  bizRoutes();
  let renewals = 0;
  routes['/open_api/v1.3/tt_user/oauth2/refresh_token/'] = ({ init }) => {
    renewals++;
    assert.equal(JSON.parse(init.body).refresh_token, 'brt');
    return json({ code: 0, data: { access_token: 'bat2', refresh_token: 'brt2', expires_in: 86400 } });
  };
  await pullOrganic(B1, { now: NOW });
  assert.equal(renewals, 1);
  assert.equal(calls.find(c => c.path.endsWith('/business/get/')).init.headers['Access-Token'], 'bat2');
  assert.deepEqual(JSON.parse(conns.secretOf(B1, 'tiktok_business')).biz1, { access_token: 'bat2', refresh_token: 'brt2' });
  assert.equal(conns.getConnection(B1, 'tiktok_business').config.accounts[0].expires_at, new Date(NOW + 86400000).toISOString());
  await pullOrganic(B1, { now: NOW + 1000 });
  assert.equal(renewals, 1, 'the new token is still good: no second renewal');

  // now the renewal fails
  conns.saveConnection(B1, 'tiktok_business', { config: { accounts: [{ open_id: 'biz1', expires_at: new Date(NOW - 1000).toISOString() }] }, secret: { biz1: { access_token: 'bat2', refresh_token: 'brt2' } } }, 5);
  routes['/open_api/v1.3/tt_user/oauth2/refresh_token/'] = () => json({ code: 40105, message: 'Refresh token is invalid' });
  const before = all('SELECT * FROM tiktok_videos').length;
  const r = await pullOrganic(B1, { now: NOW + 2000 });
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].error, /Refresh token is invalid/);
  assert.doesNotMatch(JSON.stringify(r), /bat2|brt2/);
  const c = conns.listConnections(B1, NOW + 2000)[0];
  assert.equal(c.health, 'failing');
  assert.match(c.last_error, /Refresh token is invalid/);
  assert.equal(all('SELECT * FROM tiktok_videos').length, before, 'earlier data kept');
  assert.equal(all('SELECT * FROM tiktok_account_days').length, 2);
});

test('a video that is a production\'s tiktok_video_id gets its production_id, only inside the same brand', async () => {
  const mk = brand => Number(run(`INSERT INTO productions (brand_id, kind, tiktok_video_id) VALUES (?, 'video', 'a')`, brand).lastInsertRowid);
  const p2 = mk(B2), p1 = mk(B1);   // brand 2 first: without the brand filter, the lowest id would be p2
  addDisplay(B1, 'oid1');
  routes['/v2/video/list/'] = () => json({ data: { videos: [vid('a', 1), vid('b', 2)], has_more: false }, error: { code: 'ok' } });
  await pullOrganic(B1, { now: NOW });
  assert.equal(one(`SELECT production_id FROM tiktok_videos WHERE video_id = 'a'`).production_id, p1);
  assert.notEqual(p1, p2);
  assert.equal(one(`SELECT production_id FROM tiktok_videos WHERE video_id = 'b'`).production_id, null);
});

test('brand isolation: brand 2 pulls only its own accounts and tokens', async () => {
  addDisplay(B1, 'oid1');
  addDisplay(B2, 'oid2');
  routes['/v2/video/list/'] = () => json({ data: { videos: [vid('only-b2', 1)], has_more: false }, error: { code: 'ok' } });
  await pullOrganic(B2, { now: NOW });
  assert.equal(calls.length, 1);
  assert.equal(all('SELECT * FROM tiktok_videos WHERE brand_id = ?', B1).length, 0);
  assert.equal(all('SELECT * FROM tiktok_videos WHERE brand_id = ?', B2).length, 1);
  assert.equal(one('SELECT account_ref FROM tiktok_videos WHERE brand_id = ?', B2).account_ref, 'oid2');
  // brand 1 has no Business connection: nothing is read for it from brand 2's
  connectBusiness(B2, new Date(NOW + 3600000).toISOString());
  bizRoutes();
  calls.length = 0;
  await pullOrganic(B1, { now: NOW });
  assert.equal(calls.some(c => c.path.includes('/business/')), false);
});

test('demo: 30 days of simulated videos and snapshots, deterministic, no fetch', async () => {
  conns.saveConnection(B1, 'tiktok_business', { config: { demo: true, accounts: [] } }, 5);
  addDisplay(B1, 'demo-open-id', 'user.info.basic', 'demo');
  globalThis.fetch = async () => { throw new Error('demo must not fetch'); };
  const r = await pullOrganic(B1, { now: NOW });
  assert.equal(r.errors.length, 0);
  assert.equal(r.accounts.length, 2);
  const sources = new Set(all('SELECT source FROM metric_snapshots').map(s => s.source));
  assert.deepEqual([...sources], ['demo']);
  assert.equal(all('SELECT * FROM tiktok_account_days WHERE account_ref = ?', 'demo-business').length, 30);
  const vids = all('SELECT * FROM tiktok_videos WHERE account_ref = ?', 'demo-business');
  assert.ok(vids.length >= 10);
  assert.ok(vids.every(v => v.created_at >= '2026-10-11'));
  const snap = () => all(`SELECT video_id, views FROM metric_snapshots WHERE source = 'demo' AND video_id IN (SELECT video_id FROM tiktok_videos WHERE account_ref = 'demo-business') ORDER BY video_id, taken_at`);
  const first = snap();
  const ids = vids.map(v => v.video_id).sort();
  run('DELETE FROM metric_snapshots'); run('DELETE FROM tiktok_videos'); run('DELETE FROM tiktok_account_days');
  await pullOrganic(B1, { now: NOW });
  assert.deepEqual(all(`SELECT video_id FROM tiktok_videos WHERE account_ref = 'demo-business'`).map(v => v.video_id).sort(), ids);
  assert.deepEqual(snap(), first);
});

test('user.info.stats is asked at sign-in only with TIKTOK_REQUEST_STATS=1', async () => {
  const { tiktokScopes } = await import('../lib/config.js');
  assert.equal(tiktokScopes({}), 'user.info.basic,video.list,video.upload');
  assert.equal(tiktokScopes({ TIKTOK_REQUEST_STATS: '1' }), 'user.info.basic,user.info.stats,video.list,video.upload');
  assert.equal(tiktokScopes({ TIKTOK_REQUEST_STATS: '1', TIKTOK_SCOPES: 'user.info.basic' }), 'user.info.basic');
});
