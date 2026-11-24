// Learning store (lib/learning/store.js): the per-brand gate, the daily snapshot, proposals that wait for a yes, and the
// ledger kinds the learning jobs write. Off by default, and brand 1 never picks up a global setting.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-store-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const store = await import('../lib/learning/store.js');
const ledger = await import('../lib/ledger.js');
const { liveData } = await import('../lib/r16-data.js');
const { teamChoices } = await import('../lib/decisions.js');

const b1 = { id: 1, slug: 'feedme', name: 'FeedMe' };

test('learningOn defaults to false and setLearning flips it per brand', async () => {
  assert.equal(store.learningOn(), false);
  await withTestBrand(() => { store.setLearning(true); assert.equal(store.learningOn(), true); });
  assert.equal(withBrand(b1, store.learningOn), false);
  await withTestBrand(() => { store.setLearning(false); assert.equal(store.learningOn(), false); });
});

test('learningOn ignores global settings fallback', () => {
  run(`INSERT INTO settings (key, value) VALUES ('learning_mode', 'on') ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  assert.equal(store.learningOn(), false);
  assert.equal(store.setting('learning_mode'), null);
  run(`DELETE FROM settings WHERE key = 'learning_mode'`);
});

test('saveSnapshot merges parts and snapshotOnOrBefore finds the latest earlier day', () => {
  store.saveSnapshot('2026-11-10', { memory: 'm1', report: { lines: ['a'] } });
  store.saveSnapshot('2026-11-10', { rubric: { version: 'r1' } });
  const s = store.snapshot('2026-11-10');
  assert.equal(s.memory, 'm1');
  assert.deepEqual(s.report, { lines: ['a'] });
  assert.deepEqual(s.rubric, { version: 'r1' });
  store.saveSnapshot('2026-11-14', { memory: 'm2' });
  assert.equal(store.snapshotOnOrBefore('2026-11-13').day, '2026-11-10');
  assert.equal(store.snapshotOnOrBefore('2026-11-14').memory, 'm2');
  assert.equal(store.snapshotOnOrBefore('2026-11-01'), null);
});

test('addProposal dedupes on key and decideProposal stamps status, decided_by, decided_at', () => {
  const id = store.addProposal({ kind: 'precedent', title: 't', body: 'b', evidence: { n: 5 }, ref: 'hook_type:question', dedupeKey: 'precedent:x' });
  assert.ok(id);
  assert.equal(store.addProposal({ kind: 'precedent', title: 't2', dedupeKey: 'precedent:x' }), null);
  assert.equal(store.proposals({ status: 'pending' }).length, 1);
  const p = store.decideProposal(id, 'approved', 7);
  assert.equal(p.status, 'approved');
  assert.equal(p.decided_by, 7);
  assert.ok(p.decided_at);
  assert.deepEqual(p.evidence, { n: 5 });
  assert.equal(store.proposals({ status: 'pending' }).length, 0);
});

test('ledger REQUIRED rejects predict/rank without options', () => {
  assert.equal(ledger.record({}, { kind: 'predict', action: 'rank', subject: { type: 'set', id: 'x' }, payload: { set: 'x', top: 'a' } }), null);
  assert.ok(ledger.record({}, { kind: 'predict', action: 'rank', subject: { type: 'set', id: 'x' }, payload: { set: 'x', top: 'a', options: [] } }));
  assert.equal(ledger.record({}, { kind: 'predict', action: 'score', subject: { type: 'set', id: 'x' }, payload: {} }), null);
  assert.equal(ledger.record({}, { kind: 'outcome', action: 'checkpoint', subject: { type: 'production', id: 1 }, payload: { views: 3 } }), null);
});

test('gate off leaves liveData and teamChoices unchanged', () => {
  const now = new Date('2026-11-19T12:00:00Z');
  const take = () => { const { tables, ...live } = liveData({ brandId: 1, now }); return { live, team: teamChoices() }; };   // tables: row counts, one more brand_settings row
  const before = take();
  store.setSetting('learning_mode', 'off');
  const after = take();
  assert.equal('learning' in after.live, false);
  assert.deepEqual(after, before);
});
