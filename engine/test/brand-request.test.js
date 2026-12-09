// The brand of every request (lib/brand-context.js, lib/brand-request.js; multi-brand plan PR1, D6): /b/<slug>/…,
// 404 for anyone outside the brand (as for a brand that does not exist), staff open every brand, old addresses go to
// the last-used brand, the switcher only for more than one brand, Location headers keep the prefix, and every public
// route finds its brand from the object it serves, never from a default.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-request-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { db, one, run } = await import('../lib/db.js');
const { withBrand, currentBrand, B, NoBrand } = await import('../lib/brand-context.js');
const br = await import('../lib/brand-request.js');

let server, base, T;
const users = {};
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
const NAV = { 'sec-fetch-mode': 'navigate', accept: 'text/html' };
// fetch() sets Sec-Fetch-Mode itself (cors), as a script would: a browser opening a page is sent with node:http.
function navigate(p, cookie) {
  return new Promise((resolve, reject) => http.get(base + p, { headers: { ...NAV, cookie } }, r => {
    r.resume();
    resolve({ status: r.statusCode, headers: { get: k => r.headers[k.toLowerCase()] ?? null } });
  }).on('error', reject));
}
const get = (p, cookie, headers = { accept: 'text/html' }) => (headers === NAV ? navigate(p, cookie)
  : fetch(base + p, { redirect: 'manual', headers: { ...headers, ...(cookie ? { cookie } : {}) } }));
function person(name, brands = []) {
  const id = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'editor', ?, CURRENT_TIMESTAMP)`, name, `tok-${name}`).lastInsertRowid);
  for (const [b, role] of brands) run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', id, b, role, `m-${name}-${b}`);
  return id;
}

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('testbrand', 'Test Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  users.tess = person('Tess', [[T, 'editor']]);
  users.both = person('Bo', [[1, 'editor'], [T, 'viewer']]);
  users.staff = person('Stef');
  run('UPDATE users SET platform_admin = 1 WHERE id = ?', users.staff);
  for (const k of Object.keys(users)) users[k] = { id: users[k], cookie: await login(users[k]) };
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the context: B() throws outside a brand, holds across await and timers, and nests', async () => {
  assert.equal(currentBrand(), null);
  assert.throws(() => B(), NoBrand);
  assert.throws(() => withBrand(0, () => 1), NoBrand);
  await withBrand({ id: 7, slug: 's' }, async () => {
    assert.equal(B(), 7);
    await new Promise(r => setTimeout(r, 5));
    assert.equal(B(), 7, 'after a timer');
    await withBrand(8, async () => { await null; assert.equal(B(), 8); });
    assert.equal(currentBrand().slug, 's', 'back to the outer brand');
  });
  assert.equal(currentBrand(), null);
});

test('a brand page: its member opens it; anyone else, and any brand that does not exist, gets the same 404', async () => {
  assert.equal((await get('/b/testbrand/light', users.tess.cookie)).status, 200);
  assert.equal((await get('/b/testbrand/', users.tess.cookie)).headers.get('location'), '/b/testbrand/light', 'one start page (M10), the brand kept');
  for (const p of ['/b/feedme/', '/b/feedme/radar', '/b/nope/', '/b/nope/radar', '/b/Feed%20Me/', '/b/..%2F/'])
    assert.equal((await get(p, users.tess.cookie)).status, 404, p);
  const r = await get('/b/feedme/radar');
  assert.equal(r.status, 302, 'not signed in: to the sign-in page, the same for every slug');
  assert.equal(r.headers.get('location'), '/login?next=%2Fb%2Ffeedme%2Fradar');
  assert.equal((await get('/b/nope/radar')).headers.get('location'), '/login?next=%2Fb%2Fnope%2Fradar');
});

test('staff open every live brand; an archived brand and a removed member get 404', async () => {
  for (const s of ['feedme', 'testbrand']) assert.equal((await get(`/b/${s}/light`, users.staff.cookie)).status, 200, s);
  const x = person('Xan', [[T, 'owner']]), cookie = await login(x);
  assert.equal((await get('/b/testbrand/light', cookie)).status, 200);
  run('UPDATE memberships SET removed_at = CURRENT_TIMESTAMP WHERE user_id = ?', x);
  assert.equal((await get('/b/testbrand/', cookie)).status, 404, 'removed: gone on the next click');
  const a = Number(run(`INSERT INTO brands (slug, name, archived_at) VALUES ('gone', 'Gone', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', users.tess.id, a, 'owner');
  assert.equal((await get('/b/gone/', users.tess.cookie)).status, 404, 'archived');
  assert.equal((await get('/b/gone/', users.staff.cookie)).status, 404, 'archived, even for staff');
});

