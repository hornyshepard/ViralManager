// A brand's own logo and fonts (PR3 Task 14): an owner or editor uploads them on the brand book, they land in the brand's
// own folder, the kit names them, and the logo's address is /brand/files/<file>. Only the brand's own folder is served.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-files-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { DATA_DIR } = await import('../lib/config.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const book = await import('../lib/brandbook.js');
const { FEEDME_BRAND_ID } = await import('../lib/brand.js');

let server, base, T, O, owner, viewer;
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const upload = (cookie, slug, kind, name, body = '<svg xmlns="http://www.w3.org/2000/svg"/>') => {
  const form = new FormData();
  form.append('file', new Blob([body]), name);
  return fetch(`${base}/b/${slug}/brand/files/${kind}`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: form });
};
const get = (cookie, slug, file) => fetch(`${base}/b/${slug}/brand/files/${file}`, { redirect: 'manual', headers: { cookie } });

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  O = Number(run(`INSERT INTO brands (slug, name, timezone, onboarded_at) VALUES ('otherbrand', 'Other Brand', 'UTC', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`UPDATE brands SET onboarded_at = CURRENT_TIMESTAMP WHERE id = ?`, T);
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'member', 'tok-tess', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, 'owner', 'm-tess-t');
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, O, 'owner', 'm-tess-o');
  owner = await login(uid);
  const vid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Vic', 'member', 'tok-vic', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', vid, T, 'viewer', 'm-vic-t');
  viewer = await login(vid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('an owner uploads the logo: the file is in the brand folder, the kit names it, the logo URL is /brand/files', async () => {
  const r = await upload(owner, 'testbrand', 'logo-face', 'my logo.SVG');
  assert.equal(r.status, 303, await r.text());
  assert.ok(fs.existsSync(path.join(DATA_DIR, 'brands', String(T), 'look', 'face.svg')));
  const ctx = getBrandContext(T);
  assert.equal(ctx.look.uploaded, true);
  assert.equal(ctx.look.logo.face, 'face.svg');
  assert.equal(book.lookOf(ctx).logo.url, '/brand/files/face.svg');
  assert.equal(book.faceOf(ctx).url, '/brand/files/face.svg');
  assert.equal(book.faceOf(ctx).file, path.join(DATA_DIR, 'brands', String(T), 'look', 'face.svg'));
  const g = await get(owner, 'testbrand', 'face.svg');
  assert.equal(g.status, 200);
  assert.match(g.headers.get('content-security-policy') || '', /sandbox/, 'an uploaded SVG runs no script');
  assert.match(await g.text(), /<svg/);
});

test('an uploaded font set replaces the library fonts only when all three are there', async () => {
  for (const kind of ['font-display', 'font-reading']) assert.equal((await upload(owner, 'testbrand', kind, 'x.ttf', 'font')).status, 303, kind);
  let ctx = getBrandContext(T);
  assert.equal(ctx.look.fonts.display.file, 'font-display.ttf');
  assert.equal(book.fontsOf(ctx).display.name, 'TikTokSans-Bold.ttf', 'two of three: still the neutral face');
  assert.equal((await upload(owner, 'testbrand', 'font-reading-bold', 'x.woff2', 'font')).status, 303);
  ctx = getBrandContext(T);
  const f = book.fontsOf(ctx);
  assert.equal(f.display.file, path.join(DATA_DIR, 'brands', String(T), 'look', 'font-display.ttf'));
  assert.equal(f.display.url, '/brand/files/font-display.ttf');
  assert.equal(f.readingBold.url, '/brand/files/font-reading-bold.woff2');
});

test('a wrong type is 400, a viewer is 403, an unknown kind is 404', async () => {
  assert.equal((await upload(owner, 'testbrand', 'logo-face', 'run.exe')).status, 400);
  assert.equal((await upload(owner, 'testbrand', 'font-display', 'face.svg')).status, 400);
  assert.equal((await upload(viewer, 'testbrand', 'logo-face', 'face.svg')).status, 403);
  assert.equal((await upload(owner, 'testbrand', 'banner', 'face.svg')).status, 404);
});

test('the brand book shows the upload controls to an owner, not to a viewer', async () => {
  const page = async cookie => (await fetch(`${base}/b/testbrand/brand/book`, { headers: { cookie } })).text();
  assert.match(await page(owner), /action="[^"]*\/brand\/files\/logo-face"/);
  const json = await (await fetch(`${base}/b/testbrand/brand/book.json`, { headers: { cookie: owner } })).json();
  assert.equal(json.fonts.display.url, '/brand/files/font-display.ttf', 'other tools get the uploaded face');
  assert.doesNotMatch(await page(viewer), /\/brand\/files\/logo-face/);
});

test('only the brand\'s own folder is served', async () => {
  fs.writeFileSync(path.join(DATA_DIR, 'engine.env'), 'X=1');
  assert.equal((await get(owner, 'testbrand', '..%2Fengine.env')).status, 404);
  assert.equal((await get(owner, 'testbrand', '..%2F..%2F..%2Fengine.env')).status, 404);
  assert.equal((await get(owner, 'otherbrand', 'face.svg')).status, 404, 'brand A\'s file under brand B');
  assert.equal((await get(owner, 'testbrand', 'nothing.svg')).status, 404);
});

test('brand 1 keeps its logo under /static', () => {
  const one = getBrandContext(FEEDME_BRAND_ID);
  assert.match(book.lookOf(one).logo.url, /^\/static\/feedme\//);
  assert.match(book.faceOf(one).url, /^\/static\/feedme\//);
});
