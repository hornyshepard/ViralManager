// The production-side routes name the active brand (multi-brand plan PR2b, Task 10): one Test Brand request per route
// file finds no brand 1 word in the page, and the mascot UI is hidden for a brand with no mascot.
// "Dumitru" and "Alina" are the team's names in the copy of these pages; they leave with the people work (PR4, PR5, see
// leftover-allow.json), so they are the only brand 1 words these pages may still hold.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-prod-routes-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { findForbidden } = await import('./brand1-words.js');

const brandWords = text => findForbidden(text).filter(w => w !== 'Dumitru' && w !== 'Alina');

let server, base, cookie, cookie1, T;
const ids = {};
const get = async u => { const r = await fetch(`${base}/b/testbrand${u}`, { redirect: 'manual', headers: { cookie } }); return { status: r.status, text: await r.text() }; };
// One request, and the same two checks on every page: it opened, and it holds no brand 1 word.
const clean = async u => {
  const r = await get(u);
  assert.equal(r.status, 200, u);
  assert.deepEqual(brandWords(r.text), [], u);
  return r.text;
};

before(async () => {
  T = (await withTestBrand(async () => (await import('../lib/brand-context.js')).B()));
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'editor', 'tok-tess', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, 'editor', 'm-tess');
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
  const uid1 = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Bo', 'editor', 'tok-bo', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, ?, ?)', uid1, 'editor', 'm-bo');
  cookie1 = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid1}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  ids.item = Number(run(`INSERT INTO radar_items (brand_id, url, platform, why, territory, signal, status) VALUES (?, 'https://www.tiktok.com/@a/video/1', 'tiktok', 'it is on topic', 'Spring planting', 'save', 'new')`, T).lastInsertRowid);
  ids.draft = Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, adaptation, title, status, script_status, duration, mascot, script) VALUES (?, 'generate', ?, 0, 'Rake it', 'draft', 'done', 10, 1, ?)`,
    T, ids.item, JSON.stringify({ hook: 'rake it', caption: 'rake it' })).lastInsertRowid);
  // A finished piece with its video, ticked with the mascot: the to-post card and the batches page show it.
  fs.writeFileSync(path.join((await import('../lib/brand-files.js')).uploadDir(T), 'tb-done.mp4'), 'x');
  ids.done = Number(run(`INSERT INTO productions (brand_id, kind, title, status, duration, mascot, script, outputs) VALUES (?, 'generate', 'Done piece', 'done', 10, 1, ?, ?)`,
    T, JSON.stringify({ hook: 'rake it' }), JSON.stringify([{ kind: 'video', file: 'tb-done.mp4', label: 'Video 9:16', mime: 'video/mp4' }])).lastInsertRowid);
  ids.sprint = Number(run(`INSERT INTO sprints (brand_id, number, core_message, hypothesis, budget_cap) VALUES (?, 1, 'Plant it', 'Soil first', 100)`, T).lastInsertRowid);
  run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung, locked_at) VALUES (?, ?, 1, 'share_rate', 0.2, 1000, 'stop', 'organic', CURRENT_TIMESTAMP)`, T, ids.sprint);
  ids.concept = Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, codes_used, source, status, script) VALUES (?, ?, 'Spring planting', 'rake first', 'soil', 'POV skit', 'x', 'demo', 'panel_ok', NULL)`,
    T, ids.sprint).lastInsertRowid);
  // A small script with no caption of its own, so the page shows the default one.
  run('UPDATE concepts SET script = ? WHERE brand_id = ? AND id = ?', JSON.stringify({ hook: 'rake first', framework: 'POV', duration: 10, beats: [{ start: 0, end: 10, text: 'rake first', style: 'plain' }], voice: [], shots: [], cta: '' }), T, ids.concept);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('productions page hides the mascot box for Test Brand', async () => {
  const list = await clean('/productions');
  assert.doesNotMatch(list, /name="mascot"/, 'no mascot in its kit: no tick box');
  assert.doesNotMatch(list, /no mascot/);
  assert.match(list, /e\.g\. Welcome offer, 12.\$/, 'the voucher example is in its own currency and amounts');
  const one = await clean(`/productions/${ids.draft}`);
  assert.doesNotMatch(one, /name="mascot"/);
});

test('pictures: the generate box of a Test Brand piece has no mascot tick box and names its colours', async () => {
  const { generateBox } = await import('../routes/pictures.js');
  const box = String(await withTestBrand(() => generateBox({ user: { role: 'editor' }, session: {} }, { id: 1, kind: 'static' }, { key: 0, action: '/x' })));
  assert.match(box, /gen_note_0/, 'the generate box is rendered');
  assert.doesNotMatch(box, /gen_blob_/);
  assert.match(box, /Branded starts from Test Brand/);
  assert.deepEqual(brandWords(box), []);
});

test('radar: the Shortcut is named after the brand', async () => {
  const text = await clean('/radar/shortcut');
  assert.match(text, /Test Brand Radar/);
  await clean('/radar');
  await clean(`/radar/${ids.item}`);
});

test('sprints: the default caption of a Test Brand concept ends with its name, end card and tags', async () => {
  const text = await clean(`/concepts/${ids.concept}`);
  assert.match(text, /rake first\n\nTest Brand\.\n#TestBrand #GardenTips/);
  await clean(`/sprints/${ids.sprint}`);
  await clean(`/sprints/${ids.sprint}/lab`);   // /sprints itself sends to Experiments since 9 Dec 2026 (A14)
});

test('sprints: a Test Brand caption with no tags drops the tags line and has no trailing newline', async () => {
  const c = Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, codes_used, source, status, script) VALUES (?, ?, 'a', 'bare hook', 'm', 'POV skit', 'x', 'demo', 'panel_ok', ?)`,
    T, ids.sprint, JSON.stringify({ hook: 'h', framework: 'POV', duration: 10, beats: [{ start: 0, end: 10, text: 't', style: 'plain' }], voice: [], shots: [], cta: '' })).lastInsertRowid);
  const row = one(`SELECT value FROM brand_settings WHERE brand_id = ? AND key = 'kit:identity'`, T);
  assert.ok(row, 'kit identity row');
  const set = v => run(`UPDATE brand_settings SET value = ? WHERE brand_id = ? AND key = 'kit:identity'`, v, T);
  try {
    set(JSON.stringify({ ...JSON.parse(row.value), default_tags: [] }));
    const text = await clean(`/concepts/${c}`);
    assert.match(text, /bare hook\n\nTest Brand\.<\/textarea>/);
  } finally {
    set(row.value);
  }
});

