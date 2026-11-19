// Result checkpoints: each linked post's numbers at 24 h, 48 h and 7 d after it went up, against the rolling median of
// the same account at the same mark (the latest WINDOW earlier posts). The first TikTok pull at or after a mark is kept;
// a pull that came more than LATE_AFTER hours past the mark is marked late. Fewer than MIN_N earlier posts give no
// median (an honest null), never a guess. The 6-hour run (lib/scheduler.js) captures after it pulls; the learning jobs
// read the rows through forProduction and forBrand.
import { db, one, all, run } from './db.js';
import { B } from './brand-context.js';
import { median } from './patterns.js';
import * as ledger from './ledger.js';
import './tiktok-store.js'; // tiktok_videos, for the time TikTok gives a post

db.exec(`
CREATE TABLE IF NOT EXISTS result_checkpoints (
  brand_id INTEGER NOT NULL REFERENCES brands(id), production_id INTEGER NOT NULL, video_id TEXT NOT NULL,
  tiktok_account_id INTEGER, mark TEXT NOT NULL CHECK (mark IN ('24h','48h','7d')), posted_at TEXT NOT NULL,
  snapshot_id INTEGER NOT NULL, taken_at TEXT NOT NULL, age_h REAL NOT NULL, late INTEGER NOT NULL DEFAULT 0,
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, median_views REAL, median_n INTEGER NOT NULL,
  ratio REAL, PRIMARY KEY (brand_id, production_id, mark));
`);

export const MARKS = { '24h': 24, '48h': 48, '7d': 168 };
export const LATE_AFTER = { '24h': 12, '48h': 12, '7d': 24 };
export const WINDOW = 20;
export const MIN_N = 3;
const HOUR = 3600000;

// SQLite's "YYYY-MM-DD HH:MM:SS" carries no zone and is UTC; anything else is read as written.
const ms = s => (s == null ? NaN : Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? `${s.replace(' ', 'T')}Z` : s));

// When the post went up: TikTok's own time when the video is stored, else when it was linked.
export function postedAt(p) {
  const v = one('SELECT created_at FROM tiktok_videos WHERE brand_id = ? AND video_id = ?', B(), String(p.tiktok_video_id))?.created_at;
  return v || p.tiktok_linked_at || null;
}

// The rolling median of views at a mark, for the account, over the latest WINDOW posts before this one.
function rolling(p, mark, posted) {
  const rows = all(`SELECT views FROM result_checkpoints WHERE brand_id = ? AND tiktok_account_id IS ? AND mark = ? AND production_id != ?
                    AND posted_at < ? ORDER BY posted_at DESC LIMIT ?`, B(), p.tiktok_account_id ?? null, mark, p.id, posted, WINDOW);
  const views = rows.map(r => r.views);
  const n = views.filter(v => typeof v === 'number').length;
  return { median_views: n >= MIN_N ? median(views) : null, median_n: n };
}

// Adds the checkpoints that are due and not recorded yet. Returns how many rows it added.
export function capture({ now = Date.now() } = {}) {
  const pieces = all('SELECT id, tiktok_video_id, tiktok_account_id, tiktok_linked_at FROM productions WHERE brand_id = ? AND tiktok_video_id IS NOT NULL', B())
    .map(p => ({ ...p, posted: postedAt(p) })).filter(p => Number.isFinite(ms(p.posted)))
    .sort((a, b) => ms(a.posted) - ms(b.posted)); // the earlier posts first, so a later one's median can count them
  let added = 0;
  for (const p of pieces) {
    const have = new Set(all('SELECT mark FROM result_checkpoints WHERE brand_id = ? AND production_id = ?', B(), p.id).map(r => r.mark));
    const start = ms(p.posted);
    const snaps = all(`SELECT id, views, likes, comments, shares, taken_at FROM metric_snapshots WHERE brand_id = ? AND production_id = ? AND source = 'tiktok'`, B(), p.id)
      .map(s => ({ ...s, at: ms(s.taken_at) })).filter(s => Number.isFinite(s.at) && s.at <= now).sort((a, b) => a.at - b.at);
    for (const [mark, h] of Object.entries(MARKS)) {
      if (have.has(mark)) continue;
      const s = snaps.find(x => x.at >= start + h * HOUR);
      if (!s) continue; // not due yet, or no pull since: the next run looks again
      const age_h = Math.round(((s.at - start) / HOUR) * 100) / 100;
      const late = age_h - h > LATE_AFTER[mark] ? 1 : 0;
      const { median_views, median_n } = rolling(p, mark, p.posted);
      const ratio = median_views && typeof s.views === 'number' ? s.views / median_views : null;
      const r = run(`INSERT OR IGNORE INTO result_checkpoints (brand_id, production_id, video_id, tiktok_account_id, mark, posted_at, snapshot_id, taken_at,
                     age_h, late, views, likes, comments, shares, median_views, median_n, ratio) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        B(), p.id, String(p.tiktok_video_id), p.tiktok_account_id ?? null, mark, p.posted, s.id, s.taken_at, age_h, late,
        s.views ?? null, s.likes ?? null, s.comments ?? null, s.shares ?? null, median_views, median_n, ratio);
      if (!r.changes) continue;
      added++;
      ledger.record({ vetto: true }, { kind: 'outcome', action: 'checkpoint', subject: { type: 'production', id: p.id }, dedupeKey: `checkpoint:${p.id}:${mark}`,
        payload: { mark, age_h, late, views: s.views ?? null, likes: s.likes ?? null, comments: s.comments ?? null, shares: s.shares ?? null, median_views, median_n, ratio } });
    }
  }
  return added;
}

// A production's checkpoints, in mark order (this brand).
export function forProduction(productionId) {
  return all(`SELECT * FROM result_checkpoints WHERE brand_id = ? AND production_id = ?
              ORDER BY CASE mark WHEN '24h' THEN 1 WHEN '48h' THEN 2 ELSE 3 END`, B(), Number(productionId));
}

// A brand's checkpoints, newest post first; mark and since (a posted_at lower bound) narrow it.
export function forBrand(brandId, { mark = null, since = null } = {}) {
  return all(`SELECT * FROM result_checkpoints WHERE brand_id = ? AND (? IS NULL OR mark = ?) AND (? IS NULL OR posted_at >= ?)
              ORDER BY posted_at DESC, production_id DESC`, Number(brandId), mark, mark, since, since);
}
