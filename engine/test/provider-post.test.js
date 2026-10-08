// The Cloudflare Provider's one long POST (production/hypit/packages/provider-cloudflare/src/post.js). Node's fetch gives
// up after 300 s whatever its timeout; production #25 lost a Seedance clip that way on 5 Oct 2026. The 300 s case itself
// was checked by hand (a server answering after 330 s); these tests keep the shape run() reads.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const { longPost } = await import('../../production/hypit/packages/provider-cloudflare/src/post.js');

const seen = [];
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    seen.push({ method: req.method, auth: req.headers.authorization, type: req.headers['content-type'], length: Number(req.headers['content-length']), body });
    if (req.url === '/slow') return setTimeout(() => res.end('late'), 2000);
    if (req.url === '/broken') return res.writeHead(500).end('{"success":false,"errors":[{"message":"no"}]}');
    res.end('{"success":true,"result":{"video":"https://x/v.mp4"}}');
  });
}).listen(0);
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); server.closeAllConnections(); });

test('a POST gives back ok, status and text, with its headers and body sent as they are', async () => {
  const body = JSON.stringify({ model: 'bytedance/seedance-2.0-mini', input: { prompt: 'vans ✓' } });
  const r = await longPost(`${base}/run`, { headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body, timeoutMs: 5000 });
  assert.deepEqual([r.ok, r.status], [true, 200]);
  assert.equal(JSON.parse(await r.text()).result.video, 'https://x/v.mp4');
  assert.deepEqual(seen.at(-1), { method: 'POST', auth: 'Bearer t', type: 'application/json', length: Buffer.byteLength(body), body });
});

test('an error status is an answer, not a failure', async () => {
  const r = await longPost(`${base}/broken`, { body: '{}', timeoutMs: 5000 });
  assert.deepEqual([r.ok, r.status], [false, 500]);
  assert.match(await r.text(), /"success":false/);
});

test('its own timeout ends it as a TimeoutError', async () => {
  await assert.rejects(longPost(`${base}/slow`, { body: '{}', timeoutMs: 300 }), e => e.name === 'TimeoutError' && /timed out after 0 s/.test(e.message));
});

test('a refused connection fails with the socket\'s error', async () => {
  const closed = http.createServer().listen(0);
  await new Promise(r => closed.once('listening', r));
  const port = closed.address().port;
  closed.close();
  await assert.rejects(longPost(`http://127.0.0.1:${port}/`, { body: '{}', timeoutMs: 5000 }), e => e.code === 'ECONNREFUSED');
});
