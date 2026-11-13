// The TikTok dashboard's numbers (lib/tiktok-dashboard.js), from hand-made rows: the 48 h value is the snapshot nearest
// 48 h, the per-format weighted median, the hit and miss thresholds, boosted posts kept out, unknown stays null, the
// window edges, TikTok counting down, the target pace, the first pull per account, demo and real rows kept apart. Then
// load() on a real database: brands apart, TikTok paid rows only.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-dashboard-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const store = await import('../lib/tiktok-store.js');
const connections = await import('../lib/connections.js');
const d = await import('../lib/tiktok-dashboard.js');
createApp();   // brand_id on the brand tables
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const H = 3600e3;
const iso = t => new Date(t).toISOString();
const at = s => Date.parse(s);
const NOW = at('2026-11-13T10:00:00Z');
const win7 = d.windowOf('7d', NOW);

// A post with one snapshot exactly at 48 h holding `views` (and nothing else known).
function posts(list, { account = 'acc', format = 'video' } = {}) {
  const videos = [], snapshots = [];
  for (const p of list) {
    videos.push({ video_id: p.id, account_ref: p.account ?? account, format: p.format ?? format, created_at: iso(p.at),
      boosted: p.boosted ? 1 : 0, production_id: p.production_id ?? null });
    if (p.views !== undefined) snapshots.push({ video_id: p.id, taken_at: iso(p.at + 48 * H), source: 'display', views: p.views });
  }
  return { videos, snapshots };
}
const T0 = at('2026-09-01T00:00:00Z');
const day = n => T0 + n * 24 * H;

test('the 48 h value is the snapshot nearest 48 h after posting, not the latest', () => {
  const v = { video_id: 'a', created_at: iso(T0) };
  const snaps = [
    { taken_at: iso(T0 + 24 * H), views: 100 },
    { taken_at: iso(T0 + 51 * H), views: 500 },
    { taken_at: iso(T0 + 300 * H), views: 9000 },
  ];
  assert.deepEqual(d.views48(v, snaps, T0 + 400 * H), { views: 500, note: null });
  // A tie goes to the earlier snapshot.
  assert.equal(d.views48(v, [{ taken_at: iso(T0 + 46 * H), views: 1 }, { taken_at: iso(T0 + 50 * H), views: 2 }], T0 + 99 * H).views, 1);
  // Younger than 48 h: too new, even with snapshots.
  assert.deepEqual(d.views48(v, snaps, T0 + 47 * H), { views: null, note: 'too new' });
  // Nothing within 24 h of the mark: no 48 h value rather than a later one.
  assert.deepEqual(d.views48(v, [{ taken_at: iso(T0 + 100 * H), views: 9 }], T0 + 400 * H), { views: null, note: 'no snapshot near 48 h' });
  // A snapshot with unknown views is not a candidate.
  assert.equal(d.views48(v, [{ taken_at: iso(T0 + 48 * H), views: null }, { taken_at: iso(T0 + 60 * H), views: 7 }], T0 + 99 * H).views, 7);
  assert.equal(d.views48({ video_id: 'b', created_at: null }, snaps, T0).note, 'no post time');
  // Unix seconds and SQLite's timestamp read as the same moment.
  assert.equal(d.ms(String(T0 / 1000)), T0);
  assert.equal(d.ms('2026-09-01 00:00:00'), T0);
});

test('the weighted median: equal weights give the usual median; newer posts weigh more (half at 20 posts back)', () => {
  const eq = vals => d.weightedMedian(vals.map(value => ({ value, weight: 1 })));
  assert.equal(eq([3, 1, 2]), 2);
  assert.equal(eq([4, 1, 3, 2]), 2.5);
  assert.equal(d.weightedMedian([]), null);
  // 21 earlier posts, newest first: 10 at 100 views, then 11 at 1. The plain median is 1; weighted, the newer 10 carry
  // more than half the weight (8.60 of 15.18), so the median is 100.
  const values = [...Array(10).fill(100), ...Array(11).fill(1)];
  assert.equal(eq(values), 1);
  assert.equal(d.ewMedian(values), 100);
  // The weight halves at 20 posts back.
  assert.ok(Math.abs(0.5 ** (20 / d.HALF_LIFE_POSTS) - 0.5) < 1e-12);
});

