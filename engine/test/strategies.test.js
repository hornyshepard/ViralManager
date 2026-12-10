// Core → Test file → Strategies (lib/strategies.js, routes/strategies.js, 10 Dec 2026): Vetto's ideas for the goals,
// scored on criteria fixed first, picked or vetoed by the team. The Claude call is a stub here: no paid call in a test.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-strategies-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const strategies = await import('../lib/strategies.js');
const writer = await import('../lib/prompts/strategy.js');
const goals = await import('../lib/goals.js');
const social = await import('../lib/social-accounts.js');
const outreach = await import('../lib/outreach.js');
const { withBrand } = await import('../lib/brand-context.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

const KEY = 'strategies-test-key';
let server, base, cookie, goalId, seen = null;
const IDEAS = [
  { kind: 'pr', title: 'Open the kitchen doors for a day', headline: 'A shop lets the city cook with it', key_messages: ['Opens 7 March in Lisbon', 'Every plan under 12 euros'],
    serves: 'x', why: 'Earned reach for the launch', notes: ['IDE-023'], score: { strategy: 4, distinct: 5, brand_link: 4, cost: 3, risk: 4 }, measure: 'three articles' },
  { kind: 'activation', title: 'A stand at the spring market', format: 'one weekend', why: 'Sign-ups on the spot', score: { strategy: 5, distinct: 3, brand_link: 4, cost: 2, risk: 4 }, measure: '40 sign-ups' },
  { kind: 'content', title: 'Behind the counter, a week of shorts', why: 'Owned reach', score: { strategy: 3, distinct: 2, brand_link: 5, cost: 5, risk: 5 } },
  { kind: 'pr', title: 'A PR idea with no headline', key_messages: ['Opens 7 March in Lisbon'] },
  { kind: 'billboards', title: 'Not a kind Vetto knows' },
];

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', KEY);
  goalId = goals.add({ name: 'Sign-ups by spring', metric: 'sign-ups', baseline: 0, target: 300, by: '2099-03-31', from: '2000-01-01' }, { brandId: 1, isMain: true }).id;
  IDEAS[0].serves = String(goalId);
  writer.setWriter(async input => { seen = input; return { summary: 'Three ways.', peso: { owned: 'the shorts', earned: 'the open day', paid: null, why: 'Earned first, owned keeps it.' }, ideas: IDEAS }; });
});
after(() => { writer.setWriter(null); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { for (const t of ['strategy_ideas', 'strategy_proposals', 'outreach_people', 'outreach_lists']) run(`DELETE FROM ${t}`); });

const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const api = async (method, p, body) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};

test('the tables belong to a brand: brand_id, its index and its trigger', () => {
  for (const t of ['strategy_proposals', 'strategy_ideas']) {
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?`, `${t}_brand`), `index on ${t}`);
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`, `${t}_brand_required`), `trigger on ${t}`);
  }
});

test('a proposal keeps the ideas that hold the rules, says what fell out, and reads the goals, criteria and vetoes first', async () => {
  const r = await strategies.propose({ ask: 'We open in March' }, 1);
  assert.deepEqual(r.proposal.ideas.map(i => i.kind), ['pr', 'activation', 'content']);
  assert.deepEqual(r.dropped.map(d => d.why.slice(0, 20)), ['a PR idea needs the ', 'kind "billboards" is']);
  assert.equal(r.proposal.criteria.length, 5);
  assert.ok(r.proposal.criteria_fixed_at);
  assert.equal(r.proposal.peso.earned, 'the open day');
  assert.equal(r.proposal.ideas[0].goal_id, goalId);
  assert.equal(r.proposal.ideas[0].serves, 'Sign-ups by spring', 'a goal named by its id reads as its name');
  assert.equal(r.proposal.ideas[1].goal_id, goalId, 'an idea that names no goal serves the main one');
  assert.deepEqual(r.proposal.ideas[0].score, { strategy: 4, distinct: 5, brand_link: 4, cost: 3, risk: 4 });
  assert.equal(seen.method.goals[0].id, goalId);
  assert.deepEqual(seen.method.criteria.map(c => c.key), ['strategy', 'distinct', 'brand_link', 'cost', 'risk']);
  assert.equal(seen.ask, 'We open in March');
});

