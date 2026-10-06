// The Ads library (routes/library.js, lib/library.js): the page with no library, the admin's import and what it changed,
// the filters and the search, the patterns, and the pins that ground a unit's ad suggestions first (lib/ads.js).
// The library is a small fixture with made-up brands, never real Spyglass data. Claude runs in demo mode: nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-library-'));
const ENV = {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off', ENGINE_CREATOR_BASELINE: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '',
  PUBLIC_BASE_URL: 'http://localhost:0',
};
Object.assign(process.env, ENV);

// The fixture: made-up brands. One ad without an id is left out by the import.
const media = n => `https://example.com/media/${n}.mp4`;
const thumb = n => `https://example.com/thumbs/${n}.webp`;
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString();
const LIB = {
  source: 'Spyglass (test fixture)', collected_at: daysAgo(20), note: 'Made-up brands for the tests.', queries: ['food delivery app order dinner'],
  items: [
    { id: 'fx:snackly-1', brand: 'Snackly', channel: 'META_AD', format: 'VIDEO', categories: ['Day in the life'], title: 'Too tired to choose dinner?',
      hook: 'Long day, empty fridge, one swipe', days_run: 40, impressions: 'Top 4%', active: true, start: '2026-08-20', funnel: 'MOFU',
      mechanism: 'The viewer\'s own evening, then the app ends the problem in one move.', query: 'food delivery app order dinner',
      thumbnail_url: thumb('snackly-1'), media_url: media('snackly-1') },
    { id: 'fx:snackly-2', brand: 'Snackly', channel: 'META_AD', format: 'VIDEO', categories: ['Skit'], title: 'Group chat cannot decide', hook: 'five friends, zero decisions',
      days_run: 22, impressions: 'Top 20%', active: true, query: 'group order dinner', thumbnail_url: thumb('snackly-2'), media_url: media('snackly-2') },
    { id: 'fx:bitebox-1', brand: 'Bitebox', channel: 'TIKTOK', format: 'VIDEO', categories: ['Text Overlay'], title: 'what should we eat tonight', views: '1.2M views',
      active: true, why_winner: '1.2M views, organic outlier', thumbnail_url: thumb('bitebox-1'), media_url: media('bitebox-1') },
    { id: 'fx:noshwave-1', brand: 'Noshwave', channel: 'META_AD', format: 'IMAGE', categories: ['Discount or Offer'], title: 'First order voucher',
      hook: 'your first order, on us', days_run: 5, impressions: 'Top 60%', funnel: 'BOFU', media_url: 'https://example.com/media/noshwave-1.jpg' },
    { id: 'fx:stretchly-1', brand: 'Stretchly', channel: 'META_AD', format: 'VIDEO', categories: ['Tutorial'], title: 'Morning yoga flow', hook: 'ten minutes of yoga',
      days_run: 2, impressions: 'Top 90%', query: 'yoga stretching', media_url: media('stretchly-1') },
    { id: 'fx:crumbs-1', brand: 'Crumbs', channel: 'INSTAGRAM', format: 'CAROUSEL', categories: ['Skit'], title: 'Late night café run', views: '30K views' },
    { brand: 'No id', title: 'left out: no id' },
  ],
  patterns: [{ brand: 'Snackly', type: 'AD_ANGLE', window_days: 90, groups: [{ name: 'Tired after work, dinner decided', count: 12 }, { name: 'Group order', count: 4 }] }],
};
// A week later: one ad the same, one with a longer run, one new.
const NEXT = { source: 'Spyglass (test fixture)', collected_at: daysAgo(2), items: [
  LIB.items[0], { ...LIB.items[1], days_run: 30 },
  { id: 'fx:crumbs-2', brand: 'Crumbs', channel: 'TIKTOK', format: 'VIDEO', categories: ['Skit'], title: 'The last fry', hook: 'who took the last fry', views: '89K views', media_url: media('crumbs-2') },
] };
const libFile = path.join(dir, 'winning-ads.json');

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const winning = await import('../lib/winning.js');
const library = await import('../lib/library.js');
const ads = await import('../lib/ads.js');

