// What generation may have cost this calendar month (UTC), for the monthly cap (lib/production.js startGenerate) and
// the /productions page. At published rates: this token cannot read the real spend, which is in the Cloudflare dashboard.
// - a finished video: its cost; a running one: its estimate;
// - a paid build that gave no video: it was approved and started (it has a Hypit build id), then failed or was
//   interrupted. Cloudflare likely billed the shots that ran, so it counts at its estimate: "may have been charged".
//   Picking it up adds nothing: it is the same build.
// - a video made in two steps (lib/production.js): what its builds gave back (`paid_usd`: the pictures, the clips, the
//   pictures made again) counts in every state; a failed step's estimate keeps only what came back with nothing. While
//   its pictures wait for a yes, its clips are held for it too (`reserved`): a picture is never paid for a video whose
//   clips the month could not pay.
// A production that is generated again, or deleted, would lose what its earlier build cost from the count, so that
// amount is kept in spent_builds first.
import { db, one, run, json, tx } from './db.js';
import { B, currentBrand } from './brand-context.js';
import { unpricedRate } from './trace.js';
import './trends.js';   // trend_scans
import './brand-scan.js';   // brand_scans (its paid part through treg)

db.exec(`CREATE TABLE IF NOT EXISTS spent_builds (
  id INTEGER PRIMARY KEY, production_id INTEGER, build_id TEXT, usd REAL NOT NULL, outcome TEXT NOT NULL,
  approved_at TEXT, kept_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

// A generated production whose paid build ended without a video.
export const mayBeCharged = p => p?.kind === 'generate' && p.status === 'error' && Boolean(p.build_id);

// Other paid work counted under the same cap: the AI pictures (lib/pictures.js), the character swaps
// (lib/character-swap.js). Each source is called fn(monthKey, brandId) and gives { made, charged }, charged being what
// may have been billed for work that never came. With no arguments: this month, every brand (month() below). With them:
// that month ('YYYY-MM', UTC) and that brand only (brandMonth()). inMonth() and brandSql() below build both.
const others = [];
export const countAlso = fn => { others.push(fn); };

// 'YYYY-MM' of a date, UTC: the month the brand cap counts.
export const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);
// A source's month condition, [sql, params]: this month (no key), or the month of `key`. `col` holds CURRENT_TIMESTAMP
// text, or unix seconds when `unix`.
export const inMonth = (col, key, unix = false) => (key === undefined
  ? [`${col} >= ${unix ? "unixepoch('now', 'start of month')" : "datetime('now', 'start of month')"}`, []]
  : monthRange(col, key, unix));
// A half-open range on the raw column, so an index on it can be used: text 'YYYY-MM-01' up to the next month's, or the
// same two moments in unix seconds.
function monthRange(col, key, unix) {
  const [y, m] = key.split('-').map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1)), to = new Date(Date.UTC(y, m, 1));
  return unix ? [`${col} >= ? AND ${col} < ?`, [from.getTime() / 1000, to.getTime() / 1000]]
    : [`${col} >= ? AND ${col} < ?`, [from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)]];
}
// A source's brand condition: `(? IS NULL OR brand_id = ?)` with brandSql(id) as its params; undefined is every brand.
export const brandSql = id => [id ?? null, id ?? null];

// { total, charged, reserved }: everything counted, the part from builds that gave no video, and the clips held for
// pictures that wait for a yes. One total for the machine, every brand: one Cloudflare account pays it, and
// ENGINE_PRODUCE_MONTHLY_USD caps that account. Each brand's own cap is brandMonth() and guard() below.
export function month() {
  const { p, k, o } = media();
  const r = x => Math.round(x * 100) / 100;
  return { total: r(p.made + p.charged + p.reserved + k.made + k.charged + o.made + o.charged), charged: r(p.charged + k.charged + o.charged), reserved: r(p.reserved) };
}

// The paid media of a month: productions, kept builds and the other sources. No arguments: this month, every brand.
// The productions table is made by lib/production.js; a process that asks the cap without it (a script that only calls
// ask()) and a database that never had it have no productions to count.
let haveProductions = false;
const productionsTable = () => (haveProductions ||= Boolean(one(`SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'productions'`)));
function media(key, brandId) {
  const [when, at] = inMonth('approved_at', key);
  const p = !productionsTable() ? { made: 0, charged: 0, reserved: 0 } : one(`SELECT /* every brand */
      COALESCE(SUM(CASE WHEN status = 'done' THEN cost_usd WHEN status = 'running' THEN estimate_usd + COALESCE(paid_usd, 0) ELSE COALESCE(paid_usd, 0) END), 0) AS made,
      COALESCE(SUM(CASE WHEN status = 'error' AND build_id IS NOT NULL THEN estimate_usd ELSE 0 END), 0) AS charged,
      COALESCE(SUM(CASE WHEN status = 'pictures' THEN COALESCE(estimate_usd, 0) ELSE 0 END), 0) AS reserved
    FROM productions WHERE kind = 'generate' AND ${when} AND (? IS NULL OR brand_id = ?)`, ...at, ...brandSql(brandId));
  const k = one(`SELECT /* every brand */ COALESCE(SUM(CASE WHEN outcome = 'done' THEN usd ELSE 0 END), 0) AS made,
      COALESCE(SUM(CASE WHEN outcome = 'done' THEN 0 ELSE usd END), 0) AS charged FROM spent_builds
    WHERE ${when} AND (? IS NULL OR brand_id = ?)`, ...at, ...brandSql(brandId));
  const o = others.map(fn => fn(key, brandId)).reduce((a, x) => ({ made: a.made + x.made, charged: a.charged + x.charged }), { made: 0, charged: 0 });
  return { p, k, o };
}

// ---------------------------------------------------------------- the brand cap
// The only spend cap per brand (ENGINE_PRODUCE_MONTHLY_USD above stays the machine's own). It counts, for one brand and
// one UTC month: text, the Claude calls (generations; a call with no price counts at the highest rate listed,
// lib/trace.js unpricedRate); media, the paid builds, pictures and swaps above; trend, the treg data: the trend searches
// (trend_scans) and the paid part of the brand scans (brand_scans.cost_usd, 25 Nov 2026).
// The cap is brands.monthly_cap_usd; a brand without one (0: the column is NOT NULL) uses DEFAULT_CAP. The warn share
// and the sub-caps are brand_settings keys. guard() below is the check, and every paid call asks it first: text
// (claude/client.js ask, kb-pick.js pick), media (production.js, pictures.js, character-swap.js) and trend (trends.js).
// This is the one spend cap for the whole product: new paid work calls guard() too.
const WARN_KEY = 'spend_warn_share';
const ADS_CAP_KEY = 'ads_cap_usd';   // phase 3, PR D: the brand's second cap, for ads (none until the owner sets one)
const SUBCAPS_KEY = 'spend_subcaps';
export const DEFAULT_CAP = 200;   // USD a month, for a brand with no monthly_cap_usd (product ruling)
export const DEFAULT_WARN_SHARE = 0.8;
export const DEFAULT_SUBCAPS = Object.freeze({ trend: 25 });
const KINDS = ['text', 'media', 'trend'];

// { total, parts: { text, media, trend }, unpriced: { calls, usd } } for one brand and month.
export function brandMonth(brandId = B(), key = monthKey()) {
  const [gWhen, gAt] = inMonth('created_at', key);
  const g = one(`SELECT COALESCE(SUM(cost_usd), 0) AS priced, COUNT(*) - COUNT(cost_usd) AS calls,
      COALESCE(SUM(CASE WHEN cost_usd IS NULL THEN input_tokens END), 0) AS input,
      COALESCE(SUM(CASE WHEN cost_usd IS NULL THEN output_tokens END), 0) AS output
    FROM generations WHERE brand_id = ? AND ${gWhen}`, brandId, ...gAt);
  const rate = unpricedRate();
  const unpriced = { calls: g.calls, usd: g.input * rate.input + g.output * rate.output };
  const { p, k, o } = media(key, brandId);
  const [tWhen, tAt] = inMonth('created_at', key, true);
  const [sWhen, sAt] = inMonth('created_at', key);
  const trend = one(`SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM trend_scans WHERE brand_id = ? AND ${tWhen}`, brandId, ...tAt).usd
    + one(`SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM brand_scans WHERE brand_id = ? AND ${sWhen}`, brandId, ...sAt).usd;
  const parts = { text: g.priced + unpriced.usd, media: p.made + p.charged + p.reserved + k.made + k.charged + o.made + o.charged, trend };
  return { total: parts.text + parts.media + parts.trend, parts, unpriced };
}

// ---------------------------------------------------------------- the ads cap (phase 3, PR D)
// The ad spend of a brand's month: the ad arms of its experiments (vetto_save_day, typed or pulled) and the days of its
// ads imported from Ads Manager (lib/paid.js), demo rows left out. It counts in the brand's month, apart from the
// generation cap above (an ad is paid to TikTok or Meta, not to Vetto's providers), against the ads cap when one is set.
// Vetto launches nothing past the ads cap (lib/ad-launch.js).
const has = t => Boolean(one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", t));
export function adsMonth(brandId = B(), key = monthKey()) {
  const from = `${key}-01`, to = nextMonth(key);
  const arms = has('experiment_days') ? one(`SELECT COALESCE(SUM(d.spend), 0) AS usd FROM experiment_days d JOIN experiment_arms a ON a.id = d.arm_id AND a.brand_id = d.brand_id
    WHERE d.brand_id = ? AND a.kind = 'ad' AND d.day >= ? AND d.day < ?`, brandId, from, to).usd : 0;
  const imported = has('paid_ad_days') ? one(`SELECT COALESCE(SUM(spend), 0) AS usd FROM paid_ad_days WHERE brand_id = ? AND source != 'demo' AND day >= ? AND day < ?`,
    brandId, from, to).usd : 0;
  // One ad counted once (phase 6, fix F1): an ad arm that names its imported ad (experiment_arms.ad_key, "platform:ad
  // id") and that ad's imported row of the same day are the same money. Of the two, the larger counts: the smaller is
  // taken off (a + b - min = max). The arms naming one ad are summed first, so nothing is taken off twice. An arm that
  // names no ad is not known to be any imported ad, and both keep counting: the cap never undercounts.
  const sameAd = has('experiment_days') && has('paid_ad_days') && hasCol('experiment_arms', 'ad_key') ? one(`SELECT COALESCE(SUM(MIN(x.usd, p.spend)), 0) AS usd FROM
      (SELECT a.ad_key, d.day, SUM(COALESCE(d.spend, 0)) AS usd FROM experiment_days d JOIN experiment_arms a ON a.id = d.arm_id AND a.brand_id = d.brand_id
        WHERE d.brand_id = ? AND a.kind = 'ad' AND a.ad_key IS NOT NULL AND d.day >= ? AND d.day < ? GROUP BY a.ad_key, d.day) x
      JOIN paid_ad_days p ON p.brand_id = ? AND p.source != 'demo' AND p.platform || ':' || p.ad_id = x.ad_key AND p.day = x.day`,
  brandId, from, to, brandId).usd : 0;
  return { total: arms + imported - sameAd, parts: { experiments: arms, imported, same_ad: sameAd } };
}
const hasCol = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c);
const nextMonth = key => { const [y, m] = key.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; };
// The ads cap in USD a month, or null (none).
export function adsCap(brandId = B()) {
  const raw = one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', brandId, ADS_CAP_KEY)?.value;
  const v = Number(raw);
  return raw !== undefined && raw !== null && raw !== '' && Number.isFinite(v) && v >= 0 ? v : null;
}
// Before Vetto launches ads worth up to `usd` (its ceiling): throws SpendCapError('ads') when the month's ad spend and
// this would pass the ads cap. No cap: nothing stops here.
export function guardAds(usd, brandId = currentBrand()?.id) {
  if (brandId === null || brandId === undefined) return;
  const cap = adsCap(brandId);
  if (cap === null) return;
  const spent = adsMonth(brandId).total;
  if (spent + Number(usd || 0) > cap + 1e-9) throw new SpendCapError('ads', spent, cap, Number(usd || 0));
}

const setting = (brandId, key) => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', brandId, key)?.value;
const validShare = x => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1;
const validUsd = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;

// { cap, warnShare, subcaps: { trend } }. A stored value that does not validate reads as its default; no cap is DEFAULT_CAP.
export function limits(brandId = B()) {
  const own = Number(one('SELECT monthly_cap_usd AS cap FROM brands WHERE id = ?', brandId)?.cap);
  const cap = Number.isFinite(own) && own > 0 ? own : DEFAULT_CAP;
  const share = Number(setting(brandId, WARN_KEY));
  const stored = json(setting(brandId, SUBCAPS_KEY), {}) || {};
  const subcaps = { ...DEFAULT_SUBCAPS };
  for (const k of Object.keys(DEFAULT_SUBCAPS)) if (stored[k] === null || validUsd(stored[k])) subcaps[k] = stored[k];
  return { cap, warnShare: validShare(share) ? share : DEFAULT_WARN_SHARE, subcaps };
}

// Sets what is given: cap (USD > 0, or null for the default, DEFAULT_CAP), warnShare (0 < x ≤ 1), subcaps ({ trend: USD ≥ 0,
// or null for none }). Throws RangeError before writing anything when a value does not validate.
export function setLimits(brandId, { cap, warnShare, subcaps, adsCap: ads } = {}) {
  if (ads !== undefined && ads !== null && !validUsd(ads)) throw new RangeError(`The ads cap must be $0 or more, or empty for none: ${ads}`);
  if (cap === 0) throw new RangeError(`A brand cap of 0 is not allowed. Leave the field empty for the default, $${DEFAULT_CAP}.`);
  if (cap !== undefined && cap !== null && !validUsd(cap)) throw new RangeError(`The brand cap must be above $0, or empty for the default: ${cap}`);
  if (warnShare !== undefined && !validShare(warnShare)) throw new RangeError(`The warn share must be above 0 and at most 1: ${warnShare}`);
  if (subcaps !== undefined) {
    if (!subcaps || typeof subcaps !== 'object') throw new RangeError('The sub-caps must be an object.');
    for (const [k, v] of Object.entries(subcaps)) {
      if (!(k in DEFAULT_SUBCAPS)) throw new RangeError(`Not a sub-cap: ${k}`);
      if (v !== null && !validUsd(v)) throw new RangeError(`The ${k} sub-cap must be $0 or more, or none: ${v}`);
    }
  }
  tx(() => {
    if (cap !== undefined) run('UPDATE brands SET monthly_cap_usd = ? WHERE id = ?', cap ?? DEFAULT_CAP, brandId);
    const put = (key, value) => run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?)
      ON CONFLICT (brand_id, key) DO UPDATE SET value = excluded.value`, brandId, key, value);
    if (warnShare !== undefined) put(WARN_KEY, String(warnShare));
    if (subcaps !== undefined) put(SUBCAPS_KEY, JSON.stringify({ ...limits(brandId).subcaps, ...subcaps }));
    if (ads !== undefined) {
      if (ads === null) run('DELETE FROM brand_settings WHERE brand_id = ? AND key = ?', brandId, ADS_CAP_KEY);
      else put(ADS_CAP_KEY, String(ads));
    }
  });
}

