// The ad prompts, the voucher check and the money matching read the brand context (PR2a task 10): under Test Brand
// none of brand 1's words reach the request, and for brand 1 the checks do what they did.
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
const A = await import('../lib/prompts/ads.js');
const ads = await import('../lib/ads.js');
modes.claude = 'real';
after(() => { modes.claude = 'real'; fs.rmSync(creative, { recursive: true, force: true }); });

const sent = () => { const r = requests.at(-1); return `${JSON.stringify(r.system)}\n${r.messages.map(m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')}`; };
const suggest = async ctx => { requests.length = 0; await A.suggestAds({ brand: 'rules', unit: 'the unit', ctx }); assert.ok(requests.length, 'asked Claude'); return sent(); };
const AD = { hook: 'rake it', primary_text: 'p', headline: 'h', cta_button: 'Sign up' };

test('Test Brand: no brand 1 word in the ad prompts and checks', () => withTestBrand(async () => {
  assert.deepEqual(findForbidden(await suggest()), [], 'suggestAds');
  const out = A.cleanAds({ ads: [{ ...AD, voucher: 5 }, { ...AD, voucher: '7 US dollars' }] });
  assert.deepEqual(findForbidden(JSON.stringify(out)), [], 'cleanAds');
  assert.deepEqual(findForbidden(JSON.stringify(ads.review({ ...out.ads[0], hook: 'rake it for $50, up to $5' }))), [], 'review');
}));

