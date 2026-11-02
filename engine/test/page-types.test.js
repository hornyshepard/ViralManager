// Page types (rebrand stage 0a, 2 Nov 2026; .claude/board/ROUND16-PAGE-SYSTEM.md §3): every page route of
// lib/space-pages.js has one of the twelve types A–L, or is a machine path with no page; Customize is only on A–E.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGES, TYPES, MACHINE, PAGE_TYPES, CUSTOMIZABLE, pageType, pageRoute, TAB_OF } from '../lib/space-pages.js';

test('every page route has a type, or is a machine path; no type is unknown', () => {
  const routes = Object.values(PAGES).flat();
  const missing = routes.filter(r => !TYPES[r] && !MACHINE.includes(r));
  assert.deepEqual(missing, [], `routes with no page type: ${missing.join(', ')}`);
  for (const [r, t] of Object.entries(TYPES)) assert.ok(PAGE_TYPES[t], `${r}: ${t} is one of A–L`);
  for (const r of MACHINE) assert.ok(!TYPES[r], `${r} is a machine path, not a page`);
  // the base pages are the space dashboards
  for (const r of ['/', '/core', '/lens', '/studio', '/signal', '/stage', '/atlas']) assert.equal(TYPES[r], 'A', r);
  // the tabs an adjacent page names exist as routes
  for (const [r, tab] of Object.entries(TAB_OF)) { assert.ok(TYPES[r], r); assert.ok(TYPES[tab], tab); }
});

test('Customize shows only on page types A to E', () => {
  assert.deepEqual([...CUSTOMIZABLE].sort(), ['A', 'B', 'C', 'D', 'E']);
  for (const t of 'FGHIJKL') assert.ok(!CUSTOMIZABLE.has(t), t);
});

test('a path finds its route and its type', () => {
  assert.equal(pageRoute('/radar/12'), '/radar/:id');
  assert.equal(pageRoute('/radar/patterns'), '/radar/patterns');
  assert.equal(pageRoute('/characters/put'), '/characters/put');
  assert.equal(pageRoute('/units/7/ad-plan'), '/units/:id/ad-plan');
  assert.equal(pageType('/radar/12'), 'E');
  assert.equal(pageType('/productions/3'), 'G');
  assert.equal(pageType('/batches/calendar'), 'D');
  assert.equal(pageType('/sprints/new'), 'F');
});
