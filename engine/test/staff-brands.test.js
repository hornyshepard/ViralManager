// The staff Brands page (routes/staff-brands.js, D15, D17): a platform admin sees every brand and makes, archives and
// restores one; a brand owner who is not staff gets 403 on every route and changes nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-staff-brands-'));
process.env.ENGINE_DATA_DIR = dir;
delete process.env.EMAIL_API_KEY;

const { createApp } = await import('../server.js');
const { one } = await import('../lib/db.js');
const { addPeople, addAdmin, signIn } = await import('./people.js');
const lint = await import('./design-lint.js');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  addPeople();
  addAdmin();
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const go = (m, p, cookie, form) => fetch(base + p, { method: m, redirect: 'manual',
  headers: { cookie, accept: 'text/html', ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
  body: form ? new URLSearchParams(form).toString() : undefined });
const brands = () => one('SELECT COUNT(*) AS n FROM brands').n;
const FORM = { slug: 'staffco', name: 'Staff Co', timezone: 'UTC', cap: '120', owner_email: 'boss@example.com' };

test('staff see the list and make a brand; the owner link shows once', async () => {
  const cookie = await signIn(base, 'admin');
  const g = await go('GET', '/admin/brands', cookie);
  assert.equal(g.status, 200);
  assert.match(await g.text(), /\/b\/feedme/);
  const r = await go('POST', '/admin/brands', cookie, FORM);
  assert.equal(r.status, 200);
  const b = one(`SELECT * FROM brands WHERE slug = 'staffco'`);
  assert.equal(b.monthly_cap_usd, 120);
  assert.equal(b.created_by, 4);
  assert.equal(one('SELECT role FROM invitations WHERE brand_id = ?', b.id).role, 'owner');
  assert.equal(((await r.text()).match(/\/join\/[\w-]{20,}/g) || []).length, 1);
  assert.doesNotMatch(await (await go('GET', '/admin/brands', cookie)).text(), /\/join\//, 'the link is not shown again');
});

test('a brand owner who is not staff gets 403 on every /admin/brands route', async () => {
  const cookie = await signIn(base, 'owner');
  const n = brands();
  assert.equal((await go('GET', '/admin/brands', cookie)).status, 403);
  assert.equal((await go('POST', '/admin/brands', cookie, { ...FORM, slug: 'ownerco' })).status, 403);
  const id = one(`SELECT id FROM brands WHERE slug = 'staffco'`).id;
  assert.equal((await go('POST', `/admin/brands/${id}/archive`, cookie, {})).status, 403);
  assert.equal((await go('POST', `/admin/brands/${id}/restore`, cookie, {})).status, 403);
  assert.equal(brands(), n);
  assert.equal(one('SELECT archived_at FROM brands WHERE id = ?', id).archived_at, null);
});

test('a reserved or bad slug re-renders with the slug message and makes nothing', async () => {
  const cookie = await signIn(base, 'admin');
  const n = brands();
  const r = await go('POST', '/admin/brands', cookie, { ...FORM, slug: 'login' });
  assert.equal(r.status, 400);
  const text = await r.text();
  assert.match(text, /id="err-slug">That address is taken\./);
  assert.match(text, /value="login"/, 'what was typed stays in the form');
  assert.equal((await go('POST', '/admin/brands', cookie, { ...FORM, slug: 'Bad Slug' })).status, 400);
  assert.equal(brands(), n);
});

test('archive and restore change archived_at; brand 1 is refused', async () => {
  const cookie = await signIn(base, 'admin');
  const id = one(`SELECT id FROM brands WHERE slug = 'staffco'`).id;
  assert.equal((await go('POST', `/admin/brands/${id}/archive`, cookie, {})).status, 302);
  assert.ok(one('SELECT archived_at FROM brands WHERE id = ?', id).archived_at);
  assert.equal((await go('POST', `/admin/brands/${id}/restore`, cookie, {})).status, 302);
  assert.equal(one('SELECT archived_at FROM brands WHERE id = ?', id).archived_at, null);
  const r = await go('POST', '/admin/brands/1/archive', cookie, {});
  assert.match(r.headers.get('location'), /err=/);
  assert.equal(one('SELECT archived_at FROM brands WHERE id = 1').archived_at, null);
});

test('the page and its route pass the design lint', async () => {
  const body = await (await go('GET', '/admin/brands', await signIn(base, 'admin'))).text();
  assert.deepEqual(lint.lintSource(body, 'admin-brands.html', 'html').kept, []);
  assert.deepEqual(lint.lintSource(fs.readFileSync(path.join(ROOT, 'routes', 'staff-brands.js'), 'utf8'), 'staff-brands.js', 'js').kept, []);
});
