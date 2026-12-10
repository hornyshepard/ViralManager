// The talk after round 2 of the phase-6 test set (9 Dec 2026, .claude/board/TEST-RUN-PHASE6-R2-2026-12-09.md section 3):
// - C63: English words on a brand whose market speaks Portuguese are answered in English: the prompt says so outright;
// - C28: a fourth Claude turn that asks again keeps what it learned and states an assumption instead of asking;
// - C59: "what next?" says the data's next step (next_step), never Claude's sentence;
// - the talk page's crumb names Start; a Claude turn writes no decision row (its cost stays in the spend list);
// - C14, C34: a date Claude writes in "have" must be in the data; one question a turn; never ask for a named account.
// Claude is simulated and nothing outside this machine is called: nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-r2-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', REPLICATE_API_KEY: '', CLAUDE_RETRY_MS: '5' });

const realFetch = globalThis.fetch;
const asked = [];
const outside = [];
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('api.anthropic.com')) {
    asked.push(JSON.parse(opts.body).messages[0].content);
    const text = typeof answer === 'function' ? JSON.stringify(answer()) : typeof answer === 'string' ? answer : JSON.stringify(answer);
    return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 300 } }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u)) { outside.push(u); throw new Error(`no outside call in this test: ${u}`); }
  return realFetch(url, opts);
};

const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');
const talk = await import('../lib/talk.js');
const { brandNext } = await import('../lib/next.js');
const { getBrandContext, saveKitGroup } = await import('../lib/brand-kit-store.js');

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

