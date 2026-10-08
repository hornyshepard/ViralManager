// The "mono" interface (8 Oct 2026, public/theme-mono.css): the same tokens as Option B in warm greys, so the tool keeps
// its colour out of the way and the material carries all of it (Marino's advice; Dumitru: grey, never pure black, warm).
// Color (Option B) stays the default. ENGINE_THEME=mono turns the whole server mono; each person can pick their own look
// under "Interface" in the account menu. With mono on, no Spectrum, no gradient with colour and no brand art is left in
// the chrome: the test reads every chrome stylesheet and resolves each paint through the mono tokens. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-mono-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
delete process.env.ENGINE_THEME;

const { createApp } = await import('../server.js');
const { one } = await import('../lib/db.js');
const { ROOT } = await import('../lib/config.js');
const { themeOf } = await import('../lib/html.js');

let server, base, admin, editor;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
const get = async (u, cookie = '') => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const pick = (ui, cookie, from = '/radar') => fetch(`${base}/interface`, { method: 'POST', redirect: 'manual',
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', referer: `${base}${from}` }, body: `ui=${ui}` });
const isMono = t => /^<!doctype html>\s*<html lang="en" data-theme="mono">/.test(t) && /<link rel="stylesheet" href="\/static\/theme-mono\.css\?v=/.test(t);
const isColor = t => /^<!doctype html>\s*<html lang="en">/.test(t) && !/theme-mono\.css/.test(t);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);
  editor = await login(2);
});
after(() => { server.close(); delete process.env.ENGINE_THEME; fs.rmSync(dir, { recursive: true, force: true }); });

test('Color stays the default; ENGINE_THEME=mono turns the whole app mono; a person\'s own choice wins', async () => {
  delete process.env.ENGINE_THEME;
  assert.ok(isColor(await get('/radar', admin)), 'without ENGINE_THEME the app is Option B, as live');
  assert.ok(isColor(await get('/login')));
  assert.equal(themeOf(null), 'color');

  process.env.ENGINE_THEME = 'mono';
  for (const u of ['/radar', '/', '/units', '/to-post', '/brand', '/radar/patterns']) assert.ok(isMono(await get(u, admin)), `${u} is mono`);
  assert.ok(isMono(await get('/login')), 'the login follows the server');
  assert.match(await get('/radar', admin), /<meta name="theme-color" content="#f7f6f3">/);

  // "Interface: Color · Mono" in the account menu, the current one pressed, posted back to the same page
  const menu = (await get('/radar', admin)).match(/<details class="menu acct">([\s\S]*?)<\/details>/)[1];
  assert.match(menu, /<form method="post" action="\/interface" class="ui-pick"><span id="ui-pick-l">Interface<\/span>/);
  assert.match(menu, /<button name="ui" value="color" aria-pressed="false">Color<\/button><button name="ui" value="mono" aria-pressed="true">Mono<\/button>/);
  assert.ok(menu.indexOf('action="/interface"') < menu.indexOf('action="/logout"'), 'above Log out');

  const r = await pick('color', admin, '/units?tab=ready');
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/units?tab=ready', 'back to the page it was chosen on');
  assert.ok(isColor(await get('/radar', admin)), 'Dumitru chose Color: his pages are Option B');
  assert.ok(isMono(await get('/radar', editor)), 'Alina still follows the server');
  assert.equal(one('SELECT ui_theme FROM users WHERE id = 1').ui_theme, 'color');

  delete process.env.ENGINE_THEME;
  await pick('mono', editor);
  assert.ok(isMono(await get('/radar', editor)), 'a person can choose mono on a Color server');
  assert.ok(isColor(await get('/radar', admin)));

  await pick('rainbow', editor);
  assert.equal(one('SELECT ui_theme FROM users WHERE id = 2').ui_theme, null, 'an unknown look clears the choice');
  assert.ok(isColor(await get('/radar', editor)), 'and the server default applies again');
  assert.equal((await pick('mono', admin, 'https://elsewhere.example/x')).headers.get('location'), '/', 'never back to another site');
  await pick('', admin);
  assert.equal((await fetch(`${base}/interface`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'ui=mono' })).status, 302, 'logged out: to the login');
});

