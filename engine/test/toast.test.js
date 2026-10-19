// The bottom of the screen is one component (U6, 19 Oct 2026): a confirmation, an Undo, the look picker's message and the
// "Vetto is working" note are all a .toast, stacked in one .toast-tray, opaque, on one layer. Reads the CSS and the scripts,
// and renders a page and two messages. Nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-toast-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { page, flash, undoToast } = await import('../lib/html.js');
const { ROOT } = await import('../lib/config.js');

const pub = f => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = css => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const KINDS = ['.flash.ok', '.undo-toast', '.look-toast', '.live-note'];

test('one look: the four kinds carry the class, and none of them draws its own surface, place or layer', () => {
  const css = rules(pub('style.css'));
  for (const k of KINDS) {
    for (const r of css.filter(r => r.sel.split(', ').some(s => s === k || s.startsWith(`${k}:`)))) {
      assert.doesNotMatch(r.body, /position: fixed|z-index|backdrop-filter|box-shadow: var\(--shadow|background: var\(--(glass|surface)/, `${r.sel} leaves the look to .toast`);
    }
  }
  const toast = css.find(r => r.sel === '.toast')?.body || '';
  assert.match(toast, /background: var\(--surface\)/, 'opaque');
  assert.doesNotMatch(toast, /backdrop-filter|--glass/, 'no glass: the words under it never show through');
  assert.match(toast, /box-shadow: var\(--shadow-pop\), var\(--card-ring\)/);
  assert.match(toast, /border-radius: var\(--r-pill\)/);
  assert.match(css.find(r => r.sel === '.toast-tray, .toast')?.body || '', /position: fixed; z-index: var\(--z-toast\);[^}]*bottom: var\(--float-bottom\)/, 'one layer, above the bottom bar');
  assert.match(css.find(r => r.sel === '.toast-tray')?.body || '', /flex-direction: column-reverse/, 'stacked, the first one at the bottom');
  assert.match(css.find(r => r.sel === '.live-note')?.body || '', /order: -1/, 'the working note is always the lowest');
  assert.doesNotMatch(strip(pub('style.css')), /body:has\(> \.live-note[^{]*\{[^}]*bottom: calc/, 'no more rules that lift one message over another');
});

test('the server marks a confirmation and an Undo as toasts; an error stays in the page', () => {
  assert.match(String(flash({ query: { ok: 'Saved.' } })), /^<div class="flash ok toast" role="status">/);
  assert.doesNotMatch(String(flash({ query: { err: 'Not a TikTok link.' } })), /toast/);
  assert.match(String(undoToast({ text: 'Archived #72', action: '/radar/72/restore' })), /^<div class="undo-toast toast" role="status" data-undo/);
});

test('the tray script loads first and the other scripts use it', () => {
  const html = page({ path: '/radar', user: { id: 1, name: 'Dumitru', role: 'admin' }, query: {} }, 'Radar', '<p>x</p>');
  const at = s => html.indexOf(`src="/static/${s}`);
  assert.ok(at('fx/toast.js') > 0 && at('fx/toast.js') < at('fx/swap.js'), 'toast.js before swap.js');
  assert.match(pub('fx/toast.js'), /window\.VettoToast = \{ put, leave \}/);
  for (const f of ['app.js', 'fx/swap.js']) assert.match(pub(f), /VettoToast\.put\(/, `${f} puts its message in the tray`);
  assert.match(pub('app.js'), /className = 'look-toast toast'/);
  assert.match(pub('fx/swap.js'), /className = 'live-note toast'/);
  assert.doesNotMatch(pub('fx/swap.js'), /document\.body\.append\(note\);\n/, 'the note is not placed by itself');
});

test('reduced motion: a message fades, it does not slide', () => {
  const css = strip(pub('style.css'));
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce) {'));
  assert.match(reduced, /\.look-toast, \.live-note \{ animation: toast-fade var\(--dur-2\) ease; \}/);
  assert.match(css, /@keyframes toast-in \{ from \{ opacity: 0; translate: 0 var\(--g1\); \} \}/);
});
