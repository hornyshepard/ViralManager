// The menu (lib/html.js; rebrand stage 3, 2 Nov 2026): the hub and the six spaces (Core, Lens, Studio, Signal, Stage,
// Atlas), the current one marked; "+ Create" with Save a video, Drop footage and Download a video; search (⌘K) as a
// native dialog; the settings in the account menu; the same seven in a bar at the bottom under 1024 px. Every old
// address stays, and /core … /atlas open each space. No count on the bar. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-nav-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { ROOT } = await import('../lib/config.js');

let server, base, admin, editor;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
const get = async (u, cookie) => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const header = t => t.match(/<header class="header"[\s\S]*?<\/header>/)[0];
const topnav = t => t.match(/<nav class="topnav"[\s\S]*?<\/nav>/)[0];
const tabbar = t => t.match(/<nav class="tabbar"[\s\S]*?<\/nav>/)[0];
const hrefs = s => [...s.matchAll(/<a [^>]*?href="([^"]+)"/g)].map(m => m[1]);
const words = s => [...s.matchAll(/<span>([^<]+)<\/span><\/a>/g)].map(m => m[1]);
const current = s => [...s.matchAll(/<a [^>]*href="([^"]+)"[^>]*aria-current="(?:page|true)"/g)].map(m => m[1]);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);  // Dumitru, the admin
  editor = await login(2); // Alina
  // Ideas waiting at both gates: the bar used to show their number next to Gates.
  const sid = Number(run(`INSERT INTO sprints (number, core_message, status) VALUES (1, 'Dinner without the debate', 'testing')`).lastInsertRowid);
  run(`INSERT INTO concepts (sprint_id, hook, source, status) VALUES (?, 'Five people. One order.', 'claude', 'proposed')`, sid);
  run(`INSERT INTO concepts (sprint_id, hook, source, status) VALUES (?, 'One swipe each.', 'claude', 'panel')`, sid);
  run(`INSERT INTO radar_items (url, author_name, title, analysis, analysis_status) VALUES ('https://www.tiktok.com/@a/video/1', 'polyphony_digital', 'a dinner video', '{"format_name":"Bigger-Than-Life Chart"}', 'done')`);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const PLACE_HREFS = ['/', '/brand', '/radar', '/ideas', '/to-post/posted', '/campaigns', '/to-post/accounts'];
const PLACE_WORDS = ['Hub', 'Core', 'Lens', 'Studio', 'Signal', 'Stage', 'Atlas'];

test('the hub and the six spaces, with their names; the old addresses, and a short one per space', async () => {
  for (const cookie of [admin, editor]) {
    const t = await get('/radar', cookie);
    assert.deepEqual(hrefs(topnav(t)), PLACE_HREFS);
    assert.deepEqual(words(topnav(t)), PLACE_WORDS);
    assert.deepEqual(hrefs(tabbar(t)), PLACE_HREFS);
    assert.deepEqual(words(tabbar(t)), PLACE_WORDS);
    for (const old of ['Content units', 'To post today', '>Downloads<', 'Save a video</a>', 'class="nav-more"', 'menu-btn', 'class="sheet"']) {
      assert.ok(!header(t).includes(old), `the bar no longer has ${old}`);
    }
  }
  // the short address of each space is its round 16 dashboard (rebrand stage 0b, routes/dashboards.js)
  for (const short of ['/core', '/lens', '/studio', '/signal', '/stage', '/atlas']) {
    const r = await fetch(base + short, { redirect: 'manual', headers: { cookie: admin } });
    assert.equal(r.status, 200, short);
    assert.match(await r.text(), new RegExp(`<div id="r16"[^>]*data-space="${short.slice(1)}"`), `${short} draws its dashboard`);
  }
});

