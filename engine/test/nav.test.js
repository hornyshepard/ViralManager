// The frame (lib/html.js). Since 24 Nov 2026 it is Veil: no bar; the wordmark and where you are open the map (a native
// popover) of the five verbs, each with its space's pages, Overview first; one Customize on page types A–E, Search, the
// account icon (Account, Settings, Log out). The head only on a space's base page; a crumb on an adjacent page. "+ Create" left the bar: each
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
// Veil's map, and in it the list of the page's own space ("Lens tabs"), as the bar's row of tabs was
const veil = t => (t.match(/<div class="veil" id="veil"[\s\S]*?<p class="veil-hint">/) || [''])[0];
const LIST_OF = { hub: 'Start', core: 'Core tabs', lens: 'Lens tabs', studio: 'Studio tabs', signal: 'Signal tabs', stage: 'Stage tabs' };
const topTabs = t => { const sp = (t.match(/data-frame-space="(\w+)"/) || [])[1]; return (t.match(new RegExp(`<nav class="veil-rows" aria-label="${LIST_OF[sp]}">[\\s\\S]*?</nav>`)) || [''])[0]; };
const tabbar = t => t.match(/<nav class="tabbar"[\s\S]*?<\/nav>/)[0];
const hrefs = s => [...s.matchAll(/<a [^>]*?href="([^"]+)"/g)].map(m => m[1]);
const words = s => [...s.matchAll(/<span>([^<]+)<\/span><\/a>/g)].map(m => m[1]);
const tabWords = s => [...s.matchAll(/<span class="veil-n">([^<]+)<\/span>/g)].map(m => m[1]);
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

// One start page and one place for ideas (phase 6, M9-M10): the Hub opens Start, Studio its Batches.
const PLACE_HREFS = ['/light', '/brand', '/radar', '/batches', '/to-post/posted', '/campaigns', '/to-post/accounts'];
const PLACE_WORDS = ['Hub', 'Core', 'Lens', 'Studio', 'Signal', 'Stage', 'Atlas'];

