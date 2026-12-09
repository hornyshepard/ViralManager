// The measuring loop (3 Nov 2026): tracked links (lib/links.js, routes/links.js), what came back this week
// (lib/measure.js) and the Signal dashboard's numbers going into the engine (POST /signal/numbers.json).
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-links-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const links = await import('../lib/links.js');
const measure = await import('../lib/measure.js');
const { liveData } = await import('../lib/r16-data.js');
const { createApp } = await import('../server.js');
const { one, all, run, today } = await import('../lib/db.js');

let server, base, cookie, fmpt2, fred;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => {
  for (const t of ['link_clicks', 'tracked_links', 'ct_downloads', 'daily_downloads', 'account_days', 'manual_posts', 'posts', 'metric_snapshots', 'social_accounts']) run(`DELETE FROM ${t}`);
  fmpt2 = Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle, ct, daily_target, position) VALUES (1, 'FMPT2', 'tiktok', 'feedmeplzthanks2', 'fmpt2', 2, 1)`).lastInsertRowid);
  fred = Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle, daily_target, position) VALUES (1, 'Fred Mey (PS2)', 'tiktok', 'plsfeedmefirst', 1, 2)`).lastInsertRowid);
});

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_36.1.0';
const go = (code, ua = IPHONE, ip = '10.0.0.1') => fetch(`${base}/go/${code}`, { redirect: 'manual', headers: { 'user-agent': ua, 'x-forwarded-for': ip } });
const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const clicks = () => one('SELECT COUNT(*) AS n FROM link_clicks').n;

test('the new tables belong to a brand: brand_id, its index and its trigger, made when the engine starts', () => {
  for (const t of ['tracked_links', 'link_clicks', 'ct_downloads']) {
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?`, `${t}_brand`), `index on ${t}`);
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`, `${t}_brand_required`), `trigger on ${t}`);
  }
});

test('a code is the whole ct: lower case, digits and _, at most 30 characters, and only once', () => {
  assert.throws(() => links.add({ code: 'TT FMPT2' }), /lower-case/);
  assert.throws(() => links.add({ code: 'tt_' + 'x'.repeat(28) }), /at most 30/);
  const l = links.add({ code: 'TT_fmpt2_p3v1', kind: 'ad', account_id: fmpt2 });
  assert.equal(l.code, 'tt_fmpt2_p3v1');
  assert.throws(() => links.add({ code: 'tt_fmpt2_p3v1' }), /already a link/);
  assert.throws(() => links.add({ code: 'tt_x', target: 'http://example.com' }), /https/);
});

test('the bio links: one per TikTok account, from its ct or else its handle, and not twice', () => {
  const made = links.makeBioLinks(2).map(l => l.code);
  assert.deepEqual(made, ['tt_fmpt2_bio', 'tt_plsfeedmefirst_bio']);
  assert.deepEqual(links.makeBioLinks(2), []);
});

test('a tap is counted and sent on to FeedMe\'s link with the code as ct; bots, repeats and unknown codes are not', async () => {
  links.add({ code: 'tt_fmpt2_bio', kind: 'bio', account_id: fmpt2 });
  const r = await go('tt_fmpt2_bio');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://feedmeplzthanks.com/link?pt=128879087&ct=tt_fmpt2_bio');
  assert.equal(clicks(), 1);
  assert.equal(one('SELECT device FROM link_clicks').device, 'ios');

  assert.equal((await go('tt_fmpt2_bio', 'facebookexternalhit/1.1')).status, 302, 'a link preview is still sent on');
  assert.equal((await go('tt_fmpt2_bio', 'Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)')).status, 302);
  assert.equal(clicks(), 1, 'but not counted');

  for (let i = 0; i < 6; i++) await go('tt_fmpt2_bio', IPHONE, '10.0.0.9');
  assert.equal(clicks(), 1 + 5, 'one address counts at most 5 taps an hour on a link');

  assert.equal((await go('tt_nobody')).status, 404);
  links.archive(one('SELECT id FROM tracked_links').id);
  assert.equal((await go('tt_fmpt2_bio')).status, 404, 'an archived link stops sending people on');
});

test('the Links page lists the address to paste and the taps; it needs a login', async () => {
  links.add({ code: 'tt_fmpt2_bio', kind: 'bio', account_id: fmpt2 });
  await go('tt_fmpt2_bio');
  const page = await (await fetch(`${base}/links`, { headers: { cookie } })).text();
  assert.match(page, /\/go\/tt_fmpt2_bio/);
  assert.match(page, /Make the bio links \(1\)/, 'Fred has no bio link yet');
  const anon = await fetch(`${base}/links`, { redirect: 'manual' });
  assert.notEqual(anon.status, 200);

  const r = await post('/links', { code: 'tt_fred_p1v1', kind: 'ad', account_id: String(fred), label: 'P1 V1' });
  assert.match(msg(r), /Made tt_fred_p1v1/);
  assert.match(msg(await post('/links', { code: 'bad code' })), /lower-case/);
});

test('App Store Connect\'s Campaigns CSV: the header is found, First-Time Downloads wins, totals are skipped', () => {
  const csv = [
    'App Analytics: Campaigns', 'Oct 27, 2026 - Nov 2, 2026', '',
    'Campaign,Impressions,Product Page Views,Total Downloads,First-Time Downloads',
    'tt_fmpt2_bio,"1,204",310,45,42',
    'tt_fred_bio,88,12,0,0',
    'Total,"1,292",322,45,42',
  ].join('\n');
  const rows = links.parseCampaigns(csv);
  assert.deepEqual(rows.map(r => [r.code, r.downloads]), [['tt_fmpt2_bio', '42'], ['tt_fred_bio', '0']]);
  assert.equal(rows[0].impressions, '1,204');
  assert.throws(() => links.parseCampaigns('a,b\n1,2'), /No header/);
});