test('each page marks its place, in the bar and at the bottom', async () => {
  // each page lights its space (lib/space-pages.js): Lens, Studio, Signal, Stage, Atlas, Core
  const cases = [['/', '/'], ['/radar/patterns', '/radar'], ['/library', '/radar'], ['/footage', '/ideas'], ['/productions', '/ideas'],
    ['/to-post', '/ideas'], ['/to-post/tonight', '/to-post/posted'], ['/downloads', '/to-post/posted'], ['/sprints', '/to-post/posted'], ['/learnings', '/to-post/posted'],
    ['/campaigns', '/campaigns'], ['/drops', '/campaigns'], ['/to-post/accounts', '/to-post/accounts'], ['/connect', '/to-post/accounts'],
    ['/brand', '/brand'], ['/characters', '/brand'], ['/characters/put', '/ideas']];
  for (const [page, place] of cases) {
    const t = await get(page, admin);
    assert.ok(t.includes('<nav class="topnav"'), `${page} has the bar: ${t.slice(0, 200)}`);
    assert.deepEqual(current(topnav(t)), [place], `${page} marks ${place} in the bar`);
    assert.deepEqual(current(tabbar(t)), [place], `${page} marks ${place} at the bottom`);
  }
  assert.match(topnav(await get('/ideas', admin)), /<a class="nav-link on" href="\/ideas" data-space="studio" aria-current="page"[ >]/);
  assert.match(topnav(await get('/units/999999', admin)), /<a class="nav-link on" href="\/ideas" data-space="studio" aria-current="true"[ >]/);
  // Ideas' own addresses (routes/ideas.js): the list and an idea's page mark Ideas too.
  for (const page of ['/ideas', '/ideas?show=ready', '/ideas/999999']) {
    const t = await get(page, admin);
    assert.deepEqual(current(topnav(t)), ['/ideas'], `${page} marks Ideas in the bar`);
    assert.deepEqual(current(tabbar(t)), ['/ideas'], `${page} marks Ideas at the bottom`);
  }
  // a setting is not a space: nothing is marked
  for (const page of ['/help', '/account']) assert.deepEqual(current(topnav(await get(page, admin))), [], page);
});

test('the old addresses go to their new places (2 Nov 2026): /units to /ideas, /account-plans to How it posts', async () => {
  for (const [from, to] of [['/units', '/ideas'], ['/units?show=ready', '/ideas?show=ready'], ['/account-plans', '/to-post/accounts#how-it-posts']]) {
    const r = await fetch(base + from, { redirect: 'manual', headers: { cookie: admin } });
    assert.equal(r.status, 301, from);
    assert.equal(r.headers.get('location'), to, `${from} goes to ${to}`);
  }
  // the old sprint pages still open, and the tests line left the Hub
  for (const p of ['/sprints', '/learnings', '/gates']) assert.equal((await fetch(base + p, { redirect: 'manual', headers: { cookie: admin } })).status, 200, p);
  assert.doesNotMatch(await get('/', admin), /Tests · \d+ of 14/);
});

test('"+ Create": save a video, drop footage, download a video', async () => {
  for (const cookie of [admin, editor]) {
    const h = header(await get('/', cookie));
    const create = h.match(/<details class="menu create">([\s\S]*?)<\/details>/);
    assert.ok(create, 'a Create menu in the bar');
    assert.deepEqual(hrefs(create[1]), ['/radar?add=1', '/footage', '/characters/put', '/radar/download']);
    assert.match(create[1], /<b>Save a video<\/b>[\s\S]*<b>Drop footage<\/b>[\s\S]*<b>Put a character in<\/b>[\s\S]*<b>Download a video<\/b>/);
    assert.doesNotMatch(create[1], /primary/, 'a secondary button: the page keeps its one primary');
  }
});

