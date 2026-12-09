// load() and hubCard() of the TikTok dashboard (lib/tiktok-dashboard.js) read only the snapshots a window needs. Their
// results must equal build() over every snapshot of the brand (the old full read), on a seeded set with several
// accounts, an account connected later, Business and Display on one video, demo and real rows, boosted posts, gaps,
// counts going down and fields known only on some pulls. Then a rough timing check on about 100k snapshots.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-dashboard-load-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { createApp } = await import('../server.js');
const { db, one, all, run } = await import('../lib/db.js');
const store = await import('../lib/tiktok-store.js');
const d = await import('../lib/tiktok-dashboard.js');
createApp();   // brand_id on the brand tables
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const H = 3600e3, DAY = 24 * H;
const iso = t => new Date(t).toISOString();
const NOW = Date.parse('2026-11-13T10:00:00Z');
const START = Date.parse('2026-08-20T00:00:00Z');
const brand = (slug, tz = 'UTC') => Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, ?)`, slug, slug, tz).lastInsertRowid);
// A small deterministic random.
const rng = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

// The old load(): every snapshot of the brand, then build().
function fullLoad(b, window, now, { vettoOnly = false } = {}) {
  const timeZone = one('SELECT timezone FROM brands WHERE id = ?', b)?.timezone || null;
  const display = all('SELECT * FROM tiktok_accounts WHERE brand_id = ? AND disconnected_at IS NULL', b);
  return d.build({
    videos: all('SELECT * FROM tiktok_videos WHERE brand_id = ?', b),
    // The video readings are rows of metric_snapshots since phase 6 (M1), read in the dashboard's old columns and ISO time.
    snapshots: all(`SELECT id, brand_id, video_id, strftime('%Y-%m-%dT%H:%M:%fZ', taken_at) AS taken_at, source, views, likes, comments, shares, saves, reach,
      avg_watch_s, completion_rate, for_you_share FROM metric_snapshots WHERE brand_id = ? AND video_id IS NOT NULL ORDER BY video_id, taken_at`, b),
    accountDays: all('SELECT * FROM tiktok_account_days WHERE brand_id = ?', b),
    paidRows: all(`SELECT * FROM paid_ad_days WHERE brand_id = ? AND platform = 'tiktok'`, b),
    target: store.getTarget(b, d.TARGET_METRIC, d.localDay(now, timeZone).slice(0, 7)), timeZone,
    connections: [],
    displayAccounts: display.length, displayDemo: display.length > 0 && display.every(r => r.mode === 'demo'),
    displayErrors: display.filter(r => r.pull_error).map(r => ({ error: r.pull_error, at: r.pull_error_at })),
    window, now, vettoOnly,
  });
}
function fullHub(b, now) {
  const x = fullLoad(b, '7d', now);
  const top = x.posts.filter(p => p.views !== null).sort((p, q) => q.views - p.views)[0] || null;
  return { views: x.organic.views, demo: x.demo, href: '/tiktok', top: top && { caption: top.caption, views: top.views, label: top.label, share_url: top.share_url } };
}

const insert = db.prepare(`INSERT INTO metric_snapshots (brand_id, video_id, taken_at, source, views, likes, comments, shares, saves, reach, avg_watch_s)
  VALUES (?, ?, strftime('%Y-%m-%d %H:%M:%S', ?), ?, ?, ?, ?, ?, ?, ?, ?)`);
// A video's snapshots every `every` ms from `from` to `to`: lifetime counts that grow (and now and then drop), each field
// unknown on some pulls when `holes`; reach and saves only from Business.
function pulls(b, id, source, from, to, { every = 6 * H, rand, holes = 0, size = 1 } = {}) {
  let views = 0;
  for (let t = from; t <= to; t += every) {
    views = Math.max(0, views + Math.round(rand() * 400 * size) - (rand() < 0.03 ? 300 : 0));
    const f = v => (holes && rand() < holes ? null : v);
    const biz = source === 'business';
    insert.run(b, id, iso(t), source, f(views), f(Math.round(views * 0.07)), f(Math.round(views * 0.01)), f(Math.round(views * 0.005)),
      biz ? f(Math.round(views * 0.02)) : null, biz ? f(Math.round(views * 0.8)) : null, biz ? 5.5 : null);
  }
}

function seed(b, n = 40, r = rng(7)) {
  const accountStart = { acc1: START, acc2: Date.parse('2026-10-20T03:00:00Z'), biz: START + 10 * DAY };
  run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name) VALUES (?, 'real', 'acc1', 'One'), (?, 'real', 'acc2', 'Two')`, b, b);
  for (let i = 0; i < n; i++) {
    const account = ['acc1', 'acc2', 'biz'][i % 3];
    const created = START - 15 * DAY + Math.floor(r() * 100) * DAY + Math.floor(r() * 24) * H;
    const id = `${b}-v${String(i).padStart(3, '0')}`;
    store.upsertVideo(b, { video_id: id, account_ref: account, created_at: iso(created), caption: `post ${i}`, format: i % 7 === 0 ? 'photo' : 'video', production_id: i % 5 === 0 ? i : null });
    if (i % 9 === 4) store.markBoosted(b, id);
    const from = Math.max(created + Math.floor(r() * 6) * H, accountStart[account]);
    const every = i % 11 === 3 ? 80 * H : 6 * H;   // some videos pulled rarely: no snapshot near 48 h
    pulls(b, id, account === 'biz' ? 'business' : 'display', from, NOW + 2 * DAY, { every, rand: r, holes: 0.15 });
    if (i % 8 === 1) pulls(b, id, account === 'biz' ? 'display' : 'business', from + 3 * H, NOW, { every: 12 * H, rand: r, holes: 0.1 });   // both APIs
  }
  // Snapshots of a video with no row in tiktok_videos, and a demo video set aside by the real rows.
  pulls(b, `${b}-orphan`, 'display', START + 30 * DAY, NOW, { rand: r });
  store.upsertVideo(b, { video_id: `demo-${b}-1`, account_ref: 'demo', created_at: iso(START + 40 * DAY) });
  pulls(b, `demo-${b}-1`, 'demo', START + 40 * DAY, NOW, { every: DAY, rand: r });
  for (let t = START; t <= NOW; t += DAY) {
    store.upsertAccountDay(b, 'biz', iso(t).slice(0, 10), { source: 'business', followers: 1000 + Math.round(t / DAY) % 97, followers_gained: 5, followers_lost: 2, profile_views: 30 });
    if (r() < 0.5) store.upsertAccountDay(b, 'acc1', iso(t).slice(0, 10), { source: 'display', followers: 500 + Math.round(t / DAY) % 13 });
  }
  for (let t = NOW - 40 * DAY; t <= NOW; t += DAY) {
    run(`INSERT INTO paid_ad_days (brand_id, platform, ad_id, day, objective, impressions, clicks, spend, currency, source, post_id, video_views)
         VALUES (?, 'tiktok', ?, ?, 'app', 1000, 10, 5, 'EUR', 'api', ?, 300)`, b, `ad-${b}`, iso(t).slice(0, 10), `${b}-v004`);
  }
  store.setTarget(b, 'views', '2026-11', 50000);
}

