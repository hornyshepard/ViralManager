import { test } from 'node:test';
import assert from 'node:assert/strict';

const { withTestBrand, TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
const { withBrand, B } = await import('../lib/brand-context.js');
const { brandCtx, saveKitGroup } = await import('../lib/brand-kit-store.js');
const { PRONOUNCE } = await import('../lib/voice.js');

test('same scope, no write: same object', () => withTestBrand(() => {
  assert.equal(brandCtx(), brandCtx());
}));

test('a write in the same scope is seen', () => withTestBrand(() => {
  const before = brandCtx();
  saveKitGroup(B(), 'market', { ...TESTBRAND_KIT.market, place: 'Bonn' });
  assert.notEqual(brandCtx(), before);
  assert.equal(brandCtx().market.place, 'Bonn');
  saveKitGroup(B(), 'market', TESTBRAND_KIT.market);
}));

test('a new withBrand scope reads again', async () => {
  const id = await withTestBrand(() => B());
  const a = withBrand(id, () => brandCtx());
  const b = withBrand(id, () => brandCtx());
  assert.notEqual(a, b);
});

test('the voice WeakMap hits', () => withTestBrand(() => {
  assert.equal(PRONOUNCE(brandCtx()), PRONOUNCE(brandCtx()));
}));