test('the account menu holds the settings; the tests moved into their spaces', async () => {
  const acct = t => header(t).match(/<details class="menu acct">([\s\S]*?)<\/details>/)[1];
  const a = acct(await get('/radar', admin));
  assert.deepEqual(hrefs(a), ['/connect', '/paid', '/radar/shortcut', '/account', '/help', '/design', '/admin/users', '/admin/doctor']);
  assert.match(a, /<form method="post" action="\/logout">/);
  const e = acct(await get('/radar', editor));
  assert.deepEqual(hrefs(e), ['/connect', '/paid', '/radar/shortcut', '/account', '/help'], 'no design system or admin pages for Alina');
  // The sprint tests left Signal's tabs (2 Nov 2026, Q12): their own two tabs on their pages, one door on Posted. Drops is Stage's.
  assert.match(await get('/learnings', admin), /<nav class="tabs" aria-label="Section"><a href="\/sprints" ?>Older sprint tests<\/a><a href="\/learnings" aria-current="page">Learnings<\/a><\/nav>/);
  for (const p of ['/to-post/posted', '/to-post/tonight', '/downloads']) {
    const tabsOf = (await get(p, admin)).match(/<nav class="tabs" aria-label="Section">([\s\S]*?)<\/nav>/)[1];
    assert.ok(!tabsOf.includes('/sprints') && !tabsOf.includes('/learnings'), `${p}: no Sprints or Learnings in Signal's tabs`);
  }
  assert.match(await get('/to-post/posted', admin), /<p class="small muted" id="older-sprints"><a href="\/sprints">Older sprint tests<\/a><\/p>/, 'one quiet door');
  assert.match(await get('/drops', admin), /<nav class="tabs" aria-label="Section"><a href="\/campaigns" ?>Campaigns<\/a><a href="\/drops" aria-current="page">Drops<\/a><\/nav>/);
});

test('no count on the bar', async () => {
  for (const cookie of [admin, editor]) {
    const t = await get('/', cookie);
    assert.doesNotMatch(header(t), /class="count"|Gates · \d/);
    assert.doesNotMatch(tabbar(t).replace(/<svg[\s\S]*?<\/svg>/g, ''), /\d|badge/);
  }
});

test('search: a native dialog with the places and the commands; saves and pieces from /search.json', async () => {
  const t = await get('/radar', editor);
  assert.match(header(t), /<button type="button" class="quiet search-btn" data-cmdk [^>]*aria-keyshortcuts="Meta\+K Control\+K"/);
  const dlg = t.match(/<dialog class="cmdk" id="cmdk"[\s\S]*?<\/dialog>/)[0];
  assert.match(dlg, /role="combobox"/);
  for (const href of [...PLACE_HREFS, '/radar/patterns', '/footage', '/to-post/tonight', '/to-post']) assert.ok(hrefs(dlg).includes(href), href);
  assert.match(dlg, /Lens · Patterns/);
  assert.match(dlg, /What are we making\?/, 'each space with its question');
  assert.match(t, /<script src="\/static\/fx\/cmdk\.js\?v=\w+" defer><\/script>/);
  const r = await fetch(`${base}/search.json`, { headers: { cookie: editor } });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.deepEqual(d.saves[0], { href: d.saves[0].href, n: d.saves[0].n, title: 'Bigger-Than-Life Chart', sub: 'polyphony_digital · TikTok' });
  assert.match(d.saves[0].href, /^\/units\/\d+$/);
  assert.ok(Array.isArray(d.pieces));
  // not for someone logged out
  assert.notEqual((await fetch(`${base}/search.json`, { redirect: 'manual' })).status, 200);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'fx', 'cmdk.js'), 'utf8');
  assert.match(js.slice(0, 400), /Source: .*\(MIT/);
  assert.match(js, /Nothing for/);
});

