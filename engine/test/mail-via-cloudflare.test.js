// EMAIL_VIA=cloudflare: send() posts to the Worker's relay (cloudflare/src/mail-relay.js) with no key and no
// Authorization header, and counts as configured without EMAIL_API_KEY.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { send, mailConfigured, MAIL_RELAY } from '../lib/mail.js';

test('EMAIL_VIA=cloudflare sends to the relay without a key', async () => {
  const seen = [];
  const stub = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: 'cf-1' }));
    });
  }).listen(0);
  await new Promise(r => stub.once('listening', r));
  const keys = ['EMAIL_VIA', 'EMAIL_API_KEY', 'EMAIL_API_URL', 'EMAIL_FROM'];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    delete process.env.EMAIL_API_KEY;
    delete process.env.EMAIL_VIA;
    assert.equal(mailConfigured(), false);
    Object.assign(process.env, { EMAIL_VIA: 'cloudflare', EMAIL_API_URL: `http://127.0.0.1:${stub.address().port}/send`, EMAIL_FROM: 'Vetto <login@mail.vetto.world>' });
    assert.equal(mailConfigured(), true);
    assert.equal(MAIL_RELAY, 'http://mail.vetto.internal/send');
    const r = await send({ to: 'a@example.test', subject: 's', text: 't' });
    assert.deepEqual(r, { sent: true, id: 'cf-1' });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].auth, undefined);
    assert.deepEqual(seen[0].body, { from: 'Vetto <login@mail.vetto.world>', to: ['a@example.test'], subject: 's', text: 't' });
  } finally {
    for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    stub.close();
  }
});
