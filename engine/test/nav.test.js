// The frame (lib/html.js; rebrand stage 0a, round 16, 2 Nov 2026): the corner drawing opens the hub and the six spaces,
// the lockup, the space's own tabs with Overview first, one Customize on page types A–E, the account icon (Account,
// Settings, Log out). The head only on a space's base page; a crumb on an adjacent page. "+ Create" left the bar: each
// way to start lives on its tab. Search (⌘K) stays as a shortcut and a native dialog; the seven places stay in a bar at
// the bottom on a phone. Every old address stays. No count on the bar. Nothing is paid.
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
const header = t => t.match(/<header class="header r16-top[" ][\s\S]*?<\/header>/)[0];
const topTabs = t => t.match(/<nav class="r16-tabs"[\s\S]*?<\/nav>/)[0];
const switcher = t => t.match(/<div class="r16-sw"[\s\S]*?<\/nav>/)[0];
const tabbar = t => t.match(/<nav class="tabbar"[\s\S]*?<\/nav>/)[0];
const hrefs = s => [...s.matchAll(/<a [^>]*?href="([^"]+)"/g)].map(m => m[1]);
const words = s => [...s.matchAll(/<span>([^<]+)<\/span><\/a>/g)].map(m => m[1]);
const tabWords = s => [...s.matchAll(/>([^<>]+)<\/a>/g)].map(m => m[1]);
const current = s => [...s.matchAll(/<a [^>]*href="([^"]+)"[^>]*aria-current="(?:page|true)"/g)].map(m => m[1]);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);  // Dumitru, the admin
  editor = await login(2); // Alina
  // Ideas waiting at both gates: the bar used to show their number next to Gates.
  const sid = Number(run(`INSERT INTO sprints (brand_id, number, core_message, status) VALUES (1, 1, 'Dinner without the debate', 'testing')`).lastInsertRowid);
  run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status) VALUES (1, ?, 'Five people. One order.', 'claude', 'proposed')`, sid);
  run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status) VALUES (1, ?, 'One swipe each.', 'claude', 'panel')`, sid);
  run(`INSERT INTO radar_items (brand_id, url, author_name, title, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'polyphony_digital', 'a dinner video', '{"format_name":"Bigger-Than-Life Chart"}', 'done')`);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const SPACE_HREFS = ['/', '/core', '/lens', '/studio', '/signal', '/stage', '/atlas'];
const PLACE_HREFS = ['/', '/brand', '/radar', '/ideas', '/to-post/posted', '/campaigns', '/to-post/accounts'];
const PLACE_WORDS = ['Hub', 'Core', 'Lens', 'Studio', 'Signal', 'Stage', 'Atlas'];

test('the round 16 bar: the corner drawing opens the hub and the six spaces; the lockup; the space\'s own tabs, Overview first', async () => {
  for (const cookie of [admin, editor]) {
    const t = await get('/radar/patterns', cookie);
    // the switcher: a <details>, so it opens without JavaScript; each space a link that plays switch B (data-space)
    assert.match(header(t), /<details class="r16-switch"><summary class="r16-mono"[^>]*><img src="\/static\/brand\/spaces\/ink\/lens\.png"/);
    assert.deepEqual(hrefs(switcher(t)), SPACE_HREFS);
    assert.deepEqual([...switcher(t).matchAll(/data-space="(\w+)"/g)].map(m => m[1]), ['hub', 'core', 'lens', 'studio', 'signal', 'stage', 'atlas']);
    assert.match(switcher(t), /class="lens here" aria-current="true"/);
    assert.match(header(t), /<a class="lockup" href="\/lens">vetto<span>Lens<\/span><\/a>/);
    assert.deepEqual(hrefs(topTabs(t)), ['/lens', '/radar', '/radar/trends', '/radar/patterns', '/radar/tensions', '/radar/brands', '/library']);
    assert.deepEqual(tabWords(topTabs(t)), ['Overview', 'Saves', 'Trends', 'Patterns', 'Feelings', 'Accounts', 'Ads library']);
    // the bottom bar on a phone keeps the seven places, as it was
    assert.deepEqual(hrefs(tabbar(t)), PLACE_HREFS);
    assert.deepEqual(words(tabbar(t)), PLACE_WORDS);
    // what left the bar: the places row, the previews, + Create, the visible search
    for (const old of ['class="topnav"', 'class="menu create"', 'search-btn', 'id="dd"', 'class="nav-more"', 'class="sheet"']) {
      assert.ok(!t.includes(old), `the page no longer has ${old}`);
    }
  }
  // the short address of each space is its round 16 dashboard (rebrand stage 0b, routes/dashboards.js)
  for (const short of ['/core', '/lens', '/studio', '/signal', '/stage', '/atlas']) {
    const r = await fetch(base + short, { redirect: 'manual', headers: { cookie: admin } });
    assert.equal(r.status, 200, short);
    assert.match(await r.text(), new RegExp(`<div id="r16"[^>]*data-space="${short.slice(1)}"`), `${short} draws its dashboard`);
  }
  for (const [space, tabs] of [['core', ['/core', '/brand', '/characters']], ['studio', ['/studio', '/ideas', '/batches', '/productions', '/to-post', '/studio/hooks']],
    ['signal', ['/signal', '/to-post/posted', '/to-post/tonight', '/downloads', '/links', '/signal/diagnosis']], ['stage', ['/stage', '/campaigns', '/drops', '/stage/store', '/stage/tests', '/stage/spend']],
    ['atlas', ['/atlas', '/to-post/accounts', '/connect']]]) {
    const t = await get(`/${space}`, admin);
    assert.deepEqual(hrefs(topTabs(t)), tabs, space);
  }
});

