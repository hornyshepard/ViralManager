// Vetto's memory (lib/learning/memory.js): the last picks with their why, the last edits, the strong and trial
// precedents with their evidence, and the nos. Empty while learning is off (teamChoices byte-equal), the brand's own,
// capped at MEMORY_MAX. A no stays a no: a vetoed option may come back once; the second time it is blocked.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-memory-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run } = await import('../lib/db.js');
const { B, withBrand } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
await import('../lib/posted.js');   // the productions table
await import('../lib/r16-data.js');   // the tables teamChoices reads (as test/learning-store.test.js)
const ledger = await import('../lib/ledger.js');
const store = await import('../lib/learning/store.js');
const memory = await import('../lib/learning/memory.js');
const predict = await import('../lib/learning/predict.js');
const precedents = await import('../lib/precedents.js');
const { teamChoices } = await import('../lib/decisions.js');

const T = await withTestBrand(() => B());
let n = 0;
const brandNew = slug => { const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid); return { id, slug, name: slug }; };
const pick = ({ chosen = 'a', losers = ['b', 'c'], why = '', what = null } = {}) => {
  const set = { type: 'mem_set', id: `m${++n}` };
  if (what) ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: set, payload: { set: 'x', top: chosen, options: [{ key: chosen, what, fingerprint: predict.fingerprint(what) }] } });
  const id = ledger.record({}, { kind: 'decide', action: 'pick', subject: set, payload: { chosen, shown: [], losers } });
  if (why) ledger.record({}, { kind: 'decide', action: 'why', subject: set, parent: id, payload: { reason: why } });
  return set;
};
const ranker = ps => async ({ options }) => ({ options: options.map(o => ({ key: o.key, p: ps[o.key] ?? 0.5, reason: `r ${o.key}`, features: {} })) });
const opts = whats => Object.entries(whats).map(([key, what]) => ({ key, what }));
const prediction = set => ledger.events({ kind: 'predict', action: 'rank', subjectType: set.type, subjectId: String(set.id) })[0];

beforeEach(() => predict._setRanker(ranker({})));
after(() => predict._setRanker(null));

test('memory empty when gate off: teamChoices byte-equal and build() empty', () => {
  const before = teamChoices();
  store.saveSnapshot('2026-11-19', { memory: '- Picked "LEAK".' });
  assert.equal(store.learningOn(), false);
  assert.equal(teamChoices(), before);
  assert.deepEqual(memory.memoryLines(), []);
  pick({ why: 'brand 1 why' });
  assert.equal(memory.build().text, '');
  assert.equal(memory.build().version, '');
});

test('memory empty when no learned items', () => withBrand(brandNew('mem-empty'), () => {
  store.setLearning(true);
  const m = memory.build();
  assert.equal(m.text, '');
  assert.deepEqual(m.items, { examples: [], edits: [], precedents: [], vetoes: [] });
  assert.deepEqual(memory.memoryLines(), []);
}));

test('memory includes last picks with their why and last edits, capped at MEMORY_MAX', () => withBrand(brandNew('mem-picks'), () => {
  store.setLearning(true);
  pick({ what: 'Old pick that falls off', why: 'old' });
  for (let i = 1; i <= memory.EXAMPLES; i++) pick({ what: `Rake tip ${i}`, why: `because ${i}` });
  ledger.record({}, { kind: 'change', action: 'edit', subject: { type: 'carousel', id: 1 }, payload: { changes: [{ field: 'slides[0].text', before: 'Stop raking', after: 'Stop raking wrong' }] } });
  const m = memory.build();
  assert.ok(m.text.startsWith(`- Picked "Rake tip ${memory.EXAMPLES}" over 2 others, because: because ${memory.EXAMPLES}.`), m.text);
  assert.ok(m.text.includes('- Edited slides[0].text: "Stop raking" became "Stop raking wrong".'));
  assert.equal(m.text.includes('Old pick'), false, `only the last ${memory.EXAMPLES}`);
  assert.match(m.version, /^[0-9a-f]{12}$/);
  const long = 'x'.repeat(300);
  for (let i = 0; i < 6; i++) { pick({ what: `${long} ${i}`, why: long }); ledger.record({}, { kind: 'change', action: 'edit', subject: { type: 'carousel', id: 2 }, payload: { changes: [{ field: 'f', before: long, after: `${long}!` }] } }); }
  const big = memory.build();
  assert.ok(big.text.length <= memory.MEMORY_MAX, String(big.text.length));
  assert.ok(big.text.length > 1000);
}));

test('precedents cited as preferences with evidence counts, and their ids land in provenance', () => withBrand(brandNew('mem-prec'), async () => {
  store.setLearning(true);
  const pid = Number(run(`INSERT INTO productions (brand_id, kind, title, status) VALUES (?, 'carousel', 'Done piece', 'done')`, B()).lastInsertRowid);
  const { precedents: [strongId] } = precedents.record({ kind: 'voice', value: 'Talk like a neighbour', piece: pid });
  precedents.setStrength(strongId, 'strong');
  const { precedents: [openId] } = precedents.record({ kind: 'voice', value: 'Never shout' });
  precedents.setStrength(openId, 'open');
  const m = memory.build();
  assert.deepEqual(m.items.precedents.map(p => [p.id, p.n]), [[strongId, 1]]);
  assert.ok(m.text.includes('- Preference (from 1 piece): Talk like a neighbour.'), m.text);
  assert.equal(m.text.includes('Never shout'), false, 'an open precedent is not memory');
  const set = { type: 'mem_set', id: 'prov' };
  await predict.forSet({ set, options: opts({ a: 'one', b: 'two' }) });
  const e = prediction(set);
  assert.deepEqual(e.provenance.memory.precedent_ids, [strongId]);
  assert.equal(e.payload.memory_version, m.version);
}));

