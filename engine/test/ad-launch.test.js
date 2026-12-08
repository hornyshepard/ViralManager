// Sending the ad plan (lib/ad-launch.js, routes/units.js /units/:id/ad-plan/launch, /on, /pause).
// TikTok is a fake here: every call to the API for Business is answered by the stub below and recorded, nothing leaves
// the machine and nothing is paid. It checks that everything is created paused and read back, that only the admin's own
// login creates and turns on, that turning on needs the ticked ceiling, that the same plan is not sent twice, and that a
// failed step deletes the half-made campaign.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ad-launch-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_TIKTOK_ADS_TOKEN: 'test-token-only' });

// The fake TikTok: campaigns, ad groups and ads it was asked to make, with their status.
const calls = [];
const made = { campaigns: [], adgroups: [], ads: [], portfolios: 0 };
let failOn = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  if (!/business-api\.tiktok\.com/.test(u.host)) return realFetch(url, opts);
  const p = u.pathname.replace('/open_api/v1.3', '');
  const body = opts.body ? JSON.parse(opts.body) : Object.fromEntries([...u.searchParams].map(([k, v]) => [k, /^[[{]/.test(v) ? JSON.parse(v) : v]));
  calls.push({ method: opts.method, path: p, body, token: opts.headers?.['Access-Token'] });
  const ok = data => new Response(JSON.stringify({ code: 0, message: 'OK', request_id: 'r', data }));
  if (failOn === p) return new Response(JSON.stringify({ code: 40001, message: 'test failure', request_id: 'r' }));
  const inCampaign = x => body.filtering?.campaign_ids?.includes(x.campaign_id);
  switch (p) {
    case '/smart_plus/campaign/get/': return ok({ list: made.campaigns.filter(c => !body.filtering?.campaign_ids || inCampaign(c)).filter(c => !body.filtering?.campaign_name || c.campaign_name.includes(body.filtering.campaign_name)) });
    case '/smart_plus/adgroup/get/': return ok({ list: made.adgroups.filter(inCampaign) });
    case '/smart_plus/ad/get/': return ok({ list: made.ads.filter(inCampaign) });
    case '/creative/cta/recommend/': return ok({ recommend_assets: [{ asset_content: 'download_now', asset_ids: ['201902', '201404'] }, { asset_content: 'learn_more', asset_ids: ['201781'] }] });
    case '/creative/portfolio/create/': made.portfolios++; return ok({ creative_portfolio_id: `cta-${made.portfolios}` });
    case '/smart_plus/campaign/create/': { const c = { ...body, campaign_id: `c${made.campaigns.length + 1}` }; made.campaigns.push(c); return ok({ campaign_id: c.campaign_id }); }
    case '/smart_plus/adgroup/create/': { const g = { ...body, adgroup_id: `g${made.adgroups.length + 1}` }; made.adgroups.push(g); return ok({ adgroup_id: g.adgroup_id }); }
    case '/smart_plus/ad/create/': {
      const g = made.adgroups.find(x => x.adgroup_id === body.adgroup_id);
      const a = { ...body, campaign_id: g?.campaign_id, smart_plus_ad_id: `a${made.ads.length + 1}` }; made.ads.push(a); return ok({ smart_plus_ad_id: a.smart_plus_ad_id });
    }
    case '/smart_plus/campaign/status/update/': for (const c of made.campaigns) if (body.campaign_ids.includes(c.campaign_id)) c.operation_status = body.operation_status; return ok({});
    case '/smart_plus/adgroup/status/update/': for (const g of made.adgroups) if (body.adgroup_ids.includes(g.adgroup_id)) g.operation_status = body.operation_status; return ok({});
    case '/smart_plus/ad/status/update/': for (const a of made.ads) if (body.smart_plus_ad_ids.includes(a.smart_plus_ad_id)) a.operation_status = body.operation_status; return ok({});
    default: return new Response(JSON.stringify({ code: 40404, message: `no fake for ${p}` }));
  }
};

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const ads = await import('../lib/ads.js');
const launch = await import('../lib/ad-launch.js');
const { cleanAds } = await import('../lib/claude.js');
const { setPassword } = await import('../lib/auth.js');

const itemId = Number(run(`INSERT INTO radar_items (brand_id, url, why, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'test', ?, 'done')`,
  JSON.stringify({ format_name: 'Swipe walk', adaptations: [{ title: 'Walk', hook: 'one swipe', beats: 'walk', why: 'pain' }] })).lastInsertRowid);
const prod = cols => { const k = Object.keys(cols); return Number(run(`INSERT INTO productions (brand_id, ${k.join(', ')}) VALUES (1, ${k.map(() => '?').join(', ')})`, ...Object.values(cols)).lastInsertRowid); };
const video = f => JSON.stringify([{ kind: 'video', file: f, label: 'Video 9:16' }]);
// One post linked by its id, one only by the link a person pasted.
const P1 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'One', status: 'done', outputs: video('a.mp4'), tiktok_video_id: '7300000000000000001',
  tiktok_share_url: 'https://www.tiktok.com/@feedmeplzthanks/video/7300000000000000001' });