test('the score uses the same account and format only, and its thresholds are hit >= 1.25, miss <= 0.8', () => {
  const list = [];
  for (let i = 0; i < 5; i++) list.push({ id: `v${i}`, at: day(i), views: 100 });
  for (let i = 0; i < 5; i++) list.push({ id: `p${i}`, at: day(i), views: 10000, format: 'photo' });
  for (let i = 0; i < 5; i++) list.push({ id: `o${i}`, at: day(i), views: 5, account: 'other' });
  list.push({ id: 'hit', at: day(10), views: 125 }, { id: 'miss', at: day(11), views: 80 },
    { id: 'normal-hi', at: day(12), views: 124 }, { id: 'normal-lo', at: day(13), views: 81 });
  const { videos, snapshots } = posts(list);
  const s = d.scores(videos, snapshots, day(40));
  assert.equal(s.get('hit').baseline, 100);
  assert.equal(s.get('hit').score, 1.25);
  assert.equal(s.get('hit').label, 'hit');
  assert.equal(s.get('miss').score, 0.8);
  assert.equal(s.get('miss').label, 'miss');
  assert.equal(s.get('normal-hi').label, 'normal');
  assert.equal(s.get('normal-lo').label, 'normal');
  assert.equal(d.labelOf(null), null);
  // The 5th post of a format has only 4 earlier: no score yet.
  assert.deepEqual([s.get('v4').score, s.get('v4').note], [null, 'too few earlier posts']);
  assert.equal(s.get('p4').label, null);
});

test('boosted posts are labelled, never scored, and stay out of the medians', () => {
  const list = [];
  for (let i = 0; i < 4; i++) list.push({ id: `v${i}`, at: day(i), views: 100 });
  list.push({ id: 'boost', at: day(4), views: 1e6, boosted: true });
  list.push({ id: 'x', at: day(5), views: 100 });
  // Only 4 earlier posts count (the boosted one does not): too few.
  let { videos, snapshots } = posts(list);
  let s = d.scores(videos, snapshots, day(40));
  assert.equal(s.get('x').note, 'too few earlier posts');
  assert.deepEqual([s.get('boost').label, s.get('boost').score], ['boosted', null]);
  // With a 5th ordinary post, the median ignores the boosted million.
  list.push({ id: 'v5', at: day(4.5), views: 100 });
  ({ videos, snapshots } = posts(list));
  s = d.scores(videos, snapshots, day(40));
  assert.equal(s.get('x').baseline, 100);
  assert.equal(s.get('x').score, 1);
  const row = d.postTable(videos, snapshots, d.windowOf('all', day(40), d.dayOf(day(0))), day(40)).find(r => r.video_id === 'boost');
  assert.equal(row.boosted, true);
  assert.equal(row.label, 'boosted');
});

test('a post younger than 48 h is too new; a post with fewer than 5 earlier ones has no score', () => {
  const list = [];
  for (let i = 0; i < 5; i++) list.push({ id: `v${i}`, at: day(i), views: 100 });
  list.push({ id: 'young', at: day(10) - 47 * H });
  const { videos, snapshots } = posts(list);
  snapshots.push({ video_id: 'young', taken_at: iso(day(10)), source: 'display', views: 999 });
  const s = d.scores(videos, snapshots, day(10));
  assert.deepEqual([s.get('young').score, s.get('young').label, s.get('young').note], [null, null, 'too new']);
});

