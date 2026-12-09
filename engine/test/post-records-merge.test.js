// Phase 6, M3 (9 Dec 2026): one record per post. manual_posts, piece_posts and the posts list of piece_results are filled
// here as main stored them before the merge, with the same post written in two of the three places. Then the copy runs,
// as on the next start: every old row is in `posts` once, a post written twice is one row, the old tables are not
// touched, and a second run copies nothing. Then the readers: Posted, the piece's posts and their checkpoint keys, the
// evidence's links, attachResult.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-post-records-merge-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_ENV_FILE: path.join(dir, 'none.env'),
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { one, all, run } = await import('../lib/db.js');
await import('../lib/production.js');
const posted = await import('../lib/posted.js');
const pieces = await import('../lib/pieces.js');
const precedents = await import('../lib/precedents.js');
const checkpoints = await import('../lib/post-checkpoints.js');
const records = await import('../lib/post-records.js');

const now = new Date();
const sql = t => new Date(t).toISOString().replace('T', ' ').slice(0, 19);
const H = 3600000;
const T = now.getTime();

// ---------------------------------------------------------------- the data, as main stored it (before 9 Dec 2026)
run(`INSERT OR IGNORE INTO brands (id, slug, name) VALUES (2, 'other-brand', 'Other brand')`);
const acct = Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Bica', 'instagram', 'bica')`).lastInsertRowid);
const prod = (b, title, video = null) => Number(run(`INSERT INTO productions (brand_id, kind, title, status, tiktok_video_id, tiktok_share_url, tiktok_linked_at)
  VALUES (?, 'upload', ?, 'done', ?, ?, ?)`, b, title, video, video ? `https://www.tiktok.com/@bica/video/${video}` : null, video ? sql(T - 30 * H) : null).lastInsertRowid);
const manual = (b, p, platform, postId, url, at, account = null) => Number(run(`INSERT INTO manual_posts (brand_id, production_id, platform, post_id, url, posted_by, posted_at, account_id)
  VALUES (?, ?, ?, ?, ?, 2, ?, ?)`, b, p, platform, postId, url, sql(at), account).lastInsertRowid);
const piecePost = (b, piece, platform, url, postId, at, production = null, source = 'social-mcp', job = null) => Number(run(`INSERT INTO piece_posts
  (brand_id, piece, platform, account_id, account, url, post_id, posted_at, job_id, source, production_id, recorded_by) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 2)`,
b, piece, platform, '@bica', url, postId, new Date(at).toISOString(), job, source, production).lastInsertRowid);
const igUrl = code => `https://www.instagram.com/reel/${code}/`;

// 1. an Instagram post kept by hand, a piece's post too: written in manual_posts and piece_posts (the duplicate)
const P1 = prod(1, 'Both places');
const M1 = manual(1, P1, 'instagram', 'IG1', igUrl('IG1'), T - 20 * H, acct);
const PP1 = piecePost(1, 'piece-one', 'instagram', igUrl('IG1'), 'IG1', T - 22 * H, P1, 'social-mcp', 'job-1');
// 2. a TikTok video linked to its piece: its manual row was deleted on link (pieces.js), the piece's post stays
const P2 = prod(1, 'Linked', '7400000000000000002');
const PP2 = piecePost(1, 'piece-two', 'tiktok', 'https://www.tiktok.com/@bica/video/7400000000000000002', '7400000000000000002', T - 31 * H, P2, 'hand');
// 3. a post typed before any piece existed (no piece): kept by hand only
const P3 = prod(1, 'Typed before a piece');
const M3 = manual(1, P3, 'instagram', 'IG3', igUrl('IG3'), T - 5 * H, acct);
// 4. a LinkedIn post of a piece: piece_posts only
const PP4 = piecePost(1, 'piece-four', 'linkedin', 'https://www.linkedin.com/posts/bica-activity-1', null, T - 10 * H, null, 'hand');
// 5. a result's links: one is the post kept by hand (the duplicate), one is only there
const P5 = prod(1, 'With a result');
const M5 = manual(1, P5, 'instagram', 'IG5', igUrl('IG5'), T - 40 * H, acct);
run(`INSERT INTO piece_results (brand_id, production_id, posts, numbers, note) VALUES (1, ?, ?, '{"downloads":7}', 'n')`, P5, JSON.stringify([igUrl('IG5'), 'https://example.test/landing']));
// 6. another brand's post, with an id of its own
const Q = prod(2, 'Other brand');
const MQ = manual(2, Q, 'instagram', 'IGQ', igUrl('IGQ'), T - 3 * H);
// 7. a linked video also kept by hand under the same id (marked by hand, then linked by older code): the same post
const P7 = prod(1, 'Hand then linked', '7400000000000000007');
const M7 = manual(1, P7, 'tiktok', '7400000000000000007', 'https://www.tiktok.com/@bica/video/7400000000000000007', T - 36 * H);

