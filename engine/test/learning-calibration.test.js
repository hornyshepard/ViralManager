// Outcomes and calibration (lib/learning/outcomes.js, lib/learning/calibration.js): the results come from the result
// checkpoints of lib/checkpoints.js (24h/48h/7d against the account's rolling median). A prediction is scored at the
// pick (did the top match the pick) and at 48h and 7d (did the picked piece beat the median), only once the median
// rests on 5 or more earlier posts.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-calibration-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run, one } = await import('../lib/db.js');
const { writePulled } = await import('../lib/checkpoints.js');   // a pulled checkpoint in post_checkpoints, as capture writes it
const { B } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const ledger = await import('../lib/ledger.js');
await import('../lib/posted.js');   // the productions table and its TikTok columns
const outcomes = await import('../lib/learning/outcomes.js');
const cal = await import('../lib/learning/calibration.js');

const T = await withTestBrand(() => B());
const NOW = Date.UTC(2026, 10, 19, 12, 0, 0);
const H = 3600000, DAY = 24 * H;
const sql = t => new Date(t).toISOString().replace('T', ' ').slice(0, 19);
let setN = 0, prodN = 500000;

// A predicted set of options a, b, c (one production each), picked or not.
function predicted({ p = { a: 0.2, b: 0.8, c: 0.4 }, chosen = null, at = NOW - 10 * DAY } = {}) {
  const set = { type: 'test_set', id: `c${++setN}` };
  const pid = { a: ++prodN, b: ++prodN, c: ++prodN };
  const keys = Object.keys(p).sort((x, y) => p[y] - p[x]);
  const options = keys.map((k, i) => ({ key: k, rank: i + 1, score: p[k], p: p[k], reason: 'r', features: {}, fingerprint: k, exploration: false, blocked: false, piece: { type: 'production', id: pid[k] } }));
  const id = ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: set, dedupeKey: `predict:${set.type}:${set.id}`, at: new Date(at).toISOString(),
    payload: { set: `${set.type}:${set.id}`, options, top: keys[0] } });
  let pick = null;
  if (chosen) pick = ledger.record({}, { kind: 'decide', action: 'pick', subject: set, at: new Date(at + H).toISOString(),
    payload: { chosen, production_id: pid[chosen], shown: options.map(o => ({ key: o.key, production_id: o.piece.id })), losers: keys.filter(k => k !== chosen) } });
  return { set, id, pid, pick };
}
const checkpoint = (pid, mark, { ratio, n = 6, views = 100 }) => writePulled({ brand_id: B(), production_id: pid, video_id: 'v', tiktok_account_id: 1, mark,
  posted_at: sql(NOW - 9 * DAY), snapshot_id: 0, taken_at: sql(NOW - 8 * DAY), age_h: 48, views, median_views: 100, median_n: n, ratio });
const scores = (id, checkpoint) => ledger.events({ kind: 'predict', action: 'score', limit: 1000 }).filter(e => e.parent_id === id && e.payload.checkpoint === checkpoint);