test('views per day come from snapshot differences; a count TikTok corrects down is 0 and flagged', () => {
  const videos = [{ video_id: 'a', created_at: '2026-11-01T00:00:00Z' }];
  const snapshots = [
    { video_id: 'a', taken_at: '2026-11-07T08:00:00Z', source: 'display', views: 100 },
    { video_id: 'a', taken_at: '2026-11-08T08:00:00Z', source: 'display', views: 150 },
    { video_id: 'a', taken_at: '2026-11-09T08:00:00Z', source: 'display', views: 120 },
    { video_id: 'a', taken_at: '2026-11-10T08:00:00Z', source: 'display', views: 170 },
  ];
  const g = d.gains(videos, snapshots, 'views');
  // The first snapshot is the starting point: the video is older than the brand's first pull.
  assert.deepEqual(g.map(x => [x.day, x.value, x.corrected]), [['2026-11-08', 50, false], ['2026-11-09', 0, true], ['2026-11-10', 50, false]]);
  const page = d.build({ videos, snapshots, now: NOW });
  const byDay = Object.fromEntries(page.daily.map(x => [x.day, x]));
  assert.equal(byDay['2026-11-09'].views, 0);
  assert.equal(byDay['2026-11-09'].views_corrected, true);
  assert.equal(byDay['2026-11-10'].views_corrected, false);
  assert.equal(byDay['2026-11-07'].views, null, 'the starting point is not a gain');
  assert.equal(byDay['2026-11-12'].views, null, 'a day with no pull is unknown, not 0');
  assert.equal(page.organic.views.value, 100);
});

test('a video posted after the first pull counts its first snapshot from 0', () => {
  const videos = [{ video_id: 'old', created_at: '2026-10-01T00:00:00Z' }, { video_id: 'new', created_at: '2026-11-10T00:00:00Z' }];
  const snapshots = [
    { video_id: 'old', taken_at: '2026-11-09T00:00:00Z', source: 'display', views: 5000 },
    { video_id: 'new', taken_at: '2026-11-11T00:00:00Z', source: 'display', views: 300 },
  ];
  assert.deepEqual(d.gains(videos, snapshots, 'views').map(x => [x.video_id, x.value]), [['new', 300]]);
});

test('window edges: 7 days ending today, the previous 7 before; a gain on the first day counts, the day before does not', () => {
  assert.deepEqual(win7, { name: '7d', from: '2026-11-07', to: '2026-11-13', days: 7, previous: { from: '2026-10-31', to: '2026-11-06' } });
  assert.deepEqual(d.windowOf('28d', NOW).previous, { from: '2026-09-19', to: '2026-10-16' });
  assert.equal(d.windowOf('nonsense', NOW).name, '7d');
  assert.deepEqual(d.windowOf('all', NOW, '2026-10-02'), { name: 'all', from: '2026-10-02', to: '2026-11-13', days: 43, previous: null });
  const videos = [{ video_id: 'a', created_at: '2026-10-01T00:00:00Z' }];
  const snapshots = [
    { video_id: 'a', taken_at: '2026-10-30T12:00:00Z', source: 'display', views: 0 },
    { video_id: 'a', taken_at: '2026-11-06T23:59:59Z', source: 'display', views: 40 },     // previous period
    { video_id: 'a', taken_at: '2026-11-07T00:00:00Z', source: 'display', views: 100 },    // this period
  ];
  const accountDays = [
    { account_ref: 'acc', day: '2026-11-06', followers_gained: 9, followers_lost: 1, profile_views: 50 },
    { account_ref: 'acc', day: '2026-11-07', followers_gained: 3, followers_lost: 1, profile_views: 70 },
  ];
  const paidRows = [
    { day: '2026-11-06', spend: 10, impressions: 1000, currency: 'EUR' },
    { day: '2026-11-07', spend: 30, impressions: 2000, currency: 'EUR' },
  ];
  const page = d.build({ videos, snapshots, accountDays, paidRows, now: NOW });
  assert.deepEqual(page.organic.views, { value: 60, previous: 40, change: 0.5 });
  assert.deepEqual(page.organic.net_followers, { value: 2, previous: 8, change: -0.75 });
  assert.equal(page.organic.profile_views.value, 70);
  assert.equal(page.paid.spend.value, 30);
  assert.equal(page.paid.spend.previous, 10);
  assert.equal(page.paid.cpm.value, 15);
  assert.equal(page.paid.currency, 'EUR');
  assert.equal(page.daily.length, 7);
  assert.equal(page.daily[0].day, '2026-11-07');
  // 'all' starts on the first day with data and has no previous period.
  const all = d.build({ videos, snapshots, accountDays, paidRows, window: 'all', now: NOW });
  assert.equal(all.window.from, '2026-10-30');
  assert.equal(all.organic.views.value, 100);
  assert.equal(all.organic.views.previous, null);
  assert.equal(all.organic.views.change, null);
});