const dump = t => all(`SELECT * FROM ${t} ORDER BY rowid /* every brand */`).map(r => ({ ...r }));
const before = { manual: dump('manual_posts'), piece: dump('piece_posts'), results: dump('piece_results') };

test('the copy: every old row once, a post written twice is one row, the old tables untouched', () => {
  const first = records.migratePosts();
  assert.deepEqual(first, { manual: 5, linked: 2, piece: 3, result: 2 });
  const live = all('SELECT * FROM posts WHERE removed_at IS NULL ORDER BY id /* every brand */');
  // the posts kept by hand keep their ids (the decision log's manual_posts:<id> keys)
  for (const m of [M1, M3, M5, MQ, M7]) assert.ok(live.some(p => p.id === m), `manual row ${m} kept its id`);
  assert.equal(one('SELECT brand_id FROM posts WHERE id = ? /* every brand */', MQ).brand_id, 2);
  // the duplicates are one row
  const ig1 = live.filter(p => p.post_id === 'IG1');
  assert.equal(ig1.length, 1, 'kept by hand and a piece\'s post: one row');
  assert.deepEqual([ig1[0].id, ig1[0].kind, ig1[0].piece, ig1[0].job_id, ig1[0].source, ig1[0].production_id], [M1, 'hand', 'piece-one', 'job-1', 'social-mcp', P1]);
  assert.equal(ig1[0].posted_at, sql(T - 22 * H), 'the piece says when it really went out');
  const tt2 = live.filter(p => p.production_id === P2);
  assert.deepEqual(tt2.map(p => [p.kind, p.piece, p.post_id]), [['linked', 'piece-two', '7400000000000000002']], 'linked and a piece\'s post: one row');
  const tt7 = live.filter(p => p.production_id === P7);
  assert.deepEqual(tt7.map(p => [p.id, p.kind]), [[M7, 'linked']], 'kept by hand and linked under the same id: one row, the linked one');
  assert.equal(live.filter(p => p.production_id === P5).length, 2, 'the result\'s own link is a row; the one kept by hand is not added again');
  assert.equal(live.filter(p => p.production_id === P5 && p.kind === 'result')[0].url, 'https://example.test/landing');
  assert.deepEqual(live.filter(p => p.piece === 'piece-four').map(p => [p.kind, p.platform, p.production_id]), [['piece', 'linkedin', null]]);
  assert.equal(live.length, 8);
  // nothing in the old tables changed, and they are not dropped
  assert.deepEqual({ manual: dump('manual_posts'), piece: dump('piece_posts'), results: dump('piece_results') }, before);
  // run again, as on the next start: nothing more
  assert.deepEqual(records.migratePosts(), { manual: 0, linked: 0, piece: 0, result: 0 });
  assert.equal(one('SELECT COUNT(*) n FROM posts /* every brand */').n, 8);
  assert.equal(one('SELECT COUNT(*) n FROM posts_copied /* every brand */').n, 12);
});

