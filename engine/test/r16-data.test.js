// The native share (PR3 Task 15): of the pieces made in the last 30 days, the share that is not in the brand look,
// against the kit's target (content.native_share). No piece is an honest "no pieces yet", never 0%.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-r16-data-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { run } = await import('../lib/db.js');
await import('../lib/production.js');   // the productions.branding column
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const { nativeShare, liveData } = await import('../lib/r16-data.js');

let T;
before(async () => { T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B()); });
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('no piece yet: the target, no share, zero pieces', () => {
  assert.deepEqual(nativeShare(getBrandContext(T)), { target: 0.5, actual: null, pieces: 0 });
});

test('10 pieces in the last 30 days, 1 branded: 0.9 native against a target of 0.5', async () => {
  const add = (branding, ago) => run(`INSERT INTO productions (brand_id, kind, title, status, branding, created_at) VALUES (?, 'generate', 'p', 'done', ?, datetime('now', ?))`, T, branding, `-${ago} days`);
  add('branded', 1);
  for (let i = 0; i < 4; i++) add('human', 2 + i);
  for (let i = 0; i < 4; i++) add('light', 3 + i);
  add(null, 5);                 // no branding stored: the default, light
  add('branded', 40);           // older than 30 days: not counted
  run(`INSERT INTO productions (brand_id, kind, title, status, branding) VALUES (1, 'generate', 'other brand', 'done', 'branded')`);
  assert.deepEqual(nativeShare(getBrandContext(T)), { target: 0.5, actual: 0.9, pieces: 10 });
  const live = await withTestBrand(() => liveData({ brandId: T }));
  assert.deepEqual(live.nativeShare, { target: 0.5, actual: 0.9, pieces: 10 });
});
