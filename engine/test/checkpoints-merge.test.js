// Phase 6, M2 (9 Dec 2026): the two checkpoint tables become one. result_checkpoints (pulled TikTok rows, 19 Nov) and
// post_checkpoints (typed rows, 8 Dec) are built here as they were on main before the merge, with rows in each and the
// same post at the same mark in both. Then lib/checkpoints.js loads, its migration runs, and every reader must give the
// answers the old tables gave: the learning rows (forBrand, forProduction), each post's 24 h / 48 h / 7 days view, which
// row wins on a clash, and the API. The migration runs twice and changes nothing the second time; the old table stays.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-checkpoints-merge-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_ENV_FILE: path.join(dir, 'none.env'),
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { db, one, all, run, token } = await import('../lib/db.js');
const H = 3600000;
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);
const sql = t => new Date(t).toISOString().replace('T', ' ').slice(0, 19);
const iso = t => new Date(t).toISOString();
const cols = t => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);

// ---------------------------------------------------------------- the two tables as main had them (before 9 Dec 2026)
assert.ok(!cols('post_checkpoints').length && !cols('result_checkpoints').length, 'nothing has made the checkpoint tables yet');
db.exec(`
CREATE TABLE IF NOT EXISTS result_checkpoints (
  brand_id INTEGER NOT NULL REFERENCES brands(id), production_id INTEGER NOT NULL, video_id TEXT NOT NULL,
  tiktok_account_id INTEGER, mark TEXT NOT NULL CHECK (mark IN ('24h','48h','7d')), posted_at TEXT NOT NULL,
  snapshot_id INTEGER NOT NULL, taken_at TEXT NOT NULL, age_h REAL NOT NULL, late INTEGER NOT NULL DEFAULT 0,
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, median_views REAL, median_n INTEGER NOT NULL,
  ratio REAL, PRIMARY KEY (brand_id, production_id, mark));
CREATE TABLE IF NOT EXISTS post_checkpoints (
  brand_id INTEGER NOT NULL REFERENCES brands(id), post TEXT NOT NULL, mark TEXT NOT NULL CHECK (mark IN ('24h','48h','7d')),
  production_id INTEGER, piece TEXT, platform TEXT NOT NULL, posted_at TEXT NOT NULL,
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER,
  source TEXT NOT NULL, taken_at TEXT NOT NULL, age_h REAL NOT NULL, late INTEGER NOT NULL DEFAULT 0,
  snapshot_id INTEGER, entered_by INTEGER, PRIMARY KEY (brand_id, post, mark));`);
run(`INSERT OR IGNORE INTO brands (id, slug, name) VALUES (2, 'other-brand', 'Other brand')`);

// Pulled rows: 6 posts of account 77 (brand 1) at 24h/48h/7d, one late; one post of brand 2 with the same production id.
const CLASH = 9001;   // pulled at 24h and 48h, and typed at 24h while TikTok was not connected
const pulled = [];
for (let i = 0; i < 6; i++) {
  const pid = 9100 + i, posted = NOW - (400 - i * 40) * H;
  for (const [mark, h] of [['24h', 25], ['48h', 49], ['7d', 170]]) {
    const late = i === 2 && mark === '24h' ? 1 : 0;
    pulled.push([1, pid, `v${pid}`, 77, mark, sql(posted), 500 + pulled.length, sql(posted + (late ? 40 : h) * H), late ? 40 : h, late,
      1000 + i * 100 + h, 50 + i, 3, 2, i >= 3 ? 1100 : null, Math.min(i, 5), i >= 3 ? (1000 + i * 100 + h) / 1100 : null]);
  }
}
const clashPosted = NOW - 60 * H;
pulled.push([1, CLASH, 'vclash', 77, '24h', sql(clashPosted), 900, sql(clashPosted + 25 * H), 25, 0, 1500, 150, 3, 2, 1200, 6, 1.25]);
pulled.push([1, CLASH, 'vclash', 77, '48h', sql(clashPosted), 901, sql(clashPosted + 50 * H), 50, 0, 2500, 250, 3, 2, 2000, 6, 1.25]);
pulled.push([2, 9100, 'vother', 88, '24h', sql(NOW - 100 * H), 902, sql(NOW - 75 * H), 25, 0, 42, 1, 0, 0, null, 0, null]);
for (const r of pulled) {
  run(`INSERT INTO result_checkpoints (brand_id, production_id, video_id, tiktok_account_id, mark, posted_at, snapshot_id, taken_at, age_h, late,
    views, likes, comments, shares, median_views, median_n, ratio) VALUES (${r.map(() => '?').join(', ')})`, ...r);
}
// Typed rows: the clash post at 24h (typed on Numbers), an Instagram post at 24h and 48h (one imported), a piece's LinkedIn post.
const typed = [
  [1, `p${CLASH}:tiktok`, '24h', CLASH, null, 'tiktok', iso(clashPosted), 900, 90, 1, 1, null, 'hand', iso(clashPosted + 26 * H), 26, 0, 31, 2],
  [1, 'p9200:instagram', '24h', 9200, 'pc-ig', 'instagram', iso(NOW - 60 * H), 400, 40, 4, 0, 7, 'hand', iso(NOW - 35 * H), 25, 0, 32, 2],
  [1, 'p9200:instagram', '48h', 9200, 'pc-ig', 'instagram', iso(NOW - 60 * H), 600, 60, 6, 0, 9, 'import', iso(NOW - 11 * H), 49, 0, 33, null],
  [1, 'pp5', '24h', null, 'pc-li', 'linkedin', iso(NOW - 30 * H), 120, 12, 2, 1, null, 'hand', iso(NOW - 5 * H), 25, 0, null, 2],
];
for (const r of typed) {
  run(`INSERT INTO post_checkpoints (brand_id, post, mark, production_id, piece, platform, posted_at, views, likes, comments, shares, saves,
    source, taken_at, age_h, late, snapshot_id, entered_by) VALUES (${r.map(() => '?').join(', ')})`, ...r);
}