test('unknown stays null: Display-only rows, no account days, no paid rows, no data at all', () => {
  const empty = d.build({ now: NOW });
  for (const [k, t] of Object.entries(empty.organic)) assert.deepEqual(t, { value: null, previous: null, change: null }, k);
  for (const k of ['spend', 'impressions', 'cpm', 'cost_per_1000_views', 'hook_rate', 'rate_6s']) assert.equal(empty.paid[k].value, null, k);
  assert.ok(empty.daily.every(x => x.views === null && x.followers_gained === null));
  assert.equal(empty.target, null);
  assert.equal(empty.demo, false);

  const videos = [{ video_id: 'a', created_at: '2026-11-08T00:00:00Z', production_id: 3 }];
  const snapshots = [
    { video_id: 'a', taken_at: '2026-11-07T00:00:00Z', source: 'display', views: 0 },   // the brand's first pull (another video)
    { video_id: 'a', taken_at: '2026-11-12T00:00:00Z', source: 'display', views: 1000, likes: 50, comments: 10, shares: 40,
      saves: null, reach: null, avg_watch_s: null, completion_rate: null, for_you_share: null },
  ];
  snapshots[0].video_id = 'z';
  const page = d.build({ videos, snapshots, now: NOW });
  assert.equal(page.organic.views.value, 1000);
  assert.equal(page.organic.views.previous, null);
  assert.equal(page.organic.engagement_rate.value, 0.1);
  assert.equal(page.organic.reach.value, null);
  assert.equal(page.organic.saves_per_1000.value, null);
  assert.equal(page.organic.net_followers.value, null);
  assert.equal(page.organic.profile_views.value, null);
  const row = page.posts.find(r => r.video_id === 'a');
  assert.equal(row.share_rate, 0.04);
  assert.equal(row.engagement_rate, 0.1);
  for (const k of ['reach', 'saves', 'saves_per_1000', 'avg_watch_s', 'completion_rate', 'for_you_share']) assert.equal(row[k], null, k);

  // Paid rows without the columns Task 3 adds: the video rates are null, spend and CPM are known.
  const paid = d.paidTiles([{ day: '2026-11-10', spend: 5, impressions: 1000 }], win7);
  assert.equal(paid.spend.value, 5);
  assert.equal(paid.cpm.value, 5);
  for (const k of ['cost_per_1000_views', 'hook_rate', 'rate_6s']) assert.equal(paid[k].value, null, k);
  // With them: hook rate 2 s views / impressions, 6 s rate, cost per 1,000 video views over the rows that have views.
  const full = d.paidTiles([
    { day: '2026-11-10', spend: 6, impressions: 1000, video_views: 3000, video_watched_2s: 300, video_watched_6s: 100 },
    { day: '2026-11-11', spend: 4, impressions: 1000, video_views: null, video_watched_2s: null, video_watched_6s: null },
  ], win7);
  assert.equal(full.spend.value, 10);
  assert.equal(full.cost_per_1000_views.value, 2);
  assert.equal(full.hook_rate.value, 0.3);
  assert.equal(full.rate_6s.value, 0.1);
  // Two currencies: money is not added up.
  const mixed = d.paidTiles([{ day: '2026-11-10', spend: 5, impressions: 10, currency: 'EUR' }, { day: '2026-11-10', spend: 5, impressions: 10, currency: 'USD' }], win7);
  assert.equal(mixed.currency, 'mixed');
  assert.equal(mixed.spend.value, null);
  assert.equal(mixed.impressions.value, 20);
  // A tile against a previous 0 has no change.
  assert.deepEqual(d.tile(5, 0), { value: 5, previous: 0, change: null });
});

