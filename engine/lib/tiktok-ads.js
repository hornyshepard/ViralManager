// TikTok Ads in plan-only mode (system/TIKTOK-ADS.md).
// From an ad set's first split test (lib/claude.js cleanAds: plan.first) and the unit's finished pieces (lib/ads.js unit),
// it builds the exact API for Business requests: one campaign, one ad group per ad with equal daily budgets, and one
// Spark Ad per ad on its piece's TikTok post. It returns them as a dry-run plan and sends nothing.
// The requests are Upgraded Smart+ (/smart_plus/…): TikTok stops the manual app campaigns on 1 Jan 2027, and Smart+ takes
// a request_id that makes a retried create run once. The field names come from the TikTok Ads MCP's tool schemas,
// read on 1 Nov 2026 (system/TIKTOK-ADS.md section 8).
// The plan keeps the paid-publishing contract (system/CONTENT-BRAIN.md section 8, the novoads row): every create is
// paused, a find step comes first and a read-back comes before anything is turned on. It carries the before and after,
// the budget ceiling, the approver, an idempotency key and the rollback. Turning on is a separate step with its own approval.
// A field the docs did not confirm carries a check (TIKTOK-ADS.md section 9). Values that only exist later (the ids TikTok
// returns, the post codes, the CTA portfolio) are {{slots}}.
// The report mapper turns /report/integrated/get/ rows into metric_snapshots rows with source 'tiktok_ads'.
// Sending the plan is lib/ad-launch.js. pullReport reads a brand's own ads connection (lib/connections.js) into paid_ad_days.
import crypto from 'node:crypto';
import { one, all, run, tx } from './db.js';
import { B, withBrand } from './brand-context.js';
import * as social from './social-accounts.js';
import * as connections from './connections.js';
import * as paid from './paid.js';
import { canonicalObjective } from './paid-metrics.js';
import { markBoosted } from './tiktok-store.js';
import { brandCtx } from './brand-kit-store.js';

export const API = 'https://business-api.tiktok.com/open_api/v1.3';
export const NOT_ENABLED = 'Not enabled: needs the server and an approved TikTok Ads app';
export const SOURCE = 'tiktok_ads';
// The brand's ad setup comes from its kit (ads.*): the ad accounts, the Business Center, the app, the locations, the
// TikTok accounts linked through the Business Center (identity type BC_AUTH_TT, by @handle), the budgets and the traffic
// landing. These are ids, not secrets. Which ad account a plan uses is chosen per plan, so the advertiser stays a slot
// until someone picks one. Nothing here falls back to another brand's values.
export const accountOf = (ctx = brandCtx()) => ({
  advertisers: Object.fromEntries((ctx.ads.advertisers || []).map(a => [a.id, a.name])),
  bc: ctx.ads.bc || '',
  app: ctx.ads.app || '',
  geo_ids: [...(ctx.ads.geo_ids || [])],
  identities: Object.fromEntries((ctx.ads.identities || []).map(x => [x.handle, x.id])),
});
// The lowest daily budget per ad group, in the brand's currency. TikTok's table of minimums per currency was not read,
// so the plan keeps a check on it.
export const minDaily = (ctx = brandCtx()) => Number(ctx.ads.min_daily) || 0;
export const defaultsOf = (ctx = brandCtx()) => ({
  daily: ctx.ads.daily, days: ctx.ads.days, cap: ctx.ads.cap, currency: ctx.market.currency,
  identity: process.env.ENGINE_TIKTOK_ADS_IDENTITY || 'BC_AUTH_TT', advertiserId: null,
});
// The sentence an ad launch refuses with when the kit names no ad account.
export const NO_ADVERTISER = 'Add an advertiser in the brand kit (ads.advertisers).';
export const IDENTITIES = ['AUTH_CODE', 'TT_USER', 'BC_AUTH_TT'];
// The plan (build) only describes requests, so with no brand it is never enabled. With a brand: the report pull has an ads
// connection to read (a demo one needs no token).
export const enabled = brandId => {
  if (brandId === undefined || brandId === null) return false;
  const c = connections.getConnection(brandId, 'tiktok_ads');
  return Boolean(c && (c.config.demo === true || (c.has_secret && (c.config.advertiser_ids || []).length)));
};

