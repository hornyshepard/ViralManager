// The production prompts, the voucher helpers and the inline production prompts read the brand context (PR2a task 9):
// under Test Brand none of brand 1's words reach the request, and for brand 1 the voucher helpers are what they were.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { withTestBrand } from './fixtures/testbrand-kit.js';
import { findForbidden } from './brand1-words.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
const { money } = await import('../lib/market.js');
const P = await import('../lib/prompts/production.js');
const production = await import('../lib/production.js');
const { conceptSource } = await import('../lib/concept-production.js');
const { adSource } = await import('../lib/ad-video.js');
modes.claude = 'real';
after(() => { modes.claude = 'real'; fs.rmSync(creative, { recursive: true, force: true }); });

const sent = () => { const r = requests.at(-1); return `${JSON.stringify(r.system)}\n${r.messages.map(m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')}`; };
const PARENT = { title: 'Rake day', beats: [{ start: 0.2, end: 2, text: 'rake it' }, { start: 2.2, end: 4, text: 'rake it again' }], cta: 'shop now', caption: 'rake. #garden' };
const CHAR = { name: 'Rex', who: 'a gardener' };
const asked = async run => { requests.length = 0; await run(); assert.ok(requests.length, 'asked Claude'); return sent(); };

test('Test Brand: no brand 1 word in the production prompts', () => withTestBrand(async () => {
  const cases = {
    'script': () => P.writeScript({ concept: { hook: 'rake it' }, brand: 'rules', duration: 10 }),
    'script mascot true': () => P.writeScript({ concept: { hook: 'rake it' }, brand: 'rules', duration: 10, mascot: true }),
    'script mascot false': () => P.writeScript({ concept: { hook: 'rake it' }, brand: 'rules', duration: 10, mascot: false, branding: 'branded' }),
    'overlay': () => P.writeOverlay({ brand: 'rules', kind: 'video', duration: 8 }),
    'overlay human': () => P.writeOverlay({ brand: 'rules', kind: 'photo', duration: 8, branding: 'human' }),
    'headlines': () => P.writeHeadlines({ brand: 'rules', words: { headline: 'Rake', voucher: 7 }, ad: { primary_text: 'x' } }),
    'swap': () => P.writeSwap({ character: CHAR, media: 'video', duration: 8 }),
    'radarSource': async () => { requests.push({ system: '', messages: [{ content: production.radarSource({ format_name: 'f' }, { title: 't', beats: 'b', why: 'w', deep: true, timed_beats: [{ t: '0-2', ours: 'x' }], anchor: 'a' }) }] }); },
    'conceptSource': async () => { requests.push({ system: '', messages: [{ content: conceptSource({ anchor: 'a', message_link: 'm' }, { number: 1, core_message: 'c' }) }] }); },
    'adSource': async () => { requests.push({ system: '', messages: [{ content: adSource({ funnel: 'BOFU', hook: 'h', voucher: 7 }) }, { content: adSource({ funnel: 'TOFU', hook: 'h' }) }] }); },
  };
  for (const axis of Object.keys(P.VARIANT_AXES(brandCtx()))) cases[`variants ${axis}`] = () => P.writeVariants({ brand: 'rules', axis, count: 2, parent: PARENT, duration: 10 });
  for (const [name, run] of Object.entries(cases)) assert.deepEqual(findForbidden(await asked(run)), [], name);
}));

test('Test Brand: its own money, mascot-free text and name reach the prompts', () => withTestBrand(async () => {
  const ctx = brandCtx();
  const t = await asked(() => P.writeVariants({ brand: 'rules', axis: 'offer', count: 2, parent: PARENT, duration: 10 }));
  assert.ok(t.includes(`${money(7, ctx.market)}`) && t.includes(`${money(12, ctx.market)}`), 'vouchers in the brand\'s money');
  assert.match(t, /A finished Test Brand video/);
  assert.match(t, /Name exactly that value in US dollars/);
  assert.equal(P.mascotLine(true, ctx), '');
  assert.equal(P.mascotLine(false, ctx), '');
  assert.ok(!(await asked(() => P.writeScript({ concept: { hook: 'x' }, brand: 'r', mascot: true }))).includes('mascot is named'));
  const h = await asked(() => P.writeHeadlines({ brand: 'rules', words: { headline: 'Rake', voucher: 7 } }));
  assert.match(h, /A finished Test Brand static ad/);
  assert.ok(h.includes(`the ${money(7, ctx.market)} sign-up voucher`));
}));

test('fixVoucher Test Brand clamps to 7 or 12', () => withTestBrand(() => {
  const ctx = brandCtx();
  const m7 = money(7, ctx.market);
  const m12 = money(12, ctx.market);
  assert.equal(P.fixVoucher('up to $15, or 10 USD, or $7.50 and 20 US dollars', 7, ctx), `${m7}, or ${m7}, or ${m7} and ${m7}`);
  assert.equal(P.fixVoucher('no amount', 7, ctx), 'no amount');
  assert.equal(P.fixVoucher('get 15 $ now', 12), `get ${m12} now`, 'defaults to the current brand');
  assert.deepEqual(P.voucherIssues({ cta: `get ${m7}`, beats: [{ text: `${m7} off` }] }, 7, ctx), []);
  assert.deepEqual(P.voucherIssues({ cta: `get ${m7}0`, beats: [{ text: 'x' }] }, 7, ctx), [`the end card does not name the ${m7} voucher`, `no beat names the ${m7} voucher`]);
  const v = P.cleanVariant({ title: 't', cta: 'up to $15 off', caption: 'get 10 US dollars', beats: [{ start: 0.2, end: 2, text: 'rake' }, { start: 2.2, end: 4, text: '$ 7,50 for you' }] }, { duration: 6, axis: 'offer', voucher: 7, ctx });
  assert.equal(v.cta, `${m7} off`);
  assert.equal(v.variant_note, `${m7} sign-up voucher`);
  assert.deepEqual(v.checks, []);
  const slot = P.offerSlot([{ start: 0, end: 2, text: 'hi' }, { start: 2, end: 4, text: 'only $5 today' }], 8, ctx);
  assert.equal(slot.at, 1);
  assert.equal(P.offerCaption('rake. only $5 today. #a', 'Get $7.', ctx), 'rake. Get $7. #a');
}));

