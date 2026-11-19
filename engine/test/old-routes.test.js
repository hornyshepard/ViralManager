// The renamed "Make it more <brand>" addresses (lib/old-routes.js): a form from a page opened before the rename still posts
// to …/more-feedme, and is sent on to …/more-brand with a 307, so the method and body are kept and the action runs there.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loginAs } from './people.js';

const swaptest = await import('../lib/swaptest.js');
const { createApp } = await import('../server.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await loginAs(base, 1)).headers.get('set-cookie').split(';')[0];
});
after(() => server.close());

const post = (u, body = {}) => fetch(base + u, { method: 'POST', redirect: 'manual',
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });

test('an old more-feedme POST is sent on to more-brand with 307', async () => {
  const r = await post('/productions/7/more-feedme', { x: '1' });
  assert.equal(r.status, 307);
  assert.equal(r.headers.get('location'), '/productions/7/more-brand');
});

test('the undo path, a brand prefix and a query string are kept', async () => {
  const r = await post('/units/3/ads/4/0/more-feedme/undo?x=1');
  assert.equal(r.status, 307);
  assert.equal(r.headers.get('location'), '/units/3/ads/4/0/more-brand/undo?x=1');
  const b = await post('/b/feedme/radar/5/adaptations/0/more-feedme');
  assert.equal(b.headers.get('location'), '/b/feedme/radar/5/adaptations/0/more-brand');
});

test('following the 307 answers as the new address does', async () => {
  const hop = await post('/radar/999999/adaptations/0/more-feedme/undo');
  const viaOld = await post(hop.headers.get('location'));
  const direct = await post('/radar/999999/adaptations/0/more-brand/undo');
  assert.equal(viaOld.status, direct.status);
  assert.equal(viaOld.headers.get('location'), direct.headers.get('location'));
  assert.notEqual(direct.status, 404);
});

test('other addresses pass through', async () => {
  const r = await post('/productions/7/more-feedmex');
  assert.notEqual(r.status, 307);
});

test('the button posts to more-brand with the more-brand class', () => {
  const h = String(swaptest.moreButton('/productions/7/more-brand', null, JSON.stringify({ verdict: 'theirs' })));
  assert.match(h, /action="\/productions\/7\/more-brand"/);
  assert.match(h, /class="row small more-brand"/);
  assert.doesNotMatch(h, /more-feedme/);
});
