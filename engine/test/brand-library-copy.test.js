// Library copy names the active brand (PR2b task 9): the Radar offer question, the Brand brain's ledes and labels, the
// campaign merch slot, the Spyglass hints, the drop code error, the carousel title and the "mascot fits" pill. Brand 1's
// words are pinned; Test Brand (no mascot) gets its own name and no brand 1 word.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-library-copy-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const anatomy = await import('../lib/anatomy.js');
const view = await import('../lib/brandview.js');
const campaigns = await import('../lib/campaigns.js');
const library = await import('../lib/library.js');
const drops = await import('../lib/drops.js');
const adapt = await import('../lib/adapt.js');
const carousel = await import('../lib/carousel.js');
const { run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { findForbidden } = await import('./brand1-words.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const copy = () => JSON.stringify({
  spec: anatomy.spec(),
  groups: view.GROUPS.map(g => [g.name, g.lede]),
  places: ['Positioning', 'Code: mascot', 'Offer: what only X does'].map(s => view.place(s, '').name),
  slots: campaigns.SLOTS.map(s => [s.sub, s.what]),
  notes: Object.values(library.PATTERN_NOTES),
});

test('brand 1 keeps its words', () => {
  const c = copy();
  assert.match(c, /FeedMe runs none; competitors do/);
  assert.match(c, /What FeedMe is, and who it would be as a person\./);
  assert.match(c, /BLOB, recurring formats, colours, fonts and the end clip\./);
  assert.match(c, /"Only FeedMe"/);
  assert.match(c, /A drop, unlocked by a code from the FeedMe app/);
  assert.match(c, /For FeedMe: only the sign-up voucher/);
  assert.deepEqual(view.splitSource('X. (Source: FeedMe Brand deck.)').from, ['Brand deck']);
  assert.throws(() => drops.fromCampaign(1, { product: 'x', headline: 'h' }), /Type the code the FeedMe app shows/);
  assert.match(String(adapt.tags({ mascot: true })), /BLOB fits/);
});

test('Test Brand: its own name, no mascot word, no brand 1 word', () => withTestBrand(() => {
  const c = copy();
  assert.deepEqual(findForbidden(c), []);
  assert.match(c, /Test Brand runs none; competitors do/);
  assert.match(c, /What Test Brand is, and who it would be as a person\./);
  assert.match(c, /Recurring formats, colours, fonts and the end clip\./, 'no mascot in the look lede');
  assert.match(c, /"Only Test Brand"/);
  assert.match(c, /A drop, unlocked by a code from the Test Brand app/);
  assert.match(c, /For Test Brand: real people by default/);
  assert.equal(view.place('Code: mascot').name, 'Mascot', 'no mascot: the entry keeps its own plain name');
  assert.deepEqual(view.splitSource('X. (Source: Test Brand deck.)').from, ['deck']);
  assert.throws(() => drops.fromCampaign(1, { product: 'x', headline: 'h' }), /Type the code the Test Brand app shows/);
  const pills = String(adapt.tags({ mascot: true, source: 'chat' }));
  assert.deepEqual(findForbidden(pills), []);
  assert.doesNotMatch(pills, /fits/, 'no mascot, no "fits" pill');
}));

test('Test Brand carousel title names the brand', () => withTestBrand(async () => {
  const { B } = await import('../lib/brand-context.js');
  run(`INSERT INTO radar_items (brand_id, id, url, platform, why, analysis, analysis_status) VALUES (?, 9001, 'https://www.tiktok.com/@m/photo/1', 'tiktok', 'w', ?, 'done')`,
    B(), JSON.stringify({ format_name: 'Mystery Dump Carousel' }));
  const id = carousel.create({ radarItemId: 9001, count: 2 });
  const row = (await import('../lib/production.js')).get(id);
  assert.equal(row.title, 'Mystery Dump Carousel, Test Brand version');
  assert.deepEqual(findForbidden(row.title), []);
}));
