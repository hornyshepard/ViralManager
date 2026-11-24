// The Radar anatomy (labels without the numbers) and Patterns (the numbers joined by label).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './as-feedme.js';   // the prompts run as brand 1

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-anatomy-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const anatomy = await import('../lib/anatomy.js');
const patterns = await import('../lib/patterns.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
// The prompts read the brand context: brand 1's imported kit (scripts/brand1-kit.js).
await (async () => { const { db } = await import('../lib/db.js'); const { importKit } = await import('../lib/brand-kit-store.js'); const { BRAND1_KIT } = await import('../scripts/brand1-kit.js'); importKit(db, 1, BRAND1_KIT, { mode: 'replace' }); })();

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the shared dimensions use the slip-box lists, so Radar and concepts can be compared', () => {
  for (const [k, list] of Object.entries(anatomy.SHARED)) {
    assert.deepEqual(Object.keys(anatomy.DIMENSIONS[k].values).filter(v => v !== 'other'), list, k);
  }
});

test('labels are held to the vocabulary', () => {
  const a = anatomy.clean({ hook_type: { value: 'Identity', confidence: 0.9 }, angle_type: { value: 'nostalgia', confidence: 0.99 },
    emotion: { value: 'amusement', confidence: 7 }, cta: 'tag friend' });
  assert.deepEqual(a.labels.hook_type, { value: 'identity', confidence: 0.9 });
  assert.deepEqual(a.labels.angle_type, { value: 'unclear', confidence: 0 }, 'a value outside the list is unclear');
  assert.equal(a.labels.emotion.confidence, 1, 'confidence is clamped');
  assert.equal(a.labels.cta.value, 'tag_friend');
  assert.equal(a.labels.production.value, 'unclear', 'a missing dimension is unclear');
  assert.equal(a.review, true, 'a core label (angle) is unclear');
  const sure = Object.fromEntries(Object.entries(anatomy.DIMENSIONS).map(([k, v]) => [k, { value: Object.keys(v.values)[0], confidence: 0.55 }]));
  assert.equal(anatomy.clean(sure).review, false, 'cautious but not guessing: no review');
  assert.equal(anatomy.clean({ ...sure, framework: { value: 'pov', confidence: 0.3 } }).review, true, 'a guessed core label needs review');
  assert.equal(anatomy.beat('Climax'), 'other');
});

test('Claude labels the video without its numbers', async () => {
  const config = await import('../lib/config.js');
  const claude = await import('../lib/claude.js');
  const realFetch = globalThis.fetch;
  let prompt = '';
  globalThis.fetch = async (url, opts) => {
    const c = JSON.parse(opts.body).messages[0].content;
    prompt = typeof c === 'string' ? c : c.map(x => x.text || '').join('');
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({
      format_name: 'f', fit_score: 4, structure: [{ t: '0-1s', block: 'Hook', what: 'w', job: 'j' }, { t: '1-3s', block: 'climax', what: 'w', job: 'j' }],
      anatomy: { hook_type: { value: 'specificity', confidence: 0.8 } } }) }], stop_reason: 'end_turn' }), { status: 200 });
  };
  const was = { key: config.config.claude.apiKey, mode: config.modes.claude };
  config.config.claude.apiKey = 'sk-test'; config.modes.claude = 'real';
  try {
    const pack = { duration: 9, width: 720, height: 1280, cuts: 3, avg_shot_s: 2.2, sheets: { stamps: [0.3, 1, 2, 3], timeline: [] }, music: null, speech: null, lufs: -14,
      stats: { views: 1234567, likes: 98765, comments: 432, shares: 54321, share_rate: 0.044, description: 'caption text' }, creator: { sample: 30, median_views: 40000, outlier: 30.9 } };
    const a = await claude.analyzeRadarItem({ id: 1, url: 'u', why: 'w' }, '-', pack, []);
    assert.doesNotMatch(prompt, /1234567|98765|54321|30\.9|Creator baseline|Stats:/, 'no views, likes, shares or baseline in the prompt');
    assert.match(prompt, /caption text/);
    assert.match(prompt, /anatomy: an object with one entry per dimension/);
    assert.match(prompt, /block \(one of: hook, setup, escalation, twist, payoff, cta, other\)/);
    assert.deepEqual(a.structure.map(b => b.block), ['hook', 'other']);
    assert.deepEqual(a.anatomy.labels.hook_type, { value: 'specificity', confidence: 0.8 });
    assert.equal(a.anatomy.version, anatomy.VERSION);
  } finally { globalThis.fetch = realFetch; config.config.claude.apiKey = was.key; config.modes.claude = was.mode; }
});

