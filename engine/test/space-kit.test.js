// The space kit (rebrand stage 4; lib/space-kit.js, public/fx/kit.js): each part of a space's page in that space's
// colours, shown on /design one space at a time, with the main action in all six. The still version is drawn by the
// server; the motion is marked data-alive. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-kit-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { ROOT } = await import('../lib/config.js');
const kit = await import('../lib/space-kit.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.getSetCookie().find(c => !c.startsWith('vetto_hello')).split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => (await fetch(base + u, { headers: { cookie, accept: 'text/html' } })).text();

test('each part carries its space with data-kit (never data-space, which plays the space switch) and marks its motion', () => {
  const head = String(kit.spaceHead({ space: 'lens', label: 'What does our audience already see?', title: 'Lens' }));
  assert.match(head, /<header class="sk-head" data-kit="lens">/);
  assert.match(head, /<img class="sk-draw" src="\/static\/brand\/spaces\/lens\.svg"/);
  assert.match(head, /<h1 class="sk-title" data-alive="title">Lens<\/h1>/);
  assert.match(String(kit.spaceHero({ space: 'stage', title: 'x' })), /<section class="sk-hero" data-kit="stage" data-alive="fluid">/);
  const figs = String(kit.figures('signal', [['0', 'posts measured'], ['46', 'posted'], ['8', 'saves'], ['0', 'downloads']]));
  assert.equal((figs.match(/data-alive="chromatic"/g) || []).length, 1, 'only the big figure is chromatic');
  assert.match(figs, /<b>0<\/b><span>posts measured<\/span>/, 'an honest zero');
  const a = String(kit.spaceAction('core', 'Make it', '/units'));
  assert.match(a, /<a class="sk-action" data-kit="core" data-alive="chromatic" href="\/units">/);
  assert.doesNotMatch(a, /data-space=/);
});

test('/design shows the kit for the space asked, the main action in all six, and the kit script loads', async () => {
  const t = await get('/design?space=lens');
  assert.match(t, /<section class="card ds" id="kit">/);
  assert.match(t, /<a href="\/design\?space=lens#kit" aria-current="page">Lens<\/a>/);
  assert.match(t, /<header class="sk-head" data-kit="lens">/);
  for (const s of kit.KIT_SPACES) assert.match(t, new RegExp(`<button type="button" class="sk-action" data-kit="${s}" data-alive="chromatic">`), s);
  assert.match(t, /<script src="\/static\/fx\/kit\.js\?v=\w+" defer><\/script>/);
  assert.match(await get('/design?space=nowhere'), /<header class="sk-head" data-kit="core">/, 'an unknown space shows Core');
});

test('the colours come from each space\'s ramp; words on colour sit on the deep end only; reduced motion stays still', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  for (const s of kit.KIT_SPACES) assert.match(css, new RegExp(`\\[data-space="${s}"\\], \\[data-kit="${s}"\\] \\{ --k-0: var\\(--space-${s}-0\\);`), s);
  assert.match(css, /\.sk-hero \{[^}]*background: linear-gradient\(160deg, var\(--k-3\), var\(--k-4\)\);/);
  assert.match(css, /\.sk-action \{[^}]*background: linear-gradient\(135deg, var\(--k-3\), var\(--k-4\)\);/);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'fx', 'kit.js'), 'utf8');
  assert.match(js, /if \(!A \|\| A\.still\(\)\) return;/);
  assert.match(js, /color: k\(el, 3\), color2: k\(el, 4\), color3: k\(el, 3\)/, 'the material on the deep end, under white words');
});
