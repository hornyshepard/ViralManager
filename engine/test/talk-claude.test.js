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
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  const text = typeof answer === 'string' ? answer : JSON.stringify(answer);
  return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 200 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const talk = await import('../lib/talk.js');
const flows = await import('../lib/flows.js');
const { modes } = await import('../lib/config.js');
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
  assert.match(p, /does not make logos/);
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
  assert.deepEqual(t.reply.ways[0].steps, ['start_chat', 'make_video', 'pick_approve', 'post_queue']);
  assert.equal(t.reply.ways[0].key, 'fastone');
  assert.equal(t.reply.ways[0].usd, Math.round(4 * 0.72 * 100) / 100);
  const { flow } = talk.pick(t.id, 'fastone');
  assert.equal(flow.count, 4);
});

test('an answer Vetto cannot use, or a failed call, falls back to plain words and says so', async () => {
  answer = 'not json at all';
  let t = await talk.say(null, 'make me a logo');
  assert.equal(t.reply.by, 'words');
  assert.match(t.reply.note, /plain words/);
  assert.equal(t.reply.kind, 'cannot');
  answer = { kind: 'ways', ways: [{ steps: ['nonsense'] }] };
  t = await talk.say(null, '3 statics');
  assert.equal(t.reply.by, 'words');
  assert.equal(t.reply.kind, 'ways');
  assert.ok(t.reply.ways.every(w => w.steps.includes('make_static')));
  const n = requests.length;
  t = await talk.say(null, '2 carousels', { by: 'words' });
  assert.equal(requests.length, n, 'by words: no call');
});

test('a "cannot" is never a dead end, and the brand\'s way of working is not offered (8 Dec 2026, staging)', async () => {
  answer = { kind: 'cannot', understood: 'They want a logo made.', have: [], missing: [],
    say: 'Vetto does not make logos. Vetto can help with outreach to your 15 key contacts.', question: null, options: [] };
  const t = await talk.say(null, 'make me a logo');
  assert.equal(t.reply.by, 'claude');
  assert.equal(t.reply.kind, 'cannot');
  assert.match(t.reply.question, /posts about it/);
  assert.equal(t.reply.understood, 'You want a logo made.');
  assert.deepEqual(t.reply.options, ['Videos', 'Carousels', 'Statics', 'Character clips'], 'answers to tap, always');
  const p = requests.at(-1).messages[0].content;
  assert.match(p, /background only: never offer it/);
  assert.match(p, /Never offer work unrelated/);
  assert.match(p, /never "They want/);
});