test('excludeSets drops that set\'s pick', () => withBrand(brandNew('mem-excl'), () => {
  store.setLearning(true);
  const keep = pick({ what: 'Keep me' });
  const drop = pick({ what: 'Drop me' });
  const m = memory.build({ excludeSets: [`${drop.type}:${drop.id}`] });
  assert.ok(m.text.includes('Keep me'));
  assert.equal(m.text.includes('Drop me'), false);
  assert.deepEqual(m.items.examples.map(x => x.set), [`${keep.type}:${keep.id}`]);
}));

test('third proposal of vetoed fingerprint is blocked', () => withBrand(brandNew('mem-veto'), async () => {
  store.setLearning(true);
  predict._setRanker(ranker({ a: 0.9, b: 0.4, c: 0.3 }));
  ledger.record({}, { kind: 'decide', action: 'veto', subject: { type: 'idea', id: 1 }, payload: { what: 'Leaf blower prank' } });
  const back = { type: 'mem_set', id: 'v1' }, again = { type: 'mem_set', id: 'v2' };
  await predict.forSet({ set: back, options: opts({ a: 'Leaf blower prank', b: 'Compost 101', c: 'Mulch myths' }) });
  const first = prediction(back).payload;
  assert.equal(first.options.find(o => o.key === 'a').reproposed, true, 'the one re-proposal is allowed');
  assert.equal(first.options.find(o => o.key === 'a').blocked, false);
  assert.equal(first.top, 'a');
  await predict.forSet({ set: again, options: opts({ a: '  leaf BLOWER prank ', b: 'Seed swaps', c: 'Rain barrels' }) });
  const second = prediction(again).payload;
  const a = second.options.find(o => o.key === 'a');
  assert.equal(a.blocked, true);
  assert.equal(a.rank, 3, 'ranked last');
  assert.equal(second.top, 'b', 'never the top');
  assert.ok(memory.build().text.includes('- Said no to "Leaf blower prank". A no stays a no.'));
  const all = { type: 'mem_set', id: 'v3' };
  ledger.record({}, { kind: 'decide', action: 'veto', subject: { type: 'idea', id: 2 }, payload: { what: 'Seed swaps' } });
  ledger.record({}, { kind: 'decide', action: 'veto', subject: { type: 'idea', id: 3 }, payload: { what: 'Seed swaps' } });
  await predict.forSet({ set: { type: 'mem_set', id: 'v2b' }, options: opts({ x: 'Seed swaps', y: 'Fresh one' }) });
  assert.equal(await predict.forSet({ set: all, options: opts({ a: 'Leaf blower prank', b: 'Seed swaps' }) }), null, 'every option blocked: no prediction');
  assert.equal(prediction(all), undefined);
}));

test('exploration counts as the one re-proposal', () => withBrand(brandNew('mem-explore'), async () => {
  store.setLearning(true);
  ledger.record({}, { kind: 'decide', action: 'veto', subject: { type: 'idea', id: 1 }, payload: { what: 'Hedge art' } });
  const s1 = { type: 'mem_set', id: 'e1' }, s2 = { type: 'mem_set', id: 'e2' };
  await predict.forSet({ set: s1, options: [{ key: 0, what: 'Lawn care' }, { key: 1, what: 'Hedge art', exploration: true }] });
  assert.equal(prediction(s1).payload.options.find(o => o.key === 1).reproposed, true);
  await predict.forSet({ set: s2, options: [{ key: 0, what: 'Hedge art' }, { key: 1, what: 'Pond tips' }] });
  assert.equal(prediction(s2).payload.options.find(o => o.key === 0).blocked, true);
}));

test('memory is brand-local', async () => {
  const one = brandNew('mem-one'), two = brandNew('mem-two');
  withBrand(one, () => { store.setLearning(true); pick({ what: 'Only brand one picked this', why: 'one only' }); });
  const m = withBrand(two, () => { store.setLearning(true); return memory.build(); });
  assert.equal(m.text, '');
  assert.ok(withBrand(one, () => memory.build().text).includes('Only brand one picked this'));
  await withTestBrand(() => assert.equal(memory.build().text.includes('Only brand one'), false));
  assert.equal(T > 0, true);
});

test('teamChoices appends the night\'s memory only with learning on and only when non-empty', () => withBrand(brandNew('mem-team'), () => {
  const before = teamChoices();
  store.setLearning(true);
  assert.equal(teamChoices(), before, 'on, but no memory yet');
  store.saveSnapshot('2026-11-19', { memory: '- Picked "Rake tip".\n- Said no to "Prank". A no stays a no.' });
  assert.equal(teamChoices(), `${before ? `${before}\n` : ''}- Picked "Rake tip".\n- Said no to "Prank". A no stays a no.`);
  store.setLearning(false);
  assert.equal(teamChoices(), before);
}));