// ---------------------------------------------------------------- reading the stylesheets
const pub = f => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = css => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const decls = body => body.split(/;(?![^(]*\))/).map(d => d.trim()).filter(Boolean).map(d => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; });
const tokensOf = (css, sel) => Object.fromEntries(rules(css).filter(r => r.sel === sel).flatMap(r => decls(r.body)).filter(([k]) => k.startsWith('--')));
const B = { ...tokensOf(pub('theme.css'), ':root'), ...tokensOf(pub('brand.css'), ':root') };
const MONO_SEL = ':root[data-theme="mono"]';
const MONO = tokensOf(pub('theme-mono.css'), MONO_SEL);
// the mono file's own rules: selector (without the prefix) -> its declarations
const OVERRIDES = new Map();
for (const r of rules(pub('theme-mono.css')).filter(r => r.sel !== MONO_SEL)) {
  for (const s of r.sel.split(',').map(x => x.trim())) {
    assert.ok(s.startsWith(`${MONO_SEL} `), `theme-mono.css: "${s}" applies only when the interface is mono`);
    const key = s.slice(MONO_SEL.length + 1);
    OVERRIDES.set(key, { ...(OVERRIDES.get(key) || {}), ...Object.fromEntries(decls(r.body)) });
  }
}

// colours: OKLCH chroma of a literal (oklch, rgb, hex, a few names); null when it is not a colour
const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function chromaOfRgb(r, g, b) {
  const [R, G, Bb] = [r, g, b].map(v => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * Bb), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * Bb), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * Bb);
  return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}
