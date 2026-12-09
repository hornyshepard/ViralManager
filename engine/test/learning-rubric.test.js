// The brand's scoring rubric (lib/learning/rubric.js): label weights from the results learner (views first) and from
// our own posts' share and like rates at 7 days, shrunk on small samples and clipped; it nudges the predictions' scores
// and changes every night without asking. The model is replaced by a ranker stub: nothing is paid.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-rubric-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run, one } = await import('../lib/db.js');
const { writePulled } = await import('../lib/checkpoints.js');   // a pulled checkpoint in post_checkpoints, as capture writes it
const { B, withBrand } = await import('../lib/brand-context.js');
await import('../lib/posted.js');
await import('../lib/r16-data.js');
const anatomy = await import('../lib/anatomy.js');
const ledger = await import('../lib/ledger.js');
const store = await import('../lib/learning/store.js');
const predict = await import('../lib/learning/predict.js');
const rubric = await import('../lib/learning/rubric.js');
const nightly = await import('../lib/learning/nightly.js');

const NOW = Date.UTC(2026, 10, 19, 10);
let b = 0, n = 0;
const brand = fn => {
  const slug = `rubric-${++b}`;
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid);
  return withBrand({ id, slug, name: slug }, () => { store.setLearning(true); return fn(id); });
};
const R = (n, lift) => ({ hook_type: { curiosity: { n, lift } } });
const labels = hook => Object.fromEntries(Object.keys(anatomy.DIMENSIONS).map(k => [k, { value: k === 'hook_type' ? hook : 'unclear', confidence: 0.9 }]));
const save = (hook, outlier) => run(`INSERT INTO radar_items (brand_id, url, author_name, analysis, analysis_status, pack) VALUES (?, ?, 'c', ?, 'done', ?)`,
  B(), `https://www.tiktok.com/@c/video/${++n}`, JSON.stringify({ anatomy: { version: anatomy.VERSION, labels: labels(hook) } }),
  JSON.stringify({ creator: { outlier }, stats: { views: 1000, upload_date: '20261001' } }));
const byHook = { a: 'curiosity', b: 'proof' };
const stub = async ({ options }) => ({ options: options.map(o => ({ key: o.key, p: 0.5, reason: 'r', features: { hook_type: byHook[o.key] } })) });

after(() => predict._setRanker(null));

test('weights shrink small samples', () => {
  const r = rubric.weights({ results: R(2, 1.0), rates: {} });
  assert.equal(Math.round(r.w.hook_type.curiosity * 10000) / 10000, 0.1667);
  assert.match(r.version, /^[0-9a-f]{12}$/);
  assert.equal(rubric.weights({ results: R(2, 1.0), rates: {} }).version, r.version, 'same weights, same version');
});

test('weights clip at ±1', () => {
  assert.equal(rubric.weights({ results: R(1000, 5), rates: {} }).w.hook_type.curiosity, 1);
  assert.equal(rubric.weights({ results: R(1000, -5), rates: {} }).w.hook_type.curiosity, -1);
});

test('our own posts\' share and like rates at 7 days add a smaller term', () => brand(id => {
  const rates = { curiosity: 0.02, proof: 0.005 };
  for (const [hook, rate] of Object.entries(rates)) {
    for (let i = 0; i < 3; i++) {
      const pid = 800000 + (++n);
      ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: { type: 'rubric_set', id: `r${n}` },
        payload: { set: 'x', top: 'a', options: [{ key: 'a', features: { hook_type: hook }, piece: { type: 'production', id: pid } }] } });
      writePulled({ brand_id: id, production_id: pid, video_id: 'v', tiktok_account_id: 1, mark: '7d', posted_at: '2026-11-01 10:00:00', snapshot_id: 0,
        taken_at: '2026-11-08 10:00:00', age_h: 168, views: 1000, likes: rate * 1000, shares: rate * 1000, median_views: 100, median_n: 6, ratio: 1 });
    }
  }
  const r = rubric.rates();
  assert.deepEqual(r.hook_type.curiosity, { n: 3, lift: Math.log(0.02 / 0.0125) });
  const w = rubric.weights({ results: {}, rates: r }).w.hook_type;
  assert.equal(w.curiosity, rubric.RATE_WEIGHT * Math.log(0.02 / 0.0125) * 3 / (3 + rubric.SHRINK));
  assert.ok(w.proof < 0);
}));

test('identity rubric leaves score equal to p', () => brand(async () => {
  assert.deepEqual(rubric.current(), { version: '', w: {} });
  for (const p of [0, 0.37, 1]) assert.equal(rubric.score(p, { hook_type: 'curiosity' }, rubric.current()), p);
  predict._setRanker(stub);
  const set = { type: 'rubric_set', id: 'identity' };
  await predict.forSet({ set, options: [{ key: 'a', what: 'one' }, { key: 'b', what: 'two' }] });
  const e = predict.predictionFor(set).payload;
  assert.ok(e.options.every(o => o.score === o.p));
  assert.equal(e.rubric_version, '');
}));

test('rubric reorders two options with equal p', () => brand(async () => {
  const w = rubric.weights({ results: { hook_type: { curiosity: { n: 90, lift: -0.8 }, proof: { n: 90, lift: 0.8 } } }, rates: {} });
  store.saveSnapshot('2026-11-19', { rubric: w });
  predict._setRanker(stub);
  const set = { type: 'rubric_set', id: 'reorder' };
  await predict.forSet({ set, options: [{ key: 'a', what: 'one' }, { key: 'b', what: 'two' }] });
  const e = predict.predictionFor(set).payload;
  assert.equal(e.top, 'b');
  assert.deepEqual(e.options.map(o => [o.key, o.p]), [['b', 0.5], ['a', 0.5]]);
  const s = Object.fromEntries(e.options.map(o => [o.key, o.score]));
  assert.ok(Math.abs(s.b - 1 / (1 + Math.exp(-rubric.ALPHA * 0.72))) < 1e-12, String(s.b));
  assert.equal(e.rubric_version, w.version);
}));

test('rubric updates daily without a proposal', () => brand(async id => {
  for (let i = 0; i < 5; i++) { save('curiosity', 4); save('proof', 1); }
  const r1 = await nightly.run(new Date(NOW));
  assert.equal(r1.failed, false, JSON.stringify(r1.steps));
  const v1 = store.snapshot('2026-11-19').rubric;
  assert.match(v1.version, /^[0-9a-f]{12}$/);
  assert.ok(v1.w.hook_type.curiosity > 0);
  for (let i = 0; i < 5; i++) save('identity', 9);
  await nightly.run(new Date(NOW + 864e5));
  assert.notEqual(store.snapshot('2026-11-20').rubric.version, v1.version, 'a new version the next night');
  assert.equal(one('SELECT COUNT(*) AS n FROM learning_proposals WHERE brand_id = ?', id).n, 0);
}));
