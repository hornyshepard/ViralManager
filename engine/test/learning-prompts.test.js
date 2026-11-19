// Competing versions of the ranking prompt (lib/learning/store.js prompts, predict.js, replay.js): the champion ranks,
// the challenger is tried on the weekly replay, and two winning weeks in a row propose a swap that waits for an admin's
// yes on the Hub. Nothing swaps by itself. The model is replaced by a ranker stub: nothing is paid.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { B, withBrand } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
await import('../lib/posted.js');
await import('../lib/r16-data.js');
const ledger = await import('../lib/ledger.js');
const store = await import('../lib/learning/store.js');
const predict = await import('../lib/learning/predict.js');
const replay = await import('../lib/learning/replay.js');
const { rankPrompt } = await import('../lib/prompts/learning.js');

const T = await withTestBrand(() => B());
const DAY = 864e5;
const MON1 = Date.UTC(2026, 10, 23, 10), MON2 = MON1 + 7 * DAY, MON3 = MON2 + 7 * DAY;
let server, base, admin;
let b = 0;
const brandNew = () => { const slug = `prompts-${++b}`; return { id: Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid), slug, name: slug }; };
let seen = [];
// c (the pick) comes first only under the CHALLENGER prompt: the challenger always wins the replay.
const ranker = ({ options, version }) => { seen.push(version); const win = version?.text?.includes('CHALLENGER');
  return Promise.resolve({ options: options.map(o => ({ key: o.key, reason: 'r', features: {}, p: o.key === 'c' ? (win ? 0.9 : 0.1) : { a: 0.6, b: 0.5 }[o.key] })) }); };
