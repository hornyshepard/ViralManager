// The one spend cap (lib/spend.js guard) at its edges, for brands made by lib/brand-create.js: spend at the cap stops
// text and any media with a cost, a cent under it lets text run, an archived brand spends nothing, and two brands
// never share a cap.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-spend-cap-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { db, run } = await import('../lib/db.js');
const spend = await import('../lib/spend.js');
const bc = await import('../lib/brand-create.js');
after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let owner = 0, n = 0;
// A fresh brand with cap 10 and `spent` USD of text this month.
function brand(spent, cap = 10) {
  owner ||= Number(run(`INSERT INTO users (name, role, api_token, created_at) VALUES ('Owner', 'member', 'tok-cap-owner', CURRENT_TIMESTAMP)`).lastInsertRowid);
  const { id } = bc.createBrand({ slug: `capco-${++n}`, name: `Cap Co ${n}`, capUsd: cap, ownerUserId: owner });
  if (spent) run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (?, 'seed', 'any/model', ?)`, id, spent);
  assert.ok(Math.abs(spend.brandMonth(id).total - spent) < 1e-9);
  return id;
}
const refused = (fn, kind = 'brand') => assert.throws(fn, e => e instanceof spend.SpendCapError && e.kind === kind);

test('spend equal to the cap refuses text', () => {
  const id = brand(10);
  refused(() => spend.guard('text', 0, id));
});

test('spend equal to the cap refuses media with a cost and passes media with none', () => {
  const id = brand(10);
  refused(() => spend.guard('media', 0.01, id));
  assert.doesNotThrow(() => spend.guard('media', 0, id));
});

test('spend a cent under the cap allows text', () => {
  assert.doesNotThrow(() => spend.guard('text', 0, brand(9.99)));
});

test('media that would pass the cap is refused', () => {
  refused(() => spend.guard('media', 1.5, brand(9)));
});

test('an archived brand is refused even with no cap of its own', () => {
  const id = brand(0);
  spend.setLimits(id, { cap: null });
  bc.archiveBrand(id);
  assert.throws(() => spend.guard('text', 0, id), e => e instanceof spend.SpendCapError && e.kind === 'archived' && /archived; it does not spend/.test(e.message));
  refused(() => spend.guard('media', 0, id), 'archived');
  bc.restoreBrand(id);
  assert.doesNotThrow(() => spend.guard('text', 0, id));
});

test('two brands do not share a cap', () => {
  const a = brand(10), b = brand(1);
  refused(() => spend.guard('text', 0, a));
  assert.doesNotThrow(() => spend.guard('text', 0, b));
});