// A content unit: a Radar save about dinner with one adaptation. A save without adaptations is not offered for pins.
const ANALYSIS = { format_name: 'Calm Flex Walk', format_definition: 'One caption over a calm walk.', mechanics: 'the small trigger and the calm pose',
  hook: { on_screen_text: 'me after one swipe picked dinner' },
  adaptations: [{ title: 'Two-Second Main Character', hook: 'me after one swipe picked dinner', beats: 'walk, caption, swipe insert', why: 'dinner decided, food delivery' }] };
const unitId = Number(run(`INSERT INTO radar_items (url, platform, author_name, why, territory, signal, analysis, analysis_status, status)
  VALUES ('https://www.tiktok.com/@walker/video/111', 'tiktok', 'Walker', 'the calm flex is us when dinner is decided', 'Indecision: what do we eat?', 'save', ?, 'done', 'analyzed')`,
JSON.stringify(ANALYSIS)).lastInsertRowid);
const bareId = Number(run(`INSERT INTO radar_items (url, why) VALUES ('https://www.tiktok.com/@bare/video/222', 'nothing yet')`).lastInsertRowid);

let server, base, admin, editor;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);    // Dumitru, the admin
  editor = await login(2);   // Alina
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, cookie = admin) => { const r = await fetch(base + u, { redirect: 'manual', headers: cookie ? { cookie } : {} }); return { status: r.status, text: await r.text(), location: r.headers.get('location') }; };
const post = (u, body = {}, cookie = admin) => fetch(base + u, { method: 'POST', redirect: 'manual',
  headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const upload = (data, { cookie = admin, replace = false, name = 'export.json' } = {}) => {
  const fd = new FormData();
  fd.set('file', new Blob([typeof data === 'string' ? data : JSON.stringify(data)], { type: 'application/json' }), name);
  if (replace) fd.set('replace', '1');
  return fetch(`${base}/library/import`, { method: 'POST', redirect: 'manual', headers: cookie ? { cookie } : {}, body: fd });
};
const msg = r => { const u = new URL(r.headers.get('location'), base); return u.searchParams.get('err') || u.searchParams.get('ok') || ''; };
const isErr = r => new URL(r.headers.get('location'), base).searchParams.has('err');
// The example cards on a page, in order.
const cards = page => [...page.matchAll(/<article class="card ex" id="ex-([^"]+)"/g)].map(m => m[1]);
const cardOf = (page, id) => page.split('<article class="card ex"').find(c => c.startsWith(` id="ex-${id}"`)) || '';
const strongest = ids => [...ids].sort((a, b) => library.byStrength(...[a, b].map(id => winning.load().items.find(x => x.id === id))));

test('with no library, the page says what it is and how to fill it', async () => {
  assert.ok(!fs.existsSync(libFile));
  const { status, text } = await get('/library');
  assert.equal(status, 200);
  assert.match(text, /<h1[^>]*>Ads library<\/h1>/);
  assert.match(text, /No ads library yet/);
  assert.match(text, /In Claude Code, ask Spyglass for the winning ads/);
  assert.match(text, /Import the file below\./);
  assert.match(text, /npm run ads:library -- import export\.json/);
  assert.match(text, /<details class="card" id="import" open>/, 'the admin\'s import is open');
  assert.match(text, /<form method="post" action="\/library\/import" enctype="multipart\/form-data"/);
  assert.doesNotMatch(text, /class="card ex"/);
  // In the Content units menu and tabs, next to Productions.
  assert.match(text, /<a class="nav-link on" href="\/units"/);
  assert.match(text, /href="\/productions"><strong>Productions<\/strong>.*?<\/a><a class="d-item" href="\/library"><strong>Ads library<\/strong>/s);
  assert.match(text, /<a href="\/library" aria-current="page">Ads library<\/a>/);
  // Anyone else is told who imports it.
  const ed = (await get('/library', editor)).text;
  assert.match(ed, /Ask Dumitru to import it on this page\./);
  assert.doesNotMatch(ed, /action="\/library\/import"/);
  // The unit page has a place for pins, with the way to the library.
  const unit = (await get(`/units/${unitId}`)).text;
  assert.match(unit, /<div class="pins" id="pins">/);
  assert.match(unit, /None yet\. Pin a winning ad from the Ads library/);
  assert.ok(unit.includes(`href="/library?unit=${unitId}"`));
});

test('the import needs the admin, uses the same check as the script, and says what changed', async () => {
  // Not logged in, or not the admin: nothing is written.
  const anon = await upload(LIB, { cookie: null });
  assert.equal(anon.status, 302);
  assert.match(anon.headers.get('location'), /^\/login/);
  assert.equal((await upload(LIB, { cookie: editor })).status, 403);
  assert.ok(!fs.existsSync(libFile));
  // A file that is not an export is refused, and nothing is written.
  let r = await upload('{not json');
  assert.ok(isErr(r));
  assert.match(msg(r), /not valid JSON/);
  r = await upload({ hello: 'world' });
  assert.match(msg(r), /holds no ads/);
  r = await upload([{ brand: 'No id', title: 'x' }]);
  assert.match(msg(r), /None of the 1 ads in this file can be used/);
  assert.ok(!fs.existsSync(libFile));
  assert.equal(all('SELECT id FROM library_imports').length, 0);

  r = await upload(LIB);
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /^\/library\?import=1&ok=.*#import$/);
  assert.equal(msg(r), 'Read 7 ads: 6 added, 0 updated, 0 unchanged. 1 left out: no id, or no title or hook. The library now has 6.');
  assert.equal(winning.load(libFile).items.length, 6);
  const rec = one('SELECT * FROM library_imports ORDER BY id DESC LIMIT 1');
  assert.equal(rec.created_by, 1);
  assert.equal(rec.file, 'export.json');
  assert.equal(JSON.parse(rec.report).added.length, 6);
  // Collected 20 days ago: due for a refresh.
  let page = (await get('/library')).text;
  assert.match(page, /6 examples from Spyglass \(test fixture\) · collected .* · 20 days ago <span class="pill warn">Due for a refresh<\/span>/);
  assert.match(page, /Older than a week: collect a new export from Spyglass in Claude Code and <a href="#import">import it below<\/a>/);
  assert.match(page, /Made-up brands for the tests\./);

  // A week later: the same ad unchanged, a longer run updated, a new ad added; the rest kept.
  r = await upload(NEXT, { name: 'next.json' });
  assert.equal(msg(r), 'Read 3 ads: 1 added, 1 updated, 1 unchanged, 4 others kept. The library now has 7.');
  page = (await get('/library?import=1')).text;
  assert.match(page, /<details class="card" id="import" open>/);
  assert.match(page, /<h3>Last import<\/h3>/);
  assert.match(page, /<code>next\.json<\/code>/);
  assert.match(page, /<summary>Added \(1\)<\/summary><ul class="small plain"><li><a href="#ex-fx:crumbs-2">Crumbs · The last fry<\/a>/);
  assert.match(page, /<summary>Updated \(1\)<\/summary><ul class="small plain"><li><a href="#ex-fx:snackly-2">Snackly · Group chat cannot decide<\/a>/);
  assert.match(page, /2 days ago <span class="pill ok">Fresh<\/span>/);
  assert.equal(winning.load(libFile).items.find(x => x.id === 'fx:snackly-2').days_run, 30);

  // The script imports through the same function: the same export again changes nothing.
  const nextFile = path.join(dir, 'next.json');
  fs.writeFileSync(nextFile, JSON.stringify(NEXT));
  const out = execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ads-library.js'), 'import', nextFile],
    { env: { ...process.env, ...ENV }, encoding: 'utf8' });
  assert.match(out, /0 added, 0 updated, 3 unchanged, 4 others kept\./);
  assert.equal(winning.load(libFile).items.length, 7);

  // Start over: only the file's ads stay, and the page says how many left.
  r = await upload({ items: [LIB.items[0], LIB.items[2]] }, { replace: true });
  assert.equal(msg(r), 'Read 2 ads: 0 added, 0 updated, 2 unchanged, 5 removed. The library now has 2.');
  assert.equal(winning.load(libFile).items.length, 2);
  assert.match((await get('/library?import=1')).text, /<summary>Removed \(5\)<\/summary>/);

  // A broken file on disk: the page says so, and only a replace overwrites it.
  fs.writeFileSync(libFile, '{broken');
  page = (await get('/library')).text;
  assert.match(page, /The winning-ads library could not be read/);
  assert.match(page, /Import a new export below, with &quot;Start over&quot; ticked\./);
  r = await upload(NEXT);
  assert.match(msg(r), /could not be read.*Tick "Start over" to replace it with this file\./);
  r = await upload(LIB, { replace: true });
  assert.ok(!isErr(r), msg(r));
  r = await upload(NEXT);
  assert.equal(winning.load(libFile).items.length, 7);
});

test('every example is a tile of the ad itself, with its proof, hook, format, pattern and why it works, strongest first', async () => {
  const { text } = await get('/library');
  const ids = cards(text);
  assert.equal(ids.length, 7);
  assert.deepEqual(ids, strongest(ids), 'sorted by winning.strength');
  assert.equal(ids[0], 'fx:snackly-1');
  assert.equal(ids.at(-1), 'fx:stretchly-1');
  assert.match(text, /All 7 examples, strongest first/);

  const snack = cardOf(text, 'fx:snackly-1');
  assert.ok(snack.startsWith(` id="ex-fx:snackly-1" data-kind="video" data-src="${media('snackly-1')}" data-embed="" data-poster="${thumb('snackly-1')}">`), 'the viewer plays it from these');
  assert.match(snack, /<a class="ex-open" href="#ex-fx:snackly-1" data-open aria-label="Watch the ad from Snackly">/, 'a click opens it on this page, not the file');
  assert.ok(snack.includes(`<img src="${thumb('snackly-1')}"`) && snack.includes('loading="lazy"'));
  assert.match(snack, /<i class="ex-play" aria-hidden="true"><\/i>/);
  assert.match(snack, /<p class="ex-line">Long day, empty fridge, one swipe<\/p>/);
  assert.match(snack, /<p class="ex-chips">ran 40 days · reach: top 4%<\/p>/);
  assert.ok(snack.includes(`href="${media('snackly-1')}" target="_blank" rel="noopener noreferrer">Open the original`));
  assert.match(snack, /<b class="ex-brand">Snackly<\/b>/);
  assert.match(snack, /<span class="pill">Meta ad<\/span><span class="pill">Video<\/span><span class="pill">MOFU<\/span>/);
  assert.match(snack, /<p class="ex-title">Too tired to choose dinner\?<\/p>/);
  assert.match(snack, /<p class="ex-hook">"Long day, empty fridge, one swipe"<\/p>/);
  assert.match(snack, /<li>ran 40 days<\/li><li>reach: top 4%<\/li><li>still running<\/li><li>since 20 Aug 2026<\/li>/);
  assert.match(snack, /<dt>Pattern<\/dt><dd><a href="\/library\?pattern=Day\+in\+the\+life#examples">Day in the life<\/a><\/dd>/);
  assert.match(snack, /<dt>Why it works<\/dt><dd>The viewer&#39;s own evening, then the app ends the problem in one move\./);
  // Without a written mechanism, the pattern's; the collector's note when it says more than the proof.
  const bite = cardOf(text, 'fx:bitebox-1');
  assert.match(bite, /<li>1\.2M views<\/li><li>still running<\/li>/);
  assert.match(bite, /One line of text over simple footage/);
  assert.match(bite, /<span class="meta">1\.2M views, organic outlier<\/span>/);
  assert.match(cardOf(text, 'fx:noshwave-1'), /For FeedMe: only the sign-up voucher in the Offer section\./);
  // No thumbnail: the video's first frame, the image itself, or a quiet box.
  assert.ok(cardOf(text, 'fx:stretchly-1').includes(`<video src="${media('stretchly-1')}#t=0.1" preload="metadata" muted playsinline tabindex="-1"></video>`));
  assert.ok(cardOf(text, 'fx:noshwave-1').includes('<img src="https://example.com/media/noshwave-1.jpg"'));
  assert.match(cardOf(text, 'fx:noshwave-1'), /data-kind="image" data-src="https:\/\/example\.com\/media\/noshwave-1\.jpg"/);
  assert.match(cardOf(text, 'fx:noshwave-1'), /aria-label="View the ad from Noshwave"/);
  assert.match(cardOf(text, 'fx:crumbs-1'), /data-kind="none"[\s\S]*<span class="ex-blank">Carousel<\/span>/);
  assert.doesNotMatch(cardOf(text, 'fx:crumbs-1'), /Open the original/);
  // One viewer for the page, and its script.
  assert.equal(text.match(/<dialog class="adview" id="adview"/g).length, 1);
  assert.match(text, /<script src="\/static\/library\.js\?v=\w+" defer><\/script>/);

  // The patterns, each with its examples, and what a brand repeats.
  assert.match(text, /<section class="card" id="patterns">/);
  const skit = text.split('<article class="pt">').find(p => p.includes('<h3>Skit</h3>'));
  assert.match(skit, /<span class="count">3<\/span>/);
  assert.match(skit, /<h4>Examples of this pattern<\/h4>/);
  assert.match(skit, /href="\/library\?pattern=Skit#ex-fx:snackly-2"/);
  const brand = text.split('<article class="pt">').find(p => p.includes('<h3>Snackly</h3>'));
  assert.match(brand, /ad angles · last 90 days/);
  assert.match(brand, /<li><span>Tired after work, dinner decided<\/span><span class="count">12<\/span><\/li>/);
  assert.match(brand, /href="\/library\?q=Snackly#ex-fx:snackly-1"/);
});

test('the filters and the search narrow the cards, and say so when nothing matches', async () => {
  const ids = async q => cards((await get(`/library?${q}`)).text);
  assert.deepEqual(await ids('channel=TIKTOK'), strongest(['fx:bitebox-1', 'fx:crumbs-2']));
  assert.deepEqual(await ids('pattern=Skit'), strongest(['fx:snackly-2', 'fx:crumbs-1', 'fx:crumbs-2']));
  assert.deepEqual(await ids('format=IMAGE'), ['fx:noshwave-1']);
  assert.deepEqual(await ids('funnel=BOFU'), ['fx:noshwave-1']);
  assert.deepEqual(await ids('pattern=Skit&channel=TIKTOK'), ['fx:crumbs-2']);
  // Every word, any case, without accents; brands, hooks and patterns all count.
  assert.deepEqual(await ids('q=tired'), ['fx:snackly-1']);
  assert.deepEqual(await ids('q=SNACKLY+tired'), ['fx:snackly-1']);
  assert.deepEqual(await ids('q=cafe'), ['fx:crumbs-1']);
  assert.deepEqual(await ids('q=voucher'), ['fx:noshwave-1']);
  assert.deepEqual(await ids('q=text+overlay'), ['fx:bitebox-1']);
  // A value the library does not have is no filter.
  assert.equal((await ids('channel=FAX')).length, 7);

  const page = (await get('/library?pattern=Skit&q=fry')).text;
  assert.match(page, /1 of 7 examples, strongest first/);
  assert.match(page, /<option value="Skit" selected>Skit \(3\)<\/option>/);
  assert.match(page, /<input type="search" name="q" value="fry"/);
  assert.match(page, /<select name="funnel" aria-label="Funnel stage">/, 'the funnel filter, since the export has stages');
  assert.match(page, /<a href="\/library#examples">Clear the filters<\/a>/);
  const none = (await get('/library?q=zzzz')).text;
  assert.match(none, /No example matches these filters\./);
  assert.equal(cards(none).length, 0);

  // The same, without the page.
  const lib = winning.load();
  const f = library.filtersOf({ channel: 'META_AD', q: 'dinner', format: ['VIDEO', 'IMAGE'] }, library.facets(lib));
  assert.deepEqual(f, { channel: 'META_AD', pattern: '', format: '', funnel: '', q: 'dinner' });
  assert.deepEqual(library.browse(lib, f).map(x => x.id), ['fx:snackly-1', 'fx:snackly-2']);
  assert.equal(library.freshness({ collected_at: daysAgo(0) }).label, 'Fresh');
  assert.equal(library.freshness({ collected_at: daysAgo(40) }).level, 'bad');
  assert.equal(library.freshness({ collected_at: null }), null);
});

test('a pinned example grounds the unit\'s ad suggestions first, and shows on the unit page with Unpin', async () => {
  const u = () => ads.unit(unitId);
  // Without pins the yoga ad fits this dinner unit least.
  assert.equal(ads.winningFor(u()).items.at(-1).id, 'fx:stretchly-1');

  // The card offers the units with adaptations.
  let page = (await get('/library')).text;
  const card = cardOf(page, 'fx:stretchly-1');
  assert.match(card, /<summary>Use for a content unit<\/summary>/);
  assert.ok(card.includes(`<option value="${unitId}" >#${unitId} Calm Flex Walk</option>`));
  assert.ok(!card.includes(`<option value="${bareId}"`), 'a save without adaptations is not a unit to pin to');

  let r = await post('/library/pin', { unit: unitId, example: 'fx:stretchly-1', back: '/library?pattern=Tutorial#ex-fx:stretchly-1' });
  assert.equal(r.headers.get('location').split('?')[0], '/library');
  assert.match(r.headers.get('location'), /^\/library\?pattern=Tutorial&ok=.*#ex-fx:stretchly-1$/);
  assert.equal(msg(r), `Pinned to #${unitId} Calm Flex Walk. Its next ad suggestions build on it first.`);
  assert.match(msg(await post('/library/pin', { unit: unitId, example: 'fx:stretchly-1' })), /^Already pinned/);
  assert.match(msg(await post('/library/pin', { unit: unitId, example: 'fx:nope' })), /not in the library/);
  assert.match(msg(await post('/library/pin', { unit: 99999, example: 'fx:snackly-1' })), /does not exist/);
  assert.match(msg(await post('/library/pin', { example: 'fx:snackly-1' })), /Pick a content unit first/);
  r = await post('/library/pin', { unit: unitId, example: 'fx:noshwave-1', back: 'https://elsewhere.example/x' });
  assert.match(r.headers.get('location'), /^\/library\?ok=/, 'never back to another site');
  assert.equal(all('SELECT id FROM library_pins WHERE radar_item_id = ?', unitId).length, 2);

  // The pinned examples come first, in the order they were pinned, then the best fits; each once.
  const g = ads.winningFor(u());
  assert.deepEqual(g.items.slice(0, 2).map(x => x.id), ['fx:stretchly-1', 'fx:noshwave-1']);
  assert.equal(new Set(g.items.map(x => x.id)).size, g.items.length);
  assert.ok(g.items.length <= ads.WINNING_LIMIT);
  // The ads are written on them (demo mode: the first ad cites the first example offered).
  const sid = ads.start(unitId, { count: 3 });
  await ads.suggest(sid);
  const row = ads.get(sid);
  assert.equal(row.status, 'done', row.error);
  const data = JSON.parse(row.data);
  assert.deepEqual(data.winning.slice(0, 2).map(x => x.id), ['fx:stretchly-1', 'fx:noshwave-1']);
  assert.deepEqual(data.ads[0].based_on, ['fx:stretchly-1']);

  // The unit page shows them next to the ad suggestions, each with Unpin.
  let unit = (await get(`/units/${unitId}`)).text;
  const pins = unit.split('<div class="pins" id="pins">')[1].split('</ul>')[0];
  assert.match(pins, /Pinned examples <span class="count">2<\/span>/);
  assert.match(pins, /"ten minutes of yoga"/);
  assert.match(pins, /<form method="post" action="\/library\/unpin"><input type="hidden" name="unit" value="\d+"><input type="hidden" name="example" value="fx:stretchly-1">/);
  assert.ok(unit.indexOf('id="pins"') > unit.indexOf('id="ads"'), 'inside the ads section');

  // From the unit page: the library with one click per card.
  page = (await get(`/library?unit=${unitId}`)).text;
  assert.match(page, /Pinning examples to<\/span><a class="lib-unit-name" href="\/units\/\d+#pins">#\d+ Calm Flex Walk<\/a>/);
  assert.match(page, /2 examples pinned\./);
  assert.match(cardOf(page, 'fx:stretchly-1'), /<button class="small on">Pinned · Unpin<\/button>/);
  assert.match(cardOf(page, 'fx:snackly-1'), /action="\/library\/pin"[\s\S]*<button class="small ">Pin to this unit<\/button>/);
  assert.ok(cardOf(page, 'fx:snackly-1').includes(`name="back" value="/library?unit=${unitId}#ex-fx:snackly-1"`));
  // The plain library marks where an example is pinned.
  assert.ok(cardOf((await get('/library')).text, 'fx:stretchly-1').includes(`<option value="${unitId}" disabled>#${unitId} Calm Flex Walk (pinned)</option>`));

  // A pinned example the library loses still shows and still grounds, from the copy kept with the pin.
  const kept = fs.readFileSync(libFile);
  winning.save(winning.normalize(LIB.items.filter(x => x.id !== 'fx:noshwave-1')));
  assert.deepEqual(ads.winningFor(u()).items.slice(0, 2).map(x => x.id), ['fx:stretchly-1', 'fx:noshwave-1']);
  assert.match((await get(`/units/${unitId}`)).text, /No longer in the library: the copy kept with the pin is used\./);
  fs.writeFileSync(libFile, kept);

  // Unpin: back to the unit, and the yoga ad is last again.
  r = await post('/library/unpin', { unit: unitId, example: 'fx:stretchly-1', back: `/units/${unitId}#pins` });
  assert.match(r.headers.get('location'), new RegExp(`^/units/${unitId}\\?ok=.*#pins$`));
  assert.equal(msg(r), `Unpinned from #${unitId} Calm Flex Walk.`);
  assert.match(msg(await post('/library/unpin', { unit: unitId, example: 'fx:stretchly-1' })), /was not pinned/);
  assert.equal(ads.winningFor(u()).items[0].id, 'fx:noshwave-1');
  assert.equal(ads.winningFor(u()).items.at(-1).id, 'fx:stretchly-1');
  unit = (await get(`/units/${unitId}`)).text;
  assert.match(unit, /Pinned examples <span class="count">1<\/span>/);
});

test('the library and the pins need a login', async () => {
  for (const u of ['/library', `/library?unit=${unitId}`]) {
    const r = await get(u, null);
    assert.equal(r.status, 302, u);
    assert.match(r.location, /^\/login/);
  }
  const n = all('SELECT id FROM library_pins').length;
  for (const u of ['/library/pin', '/library/unpin']) {
    const r = await post(u, { unit: unitId, example: 'fx:snackly-1' }, null);
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /^\/login/);
  }
  assert.equal(all('SELECT id FROM library_pins').length, n, 'nothing pinned or unpinned');
});
