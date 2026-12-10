// A design piece in the Start talk (10 Dec 2026): Dumitru typed "make me a design poster", then "you make them in figma
// or should i pay for the generation?". The talk said "Vetto does not work in Figma and does not make print posters",
// and its known-facts line read "Vetto makes statics at about 0.15 USD less than a carousel: about 0.08 USD each".
// Now a poster, a static, a carousel or a logo gets the visual brief → Figma route (no image-generation cost) next to
// paid generation, each with its cost, and the prices read right. Claude is simulated (fetch stubbed): nothing is paid.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-figma-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

const requests = [];
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 200 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const talk = await import('../lib/talk.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const PRICES = /a static about 0\.08 USD, a carousel about 0\.15 USD/;
const GARBLED = 'Vetto makes statics at about 0.15 USD less than a carousel: about 0.08 USD each.';

test('the prompt: design pieces are built in Figma, and each price is said per piece', async () => {
  answer = { kind: 'ask', understood: 'A poster.', have: [], missing: ['for what'], say: 'Sure.', question: 'For which goal?', options: ['Downloads', 'Orders'] };
  await talk.say(null, 'make me a design poster');
  const p = requests.at(-1).messages[0].content;
  assert.match(p, /never says it does not work in Figma/);
  assert.match(p, /brand-design skill/);
  assert.match(p, /Vetto Figma plugin/);
  assert.match(p, /a static about 0\.08 USD, a carousel about 0\.15 USD/);
  assert.match(p, /\[about 0\.08 USD per static\]/);
  assert.match(p, /\[about 0\.15 USD per carousel\]/);
  assert.doesNotMatch(p, /USD each\]/, 'no "each" that can be read across two lines');
});

test('"make me a design poster": no "not in Figma", the Figma route next to generation, the prices right', async () => {
  answer = { kind: 'cannot', understood: 'They want a print poster.', missing: [],
    have: [{ text: GARBLED, card: null }, { text: 'The brand sells group orders.', card: null }],
    say: 'Vetto does not work in Figma and does not make print posters. It makes statics for social.',
    question: 'Do you want statics instead?', options: ['Statics', 'Carousels'] };
  const t = await talk.say(null, 'make me a design poster');
  const r = t.reply;
  assert.equal(r.by, 'claude');
  assert.doesNotMatch(r.say, /not work in Figma/i);
  assert.doesNotMatch(r.say, /does not make print posters/i);
  assert.match(r.say, /built in Figma \(by Claude with brand-design, or placed by the Vetto Figma plugin\), with no image-generation cost/);
  assert.match(r.say, PRICES);
  assert.match(r.say, /visual brief/);
  assert.ok(!r.have.some(h => h.text.includes('less than a carousel')), 'the garbled price line is dropped');
  assert.ok(r.have.some(h => /group orders/.test(h.text)), 'the other lines stay');
  assert.deepEqual(r.design.figma.usd, 0);
  assert.equal(r.design.generate.static_usd, 0.08);
  assert.equal(r.design.generate.carousel_usd, 0.15);

  // "you make them in figma or should i pay for the generation?": both routes, each with its cost, neither pushed
  answer = { kind: 'ask', understood: 'You ask whether Vetto works in Figma or you pay for generation.', have: [], missing: ['which route'],
    say: 'Vetto does not do Figma; generation costs statics at about 0.15 USD less than a carousel.', question: 'Which do you want?', options: ['Figma', 'Generation'] };
  const t2 = await talk.say(t.id, 'you make them in figma or should i pay for the generation?');
  const r2 = t2.reply;
  assert.doesNotMatch(r2.say, /not do Figma|less than a carousel/i);
  assert.match(r2.say, /built in Figma .* no image-generation cost, or made by image generation: a static about 0\.08 USD, a carousel about 0\.15 USD\. You pick\./);
  assert.ok(r2.design, 'the route, as data');
});

test('by plain words too: a poster draws the Figma and the generated way, brief first', async () => {
  const t = await talk.say(null, 'make me a design poster, by image generation', { by: 'words' });
  assert.equal(t.reply.kind, 'ways');
  assert.ok(t.reply.ways.every(w => w.steps.includes('pick_brief')), 'the brief stop in both ways');
  assert.ok(t.reply.ways[0].steps.includes('make_static'), 'the generated way first, as asked');
  assert.ok(t.reply.ways[1].steps.includes('make_figma'));
  assert.match(t.reply.say, PRICES);
  assert.match(t.reply.say, /Figma/);
  const v = await talk.say(null, '3 videos for the launch', { by: 'words' });
  assert.equal(v.reply.design, undefined, 'a video ask gets no design route');
  assert.doesNotMatch(v.reply.say, /Figma/);
});
