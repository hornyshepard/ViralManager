// The shared prompt pieces read the brand context (PR2a task 6): the system prompt, the voucher list, the branding hints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withTestBrand } from './fixtures/testbrand-kit.js';
import { findForbidden } from './brand1-words.js';
import { NoBrand } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { SYSTEM, VOUCHERS, AD_VOUCHERS, BRANDING_HINT, voucherList, approversPhrase, teamOf, outputLanguage } from '../lib/prompts/shared.js';
import { ask } from '../lib/claude/client.js';

const nbsp = s => s.replace(/ /g, ' ');

test('SYSTEM for Test Brand has no forbidden words', () => withTestBrand(() => {
  const s = SYSTEM();
  assert.deepEqual(findForbidden(s), []);
  assert.ok(s.includes('Test Brand'));
  assert.ok(s.includes('Tess or Theo ask'));
}));

test('SYSTEM with one approver uses asks', () => withTestBrand(() => {
  const ctx = { ...brandCtx(), people: { approvers: ['Tess'], team_size: 1 } };
  assert.ok(SYSTEM(ctx).includes('When Tess asks'));
}));

test('SYSTEM outside a brand throws NoBrand', () => {
  assert.throws(() => SYSTEM(), NoBrand);
});

test('ask outside a brand rejects with NoBrand', async () => {
  await assert.rejects(ask('hi'), NoBrand);
});

test('VOUCHERS is empty when vouchers capability is off', () => withTestBrand(() => {
  const ctx = brandCtx();
  const off = { ...ctx, capabilities: { ...ctx.capabilities, vouchers: false } };
  assert.deepEqual(VOUCHERS(off), []);
  assert.deepEqual(AD_VOUCHERS(off), []);
  assert.deepEqual(VOUCHERS(ctx), [7, 12]);
}));

test('voucherList Test Brand', () => withTestBrand(() => {
  assert.equal(nbsp(voucherList(brandCtx())), '7 $ or 12 $');
}));

test('helpers: approversPhrase, teamOf, outputLanguage, BRANDING_HINT', () => withTestBrand(() => {
  const ctx = brandCtx();
  assert.deepEqual(approversPhrase(ctx), { names: 'Tess or Theo', verb: 'ask' });
  assert.deepEqual(approversPhrase({ people: { approvers: ['Tess'] } }), { names: 'Tess', verb: 'asks' });
  assert.deepEqual(approversPhrase({ people: { approvers: [] } }), { names: 'the team', verb: 'asks' });
  assert.equal(teamOf(ctx), 'a team of two');
  assert.equal(teamOf({ people: { team_size: 11 } }), 'a team of 11');
  assert.equal(outputLanguage(ctx), 'German');
  assert.deepEqual(findForbidden(JSON.stringify(BRANDING_HINT(ctx))), []);
  assert.ok(BRANDING_HINT(ctx).human.includes('Test Brand'));
}));

test('SYSTEM picks a or an by the descriptor, and drops the place when there is none', () => withTestBrand(() => {
  const base = brandCtx();
  const sys = (descriptor, place) => SYSTEM({ ...base, words: { ...base.words, descriptor }, market: { ...base.market, place } });
  assert.ok(sys('shop for garden tools', 'Berlin').includes('), a shop for garden tools in Berlin.'));
  assert.ok(sys('app for garden tools', 'Berlin').includes('), an app for garden tools in Berlin.'));
  assert.ok(sys('an app for garden tools', 'Berlin').includes('), an app for garden tools in Berlin.'), 'an article already there stays');
  assert.ok(sys('a shop for garden tools', '').includes('), a shop for garden tools. Who it talks to'), 'no place, no " in "');
  assert.ok(!sys('a shop for garden tools', '  ').includes(' in  '));
}));
