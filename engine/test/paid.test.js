// Paid ads as an option (lib/paid.js, routes/paid.js): off by default and, off, nothing changes anywhere; on with no
// numbers, the page says what to import; an export comes in once (the same file twice adds nothing) or not at all when
// a row is wrong; the page shows each ad's numbers, stage and proposal; a yes or a no is recorded and changes nothing
// else. The sample is test/fixtures/paid-sample.csv: invented numbers, never real spend. Nothing is sent, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-paid-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const paid = await import('../lib/paid.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

const SAMPLE = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'paid-sample.csv'), 'utf8');
let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
const post = async (u, body) => {
  const r = await fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  return decodeURIComponent(r.headers.get('location') || '');
};
const upload = async (name, text, platform = '') => {
  const fd = new FormData();
  fd.append('platform', platform);
  fd.append('file', new Blob([text], { type: 'text/csv' }), name);
  const r = await fetch(`${base}/paid/import`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: fd });
  return decodeURIComponent(r.headers.get('location') || '');
};
const rows = () => one('SELECT COUNT(*) AS n FROM paid_ad_days').n;
// the pages of every space in Veil's map (lib/html.js veilMap)
const tabsOf = h => /<div class="veil" id="veil"[\s\S]*?<p class="veil-hint">/.exec(h)?.[0] || '';

test('off by default: the Ideas tabs, the ⌘K list and the places stay as they were; only the account menu leads here', async () => {
  assert.equal(paid.isOn(), false);
  for (const u of ['/library', '/productions']) assert.doesNotMatch(tabsOf(await get(u)), /Paid ads/, u);
  const home = await get('/');
  assert.doesNotMatch(home, /Ideas · Paid ads/);
  assert.match(home, /class="r16-me-pop"[^>]*>[\s\S]*<a class="me-row" href="\/paid" data-pic="paid"[^>]*><span class="me-n">Paid ads<\/span>/);
  const h = await get('/paid');
  assert.match(h, /Paid measurement is off/);
  assert.match(h, /<button class="primary">Turn on<\/button>/);
  assert.match(h, /never launches, pauses or spends/);
  assert.doesNotMatch(h, /data-frame-space="studio"/, 'off, /paid is not a page of Studio');
  // Off, nothing can be written.
  assert.match(await upload('paid-sample.csv', SAMPLE), /err=Paid measurement is off/);
  assert.match(await post('/paid/choice', { ad: 'tiktok:sample-tt-05', queue: 'scale', verdict: 'accepted' }), /err=Paid measurement is off/);
  assert.match(await post('/paid/defaults', { tiktok_cpc: '0.5' }), /err=Paid measurement is off/);
  assert.equal(rows(), 0);
});

test('on with no numbers: the tab appears, and the page says what to import', async () => {
  assert.match(await post('/paid/setting', { on: '1' }), /ok=Paid measurement is on\. Next: import/);
  assert.equal(paid.isOn(), true);
  assert.equal(paid.setting().by, 1);
  // Paid ads is a tab of Signal (rebrand stage 3): did it work, paid
  for (const u of ['/to-post/posted', '/downloads', '/paid']) assert.match(tabsOf(await get(u)), /href="\/paid"[^>]*><span class="veil-n">Paid ads</, u);
  assert.match(await get('/'), /Signal · Paid ads/);
  const h = await get('/paid');
  assert.match(h, /data-frame-space="signal"/, 'on, /paid is a page of Signal');
  assert.match(h, /No paid numbers yet/);
  assert.match(h, /ad id, the day, impressions, clicks and spend/);
  assert.match(h, /<details class="card" id="import" open>/);
  assert.match(h, /<button class="primary">Import<\/button>/);
});