test('downloads per link: a period saved from the pasted CSV, again replaces it; the page shows them', async () => {
  const now = new Date();
  const from = '2026-10-27', until = '2026-11-02';
  const csv = 'Campaign\tImpressions\tProduct Page Views\tFirst-Time Downloads\ntt_fmpt2_bio\t1204\t310\t42';
  let r = await post('/links/downloads', { from, until, csv });
  assert.match(msg(r), /Saved 1 link/);
  r = await post('/links/downloads', { from, until, csv: csv.replace('\t42', '\t44') });
  assert.match(msg(r), /1 replaced/);
  assert.equal(one('SELECT downloads FROM ct_downloads WHERE code = ?', 'tt_fmpt2_bio').downloads, 44);
  assert.equal(links.latestDownloads('tt_fmpt2_bio').source, 'csv');
  assert.throws(() => links.saveDownloads({ from: until, until: from, rows: [{ code: 'x', downloads: 1 }] }, null, { now }), /comes before/);
  assert.throws(() => links.saveDownloads({ from, until, rows: [{ code: 'tt_x', impressions: 4 }] }, null, { now }), /type its downloads/);
});

test('the Signal dashboard saves each account\'s numbers into the engine, keeping the rest; the goal\'s number is typed on its own page', async () => {
  const day = today();
  run('INSERT INTO account_days (brand_id, account_id, day, followers, link_clicks, vouchers) VALUES (1, ?, ?, ?, ?, ?)', fmpt2, day, 5, 9, null);
  run('INSERT INTO daily_downloads (brand_id, day, store_visits, downloads) VALUES (1, ?, ?, ?)', day, 400, 10);
  const send = body => fetch(`${base}/signal/numbers.json`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  // the day's downloads go on Downloads only (M11, 9 Dec 2026): sent here, refused, and nothing of the request is saved
  const refused = await send({ day, downloads: '52', accounts: { [fmpt2]: { followers: '7' } } });
  assert.equal(refused.status, 400);
  const no = await refused.json();
  assert.match(no.error, /typed on its own page now: Downloads, at \/downloads/);
  assert.equal(no.href, '/downloads#type');
  assert.equal(one('SELECT followers FROM account_days WHERE account_id = ? AND day = ?', fmpt2, day).followers, 5);
  // the dashboard's own form sends an empty downloads field: that is not a number typed
  const r = await send({ day, downloads: '', accounts: { [fmpt2]: { followers: '7' }, [fred]: { vouchers: '1' } } });
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.deepEqual(j.saved, { accounts: 2 });
  assert.deepEqual({ ...one('SELECT store_visits, downloads FROM daily_downloads WHERE day = ?', day) }, { store_visits: 400, downloads: 10 }, 'FeedMe\'s row as it was');
  assert.deepEqual({ ...one('SELECT followers, link_clicks, vouchers FROM account_days WHERE account_id = ? AND day = ?', fmpt2, day) }, { followers: 7, link_clicks: 9, vouchers: null });
  assert.equal(one('SELECT vouchers FROM account_days WHERE account_id = ?', fred).vouchers, 1);
  const d = liveData({});
  assert.equal(d.tonight.downloads, 10);
  assert.deepEqual([d.goalPage.on, d.goalPage.mode, d.goalPage.title], [true, 'days', 'Downloads'], 'FeedMe keeps Downloads');
});

test('a brand without tracked links or downloads: no Links or Downloads tab, and /links, /go and /downloads answer 404', async () => {
  const { withTestBrand, TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
  const { saveKitGroup } = await import('../lib/brand-kit-store.js');
  const { B } = await import('../lib/brand-context.js');
  const T = await withTestBrand(() => B());
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'admin', 'tok-tess-links', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, 'owner', 'm-tess-links');
  const tess = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  const get = u => fetch(`${base}/b/testbrand${u}`, { redirect: 'manual', headers: { cookie: tess } });
  const tabsOf = async () => /<nav class="veil-rows" aria-label="Signal tabs">([\s\S]*?)<\/nav>/.exec(await (await get('/signal')).text())?.[1] || '';
  run(`INSERT INTO tracked_links (brand_id, code, kind) VALUES (?, 'tb_abc', 'bio')`, T);

  assert.match(await tabsOf(), /href="\/links"[^>]*><span class="veil-n">Links</, 'on: the Links tab');
  // the goal's page carries the goal's own name for a brand whose goal is not downloads (A2, 9 Dec 2026)
  assert.match(await tabsOf(), /href="\/downloads"[^>]*><span class="veil-n">Gutscheine eingelöst</);
  assert.equal((await go('tb_abc')).headers.get('location'), 'https://garden.example/l?c=tb_abc');

  await withTestBrand(() => saveKitGroup(T, 'capabilities', { ...TESTBRAND_KIT.capabilities, tracked_links: false, downloads: false }));
  try {
    const tabs = await tabsOf();
    assert.ok(tabs.includes('Posted'), 'the tabs were read');
    assert.doesNotMatch(tabs, />Links</);
    assert.doesNotMatch(tabs, />Downloads<|>Gutscheine eingelöst</);
    assert.equal((await get('/links')).status, 404);
    assert.equal((await get('/downloads')).status, 404);
    assert.equal((await go('tb_abc')).status, 404);
  } finally {
    await withTestBrand(() => saveKitGroup(T, 'capabilities', TESTBRAND_KIT.capabilities));
    run(`DELETE FROM tracked_links WHERE code = 'tb_abc'`);
  }
});
