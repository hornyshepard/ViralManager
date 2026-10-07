// The look picker (lookBar in lib/html.js, production plan step 1.8): one chip per text look, its name drawn in its own
// font and paint, with its key; TikTok first, then Instagram, Brand last and quieter; a plain form underneath, so it
// works without JavaScript. The /design page tries it on a small fixture, end to end. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-looks-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off', ENGINE_CREATOR_BASELINE: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '',
  PUBLIC_BASE_URL: 'http://localhost:0',
});

const { createApp } = await import('../server.js');
const { lookBar, lookPaint } = await import('../lib/html.js');
const { LOOKS } = await import('../lib/text-looks.js');
const { ROOT } = await import('../lib/config.js');

const LOOKS_FIXTURE = [
  { id: 'brand', label: 'Brand', group: 'brand', key: '0', font: { family: 'Lilita One', weight: 400 }, fill: '#FFFFFF', stroke: { color: '#1E1E1E', width: 6 } },
  { id: 'instagram-strong', label: 'Instagram Strong', group: 'instagram', key: 's', font: { family: 'TikTok Sans', weight: 700 }, upper: true, fill: '#111111', box: { color: '#FFFFFF' } },
  { id: 'tiktok-classic', label: 'TikTok Classic', group: 'tiktok', key: '1', font: { family: 'TikTok Sans', weight: 700 }, fill: '#FFFFFF', stroke: { color: '#000000', width: 5 } },
  { id: 'tiktok-typewriter', label: 'TikTok Typewriter', group: 'tiktok', key: '2', font: { family: 'Courier Prime', weight: 700 }, fill: '#FFFFFF', box: { color: '#000000', opacity: 0.55 } },
];
const bar = (o = {}) => String(lookBar({ looks: LOOKS_FIXTURE, current: 'tiktok-typewriter', action: '/productions/7/look', target: 'piece', ...o }));
const chips = s => [...s.matchAll(/<button type="submit" name="look" value="([^"]+)"[^>]*>/g)].map(m => ({ id: m[1], tag: m[0] }));

test('a form that posts the look and its target, with the chips grouped TikTok, Instagram, then Brand', () => {
  const s = bar();
  assert.match(s, /^<form class="look-bar" method="post" action="\/productions\/7\/look" data-look-bar data-target="piece" data-current="tiktok-typewriter">/);
  assert.match(s, /<input type="hidden" name="target" value="piece">/);
  assert.match(s, /role="toolbar" aria-label="Text look, whole piece"/);
  assert.deepEqual(chips(s).map(c => c.id), ['tiktok-classic', 'tiktok-typewriter', 'instagram-strong', 'brand']);
  assert.deepEqual([...s.matchAll(/class="look-group ([^"]*)" role="group" aria-label="([^"]+)"/g)].map(m => [m[1].trim(), m[2]]),
    [['', 'TikTok'], ['', 'Instagram'], ['quiet', 'Brand, for campaigns']]);
});

