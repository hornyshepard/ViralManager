// The round 16 dashboards (rebrand stage 0b, routes/dashboards.js): each base page draws its space's dashboard, the
// still head comes from the server, the data is live (zero when there is none) and each person's layout is kept.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-r16-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { liveData } = await import('../lib/r16-data.js');

let server, base, auth;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  auth = { cookie: r.headers.get('set-cookie').split(';')[0] };
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = (p, headers = auth) => fetch(base + p, { headers, redirect: 'manual' });

test('the seven base pages draw their dashboard, with the still head on Overview only', async () => {
  for (const [p, name] of [['/?tour=1', 'Hub'], ['/core', 'Core'], ['/lens', 'Lens'], ['/studio', 'Studio'], ['/signal', 'Signal'], ['/stage', 'Stage'], ['/atlas', 'Atlas']]) {
    const t = await (await get(p)).text();
    assert.match(t, new RegExp(`<div id="r16"[^>]*data-space="${name.toLowerCase()}"`), p);
    assert.match(t, new RegExp(`<h1>${name}</h1>`), `${p} has its still head`);
    assert.match(t, /\/static\/r16\/boot\.js/);
  }
  const tab = await (await get('/lens?tab=Saves')).text();
  assert.doesNotMatch(tab, /class="head"/, 'a tab page has no dashboard head');
  assert.match(tab, /<h1>Saves<\/h1>/);
  assert.match((await get('/lens', {})).headers.get('location'), /^\/login/, 'signed-in only');
  // One start page (M10, 9 Dec 2026): /, /now and /hub send to Start; the Hub's dashboard is drawn only for the tour.
  for (const p of ['/', '/now', '/hub', '/?tab=Overview']) assert.equal((await get(p)).headers.get('location'), '/light', p);
});

test('the live data has every field the spaces read, and zero is zero', async () => {
  const r = await get('/r16/data.json?space=lens');
  assert.equal(r.status, 200);
  const { data } = await r.json();
  for (const k of ['asOf', 'lastSeen', 'people', 'radar', 'units', 'batches', 'productions', 'proposals', 'accounts', 'metrics', 'campaigns', 'thumbs', 'savesByDay', 'postedOn', 'prodByDay', 'paid', 'tables'])
    assert.ok(k in data, k);
  assert.equal(typeof data.radar.saves, 'number');
  assert.equal(data.metrics.downloads, null, 'no downloads typed: null, never a sample');
  assert.equal(data.metrics.goal, 1500);
  assert.deepEqual(liveData().units, { idea: 0, scripted: 0, made: 0, posted: 0 });
  assert.equal((await get('/r16/data.json', {})).status, 302);
});

test('data.json has the brand block: brand 1 as before, Test Brand with no brand 1 word', async () => {
  const { data } = await (await get('/r16/data.json?space=core')).json();
  assert.equal(data.brand.name, 'FeedMe');
  assert.equal(data.brand.slug, 'feedme');
  assert.equal(data.brand.characters.length, 2);
  assert.deepEqual(data.brand.characters.map(c => [c.name, c.look, c.image]), [['Fred May', 'The PS2 look', 'fred-may.jpg'], ['Frank Mey', 'The realistic look', 'frank-mey.jpg']]);
  assert.ok(data.brand.territories.some(t => t.label === 'Life in Amsterdam / NL' && t.short === 'Amsterdam'));
  assert.equal(data.brand.capabilities.drops, true);
  const { db, run } = await import('../lib/db.js');
  const { importKit } = await import('../lib/brand-kit-store.js');
  const { withBrand } = await import('../lib/brand-context.js');
  const { TESTBRAND, TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
  const { findForbidden } = await import('./brand1-words.js');
  const id = Number(run('INSERT INTO brands (slug, name, onboarded_at) VALUES (?, ?, CURRENT_TIMESTAMP)', TESTBRAND.slug, TESTBRAND.name).lastInsertRowid);
  importKit(db, id, TESTBRAND_KIT, { mode: 'replace' });
  const tb = withBrand({ id }, () => liveData().brand);
  assert.equal(tb.name, 'Test Brand');
  assert.deepEqual(findForbidden(JSON.stringify(tb)), []);
  assert.deepEqual(tb.characters, [{ name: 'Gus', role: 'host', look: 'A friendly gardener in a straw hat', tag: '', image: '' }]);
});

test('a layout is kept per person and space, and can be cleared', async () => {
  const put = body => fetch(`${base}/r16/layout/lens`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await put({ layout: { pinned: ['fan'], tab: 'Saves' } })).status, 200);
  assert.deepEqual((await (await get('/r16/data.json?space=lens')).json()).layout.pinned, ['fan']);
  assert.equal((await (await get('/r16/data.json?space=core')).json()).layout, null, 'another space keeps its own');
  assert.equal((await put({ layout: [1] })).status, 400);
  assert.equal((await fetch(`${base}/r16/layout/nowhere`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{"layout":{}}' })).status, 404);
  assert.equal((await put({ layout: null })).status, 200);
  assert.equal((await (await get('/r16/data.json?space=lens')).json()).layout, null);
});
