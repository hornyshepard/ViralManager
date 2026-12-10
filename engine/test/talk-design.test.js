// Design asks in the Start talk (10 Dec 2026). On staging, brand Toqi, talk 67: "make a a figma post" was understood as
// "1 video", the only way was video steps with Seedance at about 1.20 USD, and Claude was switched off because the brand
// kit had no country, currency or language. Now:
//   - Claude thinks on an incomplete kit; a missing fact is said only where it matters, as a side note;
//   - a post, a poster, a static, a carousel, a banner or a logo is a design piece, never a video, by words and by Claude;
//   - what the words leave open (which piece, Figma or generation) is asked first, with taps, and a brand with no Figma
//     connected gets the three ways to reach it;
//   - the ways differ by ask: design ways for a design piece, video ways for videos.
// Claude is simulated (fetch stubbed): nothing is paid.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-talk-design-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

const requests = [];
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 200 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const talk = await import('../lib/talk.js');
const flows = await import('../lib/flows.js');
const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// a brand like Toqi on staging: a name, nothing else in its kit
const toqi = Number(run('INSERT INTO brands (slug, name) VALUES (?, ?)', 'toqi-design', 'Toqi design').lastInsertRowid);
const BRANDS = [['a full kit', 1], ['an incomplete kit', toqi]];

const DESIGN_ASKS = ['make a a figma post', 'logo', 'make me a design poster', 'you make them in figma or should i pay for the generation?', 'a carousel for instagram'];
const VIDEO_STEPS = ['make_video', 'make_character', 'plan_script'];
const CONNECT = ['Paste a Figma link', 'Connect the Vetto Figma plugin', 'Use the Vetto MCP in Claude, with Figma'];
const noVideo = (r, what) => {
  assert.doesNotMatch(r.understood || '', /\bvideos?\b/i, `${what}: understood is not a video`);
  assert.doesNotMatch(JSON.stringify(r), /Seedance|seedance/, `${what}: no video model`);
  for (const w of r.ways || []) for (const s of VIDEO_STEPS) assert.ok(!w.steps.includes(s), `${what}: way ${w.key} has no ${s}`);
};

