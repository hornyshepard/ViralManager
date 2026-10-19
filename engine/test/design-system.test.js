// The visual system of Option B (8 Oct 2026, theme.css): six type sizes, an 8 px grid, three corner values, one data
// colour; Spectrum only on the primary action and the menu's current place; the chosen state is indigo, never black;
// a hidden label stays inside its table; "Skip to content" first. Reads the CSS and one rendered page. Nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-system-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { page, avatar, info, chip, stepBar, undoToast } = await import('../lib/html.js');
const { ROOT } = await import('../lib/config.js');

const pub = f => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = css => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));

test('the tokens: six sizes, the 8 px grid, three corners, one data colour', () => {
  const theme = pub('theme.css');
  for (const [t, v] of [['--t-12', '12px/16px'], ['--t-14', '14px/20px'], ['--t-16', '16px/24px'], ['--t-20', '20px/28px'], ['--t-28', '28px/36px'], ['--t-40', '40px/44px']]) {
    assert.match(theme, new RegExp(`${t}: \\d+ ${v}`), `${t} is ${v}`);
  }
  for (const [g, px] of [['--g1', 8], ['--g2', 16], ['--g3', 24], ['--g4', 32], ['--g5', 40], ['--g6', 48], ['--g8', 64]]) assert.match(theme, new RegExp(`${g}: ${px}px`));
  assert.match(theme, /--r: 12px; --r-sm: 8px; --r-pill: 999px;/);
  assert.match(theme, /--data: oklch\(58% 0\.11 272\)/);
  // the older size names sit on the same six sizes
  const fs = [...theme.matchAll(/--fs-(?:xs|sm|base|md|lg|xl|2xl|3xl): (\d+)px/g)].map(m => Number(m[1]));
  for (const n of fs) assert.ok([12, 14, 16, 20, 28, 40].includes(n), `${n}px is one of the six sizes`);
});

