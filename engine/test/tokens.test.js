// Shadows and layers are tokens (U6, step 5, 19 Oct 2026): the rings that repeat are --card-ring, --ring-inset, --ring-inset-strong
// and --ring-tint; the layers are one ladder of --z-* in theme.css, in order. No number above 2 for a z-index anywhere else.
// Reads the CSS. Nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'engine-tokens-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { ROOT } = await import('../lib/config.js');

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.css') && !['theme.css', 'fonts.css'].includes(f));

test('the layers are one ladder in theme.css, from low to high, and the CSS uses the names', () => {
  const theme = strip(read('public/theme.css'));
  const ladder = [...theme.matchAll(/--z-([a-z-]+): (\d+);/g)].map(m => [m[1], Number(m[2])]);
  assert.deepEqual(ladder.map(l => l[0]), ['sticky', 'save', 'note', 'groups', 'bar', 'preview', 'dock', 'menu', 'menu-top', 'toast', 'portal', 'skip']);
  assert.deepEqual(ladder.map(l => l[1]), [...ladder.map(l => l[1])].sort((a, b) => a - b), 'in order, lowest first');
  assert.equal(new Set(ladder.map(l => l[1])).size, ladder.length, 'no two names share a number');
  const z = Object.fromEntries(ladder);
  assert.ok(z.toast > z.menu && z.menu > z.dock && z.dock > z.preview && z.preview > z.bar && z.bar > z.sticky, 'a toast over a menu over the floating bar over the preview over the bar');
  for (const f of CSS) {
    const css = strip(read(`public/${f}`));
    assert.doesNotMatch(css, /z-index:\s*(?:[3-9]|\d{2,})\s*[;}]/, `${f}: a layer is a name, --z-*`);
    for (const m of css.matchAll(/z-index:\s*var\(--z-([a-z-]+)\)/g)) assert.ok(m[1] in z, `${f}: --z-${m[1]} is on the ladder`);
  }
});

test('the rings that repeat are tokens: none of them is typed by hand in a rule any more', () => {
  const theme = strip(read('public/theme.css'));
  for (const [name, value] of [['card-ring', '0 0 0 1px var(--line)'], ['ring-inset', 'inset 0 0 0 1px var(--line)'], ['ring-inset-strong', 'inset 0 0 0 1px var(--line-strong)']]) {
    assert.match(theme, new RegExp(`--${name}: ${value.replace(/[()]/g, '\\$&')};`), name);
  }
  assert.match(strip(read('public/brand.css')), /--ring-tint: inset 0 0 0 1px var\(--bb-tint-line\);/);
  for (const f of CSS) {
    assert.doesNotMatch(strip(read(`public/${f}`)), /box-shadow:\s*(?:inset 0 0 0 1px var\(--(?:line|line-strong|bb-tint-line)\)|0 0 0 1px var\(--line\))\s*[;}]/, `${f}: use the ring token`);
  }
});