test('the head only on a space\'s base page; a tab page opens on its content; an adjacent page has a crumb and its title', async () => {
  // base page: Overview lit, the head (label, title, line)
  const core = await get('/core', admin);
  assert.match(core, /data-frame="base"[^>]*data-page-type="A"/);
  assert.match(topTabs(core), /<a href="\/core" class="on" aria-current="page">Overview<\/a>/);
  assert.match(core, /<div id="r16"[^>]*data-space="core"[\s\S]*<section class="head">[\s\S]*vetto · Core/, 'the head, drawn by the dashboard (stage 0b)');
  // a tab page: its tab lit, no head, no crumb, and the page does not draw the tabs a second time
  const radar = await get('/radar', admin);
  assert.match(radar, /data-frame="tab"/);
  assert.match(topTabs(radar), /<a href="\/radar" class="on" aria-current="page">Saves<\/a>/);
  assert.ok(!radar.includes('r16-head') && !radar.includes('r16-crumbs'));
  assert.ok(!radar.includes('<nav class="tabs" aria-label="Section">'), 'the space\'s tabs are in the bar only');
  // adjacent pages: the crumb Space › Tab › Page, their tab lit (aria-current="true", not the page)
  for (const [u, crumb, lit] of [['/radar/download', ['/lens', '/radar'], '/radar'], ['/characters/put', ['/studio', '/productions'], '/productions'],
    ['/brand/book', ['/core', '/brand'], '/brand']]) {
    const t = await get(u, admin);
    assert.match(t, /data-frame="adjacent"/, u);
    const c = t.match(/<nav class="r16-crumbs"[\s\S]*?<\/nav>/);
    assert.ok(c, `${u} has the crumb`);
    assert.deepEqual(hrefs(c[0]), crumb, u);
    assert.match(c[0], /<b aria-current="page">[^<]+<\/b>/);
    assert.deepEqual(current(topTabs(t)), [lit], `${u} lights ${lit}`);
    assert.ok(!t.includes('r16-head'), `${u}: no head`);
  }
  // a hub page that is not a tab: Hub › Settings (or Account) › page
  assert.match(await get('/help', admin), /<nav class="r16-crumbs"[^>]*><a href="\/">Hub<\/a>[\s\S]*<span>Settings<\/span>/);
  assert.match(await get('/account', admin), /<nav class="r16-crumbs"[\s\S]*<span>Account<\/span>/);
});

test('the four ways to start something live on their tabs now: Lens › Saves and Studio › Productions', async () => {
  for (const cookie of [admin, editor]) {
    const radar = await get('/radar', cookie);
    assert.match(radar, /<a class="button" href="\/radar\/download">Download a video<\/a>/, 'from the lead block (#179)');
    assert.match(radar, /<a class="button primary" href="#save">Save a video<\/a>/);
    assert.match(radar, /<div class="card add" id="save">/);
    const prod = await get('/productions', cookie);
    assert.match(prod, /<a class="button primary" href="\/footage">Drop footage<\/a><a class="button" href="\/characters\/put">Put a character in<\/a>/);
  }
});

