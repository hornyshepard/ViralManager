// Roles on a brand (lib/brand-request.js): viewer < editor < owner < platform admin, one guard (requireRole), and a
// viewer who changes nothing: every write to a brand page is refused before the route runs, whatever the route.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-roles-'));
process.env.ENGINE_DATA_DIR = dir;

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const br = await import('../lib/brand-request.js');
const { addPeople, signIn, signInEmail, codeSignIn, PEOPLE } = await import('./people.js');

const VIEWER_NO = 'Viewers can look but not change things.';
let server, base, app;
before(async () => {
  app = createApp();
  server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  addPeople();
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (p, cookie, form = {}) => fetch(base + p, { method: 'POST', redirect: 'manual',
  headers: { cookie, accept: 'text/html', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
// Rows in every table: what a write would change (signing in writes sessions and codes, so those are left out).
const rows = () => Object.fromEntries(all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
  AND name NOT IN ('sessions', 'login_codes')`).map(t => [t.name, one(`SELECT COUNT(*) AS n FROM "${t.name}"`).n]));
const get = (p, cookie) => fetch(base + p, { redirect: 'manual', headers: { cookie, accept: 'text/html' } });

// Every POST, PUT, PATCH and DELETE route the app registers on a brand path, with each :param filled with 1.
function writeRoutes(a) {
  const out = new Set();
  const walk = stack => {
    for (const layer of stack) {
      if (layer.route) {
        const methods = Object.keys(layer.route.methods).filter(m => !['get', 'head', 'options', '_all'].includes(m));
        for (const p of [].concat(layer.route.path)) {
          if (typeof p !== 'string') continue;
          const filled = p.replace(/:(\w+)/g, '1').replace(/\{[^}]*\}/g, '').replace(/\*\w*/g, 'x');
          if (br.isBrandPath(filled)) for (const m of methods) out.add(`${m.toUpperCase()} ${filled}`);
        }
      } else if (layer.handle?.stack) walk(layer.handle.stack);
    }
  };
  walk(a.router.stack);
  return [...out].sort();
}

test('ranks: viewer < editor < owner < platform admin; no role is below everything', () => {
  assert.ok(br.atLeast('owner', 'editor'));
  assert.ok(br.atLeast('editor', 'editor'));
  assert.ok(!br.atLeast('viewer', 'editor'));
  assert.ok(br.atLeast('admin', 'owner'));
  assert.ok(!br.atLeast(null, 'viewer'));
  assert.ok(!br.atLeast(undefined, 'viewer'));
  assert.ok(!br.atLeast('staff', 'viewer'), 'the old name counts for nothing');
});

test('a platform admin is "admin" on every live brand, member or not', () => {
  assert.equal(br.roleIn({ id: 4, platform_admin: 1 }, 1), 'admin');
  assert.equal(br.roleIn({ id: 1, platform_admin: 1 }, 1), 'admin', 'a membership does not lower a platform admin');
  assert.equal(br.roleIn({ id: 1, platform_admin: 0 }, 1), 'owner');
  assert.equal(br.roleIn({ id: 3, platform_admin: 0 }, 1), 'viewer');
  assert.equal(br.roleIn({ id: 4, platform_admin: 1 }, 999), null, 'no such brand');
});

test('requireRole: 401 with nobody signed in, 403 below the role, through at or above it', () => {
  const call = (req, min) => {
    let status = 200, body = null, passed = false;
    const res = { status(s) { status = s; return this; }, send(b) { body = b; return this; } };
    br.requireRole(min)(req, res, () => { passed = true; });
    return { status, body, passed };
  };
  assert.equal(call({}, 'editor').status, 401);
  const low = call({ user: { id: 3 }, membership: { role: 'viewer' } }, 'editor');
  assert.deepEqual([low.status, low.body, low.passed], [403, 'This needs the editor role on this brand.', false]);
  assert.ok(call({ user: { id: 2 }, membership: { role: 'editor' } }, 'editor').passed);
  assert.ok(call({ user: { id: 4 }, membership: { role: 'admin' } }, 'owner').passed);
  assert.equal(call({ user: { id: 2 }, membership: null }, 'viewer').status, 403);
});

test('requirePlatformAdmin: only users.platform_admin', () => {
  const call = req => {
    let status = 200, body = null, passed = false;
    const res = { status(s) { status = s; return this; }, send(b) { body = b; return this; } };
    br.requirePlatformAdmin(req, res, () => { passed = true; });
    return { status, body, passed };
  };
  assert.deepEqual(Object.values(call({ user: { id: 1, platform_admin: 0 }, membership: { role: 'owner' } })), [403, 'Only a platform admin can do this.', false]);
  assert.equal(call({}).status, 401);
  assert.ok(call({ user: { id: 4, platform_admin: 1 } }).passed);
});

test('a viewer cannot write anywhere: every write route on a brand path, with and without /b/<slug>, is refused', async () => {
  const routes = writeRoutes(app);
  assert.ok(routes.length > 100, `the walk finds the routes (${routes.length})`);
  const cookie = await signIn(base, 'viewer');
  const before = rows();
  const wrong = [];
  for (const r of routes) {
    const [m, p] = r.split(' ');
    for (const url of [p, `/b/feedme${p}`]) {
      const res = await fetch(base + url, { method: m, redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'title=x' });
      const text = await res.text();
      if (res.status !== 403 || !text.includes(VIEWER_NO)) wrong.push(`${m} ${url} -> ${res.status}`);
    }
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(rows(), before, 'nothing written');
});

test('a viewer still signs out and changes their own account', async () => {
  const { cookie } = await codeSignIn(base, PEOPLE.viewer.email);   // its own session: the sign-out below ends it
  const acc = await post('/account', cookie, {});
  assert.notEqual(acc.status, 403, 'the account form is theirs');
  const out = await post('/logout', cookie);
  assert.equal(out.status, 302);
});

test('an editor is not stopped by the viewer block', async () => {
  const r = await post('/ideas/restore', await signIn(base, 'editor'));
  assert.doesNotMatch(await r.text(), new RegExp(VIEWER_NO));
  assert.notEqual(r.status, 403);
});

test('a viewer can read', async () => {
  assert.equal((await get('/hub', await signIn(base, 'viewer'))).status, 200);
  assert.equal((await get('/b/feedme/ideas', await signIn(base, 'viewer'))).status, 200);
});

test('a member of another brand only gets 404 on this one', async () => {
  const T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('otherbrand', 'Other Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  const id = Number(run(`INSERT INTO users (name, role, api_token, email, email_verified_at, onboarded_at)
    VALUES ('Other', 'member', 'tok-other-roles', 'other@example.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-other-roles')`, id, T);
  const cookie = await signInEmail(base, 'other@example.com');
  assert.equal((await get('/b/feedme/ideas', cookie)).status, 404);
  assert.equal((await get('/b/otherbrand/ideas', cookie)).status, 200);
});
