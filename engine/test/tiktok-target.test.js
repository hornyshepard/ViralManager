// The views-per-month target (routes/tiktok.js, POST /tiktok/target.json): owners and editors set it, a viewer is
// refused, a bad number is a 400 with a sentence and changes nothing, no target is null, and brands stay apart.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-target-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64') });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const store = await import('../lib/tiktok-store.js');

let server, base, brand2, owner1, editor1, viewer1, owner2;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const person = (name, brandId, role) => {
  const id = Number(run('INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', name, 'editor', `tok-${name}-${Math.random()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', id, brandId, role);
  return id;
};
const post = async (who, body) => {
  const r = await fetch(`${base}/tiktok/target.json`, { method: 'POST', headers: { ...who, 'content-type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  brand2 = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('second', 'Second', CURRENT_TIMESTAMP)`).lastInsertRowid);
  owner1 = 1;
  editor1 = person('Edgar', 1, 'editor');
  viewer1 = person('Vera', 1, 'viewer');
  owner2 = person('Olive', brand2, 'owner');
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('no target is null; an owner sets it, reads it back and changes it', async () => {
  assert.equal(store.getTarget(1, 'views', '2026-11'), null);
  const who = await login(owner1);
  const r = await post(who, { month: '2026-11', views: 50000 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, month: '2026-11', views: 50000 });
  assert.equal(store.getTarget(1, 'views', '2026-11'), 50000);
  assert.equal((await post(who, { month: '2026-11', views: 80000 })).status, 200);
  assert.equal(store.getTarget(1, 'views', '2026-11'), 80000);
  assert.equal((await post(who, { month: '2026-11', views: 0 })).status, 200);   // 0 is a target; null is none
  assert.equal(store.getTarget(1, 'views', '2026-11'), 0);
});

test('an editor may set it, a viewer gets 403 and changes nothing', async () => {
  assert.equal((await post(await login(editor1), { month: '2026-12', views: 1000 })).status, 200);
  assert.equal(store.getTarget(1, 'views', '2026-12'), 1000);
  const r = await post(await login(viewer1), { month: '2026-12', views: 9 });
  assert.equal(r.status, 403);
  assert.equal(store.getTarget(1, 'views', '2026-12'), 1000);
});

test('a missing, negative, fractional or text number is a 400 with a sentence and changes nothing', async () => {
  const who = await login(owner1);
  store.setTarget(1, 'views', '2027-01', 700, owner1);
  for (const views of [undefined, null, '', -5, 1.5, 'abc', true, {}]) {
    const r = await post(who, { month: '2027-01', views });
    assert.equal(r.status, 400, JSON.stringify(views));
    assert.match(r.json.error, /whole number/);
  }
  const bad = await post(who, { month: 'next month', views: 5 });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /month/i);
  assert.equal(store.getTarget(1, 'views', '2027-01'), 700);
});

test('another brand is untouched, and a signed-out request is refused', async () => {
  store.setTarget(1, 'views', '2027-02', 111, owner1);
  assert.equal((await post(await login(owner2), { month: '2027-02', views: 222 })).status, 200);
  assert.equal(store.getTarget(1, 'views', '2027-02'), 111);
  assert.equal(store.getTarget(brand2, 'views', '2027-02'), 222);
  const r = await fetch(`${base}/tiktok/target.json`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ month: '2027-02', views: 1 }) });
  assert.notEqual(r.status, 200);
  assert.equal(store.getTarget(1, 'views', '2027-02'), 111);
});