test('patterns: medians with sample sizes, every exclusion counted', () => {
  const lab = (hook, c = 0.9) => ({ version: anatomy.VERSION, labels: { hook_type: { value: hook, confidence: c } } });
  const list = [
    { id: 1, platform: 'tiktok', anatomy: lab('identity'), outlier: 2, shareRate: 0.01, views: 1000, likes: 100, age: 40 },
    { id: 2, platform: 'tiktok', anatomy: lab('identity'), outlier: 6, shareRate: 0.03, views: 3000, likes: null, age: 40 },
    { id: 3, platform: 'instagram', anatomy: lab('identity'), outlier: null, shareRate: null, views: null, likes: 500, age: null },
    { id: 4, platform: 'tiktok', anatomy: lab('curiosity'), outlier: 1, shareRate: 0.002, views: 10, likes: 1, age: 40 },
    { id: 5, platform: 'tiktok', anatomy: lab('curiosity'), outlier: 9, age: 2 },                // still gaining views
    { id: 6, platform: 'tiktok', anatomy: lab('proof'), duplicate: true, outlier: 50, age: 40 }, // same video as another save
    { id: 7, platform: 'tiktok', anatomy: null, outlier: 3, age: 40 },                         // older schema
    { id: 8, platform: 'tiktok', anatomy: lab('mechanism', 0.4), outlier: 3, age: 40 },        // unsure
    { id: 9, platform: 'tiktok', anatomy: lab('unclear', 0), age: 40 },
  ];
  const g = patterns.group(list, 'hook_type', { minAgeDays: 7, minConfidence: anatomy.REVIEW_BELOW });
  assert.deepEqual(g.excluded, { platform: 0, source: 0, duplicate: 1, unlabeled: 1, older: 0, young: 1, unsure: 2 });
  assert.deepEqual(g.groups.map(x => [x.value, x.n]), [['identity', 3], ['curiosity', 1]]);
  const id = g.groups[0];
  assert.deepEqual(id.outlier, { median: 4, n: 2 }, 'unknown values are left out, not counted as zero');
  assert.deepEqual(id.likes, { median: 300, n: 2 });
  assert.deepEqual(id.items.map(i => i.id), [2, 1, 3], 'examples sorted by outlier, unknown last');
  assert.equal(g.ageUnknown, 1);
  assert.deepEqual(patterns.group(list, 'hook_type', { platform: 'instagram' }).groups.map(x => x.value), ['identity']);
  assert.equal(patterns.median([5, 1, 3, 2]), 2.5);
  assert.equal(patterns.ageDays({ upload_date: '20260901' }, Date.UTC(2026, 8, 11)), 10);
  assert.equal(patterns.ageDays({}), null);
});

test('pages: labels on a save, the Patterns table, and relabelling old analyses', async () => {
  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
  const post = u => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie } });
  const tok = one('SELECT api_token FROM users WHERE name = ?', 'Alina').api_token;
  for (const n of [11, 12, 13]) {
    const r = await fetch(`${base}/api/radar?wait=1`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` },
      body: JSON.stringify({ url: `https://www.tiktok.com/@c/video/${n}`, territory: 'Group chat chaos', why: 'w <b>x</b>' }) });
    assert.equal(r.status, 200);
  }
  const ids = all('SELECT id, analysis FROM radar_items ORDER BY id').map(r => r.id);
  assert.ok(ids.every(id => JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', id).analysis).anatomy.version === anatomy.VERSION));
  const detail = await get(`/radar/${ids[0]}`);
  assert.match(detail, /href="\/radar\/patterns\?d=hook_type"/);
  assert.match(await get('/radar'), /href="\/radar\/patterns"/);

  const page = await get('/radar/patterns?d=hook_type&age=0&r=table');
  assert.match(page, /<b>3<\/b> saves/);
  assert.match(page, /<table class="tbl">/);
  assert.match(page, /n=0/, 'no video pack: unknown numbers, shown as unknown');

  // an analysis from before the schema: counted as not labeled, then relabelled from its pack
  const old = JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', ids[0]).analysis);
  delete old.anatomy;
  run('UPDATE radar_items SET analysis = ? WHERE id = ?', JSON.stringify(old), ids[0]);
  const before = await get('/radar/patterns?age=0');
  assert.match(before, /1 analyzed save has no labels from the current schema yet/);
  assert.match(before, /1 not labeled yet/);
  assert.match((await post('/radar/patterns/relabel')).headers.get('location'), /Labelling%201%20save/);
  const t0 = Date.now();
  while (!JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', ids[0]).analysis).anatomy && Date.now() - t0 < 5000) await new Promise(r => setTimeout(r, 25));
  assert.equal(one('SELECT analysis_status s FROM radar_items WHERE id = ?', ids[0]).s, 'done');
  assert.doesNotMatch(await get('/radar/patterns?age=0'), /no labels from the current schema/);
});
