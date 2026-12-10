// The talk before a plan (lib/talk.js, 8 Dec 2026): Vetto reads a request, says what it already knows, asks only what is
// missing (or says what it does not make), recommends 1 or 2 ways, and draws the plan only after the person picks one.
// Here by plain words (no Claude key in tests: nothing is paid), on the lib and through the API; Claude's side is in
// test/talk-claude.test.js. The eval tasks behind it: research/evals/tasks.md T36-T40.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', EMAIL_API_KEY: '', ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: '' });

const talk = await import('../lib/talk.js');
const flows = await import('../lib/flows.js');
const { createApp } = await import('../server.js');
const { one, all } = await import('../lib/db.js');

let server, base, cookie, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, body) => fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET',
  headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

test('something Vetto does not make: it says so plainly, offers what it makes, draws nothing (T36)', async () => {
  const n = flows.list().length;
  // a logo is a design piece since 10 Dec 2026: its design ways (Figma first, no image cost), never "not made"
  const logo = await talk.say(null, 'make me a logo');
  assert.equal(logo.reply.kind, 'ways');
  assert.equal(logo.reply.by, 'words');
  assert.match(logo.reply.say, /built in Figma .* no image-generation cost/, 'a logo: the Figma route (10 Dec 2026)');
  assert.ok(logo.reply.design?.figma, 'the route, as data');
  assert.deepEqual(logo.reply.ways.map(w => w.key), ['figma', 'generate']);
  const t = await talk.say(null, 'make me a website');
  assert.equal(t.status, 'talking');
  assert.equal(t.reply.kind, 'cannot');
  assert.equal(t.reply.by, 'words');
  assert.equal(t.reply.say.includes('does not make a website yet'), true, 'what is not a design piece is still said as not made');
  assert.deepEqual(t.reply.options, ['Videos', 'Carousels', 'Statics', 'Character clips']);
  assert.deepEqual(t.reply.ways, []);
  assert.equal(flows.list().length, n, 'no plan');
  assert.throws(() => talk.pick(t.id, 'straight'), /Pick one of the ways/);
});

test('a vague ask: Vetto asks what to make; the answer gets 1-2 ways, still no plan; the pick draws it (T37)', async () => {
  const n = flows.list().length;
  let t = await talk.say(null, 'something nice for friday');
  assert.equal(t.reply.kind, 'ask');
  assert.match(t.reply.question, /What should Vetto make/);
  assert.deepEqual(t.reply.missing, ['which pieces']);
  t = await talk.say(t.id, 'Carousels');
  assert.equal(t.status, 'ready');
  assert.equal(t.reply.kind, 'ways');
  assert.equal(t.reply.ways.length, 2);
  assert.equal(t.messages.length, 4, 'two turns each');
  // carousels are a design piece (10 Dec 2026): built in Figma or by image generation, the brief first in both
  for (const w of t.reply.ways) {
    assert.ok(flows.kindOf(w.steps[0]).start, 'one start step first');
    assert.ok(w.steps.includes('pick_brief') && !w.steps.includes('make_video'));
    assert.ok(w.steps.indexOf('pick_approve') < w.steps.indexOf('post_queue'), 'nothing posted without a yes before it');
    assert.ok(w.why.length > 20, 'each way says why');
  }
  assert.deepEqual(t.reply.ways.map(w => w.key), ['figma', 'generate']);
  assert.equal(t.reply.ways[0].usd, 0, 'Figma: no image generation paid');
  assert.ok(t.reply.ways[1].steps.includes('make_carousel'));
  assert.equal(t.reply.ways[1].usd, Math.round(3 * 0.15 * 100) / 100);
  assert.equal(flows.list().length, n, 'still no plan before the pick');

  const { flow, talk: done } = talk.pick(t.id, 'generate', { userId: 1 });
  assert.equal(done.status, 'made');
  assert.equal(done.flow_id, flow.id);
  assert.deepEqual(flow.nodes.map(x => x.kind), t.reply.ways.find(w => w.key === 'generate').steps);
  assert.equal(flow.count, 3);
  assert.equal(flow.origin, 'chat');
  const d = one(`SELECT * FROM decision_log WHERE subject_type = 'talk' AND subject_id = ?`, String(t.id));
  assert.equal(d.about, 'way');
  assert.equal(d.verdict, 'yes');
  assert.equal(talk.pick(t.id, 'generate').flow.id, flow.id, 'picking again opens the same plan');
  await assert.rejects(talk.say(t.id, 'one more thing'), /already has its plan/);
});