// ---------------------------------------------------------------- the answers before: main's own queries
const ORDER = "ORDER BY CASE mark WHEN '24h' THEN 1 WHEN '48h' THEN 2 ELSE 3 END";
const oldForProduction = (b, pid) => all(`SELECT * FROM result_checkpoints WHERE brand_id = ? AND production_id = ? ${ORDER}`, b, pid);
const oldForBrand = (b, { mark = null, since = null } = {}) => all(`SELECT * FROM result_checkpoints WHERE brand_id = ? AND (? IS NULL OR mark = ?) AND (? IS NULL OR posted_at >= ?)
  ORDER BY posted_at DESC, production_id DESC`, b, mark, mark, since, since);
const oldMedian = (b, acc, mark, pid, posted) => all(`SELECT views FROM result_checkpoints WHERE brand_id = ? AND tiktok_account_id IS ? AND mark = ? AND production_id != ?
  AND posted_at < ? ORDER BY posted_at DESC LIMIT 20`, b, acc, mark, pid, posted);
const pids = [...new Set(pulled.map(r => r[1]))];
const queries = [[1, {}], [1, { mark: '48h' }], [1, { mark: '7d' }], [1, { since: sql(NOW - 14 * 24 * H) }], [1, { mark: '48h', since: sql(NOW - 14 * 24 * H) }], [2, {}]];
const BEFORE = {
  forBrand: queries.map(([b, o]) => oldForBrand(b, o)),
  forProduction: [1, 2].flatMap(b => pids.map(pid => oldForProduction(b, pid))),
  median: oldMedian(1, 77, '24h', CLASH, sql(clashPosted)),
  typed: all('SELECT * FROM post_checkpoints ORDER BY brand_id, post, mark'),
};
assert.equal(BEFORE.forBrand[0].length, 20);
assert.ok(BEFORE.median.length >= 3);

// ---------------------------------------------------------------- the merge: lib/checkpoints.js loads and migrates
const { withBrand } = await import('../lib/brand-context.js');
const cp = await import('../lib/checkpoints.js');
const { createApp } = await import('../server.js');
const pcs = await import('../lib/post-checkpoints.js');

let server, base, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('one table: every pulled row is copied with its source, the typed rows are kept, the old table stays as it was', () => {
  assert.ok(cols('post_checkpoints').includes('pulled'));
  assert.equal(one('SELECT COUNT(*) n FROM post_checkpoints WHERE pulled = 1').n, pulled.length);
  assert.deepEqual(all("SELECT DISTINCT source, platform FROM post_checkpoints WHERE pulled = 1").map(r => [r.source, r.platform]), [["tiktok", "tiktok"]]);
  assert.equal(one(`SELECT post FROM post_checkpoints WHERE pulled = 1 AND brand_id = 1 AND production_id = ? LIMIT 1`, CLASH).post, `p${CLASH}:tiktok`);
  const typedCols = Object.keys(BEFORE.typed[0]).join(', ');
  assert.deepEqual(all(`SELECT ${typedCols} FROM post_checkpoints WHERE pulled = 0 ORDER BY brand_id, post, mark`), BEFORE.typed, 'the typed rows, unchanged');
  assert.equal(one('SELECT COUNT(*) n FROM result_checkpoints').n, pulled.length, 'the old table keeps its rows');
  assert.equal(one(`SELECT COUNT(*) n FROM post_checkpoints WHERE brand_id = 1 AND post = ? AND mark = '24h'`, `p${CLASH}:tiktok`).n, 2, 'both rows of the clash are kept');
});

