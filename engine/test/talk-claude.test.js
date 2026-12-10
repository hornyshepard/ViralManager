// The talk with Claude (lib/talk.js think): the prompt carries what Vetto knows and the rules, Claude's answer is
// checked (catalog steps only, a yes before posting, at most 2 ways, card ids kept), and a bad or failed answer falls
// back to plain words and says so. Claude is simulated (fetch stubbed): nothing here is paid.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-claude-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

const requests = [];
let answer = {}, down = false;
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  if (down) throw new Error('connect ECONNREFUSED 10.0.0.1:443 (raw)');
  const text = typeof answer === 'string' ? answer : JSON.stringify(answer);
  return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 200 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const talk = await import('../lib/talk.js');
const flows = await import('../lib/flows.js');
const { modes } = await import('../lib/config.js');
const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('Claude thinks the turn: the prompt holds what Vetto knows, the catalog and the rules', async () => {
  assert.equal(modes.claude, 'real');
  const card = talk.known('').cards[0];
  answer = { kind: 'ask', understood: 'Posts for Friday.', have: [{ text: 'The brand sells group orders', card: card?.id || null }],
    missing: ['for which goal'], say: 'I know what you sell.', question: 'Is this for downloads or for orders?', options: ['Downloads', 'Orders', 'Both'] };
  const t = await talk.say(null, 'something for friday');
  const p = requests.at(-1).messages[0].content;
  assert.match(p, /never ask what this answers/);
  assert.match(p, /make_carousel: Make carousels/);
  assert.match(p, /does not make visual identities/);
  assert.match(p, /never says it does not work in Figma/);
  assert.match(p, /make_static: Make statics \(One image each\) \[about 0\.08 USD per static\]/);
  assert.match(p, /make_carousel: Make carousels \(Slides with native text\) \[about 0\.15 USD per carousel\]/);
  assert.match(p, /PERSON: something for friday/);
  if (card) assert.ok(p.includes(`[${card.id}]`), 'the cards, by id');
  assert.equal(t.reply.by, 'claude');
  assert.equal(t.reply.kind, 'ask');
  assert.deepEqual(t.reply.options, ['Downloads', 'Orders', 'Both']);
  if (card) assert.equal(t.reply.have[0].card, card.id);
  assert.equal(flows.list().length, 0, 'no plan');
});

test('Claude\'s ways are checked: catalog steps only, a yes before posting, a way that makes nothing is dropped', async () => {
  answer = { kind: 'ways', understood: '4 videos for orders.', have: [], missing: [], say: 'Two ways.', question: 'ignored',
    ways: [{ key: 'fast one!', name: 'Fast', why: 'Because.', count: 4, steps: ['make_video', 'logo_maker', 'post_queue'] },
      { key: 'talk', name: 'Only talk', why: 'Nothing made.', steps: ['research_feelings', 'pick_pain'] },
      { key: 'third', name: 'Third', why: 'Too many.', steps: ['make_static'] }] };
  const t = await talk.say(null, '4 videos for orders');
  assert.equal(t.status, 'ready');
  assert.equal(t.reply.question, null);
  assert.equal(t.reply.ways.length, 1, 'at most 2 read; the one that makes nothing is dropped');
  assert.deepEqual(t.reply.ways[0].steps, ['start_chat', 'pick_understood', 'make_video', 'pick_approve', 'post_queue']);
  assert.equal(t.reply.ways[0].key, 'fastone');
  assert.equal(t.reply.ways[0].usd, Math.round(4 * 8 * 0.15 * 100) / 100, 'best model × 8 s × 4');
  const { flow } = talk.pick(t.id, 'fastone');
  assert.equal(flow.count, 4);
});

test('an answer Vetto cannot use, or a failed call, falls back to plain words and says so', async () => {
  answer = 'not json at all';
  let t = await talk.say(null, 'make me a website');
  assert.equal(t.reply.by, 'words');
  assert.match(t.reply.note, /plain words/);
  assert.equal(t.reply.kind, 'cannot');
  answer = { kind: 'ways', ways: [{ steps: ['nonsense'] }] };
  t = await talk.say(null, '3 statics by image generation');
  assert.equal(t.reply.by, 'words');
  assert.equal(t.reply.kind, 'ways');
  assert.ok(t.reply.ways[0].steps.includes('make_static'), 'image generation asked: that way first');
  assert.ok(t.reply.ways.every(w => !w.steps.includes('make_video')));
  const n = requests.length;
  t = await talk.say(null, '2 carousels', { by: 'words' });
  assert.equal(requests.length, n, 'by words: no call');
});