test('a veto needs a reason, goes to the taste and decision logs, and is read back at the next proposal', async () => {
  const { proposal } = await strategies.propose({}, 1);
  const shorts = proposal.ideas.find(i => i.kind === 'content');
  assert.throws(() => strategies.decide(shorts.id, { verdict: 'vetoed' }, 1), /a veto says why/);
  const r = strategies.decide(shorts.id, { verdict: 'vetoed', reason: 'We tried shorts in the autumn' }, 1);
  assert.equal(r.idea.decision, 'vetoed');
  assert.throws(() => strategies.decide(shorts.id, { verdict: 'picked' }, 1), /already vetoed/);
  const t = one(`SELECT * FROM taste_reasons WHERE kind = 'strategy_idea' AND ref_id = ?`, shorts.id);
  assert.equal(t.verdict, 'no');
  assert.equal(t.reason, 'We tried shorts in the autumn');
  assert.ok(one(`SELECT 1 FROM decision_log WHERE brand_id = 1 AND kind = 'strategy_idea' AND verdict = 'no' AND reason = 'We tried shorts in the autumn'`));
  await strategies.propose({}, 1);
  assert.deepEqual(seen.method.vetoed_before.map(v => v.reason), ['We tried shorts in the autumn']);
});

test('a picked PR idea opens an outreach list with its key messages and goal', async () => {
  const { proposal } = await strategies.propose({}, 1);
  const pr = proposal.ideas.find(i => i.kind === 'pr');
  const r = strategies.decide(pr.id, { verdict: 'picked' }, 1);
  const l = outreach.get(r.outreach_list_id);
  assert.equal(l.name, pr.title);
  assert.equal(l.goal_id, goalId);
  assert.deepEqual(l.messages.map(m => m.text), ['Opens 7 March in Lisbon', 'Every plan under 12 euros']);
  assert.equal(strategies.idea(pr.id).outreach_list_id, l.id);
  assert.ok(one(`SELECT 1 FROM taste_reasons WHERE kind = 'strategy_idea' AND ref_id = ? AND verdict = 'yes'`, pr.id));
});

