// The isolation gate (multi-brand plan, section 7.2: items 2, 3, 4, 6 and 7 from PR1, item 5 from PR3). Test Brand (testbrand, DE,
// USD, de-DE, not food) shares no data with FeedMe. The tables come from the class list in lib/brand.js and the pages
// from the app's own router, so a new brand table or a new page is tested without anyone adding it here.
//   2. Reads: one row in every brand table for each brand, its words marked with the brand. Every page a member can
//      open, as either brand, shows none of the other brand's marks; with the other brand's ids in its address too.
//   3. Writes: a row without a brand is refused in every brand table (but the log of the machine's own Claude calls).
//   4. Routes: a Test Brand member gets 404 on every FeedMe address. (A viewer's 403 on writes and a client seeing no
//      cost or prompt come with the roles, PR4.)
//   5. Files: a key under FeedMe's folder is refused in Test Brand's context, and every file route gives 404.
//   6. Jobs: work running for Test Brand does not reach FeedMe's rows.
//   7. Public routes: each finds its brand from the object it serves; an unknown one gets no brand, never FeedMe's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-isolation-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { TESTBRAND } = await import('./fixtures/testbrand-kit.js');
const { createApp } = await import('../server.js');
const { db, one, all, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID: F, SCOPED_TABLES, NULLABLE_BRAND_TABLES } = await import('../lib/brand.js');
const { isBrandPath } = await import('../lib/brand-request.js');
const jobs = await import('../lib/jobs.js');
const production = await import('../lib/production.js');

// The fixture brand of section 7.2 (test/fixtures/testbrand-kit.js).
const TEST_BRAND = TESTBRAND;
const ID = { fm: 900001, tb: 900002 };            // every seeded row's id, per brand: the same id in every table
const mark = (who, t) => `leak-${who}-${t}`;     // the words of a seeded row
// Text columns a page shows, marked even where they may be empty (a NOT NULL text column without a default is marked anyway).
const SHOWN = new Set(['title', 'name', 'label', 'section', 'rule', 'text', 'note', 'subject', 'headline', 'core_message', 'author_name',
  'why', 'what', 'reason', 'value', 'description', 'hypothesis', 'product', 'code', 'slug', 'handle', 'hook', 'summary', 'brief', 'script',
  'display_name', 'caption', 'message', 'question', 'angle', 'territory', 'learning', 'notes']);

let server, base, T;
const users = {};
const seeded = { ok: [], failed: {} };