test('Test Brand: its money and name reach the ad prompt and checks', () => withTestBrand(async () => {
  const ctx = brandCtx();
  const t = await suggest();
  assert.match(t, /Test Brand's answer/);
  assert.match(t, /they know Test Brand/);
  assert.ok(t.includes(`worth ${money(7, ctx.market)} or ${money(12, ctx.market)}`), 'vouchers in the brand\'s money');
  assert.match(t, /say "garden shops"/);
  assert.match(t, /voucher \(7, 12 or null\)/);
  assert.match(ads.unitBrief({ item: {}, analysis: {}, adaptations: [], pieces: [] }), /Test Brand adaptations of it/);
  const out = A.cleanAds({ ads: [{ ...AD, voucher: 5 }, { ...AD, voucher: '7 US dollars' }, { ...AD, voucher: '$12' }, { ...AD, voucher: '12 $' }] });
  assert.deepEqual(out.ads.map(a => a.voucher), [null, 7, 12, 12]);
  assert.ok(out.ads[0].issues.some(x => x.includes(`is not ${money(7, ctx.market)} or ${money(12, ctx.market)}`)), out.ads[0].issues.join('|'));
  const m7 = money(7, ctx.market);
  const i = ads.review({ ...out.ads[1], hook: 'get $7', primary_text: 'or $50 and 3 US dollars' });
  assert.ok(i.some(x => x.includes(`names ${money(50, ctx.market)} and ${money(3, ctx.market)}, but its voucher is ${m7}`)), i.join('|'));
  assert.deepEqual(ads.review({ ...out.ads[1], hook: '5 euros' }).filter(x => /names/.test(x)), [], 'euros are not this brand\'s money');
}));

test('Test Brand: its own competitor names, claim terms and search words drive the checks', () => withTestBrand(() => {
  const ctx = brandCtx();
  const rule = i => ads.review({ ...AD, ...i, voucher: null, creative: { use: 'x', brief: '' } });
  assert.ok(rule({ hook: 'Better than Green  Thumb'.replace('  ', ' ') }).includes('names a competitor ("Green Thumb"): say "garden shops"'));
  assert.ok(rule({ hook: 'spadedepot is cheap' }).some(x => /names a competitor \("spadedepot"\)/.test(x)));
  assert.ok(rule({ hook: 'try OBI' }).some(x => /"OBI"/.test(x)));
  assert.ok(!rule({ hook: 'try obi' }).some(x => /competitor/.test(x)), 'codes keep their case');
  assert.ok(!rule({ hook: 'Uber Eats and JET and Wolt' }).some(x => /competitor/.test(x)), 'brand 1 names are not this brand\'s');
  assert.ok(rule({ hook: 'free shipping today' }).includes('claims free shipping, which the Offer section does not verify'));
  assert.ok(!rule({ hook: 'free delivery, in 30 min' }).some(x => /claims/.test(x)), 'brand 1 claims are not this brand\'s');
  assert.ok(rule({ hook: '4.5 stars' }).some(x => /a rating/.test(x)), 'generic claims stay');
  assert.equal(ads.COMPETITORS({ words: {} }), null, 'no names, no check');
  assert.equal(ads.rivalIn('Uber Eats JET', { words: {} }), undefined);
  assert.ok(ads.queryOf({ item: {}, adaptations: [], pieces: [] }).endsWith('garden tools spring rake'));
  assert.equal(ads.queryOf({ item: {}, adaptations: [], pieces: [] }, { words: { category: 'garden tools' } }), 'garden tools sign up');
}));

test('voucherOf rejects 5 for Test Brand', () => withTestBrand(() => {
  const ctx = brandCtx();
  assert.equal(A.voucherOf(5, ctx), undefined);
  assert.equal(A.voucherOf(7, ctx), 7);
  assert.equal(A.voucherOf('€12', ctx), undefined, 'the euro sign is not its money');
  assert.equal(A.voucherOf('12 US dollars', ctx), 12);
  assert.equal(A.voucherOf(5), undefined, 'defaults to the current brand');
  assert.equal(A.voucherOf(null, ctx), null);
}));

test('no voucher line when off', () => withTestBrand(async () => {
  const off = structuredClone(brandCtx());
  off.capabilities.vouchers = false;
  const t = await suggest(off);
  assert.ok(!/voucher/i.test(t), t.match(/.{40}voucher.{40}/i)?.[0]);
  assert.ok(!t.includes(money(7, off.market)), 'no amount offered');
  for (const v of [5, 7, 12, '$7', '7 US dollars']) assert.equal(A.voucherOf(v, off), undefined, String(v));
  assert.equal(A.voucherOf(null, off), null);
  const out = A.cleanAds({ ads: [{ ...AD, voucher: 7 }] }, { ctx: off });
  assert.equal(out.ads[0].voucher, null);
  assert.deepEqual(out.ads[0].issues, ['the voucher "7" is not offered: removed']);
}));

test('brand 1: voucherOf and the money pattern keep the old regexes\' output, with its imported kit', async () => {
  const { db } = await import('../lib/db.js');
  const { importKit } = await import('../lib/brand-kit-store.js');
  const { BRAND1_KIT } = await import('../scripts/brand1-kit.js');
  importKit(db, 1, BRAND1_KIT, { mode: 'replace' });
  const { withBrand } = await import('../lib/brand-context.js');
  // Copies of the regexes as they were (lib/ads.js MONEY, prompts/ads.js voucherOf).
  const OLD_MONEY = /€\s?(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s?(?:€|euros?\b|eur\b)/gi;
  const oldValues = t => [...String(t).matchAll(OLD_MONEY)].map(m => [m.index, m[0], Number(String(m[1] ?? m[2]).replace(',', '.'))]);
  const newValues = (t, ctx) => [...String(t).matchAll(ads.MONEY(ctx))].map(m => [m.index, m[0], Number(String(m[1] ?? m[2]).replace(',', '.'))]);
  const oldVoucherOf = (v, list = [5, 10, 15]) => {
    if (v === null || v === undefined || v === false || /^\s*(|null|none|no|0)\s*$/i.test(String(v))) return null;
    const m = /^\s*€?\s*(\d+(?:[.,]\d+)?)\s*(?:€|eur|euros?)?\s*$/i.exec(String(v));
    const n = m ? Number(m[1].replace(',', '.')) : NaN;
    return list.includes(n) ? n : undefined;
  };
  await withBrand({ id: 1, slug: 'feedme', name: 'FeedMe' }, () => {
    const ctx = brandCtx();
    const inputs = ['up to €15, or 10 euro, or €7,50 and 20€', '€5', '€ 5', '5€', '5 €', '5 EUR', 'EUR 5', 'eur 5', '10 euros', '10 Euros.', '10euro', '10 eur', '10 euroish', '€10.50', '€10,5',
      '€10.555', 'UP TO €15', 'up to 15 euro', 'get €5, €10 or €15', '$5', '5 dollars', 'a 2.5€ fee', 'agent 007', '1,500 euros', '€1,500', '€0', 'x€5y', 'pay 5eur', 'pay 5 eurosign',
      'no amount', '', 'ab12 €3', '5 euro and 10 EUR and €15', '7.5 Euro', '€ 7,5', '12eurosx', 'EUR5', '5 €', '€ 5', '5\n€', 'euro 5', 'Euros 5', '15 e', 'cost: 3 eur.', '€5€', '5€5'];
    for (const s of inputs) assert.deepEqual(newValues(s, ctx), oldValues(s), JSON.stringify(s));
    for (const s of inputs) assert.deepEqual(newValues(s, undefined), oldValues(s), `${JSON.stringify(s)} (default ctx)`);
    const vouchers = [5, '5', 10, '10', '€15', '15 euros', '5 euro', '10 EUR', '€ 5', '5 €', '€5€', '€ 7,5', '5,0', 'up to 15', 20, 7.5, null, undefined, 'none', 'No', '0', 0, false, '', '  ', 'null', 'free', '€', 'euro', '5 dollars', '$5', '€5 off', '10euro', '10 eurosign', '1,5', '15.0'];
    for (const v of vouchers) {
      assert.equal(A.voucherOf(v, ctx), oldVoucherOf(v), String(v));
      assert.equal(A.voucherOf(v), oldVoucherOf(v), `${v} (default ctx)`);
    }
    const OLD_COMPETITORS = /\b(uber\s?eats|thuisbezorgd|just\s?eat(?:\s?takeaway)?|takeaway\.com|deliveroo|wolt|flink|getir|gorillas|picnic|foodora|glovo|doordash|grubhub)\b/i;
    const OLD_CLAIMS = [[/\bfree deliver/i, 'free delivery'], [/\b(fastest|quickest|in \d+ ?min)/i, 'a delivery time'],
      [/\b(cheapest|lowest prices?|cheaper)\b|\d+ ?% off/i, 'a price'], [/#1\b|\bnumber one\b/i, '"#1"'],
      [/\b\d[\d.,]*k?\+? (?:users|people|orders|downloads)\b/i, 'a user count'], [/\b\d(?:\.\d)? ?(?:stars?|★)|\brated\b/i, 'a rating']];
    const copies = ['Uber Eats is slow', 'ubereats', 'uber  eats', 'UBER EATS', 'Thuisbezorgd', 'just eat', 'Just Eat Takeaway', 'justeattakeaway', 'JustEat', 'just  eat', 'Takeaway.com', 'deliveroo!', 'WOLT', 'flink', 'getir', 'gorillas', 'picnic basket', 'foodora', 'glovo', 'DoorDash', 'grubhub', 'a wolter', 'unpicnicked', 'JET', 'jet', 'Jet', 'a JET set', 'JETS', 'just eating', 'we beat wolt and JET',
      'free delivery', 'FREE DELIVER', 'free-delivery', 'the fastest', 'quickest app', 'in 30 min', 'in 30min', 'in 5  min', 'cheapest', 'cheaper than', '20 % off', '20% off', 'lowest price', 'lowest prices', '#1 app', '#10', 'number one', '12k+ users', '3.5k people', '5 orders', '1,200 downloads', '4.5 stars', '5 ★', 'rated', 'highly rated', 'prerated', 'nothing at all', ''];
    for (const t of copies) {
      assert.equal(ads.rivalIn(t, ctx, { codes: false }), OLD_COMPETITORS.exec(t)?.[0], `names ${t}`);
      assert.equal(ads.rivalIn(t, ctx), OLD_COMPETITORS.exec(t)?.[0] || /\bJET\b/.exec(t)?.[0], `rival ${t}`);
      assert.equal(ads.rivalIn(t), OLD_COMPETITORS.exec(t)?.[0] || /\bJET\b/.exec(t)?.[0], `rival default ${t}`);
      const now = ads.CLAIMS(ctx);
      assert.deepEqual(now.map(([, what]) => what), OLD_CLAIMS.map(([, what]) => what), 'same claims, same order');
      assert.deepEqual(now.map(([re]) => re.exec(t)?.[0]), OLD_CLAIMS.map(([re]) => re.exec(t)?.[0]), `claims ${t}`);
    }
    const oldQuery = u => [u.analysis?.format_name, u.analysis?.format_definition, u.analysis?.mechanics, u.analysis?.hook?.on_screen_text,
      u.item.territory, u.item.mechanism, u.item.why, ...u.pieces.map(x => x.hook), 'food delivery app order dinner sign up'].filter(Boolean).join(' ');
    for (const u of [{ item: {}, pieces: [], adaptations: [] }, { item: { territory: 't', why: 'w' }, analysis: { format_name: 'f', mechanics: 'm' }, pieces: [{ hook: 'h' }], adaptations: [] }]) {
      assert.equal(ads.queryOf(u, ctx), oldQuery(u));
    }
    assert.match(ads.review({ ...AD, voucher: null, hook: 'Wolt and JET', creative: { use: 'x', brief: '' } }).join('|'), /names a competitor \("Wolt"\): say "delivery apps"/);
    const bad = A.cleanAds({ ads: [{ ...AD, voucher: 'up to 15' }] }).ads[0].issues;
    assert.deepEqual(bad, ['the voucher "up to 15" is not €5, €10 or €15: removed']);
    const old = ad => {
      const copy = [ad.hook, ad.primary_text, ad.headline].join('\n');
      const values = [...new Set([...copy.matchAll(OLD_MONEY)].map(m => Number(String(m[1] ?? m[2]).replace(',', '.'))))];
      const other = values.filter(v => v !== ad.voucher);
      return [other.length && (ad.voucher ? `names €${other.join(' and €')}, but its voucher is €${ad.voucher}: an ad names only its own value` : `names €${other.join(' and €')} but carries no voucher`),
        values.length && /\bup to\b/i.test(copy) && 'says "up to": name only this ad\'s own value'].filter(Boolean);
    };
    for (const [hook, primary_text, voucher] of [['get €10', 'or €5', 10], ['€5', 'x', null], ['up to €15', '10 euro', 15], ['x', 'y', 5], ['€7,5', '7.5 EUR', 7.5], ['€10 and €5', '€5', 5], ['no money', 'up to nothing', null]]) {
      const a = { hook, primary_text, headline: '', voucher, creative: { use: 'x', brief: '' } };
      assert.deepEqual(ads.review(a).filter(x => /^(names|says)/.test(x)), old(a), `${hook}|${primary_text}`);
    }
  });
});
