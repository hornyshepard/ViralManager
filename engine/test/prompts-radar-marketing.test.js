// The radar, remix, marketing, legacy sprint, knowledge-base pick and remaining inline prompts read the brand context (PR2a task 11):
// under Test Brand none of brand 1's words reach the request, and its own name, language, approvers and date do.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withTestBrand } from './fixtures/testbrand-kit.js';
import { findForbidden } from './brand1-words.js';
// The playbook notes under creative/ are brand 1's own words until the per-brand split (D11, PR3): an empty folder keeps them out.
const creative = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-'));
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', ENGINE_CREATIVE_DIR: creative });

const requests = [];
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { modes } = await import('../lib/config.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const radar = await import('../lib/prompts/radar-adapt.js');
const legacy = await import('../lib/prompts/legacy-sprints.js');
const marketing = await import('../lib/prompts/marketing.js');
const kbPick = await import('../lib/kb-pick.js');
const parts = await import('../lib/parts.js');
const remix = await import('../lib/remix.js');
const library = await import('../lib/library-adapt.js');
const knowledge = await import('../lib/knowledge.js');
const { longDateIn } = await import('../lib/market.js');
modes.claude = 'real';
after(() => { modes.claude = 'real'; fs.rmSync(creative, { recursive: true, force: true }); });

const sent = () => { const r = requests.at(-1); return `${JSON.stringify(r.system)}\n${r.messages.map(m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')}`; };
const asked = async run => { requests.length = 0; await run(); assert.ok(requests.length, 'asked Claude'); return sent(); };

const BRAND = '- [strong precedent] Voice: plain and practical.';
const ITEM = { id: 7, url: 'https://www.tiktok.com/@maker/video/7', platform: 'tiktok', author_name: 'maker', title: 'raking leaves', territory: 'Autumn', mechanism: 'POV', why: 'it is relatable', signal: 'save' };
const ANALYSIS = { format_name: 'The leaf pile', format_definition: 'A rake, a pile.', structure: [{ t: '0-2s', block: 'hook', what: 'the rake', job: 'stop the scroll' }], keep: 'the pile', avoid: 'the voice',
  adaptations: [{ title: 'Pile', hook: 'one more leaf', route: 'film', format: 'video' }] };
const PARTS = { style: { summary: 'Phone video.' }, layout: { summary: 'Centred.' }, copy: { summary: 'A hook.' }, strategy: { summary: 'Recognition.' } };
const DIRECTIONS = { style: { choice: 'keep', note: '' }, layout: { choice: 'keep', note: '' }, copy: { choice: 'mine', note: 'say the sign-up voucher' }, strategy: { choice: 'vetto', note: '' }, format: 'photo', use: 'ad' };
const SPRINT = { number: 2, core_message: 'Rake once.', hypothesis: 'A rake beats a broom.', angles: JSON.stringify(['leaves everywhere']) };
const RADAR = [{ id: 21, territory: 'Autumn', mechanism: 'POV', why: 'us', title: 'leaves', analysis: JSON.stringify({ format_name: 'Pile', keep: 'the pile', adaptations: [] }), pack: null }];

test('Test Brand: no brand 1 word in the radar, remix, legacy sprint, marketing and kb-pick prompts', () => withTestBrand(async () => {
  const cases = {
    'analysis': () => radar.analyzeRadarItem(ITEM, BRAND, null, []),
    'analysis study': () => radar.analyzeRadarItem({ ...ITEM, signal: 'study' }, BRAND, null, []),
    'parts': () => radar.readParts({ item: ITEM, analysis: ANALYSIS, pack: null, images: [] }),
    'adapt chat': () => radar.adaptChat({ item: ITEM, analysis: ANALYSIS, brand: BRAND, messages: [{ role: 'user', name: 'Tess', text: 'make it with our own footage' }] }),
    'adapt chat full': () => radar.adaptChat({ item: ITEM, analysis: ANALYSIS, brand: BRAND, reading: PARTS, directions: DIRECTIONS, brandKit: 'green #00AA00', learnings: 'Short won.',
      messages: [{ role: 'user', name: 'Tess', text: 'Adapt it part by part.' }] }),
    'remixes': () => radar.writeRemixes({ item: ITEM, analysis: ANALYSIS, brand: BRAND, today: 'Wednesday, 18 November 2026', note: 'stranger', earlier: [] }),
    'tensions': () => legacy.groupTensions([{ id: 21, territory: 'Autumn', analysis: RADAR[0].analysis, why: 'us', title: 'leaves' }], BRAND),
    'concepts': () => legacy.generateConcepts({ sprint: SPRINT, rules: { primary_metric: 'share rate' }, angles: ['leaves everywhere'], brand: BRAND, radar: RADAR, count: 3, playbook: false }),
    'concepts iterate': () => legacy.generateConcepts({ sprint: SPRINT, rules: null, angles: [], brand: BRAND, radar: [], count: 2, playbook: false,
      parent: { hook: 'one rake', mechanism: 'POV', format: 'Skit 9s', angle: 'leaves everywhere', angle_type: 'pain', hook_type: 'identity', awareness_stage: 'problem-aware' } }),
    'lines': () => legacy.writeLines({ sprint: SPRINT, brand: BRAND, count: 3, playbook: false, angles: ['one angle'] }),
    'library analysis': () => radar.analyzeRadarItem({ ...ITEM, signal: 'library', platform: 'web' }, BRAND, null, []),
    'store audit': () => marketing.storeAudit({ listing: { title: 'Rake', subtitle: 'Tools' }, skill: '=== SKILL: aso ===', context: '# Test Brand' }),
    'store audit without app store': () => { const c = brandCtx(); return marketing.storeAudit({ listing: { title: 'Rake' }, skill: '=== SKILL: aso ===', ctx: { ...c, capabilities: { ...c.capabilities, app_store: false } } }); },
    'hook matrix': () => marketing.hookMatrix({ brief: 'Next ad: rakes.', skill: '=== SKILL: ad-creative ===', context: '# Test Brand', audience: 'Jane, 40', posts: [] }),
    'kb pick': () => kbPick.pick([{ id: 'STO-008', skill: 'storytelling-content', title: 't', idea: 'i' }], { query: 'rake day', what: 'a short script', k: 1 }),
  };
  for (const [name, run] of Object.entries(cases)) {
    const text = await asked(run);
    const found = findForbidden(text);
    assert.deepEqual(found, [], name);
  }
  const plain = { 'request text': parts.requestText(DIRECTIONS), 'library note': library.noteOf({ brand: 'Acme', id: 1 }),
    'what of': ['adaptations', 'concepts', 'lines', 'script', 'ads'].map(k => knowledge.whatOf(k)).join('\n'), 'direction box': String(parts.directionsFields()) };
  for (const [name, text] of Object.entries(plain)) assert.deepEqual(findForbidden(text), [], name);
}));

test('Test Brand: its name, language, approvers and place reach the prompts', () => withTestBrand(async () => {
  const ctx = brandCtx();
  const chat = await asked(() => radar.adaptChat({ item: ITEM, analysis: ANALYSIS, brand: BRAND, brandKit: 'green', messages: [{ role: 'user', name: 'Tess', text: 'x' }] }));
  assert.match(chat, /Words you write yourself are in German, in Test Brand's voice/);
  assert.match(chat, /Test Brand is a garden tools\./);
  assert.match(chat, /TEST BRAND BRAND NOTES/);
  assert.match(chat, /TEST BRAND BRAND KIT: facts from Test Brand's brand book/);
  assert.ok(!chat.includes('The mascot'), 'no mascot line for a brand without one');
  assert.ok(!/appears only when the team asks for/.test(chat), 'the mascot rule is dropped without a mascot');
  const rx = await asked(() => radar.writeRemixes({ item: ITEM, analysis: ANALYSIS, brand: BRAND, today: longDateIn(ctx.market.timezone) }));
  assert.match(rx, /Test Brand is a shop for garden tools in Berlin\./);
  assert.match(rx, /hook: the first words on screen, at most 8, in German/);
  const mk = await asked(() => marketing.hookMatrix({ brief: 'b', skill: 's' }));
  assert.match(mk, /You propose; Tess and Theo decide\./);
  assert.match(mk, /Skip what does not fit a consumer garden shop in Germany\./);
  const audit = await asked(() => marketing.storeAudit({ listing: {}, skill: 's' }));
  assert.match(audit, /Audit Test Brand's App Store page/);
  assert.match(audit, /Write every text in German, in Test Brand's voice/);
  const pick = await asked(() => kbPick.pick([{ id: 'STO-008', skill: 'x', title: 't', idea: 'i' }], { query: 'q', what: 'w', k: 1 }));
  assert.match(pick, /TASK \(Test Brand, a garden tools shop in Berlin\)/);
  assert.match(parts.requestText(DIRECTIONS), /Vetto proposes: Test Brand's own version of this part/);
  assert.ok(!parts.SPEC(ctx).includes('FeedMe') && parts.SPEC(ctx).includes('never write a Test Brand version'));
  assert.match(library.noteOf({ brand: 'Acme', id: 1 }, ctx), /adapt it as a Test Brand ad/);
  assert.match(knowledge.whatOf('adaptations', ctx), /remake a saved TikTok for Test Brand/);
}));

test('remix writes today in the brand time zone', () => withTestBrand(() => {
  assert.equal(remix.todayText(new Date('2026-11-18T23:30:00Z')), 'Thursday, 19 November 2026');   // Test Brand is on Berlin time
}));

test('direction box examples: brand 1 keeps its three strings byte for byte, Test Brand has its own, a bare kit gets neutral ones', async () => {
  const { db } = await import('../lib/db.js');
  const { importKit } = await import('../lib/brand-kit-store.js');
  const { BRAND1_KIT } = await import('../scripts/brand1-kit.js');
  const { withBrand } = await import('../lib/brand-context.js');
  importKit(db, 1, BRAND1_KIT, { mode: 'replace' });
  const html1 = await withBrand({ id: 1, slug: 'feedme', name: 'FeedMe' }, () => String(parts.directionsFields()));
  for (const old of ['e.g. warm real photo, our pink, shot on a phone at night',
    'e.g. say the €10 voucher; or our words exactly: &quot;dinner, decided&quot;', 'e.g. students who cannot decide, sell group ordering, BOFU']) {
    assert.ok(html1.includes(`placeholder="${old}"`), old);
  }
  await withTestBrand(() => {
    const t = String(parts.directionsFields());
    assert.ok(t.includes('placeholder="e.g. a real photo of the rake on grass, shot at dawn"'));
    assert.ok(t.includes('placeholder="e.g. say the five-year guarantee"') && t.includes('placeholder="e.g. weekend gardeners, sell the guarantee, BOFU"'));
    const bare = parts.directionsFields({ ctx: { ...brandCtx(), words: { ...brandCtx().words, example_style: '', example_copy: '', example_strategy: '' } } });
    assert.ok(String(bare).includes('placeholder="e.g. our words exactly, in quotes"') && String(bare).includes('one audience who cannot decide'));
  });
});
