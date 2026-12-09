// Paid ads, measured: what did the creative do, in the place it ran, against a fair benchmark? After the Creative
// Measurement System of github.com/raneqbarber/creative-diversity-audit (MIT, Raneq Barber): reference/metric-system.md
// for the formulas and thresholds, ad-objective-map.md for the objectives, evidence-standards.md for the words and the
// benchmark-leakage rules. The reference is prompt-only; this is Vetto's reading of it, as pure functions with no
// database: lib/paid.js reads the rows and the setting, routes/paid.js shows the result.
// - Layer 1, from impressions, clicks, spend and a benchmark: CAS, CDV, CSR, CCE, CFC.
// - Layer 2, the same rows cut by spend: SSS, IQP. Layer 2.5, the history: CBR, CLS (the lifecycle stage), POR.
// - Layer 3, modelled with its confidence (PCS), and the actuals once conversions come: mConv, mCPA, mRM, CVLS, CPALS, ROASL.
// - The portfolio: CFR per ad, CCR per account, DSC, and PWDS with the variety score (CDS) of lib/variety.js, never guessed.
// Every metric is { value, why }: under its minimum the value is null and `why` says what is missing, so a page says
// "not enough data yet" instead of a number. The thresholds are the reference's v1 defaults, not laws.
// What comes out is observation, not proof: the words never say "proven" or "caused". A queue is a proposal the team
// accepts or rejects; nothing here launches, pauses or spends.

export const PLATFORMS = { tiktok: 'TikTok', meta: 'Meta' };
export const OBJECTIVES = { awareness: 'Awareness', traffic: 'Traffic', engagement: 'Engagement', leads: 'Leads', sales: 'Sales', app: 'App' };
export const UNMAPPED = 'unmapped';

