import test from 'node:test';
import assert from 'node:assert/strict';
import { relayMail, parseFrom } from '../src/mail-relay.js';

const post = (body, path = '/send') => new Request(`http://mail.vetto.internal${path}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const fakeEmail = () => {
  const calls = [];
  return { calls, send: async msg => { calls.push(msg); return { messageId: 'm-1' }; } };
};

test('parseFrom splits a display name from the address', () => {
  assert.deepEqual(parseFrom('Vetto <login@mail.vetto.world>'), { email: 'login@mail.vetto.world', name: 'Vetto' });
  assert.deepEqual(parseFrom('login@mail.vetto.world'), { email: 'login@mail.vetto.world' });
});

test('relayMail sends one message through the binding with the sender split', async () => {
  const EMAIL = fakeEmail();
  const r = await relayMail(post({ from: 'Vetto <login@mail.vetto.world>', to: ['a@b.co'], subject: '123456 is your Vetto code', text: 't', html: '<b>h</b>' }), { EMAIL });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { id: 'm-1' });
  assert.deepEqual(EMAIL.calls, [{ to: 'a@b.co', from: { email: 'login@mail.vetto.world', name: 'Vetto' }, subject: '123456 is your Vetto code', text: 't', html: '<b>h</b>' }]);
});

test('relayMail refuses more than one recipient, other paths, and a missing binding', async () => {
  const EMAIL = fakeEmail();
  assert.equal((await relayMail(post({ to: ['a@b.co', 'c@d.co'], subject: 's', text: 't' }), { EMAIL })).status, 400);
  assert.equal((await relayMail(post({ to: ['a@b.co'], subject: 's', text: 't' }, '/other'), { EMAIL })).status, 404);
  assert.equal((await relayMail(post({ to: ['a@b.co'], subject: 's', text: 't' }), {})).status, 503);
  assert.equal(EMAIL.calls.length, 0);
});

test('relayMail answers 502 when the binding throws', async () => {
  const EMAIL = { send: async () => { const e = new Error('daily limit'); e.code = 'E_DAILY_LIMIT_EXCEEDED'; throw e; } };
  const r = await relayMail(post({ to: ['a@b.co'], subject: 's', text: 't' }), { EMAIL });
  assert.equal(r.status, 502);
  assert.match((await r.json()).message, /E_DAILY_LIMIT_EXCEEDED/);
});