test('net followers from follower counts when the account has no gained and lost', () => {
  const days = [
    { account_ref: 'a', day: '2026-11-05', followers: 100 },
    { account_ref: 'a', day: '2026-11-09', followers: 130 },
    { account_ref: 'a', day: '2026-11-12', followers: 125 },
    { account_ref: 'b', day: '2026-11-10', followers_gained: 5, followers_lost: 2 },
  ];
  assert.equal(d.netFollowersIn(days, win7), 25 + 3);
  assert.equal(d.netFollowersIn([{ account_ref: 'a', day: '2026-11-09', followers: 130 }], win7), null, 'one count tells no change');
});

test('the post table: posts of the window, Vetto\'s pieces only on request, best share rate first', () => {
  const videos = [
    { video_id: 'in-low', created_at: '2026-11-08T00:00:00Z', production_id: 1 },
    { video_id: 'in-high', created_at: '2026-11-09T00:00:00Z' },
    { video_id: 'in-unknown', created_at: '2026-11-10T00:00:00Z' },
    { video_id: 'before', created_at: '2026-11-06T23:00:00Z' },
  ];
  const snap = (id, views, shares, t = '2026-11-12T00:00:00Z') => ({ video_id: id, taken_at: t, source: 'display', views, shares, likes: 0, comments: 0 });
  const snapshots = [snap('in-low', 1000, 10, '2026-11-10T00:00:00Z'), snap('in-low', 2000, 20), snap('in-high', 100, 50),
    snap('in-unknown', null, null), snap('before', 10, 10)];
  const rows = d.postTable(videos, snapshots, win7, NOW);
  assert.deepEqual(rows.map(r => r.video_id), ['in-high', 'in-low', 'in-unknown']);
  assert.equal(rows[1].views, 2000, 'the latest snapshot for the table');
  assert.equal(rows[1].vetto, true);
  assert.deepEqual(d.postTable(videos, snapshots, win7, NOW, { vettoOnly: true }).map(r => r.video_id), ['in-low']);
});

test('target pace: views per day still needed counts today, so the last day of the month needs all that is left', () => {
  const videos = [{ video_id: 'a', created_at: '2026-10-01T00:00:00Z' }];
  const snapshots = [
    { video_id: 'a', taken_at: '2026-10-31T12:00:00Z', source: 'display', views: 500 },
    { video_id: 'a', taken_at: '2026-11-15T12:00:00Z', source: 'display', views: 900 },
    { video_id: 'a', taken_at: '2026-11-30T12:00:00Z', source: 'display', views: 1500 },
  ];
  const g = d.gains(videos, snapshots, 'views');
  const last = d.targetPace(3000, g, at('2026-11-30T20:00:00Z'));
  assert.deepEqual(last, { metric: 'views', month: '2026-11', target: 3000, so_far: 1000, remaining: 2000, days_left: 1, per_day_needed: 2000, reached: false });
  const mid = d.targetPace(3000, g, at('2026-11-16T00:00:00Z'));
  assert.equal(mid.days_left, 15);
  assert.equal(mid.so_far, 400);
  assert.equal(mid.per_day_needed, 2600 / 15);
  assert.equal(d.targetPace(800, g, at('2026-11-30T20:00:00Z')).reached, true);
  assert.equal(d.targetPace(800, g, at('2026-11-30T20:00:00Z')).per_day_needed, 0);
  assert.equal(d.targetPace(null, g, NOW), null);
  // No views data this month: unknown, not 0 needed.
  const none = d.targetPace(3000, [], at('2026-12-01T00:00:00Z'));
  assert.deepEqual([none.so_far, none.per_day_needed, none.days_left], [null, null, 31]);
  // A target of 0 is a target.
  assert.equal(d.targetPace(0, g, NOW).target, 0);
});

