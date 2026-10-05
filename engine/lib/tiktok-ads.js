// TikTok Ads in plan-only mode (system/TIKTOK-ADS.md; system/INTEGRATION-PLAN.md phase C and open decision 2).
// From an ad set's first split test (lib/claude.js cleanAds: plan.first) and the unit's finished pieces (lib/ads.js unit),
// it builds the exact API for Business requests: one campaign, one ad group per ad with equal daily budgets, and one
// Spark Ad per ad on its piece's TikTok post. It returns them as a dry-run plan and sends nothing.
// The plan keeps the paid-publishing contract (system/CONTENT-BRAIN.md section 8, the novoads row): every create is
// paused, a find step comes first and a read-back comes before anything is turned on. It carries the before and after,
// the budget ceiling, the approver, an idempotency key and the rollback. Turning on is a separate step with its own approval.
// A field the docs did not confirm carries a check (TIKTOK-ADS.md section 8). Values that only exist later (the ids TikTok
// returns, the post codes, the app id) are {{slots}}.
// The report mapper turns /report/integrated/get/ rows into metric_snapshots rows with source 'tiktok_ads'.
// Real sending needs the server move and an approved TikTok Ads app: send and pullReport throw until then.
import crypto from 'node:crypto';
import { one, run, tx } from './db.js';

export const API = 'https://business-api.tiktok.com/open_api/v1.3';
export const NOT_ENABLED = 'Not enabled: needs the server and an approved TikTok Ads app';
export const SOURCE = 'tiktok_ads';
// An ad group's daily budget must be above 20 USD (TIKTOK-ADS.md section 4). The minimum in euros is not documented.
export const MIN_DAILY = 20;
const envNum = (k, d) => (Number(process.env[k]) > 0 ? Number(process.env[k]) : d);
export const DEFAULTS = {
  daily: envNum('ENGINE_TIKTOK_ADS_DAILY', 25), days: envNum('ENGINE_TIKTOK_ADS_DAYS', 7), cap: envNum('ENGINE_TIKTOK_ADS_CAP', 400),
  currency: 'EUR', identity: process.env.ENGINE_TIKTOK_ADS_IDENTITY || 'AUTH_CODE',
};
export const IDENTITIES = ['AUTH_CODE', 'TT_USER', 'BC_AUTH_TT'];
export const enabled = () => false;

const slot = name => `{{${name}}}`;
const call = (method, path, payload, extra = {}) => ({ method, path, url: API + path, [method === 'GET' ? 'query' : 'body']: payload, ...extra });

// The ad set's objective, as the API names it. "sign-ups" in the app has no confirmed optimisation event yet.
const OBJECTIVES = {
  'app installs': {
    campaign: { objective_type: 'APP_PROMOTION', app_promotion_type: 'APP_INSTALL' },
    adgroup: { app_id: slot('app_id'), optimization_goal: 'INSTALL', billing_event: 'OCPM' },
  },
  'sign-ups': {
    campaign: { objective_type: 'APP_PROMOTION', app_promotion_type: 'APP_INSTALL' },
    adgroup: { app_id: slot('app_id'), optimization_goal: 'IN_APP_EVENT', optimization_event: slot('sign-up event'), billing_event: 'OCPM' },
    check: 'sign-ups: the optimisation goal and the in-app sign-up event are not confirmed in the docs',
  },
  traffic: {
    campaign: { objective_type: 'TRAFFIC' },
    adgroup: { optimization_goal: 'CLICK', billing_event: 'CPC' },
    ad: { landing_page_url: slot('landing page with UTM') },
  },
};
// The suggestion's button (lib/claude.js AD_CTAS), as the API's call_to_action. The enum names are to check.
export const CTA = { Download: 'DOWNLOAD_NOW', 'Install now': 'INSTALL_NOW', 'Sign up': 'SIGN_UP', 'Order now': 'ORDER_NOW', 'Learn more': 'LEARN_MORE' };

// A piece's TikTok post id. Today a production keeps only its draft's publish_id, so this is null until the post id
// has a place (TIKTOK-ADS.md section 8). Whether the Display API id is the tiktok_item_id is still to check.
export const postIdOf = p => (p?.tiktok_video_id ? String(p.tiktok_video_id) : null);

// The admin approves every spend, logged in with their own password (lib/auth.js requireOwnLogin).
const approver = () => ({ role: 'admin', name: one(`SELECT name FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`)?.name || null, login: 'own password' });

// "YYYY-MM-DD HH:MM:SS", the API's time format; the time zone is the ad account's (to check).
const stamp = d => `${d.toISOString().slice(0, 10)} 00:00:00`;
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

// The same unit, set, ads, posts, budget and days give the same key; a different budget or post gives a new one.
export const keyOf = parts => `fm-${crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 12)}`;

