// The TikTok dashboard's tables and small read/write helpers: the brand's videos, a snapshot of their numbers per pull,
// a TikTok account's numbers per day, and the monthly targets. Written by the sync jobs, read by the dashboard.
// Every function takes the brand first, and every query names brand_id. A metric the source cannot give is null,
// never 0; pulling twice adds no row to the days and videos (snapshots are one row per pull, on purpose).
// Since phase 6 (M1, 9 Dec 2026) a video's snapshots are rows of metric_snapshots, the one table for a post's numbers
// (lib/db.js): source 'business', 'display' or 'demo', with video_id, and production_id while the video is a piece's
// post. tiktok_video_snapshots is still made, unwritten, so its rows are copied in on every start and kept.
import { db, one, run, migratePostNumbers, sqlTime, stampPiece } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS tiktok_videos (
  brand_id INTEGER NOT NULL REFERENCES brands(id), video_id TEXT NOT NULL, account_ref TEXT, created_at TEXT, duration_s REAL,
  caption TEXT, share_url TEXT, format TEXT NOT NULL DEFAULT 'video', production_id INTEGER, boosted INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (brand_id, video_id))`);
db.exec(`CREATE TABLE IF NOT EXISTS tiktok_video_snapshots (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), video_id TEXT NOT NULL, taken_at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('business', 'display', 'demo')),
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER, reach INTEGER,
  avg_watch_s REAL, completion_rate REAL, for_you_share REAL)`);
db.exec('CREATE INDEX IF NOT EXISTS tiktok_video_snapshots_video ON tiktok_video_snapshots (brand_id, video_id, taken_at)');
migratePostNumbers();
db.exec(`CREATE TABLE IF NOT EXISTS tiktok_account_days (
  brand_id INTEGER NOT NULL REFERENCES brands(id), account_ref TEXT NOT NULL, day TEXT NOT NULL, source TEXT,
  followers INTEGER, followers_gained INTEGER, followers_lost INTEGER, profile_views INTEGER, video_views INTEGER, likes_total INTEGER,
  PRIMARY KEY (brand_id, account_ref, day))`);
db.exec(`CREATE TABLE IF NOT EXISTS brand_targets (
  brand_id INTEGER NOT NULL REFERENCES brands(id), metric TEXT NOT NULL, month TEXT NOT NULL, target INTEGER NOT NULL,
  set_by INTEGER, set_at TEXT, PRIMARY KEY (brand_id, metric, month))`);

const n = v => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const t = v => (v === undefined || v === null ? null : String(v));
const id = v => Number(v);

// A video the brand posted. A second call updates what it knows and keeps what it does not: first_seen_at,
// production_id and boosted are never overwritten here.
export function upsertVideo(brandId, v) {
  if (!v?.video_id) throw new Error('A video needs a video_id.');
  run(`INSERT INTO tiktok_videos (brand_id, video_id, account_ref, created_at, duration_s, caption, share_url, format, production_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, 'video'), ?)
       ON CONFLICT (brand_id, video_id) DO UPDATE SET account_ref = COALESCE(excluded.account_ref, account_ref),
         created_at = COALESCE(excluded.created_at, created_at), duration_s = COALESCE(excluded.duration_s, duration_s),
         caption = COALESCE(excluded.caption, caption), share_url = COALESCE(excluded.share_url, share_url),
         format = COALESCE(?, format), production_id = COALESCE(excluded.production_id, production_id)`,
    id(brandId), String(v.video_id), t(v.account_ref), t(v.created_at), n(v.duration_s), t(v.caption), t(v.share_url),
    t(v.format) || null, n(v.production_id), t(v.format) || null);
}

// One row per pull: the numbers of a video at a moment, in metric_snapshots. s.production_id: the piece the video is
// posted as (lib/tiktok-organic.js productionOf); its earlier rows get the piece too (stampPiece). Returns the row id.
export function addSnapshot(brandId, videoId, s = {}) {
  if (!['business', 'display', 'demo'].includes(s.source)) throw new Error(`Unknown snapshot source: ${s.source}`);
  const piece = n(s.production_id);
  if (piece !== null) stampPiece(brandId, piece, String(videoId));
  return Number(run(`INSERT INTO metric_snapshots (brand_id, video_id, production_id, taken_at, source, views, likes, comments, shares, saves, reach, avg_watch_s, completion_rate, for_you_share)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id(brandId), String(videoId), piece, sqlTime(s.taken_at || Date.now()) || sqlTime(Date.now()), s.source,
  n(s.views), n(s.likes), n(s.comments), n(s.shares), n(s.saves), n(s.reach), n(s.avg_watch_s), n(s.completion_rate), n(s.for_you_share)).lastInsertRowid);
}

// A TikTok account's numbers for a day, once per (brand, account, day): a second pull replaces the numbers it brings and
// keeps the ones it does not (null never overwrites a known value).
export function upsertAccountDay(brandId, accountRef, day, d = {}) {
  run(`INSERT INTO tiktok_account_days (brand_id, account_ref, day, source, followers, followers_gained, followers_lost, profile_views, video_views, likes_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (brand_id, account_ref, day) DO UPDATE SET source = COALESCE(excluded.source, source),
         followers = COALESCE(excluded.followers, followers), followers_gained = COALESCE(excluded.followers_gained, followers_gained),
         followers_lost = COALESCE(excluded.followers_lost, followers_lost), profile_views = COALESCE(excluded.profile_views, profile_views),
         video_views = COALESCE(excluded.video_views, video_views), likes_total = COALESCE(excluded.likes_total, likes_total)`,
  id(brandId), String(accountRef), String(day), t(d.source), n(d.followers), n(d.followers_gained), n(d.followers_lost),
  n(d.profile_views), n(d.video_views), n(d.likes_total));
}

// Flags (or unflags) a video as boosted, i.e. the post_id of a paid ad. Returns how many rows changed (0: not this brand's).
export const markBoosted = (brandId, videoId, boosted = true) =>
  Number(run('UPDATE tiktok_videos SET boosted = ? WHERE brand_id = ? AND video_id = ?', boosted ? 1 : 0, id(brandId), String(videoId)).changes);

// The brand's target for a metric in a month ('YYYY-MM'), a whole number of 0 or more.
export function setTarget(brandId, metric, month, target, userId = null) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) throw new Error('A month looks like 2026-11.');
  if (target === null || target === undefined || typeof target === 'boolean' || String(target).trim() === '' || !Number.isInteger(Number(target)) || Number(target) < 0) throw new Error('A target is a whole number, 0 or more.');
  run(`INSERT INTO brand_targets (brand_id, metric, month, target, set_by, set_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (brand_id, metric, month) DO UPDATE SET target = excluded.target, set_by = excluded.set_by, set_at = excluded.set_at`,
  id(brandId), String(metric), String(month), Number(target), userId, new Date().toISOString());
}

// The target, or null when none is set (null, not 0).
export const getTarget = (brandId, metric, month) =>
  one('SELECT target FROM brand_targets WHERE brand_id = ? AND metric = ? AND month = ?', id(brandId), String(metric), String(month))?.target ?? null;