const slot = name => `{{${name}}}`;
const call = (method, path, payload, extra = {}) => ({ method, path, url: API + path, [method === 'GET' ? 'query' : 'body']: payload, ...extra });

// The ad set's objective, as Smart+ names it. Smart+ has no TRAFFIC objective: clicks to a link are WEB_CONVERSIONS with
// a website destination. "sign-ups" has no confirmed in-app event yet. The app and the landing are the brand's (kit ads).
const objectivesOf = (acct, ctx) => ({
  'app installs': {
    campaign: { objective_type: 'APP_PROMOTION', app_promotion_type: 'APP_INSTALL' },
    adgroup: { promotion_type: 'APP_IOS', app_id: acct.app, optimization_goal: 'INSTALL', billing_event: 'OCPM' },
  },
  'sign-ups': {
    campaign: { objective_type: 'APP_PROMOTION', app_promotion_type: 'APP_INSTALL' },
    adgroup: { promotion_type: 'APP_IOS', app_id: acct.app, optimization_goal: 'IN_APP_EVENT', optimization_event: slot('sign-up event'), billing_event: 'OCPM' },
    check: 'sign-ups: the in-app sign-up event the TikTok SDK sends is not confirmed',
  },
  traffic: {
    campaign: { objective_type: 'WEB_CONVERSIONS', sales_destination: 'WEBSITE' },
    adgroup: { promotion_type: 'WEBSITE', optimization_goal: 'CLICK', billing_event: 'CPC' },
    ad: { landing_page_url_list: [{ landing_page_url: slot(ctx.ads.landing || 'landing page') }] },
  },
});
// The suggestion's button (lib/claude.js AD_CTAS), as the text of the CTA portfolio. A Spark Ad on TikTok takes the
// portfolio's id (call_to_action_id), not a call_to_action value.
export const CTA = { Download: 'Download now', 'Install now': 'Install now', 'Sign up': 'Sign up', 'Order now': 'Order now', 'Learn more': 'Learn more' };

// A piece's TikTok post id: the one its pasted link gave (lib/posted.js), else a TikTok post marked by hand, else the
// number in its post's link. Every Spark Ad found on 1 Nov 2026 had that number as its tiktok_item_id.
const videoIn = url => /tiktok\.com\/@[\w.]+\/video\/(\d+)/i.exec(String(url || ''))?.[1] || null;
export function postIdOf(p) {
  if (!p) return null;
  if (p.tiktok_video_id) return String(p.tiktok_video_id);
  let m = null;
  try { m = p.id ? one(`SELECT post_id, url FROM manual_posts WHERE production_id = ? AND brand_id = ? AND platform = 'tiktok' ORDER BY id DESC LIMIT 1`, p.id, B()) : null; } catch { /* no manual_posts table yet */ }
  return (m?.post_id && /^\d+$/.test(m.post_id) ? m.post_id : videoIn(m?.url)) || videoIn(p.tiktok_share_url);
}

// The @handle a piece is posted on: its account's, else the one in its post's link.
const handleOf = p => social.pieceAccount(p)?.handle || social.handleOf(p?.tiktok_share_url) || null;

// The admin approves every spend, logged in with their own password (lib/auth.js requireOwnLogin).
const approver = () => ({ role: 'admin', name: one(`SELECT name FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`)?.name || null, login: 'own password' });

// "YYYY-MM-DD HH:MM:SS" in UTC, the Smart+ schedule format.
const stamp = d => `${d.toISOString().slice(0, 10)} 00:00:00`;
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

// The same unit, set, ads, posts, budget and days give the same key; a different budget or post gives a new one.
export const keyOf = parts => `fm-${crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 12)}`;
// A Smart+ request_id: a 64-bit integer as a string, fixed by the key and the part, so a retried create runs once.
export const requestIdOf = (key, part) => BigInt(`0x${crypto.createHash('sha256').update(`${key}:${part}`).digest('hex').slice(0, 15)}`).toString();