const P2 = prod({ kind: 'upload', upload_kind: 'video', radar_item_id: itemId, title: 'Two', status: 'done', outputs: video('b.mp4'),
  tiktok_share_url: 'https://www.tiktok.com/@weareextremelyhongry/video/7300000000000000002' });
const ad = use => ({ funnel: 'MOFU', objective: 'app installs', angle: 'pain', hook: `hook on #${use}`, primary_text: 'p', headline: 'h', cta_button: 'Download',
  voucher: null, creative: { use, spark: true }, test: { variable: 'hook', against: 'the organic post', metric: 'hook rate' } });
const DATA = cleanAds({ ads: [ad(P1), ad(P2)], plan: { first: [1, 2], why: 'two hooks', order: [] } }, { pieces: [P1, P2].map(id => ({ id, finished: true, ai: false })) });
const SET = Number(run(`INSERT INTO ad_suggestions (brand_id, radar_item_id, status, count, data, mode, finished_at) VALUES (1, ?, 'done', 2, ?, 'demo', CURRENT_TIMESTAMP)`,
  itemId, JSON.stringify(DATA)).lastInsertRowid);
const MIH = '7677533817220186113';

let server, base;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await setPassword(1, 'test-password-only');
  cookies.admin = await login(1);
  cookies.other = await login(2);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const post = async (u, body, who = 'admin') => {
  const r = await fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  return { status: r.status, location: decodeURIComponent(r.headers.get('location') || '') };
};
const page = async u => (await fetch(base + u, { headers: { cookie: cookies.admin } })).text();
const form = { set: SET, advertiser: MIH, daily: 20, days: 3 };

test('the page offers the ad account and the Create button only with the token', async () => {
  const t = await page(`/units/${itemId}/ad-plan?set=${SET}`);
  assert.match(t, /TikTok Ads connected/);
  assert.match(t, /MIH AI BV/);
  assert.match(t, /Choose the ad account and update the plan first/);
  assert.match(await page(`/units/${itemId}/ad-plan?set=${SET}&advertiser=${MIH}&daily=20&days=3`), /Create it in TikTok, paused/);
});

test('creating needs the admin', async () => {
  assert.equal((await post(`/units/${itemId}/ad-plan/launch`, form, 'other')).status, 403, 'not by someone who is not the admin');
  assert.equal(calls.length, 0);
});

test('create: everything paused, the post ids from the link, read back, nothing turned on', async () => {
  const r = await post(`/units/${itemId}/ad-plan/launch`, form);
  assert.match(r.location, /ok=Created in TikTok, paused/);
  assert.ok(calls.every(c => c.token === 'test-token-only'));
  assert.equal(calls[0].path, '/smart_plus/campaign/get/', 'the find step comes first');
  assert.ok(!calls.some(c => /status\/update/.test(c.path)), 'nothing is turned on');
  assert.deepEqual([...made.campaigns, ...made.adgroups, ...made.ads].map(x => x.operation_status), Array(5).fill('DISABLE'));
  assert.deepEqual(made.adgroups.map(g => [g.campaign_id, g.budget]), [['c1', 20], ['c1', 20]]);
  assert.deepEqual(made.ads.map(a => a.creative_list[0].creative_info.tiktok_item_id), ['7300000000000000001', '7300000000000000002']);
  assert.deepEqual(made.ads.map(a => a.ad_configuration.call_to_action_id), ['cta-1', 'cta-1']);
  const cta = calls.find(c => c.path === '/creative/portfolio/create/').body;
  assert.deepEqual(cta.portfolio_content, [{ asset_content: 'Download now', asset_ids: ['201902', '201404'] }]);
  const [l] = launch.forUnit(itemId);
  assert.deepEqual([l.status, l.campaign_id, l.adgroup_ids, l.ad_ids, l.ceiling], ['paused', 'c1', ['g1', 'g2'], ['a1', 'a2'], 120]);
  assert.match(await page(`/units/${itemId}/ad-plan`), /I approve spending up to EUR 120/);
});