test('a picked activation opens a batch on the board; with several accounts it asks which', async () => {
  const { proposal } = await strategies.propose({}, 1);
  const act = proposal.ideas.find(i => i.kind === 'activation');
  const a1 = social.add({ name: 'Main account' });
  social.add({ name: 'Second account' });
  assert.throws(() => strategies.decide(act.id, { verdict: 'picked' }, 1), /the account the activation's batch goes on/);
  const r = strategies.decide(act.id, { verdict: 'picked', account: a1 }, 1);
  const b = one('SELECT * FROM board_batches WHERE id = ? AND brand_id = 1', r.batch_id);
  assert.equal(b.subject, act.title);
  assert.equal(b.goal_id, goalId);
});

test('the team\'s own idea: a known kind, a goal of this brand, and a PR idea with its headline and messages', () => {
  assert.throws(() => strategies.addOwn({ kind: 'billboards', title: 'x' }), /kind: one of/);
  assert.throws(() => strategies.addOwn({ kind: 'pr', title: 'A press day' }), /headline/);
  assert.throws(() => strategies.addOwn({ kind: 'content', title: 'Shorts', serves: '999999' }), /a goal of this brand/);
  const i = strategies.addOwn({ kind: 'partnership', title: 'A bike shop next door', serves: String(goalId), why: 'Same people' }, 1);
  assert.equal(i.origin, 'team');
  assert.equal(i.goal_id, goalId);
  assert.equal(i.serves, 'Sign-ups by spring');
  assert.equal(strategies.overview().team.length, 1);
});

test('ideas stay in their brand', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('strategies-other', 'Other Shop')`).lastInsertRowid);
  const mine = strategies.addOwn({ kind: 'content', title: 'Shorts' }, 1);
  withBrand({ id: other, slug: 'strategies-other', name: 'Other Shop' }, () => {
    assert.equal(strategies.idea(mine.id), null);
    assert.equal(strategies.overview().counts.ideas, 0);
    assert.throws(() => strategies.decide(mine.id, { verdict: 'picked' }), /not in Vetto/);
  });
});

test('the page: criteria before the ideas, the yes box before a proposal, pick and veto from the forms', async () => {
  let r = await post('/core/test/strategies/propose', { ask: '' });
  assert.match(msg(r), /Tick the yes first/);
  r = await post('/core/test/strategies/propose', { confirm: '1' });
  assert.match(msg(r), /Vetto proposed 3 ideas\. 2 dropped/);
  const page = await (await fetch(`${base}/core/test/strategies`, { headers: { cookie } })).text();
  assert.ok(page.indexOf('The criteria') < page.indexOf('Open the kitchen doors'), 'the criteria come before the scores');
  assert.match(page, /Fit 4 · Distinct 5 · Brand 4 · Cost 3 · Risk 4/);
  assert.match(page, /Yes, one Claude call for about \$0\.15/);
  const shorts = all(`SELECT id FROM strategy_ideas WHERE kind = 'content' AND brand_id = 1`)[0].id;
  r = await post(`/core/test/strategies/ideas/${shorts}/decide`, { verdict: 'vetoed', reason: 'Not now' });
  assert.match(msg(r), /Vetoed: Behind the counter/);
  r = await post('/core/test/strategies/ideas', { kind: 'creators', title: 'Three local cooks film a day each', serves: String(goalId) });
  assert.match(msg(r), /Added: Three local cooks/);
  const test = await (await fetch(`${base}/core/test`, { headers: { cookie } })).text();
  assert.match(test, /Strategies: the ways to reach the goals/);
  assert.match(test, /4 ideas, 0 picked, 3 to decide/);
});

test('the API: a proposal waits for confirm, then the same pick and veto as the page', async () => {
  let r = await api('POST', '/strategies/propose', { ask: 'x' });
  assert.equal(r.body.needs_yes, true);
  assert.equal(r.body.estimate_usd, 0.15);
  assert.equal(one('SELECT COUNT(*) AS n FROM strategy_proposals WHERE brand_id = 1').n, 0);
  r = await api('POST', '/strategies/propose', { confirm: true, words: 'yes, go' });
  assert.equal(r.body.proposal.ideas.length, 3);
  assert.ok(one(`SELECT 1 FROM decision_log WHERE brand_id = 1 AND about = 'spend' AND kind = 'strategy_propose' AND words = 'yes, go'`));
  const pr = r.body.proposal.ideas.find(i => i.kind === 'pr');
  r = await api('POST', `/strategies/ideas/${pr.id}/decide`, { verdict: 'picked', words: 'the open day, yes' });
  assert.ok(r.body.outreach_list_id);
  r = await api('POST', '/strategies/ideas', { kind: 'ads', title: 'Spark ads on the best short' });
  assert.equal(r.body.idea.origin, 'team');
  r = await api('GET', '/strategies');
  assert.equal(r.body.counts.picked, 1);
  assert.equal(r.body.criteria.length, 5);
  assert.ok(Array.isArray(r.body.method.rules));
});

test('a proposal stops at the brand\'s cap: nothing is called, nothing is saved', async () => {
  const spend = await import('../lib/spend.js');
  let called = 0;
  writer.setWriter(async () => { called++; return { ideas: [] }; });
  spend.setLimits(1, { cap: 0.001 });   // under the estimate
  try { await assert.rejects(strategies.propose({}, 1), e => e.name === 'SpendCapError'); }
  finally {
    spend.setLimits(1, { cap: null });
    writer.setWriter(async input => { seen = input; return { summary: 'Three ways.', peso: { owned: 'the shorts', earned: 'the open day', paid: null, why: 'Earned first, owned keeps it.' }, ideas: IDEAS }; });
  }
  assert.equal(called, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM strategy_proposals WHERE brand_id = 1').n, 0);
});