// `u` is lib/ads.js unit(); `set` is an ad_suggestions row with its data parsed ({ id, data: { ads, plan } }).
// Options: daily (per ad group), days, cap (the most this plan may spend), currency, identity, start (a Date), advertiserId.
export function build(u, set, opts = {}) {
  const ctx = brandCtx(), acct = accountOf(ctx), MIN_DAILY = minDaily(ctx);
  const o = { ...defaultsOf(ctx), ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined && v !== null && v !== '')) };
  const daily = Math.round(Number(o.daily) * 100) / 100;
  const days = Math.max(1, Math.round(Number(o.days)));
  const identity = IDENTITIES.includes(o.identity) ? o.identity : 'BC_AUTH_TT';
  const advertiser = o.advertiserId ? String(o.advertiserId) : slot('advertiser_id');
  const list = set?.data?.ads || [];
  const first = (set?.data?.plan?.first || []).filter(n => list[n - 1]);
  const blockers = [], checks = [], skipped = [], notes = [];

  // The ads of the first split test that can run as Spark Ads: a finished piece of this unit.
  const ads = [];
  for (const n of first) {
    const a = list[n - 1];
    const piece = a.creative?.use === 'new' ? null : u.pieces.find(x => x.id === a.creative?.use);
    if (!piece) { skipped.push(`Ad ${n}: ${a.creative?.use === 'new' ? 'a new creative, not a Spark Ad' : `piece #${a.creative?.use} is not in this unit`}`); continue; }
    if (!piece.finished) { skipped.push(`Ad ${n}: piece #${piece.id} is not finished`); continue; }
    const post = postIdOf(piece.p);
    if (!post) blockers.push(`Ad ${n}: piece #${piece.id} has no TikTok post id yet. Post it, then store its id.`);
    if (!a.creative.spark) notes.push(`Ad ${n} was not marked Spark by Claude; it is planned as a Spark Ad (open decision 2).`);
    if (piece.ai) notes.push(`Ad ${n}: piece #${piece.id} is AI-made. TikTok asks for its AI label on realistic AI content.`);
    const handle = handleOf(piece.p);
    const identityId = identity === 'AUTH_CODE' ? null : acct.identities[handle] || null;
    if (identity !== 'AUTH_CODE' && post && !identityId) {
      blockers.push(`Ad ${n}: ${handle ? `@${handle} is not linked to the ad account` : `piece #${piece.id} has no account`}. Link it in the Business Center, or use a post code.`);
    }
    ads.push({ n, a, piece, post, handle, identityId });
  }
  if (!first.length) blockers.push('The ad set has no first split test.');
  else if (ads.length < 2) blockers.push(`A split test needs 2 Spark Ads; this one has ${ads.length}.`);

  const objectives = [...new Set(ads.map(x => x.a.objective))];
  const objective = objectives[0] || 'app installs';
  if (objectives.length > 1) blockers.push(`One split test needs one objective; these ads have ${objectives.join(' and ')}.`);
  const OBJECTIVES = objectivesOf(acct, ctx);
  const obj = OBJECTIVES[objective] || OBJECTIVES['app installs'];
  if (obj.check) checks.push(obj.check);
  if (obj.campaign.objective_type === 'APP_PROMOTION') notes.push('App installs are counted only where the app has a measurement partner (the TikTok Business SDK) on the chosen ad account.');
  if (obj.campaign.objective_type === 'APP_PROMOTION' && !acct.app) blockers.push('Add the app in the brand kit (ads.app).');
  if (!acct.geo_ids.length) blockers.push('Add a location in the brand kit (ads.geo_ids).');
  if (identity === 'BC_AUTH_TT' && !acct.bc) blockers.push('Add the Business Center in the brand kit (ads.bc).');
  if (daily < MIN_DAILY) blockers.push(`The daily budget per ad group must be at least ${MIN_DAILY}; it is ${daily}.`);
  const names = Object.values(acct.advertisers);
  if (!names.length) blockers.push(NO_ADVERTISER);
  else if (!o.advertiserId) notes.push(`The ad account is not chosen yet: choose ${names.join(' or ')}.`);
  else if (!acct.advertisers[advertiser]) notes.push(`Ad account ${advertiser} is not in the brand kit (ads.advertisers).`);

  const ceiling = Math.round(daily * ads.length * days * 100) / 100;
  if (ceiling > o.cap) blockers.push(`The ceiling (${o.currency} ${ceiling}) is above the cap (${o.currency} ${o.cap}).`);

  const key = keyOf({ unit: u.id, set: set?.id ?? null, ads: ads.map(x => [x.n, x.piece.id, x.post]), daily, days, objective, identity });
  const name = `${ctx.core.name} · unit ${u.id} · set ${set?.id ?? '-'} · ${key}`;
  const start = o.start instanceof Date ? o.start : addDays(new Date(), 1);

  const requests = [];
  // 1. Find: a campaign with this key in its name means the plan already ran. The request_ids make a retry safe too.
  requests.push(call('GET', '/smart_plus/campaign/get/', { advertiser_id: advertiser, filtering: { campaign_name: name } }, {
    step: 'find', note: 'Stop if a campaign with this name exists: the plan already ran.',
  }));
  // 2. Post codes, for AUTH_CODE only (a creator's post outside our accounts): each code is applied once.
  if (identity === 'AUTH_CODE') {
    for (const x of ads) {
      requests.push(call('POST', '/tt_video/authorize/', { advertiser_id: advertiser, auth_code: slot(`post code of piece #${x.piece.id}`) }, {
        step: 'authorize', ad: x.n, note: `The post code from TikTok (the post → ⋯ → Ad settings → Generate) for piece #${x.piece.id}. A "+" in the code is sent as %2B.`,
      }));
    }
  }
  // 3. The button: a Spark Ad on TikTok takes a CTA portfolio, made once per ad account and kept.
  const buttons = [...new Set(ads.map(x => CTA[x.a.cta_button] || 'Learn more'))];
  requests.push(call('POST', '/creative/portfolio/create/', {
    advertiser_id: advertiser, creative_portfolio_type: 'CTA',
    portfolio_content: buttons.map(t => ({ asset_content: t, asset_ids: [slot(`CTA id for "${t}" from /creative/cta/recommend/`)] })),
  }, { step: 'button', note: 'Once per ad account; reuse its id for later plans. It spends nothing.', check: 'the CTA ids come from /creative/cta/recommend/, which was not read' }));
  // 4. The campaign: no campaign budget (budget_optimize_on false), so each ad group keeps its own equal budget.
  requests.push(call('POST', '/smart_plus/campaign/create/', {
    advertiser_id: advertiser, request_id: requestIdOf(key, 'campaign'), campaign_name: name, ...obj.campaign,
    budget_optimize_on: false, budget_mode: 'BUDGET_MODE_INFINITE', operation_status: 'DISABLE',
  }, { step: 'create', note: 'Paused. The campaign is the master switch: nothing under it runs while it is paused.' }));
  // 5. One ad group per ad, equal daily budgets, the brand's locations, TikTok only, for the test's days.
  ads.forEach((x, k) => requests.push(call('POST', '/smart_plus/adgroup/create/', {
    advertiser_id: advertiser, request_id: requestIdOf(key, `adgroup ${x.n}`), campaign_id: slot('campaign_id'), adgroup_name: `${name} · ad ${x.n}`,
    ...obj.adgroup, bid_type: 'BID_TYPE_NO_BID',
    placement_type: 'PLACEMENT_TYPE_NORMAL', placements: ['PLACEMENT_TIKTOK'], targeting_spec: { location_ids: acct.geo_ids },
    budget_mode: 'BUDGET_MODE_DYNAMIC_DAILY_BUDGET', budget: daily, schedule_type: 'SCHEDULE_START_END',
    schedule_start_time: stamp(start), schedule_end_time: stamp(addDays(start, days)), operation_status: 'DISABLE',
  }, { step: 'create', ad: x.n, ref: `adgroup_id ${k + 1}`, note: `Ad ${x.n}: ${x.a.test.variable} against ${x.a.test.against}, equal budget.`,
    check: `the minimum daily budget in ${o.currency} (TikTok's table per currency)` })));
  // 6. One Spark Ad per ad group, on the piece's post. A Spark Ad shows the post's own caption: no ad text is sent.
  ads.forEach((x, k) => {
    const info = {
      ad_format: 'SINGLE_VIDEO', identity_type: identity,
      identity_id: identity === 'AUTH_CODE' ? slot(`identity_id from the post code of piece #${x.piece.id}`) : x.identityId || slot(`identity_id of @${x.handle || 'the account'}`),
      ...(identity === 'BC_AUTH_TT' ? { identity_authorized_bc_id: acct.bc } : {}),
      tiktok_item_id: x.post || slot(`post id of piece #${x.piece.id}`),
    };
    requests.push(call('POST', '/smart_plus/ad/create/', {
      advertiser_id: advertiser, adgroup_id: slot(`adgroup_id ${k + 1}`), ad_name: `${name} · ad ${x.n} · piece ${x.piece.id}`,
      creative_list: [{ creative_info: info }], ad_configuration: { call_to_action_id: slot('CTA portfolio id') }, ...(obj.ad || {}), operation_status: 'DISABLE',
    }, { step: 'create', ad: x.n, note: `Ad ${x.n}, hook "${x.a.hook}". The post's caption is the ad text; the suggested primary text is not sent.` }));
  });
  // 7. Read back: everything paused, the budgets equal, the posts the ones planned. Only then may someone turn it on.
  const inCampaign = { advertiser_id: advertiser, filtering: { campaign_ids: [slot('campaign_id')] } };
  requests.push(call('GET', '/smart_plus/campaign/get/', inCampaign, { step: 'read', note: 'Expect operation_status DISABLE.' }));
  requests.push(call('GET', '/smart_plus/adgroup/get/', inCampaign, { step: 'read', note: `Expect ${ads.length} ad groups, each ${o.currency} ${daily} a day, all DISABLE.` }));
  requests.push(call('GET', '/smart_plus/ad/get/', inCampaign, { step: 'read', note: `Expect ${ads.length} ads with the planned tiktok_item_id, all DISABLE.` }));

  const ids = { campaign_ids: [slot('campaign_id')] };
  const turnOn = [
    call('POST', '/smart_plus/ad/status/update/', { advertiser_id: advertiser, smart_plus_ad_ids: ads.map((x, k) => slot(`ad_id ${k + 1}`)), operation_status: 'ENABLE' }, { step: 'turn on' }),
    call('POST', '/smart_plus/adgroup/status/update/', { advertiser_id: advertiser, adgroup_ids: ads.map((x, k) => slot(`adgroup_id ${k + 1}`)), operation_status: 'ENABLE' }, { step: 'turn on' }),
    call('POST', '/smart_plus/campaign/status/update/', { advertiser_id: advertiser, ...ids, operation_status: 'ENABLE' }, { step: 'turn on', note: 'Last: spending starts here.' }),
  ];
  const rollback = [
    call('POST', '/smart_plus/campaign/status/update/', { advertiser_id: advertiser, ...ids, operation_status: 'DISABLE' }, { step: 'rollback', note: 'Stops all spend at once.' }),
    call('POST', '/smart_plus/campaign/status/update/', { advertiser_id: advertiser, ...ids, operation_status: 'DELETE' }, { step: 'rollback', note: 'Only when it never ran; a campaign that spent stays paused for its report.' }),
  ];
  for (const r of [...requests, ...turnOn, ...rollback]) if (r.check && !checks.includes(r.check)) checks.push(r.check);
  checks.push('whether the Display API video id is the tiktok_item_id');

  return {
    dry_run: true, sends: false, enabled: enabled(), key, name, unit: u.id, set: set?.id ?? null,
    test: { ads: ads.map(x => x.n), why: set?.data?.plan?.why || '', variables: ads.map(x => `ad ${x.n}: ${x.a.test.variable} on ${x.a.test.metric}`) },
    objective, identity, advertiser: acct.advertisers[advertiser] || null,
    budget: { currency: o.currency, daily_per_ad_group: daily, ad_groups: ads.length, days, ceiling, cap: o.cap, within_cap: ceiling <= o.cap },
    before: { campaigns: 0, ad_groups: 0, ads: 0, spend_per_day: 0, note: 'Nothing exists for this key; the find step confirms it.' },
    after: { campaigns: 1, ad_groups: ads.length, ads: ads.length, status: 'all paused (DISABLE)', spend_per_day: 0,
      after_turn_on: `${o.currency} ${Math.round(daily * ads.length * 100) / 100} a day for ${days} days, at most ${o.currency} ${ceiling}` },
    approver: approver(),
    requests, turn_on: turnOn, rollback, blockers, checks, skipped, notes,
  };
}

// ---------------------------------------------------------------- the paid pull (TikTok dashboard)
// What the report asks for, and where each answer goes. The dimensions and the date range are verified (TIKTOK-ADS.md
// section 5); the metric names below are not all confirmed there, so they are in this one map: a fix is one line.
const PULL_METRICS = { // unconfirmed: the names in this map, except impressions, clicks, spend, conversion and the video_* ones
  name: 'ad_name', campaign: 'campaign_name', objective: 'objective_type', currency: 'currency', post: 'tiktok_item_id',
  impressions: 'impressions', clicks: 'clicks', spend: 'spend', conversions: 'conversion',
  reach: 'reach', video_views: 'video_play_actions', video_watched_2s: 'video_watched_2s', video_watched_6s: 'video_watched_6s',
  avg_play_s: 'average_video_play', follows: 'follows', profile_visits: 'profile_visits', likes: 'likes', comments: 'comments', shares: 'shares',
};
const PAGE_SIZE = 1000, MAX_PAGES = 50, MAX_DAYS = 30, REPULL_DAYS = 3;
const DAY_MS = 86400000;
const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
const text = v => (v === null || v === undefined || String(v).trim() === '' || String(v).trim() === '-' ? null : String(v).trim());

// One report row as paid.save wants it. A number TikTok leaves out is null; impressions, clicks and spend are the
// columns that cannot be null, so they are 0 only when the report has none of them.
function toDay(r, advertiser) {
  const m = r?.metrics || {};
  const get = k => m[PULL_METRICS[k]];
  const adId = text(r?.dimensions?.ad_id);
  const day = /^\d{4}-\d{2}-\d{2}/.exec(text(r?.dimensions?.stat_time_day) || '')?.[0];
  if (!adId || !day) return null;
  const raw = text(get('objective'));
  const int = k => { const n = numOf(get(k)); return n === null ? null : Math.round(n); };
  const out = {
    platform: 'tiktok', account: String(advertiser), campaign: text(get('campaign')), ad_id: adId, ad_name: text(get('name')),
    platform_objective: raw, objective: canonicalObjective('tiktok', raw), day, impressions: int('impressions') ?? 0, clicks: int('clicks') ?? 0,
    spend: Math.round((numOf(get('spend')) ?? 0) * 100) / 100, currency: text(get('currency'))?.toUpperCase() || null,
    conversions: numOf(get('conversions')), conversion_value: null, pattern: null, post_id: text(get('post')),
    avg_play_s: numOf(get('avg_play_s')),
  };
  for (const k of ['reach', 'video_views', 'video_watched_2s', 'video_watched_6s', 'follows', 'profile_visits', 'likes', 'comments', 'shares']) out[k] = int(k);
  return out;
}

// One advertiser's rows for a date range, every page. A TikTok error code in a 200 answer is an error. The token goes in
// the header only, and no message carries it.
async function pullAdvertiser(token, advertiser, from, to, fetchFn) {
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const q = new URLSearchParams({
      advertiser_id: String(advertiser), report_type: 'BASIC', service_type: 'AUCTION', data_level: 'AUCTION_AD',
      dimensions: JSON.stringify(['ad_id', 'stat_time_day']), metrics: JSON.stringify([...new Set(Object.values(PULL_METRICS))]),
      start_date: from, end_date: to, page: String(page), page_size: String(PAGE_SIZE),
    });
    const res = await fetchFn(`${API}/report/integrated/get/?${q}`, { method: 'GET', headers: { 'Access-Token': token } });
    if (!res.ok) throw new Error(`TikTok Ads report: HTTP ${res.status}.`);
    const body = await res.json();
    if (Number(body?.code) !== 0) throw new Error(`TikTok Ads report: ${body?.code ?? 'no code'} ${String(body?.message ?? '').replaceAll(token, '***').slice(0, 150)}`.trim());
    rows.push(...(body.data?.list || []).map(r => toDay(r, advertiser)).filter(Boolean));
    if (page >= Number(body.data?.page_info?.total_page || 1)) break;
  }
  return rows;
}

// Demo: a few simulated ads for the brand's own videos (so the dashboard has boosted posts), or two with no post when the
// brand has none. Only videos with no real (non-demo) snapshot are used: a demo ad never marks a real video boosted.
// Deterministic; day by day over the window; never touches the network.
function demoDays(brandId, from, to) {
  const vids = all(`SELECT v.video_id FROM tiktok_videos v WHERE v.brand_id = ? AND NOT EXISTS (SELECT 1 FROM metric_snapshots s
    WHERE s.brand_id = v.brand_id AND s.video_id = v.video_id AND s.source IN ('business', 'display')) ORDER BY v.first_seen_at, v.video_id LIMIT 3`, Number(brandId)).map(v => v.video_id);
  const ads = (vids.length ? vids : [null, null]).map((post, i) => ({ id: `demo-${brandId}-${i + 1}`, post, k: i + 1 }));
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAY_MS) {
    for (const a of ads) {
      const imp = 4000 * a.k + ((t / DAY_MS) % 7) * 300, plays = Math.round(imp * 0.45);
      out.push({ platform: 'tiktok', account: 'demo', campaign: 'Demo campaign', ad_id: a.id, ad_name: `Demo ad ${a.k}`, platform_objective: 'APP_PROMOTION',
        objective: canonicalObjective('tiktok', 'APP_PROMOTION'), day: dayOf(t), impressions: imp, clicks: Math.round(imp * 0.012), spend: Math.round(imp * 0.0045 * 100) / 100,
        currency: brandCtx().market.currency, conversions: Math.round(imp * 0.0006), conversion_value: null, pattern: null, post_id: a.post, reach: Math.round(imp * 0.8),
        video_views: plays, video_watched_2s: Math.round(plays * 0.6), video_watched_6s: Math.round(plays * 0.25), avg_play_s: 3.4, follows: Math.round(imp * 0.0004),
        profile_visits: Math.round(imp * 0.003), likes: Math.round(imp * 0.01), comments: Math.round(imp * 0.0008), shares: Math.round(imp * 0.0006) });
    }
  }
  return out;
}

