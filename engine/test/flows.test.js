// Vetto light (13 Nov 2026 prototype): a flow made from chat or from scratch (lib/flows.js), checked on save, run step by
// step, stopping for a pick (with an email) and for money (with a yes); and its pages (routes/flows.js).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-flows-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', EMAIL_API_KEY: '' });

const flows = await import('../lib/flows.js');
const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('an ask is read by plain words: how many, which format, a campaign, ads', () => {
  assert.deepEqual(flows.readAsk('3 TikToks about ordering with friends'), { count: 3, counted: true, length: null, platform: 'TikTok', format: 'make_video', campaign: false, ads: false, fromSave: false, weekly: false });
  assert.equal(flows.readAsk('trei carusele').format, 'make_carousel');
  assert.equal(flows.readAsk('trei carusele').count, 3);
  assert.equal(flows.readAsk('a campaign with ads').campaign, true);
  assert.equal(flows.readAsk('make 40 statics').count, 10, 'at most 10');
  const steps = flows.stepsFor('a campaign of 2 carousels, then boost it');
  assert.equal(steps[0], 'start_chat');
  assert.ok(steps.includes('plan_brief') && steps.includes('make_carousel') && steps.includes('measure_boost'));
  for (const k of steps) assert.ok(flows.CATALOG[k], k);
});

