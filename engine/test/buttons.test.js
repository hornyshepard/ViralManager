// Buttons have two heights (U6, step 4, 19 Oct 2026): 40 px, and .small 32 px, both 44 px on a touch screen; the primary is 44 px
// on every screen (its 2 px Spectrum ring wraps the same 40 px). No 34, 36, 38, 42 or 46 px button. Reads the CSS. Nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'engine-buttons-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { ROOT } = await import('../lib/config.js');

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = css => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const CSS = fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.css') && !['theme.css', 'fonts.css'].includes(f));

test('the two heights: 40 px, and .small 32 px; 44 px on a touch screen; the primary 44 px', () => {
  const css = rules(read('public/style.css'));
  const one = (sel, re) => assert.ok(css.some(r => r.sel === sel && re.test(r.body)), `${sel}: ${re}`);
  one('button, .button', /min-height: 40px/);
  one('button.small, .button.small', /min-height: 32px/);
  one('button, .button, button.small, .button.small', /min-height: 44px/);
  one('button.primary, .button.primary', /min-height: 44px/);
});

test('no button of its own height: nothing at 34, 35, 36, 38, 42 or 46 px; one close button for both viewers', () => {
  for (const f of CSS) assert.doesNotMatch(strip(read(`public/${f}`)), /(^|[^-a-z])(min-)?height: (34|35|36|38|42|46)px/m, f);
  const css = rules(read('public/style.css'));
  assert.ok(css.some(r => r.sel === '.sv-close, .av-close' && /width: 40px; height: 40px/.test(r.body)), 'one size for both');
  assert.ok(!rules(read('public/library.css')).some(r => r.sel === '.av-close' && /width|height/.test(r.body)), 'the ad viewer does not size its own');
  assert.ok(!css.some(r => r.sel === '.sv-bar .button'), 'the slide bar uses .small, not a size of its own');
  assert.match(read('routes/carousels.js'), /class="button small" href="\/productions\/\$\{p\.id\}\/file\/\$\{zip\.k\}/);
});

test('a toast does not size its buttons, and the Brand brain\'s edit button is the small button', () => {
  assert.ok(!rules(read('public/style.css')).some(r => r.sel === '.toast button' && /min-height/.test(r.body)));
  assert.equal(rules(read('public/brand.css')).find(r => r.sel === '.bb-head .bb-edit-btn')?.body.trim(), 'margin-left: auto;', 'only its place, no size');
  assert.match(read('routes/brand.js'), /class="button small bb-edit-btn"/);
});
