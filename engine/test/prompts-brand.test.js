// The brand prompts and the swap test's unbranding read the brand context (PR2a task 7): under Test Brand none of brand
// 1's words reach the request, and for brand 1 the unbranding is the regex it always was.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { withTestBrand } from './fixtures/testbrand-kit.js';
import { findForbidden } from './brand1-words.js';
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5' });

// Claude, simulated: every request is kept.
const requests = [];
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ content: [{ type: 'text', text: '[]' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { modes } = await import('../lib/config.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const { RULEBOOK, ANCHOR_SPEC, BRAND_CODES, anchorRule, swapTest, rewriteGeneric, brandProfile, compareBrands, suggestBrandUpdates } = await import('../lib/prompts/brand.js');
const swaptest = await import('../lib/swaptest.js');
modes.claude = 'real';
after(() => { modes.claude = 'real'; });

// The text of the last request: system and user. The JSON keys feedme_version and why_for_feedme are PR5's, not read here.
const sent = () => { const r = requests.at(-1); return `${JSON.stringify(r.system)}\n${r.messages.map(m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')}`.replace(/feedme_version|why_for_feedme/g, ''); };

test('Test Brand: no brand 1 word in any brand prompt', () => withTestBrand(async () => {
  const ctx = brandCtx();
  assert.deepEqual(findForbidden(RULEBOOK(ctx)), []);
  assert.deepEqual(findForbidden(ANCHOR_SPEC(ctx)), []);
  assert.deepEqual(BRAND_CODES(ctx), []);
  for (const branding of ['human', 'light', 'branded']) assert.deepEqual(findForbidden(anchorRule({ anchor: 'a code' }, { mascot: true, branding, ctx })), [], branding);
  assert.ok(!anchorRule(null, { mascot: true, branding: 'human', ctx }).includes('stays'), 'no mascot name, no mascot clause');
  const acct = { name: 'Other', platform: 'tiktok', handle: 'other', ids: [1, 2] };
  const cases = {
    swapTest: () => swapTest([{ kind: 'concept', text: 'Test Brand tools', format: 'POV', mechanism: 'testbrand wins' }], 'rules'),
    rewriteGeneric: () => rewriteGeneric([{ kind: 'line', text: 'a line', family: 'campaign', words: 'x', who: 'y' }], 'rules'),
    brandProfile: () => brandProfile(acct, ['#1 | POV | hook'], {}, 'rules'),
    compareBrands: () => compareBrands([{ key: 'a', name: 'A', profile: {}, mix: {} }], 'rules'),
    suggestBrandUpdates: () => suggestBrandUpdates({ rules: [{ id: 1, section: 'Voice', rule: 'plain', status: 'ok' }], teamChoices: 'x' }),
  };
  for (const [name, run] of Object.entries(cases)) {
    requests.length = 0;
    await run();
    assert.ok(requests.length, `${name} asked Claude`);
    assert.deepEqual(findForbidden(sent()), [], name);
  }
}));

test('unbrand Test Brand', () => withTestBrand(() => {
  assert.equal(swaptest.unbrand('Test Brand is great', brandCtx()), '[brand] is great');
  assert.equal(swaptest.unbrand('Test Brand is great'), '[brand] is great', 'defaults to the current brand');
  assert.equal(swaptest.unbrand('no match here', brandCtx()), 'no match here');
}));

test('unbrand brand 1 matches today', () => {
  const brand1 = { identity: { full_name: 'feedmeplzthanks', name_forms: ['FeedMe', 'feedme', 'Feed Me'], name_play: 'feed me plz, thanks' } };
  const today = s => String(s ?? '').replace(/\bfeedme\s*plz\s*thanks\b|\bfeed\s?me\b/gi, '[brand]');
  for (const s of ['feedmeplzthanks', 'Feed Me', 'FeedMe', 'FeedMe and Feed Me and @feedmeplzthanks, but not feedback']) {
    assert.equal(swaptest.unbrand(s, brand1), today(s), s);
  }
});
