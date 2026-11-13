// The TikTok dashboard's tables (lib/tiktok-store.js): brands stay apart, pulling twice adds no day or video, a missing
// metric stays null, boosting and targets are per brand.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-store-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const store = await import('../lib/tiktok-store.js');
createApp();   // brands, stage S1: brand_id, the trigger and the index on the new tables
after(() => fs.rmSync(dir, { recursive: true, force: true }));
run(`INSERT INTO brands (slug, name) VALUES ('second', 'Second')`);
const B1 = 1, B2 = Number(one(`SELECT id FROM brands WHERE slug = 'second'`).id);

test('a video of brand 2 never overwrites brand 1\'s, and an update keeps first_seen_at, production_id and boosted', () => {
  store.upsertVideo(B1, { video_id: 'v1', account_ref: 'a', caption: 'one', duration_s: 12, production_id: 7 });
  store.markBoosted(B1, 'v1');
  store.upsertVideo(B2, { video_id: 'v1', account_ref: 'b', caption: 'other brand' });
  const first = one('SELECT first_seen_at FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B1, 'v1').first_seen_at;
  store.upsertVideo(B1, { video_id: 'v1', caption: 'one, edited' });
  const v = one('SELECT * FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B1, 'v1');
  assert.equal(v.caption, 'one, edited');
  assert.equal(v.duration_s, 12, 'unknown keeps the old value');
  assert.equal(v.production_id, 7);
  assert.equal(v.boosted, 1);
  assert.equal(v.first_seen_at, first);
  assert.equal(v.format, 'video');
  assert.equal(one('SELECT caption, boosted FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B2, 'v1').caption, 'other brand');
  assert.equal(one('SELECT boosted FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B2, 'v1').boosted, 0);
  assert.equal(store.markBoosted(B2, 'nope'), 0);
  assert.equal(store.markBoosted(B1, 'v1', false), 1);
  assert.equal(one('SELECT boosted FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B1, 'v1').boosted, 0);
  assert.throws(() => store.upsertVideo(B1, {}));
});

test('a pull with no format keeps the stored one; the first insert defaults to video', () => {
  store.upsertVideo(B1, { video_id: 'f1', format: 'carousel' });
  store.upsertVideo(B1, { video_id: 'f1', caption: 'later pull, no format' });
  assert.equal(one('SELECT format FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B1, 'f1').format, 'carousel');
  store.upsertVideo(B1, { video_id: 'f1', format: 'video' });
  assert.equal(one('SELECT format FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B1, 'f1').format, 'video', 'a stated format wins');
  store.upsertVideo(B1, { video_id: 'f2' });
  assert.equal(one('SELECT format FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B1, 'f2').format, 'video');
});

test('snapshots are one row per pull and a missing metric is null, never 0', () => {
  store.addSnapshot(B1, 'v1', { source: 'display', views: 100, likes: 0 });
  store.addSnapshot(B1, 'v1', { source: 'display', views: 120, likes: 0 });
  const rows = all('SELECT * FROM tiktok_video_snapshots WHERE brand_id = ? AND video_id = ? ORDER BY id', B1, 'v1');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].likes, 0, 'a real zero stays 0');
  assert.equal(rows[0].reach, null);
  assert.equal(rows[0].saves, null);
  assert.equal(rows[0].completion_rate, null);
  assert.equal(all('SELECT * FROM tiktok_video_snapshots WHERE brand_id = ?', B2).length, 0);
  assert.throws(() => store.addSnapshot(B1, 'v1', { source: 'guess', views: 1 }));
});

test('account days upsert on (brand, account, day); null never overwrites a known number', () => {
  store.upsertAccountDay(B1, 'acc', '2026-11-04', { source: 'business', followers: 500, profile_views: 40 });
  store.upsertAccountDay(B1, 'acc', '2026-11-04', { source: 'business', followers: 510 });
  store.upsertAccountDay(B2, 'acc', '2026-11-04', { source: 'display', followers: 9 });
  const rows = all('SELECT * FROM tiktok_account_days WHERE brand_id = ?', B1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].followers, 510);
  assert.equal(rows[0].profile_views, 40);
  assert.equal(rows[0].followers_gained, null);
  assert.equal(one('SELECT followers FROM tiktok_account_days WHERE brand_id = ?', B2).followers, 9);
});

test('targets are per brand, per metric and month, validated, and null when unset', () => {
  assert.equal(store.getTarget(B1, 'views', '2026-11'), null);
  store.setTarget(B1, 'views', '2026-11', 100000, 1);
  store.setTarget(B1, 'views', '2026-11', 150000, 2);
  store.setTarget(B2, 'views', '2026-11', 5);
  assert.equal(store.getTarget(B1, 'views', '2026-11'), 150000);
  assert.equal(store.getTarget(B2, 'views', '2026-11'), 5);
  assert.equal(store.getTarget(B1, 'views', '2026-12'), null);
  assert.equal(store.getTarget(B1, 'followers', '2026-11'), null);
  assert.throws(() => store.setTarget(B1, 'views', '2026-13', 1));
  assert.throws(() => store.setTarget(B1, 'views', 'Nov', 1));
  assert.throws(() => store.setTarget(B1, 'views', '2026-11', -1));
  assert.throws(() => store.setTarget(B1, 'views', '2026-11', 1.5));
  for (const bad of [null, undefined, '', '  ', false, true]) assert.throws(() => store.setTarget(B1, 'views', '2026-11', bad), String(bad));
  assert.equal(store.getTarget(B1, 'views', '2026-11'), 150000, 'a refused target changes nothing');
  assert.equal(store.getTarget(B1, 'new', '2026-11'), null);
  assert.equal(one('SELECT set_by FROM brand_targets WHERE brand_id = ? AND metric = ?', B1, 'views').set_by, 2);
});
