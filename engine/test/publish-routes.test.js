// The send screen and its routes (routes/publish.js): posting off shows no form, an owner sends with the declaration
// ticked, a viewer cannot send, and the carousel result page links here only when posting is on. A demo TikTok
// account: nothing leaves the machine.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-publish-routes-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64'),
  PUBLIC_MEDIA_BASE: 'https://media.test', TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test',
});
delete process.env.POSTING_MODE;

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const tiktok = await import('../lib/tiktok.js');
const pub = await import('../lib/publish.js');

let server, base;
const cookies = {};
const id = { };

async function login(name, role) {
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'editor', ?, CURRENT_TIMESTAMP)`, name, `tok-${crypto.randomUUID()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, ?, ?)', uid, role, `m-${crypto.randomUUID()}`);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
}
const get = async (u, who = 'owner') => {
  const r = await fetch(`${base}/b/feedme${u}`, { redirect: 'manual', headers: { cookie: cookies[who] } });
  return { status: r.status, text: await r.text() };
};
const post = async (u, form, who = 'owner') => {
  const r = await fetch(`${base}/b/feedme${u}`, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form).toString(),
    headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' } });
  const to = r.headers.get('location') || '';
  return { status: r.status, to, ok: new URL(to, base).searchParams.get('ok'), err: new URL(to, base).searchParams.get('err') };
};

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookies.owner = await login('Owner Person', 'owner');
  cookies.viewer = await login('Viewer Person', 'viewer');
  tiktok.connectDemo();
  fs.mkdirSync(UPLOADS, { recursive: true });
  const outputs = [1, 2, 3].map(n => {
    const file = `route-slide-${crypto.randomUUID()}.jpg`;
    fs.writeFileSync(path.join(UPLOADS, file), 'jpeg');
    return { kind: 'image', file, slide: n, label: `Slide ${n}` };
  });
  id.c = Number(run(`INSERT INTO productions (brand_id, kind, title, status, outputs) VALUES (1, 'carousel', 'Three slides', 'done', ?)`, JSON.stringify(outputs)).lastInsertRowid);
});
after(() => { server.close(); delete process.env.POSTING_MODE; fs.rmSync(dir, { recursive: true, force: true }); });

const consent = { title: 'Three slides', description: 'A caption', privacy_level: 'SELF_ONLY' };

test('posting off: the screen says so and has no form; a send names POSTING_MODE', async () => {
  delete process.env.POSTING_MODE;
  const r = await get(`/productions/${id.c}/send`);
  assert.equal(r.status, 200);
  assert.match(r.text, /Posting is off/);
  assert.match(r.text, /POSTING_MODE/);
  assert.doesNotMatch(r.text, /action="\/productions\/\d+\/send"/);
  const s = await post(`/productions/${id.c}/send`, { ...consent, consent: '1' });
  assert.equal(s.status, 302);
  assert.match(s.err, /POSTING_MODE/);
  assert.doesNotMatch((await get(`/productions/${id.c}`)).text, /Send to the TikTok inbox/, 'no link on the result page');
});

test('posting inbox, owner: the declaration, no preset privacy, consent required, then a send in the history', async () => {
  process.env.POSTING_MODE = 'inbox';
  const r = await get(`/productions/${id.c}/send`);
  assert.equal(r.status, 200);
  assert.ok(r.text.includes(String(pub.declaration(false)).replace(/'/g, '&#39;')) || r.text.includes(pub.declaration(false)), 'the declaration verbatim');
  assert.match(r.text, /<input type="checkbox" name="consent" value="1">/, 'consent unchecked');
  assert.match(r.text, /<option value="" selected><\/option>/, 'no privacy preset');
  assert.match(r.text, /<button class="primary" >Send to TikTok inbox/);
  assert.match((await get(`/productions/${id.c}`)).text, new RegExp(`href="/productions/${id.c}/send">Send to the TikTok inbox`));
  const no = await post(`/productions/${id.c}/send`, consent);
  assert.match(no.err, /Confirm the declaration/);
  const yes = await post(`/productions/${id.c}/send`, { ...consent, consent: '1' });
  assert.ok(yes.ok, yes.err);
  const after = await get(`/productions/${id.c}/send`);
  assert.match(after.text, /TikTok is fetching the slides\. It can take a few minutes; then the draft is in the TikTok inbox\./);
  assert.match(after.text, /Check the status/);
  const row = one('SELECT * FROM publications WHERE production_id = ?', id.c);
  assert.equal(row.status, 'processing');
  const st = await post(`/publications/${row.id}/status`, {});
  assert.ok(st.ok, st.err);
  assert.equal(st.to.split('?')[0].endsWith(`/productions/${id.c}/send`), true);
});

test('viewer: the button is disabled and a send is refused', async () => {
  process.env.POSTING_MODE = 'inbox';
  const r = await get(`/productions/${id.c}/send`, 'viewer');
  assert.match(r.text, /Only an owner or an editor can send a post to TikTok\./);
  assert.match(r.text, /<button class="primary" disabled>/);
  const s = await post(`/productions/${id.c}/send`, { ...consent, consent: '1' }, 'viewer');
  assert.match(s.err, /owner or an editor/);
});

test('a send of another brand, or none, is a 404', async () => {
  const r = await post('/publications/999999/abandon', {});
  assert.equal(r.status, 404);
});