test('Customize: one button on page types A to E only, with the hooks stage 0b uses', async () => {
  for (const [u, type, shows] of [['/core', 'A', true], ['/characters', 'B', true], ['/radar', 'C', true], ['/batches', 'D', true], ['/brand/book', 'H', false],
    ['/radar/download', 'F', false], ['/connect', 'I', false], ['/help', 'H', false]]) {
    const t = await get(u, admin);
    assert.match(t, new RegExp(`<body [^>]*data-page-type="${type}"`), u);
    assert.equal(t.includes('<button type="button" class="r16-tb" id="r16-arrange" data-customize aria-pressed="false">'), shows, `${u}: Customize ${shows ? 'shows' : 'does not show'}`);
    assert.equal((header(t).match(/data-customize/g) || []).length, shows ? 1 : 0);
  }
  assert.match(await get('/radar', admin), /<script src="\/static\/fx\/frame\.js\?v=\w+" defer><\/script>/);
});

test('the account icon: Account, Settings, Take the tour, Log out', async () => {
  const me = t => header(t).match(/<details class="menu r16-me">([\s\S]*?)<\/details>/)[1];
  const a = me(await get('/radar', admin));
  assert.match(a, /<summary class="r16-tb icon" id="r16-meb" aria-label="Your account: Dumitru/);
  // the clear map (16 Nov 2026) has no place for Atlas in the bar: the map of the brand moved to the account menu
  assert.deepEqual(hrefs(a), ['/atlas', '/account', '/radar/shortcut', '/connect', '/paid', '/help', '/admin/people', '/design', '/admin/users', '/admin/doctor', '/?tour=1']);
  assert.match(a, /<p class="menu-h">Account<\/p>[\s\S]*<p class="menu-h">Settings<\/p>[\s\S]*<form method="post" action="\/logout"><button class="link">Log out<\/button><\/form>/);
  const e = me(await get('/radar', editor));
  assert.deepEqual(hrefs(e), ['/atlas', '/account', '/radar/shortcut', '/connect', '/paid', '/help', '/?tour=1'], 'no design system or admin pages for Alina');
  // The sprint tests left Signal's tabs (Q12): their own two tabs on their pages; Drops is Stage's (in the bar)
  assert.match(await get('/learnings', admin), /<nav class="tabs" aria-label="Section"><a href="\/sprints" ?>Older sprint tests<\/a><a href="\/learnings" aria-current="page">Learnings<\/a><\/nav>/);
  assert.ok(!topTabs(await get('/learnings', admin)).includes('/sprints'));
  assert.match(topTabs(await get('/drops', admin)), /<a href="\/campaigns" >Campaigns<\/a><a href="\/drops" class="on" aria-current="page">Drops<\/a>/);
});

test('each page lights its space at the bottom', async () => {
  const cases = [['/', '/'], ['/radar/patterns', '/radar'], ['/library', '/radar'], ['/footage', '/ideas'], ['/ideas', '/ideas'], ['/productions', '/ideas'],
    ['/to-post', '/ideas'], ['/to-post/tonight', '/to-post/posted'], ['/downloads', '/to-post/posted'], ['/campaigns', '/campaigns'], ['/connect', '/to-post/accounts'],
    ['/brand', '/brand'], ['/characters', '/brand'], ['/characters/put', '/ideas']];
  for (const [page, place] of cases) assert.deepEqual(current(tabbar(await get(page, admin))), [place], `${page} marks ${place} at the bottom`);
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

test('no count on the bar', async () => {
  for (const cookie of [admin, editor]) {
    const t = await get('/', cookie);
    assert.doesNotMatch(header(t), /class="count"|Gates · \d/);
    assert.doesNotMatch(tabbar(t).replace(/<svg[\s\S]*?<\/svg>/g, ''), /\d|badge/);
  }
});

test('search: a native dialog with the places and the commands; saves and pieces from /search.json', async () => {
  const t = await get('/radar', editor);
  assert.ok(!header(t).includes('search-btn'), 'no visible Search in the bar: ⌘K stays as a keyboard shortcut');
  const dlg = t.match(/<dialog class="cmdk" id="cmdk"[\s\S]*?<\/dialog>/)[0];
  assert.match(dlg, /role="combobox"/);
  for (const href of [...PLACE_HREFS, '/radar/patterns', '/footage', '/characters/put', '/radar/download', '/radar?add=1', '/to-post/tonight', '/to-post']) assert.ok(hrefs(dlg).includes(href), href);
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