test('the bar at every width: the seven places at the bottom under 1024 px, never no menu', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  const at1023 = css.slice(css.indexOf('@media (max-width: 1023px) {\n  body.app { --dock'));
  assert.match(at1023, /^@media \(max-width: 1023px\) \{\n  body\.app \{ --dock: var\(--tab-h\); \}\n  \.topnav \{ display: none; \}/);
  assert.match(at1023, /\.tabbar \{ position: fixed;[^}]*display: grid; grid-template-columns: repeat\(7, minmax\(0, 1fr\)\);/);
  // floating layers sit above the bottom bar
  assert.match(css, /\.toast-tray, \.toast \{ position: fixed; z-index: var\(--z-toast\); left: 0; right: 0; bottom: var\(--float-bottom\);/);
});

test('the preview of a space’s pages: the six spaces, with a mouse, from 1024 px', async () => {
  const dd = t => t.match(/<div class="dd" id="dd">[\s\S]*?<main/)[0];
  const panel = (t, id) => dd(t).match(new RegExp(`<div class="dd-panel p-(\\w+)" id="p-${id}"[\\s\\S]*?(?=<div class="dd-panel|<main)`));
  for (const cookie of [admin, editor]) {
    const t = await get('/radar/patterns', cookie);
    // the hub is one page: no preview; the six spaces open theirs (aria-controls)
    assert.deepEqual([...topnav(t).matchAll(/data-menu="(\w+)" aria-controls="p-\1"/g)].map(m => m[1]), ['core', 'lens', 'studio', 'signal', 'stage', 'atlas']);
    assert.ok(!t.includes('id="p-hub"'));
    assert.ok(t.indexOf('<div class="dd" id="dd">') > t.indexOf('</header>'), 'outside the bar: a fixed layer, so the page never moves');
    // the pages are the place's own tabs, in their order
    assert.deepEqual(hrefs(panel(t, 'core')[0]), ['/brand', '/characters']);
    assert.deepEqual(hrefs(panel(t, 'lens')[0]), ['/radar', '/radar/patterns', '/radar/tensions', '/radar/brands', '/library']);
    assert.deepEqual(hrefs(panel(t, 'studio')[0]), ['/ideas', '/batches', '/productions', '/to-post']);
    assert.deepEqual(hrefs(panel(t, 'signal')[0]), ['/to-post/posted', '/to-post/tonight', '/downloads']);
    assert.deepEqual(hrefs(panel(t, 'stage')[0]), ['/campaigns', '/drops']);
    assert.deepEqual(hrefs(panel(t, 'atlas')[0]), ['/to-post/accounts', '/connect']);
    for (const id of ['core', 'lens', 'studio', 'signal', 'stage', 'atlas']) assert.equal(panel(t, id)[1], 'media', `${id}: rows beside a column of art`);
    // a grey ceramic tile per row (Dumitru's patterns); the page you are on is marked
    assert.deepEqual([...panel(t, 'lens')[0].matchAll(/data-art="([\w-]+)"/g)].map(m => m[1]), ['tile-07', 'tile-01', 'tile-08', 'tile-10', 'tile-06']);
    assert.match(panel(t, 'lens')[0], /<a class="d-item" href="\/radar\/patterns" data-img="1" aria-current="page"><b>Patterns<\/b>/);
  }
  assert.ok(!(await get('/login', '')).includes('id="dd"'), 'not on the login');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  assert.match(css, /@media \(max-width: 1023px\) \{ \.dd \{ display: none; \} \}/, 'none under 1024 px, where the bottom bar takes the places');
  assert.match(css, /\.dd \{[^}]*position: fixed;/);
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\) \{ \.d-item:hover/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.dd-panel, \.d-media i \{ filter: none !important; \} \}/);
  assert.match(css, /\.dd-panel\.seen \.d-media i \{ background-image: var\(--art\); \}/, 'a panel\'s tiles load only when it is about to open');
  assert.doesNotMatch(css, /\.d-media i\[data-art="(rosette|flow|ripple|tiles)"/, 'the Figma art is no longer in the preview');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'vetto-fx.js'), 'utf8');
  assert.match(js, /pointerType !== 'mouse'/, 'a mouse opens it, never a touch');
  assert.match(js, /e\.key !== 'ArrowDown'/, 'the keyboard opens it with the down arrow');
});

