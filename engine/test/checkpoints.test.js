// Result checkpoints (lib/checkpoints.js): the first pull at or after 24 h, 48 h and 7 d, late when it came long after,
// against the rolling median of the same account at the same mark (latest 20 earlier posts, none under 3), one brand at
// a time, once each.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-checkpoints-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { one, all, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const cp = await import('../lib/checkpoints.js');
const { pullAllMetrics } = await import('../lib/scheduler.js');

const NOW = Date.UTC(2026, 10, 19, 12, 0, 0);
const H = 3600000;
const sql = t => new Date(t).toISOString().replace('T', ' ').slice(0, 19);
let account = 1000;

// A linked post, posted `ago` hours before NOW, with TikTok pulls at the given hours after it went up.
function post({ ago, pulls = [], acc = account, brand = 1, views = h => Math.round(h * 100) }) {
  const vid = String(7100000000000000000n + BigInt(crypto.randomInt(1e9)));
  const id = Number(run(`INSERT INTO productions (brand_id, kind, title, status, tiktok_video_id, tiktok_account_id, tiktok_linked_at) VALUES (?, 'carousel', 'p', 'done', ?, ?, ?)`,
    brand, vid, acc, sql(NOW - ago * H)).lastInsertRowid);
  for (const h of pulls) run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, likes, comments, shares, taken_at) VALUES (?, ?, 'tiktok', ?, 1, 2, 3, ?)`,
    brand, id, views(h), sql(NOW - (ago - h) * H));
  return id;
}
// An earlier post's checkpoint, written as capture would have.
const earlier = (acc, hoursAgo, views, brand = 1) => run(`INSERT INTO result_checkpoints (brand_id, production_id, video_id, tiktok_account_id, mark, posted_at, snapshot_id, taken_at, age_h, views, median_n)
  VALUES (?, ?, ?, ?, '24h', ?, 0, ?, 24, ?, 0)`, brand, 900000 + crypto.randomInt(1e6), 'v', acc, sql(NOW - hoursAgo * H), sql(NOW - hoursAgo * H + 24 * H), views);

test('posted 30 h ago, pulled at 6, 12, 18, 24.5 and 30 h: one 24h checkpoint at 24.5 h, on time, no 48h yet', () => {
  const acc = ++account;
  const id = post({ ago: 30, pulls: [6, 12, 18, 24.5, 30], acc });
  cp.capture({ now: NOW });
  const rows = cp.forProduction(id);
  assert.deepEqual(rows.map(r => r.mark), ['24h']);
  assert.equal(rows[0].age_h, 24.5);
  assert.equal(rows[0].late, 0);
  assert.equal(rows[0].views, 2450);
  assert.equal(rows[0].median_views, null);
  assert.equal(rows[0].median_n, 0);
});

test('a first pull at 39 h is a late 24h checkpoint', () => {
  const id = post({ ago: 40, pulls: [39], acc: ++account });
  cp.capture({ now: NOW });
  const [r] = cp.forProduction(id);
  assert.equal(r.mark, '24h');
  assert.equal(r.late, 1);
});

test('median: null under 3 earlier posts, the median of 5 with its ratio, only the latest 20 of 25', () => {
  const two = ++account;
  [100, 200].forEach((v, i) => earlier(two, 200 + i, v));
  const a = post({ ago: 30, pulls: [25], acc: two });
  const five = ++account;
  [100, 300, 500, 700, 900].forEach((v, i) => earlier(five, 200 + i, v));
  const b = post({ ago: 30, pulls: [25], acc: five, views: () => 1000 });
  const many = ++account;
  // The 5 oldest have huge views: if they counted, the median would move.
  Array.from({ length: 25 }, (_, i) => earlier(many, 100 + i, i >= 20 ? 1e6 : 10 * (i + 1)));
  const c = post({ ago: 30, pulls: [25], acc: many });
  cp.capture({ now: NOW });
  const [ra] = cp.forProduction(a), [rb] = cp.forProduction(b), [rc] = cp.forProduction(c);
  assert.equal(ra.median_views, null);
  assert.equal(ra.median_n, 2);
  assert.equal(rb.median_views, 500);
  assert.equal(rb.median_n, 5);
  assert.equal(rb.ratio, 2);
  assert.equal(rc.median_n, 20);
  assert.equal(rc.median_views, 105);
});

test("another brand's checkpoints never enter this brand's median", () => {
  const acc = ++account;
  const T = Number(run(`INSERT INTO brands (slug, name) VALUES ('other-cp', 'Other')`).lastInsertRowid);
  [1, 2, 3, 4, 5].forEach(i => earlier(acc, 200 + i, 1e6, T));
  const id = post({ ago: 30, pulls: [25], acc });
  cp.capture({ now: NOW });
  assert.equal(cp.forProduction(id)[0].median_n, 0);
  assert.equal(cp.forBrand(T).length, 5);
  assert.ok(cp.forBrand(1, { mark: '24h' }).every(r => r.brand_id === 1));
  assert.equal(withBrand(T, () => cp.capture({ now: NOW })), 0);
});

test("postedAt takes TikTok's own time over the link time", () => {
  const id = post({ ago: 30, acc: ++account });
  const p = one('SELECT * FROM productions WHERE id = ?', id);
  assert.equal(cp.postedAt(p), p.tiktok_linked_at);
  run(`INSERT INTO tiktok_videos (brand_id, video_id, created_at) VALUES (1, ?, '2026-11-01T08:00:00Z')`, p.tiktok_video_id);
  assert.equal(cp.postedAt(p), '2026-11-01T08:00:00Z');
});

test('a second capture adds nothing, and each checkpoint is one ledger event', () => {
  const id = post({ ago: 200, pulls: [24, 48, 168], acc: ++account });
  assert.ok(cp.capture({ now: NOW }) >= 3);
  assert.equal(cp.capture({ now: NOW }), 0);
  assert.deepEqual(cp.forProduction(id).map(r => r.mark), ['24h', '48h', '7d']);
  const ev = all(`SELECT dedupe_key, actor_type FROM learning_events WHERE action = 'checkpoint' AND subject_id = ?`, String(id));
  assert.equal(ev.length, 3);
  assert.ok(ev.every(e => e.actor_type === 'vetto'));
});

test('the 6-hour pull captures checkpoints after it pulls the posts', async () => {
  const order = [];
  await pullAllMetrics({ refreshOpen: async () => { order.push('refreshOpen'); return { linked: 0 }; },
    pullAll: async () => { order.push('pullAll'); return 0; }, capture: () => { order.push('capture'); return 0; } });
  assert.deepEqual(order, ['refreshOpen', 'pullAll', 'capture']);
});