test('sources: each connection\'s health, the Display accounts as one source, and demo data flagged', () => {
  const conns = [{ kind: 'tiktok_ads', health: 'failing', last_ok_at: null, last_sync_at: '2026-11-13T09:00:00Z', last_error: 'token revoked', config: {} }];
  const list = d.sourceList(conns, { displayAccounts: 1, snapshots: [{ source: 'display', taken_at: '2026-11-11T00:00:00Z' }], now: NOW });
  assert.deepEqual(list.map(s => [s.kind, s.health]), [['tiktok_ads', 'failing'], ['tiktok_display', 'stale']]);
  assert.equal(list[0].error, 'token revoked');
  assert.equal(d.sourceList([], { displayAccounts: 1, now: NOW })[0].health, 'never');
  assert.deepEqual(d.sourceList([], { now: NOW }), []);
  assert.equal(d.build({ snapshots: [{ video_id: 'a', taken_at: iso(NOW), source: 'demo', views: 1 }], now: NOW }).demo, true);
  // A demo connection with no rows yet shows no demo data.
  assert.equal(d.build({ connections: [{ kind: 'tiktok_ads', health: 'ok', config: { demo: true } }], now: NOW }).demo, false);
  // Demo Display accounts: their demo snapshots tell the Display source's health, and the source says demo.
  const demoDisplay = d.sourceList([], { displayAccounts: 1, displayDemo: true, snapshots: [{ source: 'demo', taken_at: '2026-11-13T09:00:00Z' }], now: NOW });
  assert.deepEqual(demoDisplay.map(s => [s.kind, s.health, s.demo]), [['tiktok_display', 'ok', true]]);
});

test('an account connected later brings its back catalogue as a starting point, not as views gained (first pull per account)', () => {
  const videos = [
    { video_id: 'a1', account_ref: 'A', created_at: '2026-09-01T00:00:00Z' },
    { video_id: 'b1', account_ref: 'B', created_at: '2026-10-20T00:00:00Z' },   // posted after A's first pull, before B connected
    { video_id: 'b2', account_ref: 'B', created_at: '2026-11-12T12:00:00Z' },   // posted after B's first pull
  ];
  const snapshots = [
    { video_id: 'a1', taken_at: '2026-10-01T00:00:00Z', source: 'display', views: 0 },
    { video_id: 'a1', taken_at: '2026-11-12T00:00:00Z', source: 'display', views: 10 },
    { video_id: 'b1', taken_at: '2026-11-12T00:00:00Z', source: 'display', views: 2000000 },
    { video_id: 'b1', taken_at: '2026-11-13T00:00:00Z', source: 'display', views: 2000050 },
    { video_id: 'b2', taken_at: '2026-11-13T00:00:00Z', source: 'display', views: 300 },
  ];
  const page = d.build({ videos, snapshots, target: 1000000, now: NOW });
  assert.equal(page.organic.views.value, 10 + 50 + 300);
  assert.equal(page.target.so_far, 360);
  assert.equal(page.target.reached, false);
});