test('plain words read design pieces as design, and videos still as videos', () => {
  assert.equal(flows.readAsk('make a a figma post').format, null, 'a figma post: which piece is asked, never videos');
  assert.deepEqual(flows.readAsk('make a a figma post').design, { piece: null, route: 'figma', connect: null });
  assert.equal(flows.readAsk('logo').design.piece, 'logo');
  assert.equal(flows.readAsk('logo').notMade, undefined, 'a logo is a design piece, not "not made"');
  assert.equal(flows.readAsk('make me a design poster').design.piece, 'poster');
  assert.equal(flows.readAsk('you make them in figma or should i pay for the generation?').design.route, null, 'both named: Vetto asks');
  assert.equal(flows.readAsk('a carousel for instagram').format, 'make_carousel');
  assert.equal(flows.readAsk('some posts for the café').format, null, 'a post with no video word is not videos');
  assert.equal(flows.readAsk('3 short videos about our food delivery app').format, 'make_video');
  assert.equal(flows.readAsk('3 short videos about our food delivery app').design, undefined);
  assert.equal(flows.readAsk('3 posts for tiktok').format, 'make_video', 'a TikTok post is a video');
  assert.deepEqual(flows.stepsFor('a poster in figma'), ['start_chat', 'brand_check', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue', 'measure_numbers']);
});

for (const [kit, brand] of BRANDS) {
  test(`by plain words, ${kit}: every design ask gets a design question or design ways, never video`, async () => {
    for (const ask of DESIGN_ASKS) {
      const t = await withBrand(brand, () => talk.say(null, ask, { by: 'words' }));
      const r = t.reply;
      assert.ok(['ask', 'ways'].includes(r.kind), `${ask}: ${r.kind}`);
      noVideo(r, ask);
      if (r.kind === 'ask') assert.ok(r.question && r.options.length >= 2, `${ask}: one question with taps`);
    }
    const piece = (await withBrand(brand, () => talk.say(null, 'make a a figma post', { by: 'words' }))).reply;
    assert.equal(piece.kind, 'ask');
    assert.match(piece.question, /What kind of piece/);
    assert.deepEqual(piece.options, talk.DESIGN_PIECE_OPTIONS);
    const which = (await withBrand(brand, () => talk.say(null, 'you make them in figma or should i pay for the generation?', { by: 'words' }))).reply;
    assert.deepEqual(which.options, talk.DESIGN_PIECE_OPTIONS);
    // the piece known, how not said: the two design ways are the pick, Figma first, with the ways to connect Figma
    for (const [ask, fmt, usd] of [['make me a design poster', 'make_static', 0.08], ['logo', 'make_static', 0.08], ['a carousel for instagram', 'make_carousel', 0.15]]) {
      const r = (await withBrand(brand, () => talk.say(null, ask, { by: 'words' }))).reply;
      assert.equal(r.kind, 'ways', ask);
      assert.deepEqual(r.ways.map(w => w.key), ['figma', 'generate'], ask);
      assert.ok(r.ways[0].steps.includes('make_figma') && r.ways[0].usd === 0, ask);
      assert.ok(r.ways[1].steps.includes(fmt) && r.ways[1].usd === usd, ask);
      assert.ok(r.ways.every(w => w.steps.indexOf('pick_brief') > 0 && w.steps.indexOf('pick_brief') < w.steps.findIndex(x => x.startsWith('make_'))), `${ask}: the brief first`);
      assert.match(r.say, /paste a Figma link, connect the Vetto Figma plugin, or use the Vetto MCP in Claude/);
    }
    assert.match((await withBrand(brand, () => talk.say(null, 'logo', { by: 'words' }))).reply.understood, /^1 logo\.$/);
    // Figma asked for, not connected: one question with the three ways to reach it, and image generation with its cost
    const how = (await withBrand(brand, () => talk.say(null, 'a poster in figma', { by: 'words' }))).reply;
    assert.equal(how.kind, 'ask');
    assert.match(how.question, /Figma is not connected to this brand yet/);
    for (const c of CONNECT) assert.ok(how.options.includes(c), `the way to connect: ${c}`);
    assert.ok(how.options.some(o => /^Image generation, about 0\.08 USD/.test(o)), 'image generation with its cost');
  });

  test(`by plain words, ${kit}: "3 short videos about our food delivery app" is still videos`, async () => {
    const r = (await withBrand(brand, () => talk.say(null, '3 short videos about our food delivery app', { by: 'words' }))).reply;
    assert.equal(r.kind, 'ways');
    assert.match(r.understood, /3 videos/);
    assert.ok(r.ways.every(w => w.steps.includes('make_video')));
    assert.equal(r.design, undefined);
  });
}

test('the figma post, answered tap by tap: the piece, then how Figma is reached, then design ways', async () => {
  let t = await talk.say(null, 'make a a figma post', { by: 'words' });
  t = await talk.say(t.id, 'A static post', { by: 'words' });
  assert.equal(t.reply.kind, 'ask');
  assert.match(t.reply.understood, /^1 static post, built in Figma\.$/);
  for (const c of CONNECT) assert.ok(t.reply.options.includes(c));
  t = await talk.say(t.id, 'Paste a Figma link', { by: 'words' });
  const r = t.reply;
  assert.equal(r.kind, 'ways');
  noVideo(r, 'after the taps');
  const [figma, gen] = r.ways;
  assert.equal(figma.key, 'figma');
  assert.deepEqual(figma.steps.slice(0, 4), ['start_chat', 'brand_check', 'pick_brief', 'make_figma']);
  assert.equal(figma.usd, 0, 'no image generation is paid in Figma');
  assert.equal(gen.key, 'generate');
  assert.ok(gen.steps.includes('pick_brief') && gen.steps.includes('make_static') && gen.steps.includes('pick_understood'));
  assert.equal(gen.usd, 0.08);
  // image generation picked instead, after Figma was named: the latest answer wins
  let g = await talk.say(null, 'make a a figma post', { by: 'words' });
  g = await talk.say(g.id, 'A carousel', { by: 'words' });
  g = await talk.say(g.id, 'Image generation, about 0.15 USD a carousel', { by: 'words' });
  assert.equal(g.reply.kind, 'ways');
  assert.equal(g.reply.ways[0].key, 'generate');
  assert.ok(g.reply.ways[0].steps.includes('make_carousel'));
  assert.match(g.reply.understood, /carousel, by image generation/);
});

test('an incomplete kit: Claude still thinks, with the missing facts in its prompt and no "plain words" note', async () => {
  const n = requests.length;
  answer = { kind: 'ask', understood: 'You want a design piece.', have: [], missing: ['which piece'], say: 'A design piece starts with its brief.',
    question: 'Which piece: a static or a carousel?', options: ['A static', 'A carousel'] };
  const t = await withBrand(toqi, () => talk.say(null, 'make a a figma post'));
  assert.equal(requests.length, n + 1, 'Claude was asked');
  assert.equal(t.reply.by, 'claude');
  const p = requests.at(-1).messages[0].content;
  assert.match(p, /THE BRAND KIT is not complete: the brand's .*country, currency and language are not filled in/);
  assert.match(p, /never guess them, never ask for them/);
  assert.match(p, /This brand has no Figma connected yet/);
  assert.match(requests.at(-1).system, /brand strategist for Toqi design/, 'the system prompt is built from what the kit has');
  assert.doesNotMatch(JSON.stringify(t.reply), /reads by plain words|needs the brand kit first/);
  assert.equal(t.reply.kit, undefined, 'no price, market or copy here: no side note');
  assert.equal(t.reply.question, 'Which piece: a static or a carousel?');
  // a price in the ask: the missing currency is said, as a side note
  answer = { kind: 'ask', understood: 'You want a poster with your prices.', have: [], missing: ['how'], say: 'Sure.', question: 'Figma or generated?', options: ['Figma', 'Generated'] };
  const priced = await withBrand(toqi, () => talk.say(null, 'a poster with our prices'));
  assert.equal(priced.reply.by, 'claude');
  assert.match(priced.reply.note, /^Side note: the brand kit has no .*currency.* yet/);
  assert.ok(priced.reply.kit.missing.includes('currency'));
  assert.ok(!priced.reply.kit.missing.includes('language'), 'only what matters here');
});

for (const [kit, brand] of BRANDS) {
  test(`by Claude, ${kit}: a video plan for a design ask is replaced by the design answer; videos stay videos`, async () => {
    const video = { kind: 'ways', understood: '1 video.', have: [{ text: 'The brand sells group orders.', card: null }], missing: [], say: 'Here is a way.',
      question: null, options: [], ways: [{ key: 'straight', name: 'Straight to the pieces', why: 'Fast.', count: 1, steps: ['start_chat', 'plan_ideas', 'pick_idea', 'plan_script', 'make_video', 'pick_approve', 'post_queue'] }] };
    for (const ask of DESIGN_ASKS) {
      answer = video;
      const r = (await withBrand(brand, () => talk.say(null, ask))).reply;
      assert.equal(r.by, 'claude', ask);
      noVideo(r, `${ask} (Claude)`);
      assert.ok(r.kind === 'ask' ? r.options.length >= 2 : r.ways.every(w => w.steps.includes('pick_brief')), ask);
    }
    // a design ask Claude got right is kept as Claude said it
    answer = { kind: 'ways', understood: 'You want 1 carousel, built in Figma.', have: [], missing: [], say: 'Two ways.', question: null, options: [],
      ways: [{ key: 'figma', name: 'In Figma', why: 'No image cost.', count: 1, steps: ['start_chat', 'brand_check', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue'] }] };
    const kept = (await withBrand(brand, () => talk.say(null, 'a carousel for instagram, built in figma, via the plugin'))).reply;
    assert.equal(kept.ways[0].name, 'In Figma');
    // videos stay videos
    answer = { ...video, understood: '3 short videos.', ways: [{ ...video.ways[0], count: 3 }] };
    const v = (await withBrand(brand, () => talk.say(null, '3 short videos about our food delivery app'))).reply;
    assert.equal(v.kind, 'ways');
    assert.ok(v.ways[0].steps.includes('make_video'));
  });
}
