// Result checkpoints: each linked post's numbers at 24 h, 48 h and 7 d after it went up, against the rolling median of
// the same account at the same mark (the latest WINDOW earlier posts). The first TikTok pull at or after a mark is kept;
// a pull that came more than LATE_AFTER hours past the mark is marked late. Fewer than MIN_N earlier posts give no
// median (an honest null), never a guess. The 6-hour run (lib/scheduler.js) captures after it pulls; the learning jobs
// read the rows through forProduction and forBrand.
//
// One table for every checkpoint (phase 6, M2, 9 Dec 2026): post_checkpoints. A pulled row (pulled = 1, source "tiktok")
// is written here; a row typed by hand or imported (pulled = 0) is written by lib/post-checkpoints.js. Both can stand
// for the same post and mark: a post kept by hand while TikTok was not connected, pulled once it was. Neither replaces
// the other; the readers choose (lib/post-checkpoints.js takenRow: the pulled row while TikTok is connected, else the
// typed one; the learning jobs read pulled rows only), as they did when the rows were in two tables.
// result_checkpoints is the older table of pulled rows (19 Nov 2026 to 9 Dec 2026). It is no longer written: on every
// start its rows are copied here once (migrate), and it stays so nothing is lost and a revert still finds them.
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

// The one table. post: p<production>:<platform> for a post in Numbers, pp<piece post id> for another (lib/post-checkpoints.js).
// A pulled row keeps posted_at and taken_at as TikTok and the pull gave them (the rolling median compares them as written);
// a typed row keeps them as ISO times.
const POST_CHECKPOINTS = `(
  brand_id INTEGER NOT NULL REFERENCES brands(id), post TEXT NOT NULL, mark TEXT NOT NULL CHECK (mark IN ('24h','48h','7d')),
  pulled INTEGER NOT NULL DEFAULT 0 CHECK (pulled IN (0, 1)),
  production_id INTEGER, piece TEXT, platform TEXT NOT NULL, posted_at TEXT NOT NULL,
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER,
  source TEXT NOT NULL, taken_at TEXT NOT NULL, age_h REAL NOT NULL, late INTEGER NOT NULL DEFAULT 0,
  snapshot_id INTEGER, entered_by INTEGER,
  video_id TEXT, tiktok_account_id INTEGER, median_views REAL, median_n INTEGER, ratio REAL,
  PRIMARY KEY (brand_id, post, mark, pulled))`;
const TYPED_COLS = ['brand_id', 'post', 'mark', 'production_id', 'piece', 'platform', 'posted_at', 'views', 'likes', 'comments', 'shares', 'saves',
  'source', 'taken_at', 'age_h', 'late', 'snapshot_id', 'entered_by'];
// A pulled row as result_checkpoints had it: what forProduction and forBrand give, column for column.
const PULLED_ROW = `brand_id, production_id, video_id, tiktok_account_id, mark, posted_at, snapshot_id, taken_at, age_h, late,
  views, likes, comments, shares, median_views, median_n, ratio`;

// Makes the one table, or brings one made on 8 Dec 2026 (typed rows only, key brand_id, post, mark) to it, then copies
// the rows of result_checkpoints that are not in it yet. Idempotent: run on every start, it changes nothing the second time.
// Returns how many rows it copied.
export function migrate() {
  db.exec(`CREATE TABLE IF NOT EXISTS post_checkpoints ${POST_CHECKPOINTS}`);
  const cols = db.prepare('PRAGMA table_info(post_checkpoints)').all().map(c => c.name);
  if (!cols.includes('pulled')) {
    // The key gets pulled, so it is rebuilt once with the same rows (SQLite cannot change a primary key in place).
    const keep = TYPED_COLS.filter(c => cols.includes(c)).join(', ');
    db.exec('BEGIN');
    try {
      db.exec(`CREATE TABLE post_checkpoints_new ${POST_CHECKPOINTS};
        INSERT INTO post_checkpoints_new (${keep}, pulled) SELECT ${keep}, 0 FROM post_checkpoints /* every brand */;
        DROP TABLE post_checkpoints;
        ALTER TABLE post_checkpoints_new RENAME TO post_checkpoints;`);
      db.exec('COMMIT');
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
    }
  }
  db.exec(`CREATE INDEX IF NOT EXISTS post_checkpoints_pulled ON post_checkpoints (brand_id, pulled, production_id, mark);
    CREATE INDEX IF NOT EXISTS post_checkpoints_median ON post_checkpoints (brand_id, pulled, tiktok_account_id, mark, posted_at)`);
  // Every brand's rows, never twice: the key (brand, post, mark, pulled) refuses a row copied before.
  return Number(run(`INSERT OR IGNORE INTO post_checkpoints (brand_id, post, mark, pulled, production_id, platform, posted_at, views, likes, comments, shares,
      source, taken_at, age_h, late, snapshot_id, video_id, tiktok_account_id, median_views, median_n, ratio)
    SELECT brand_id, 'p' || production_id || ':tiktok', mark, 1, production_id, 'tiktok', posted_at, views, likes, comments, shares,
      'tiktok', taken_at, age_h, late, snapshot_id, video_id, tiktok_account_id, median_views, median_n, ratio FROM result_checkpoints /* every brand */`).changes);
}
migrate();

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
  const rows = all(`SELECT views FROM post_checkpoints WHERE brand_id = ? AND pulled = 1 AND tiktok_account_id IS ? AND mark = ? AND production_id != ?
                    AND posted_at < ? ORDER BY posted_at DESC LIMIT ?`, B(), p.tiktok_account_id ?? null, mark, p.id, posted, WINDOW);
  const views = rows.map(r => r.views);
  const n = views.filter(v => typeof v === 'number').length;
  return { median_views: n >= MIN_N ? median(views) : null, median_n: n };
}

