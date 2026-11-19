import { test, before } from 'node:test';
import assert from 'node:assert/strict';

const { db, run, one } = await import('../lib/db.js');
const { withBrand, NoBrand } = await import('../lib/brand-context.js');
const { getBrandContext, brandCtx, saveKitGroup, importKit, removeKit } = await import('../lib/brand-kit-store.js');

let X, Y;
const mk = (slug, tz) => Number(run('INSERT INTO brands (slug, name, timezone) VALUES (?, ?, ?)', slug, slug.toUpperCase(), tz).lastInsertRowid);
const rows = (id) => one(`SELECT COUNT(*) AS n FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`, id).n;
const dump = (id) => JSON.stringify(db.prepare(`SELECT key, value FROM brand_settings WHERE brand_id = ? ORDER BY key`).all(id));
const MARKET = { country: 'DE', country_name: 'Germany', currency: 'EUR', locale: 'de-DE', language: 'de' };

before(() => { X = mk('kx', 'Europe/Berlin'); Y = mk('ky', null); });

test('getBrandContext joins brands columns', () => {
  saveKitGroup(X, 'market', MARKET);
  const ctx = getBrandContext(X);
  assert.equal(ctx.market.timezone, 'Europe/Berlin');
  assert.equal(ctx.core.slug, 'kx');
  assert.equal(ctx.core.status, 'active');
  assert.ok(Object.isFrozen(ctx.market));
  assert.throws(() => getBrandContext(999999), /unknown brand 999999/);
});

test('missing groups get empty defaults', () => {
  const ctx = getBrandContext(Y);
  assert.equal(ctx.capabilities.vouchers, false);
  assert.deepEqual(ctx.offer.vouchers.amounts, []);
  assert.equal(ctx.brain.voice, '');
});

test('a missing group reads its spec defaults: no content row gives native_share 0.9', () => {
  const ctx = getBrandContext(Y);
  assert.equal(ctx.content.native_share, 0.9);
  assert.deepEqual(ctx.look.colours, []);
});

test('broken stored row throws with group named', () => {
  const B3 = mk('kbroken', null);
  run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, 'kit:offer', ?)`, B3, '{"vouchers":{"amounts":["x"]}}');
  assert.throws(() => getBrandContext(B3), /kit:offer: vouchers.amounts\[0\]/);
  assert.throws(() => getBrandContext(B3), /kbroken/);
});

test('brands are isolated', () => {
  saveKitGroup(X, 'words', { category: 'A' });
  saveKitGroup(Y, 'words', { category: 'B' });
  assert.equal(getBrandContext(X).words.category, 'A');
  assert.equal(getBrandContext(Y).words.category, 'B');
  assert.equal(withBrand(Y, () => brandCtx().words.category), 'B');
});

test('importKit dryRun writes nothing', () => {
  const Z = mk('kdry', null);
  const r = importKit(db, Z, { market: MARKET, words: { category: 'C' } }, { dryRun: true });
  assert.deepEqual(r.written, ['market', 'words']);
  assert.equal(rows(Z), 0);
});

test('importKit is idempotent', () => {
  const Z = mk('kidem', null);
  const kit = { market: MARKET, words: { category: 'C' } };
  importKit(db, Z, kit);
  const first = dump(Z);
  importKit(db, Z, kit, { mode: 'replace' });
  assert.equal(dump(Z), first);
  assert.deepEqual(importKit(db, Z, kit, { mode: 'missing' }), { written: [], skipped: ['market', 'words'] });
});

test('importKit validates before writing', () => {
  const Z = mk('kbad', null);
  assert.throws(() => importKit(db, Z, { words: { category: 'ok' }, offer: { vouchers: { amounts: ['x'] } } }), /kit:offer/);
  assert.equal(rows(Z), 0);
});

test('removeKit leaves non-kit settings', () => {
  const Z = mk('krm', null);
  run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, 'link', 'x'), (?, 'brand_end_clip', 'y')`, Z, Z);
  importKit(db, Z, { market: MARKET, words: { category: 'C' } });
  assert.equal(removeKit(db, Z), 2);
  assert.equal(rows(Z), 0);
  assert.equal(one(`SELECT COUNT(*) AS n FROM brand_settings WHERE brand_id = ?`, Z).n, 2);
});

test('brandCtx outside a brand throws NoBrand', () => {
  assert.throws(() => brandCtx(), NoBrand);
});

test('nested defaults fill key by key', () => {
  const Z = mk('knest', null);
  saveKitGroup(Z, 'offer', { vouchers: { terms: 'x' } });
  saveKitGroup(Z, 'identity', { mascot: { name: 'Sig' } });
  const ctx = getBrandContext(Z);
  assert.deepEqual(ctx.offer.vouchers.amounts, []);
  assert.equal(ctx.offer.vouchers.terms, 'x');
  assert.equal(ctx.identity.mascot.name, 'Sig');
  assert.equal(ctx.identity.mascot.look, '');
});

test('Voice rows join in position order', () => {
  const Z = mk('kvoice', null);
  run(`INSERT INTO brand_rules (brand_id, position, section, rule) VALUES (?, 20, 'Voice', 'second'), (?, 10, 'Voice', 'first'), (?, 5, 'Humour', 'no')`, Z, Z, Z);
  assert.equal(getBrandContext(Z).brain.voice, 'first\nsecond');
});
