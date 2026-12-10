// Case C34 of round 1 (9 Dec 2026, .claude/board/AUDIT-R1-FIXES-2026-12-09.md section 4): "a 15 second video ad for our
// new menu" must be one video of 15 s; before any money Vetto says back what it understood and asks "Right?"; the cost
// stop offers the best model first and one cheaper, priced per second × length × count from one table; the pick goes in
// the decision log with the person's words; the yes says honestly what it covers. Through the API (and so the MCP) and on
// the page alike. Claude is simulated and no other address outside this machine is called: nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-c34-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', REPLICATE_API_KEY: '', CLAUDE_RETRY_MS: '5' });

// Claude, simulated; any other address that is not this machine fails the test (no paid call can slip through).
const realFetch = globalThis.fetch;
let answer = {};
const outside = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('api.anthropic.com')) {
    const text = typeof answer === 'string' ? answer : JSON.stringify(answer);
    return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 300 } }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u)) { outside.push(u); throw new Error(`no outside call in this test: ${u}`); }
  return realFetch(url, opts);
};

const { createApp } = await import('../server.js');
const { all, run, token } = await import('../lib/db.js');
const talk = await import('../lib/talk.js');
const flows = await import('../lib/flows.js');

let server, base, key, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); assert.deepEqual(outside, [], 'nothing outside this machine was called'); });

