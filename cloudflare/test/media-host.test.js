// The dev Worker's public media host (src/media-host.js), with a fake bucket and a fake engine: npm test in cloudflare/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mediaHost } from '../src/media-host.js';

const PREFIX = 'files/data/uploads/';
const ID = 'pub_0123456789abcdef0123';
const TOKEN = 'a'.repeat(64);
const sha = s => createHash('sha256').update(s).digest('hex');
const BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function setup(manifest = {}, extra = {}) {
  const store = new Map();
  store.set(`${PREFIX}pub/${ID}.json`, JSON.stringify({
    v: 1, token_sha256: sha(TOKEN), expires_at: new Date(Date.now() + 3600e3).toISOString(),
    files: ['slide-1.jpg', 'slide-2.jpg'], ...manifest,
  }));
  store.set(`${PREFIX}slide-1.jpg`, BYTES);
  const PUB_FILES = {
    get: async k => store.has(k) ? { body: store.get(k), text: async () => String(store.get(k)), arrayBuffer: async () => BYTES.buffer } : null,
  };
  const calls = [];
  const forward = async r => { calls.push(r.url); return new Response('engine'); };
  const env = {
    PUB_FILES, PUBLIC_MEDIA_HOST: 'media.test', PUB_PREFIX: PREFIX,
    TIKTOK_PREFIX_SIG_PATH: '/pub/tiktokX.txt', TIKTOK_PREFIX_SIG: 'tiktok-developers-site-verification=X', ...extra,
  };
  const run = (path, init, host = 'media.test') => mediaHost(new Request(`https://${host}${path}`, init), env, forward);
  return { store, env, calls, run };
}
const slide = (n = 0, token = TOKEN) => `/pub/${ID}/${token}/${n}.jpg`;

test('another host, or no bucket binding: null', async () => {
  const { run, env } = setup();
  assert.equal(await run(slide(), undefined, 'vetto.world'), null);
  delete env.PUB_FILES;
  assert.equal(await run(slide()), null);
});

test('the TikTok signature path answers the exact body', async () => {
  const r = await setup().run('/pub/tiktokX.txt');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/plain/);
  assert.equal(await r.text(), 'tiktok-developers-site-verification=X');
});

test('/legal/ goes to the engine once', async () => {
  const { run, calls } = setup();
  const r = await run('/legal/privacy.html');
  assert.equal(await r.text(), 'engine');
  assert.equal(calls.length, 1);
});

test('/legal/ forward carries no session headers and the answer sets no cookie', async () => {
  const { env } = setup();
  let seen;
  const forward = async r => { seen = r; return new Response('engine', { headers: { 'set-cookie': 'sid=1; Path=/', 'content-type': 'text/html' } }); };
  const r = await mediaHost(new Request('https://media.test/legal/terms.html', {
    headers: { cookie: 'sid=abc', authorization: 'Bearer x', 'cf-access-jwt-assertion': 'jwt', accept: 'text/html' },
  }), env, forward);
  for (const h of ['cookie', 'authorization', 'cf-access-jwt-assertion']) assert.equal(seen.headers.get(h), null);
  assert.equal(seen.headers.get('accept'), 'text/html');
  assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(await r.text(), 'engine');
});

test('a good token serves the slide', async () => {
  const r = await setup().run(slide());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), BYTES);
});

test('every failure is a plain 404 and never reaches the engine', async () => {
  const cases = {
    'wrong token': s => [slide(0, 'b'.repeat(64)), s],
    'expired': s => (s.store.set(`${PREFIX}pub/${ID}.json`, JSON.stringify({ v: 1, token_sha256: sha(TOKEN), expires_at: new Date(Date.now() - 1000).toISOString(), files: ['slide-1.jpg'] })), [slide(), s]),
    'n out of range': s => [slide(5), s],
    'bad file name': s => (s.store.set(`${PREFIX}pub/${ID}.json`, JSON.stringify({ v: 1, token_sha256: sha(TOKEN), expires_at: new Date(Date.now() + 1e6).toISOString(), files: ['../db/engine.db'] })), [slide(), s]),
    'wrong version': s => (s.store.set(`${PREFIX}pub/${ID}.json`, JSON.stringify({ v: 2, token_sha256: sha(TOKEN), expires_at: new Date(Date.now() + 1e6).toISOString(), files: ['slide-1.jpg'] })), [slide(), s]),
    'missing manifest': s => (s.store.delete(`${PREFIX}pub/${ID}.json`), [slide(), s]),
    'missing slide': s => [slide(1), s],
  };
  for (const [name, make] of Object.entries(cases)) {
    const s = setup();
    const [path] = make(s);
    const r = await s.run(path);
    assert.equal(r.status, 404, name);
    assert.equal(s.calls.length, 0, name);
  }
});

test('anything else on the host is a 404, no forward', async () => {
  const s = setup();
  for (const p of ['/', '/b/x/', '/api/radar', '/static/app.js', '/pub/../x', '/pub/%2e%2e/x']) assert.equal((await s.run(p)).status, 404, p);
  assert.equal((await s.run(slide(), { method: 'POST', body: 'x' })).status, 404);
  assert.equal(s.calls.length, 0);
});

// Strips full-line and trailing // comments, leaving // inside strings (URLs) alone.
function stripComments(text) {
  return text.split('\n').map(line => {
    let inStr = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; }
      else if (c === '"') inStr = true;
      else if (c === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

test('wrangler.jsonc: production and staging have no media host or bucket', () => {
  const cfg = JSON.parse(stripComments(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')));
  for (const c of [cfg, cfg.env.staging]) {
    assert.equal(c.r2_buckets, undefined);
    assert.equal(c.vars.PUBLIC_MEDIA_HOST, undefined);
  }
  assert.equal(cfg.env.dev.vars.PUBLIC_MEDIA_HOST, 'media.vetto.world');
});
