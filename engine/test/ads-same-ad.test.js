// Phase 6, fix F1 (CLEANUP-PHASE6-2026-12-09): the ads cap counts one ad once. An experiment's ad arm whose days are
// typed (vetto_save_day) and the same ad imported from Ads Manager (paid_ad_days) were both added to the month. An arm
// now says which imported ad it is (its ad: "platform:ad id"); for that ad and day the larger of the two counts, never
// both. An arm that names no ad keeps counting next to every imported ad: Vetto cannot know they are the same ad, and
// the money gate never undercounts.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ads-same-ad-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });

await import('../server.js');
const { run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { withBrand } = await import('../lib/brand-context.js');
const spend = await import('../lib/spend.js');
const ex = await import('../lib/experiments.js');
await import('../lib/paid.js');

let T;
const inBrand = fn => withBrand({ id: T, slug: 'testbrand', name: 'Test Brand' }, fn);
const day = new Date().toISOString().slice(0, 10);
const reset = () => {
  for (const t of ['experiment_days', 'experiment_arms', 'experiments', 'paid_ad_days']) run(`DELETE FROM ${t} WHERE brand_id = ?`, T);
  return Number(run(`INSERT INTO experiments (brand_id, name) VALUES (?, 'Same ad')`, T).lastInsertRowid);
};
const imported = (adId, usd, { source = 'import', on = day } = {}) => run(`INSERT INTO paid_ad_days (brand_id, platform, ad_id, day, objective, spend, source)
  VALUES (?, 'tiktok', ?, ?, 'traffic', ?, ?)`, T, adId, on, usd, source);

before(async () => { T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B()); });

test('an arm that names its imported ad: that ad counts once a day, the larger of the two', () => inBrand(() => {
  const e = reset();
  const a = ex.addArm(e, { label: 'A', kind: 'ad', ad: 'tiktok:111' });
  assert.equal(a.ad_key, 'tiktok:111');
  ex.saveDay(a.id, { day, spend: 10 });
  imported('111', 10);
  const m = spend.adsMonth();
  assert.equal(m.total, 10, 'the same ad, typed and imported, counts once');
  assert.deepEqual(m.parts, { experiments: 10, imported: 10, same_ad: 10 });
  // the two disagree: the larger counts, never the smaller
  ex.saveDay(a.id, { day, spend: 12 });
  assert.equal(spend.adsMonth().total, 12);
  run(`UPDATE paid_ad_days SET spend = 15 WHERE brand_id = ? AND ad_id = '111'`, T);
  assert.equal(spend.adsMonth().total, 15);
  // the guard reads the same number
  spend.setLimits(T, { adsCap: 20 });
  try {
    assert.doesNotThrow(() => spend.guardAds(5));
    assert.throws(() => spend.guardAds(6), spend.SpendCapError);
  } finally { spend.setLimits(T, { adsCap: null }); }
}));

test('an arm with no ad named keeps counting next to an imported ad of the same day and amount', () => inBrand(() => {
  const e = reset();
  const a = ex.addArm(e, { label: 'A', kind: 'ad' });
  assert.equal(a.ad_key, null);
  ex.saveDay(a.id, { day, spend: 10 });
  imported('111', 10);
  assert.equal(spend.adsMonth().total, 20, 'not known to be the same ad: both count');
}));

test('only the named ad on the same day is matched; other ads, other days and demo rows are not', () => inBrand(() => {
  const e = reset();
  const a = ex.addArm(e, { label: 'A', kind: 'ad', ad: 'tiktok:111' });
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  ex.saveDay(a.id, { day, spend: 10 });
  imported('222', 7);                                   // another ad
  if (yesterday.slice(0, 7) === day.slice(0, 7)) {
    imported('111', 4, { on: yesterday });              // the same ad, another day (no arm day): counts
    assert.equal(spend.adsMonth().total, 21);
    run(`DELETE FROM paid_ad_days WHERE brand_id = ? AND day = ?`, T, yesterday);
  }
  assert.equal(spend.adsMonth().total, 17);
  imported('111', 10, { source: 'demo' });              // a demo row is never spend, and matches nothing
  assert.equal(spend.adsMonth().total, 17);
}));

test('two arms that name the same ad: their sum against the import, so nothing is taken away twice', () => inBrand(() => {
  const e = reset();
  const a = ex.addArm(e, { label: 'A', kind: 'ad', ad: 'tiktok:111' });
  assert.throws(() => ex.addArm(e, { label: 'B', kind: 'ad', ad: 'tiktok:111' }), /already the ad of another arm/);
  // a stopped arm frees its ad; its days still count
  ex.saveDay(a.id, { day, spend: 6 });
  ex.stopArm(a.id);
  const b = ex.addArm(e, { label: 'B', kind: 'ad', ad: 'tiktok:111' });
  ex.saveDay(b.id, { day, spend: 6 });
  imported('111', 10);
  assert.equal(spend.adsMonth().total, 12, 'the arms say 12, the import 10: the larger, 12');
}));

test('an ad is "platform:ad id"; anything else is refused before the arm is made', () => inBrand(() => {
  const e = reset();
  assert.throws(() => ex.addArm(e, { label: 'A', kind: 'ad', ad: '111' }), /platform:ad id/);
  assert.throws(() => ex.addArm(e, { label: 'A', kind: 'organic', ad: 'tiktok:111' }), /Only an ad arm/);
  assert.equal(ex.addArm(e, { label: 'A', kind: 'ad', ad: ' TikTok:111 ' }).ad_key, 'tiktok:111');
}));
