// Sending an ad plan (lib/tiktok-ads.js build) to TikTok Ads: the Launch button on /units/:id/ad-plan.
// Three steps, each its own click by an admin logged in with their own password (routes/units.js):
// - create: the find step, the button (a CTA portfolio, kept per ad account), then the campaign, one ad group per ad and
//   one Spark Ad per ad group, all paused, then a read-back that checks what TikTok holds against the plan. Nothing
//   spends. If any step fails, the half-made campaign is deleted (it never ran) and the error is kept;
// - turn on: the ads, the ad groups, then the campaign, which starts the spend. The admin ticks the ceiling first;
// - pause: the campaign, which stops all spend at once. Anyone logged in may pause.
// The request_ids (the plan's, made unique per send) make a retried create run once; the campaign name carries the plan's key, so the same plan
// sent twice finds its campaign instead of making a second one.
// It needs ENGINE_TIKTOK_ADS_TOKEN: a long-lived access token of an approved TikTok for Business developer app,
// authorized on the ad account (system/TIKTOK-ADS.md section 10). Without it the button is not shown. Staging never has
// it (system/CLOUDFLARE.md, Secrets): only production spends.
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import * as spend from './spend.js';
import { API, accountOf, NO_ADVERTISER, build, requestIdOf } from './tiktok-ads.js';

db.exec(`CREATE TABLE IF NOT EXISTS ad_launches (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, set_id INTEGER, plan_key TEXT NOT NULL, advertiser_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'creating', campaign_id TEXT, adgroup_ids TEXT, ad_ids TEXT, portfolio_id TEXT, buttons TEXT,
  currency TEXT, daily REAL, days INTEGER, ceiling REAL, plan TEXT, log TEXT, error TEXT,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  turned_on_by INTEGER, turned_on_at TEXT, paused_by INTEGER, paused_at TEXT)`);
db.exec('CREATE INDEX IF NOT EXISTS ad_launches_unit ON ad_launches (radar_item_id, id)');

export const token = () => (process.env.ENGINE_TIKTOK_ADS_TOKEN || '').trim();
export const enabled = () => Boolean(token());
export const STATUS = { creating: 'Being created', paused: 'Created, paused', live: 'On, spending', stopped: 'Paused', failed: 'Failed, nothing runs' };

// The suggestion's button as TikTok's CTA name (/creative/cta/recommend/ asset_content).
const CTA_NAMES = { 'Download now': 'download_now', 'Install now': 'install_now', 'Sign up': 'sign_up', 'Order now': 'order_now', 'Learn more': 'learn_more' };

// One call to the API for Business. A GET sends its fields as query parameters, objects as JSON; TikTok answers
// HTTP 200 with a code, and anything but 0 is an error.
export async function api(method, path, payload) {
  const url = new URL(API + path);
  const init = { method, headers: { 'Access-Token': token() } };
  if (method === 'GET') for (const [k, v] of Object.entries(payload || {})) url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  else Object.assign(init, { headers: { ...init.headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const r = await fetch(url, init);
  const body = await r.json().catch(() => null);
  if (!r.ok || !body || body.code !== 0) throw new Error(`TikTok ${path}: ${body?.message || `HTTP ${r.status}`}${body?.request_id ? ` (request ${body.request_id})` : ''}`);
  return body.data || {};
}

const listOf = d => (Array.isArray(d?.list) ? d.list : []);
const idOf = (d, ...keys) => { for (const k of keys) if (d?.[k]) return String(d[k]); return null; };

// Fills a request's {{slots}} from the ids known so far. A slot left unfilled stops the send.
function fill(value, ids) {
  if (typeof value === 'string') {
    const m = /^\{\{(.+)\}\}$/.exec(value);
    if (!m) return value;
    if (!(m[1] in ids)) throw new Error(`Nothing to fill "${m[1]}" with.`);
    return ids[m[1]];
  }
  if (Array.isArray(value)) return value.map(v => fill(v, ids));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, ids)]));
  return value;
}

