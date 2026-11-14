// Studio per brand (multi-brand plan, PR1d): productions, footage, the Claude log and the spend rows belong to one
// brand. A second brand never lists, opens or deletes FeedMe's pieces or footage, and what it makes is its own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-studio-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID: F } = await import('../lib/brand.js');
const production = await import('../lib/production.js');
const footage = await import('../lib/footage.js');
const trace = await import('../lib/trace.js');

let server, base, T, cookie;
const fm = {};

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('testbrand', 'Test Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ola', 'admin', 'tok-ola', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-ola')`, uid, T);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
  fm.piece = Number(run(`INSERT INTO productions (brand_id, kind, title, status) VALUES (?, 'video', 'FeedMe Only Piece', 'draft')`, F).lastInsertRowid);
  fm.clip = Number(run(`INSERT INTO footage (brand_id, batch, file, name, kind) VALUES (?, 'b1', 'feedme-only.mp4', 'FeedMe Only Clip', 'video')`, F).lastInsertRowid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = p => fetch(`${base}/b/testbrand${p}`, { redirect: 'manual', headers: { cookie } });
const post = (p, body = {}) => fetch(`${base}/b/testbrand${p}`, { method: 'POST', redirect: 'manual',
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });

test("another brand lists none of FeedMe's pieces or footage, and cannot open them by id", async () => {
  assert.doesNotMatch(await (await get('/productions')).text(), /FeedMe Only Piece/);
  assert.doesNotMatch(await (await get('/footage')).text(), /FeedMe Only Clip/);
  assert.equal((await get(`/productions/${fm.piece}`)).status, 404);
  assert.equal((await get(`/footage/${fm.clip}/file`)).status, 404);
  withBrand(T, () => {
    assert.equal(production.get(fm.piece) ?? null, null);
    assert.equal(footage.get(fm.clip) ?? null, null);
  });
  assert.equal(withBrand(F, () => production.get(fm.piece)).title, 'FeedMe Only Piece', 'FeedMe keeps its own');
});

test("deleting or remaking FeedMe's piece from another brand changes nothing", async () => {
  await post(`/productions/${fm.piece}/delete`);
  await post(`/productions/${fm.piece}/again`);
  const p = one('SELECT * FROM productions WHERE id = ?', fm.piece);
  assert.ok(p, 'still there');
  assert.equal(p.status, 'draft');
  assert.equal(one('SELECT COUNT(*) AS n FROM productions WHERE brand_id = ?', T).n, 0, 'nothing made in the test brand');
});

test("a Claude call is logged with the brand it ran for", () => {
  const id = withBrand(T, () => trace.record({ task: 'test', model: 'claude-test', prompt: 'p', response: 'r' }));
  assert.equal(one('SELECT brand_id FROM generations WHERE id = ?', id).brand_id, T);
  const fid = withBrand(F, () => trace.record({ task: 'test', model: 'claude-test', prompt: 'p', response: 'r' }));
  assert.equal(one('SELECT brand_id FROM generations WHERE id = ?', fid).brand_id, F);
});