// Writes one pulled checkpoint, unless the post has one at that mark already (the first pull at or after the mark wins).
// Returns the run result: changes is 0 when it was there.
export function writePulled(r) {
  return run(`INSERT OR IGNORE INTO post_checkpoints (brand_id, post, mark, pulled, production_id, platform, posted_at, views, likes, comments, shares,
      source, taken_at, age_h, late, snapshot_id, video_id, tiktok_account_id, median_views, median_n, ratio)
    VALUES (?, ?, ?, 1, ?, 'tiktok', ?, ?, ?, ?, ?, 'tiktok', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  r.brand_id, `p${r.production_id}:tiktok`, r.mark, r.production_id, r.posted_at, r.views ?? null, r.likes ?? null, r.comments ?? null, r.shares ?? null,
  r.taken_at, r.age_h, r.late ? 1 : 0, r.snapshot_id ?? null, r.video_id ?? null, r.tiktok_account_id ?? null, r.median_views ?? null, r.median_n ?? 0, r.ratio ?? null);
}

// Adds the checkpoints that are due and not recorded yet. Returns how many rows it added.
export function capture({ now = Date.now() } = {}) {
  const pieces = all('SELECT id, tiktok_video_id, tiktok_account_id, tiktok_linked_at FROM productions WHERE brand_id = ? AND tiktok_video_id IS NOT NULL', B())
    .map(p => ({ ...p, posted: postedAt(p) })).filter(p => Number.isFinite(ms(p.posted)))
    .sort((a, b) => ms(a.posted) - ms(b.posted)); // the earlier posts first, so a later one's median can count them
  let added = 0;
  for (const p of pieces) {
    const have = new Set(all('SELECT mark FROM post_checkpoints WHERE brand_id = ? AND pulled = 1 AND production_id = ?', B(), p.id).map(r => r.mark));
    const start = ms(p.posted);
    // The 6-hour pull's readings only (phase 6, M1): the dashboard's readings of a post the 6-hour pull has none of fill
    // the piece's numbers (lib/db.js pieceRows), not its checkpoints. A Business reading lags 24-48 h, so it would land
    // late, and a new checkpoint would move the rolling median of every other post of the account.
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
      const r = writePulled({ brand_id: B(), production_id: p.id, video_id: String(p.tiktok_video_id), tiktok_account_id: p.tiktok_account_id ?? null, mark,
        posted_at: p.posted, snapshot_id: s.id, taken_at: s.taken_at, age_h, late, views: s.views ?? null, likes: s.likes ?? null,
        comments: s.comments ?? null, shares: s.shares ?? null, median_views, median_n, ratio });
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
  return all(`SELECT ${PULLED_ROW} FROM post_checkpoints WHERE brand_id = ? AND pulled = 1 AND production_id = ?
              ORDER BY CASE mark WHEN '24h' THEN 1 WHEN '48h' THEN 2 ELSE 3 END`, B(), Number(productionId));
}

// A brand's checkpoints, newest post first; mark and since (a posted_at lower bound) narrow it.
export function forBrand(brandId, { mark = null, since = null } = {}) {
  return all(`SELECT ${PULLED_ROW} FROM post_checkpoints WHERE brand_id = ? AND pulled = 1 AND (? IS NULL OR mark = ?) AND (? IS NULL OR posted_at >= ?)
              ORDER BY posted_at DESC, production_id DESC`, Number(brandId), mark, mark, since, since);
}
