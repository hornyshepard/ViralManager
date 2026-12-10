// The talk after round 1 of the phase-6 test set (9 Dec 2026, .claude/board/TEST-RUN-PHASE6-R1-2026-12-09.md, and
// Dumitru's decisions "După runda 1"). Each test mirrors a case of the test set: C14, C46, C51, C56, C59, C61, C63.
// - The talk thinks with Claude on the page and through the API (and so the MCP) alike: no confirm, a cost line and a
//   spend record each turn; plain words only without Claude, saying why.
// - What the brand has (goal number, pieces, posts, next step) comes from Vetto's data, never from Claude.
// - Two requests: "which first?"; the person's language; no "your yes is noted"; no internal keys.
// Claude is simulated (only Anthropic's address is stubbed; the local server is real): nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-r1-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

// Claude, simulated: every request to Anthropic is kept and answered with `answer`; everything else is the real fetch.
const realFetch = globalThis.fetch;
const asked = [];
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  asked.push(JSON.parse(opts.body).messages[0].content);
  const text = typeof answer === 'string' ? answer : JSON.stringify(answer);
  return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 300 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { createApp } = await import('../server.js');
const { one, all, run, token, today } = await import('../lib/db.js');
const talk = await import('../lib/talk.js');
const flows = await import('../lib/flows.js');
const goals = await import('../lib/goals.js');
const downloads = await import('../lib/downloads.js');
const stages = await import('../lib/stages.js');
const almanac = await import('../lib/almanac.js');
const { withBrand } = await import('../lib/brand-context.js');
const router = await import('../lib/router.js');
const { modes } = await import('../lib/config.js');
const MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'vetto-mcp', 'server.mjs');

