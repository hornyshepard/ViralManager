// The Worker's way to the engine's Durable Object (src/engine-fetch.js), with a fake object: npm test in cloudflare/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineEnv, fingerprint, forwarded, outdated, sendToEngine, WANT, OUTDATED } from '../src/engine-fetch.js';

const OLD = '2026-10-28T09:00:00.000Z';
const NEW = '2026-10-28T12:00:00.000Z';

// An object made on version `made`; once reset, new stubs reach a fresh object on `next`, as Cloudflare does with
// a new version. A stub used for the reset is broken afterwards, as on Cloudflare.
function fakeEngine(made, next = made) {
  const calls = [];
  const object = { version: made };
  const engine = () => {
    let broken = false;
    return {
      async fetch(request) {
        if (broken) throw new Error('broken stub');
        const want = request.headers.get(WANT);
        calls.push({ method: request.method, want, body: request.body ? await request.text() : null });
        if (outdated(object.version, want)) return new Response('', { status: 503, headers: { [OUTDATED]: '1' } });
        return new Response('engine');
      },
      async reset() {
        calls.push({ reset: true });
        object.version = next;
        broken = true;
        throw new Error('Durable Object reset');
      },
    };
  };
  return { engine, calls };
}

const kinds = calls => calls.map(c => c.reset ? 'reset' : c.want ? 'with version' : 'plain');

test('only plain values reach the engine, and any change in them gives another hash', async () => {
  assert.deepEqual(engineEnv({ A: 'x', ENGINE: { binding: true }, VERSION: { timestamp: NEW }, N: 3 }), { A: 'x' });
  assert.equal(await fingerprint({ A: '1', B: '2' }), await fingerprint({ B: '2', A: '1' }));
  assert.notEqual(await fingerprint({ A: '1' }), await fingerprint({ A: '2' }));
  assert.notEqual(await fingerprint({ A: '1' }), await fingerprint({ A: '1', B: '' }));
});

test('only a newer Worker version makes an object outdated', () => {
  assert.equal(outdated(OLD, NEW), true);
  assert.equal(outdated(NEW, OLD), false);
  assert.equal(outdated(NEW, NEW), false);
  assert.equal(outdated(undefined, NEW), false);
  assert.equal(outdated(NEW, null), false);
});

test('an object on the current version serves the request once', async () => {
  const { engine, calls } = fakeEngine(NEW);
  const res = await sendToEngine(engine, new Request('https://vetto.test/'), NEW);
  assert.equal(await res.text(), 'engine');
  assert.deepEqual(kinds(calls), ['with version']);
});

test('an object on an older version is reset and the page load goes again through a new stub', async () => {
  const { engine, calls } = fakeEngine(OLD, NEW);
  const res = await sendToEngine(engine, new Request('https://vetto.test/campaigns'), NEW);
  assert.equal(await res.text(), 'engine');
  assert.deepEqual(kinds(calls), ['with version', 'reset', 'plain']);
});

test('a Worker on an edge that has not seen the last deploy does not reset a newer object', async () => {
  const { engine, calls } = fakeEngine(NEW);
  const res = await sendToEngine(engine, new Request('https://vetto.test/'), OLD);
  assert.equal(await res.text(), 'engine');
  assert.deepEqual(kinds(calls), ['with version']);
});

test('a request with a body is sent once, with no version, so an upload is never cut or sent twice', async () => {
  const { engine, calls } = fakeEngine(OLD, NEW);
  const res = await sendToEngine(engine, new Request('https://vetto.test/api/radar', { method: 'POST', body: 'clip' }), NEW);
  assert.equal(await res.text(), 'engine');
  assert.deepEqual(calls, [{ method: 'POST', want: null, body: 'clip' }]);
});

test('a visitor cannot send the version or the forwarding headers themselves', () => {
  const req = forwarded(new Request('https://vetto.test/', { headers: { [WANT]: NEW, 'X-Forwarded-For': '1.2.3.4', 'CF-Connecting-IP': '5.6.7.8' } }));
  assert.equal(req.headers.get(WANT), null);
  assert.equal(req.headers.get('X-Forwarded-For'), '5.6.7.8');
  assert.equal(req.headers.get('X-Forwarded-Proto'), 'https');
});

// Stage S2: the engine signs a person in from Access's signed header (engine/lib/access.js); the Worker must pass it on
// unchanged. A forged one is harmless: the engine checks its signature, audience and expiry.
test('the Access header (Cf-Access-Jwt-Assertion) reaches the engine unchanged', () => {
  const req = forwarded(new Request('https://vetto.test/', { headers: { 'Cf-Access-Jwt-Assertion': 'a.b.c', 'CF-Connecting-IP': '5.6.7.8' } }));
  assert.equal(req.headers.get('Cf-Access-Jwt-Assertion'), 'a.b.c');
});
