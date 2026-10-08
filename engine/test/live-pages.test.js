// Live pages (PLAN-DESIGN D0): a page with work in progress no longer reloads itself. It says it is working with
// <meta name="vetto-refresh">, and public/fx/swap.js updates it in place; without JavaScript it still reloads
// (<noscript> refresh). The page scripts load in order: swap.js first, so app.js and vetto-fx.js can build on it.
// Page changes crossfade (View Transitions), never with reduced motion. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-live-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { page } = await import('../lib/html.js');
const { ROOT } = await import('../lib/config.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const req = { path: '/radar/1', query: {}, user: { id: 2, name: 'Alina', role: 'editor' } };
const pub = f => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');

test('a working page says so for swap.js, and reloads itself only without JavaScript', () => {
  const working = page(req, 'Radar', '<p>Analysing…</p>', { refresh: 4 });
  assert.match(working, /<meta name="vetto-refresh" content="4">/);
  assert.match(working, /<noscript><meta http-equiv="refresh" content="4"><\/noscript>/);
  const idle = page(req, 'Radar', '<p>Done</p>');
  assert.doesNotMatch(idle, /vetto-refresh|http-equiv="refresh"/);
});

test('swap.js loads before app.js and vetto-fx.js on every page, and is served', async () => {
  const html = page(req, 'Radar', '<p>x</p>');
  const order = ['/static/fx/swap.js', '/static/app.js', '/static/vetto-fx.js'].map(s => html.indexOf(`src="${s}`));
  assert.ok(order.every(i => i > 0), 'all three scripts are on the page');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in this order');
  const r = await fetch(`${base}/static/fx/swap.js`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /javascript/);
});

test('no script reloads a page on a timer any more; swap.js names its source and version', () => {
  const app = pub('app.js');
  assert.doesNotMatch(app, /setInterval\([^)]*location\.reload/s);
  assert.doesNotMatch(app, /meta\[name="vetto-refresh"\][\s\S]{0,400}location\.reload/);
  const swap = pub('fx/swap.js');
  assert.match(swap.slice(0, 600), /Source: .*\. Version 1\./);
  assert.match(swap, /prefers-reduced-motion/);
});

// 8 Oct 2026: with the bar named at rest, its glass stopped blurring and the page's text showed through it on scroll.
test('the bar is named for a page change only while the change runs, never at rest', () => {
  const css = ['theme.css', 'style.css', 'units.css', 'library.css'].map(pub).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const named = [...css.matchAll(/([^{}]+)\{[^}]*view-transition-name:\s*(?!none\b)[\w-]+/g)].flatMap(m => m[1].split(',')).map(s => s.trim());
  assert.ok(named.length, 'the bar has a name during a change');
  for (const s of named) assert.match(s, /^html\.vt\s/, `"${s}" is named at rest: a named element is a backdrop root, the glass under it stops blurring`);
  const html = page(req, 'Radar', '<p>x</p>');
  const head = html.slice(0, html.indexOf('</head>'));
  for (const ev of ['pageswap', 'pagereveal']) assert.match(head, new RegExp(`addEventListener\\('${ev}',vt\\)`), `html.vt is set on ${ev}, in the head`);
});

test('motion tokens, page transitions, and reduced motion turns the transitions off', () => {
  const theme = pub('theme.css'), style = pub('style.css');
  for (const t of ['--dur-1', '--dur-2', '--dur-3', '--dur-4', '--dur-page', '--ease-out']) assert.match(theme, new RegExp(`${t}:`));
  assert.match(style, /@view-transition \{ navigation: auto; \}/);
  const reduced = style.slice(style.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /@view-transition \{ navigation: none; \}/);
  assert.match(reduced, /\.live-note \.dot[^{]*\{ animation: none; \}/);
});
