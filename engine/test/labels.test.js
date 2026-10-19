// Labels are two components, not eleven (U6, step 3, 19 Oct 2026): a .pill says something and cannot be pressed (a state, a
// count, a tag, a source; .media sits on a picture); a .chip is pressed (a filter; also an <a> in .chips). Reads the CSS and
// the routes. Nothing is paid. (.look-chip is the look picker's own tile, drawn in the look's font: not a label.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-labels-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { ROOT } = await import('../lib/config.js');
const { chip } = await import('../lib/html.js');

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = css => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const CSS = fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.css') && !['theme.css', 'fonts.css'].includes(f));
const SOURCES = [...fs.readdirSync(path.join(ROOT, 'routes')).map(f => `routes/${f}`), 'lib/html.js', ...CSS.map(f => `public/${f}`), 'public/app.js'];

test('the old copies are gone: no .bb-pill, .bb-tag, .ai-pill, .r-tag, .cta-chip, .fchip or .badge anywhere', () => {
  for (const f of SOURCES) assert.doesNotMatch(read(f), /\bbb-pill|\bbb-tag|\bai-pill|\br-tag|\bcta-chip|\bfchip|class="[^"]*\bbadge\b/, f);
  for (const f of CSS) assert.doesNotMatch(read(`public/${f}`), /\.badge\b/, f);
});

test('.pill: 24 px, a dot and a word for a state, a link keeps no underline, .media sits on a picture', () => {
  const css = rules(read('public/style.css'));
  const body = sel => css.find(r => r.sel === sel)?.body || '';
  assert.match(body('.pill'), /min-height: 24px/);
  assert.match(body('.pill'), /border-radius: var\(--r-pill\)/);
  assert.match(body('.pill.ok::before, .pill.bad::before, .pill.warn::before'), /border-radius: 50%/);
  assert.match(body('a.pill'), /text-decoration: none/);
  assert.match(css.filter(r => r.sel === '.pill.media').map(r => r.body).join(' '), /background: oklch\(100% 0 0 \/ \.92\);[^]*box-shadow: var\(--card-ring\)/, 'light glass white over a picture, never black');
  assert.equal(String(chip('ok', '5 ready')), '<span class="pill ok">5 ready</span>');
});

test('.chip: 32 px (44 on a touch screen), the chosen one white with a ring, one rule for .chips a too', () => {
  const css = rules(read('public/style.css'));
  const body = sel => css.find(r => r.sel === sel)?.body || '';
  assert.match(body('.chip, .chips a'), /min-height: 32px/);
  assert.match(body('.chip.on, .chips a.on'), /background: var\(--white\);[^}]*color: var\(--ink\);[^}]*box-shadow: var\(--ring-inset-strong\)/);
  assert.ok(css.some(r => r.sel === '.seg a, .chip, .chips a' && /min-height: 44px/.test(r.body)), '44 px on a touch screen');
  assert.match(read('routes/patterns-view.js'), /<a class="chip on" href=/, 'a filter that is on, that removes itself');
});

test('the pages use them: the demo link, the Brand brain, a picture\'s label, the design page', () => {
  assert.match(read('lib/html.js'), /<a class="pill warn demo-chip" href="\/connect"/);
  assert.match(read('routes/radar.js'), /<span class="pill media">IG<\/span>/);
  assert.match(read('routes/characters-view.js'), /<span class="pill media">AI-generated<\/span>/);
  assert.match(read('routes/units.js'), /<span class="pill media">\$\{slideCount\(x\.p\)\} slides · preview<\/span>/);
  assert.match(read('routes/brand.js'), /\{ strong: ' ok', experiment: ' tint' \}\[t\.strength\]/, 'a precedent\'s strength is a tone of the one pill');
});