test('the migration runs again on every start and copies nothing twice', () => {
  const n = one('SELECT COUNT(*) n FROM post_checkpoints').n;
  assert.equal(cp.migrate(), 0);
  assert.equal(cp.migrate(), 0);
  assert.equal(one('SELECT COUNT(*) n FROM post_checkpoints').n, n);
});

test('the learning rows are the same: forBrand, forProduction and the rolling median', () => {
  assert.deepEqual(queries.map(([b, o]) => cp.forBrand(b, o)), BEFORE.forBrand);
  assert.deepEqual([1, 2].flatMap(b => pids.map(pid => withBrand({ id: b, slug: `b${b}`, name: `b${b}` }, () => cp.forProduction(pid)))), BEFORE.forProduction);
  const median = all(`SELECT views FROM post_checkpoints WHERE brand_id = 1 AND pulled = 1 AND tiktok_account_id IS 77 AND mark = '24h' AND production_id != ?
    AND posted_at < ? ORDER BY posted_at DESC LIMIT 20`, CLASH, sql(clashPosted));
  assert.deepEqual(median, BEFORE.median);
});

test('a clash: the pulled row wins while TikTok is connected, the typed one while the post is kept by hand', () => {
  const post = how => ({ key: `p${CLASH}:tiktok`, production_id: CLASH, platform: 'tiktok', how, posted_at: iso(clashPosted) });
  const view = how => pcs.checkpointsOf(post(how), NOW).map(c => [c.mark, c.state, c.source, c.numbers?.views ?? null, c.ratio ?? null]);
  assert.deepEqual(view('pulled'), [['24h', 'taken', 'tiktok', 1500, 1.25], ['48h', 'taken', 'tiktok', 2500, 1.25], ['7d', 'upcoming', null, null, null]]);
  assert.deepEqual(view('hand'), [['24h', 'taken', 'hand', 900, null], ['48h', 'due', null, null, null], ['7d', 'upcoming', null, null, null]]);
  const ig = pcs.checkpointsOf({ key: 'p9200:instagram', production_id: 9200, platform: 'instagram', how: 'hand', posted_at: iso(NOW - 60 * H) }, NOW);
  assert.deepEqual(ig.map(c => [c.mark, c.state, c.source, c.numbers?.views ?? null, c.numbers?.saves ?? null]),
    [['24h', 'taken', 'hand', 400, 7], ['48h', 'taken', 'import', 600, 9], ['7d', 'upcoming', null, null, null]]);
});

test('a new pull is written to the one table only, and typing by hand never touches a pulled row', () => {
  const old = one('SELECT COUNT(*) n FROM result_checkpoints').n;
  const r = cp.writePulled({ brand_id: 1, production_id: 9300, video_id: 'vnew', tiktok_account_id: 77, mark: '24h', posted_at: sql(NOW - 30 * H), snapshot_id: 1,
    taken_at: sql(NOW - 5 * H), age_h: 25, late: 0, views: 10, median_n: 0 });
  assert.equal(r.changes, 1);
  assert.equal(cp.writePulled({ brand_id: 1, production_id: 9300, video_id: 'vnew', mark: '24h', posted_at: sql(NOW - 30 * H), taken_at: sql(NOW), age_h: 30, views: 99 }).changes, 0,
    'the first pull at a mark stays');
  assert.equal(one('SELECT COUNT(*) n FROM result_checkpoints').n, old);
  assert.equal(cp.forProduction(9300)[0].views, 10);
});

test('the API keeps its shape: GET /api/v1/checkpoints lists due and waiting, never a taken checkpoint', async () => {
  run(`INSERT INTO productions (brand_id, kind, status, title, tiktok_video_id, tiktok_linked_at) VALUES (1, 'upload', 'done', 'Kept by hand', '7400000000000000777', datetime('now', '-30 hours'))`);
  const r = await fetch(`${base}/api/v1/checkpoints`, { headers: { authorization: `Bearer ${key}` } });
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.ok, true);
  assert.ok(Array.isArray(body.due) && Array.isArray(body.waiting));
  assert.equal(body.due.length, 1, 'the post kept by hand asks for its 24 h numbers');
  for (const c of [...body.due, ...body.waiting]) {
    assert.deepEqual(Object.keys(c).sort(), ['account', 'channel', 'closes_at', 'due_at', 'label', 'mark', 'piece', 'platform', 'post', 'posted_at', 'production_id', 'url'].sort());
  }
});