test('an export comes in once: the sample file adds 171 days of 13 ads, the same file again adds nothing', async () => {
  const first = await upload('paid-sample.csv', SAMPLE);
  assert.match(first, /ok=Imported 13 ads: 171 new days, 0 days changed\. Not mapped yet: MESSAGES/);
  assert.equal(rows(), 171);
  assert.match(await upload('paid-sample.csv', SAMPLE), /ok=Nothing new: every day of this file is already here/);
  assert.equal(rows(), 171);
  const r = one(`SELECT * FROM paid_ad_days WHERE ad_id = 'sample-tt-05' AND day = '2026-10-12'`);
  assert.deepEqual([r.platform, r.objective, r.platform_objective, r.currency, r.source, r.imported_by], ['tiktok', 'app', 'APP_PROMOTION', 'EUR', 'import', 1]);
  // A newer export of one day replaces that day only.
  const changed = SAMPLE.split('\n').filter(l => l.startsWith('platform') || l.includes('sample-tt-05,') && l.includes('2026-10-12')).join('\n').replace(/,EUR,(\d+),/, ',EUR,99,');
  assert.match(await upload('again.csv', changed), /ok=Imported 1 ad: 0 new days, 1 day changed/);
  assert.equal(one(`SELECT conversions FROM paid_ad_days WHERE ad_id = 'sample-tt-05' AND day = '2026-10-12'`).conversions, 99);
  assert.equal(rows(), 171);
});

test('a wrong row stops the whole file, with the line and what to fix', async () => {
  const bad = ['platform,ad_id,day,impressions,clicks,spend', 'tiktok,x1,2026-10-14,1000,10,5', 'tiktok,x2,14/10/2026,1000,10,5',
    'tiktok,x3,2026-10-14,100,500,5', 'tiktok,1.78E+18,2026-10-14,1000,10,5', 'myspace,x4,2026-10-14,1000,10,5', 'tiktok,x1,2026-10-14,1000,11,5'].join('\n');
  const to = await upload('bad.csv', bad);
  assert.match(to, /err=Nothing imported\./);
  assert.match(to, /bad\.csv, line 3: "14\/10\/2026" is not a day/);
  assert.match(to, /line 4: 500 clicks on 100 impressions/);
  assert.match(to, /line 5: the ad id 1\.78E\+18 was rounded by a spreadsheet/);
  assert.match(to, /And \d+ more/);
  assert.equal(one(`SELECT COUNT(*) AS n FROM paid_ad_days WHERE ad_id LIKE 'x%'`).n, 0);
  assert.match(await upload('none.csv', 'ad_id,day\nx,2026-10-01'), /err=Nothing imported\. none\.csv has no impressions, clicks, spend columns/);
  assert.match(await upload('noplatform.csv', 'ad_id,day,impressions,clicks,spend\nx,2026-10-01,10,1,1'), /err=Nothing imported\. noplatform\.csv has no platform column: choose TikTok or Meta/);
});

test('Ads Manager headers, a platform chosen for the file, JSON, and how numbers are written', async () => {
  const meta = ['Reporting starts,Campaign name,Ad name,Ad ID,Objective,Impressions,Link clicks,Amount spent (EUR),Results',
    '2026-10-03,Hdr test,"Head, er",h-1,Outcome app promotion,"1,200",14,"€6.30",-'].join('\n');
  const p = await paid.plan([{ name: 'meta.csv', text: meta }], { platform: 'meta' });
  assert.deepEqual(p.problems, []);
  const r = p.rows[0];
  assert.deepEqual([r.platform, r.campaign, r.ad_name, r.ad_id, r.platform_objective, r.objective, r.impressions, r.clicks, r.spend, r.currency, r.conversions],
    ['meta', 'Hdr test', 'Head, er', 'h-1', 'Outcome app promotion', 'app', 1200, 14, 6.3, 'EUR', null]);
  const j = await paid.plan([{ name: 'pull.json', text: JSON.stringify({ rows: [{ platform: 'tiktok', ad_id: 'j-1', day: '2026-10-03 00:00:00', impressions: 900, clicks: 9, spend: '4.5', objective: 'TRAFFIC' }] }) }]);
  assert.deepEqual([j.problems, j.rows[0].day, j.rows[0].objective, j.rows[0].spend], [[], '2026-10-03', 'traffic', 4.5]);
  assert.match((await paid.plan([{ name: 'x.json', text: '{"a":1}' }])).problems[0], /a JSON file is a list of rows/);
  assert.deepEqual(['1,234.56', '12,40', '€12.40', 'EUR 3', '-', '', 'N/A', '1.2K', '7'].map(paid.numberOf), [1234.56, 12.4, 12.4, 3, null, null, null, 1200, 7]);
});

