// Brands: accounts from the Radar, the label mix, profiles and comparisons, account studies, and anatomy v2.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brands-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const anatomy = await import('../lib/anatomy.js');
const patterns = await import('../lib/patterns.js');
const brands = await import('../lib/brands.js');
const config = await import('../lib/config.js');
const claude = await import('../lib/claude.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => { const r = await fetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const post = (u, form = {}) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
const until = async fn => { const t0 = Date.now(); while (!fn() && Date.now() - t0 < 5000) await new Promise(r => setTimeout(r, 25)); return fn(); };

const lab = (o, version = anatomy.VERSION) => JSON.stringify({ format_name: 'f', anatomy: { version, labels: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v, confidence: 0.9 }])) } });
function save({ handle, platform = 'tiktok', signal = 'save', labels = {}, version, outlier = null }) {
  const url = platform === 'tiktok' ? `https://www.tiktok.com/@${handle}` : `https://www.instagram.com/${handle}/`;
  const pack = outlier == null ? null : JSON.stringify({ duration: 9, creator: { outlier, median_views: 1000, sample: 30 }, stats: { views: outlier * 1000, upload_date: '20250101' }, sheets: { stamps: [], timeline: [] } });
  return Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, author_url, analysis, analysis_status, pack) VALUES (1, ?, ?, ?, ?, ?, ?, 'done', ?)`,
    `${url}/video/${Math.random().toString().slice(2, 12)}`, platform, signal, handle, url, lab(labels, version), pack).lastInsertRowid);
}

test('anatomy v2 adds offer, proof and objection; a v1 label still counts for its own dimensions', () => {
  for (const k of anatomy.ADDED_V2) assert.ok(anatomy.DIMENSIONS[k].values.none, k);
  assert.ok(anatomy.DIMENSIONS.objection.values.choice, 'indecision, FeedMe\'s own problem, is an objection');
  const list = [
    { id: 1, platform: 'tiktok', source: 'save', anatomy: { version: 'radar-anatomy-v1', labels: { hook_type: { value: 'identity', confidence: 0.9 } } }, older: true, age: 40 },
    { id: 2, platform: 'tiktok', source: 'study', anatomy: { version: anatomy.VERSION, labels: { hook_type: { value: 'identity', confidence: 0.9 }, offer: { value: 'discount', confidence: 0.8 } } }, age: 40 },
  ];
  assert.equal(patterns.group(list, 'hook_type').groups[0].n, 2);
  const offer = patterns.group(list, 'offer');
  assert.equal(offer.excluded.older, 1, 'the v1 save lacks the new dimension');
  assert.deepEqual(offer.groups.map(g => g.value), ['discount']);
  assert.equal(patterns.group(list, 'hook_type', { source: 'save' }).groups[0].n, 1);
  assert.deepEqual(patterns.older(list), [1]);
  assert.equal(anatomy.current({ version: 'radar-anatomy-v0' }), false);
});

test('accounts: keys from the profile link, the label mix, studies counted apart', () => {
  assert.equal(brands.accountKey({ platform: 'tiktok', author_url: 'https://www.tiktok.com/@BarstoolSports' }), 'tiktok:barstoolsports');
  assert.equal(brands.accountKey({ platform: 'instagram', author_url: 'https://www.instagram.com/macymarkets/' }), 'instagram:macymarkets');
  assert.equal(brands.accountKey({ platform: 'tiktok', author_name: '@jortt_nl' }), 'tiktok:jortt_nl');
  assert.equal(brands.accountKey({ platform: 'tiktok', author_name: 'NS' }), null);
  assert.deepEqual(brands.parseListing('7301234567890123456\nnot an id\n7301234567890123456\n7309999999999999999\n'), ['7301234567890123456', '7309999999999999999']);
  save({ handle: 'nsrail', labels: { hook_type: 'identity', humor: 'irony' }, outlier: 4 });
  save({ handle: 'nsrail', signal: 'study', labels: { hook_type: 'identity', humor: 'unclear' }, outlier: 2 });
  save({ handle: 'nsrail', signal: 'study', labels: { hook_type: 'curiosity' }, version: 'radar-anatomy-v1' });
  const a = brands.account('tiktok:nsrail');
  assert.deepEqual([a.n, a.saves, a.studied, a.analyzed], [3, 1, 2, 3]);
  assert.deepEqual(a.outlier, { median: 3, n: 2 });
  const mix = brands.labelMix(a.rows);
  assert.deepEqual(mix.hook_type, [['identity', 2], ['curiosity', 1]]);
  assert.deepEqual(mix.humor, [['irony', 1]], 'unclear is left out');
});

test('a profile cites only the account\'s own videos; a comparison only the accounts given', async () => {
  const realFetch = globalThis.fetch;
  let prompt = '';
  const answers = [];
  globalThis.fetch = async (url, opts) => {
    if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
    prompt = JSON.parse(opts.body).messages[0].content;
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answers.shift()) }], stop_reason: 'end_turn' }), { status: 200 });
  };
  const was = { key: config.config.claude.apiKey, mode: config.modes.claude };
  config.config.claude.apiKey = 'sk-test'; config.modes.claude = 'real';
  try {
    const a = brands.account('tiktok:nsrail');
    answers.push({ summary: 's', how_they_win: [{ claim: 'Irony about delays', ids: [`#${a.ids[0]}`, 999999, String(a.ids[0])], evidence: '4× median' }], playbook: [{ structure: 'Deadpan apology', how_it_goes: 'b', feedme_version: 'f', ids: [a.ids[1]] }], signature: 'sig', never_do: 'nd' });
    brands.startProfile('tiktok:nsrail');
    await until(() => one(`SELECT status FROM brand_profiles WHERE key = 'tiktok:nsrail'`).status === 'done');
    const p = JSON.parse(one(`SELECT profile FROM brand_profiles WHERE key = 'tiktok:nsrail'`).profile);
    assert.deepEqual(p.how_they_win[0].ids, [a.ids[0]], 'an id outside the account is dropped');
    assert.equal(p.confidence, 'thin');
    assert.match(prompt, /nsrail/);
    assert.match(prompt, /hook_type: identity 2, curiosity 1/);
    assert.match(prompt, /4x creator median/, 'the profile may use the numbers (the labels were given without them)');

    save({ handle: 'fristinederland', labels: { hook_type: 'proof', offer: 'giveaway' }, outlier: 9 });
    run(`INSERT INTO brand_profiles (brand_id, key, status, profile) VALUES (1, 'tiktok:fristinederland', 'done', ?)`, JSON.stringify({ summary: 'f', how_they_win: [], playbook: [] }));
    assert.throws(() => brands.startComparison(['tiktok:nsrail']), /2 to 4/);
    answers.push({ shared: [{ pattern: 'deadpan', accounts: ['tiktok:nsrail', 'tiktok:elsewhere'] }], divergences: [], unique: [{ account: 'tiktok:fristinederland', move: 'giveaways' }], take: [{ move: 'apologise deadpan', from: ['tiktok:nsrail'], why_for_feedme: 'w' }] });
    const id = brands.startComparison(['tiktok:nsrail', 'tiktok:fristinederland']);
    await until(() => one('SELECT status FROM brand_comparisons WHERE id = ?', id).status === 'done');
    const r = JSON.parse(one('SELECT result FROM brand_comparisons WHERE id = ?', id).result);
    assert.deepEqual(r.shared[0].accounts, ['tiktok:nsrail'], 'an account not in the comparison is dropped');
    assert.equal(r.unique[0].move, 'giveaways');
    const page = await get(`/radar/brands/compare/${id}`);
    assert.match(page.text, /What FeedMe takes/);
    assert.match(page.text, /apologise deadpan/);
  } finally { globalThis.fetch = realFetch; config.config.claude.apiKey = was.key; config.modes.claude = was.mode; }
});