// ok, warn (at warnShare of the cap) or over (at the cap); no cap is ok. A cent's float noise does not change a level.
const level = (spent, cap, share) => (cap === null || cap === undefined ? 'ok'
  : spent >= cap - 1e-9 ? 'over' : spent >= cap * share - 1e-9 ? 'warn' : 'ok');

// { level, month, limits, sub: { trend: { spent, cap, level } }, ads: { spent, parts, cap, level } } for this month.
export function status(brandId = B()) {
  const m = brandMonth(brandId);
  const l = limits(brandId);
  const a = adsMonth(brandId), ac = adsCap(brandId);
  return {
    level: level(m.total, l.cap, l.warnShare), month: m, limits: l,
    sub: { trend: { spent: m.parts.trend, cap: l.subcaps.trend, level: level(m.parts.trend, l.subcaps.trend, l.warnShare) } },
    ads: { spent: a.total, parts: a.parts, cap: ac, level: level(a.total, ac, l.warnShare) },
  };
}

// kind: the cap that stops the call, 'brand', 'ads' or 'trend'. spent, cap and usd (the call's estimate) in USD. At the
// cap it says the cap is reached; under it, that this call is over what is left (proof of phase 4, 8 Dec 2026).
export class SpendCapError extends Error {
  constructor(kind, spent, cap, usd = 0) {
    const name = kind === 'trend' ? 'Trend data cap' : kind === 'ads' ? 'Ads cap' : 'Spend cap';
    const whose = kind === 'trend' ? '' : ' for this brand';
    const reached = spent >= cap - 1e-9;
    const head = reached ? `${name} reached${whose}: $${spent.toFixed(2)} of $${cap.toFixed(2)} this month`
      : `This call (~$${Number(usd).toFixed(2)}) is over what is left of the ${name.toLowerCase()}${whose}: $${(cap - spent).toFixed(2)} of $${cap.toFixed(2)} left this month`;
    super(`${head}. Raise it in Stage → Spend.`);
    this.name = 'SpendCapError';
    Object.assign(this, { kind, spent, cap, usd: Number(usd) || 0, reached });
  }
}

