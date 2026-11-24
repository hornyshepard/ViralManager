// Going from one space to another, and the opening logo (public/fx/portal.js; PLAN-ALIVE.md parts 1, 5 and 14).
// The menu's links carry their space, the page carries its own, the two scripts load on every app page, the drawings
// are in the app, and a sign-in leaves the cookie that plays the logo once on the hub. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-portal-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { ROOT } = await import('../lib/config.js');

let server, base, cookie, hello;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const set = r.headers.getSetCookie();
  cookie = set.find(c => !c.startsWith('vetto_hello')).split(';')[0];
  hello = set.find(c => c.startsWith('vetto_hello='));
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => (await fetch(base + u, { headers: { cookie, accept: 'text/html' } })).text();

test('a sign-in leaves the cookie that plays the opening logo once, for ten minutes, readable by the page', () => {
  assert.ok(hello, 'POST /login sets vetto_hello');
  assert.match(hello, /^vetto_hello=1; Max-Age=600;/);
  assert.doesNotMatch(hello, /HttpOnly/i, 'the page reads it, then clears it');
  assert.match(hello, /SameSite=Lax/i);
});

test('the page knows its space, each menu link its own, and the two scripts load', async () => {
  const t = await get('/radar');
  assert.match(t, /<body class="app" data-space="lens" /);
  for (const [space, href] of [['hub', '/'], ['core', '/brand'], ['lens', '/radar'], ['studio', '/ideas'], ['signal', '/to-post/posted'], ['stage', '/campaigns'], ['atlas', '/to-post/accounts']]) {
    const short = space === 'hub' ? '/' : `/${space}`;
    assert.match(t, new RegExp(`<a href="${short.replace(/\//g, '\\/')}" data-space="${space}"`), `${space} in the switcher`);
    assert.match(t, new RegExp(`<a href="${href.replace(/\//g, '\\/')}" data-space="${space}"`), `${space} at the bottom`);
  }
  assert.match(t, /<script src="\/static\/fx\/alive\.js\?v=\w+" defer><\/script>\n<script src="\/static\/fx\/portal\.js\?v=\w+" defer><\/script>/);
  // a page with no space marks none; the sign-in page has no menu and no scripts of these
  assert.doesNotMatch(await get('/help'), /<body class="app" data-space=/);
  assert.doesNotMatch(await (await fetch(`${base}/login`)).text(), /fx\/portal\.js/);
});

test('the drawings and the script: one per space, reduced motion opens the link, the logo only on the welcome', () => {
  for (const k of ['core', 'lens', 'studio', 'signal', 'stage', 'atlas', 'vetto']) assert.ok(fs.existsSync(path.join(ROOT, 'public', 'brand', 'spaces', `${k}.svg`)), k);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'fx', 'portal.js'), 'utf8');
  assert.match(js, /k === here \|\| A\.still\(\)\) return;/, 'the same space, or reduced motion: the link just opens');
  assert.match(js, /within\(Promise\.all\(\[A\.gsap\(\), hazeglow\(\)\]\), 1200\)/, 'a slow library never holds the page');
  assert.match(js, /vettoHere\(\) : location\.pathname\) === '\/hub'/, 'the opening logo plays only on the welcome, where a sign-in lands (under /b/<slug> too)');
  assert.match(js, /vetto_hello=; Path=\/; Max-Age=0/, 'and only once');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  assert.match(css, /\.portal \{ position: fixed; inset: 0; z-index: var\(--z-portal\);/);
});

test('the Hill switch (24 Nov 2026): hazeglow and the watercolour drawings ship, the new page is covered until the dark lifts', async () => {
  // the libraries and the drawings it loads on demand
  for (const f of [['vendor', 'hazeglow', 'core.js'], ['vendor', 'hazeglow', 'LICENSE.txt'], ['fx', 'watercolour.js'], ['brand', 'spaces', 'ink', 'drawings.json']]) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public', ...f)), f.join('/'));
  }
  const drawings = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'brand', 'spaces', 'ink', 'drawings.json'), 'utf8'));
  assert.deepEqual(Object.keys(drawings).sort(), ['atlas', 'core', 'lens', 'signal', 'stage', 'studio']);
  for (const [k, d] of Object.entries(drawings)) {
    assert.ok(d.lines.length && d.shapes.length && d.vb.length === 4, `${k} has lines, a colour shape and a view box`);
    for (const sh of d.shapes) assert.match(sh.fill, /^(space|spectrum)$/, `${k}: colours come from the tokens, never typed in the data`);
  }
  // the six watercolour icons for the menu and the corner
  for (const k of Object.keys(drawings)) assert.ok(fs.existsSync(path.join(ROOT, 'public', 'brand', 'spaces', 'ink', `${k}.png`)), `${k}.png`);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'fx', 'portal.js'), 'utf8');
  assert.match(js, /sessionStorage\.setItem\(NOTE/, 'the old page leaves a note for the new one');
  assert.match(js, /classList\.contains\('portal-in'\)/, 'the new page lifts the cover the head put on');
  assert.doesNotMatch(js, /hz-q|SPACE_Q/, 'no description of the space on the dark');
  // the head of a signed-in page covers it at once when it comes from a switch, and a cover that is never lifted fades
  const t = await get('/lens');
  assert.match(t, /sessionStorage\.getItem\('vetto-switch'\)[\s\S]{0,200}?classList\.add\('portal-in'\)/);
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  assert.match(css, /html\.portal-in::after \{[^}]*animation: portal-out[^}]*forwards;/);
});
