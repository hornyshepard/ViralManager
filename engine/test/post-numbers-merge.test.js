// Phase 6, M1 (9 Dec 2026): a post's numbers in one table. metric_snapshots (the 6-hour pull, typed and imported numbers)
// and tiktok_video_snapshots (the TikTok dashboard's pull, 13 Nov) are filled here as main stored them before the merge:
// the 6-hour pull's rows with no video, the dashboard's rows in their own table with ISO times. Then the migration runs, as
// on the next start, and every reader is asked again. Where only one pull read a post, every answer is the one the old
// tables gave. Where both read it at about the same time and disagree (the clash), each reader keeps the pull it read
// before, so nothing changes and nothing is counted twice. Where a reader's own pull had nothing for a post, the other
// pull fills it: those are the only changes, and each is asserted here by name. The migration runs twice and copies
// nothing the second time; the old table stays, unwritten.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-post-numbers-merge-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_ENV_FILE: path.join(dir, 'none.env'),
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { one, all, run, migratePostNumbers, pieceRows, stampPiece } = await import('../lib/db.js');
await import('../lib/production.js');
const posted = await import('../lib/posted.js');
const store = await import('../lib/tiktok-store.js');
const d = await import('../lib/tiktok-dashboard.js');
const judge = await import('../lib/judge-run.js');
const accountNumbers = await import('../lib/account-numbers.js');
const production = await import('../lib/production.js');

const H = 3600000;
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);
const sql = t => new Date(t).toISOString().replace('T', ' ').slice(0, 19);
const iso = t => new Date(t).toISOString();

// ---------------------------------------------------------------- the data, as main stored it (before 9 Dec 2026)
run(`INSERT OR IGNORE INTO brands (id, slug, name) VALUES (2, 'other-brand', 'Other brand')`);
const prod = (b, video, account = null) => Number(run(`INSERT INTO productions (brand_id, kind, title, status, tiktok_video_id, account_id, tiktok_linked_at)
  VALUES (?, 'upload', 'p', 'done', ?, ?, ?)`, b, video, account, sql(NOW - 100 * H)).lastInsertRowid);
