// The TikTok developer portal holds /legal/privacy.html and /legal/terms.html on the public media host: both forms
// answer with no session, and the privacy page says how photo posts reach TikTok (private link, 2 hours).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-legal-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { findForbidden } = await import('./brand1-words.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => { const r = await fetch(`${base}${u}`, { redirect: 'manual' }); return { status: r.status, text: await r.text() }; };

test('legal pages answer both URL forms with no session', async () => {
  for (const u of ['/legal/privacy', '/legal/privacy.html', '/legal/terms', '/legal/terms.html']) {
    const r = await get(u);
    assert.equal(r.status, 200, u);
    assert.deepEqual(findForbidden(r.text), [], u);
  }
});

test('privacy page describes the private image link and the drafts inbox', async () => {
  const { text } = await get('/legal/privacy.html');
  assert.match(text, /private link/);
  assert.match(text, /2 hours/);
  assert.match(text, /encrypted/);
  assert.match(text, /Vetto team/);
  assert.doesNotMatch(text, /@[\w-]+\.\w+/);
});

test('terms page says nothing is posted without a person in the TikTok app', async () => {
  const { text } = await get('/legal/terms.html');
  assert.match(text, /TikTok app/);
  assert.match(text, /drafts inbox/);
});
