// Studio screens for covers (routes/carousel-covers.js): the draft button with its price, the pick bar, scores and the
// checker's line hidden until the pick, the finals button, the flag chip, who may spend. The painter is stubbed; no network.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-covers-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const images = await import('../lib/images.js');
const drafts = await import('../lib/cover-drafts.js');
const carousel = await import('../lib/carousel.js');
const production = await import('../lib/production.js');
const auth = await import('../lib/auth.js');
const { config } = await import('../lib/config.js');
const { run, one } = await import('../lib/db.js');
const { createApp } = await import('../server.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
let server, base, admin, editor;
const get = (u, c = admin) => fetch(`${base}${u}`, { redirect: 'manual', headers: { cookie: c } });
const post = (u, body, c = admin) => fetch(`${base}${u}`, { method: 'POST', redirect: 'manual', headers: { cookie: c }, body: new URLSearchParams(body) });
const flashOf = r => decodeURIComponent(/[?&](?:ok|err)=([^&#]*)/.exec(r.headers.get('location') || '')?.[1] || '');

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // The admin's own login (a cookie of the older kind, via own, needs a password on the user); the editor uses the shared one.
  await auth.setPassword(1, 'a-long-test-password-1');
  const body = Buffer.from(JSON.stringify({ uid: 1, via: 'own', sv: one('SELECT session_version FROM users WHERE id = 1').session_version, exp: Date.now() + 3600e3 })).toString('base64url');
  admin = `fm_session=${body}.${crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url')}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  editor = r.headers.get('set-cookie').split(';')[0];
});
after(() => { images.setPainter(null); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let id;
beforeEach(() => {
  images.setPainter(async () => ({ bytes: PNG, mediaType: 'image/png', usd: 0.01 }));
  run('DELETE FROM cover_drafts'); run('DELETE FROM image_calls');
  id = carousel.create({ count: 3, title: 'Cover screen' });
});

const round = async () => { const r = drafts.startRound(id, {}); await r.done; };

test('the editor shows the draft button with its price', async () => {
  const text = await (await get(`/productions/${id}`)).text();
  assert.match(text, new RegExp(`Draft 4 covers \\(about \\$${drafts.estimate().toFixed(2)}\\)`));
  assert.match(text, /covers\.css/);
  assert.doesNotMatch(text, /<button class="primary">Draft 4/);
});

test("the checker's pick and scores are absent before the pick", async () => {
  await round();
  const text = await (await get(`/productions/${id}`)).text();
  assert.match(text, /Pick a draft/);
  assert.match(text, /name="draft"/);
  assert.doesNotMatch(text, /data-score/);
  assert.doesNotMatch(text, /checker/i);
});

test('an earlier-round pick is a 400 with the message', async () => {
  await round();
  const first = drafts.roundsOf(id).current[0];
  await round();
  const r = await post(`/productions/${id}/covers/pick`, { draft: first.id });
  assert.equal(r.status, 400);
  assert.match(await r.text(), /earlier round/);
});

test('after a pick the editor shows the checker line and the finals button', async () => {
  carousel.save(id, { text_0: 'Nobody survives the group order' });
  await round();
  const d = drafts.roundsOf(id).current[1];
  const r = await post(`/productions/${id}/covers/pick`, { draft: d.id, why: 'warmest' });
  assert.equal(r.status, 302);
  const text = await (await get(`/productions/${id}`)).text();
  assert.match(text, /Vetto(?:'|&#39;)s checker would have picked draft 1/);
  assert.match(text, /data-score/);
  assert.match(text, /<button class="primary" data-use disabled>Cover picked/);
  assert.match(text, /class="cover-text" style="font-family:/);
  assert.match(text, /Paint the other slides in this style \(up to about \$/);
  run('UPDATE productions SET cover_checker_id = ? WHERE id = ?', d.id, id);
  assert.match(await (await get(`/productions/${id}`)).text(), /Vetto(?:'|&#39;)s checker picked the same draft/);
});

test('a flagged carousel shows Check before posting', async () => {
  const slides = carousel.slidesOf(production.get(id)).map((s, i) => (i === 1 ? { ...s, check: { passed: false, results: [{ rule: 'no_text_in_image', passed: false }] } } : s));
  run('UPDATE productions SET slides = ? WHERE id = ?', JSON.stringify(slides), id);
  assert.match(await (await get(`/productions/${id}`)).text(), /Check before posting/);
});

test('a viewer without admin cannot start a paid round', async () => {
  assert.equal((await post(`/productions/${id}/covers/draft`, {}, editor)).status, 403);
  assert.equal((await post(`/productions/${id}/finals`, {}, editor)).status, 403);
  assert.equal(drafts.roundsOf(id).newest, 0);
});

test('the admin starts a round, and the finals refuse before a pick', async () => {
  const r = await post(`/productions/${id}/covers/draft`, { note: 'warmer' });
  assert.equal(r.status, 302);
  assert.match(flashOf(r), /Painting round 1/);
  await new Promise(res => setTimeout(res, 300));
  const f = await post(`/productions/${id}/finals`, {});
  assert.match(flashOf(f), /Pick a cover first/);
});

test('the design check passes', async () => {
  const lint = await import('./design-lint.js');
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'covers.css'), 'utf8');
  assert.deepEqual(lint.lintCss(css, 'covers.css'), []);
  assert.deepEqual(lint.lintSource(fs.readFileSync(path.join(ROOT, 'routes', 'carousel-covers.js'), 'utf8'), 'carousel-covers.js', 'js').kept, []);
});