test('Index: no bar; the page name unfolds its siblings; the wordmark opens the five verbs stacked, each with its pages; where you are is lit', async () => {
  for (const cookie of [admin, editor]) {
    const t = await get('/radar/patterns', cookie);
    // at rest: the wordmark and where you are, one button that opens the map (a popover: it opens without JavaScript)
    assert.match(header(t), /<button type="button" class="veil-corner" id="veil-open" popovertarget="veil"/);
    assert.match(header(t), /<span class="veil-place"><i class="veil-dot"><\/i>Lens<span class="veil-sep">\/<\/span><\/span><\/button>/);
    // the page's name, and its siblings in Lens next to it (they unfold on hover or focus, without a script too)
    const sibs = header(t).match(/<div class="veil-sibs" id="veil-sibs">([\s\S]*?)<\/div>/)[1];
    assert.match(sibs, /<button type="button" class="veil-curtab" aria-expanded="false" aria-controls="veil-sib-list">Patterns/);
    assert.deepEqual(hrefs(sibs), ['/lens', '/radar', '/radar/trends', '/radar/tensions', '/radar/brands', '/library']);
    assert.match(sibs, /<a class="veil-s" href="\/radar" data-space="lens"/);
    assert.match(header(t), /data-cmdk aria-label="Search \(⌘K\)"/, 'Search sits next to the account (24 Nov 2026)');
    const map = veil(t);
    assert.match(map, /<div class="veil" id="veil" popover aria-label="Map of Vetto">/);
    // the five verbs stacked, the one you are in marked; then each verb's pages
    const stack = map.match(/<nav class="veil-stack" aria-label="Verbs">([\s\S]*?)<\/nav>/)[1];
    assert.deepEqual([...stack.matchAll(/data-verb="(\w+)"/g)].map(m => m[1]), ['start', 'understand', 'make', 'measure', 'grow']);
    assert.match(stack, /<a class="veil-verb cur" href="\/lens" data-space="lens" data-verb="understand"/, 'the verb you are in');
    // the words are the spaces' names, as the tour teaches them (10 Dec 2026), not Make, Measure, Grow
    assert.deepEqual([...stack.matchAll(/<span class="veil-w">([^<]+)<\/span>/g)].map(m => m[1]), ['Start', 'Lens · Core', 'Studio', 'Signal', 'Stage']);
    assert.match(header(t), /<span class="veil-place"><i class="veil-dot"><\/i>Lens<span class="veil-sep">/, 'the corner names the space');
    assert.deepEqual([...map.matchAll(/<section class="veil-col[^"]*" data-verb="(\w+)"/g)].map(m => m[1]), ['start', 'understand', 'make', 'measure', 'grow']);
    assert.match(map, /<section class="veil-col cur" data-verb="understand"/);
    assert.deepEqual([...map.matchAll(/<nav class="veil-rows" aria-label="([^"]+)">/g)].map(m => m[1]), ['Start', 'Lens tabs', 'Core tabs', 'Studio tabs', 'Signal tabs', 'Stage tabs']);
    assert.deepEqual(hrefs(topTabs(t)), ['/lens', '/radar', '/radar/trends', '/radar/patterns', '/radar/tensions', '/radar/brands', '/library']);
    assert.deepEqual(tabWords(topTabs(t)), ['Overview', 'Saves', 'Trends', 'Patterns', 'Feelings', 'Accounts', 'Ads library']);
    assert.deepEqual(current(map), ['/radar/patterns'], 'one page lit in the whole map');
    // each link knows its space, so a page in another space plays the Hill switch (public/fx/portal.js)
    assert.match(map, /<a class="veil-row" href="\/brand" data-href="\/brand" data-space="core"/);
    assert.match(map, /<a class="veil-verb" href="\/studio" data-space="studio" data-verb="make"/);
    // the bottom bar on a phone keeps the seven places, as it was
    assert.deepEqual(hrefs(tabbar(t)), PLACE_HREFS);
    assert.deepEqual(words(tabbar(t)), PLACE_WORDS);
    // what left: the bar's verbs and tab row, the space switcher, the places row, the previews, + Create
    for (const old of ['class="clar-verbs"', 'class="clar-row"', 'class="r16-switch"', 'class="r16-tabs"', 'class="topnav"', 'class="menu create"', 'id="dd"', 'class="nav-more"', 'class="sheet"']) {
      assert.ok(!t.includes(old), `the page no longer has ${old}`);
    }
  }
  const css = fs.readFileSync(path.join(ROOT, 'public', 'veil.css'), 'utf8');
  assert.match(css, /html:has\(#veil:popover-open\) body::after/, 'the page blurs behind the map, without JavaScript too');
  // a layer over the page, never a filter on <main>: that moved Start's fixed hill and title and turned the hill black
  assert.doesNotMatch(css, /main#main \{ filter/, 'no filter on <main>');
  assert.match(await get('/radar', admin), /<script src="\/static\/fx\/veil\.js\?v=\w+" defer><\/script>/);
  // the figures and the cards: signed-in only
  const r = await fetch(`${base}/veil.json`, { headers: { cookie: editor } });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.deepEqual(Object.keys(d.lines), ['start', 'understand', 'make', 'measure', 'grow']);
  assert.match(d.cards['/radar'].s, /saved from TikTok and Instagram/);
  assert.notEqual((await fetch(`${base}/veil.json`, { redirect: 'manual' })).status, 200);
  // the short address of each space is its round 16 dashboard (rebrand stage 0b, routes/dashboards.js)
  for (const short of ['/core', '/lens', '/studio', '/signal', '/stage', '/atlas']) {
    const r = await fetch(base + short, { redirect: 'manual', headers: { cookie: admin } });
    assert.equal(r.status, 200, short);
    assert.match(await r.text(), new RegExp(`<div id="r16"[^>]*data-space="${short.slice(1)}"`), `${short} draws its dashboard`);
  }
  for (const [space, tabs] of [['core', ['/core', '/brand', '/core/almanac', '/characters', '/core/scan', '/core/test', '/core/steps']], ['studio', ['/studio', '/batches', '/productions', '/to-post', '/studio/judge', '/studio/hooks']],
    ['signal', ['/signal', '/to-post/posted', '/to-post/tonight', '/downloads', '/links', '/coverage', '/experiments', '/signal/diagnosis', '/report']], ['stage', ['/stage', '/campaigns', '/outreach', '/drops', '/stage/store', '/stage/spend']],
  ]) {
    const t = await get(`/${space}`, admin);
    assert.deepEqual(hrefs(topTabs(t)), tabs, space);
  }
});

test('the head only on a space\'s base page; a tab page opens on its content; an adjacent page has a crumb and its title', async () => {
  // base page: Overview lit, the head (label, title, line)
  const core = await get('/core', admin);
  assert.match(core, /data-frame="base"[^>]*data-page-type="A"/);
  assert.deepEqual(current(topTabs(core)), ['/core'], 'Overview lit');
  assert.match(core, /<div id="r16"[^>]*data-space="core"[\s\S]*<section class="head">[\s\S]*vetto · Core/, 'the head, drawn by the dashboard (stage 0b)');
  // a tab page: its tab lit, no head, no crumb, and the page does not draw the tabs a second time
  const radar = await get('/radar', admin);
  assert.match(radar, /data-frame="tab"/);
  assert.deepEqual(current(topTabs(radar)), ['/radar'], 'Saves lit');
  assert.ok(!radar.includes('r16-head') && !radar.includes('r16-crumbs'));
  assert.ok(!radar.includes('<nav class="tabs" aria-label="Section">'), 'the space\'s tabs are in the map only');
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
  // "Whisper" since 25 Nov 2026: four words (Account, Brand, Team, Settings), each opening its pages; Log out under them
  // the brand's owner answers its questions again (phase 3, PR E); an editor does not
  assert.deepEqual(hrefs(a), ['/account', '/radar/shortcut', '/atlas', '/onboarding/brand?again=1', '/connect', '/paid', '/team', '/admin/people', '/admin/users', '/help', '/design', '/admin/doctor', '/?tour=1']);
  assert.deepEqual([...a.matchAll(/class="me-head"[^>]*><b>(\w+)<\/b>/g)].map(m => m[1]), ['Account', 'Brand', 'Team', 'Settings']);
  assert.match(a, /<form method="post" action="\/logout"><button class="me-out">Log out<\/button><\/form>/);
  assert.match(a, /<a class="me-row" href="\/atlas" data-pic="atlas" data-say="Atlas: the six spaces and how they join" style="--k:0"><span class="me-n">Map of the brand<\/span>/, 'each page carries its picture and its line');
  const e = me(await get('/radar', editor));
  assert.deepEqual(hrefs(e), ['/account', '/radar/shortcut', '/atlas', '/connect', '/paid', '/team', '/help', '/?tour=1'], 'no design system or admin pages for Alina');
  assert.match(e, /<b>Team<\/b>/, 'Team holds the brand\'s own page: who is in it and who approves');
  // Drops is Stage's (in the bar)
  const drops = topTabs(await get('/drops', admin));
  assert.deepEqual(hrefs(drops).slice(0, 4), ['/stage', '/campaigns', '/outreach', '/drops']);
  assert.deepEqual(current(drops), ['/drops']);
});

test('each page lights its space at the bottom', async () => {
  const cases = [['/?tour=1', '/light'], ['/radar/patterns', '/radar'], ['/library', '/radar'], ['/footage', '/batches'], ['/batches', '/batches'], ['/productions', '/batches'],
    ['/to-post', '/batches'], ['/to-post/tonight', '/to-post/posted'], ['/downloads', '/to-post/posted'], ['/campaigns', '/campaigns'], ['/connect', '/to-post/accounts'],
    ['/brand', '/brand'], ['/characters', '/brand'], ['/characters/put', '/batches']];
  for (const [page, place] of cases) assert.deepEqual(current(tabbar(await get(page, admin))), [place], `${page} marks ${place} at the bottom`);
});

test('the old addresses go to their new places (2 Nov 2026): /units to /ideas, /account-plans to How it posts', async () => {
  for (const [from, to] of [['/units', '/ideas'], ['/units?show=ready', '/ideas?show=ready'], ['/ideas', '/batches'], ['/account-plans', '/to-post/accounts#how-it-posts']]) {
    const r = await fetch(base + from, { redirect: 'manual', headers: { cookie: admin } });
    assert.equal(r.status, 301, from);
    assert.equal(r.headers.get('location'), to, `${from} goes to ${to}`);
  }
  // the sprint flow is retired (9 Dec 2026, A14): its entry pages and Boost tests go to Experiments; the tests line left the Hub
  for (const [p, to] of [['/sprints', '/experiments'], ['/sprints/new', '/experiments'], ['/learnings', '/experiments'], ['/gates', '/experiments'], ['/stage/tests', '/experiments/boost-tests']]) {
    const r = await fetch(base + p, { redirect: 'manual', headers: { cookie: admin } });
    assert.equal(r.status, 301, p);
    assert.equal(r.headers.get('location'), to, `${p} goes to ${to}`);
  }
  assert.doesNotMatch(await get('/to-post/posted', admin), /href="\/(sprints|gates|learnings)"/, 'no door into the sprint flow on Posted');
  assert.doesNotMatch(await get('/?tour=1', admin), /Tests · \d+ of 14/);
});

test('no count on the bar', async () => {
  for (const cookie of [admin, editor]) {
    const t = await get('/?tour=1', cookie);
    assert.doesNotMatch(header(t), /class="count"|Gates · \d/);
    assert.doesNotMatch(tabbar(t).replace(/<svg[\s\S]*?<\/svg>/g, ''), /\d|badge/);
  }
});

test('search: a native dialog with the places and the commands; saves and pieces from /search.json', async () => {
  const t = await get('/radar', editor);
  assert.equal((header(t).match(/class="r16-tb icon veil-search" data-cmdk/g) || []).length, 1, 'one Search button next to the account (24 Nov 2026), and ⌘K');
  // the status line as a dot in the bar (a phone, a short screen; 25 Nov 2026) opens the same search; nothing else does
  assert.equal((header(t).match(/data-cmdk/g) || []).length, 2);
  assert.match(header(t), /class="r16-tb icon vstatus-bar" data-cmdk data-state="\w+"[^>]*>\s*<span class="vstatus-dot" aria-hidden="true"><\/span><span class="sr-only vstatus-line">[^<]+<\/span>/);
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