test('an ad whose objective changed is marked; a Spark Ad on a Vetto post takes its save\'s format as its pattern', () => {
  const radar = Number(run(`INSERT INTO radar_items (brand_id, url, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@x/video/1', ?, 'done')`, JSON.stringify({ format_name: 'Late-night POV' })).lastInsertRowid);
  run(`INSERT INTO productions (brand_id, kind, title, status, radar_item_id, tiktok_video_id) VALUES (1, 'upload', 'A piece', 'done', ?, '7400000000000000001')`, radar);
  paid.save([
    { platform: 'tiktok', ad_id: 'spark-1', day: '2026-10-01', objective: 'traffic', platform_objective: 'TRAFFIC', impressions: 100, clicks: 1, spend: 1, post_id: '7400000000000000001' },
    { platform: 'tiktok', ad_id: 'spark-1', day: '2026-10-02', objective: 'app', platform_objective: 'APP_PROMOTION', impressions: 100, clicks: 1, spend: 1, post_id: '7400000000000000001' },
  ], { source: 'test' });
  const a = paid.ads().find(x => x.ad_id === 'spark-1');
  assert.equal(a.objectiveChanged, true);
  assert.equal(a.objective, 'app');
  assert.equal(a.pattern, 'Late-night POV');
  assert.equal(a.piece.title, 'A piece');
  run(`DELETE FROM paid_ad_days WHERE ad_id = 'spark-1'`);
});

test('the page: the reads, each account\'s budget check, each ad\'s numbers, stage and proposal, in careful words', async () => {
  const h = await get('/paid');
  assert.match(h, /All paid ads/);
  assert.match(h, /13 ads · €[\d,.]+ · 1-20 Oct/);
  assert.match(h, /proposals wait for a yes or a no/);
  assert.match(h, /Signal unclear<\/span> Too early to say which part to work on\.[\s\S]*The ads have run for 20 days; a read needs 30/);
  assert.match(h, /Unavailable: it needs the variety score \(CDS\), which Vetto does not have yet/);
  assert.match(h, /MESSAGES/);
  assert.match(h, /FeedMe <span class="muted">· TikTok<\/span>/);
  assert.match(h, /of the budget \(€[\d,.]+\) is on one pattern, “POV craving”/);
  assert.match(h, /Fred May <span class="muted">· TikTok<\/span>[\s\S]*Budget on one pattern:<\/b> not enough data yet \(fewer than 3 ads with spend\)/);
  for (const label of ['CAS', 'CDV', 'CSR', 'CCE', 'CFC']) assert.match(h, new RegExp(`<dt>${label}</dt>`));
  const ad = id => h.slice(h.indexOf(`id="ad-tiktok-${id}"`), h.indexOf('</li>', h.indexOf(`id="ad-tiktok-${id}"`)));
  assert.match(ad('sample-tt-05'), /Proposed: Scale<\/span><\/p>\s*<p>Better than the benchmark on cost per conversion/);
  assert.match(ad('sample-tt-05'), /<span class="pill ok">Peak<\/span>/);
  assert.match(ad('sample-tt-05'), /Account benchmark/);
  assert.match(ad('sample-tt-06'), /Proposed: Optimization/);
  assert.match(ad('sample-tt-07'), /Proposed: Refresh/);
  assert.match(ad('sample-tt-07'), /<span class="pill bad">Tired<\/span>/);
  assert.match(ad('sample-tt-01'), /Default benchmark/);
  assert.match(ad('sample-tt-01'), /Not enough data yet for CDV, CSR, CCE and CFC: no benchmark cost per click yet/);
  assert.match(ad('sample-tt-08'), /Keep watching: its click rate is at [\d.]+ of the benchmark, below the exposure/);
  assert.match(h, /Vetto changes nothing in Ads Manager: a person does it there/);
  assert.match(h, /not randomly assigned, so read them as signals to test, not as proof/);
  assert.match(h, /Raneq Barber \(creative-diversity-audit, MIT\)/);
  const text = h.replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /\b(proven|caused|causal|natural experiment|control group|treatment effect)\b/i);
  assert.doesNotMatch(h, / style="(?!--)/, 'no hand-written style');
});