test('C63: English words on a brand with a Portuguese market: the prompt says English outright; other languages as before', async () => {
  // the brand's market is Lisbon, its posts in Portuguese (Café Bica in round 2)
  const { timezone, ...was } = getBrandContext(1).market; // timezone is read from the place, not saved
  saveKitGroup(1, 'market', { ...was, country: 'PT', country_name: 'Portugal', place: 'Lisbon', currency: 'EUR', locale: 'pt-PT', language: 'pt' });
  assert.equal(getBrandContext(1).market.language, 'pt');
  answer = { kind: 'ask', understood: 'You want posts for the café.', say: 'Sure.', question: 'What should Vetto make?', options: ['Videos', 'Carousels'] };
  const j = await api('/talks', { text: 'Make something nice for the café this week', said_by: 'person' });
  assert.equal(j.status, 200);
  const p = asked.at(-1);
  assert.match(p, /LANGUAGE: The person writes in English\. Write every text you return \(understood, have,\nmissing, say, question, options, halves, the ways' names and whys\) in English, never in the language of the brand's market or country\./);
  assert.doesNotMatch(p, /the language of the person's last message/);
  // a language the words show is kept as it was
  await api('/talks', { text: 'Fă-mi trei clipuri pentru cafeneaua noastră, te rog frumos', said_by: 'person' });
  assert.match(asked.at(-1), /The person writes in Romanian\. Write every text you return \(understood, have, missing, say, question, options,\nhalves, the ways' names and whys\) in Romanian/);
  saveKitGroup(1, 'market', was);
});

test('C28: the fourth turn keeps what Claude learned and states its question as an assumption, with no second call', async () => {
  let t = null;
  for (const [i, words] of ['Something for Friday', 'For the café space', 'Carousels'].entries()) {
    answer = { kind: 'ask', understood: `Step ${i + 1}.`, say: 'One more thing.', question: `Question ${i + 1}?`, options: ['A', 'B'] };
    t = await talk.say(t?.id || null, words, { userId: 1 });
  }
  assert.equal(t.messages.filter(m => m.who === 'vetto' && m.kind === 'ask').length, talk.QUESTIONS_MAX);
  answer = { kind: 'ask', understood: 'You want carousels for Friday, about the café space.',
    have: [{ text: 'The café space is the brand\'s own room for events.', card: null }], say: 'Nearly there.',
    question: 'How many carousels?', options: ['2 carousels', '3 carousels'] };
  const calls = asked.length;
  t = await talk.say(t.id, 'For people who work from cafés', { userId: 1 });
  assert.equal(asked.length, calls + 1, 'one paid turn, not replaced and not repeated');
  const r = t.reply;
  assert.equal(r.kind, 'ways', 'it recommends');
  assert.equal(r.by, 'claude');
  assert.equal(r.understood, 'You want carousels for Friday, about the café space.', 'Claude\'s understood line is kept (not "1 carousel.")');
  assert.ok(r.have.some(h => /café space/.test(h.text)), 'and what it knows');
  assert.match(r.say, /After 3 questions I stop asking: for “How many carousels” I assumed “2 carousels”\. Say so if that is wrong, or pick a way\./);
  assert.equal(r.question, null);
  assert.ok(r.ways.length >= 1);
  assert.equal(r.ways[0].count, 2, 'the ways follow the assumption');
  // carousels are a design piece (10 Dec 2026): Figma first, image generation (make_carousel) next to it, the brief in both
  assert.ok(r.ways.every(w => w.steps.includes('pick_brief') && !w.steps.includes('make_video')));
  assert.ok(r.ways.some(w => w.steps.includes('make_carousel')));
  assert.ok(r.cost, 'the turn is paid for once, and said');
});

test('C28: the ways Claude drafted on that turn are the ones kept', async () => {
  let t = null;
  for (const words of ['Something', 'For Friday', 'Videos']) {
    answer = { kind: 'ask', understood: 'Not yet.', say: 'One more.', question: 'Which?', options: ['A', 'B'] };
    t = await talk.say(t?.id || null, words, { userId: 1 });
  }
  answer = { kind: 'ask', understood: 'You want videos for Friday.', say: '', question: 'Which account?', options: ['TikTok', 'Instagram'],
    ways: [{ key: 'fri', name: 'Friday videos', why: 'For Friday.', count: 2, steps: ['start_chat', 'make_video', 'pick_approve', 'post_queue'] }] };
  t = await talk.say(t.id, 'Fun ones', { userId: 1 });
  assert.equal(t.reply.kind, 'ways');
  assert.deepEqual(t.reply.ways.map(w => w.key), ['fri']);
  assert.match(t.reply.say, /^After 3 questions I stop asking: for “Which account” I assumed “TikTok”/);
});

test('C59: "what next?" says the data\'s next step, never Claude\'s sentence', async () => {
  answer = { kind: 'next', understood: 'Next.', say: 'Research hasn\'t started yet. Start with saving a few trends, then the goals.' };
  const j = await api('/talks', { text: 'What should I do next?', said_by: 'person' });
  const n = await brandNext();
  assert.equal(j.talk.kind, 'next');
  assert.equal(j.talk.says, `Next: ${n.label}.${n.why ? ` ${n.why}` : ''}`);
  assert.doesNotMatch(j.talk.says, /saving a few trends/);
  const s = await api('/stages');
  assert.equal(s.next_step.label, n.label, 'the same next as the API\'s next_step');
});

test('the talk page\'s crumb names Start; a Claude turn writes no decision row, its cost stays in the spend list', async () => {
  answer = { kind: 'ask', understood: 'Something.', say: 'Sure.', question: 'What should Vetto make?', options: ['Videos', 'Carousels'] };
  const before = one('SELECT COUNT(*) AS n FROM decision_log WHERE brand_id = 1').n;
  const t = await talk.say(null, 'Something for the weekend', { userId: 1 });
  assert.ok(t.reply.cost?.usd > 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM decision_log WHERE brand_id = 1').n, before, 'no decision row for a turn');
  const spend = await api('/spend');
  assert.ok((spend.costs || []).some(r => r.source === 'talk'), 'vetto_spend still shows the talk rows');
  const html = await (await realFetch(`${base}/flows/talk/${t.id}`, { headers: { cookie } })).text();
  const crumb = html.match(/<nav class="r16-crumbs"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.match(crumb, /<a href="\/light">Start<\/a>/);
  assert.doesNotMatch(crumb, /Settings/);
  assert.match(crumb, /Talk it through/);
});

test('C14, C34: a date in "have" that the data does not hold is dropped; one question a turn; the named accounts are in the prompt', async () => {
  run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (1, 'answers', ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value`,
    JSON.stringify({ have: { pick: ['social'], accounts: 'instagram.com/cafebica' } }));
  answer = { kind: 'ask', understood: 'Posts.', have: [{ text: 'The goal ends on 2026-03-07.', card: null }, { text: 'The brand posts reels.', card: null }],
    say: 'Nice idea. Which day works? I can also do Saturday.', question: 'How many posts?', options: ['2', '3'] };
  const t = await talk.say(null, 'Some posts for the café', { userId: 1 });
  assert.ok(!t.reply.have.some(h => /2026-03-07/.test(h.text)), 'the invented date is gone');
  assert.ok(t.reply.have.some(h => /posts reels/.test(h.text)), 'a line with no date stays');
  assert.equal(t.reply.say, 'Nice idea. I can also do Saturday.', 'the second question is gone from say');
  assert.equal(t.reply.question, 'How many posts?');
  const p = asked.at(-1);
  assert.match(p, /The brand's own accounts: said at onboarding: instagram\.com\/cafebica \(never ask which account or platform: use these\)/);
  assert.match(p, /ONE question per turn, in "question" only/);
  assert.match(p, /Never write a date or a number in "have" that the state or the cards above do not hold/);
});
