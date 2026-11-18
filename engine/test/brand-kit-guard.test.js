// An empty or broken kit fails loudly before anything is sent to Claude; unknown stored keys are dropped on read.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5' });
const sent = [];
globalThis.fetch = async (url, opts = {}) => { sent.push(url); throw new Error('no network'); };

const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { getBrandContext, saveKitGroup } = await import('../lib/brand-kit-store.js');
const { validateGroup, KitError } = await import('../lib/brand-kit.js');
const claude = await import('../lib/claude.js');
const sch = await import('../lib/scheduler.js');

const mk = (slug, tz = null) => Number(run('INSERT INTO brands (slug, name, timezone) VALUES (?, ?, ?)', slug, slug, tz).lastInsertRowid);
const MARKET = { country: 'DE', country_name: 'Germany', currency: 'EUR', locale: 'de-DE', language: 'de' };

test('ask refuses a brand with no kit, names the brand and the fields, and sends nothing', async () => {
  const id = mk('guard-empty');
  await assert.rejects(withBrand(id, () => claude.ask('hi')), (e) => e instanceof KitError && e.message.includes(`brand ${id}`) && /words\.category.*market\.currency/.test(e.message));
  assert.equal(sent.length, 0);
});

test('the scheduler skips a brand with an incomplete kit with a clear line, and goes on', async () => {
  mk('guard-sched');
  const lines = [];
  const orig = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  try { await sch.tick(new Date(), { pullOrganic: async () => ({}), pullReport: async () => ({}) }); } finally { console.log = orig; }
  assert.ok(lines.some((l) => /guard-sched skipped: kit incomplete, missing .*market\.currency/.test(l)), lines.join('\n'));
  assert.ok(!lines.some((l) => /guard-sched failed/.test(l)));
});

test('a stored kit key the schema does not know is dropped on read, rejected on write', () => {
  const id = mk('guard-key');
  saveKitGroup(id, 'market', MARKET);
  run(`UPDATE brand_settings SET value = ? WHERE brand_id = ? AND key = 'kit:market'`, JSON.stringify({ ...MARKET, later_field: 'x' }), id);
  const ctx = getBrandContext(id);
  assert.equal(ctx.market.currency, 'EUR');
  assert.ok(!('later_field' in ctx.market));
  assert.throws(() => saveKitGroup(id, 'market', { ...MARKET, later_field: 'x' }), /later_field unknown/);
  assert.throws(() => validateGroup('market', { ...MARKET, later_field: 'x' }), /later_field unknown/);
});

test('an invalid brand time zone is a KitError naming the brand', () => {
  const id = mk('guard-tz', 'Mars/Olympus');
  assert.throws(() => getBrandContext(id), (e) => e instanceof KitError && /guard-tz/.test(e.message) && /Mars\/Olympus/.test(e.message));
});
