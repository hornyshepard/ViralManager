// Tabs are two components, not six (U6, step 2, 19 Oct 2026): .tabs (the pages of one thing, a line under the current one)
// and .seg (a choice on a grey track, a white thumb with an indigo ring; .seg.sticky is the table of contents of a long
// page). Reads the CSS and the routes. Nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'engine-tabs-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { ROOT } = await import('../lib/config.js');
const { tabs } = await import('../lib/html.js');

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = css => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const CSS = fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.css') && !['theme.css', 'fonts.css'].includes(f));
const SOURCES = [...fs.readdirSync(path.join(ROOT, 'routes')).map(f => `routes/${f}`), 'lib/html.js', ...CSS.map(f => `public/${f}`), 'public/app.js'];

test('the old copies are gone: no .fb-tabs, .fb-seg, .posting-tabs or .subnav anywhere', () => {
  for (const f of SOURCES) assert.doesNotMatch(read(f), /fb-tabs|fb-seg|posting-tabs|\bsubnav\b/, f);
});

test('.tabs: a line under the current one in indigo, a count in muted figures, 44 px tall', () => {
  const css = rules(read('public/style.css'));
  const body = sel => css.find(r => r.sel === sel)?.body || '';
  assert.match(body('.tabs a'), /min-height: 44px/);
  assert.match(body('.tabs a[aria-current]::after'), /background: var\(--selected\)/);
  assert.match(body('.tabs .n'), /color: var\(--muted\);[^}]*tabular-nums/);
  assert.match(String(tabs([['/a', 'A'], ['/b', 'B']], '/b')), /^<nav class="tabs" aria-label="Section"><a href="\/a" >A<\/a><a href="\/b" aria-current="page">B<\/a><\/nav>$/);
});

test('.seg: a grey track, a white thumb with an indigo ring, 40 px (44 on a touch screen), counts, a sticky contents', () => {
  const css = rules(read('public/style.css'));
  const body = sel => css.find(r => r.sel === sel)?.body || '';
  assert.match(body('.seg'), /background: var\(--sunken\)/);
  assert.match(body('.seg a'), /min-height: 40px/);
  assert.match(body('.seg a[aria-current]'), /background: var\(--surface\);[^}]*border-color: var\(--selected\)/);
  assert.doesNotMatch(body('.seg a[aria-current]'), /var\(--ink\)\s*;?\s*(\}|$)|background: var\(--ink\)/, 'the chosen one is indigo, never an ink ring');
  assert.match(body('.seg.sticky'), /position: sticky; top: calc\(var\(--bar-h\) \+ var\(--g1\)\)/, 'held under the bar, not behind it');
  assert.ok(css.some(r => r.sel === '.seg:has(.n):not(.sticky) a' && /min-height: 56px/.test(r.body)), 'tiles with counts on a phone');
  assert.ok(css.some(r => r.sel === '.seg.sticky' && /position: static/.test(r.body)), 'a phone does not hold it');
});

test('the pages use them: the idea page, Posting, the filter of ideas, the anchors of a long page', () => {
  assert.match(read('routes/ideas.js'), /<nav class="seg" aria-label="Show">/);
  assert.match(read('routes/ideas.js'), /<nav class="tabs" aria-label="This idea">/);
  assert.match(read('routes/posting.js'), /<nav class="tabs" aria-label="Section">/);
  for (const f of ['routes/units.js', 'routes/library.js', 'routes/sprints.js']) assert.match(read(f), /<nav class="seg sticky" aria-label="Sections">/, f);
  assert.match(read('public/app.js'), /\.tabs a\[aria-current\], \.seg a\[aria-current\]/, 'the current one scrolls into view on a phone');
});
