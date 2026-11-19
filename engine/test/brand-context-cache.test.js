import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

const { withTestBrand, TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
const { withBrand, B } = await import('../lib/brand-context.js');
const { db, run } = await import('../lib/db.js');
const { brandCtx, getBrandContext, saveKitGroup } = await import('../lib/brand-kit-store.js');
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
  const [a1, a2] = withBrand(id, () => [brandCtx(), brandCtx()]);
  assert.equal(a1, a2);
  const b = withBrand(id, () => brandCtx());
  assert.notEqual(b, a1);
});

test('another brand in the same scope gets its own context', () => withTestBrand(() => {
  const other = Number(run('INSERT INTO brands (slug, name, timezone) VALUES (?, ?, ?)', 'cache-other', 'Cache Other', null).lastInsertRowid);
  saveKitGroup(other, 'market', { ...TESTBRAND_KIT.market, place: 'Lyon' });
  const mine = getBrandContext(B());
  const theirs = getBrandContext(other);
  assert.notEqual(theirs, mine);
  assert.equal(theirs.core.id, other);
  assert.equal(theirs.market.place, 'Lyon');
  assert.equal(getBrandContext(B()), mine);
}));

test('another connection in the same scope reads for itself', () => withTestBrand(() => {
  const conn2 = new DatabaseSync(db.location());
  try {
    const mine = getBrandContext(B());
    // same total_changes() on both connections, so only the connection check can tell them apart
    const n = (c) => c.prepare('SELECT total_changes() AS n').get().n;
    conn2.exec('CREATE TEMP TABLE pad (x)');
    while (n(conn2) < n(db)) conn2.exec('INSERT INTO pad VALUES (1)');
    assert.equal(n(conn2), n(db));
    const viaTwo = getBrandContext(B(), conn2);
    assert.notEqual(viaTwo, mine);
    assert.equal(viaTwo.market.place, mine.market.place);
  } finally { conn2.close(); }
}));

test('a rolled-back write is never served from the cache', () => withTestBrand(() => {
  const before = brandCtx();
  db.exec('BEGIN');
  try {
    saveKitGroup(B(), 'market', { ...TESTBRAND_KIT.market, place: 'Bonn' });
    assert.equal(brandCtx().market.place, 'Bonn');
  } finally { db.exec('ROLLBACK'); }
  assert.equal(brandCtx().market.place, before.market.place);
}));

test('the voice WeakMap hits', () => withTestBrand(() => {
  assert.equal(PRONOUNCE(brandCtx()), PRONOUNCE(brandCtx()));
}));