test('what Vetto already knows is said, with where it comes from (T38)', async () => {
  const k = talk.known('carousels about splitting the bill');
  assert.ok(Array.isArray(k.cards));
  const t = await talk.say(null, '3 carousels about splitting the bill');
  assert.equal(t.reply.kind, 'ways', 'format and count named: no question needed');
  for (const h of t.reply.have) assert.ok(h.text && h.source, 'every known thing names its source');
});

test('the steps of a way are checked: catalog only, one start, a yes before posting, at most 16', () => {
  assert.deepEqual(talk.cleanSteps(['make_video', 'nonsense', 'post_queue']), ['start_chat', 'pick_understood', 'make_video', 'pick_approve', 'post_queue'], 'a "What I understood" before the paid step (C34)');
  // a piece from a saved post waits for why that one (C31, Start 7a needs), unless the ask said it
  assert.deepEqual(talk.cleanSteps(['start_save', 'start_week', 'make_static', 'make_static']), ['start_save', 'ask_why', 'pick_brief', 'pick_understood', 'make_static']);
  assert.deepEqual(talk.cleanSteps(['start_save', 'make_static'], { ask: 'https://www.tiktok.com/@x/video/1 one like this, for the sound' }), ['start_save', 'pick_brief', 'pick_understood', 'make_static']);
  assert.ok(talk.cleanSteps(Array(40).fill(0).map((_, i) => (i % 2 ? 'wait_day' : 'plan_ideas'))).length <= talk.STEPS_MAX);
  const w = talk.wayOut({ name: 'Ads', steps: ['make_video', 'measure_boost'], count: 99 }, 0, 3);
  assert.equal(w.count, 10, 'at most 10 pieces');
  assert.equal(w.usd, 10 * 8 * 0.15 + 5, 'the boost counted once; videos at the best model, 8 s each when no length was said');
});

test('the API and so the MCP: free by plain words, the same talk, the pick draws the plan (T39)', async () => {
  let j = await api('/talks', { text: 'make me a website' });
  assert.equal(j.ok, true);
  assert.equal(j.talk.kind, 'cannot');
  assert.match(j.talk.says, /does not make a website/);
  assert.equal(j.paid_thinking, undefined, 'no key here: nothing would be paid, so nothing is asked');
  j = await api('/talks', { text: 'Videos', talk: j.talk.id });
  assert.equal(j.talk.status, 'ready');
  assert.equal(j.talk.ways.length, 2);
  assert.match(j.vetto_says, /pick/);
  const got = await api(`/talks/${j.talk.id}`);
  assert.equal(got.talk.messages.length, 4);
  const p = await api(`/talks/${j.talk.id}/pick`, { way: j.talk.ways[0].key });
  assert.equal(p.ok, true);
  assert.equal(p.talk.status, 'made');
  assert.match(p.flow.path, /^\/flows\/\d+$/);
  assert.ok(p.flow.steps.includes('make_video'));
  const bad = await api(`/talks/${j.talk.id}/pick`, { way: 'nope' });
  assert.equal(bad.ok, true, 'a made talk answers its plan again');
  assert.equal((await fetch(`${base}/api/v1/talks/99999`, { headers: { authorization: `Bearer ${key}` } })).status, 404);
  assert.ok(all(`SELECT id FROM talks`).length >= 4);
});

test('after three questions Vetto stops asking and recommends, saying what it assumed (T40)', async () => {
  let t = await talk.say(null, 'something for the weekend');
  t = await talk.say(t.id, 'not sure');
  t = await talk.say(t.id, 'whatever works');
  assert.equal(t.reply.kind, 'ask', 'three questions asked');
  t = await talk.say(t.id, 'you choose');
  assert.equal(t.reply.kind, 'ways');
  assert.match(t.reply.say, /I assumed videos/);
});