test('sprints default caption for brand 1 is unchanged', async () => {
  const sp = Number(run(`INSERT INTO sprints (brand_id, number, core_message, hypothesis, budget_cap) VALUES (1, 1, 'm', 'h', 100)`).lastInsertRowid);
  run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung, locked_at) VALUES (1, ?, 1, 'share_rate', 0.2, 1000, 'stop', 'organic', CURRENT_TIMESTAMP)`, sp);
  const c = Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, codes_used, source, status, script) VALUES (1, ?, 'a', 'the chat argues', 'm', 'POV skit', 'x', 'demo', 'panel_ok', ?)`,
    sp, JSON.stringify({ hook: 'h', framework: 'POV', duration: 10, beats: [{ start: 0, end: 10, text: 't', style: 'plain' }], voice: [], shots: [], cta: '' })).lastInsertRowid);
  const r = await fetch(`${base}/b/feedme/concepts/${c}`, { redirect: 'manual', headers: { cookie: cookie1 } });
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.includes('the chat argues\n\nFeed Me. Stop scrolling. Just eat.\n#FeedMe #FoodHumor'), 'brand 1 caption, byte for byte');
});

test('units: the unit pages name Test Brand', async () => {
  await clean(`/units/${ids.item}`);
  // An adaptation flagged for the mascot, on a brand with none: no "fits" pill and no empty tags row.
  const withA = Number(run(`INSERT INTO radar_items (brand_id, url, platform, why, territory, signal, status, analysis) VALUES (?, 'https://www.tiktok.com/@a/video/2', 'tiktok', 'it is on topic', 'Spring planting', 'save', 'new', ?)`,
    T, JSON.stringify({ format_name: 'POV', adaptations: [{ title: 'Rake it', hook: 'rake first', mascot: true }] })).lastInsertRowid);
  const unit = await clean(`/units/${withA}`);
  assert.match(unit, /Rake it/);
  assert.doesNotMatch(unit, /fits<\/span>/);
  assert.doesNotMatch(unit, /<div class="tags"><\/div>/);
  await clean(`/units/c${ids.concept}`);
  await clean(`/units/${ids.item}/ad-plan`);
});

test('posting: the to-post pages hold no brand 1 word', async () => {
  const toPost = await clean('/to-post');
  assert.match(toPost, /data-name="testbrand-\d+/, 'the file is saved under the brand\'s own name');
  await clean('/to-post/accounts');
});

test('batch and end clip: the batches page and the brand page hold no brand 1 word', async () => {
  const batches = await clean('/batches');
  assert.doesNotMatch(batches, /with BLOB/);
  // ids.done carries the mascot flag; Test Brand has no mascot, so no "with <mascot>" label can appear.
  assert.doesNotMatch(batches, /\bwith [A-Z][A-Za-z]+\b(?! Test)/);
  await clean('/brand');
});

test('ad video: a new-creative ad card has no mascot tick box for Test Brand', async () => {
  const { videoAdForm } = await import('../routes/ad-video.js');
  const html = String(await withTestBrand(() => videoAdForm(1, 1, 0, {}, null)));
  assert.doesNotMatch(html, /name="mascot"/);
  assert.deepEqual(brandWords(html), []);
});