test('checkpoints come from lib/checkpoints.js and are idempotent across two runs', () => withTestBrand(() => {
  const id = Number(run(`INSERT INTO productions (brand_id, kind, title, status, tiktok_video_id, tiktok_account_id, tiktok_linked_at) VALUES (?, 'carousel', 'p', 'done', '7199', 9, ?)`,
    T, sql(NOW - 60 * H)).lastInsertRowid);
  for (const h of [25, 50]) run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, taken_at) VALUES (?, ?, 'tiktok', ?, ?)`, T, id, h * 10, sql(NOW - (60 - h) * H));
  assert.equal(outcomes.checkpoints(NOW), 2);
  assert.equal(outcomes.checkpoints(NOW), 0);
  assert.equal(ledger.count({ kind: 'outcome', action: 'checkpoint', subjectId: id }), 2);
}));

test('median null below 5 posts: a checkpoint with 4 earlier posts is not scored', () => withTestBrand(() => {
  const s = predicted({ chosen: 'b' });
  checkpoint(s.pid.b, '7d', { ratio: 1.5, n: 4 });
  assert.equal(outcomes.scorable({ ratio: 1.5, median_n: 4 }), false);
  assert.equal(outcomes.scorable({ ratio: null, median_n: 9 }), false);
  cal.score(NOW);
  assert.equal(scores(s.id, '7d').length, 0);
  assert.equal(scores(s.id, 'pick').length, 1);
}));

test('score pick writes top_match true when chosen equals top, false otherwise, with chosen_rank', () => withTestBrand(() => {
  const hit = predicted({ chosen: 'b' });
  const miss = predicted({ chosen: 'a' });
  const open = predicted();
  cal.score(NOW);
  assert.deepEqual(scores(hit.id, 'pick')[0].payload, { checkpoint: 'pick', top_match: true, chosen_rank: 1, chosen: 'b' });
  assert.deepEqual(scores(miss.id, 'pick')[0].payload, { checkpoint: 'pick', top_match: false, chosen_rank: 3, chosen: 'a' });
  assert.equal(scores(open.id, 'pick').length, 0, 'no pick yet');
  cal.score(NOW);
  assert.equal(scores(hit.id, 'pick').length, 1, 'once');
}));

test('score 7d brier: predicted 0.8 that beat the median gives 0.04', () => withTestBrand(() => {
  const s = predicted({ chosen: 'b' });
  checkpoint(s.pid.b, '7d', { ratio: 1.3 });
  checkpoint(s.pid.b, '48h', { ratio: 0.9 });
  cal.score(NOW);
  const [e] = scores(s.id, '7d');
  assert.deepEqual(e.payload, { checkpoint: '7d', chosen: 'b', predicted_p: 0.8, ratio: 1.3, beat_median: true, brier: 0.04 });
  const [f] = scores(s.id, '48h');
  assert.equal(f.payload.beat_median, false);
  assert.equal(f.payload.brier, 0.64);
}));

test('calibration buckets and topMatch rate over the window', () => withBrandFresh(() => {
  const rows = [['b', 0.8, 1.2], ['b', 0.9, 0.5], ['a', 0.1, 0.8]];
  for (const [chosen, pb, ratio] of rows) {
    const s = predicted({ p: { a: chosen === 'a' ? 0.1 : 0.05, b: pb }, chosen });
    checkpoint(s.pid[chosen], '7d', { ratio });
  }
  cal.score(NOW);
  const c = cal.calibration({ days: 30, checkpoint: '7d', now: NOW });
  assert.equal(c.n, 3);
  assert.equal(c.brier, Math.round(((0.2 ** 2 + 0.9 ** 2 + 0.1 ** 2) / 3) * 1e4) / 1e4);
  assert.equal(c.buckets.length, 5);
  const top = c.buckets[4];
  assert.deepEqual([top.lo, top.hi, top.n, top.predicted, top.observed], [0.8, 1, 2, 0.85, 0.5]);
  assert.equal(c.buckets[0].n, 1);
  assert.equal(c.buckets[0].observed, 0);
  assert.deepEqual(c.topMatch, { n: 3, rate: 1 });
}));

test('abandoned after 3 days without a post, once', () => withTestBrand(() => {
  const old = predicted({ chosen: 'b', at: NOW - 5 * DAY });
  const posted = predicted({ chosen: 'a', at: NOW - 5 * DAY });
  ledger.record({}, { kind: 'outcome', action: 'posted', subject: { type: 'production', id: posted.pid.a }, payload: { posted: true, how: 'link' } });
  const young = predicted({ chosen: 'c', at: NOW - 1 * DAY });
  outcomes.abandoned(NOW);
  outcomes.abandoned(NOW);
  const ab = ledger.events({ kind: 'ignore', action: 'abandoned', limit: 1000 });
  const of = s => ab.filter(e => e.parent_id === s.pick);
  assert.equal(of(old).length, 1);
  assert.equal(of(old)[0].payload.production_id, old.pid.b);
  assert.equal(of(posted).length, 0);
  assert.equal(of(young).length, 0);
}));

test('followers: one event per account and day, once', () => withTestBrand(() => {
  run(`INSERT INTO tiktok_account_days (brand_id, account_ref, day, followers, followers_gained) VALUES (?, 'acc1', '2026-11-18', 120, 4)`, T);
  assert.equal(outcomes.followers(NOW), 1);
  assert.equal(outcomes.followers(NOW), 0);
  const [e] = ledger.events({ kind: 'outcome', action: 'followers' });
  assert.deepEqual(e.payload, { day: '2026-11-18', account_ref: 'acc1', followers: 120, gained: 4 });
}));

// A brand with no earlier rows: Test Brand's scores are shared across the tests above, so this one runs on a third brand.
let fresh = null;
async function withBrandFresh(fn) {
  const { withBrand } = await import('../lib/brand-context.js');
  if (!fresh) {
    const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES ('calib', 'Calib', 'UTC')`).lastInsertRowid);
    fresh = { id, slug: 'calib', name: 'Calib' };
  }
  assert.ok(one('SELECT id FROM brands WHERE id = ?', fresh.id));
  return withBrand(fresh, fn);
}