// Before paid work for a brand: throws SpendCapError when it may not run. text stops at the cap; media stops when its
// planned cost would pass it; trend stops at the cap, past it with its cost, and at the trend sub-cap. Machine work, with
// no brand (generations.brand_id NULL), is not capped here.
export function guard(kind, usd = 0, brandId = currentBrand()?.id) {
  if (!KINDS.includes(kind)) throw new TypeError(`Not a spend kind: ${kind}`);
  if (!validUsd(usd)) throw new RangeError(`A planned cost must be $0 or more: ${usd}`);
  if (brandId === null || brandId === undefined) return;
  const m = brandMonth(brandId);
  const l = limits(brandId);
  const eps = 1e-9;
  if (l.cap !== null) {
    const over = kind === 'text' ? m.total >= l.cap - eps
      : kind === 'media' ? m.total + usd > l.cap + eps
        : m.total >= l.cap - eps || m.total + usd > l.cap + eps;
    if (over) throw new SpendCapError('brand', m.total, l.cap, usd);
  }
  const sub = l.subcaps.trend;
  if (kind === 'trend' && sub !== null && (m.parts.trend >= sub - eps || m.parts.trend + usd > sub + eps)) {
    throw new SpendCapError('trend', m.parts.trend, sub, usd);
  }
}

// Before a production's row stops showing its last build (generated again, or deleted): keep what that build cost.
// `deleting` also keeps what the earlier steps of a video in two steps paid, which a finished one counts in its cost.
export function keep(p, { deleting = false } = {}) {
  if (p?.kind !== 'generate') return;
  const usd = p.status === 'done' ? p.cost_usd : mayBeCharged(p) ? p.estimate_usd : null;
  if (usd) {
    run('INSERT INTO spent_builds (brand_id, production_id, build_id, usd, outcome, approved_at) VALUES (?, ?, ?, ?, ?, ?)',
      B(), p.id, p.build_id, usd, p.status === 'done' ? 'done' : 'failed', p.approved_at);
  }
  if (deleting && p.status !== 'done' && Number(p.paid_usd) > 0) {
    run('INSERT INTO spent_builds (brand_id, production_id, build_id, usd, outcome, approved_at) VALUES (?, ?, ?, ?, ?, ?)', B(), p.id, null, Number(p.paid_usd), 'done', p.approved_at);
  }
}
