// The weekly replay (lib/learning/replay.js): last week's sets ranked again with the memory of a week ago and with
// today's memory (without the set's own pick); if today's memory ranks the picks higher, Vetto is learning. Mondays,
// from the nightly job. The model is replaced by a ranker stub: nothing is paid and no network is used.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-replay-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
await import('../lib/posted.js');
await import('../lib/r16-data.js');
const ledger = await import('../lib/ledger.js');
const store = await import('../lib/learning/store.js');
const predict = await import('../lib/learning/predict.js');
const replay = await import('../lib/learning/replay.js');
const nightly = await import('../lib/learning/nightly.js');
const spend = await import('../lib/spend.js');

const DAY = 864e5;
const MONDAY = Date.UTC(2026, 10, 23, 10);   // 2026-11-23 is a Monday
let b = 0;
const brand = (fn) => {
  const slug = `replay-${++b}`;
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid);
  return withBrand({ id, slug, name: slug }, () => { store.setLearning(true); return fn(id); });
};
// One of last week's sets: predicted, then picked (option c), with a why.
const set = (i, { why = '', at = MONDAY - 3 * DAY } = {}) => {
  const subject = { type: 'replay_set', id: `r${b}-${i}` };
  const options = ['a', 'b', 'c'].map((k, j) => ({ key: k, rank: j + 1, what: `set ${i} option ${k}`, fingerprint: predict.fingerprint(`set ${i} option ${k}`) }));
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject, at: new Date(at).toISOString(), payload: { set: 'x', options, top: 'a' } });
  const id = ledger.record({}, { kind: 'decide', action: 'pick', subject, at: new Date(at + 3600e3).toISOString(), payload: { chosen: 'c', shown: [], losers: ['a', 'b'] } });
  if (why) ledger.record({}, { kind: 'decide', action: 'why', subject, parent: id, at: new Date(at + 3600e3).toISOString(), payload: { reason: why } });
  return subject;
};
const baseline = (memory = 'old memory') => store.saveSnapshot('2026-11-16', { memory });
let calls = 0;
const seen = [];
// p by option: c is boosted when the memory carries the marker; with `own`, only when it names that very option.
const ranker = ({ marker = 'MARK', own = false } = {}) => async ({ options, memory }) => {
  calls++; seen.push(memory);
  return { options: options.map(o => ({ key: o.key, reason: 'r', features: {},
    p: o.key === 'c' && (own ? memory.includes(`"${o.what}"`) : memory.includes(marker)) ? 0.9 : { a: 0.6, b: 0.5, c: 0.1 }[o.key] })) };
};

beforeEach(() => { calls = 0; seen.length = 0; predict._setRanker(ranker()); });
after(() => predict._setRanker(null));

test('replay says learning when new memory ranks the pick higher', () => brand(async () => {
  baseline();
  for (let i = 1; i <= 3; i++) set(i, { why: 'MARK short hooks' });
  const r = await replay.run(new Date(MONDAY));
  assert.equal(r.status, 'learning');
  assert.equal(r.n, 3);
  assert.equal(r.oldMean, 3);
  assert.equal(r.newMean, 1);
  assert.deepEqual(r.sets.map(s => [s.chosen, s.oldRank, s.newRank]), [['c', 3, 1], ['c', 3, 1], ['c', 3, 1]]);
  assert.equal(r.line, 'Replay: the new memory ranked your pick higher (avg rank 3 → 1).');
  assert.deepEqual(store.snapshot('2026-11-23').replay, r);
  assert.equal(calls, 6, 'old and new memory, once per set');
}));

test('replay says Vetto is not learning when equal or worse', () => brand(async () => {
  baseline('MARK in the old memory too');
  for (let i = 1; i <= 3; i++) set(i, { why: 'MARK' });
  const equal = await replay.run(new Date(MONDAY));
  assert.equal(equal.status, 'not_learning', 'equal is not learning');
  assert.equal(equal.line, 'Replay: Vetto is not learning: the new memory did not rank your pick higher (1 → 1).');
  baseline('MARK');
  predict._setRanker(ranker({ marker: 'NEVER' }));
  assert.equal((await replay.run(new Date(MONDAY))).status, 'not_learning');
}));

test('replay excludes the set\'s own pick from new memory', () => brand(async () => {
  predict._setRanker(ranker({ own: true }));
  baseline('');
  for (let i = 1; i <= 3; i++) set(i);
  const r = await replay.run(new Date(MONDAY));
  assert.deepEqual(r.sets.map(s => s.newRank), [3, 3, 3], 'the set\'s own pick is not in the memory that ranks it');
  assert.equal(r.status, 'not_learning');
  assert.ok(seen.some(m => m.includes('"set 1 option c"')), 'the other sets\' picks are');
}));

test('replay too_few under 3 sets', () => brand(async () => {
  baseline();
  set(1, { why: 'MARK' }); set(2, { why: 'MARK' });
  set(3, { why: 'MARK', at: MONDAY - 9 * DAY });   // the week before: not last week's
  const unpicked = { type: 'replay_set', id: 'nopick' };
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: unpicked, at: new Date(MONDAY - DAY).toISOString(), payload: { set: 'x', options: [{ key: 'a' }, { key: 'b' }], top: 'a' } });
  const r = await replay.run(new Date(MONDAY));
  assert.equal(r.status, 'too_few');
  assert.equal(r.n, 2);
  assert.equal(r.line, 'Replay: not enough sets to tell yet.');
  assert.equal(calls, 0, 'no model call for too few sets');
}));

test('replay no_baseline without a 7-day-old snapshot', () => brand(async () => {
  store.saveSnapshot('2026-11-20', { memory: 'too new' });
  for (let i = 1; i <= 3; i++) set(i, { why: 'MARK' });
  const r = await replay.run(new Date(MONDAY));
  assert.equal(r.status, 'no_baseline');
  assert.equal(r.line, 'Replay starts next week.');
  assert.equal(calls, 0);
}));

test('replay runs only on Monday from nightly', () => brand(async () => {
  baseline();
  for (let i = 1; i <= 3; i++) set(i, { why: 'MARK' });
  const tue = await nightly.run(new Date(MONDAY + DAY));
  assert.equal(tue.steps.replay, 'skipped');
  assert.equal(calls, 0);
  assert.deepEqual(store.snapshot('2026-11-24').replay, {});
  const mon = await nightly.run(new Date(MONDAY));
  assert.equal(mon.steps.replay, 'ok');
  assert.equal(store.snapshot('2026-11-23').replay.status, 'learning');
  assert.ok(mon.report.lines.includes('Replay: the new memory ranked your pick higher (avg rank 3 → 1).'), JSON.stringify(mon.report.lines));
}));

test('replay stops at the run ceiling and at the spend cap', () => brand(async (id) => {
  baseline();
  for (let i = 1; i <= 3; i++) set(i, { why: 'MARK' });
  const r = await replay.run(new Date(MONDAY), { ceilingUsd: 2 * predict.ESTIMATE_USD + 0.0001 });
  assert.equal(r.status, 'skipped_budget');
  assert.equal(calls, 2, 'one set, then the ceiling');
  assert.equal(r.line, undefined);
  calls = 0;
  spend.setLimits(id, { cap: 1 });
  run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (?, 'other', 'x', 5)`, id);
  assert.equal((await replay.run(new Date(MONDAY))).status, 'skipped_budget');
  assert.equal(calls, 0);
}));
