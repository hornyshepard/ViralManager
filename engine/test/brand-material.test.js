// The brand's creative material and the taste log through the brand API (routes/api.js, lib/brand-material.js), for the
// Vetto MCP: a brand keeps its own files under brands/<id>/material/<path>, only in the allowed folders; viewers read,
// owners and editors write; another brand's key never reaches them.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-material-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run(`UPDATE memberships SET api_token = 'owner-key-1' WHERE user_id = 1 AND brand_id = 1`);
  const viewer = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Viewer M', 'member', 'viewer-m-user-token')`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', 'viewer-key-m')`, viewer);
  const other = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('otherbrand', 'Other Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (1, ?, 'owner', 'other-key-1')`, other);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = (p, { method = 'GET', auth = 'owner-key-1', body, type } = {}) => fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
  headers: { authorization: `Bearer ${auth}`, ...(type ? { 'content-type': type } : {}) }, body });
const put = (rel, bytes, auth) => call(`/material/file?path=${encodeURIComponent(rel)}`, { method: 'PUT', auth, body: bytes, type: 'application/octet-stream' });

test('a file goes up, is listed with its size, comes back byte for byte, and is replaced by a new version', async () => {
  const pic = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);
  let r = await put('system/characters/frank-mey/face.jpg', pic);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).saved, { path: 'system/characters/frank-mey/face.jpg', size: pic.length });
  assert.ok(fs.existsSync(path.join(dir, 'brands', '1', 'material', 'system', 'characters', 'frank-mey', 'face.jpg')), 'kept under brands/1/material/');
  const list = await (await call('/material')).json();
  assert.deepEqual(list.files.map(f => [f.path, f.size]), [['system/characters/frank-mey/face.jpg', pic.length]]);
  assert.ok(list.folders.includes('creative/props/'));
  r = await call('/material/file?path=system/characters/frank-mey/face.jpg');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/octet-stream');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), pic);
  await put('system/characters/frank-mey/face.jpg', Buffer.from('a newer face'));
  assert.equal(Buffer.from(await (await call('/material/file?path=system/characters/frank-mey/face.jpg')).arrayBuffer()).toString(), 'a newer face');
});

test('only the allowed folders and file types, and never a path out of the brand', async () => {
  for (const bad of ['engine/server.js', 'creative/props/../../../../etc/passwd', 'creative/props/.env', '../1/material/x.jpg',
    'creative/props/run.sh', '/system/characters/../../x.jpg', 'creative/props//x.jpg']) {
    const r = await put(bad, Buffer.from('x'));
    assert.equal(r.status, 404, bad);
  }
  assert.equal((await put('creative/props/empty.png', Buffer.alloc(0))).status, 400, 'an empty file is refused');
  assert.equal((await call('/material/file?path=creative/props/none.png')).status, 404);
});

test('a viewer reads and cannot write; another brand\'s key sees its own material only', async () => {
  await put('creative/props/sunglasses/front.png', Buffer.from('png-bytes'));
  assert.equal((await call('/material/file?path=creative/props/sunglasses/front.png', { auth: 'viewer-key-m' })).status, 200);
  assert.equal((await put('creative/props/sunglasses/back.png', Buffer.from('x'), 'viewer-key-m')).status, 403);
  assert.equal((await call('/material/file?path=creative/props/sunglasses/front.png', { method: 'DELETE', auth: 'viewer-key-m' })).status, 403);
  const other = await (await call('/material', { auth: 'other-key-1' })).json();
  assert.deepEqual(other.files, [], 'the other brand has none of FeedMe\'s files');
  assert.equal((await call('/material/file?path=creative/props/sunglasses/front.png', { auth: 'other-key-1' })).status, 404);
  const r = await call('/material/file?path=creative/props/sunglasses/front.png', { method: 'DELETE' });
  assert.equal((await r.json()).removed, true);
  assert.equal((await call('/material/file?path=creative/props/sunglasses/front.png')).status, 404);
});

test('the taste log: a yes and a no with its reason, read back in the brand only', async () => {
  const json = { 'content-type': 'application/json' };
  let r = await fetch(`${base}/api/v1/taste`, { method: 'POST', headers: { authorization: 'Bearer owner-key-1', ...json },
    body: JSON.stringify({ verdict: 'no', what: 'frank-night-market-2.jpg', reason: 'Looks AI' }) });
  assert.equal(r.status, 200);
  r = await fetch(`${base}/api/v1/taste`, { method: 'POST', headers: { authorization: 'Bearer owner-key-1', ...json },
    body: JSON.stringify({ verdict: 'yes', what: 'frank-night-market-1.jpg' }) });
  assert.equal(r.status, 200);
  assert.equal((await fetch(`${base}/api/v1/taste`, { method: 'POST', headers: { authorization: 'Bearer owner-key-1', ...json }, body: '{"verdict":"no"}' })).status, 400);
  assert.equal((await fetch(`${base}/api/v1/taste`, { method: 'POST', headers: { authorization: 'Bearer viewer-key-m', ...json }, body: '{"what":"x"}' })).status, 403);
  const t = await (await call('/taste')).json();
  assert.deepEqual(t.rows.map(x => [x.verdict, x.what, x.reason]), [['yes', 'frank-night-market-1.jpg', ''], ['no', 'frank-night-market-2.jpg', 'Looks AI']]);
  assert.ok(t.lines.some(l => l.includes('Looks AI')), 'the reason reaches the lines Vetto reads');
  assert.equal(one(`SELECT kind FROM taste_reasons WHERE what = 'frank-night-market-2.jpg'`).kind, 'studio_piece');
  assert.deepEqual((await (await call('/taste', { auth: 'other-key-1' })).json()).rows, []);
});