test('demo and real rows never add up: a real Display account next to a demo Business connection', () => {
  const videos = [
    { video_id: 'real', account_ref: 'open-1', created_at: '2026-10-01T00:00:00Z' },
    { video_id: 'demo-1-1', account_ref: 'demo-business', created_at: '2026-11-08T12:00:00Z' },
  ];
  const snapshots = [
    { video_id: 'real', taken_at: '2026-11-10T00:00:00Z', source: 'display', views: 100 },
    { video_id: 'real', taken_at: '2026-11-11T00:00:00Z', source: 'display', views: 160 },
    { video_id: 'demo-1-1', taken_at: '2026-11-10T12:00:00Z', source: 'demo', views: 5000 },
    { video_id: 'demo-1-1', taken_at: '2026-11-13T00:00:00Z', source: 'demo', views: 9000 },
  ];
  const accountDays = [
    { account_ref: 'open-1', day: '2026-11-08', source: 'display', followers: 500 },
    { account_ref: 'open-1', day: '2026-11-12', source: 'display', followers: 520 },
    { account_ref: 'demo-business', day: '2026-11-12', source: 'demo', followers_gained: 40, followers_lost: 5, profile_views: 99 },
  ];
  const page = d.build({ videos, snapshots, accountDays, now: NOW });
  assert.equal(page.organic.views.value, 60);
  assert.equal(page.organic.net_followers.value, 20);
  assert.equal(page.organic.profile_views.value, null, 'no real profile views: unknown, not the demo 99');
  assert.deepEqual(page.posts.map(p => p.video_id), []);   // 'real' was posted before the window
  assert.deepEqual(d.build({ videos, snapshots, accountDays, window: 'all', now: NOW }).posts.map(p => p.video_id), ['real']);
  assert.equal(page.demo, false);
  // A kind with only demo rows is still shown, and then the page says demo.
  const onlyDemoDays = d.build({ videos, snapshots, accountDays: accountDays.slice(2), now: NOW });
  assert.equal(onlyDemoDays.organic.views.value, 60);
  assert.equal(onlyDemoDays.organic.net_followers.value, 35);
  assert.equal(onlyDemoDays.demo, true);
});

test('demo rows replaced by real ones: the old demo rows are left out and the page no longer says demo', () => {
  const paidRows = [
    { day: '2026-11-10', spend: 500, impressions: 90000, currency: 'EUR', source: 'demo' },
    { day: '2026-11-11', spend: 10, impressions: 1000, currency: 'EUR', source: 'api' },
  ];
  const videos = [{ video_id: 'v', account_ref: 'acc', created_at: '2026-10-01T00:00:00Z' }];
  const demoSnaps = [
    { video_id: 'v', taken_at: '2026-11-08T00:00:00Z', source: 'demo', views: 0 },
    { video_id: 'v', taken_at: '2026-11-09T00:00:00Z', source: 'demo', views: 7000 },
  ];
  const realSnaps = [
    { video_id: 'v', taken_at: '2026-11-11T00:00:00Z', source: 'display', views: 40 },
    { video_id: 'v', taken_at: '2026-11-12T00:00:00Z', source: 'display', views: 45 },
  ];
  const page = d.build({ videos, snapshots: [...demoSnaps, ...realSnaps], paidRows, now: NOW });
  assert.equal(page.paid.spend.value, 10);
  assert.equal(page.paid.impressions.value, 1000);
  assert.equal(page.organic.views.value, 5, 'no drop from 7000 to 40, no demo gain');
  assert.ok(page.daily.every(x => !x.views_corrected));
  assert.equal(page.demo, false);
  // Before the real rows came, the same demo rows were shown, and said so.
  const before = d.build({ videos, snapshots: demoSnaps, paidRows: paidRows.slice(0, 1), now: NOW });
  assert.equal(before.paid.spend.value, 500);
  assert.equal(before.demo, true);
});

test('a video pulled by both APIs is read from its Business snapshots only', () => {
  const videos = [{ video_id: 'v', account_ref: 'acc', created_at: '2026-10-01T00:00:00Z' }];
  const snapshots = [
    { video_id: 'v', taken_at: '2026-11-10T00:00:00Z', source: 'business', views: 100 },
    { video_id: 'v', taken_at: '2026-11-10T00:00:01Z', source: 'display', views: 98 },
    { video_id: 'v', taken_at: '2026-11-11T00:00:00Z', source: 'business', views: 110 },
    { video_id: 'v', taken_at: '2026-11-11T00:00:01Z', source: 'display', views: 107 },
  ];
  const page = d.build({ videos, snapshots, now: NOW });
  assert.equal(page.organic.views.value, 10);
  assert.ok(page.daily.every(x => !x.views_corrected));
});