export const get = id => { const r = one('SELECT * FROM ad_launches WHERE id = ? AND brand_id = ?', Number(id), B()); return r ? parse(r) : null; };
export const forUnit = unitId => all('SELECT * FROM ad_launches WHERE radar_item_id = ? AND brand_id = ? ORDER BY id DESC', Number(unitId), B()).map(parse);
const parse = r => ({ ...r, adgroup_ids: json(r.adgroup_ids, []), ad_ids: json(r.ad_ids, []), buttons: json(r.buttons, []), plan: json(r.plan, null), log: json(r.log, []) });
const save = (id, fields) => {
  const k = Object.keys(fields);
  run(`UPDATE ad_launches SET ${k.map(c => c + ' = ?').join(', ')} WHERE id = ? AND brand_id = ?`, ...k.map(c => (typeof fields[c] === 'object' && fields[c] !== null ? JSON.stringify(fields[c]) : fields[c])), id, B());
};

// A CTA portfolio with these buttons, made before on this ad account, is used again.
const keptPortfolio = (advertiser, buttons) => all(`SELECT portfolio_id, buttons FROM ad_launches WHERE advertiser_id = ? AND brand_id = ? AND portfolio_id IS NOT NULL ORDER BY id DESC`, advertiser, B())
  .find(r => JSON.stringify(json(r.buttons, []).slice().sort()) === JSON.stringify(buttons.slice().sort()))?.portfolio_id || null;