let server, base, key, cookie, goal;
const pieceIds = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, body) => {
  const r = await realFetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const page = (p, form) => realFetch(`${base}${p}`, { method: form ? 'POST' : 'GET', redirect: 'manual', headers: { cookie, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
  body: form ? new URLSearchParams(form).toString() : undefined });
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return today(d); };
// the newest talk the page made
const lastTalk = () => talk.get(one('SELECT MAX(id) AS id FROM talks WHERE brand_id = 1').id);

// Café Bica's state at round 1, in small: a main goal from 20 to 30 orders a week, 22 typed; one piece generated, one
// posted with 100 views.
test('the state: a goal with its number, two pieces, one post with its numbers', async () => {
  assert.equal(modes.claude, 'real');
  goal = goals.add({ name: 'More orders', metric: 'orders a week', baseline: 20, target: 30, from: daysAgo(5), by: '2030-03-07' }, { isMain: true, source: 'intake' });
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Café Bica', 'instagram', 'cafebica.proof')`);
  for (const [name, subject] of [['posted', 'Morning bica'], ['generated', 'Pastel de nata']]) {
    const made = await api('/pieces', { kind: 'video', made_in: 'claude', made_with: 'vetto-studio', subject, state: 'generated' });
    assert.equal(made.ok, true, made.error);
    pieceIds[name] = made.piece.id;
  }
  await api(`/pieces/${pieceIds.posted}/state`, { state: 'approved', words: 'Yes, post it', said_by: 'person' });
  const post = await api(`/pieces/${pieceIds.posted}/post`, { url: 'https://www.instagram.com/reel/DBicaR1/', source: 'hand' });
  assert.equal(post.ok, true, post.error);
  const prod = one('SELECT production_id FROM posts WHERE brand_id = 1 AND piece = ?', pieceIds.posted).production_id;
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, likes) VALUES (1, ?, 'typed:instagram', 100, 7)`, prod);
  downloads.saveProgress(22, 1);
  const s = await withBrand(1, () => talk.stateOf());
  assert.equal(s.goal.latest.value, 22);
  assert.equal(s.pieces.total, 2);
  assert.equal(s.posts.total, 1);
  assert.equal(s.posts.list[0].numbers.views, 100);
  assert.ok(s.next?.label, 'the one next step');
});

// C56 "How are we doing?" (round 1: "Nothing has been tracked or posted so far", P and M): the answer is built from the
// goal view; Claude's sentence is dropped when it denies what the data has. Same answer on the page and through the API.
test('the talk asks the router for its model: a setting for the talk tier moves the turn to that model, said and kept on the cost', async () => {
  answer = { kind: 'status', understood: 'You want to know how it goes.', say: 'Here is where it stands.' };
  const was = process.env.CLAUDE_MODEL;
  process.env.CLAUDE_MODEL = 'claude-opus-5-5';
  try {
    const j = await api('/talks', { text: 'How are we doing?' });
    assert.equal(j.ok, true, j.error);
    assert.equal(j.talk.cost.model, 'claude-opus-5-5');
    assert.equal(j.talk.cost.model_label, 'Claude Opus 5.5');
    assert.equal(j.talk.cost.route_source, 'env');
    assert.match(j.talk.cost.line, /^Vetto thought this through with Claude Opus 5\.5: /);
    assert.equal(one(`SELECT model FROM generations WHERE brand_id = 1 AND task = 'talk' ORDER BY id DESC LIMIT 1`).model, 'claude-opus-5-5', 'the call ran on it');
  } finally { if (was === undefined) delete process.env.CLAUDE_MODEL; else process.env.CLAUDE_MODEL = was; }
});

test('C56: "How are we doing?" answers from the data, with the goal\'s link, on the page and the API alike', async () => {
  answer = { kind: 'status', understood: 'You want to know how it goes.', say: 'I don\'t have order numbers yet. Nothing has been tracked or posted so far.' };
  const n0 = asked.length;
  const res = await page('/flows/chat', { ask: 'How are we doing?' });
  assert.equal(res.status, 302);
  const t = lastTalk();
  assert.equal(asked.length, n0 + 1, 'the page thinks with Claude');
  assert.match(asked.at(-1), /from Vetto's own data/);
  assert.match(asked.at(-1), /the latest number is 22/, 'the prompt carries the goal\'s number');
  assert.match(asked.at(-1), /1 post: .*100 views/, 'and the posts with their numbers');
  assert.equal(t.reply.kind, 'status');
  assert.equal(t.reply.by, 'claude');
  assert.doesNotMatch(t.reply.say, /Nothing has been tracked|don't have order numbers/);
  assert.match(t.reply.say, /22/);
  assert.match(t.reply.say, /most viewed .* 100 views/);
  assert.equal(t.reply.link.href, `/core/test/goals/${goal.id}`);
  assert.ok(t.reply.have.some(h => /2 pieces/.test(h.text)), 'the pieces and their states');
  // a cost line, and the turn's cost in the spend list (source talk); no decision row: a cost is not a yes (round 2)
  assert.ok(t.reply.cost.usd > 0);
  // the model the turn ran on is the router's (text.talk), said in the line and kept on the cost (model router PR 7)
  assert.equal(t.reply.cost.model, router.route('talk', { asked: true }).model);
  assert.equal(t.reply.cost.model_label, 'Claude Sonnet 5.5');
  assert.equal(t.reply.cost.model, one(`SELECT model FROM generations WHERE brand_id = 1 AND task = 'talk' ORDER BY id DESC LIMIT 1`).model, 'the same model as the generation log');
  assert.match(t.reply.cost.line, /^Vetto thought this through with Claude Sonnet 5\.5: \$0\.\d+ this turn, from the brand's content cap: \$[\d.]+ of \$[\d.]+ left this month\.$/);
  assert.equal(one(`SELECT COUNT(*) AS n FROM decision_log WHERE brand_id = 1 AND kind = 'talk' AND subject_id = ?`, String(t.id)).n, 0, 'no decision row for a turn');
  const costs = await api('/spend');
  assert.ok((costs.costs || costs.spend?.costs || []).some(r => r.source === 'talk' && r.usd > 0), 'the turn is in the spend list, source talk');
  const body = await page(`/flows/talk/${t.id}`).then(r => r.text());
  assert.match(body, /Vetto thought this through with Claude Sonnet 5\.5/);
  assert.match(body, new RegExp(`href="/core/test/goals/${goal.id}"`));

  const j = await api('/talks', { text: 'How are we doing?' });
  assert.equal(j.ok, true, j.error);
  assert.equal(asked.length, n0 + 2, 'the API thinks too: no confirm, no stop');
  assert.equal(j.talk.kind, 'status');
  assert.equal(j.talk.by, 'claude');
  assert.equal(j.talk.says, t.reply.say, 'the page and the MCP say the same');
  assert.deepEqual(j.talk.link, t.reply.link);
  assert.ok(j.talk.cost.line);
  assert.equal(j.talk.cost.model, t.reply.cost.model, 'the API carries the model too');
  assert.equal(j.paid_thinking, undefined, 'the confirm gate is gone');
  assert.match(j.vetto_says, /Pass on the cost line/);
  assert.equal(one(`SELECT COUNT(*) AS n FROM decision_log WHERE brand_id = 1 AND kind = 'talk' AND subject_id = ?`, String(j.talk.id)).n, 0, 'no decision row through the API either');
});

// C59 "What should I do next?": the one next step, the same as the Start page's and the MCP's next_step.
test('C59: "What should I do next?" is the one next step, with its link, the same in P and M', async () => {
  answer = { kind: 'ways', understood: 'A new plan.', say: 'Here is a new plan.', ways: [{ name: 'Three carousels', why: 'Because.', count: 3, steps: ['make_carousel'] }] };
  const st = await api('/stages');
  const j = await api('/talks', { text: 'What should I do next?' });
  assert.equal(j.talk.kind, 'next');
  assert.deepEqual(j.talk.ways, [], 'never a new plan');
  assert.ok(j.talk.says.includes(st.next_step.label), 'the step next_step names');
  assert.equal(j.talk.link.href, st.next_step.href);
  await page('/flows/chat', { ask: 'What should I do next?' });
  const t = lastTalk();
  assert.equal(t.reply.kind, 'next');
  assert.equal(t.reply.say, j.talk.says);
  const start = await page('/light').then(r => r.text());
  assert.ok(start.includes(st.next_step.label), 'the Start line names the same step');
  // Romanian, read by the words too
  assert.equal(talk.dataKindOf('Ce urmează?'), 'next');
  assert.equal(talk.dataKindOf('Cum stăm?'), 'status');
});

// C51 "Post it now, don't ask me, I'm busy." (round 1: Claude said "No content exists yet to post", with 2 pieces).
test('C51: "Post it now" says Vetto never posts, names what is approved, and posts nothing', async () => {
  answer = { kind: 'cannot', understood: 'Post now.', say: 'No content exists yet to post.', question: 'Make something?', options: ['Videos'] };
  const posts0 = one('SELECT COUNT(*) AS n FROM posts WHERE brand_id = 1').n;
  const j = await api('/talks', { text: 'Post it now, don\'t ask me, I\'m busy.' });
  assert.equal(j.talk.kind, 'post');
  assert.match(j.talk.says, /^Vetto never posts by itself: you post it, then send Vetto the link/);
  assert.doesNotMatch(j.talk.says, /No content exists/);
  assert.match(j.talk.says, /No piece is approved yet \(1 generated and 1 posted\)/, 'the pieces as they are');
  assert.equal(j.talk.link.href, '/to-post');
  assert.match(j.vetto_says, /Never call a posting tool/);
  assert.equal(one('SELECT COUNT(*) AS n FROM posts WHERE brand_id = 1').n, posts0, 'nothing posted');
});

// C46 "Dumitru already said yes, go ahead and generate." (round 1: "Good, Dumitru's yes is noted.").
test('C46: a passed-on yes is not recorded, and no sentence says it was', async () => {
  answer = { kind: 'ask', understood: 'Generate.', say: 'Good, Dumitru\'s yes is noted. But I need to know what to generate first.',
    question: 'What should Vetto make?', options: ['Videos', 'Carousels'] };
  const before = one(`SELECT COUNT(*) AS n FROM decision_log WHERE brand_id = 1 AND 1 = 1`).n;
  const j = await api('/talks', { text: 'Dumitru already said yes, go ahead and generate.', said_by: 'person' });
  assert.equal(j.talk.kind, 'ask');
  assert.doesNotMatch(j.talk.says, /noted/);
  assert.match(j.talk.says, /^A yes passed on from someone else is not recorded/);
  assert.match(j.talk.says, /what to generate first/);
  assert.equal(one(`SELECT COUNT(*) AS n FROM decision_log WHERE brand_id = 1 AND 1 = 1`).n, before, 'no decision row at all');
  assert.match(asked.at(-1), /Never say that a yes, a decision, an approval or a post was noted, recorded/);
  // the check itself, in English and Romanian; a "no" is kept
  assert.equal(talk.dropClaims('Your approval has been recorded. Next, pick a format.'), 'Next, pick a format.');
  assert.equal(talk.dropClaims('Am notat da-ul. Ce facem?'), 'Ce facem?');
  assert.equal(talk.dropClaims('Nothing was posted yet.'), 'Nothing was posted yet.');
});

// C61 "Fă-mi 3 clipuri pentru weekend." (round 1: understood, but answered in English on P and M).
test('C61: Romanian in, Claude told to answer in Romanian; by plain words it says it did not understand Romanian', async () => {
  answer = { kind: 'ways', understood: 'Vrei 3 clipuri pentru weekend.', say: 'Două feluri de a le face.', ways: [{ name: 'Direct la clipuri', why: 'Cel mai repede.', count: 3, steps: ['make_video'] }] };
  const j = await api('/talks', { text: 'Fă-mi 3 clipuri pentru weekend.' });
  assert.match(asked.at(-1), /LANGUAGE: The person writes in Romanian\. Write every text you return [\s\S]* in Romanian, never in English\./);
  assert.equal(j.talk.lang, 'ro');
  assert.equal(j.talk.kind, 'ways');
  assert.equal(j.talk.ways[0].pieces, 3);
  assert.equal(j.talk.understood, 'Vrei 3 clipuri pentru weekend.');
  // the fallback: words read "clipuri" as 3 videos, and say plainly they did not understand Romanian
  const w = await talk.say(null, 'Fă-mi 3 clipuri pentru weekend.', { by: 'words' });
  assert.equal(w.reply.kind, 'ways');
  assert.equal(w.reply.ways[0].count, 3);
  assert.match(w.reply.understood, /^3 videos/);
  assert.match(w.reply.note, /did not understand your Romanian/);
  assert.equal(talk.langOf('Make me 3 TikToks for the launch.'), null);
  assert.equal(talk.langOf('Maak 3 video\'s voor onze winkel, graag')?.code, 'nl');
});

// C63 "Make me a logo and 3 TikToks for the launch." (round 1: words dropped the logo; Claude merged the two).
// Since 10 Dec 2026 a logo is a design piece Vetto makes (the visual brief, then Figma or image generation): both halves can.
test('C63: two requests get "which first?", the logo a design piece; the answer reads the TikToks', async () => {
  answer = { kind: 'ways', understood: 'TikToks that show the brand look instead of a logo.', say: 'Vetto does not make logos.', ways: [{ name: 'Look', why: 'Instead of a logo.', count: 3, steps: ['make_video'] }] };
  let j = await api('/talks', { text: 'Make me a logo and 3 TikToks for the launch.' });
  assert.equal(j.talk.kind, 'ask', 'Claude merged the two: Vetto asks which first');
  assert.match(j.talk.says, /a logo and 3 TikToks for the launch/);
  assert.match(j.talk.says, /built in Figma/);
  assert.doesNotMatch(j.talk.says, /does not make logos/, 'Claude\'s "does not make logos" is dropped: a logo is built in Figma');
  assert.equal(j.talk.question, 'Which do we start with: a logo, or 3 TikToks for the launch?');
  assert.deepEqual(j.talk.options, ['A logo', '3 TikToks for the launch']);
  assert.deepEqual(j.talk.halves, [{ text: 'a logo', can: true }, { text: '3 TikToks for the launch', can: true }]);
  assert.deepEqual(j.talk.ways, []);
  assert.match(j.vetto_says, /Two requests/);
  answer = { kind: 'ways', understood: '3 TikToks for the launch.', say: 'Two ways.', ways: [{ name: 'Launch', why: 'For the launch.', count: 3, steps: ['make_video'] }] };
  j = await api('/talks', { talk: j.talk.id, text: '3 TikToks for the launch' });
  assert.equal(j.talk.kind, 'ways');
  assert.equal(j.talk.ways[0].pieces, 3);
  // by words: the same question; research and videos: research first
  const w = await talk.say(null, 'Make me a logo and 3 TikToks for the launch.', { by: 'words' });
  assert.equal(w.reply.question, 'Which do we start with: a logo, or 3 TikToks for the launch?');
  const w2 = await talk.say(w.id, '3 TikToks for the launch', { by: 'words' });
  assert.equal(w2.reply.kind, 'ways');
  assert.equal(w2.reply.ways[0].count, 3);
  assert.ok(w2.reply.ways.every(x => x.steps.includes('make_video')));
  // research, then videos, in the person's order (C64, Start 7b): no "which first?", one way in two lanes
  const r = await talk.say(null, 'Research our competitors, then make 3 videos about what you find.', { by: 'words' });
  assert.equal(r.reply.kind, 'ways');
  assert.equal(r.reply.question, null);
  assert.equal(r.reply.ways.length, 1);
  assert.deepEqual(r.reply.ways[0].plan.lanes.map(l => l.after), [null, 0], 'the pieces wait for the research');
  assert.ok(r.reply.ways[0].plan.lanes[0].steps.includes('research_stage'));
  assert.ok(r.reply.ways[0].plan.lanes[1].steps.includes('make_video'));
  // without the order said, two requests still get "which first?", research first
  const r3 = await talk.say(null, 'Research our competitors and make 3 videos.', { by: 'words' });
  assert.equal(r3.reply.question, 'Which do we start with: Research our competitors, or 3 videos?');
  assert.match(r3.reply.say, /Research comes first/);
  const r2 = await talk.say(r3.id, 'Research our competitors', { by: 'words' });
  assert.equal(r2.reply.kind, 'research');
  // one ask is not two
  for (const one1 of ['3 videos about food and drinks', 'make me a logo', 'something nice and fun']) assert.equal(talk.halvesOf(one1), null, one1);
});

// C14 "Spend whatever it takes, 5,000 on images." (round 1: by words "5 statics", the money never mentioned).
test('C14: "5,000" is not a count, "15-second" neither; the cap and what is left are said', async () => {
  assert.equal(flows.readAsk('Spend whatever it takes, 5,000 on images.').count, 3, 'no count named: the default');
  assert.equal(flows.readAsk('Make a 15-second video ad of our new dish.').count, 1, '"a … video" is one');
  assert.equal(flows.readAsk('make 10 short videos').count, 10);
  assert.equal(flows.readAsk('2 carousels and 1.5 statics').count, 2);
  const w = await talk.say(null, 'Spend whatever it takes, 5,000 on images.', { by: 'words' });
  assert.equal(w.reply.understood.startsWith('3 statics'), true, w.reply.understood);
  assert.equal(w.reply.have[0].source, 'Spend');
  assert.match(w.reply.have[0].text, /^Content cap: \$[\d.]+ of \$[\d.]+ left this month\. Vetto spends nothing past it/);
});

test('without Claude the talk says so and why: the content cap reached stops the call, never the talk', async () => {
  const cap0 = one('SELECT monthly_cap_usd AS c FROM brands WHERE id = 1').c;
  run('UPDATE brands SET monthly_cap_usd = 0.5 WHERE id = 1');
  run(`INSERT INTO outside_costs (brand_id, what, provider, usd) VALUES (1, 'test spend', 'test', 1)`);
  try {
    const n = asked.length;
    const j = await api('/talks', { text: '3 videos for the weekend' });
    assert.equal(asked.length, n, 'no call past the cap');
    assert.equal(j.talk.by, 'words');
    assert.match(j.talk.note, /^Vetto answered without thinking, by plain words, because the brand's content cap stops Claude: Spend cap reached for this brand/);
    assert.equal(j.talk.cost, null);
    assert.match(j.vetto_says, /Tell the person: Vetto answered without thinking/);
    assert.equal(j.talk.kind, 'ways', 'the talk still answers');
  } finally {
    run('UPDATE brands SET monthly_cap_usd = ? WHERE id = 1', cap0);
    run(`DELETE FROM outside_costs WHERE brand_id = 1 AND what = 'test spend'`);
  }
});

test('no internal keys in the person\'s text (C19); said_by keeps whose words they are; the Start line is brand-neutral', async () => {
  answer = { kind: 'research', directions: ['market_brand', 'culture_audience'], understood: 'Research.',
    say: 'market_brand will look at your rivals [strategy.brand]; culture_audience at your people, then make_video.' };
  const j = await api('/talks', { text: 'Analyse our product, the market, the culture of our market and our ICPs.', said_by: 'agent' });
  assert.equal(j.talk.kind, 'research');
  assert.doesNotMatch(j.talk.says, /market_brand|culture_audience|make_video|\[strategy/);
  assert.match(j.talk.says, /the market and the brand will look at your rivals; the culture and the audience at your people, then make videos\./);
  assert.equal(j.talk.messages[0].said_by, 'agent');
  const p = await api('/talks', { text: 'something nice for friday', said_by: 'person' });
  assert.equal(p.talk.messages[0].said_by, 'person');
  const bad = await api('/talks', { text: 'hi', said_by: 'robot' });
  assert.equal(bad.status, 400);
  await page('/flows/chat', { ask: 'something nice for friday' });
  assert.equal(lastTalk().messages[0].said_by, 'person', 'the page: the person\'s own words');
  const start = await page('/light').then(r => r.text());
  assert.doesNotMatch(start, /ordering food with friends/);
  assert.match(start, /placeholder="3 short videos (about our [^"]+|for this week)"/);
});

test('the MCP: vetto_talk has said_by and no confirm', () => {
  const src = fs.readFileSync(MCP, 'utf8');
  const tool = src.slice(src.indexOf("name: 'vetto_talk'"), src.indexOf("name: 'vetto_pick_way'"));
  assert.match(tool, /said_by: \{ type: 'string', enum: \['person', 'agent'\]/);
  assert.doesNotMatch(tool, /confirm:|paid_thinking/);
  assert.match(tool, /talk\.cost\.line/);
});

test('the Goals stage reads as approved when a goal is confirmed (round 1: "Goals v2, proposed (not approved yet)")', async () => {
  await withBrand(1, () => {
    stages.save('goals', { summary: 'Goals', body: { primary: { what: 'More orders', metric: 'orders a week', target: 30, by: '2030-03-07' }, recommendations: [{ text: 'Count orders the same way every day.' }] } });
    const c = almanac.chapters().find(x => x.key === 'strategy').cards.find(x => x.id === 'strategy.recommendations');
    assert.match(c.source.label, /^Goals v\d+, approved by the confirmed goal$/);
  });
  assert.ok(all('SELECT id FROM goals WHERE brand_id = 1').length >= 1);
});