test('Spectrum only on the primary action and the current place in the menu; the places\' glow is the one picture of it', () => {
  // The interface: the page's one primary action and the current place's line. One exception, chosen by Dumitru
  // (15 Oct 2026): the live glow of the places' preview (public/fx/glow.js), an image in its own slot, whose still
  // picture is a quiet tint over the grey tiles (.d-media::after). Indigo is not counted: it is the focus, the chosen
  // one and a tick.
  const allowed = /^(button\.primary, \.button\.primary|\.nav-link\.on::after|\.topnav a\[aria-current\]::after|\.tabbar a\[aria-current\]::before|\.d-media::after)$/;
  const spectrum = /--v-(spectrum|red|orange|yellow|green|cyan|pink)\b/;
  const files = fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.css') && !['theme.css', 'fonts.css'].includes(f));
  const seen = new Set();
  for (const f of files) {
    for (const r of rules(pub(f)).filter(r => spectrum.test(r.body))) {
      const sel = r.sel.replace(/\s+/g, ' ');
      assert.match(sel, allowed, `${f}: "${r.sel}" uses the Spectrum`);
      seen.add(sel);
    }
  }
  assert.ok(seen.has('.d-media::after'), 'the glow\'s still picture');
  // the live glow: the seven colours live in one script, loaded only by the places' preview
  const glow = pub('fx/glow.js');
  assert.match(glow, /col\(int i\)/);
  assert.match(pub('vetto-fx.js'), /import\(`\.\/fx\/glow\.js/);
  for (const f of ['app.js', 'fx/swap.js', 'fx/cmdk.js', 'fx/undo.js', 'fx/compare.js']) assert.doesNotMatch(pub(f), /glow\.js|\.988,\.114,\.114/, `${f} has no glow`);
});

test('data is solid: no gradient on a bar, a tick or an avatar', () => {
  const css = rules(pub('style.css'));
  const body = sel => css.find(r => r.sel === sel)?.body || '';
  assert.match(body('.bar i'), /background: var\(--data\)/);
  assert.doesNotMatch(body('.avatar-g'), /gradient/);
  assert.doesNotMatch(body('.ck input:checked'), /gradient/);
});

test('the chosen state is indigo, never an ink ring', () => {
  const chosen = rules(pub('style.css')).filter(r => /aria-pressed="true"|:checked|aria-current\]::(after|before)/.test(r.sel) && !/^\.nav-link|^\.topnav|^\.tabbar/.test(r.sel));
  assert.ok(chosen.length > 3);
  for (const r of chosen) assert.doesNotMatch(r.body, /var\(--ink\)\s*;?\s*(\}|$)|3\.5px var\(--ink\)|background: var\(--ink\)/, `"${r.sel}" is drawn in ink`);
  assert.match(pub('theme.css'), /--selected: var\(--v-indigo\)/);
});

test('a hidden label in a table cell stays in its table, and focus is an indigo ring', () => {
  const css = strip(pub('style.css'));
  assert.match(css, /\nth, td \{ position: relative; \}/);
  assert.match(css, /:focus-visible \{ outline: 2px solid var\(--focus-ring\);/);
});

test('"Skip to content" is the first stop, and the avatar is an initial', () => {
  const req = { path: '/radar', user: { id: 1, name: 'Dumitru', role: 'admin' }, query: {} };
  const html = page(req, 'Radar', '<p>x</p>');
  const body = html.slice(html.indexOf('<body'));
  assert.match(body, /^<body[^>]*>\s*<a class="skip" href="#main">Skip to content<\/a>/);
  assert.match(body, /<main id="main" tabindex="-1">/);
  assert.equal(String(avatar('alina')), '<span class="avatar-g" aria-hidden="true">A</span>');
});

test('the shared components: "i", a state chip, steps in words, Undo with a countdown', () => {
  assert.equal(String(info('x', 'What x means', 'Short.')), '<button type="button" class="info" popovertarget="tip-x" aria-label="What x means">i</button><div popover id="tip-x" class="tip" role="tooltip">Short.</div>');
  assert.equal(String(chip('ok', '5 ready')), '<span class="pill ok">5 ready</span>');
  assert.equal(String(chip('green', 'x')), '<span class="pill ">x</span>', 'only the known states');
  const steps = String(stepBar(['Saved', 'Planned', 'Making', 'To post'], 2));
  assert.match(steps, /<li class="done" ><span>Saved<\/span><span class="sr-only"> \(done\)<\/span><\/li>/);
  assert.match(steps, /<li class="now" aria-current="step"><span>Making<\/span><\/li><li class="" ><span>To post<\/span><\/li>/);
  const u = String(undoToast({ text: 'Archived #72', action: '/radar/72/restore', fields: { back: '/radar' } }));
  assert.match(u, /^<div class="undo-toast toast" role="status" data-undo data-seconds="6">/);
  assert.match(u, /<form method="post" action="\/radar\/72\/restore"><input type="hidden" name="back" value="\/radar"><button class="quiet">Undo<\/button><\/form>/);
  const css = strip(pub('style.css'));
  assert.match(css, /\.undo-toast \.count \{[^}]*white-space: nowrap;/, '"6 s" never wraps');
  assert.match(css, /@media \(max-width: 767px\) \{\s*\.toast \{ left: var\(--g2\); right: var\(--g2\);/, 'full width on a phone');
  assert.match(pub('fx/undo.js').slice(0, 300), /Source: .*\(MIT/);
});

// ---------------------------------------------------------------- the detector (U3, 15 Oct 2026; test/design-lint.js)
// What leaves the system today is written in design-baseline.json (kind → file → value → count). Nothing may grow: a new
// hand-typed colour, shadow, layer, corner, text size or space, a loop, hover without a mouse, an old phone width, a
// small control with no touch size, a style in the HTML, a black fill or focus ring fails here, with its file, line and
// what to use instead. When a count goes down the test passes and asks for the baseline to come down with it
// (npm run design:baseline), so the gain stays. A deliberate exception: /* ds-ok: the reason */ on its line.
const lint = await import('./design-lint.js');
const BASELINE = path.join(ROOT, 'test', 'design-baseline.json');
const app = lint.lintApp(ROOT);

test('the detector: nothing that leaves the system grows (test/design-baseline.json)', t => {
  const counts = lint.countOf(app.findings);
  if (process.env.UPDATE_DESIGN_BASELINE) {
    const about = 'What leaves the visual system today (test/design-lint.js), kind → file → value → count. design-system.test.js fails when a '
      + 'count grows. Lower it when you clean something up, raise it only on purpose and say why in the PR: npm run design:baseline --prefix engine.';
    fs.writeFileSync(BASELINE, `${JSON.stringify({ about, totals: lint.totals(counts), excused: app.excused.length, counts }, null, 1)}\n`);
    t.diagnostic(`design-baseline.json written: ${JSON.stringify(lint.totals(counts))}`);
    return;
  }
  const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const { grew, shrank } = lint.compare(base.counts, app.findings);
  if (shrank.length) {
    const note = `The design detector: ${shrank.reduce((n, s) => n + s.was - s.is, 0)} fewer places leave the system (${[...new Set(shrank.map(s => s.kind))].join(', ')}). `
      + 'Keep the gain: npm run design:baseline --prefix engine, and commit test/design-baseline.json.';
    t.diagnostic(note);
  }
  const layers = [...new Set(Object.values(base.counts['z-index'] || {}).flatMap(v => Object.keys(v)))].sort((a, b) => a - b).join(', ');
  const lines = grew.flatMap(g => g.lines.map(f => `  ${f.file}:${f.line}  ${g.kind}  ${f.value}${f.sel ? `  (${f.sel.slice(0, 60)})` : ''}${g.was ? `  [${g.was} → ${g.is}: one of these is new]` : ''}\n    → ${lint.KINDS[g.kind].replace('LAYERS', layers)}`));
  assert.equal(grew.length, 0, `The design detector found ${grew.reduce((n, g) => n + g.is - g.was, 0)} new place(s) that leave the system of DESIGN.md:\n${lines.join('\n')}\n`
    + 'Fix them with the token or class named above. A deliberate exception: /* ds-ok: the reason */ on its line. A change to the system itself: '
    + 'npm run design:baseline --prefix engine, and say why in the PR.');
});

test('ds-ok: every excuse has a reason, and there are few', () => {
  assert.deepEqual(app.bare, [], 'a "ds-ok" with no reason excuses nothing: write why, in words');
  assert.ok(app.excused.length <= lint.DS_OK_MAX, `${app.excused.length} ds-ok excuses, more than ${lint.DS_OK_MAX}: ${app.excused.map(e => `${e.file}:${e.line} (${e.reason})`).join('; ')}`);
});

test('the detector catches what it should, and leaves the system alone (a probe)', () => {
  const probe = `.x { color: #ff0000; box-shadow: 0 2px 4px red; z-index: 12; border-radius: 6px; font-size: 13px; padding: 6px; animation: spin 1s linear infinite; }
.y:hover { color: var(--ink); }
@media (max-width: 720px) { .z { margin: 0; } }
.chip-x { min-height: 28px; }
.dark { background: var(--ink); }
.f:focus-visible { outline: 2px solid var(--ink); }
.ok { color: var(--ink); box-shadow: var(--shadow-1), var(--card-ring); z-index: 1; border-radius: var(--r) var(--r) 0 0; font: var(--t-14); padding: var(--g2) 4px 8px; animation: breathe 2s infinite; }
.mask { -webkit-mask-image: linear-gradient(#000, transparent); --fade-l: #000; }
@media (hover: hover) and (pointer: fine) { .ok:hover { background: var(--hover); } }
.tap { min-height: 24px; } .tap::after { content: ''; position: absolute; inset: -10px; }
.slideview { background: #0b0b0b; }`;
  const found = lint.lintCss(probe, 'probe.css');
  for (const k of ['color', 'shadow', 'z-index', 'radius', 'font-size', 'spacing', 'loop', 'hover', 'phone-width', 'small-target', 'black-fill', 'black-focus']) {
    assert.ok(found.some(f => f.kind === k), `the probe has a ${k}`);
  }
  // the clean rules, the mask, a hover under a mouse, a small mark with a tap area, a video scene: nothing
  assert.deepEqual(found.filter(f => /^\.(ok|mask|tap)\b/.test(f.sel) || f.sel === '.slideview' && f.kind === 'black-fill'), []);
  // a style in the HTML: by hand it is caught; data (computed, a variable, an image, a %) is free
  assert.equal(lint.lintHtml('<p style="margin-top:12px">', 'x.js').length, 1);
  assert.equal(lint.lintHtml('<i style="width:${p}%"></i><i style="--art:url(x)"></i><i style="left:40%"></i><b style="${s}"></b>', 'x.js').length, 0);
  assert.equal(lint.lintScript("matchMedia('(max-width: 720px)')", 'x.js').length, 1);
  // an excuse needs a reason
  const ok = lint.lintSource('.e {\n  color: #123456; /* ds-ok: the partner logo colour */\n}\n.n {\n  color: #654321; /* ds-ok */\n}', 'e.css', 'css');
  assert.deepEqual([ok.excused.length, ok.kept.length, ok.bare.length], [1, 1, 1]);
});
