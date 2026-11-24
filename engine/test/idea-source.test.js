// Idea lineage: radar_items.source says where a save came from (manual, api, library, study, trend:<id>), and the one
// shared save path (addItem) dedupes a trend, a repeat or a study save. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-idea-source-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const { addItem } = await import('../routes/radar.js');
const { sourceOf } = await import('../lib/ideas.js');

let server, base, cookie;
const URL_OF = id => `https://www.tiktok.com/@x/video/${id}`;
const rowOf = id => one('SELECT * FROM radar_items WHERE url = ? AND brand_id = 1', URL_OF(id));

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// Captured from the code before the change: a row with no source keeps this label.
test('old rows keep their label', () => {
  const old = { author_name: 'someone', signal: 'save', platform: 'tiktok', created_at: '2026-03-05 10:00:00', source: null };
  assert.equal(sourceOf(old), 'someone · TikTok · 5 Mar');
  assert.equal(sourceOf({ ...old, signal: 'library' }), 'someone · Ads library · 5 Mar');
});

test('sourceOf shows Trend radar', () => {
  const s = sourceOf({ author_name: 'someone', signal: 'save', platform: 'tiktok', created_at: '2026-03-05 10:00:00', source: 'trend:730' });
  assert.match(s, /^Trend radar · /);
  assert.ok(!s.includes('someone'));
});

test('manual save stores source manual', async () => {
  const r = await fetch(`${base}/radar`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: `url=${encodeURIComponent(URL_OF('7300000000000000003'))}` });
  assert.equal(r.status, 302);
  assert.equal(rowOf('7300000000000000003').source, 'manual');
});

test('api save stores source api', async () => {
  run("UPDATE users SET api_token = 'tok-secret' WHERE id = 1");
  const r = await fetch(`${base}/api/radar?wait=1`, { method: 'POST', headers: { authorization: 'Bearer tok-secret', 'content-type': 'application/json' }, body: JSON.stringify({ url: URL_OF('7300000000000000004') }) });
  assert.equal((await r.json()).ok, true);
  assert.equal(rowOf('7300000000000000004').source, 'api');
});

test('trend save stores lineage', async () => {
  const r = addItem({ url: URL_OF('7300000000000000001'), why: 'desk setup · 12.0×', source: 'trend:7300000000000000001' }, 1);
  assert.equal(r.duplicate, false);
  await r.job;
  assert.equal(rowOf('7300000000000000001').source, 'trend:7300000000000000001');
});

test('saving a trend twice keeps one save', async () => {
  const a = addItem({ url: URL_OF('7300000000000000002'), source: 'trend:7300000000000000002' }, 1);
  await a.job;
  const b = addItem({ url: URL_OF('7300000000000000002'), source: 'trend:7300000000000000002' }, 1);
  assert.equal(b.duplicate, true);
  assert.equal(b.id, a.id);
  assert.equal(b.job, undefined, 'no second analysis');
  assert.equal(all('SELECT id FROM radar_items WHERE url = ? AND brand_id = 1', URL_OF('7300000000000000002')).length, 1);
});

test('a dedupe hit keeps an existing source', () => {
  const a = addItem({ url: URL_OF('7300000000000000005'), source: 'manual' }, 1);
  addItem({ url: URL_OF('7300000000000000005'), source: 'trend:7300000000000000005' }, 1);
  assert.equal(one('SELECT source FROM radar_items WHERE id = ?', a.id).source, 'manual');
});
