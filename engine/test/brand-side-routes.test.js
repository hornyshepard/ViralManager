// The brand-side and app-side routes name the active brand (multi-brand plan PR2b, Task 11): one Test Brand request per
// route file finds no brand 1 word, the legal pages (no session, so no brand) say Vetto, and money is the brand's own.
// "Dumitru" and "Alina" are the team's names in the copy of these pages; they leave with the people work (PR4, PR5, see
// leftover-allow.json), so they are the only brand 1 words these pages may still hold.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-side-routes-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { findForbidden } = await import('./brand1-words.js');

const brandWords = text => findForbidden(text).filter(w => w !== 'Dumitru' && w !== 'Alina');

let server, base, cookie, T;
const ids = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const get = async (u, { session = true } = {}) => { const r = await fetch(`${base}${u}`, { redirect: 'manual', headers: session ? { cookie } : {} }); return { status: r.status, text: await r.text(), headers: r.headers }; };
const clean = async u => {
  const r = await get(`/b/testbrand${u}`);
  assert.equal(r.status, 200, u);
  assert.deepEqual(brandWords(r.text), [], u);
  return r.text;
};

before(async () => {
  T = (await withTestBrand(async () => (await import('../lib/brand-context.js')).B()));
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'admin', 'tok-tess', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, 'owner', 'm-tess');
  cookie = await login(uid);
  fs.writeFileSync(path.join((await import('../lib/brand-files.js')).uploadDir(T), 'tb-side.mp4'), 'x');
  ids.done = Number(run(`INSERT INTO productions (brand_id, kind, title, status, duration, mascot, script, outputs) VALUES (?, 'generate', 'Done piece', 'done', 10, 0, ?, ?)`,
    T, JSON.stringify({ hook: 'rake it' }), JSON.stringify([{ kind: 'video', file: 'tb-side.mp4', label: 'Video 9:16', mime: 'video/mp4' }])).lastInsertRowid);
  ids.campaign = Number(run('INSERT INTO campaigns (brand_id, name, proof) VALUES (?, ?, ?)', T, 'Spring push', JSON.stringify([ids.done])).lastInsertRowid);
  run(`INSERT INTO panel_members (brand_id, first_name, consent_at, token) VALUES (?, 'Pat', datetime('now'), 'tb-panel-token')`, T);
  ids.sprint = Number(run(`INSERT INTO sprints (brand_id, number, core_message, hypothesis, budget_cap) VALUES (?, 1, 'Plant it', 'Soil first', 100)`, T).lastInsertRowid);
  ids.skill = Number(run(`INSERT INTO skill_tests (brand_id, sprint_id, task, arms, runs, hours, status) VALUES (?, ?, 'lines', ?, 1, 48, 'voting')`, T, ids.sprint, JSON.stringify(['none', 'full'])).lastInsertRowid);
  ids.cmp = Number(run(`INSERT INTO brand_comparisons (brand_id, keys, status, result) VALUES (?, '[]', 'done', ?)`, T, JSON.stringify({ shared: [], divergences: [], unique: [], take: [{ move: 'Plant early', from: [], why_for_feedme: 'soil first' }] })).lastInsertRowid);
  run(`INSERT INTO radar_items (brand_id, url, platform, author_url, why, signal, status) VALUES (?, 'https://www.tiktok.com/@walker/video/1', 'tiktok', 'https://www.tiktok.com/@walker', 'on topic', 'save', 'new')`, T);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('legal pages with no session return 200 and name Vetto, no brand 1 word', async () => {
  for (const p of ['/legal/privacy', '/legal/terms']) {
    const r = await get(p, { session: false });
    assert.equal(r.status, 200, p);
    assert.deepEqual(brandWords(r.text), [], p);
    assert.match(r.text, /Vetto/, p);
  }
});

test('campaigns page in USD for Test Brand shows $ and not the euro sign', async () => {
  const list = await clean('/campaigns');
  const one = await clean(`/campaigns/${ids.campaign}`);
  assert.doesNotMatch(list + one, /€/);
  assert.match(one, /\$/, 'the brief form carries a dollar example');
  const ex = await clean(`/campaigns/${ids.campaign}/export`);
  assert.doesNotMatch(ex, /€/);
});

test('one Test Brand request per route file holds no brand 1 word', async () => {
  // The store page shows only for a brand whose kit has an App Store app (lib/store-page.js storeOf).
  const { saveKitGroup } = await import('../lib/brand-kit-store.js');
  saveKitGroup(T, 'store', { app_id: '1234567890', country: 'de', lang: 'de-DE' });
  for (const u of ['/radar/brands', '/radar/brands/tiktok/walker', '/gates', '/gates/panel', `/radar/brands/compare/${ids.cmp}`, '/library', '/stage/store', '/studio/hooks', `/skill-tests/${ids.skill}`, '/help', '/design'])
    await clean(u);
  const panel = await get('/p/tb-panel-token', { session: false });
  assert.equal(panel.status, 200);
  assert.deepEqual(brandWords(panel.text), []);
  assert.match(panel.text, /Test Brand panel/);
});

test('the design page shows role names in its avatar sample, not the team names', async () => {
  const r = await get('/design');
  assert.equal(r.status, 200);
  assert.match(r.text, /data-avatar="Brand owner"/);
  assert.match(r.text, /data-avatar="Editor"/);
  assert.doesNotMatch(r.text, /Dumitru|Alina/);
});

test('method manifest download is named for the brand', async () => {
  const r = await get(`/b/testbrand/productions/${ids.done}/manifest.json`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-disposition'), `attachment; filename="TestBrand-${ids.done}-manifest.json"`);
});

test('the panel page and the glossary use the kit words, or a neutral line when the kit has none', async () => {
  assert.match(await clean('/gates/panel'), /Members of the panel\. We store only/);
  assert.match(await clean('/help'), /A panel votes on the ideas/);
});