test('the live glow of the preview: one slot per panel, beside the words; loaded late, run only while open, still for reduced motion', async () => {
  const t = await get('/radar', admin);
  const dd = t.match(/<div class="dd" id="dd">[\s\S]*?<main/)[0];
  // one slot in each panel: the column of tiles beside the rows
  assert.equal((t.match(/data-glow/g) || []).length, 6, 'only in the preview');
  assert.equal((dd.match(/<div class="d-media" data-glow aria-hidden="true">/g) || []).length, 6);
  assert.ok(!t.includes('fx/glow.js'), 'no page carries the glow: vetto-fx.js fetches it on the first approach');
  const fx = fs.readFileSync(path.join(ROOT, 'public', 'vetto-fx.js'), 'utf8');
  assert.match(fx, /matchMedia\('\(prefers-reduced-motion: reduce\), \(prefers-reduced-transparency: reduce\), \(max-width: 1023px\)'\)/, 'still pictures for reduced motion or transparency, and nothing under 1024 px');
  assert.match(fx, /glow\?\.mount\(null\); \/\/ nothing runs while the menu is closed/);
  const glow = fs.readFileSync(path.join(ROOT, 'public', 'fx', 'glow.js'), 'utf8');
  assert.match(glow, /0\.5 \* Math\.min\(devicePixelRatio \|\| 1, 2\)/, 'half resolution, device pixels capped');
  assert.match(glow, /visibilitychange', \(\) => \(document\.hidden \? stop\(\) : start\(\)\)/, 'stops in a hidden tab');
  assert.match(glow, /float w3 = w \* w \* w;/, 'colours weighted by the cube of their weight: overlaps stay saturated');
  assert.match(glow, /if \(!gl\) return null;/, 'without WebGL, nothing: the still picture stays');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  assert.match(css, /\.dd \[data-glow\] > canvas \{ position: absolute;[^}]*pointer-events: none;/);
  assert.match(css, /\.p-media \{ width: 620px; display: grid; grid-template-columns: 248px minmax\(0, 1fr\); \}/, 'the words keep their own column');
});

test('the tiles: 13 grey ceramic tiles, one per row, neighbours never the same; loaded only with their panel', async () => {
  const t = await get('/radar', editor);
  const dd = t.match(/<div class="dd" id="dd">[\s\S]*?<main/)[0];
  const panels = [...dd.matchAll(/<div class="dd-panel p-media" id="p-(\w+)"[\s\S]*?(?=<div class="dd-panel|<main)/g)];
  assert.equal(panels.length, 6);
  const used = new Set();
  for (const [html, id] of panels) {
    const tiles = [...html.matchAll(/data-art="(tile-\d\d)" style="--art:url\(\/static\/brand\/art\/tiles\/(tile-\d\d)\.webp\?v=\w+\)"/g)];
    assert.equal(tiles.length, (html.match(/class="d-item/g) || []).length, `${id}: a tile per row`);
    tiles.forEach((m, i) => { assert.equal(m[1], m[2]); used.add(m[1]); if (i) assert.notEqual(m[1], tiles[i - 1][1], `${id}: neighbouring rows differ`); });
  }
  assert.equal(used.size, 13, 'every tile is used');
  // the files: 13 of them, each 80 KB or less, and the script that made them
  const dir = path.join(ROOT, 'public', 'brand', 'art', 'tiles');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.webp')).sort();
  assert.deepEqual(files, Array.from({ length: 13 }, (_, i) => `tile-${String(i + 1).padStart(2, '0')}.webp`));
  for (const f of files) assert.ok(fs.statSync(path.join(dir, f)).size <= 80 * 1024, `${f} is light`);
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'tiles-gray.py')), 'the script that made them, to repeat it');
  // the Figma art stays for the login, the landing and /design
  for (const a of ['rosette-light', 'flow', 'ripple', 'tiles']) assert.ok(fs.existsSync(path.join(ROOT, 'public', 'brand', 'art', `${a}.webp`)), a);
});