test('Posted reads the one record: every post once, a post typed before a piece is there, a post linked twice shows once', () => {
  // main listed P2 and P7 (linked) and every manual row: P7 twice, as its linked video and as its row kept by hand
  const after = posted.recent({ days: 30 }).map(x => [x.production_id, x.platform, x.post_id]);
  assert.deepEqual(after.sort((a, b) => a[0] - b[0]), [[P1, 'instagram', 'IG1'], [P2, 'tiktok', '7400000000000000002'], [P3, 'instagram', 'IG3'],
    [P5, 'instagram', 'IG5'], [P7, 'tiktok', '7400000000000000007']]);
});

test('a piece\'s posts keep their checkpoint keys', () => {
  const keys = checkpoints.postKeys().filter(p => p.piece).map(p => [p.piece, p.key]).sort();
  assert.deepEqual(keys, [['piece-four', `pp${PP4}`], ['piece-one', `p${P1}:instagram`], ['piece-two', `p${P2}:tiktok`]],
    'pp<its piece_posts id> outside Numbers, p<production>:<platform> in Numbers, as before');
  assert.ok(PP1 && PP2);
});

test('a post marked by mistake is removed, not deleted, and never copied back', () => {
  const r = posted.unmark(M3);
  assert.equal(r.id, M3);
  assert.ok(one('SELECT removed_at FROM posts WHERE id = ? AND brand_id = 1', M3).removed_at);
  assert.equal(one('SELECT COUNT(*) n FROM hand_posts WHERE production_id = ? AND brand_id = 1', P3).n, 0);
  records.migratePosts();
  assert.equal(one('SELECT COUNT(*) n FROM hand_posts WHERE production_id = ? AND brand_id = 1', P3).n, 0, 'the copy does not bring it back');
  assert.ok(one('SELECT id FROM manual_posts WHERE id = ? /* every brand */', M3), 'and the old row is still there');
});

test('attachResult: the link goes into the one record once; the numbers stay in piece_results; the old posts list is not written', () => {
  const r = precedents.attachResult({ piece: P5, post: 'https://example.test/landing', numbers: { downloads: 9 } });
  assert.deepEqual(r.numbers, { downloads: 9 });
  assert.deepEqual(r.posts, [igUrl('IG5'), 'https://example.test/landing']);
  assert.equal(one('SELECT COUNT(*) n FROM posts WHERE brand_id = 1 AND production_id = ? AND removed_at IS NULL', P5).n, 2, 'no new row for a link already there');
  const r2 = precedents.attachResult({ piece: P5, post: 'https://example.test/second' });
  assert.deepEqual(r2.posts, [igUrl('IG5'), 'https://example.test/landing', 'https://example.test/second']);
  assert.equal(one('SELECT posts FROM piece_results WHERE production_id = ? AND brand_id = 1', P5).posts, before.results[0].posts, 'the posts column is left as it was');
});

test('live: a piece\'s post and the same post kept by hand are one row, whichever comes first', async () => {
  const p = prod(1, 'Live');
  // kept by hand first (Posted), then recorded on a piece: the piece fills the row in
  await posted.markPosted(p, igUrl('LIVE1'), { userId: 2, accountId: acct });
  const kept = one('SELECT id FROM hand_posts WHERE production_id = ? AND brand_id = 1', p).id;
  const merged = records.add({ kind: 'piece', piece: 'piece-live', platform: 'instagram', post_id: 'LIVE1', url: igUrl('LIVE1'), posted_at: new Date(T - 2 * H).toISOString(), source: 'social-mcp' });
  assert.deepEqual(merged, { id: kept, merged: true });
  assert.equal(one('SELECT COUNT(*) n FROM posts WHERE brand_id = 1 AND post_id = ?', 'LIVE1').n, 1);
  // the same post on another production is never folded in
  const q = prod(1, 'Live other');
  const apart = records.add({ kind: 'hand', production_id: q, platform: 'instagram', post_id: 'LIVE1', url: igUrl('LIVE1') });
  assert.equal(apart.merged, false);
  assert.ok(pieces);   // the pieces module made its table and ran the copy too
});