test('paid money has no change when the two periods are in different currencies', () => {
  const t = d.paidTiles([
    { day: '2026-11-01', spend: 10, impressions: 1000, currency: 'EUR' },
    { day: '2026-11-10', spend: 20, impressions: 2000, currency: 'USD' },
  ], win7);
  assert.deepEqual([t.currency, t.previous_currency], ['USD', 'EUR']);
  assert.deepEqual(t.spend, { value: 20, previous: 10, change: null });
  assert.equal(t.cpm.change, null);
  assert.equal(t.impressions.change, 1);
});

test('the target month is the brand\'s: late on the 30th in Amsterdam is already December', () => {
  const lateNov = at('2026-11-30T23:30:00Z');
  assert.equal(d.localDay(lateNov, 'Europe/Amsterdam'), '2026-12-01');
  assert.equal(d.localDay(lateNov, null), '2026-11-30');
  assert.equal(d.localDay(lateNov, 'Not/AZone'), '2026-11-30');
  const pace = d.targetPace(3100, [], lateNov, 'Europe/Amsterdam');
  assert.deepEqual([pace.month, pace.days_left], ['2026-12', 31]);
  assert.deepEqual([d.targetPace(3100, [], lateNov).month, d.targetPace(3100, [], lateNov).days_left], ['2026-11', 1]);
});

test('load reads one brand only, and only its TikTok paid rows', () => {
  run(`INSERT INTO brands (slug, name) VALUES ('dash-two', 'Two')`);
  const B1 = 1, B2 = Number(one(`SELECT id FROM brands WHERE slug = 'dash-two'`).id);
  for (const [b, views] of [[B1, 100], [B2, 7777]]) {
    store.upsertVideo(b, { video_id: 'v1', account_ref: 'acc', created_at: '2026-10-01T00:00:00Z' });
    store.addSnapshot(b, 'v1', { source: 'display', taken_at: '2026-11-10T00:00:00Z', views: 0 });
    store.addSnapshot(b, 'v1', { source: 'display', taken_at: '2026-11-11T00:00:00Z', views });
  }
  store.setTarget(B2, 'views', '2026-11', 50000);
  run(`INSERT INTO paid_ad_days (brand_id, platform, ad_id, day, objective, impressions, spend, currency, source)
       VALUES (?, 'tiktok', 'ad1', '2026-11-12', 'awareness', 1000, 8, 'EUR', 'api')`, B1);
  run(`INSERT INTO paid_ad_days (brand_id, platform, ad_id, day, objective, impressions, spend, currency, source)
       VALUES (?, 'meta', 'ad2', '2026-11-12', 'awareness', 1000, 99, 'EUR', 'api')`, B1);
  connections.saveConnection(B2, 'tiktok_ads', { config: { advertiser_ids: ['1'], demo: true } });
  const p1 = d.load(B1, '7d', NOW);
  assert.equal(p1.organic.views.value, 100);
  assert.equal(p1.paid.spend.value, 8, 'TikTok rows only');
  assert.equal(p1.paid.hook_rate.value, null);
  assert.equal(p1.target, null);
  assert.deepEqual(p1.sources.map(s => [s.kind, s.health]), [['tiktok_display', 'stale']], 'the newest Display snapshot is 58 h old');
  assert.equal(p1.demo, false);
  const p2 = d.load(B2, '7d', NOW);
  assert.equal(p2.organic.views.value, 7777);
  assert.equal(p2.paid.spend.value, null);
  assert.equal(p2.target.target, 50000);
  assert.deepEqual(p2.sources.map(s => [s.kind, s.health]), [['tiktok_ads', 'never'], ['tiktok_display', 'stale']]);
  assert.equal(p2.demo, false, 'a demo connection with no demo rows yet shows no demo data');
});