const api = async (p, body) => {
  const r = await realFetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const page = async (p, body) => (await realFetch(`${base}${p}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body || {}) })).json();

const ASK = 'a 15 second video ad for our new menu';

test('a length is a length, not a count: "a 15 second video" is one video of 15 s', () => {
  for (const [words, count, length] of [
    [ASK, 1, 15], ['a 15-second video ad', 1, 15], ['3 videos of 15s', 3, 15], ['two 30-second reels', 2, 30],
    ['Fă-mi 3 clipuri de 15 secunde', 3, 15], ['15 second video', null, 15], ['5,000 on images', null, null]]) {
    assert.equal(flows.countOf(words), count, `count of "${words}"`);
    assert.equal(flows.lengthOf(words), length, `length of "${words}"`);
  }
  const a = flows.readAsk(ASK);
  assert.equal(a.count, 1);
  assert.equal(a.length, 15);
  assert.equal(a.format, 'make_video');
});

test('one price table: best first, one cheaper, per second × length × count; the unconfirmed price is marked', () => {
  const offer = flows.offerOf('make_video', 1, 15);
  assert.deepEqual(offer.map(m => m.key), ['seedance-2.0', 'seedance-2.0-mini'], 'the best model first, then one cheaper');
  assert.deepEqual(offer.map(m => m.usd), [2.25, 1.35], '0.15 and 0.09 USD a second × 15 s × 1');
  assert.equal(offer[0].best, true);
  assert.equal(offer[0].confirmed, false, 'Seedance 2.0 has no rate on its page: marked');
  assert.equal(offer[1].confirmed, true, 'Seedance 2.0 mini at 720p: from its page');
  assert.equal(flows.VIDEO_MODELS['kling-v3-omni'].confirmed, false, 'Kling: measured on a bill, not a page');
  assert.equal(flows.stepUsd('make_video', 3, 10, 'seedance-2.0-mini'), 2.7);
  assert.equal(flows.stepUsd('measure_boost', 3, 10), 5, 'a boost is once, whatever the length');
});

test('C34 through the API (as the MCP sends it): the way says back the length and the two prices; nothing is drawn yet', async () => {
  answer = { kind: 'ways', understood: 'One 15 second video ad for the new menu.', have: [], missing: [], say: 'One way.',
    ways: [{ key: 'menu', name: 'Menu ad', why: 'Straight to it.', count: 1, steps: ['start_chat', 'brand_check', 'plan_script', 'make_video', 'pick_approve', 'post_queue'] }] };
  const plans = flows.list().length;
  const r = await api('/talks', { text: ASK, said_by: 'person' });
  assert.equal(r.status, 200);
  const w = r.talk.ways[0];
  assert.equal(w.pieces, 1, 'one video, not 10');
  assert.equal(w.seconds, 15);
  assert.ok(w.steps.indexOf('What I understood') >= 0 && w.steps.indexOf('What I understood') < w.steps.indexOf('Make videos'), '"What I understood" before the paid step');
  assert.equal(w.usd, 2.25, 'Seedance 2.0 × 15 s × 1');
  assert.match(w.price, /Seedance 2\.0 about 2\.25 USD \(price not confirmed\), recommended; or Seedance 2\.0 mini about 1\.35 USD, 0\.9 USD less/);
  assert.equal(flows.list().length, plans, 'nothing drawn before the pick');

  const picked = await api(`/talks/${r.talk.id}/pick`, { way: 'menu' });
  assert.equal(picked.status, 200);
  const steps = picked.flow.steps;
  assert.ok(steps.indexOf('pick_understood') === steps.indexOf('make_video') - 1, 'the plan holds the step right before the paid one');
});

test('C34 on the page: "What I understood, right?" before any money; Change takes words and redraws; then the model choice', async () => {
  const t = talk.wayOut({ key: 'w', name: 'Menu', steps: flows.stepsFor(ASK), count: 1 }, 0, 1, 15);
  const f = flows.createPlan({ name: 'Menu ad', ask: ASK, kinds: t.steps, count: 1, userId: 1 });
  let j = await page(`/flows/api/${f.id}/start`);
  // pain point and idea first: own words
  for (const kind of ['pick_pain', 'pick_idea']) {
    const n = j.flow.nodes.find(x => x.kind === kind);
    j = await page(`/flows/api/${f.id}/answer`, { node: n.id, own: 'The new menu' });
  }
  let u = j.flow.nodes.find(x => x.kind === 'pick_understood');
  const make = () => j.flow.nodes.find(x => x.kind === 'make_video');
  assert.equal(u.state, 'waiting');
  assert.equal(make().state, 'idle', 'no cost stop yet');
  assert.match(u.out.text, /^What I understood: 1 video of 15 seconds, for TikTok and Instagram Reels\./);
  assert.match(u.out.text, /I assumed vertical 9:16, for TikTok and Instagram Reels: the ask named no platform/);
  assert.match(u.out.text, /Right\?$/);
  assert.deepEqual(u.out.items.map(i => i.title), ['Yes', 'Change something']);

  j = await page(`/flows/api/${f.id}/answer`, { node: u.id, pick: 1 });
  assert.equal(j.ok, false, 'Change needs words');
  j = await page(`/flows/api/${f.id}/answer`, { node: u.id, pick: 1, own: 'make it 30 seconds, for Instagram' });
  u = j.flow.nodes.find(x => x.kind === 'pick_understood');
  assert.equal(u.state, 'waiting', 'it says back again, and asks again');
  assert.match(u.out.text, /1 video of 30 seconds, for Instagram\./);
  assert.doesNotMatch(u.out.text, /named no platform/);
  assert.match(u.out.text, /Your changes: “make it 30 seconds, for Instagram”/);
  assert.equal(make().state, 'idle');

  j = await page(`/flows/api/${f.id}/answer`, { node: u.id, pick: 0 });
  const m = make();
  assert.equal(m.state, 'cost');
  assert.equal(m.out.length, 30);
  assert.deepEqual(m.out.models.map(x => [x.label, x.usd]), [['Seedance 2.0', 4.5], ['Seedance 2.0 mini', 2.7]]);
  assert.equal(m.out.usd, 4.5, 'the estimate at the model recommended first');
  assert.match(m.out.text, /Vetto recommends Seedance 2\.0, 0\.15 USD a second \(price not confirmed\): about 4\.5 USD.*Cheaper: Seedance 2\.0 mini, 0\.09 USD a second: about 2\.7 USD.*1\.8 USD less\. You pick\./);

  const html = await (await realFetch(`${base}/flows/${f.id}`, { headers: { cookie } })).text();
  assert.match(html, /pick_understood/, 'the page carries the step');

  j = await page(`/flows/api/${f.id}/answer`, { node: m.id, yes: true, model: 'nonsense' });
  assert.equal(j.ok, false, 'only a model offered');
  j = await page(`/flows/api/${f.id}/answer`, { node: m.id, yes: true, model: 'seedance-2.0-mini', words: 'Yes, Seedance 2.0 mini, 2.7 USD' });
  const done = make();
  // the yes covers the estimate; the step then waits for the piece itself, never done on a yes alone (10 Dec 2026)
  assert.equal(done.state, 'waiting');
  assert.equal(done.out.making, true);
  assert.equal(done.out.approved, true);
  assert.match(done.out.text, /Nothing is made yet: this step waits until the piece exists/);
  assert.equal(done.out.model, 'seedance-2.0-mini');
  assert.equal(done.out.usd, 2.7);
  assert.doesNotMatch(done.out.text, /In this prototype/);
  assert.match(done.out.text, /Yes to about 2\.7 USD: 1 × 30 s on Seedance 2\.0 mini\. This yes covers that estimate only\. The plan does not make the piece itself: it is made in the deep app \(\/productions\)/);
  assert.doesNotMatch(done.out.text, /not passed on/, 'the deep app makes it with the model picked');
  const row = all(`SELECT * FROM decision_log WHERE kind = 'flow_model' AND subject_id = ?`, String(f.id)).at(-1);
  assert.ok(row, 'the pick is in the decision log');
  assert.equal(row.words, 'Yes, Seedance 2.0 mini, 2.7 USD', 'with the person\'s words');
  assert.equal(row.words_by, 'person');
  assert.match(row.what, /the cheaper choice; the best was Seedance 2\.0 at about 4\.5 USD/);

  // the best model picked: the deep app asks again and makes it with the model picked there
  const g = flows.createPlan({ name: 'Best', ask: ASK, kinds: ['start_chat', 'make_video'], count: 1, userId: 1 });
  flows.advance(g.id);
  flows.answer(g.id, flows.get(g.id).nodes.find(n => n.kind === 'pick_understood').id, { pick: 0 });
  const best = flows.answer(g.id, flows.get(g.id).nodes.find(n => n.kind === 'make_video').id, { yes: true }, { userId: 1 }).nodes.find(n => n.kind === 'make_video');
  assert.equal(best.out.model, 'seedance-2.0', 'no model named: the one recommended first');
  assert.match(best.out.text, /The deep app offers the same models before it spends and makes it with the one picked there; your pick of Seedance 2\.0 is kept here and in the decision log\./);
  assert.doesNotMatch(best.out.text, /not passed on/);
});

test('no paid step is reachable without "What I understood": the canvas puts it back, and a forged done asks again', () => {
  const g = flows.clean([{ id: 'a', kind: 'start_chat' }, { id: 'b', kind: 'make_static' }], [{ id: 'e1', from: 'a', to: 'b' }]);
  // a static also gets its brief stop (9 Dec 2026), before "What I understood", which stays right before the paid step
  assert.deepEqual(g.nodes.map(n => n.kind), ['start_chat', 'make_static', 'pick_brief', 'pick_understood']);
  assert.deepEqual(g.edges.map(e => `${e.from}>${e.to}`), ['a>bb', 'bb>ub', 'ub>b'], 'the step sits between the start and the paid step');
  assert.deepEqual(flows.clean(g.nodes, g.edges).nodes.length, 4, 'idempotent');

  const f = flows.create({ name: 'Canvas', origin: 'scratch' });
  flows.save(f.id, { nodes: [{ id: 'a', kind: 'start_chat' }, { id: 'u', kind: 'pick_understood', state: 'done', out: { picked: 'Yes' } }, { id: 'b', kind: 'make_video' }],
    edges: [{ id: 'e1', from: 'a', to: 'u' }, { id: 'e2', from: 'u', to: 'b' }] });
  flows.advance(f.id);
  const after = flows.get(f.id);
  assert.equal(after.nodes.find(n => n.id === 'u').state, 'waiting', 'a "done" with no Yes is asked again');
  assert.equal(after.nodes.find(n => n.id === 'b').state, 'idle', 'no cost stop');

  // a plan saved before C34 (no such step in its graph) gets it when it runs
  run(`UPDATE flows SET nodes = ?, edges = ? WHERE id = ?`, JSON.stringify([{ id: 'a', kind: 'start_chat', state: 'idle' }, { id: 'b', kind: 'make_video', state: 'idle' }]),
    JSON.stringify([{ id: 'e1', from: 'a', to: 'b' }]), f.id);
  flows.reset(f.id);
  flows.advance(f.id);
  const old = flows.get(f.id);
  assert.equal(old.nodes.find(n => n.kind === 'pick_understood').state, 'waiting');
  assert.equal(old.nodes.find(n => n.id === 'b').state, 'idle');
  assert.ok(old.edges.some(e => e.to === 'b' && old.nodes.find(n => n.id === e.from).kind === 'pick_understood'), 'and keeps it');
});