// Pulls a brand's paid ad days from every advertiser of its tiktok_ads connection into paid_ad_days (source 'api'; 'demo' in
// demo mode). The window is `days` back (at most 30, the report's limit), or from 3 days before the latest day already
// stored: those days are pulled again, because TikTok revises them. Ads whose post is one of the brand's videos mark it
// boosted. The connection records the sync; a failure is recorded without the token and thrown.
// The window starts from the latest stored day, so a larger `days` later does not backfill older days.
// Returns { rows (saved), skipped, boosted, advertisers, from, to }; skipped rows make the connection show failing with a reason.
// A brand's pull runs inside that brand (multi-brand plan, PR1f), whoever starts it: the scheduler, a page, a test.
export const pullReport = (brandId, opts) => withBrand(Number(brandId), () => pullReportIn(brandId, opts));
async function pullReportIn(brandId, { days = 28, now = new Date(), fetch: fetchFn = globalThis.fetch } = {}) {
  const conn = connections.getConnection(brandId, 'tiktok_ads');
  if (!enabled(brandId)) throw new Error(NOT_ENABLED);
  const end = new Date(now).getTime();
  const floor = end - (Math.min(Math.max(Math.floor(Number(days)) || 28, 1), MAX_DAYS) - 1) * DAY_MS;
  const source = conn.config.demo === true ? 'demo' : 'api';
  const last = one('SELECT MAX(day) AS d FROM paid_ad_days WHERE brand_id = ? AND platform = ? AND source = ?', Number(brandId), 'tiktok', source)?.d;
  const from = dayOf(last ? Math.max(floor, Date.parse(`${last}T00:00:00Z`) - REPULL_DAYS * DAY_MS) : floor), to = dayOf(end);
  try {
    let rows;
    if (source === 'demo') rows = demoDays(brandId, from, to);
    else {
      const token = connections.secretOf(brandId, 'tiktok_ads');
      if (!token) throw new Error(NOT_ENABLED);
      rows = [];
      for (const adv of conn.config.advertiser_ids || []) rows.push(...await pullAdvertiser(token, adv, from, to, fetchFn));
    }
    const saved = paid.save(rows, { source, brandId });
    const skipped = rows.length - saved;   // rows of an ad id another brand already holds (the unique key has no brand_id)
    // A real video flagged only by demo ad days (an older demo pull named it) is no longer boosted.
    run(`UPDATE tiktok_videos SET boosted = 0 WHERE brand_id = ? AND boosted = 1
      AND video_id IN (SELECT post_id FROM paid_ad_days WHERE brand_id = ? AND platform = 'tiktok' AND source = 'demo')
      AND video_id NOT IN (SELECT post_id FROM paid_ad_days WHERE brand_id = ? AND platform = 'tiktok' AND source != 'demo' AND post_id IS NOT NULL)
      AND EXISTS (SELECT 1 FROM metric_snapshots s WHERE s.brand_id = tiktok_videos.brand_id AND s.video_id = tiktok_videos.video_id AND s.source IN ('business', 'display'))`,
    Number(brandId), Number(brandId), Number(brandId));
    let boosted = 0;
    for (const id of new Set(rows.map(r => r.post_id).filter(Boolean))) boosted += markBoosted(brandId, id);
    if (skipped > 0) {
      connections.recordSync(brandId, 'tiktok_ads', { ok: false, error: `${skipped} ad day${skipped === 1 ? '' : 's'} not saved: the same ad account is connected to another brand.` });
    } else connections.recordSync(brandId, 'tiktok_ads', { ok: true });
    return { rows: saved, skipped, boosted, advertisers: source === 'demo' ? 0 : (conn.config.advertiser_ids || []).length, from, to };
  } catch (e) {
    connections.recordSync(brandId, 'tiktok_ads', { ok: false, error: e.message });
    throw e;
  }
}