test('the same plan is not sent twice', async () => {
  const n = calls.length;
  assert.match((await post(`/units/${itemId}/ad-plan/launch`, form)).location, /err=This plan was already sent/);
  assert.equal(calls.length, n);
});

test('turn on: only with the ticked ceiling, ads and ad groups before the campaign; anyone may pause', async () => {
  const [l] = launch.forUnit(itemId);
  assert.match((await post(`/units/${itemId}/ad-plan/launches/${l.id}/on`, {})).location, /err=Tick the approval/);
  assert.equal((await post(`/units/${itemId}/ad-plan/launches/${l.id}/on`, { approve: 120 }, 'other')).status, 403);
  const n = calls.length;
  assert.match((await post(`/units/${itemId}/ad-plan/launches/${l.id}/on`, { approve: 120 })).location, /ok=On: it spends up to EUR 40 a day/);
  assert.deepEqual(calls.slice(n).map(c => c.path), ['/smart_plus/ad/status/update/', '/smart_plus/adgroup/status/update/', '/smart_plus/campaign/status/update/']);
  assert.equal(made.campaigns[0].operation_status, 'ENABLE');
  assert.equal(launch.get(l.id).status, 'live');

  assert.match((await post(`/units/${itemId}/ad-plan/launches/${l.id}/pause`, {}, 'other')).location, /ok=Paused/);
  assert.equal(made.campaigns[0].operation_status, 'DISABLE');
  assert.equal(launch.get(l.id).status, 'stopped');
});

test('turning on asks the ads cap again: past it nothing is turned on (phase 4, the money gate)', async () => {
  const spend = await import('../lib/spend.js');
  const [l] = launch.forUnit(itemId);
  assert.equal(launch.get(l.id).status, 'stopped');
  spend.setLimits(1, { adsCap: 100 });
  try {
    const n = calls.length;
    // the account pays in EUR, the cap is in USD: refused, nothing sent
    assert.match((await post(`/units/${itemId}/ad-plan/launches/${l.id}/on`, { approve: 120 })).location, /err=The ads cap is in USD/);
    run("UPDATE ad_launches SET currency = 'USD' WHERE id = ?", l.id);
    // the month already spent 90 of 100 USD: a 120 USD ceiling does not fit
    run(`INSERT INTO paid_ad_days (brand_id, platform, ad_id, day, objective, spend, source) VALUES (1, 'tiktok', 'gate-test', date('now'), 'traffic', 90, 'import')`);
    assert.match((await post(`/units/${itemId}/ad-plan/launches/${l.id}/on`, { approve: 120 })).location, /err=This call \(~\$120\.00\) is over what is left of the ads cap/);
    assert.equal(calls.length, n, 'TikTok was not asked to turn anything on');
    assert.equal(launch.get(l.id).status, 'stopped');
  } finally {
    run("DELETE FROM paid_ad_days WHERE ad_id = 'gate-test'");
    spend.setLimits(1, { adsCap: null });
  }
});

test('a failed step deletes the half-made campaign and keeps the error', async () => {
  failOn = '/smart_plus/ad/create/';
  const r = await post(`/units/${itemId}/ad-plan/launch`, { ...form, days: 4 });
  failOn = null;
  assert.match(r.location, /err=TikTok \/smart_plus\/ad\/create\/: test failure/);
  const [l] = launch.forUnit(itemId);
  assert.equal(l.status, 'failed');
  assert.equal(made.campaigns.find(c => c.campaign_id === l.campaign_id).operation_status, 'DELETE');
  assert.equal(made.portfolios, 1, 'the button made before on this ad account is used again');
});

test('a brand whose kit has no ad account: the launch refuses and names the kit field', async () => {
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  const n = calls.length;
  await withTestBrand(() => assert.rejects(() => launch.create({ id: 1, pieces: [] }, null, {}, 1), /ads\.advertisers/));
  assert.equal(calls.length, n, 'nothing reaches TikTok');
});