test('a yes or a no is recorded with who and when, and changes nothing else', async () => {
  const before = ['productions', 'ad_suggestions', 'metric_snapshots', 'paid_ad_days'].map(t => one(`SELECT COUNT(*) AS n FROM ${t}`).n);
  assert.match(await post('/paid/choice', { ad: 'tiktok:sample-tt-05', queue: 'scale', verdict: 'accepted' }), /ok=Accepted: Scale\. Nothing changes in Ads Manager by itself\.#ad-tiktok-sample-tt-05/);
  assert.match(await post('/paid/choice', { ad: 'tiktok:sample-tt-07', queue: 'refresh', verdict: 'rejected', note: 'the team wants one more week' }), /ok=Rejected: Refresh/);
  assert.match(await post('/paid/choice', { ad: 'tiktok:sample-tt-07', queue: 'launch', verdict: 'accepted' }), /err=That queue does not exist/);
  assert.match(await post('/paid/choice', { ad: 'tiktok:nope', queue: 'scale', verdict: 'accepted' }), /err=That ad is not in the paid numbers/);
  assert.deepEqual(['productions', 'ad_suggestions', 'metric_snapshots', 'paid_ad_days'].map(t => one(`SELECT COUNT(*) AS n FROM ${t}`).n), before);
  const h = await get('/paid');
  const ad = id => h.slice(h.indexOf(`id="ad-tiktok-${id}"`), h.indexOf('</li>', h.indexOf(`id="ad-tiktok-${id}"`)));
  assert.match(ad('sample-tt-05'), /<span class="pill ok">Accepted<\/span> by Dumitru/);
  assert.match(ad('sample-tt-07'), /Rejected<\/span> by Dumitru, [^“]+: “the team wants one more week”/);
  assert.match(ad('sample-tt-07'), /Reject instead|Accept instead/);
});

test('default benchmarks typed by the team: the cost numbers appear for ads with no history, labelled as defaults', async () => {
  assert.match(await post('/paid/defaults', { tiktok_cpc: 'abc' }), /err=A cost or a value is a number above 0: "abc"/);
  assert.match(await post('/paid/defaults', { tiktok_ctr: '150' }), /err=A rate is a percentage above 0 and under 100/);
  assert.match(await post('/paid/defaults', { tiktok_cpc: '0.55', tiktok_ctr: '1.1', value: '3' }), /ok=Saved the default benchmarks/);
  const s = paid.setting();
  assert.deepEqual([s.defaults.tiktok.cpc, s.defaults.tiktok.ctr, s.defaults.tiktok.cvr, s.defaults.meta.cpc, s.value], [0.55, 0.011, paid.START.cvr, null, 3]);
  const r = await paid.report();
  const tt01 = r.ads.find(x => x.ad.ad_id === 'sample-tt-01');
  assert.equal(tt01.b.source, 'default');
  assert.equal(tt01.b.cpc.value, 0.55);
  assert.notEqual(tt01.cdv.value, null);
  assert.notEqual(tt01.mRm.value, null);
  const h = await get('/paid?settings=1');
  assert.match(h, /name="tiktok_cpc" inputmode="decimal" maxlength="12" value="0.55"/);
  assert.match(h, /name="tiktok_ctr" inputmode="decimal" maxlength="12" value="1.1"/);
  assert.match(h, /<details class="card" id="settings" open>/);
});

test('turned off: the page and its tab go away, the numbers and choices stay', async () => {
  assert.match(await post('/paid/setting', { on: '0' }), /ok=Paid measurement is off\. The numbers stay\./);
  assert.equal(paid.isOn(), false);
  assert.doesNotMatch(tabsOf(await get('/library')), /Paid ads/);
  assert.match(await get('/paid'), /Paid measurement is off/);
  assert.equal(rows(), 171);
  assert.equal(one('SELECT COUNT(*) AS n FROM paid_choices').n, 2);
});