test('the last-used brand: an old address opened in the browser goes there, with its path and query', async () => {
  await get('/b/testbrand/', users.both.cookie);
  assert.equal(one('SELECT last_brand_id FROM users WHERE id = ?', users.both.id).last_brand_id, T);
  let r = await get('/radar?x=1', users.both.cookie, NAV);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/b/testbrand/radar?x=1');
  await get('/b/feedme/', users.both.cookie);
  r = await get('/radar', users.both.cookie, NAV);
  assert.equal(r.headers.get('location'), '/b/feedme/radar', 'the brand opened last');
  r = await get('/radar', users.both.cookie);
  assert.equal(r.status, 200, 'a script\'s request (no navigation) is answered in the last-used brand, not sent away');
  for (const p of ['/login', '/legal/privacy', '/welcome', '/onboarding/tour.json'])
    assert.notEqual((await get(p, users.both.cookie, NAV)).headers.get('location')?.startsWith('/b/'), true, `${p} has no brand`);
  run('UPDATE memberships SET removed_at = CURRENT_TIMESTAMP WHERE user_id = ? AND brand_id = 1', users.both.id);
  r = await get('/radar', users.both.cookie, NAV);
  assert.equal(r.headers.get('location'), '/b/testbrand/radar', 'a brand they left is never used again');
  run('UPDATE memberships SET removed_at = NULL WHERE user_id = ? AND brand_id = 1', users.both.id);
});

test('a redirect inside a brand page keeps the brand in its address', async () => {
  const r = await get('/b/testbrand/units?a=1', users.tess.cookie);
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), '/b/testbrand/ideas?a=1');
});

