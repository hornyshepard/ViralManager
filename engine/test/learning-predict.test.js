// Predictions (lib/learning/predict.js): Vetto ranks a set's options before the pick, one reason each, and records it
// once as predict/rank on the set. Off without learning, never after the pick, never past the spend cap. The model is
// replaced by a ranker stub: nothing is paid and no network is used.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-predict-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run, one } = await import('../lib/db.js');
const { B } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const store = await import('../lib/learning/store.js');
const predict = await import('../lib/learning/predict.js');
const ledger = await import('../lib/ledger.js');
const spend = await import('../lib/spend.js');
const images = await import('../lib/images.js');
const daily = await import('../lib/daily-set.js');

const T = await withTestBrand(() => B());
const P = { a: 0.2, b: 0.7, c: 0.4 };
let calls = 0;
const stub = (ps = P, extra = {}) => async ({ options }) => {
  calls++;
  return { options: options.map(o => ({ key: o.key, p: ps[o.key], reason: `reason ${o.key}`, features: { hook_type: 'curiosity', angle_type: 'pain', framework: 'pov', format: 'carousel' }, ...extra[o.key] })) };
};
const OPTS = ['a', 'b', 'c'].map(k => ({ key: k, what: `option ${k}`, piece: { type: 'production', id: k.charCodeAt(0) } }));
let n = 0;
const fresh = () => ({ type: 'test_set', id: `s${++n}` });
const predictions = set => ledger.events({ kind: 'predict', action: 'rank', subjectType: set.type, subjectId: String(set.id) });

beforeEach(() => { calls = 0; predict._setRanker(stub()); });
after(() => predict._setRanker(null));

test('forSet records predict/rank with one reason per option and ranks by p', () => withTestBrand(async () => {
  store.setLearning(true);
  const set = fresh();
  const id = await predict.forSet({ set, options: OPTS });
  assert.ok(id);
  const [e] = predictions(set);
  assert.equal(e.actor_type, 'vetto');
  assert.equal(e.payload.top, 'b');
  assert.deepEqual(Object.fromEntries(e.payload.options.map(o => [o.key, o.rank])), { b: 1, c: 2, a: 3 });
  assert.ok(e.payload.options.every(o => o.reason && o.fingerprint.length === 12));
  assert.deepEqual(e.payload.options.find(o => o.key === 'a').piece, { type: 'production', id: 97 });
  assert.equal(e.dedupe_key, `predict:test_set:${set.id}`);
}));

test('forSet is a no-op when learning is off', () => withTestBrand(async () => {
  store.setLearning(false);
  const set = fresh();
  assert.equal(await predict.forSet({ set, options: OPTS }), null);
  assert.equal(predictions(set).length, 0);
  assert.equal(calls, 0);
  store.setLearning(true);
}));

test('forSet refuses a set that already has a decide/pick', () => withTestBrand(async () => {
  store.setLearning(true);
  const set = fresh();
  ledger.record({}, { kind: 'decide', action: 'pick', subject: set, payload: { chosen: 'a', shown: [], losers: [] } });
  assert.equal(await predict.forSet({ set, options: OPTS }), null);
  assert.equal(calls, 0);
}));

test('forSet twice on one set writes one event', () => withTestBrand(async () => {
  store.setLearning(true);
  const set = fresh();
  const a = await predict.forSet({ set, options: OPTS });
  const b = await predict.forSet({ set, options: OPTS });
  assert.equal(a, b);
  assert.equal(predictions(set).length, 1);
  assert.equal(calls, 1);
}));