// `u` is lib/ads.js unit(); `set` is an ad_suggestions row with its data parsed ({ id, data: { ads, plan } }).
// Options: daily (per ad group), days, cap (the most this plan may spend), currency, identity, start (a Date), advertiserId.
export function build(u, set, opts = {}) {
  const o = { ...DEFAULTS, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined && v !== null && v !== '')) };
  const daily = Math.round(Number(o.daily) * 100) / 100;
  const days = Math.max(1, Math.round(Number(o.days)));
  const identity = IDENTITIES.includes(o.identity) ? o.identity : 'AUTH_CODE';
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
    ads.push({ n, a, piece, post });
  }
  if (!first.length) blockers.push('The ad set has no first split test.');
  else if (ads.length < 2) blockers.push(`A split test needs 2 Spark Ads; this one has ${ads.length}.`);

  const objectives = [...new Set(ads.map(x => x.a.objective))];
  const objective = objectives[0] || 'app installs';
  if (objectives.length > 1) blockers.push(`One split test needs one objective; these ads have ${objectives.join(' and ')}.`);
  const obj = OBJECTIVES[objective] || OBJECTIVES['app installs'];
  if (obj.check) checks.push(obj.check);
  if (daily <= MIN_DAILY) blockers.push(`The daily budget per ad group must be above ${MIN_DAILY}; it is ${daily}.`);

  const ceiling = Math.round(daily * ads.length * days * 100) / 100;
  if (ceiling > o.cap) blockers.push(`The ceiling (${o.currency} ${ceiling}) is above the cap (${o.currency} ${o.cap}).`);

  const key = keyOf({ unit: u.id, set: set?.id ?? null, ads: ads.map(x => [x.n, x.piece.id, x.post]), daily, days, objective, identity });
  const name = `FeedMe · unit ${u.id} · set ${set?.id ?? '-'} · ${key}`;
  const start = o.start instanceof Date ? o.start : addDays(new Date(), 1);

  const requests = [];
  // 1. Find: a campaign with this key in its name means the plan already ran. Never create twice; there is no retry.
  requests.push(call('GET', '/campaign/get/', { advertiser_id: advertiser, filtering: { campaign_name: name } }, {
    step: 'find', note: 'Stop if a campaign with this name exists: the plan already ran. The key is in the name because no idempotency field was found.',
  }));
  // 2. Post codes, for AUTH_CODE only: each creator's code is applied once and gives the identity for its post.
  if (identity === 'AUTH_CODE') {
    for (const x of ads) {
      requests.push(call('POST', '/tt_video/authorize/', { advertiser_id: advertiser, auth_code: slot(`post code of piece #${x.piece.id}`) }, {
        step: 'authorize', ad: x.n, note: `The post code from TikTok (the post → ⋯ → Ad settings → Generate) for piece #${x.piece.id}.`,
        check: 'the path of "Apply an authorization code" is not confirmed',
      }));
    }
  }
  // 3. The campaign: no campaign budget, so each ad group keeps its own equal budget.
  requests.push(call('POST', '/campaign/create/', {
    advertiser_id: advertiser, campaign_name: name, ...obj.campaign, budget_mode: 'BUDGET_MODE_INFINITE', operation_status: 'DISABLE',
  }, { step: 'create', note: 'Paused. The campaign is the master switch: nothing under it runs while it is paused.',
    check: 'operation_status on create and BUDGET_MODE_INFINITE are not confirmed' }));
  // 4. One ad group per ad, equal daily budgets, the Netherlands, TikTok only, for the test's days.
  ads.forEach((x, k) => requests.push(call('POST', '/adgroup/create/', {
    advertiser_id: advertiser, campaign_id: slot('campaign_id'), adgroup_name: `${name} · ad ${x.n}`,
    placement_type: 'PLACEMENT_TYPE_NORMAL', placements: ['PLACEMENT_TIKTOK'], location_ids: [slot('location id of the Netherlands')],
    budget_mode: 'BUDGET_MODE_DAY', budget: daily, schedule_type: 'SCHEDULE_START_END',
    schedule_start_time: stamp(start), schedule_end_time: stamp(addDays(start, days)),
    ...obj.adgroup, bid_type: 'BID_TYPE_NO_BID', pacing: 'PACING_MODE_SMOOTH', operation_status: 'DISABLE',
  }, { step: 'create', ad: x.n, ref: `adgroup_id ${k + 1}`, note: `Ad ${x.n}: ${x.a.test.variable} against ${x.a.test.against}, equal budget.`,
    check: 'placements, schedule format and time zone, bid and pacing values are not confirmed' })));
  // 5. One Spark Ad per ad group, on the piece's post. A Spark Ad shows the post's own caption: no ad_text is sent.
  ads.forEach((x, k) => {
    const creative = {
      ad_name: `${name} · ad ${x.n} · piece ${x.piece.id}`, identity_type: identity,
      identity_id: identity === 'AUTH_CODE' ? slot(`identity_id from the post code of piece #${x.piece.id}`) : slot('identity_id of the FeedMe account'),
      ...(identity === 'BC_AUTH_TT' ? { identity_authorized_bc_id: slot('Business Center id') } : {}),
      ad_format: 'SINGLE_VIDEO', tiktok_item_id: x.post || slot(`post id of piece #${x.piece.id}`),
      call_to_action: CTA[x.a.cta_button] || 'LEARN_MORE', ...(obj.ad || {}),
    };
    requests.push(call('POST', '/ad/create/', { advertiser_id: advertiser, adgroup_id: slot(`adgroup_id ${k + 1}`), creatives: [creative], operation_status: 'DISABLE' }, {
      step: 'create', ad: x.n, note: `Ad ${x.n}, hook "${x.a.hook}". The post's caption is the ad text; the suggested primary text is not sent.`,
      check: 'the creatives list, operation_status on create and the call_to_action names are not confirmed',
    }));
  });
  // 6. Read back: everything paused, the budgets equal, the posts the ones planned. Only then may someone turn it on.
  requests.push(call('GET', '/campaign/get/', { advertiser_id: advertiser, filtering: { campaign_ids: [slot('campaign_id')] } }, { step: 'read', note: 'Expect operation_status DISABLE.' }));
  requests.push(call('GET', '/adgroup/get/', { advertiser_id: advertiser, filtering: { campaign_ids: [slot('campaign_id')] } }, { step: 'read', note: `Expect ${ads.length} ad groups, each ${o.currency} ${daily} a day, all DISABLE.` }));
  requests.push(call('GET', '/ad/get/', { advertiser_id: advertiser, filtering: { campaign_ids: [slot('campaign_id')] } }, { step: 'read', note: `Expect ${ads.length} ads with the planned tiktok_item_id, all DISABLE.` }));

  const ids = { campaign_ids: [slot('campaign_id')] };
  const statusCheck = 'the status update paths are not confirmed';
  const turnOn = [
    call('POST', '/ad/status/update/', { advertiser_id: advertiser, ad_ids: ads.map((x, k) => slot(`ad_id ${k + 1}`)), operation_status: 'ENABLE' }, { step: 'turn on', check: statusCheck }),
    call('POST', '/adgroup/status/update/', { advertiser_id: advertiser, adgroup_ids: ads.map((x, k) => slot(`adgroup_id ${k + 1}`)), operation_status: 'ENABLE' }, { step: 'turn on', check: statusCheck }),
    call('POST', '/campaign/status/update/', { advertiser_id: advertiser, ...ids, operation_status: 'ENABLE' }, { step: 'turn on', note: 'Last: spending starts here.', check: statusCheck }),
  ];
  const rollback = [
    call('POST', '/campaign/status/update/', { advertiser_id: advertiser, ...ids, operation_status: 'DISABLE' }, { step: 'rollback', note: 'Stops all spend at once.', check: statusCheck }),
    call('POST', '/campaign/status/update/', { advertiser_id: advertiser, ...ids, operation_status: 'DELETE' }, { step: 'rollback', note: 'Only when it never ran; a campaign that spent stays paused for its report.', check: 'DELETE as a status value is not confirmed' }),
  ];
  for (const r of [...requests, ...turnOn, ...rollback]) if (r.check && !checks.includes(r.check)) checks.push(r.check);
  checks.push('whether the Display API video id is the tiktok_item_id');

  return {
    dry_run: true, sends: false, enabled: enabled(), key, name, unit: u.id, set: set?.id ?? null,
    test: { ads: ads.map(x => x.n), why: set?.data?.plan?.why || '', variables: ads.map(x => `ad ${x.n}: ${x.a.test.variable} on ${x.a.test.metric}`) },
    objective, identity,
    budget: { currency: o.currency, daily_per_ad_group: daily, ad_groups: ads.length, days, ceiling, cap: o.cap, within_cap: ceiling <= o.cap },
    before: { campaigns: 0, ad_groups: 0, ads: 0, spend_per_day: 0, note: 'Nothing exists for this key; the find step confirms it.' },
    after: { campaigns: 1, ad_groups: ads.length, ads: ads.length, status: 'all paused (DISABLE)', spend_per_day: 0,
      after_turn_on: `${o.currency} ${Math.round(daily * ads.length * 100) / 100} a day for ${days} days, at most ${o.currency} ${ceiling}` },
    approver: approver(),
    requests, turn_on: turnOn, rollback, blockers, checks, skipped, notes,
  };
}

// Sending waits for the server and an approved app. The plan is the only output until then.
export function send() { throw new Error(NOT_ENABLED); }
export function pullReport() { throw new Error(NOT_ENABLED); }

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
  return tx(() => snapshots.map(s => Number(run(`INSERT INTO metric_snapshots (${SNAPSHOT_COLUMNS.join(', ')}) VALUES (${SNAPSHOT_COLUMNS.map(() => '?').join(', ')})`,
    ...SNAPSHOT_COLUMNS.map(c => s[c] ?? null)).lastInsertRowid)));
}
