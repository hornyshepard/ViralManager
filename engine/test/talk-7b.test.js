// Start 7b (research/start-chat/PLAN.md 3.3 and §6 row 7b, 10 Dec 2026): Claude proposes typed steps and parts, the
// way takes the shape of the ask (design, video, research), and the words-way learns the reading steps.
// - Claude's steps may be objects ({ kind, params }): each is checked (a file that is not in the talk is left out),
//   and the plan is drawn from the typed steps the person saw.
// - C64 "Research our competitors, then make 3 videos about what you find.": one way in two lanes, the pieces waiting
//   for the research stage's approval, from the platform and the MCP's API alike; never "which first?".
// - C63 with a half Vetto does not make: "parts" says it in the same reply, the other half is a way, nothing dropped.
// - C36 "Make a static ad for our brand." with the brand's site sent: read the site, propose the look, then the design
//   steps; never a video step. By words too.
// Claude is a stub here: nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-7b-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

const realFetch = globalThis.fetch;
const asked = [];
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  asked.push(JSON.parse(opts.body).messages[0].content);
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 300 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');
const talk = await import('../lib/talk.js');
const flows = await import('../lib/flows.js');

let server, base, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, body) => {
  const r = await realFetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const kindsOf = f => flows.ordered(f).map(n => n.kind);
// The brand's own site, already read (a site attachment, as the links step keeps one).
function talkWithSite() {
  const t = talk.open(1);
  run(`INSERT INTO attachments (brand_id, talk_id, n, kind, name, url, status, read, created_by) VALUES (1, ?, 1, 'site', 'cafebica.pt', 'https://cafebica.pt/', 'read', ?, 1)`,
    t.id, JSON.stringify({ shows: 'Warm photos, cream and brown, a hand-written logo', source: 'A1, https://cafebica.pt/' }));
  return t;
}

test('Claude\'s typed steps fit the ask and are checked: a file not in the talk is left out; the plan is drawn from what was shown', async () => {
  const t = talkWithSite();
  answer = { kind: 'ways', understood: 'You want one static ad in your look.', say: 'One way fits.', ways: [{ key: 'look', name: 'In your look', why: 'Reads your site (A1) first.', count: 1,
    steps: ['start_chat', { kind: 'read_site', params: { url: 'https://cafebica.pt/' } }, { kind: 'read_doc', params: { attachment: 'A9' } }, 'look_propose', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue'] }] };
  const j = await api('/talks', { talk: t.id, text: 'Make a static ad for our brand.' });
  assert.equal(j.ok, true, j.error);
  assert.equal(j.talk.kind, 'ways');
  assert.match(asked.at(-1), /read_site \{"url": "https:\/\/…"\}: Read the site/, 'the prompt lists the typed steps with their params');
  assert.match(asked.at(-1), /Shape the steps to THIS ask, never a template/);
  const w = talk.get(j.talk.id).reply.ways[0];
  assert.deepEqual(w.steps, ['start_chat', 'read_site', 'look_propose', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue'], 'A9 is not in the talk: left out');
  assert.ok(!w.steps.some(s => ['make_video', 'plan_script'].includes(s)), 'a design ask: no video step');
  assert.deepEqual(w.plan.steps.find(s => s.kind === 'read_site'), { kind: 'read_site', params: { url: 'https://cafebica.pt/' } });

  const p = await api(`/talks/${j.talk.id}/pick`, { way: 'look', words: 'that one', said_by: 'person' });
  assert.equal(p.ok, true, p.error);
  const f = flows.get(p.flow?.id || talk.get(j.talk.id).flow_id);
  assert.deepEqual(kindsOf(f), ['start_chat', 'read_site', 'look_propose', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue']);
  assert.equal(f.nodes.filter(n => n.kind === 'read_site').length, 1, 'the site is read once: the talk\'s file is not added again');
});

test('C36 by words: a static ad with the brand\'s site sent reads the site and proposes the look before the design steps', async () => {
  const t = talkWithSite();
  const r = await talk.say(t.id, 'Make a static ad for our brand, by image generation.', { by: 'words' });
  assert.equal(r.reply.kind, 'ways', r.reply.say);
  for (const w of r.reply.ways) {
    assert.deepEqual(w.steps.slice(0, 3), ['start_chat', 'read_site', 'look_propose'], w.name);
    assert.ok(!w.steps.includes('make_video'));
  }
  // a Figma link in the words: read the Figma file, then the look
  const t2 = talk.open(1);
  const r2 = await talk.say(t2.id, 'A carousel from this file https://www.figma.com/design/abc123/Bica by image generation', { by: 'words' });
  assert.equal(r2.reply.kind, 'ways', r2.reply.say);
  assert.deepEqual(r2.reply.ways[0].plan.steps.slice(1, 3), [{ kind: 'read_figma', params: { url: 'https://www.figma.com/design/abc123/Bica' } }, { kind: 'look_propose' }]);
  // a plain video ask reads nothing it was not sent
  const r3 = await talk.say(null, '3 videos about our pastries', { by: 'words' });
  assert.ok(r3.reply.ways.every(w => !w.steps.some(s => flows.kindOf(s).group === 'read' || s === 'look_propose')));
});

test('C64 from the API (the MCP): research, then videos, is one way in two lanes; the videos wait for the research stage\'s approval', async () => {
  // Claude drew a plain video way: Vetto keeps the person's order instead, in lanes (free, the turn is not paid again)
  answer = { kind: 'ways', understood: 'You want 3 videos.', say: 'Two ways.', ways: [{ key: 'v', name: 'Videos', why: 'Fast.', count: 3, steps: ['start_chat', 'make_video'] }] };
  const n0 = asked.length;
  let j = await api('/talks', { text: 'Research our competitors, then make 3 videos about what you find.' });
  assert.equal(asked.length, n0 + 1, 'one Claude turn');
  assert.equal(j.talk.kind, 'ways');
  assert.equal(j.talk.question, null, 'never "which first?" when the order is said');
  assert.equal(j.talk.ways.length, 1);
  assert.equal(j.talk.ways[0].lanes.length, 2, 'the MCP sees the lanes');
  assert.ok(j.talk.ways[0].lanes[0].includes('The research stage'));
  assert.ok(j.talk.ways[0].lanes[1].includes('Make videos'));

  // Claude's own lanes are kept when it drew them
  answer = { kind: 'ways', understood: 'Research, then videos.', say: 'Research first.', ways: [{ key: 'rv', name: 'Research, then three videos', why: 'In your order.', count: 3,
    lanes: [{ steps: ['start_chat', 'research_stage'] }, { after: 0, steps: ['plan_ideas', 'pick_idea', 'make_video', 'pick_approve', 'post_queue'] }] }] };
  j = await api('/talks', { text: 'Research our competitors, then make 3 videos about what you find.' });
  assert.equal(j.talk.ways[0].key, 'rv');
  assert.equal(j.talk.ways[0].name, 'Research, then three videos');

  const p = await api(`/talks/${j.talk.id}/pick`, { way: 'rv', words: 'yes, that', said_by: 'person' });
  assert.equal(p.ok, true, p.error);
  const id = talk.get(j.talk.id).flow_id;
  let f = flows.get(id);
  const research = f.nodes.find(n => n.kind === 'research_stage'), video = f.nodes.find(n => n.kind === 'make_video');
  assert.notEqual(research.x, video.x, 'two lanes, two columns');
  assert.ok(f.edges.some(e => e.from === research.id), 'the videos\' lane waits for the research');

  flows.advance(id, { userId: 1 });
  f = flows.get(id);
  assert.equal(f.nodes.find(n => n.kind === 'research_stage').state, 'waiting');
  assert.equal(f.nodes.find(n => n.kind === 'plan_ideas').state, 'idle', 'nothing of the videos runs before the research is approved');
  assert.throws(() => flows.answer(id, research.id, { pick: 0 }, { userId: 1 }), /once the research stage is approved/);
  run(`INSERT INTO brand_stages (brand_id, stage, version, status, author) VALUES (1, 'research', 1, 'approved', 'vetto')`);
  flows.advance(id, { userId: 1 });
  f = flows.get(id);
  assert.equal(f.nodes.find(n => n.kind === 'research_stage').state, 'done');
  assert.equal(f.nodes.find(n => n.kind === 'pick_idea').state, 'waiting', 'then the videos\' lane goes on');
});

test('C63 with a half Vetto does not make: "parts" says it in the same reply and the other half is a way; by words still "which first?"', async () => {
  answer = { kind: 'ways', understood: 'You want 3 TikToks for the launch.', say: 'Here is a way for the TikToks.', parts: [{ kind: 'cannot', about: 'an app' }],
    ways: [{ key: 'tt', name: 'Launch TikToks', why: 'For the launch.', count: 3, steps: ['start_chat', 'plan_ideas', 'pick_idea', 'plan_script', 'make_video', 'pick_approve', 'post_queue'] }] };
  const j = await api('/talks', { text: 'Make me an app and 3 TikToks for the launch.' });
  assert.equal(j.talk.kind, 'ways');
  assert.deepEqual(j.talk.parts, [{ kind: 'cannot', about: 'an app' }]);
  assert.match(j.talk.says, /^Vetto does not make an app yet\./);
  assert.equal(j.talk.ways[0].pieces, 3);
  // Claude merged the two without saying the app: Vetto asks which first, as before
  answer = { kind: 'ways', understood: '3 TikToks.', say: 'Two ways.', ways: [{ key: 'tt', name: 'TikToks', why: '.', count: 3, steps: ['start_chat', 'make_video'] }] };
  const j2 = await api('/talks', { text: 'Make me an app and 3 TikToks for the launch.' });
  assert.equal(j2.talk.kind, 'ask');
  const w = await talk.say(null, 'Make me an app and 3 TikToks for the launch.', { by: 'words' });
  assert.equal(w.reply.kind, 'ask');
});

test('the words-way reads what was sent: a picture in the talk starts the way with "Look at the pictures"', async () => {
  const t = talk.open(1);
  run(`INSERT INTO attachments (brand_id, talk_id, n, kind, name, mime, bytes, r2_name, status, created_by) VALUES (1, ?, 1, 'image', 'dish.png', 'image/png', 10, 'x.png', 'held', 1)`, t.id);
  const r = await talk.say(t.id, '3 videos with this dish', { by: 'words' });
  assert.equal(r.reply.kind, 'ways');
  for (const w of r.reply.ways) assert.deepEqual(w.plan.steps[1], { kind: 'read_image', params: { attachment: 'A1' } }, w.name);
  const { flow } = talk.pick(t.id, r.reply.ways[0].key, { userId: 1, words: 'the first' });
  assert.equal(flow.nodes.filter(n => n.kind === 'read_image').length, 1);
});