test('pages: brands list, an account, studies kept out of the Radar list, study refused without tools', async () => {
  const list = await get('/radar/brands');
  assert.match(list.text, /Study a TikTok account/);
  assert.match(list.text, /href="\/radar\/brands\/tiktok\/nsrail"/);
  assert.match(list.text, /1 saved · 2 studied/);
  const acct = await get('/radar/brands/tiktok/nsrail');
  assert.equal(acct.status, 200);
  assert.match(acct.text, /How they win/);
  assert.match(acct.text, /Irony about delays/);
  assert.match(acct.text, /Thin evidence/);
  assert.match(acct.text, /Label mix/);
  assert.equal((await get('/radar/brands/tiktok/nobody')).status, 404);
  const radarPage = (await get('/radar')).text;
  assert.match(radarPage, /href="\/radar\/brands"/);
  assert.equal((radarPage.match(/Account study/g) || []).length, 0, 'studied videos stay out of the Radar list');
  const studied = await post('/radar/brands/study', { account: '@nsrail', count: '6' });
  assert.match(decodeURIComponent(studied.headers.get('location')), /Video tools are not installed/);
  assert.match(decodeURIComponent((await post('/radar/brands/study', { account: 'https://www.instagram.com/x/' })).headers.get('location')), /TikTok only|Enter a TikTok/);
  const patternsPage = (await get('/radar/patterns?d=offer&age=0')).text;
  assert.match(patternsPage, /labeled before this dimension existed/);
  assert.match(patternsPage, /Add them/);
});

test('a profile and a comparison saved before the rename (feedme_version, why_for_feedme) still show; new ones use the new names', async () => {
  const p = JSON.parse(one(`SELECT profile FROM brand_profiles WHERE key = 'tiktok:nsrail'`).profile);
  assert.equal(p.playbook[0].brand_version, 'f', 'an answer with the old field is saved under the new one');
  assert.equal(p.playbook[0].feedme_version, undefined);
  run(`UPDATE brand_profiles SET profile = ? WHERE key = 'tiktok:nsrail'`, JSON.stringify({ ...p, playbook: [{ structure: 'Old one', how_it_goes: 'b', feedme_version: 'the old version text', ids: [] }] }));
  assert.match((await get('/radar/brands/tiktok/nsrail')).text, /FeedMe version:<\/span> the old version text/);
  const id = Number(run(`INSERT INTO brand_comparisons (brand_id, keys, status, result) VALUES (1, ?, 'done', ?)`, JSON.stringify(['tiktok:nsrail', 'tiktok:fristinederland']),
    JSON.stringify({ shared: [], divergences: [], unique: [], take: [{ move: 'an old move', from: ['tiktok:nsrail'], why_for_feedme: 'the old why' }] })).lastInsertRowid);
  assert.match((await get(`/radar/brands/compare/${id}`)).text, /an old move<\/b>[\s\S]*?<br>the old why<\/li>/);
});