const A = prod(1, 'vA', 11);   // read by both pulls: the clash
const B = prod(1, 'vB', 11);   // its account is connected only to TikTok for Business: no 6-hour row, the dashboard has it
const C = prod(1, 'vC', 12);   // kept by hand (typed) on an account the dashboard reads through Business
const F = prod(1, 'vF', 12);   // the 6-hour pull reads it; the dashboard's pull does not (no row of vF there)
const G = prod(1, null, 12);   // an Instagram post, typed
const O = prod(2, 'vA', 21);   // another brand, a video with the same id
// metric_snapshots as main wrote it: lib/posted.js saveSnapshot (no video), typed.
const ms = (b, pid, source, at, views, likes = null) => run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, likes, comments, shares, taken_at)
  VALUES (?, ?, ?, ?, ?, 1, 2, ?)`, b, pid, source, views, likes ?? Math.round(views / 10), sql(at));
ms(1, A, 'tiktok', NOW - 30 * H, 1000); ms(1, A, 'tiktok', NOW - 6 * H, 1800);
ms(1, C, 'typed:tiktok', NOW - 10 * H, 500);
ms(1, F, 'tiktok', NOW - 50 * H, 200); ms(1, F, 'tiktok', NOW - 26 * H, 900); ms(1, F, 'tiktok', NOW - 2 * H, 1400);
ms(1, G, 'typed:instagram', NOW - 5 * H, 300);
ms(2, O, 'tiktok', NOW - 4 * H, 42);
// The dashboard's table, as lib/tiktok-store.js made and wrote it on main (ISO times), with its videos.
const video = (b, id, created, account = 'acc') => store.upsertVideo(b, { video_id: id, account_ref: account, created_at: iso(created), caption: `cap ${id}` });
for (const [b, id, created] of [[1, 'vA', NOW - 40 * H], [1, 'vB', NOW - 60 * H], [1, 'vC', NOW - 30 * H], [1, 'vE', NOW - 80 * H], [2, 'vA', NOW - 20 * H]]) video(b, id, created);
const tvs = (b, id, source, at, views, extra = {}) => run(`INSERT INTO tiktok_video_snapshots (brand_id, video_id, taken_at, source, views, likes, comments, shares, saves, reach)
  VALUES (?, ?, ?, ?, ?, ?, 1, 2, ?, ?)`, b, id, iso(at), source, views, Math.round(views / 10), extra.saves ?? null, extra.reach ?? null);
// vA: the dashboard's Display pull a minute or two after each 6-hour pull, with a different count (the clash).
tvs(1, 'vA', 'display', NOW - 30 * H + 60000, 1010); tvs(1, 'vA', 'display', NOW - 6 * H + 120000, 1750);
tvs(1, 'vB', 'business', NOW - 36 * H, 3000, { saves: 30, reach: 2400 }); tvs(1, 'vB', 'business', NOW - 12 * H, 4200, { saves: 40, reach: 3300 });
tvs(1, 'vC', 'business', NOW - 20 * H, 300, { reach: 250 }); tvs(1, 'vC', 'business', NOW - 2 * H, 650, { reach: 520 });
tvs(1, 'vE', 'display', NOW - 50 * H, 100); tvs(1, 'vE', 'display', NOW - 3 * H, 400);
tvs(2, 'vA', 'display', NOW - 3 * H, 55);
const OLD_ROWS = one('SELECT COUNT(*) AS n FROM tiktok_video_snapshots /* every brand */').n;
const MS_ROWS = one('SELECT COUNT(*) AS n FROM metric_snapshots /* every brand */').n;

// ---------------------------------------------------------------- the answers before: main's own queries on the old tables
const SRC = { tiktok: ['tiktok', 'typed:tiktok', 'import:tiktok'], instagram: ['typed:instagram', 'import:instagram'] };
const oldLatest = (b, pid, platform = 'tiktok') => {
  const s = one(`SELECT * FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND source IN (${SRC[platform].map(() => '?').join(', ')})
    ORDER BY taken_at DESC, id DESC LIMIT 1`, pid, b, ...SRC[platform]);
  return s ? { views: s.views, source: s.source, taken_at: s.taken_at } : null;
};
const oldMax = (b, pid) => one('SELECT MAX(views) AS v FROM metric_snapshots WHERE production_id = ? AND brand_id = ?', pid, b).v;
const oldMeasured = b => one('SELECT COUNT(DISTINCT production_id) AS n FROM metric_snapshots WHERE brand_id = ? AND production_id IS NOT NULL', b).n;
const oldTotals = b => all(`SELECT x.account_id, COUNT(*) AS posts, SUM(m.views) AS views FROM (SELECT account_id, id AS production_id FROM productions
    WHERE tiktok_video_id IS NOT NULL AND account_id IS NOT NULL AND brand_id = ?) x
  LEFT JOIN (SELECT production_id, MAX(views) AS views FROM metric_snapshots WHERE production_id IS NOT NULL AND brand_id = ? GROUP BY production_id) m
  ON m.production_id = x.production_id GROUP BY x.account_id ORDER BY x.account_id`, b, b);
// The old load(): every snapshot of the brand from the dashboard's table, then build() (test/tiktok-dashboard-load.test.js).
const oldDashboard = (b, window) => d.build({
  videos: all('SELECT * FROM tiktok_videos WHERE brand_id = ?', b),
  snapshots: all('SELECT * FROM tiktok_video_snapshots WHERE brand_id = ? ORDER BY video_id, taken_at', b),
  accountDays: [], paidRows: [], target: null, timeZone: null, connections: [], displayAccounts: 0, window, now: NOW });
const oldJudge = b => all(`SELECT v.video_id, s.views FROM tiktok_videos v JOIN tiktok_video_snapshots s ON s.id = (
    SELECT id FROM tiktok_video_snapshots WHERE brand_id = v.brand_id AND video_id = v.video_id AND views IS NOT NULL ORDER BY taken_at DESC, id DESC LIMIT 1)
  WHERE v.brand_id = ? AND v.boosted = 0 ORDER BY v.video_id`, b);
const BEFORE = {
  latest: Object.fromEntries([A, B, C, F].map(p => [p, oldLatest(1, p)])), instagram: oldLatest(1, G, 'instagram'), other: oldLatest(2, O),
  max: Object.fromEntries([A, B, C, F].map(p => [p, oldMax(1, p)])), measured: oldMeasured(1), totals: oldTotals(1),
  dashAll: oldDashboard(1, 'all'), dash7: oldDashboard(1, '7d'), dashOther: oldDashboard(2, 'all'), judge: oldJudge(1),
};
assert.equal(BEFORE.latest[B], null, 'before: a piece only the dashboard read has no numbers');

// ---------------------------------------------------------------- the merge: the next start
const COPIED = migratePostNumbers();
const asRow = s => (s ? { views: s.views, source: s.source, taken_at: s.taken_at } : null);
const newMax = (b, pid) => one(`SELECT MAX(views) AS v FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND ${pieceRows()}`, pid, b).v;

test('every dashboard row is copied once, with its source, its time in the table\'s form and its piece; the old table stays', () => {
  assert.equal(COPIED, OLD_ROWS);
  const rows = all('SELECT brand_id, video_id, production_id, source, taken_at, views, saves, reach, copied_from FROM metric_snapshots WHERE copied_from IS NOT NULL ORDER BY copied_from /* every brand */');
  assert.equal(rows.length, OLD_ROWS);
  assert.deepEqual({ ...rows.find(r => r.video_id === 'vB' && r.views === 4200) }, { brand_id: 1, video_id: 'vB', production_id: B, source: 'business',
    taken_at: sql(NOW - 12 * H), views: 4200, saves: 40, reach: 3300, copied_from: rows.find(r => r.views === 4200).copied_from });
  assert.equal(rows.find(r => r.video_id === 'vE').production_id, null, 'a video no piece is posted as has no piece');
  assert.deepEqual(rows.filter(r => r.video_id === 'vA').map(r => [r.brand_id, r.production_id]), [[1, A], [1, A], [2, O]], 'each brand\'s own piece');
  assert.ok(rows.every(r => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(r.taken_at)));
  assert.equal(one('SELECT COUNT(*) AS n FROM tiktok_video_snapshots /* every brand */').n, OLD_ROWS, 'the old table keeps its rows');
  // the 6-hour pull's older rows got their video
  assert.deepEqual(all(`SELECT DISTINCT production_id, video_id FROM metric_snapshots WHERE source = 'tiktok' ORDER BY production_id /* every brand */`)
    .map(r => [r.production_id, r.video_id]), [[A, 'vA'], [F, 'vF'], [O, 'vA']]);
  assert.equal(one(`SELECT video_id FROM metric_snapshots WHERE source = 'typed:tiktok' AND brand_id = 1`).video_id, null, 'typed rows know no video');
});

test('the migration runs on every start and copies nothing twice', () => {
  const n = one('SELECT COUNT(*) AS n FROM metric_snapshots /* every brand */').n;
  assert.equal(n, MS_ROWS + OLD_ROWS);
  assert.equal(migratePostNumbers(), 0);
  assert.equal(migratePostNumbers(), 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM metric_snapshots /* every brand */').n, n);
});

test('a piece read by one pull only, or kept by hand only: the same numbers as before', () => {
  assert.deepEqual(asRow(posted.latest(F)), BEFORE.latest[F]);
  assert.deepEqual(asRow(posted.latest(G, 'instagram')), BEFORE.instagram);
  assert.equal(newMax(1, F), BEFORE.max[F]);
  assert.deepEqual(posted.lastKnown(F), { views: 1400, likes: 140, comments: 1, shares: 2, saves: null });
});

test('the clash: both pulls read vA a minute apart and disagree; the piece keeps the 6-hour pull, /tiktok keeps its own', () => {
  // Signal, the goal view, Numbers: the 6-hour pull's 1,800, not the dashboard's 1,750 two minutes later.
  assert.deepEqual(asRow(posted.latest(A)), BEFORE.latest[A]);
  assert.deepEqual(asRow(posted.latest(A)), { views: 1800, source: 'tiktok', taken_at: sql(NOW - 6 * H) });
  assert.equal(newMax(1, A), BEFORE.max[A]);
  // The dashboard: vA's chain is the Display one, as before (1,750 lifetime, never 1,800).
  const after = d.load(1, 'all', NOW);
  const row = after.posts.find(p => p.video_id === 'vA');
  assert.equal(row.views, 1750);
  assert.equal(row.source, 'display');
  assert.deepEqual(row, BEFORE.dashAll.posts.find(p => p.video_id === 'vA'));
  // The judges: vA's latest dashboard reading.
  assert.equal(judge.postsFor().find(p => p.video_id === 'vA').views, 1750);
});

test('nothing is counted twice: the views of an account add each piece once, whichever pulls read it', () => {
  const totals = accountNumbers.totals();
  const before = new Map(BEFORE.totals.map(r => [r.account_id, r]));
  // Account 11: A (1,800 from the 6-hour pull, not 1,800 + 1,750) and B (newly 4,200, from the dashboard: see the next test).
  assert.equal(totals.get(11).posts, before.get(11).posts);
  assert.equal(totals.get(11).views, 1800 + 4200);
  assert.equal(before.get(11).views, 1800);
  // Account 12: F (1,400) and C (newly 650 from the dashboard, before 500 typed) and G (no TikTok video, not in this sum).
  assert.equal(totals.get(12).views, 1400 + 650);
  assert.equal(before.get(12).views, 1400 + 500);
});

test('what changes: a reader\'s own pull had nothing for the post, so the other pull fills it', () => {
  // B: the 6-hour pull never read it (its account is connected only to TikTok for Business). Before: no numbers.
  assert.equal(BEFORE.latest[B], null);
  assert.deepEqual(asRow(posted.latest(B)), { views: 4200, source: 'business', taken_at: sql(NOW - 12 * H) });
  assert.equal(newMax(1, B), 4200);
  // C: kept by hand (500 typed 10 h ago); the dashboard's Business pull read 650 two hours ago. The latest reading wins, as
  // between a typed and a pulled number before.
  assert.deepEqual(BEFORE.latest[C], { views: 500, source: 'typed:tiktok', taken_at: sql(NOW - 10 * H) });
  assert.deepEqual(asRow(posted.latest(C)), { views: 650, source: 'business', taken_at: sql(NOW - 2 * H) });
  // Posts with numbers (Signal, Measure): B is measured now.
  assert.equal(one(`SELECT COUNT(DISTINCT production_id) AS n FROM metric_snapshots WHERE brand_id = 1 AND production_id IS NOT NULL AND ${pieceRows()}`).n, BEFORE.measured + 1);
  // /tiktok: vF, which the dashboard's pull never read, comes in from the 6-hour pull: its gains add to the daily views.
  // It has no row in tiktok_videos, so the post table does not list it, as before.
  const after = d.load(1, 'all', NOW);
  assert.deepEqual(after.posts.map(p => p.video_id).sort(), BEFORE.dashAll.posts.map(p => p.video_id).sort());
  const gain = (r, day) => r.daily.find(x => x.day === day)?.views ?? null;
  const day = sql(NOW).slice(0, 10), yesterday = sql(NOW - 24 * H).slice(0, 10);
  assert.equal(gain(after, day) - gain(BEFORE.dashAll, day), 1400 - 900, 'vF\'s gain today');
  assert.equal(gain(after, yesterday) - (gain(BEFORE.dashAll, yesterday) ?? 0), 900 - 200, 'vF\'s gain yesterday');
});

test('the dashboard of a brand whose pulls do not overlap, and the 7-day window, are the same as before', () => {
  assert.deepEqual(d.load(2, 'all', NOW).posts, BEFORE.dashOther.posts);
  const after7 = d.load(1, '7d', NOW);
  assert.deepEqual(after7.posts, BEFORE.dash7.posts);
  assert.deepEqual(judge.postsFor().map(p => [p.video_id, p.views]), BEFORE.judge.map(r => [r.video_id, r.views]));
});

test('both pulls write the one table; the old one stays unwritten', () => {
  const id = store.addSnapshot(1, 'vB', { source: 'business', taken_at: iso(NOW - H), views: 4300, production_id: B });
  const r = one('SELECT * FROM metric_snapshots WHERE id = ? AND brand_id = 1', id);
  assert.deepEqual([r.video_id, r.production_id, r.source, r.taken_at, r.views], ['vB', B, 'business', sql(NOW - H), 4300]);
  assert.equal(one('SELECT COUNT(*) AS n FROM tiktok_video_snapshots /* every brand */').n, OLD_ROWS);
  assert.equal(posted.latest(B).views, 4300);
  // The dashboard reads it back in its old shape: an ISO time.
  assert.equal(d.load(1, 'all', NOW).posts.find(p => p.video_id === 'vB').updated_at, iso(NOW - H));
});

test('a piece linked to another post loses the old post\'s dashboard rows; a removed piece leaves them to its account', () => {
  run(`UPDATE productions SET tiktok_video_id = 'vE' WHERE id = ? AND brand_id = 1`, C);
  stampPiece(1, C, 'vE');   // as lib/posted.js link() does once it saved the new post
  assert.deepEqual(all(`SELECT DISTINCT video_id FROM metric_snapshots WHERE brand_id = 1 AND production_id = ? AND source IN ('business', 'display')`, C).map(r => r.video_id), ['vE']);
  assert.equal(posted.latest(C).views, 400, 'vE\'s latest Display reading');
  production.remove(C);
  assert.equal(one(`SELECT COUNT(*) AS n FROM metric_snapshots WHERE brand_id = 1 AND production_id = ?`, C).n, 0);
  assert.equal(one(`SELECT COUNT(*) AS n FROM metric_snapshots WHERE brand_id = 1 AND video_id IN ('vC', 'vE') AND source IN ('business', 'display')`).n, 4, 'the account\'s readings stay');
  assert.equal(one(`SELECT COUNT(*) AS n FROM metric_snapshots WHERE brand_id = 1 AND source = 'typed:tiktok'`).n, 0, 'the piece\'s typed numbers go with it');
});

test('checkpoints are taken from the 6-hour pull only: a post the dashboard alone reads gets numbers, not checkpoints', async () => {
  const cp = await import('../lib/checkpoints.js');
  cp.capture({ now: NOW });
  assert.deepEqual(cp.forProduction(B), [], 'B: Business readings fill its numbers, never its learning checkpoints');
  assert.ok(cp.forProduction(F).length > 0, 'F: the 6-hour pull\'s readings make its checkpoints, as before');
  assert.ok(cp.forProduction(A).every(c => c.views !== 1010 && c.views !== 1750), 'A: never from the dashboard\'s readings');
});