test('a "cannot" is never a dead end, and the brand\'s way of working is not offered (8 Dec 2026, staging)', async () => {
  answer = { kind: 'cannot', understood: 'They want a website made.', have: [], missing: [],
    say: 'Vetto does not make websites. Vetto can help with outreach to your 15 key contacts.', question: null, options: [] };
  const t = await talk.say(null, 'make me a website');
  assert.equal(t.reply.by, 'claude');
  assert.equal(t.reply.kind, 'cannot');
  assert.match(t.reply.question, /posts about it/);
  assert.equal(t.reply.understood, 'You want a website made.');
  assert.deepEqual(t.reply.options, ['Videos', 'Carousels', 'Statics', 'Character clips'], 'answers to tap, always');
  const p = requests.at(-1).messages[0].content;
  assert.match(p, /background only: never offer it/);
  assert.match(p, /Never offer work unrelated/);
  assert.match(p, /never "They want/);
});

test('a research ask by Claude: kind research, its directions, the research stage linked, no "what to make"', async () => {
  answer = { kind: 'research', directions: ['culture_audience', 'nonsense'], understood: 'They want to know who their audience is.',
    have: [], missing: [], say: 'I will read who your people are from their own posts and reviews.', question: 'Videos or carousels?', options: ['Videos'] };
  const t = await talk.say(null, 'who are our ICPs and what is their culture?');
  const p = requests.at(-1).messages[0].content;
  assert.match(p, /kind "research"/);
  assert.match(p, /research stage: empty/);
  assert.match(p, /culture_audience \(who the people are/);
  assert.equal(t.reply.by, 'claude');
  assert.equal(t.reply.kind, 'research');
  assert.equal(t.status, 'talking');
  assert.deepEqual(t.reply.research.directions.map(d => d.key), ['culture_audience'], 'only directions Vetto has');
  assert.equal(t.reply.research.href, '/core/test?open=research');
  assert.equal(t.reply.understood, 'You want to know who their audience is.');
  assert.match(t.reply.say, /from their own posts/);
  assert.equal(t.reply.question, null, 'never "which pieces" for research');
  assert.deepEqual(t.reply.options, []);
  assert.equal(t.reply.have[0].source, 'Test file');
  assert.equal(flows.list().length, 1, 'no new plan (one drawn earlier in this file)');

  // Claude asking "what to make" for an ask the words read as research: the research answer wins
  answer = { kind: 'ask', understood: 'Something.', have: [], missing: ['which pieces'], say: 'Before I draw anything I need to know what to make.',
    question: 'What should Vetto make: videos, carousels, statics or character clips?', options: ['Videos', 'Carousels'] };
  const r = await talk.say(null, 'analyse our product, market, culture of our market and ICPs.');
  assert.equal(r.reply.kind, 'research');
  assert.deepEqual(r.reply.research.directions.map(d => d.key), ['market_brand', 'culture_audience']);
  assert.doesNotMatch(JSON.stringify(r.reply), /What should Vetto make/);
});

test('an incomplete brand kit: Claude still thinks (10 Dec 2026); a missing fact is a side note only where it matters', async () => {
  const id = Number(run('INSERT INTO brands (slug, name) VALUES (?, ?)', 'toqi-like', 'Toqi like').lastInsertRowid);
  const n = requests.length;
  answer = { kind: 'research', directions: ['market_brand', 'culture_audience'], understood: 'You want research on your market and audience.',
    have: [], missing: [], say: 'I will read your market and your people.', question: null, options: [] };
  const t = await withBrand(id, () => talk.say(null, 'analyse our product, market, culture of our market and ICPs.'));
  assert.equal(requests.length, n + 1, 'Claude was asked');
  assert.equal(t.reply.by, 'claude');
  assert.equal(t.reply.kind, 'research');
  assert.match(t.reply.note, /^Side note: the brand kit has no .*country.* yet/, 'a research ask: the market facts matter');
  assert.doesNotMatch(t.reply.note, /kit incomplete|market\.|brand \d+|plain words/);
  assert.ok(t.reply.kit.missing.includes('country'));
  assert.equal(t.reply.kit.href, '/onboarding/brand?again=1');
  const v = talk.view(t);
  assert.equal(v.note, t.reply.note);
  assert.deepEqual(v.kit, t.reply.kit);
  // a make ask with no price, market or copy in it: no side note
  answer = { kind: 'ways', understood: 'You want 3 carousels.', have: [], missing: [], say: 'Two ways.', question: null, options: [],
    ways: [{ key: 'fig', name: 'In Figma', why: 'No image cost.', count: 3, steps: ['start_chat', 'brand_check', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue'] }] };
  const m = await withBrand(id, () => talk.say(null, '3 carousels in figma, with the plugin'));
  assert.equal(m.reply.kind, 'ways');
  assert.equal(m.reply.by, 'claude');
  assert.equal(m.reply.kit, undefined);
});

test('a failed call: a plain note, never the raw error', async () => {
  down = true;
  try {
    const t = await talk.say(null, 'something for friday');
    assert.equal(t.reply.by, 'words');
    assert.equal(t.reply.kind, 'ask');
    assert.equal(t.reply.note, 'Vetto\'s own reasoning did not answer just now, so Vetto read this by plain words.');
    assert.equal(t.reply.kit, undefined);
  } finally { down = false; }
});