function seed(table, brand, who) {
  const cols = all(`PRAGMA table_info(${table})`);
  const pk = cols.filter(c => c.pk);
  const row = { brand_id: brand };
  for (const c of cols) {
    if (c.name === 'brand_id') continue;
    const type = String(c.type).toUpperCase();
    if (pk.length === 1 && c.pk && /INT/.test(type)) row[c.name] = ID[who];
    else if (/TEXT|CHAR|CLOB/.test(type) && (SHOWN.has(c.name) || (c.notnull && c.dflt_value === null))) row[c.name] = mark(who, table);
    else if (c.notnull && c.dflt_value === null) row[c.name] = /REAL|FLOA|DOUB/.test(type) ? 0 : /INT/.test(type) ? (c.pk ? ID[who] : 0) : mark(who, table);
  }
  // A column that takes only some values (CHECK (x IN ('a', …))) gets the first of them.
  for (let tries = 0; ; tries++) {
    const names = Object.keys(row);
    try { run(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, ...names.map(n => row[n])); return; }
    catch (e) {
      const m = /CHECK constraint failed: (\w+) IN \('([^']*)'/.exec(e.message);
      if (!m || tries > 5) throw e;
      row[m[1]] = m[2];
    }
  }
}

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, timezone, onboarded_at) VALUES (?, ?, 'Europe/Berlin', CURRENT_TIMESTAMP)`, TEST_BRAND.slug, TEST_BRAND.name).lastInsertRowid);
  // One row per brand in every brand table. Foreign keys are off while seeding: the rows stand alone, on purpose.
  db.exec('PRAGMA foreign_keys = OFF');
  for (const t of SCOPED_TABLES) {
    try { seed(t, F, 'fm'); seed(t, T, 'tb'); seeded.ok.push(t); } catch (e) { seeded.failed[t] = e.message; }
  }
  db.exec('PRAGMA foreign_keys = ON');
  const person = (name, brand) => {
    const id = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'editor', ?, CURRENT_TIMESTAMP)`, name, `tok-${name}`).lastInsertRowid);
    run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'editor', ?)`, id, brand, `m-${name}`);
    return id;
  };
  for (const [k, name, brand] of [['tb', 'Tess', T], ['fm', 'Fay', F]]) {
    const id = person(name, brand);
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${id}&password=test-password-only` });
    users[k] = { id, cookie: r.headers.get('set-cookie').split(';')[0], slug: k === 'tb' ? TEST_BRAND.slug : 'feedme' };
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// The pages a member can open: every GET route of the app, from its router.
function getRoutes() {
  const out = [];
  const walk = stack => { for (const l of stack) { if (l.route?.methods?.get && typeof l.route.path === 'string') out.push(l.route.path); else if (l.handle?.stack) walk(l.handle.stack); } };
  walk(server._events.request.router.stack);
  return [...new Set(out)].filter(p => isBrandPath(p));
}
const open = async (who, p) => {
  try {
    const r = await fetch(`${base}/b/${users[who].slug}${p}`, { redirect: 'manual', headers: { cookie: users[who].cookie, accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
    return { status: r.status, body: await r.text() };
  } catch (e) { return { status: 0, body: '', error: e.message }; }
};

test('the fixture: Test Brand exists apart from FeedMe, and every brand table holds one row of each', () => {
  assert.deepEqual(seeded.failed, {}, 'every brand table could be seeded');
  assert.equal(seeded.ok.length, SCOPED_TABLES.length);
  assert.notEqual(T, F);
  assert.equal(one('SELECT timezone FROM brands WHERE id = ?', T).timezone, 'Europe/Berlin');
});

test('2. reads: every page, as either brand, shows none of the other brand\'s rows, with the other brand\'s ids too', async () => {
  const routes = getRoutes();
  assert.ok(routes.length > 80, `${routes.length} pages found`);
  const leaks = [];
  for (const [who, other] of [['tb', 'fm'], ['fm', 'tb']]) {
    for (const route of routes) {
      const p = route.replace(/:[A-Za-z_]+/g, String(ID[other]));
      const r = await open(who, p);
      const seen = r.body.match(new RegExp(`leak-${other}-[a-z_]+`, 'g'));
      if (seen) leaks.push(`${who} ${p} (${r.status}): ${[...new Set(seen)].join(', ')}`);
    }
  }
  assert.deepEqual(leaks, []);
});

test('3. writes: a row without a brand is refused in every brand table but the machine\'s own log', () => {
  const accepted = [];
  for (const t of SCOPED_TABLES) {
    const sql = t === 'generations' ? `INSERT INTO generations (task, model) VALUES ('machine', 'm')` : `INSERT INTO ${t} DEFAULT VALUES /* every brand */`;
    try { db.prepare(sql).run(); accepted.push(t); }
    catch (e) { if (!/a row needs its brand/.test(e.message)) accepted.push(`${t} (${e.message})`); }
  }
  assert.deepEqual(accepted, NULLABLE_BRAND_TABLES.filter(t => SCOPED_TABLES.includes(t)));
  run(`DELETE FROM generations WHERE brand_id IS NULL /* every brand */`);
});

test('4. routes: a Test Brand member gets 404 on every FeedMe address', async () => {
  const not404 = [];
  for (const route of getRoutes().filter(p => !p.includes(':'))) {
    const r = await fetch(`${base}/b/feedme${route}`, { redirect: 'manual', headers: { cookie: users.tb.cookie } });
    if (r.status !== 404) not404.push(`${route}: ${r.status}`);
  }
  assert.deepEqual(not404, []);
});

// The file routes are listed in test/fixtures/brand-file-routes.js (the routes test/brand-file-routes.test.js tests).
test('5. files: a request for a key under brands/1/ made with Test Brand\'s context is refused', async () => {
  const { BrandFileError, brandDir, brandFile, owns, uploadDir } = await import('../lib/brand-files.js');
  const { FILE_ROUTES } = await import('./fixtures/brand-file-routes.js');
  // (a) a name with a path in it, (b) FeedMe's file is not Test Brand's.
  withBrand(T, () => assert.throws(() => brandFile('uploads', `../../${F}/uploads/a.jpg`), BrandFileError));
  withBrand(T, () => assert.equal(owns(brandFile('uploads', 'a.jpg', F), T), false));
  // (d) what Test Brand's work writes is outside FeedMe's folder.
  const written = withBrand(T, () => { const f = path.join(uploadDir(), 'tb-iso.jpg'); fs.writeFileSync(f, 'testbrand'); return f; });
  assert.ok(!written.startsWith(brandDir('uploads', F) + path.sep), written);
  assert.equal(owns(written, T), true);
  // (c) every file route, asked as Test Brand for FeedMe's row and FeedMe's file name (and names with a path in them).
  const name = 'board-iso-fm.jpg';
  for (const dir of [brandDir('uploads', F), brandDir('look', F), path.join(brandDir('radar', F), String(ID.fm))]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), 'feedme');
  }
  assert.equal((await open('fm', `/brand/files/${name}`)).status, 200, 'FeedMe reaches its own file');
  const routes = getRoutes().map(p => new RegExp(`^${p.replace(/:[A-Za-z_]+/g, '[^/]+')}$`));
  const names = [name, `..%2F..%2F${F}%2Fuploads%2F${name}`, `%2e%2e%2f${F}%2fuploads%2f${name}`, '%2Fetc%2Fpasswd', 'a%00.jpg'];
  const not404 = [];
  for (const r of FILE_ROUTES) {
    assert.ok(routes.some(re => re.test(r.path.replace(':id', '1').replace(':name', 'x'))), `${r.path} is a route of the app`);
    for (const n of r.path.includes(':name') ? names : [null]) {
      const p = r.path.replace(':id', String(ID.fm)).replace(':name', n);
      const { status } = await open('tb', p);
      if (status !== 404) not404.push(`${p}: ${status}`);
    }
  }
  assert.deepEqual(not404, []);
});

test('6. jobs: work running for Test Brand does not reach FeedMe\'s rows', async () => {
  const before = { ...one('SELECT analysis_status, analysis, pack FROM radar_items WHERE id = ?', ID.fm) };
  await withBrand(T, () => jobs.analyzeRadar(ID.fm));
  assert.deepEqual({ ...one('SELECT analysis_status, analysis, pack FROM radar_items WHERE id = ?', ID.fm) }, before, 'FeedMe\'s save untouched');
  withBrand(T, () => {
    assert.equal(production.get(ID.fm) ?? null, null);
    assert.equal(jobs.relabelRadar ? one('SELECT COUNT(*) AS n FROM radar_items WHERE id = ? AND brand_id = ?', ID.fm, T).n : 0, 0);
  });
  // A job started inside Test Brand keeps its brand across await and timers, and writes there.
  const brandOfWrite = await withBrand(T, async () => {
    await new Promise(r => setTimeout(r, 5));
    const id = Number(run('INSERT INTO taste_reasons (brand_id, kind, verdict, what, reason) VALUES (?, ?, ?, ?, ?)', T, 'job', 'no', 'x', 'y').lastInsertRowid);
    return one('SELECT brand_id FROM taste_reasons WHERE id = ?', id).brand_id;
  });
  assert.equal(brandOfWrite, T);
});

test('7. public routes: each finds its brand from the object it serves; an unknown one gets no brand', async () => {
  // A tracked link of Test Brand: its tap is Test Brand's. Links answer only for a brand whose kit turns them on.
  const { saveKitGroup } = await import('../lib/brand-kit-store.js');
  const { TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
  saveKitGroup(T, 'capabilities', TESTBRAND_KIT.capabilities);
  run(`INSERT INTO tracked_links (brand_id, code, kind, target) VALUES (?, 'tbpublic', 'other', 'https://example.com/tb')`, T);
  const link = one(`SELECT id FROM tracked_links WHERE code = 'tbpublic'`).id;
  assert.equal((await fetch(`${base}/go/tbpublic`, { redirect: 'manual' })).status, 302);
  assert.equal(one('SELECT brand_id FROM link_clicks WHERE link_id = ? ORDER BY id DESC LIMIT 1', link).brand_id, T);
  // Unknown objects: nothing is answered, and nothing is written to any brand.
  const clicks = one('SELECT COUNT(*) AS n FROM link_clicks').n;
  const reservations = one('SELECT COUNT(*) AS n FROM reservations').n;
  for (const p of ['/go/nosuchcode', '/d/nosuchdrop', '/p/nosuchtoken']) assert.equal((await fetch(base + p, { redirect: 'manual' })).status, 404, p);
  await fetch(`${base}/d/nosuchdrop`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=a%40b.c&size=M&consent=1' });
  assert.equal(one('SELECT COUNT(*) AS n FROM link_clicks').n, clicks);
  assert.equal(one('SELECT COUNT(*) AS n FROM reservations').n, reservations);
  // A Shortcut token of nobody saves nothing.
  const r = await fetch(`${base}/api/radar`, { method: 'POST', headers: { authorization: 'Bearer nobody', 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://www.tiktok.com/@a/video/7000000000000000099' }) });
  assert.equal(r.status, 401);
});