// ad-objective-map.md, for the platforms Vetto runs ads on (the reference also maps LinkedIn, Google, Pinterest and
// Snapchat: add them here when Vetto runs ads there). The keys are the platforms' codes; a name as Ads Manager shows it
// ("App promotion") is read as its code (APP_PROMOTION). Meta's outcome names without OUTCOME_ are listed on their own,
// so nothing is matched by a guess. An objective that is not here is 'unmapped': reported, and kept out of benchmarks.
const MAP = {
  meta: {
    OUTCOME_AWARENESS: 'awareness', OUTCOME_TRAFFIC: 'traffic', OUTCOME_ENGAGEMENT: 'engagement', OUTCOME_LEADS: 'leads',
    OUTCOME_SALES: 'sales', OUTCOME_APP_PROMOTION: 'app',
    REACH: 'awareness', BRAND_AWARENESS: 'awareness', LINK_CLICKS: 'traffic', CONVERSIONS: 'sales', CATALOG_SALES: 'sales',
    LEAD_GENERATION: 'leads', VIDEO_VIEWS: 'engagement', POST_ENGAGEMENT: 'engagement',
    AWARENESS: 'awareness', TRAFFIC: 'traffic', ENGAGEMENT: 'engagement', LEADS: 'leads', SALES: 'sales', APP_PROMOTION: 'app',
  },
  tiktok: {
    REACH: 'awareness', TRAFFIC: 'traffic', VIDEO_VIEWS: 'engagement', ENGAGEMENT: 'engagement', COMMUNITY_INTERACTION: 'engagement',
    LEAD_GENERATION: 'leads', CONVERSIONS: 'sales', WEB_CONVERSIONS: 'sales', PRODUCT_SALES: 'sales', APP_PROMOTION: 'app',
  },
};
export const objectiveCode = raw => String(raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
export const canonicalObjective = (platform, raw) => MAP[platform]?.[objectiveCode(raw)] || UNMAPPED;

// The meaningful exposure per platform (CFR, SSS, CBR): under it, an ad that does badly is Emerging, not tired. The
// reference gives dollars; here it is the account's currency. v1 defaults, to replace with the account's own point of
// stability once it has the history.
export const EXPOSURE = { tiktok: { impressions: 20000, spend: 300 }, meta: { impressions: 10000, spend: 250 } };
export const exposed = (platform, t) => {
  const e = EXPOSURE[platform];
  return Boolean(e && (t.impressions >= e.impressions || t.spend >= e.spend));
};
const n0 = x => Math.round(x).toLocaleString('en');
export const exposureText = platform => {
  const e = EXPOSURE[platform];
  return e ? `${PLATFORMS[platform]}: ${n0(e.impressions)} impressions or ${n0(e.spend)} spent` : 'no exposure threshold for this platform';
};

// The minimum each metric needs. Under it the metric says what is missing instead of giving a number.
export const MIN = {
  impressions: 1000,   // CAS: a click rate on fewer impressions is noise
  clicks: 30,          // the cost metrics (CDV, CSR, CCE, CFC) and the modelled conversions
  conversions: 10,     // the actuals (CVLS, CPALS, ROASL)
  stopped: 3,          // days with no spend, before the day it is read, after which an ad is stopped
  days: 3,             // SSS and CBR: days with spend, so that the windows are different days
  peers: 2,            // CFR's peer median: other ads on the same platform and objective
  ccrAds: 3,           // CCR: ads with spend in the account
  ccrKnown: 0.6,       // CCR: the share of the spend whose pattern is known
  // An account benchmark: other ads of the same platform and objective, on the days before the ad started.
  bench: { ads: 3, impressions: 10000, clicks: 300, conversions: 30 },
};
// How much a benchmark is worth in PCS. The reference also has 0.80 (the account, all objectives pooled) and 0.60 (an
// industry benchmark); Vetto never pools objectives and has no industry numbers, so it uses the two ends.
export const BFS = { account: 1, default: 0.4 };

const yes = value => ({ value, why: null });
export const notEnough = why => ({ value: null, why });
const known = v => v !== null && v !== undefined && Number.isFinite(Number(v));
const sumOf = (days, k) => days.reduce((n, d) => n + (Number(d[k]) || 0), 0);
const div = (a, b) => (known(a) && b > 0 ? a / b : null);
export function median(values) {
  const a = values.filter(known).map(Number).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = (a.length - 1) / 2;
  return (a[Math.floor(m)] + a[Math.ceil(m)]) / 2;
}

// ---------------------------------------------------------------- an ad's numbers
// An ad: { key, platform, ad_id, name, account, campaign, objective, platform_objective, objectiveChanged, pattern,
// start, end, days: [{ day, impressions, clicks, spend, conversions, value }] } with its days in order (lib/paid.js ads).
// Conversions and their value are unknown (null) unless a row has them: unknown is not 0.
export function totals(days) {
  const has = k => days.some(d => known(d[k]));
  return { days: days.length, impressions: sumOf(days, 'impressions'), clicks: sumOf(days, 'clicks'), spend: sumOf(days, 'spend'),
    conversions: has('conversions') ? sumOf(days, 'conversions') : null, value: has('value') ? sumOf(days, 'value') : null,
    from: days[0]?.day ?? null, to: days[days.length - 1]?.day ?? null };
}
export const rates = t => ({
  ctr: div(t.clicks, t.impressions), cpc: div(t.spend, t.clicks), cvr: t.conversions === null ? null : div(t.conversions, t.clicks),
  cpa: t.conversions === null ? null : div(t.spend, t.conversions), roas: t.value === null ? null : div(t.value, t.spend),
  cpm: t.impressions > 0 ? (t.spend / t.impressions) * 1000 : null,
});

// ---------------------------------------------------------------- the benchmark
// What an ad is scored against, rate by rate. From the account's own history when there is enough of it: the other ads
// of the same platform and objective, on the days before this ad started (BFS 1.00). Else the defaults (BFS 0.40): the
// team's own, typed on the page, or Vetto's starting guess (lib/paid.js START).
// evidence-standards.md, "Benchmark leakage": no row of the ad feeds its own benchmark; no row of its own period does
// (its period starts on its first day, so a row on that day or later is out, whoever it belongs to); a row imported or
// backfilled later counts for the day it is dated, so it cannot reach an earlier period's benchmark. Ads whose objective
// changed, or is unmapped, are left out of every benchmark and scored on the defaults (ad-objective-map.md).
export function benchmarkFor(ad, ads, defaults = {}) {
  const d = defaults[ad.platform] || {};
  const segmented = ad.objective !== UNMAPPED && !ad.objectiveChanged;
  const history = segmented
    ? ads.filter(o => o.key !== ad.key && o.platform === ad.platform && o.objective === ad.objective && !o.objectiveChanged)
      .map(o => o.days.filter(x => x.day < ad.start)).filter(x => x.length)
    : [];
  const t = totals(history.flat());
  const r = rates(t);
  const enough = history.length >= MIN.bench.ads && t.impressions >= MIN.bench.impressions && t.clicks >= MIN.bench.clicks;
  const convOk = enough && t.conversions !== null && t.conversions >= MIN.bench.conversions;
  const none = { value: null, source: null };
  const pick = (own, ok, dflt) => (ok && own !== null ? { value: own, source: 'account' }
    : known(dflt) && Number(dflt) > 0 ? { value: Number(dflt), source: 'default' } : none);
  const ctr = pick(r.ctr, enough, d.ctr);
  const cpc = pick(r.cpc, enough, d.cpc);
  const cvr = pick(r.cvr, convOk, d.cvr);
  const cpa = convOk && r.cpa !== null ? { value: r.cpa, source: 'account' }
    : cpc.value && cvr.value ? { value: cpc.value / cvr.value, source: cpc.source === 'account' && cvr.source === 'account' ? 'account' : 'default' } : none;
  const roas = convOk && r.roas !== null ? { value: r.roas, source: 'account' } : none;
  const cpm = ctr.value && cpc.value ? ctr.value * cpc.value * 1000 : null;
  const source = enough ? 'account' : 'default';
  return { ctr, cpc, cvr, cpa, roas, cpm, source, bfs: BFS[source], segmented,
    history: { ads: history.length, impressions: t.impressions, clicks: t.clicks, to: t.to } };
}

// ---------------------------------------------------------------- layer 1: signal and efficiency
// CAS: the click rate against the benchmark's (above 1, more clicks than expected here). CDV: the clicks valued at the
// benchmark's cost per click (a valuation of demand, not revenue). CSR: that value per unit spent. CCE: how much cheaper
// the clicks were than the benchmark's. CFC: the money that saved or lost, in total.
export function layer1(t, b) {
  const r = rates(t);
  const cas = t.impressions < MIN.impressions ? notEnough(`fewer than ${n0(MIN.impressions)} impressions`)
    : !b.ctr.value ? notEnough('no benchmark click rate yet') : yes(r.ctr / b.ctr.value);
  const why = t.clicks < MIN.clicks ? `fewer than ${MIN.clicks} clicks` : !b.cpc.value ? 'no benchmark cost per click yet' : null;
  if (why) return { cas, cdv: notEnough(why), csr: notEnough(why), cce: notEnough(why), cfc: notEnough(why) };
  const cdv = t.clicks * b.cpc.value;
  return { cas, cdv: yes(cdv), csr: t.spend > 0 ? yes(cdv / t.spend) : notEnough('no spend'),
    cce: yes((b.cpc.value - r.cpc) / b.cpc.value), cfc: yes((b.cpc.value - r.cpc) * t.clicks) };
}

// ---------------------------------------------------------------- layer 2: predictability and intent
// The days of an ad cut by its spend, at two edges given as shares of the total: a day goes to the window its spend's
// midpoint falls in. [0.3, 0.7] gives the first 30%, the middle and the last 30% (SSS); [0.25, 0.75] the 25/50/25 of CBR.
export function spendWindows(days, [lo, hi]) {
  const total = sumOf(days, 'spend');
  const out = [[], [], []];
  let before = 0;
  for (const d of days) {
    const s = Number(d.spend) || 0;
    const mid = total > 0 ? (before + s / 2) / total : 0;
    before += s;
    out[mid <= lo ? 0 : mid >= hi ? 2 : 1].push(d);
  }
  return out;
}

// What SSS and CBR need first: meaningful exposure, spend on a few days, the benchmark rates.
function readable(ad, t, b, { cpc = true } = {}) {
  if (!exposed(ad.platform, t)) return `below the exposure where it can be read (${exposureText(ad.platform)})`;
  if (ad.days.filter(d => d.spend > 0).length < MIN.days) return `spend on fewer than ${MIN.days} days`;
  if (!b.ctr.value) return 'no benchmark click rate yet';
  if (cpc && !b.cpc.value) return 'no benchmark cost per click yet';
  return null;
}

// SSS (0-100): do CAS, CSR and CCE hold from the first 30% of the spend to the last 30%? 80 and up, a stable scaler;
// 60-79, watch before scaling; under 60, fragile. Never estimated: under the exposure it is "not enough data".
export function sss(ad, t, b) {
  const why = readable(ad, t, b);
  if (why) return notEnough(why);
  const [early, , late] = spendWindows(ad.days, [0.3, 0.7]).map(totals);
  if (![early, late].every(w => w.impressions > 0 && w.clicks > 0 && w.spend > 0)) return notEnough('the first or the last 30% of the spend has no clicks');
  const read = w => ({ cas: w.clicks / w.impressions / b.ctr.value, csr: (w.clicks * b.cpc.value) / w.spend, cce: (b.cpc.value - w.spend / w.clicks) / b.cpc.value });
  const e = read(early), l = read(late);
  const penalty = 0.5 * Math.abs(l.cas - e.cas) + 0.35 * Math.abs(l.csr - e.csr) + 0.15 * Math.abs(l.cce - e.cce);
  return { value: 100 * (1 - Math.min(1, penalty)), why: null, dCas: l.cas - e.cas, early: { ...e, from: early.from, to: early.to }, late: { ...l, from: late.from, to: late.to } };
}

// IQP (0-100): are the clicks worth having? High CAS with cheap clicks that do not hold is the clickbait signature:
// people curious enough to click, not interested in what follows. 70 and up, likely high intent; under 40, clickbait risk.
export function iqp(cas, cce, s) {
  const missing = [cas, cce, s].find(m => m.value === null);
  if (missing) return notEnough(missing.why);
  const casN = Math.min(cas.value, 2) / 2, cceN = Math.min(Math.max(cce.value, 0), 0.5) / 0.5;
  return yes(100 * (1 - (0.45 * casN + 0.35 * cceN + 0.2 * (1 - s.value / 100))));
}

// ---------------------------------------------------------------- layer 2.5: lifecycle
const BURN = [[5, 'slow burn'], [15, 'moderate'], [30, 'fast burn'], [Infinity, 'spike']];
export const burnLabel = v => BURN.find(([top]) => v < top)[1];

// CBR: how fast CAS falls from its peak, per 1,000 spent after it (25/50/25 spend windows). Under 5, a long useful life;
// 15-30, variants now; 30 and up, a spike: mine it for its hook and rebuild it with substance.
export function cbr(ad, t, b) {
  const why = readable(ad, t, b, { cpc: false });
  if (why) return notEnough(why);
  const ws = spendWindows(ad.days, [0.25, 0.75]).map(totals);
  if (!ws.every(w => w.impressions > 0)) return notEnough('one of the three spend windows has no impressions');
  const cas = ws.map(w => w.clicks / w.impressions / b.ctr.value);
  const peak = cas.indexOf(Math.max(...cas));
  const decline = Math.max(0, cas[peak] - cas[2]);
  const after = t.spend - ws.slice(0, peak + 1).reduce((n, w) => n + w.spend, 0);
  const value = decline > 0 && after > 0 ? (decline / after) * 1000 : 0;
  return { value, why: null, label: burnLabel(value), peak, peakCas: cas[peak], cas };
}

export const STAGES = {
  emerging: { label: 'Emerging', action: 'Keep watching.' },
  peak: { label: 'Peak', action: 'The moment to build variants: by Plateau the window has closed.' },
  plateau: { label: 'Plateau', action: 'Variants now, and no more budget.' },
  declining: { label: 'Declining', action: 'Rotate it out and keep its pattern for the next brief.' },
  spike: { label: 'Spike', action: 'Do not scale it; rebuild the idea with more substance.' },
  unclear: { label: 'Unclear', action: 'Keep watching.' },
  stopped: { label: 'Stopped', action: 'No proposal for an ad that is not running: its numbers stay as history for the benchmarks, and Vetto reads it again if it runs again.' },
};

// CLS: the lifecycle stage, from CAS, its move between the spend windows (ΔCAS), SSS, CBR and CFR. The first rule that
// fits wins; a mix that fits none is Unclear rather than forced into a stage.
export function cls(ad, t, { cas, sss: s, cbr: c, cfr: f }) {
  if (cas.value === null) return notEnough(cas.why);
  if (!exposed(ad.platform, t) && f.value !== 'high') return { value: 'emerging', why: null, reason: `below the exposure where it can be read (${exposureText(ad.platform)})` };
  if (s.value === null) return notEnough(s.why);
  if (c.value === null) return notEnough(c.why);
  const d = s.dCas, tired = f.value === 'high';
  if (c.peak === 0 && c.value >= 30) return { value: 'spike', why: null, reason: 'it peaked in the first quarter of its spend and fell fast' };
  if ((cas.value < 1 || d < -0.15) && (tired || s.value < 50)) {
    // Still above the benchmark but falling from its own start is not "below the benchmark".
    const where = cas.value < 1 ? 'below the benchmark' : 'above the benchmark but falling from where it started';
    return { value: 'declining', why: null, reason: `${where}, and ${tired ? 'tired' : 'unsteady'}` };
  }
  if (cas.value >= 1 && s.value >= 70 && d >= -0.05 && c.value < 15 && f.value === 'low') return { value: 'peak', why: null, reason: 'above the benchmark, steady, not falling' };
  if (cas.value >= 1 && d >= -0.15 && d < -0.05) return { value: 'plateau', why: null, reason: 'still above the benchmark, starting to fall' };
  if (d > 0 && s.value < 60 && f.value !== 'high') return { value: 'emerging', why: null, reason: 'rising, not steady yet' };
  return { value: 'unclear', why: null, reason: 'the signals point different ways' };
}

// POR: is a whole pattern tiring? Two or more of its ads falling at the same time (their last 30% of spend overlaps),
// each after a peak above the benchmark, while the account's other ads on the same platforms did not fall (so the
// auction or the delivery is not the likelier cause). `members` and `others` are scored ads (analyse below).
export function por(members, others) {
  const falling = members.filter(m => m.sss.value !== null && m.sss.dCas < -0.05 && m.cbr.value !== null && m.cbr.peakCas > 1);
  if (falling.length < 2) return { value: false, why: null, ads: [], reason: 'fewer than 2 of its ads are falling together' };
  const from = falling.map(m => m.sss.late.from).sort().at(-1);
  const to = falling.map(m => m.sss.late.to).sort()[0];
  if (from > to) return { value: false, why: null, ads: [], reason: 'its ads fell at different times' };
  const platforms = new Set(falling.map(m => m.ad.platform));
  const csr = range => {
    let value = 0, spend = 0;
    for (const o of others) {
      if (!platforms.has(o.ad.platform) || !o.b.cpc.value) continue;
      for (const d of o.ad.days.filter(range)) { value += (Number(d.clicks) || 0) * o.b.cpc.value; spend += Number(d.spend) || 0; }
    }
    return spend > 0 ? value / spend : null;
  };
  const before = csr(d => d.day < from), during = csr(d => d.day >= from && d.day <= to);
  if (before === null || during === null) return notEnough('no other ads to tell a tired pattern from a change in the auction');
  if (during < 0.85 * before) return { value: false, why: null, ads: [], reason: 'the other ads fell at the same time, so the auction or the delivery is the likelier cause' };
  return { value: true, why: null, ads: falling.map(m => m.ad.key), from, to, reason: `${falling.length} of its ads fell together while the other ads held` };
}

// ---------------------------------------------------------------- layer 3: business impact
export const PCS_LABEL = v => (v >= 70 ? 'high' : v >= 40 ? 'moderate' : 'directional only');

// Modelled from the clicks and the benchmark's conversion rate (mConv, mCPA, mRM), with PCS beside them: a modelled cost
// without its confidence is not something to act on. Once there are conversions, the actuals (CVLS, CPALS, ROASL) come
// first and the modelled numbers step back to context. `valuePer` is what one conversion is worth (the setting).
export function layer3(t, b, s, valuePer = null) {
  const r = rates(t);
  const mConv = t.clicks < MIN.clicks ? notEnough(`fewer than ${MIN.clicks} clicks`) : !b.cvr.value ? notEnough('no benchmark conversion rate yet') : yes(t.clicks * b.cvr.value);
  const mCpa = mConv.value === null ? notEnough(mConv.why) : t.spend > 0 ? yes(t.spend / mConv.value) : notEnough('no spend');
  const mRm = mConv.value === null ? notEnough(mConv.why) : !(Number(valuePer) > 0) ? notEnough('no value per conversion set')
    : t.spend > 0 ? yes((mConv.value * Number(valuePer)) / t.spend) : notEnough('no spend');
  const dss = 0.6 * Math.min(1, t.clicks / 300) + 0.4 * Math.min(1, t.spend / 500);
  const pcs = s.value === null ? notEnough(`it needs SSS first (${s.why})`)
    : yes(100 * (0.45 * dss + 0.35 * (s.value / 100) + 0.2 * b.bfs));
  const actual = t.conversions !== null && t.conversions >= MIN.conversions;
  const aWhy = t.conversions === null ? 'no conversions in the data' : `fewer than ${MIN.conversions} conversions`;
  const cvls = !actual ? notEnough(aWhy) : !b.cvr.value ? notEnough('no benchmark conversion rate yet') : yes(r.cvr / b.cvr.value);
  const cpals = !actual ? notEnough(aWhy) : !b.cpa.value ? notEnough('no benchmark cost per conversion yet')
    : r.cpa > 0 ? yes(b.cpa.value / r.cpa) : notEnough('no spend');
  const roasl = !actual ? notEnough(aWhy) : t.value === null ? notEnough('no conversion value in the data')
    : !b.roas.value ? notEnough('no benchmark return yet') : t.spend > 0 ? yes(r.roas / b.roas.value) : notEnough('no spend');
  return { mConv, mCpa, mRm, pcs, cvls, cpals, roasl, actual };
}

// ---------------------------------------------------------------- the portfolio
const TIER = v => (v >= 0.6 ? 'high' : v > 0.4 ? 'moderate' : 'low');
export const CCR_MANDATE = {
  low: 'Spread across patterns: optimise freely.',
  moderate: 'Fairly concentrated: one exploratory pattern test a week.',
  high: 'Structurally fragile: the reference proposes a fifth of new work and tests on new patterns.',
};

// CFR: is this ad tired? A: CAS under 0.90. B: meaningful exposure (EXPOSURE). C: CAS at least 15% under the median of
// its peers (the other ads on the same platform and objective). D: its pattern is saturated (most of the account's
// budget on it, and POR). High on A+B+C or A+C+D; medium when A+B only; low otherwise. Under the exposure it fires only
// through D: an ad that does badly with little exposure is Emerging, not tired.
export function cfr(ad, t, cas, peerCas, saturated = false) {
  if (cas.value === null) return notEnough(cas.why);
  const mid = peerCas.filter(known).length >= MIN.peers ? median(peerCas) : null;
  const A = cas.value < 0.9, B = exposed(ad.platform, t), C = mid !== null && cas.value <= 0.85 * mid, D = Boolean(saturated);
  const high = A && ((B && C) || (C && D));
  return { value: high ? 'high' : A && B ? 'medium' : 'low', why: null, parts: { A, B, C, D }, peerMedian: mid };
}

// CCR: how much of an account sits on its top pattern, by spend and by demand value (CDV). Up to 40%, low; 40-60%,
// moderate; 60% and up, high. `items` are { pattern, spend, cdv } for the account's ads. The spend share is the
// "budget on one pattern" check; it needs no benchmark.
export function ccr(items) {
  const spent = items.filter(x => x.spend > 0);
  if (spent.length < MIN.ccrAds) return notEnough(`fewer than ${MIN.ccrAds} ads with spend`);
  const total = spent.reduce((n, x) => n + x.spend, 0);
  const withPattern = spent.filter(x => x.pattern);
  if (withPattern.reduce((n, x) => n + x.spend, 0) / total < MIN.ccrKnown) return notEnough('most of the spend has no pattern yet');
  const top = key => {
    const by = new Map();
    for (const x of withPattern) by.set(x.pattern, (by.get(x.pattern) || 0) + x[key]);
    return [...by].sort((a, b) => b[1] - a[1])[0];
  };
  const [pattern, spend] = top('spend');
  const share = spend / total;
  const patterns = new Set(withPattern.map(x => x.pattern)).size;
  const byValue = spent.every(x => known(x.cdv)) ? (() => {
    const [p, v] = top('cdv');
    const all = spent.reduce((n, x) => n + x.cdv, 0);
    return all > 0 ? { value: v / all, why: null, pattern: p, tier: TIER(v / all) } : notEnough('no demand value yet');
  })() : notEnough('some ads have no demand value (CDV) yet');
  return { value: share, why: null, pattern, tier: TIER(share), patterns, byValue };
}

export const DSC_STATES = {
  healthy: { label: 'Healthy', text: 'The ads and the delivery both read strong.' },
  creative: { label: 'Creative revision', text: 'The ads read weak and the delivery strong: revise the ads.' },
  media: { label: 'Delivery to optimise', text: 'The ads read strong and the delivery weak: work on the delivery, not on a new creative brief.' },
  strategy: { label: 'Offer or funnel', text: 'Both read weak: more likely the offer, the funnel or the strategy than the ads or the delivery.' },
  unclear: { label: 'Signal unclear', text: 'Too early to say which part to work on.' },
};

// DSC: two reads, creative and media, so a fix goes to the right part. Creative: CAS weighted by spend. Media: the
// benchmark's cost per 1,000 impressions against the real one (cheaper delivery than expected reads strong). Before
// 30 days, or while most ads are unsteady or low in confidence, or with too little exposure, the signal is unclear:
// a read that is honest about its doubt beats one that guesses.
export function dsc(scored, { span = 0 } = {}) {
  const reasons = [];
  if (span < 30) reasons.push(`the ads have run for ${span} ${span === 1 ? 'day' : 'days'}; a read needs 30`);
  if (scored.filter(x => x.exposed).length < 3) reasons.push('fewer than 3 ads have meaningful exposure');
  const most = (list, low) => !list.length || list.filter(v => v < low).length > list.length / 2;
  if (most(scored.map(x => x.sss.value).filter(known), 60)) reasons.push('most ads are not steady yet (SSS under 60, or not enough data)');
  if (most(scored.map(x => x.pcs.value).filter(known), 50)) reasons.push('confidence is low for most ads (PCS under 50, or not enough data)');
  const weighed = (list, f) => {
    const w = list.reduce((n, x) => n + x.t.spend, 0);
    return w > 0 ? list.reduce((n, x) => n + f(x) * x.t.spend, 0) / w : null;
  };
  const creative = weighed(scored.filter(x => x.cas.value !== null), x => x.cas.value);
  const media = weighed(scored.filter(x => x.b.cpm && rates(x.t).cpm), x => x.b.cpm / rates(x.t).cpm);
  if (creative === null || media === null) reasons.push('no benchmark cost to read the delivery against');
  if (reasons.length) return { value: 'unclear', why: null, reasons, creative, media };
  const c = creative >= 1, m = media >= 1;
  return { value: c && m ? 'healthy' : !c && m ? 'creative' : c && !m ? 'media' : 'strategy', why: null, reasons: [], creative, media };
}

// PWDS: diversity that carries budget, not diversity on paper. CDS × (active diverse ads ÷ diverse ads) × (budget on
// them ÷ all the budget). CDS comes from lib/variety.js only; without it PWDS is unavailable, never approximated. Vetto's
// reading: a diverse ad is one outside the pattern with the most spend; active means spend in the last 7 days of data.
export function pwds(cds, scored) {
  if (!known(cds)) return notEnough('it needs the variety score (CDS), which Vetto does not have yet');
  const items = scored.map(x => ({ pattern: x.ad.pattern, spend: x.t.spend, days: x.ad.days }));
  if (!items.some(x => x.pattern)) return notEnough('no ad has a pattern yet');
  const by = new Map();
  for (const x of items.filter(i => i.pattern)) by.set(x.pattern, (by.get(x.pattern) || 0) + x.spend);
  const top = [...by].sort((a, b) => b[1] - a[1])[0][0];
  const diverse = items.filter(x => x.pattern && x.pattern !== top);
  const total = items.reduce((n, x) => n + x.spend, 0);
  if (!diverse.length || !total) return { value: 0, why: null, diverse: 0, active: 0 };
  const last = items.flatMap(x => x.days.map(d => d.day)).sort().at(-1);
  const since = new Date(Date.parse(`${last}T00:00:00Z`) - 6 * 864e5).toISOString().slice(0, 10);
  const active = diverse.filter(x => x.days.some(d => d.day >= since && d.spend > 0)).length;
  const budget = diverse.reduce((n, x) => n + x.spend, 0);
  return { value: Number(cds) * (active / diverse.length) * (budget / total), why: null, diverse: diverse.length, active };
}

// ---------------------------------------------------------------- the queue each ad is proposed for
export const QUEUES = {
  scale: { label: 'Scale', action: 'More budget, and sister variants on the same traits.' },
  replication: { label: 'Replication', action: 'Three variants on the same pattern, different enough to test whether the pattern holds.' },
  validation: { label: 'Validation', action: 'A controlled +50% on its budget, to see whether it holds before committing more.' },
  optimization: { label: 'Optimization', action: 'Tighten the match between the ad and where the click lands. No more budget until IQP is above 50.' },
  refresh: { label: 'Refresh', action: 'Rotate it out: new executions if its pattern is alive, a new pattern if the pattern is tired. Brief its traits forward first.' },
};
const x2 = v => v.toFixed(2);
// "10 Oct", as the page writes days.
const dayText = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const pctOf = v => `${Math.round(Math.abs(v) * 100)}%`;
const r0 = v => String(Math.round(v));

// The winner taxonomy and its queue, in the reference's seven steps, the most careful reading first: a tired ad before
// a strong one, and when the data is thin, no queue at all ("not enough data yet"). The reason is in plain words, as
// an observation: these ads were not randomly assigned, so nothing here says a trait caused a result.
export function classify(m, { dscState = 'unclear', patternTired = false } = {}) {
  const { cas, cce, csr, cfc, sss: s, iqp: q, pcs } = m;
  const kind = (queue, type, reason) => ({ queue, type, reason });
  if (m.stopped) return kind(null, 'stopped', `Stopped: no spend since ${dayText(m.stopped.last)}. Nothing is proposed for an ad that is not running.`);
  if (cas.value === null) return kind(null, null, `Not enough data yet: ${cas.why}.`);
  const where = `${PLATFORMS[m.ad.platform] || m.ad.platform} ${OBJECTIVES[m.ad.objective]?.toLowerCase() || ''} ads`.replace(/\s+/g, ' ');
  if (m.cfr.value === 'high') {
    return kind('refresh', 'fatigue', m.cfr.parts.C && m.cfr.parts.B
      ? `Its click rate is at ${x2(cas.value)} of the benchmark after meaningful exposure, and ${pctOf(1 - cas.value / m.cfr.peerMedian)} under other ${where} (median ${x2(m.cfr.peerMedian)}).`
      : `Its click rate is at ${x2(cas.value)} of the benchmark, under other ${where}, and its whole pattern is tiring.`);
  }
  if (patternTired) return kind('refresh', 'fatigue', `Several ads of its pattern "${m.ad.pattern}" are falling together while the other ads hold: the pattern looks tired.`);
  if (m.cfr.value === 'medium') {
    return kind('refresh', 'fatigue', `Its click rate is at ${x2(cas.value)} of the benchmark after meaningful exposure${m.cfr.peerMedian === null ? ' (too few other ads to compare with yet)' : ''}.`);
  }
  if (!m.exposed) return kind(null, null, `Keep watching: its click rate is at ${x2(cas.value)} of the benchmark, below the exposure where it can be read (${exposureText(m.ad.platform)}).`);
  // The stage tempers the rest (step 5): a falling or spiking ad is not given more budget, whatever its other numbers.
  const stage = m.stage?.value;
  if (stage === 'declining') return kind('refresh', 'fatigue', `It is past its peak: ${m.stage.reason} (CAS ${x2(cas.value)}, SSS ${r0(s.value)}).`);
  if (stage === 'spike') return kind('refresh', 'spike', 'It peaked in the first quarter of its spend and fell fast: keep its hook, rebuild the idea with more substance.');
  if (q.value !== null && q.value < 40) {
    return kind('optimization', 'clickbait', `Many cheap clicks that do not hold as the spend grows (IQP ${r0(q.value)}): they look like curiosity clicks. Check what people find after the click.`);
  }
  const business = m.actual ? (m.cpals.value >= 1 || m.roasl.value >= 1) : m.mRm.value >= 1;
  // On a plateau the window for more budget has closed: variants, not spend.
  const noMore = (queue, type, reason) => (stage === 'plateau' && (queue === 'scale' || queue === 'validation')
    ? kind('replication', type, `${reason} It has started to fall (ΔCAS ${x2(s.dCas)}): variants now, and no more budget.`) : kind(queue, type, reason));
  if (business) {
    const what = m.actual ? (m.cpals.value >= 1 ? `cost per conversion (CPALS ${x2(m.cpals.value)})` : `return (ROASL ${x2(m.roasl.value)})`)
      : `modelled return (mRM ${x2(m.mRm.value)}, from the benchmark's conversion rate)`;
    if (s.value >= 80 && pcs.value >= 70) return noMore('scale', 'scale_winner', `Better than the benchmark on ${what}, and steady as the spend grew (SSS ${r0(s.value)}). Confidence ${r0(pcs.value)} of 100.`);
    return noMore('validation', 'business_winner', `Better than the benchmark on ${what}, but ${s.value === null ? 'there is not enough data yet on whether it holds (SSS)' : s.value < 80 ? `not steady enough yet (SSS ${r0(s.value)})` : `confidence is ${r0(pcs.value)} of 100`}.`);
  }
  const strong = cas.value > 1.2;
  const efficient = cce.value > 0 && csr.value > 1 && cfc.value > 0;
  if (strong && efficient) {
    if (s.value !== null && s.value < 60) return noMore('validation', 'lead', `Clicks above the benchmark (CAS ${x2(cas.value)}) at ${pctOf(cce.value)} lower cost, but not steady as the spend grew (SSS ${r0(s.value)}).`);
    const after = m.actual ? `Its cost per conversion does not beat the benchmark yet${m.cpals.value !== null ? ` (CPALS ${x2(m.cpals.value)})` : ''}.` : 'What happens after the click is not measured yet.';
    return kind('replication', 'creative_winner', `Clicks above the benchmark (CAS ${x2(cas.value)}) at ${pctOf(cce.value)} lower cost. ${after}`);
  }
  if (strong && ((pcs.value !== null && pcs.value < 50) || (s.value !== null && s.value < 60))) {
    return noMore('validation', 'lead', `Clicks above the benchmark (CAS ${x2(cas.value)}), but ${s.value !== null && s.value < 60 ? `not steady yet (SSS ${r0(s.value)})` : `confidence is low (PCS ${r0(pcs.value)})`}.`);
  }
  if (cce.value !== null && cce.value < 0 && cfc.value < 0) {
    return kind(null, null, `Its clicks cost ${pctOf(cce.value)} more than the benchmark. ${dscState === 'media' ? 'The delivery reads weak across the account: look there before changing the ad.' : 'Check whether it is the ad or the delivery before changing it.'}`);
  }
  if (strong) return kind(null, null, `Clicks above the benchmark (CAS ${x2(cas.value)}); not enough data yet to say whether it holds.`);
  return kind(null, null, `No queue proposed: its click rate is at ${x2(cas.value)} of the benchmark. Keep watching.`);
}

// ---------------------------------------------------------------- all of it
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

// The objectives whose goal is a conversion. On the others (traffic, engagement, awareness) the platform's "conversions"
// count its own optimisation event, such as a click or a page view: they are shown, never read as installs or sales.
export const CONVERTING = new Set(['app', 'sales', 'leads']);

// Every ad scored, every account's concentration, the portfolio's reads, and the notes the reference asks to say out
// loud (one objective holding most of the spend, objectives not mapped, objectives that changed). `cds` is the variety
// score from lib/variety.js, or null. An ad has stopped when it has no spend in the last MIN.stopped days before
// `today`: by default the last day in the data, so an old export reads the same on any day. A stopped ad's last day
// is often a part day, which would otherwise read as falling.
export function analyse(ads, { defaults = {}, valuePerConversion = null, cds = null, today = null } = {}) {
  const end = today || ads.flatMap(a => a.days.map(d => d.day)).sort().at(-1) || null;
  const scored = ads.map(ad => {
    const t = totals(ad.days);
    const b = benchmarkFor(ad, ads, defaults);
    const l1 = layer1(t, b);
    const s = sss(ad, t, b);
    const counted = CONVERTING.has(ad.objective) ? t : { ...t, conversions: null, value: null };
    const lastSpend = ad.days.filter(d => d.spend > 0).at(-1)?.day ?? null;
    return { ad, t, b, ...l1, sss: s, iqp: iqp(l1.cas, l1.cce, s), cbr: cbr(ad, t, b), ...layer3(counted, b, s, valuePerConversion), exposed: exposed(ad.platform, t),
      conversionsIgnored: !CONVERTING.has(ad.objective) && t.conversions > 0,
      stopped: lastSpend && end && daysBetween(lastSpend, end) > MIN.stopped ? { last: lastSpend } : null };
  });
  // An account is an ad account on one platform: a brand on TikTok and the same brand on Meta are two.
  const accounts = [...Map.groupBy(scored, x => `${x.ad.platform}:${x.ad.account || ''}`)].map(([key, list]) => ({
    key, platform: list[0].ad.platform, name: list[0].ad.account || 'No account name', ads: list,
    ccr: ccr(list.map(x => ({ pattern: x.ad.pattern, spend: x.t.spend, cdv: x.cdv.value }))),
  }));
  const patterns = [...new Set(scored.map(x => x.ad.pattern).filter(Boolean))];
  const porOf = new Map(patterns.map(p => [p, por(scored.filter(x => x.ad.pattern === p), scored.filter(x => x.ad.pattern !== p))]));
  for (const a of accounts) {
    for (const x of a.ads) {
      const peers = scored.filter(o => o !== x && o.ad.platform === x.ad.platform && o.ad.objective === x.ad.objective).map(o => o.cas.value);
      const tired = porOf.get(x.ad.pattern)?.value === true;
      const saturated = tired && a.ccr.value !== null && a.ccr.tier === 'high' && a.ccr.pattern === x.ad.pattern;
      x.cfr = cfr(x.ad, x.t, x.cas, peers, saturated);
      x.patternTired = tired;
      x.stage = cls(x.ad, x.t, x);
      if (x.stopped) x.stage = { value: 'stopped', why: null, reason: `no spend since ${dayText(x.stopped.last)}` };
    }
  }
  const days = scored.flatMap(x => x.ad.days.map(d => d.day)).sort();
  const span = days.length ? daysBetween(days[0], days.at(-1)) + 1 : 0;
  const read = dsc(scored, { span });
  for (const x of scored) x.proposal = classify(x, { dscState: read.value, patternTired: x.patternTired });

  const spend = scored.reduce((n, x) => n + x.t.spend, 0);
  const notes = [];
  const byObjective = [...Map.groupBy(scored, x => x.ad.objective)].map(([k, l]) => [k, l.reduce((n, x) => n + x.t.spend, 0)]).sort((a, b) => b[1] - a[1]);
  if (scored.length > 1 && spend > 0 && byObjective[0][1] / spend > 0.85) {
    const [k, v] = byObjective[0];
    notes.push(`${pctOf(v / spend)} of the spend is under one objective (${OBJECTIVES[k] || k}): benchmarks compare ads within it, so the split by objective says little here.`);
  }
  const unmapped = scored.filter(x => x.ad.objective === UNMAPPED);
  if (unmapped.length) notes.push(`${unmapped.length} ${unmapped.length === 1 ? 'ad has' : 'ads have'} an objective Vetto does not map yet (${[...new Set(unmapped.map(x => x.ad.platform_objective || 'empty'))].join(', ')}): ${unmapped.length === 1 ? 'it is' : 'they are'} scored on the defaults and kept out of every benchmark.`);
  const changed = scored.filter(x => x.ad.objectiveChanged);
  if (changed.length) notes.push(`${changed.length} ${changed.length === 1 ? 'ad changed its' : 'ads changed their'} objective while running: ${changed.length === 1 ? 'it is' : 'they are'} scored on the defaults and kept out of every benchmark.`);
  return { ads: scored, accounts, portfolio: { spend, ads: scored.length, span, from: days[0] || null, to: days.at(-1) || null, dsc: read, pwds: pwds(cds, scored), por: porOf, notes } };
}