// A research ask (toqi on staging, 8 Dec 2026: "analyse our product, market, culture of our market and ICPs." got
// "What should Vetto make: videos, carousels, statics or character clips?"). It is the research stage of the test file.
test('a research ask by plain words: what Vetto will look at, what it has, the research stage; never "what to make"', async () => {
  const n = flows.list().length;
  const t = await talk.say(null, 'analyse our product, market, culture of our market and ICPs.');
  assert.equal(t.reply.kind, 'research');
  assert.equal(t.reply.by, 'words');
  assert.equal(t.status, 'talking');
  assert.equal(t.reply.note, 'Vetto answered without thinking, by plain words: Claude is not set up on this Vetto (no key).', 'words only as the fallback, saying why (9 Dec 2026)');
  assert.deepEqual(t.reply.research.directions.map(d => d.key), ['market_brand', 'culture_audience']);
  assert.deepEqual(t.reply.research.in_claude.skills, ['research-market-brand', 'research-culture-audience']);
  assert.equal(t.reply.research.href, '/core/test?open=research');
  assert.equal(t.reply.understood, 'You want research on the market and the brand, and on the culture and the audience.');
  assert.match(t.reply.say, /research, the first stage of the brand's test file/);
  assert.match(t.reply.say, /competitors/);
  assert.match(t.reply.say, /segments/);
  assert.equal(t.reply.question, null);
  assert.deepEqual(t.reply.options, []);
  assert.deepEqual(t.reply.ways, []);
  assert.doesNotMatch(JSON.stringify(t.reply), /What should Vetto make|carousels, statics/);
  assert.equal(t.reply.have[0].source, 'Test file', 'what Vetto has of the research stage, first');
  assert.match(t.reply.have[0].text, /research stage/);
  assert.equal(flows.list().length, n, 'no plan');

  // Romanian, one direction each
  assert.deepEqual((await talk.say(null, 'analizează piața și concurenții')).reply.research.directions.map(d => d.key), ['market_brand']);
  assert.deepEqual((await talk.say(null, 'cercetare: cine e publicul nostru?')).reply.research.directions.map(d => d.key), ['culture_audience']);

  // the page: the research stage, linked; no "what to make"
  const page = await fetch(`${base}/flows/talk/${t.id}`, { headers: { cookie } }).then(r => r.text());
  assert.match(page, /The research stage/);
  assert.match(page, /href="\/core\/test\?open=research"/);
  assert.match(page, /Open the research stage/);
  assert.doesNotMatch(page, /What should Vetto make/);

  // after it, pieces named are a plan of pieces again
  const next = await talk.say(t.id, 'ok, now 3 carousels');
  assert.equal(next.reply.kind, 'ways');
});

test('a research ask from the API (and so the MCP): the same answer, the stage link, what to call next', async () => {
  const j = await api('/talks', { text: 'analyse our product, market, culture of our market and ICPs.' });
  assert.equal(j.ok, true);
  assert.equal(j.talk.kind, 'research');
  assert.equal(j.talk.research.href, '/core/test?open=research');
  assert.deepEqual(j.talk.research.directions.map(d => d.key), ['market_brand', 'culture_audience']);
  assert.equal(j.talk.question, null);
  assert.equal(j.talk.kit, null);
  assert.match(j.vetto_says, /research\.href/);
  assert.match(j.vetto_says, /vetto_method \{ stage: "research" \}/);
  assert.match(j.vetto_says, /research-market-brand and research-culture-audience/);
  assert.doesNotMatch(j.vetto_says, /Ask the person Vetto's question/);
  const lib = talk.view(await talk.say(null, 'analyse our product, market, culture of our market and ICPs.'));
  assert.deepEqual({ ...j.talk, id: 0, messages: [] }, { ...lib, id: 0, messages: [] }, 'page, API and MCP read the same turn');
});

test('a make ask still works as before: pieces named, no research', async () => {
  for (const ask of ['3 videos about our competitors', '2 carousels for our audience']) {
    const t = await talk.say(null, ask);
    assert.equal(t.reply.kind, 'ways', ask);
    assert.equal(t.reply.research, undefined, ask);
  }
  // a post is a design piece (10 Dec 2026): which one is asked first
  assert.match((await talk.say(null, 'posts about our product')).reply.question, /What kind of piece/);
  assert.equal((await talk.say(null, 'make me a website')).reply.kind, 'cannot');
  assert.equal((await talk.say(null, 'something nice for friday')).reply.kind, 'ask');
});
