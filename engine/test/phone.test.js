// The phone rules (U4, 15 Oct 2026): one phone limit, hover only with a mouse, 16 px fields and 44 px targets on a touch
// screen, field edges at 3:1, a short toast that leaves by itself, the length select with its word. Reads the CSS and
// renders a few pieces; nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-phone-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { flash, flashStays, lengthSelect } = await import('../lib/html.js');
const { ROOT } = await import('../lib/config.js');

const pub = f => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
const CSS = fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.css') && f !== 'fonts.css');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
// every rule with the @media / @container heads around it
function rules(css) {
  css = strip(css);
  const out = [], stack = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') {
      const head = css.slice(start, i).trim();
      if (head.startsWith('@')) stack.push(head);
      else { const end = css.indexOf('}', i); out.push({ sel: head.replace(/\s+/g, ' '), body: css.slice(i + 1, end), at: [...stack] }); i = end; }
      start = i + 1;
    } else if (css[i] === '}') { stack.pop(); start = i + 1; }
    else if (css[i] === ';' && css.slice(start, i).trim().startsWith('@')) start = i + 1;
  }
  return out;
}
const touch = at => at.some(a => /pointer: coarse/.test(a));

test('one phone limit: under 768 px (max-width: 767px), in the CSS and in the scripts', () => {
  for (const f of [...CSS, 'posting.js', 'app.js']) {
    const s = pub(f);
    assert.doesNotMatch(s, /(@media|@container|matchMedia\()[^{;]*\((max|min)-width:\s*(720|721|640)px/, `${f} uses an old phone width`);
  }
  const all = CSS.map(pub).join('\n');
  assert.ok((all.match(/max-width: 767px\)/g) || []).length > 20, 'the phone rules sit under 767 px');
});

test('hover only with a mouse; a tap shows :active, which iOS draws once the page listens for touches', () => {
  for (const f of CSS) {
    for (const r of rules(pub(f)).filter(r => /:hover/.test(r.sel))) {
      assert.ok(r.at.some(a => /hover: hover/.test(a)), `${f}: "${r.sel}" is outside (hover: hover)`);
    }
  }
  assert.match(pub('app.js'), /addEventListener\('touchstart', \(\) => \{\}, \{ passive: true \}\)/);
});

test('every field is 16 px on a touch screen', () => {
  const r = rules(pub('style.css')).find(r => touch(r.at) && /^input:not\(.*\), select, textarea$/.test(r.sel));
  assert.ok(r, 'the touch rule for fields');
  assert.match(r.body, /font-size: 16px !important/);
  assert.match(r.sel, /\[type=checkbox\].*\[type=radio\]/, 'ticks and radios are not text fields');
  assert.match(strip(pub('style.css')), /input, select, textarea \{[^}]*font: 16px\/1\.4 var\(--font-body\)/, 'and 16 px by default');
});

test('the edge of a field, a tick and a secondary button is a grey at 3:1 or more on every surface', () => {
  const theme = pub('theme.css');
  const pct = /--line-field: oklch\(([\d.]+)% 0 0\);/.exec(theme)?.[1];
  const L = Number(pct) / 100;
  assert.ok(L > 0.4 && L < 0.7, 'a mid grey, never black');
  const lum = l => l ** 3; // an achromatic OKLCH lightness: its linear sRGB value is L³, which is its luminance
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  for (const [name, bg] of [['white', 1], ['paper', 0.964], ['surface-2', 0.978], ['sunken', 0.945]]) {
    assert.ok(ratio(lum(L), lum(bg)) >= 3, `${name}: ${ratio(lum(L), lum(bg)).toFixed(2)}:1`);
  }
  const css = strip(pub('style.css'));
  assert.match(css, /input, select, textarea \{[^}]*border: 1px solid var\(--line-field\)/, 'fields');
  assert.match(css, /button, \.button \{[^}]*border: 1px solid var\(--line-field\)/, 'secondary buttons');
  assert.equal((css.match(/border: 1\.5px solid var\(--line-field\)/g) || []).length, 2, 'both tick boxes');
  // DESIGN.md mirrors theme.css
  const design = fs.readFileSync(path.join(ROOT, '..', 'DESIGN.md'), 'utf8');
  assert.ok(design.includes(`line-field: "oklch(${pct}% 0 0)"`), 'DESIGN.md has the same edge');
});

test('44 px targets on a touch screen, the six of the UI analysis among them', () => {
  const style = rules(pub('style.css')).filter(r => touch(r.at));
  const has = (sel, prop) => style.some(r => (r.sel === sel || r.sel.split(', ').includes(sel)) && prop.test(r.body));
  for (const sel of ['.subnav.tabs a', '.sv-bar .button', '.look-toast button', 'details > summary', 'label.check']) assert.ok(has(sel, /min-height: 44px/), sel);
  assert.ok(has('.chips a', /min-width: 44px/), '.chips a');
  assert.ok(has('.flash-x::after', /inset: -8px/), 'the toast\'s ×: 28 + 16');
  assert.ok(has('.tbl td a:not(.button)::after', /inset: -13px -4px/), 'a link in a table');
  assert.ok(has('main input[type="checkbox"]:not(.ck input, .ck-demo, label input)', /width: 44px; height: 44px; margin: -13px -9px -13px -13px; border: 13px solid transparent/),
    'a tick on its own: 44 px, laid out as its 18 px box');
  // .live-note button is a text button: button.link draws its 44 px around it
  assert.ok(has('button.link::after', /inset: -12px -4px/), 'a text button');
  const posting = rules(pub('posting.css')).filter(r => touch(r.at));
  assert.ok(posting.some(r => /\.q-plan summary/.test(r.sel) && /\.q-acts \.button/.test(r.sel) && /min-height: 44px/.test(r.body)), '.q-plan summary, .q-acts');
  // a laptop keeps its sizes: the 32-40 px rules are still there, outside the touch rules
  assert.ok(rules(pub('style.css')).some(r => r.sel === '.subnav.tabs a' && !touch(r.at) && /min-height: 32px/.test(r.body)));
});

test('a toast leaves by itself, numbers or not; it stays when it asks for something or is long', () => {
  for (const t of ['#18 is for Alina.', 'Saved: 14 Oct, 23 downloads.', '1 save is back.', 'Started. The page updates by itself.', 'Linked. The first metrics were pulled.',
    '#72 is archived. It waits under Archived, where Restore brings it back.']) assert.equal(flashStays(t), false, t);
  for (const t of ['Sprint created. Check the rules and lock them before the test.', 'Rules v3 are locked. Next: generate the concepts.', 'Added. Send them their personal link.',
    'Labelling 3 saves, one at a time. Refresh in a minute.', 'Demo: the draft is posted. Link the post below.',
    'Making it for FeedMe. Claude is writing the words, then it renders. The page updates by itself.']) assert.equal(flashStays(t), true, t);
  const short = String(flash({ query: { ok: '#18 is for Alina.' } }));
  assert.match(short, /^<div class="flash ok " role="status">#18 is for Alina\.<\/div>$/);
  const asks = String(flash({ query: { ok: 'Added. Send them their personal link.' } }));
  assert.match(asks, /class="flash ok stays"/);
  assert.match(asks, /<button type="button" class="flash-x" aria-label="Close">×<\/button>/);
  assert.match(String(flash({ query: { err: 'Not a TikTok link.' } })), /class="flash bad " role="alert"/, 'errors stay in the page');
});

test('the length select has its word on screen', () => {
  const s = String(lengthSelect([8, 10, 15], 10));
  assert.equal(s, '<label class="inline">Length <select name="duration"><option value="8" >8 s</option><option value="10" selected>10 s</option><option value="15" >15 s</option></select></label>');
});