let n = 0;
const week = monday => {
  for (let i = 0; i < 3; i++) {
    const subject = { type: 'prompt_set', id: `p${++n}` };
    const at = monday - 2 * DAY;
    ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject, at: new Date(at).toISOString(), payload: { set: 'x', top: 'a', options: ['a', 'b', 'c'].map(k => ({ key: k, what: `${n} ${k}` })) } });
    ledger.record({}, { kind: 'decide', action: 'pick', subject, at: new Date(at + 3600e3).toISOString(), payload: { chosen: 'c', shown: [], losers: ['a', 'b'] } });
  }
};
const swaps = () => store.proposals({ kind: 'prompt_swap' });
const decide = async (id, decision) => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${admin}&password=test-password-only` });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return (await fetch(`${base}/learning/proposals/${id}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ decision }) })).status;
};
const statuses = () => Object.fromEntries(store.prompts().map(p => [p.label, p.status]));

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = Number(run('INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', 'Ada', 'admin', `tok-ada-${Math.random()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', admin, T, 'owner');
});
beforeEach(() => { seen = []; predict._setRanker(ranker); });
after(() => { server.close(); predict._setRanker(null); });

test('rankOptions uses champion text when present', () => withBrand(brandNew(), async () => {
  store.setLearning(true);
  const opts = [{ key: 'a', what: 'one' }, { key: 'b', what: 'two' }];
  assert.equal((await predict.rankOptions(opts)).promptVersion, 'default');
  assert.equal(seen[0], null, 'no champion: the built-in default');
  store.addPrompt({ label: 'trial', text: 'TRIAL TEXT', status: 'challenger' });
  store.addPrompt({ label: 'house', text: 'HOUSE TEXT', status: 'champion' });
  const out = await predict.rankOptions(opts);
  assert.equal(seen[1].text, 'HOUSE TEXT');
  assert.equal(out.promptVersion, 'house');
  assert.ok(rankPrompt({ options: opts, version: seen[1], ctx: {} }).includes('HOUSE TEXT'));
  const set = { type: 'prompt_set', id: 'champ' };
  await predict.forSet({ set, options: opts });
  assert.equal(predict.predictionFor(set).payload.prompt_version, 'house');
}));

test('challenger winning two consecutive weeks creates one prompt_swap proposal; one week does not', () => withBrand(brandNew(), async () => {
  store.setLearning(true);
  store.saveSnapshot('2026-11-01', { memory: '' });
  const id = store.addPrompt({ label: 'sharper', text: 'CHALLENGER TEXT' });
  week(MON1);
  const r1 = await replay.run(new Date(MON1));
  assert.deepEqual([r1.challenger.label, r1.challenger.wins, r1.challenger_wins], ['sharper', true, 1]);
  assert.equal(r1.challenger.mean, 1);
  assert.equal(swaps().length, 0, 'one week is not enough');
  week(MON2);
  const r2 = await replay.run(new Date(MON2));
  assert.equal(r2.challenger_wins, 2);
  const [p] = swaps();
  assert.equal(swaps().length, 1);
  assert.equal(p.title, 'Try ranking prompt "sharper"');
  assert.equal(p.ref, String(id));
  assert.equal(p.evidence.weeks, 2);
  assert.equal(p.status, 'pending');
  assert.equal(JSON.stringify(p).includes('CHALLENGER TEXT'), false, 'no prompt text in the proposal');
  week(MON3);
  assert.equal((await replay.run(new Date(MON3))).challenger_wins, 3);
  assert.equal(swaps().length, 1, 'one proposal, not one a week');
  assert.deepEqual(statuses(), { sharper: 'challenger' }, 'nothing swaps by itself');
}));

test('a losing week resets the run of wins', () => withBrand(brandNew(), async () => {
  store.setLearning(true);
  store.saveSnapshot('2026-11-01', { memory: '' });
  store.addPrompt({ label: 'weak', text: 'WEAK TEXT' });
  week(MON1);
  assert.deepEqual([(await replay.run(new Date(MON1))).challenger.wins, store.snapshot('2026-11-23').replay.challenger_wins], [false, 0]);
}));

const swapReady = async (brand) => withBrand(brand, async () => {
  store.setLearning(true);
  store.addPrompt({ label: 'old', text: 'OLD TEXT', status: 'champion' });
  const id = store.addPrompt({ label: 'new', text: 'NEW TEXT' });
  return store.addProposal({ kind: 'prompt_swap', title: 'Try ranking prompt "new"', ref: String(id), evidence: { weeks: 2 }, dedupeKey: `prompt_swap:${id}` });
});

test('approving prompt_swap promotes challenger and retires champion', async () => {
  const brand = await withTestBrand(() => ({ id: B(), slug: 'testbrand', name: 'Test Brand' }));
  const id = await swapReady(brand);
  assert.equal(await decide(id, 'approve'), 200);
  withBrand(brand, () => assert.deepEqual(statuses(), { old: 'retired', new: 'champion' }));
  await withBrand(brand, async () => { await predict.rankOptions([{ key: 'a', what: 'x' }, { key: 'b', what: 'y' }]); });
  assert.equal(seen.at(-1).text, 'NEW TEXT');
});

test('rejecting leaves versions unchanged', async () => {
  const brand = await withTestBrand(() => ({ id: B(), slug: 'testbrand', name: 'Test Brand' }));
  withBrand(brand, () => run(`UPDATE learning_prompts SET status = 'retired' WHERE brand_id = ?`, B()));
  const id = await swapReady(brand);
  const before = withBrand(brand, () => store.prompts());
  assert.equal(await decide(id, 'reject'), 200);
  assert.deepEqual(withBrand(brand, () => store.prompts()), before);
});

test('prompt versions are brand-local', () => {
  const one = brandNew(), two = brandNew();
  withBrand(one, () => store.addPrompt({ label: 'mine', text: 'MINE', status: 'champion' }));
  assert.equal(withBrand(one, () => store.champion().label), 'mine');
  assert.equal(withBrand(two, () => store.champion()), null);
  assert.deepEqual(withBrand(two, () => store.prompts()), []);
  const p = withBrand(two, () => store.addProposal({ kind: 'prompt_swap', title: 't', ref: String(withBrand(one, () => store.prompts()[0].id)), dedupeKey: 'x' }));
  withBrand(two, () => store.APPLY.prompt_swap(store.proposal(p)));
  assert.equal(withBrand(one, () => store.champion().label), 'mine', 'another brand\'s proposal cannot touch these versions');
});