test('an ask with no known format is not drawn: Vetto asks which pieces, or says what it does not make (T36, 8 Dec 2026)', async () => {
  // the case from staging: "make me a logo" drew a plan for 3 videos
  // since 10 Dec 2026 a logo is a design piece: no plan of posts, the visual brief, then built in Figma (no image cost)
  const logo = flows.readAsk('make me a logo');
  assert.equal(logo.design.piece, 'logo');
  assert.equal(logo.notMade, undefined);
  assert.deepEqual(flows.stepsFor('make me a logo'), ['start_chat', 'brand_check', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue', 'measure_numbers']);
  assert.equal(flows.question('make me a logo'), null);
  assert.match(flows.question('make me a website'), /does not make a website yet/);
  const p = flows.preview('make me a website');
  assert.equal(p.known, false);
  assert.equal(p.usd, 0);
  assert.equal(flows.preview('make me a logo').usd, 0, 'a logo in Figma: no image generation paid');
  // nothing that says what to make: a question, not videos
  assert.equal(flows.readAsk('something nice for friday').format, null);
  assert.match(flows.question('something nice for friday'), /What should Vetto make/);
  // a format word wins over a "not made" word: a carousel about the logo is fine
  assert.equal(flows.readAsk('3 carousels about our new logo').format, 'make_carousel');
  // content asks with no format word stay videos (the ready starts keep working)
  assert.equal(flows.readAsk('A campaign from the post that worked, with ads').format, 'make_video');
  assert.equal(flows.readAsk('3 TikToks from what our audience feels').format, 'make_video');
  assert.equal(flows.readAsk('a reel about our brunch').format, 'make_video');
  // the format picked under the question wins
  assert.equal(flows.readAsk('something nice for friday', 'make_static').format, 'make_static');
  assert.equal(flows.preview('something nice for friday', 'make_static').known, true);
  assert.equal(flows.readAsk('something nice for friday', 'make_nonsense').format, null);

  // the pages (8 Dec 2026, lib/talk.js): POST /flows/chat starts a talk; Vetto says it does not make a logo and offers
  // what it makes as answers to tap; no plan is drawn until a way is picked
  const before = flows.list().length;
  const post = (body, to = '/flows/chat') => fetch(`${base}${to}`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body });
  // a logo is a design piece since 10 Dec 2026: its page shows the design ways, Figma first, and draws nothing yet
  const lg = await post('ask=make+me+a+logo');
  const logoPage = await (await fetch(`${base}${lg.headers.get('location')}`, { headers: { cookie } })).text();
  assert.match(logoPage, /built in Figma/);
  assert.match(logoPage, /Use this way/);
  assert.equal(flows.list().length, before, 'no plan drawn before the pick');
  const r = await post('ask=make+me+a+website');
  assert.equal(r.status, 302);
  const at = r.headers.get('location');
  assert.match(at, /^\/flows\/talk\/\d+$/);
  assert.equal(flows.list().length, before, 'no plan drawn');
  const page = await (await fetch(`${base}${at}`, { headers: { cookie } })).text();
  assert.match(page, /does not make a website yet/);
  assert.match(page, /name="text" value="Statics"/, 'what Vetto makes, as answers to tap');
  assert.doesNotMatch(page, /Use this way/, 'no way yet: nothing to make was named');
  const read = await (await fetch(`${base}/flows/api/read?ask=make+me+a+website`, { headers: { cookie } })).json();
  assert.equal(read.known, false);
  // the tapped answer: now Vetto knows what to make and recommends ways, still without drawing
  const r2 = await post('text=Statics', `${at}/say`);
  assert.equal(r2.headers.get('location'), at);
  assert.equal(flows.list().length, before, 'still no plan: a way is picked first');
  const ways = await (await fetch(`${base}${at}`, { headers: { cookie } })).text();
  assert.match(ways, /Use this way/);
  // the pick draws the plan
  const r3 = await post('way=generate', `${at}/pick`);   // statics: in Figma or by image generation
  assert.match(r3.headers.get('location'), /^\/flows\/\d+$/);
  const made = flows.get(r3.headers.get('location').split('/').pop());
  assert.ok(made.nodes.some(n => n.kind === 'make_static'));
  assert.ok(!made.nodes.some(n => n.kind === 'make_video'));
  // a format button of an older page is said as words: the talk goes straight to its ways
  const r4 = await post('ask=something+nice+for+friday&format=make_static');
  const t4 = await (await fetch(`${base}${r4.headers.get('location')}`, { headers: { cookie } })).text();
  assert.match(t4, /Use this way/);
});

test('a saved graph is checked: unknown steps, loops, joins into a start and repeats are dropped', () => {
  const nodes = [{ id: 'a', kind: 'start_chat' }, { id: 'b', kind: 'research_feelings' }, { id: 'c', kind: 'pick_pain' }, { id: 'x', kind: 'nope' }];
  const g = flows.clean(nodes, [
    { id: 'e1', from: 'a', to: 'b' }, { id: 'e2', from: 'b', to: 'c' }, { id: 'e3', from: 'c', to: 'b' }, // a loop
    { id: 'e4', from: 'b', to: 'a' }, { id: 'e5', from: 'a', to: 'b' }, { id: 'e6', from: 'b', to: 'x' }, { id: 'e7', from: 'c', to: 'c' },
  ]);
  assert.deepEqual(g.nodes.map(n => n.id), ['a', 'b', 'c']);
  assert.deepEqual(g.edges.map(e => `${e.from}>${e.to}`), ['a>b', 'b>c']);
  assert.throws(() => flows.clean(Array.from({ length: flows.NODES_MAX + 1 }, (_, i) => ({ id: `n${i}`, kind: 'wait_day' })), []), /at most/);
  // the Plan canvas keeps its own place (cx, cy) next to the Overview's x, y; a step never placed has none
  const placed = flows.clean([{ id: 'n1', kind: 'start_chat', x: 0, y: 0, cx: 40.4, cy: -20 }, { id: 'n2', kind: 'wait_day' }], []);
  assert.deepEqual([placed.nodes[0].cx, placed.nodes[0].cy], [40, 0]);
  assert.equal('cx' in placed.nodes[1], false);
});

test('a flow runs to the first pick, emails, goes on after the pick, stops for money, and a no skips the rest', () => {
  run(`INSERT INTO tension_runs (id, brand_id) VALUES (1, 1)`);
  run(`INSERT INTO tensions (brand_id, run_id, label, summary, strength) VALUES (1, 1, 'Nobody can decide what to eat', 'The group chat goes quiet', 9)`);
  const f = flows.create({ ask: '2 TikToks about deciding what to eat', origin: 'chat', userId: 2 });
  assert.equal(f.nodes[0].kind, 'start_chat');
  assert.equal(f.edges.length, f.nodes.length - 1, 'a chain');

  const asked = flows.advance(f.id, { userId: 2 });
  assert.deepEqual(asked.map(n => n.kind), ['pick_pain']);
  let g = flows.get(f.id);
  assert.equal(g.status, 'waiting');
  assert.equal(g.nodes[1].state, 'done');
  assert.equal(g.nodes[1].out.items[0].title, 'Nobody can decide what to eat', 'research reads Feelings');
  assert.equal(flows.sent[0].flow, f.id, 'the person is emailed');
  flows.setRules(f.id, { email: false });
  const quiet = flows.sent.length;
  flows.notify(flows.get(f.id), [g.nodes[2]], 2);
  assert.equal(flows.sent.length, quiet, 'a space whose rules say no email sends none');
  flows.setRules(f.id, { email: true });

  const pain = g.nodes.find(n => n.kind === 'pick_pain');
  assert.equal(pain.out.items[0].title, 'Nobody can decide what to eat', 'the pick offers what research found');
  g = flows.answer(f.id, pain.id, { pick: 0 }, { userId: 2 });
  const idea = g.nodes.find(n => n.kind === 'pick_idea');
  assert.equal(idea.state, 'waiting');
  assert.match(idea.out.items[0].title, /Nobody can decide what to eat/, 'the ideas are about the picked pain');

  g = flows.answer(f.id, idea.id, { own: 'Our own idea' }, { userId: 2 });
  const understood = g.nodes.find(n => n.kind === 'pick_understood');
  assert.equal(understood.state, 'waiting', 'what Vetto understood comes before any money (C34)');
  assert.equal(g.nodes.find(n => n.kind === 'make_video').state, 'idle');
  g = flows.answer(f.id, understood.id, { pick: 0 }, { userId: 2 });
  const make = g.nodes.find(n => n.kind === 'make_video');
  assert.equal(make.state, 'cost');
  assert.equal(make.out.usd, 2.4, '2 videos × 8 s × 0.15 USD a second (Seedance 2.0, recommended first)');

  g = flows.answer(f.id, make.id, { yes: false }, { userId: 2 });
  assert.equal(g.status, 'done');
  assert.ok(g.nodes.filter(n => ['pick_approve', 'post_queue', 'measure_numbers'].includes(n.kind)).every(n => n.state === 'skipped'));
  assert.throws(() => flows.answer(f.id, make.id, { yes: true }), /does not wait/);

  g = flows.reset(f.id);
  assert.ok(g.nodes.every(n => n.state === 'idle' && n.out === null));
});

test('the light pages: the three ways in, a flow from chat, from scratch, and the API', async () => {
  const get = u => fetch(base + u, { headers: { cookie } });
  const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  const postJson = (u, body) => fetch(base + u, { method: 'POST', headers: { cookie, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

  const home = await (await get('/light')).text();
  assert.match(home, /What do you want to make\?/);
  assert.match(home, /id="fl-locus"/, 'the Locus');
  assert.match(home, /action="\/flows\/new"/, 'from scratch');
  assert.match(home, /<div class="veil" id="veil" popover/, 'the app\'s menu (Veil): Start lives inside the app, not beside it');
  assert.doesNotMatch(home, /<span class="veil-n">Today</, 'one start page (M10): Start lists only itself');
  assert.match(home, /href="\/light"[^>]*><span class="veil-n">What to make</);
  assert.match(home, /Your plans/, 'the Timeline');

  const read = await (await get('/flows/api/read?ask=2%20carousels%20and%20boost%20it')).json();
  assert.equal(read.ok, true);
  assert.equal(read.picks, 5, 'pain, idea, the brief (a carousel), what I understood, approve');
  assert.equal(read.usd, 5.3, '2 carousels × 0.15 + 5 a day for the boost');
  assert.ok(read.steps.some(st => st.kind === 'make_carousel'));

  let r = await post('/flows/chat', { ask: 'three carousels about splitting the bill' });
  assert.equal(r.status, 302);
  const talkAt = r.headers.get('location');
  assert.match(talkAt, /^\/flows\/talk\/\d+$/, 'a talk first: the plan waits for a way to be picked');
  assert.match(await (await get(talkAt)).text(), /Use this way/);
  r = await post(`${talkAt}/pick`, { way: 'generate' });   // carousels: in Figma or by image generation (10 Dec 2026)
  const id = Number(r.headers.get('location').match(/\/flows\/(\d+)/)[1]);
  const pageHtml = await (await get(`/flows/${id}`)).text();
  assert.match(pageHtml, /id="fl-data"/);
  assert.match(pageHtml, /make_carousel/);

  r = await post('/flows/new', {});
  const scratch = Number(r.headers.get('location').match(/\/flows\/(\d+)/)[1]);
  const scratchPage = await (await get(`/flows/${scratch}`)).text();
  assert.match(scratchPage, /"nodes":\[\]/, 'From scratch is an empty plan: no first step nobody asked for');
  assert.doesNotMatch(scratchPage, /data-view="overview"/, 'no Overview');
  let j = await postJson(`/flows/api/${scratch}/save`, { name: 'Mine', nodes: [{ id: 'n1', kind: 'start_chat', x: 0, y: 0 }, { id: 'n2', kind: 'wait_day', x: 0, y: 120 }], edges: [{ id: 'e1', from: 'n1', to: 'n2' }] });
  assert.equal(j.ok, true);
  assert.equal(j.flow.name, 'Mine');
  j = await postJson(`/flows/api/${scratch}/start`, {});
  assert.equal(j.flow.status, 'done', 'nothing to wait for: it runs to the end');

  j = await postJson(`/flows/api/${scratch}/answer`, { node: 'n2', pick: 0 });
  assert.equal(j.ok, false);
  assert.match(j.error, /does not wait/);
  assert.equal((await get('/flows/api/99999')).status, 404);

  j = await postJson(`/flows/api/${scratch}/rules`, { email: false });
  assert.equal(j.flow.rules.email, false, 'the rules of a space: no email');
});