test('each chip: its name without the group, drawn in its own font and paint, its key, and only the current one pressed', () => {
  const s = bar();
  const pressed = chips(s).filter(c => /aria-pressed="true"/.test(c.tag)).map(c => c.id);
  assert.deepEqual(pressed, ['tiktok-typewriter']);
  assert.ok(chips(s).every(c => /aria-pressed="(true|false)"/.test(c.tag)), 'every chip says whether it is pressed');
  const classic = s.match(/value="tiktok-classic"[\s\S]*?<\/button>/)[0];
  assert.match(classic, /data-key="1" aria-keyshortcuts="1"/);
  assert.match(classic, /<kbd aria-hidden="true">1<\/kbd>/);
  assert.match(classic, />Classic<\/span>/, 'the group is not repeated on the chip');
  assert.match(classic, /--lf:&#39;TikTok Sans&#39;, system-ui, sans-serif;--lw:700;--lc:#FFFFFF;--lsc:#000000;--lsw:0\.139em/);
  assert.match(classic, /title="TikTok Classic · key 1"/);
  assert.match(s.match(/value="instagram-strong"[\s\S]*?<\/button>/)[0], /data-key="s" aria-keyshortcuts="S"[\s\S]*--lt:uppercase;--lc:#111111;--lbg:#FFFFFF/);
  assert.match(s.match(/value="tiktok-typewriter"[\s\S]*?<\/button>/)[0], /--lbg:color-mix\(in srgb, #000000 55%, transparent\)/);
  assert.match(s.match(/value="brand"[\s\S]*?<\/button>/)[0], /title="Brand · key 0"/);
});

test('light words sit on a dim stage and dark words without a box on a light one', () => {
  assert.equal(lookPaint({ fill: '#FFFFFF' }).stage, 'dark');
  assert.equal(lookPaint({ fill: '#111111' }).stage, 'light');
  assert.equal(lookPaint({ fill: '#111111', box: { color: '#FFFFFF' } }).stage, 'dark');
  assert.match(lookPaint({ fill: '#FFFFFF', glow: { color: '#2FD4FF', blur: 16 } }).style, /--lsh:0 0 0\.222em #2FD4FF, 0 0 0\.533em #2FD4FF/);
});

test('a key used twice works for the first look only; a key that is not one letter or digit is left out', () => {
  const s = String(lookBar({ action: '/x', current: '', looks: [
    { id: 'a', label: 'A', group: 'tiktok', key: 'T' }, { id: 'b', label: 'B', group: 'instagram', key: 't' }, { id: 'c', label: 'C', group: 'instagram', key: 'ctrl+c' }] }));
  assert.deepEqual(chips(s).map(c => (c.tag.match(/data-key="([^"]+)"/) || [])[1] || null), ['t', null, null]);
  assert.ok(chips(s).every(c => /aria-pressed="false"/.test(c.tag)), 'no current look, nothing pressed');
});

test('what reaches the style attribute is cleaned: a typeface name or a colour cannot add CSS', () => {
  const { style } = lookPaint({ font: { family: "Evil'; background:url(x)" }, fill: 'red;background:url(x)', stroke: { color: 'url(x)', width: 5 } });
  // The name keeps only letters, digits, spaces, dots and dashes; a colour that is not one is dropped (the fill turns white).
  assert.equal(style, "--lf:'Evil backgroundurlx', system-ui, sans-serif;--lc:#FFFFFF");
});

test('the targets are named in the head; the registry may also be an object by id, as lib/text-looks.js has it today', () => {
  assert.match(bar({ target: 'beat:2' }), /<p class="look-head"><b>Text look<\/b><span>beat 2<\/span><\/p>/);
  assert.match(bar({ target: 'layer:1' }), /<span>text 1 on the original<\/span>/);
  assert.match(bar({ target: 'slide:3', where: 'the cover' }), /<span>the cover<\/span>[\s\S]*aria-label="Text look, the cover"/);
  const today = String(lookBar({ looks: LOOKS, current: 'tiktok-classic', action: '/x', target: 'piece' }));
  const ids = chips(today).map(c => c.id);
  assert.deepEqual([ids[0], ids.at(-1), ids.length], ['tiktok-classic', 'brand', Object.keys(LOOKS).length], 'every look, TikTok Classic first, the brand look last');
  assert.match(today, /value="brand"[\s\S]*?--lc:#FFFFFF;--lsc:/, 'an older entry is drawn from its words\' paint');
  assert.equal(String(lookBar({ looks: [], action: '/x' })), '');
});

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });

test('the design page tries the picker: a choice is saved and the preview comes back in it, for the piece or the hook only', async () => {
  let page = await get('/design');
  assert.match(page, /<form class="look-bar" method="post" action="\/design\/look" data-look-bar data-target="piece" data-current="tiktok-classic">/);
  assert.match(page, /<figure class="look-demo" id="look-preview" data-look-preview/);
  assert.match(page, /<details class="look-one" data-look-scope\s*>/);
  let r = await post('/design/look', { look: 'tiktok-serif', target: 'piece' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/design?ok=Look%3A%20TikTok%20Serif#looks');
  r = await post('/design/look', { look: 'instagram-strong', target: 'beat:1' });
  page = await get('/design');
  assert.match(page, /data-target="piece" data-current="tiktok-serif"/);
  assert.match(page, /data-target="beat:1" data-current="instagram-strong"/);
  assert.match(page, /<figcaption class="small muted">TikTok Serif · the hook in Instagram Strong<\/figcaption>/);
  assert.match(page, /<details class="look-one" data-look-scope open>/, 'the hook\'s own bar stays open once it has a look');
  r = await post('/design/look', { look: 'nope', target: 'piece' });
  assert.match(r.headers.get('location'), /^\/design\?err=/);
});

test('the looks\' typefaces (public/fonts.css) are linked in the page head once the file exists', async () => {
  const head = (await get('/radar')).split('</head>')[0];
  assert.equal(/<link rel="stylesheet" href="\/static\/fonts\.css\?v=[^"]+">/.test(head), fs.existsSync(path.join(ROOT, 'public', 'fonts.css')));
});