const COLOUR = /oklch\([^)]*\)|rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/gi;
function chroma(c) {
  let m = /^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)/i.exec(c);
  if (m) return Number(m[2]);
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
  if (m) return chromaOfRgb(+m[1], +m[2], +m[3]);
  m = /^#([0-9a-f]{3,8})$/i.exec(c);
  if (m) { const h = m[1].length < 6 ? [...m[1].slice(0, 3)].map(x => x + x).join('') : m[1].slice(0, 6); return chromaOfRgb(...[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))); }
  return 0;
}
// resolve var() through the mono tokens (when mono is on), then Option B's; collect every token on the way
function resolve(value, local = {}, seen = [], mono = true) {
  return value.replace(/var\((--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (all, name, fallback) => {
    seen.push(name);
    const v = local[name] ?? (mono ? MONO[name] : undefined) ?? B[name] ?? fallback ?? '';
    return seen.filter(n => n === name).length > 8 ? v : resolve(v, local, seen, mono);
  });
}

// What is not chrome: the landing page and /design (they show the brand on purpose), and the material's own paint.
const NOT_CHROME = /(^|[\s,(])(\.l-|body\.landing|\.ds-|\.look-frame|\.look-demo|\.look-text|\.swatches|\.badge|\.hl\b|\.kt-|\.flow\b|\.mascot|\.mock\b)/;
// Red where something went wrong, and the data's slate, keep their colour (quietly).
const MEANING = /bad|danger|invalid|need|failed|\[data-dir=no\]|\.no\b|flash-details|del\b|\.bar\b|pt-plot|fb-meter/;
const PAINT = /^(background(-color|-image)?|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|box-shadow|color|accent-color|fill|stroke|text-decoration(-color)?|caret-color|column-rule)$/;
const CHROME_FILES = ['style.css', 'units.css', 'library.css', 'ideas.css', 'posting.css', 'brand.css'];

// Every paint of the chrome that still carries the brand: the Spectrum, its art, a gradient with colour, or a hue
// with no meaning. With mono = false it reads Option B as it is (the check must find B's Spectrum, or it proves nothing).
function leftovers(mono = true) {
  const problems = [];
  for (const f of CHROME_FILES) {
    for (const r of rules(pub(f))) {
      if (r.sel.startsWith('@') || /^(from|to|\d+%)/.test(r.sel) || NOT_CHROME.test(r.sel)) continue;
      const own = decls(r.body);
      const local = Object.fromEntries(own.filter(([k]) => k.startsWith('--')));
      for (const [prop, value] of own) {
        if (!PAINT.test(prop)) continue;
        // the mono file may restate this rule (every selector of the list must agree)
        const sels = r.sel.split(',').map(s => s.trim());
        const over = mono ? sels.map(s => OVERRIDES.get(s)).filter(Boolean) : [];
        const restated = over.length === sels.length ? over.map(o => o[prop] ?? (prop.startsWith('background') ? o.background : undefined)).find(v => v !== undefined) : undefined;
        const overLocal = Object.assign({}, local, ...over.map(o => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith('--')))));
        const seen = [];
        const v = resolve(restated ?? value, overLocal, seen, mono);
        const where = `${f}: ${r.sel} { ${prop} }`;
        if (seen.some(n => n.startsWith('--v-'))) problems.push(`${where} reaches the brand Spectrum (${seen.filter(n => n.startsWith('--v-')).join(', ')})`);
        if (/\/brand\/art\//.test(v)) problems.push(`${where} paints brand art`);
        if (/gradient\(/.test(v) && (v.match(COLOUR) || []).some(c => chroma(c) > 0.02)) problems.push(`${where} is a gradient with colour: ${v.slice(0, 80)}`);
        const hue = (v.replace(/[\w-]*gradient\([^;]*$/, '').match(COLOUR) || []).filter(c => chroma(c) > 0.02);
        if (hue.length && !MEANING.test(r.sel)) problems.push(`${where} has a colour of its own: ${hue[0]}`);
      }
    }
  }
  return problems;
}

test('with mono on, no Spectrum, no gradient with colour and no brand art is left in the chrome', () => {
  const b = leftovers(false);
  for (const sel of ['.nav-link.on::after', 'button.primary, .button.primary', '.tabbar a[aria-current]::before', '.empty::before', '.bb-groups .dot', '.live-note .dot']) {
    assert.ok(b.some(p => p.includes(`: ${sel} {`)), `the check finds Option B's colour on ${sel}`);
  }
  assert.deepEqual(leftovers(true), []);
});

test('the mono tokens: warm greys, never pure black, every pair readable (WCAG AA)', () => {
  // OKLCH -> sRGB, for the contrast of the pairs the UI uses
  const rgb = t => {
    const m = /oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)/.exec(t);
    assert.ok(m, `${t} is written in OKLCH`);
    const L = m[1] / 100, C = Number(m[2]), h = (m[3] * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s].map(v => Math.min(1, Math.max(0, v)));
  };
  const Y = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const tok = n => resolve(`var(${n})`);
  const ratio = (x, y) => { const [p, q] = [Y(rgb(tok(x))), Y(rgb(tok(y)))].sort((i, j) => j - i); return (p + 0.05) / (q + 0.05); };
  for (const n of ['--paper', '--ink', '--night', '--graphite', '--graphite-hover', '--surface-2', '--sunken', '--muted', '--tint']) {
    const c = /oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)/.exec(tok(n));
    assert.ok(Number(c[2]) <= 0.012, `${n} is a grey (chroma ${c[2]})`);
    if (Number(c[2]) > 0) assert.ok(Number(c[3]) >= 60 && Number(c[3]) <= 95, `${n} leans warm (hue ${c[3]})`);
  }
  for (const n of ['--ink', '--night', '--graphite']) assert.ok(Number(/oklch\(([\d.]+)%/.exec(tok(n))[1]) >= 20, `${n} is a dark grey, not black`);
  for (const [fg, bg, min] of [['--ink', '--white', 4.5], ['--ink', '--paper', 4.5], ['--muted', '--white', 4.5], ['--muted', '--paper', 4.5], ['--muted', '--sunken', 4.5],
    ['--muted', '--tint', 4.5], ['--white', '--graphite', 4.5], ['--white', '--graphite-hover', 4.5], ['--graphite', '--paper', 3], ['--data', '--white', 3],
    ['--bad', '--bad-bg', 4.5], ['--bad', '--white', 4.5]]) {
    assert.ok(ratio(fg, bg) >= min, `${fg} on ${bg}: ${ratio(fg, bg).toFixed(2)}:1, at least ${min}:1`);
  }
  // the chosen state, ticks, the focus ring, the menu's line and the primary are all graphite; the data a quiet slate
  for (const n of ['--selected', '--accent', '--focus-ring', '--nav-line', '--primary-ring', '--primary-face']) assert.equal(tok(n), tok('--graphite'), n);
  assert.ok(chroma(tok('--data')) > 0.02 && chroma(tok('--data')) <= 0.06, 'the data slate is quiet');
  for (const n of ['--art-wash', '--art-thumb', '--art-hero', '--art-login', '--stage-art']) assert.equal(tok(n), 'none', `${n}: no art in the chrome`);
});

test('the mono primary: a still graphite pill (no shader, no ring, no ripple), and nothing in mono moves', () => {
  assert.equal(MONO['--primary-shader'], 'off');
  assert.match(pub('vetto-fx.js'), /getPropertyValue\('--primary-shader'\)\.trim\(\) === 'off'\) return;/);
  assert.equal(OVERRIDES.get('.primary > .lm')?.display, 'none');
  assert.equal(OVERRIDES.get('.primary > .rp')?.display, 'none');
  assert.equal(OVERRIDES.get('.primary::before')?.inset, '0', 'the face covers the whole pill');
  assert.equal(OVERRIDES.get('.shimmer')?.animation, 'none', 'a "…" line holds still');
  assert.doesNotMatch(strip(pub('theme-mono.css')), /animation:(?!\s*none)|transition:|@keyframes/, 'mono adds no motion');
});