test('forSet skips when the spend cap is reached', () => withTestBrand(async () => {
  store.setLearning(true);
  spend.setLimits(T, { cap: 1 });
  const g = Number(run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (?, 'other', 'x', 5)`, T).lastInsertRowid);
  try {
    const set = fresh();
    assert.equal(await predict.forSet({ set, options: OPTS }), null);
    assert.equal(calls, 0);
    assert.equal(predictions(set).length, 0);
  } finally {
    run('DELETE FROM generations WHERE id = ? AND brand_id = ?', g, T);
    spend.setLimits(T, { cap: spend.DEFAULT_CAP });
  }
}));

test('rankOptions clamps p outside [0,1] and fills a missing reason with no reason given', () => withTestBrand(async () => {
  predict._setRanker(async () => ({ options: [{ key: 'a', p: 3 }, { key: 'b', p: -1, reason: '' }] }));
  const { ranked } = await predict.rankOptions(OPTS);
  const by = Object.fromEntries(ranked.map(r => [r.key, r]));
  assert.equal(by.a.p, 1);
  assert.equal(by.b.p, 0);
  assert.equal(by.c.p, 0.5, 'left out: 0.5');
  assert.equal(by.b.reason, 'no reason given');
  assert.deepEqual(ranked.map(r => r.key), ['a', 'c', 'b']);
}));

test('a model failure records nothing', () => withTestBrand(async () => {
  store.setLearning(true);
  predict._setRanker(async () => { throw new Error('boom'); });
  const set = fresh();
  assert.equal(await predict.forSet({ set, options: OPTS }), null);
  assert.equal(predictions(set).length, 0);
}));

// The daily set (lib/daily-set.js) is the source of sets: its option key, daily_options.k, is the pick's shown[].key.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
const REMIXES = JSON.stringify(['brand', 'odd', 'audience'].map(axis => ({ axis, title: `${axis} remix`, hook: 'Stop raking wrong', twist: 'a twist', for_whom: 'small gardens' })));
let vid = 9100;
const save = () => {
  const id = Number(run(`INSERT INTO radar_items (brand_id, url, title, why, signal, analysis, analysis_status, status)
    VALUES (?, ?, 'Rake test', 'it works', 'save', '{}', 'done', 'new')`, T, `https://www.tiktok.com/@maker/video/${++vid}`).lastInsertRowid);
  run(`INSERT INTO remix_sets (brand_id, radar_item_id, status, remixes) VALUES (?, ?, 'done', ?)`, T, id, REMIXES);
};

test('option key matches decide/pick shown key: the daily set predicts with daily_options.k, exploration last', () => withTestBrand(async () => {
  images.setPainter(async () => ({ bytes: PNG, mediaType: 'image/png', usd: 0.01 }));
  try {
    store.setLearning(true);
    predict._setRanker(stub({ 0: 0.3, 1: 0.6, 2: 0.5 }));
    for (let i = 0; i < 3; i++) save();
    const r = await daily.build(new Date('2026-11-20T11:00:00Z'));
    await r.done;
    const id = await r.predicted;
    assert.ok(id);
    const [e] = predictions({ type: 'daily_set', id: r.setId });
    assert.equal(e.payload.top, 1);
    assert.deepEqual(e.payload.options.map(o => o.key).sort(), [0, 1, 2]);
    assert.deepEqual(e.payload.options.filter(o => o.exploration).map(o => o.key), [2]);
    const pick = daily.pick(r.setId, 1);
    assert.deepEqual(pick.shown.map(s => s.key).sort(), e.payload.options.map(o => o.key).sort());
    for (const s of pick.shown) assert.equal(e.payload.options.find(o => o.key === s.key).piece.id, s.production_id);
  } finally { images.setPainter(null); }
}));

test('the daily set makes no prediction with learning off', () => withTestBrand(async () => {
  images.setPainter(async () => ({ bytes: PNG, mediaType: 'image/png', usd: 0.01 }));
  try {
    store.setLearning(false);
    for (let i = 0; i < 3; i++) save();
    const r = await daily.build(new Date('2026-11-21T11:00:00Z'));
    await r.done;
    assert.equal(await r.predicted, null);
    assert.equal(calls, 0);
    assert.equal(one(`SELECT COUNT(*) AS n FROM learning_events WHERE brand_id = ? AND kind = 'predict' AND subject_id = ?`, T, String(r.setId)).n, 0);
  } finally { images.setPainter(null); }
}));