// ---------------------------------------------------------------- reports into metric_snapshots
// The metrics asked for, with the names the docs give (TIKTOK-ADS.md section 5).
export const REPORT_METRICS = ['impressions', 'clicks', 'ctr', 'spend', 'conversion', 'cost_per_conversion',
  'video_play_actions', 'video_watched_2s', 'video_watched_6s', 'likes', 'comments', 'shares'];

// Totals per ad from the test's first day to `to`: metric_snapshots keeps running totals, like the Display API pull.
export function reportRequest({ advertiserId, adIds = [], from, to } = {}) {
  return call('GET', '/report/integrated/get/', {
    advertiser_id: advertiserId ? String(advertiserId) : slot('advertiser_id'), report_type: 'BASIC', service_type: 'AUCTION', data_level: 'AUCTION_AD',
    dimensions: ['ad_id'], metrics: REPORT_METRICS, start_date: from, end_date: to,
    filtering: [{ field_name: 'ad_ids', filter_type: 'IN', filter_value: JSON.stringify(adIds.map(String)) }], page: 1, page_size: 1000,
  }, { step: 'report' });
}

// TikTok sends numbers as strings; "-" or an empty value means no data.
const numOf = v => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/,/g, '').trim();
  if (!s || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const intOf = v => { const n = numOf(v); return n === null ? null : Math.round(n); };

// `variantOf` maps an ad_id to the engine's variant id: a function, a Map or a plain object. Rows it does not know
// are skipped, never guessed. CTR and cost per conversion are not stored: lib/evaluate.js works them out.
export function toSnapshots(rows, variantOf) {
  const find = typeof variantOf === 'function' ? variantOf : variantOf instanceof Map ? id => variantOf.get(id) : id => variantOf?.[id];
  const snapshots = [], skipped = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const adId = String(r?.dimensions?.ad_id ?? '').trim();
    const variant = adId ? find(adId) : null;
    if (!variant) { skipped.push(adId || '(no ad_id)'); continue; }
    const m = r.metrics || {};
    snapshots.push({
      variant_id: Number(variant), source: SOURCE, impressions: intOf(m.impressions), views: intOf(m.video_play_actions),
      views_2s: intOf(m.video_watched_2s), likes: intOf(m.likes), comments: intOf(m.comments), shares: intOf(m.shares), saves: null,
      clicks: intOf(m.clicks), results: intOf(m.conversion), spend: numOf(m.spend),
    });
  }
  return { snapshots, skipped };
}

export const SNAPSHOT_COLUMNS = ['variant_id', 'source', 'impressions', 'views', 'views_2s', 'likes', 'comments', 'shares', 'saves', 'clicks', 'results', 'spend'];
export function saveSnapshots(snapshots) {
  return tx(() => snapshots.map(s => Number(run(`INSERT INTO metric_snapshots (brand_id, ${SNAPSHOT_COLUMNS.join(', ')}) VALUES (?, ${SNAPSHOT_COLUMNS.map(() => '?').join(', ')})`,
    B(), ...SNAPSHOT_COLUMNS.map(c => s[c] ?? null)).lastInsertRowid)));
}
