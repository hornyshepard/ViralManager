// The campaign room prompts read offer, KPIs, measurement, people and market from the brand context (PR2a task 8).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { withTestBrand, TESTBRAND_KIT } from './fixtures/testbrand-kit.js';
import { findForbidden } from './brand1-words.js';
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5' });

const requests = [];
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { modes } = await import('../lib/config.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const campaign = await import('../lib/prompts/campaign.js');
modes.claude = 'real';
after(() => { modes.claude = 'real'; });

const sent = () => { const r = requests.at(-1); return `${JSON.stringify(r.system)}\n${r.messages.map(m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')}`; };
const ROOM = { brand: 'brand text', kit: 'kit', learnings: '', teamChoices: '', today: '2026-11-18', goal: 'goal', people: [], skipped: [], proof: 'proof', proofLine: 'p', feelings: '', finalTest: '' };
const SLOTS = [{ key: 'ads', label: 'Paid ads', what: 'Ads.' }, { key: 'merch', label: 'Merch', what: 'A drop.' }];
const IDEAS = [{ lens: 'insight', title: 't', idea: 'i', extends: 'e' }];
const runAll = async () => {
  const out = {};
  for (const step of ['proof', 'objective', 'channels', 'measurement', 'brief']) {
    requests.length = 0;
    await campaign.writeStep({ step, room: ROOM, slots: SLOTS });
    out[step] = sent();
  }
  requests.length = 0; await campaign.divergeIdeas({ room: ROOM }); out.diverge = sent();
  requests.length = 0; await campaign.critiqueIdeas({ room: ROOM, ideas: IDEAS }); out.converge = sent();
  return out;
};

test('Test Brand: no brand 1 word in the campaign prompts', () => withTestBrand(async () => {
  for (const [name, text] of Object.entries(await runAll())) assert.deepEqual(findForbidden(text), [], name);
  const ctx = brandCtx();
  assert.deepEqual(findForbidden(campaign.offerFacts(ctx).join('\n')), []);
  assert.deepEqual(campaign.kpis(ctx), ['downloads']);
}));

test('Test Brand: its own offer, money and team reach the objective prompt', () => withTestBrand(async () => {
  requests.length = 0;
  await campaign.writeStep({ step: 'objective', room: ROOM });
  const t = sent();
  assert.match(t, /Every tool has a five-year guarantee\./);
  const { money } = await import('../lib/market.js');
  const m = brandCtx().market;
  assert.ok(t.includes(`${money(7, m)} or ${money(12, m)}`), 'vouchers in the brand\'s money');
  assert.match(t, /budget in US dollars that fits a team of two/);
  assert.match(t, /Test Brand's business problem/);
}));

test('no voucher clause when capability off', () => withTestBrand(async () => {
  const ctx = structuredClone(brandCtx());
  ctx.capabilities.vouchers = false;
  assert.ok(!/voucher/i.test(campaign.offerFacts(ctx).join('\n')));
  const none = structuredClone(brandCtx());
  none.offer.vouchers.amounts = [];
  assert.ok(!/voucher/i.test(campaign.offerFacts(none).join('\n')));
  const m = campaign.measurementText(ctx);
  assert.ok(!/voucher/i.test(m), m);
  for (const step of ['objective', 'measurement']) {
    requests.length = 0;
    await campaign.writeStep({ step, room: ROOM, slots: SLOTS, ctx });
    assert.ok(!/voucher/i.test(sent()), step);
  }
}));

test('measurementText: one clause per capability, today\'s order', () => withTestBrand(async () => {
  const ctx = structuredClone(brandCtx());
  assert.equal(campaign.measurementText(ctx), 'the drop page counts reservations by its ?utm= code; an App Store link carries a ct code per account; the posts\' numbers are typed on Numbers at about 24 h; the Test Brand app\'s downloads and vouchers used are typed each evening');
  ctx.capabilities = { vouchers: false, tracked_links: false, downloads: true, app_store: false };
  assert.equal(campaign.measurementText(ctx), 'the posts\' numbers are typed on Numbers at about 24 h; the Test Brand app\'s downloads are typed each evening');
}));

test('single approver', () => withTestBrand(async () => {
  const ctx = structuredClone(brandCtx());
  ctx.people = { approvers: ['Tess'], team_size: 1 };
  requests.length = 0;
  await campaign.writeStep({ step: 'objective', room: ROOM, ctx });
  assert.ok(sent().includes('a team of one'));
  assert.ok(sent().includes('The team: Tess.'));
  requests.length = 0;
  await campaign.writeStep({ step: 'channels', room: ROOM, slots: SLOTS, ctx });
  assert.ok(sent().includes('owner (one of: Tess)'));
}));

test('room today uses brand zone', () => withTestBrand(async () => {
  const { roomToday } = await import('../lib/campaigns.js');
  const RealDate = Date;
  const at = new RealDate('2026-11-18T23:30:00Z');
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at.getTime(); } };
  try {
    const ctx = structuredClone(brandCtx());
    ctx.market.timezone = 'Pacific/Auckland';
    assert.equal(roomToday(ctx), '2026-11-19');
    ctx.market.timezone = 'America/Los_Angeles';
    assert.equal(roomToday(ctx), '2026-11-18');
  } finally { globalThis.Date = RealDate; }
}));
