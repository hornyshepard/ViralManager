// The two learners (lib/learning/learners.js): taste (what the team picks, from the picks and the predictions'
// labels) and results (what performs, from the Radar corpus), kept apart, and where they disagree. Brand-local.
// The model is replaced by a ranker stub: nothing is paid.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-learners-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run } = await import('../lib/db.js');
const { B, withBrand } = await import('../lib/brand-context.js');
await import('../lib/posted.js');
await import('../lib/r16-data.js');
const anatomy = await import('../lib/anatomy.js');
const ledger = await import('../lib/ledger.js');
const store = await import('../lib/learning/store.js');
const predict = await import('../lib/learning/predict.js');
const learners = await import('../lib/learning/learners.js');
const nightly = await import('../lib/learning/nightly.js');

const NOW = Date.UTC(2026, 10, 19, 10);   // a Thursday: no replay
const DAY = 864e5;
let b = 0, n = 0;
const brand = fn => {
  const slug = `learners-${++b}`;
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid);
  return withBrand({ id, slug, name: slug }, () => { store.setLearning(true); return fn(id); });
};
// A set of three options labelled curiosity / proof / identity, and the team's pick among them.
const HOOKS = { a: 'curiosity', b: 'proof', c: 'identity' };
const pickSet = (chosen, at = NOW - 5 * DAY) => {
  const subject = { type: 'learn_set', id: `l${++n}` };
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject, at: new Date(at).toISOString(),
    payload: { set: 'x', top: 'a', options: Object.entries(HOOKS).map(([key, hook]) => ({ key, features: { hook_type: hook, angle_type: null, framework: null, format: null } })) } });
  ledger.record({}, { kind: 'decide', action: 'pick', subject, at: new Date(at + 3600e3).toISOString(), payload: { chosen, shown: [], losers: [] } });
};
const tenSets = () => { for (const k of [...'aaaaaaaccc']) pickSet(k); };   // curiosity 7, proof 0, identity 3 of 10
const labels = hook => Object.fromEntries(Object.keys(anatomy.DIMENSIONS).map(k => [k, { value: k === 'hook_type' ? hook : 'unclear', confidence: 0.9 }]));
const save = (hook, outlier, uploaded) => run(`INSERT INTO radar_items (brand_id, url, author_name, analysis, analysis_status, pack) VALUES (?, ?, 'c', ?, 'done', ?)`,
  B(), `https://www.tiktok.com/@c/video/${++n}`, JSON.stringify({ anatomy: { version: anatomy.VERSION, labels: labels(hook) } }),
  JSON.stringify({ creator: { outlier }, stats: { views: 1000, upload_date: uploaded } }));
const OLD = '20261001', YOUNG = '20261117';

after(() => predict._setRanker(null));

test('taste lift positive for a value picked more than shown share', () => brand(() => {
  tenSets();
  pickSet('a', NOW - 100 * DAY);   // outside the 90 days
  const t = learners.taste({ now: NOW }).hook_type;
  const lift = (picked, shown) => Math.log(((picked + 1) / (shown + 2)) / ((10 + 1) / (30 + 2)));
  assert.deepEqual(t.curiosity, { n: 10, shown: 10, picked: 7, lift: lift(7, 10) });
  assert.deepEqual(t.proof, { n: 10, shown: 10, picked: 0, lift: lift(0, 10) });
  assert.ok(t.curiosity.lift > 0.5 && t.proof.lift < -1);
  assert.deepEqual(learners.taste({ now: NOW }).angle_type, {}, 'no labels, nothing learned');
}));

test('results lift from radar corpus ignores rows younger than 7 days', () => brand(() => {
  for (let i = 0; i < 5; i++) { save('curiosity', 4, OLD); save('proof', 1, OLD); }
  for (let i = 0; i < 6; i++) save('proof', 100, YOUNG);
  save('identity', 9, null);   // age unknown: left out too
  const r = learners.results({ now: NOW }).hook_type;
  assert.deepEqual(Object.keys(r).sort(), ['curiosity', 'proof']);
  assert.deepEqual(r.proof, { n: 5, lift: Math.log(1 / 2.5) });
  assert.deepEqual(r.curiosity, { n: 5, lift: Math.log(4 / 2.5) });
}));

test('disagreement needs n>=5 on both sides and opposite signs', () => {
  const t = (n, lift) => ({ hook_type: { curiosity: { n, lift } } });
  assert.deepEqual(learners.disagreements(t(5, 0.5), t(6, -0.3)), [{ dim: 'hook_type', value: 'curiosity', taste: 0.5, results: -0.3, n: { taste: 5, results: 6 } }]);
  assert.deepEqual(learners.disagreements(t(4, 0.5), t(6, -0.3)), [], 'n=4 on the taste side');
  assert.deepEqual(learners.disagreements(t(5, 0.5), t(4, -0.3)), [], 'n=4 on the results side');
  assert.deepEqual(learners.disagreements(t(5, 0.5), t(5, 0.3)), [], 'same sign');
  assert.deepEqual(learners.disagreements(t(5, 0.5), t(5, -0.1)), [], 'a small lift');
  assert.deepEqual(learners.disagreements({}, null), []);
});

test('report names the disagreement, and the prediction flags the options it touches', () => brand(async () => {
  tenSets();
  for (let i = 0; i < 5; i++) { save('curiosity', 1, OLD); save('proof', 4, OLD); }
  const r = await nightly.run(new Date(NOW));
  assert.equal(r.failed, false, JSON.stringify(r.steps));
  assert.ok(r.report.lines.includes('Your picks favour curiosity (hook type), but results say it underperforms.'), JSON.stringify(r.report.lines));
  assert.ok(r.report.lines.includes('Your picks pass over proof (hook type), but results say it outperforms.'), JSON.stringify(r.report.lines));
  const snap = store.snapshot('2026-11-19');
  assert.equal(snap.taste.hook_type.curiosity.picked, 7);
  assert.equal(snap.results.hook_type.proof.n, 5);
  predict._setRanker(async ({ options }) => ({ options: options.map(o => ({ key: o.key, p: 0.5, reason: 'r', features: { hook_type: o.key === 'x' ? 'curiosity' : 'mechanism' } })) }));
  const set = { type: 'learn_set', id: 'flag' };
  await predict.forSet({ set, options: [{ key: 'x', what: 'one' }, { key: 'y', what: 'two' }] });
  assert.deepEqual(predict.predictionFor(set).payload.disagree, [{ key: 'x', dim: 'hook_type', value: 'curiosity' }]);
}));

test('learners are brand-local', () => {
  const one = brand(() => { tenSets(); for (let i = 0; i < 5; i++) { save('curiosity', 1, OLD); save('proof', 4, OLD); } return B(); });
  brand(() => {
    for (let i = 0; i < 5; i++) { save('curiosity', 8, OLD); save('proof', 2, OLD); }
    assert.deepEqual(learners.taste({ now: NOW }), { hook_type: {}, angle_type: {}, framework: {} });
    const r = learners.results({ now: NOW }).hook_type;
    assert.ok(r.curiosity.lift > 0, 'its own corpus, not brand one\'s');
    assert.equal(r.curiosity.n, 5);
  });
  assert.ok(one > 0);
});