test('the page head names the brand for its links; the switcher lists brands only for more than one, Add a brand always', async () => {
  const tess = await (await get('/b/testbrand/radar', users.tess.cookie)).text();
  assert.match(tess, /<meta name="vetto-brand" content="\/b\/testbrand" data-skip="[^"]+">/);
  assert.match(tess, /<script src="\/static\/fx\/brand-path\.js\?v=/);
  assert.doesNotMatch(tess, /href="\/b\/feedme\/"/, 'one brand: no switcher');
  assert.match(tess, /<nav class="me-pages" aria-label="Brand">[\s\S]*?<form method="post" action="\/onboarding\/new-brand" class="me-form"><button class="me-row"[^>]*><span class="me-n">\+ Add a brand<\/span>/, 'one brand: Add a brand');
  const bo = await (await get('/b/testbrand/radar', users.both.cookie)).text();
  assert.match(bo, /<nav class="me-pages" aria-label="Brand">[\s\S]*?<a class="me-row" href="\/b\/feedme\/" data-pic="brand" data-say="Open its Hub"[^>]*><span class="me-n">FeedMe<\/span>[\s\S]*?<\/a><a class="me-row" href="\/b\/testbrand\/" aria-current="true" data-pic="brand"[^>]*><span class="me-n">Test Brand<\/span><small class="me-here">here<\/small>[\s\S]*?<\/a><form method="post" action="\/onboarding\/new-brand"/);
  const skip = new RegExp(br.NOT_BRAND_SOURCE);
  for (const p of ['/login', '/static/x.css', '/b/feedme/', '/d/x', '/p/t', '/go/c', '/api/radar', '/legal/terms', '/onboarding/brand'])
    assert.ok(skip.test(p), `${p} keeps its address`);
  for (const p of ['/', '/radar', '/productions/5', '/api/method/note/x', '/dashboard', '/bonus'])
    assert.ok(!skip.test(p), `${p} gets the brand`);
});

test('every public route finds its brand from what it serves, never a default', () => {
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    run(`INSERT INTO drops (concept_id, slug, product, headline, brand_id) VALUES (0, 'tb-drop', 'tee', 'h', ?)`, T);
    run(`INSERT INTO panel_members (first_name, consent_at, token, brand_id) VALUES ('P', CURRENT_TIMESTAMP, 'tb-panel', ?)`, T);
    run(`INSERT INTO tracked_links (code, brand_id) VALUES ('tb-link', ?)`, T);
    run(`INSERT INTO tracked_links (code, brand_id) VALUES ('fm-link', 1)`);
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
  const brandOf = (p, headers = {}, session = {}, user = null) => {
    const r = br.publicRoute(p);
    assert.ok(r, `${p} is in PUBLIC_ROUTES`);
    return r.brand ? r.brand({ path: p, headers, session, user }, r.path.exec(p)) : 'none';
  };
  assert.equal(brandOf('/d/tb-drop'), T);
  assert.equal(brandOf('/d/tb-drop/image'), T);
  assert.equal(brandOf('/p/tb-panel/vote'), T);
  assert.equal(brandOf('/go/tb-link'), T);
  assert.equal(brandOf('/go/fm-link'), 1);
  for (const p of ['/d/none', '/p/none', '/go/none']) assert.equal(brandOf(p), null, `${p}: unknown, so no brand (not FeedMe)`);
  assert.equal(brandOf('/api/radar', { authorization: `Bearer m-Tess-${T}` }), T, 'a membership token names its brand');
  assert.equal(brandOf('/api/radar', { authorization: 'Bearer nobody' }), null);
  assert.equal(brandOf('/api/radar'), null);
  const tess = one('SELECT * FROM users WHERE id = ?', users.tess.id);
  assert.equal(brandOf('/auth/tiktok/callback', {}, { oauthBrand: T }, tess), T, 'the brand in the signed OAuth state');
  assert.equal(brandOf('/auth/tiktok/callback', {}, { oauthBrand: 1 }, tess), null, 'not a brand they are in');
  for (const p of ['/swap-tmp/x.mp4', '/login', '/logout', '/legal/privacy', '/welcome', '/health', '/tiktokabc.txt']) assert.equal(brandOf(p), 'none', p);
  for (const r of br.PUBLIC_ROUTES) assert.ok(r.what, 'each public route says what it is');
});

test('the page script keeps links, forms and fetches inside the brand, and leaves the other addresses alone', async () => {
  const vm = await import('node:vm');
  const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'fx', 'brand-path.js'), 'utf8');
  const listeners = {}, fetched = [], opened = [];
  const meta = { content: '/b/testbrand', dataset: { skip: br.NOT_BRAND_SOURCE } };
  class XHR { open(m, u) { opened.push(u); } }
  const win = {
    location: { href: 'http://x.test/b/testbrand/radar', origin: 'http://x.test' },
    document: { querySelector: s => (s === 'meta[name="vetto-brand"]' ? meta : null) },
    fetch: async u => { fetched.push(String(u)); return {}; },
    XMLHttpRequest: XHR, URL, RegExp,
    addEventListener: (t, f) => { listeners[t] = f; },
  };
  win.window = win;
  vm.runInNewContext(src, win);
  const el = attrs => ({ getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; }, closest() { return this; } });
  for (const [u, want] of [['/productions/5', '/b/testbrand/productions/5'], ['/login', '/login'], ['/static/a.css', '/static/a.css'],
    ['/b/feedme/', '/b/feedme/'], ['https://tiktok.com/x', 'https://tiktok.com/x'], ['//cdn.x/y', '//cdn.x/y']]) {
    await win.fetch(u);
    assert.equal(fetched.at(-1), want, `fetch ${u}`);
    const a = { href: u };
    listeners.click({ target: el(a) });
    assert.equal(a.href, want, `link ${u}`);
  }
  await win.fetch(new URL('http://x.test/r16/data.json?s=1'));
  assert.equal(fetched.at(-1), '/b/testbrand/r16/data.json?s=1', 'a same-origin URL object');
  new win.XMLHttpRequest().open('POST', '/brand/rules');
  assert.equal(opened.at(-1), '/b/testbrand/brand/rules');
  const form = { action: '/productions/5/approve' }, button = { formaction: '/productions/5/veto' };
  listeners.submit({ target: el(form), submitter: el(button) });
  assert.deepEqual([form.action, button.formaction], ['/b/testbrand/productions/5/approve', '/b/testbrand/productions/5/veto']);
  assert.equal(typeof listeners.auxclick, 'function', 'a middle click too');
});