test('the windowed load equals the full read, for every window, several moments and a brand with demo rows only', () => {
  const b = brand('load-eq', 'Pacific/Auckland');
  seed(b);
  const demoOnly = brand('load-demo');
  store.upsertVideo(demoOnly, { video_id: 'demo-only-1', account_ref: 'demo', created_at: iso(NOW - 20 * DAY) });
  pulls(demoOnly, 'demo-only-1', 'demo', NOW - 20 * DAY, NOW, { every: 12 * H, rand: rng(3) });
  run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name) VALUES (?, 'demo', 'demo', 'Demo')`, demoOnly);
  for (const now of [NOW, NOW - 10 * DAY, Date.parse('2026-11-01T05:00:00Z'), Date.parse('2026-10-21T23:30:00Z')]) {
    for (const w of ['7d', '28d', 'all']) {
      for (const x of [b, demoOnly]) assert.deepEqual(d.load(x, w, now), fullLoad(x, w, now), `${x} ${w} ${iso(now)}`);
    }
    assert.deepEqual(d.load(b, '28d', now, { vettoOnly: true }), fullLoad(b, '28d', now, { vettoOnly: true }));
    assert.deepEqual(d.hubCard(b, now), fullHub(b, now), `hub ${iso(now)}`);
    assert.deepEqual(d.hubCard(demoOnly, now), fullHub(demoOnly, now));
  }
  // The set covers what it should.
  const x = d.load(b, 'all', NOW);
  assert.ok(x.posts.some(p => p.label === 'boosted') && x.posts.some(p => ['hit', 'miss', 'normal'].includes(p.label)));
  assert.ok(d.load(b, 'all', NOW).posts.some(p => p.note === 'no snapshot near 48 h'));
  assert.ok(x.daily.some(r => r.views_corrected));
  assert.equal(d.load(demoOnly, '7d', NOW).demo, true);
});

test('about 100k snapshots: hubCard and load(\'7d\') stay well under 2 s', () => {
  const b = brand('load-big');
  const r = rng(11);
  db.exec('BEGIN');
  for (let i = 0; i < 300; i++) {
    const account = `acc${i % 3}`;
    const created = i < 280 ? NOW - 200 * DAY + i * 8 * H : NOW - (300 - i) * 12 * H;   // most posted before the 90 days, 20 in the last 10
    const id = `big-${i}`;
    store.upsertVideo(b, { video_id: id, account_ref: account, created_at: iso(created), caption: `post ${i}` });
    pulls(b, id, 'display', Math.max(created, NOW - 90 * DAY), NOW, { rand: r });
  }
  db.exec('COMMIT');
  const n = one('SELECT COUNT(*) AS n FROM metric_snapshots WHERE brand_id = ? AND video_id IS NOT NULL', b).n;
  assert.ok(n > 90000, `${n} snapshots`);
  const time = f => { const t = performance.now(); f(); return performance.now() - t; };
  d.hubCard(b, NOW);   // warm
  const hub = time(() => d.hubCard(b, NOW)), week = time(() => d.load(b, '7d', NOW));
  console.log(`[timing] ${n} snapshots: hubCard ${hub.toFixed(0)} ms, load('7d') ${week.toFixed(0)} ms`);
  // The full read took about 1.7 s for each on a laptop; a loose bound so a busy test run does not fail it.
  assert.ok(hub < 1000, `hubCard took ${hub.toFixed(0)} ms`);
  assert.ok(week < 1000, `load('7d') took ${week.toFixed(0)} ms`);
});
