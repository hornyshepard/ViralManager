// P1 of research/figma-plugin/PLAN.md (§1.3, 9 Dec 2026): the Vetto plugin for Figma calls /api/v1 from its panel, whose
// origin is "null". The API answers any origin, with the key as Authorization and never a cookie: the preflight needs
// no key, a call without a key is still refused (and the panel can read why), and nothing else in the app gets CORS.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-api-cors-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
const { createApp } = await import('../server.js');
const { run, token } = await import('../lib/db.js');

let server, base, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the preflight from the plugin\'s panel (origin null) is answered before the key, the session and the brand', async () => {
  const r = await fetch(`${base}/api/v1/pieces`, { method: 'OPTIONS', headers: { origin: 'null', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type' } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.match(r.headers.get('access-control-allow-headers'), /Authorization/);
  assert.match(r.headers.get('access-control-allow-methods'), /POST/);
  assert.equal(r.headers.get('access-control-allow-credentials'), null, 'never with cookies');
});

test('a call with the brand key works from any origin; without it, it is refused and the panel can read why', async () => {
  const ok = await fetch(`${base}/api/v1/brand`, { headers: { origin: 'null', authorization: `Bearer ${key}` } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), '*');
  assert.match(ok.headers.get('access-control-expose-headers'), /X-Vetto-Request/);
  const no = await fetch(`${base}/api/v1/brand`, { headers: { origin: 'null' } });
  assert.equal(no.status, 401);
  assert.equal(no.headers.get('access-control-allow-origin'), '*');
  assert.match((await no.json()).error, /No valid key/);
});

test('nothing outside /api/v1 answers another origin', async () => {
  for (const p of ['/batches', '/login', '/health']) {
    const r = await fetch(`${base}${p}`, { headers: { origin: 'https://evil.example' }, redirect: 'manual' });
    assert.equal(r.headers.get('access-control-allow-origin'), null, p);
  }
  const pre = await fetch(`${base}/batches/api`, { method: 'OPTIONS', headers: { origin: 'null', 'access-control-request-method': 'POST' }, redirect: 'manual' });
  assert.equal(pre.headers.get('access-control-allow-origin'), null);
});