test('no offer axis when vouchers off', () => withTestBrand(async () => {
  const base = brandCtx();
  const off = structuredClone(base);
  off.capabilities.vouchers = false;
  const none = structuredClone(base);
  none.offer.vouchers.amounts = [];
  assert.ok('offer' in P.VARIANT_AXES(base));
  for (const ctx of [off, none]) {
    const axes = P.VARIANT_AXES(ctx);
    assert.ok(!('offer' in axes), 'no offer axis');
    assert.ok(!/voucher/i.test(JSON.stringify(axes)), JSON.stringify(axes));
    await assert.rejects(() => P.writeVariants({ brand: 'rules', axis: 'offer', count: 1, parent: PARENT, duration: 10, ctx }), /Unknown variant axis/);
    for (const axis of Object.keys(axes)) assert.ok(!/voucher/i.test(await asked(() => P.writeVariants({ brand: 'rules', axis, count: 1, parent: PARENT, duration: 10, ctx }))), axis);
    assert.ok(!/voucher/i.test(await asked(() => P.writeHeadlines({ brand: 'rules', words: { headline: 'Rake', voucher: 7 }, ctx }))), 'headlines');
    assert.ok(!/voucher/i.test(adSource({ funnel: 'BOFU', hook: 'h', voucher: 7 }, { ctx })), 'adSource');
  }
}));

test('brand 1: the voucher helpers keep the old regex output, with its imported kit', async () => {
  const { db } = await import('../lib/db.js');
  const { importKit } = await import('../lib/brand-kit-store.js');
  const { BRAND1_KIT } = await import('../scripts/brand1-kit.js');
  importKit(db, 1, BRAND1_KIT, { mode: 'replace' });
  const { withBrand } = await import('../lib/brand-context.js');
  const OLD = /(?:up\s+to\s+)?(?:€\s?\d+(?:[.,]\d{1,2})?|\b\d+(?:[.,]\d{1,2})?\s?(?:€|eur(?:os?)?\b))/gi;
  const oldFix = (t, v) => String(t ?? '').replace(OLD, `€${v}`);
  const oldNames = (t, v) => new RegExp(`€${v}(?!\\d|[.,]\\d)`).test(String(t ?? ''));
  const oldIssues = (v, value) => [!oldNames(v.cta, value) && `the end card does not name the €${value} voucher`,
    !v.beats.some(b => oldNames(b.text, value)) && `no beat names the €${value} voucher`].filter(Boolean);
  await withBrand({ id: 1, slug: 'feedme', name: 'FeedMe' }, () => {
    const ctx = brandCtx();
    const inputs = ['up to €15, or 10 euro, or €7,50 and 20€', '€5', '€ 5', '5€', '5 €', '5 EUR', 'EUR 5', 'eur 5', '10 euros', '10 Euros.', '10euro', '10 eur', '10 euroish', '€10.50', '€10,5', '€10.555',
      'UP TO €15', 'up  to  €15', 'up to 15 euro', 'get €5, €10 or €15', '$5', '5 dollars', 'a 2.5€ fee', 'agent 007', '1,500 euros', '€1,500', '€0', 'x€5y', 'pay 5eur', 'pay 5 eurosign', 'no amount', '', null, undefined, 'ab12 €3'];
    for (const s of inputs) for (const v of [5, 7.5, 10, 15]) {
      assert.equal(P.fixVoucher(s, v, ctx), oldFix(s, v), `${s} ${v}`);
      assert.equal(P.fixVoucher(s, v), oldFix(s, v), `${s} ${v} (default ctx)`);
    }
    for (const [cta, text, v] of [['get €10', '€100 off', 10], ['get €10', 'x', 10], ['get €105', '€10.', 10], ['x', '€10,5', 10], ['€7.5 now', '€7.5', 7.5], ['', '', 5], ['get €15', '€5!', 5]]) {
      const item = { cta, beats: [{ text }] };
      assert.deepEqual(P.voucherIssues(item, v, ctx), oldIssues(item, v), `${cta}|${text}|${v}`);
    }
    assert.equal(P.mascotLine(true, ctx), '\nThe mascot BLOB is the main character: put it in the cast and in the shots.');
    assert.equal(P.mascotLine(false, ctx), '\nNo mascot: BLOB does not appear anywhere. Cast original adults, food and places only.');
    assert.equal(P.mascotLine(null, ctx), '');
    const axes = P.VARIANT_AXES(ctx);
    assert.match(axes.offer.hint, /^the €5, €10 or €15 sign-up voucher on the end card/);
    assert.match(axes.offer.brief, /Name exactly that value in euros and no other amount/);
    assert.match(axes.style.brief, /a real place\)\. BLOB, the mascot, only when the team's note asks for it\. variant_note describes/);
  });
});

test('prompts have no own mascotOf', () => {
  for (const f of ['production.js', 'brand.js']) {
    const src = fs.readFileSync(new URL(`../lib/prompts/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /const mascotOf\s*=/, f);
  }
});
