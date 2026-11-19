// The carousel prompts' cleaners, on a stubbed fetch: prose from the model, the daily carousel's slide rules, and the judge's blindness.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { withTestBrand } from './fixtures/testbrand-kit.js';
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5' });

const requests = [];
let reply = '{}';
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  if (reply instanceof Error) throw reply;
  return new Response(JSON.stringify({ content: [{ type: 'text', text: reply }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};
const { modes } = await import('../lib/config.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const P = await import('../lib/prompts/carousel-ai.js');
modes.claude = 'real';
after(() => { modes.claude = 'real'; });
const IMAGE = { media_type: 'image/png', data: 'AAAA' };
const userText = r => r.messages.map(m => (typeof m.content === 'string' ? m.content : m.content.filter(b => b.type === 'text').map(b => b.text).join('\n'))).join('\n');

test('inspectImage returns null facts on prose', () => withTestBrand(async () => {
  reply = 'It looks like a nice rake on grass.';
  const r = await P.inspectImage({ image: IMAGE, slideText: 'x', background: 'a rake', ctx: brandCtx(), rubric: true });
  assert.deepEqual(r, { facts: null, scores: null });
  reply = '[1, 2]';
  assert.deepEqual(await P.inspectImage({ image: IMAGE, slideText: 'x', background: 'a rake', ctx: brandCtx() }), { facts: null, scores: null });
}));

test('inspectImage numbers the safety lines, keeps the facts shape, and rethrows a failed call', () => withTestBrand(async () => {
  reply = JSON.stringify({ contains_text: false, contains_logo: 'yes', contains_people: false, breaks_safety: [1], matches_description: true, notes: 'ok',
    scores: { stopping_power: 5, fits_hook: 5, brand_fit: 5, text_space: 5, image_quality: 11 } });
  requests.length = 0;
  const r = await P.inspectImage({ image: IMAGE, slideText: 'x', background: 'a rake', ctx: brandCtx(), rubric: true });
  assert.match(userText(requests[0]), /0\. No weapons\n1\. No real child shown/);
  assert.equal(r.facts.contains_logo, null, 'a non-boolean is no answer');
  assert.deepEqual(r.facts.breaks_safety, [1]);
  assert.equal(r.scores, null, 'a score above 10 voids the scores');
  reply = new Error('network down');
  await assert.rejects(() => P.inspectImage({ image: IMAGE, slideText: 'x', background: 'a rake', ctx: brandCtx() }), /network down/);
  reply = '{}';
}));

test('daily carousel drops empty slides and refuses under 3', () => withTestBrand(async () => {
  const slide = i => ({ text: `slide ${i}`, bg: `bg ${i}` });
  reply = JSON.stringify({ title: 'T', caption: 'C', slides: [slide(1), { text: '  ', bg: 'x' }, slide(2), slide(3), { text: 'y'.repeat(400), bg: 'z' }] });
  const r = await P.writeDailyCarousel({ item: { title: 'i' } });
  assert.equal(r.slides.length, 4);
  assert.equal(r.slides[3].text.length, 300);
  reply = JSON.stringify({ title: 'T', slides: Array.from({ length: 12 }, (_, i) => slide(i)) });
  assert.equal((await P.writeDailyCarousel({ item: { title: 'i' } })).slides.length, 8);
  reply = JSON.stringify({ title: 'T', slides: [slide(1), { text: '', bg: 'x' }, slide(2)] });
  await assert.rejects(() => P.writeDailyCarousel({ item: { title: 'i' } }), /The writer gave too few slides\./);
}));

test('judge prompt carries no number from the post', () => withTestBrand(async () => {
  reply = JSON.stringify({ scores: { stopping_power: 7, fits_hook: 8, brand_fit: 6, text_space: 9, image_quality: 8 }, notes: 'n' });
  requests.length = 0;
  const stats = { views: 482913, likes: 7731, posted_at: '2026-10-14' };
  const r = await P.judgePost({ image: IMAGE, caption: 'one rake, four jobs', stats });
  const t = userText(requests[0]);
  for (const v of ['482913', '7731', '2026-10-14']) assert.ok(!t.includes(v), v);
  assert.ok(!/\b(views|likes)\b/i.test(t), 'no views or likes');
  assert.match(t, /cover and caption tell one clear story/);
  assert.match(t, /words on the cover are easy to read/);
  assert.equal(r.scores.fits_hook, 8);
  reply = JSON.stringify({ scores: { stopping_power: 7 } });
  assert.equal((await P.judgePost({ image: null, caption: 'c' })).scores, null);
}));

test('demo mode sends nothing and answers in shape', () => withTestBrand(async () => {
  modes.claude = 'demo';
  requests.length = 0;
  try {
    assert.equal((await P.writeCoverDirections({ title: 't', slides: [], n: 3 })).length, 3);
    assert.equal((await P.inspectImage({ image: IMAGE, slideText: 'x', background: 'b', ctx: brandCtx(), rubric: true })).facts.contains_text, false);
    assert.equal((await P.judgePost({ caption: 'c' })).scores.stopping_power, 5);
    assert.ok((await P.writeDailyCarousel({ item: {} })).slides.length >= 5);
  } finally { modes.claude = 'real'; }
  assert.equal(requests.length, 0);
}));