// CREATE everything paused. `opts` are build's (advertiserId, daily, days); `userId` is the admin who clicked.
export async function create(u, set, opts, userId) {
  const acct = accountOf();
  if (!Object.keys(acct.advertisers).length) throw new Error(NO_ADVERTISER);
  if (!enabled()) throw new Error('TikTok Ads is not connected: ENGINE_TIKTOK_ADS_TOKEN is not set.');
  const plan = build(u, set, opts);
  if (!acct.advertisers[plan.requests[0].query.advertiser_id]) throw new Error('Choose the ad account first.');
  if (plan.blockers.length) throw new Error(`The plan is blocked: ${plan.blockers.join(' ')}`);
  if (plan.identity === 'AUTH_CODE') throw new Error('Post codes are not sent from Vetto yet: use the accounts linked in the Business Center.');
  const advertiser = plan.requests[0].query.advertiser_id;
  const open = one(`SELECT id FROM ad_launches WHERE plan_key = ? AND advertiser_id = ? AND brand_id = ? AND status IN ('creating', 'paused', 'live', 'stopped')`, plan.key, advertiser, B());
  if (open) throw new Error('This plan was already sent: see it below.');

  const b = plan.budget;
  // the ads cap (phase 3, PR D): the plan's ceiling and this month's ad spend must fit under it; the cap is in USD
  if (spend.adsCap() !== null) {
    if (String(b.currency || '').toUpperCase() !== 'USD') throw new Error(`The ads cap is in USD and this account pays in ${b.currency}: launch it in Ads Manager, or ask the owner to lift the ads cap.`);
    spend.guardAds(Number(b.ceiling) || 0);
  }
  const id = Number(run(`INSERT INTO ad_launches (brand_id, radar_item_id, set_id, plan_key, advertiser_id, currency, daily, days, ceiling, plan, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), u.id, set?.id ?? null, plan.key, advertiser, b.currency, b.daily_per_ad_group, b.days, b.ceiling, JSON.stringify(plan), userId).lastInsertRowid);
  const log = [];
  const step = async (r, ids) => {
    const payload = fill(r.body ?? r.query, ids);
    // Each send gets its own request_ids: a send after a failed one must not get back the campaign that was deleted.
    if (payload.request_id) payload.request_id = requestIdOf(`${plan.key}:${id}`, payload.request_id);
    const data = await api(r.method, r.path, payload);
    log.push({ path: r.path, ad: r.ad ?? null, at: new Date().toISOString() });
    return data;
  };
  const ids = {};
  try {
    // 1. Find: the plan's key in a campaign name means it already ran outside this table.
    const found = listOf(await step(plan.requests.find(r => r.step === 'find'), ids)).find(c => c.campaign_name === plan.name);
    if (found) throw new Error(`TikTok already has campaign ${found.campaign_id} for this plan. Look at it in Ads Manager.`);

    // 2. The button: TikTok's CTA ids for the buttons the ads ask for, in a portfolio kept per ad account.
    const objective = plan.requests.find(r => r.path === '/smart_plus/campaign/create/').body.objective_type;
    const buttons = [...new Set(plan.requests.find(r => r.step === 'button').body.portfolio_content.map(c => c.asset_content))];
    let portfolio = keptPortfolio(advertiser, buttons);
    if (!portfolio) {
      const rec = await api('GET', '/creative/cta/recommend/', { advertiser_id: advertiser, asset_type: 'CTA_NORMAL', content_type: objective === 'APP_PROMOTION' ? 'APP_DOWNLOAD' : 'LANDING_PAGE' });
      const assets = Array.isArray(rec.recommend_assets) ? rec.recommend_assets : [];
      const content = buttons.map(t => {
        const a = assets.find(x => x.asset_content === CTA_NAMES[t]);
        if (!a?.asset_ids?.length) throw new Error(`TikTok offers no "${t}" button for this ad account.`);
        return { asset_content: t, asset_ids: a.asset_ids.map(String) };
      });
      portfolio = idOf(await api('POST', '/creative/portfolio/create/', { advertiser_id: advertiser, creative_portfolio_type: 'CTA', portfolio_content: content }), 'creative_portfolio_id');
      if (!portfolio) throw new Error('TikTok made the button but gave no id for it.');
      log.push({ path: '/creative/portfolio/create/', at: new Date().toISOString() });
    }
    ids['CTA portfolio id'] = portfolio;
    save(id, { portfolio_id: portfolio, buttons });

    // 3. The campaign, the ad groups and the ads, paused.
    const creates = plan.requests.filter(r => r.step === 'create');
    ids.campaign_id = idOf(await step(creates[0], ids), 'campaign_id');
    if (!ids.campaign_id) throw new Error('TikTok made the campaign but gave no id for it.');
    save(id, { campaign_id: ids.campaign_id });
    const groups = creates.filter(r => r.path === '/smart_plus/adgroup/create/');
    for (const r of groups) {
      const g = idOf(await step(r, ids), 'adgroup_id');
      if (!g) throw new Error(`TikTok made the ad group of ad ${r.ad} but gave no id for it.`);
      ids[r.ref] = g;
    }
    const adgroupIds = groups.map(r => ids[r.ref]);
    save(id, { adgroup_ids: adgroupIds });
    const adIds = [];
    for (const r of creates.filter(r => r.path === '/smart_plus/ad/create/')) adIds.push(idOf(await step(r, ids), 'smart_plus_ad_id', 'ad_id'));
    save(id, { ad_ids: adIds });

    // 4. Read back: what TikTok holds must be what was planned, all paused, before anyone may turn it on.
    const inCampaign = { advertiser_id: advertiser, filtering: { campaign_ids: [ids.campaign_id] } };
    const problems = [];
    const [camp] = listOf(await api('GET', '/smart_plus/campaign/get/', inCampaign));
    if (!camp) problems.push('the campaign is not there');
    else if (camp.operation_status !== 'DISABLE') problems.push(`the campaign is ${camp.operation_status}, not paused`);
    const gs = listOf(await api('GET', '/smart_plus/adgroup/get/', inCampaign));
    if (gs.length !== adgroupIds.length) problems.push(`${gs.length} ad groups, not ${adgroupIds.length}`);
    for (const g of gs) {
      if (g.operation_status !== 'DISABLE') problems.push(`ad group ${g.adgroup_id} is ${g.operation_status}`);
      if (g.budget !== undefined && Number(g.budget) !== b.daily_per_ad_group) problems.push(`ad group ${g.adgroup_id} has a budget of ${g.budget}`);
    }
    const as = listOf(await api('GET', '/smart_plus/ad/get/', { ...inCampaign, page_size: 100 }));
    const readIds = as.map(a => idOf(a, 'smart_plus_ad_id', 'ad_id'));
    if (as.length !== adIds.length) problems.push(`${as.length} ads, not ${adIds.length}`);
    for (const a of as) if (a.operation_status !== 'DISABLE') problems.push(`ad ${idOf(a, 'smart_plus_ad_id', 'ad_id')} is ${a.operation_status}`);
    const posts = plan.requests.filter(r => r.path === '/smart_plus/ad/create/').map(r => r.body.creative_list[0].creative_info.tiktok_item_id);
    const seen = as.flatMap(a => (a.creative_list || []).map(c => String(c?.creative_info?.tiktok_item_id ?? '')));
    if (seen.some(Boolean)) for (const p of posts) if (!seen.includes(p)) problems.push(`post ${p} is not in the ads`);
    log.push({ path: 'read back', at: new Date().toISOString() });
    if (problems.length) throw new Error(`The read-back does not match the plan: ${problems.join('; ')}.`);
    save(id, { status: 'paused', ad_ids: adIds.every(Boolean) ? adIds : readIds, log });
    return get(id);
  } catch (e) {
    // Roll back: a campaign that never ran is deleted, so nothing is left half made.
    if (ids.campaign_id) {
      try {
        await api('POST', '/smart_plus/campaign/status/update/', { advertiser_id: advertiser, campaign_ids: [ids.campaign_id], operation_status: 'DELETE' });
        log.push({ path: 'rollback: campaign deleted', at: new Date().toISOString() });
      } catch (r) { log.push({ path: `rollback failed: ${r.message}. Delete campaign ${ids.campaign_id} in Ads Manager.`, at: new Date().toISOString() }); }
    }
    save(id, { status: 'failed', error: e.message, log });
    throw e;
  }
}

// TURN ON: the ads, the ad groups, then the campaign. Spending starts with the last call.
export async function turnOn(id, userId) {
  const l = get(id);
  if (!l || l.status !== 'paused' && l.status !== 'stopped') throw new Error('Only a paused campaign can be turned on.');
  if (!enabled()) throw new Error('TikTok Ads is not connected.');
  // the ads cap again, as at the launch: turning on is when spending starts, and the month may have filled since
  if (spend.adsCap() !== null) {
    if (String(l.currency || '').toUpperCase() !== 'USD') throw new Error(`The ads cap is in USD and this account pays in ${l.currency}: turn it on in Ads Manager, or ask the owner to lift the ads cap.`);
    spend.guardAds(Number(l.ceiling) || 0);
  }
  const a = l.advertiser_id;
  const ads = l.ad_ids.filter(Boolean);
  if (ads.length) await api('POST', '/smart_plus/ad/status/update/', { advertiser_id: a, smart_plus_ad_ids: ads, operation_status: 'ENABLE' });
  await api('POST', '/smart_plus/adgroup/status/update/', { advertiser_id: a, adgroup_ids: l.adgroup_ids, operation_status: 'ENABLE' });
  await api('POST', '/smart_plus/campaign/status/update/', { advertiser_id: a, campaign_ids: [l.campaign_id], operation_status: 'ENABLE' });
  save(id, { status: 'live', turned_on_by: userId, turned_on_at: new Date().toISOString(),
    log: [...l.log, { path: 'turned on', at: new Date().toISOString() }] });
  return get(id);
}

// PAUSE: the campaign is the master switch.
export async function pause(id, userId) {
  const l = get(id);
  if (!l || l.status !== 'live') throw new Error('Only a campaign that is on can be paused.');
  if (!enabled()) throw new Error('TikTok Ads is not connected.');
  await api('POST', '/smart_plus/campaign/status/update/', { advertiser_id: l.advertiser_id, campaign_ids: [l.campaign_id], operation_status: 'DISABLE' });
  save(id, { status: 'stopped', paused_by: userId, paused_at: new Date().toISOString(), log: [...l.log, { path: 'paused', at: new Date().toISOString() }] });
  return get(id);
}
