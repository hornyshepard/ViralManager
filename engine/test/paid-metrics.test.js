// The paid measurement system (lib/paid-metrics.js, after github.com/raneqbarber/creative-diversity-audit): the
// formulas on known numbers, each metric's "not enough data" under its minimum, the queues, the evidence words, and
// the benchmark-leakage test evidence-standards.md asks to keep for good. Pure functions: no database, nothing sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as m from '../lib/paid-metrics.js';

// An ad with `n` days from `start`, each made by `day(i)` → { impressions, clicks, spend, conversions?, value? }.
const iso = (start, i) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10);
function ad(key, { platform = 'tiktok', objective = 'app', start = '2026-10-01', n = 10, day = () => ({ impressions: 5000, clicks: 50, spend: 25 }), pattern = null, account = 'FeedMe', objectiveChanged = false } = {}) {
  const days = Array.from({ length: n }, (_, i) => ({ day: iso(start, i), conversions: null, value: null, ...day(i) }));
  return { key, platform, ad_id: key, name: key, account, objective, platform_objective: objective.toUpperCase(), objectiveChanged, pattern,
    start: days[0].day, end: days.at(-1).day, days };
}
const bench = (ctr, cpc, extra = {}) => ({ ctr: { value: ctr, source: 'default' }, cpc: { value: cpc, source: 'default' }, cvr: { value: null }, cpa: { value: null }, roas: { value: null }, bfs: 0.4, ...extra });
const near = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);

test('objectives map at ingest: the platform value is kept, an unknown one is unmapped and never guessed', () => {
  assert.equal(m.canonicalObjective('tiktok', 'APP_PROMOTION'), 'app');
  assert.equal(m.canonicalObjective('tiktok', 'App promotion'), 'app');
  assert.equal(m.canonicalObjective('meta', 'OUTCOME_APP_PROMOTION'), 'app');
  assert.equal(m.canonicalObjective('meta', 'Outcome traffic'), 'traffic');
  assert.equal(m.canonicalObjective('meta', 'LINK_CLICKS'), 'traffic');
  assert.equal(m.canonicalObjective('meta', 'POST_ENGAGEMENT'), 'engagement');
  assert.equal(m.canonicalObjective('tiktok', 'COMMUNITY_INTERACTION'), 'engagement');
  assert.equal(m.canonicalObjective('tiktok', 'WEB_CONVERSIONS'), 'sales', 'TikTok\'s Sales objective, which Smart+ also uses for clicks to a website');
  for (const [p, raw] of [['tiktok', 'APP_INSTALLS'], ['meta', 'MESSAGES'], ['tiktok', ''], ['tiktok', null], ['linkedin', 'LEAD_GENERATION'], ['meta', 'COMMUNITY_INTERACTION']]) {
    assert.equal(m.canonicalObjective(p, raw), m.UNMAPPED, `${p} ${raw}`);
  }
  assert.deepEqual(Object.keys(m.OBJECTIVES), ['awareness', 'traffic', 'engagement', 'leads', 'sales', 'app']);
});

test('layer 1: CAS, CDV, CSR, CCE and CFC on known numbers', () => {
  const t = m.totals([{ day: '2026-10-01', impressions: 10000, clicks: 150, spend: 60 }]);
  const l = m.layer1(t, bench(0.01, 0.5));
  near(l.cas.value, 1.5);            // 1.5% against 1%
  near(l.cdv.value, 75);             // 150 clicks × 0.50
  near(l.csr.value, 1.25);           // 75 / 60
  near(l.cce.value, 0.2);            // (0.50 − 0.40) / 0.50
  near(l.cfc.value, 15);             // 0.10 × 150
  const dear = m.layer1(m.totals([{ day: '2026-10-01', impressions: 10000, clicks: 100, spend: 80 }]), bench(0.01, 0.5));
  near(dear.cce.value, -0.6);
  near(dear.cfc.value, -30);
});

test('each layer 1 metric says what is missing under its minimum, instead of a number', () => {
  const few = m.layer1(m.totals([{ day: '2026-10-01', impressions: 900, clicks: 20, spend: 10 }]), bench(0.01, 0.5));
  assert.equal(few.cas.value, null);
  assert.match(few.cas.why, /fewer than 1,000 impressions/);
  for (const k of ['cdv', 'csr', 'cce', 'cfc']) { assert.equal(few[k].value, null); assert.match(few[k].why, /fewer than 30 clicks/); }
  const noCpc = m.layer1(m.totals([{ day: '2026-10-01', impressions: 9000, clicks: 90, spend: 40 }]), bench(0.01, null));
  near(noCpc.cas.value, 1);
  assert.equal(noCpc.cdv.value, null);
  assert.match(noCpc.cce.why, /no benchmark cost per click yet/);
  const noCtr = m.layer1(m.totals([{ day: '2026-10-01', impressions: 9000, clicks: 90, spend: 40 }]), bench(null, 0.4));
  assert.match(noCtr.cas.why, /no benchmark click rate yet/);
});

test('SSS: a steady ad is 100; the penalty follows the reference weights; under the exposure it is not enough data', () => {
  const b = bench(0.01, 0.5);
  const steady = ad('s', { n: 10, day: () => ({ impressions: 5000, clicks: 50, spend: 40 }) });
  near(m.sss(steady, m.totals(steady.days), b).value, 100);
  // Days 1-3 are the first 30% of spend, days 8-10 the last 30%: 1.2% CTR and 0.40 a click early, 0.8% and 0.625 late.
  const fading = ad('f', { n: 10, day: i => (i < 3 ? { impressions: 5000, clicks: 60, spend: 24 } : i > 6 ? { impressions: 5000, clicks: 40, spend: 25 } : { impressions: 5000, clicks: 50, spend: 25 }) });
  const s = m.sss(fading, m.totals(fading.days), b);
  const e = { cas: 1.2, csr: (60 * 0.5) / 24, cce: (0.5 - 0.4) / 0.5 }, l = { cas: 0.8, csr: (40 * 0.5) / 25, cce: (0.5 - 0.625) / 0.5 };
  near(s.value, 100 * (1 - (0.5 * Math.abs(l.cas - e.cas) + 0.35 * Math.abs(l.csr - e.csr) + 0.15 * Math.abs(l.cce - e.cce))));
  near(s.dCas, -0.4);
  const small = ad('x', { n: 5, day: () => ({ impressions: 2000, clicks: 20, spend: 10 }) });
  const short = m.sss(small, m.totals(small.days), b);
  assert.equal(short.value, null);
  assert.match(short.why, /below the exposure.*TikTok: 20,000 impressions or 300 spent/);
  const twoDays = ad('y', { n: 2, day: () => ({ impressions: 15000, clicks: 150, spend: 80 }) });
  assert.match(m.sss(twoDays, m.totals(twoDays.days), b).why, /fewer than 3 days/);
});

test('IQP follows the curiosity-risk formula; the clickbait signature (high CAS, cheap, unsteady) reads low', () => {
  near(m.iqp({ value: 1 }, { value: 0.1 }, { value: 80 }).value, 100 * (1 - (0.45 * 0.5 + 0.35 * 0.2 + 0.2 * 0.2)));
  assert.ok(m.iqp({ value: 2.4 }, { value: 0.6 }, { value: 50 }).value < 40);
  assert.equal(m.iqp({ value: 1.3 }, { value: null, why: 'no benchmark cost per click yet' }, { value: 90 }).why, 'no benchmark cost per click yet');
});

test('CBR: the fall from the peak per 1,000 spent after it, with its label', () => {
  const b = bench(0.01, 0.5);
  // 12 days at 30 a day: days 1-3 are the first 25%, 4-9 the middle, 10-12 the last 25%.
  const x = ad('c', { n: 12, day: i => ({ impressions: 10000, clicks: i < 3 ? 150 : i < 9 ? 120 : 80, spend: 30 }) });
  const c = m.cbr(x, m.totals(x.days), b);
  assert.equal(c.peak, 0);
  near(c.peakCas, 1.5);
  near(c.value, ((1.5 - 0.8) / (360 - 90)) * 1000);
  assert.equal(c.label, 'slow burn');
  assert.deepEqual([0, 4.9, 5, 14.9, 15, 29.9, 30, 80].map(m.burnLabel), ['slow burn', 'slow burn', 'moderate', 'moderate', 'fast burn', 'fast burn', 'spike', 'spike']);
});

test('layer 3: modelled conversions with their confidence, and the actuals once there are conversions', () => {
  const t = m.totals([{ day: '2026-10-01', impressions: 20000, clicks: 400, spend: 200, conversions: 40, value: null }]);
  const b = bench(0.01, 0.5, { cvr: { value: 0.05 }, cpa: { value: 10 }, bfs: 1 });
  const l = m.layer3(t, b, { value: 90 }, 4);
  near(l.mConv.value, 20);
  near(l.mCpa.value, 10);
  near(l.mRm.value, 0.4);                              // 20 × 4 / 200
  near(l.pcs.value, 100 * (0.45 * (0.6 + 0.4 * 0.4) + 0.35 * 0.9 + 0.2 * 1));
  assert.equal(l.actual, true);
  near(l.cvls.value, 2);                               // 10% against 5%
  near(l.cpals.value, 2);                              // 10 against 5
  assert.match(l.roasl.why, /no conversion value/);
  assert.match(m.layer3(t, b, { value: null, why: 'spend on fewer than 3 days' }).pcs.why, /needs SSS first \(spend on fewer than 3 days\)/);
  assert.match(m.layer3(t, b, { value: 90 }).mRm.why, /no value per conversion set/);
  const few = m.layer3(m.totals([{ day: '2026-10-01', impressions: 20000, clicks: 400, spend: 200, conversions: 4 }]), b, { value: 90 });
  assert.match(few.cpals.why, /fewer than 10 conversions/);
  assert.match(m.layer3(m.totals([{ day: '2026-10-01', impressions: 20000, clicks: 400, spend: 200 }]), b, { value: 90 }).cvls.why, /no conversions in the data/);
  assert.deepEqual([39, 40, 69, 70].map(m.PCS_LABEL), ['directional only', 'moderate', 'moderate', 'high']);
});

test('CFR: A+B+C or A+C+D is high, A+B medium; under the exposure it fires only through a saturated pattern', () => {
  const big = ad('a', { n: 10, day: () => ({ impressions: 5000, clicks: 40, spend: 40 }) });
  const t = m.totals(big.days);
  assert.equal(m.cfr(big, t, { value: 0.8 }, [1.1, 1.0, 0.95]).value, 'high');
  assert.equal(m.cfr(big, t, { value: 0.88 }, [0.95, 0.9]).value, 'medium');      // under 0.90, not 15% under its peers
  assert.equal(m.cfr(big, t, { value: 0.8 }, [1.2]).value, 'medium');             // one peer is too few for a median
  assert.equal(m.cfr(big, t, { value: 0.95 }, [1.5, 1.4]).value, 'low');
  const small = ad('b', { n: 3, day: () => ({ impressions: 2000, clicks: 16, spend: 10 }) });
  const ts = m.totals(small.days);
  assert.equal(m.cfr(small, ts, { value: 0.8 }, [1.1, 1.0]).value, 'low');
  assert.equal(m.cfr(small, ts, { value: 0.8 }, [1.1, 1.0], true).value, 'high');
  assert.match(m.cfr(small, ts, { value: null, why: 'fewer than 1,000 impressions' }, []).why, /fewer than 1,000/);
  assert.equal(m.exposed('meta', { impressions: 10000, spend: 0 }), true);
  assert.equal(m.exposed('meta', { impressions: 0, spend: 250 }), true);
  assert.equal(m.exposed('tiktok', { impressions: 19999, spend: 299 }), false);
});

test('CCR: the share of the top pattern by spend and by demand value, with its tier', () => {
  const c = m.ccr([{ pattern: 'POV', spend: 70, cdv: 50 }, { pattern: 'Offer', spend: 20, cdv: 30 }, { pattern: 'Group', spend: 10, cdv: 20 }]);
  near(c.value, 0.7);
  assert.equal(c.pattern, 'POV');
  assert.equal(c.tier, 'high');
  near(c.byValue.value, 0.5);
  assert.equal(c.byValue.tier, 'moderate');
  assert.equal(m.ccr([{ pattern: 'A', spend: 40 }, { pattern: 'B', spend: 35 }, { pattern: 'C', spend: 25 }]).tier, 'low');
  assert.match(m.ccr([{ pattern: 'A', spend: 40 }, { pattern: 'B', spend: 35 }]).why, /fewer than 3 ads/);
  assert.match(m.ccr([{ pattern: 'A', spend: 20 }, { pattern: null, spend: 50 }, { pattern: null, spend: 30 }]).why, /no pattern/);
  assert.match(m.ccr([{ pattern: 'A', spend: 40, cdv: null }, { pattern: 'B', spend: 35, cdv: 3 }, { pattern: 'C', spend: 25, cdv: 2 }]).byValue.why, /no demand value/);
});

test('DSC: signal unclear before 30 days or with thin data, then the two reads route the fix', () => {
  const x = (cas, cpmRatio, extra = {}) => ({ exposed: true, t: { spend: 100, impressions: 10000 }, cas: { value: cas }, sss: { value: 85 }, pcs: { value: 75 },
    b: { cpm: 10 * cpmRatio }, ...extra });
  const four = (cas, ratio) => [x(cas, ratio), x(cas, ratio), x(cas, ratio), x(cas, ratio)];
  const young = m.dsc(four(1.3, 1.2), { span: 20 });
  assert.equal(young.value, 'unclear');
  assert.match(young.reasons[0], /run for 20 days; a read needs 30/);
  assert.equal(m.dsc(four(1.3, 1.2), { span: 40 }).value, 'healthy');
  assert.equal(m.dsc(four(0.8, 1.2), { span: 40 }).value, 'creative');
  assert.equal(m.dsc(four(1.3, 0.8), { span: 40 }).value, 'media');
  assert.equal(m.dsc(four(0.8, 0.8), { span: 40 }).value, 'strategy');
  const shaky = [x(1.3, 1.2, { sss: { value: 50 } }), x(1.3, 1.2, { sss: { value: 55 } }), x(1.3, 1.2, { sss: { value: 90 } })];
  assert.equal(m.dsc(shaky, { span: 40 }).value, 'unclear');
  assert.equal(m.dsc([x(1.3, 1.2), x(1.3, 1.2), x(1.3, 1.2, { exposed: false }), x(1.3, 1.2, { exposed: false })], { span: 40 }).value, 'unclear');
});

test('PWDS is unavailable without the variety score, and never approximated', () => {
  const scored = [ad('a', { pattern: 'POV', n: 7 }), ad('b', { pattern: 'Offer', n: 7 }), ad('c', { pattern: 'Group', start: '2026-09-01', n: 3 })]
    .map(a => ({ ad: a, t: m.totals(a.days) }));
  for (const cds of [null, undefined, 'n/a']) {
    const p = m.pwds(cds, scored);
    assert.equal(p.value, null);
    assert.match(p.why, /variety score \(CDS\)/);
  }
  // POV has the most spend (a tie broken by order); Offer and Group are diverse; Group is not active in the last 7 days.
  const p = m.pwds(80, scored);
  near(p.value, 80 * (1 / 2) * ((175 + 75) / (175 + 175 + 75)));
  assert.equal(p.diverse, 2);
  assert.equal(p.active, 1);
});

test('the benchmark starts as a default (BFS 0.40), labelled so, and turns into the account\'s own with enough history', () => {
  const defaults = { tiktok: { ctr: 0.01, cvr: 0.05, cpc: null } };
  const first = ad('first', { start: '2026-10-01' });
  const b0 = m.benchmarkFor(first, [first], defaults);
  assert.equal(b0.source, 'default');
  assert.equal(b0.bfs, 0.4);
  assert.deepEqual([b0.ctr.source, b0.ctr.value, b0.cpc.value], ['default', 0.01, null]);
  const early = ['e1', 'e2', 'e3'].map(k => ad(k, { start: '2026-10-01', n: 10, day: () => ({ impressions: 5000, clicks: 60, spend: 30, conversions: 6 }) }));
  const late = ad('late', { start: '2026-10-11' });
  const b1 = m.benchmarkFor(late, [...early, late], defaults);
  assert.equal(b1.source, 'account');
  assert.equal(b1.bfs, 1);
  near(b1.ctr.value, 0.012);
  near(b1.cpc.value, 0.5);
  near(b1.cvr.value, 0.1);
  assert.equal(b1.history.ads, 3);
  // Two earlier ads are not enough history: back to the defaults.
  assert.equal(m.benchmarkFor(late, [...early.slice(0, 2), late], defaults).source, 'default');
});

// evidence-standards.md, "Benchmark leakage": keep this test for good. If it fails, every normalised metric is circular.
test('benchmark leakage: no row feeds its own benchmark, nor its period\'s, and backfilled rows stay in their own period', () => {
  const defaults = { tiktok: { ctr: 0.01, cvr: 0.05, cpc: 0.4 } };
  const day = () => ({ impressions: 5000, clicks: 60, spend: 30 });
  const history = ['h1', 'h2', 'h3'].map(k => ad(k, { start: '2026-10-01', n: 20, day }));
  const target = ad('target', { start: '2026-10-11', n: 10, day });
  const base = m.benchmarkFor(target, [...history, target], defaults);
  assert.equal(base.source, 'account');
  const same = b => assert.deepEqual([b.ctr.value, b.cpc.value, b.cvr.value, b.source], [base.ctr.value, base.cpc.value, base.cvr.value, base.source]);

  // 1. The ad's own rows: a far better or worse CTR of its own does not move the benchmark it is scored against.
  for (const clicks of [1, 400, 5000]) same(m.benchmarkFor({ ...target, days: target.days.map(d => ({ ...d, clicks })) }, [...history, target], defaults));
  // 2. The current period: other ads' rows from the target's first day on do not move it either.
  const loud = history.map(h => ({ ...h, days: h.days.map(d => (d.day >= target.start ? { ...d, clicks: 4000 } : d)) }));
  same(m.benchmarkFor(target, [...loud, target], defaults));
  // 3. Backfilled or reconstructed rows: a row added later counts for the day it is dated. Dated in or after the
  //    target's period, it changes nothing; dated before, it is history and counts.
  const backfill = d => ({ ...history[0], days: [...history[0].days, { day: d, impressions: 5000, clicks: 4000, spend: 30, conversions: null, value: null }].sort((a, b) => a.day.localeCompare(b.day)) });
  same(m.benchmarkFor(target, [backfill('2026-10-25'), ...history.slice(1), target], defaults));
  same(m.benchmarkFor(target, [backfill(target.start), ...history.slice(1), target], defaults));
  assert.notEqual(m.benchmarkFor(target, [backfill('2026-09-30'), ...history.slice(1), target], defaults).ctr.value, base.ctr.value);
  // 4. The ad listed twice (the same key, as a double import would give) is still the ad: it stays out.
  same(m.benchmarkFor(target, [...history, target, { ...target }], defaults));
  // 5. Other segments never pool in: another objective, another platform, an ad whose objective changed, an unmapped one.
  const noise = [ad('o1', { objective: 'traffic', day: () => ({ impressions: 5000, clicks: 900, spend: 30 }) }),
    ad('o2', { platform: 'meta', day: () => ({ impressions: 5000, clicks: 900, spend: 30 }) }),
    ad('o3', { objectiveChanged: true, day: () => ({ impressions: 5000, clicks: 900, spend: 30 }) }),
    ad('o4', { objective: m.UNMAPPED, day: () => ({ impressions: 5000, clicks: 900, spend: 30 }) })];
  same(m.benchmarkFor(target, [...history, ...noise, target], defaults));
  // 6. An ad that changed objective, or is unmapped, is scored on the defaults, never on a pooled benchmark.
  assert.equal(m.benchmarkFor({ ...target, objectiveChanged: true }, [...history, target], defaults).source, 'default');
  assert.equal(m.benchmarkFor({ ...target, objective: m.UNMAPPED }, [...history, target], defaults).source, 'default');
});

test('the queues: each one is reachable, the tired before the strong, and thin data gets none', () => {
  const ok = v => ({ value: v, why: null });
  const base = {
    ad: { platform: 'tiktok', objective: 'app', pattern: 'POV' }, exposed: true, cas: ok(1.3), cce: ok(0.15), csr: ok(1.2), cfc: ok(20),
    sss: { value: 85, dCas: 0 }, iqp: ok(60), pcs: ok(75), mRm: { value: null }, cpals: { value: null }, roasl: { value: null }, actual: false,
    cfr: { value: 'low', parts: {}, peerMedian: 1 }, stage: { value: 'peak' },
  };
  const q = (over, opts) => m.classify({ ...base, ...over }, opts);
  assert.equal(q({}).queue, 'replication');
  assert.match(q({}).reason, /not measured yet/);
  assert.match(q({ actual: true, cpals: ok(0.8) }).reason, /does not beat the benchmark yet \(CPALS 0\.80\)/);
  assert.match(q({ mRm: ok(1.5), sss: { value: null }, pcs: { value: null } }).reason, /not enough data yet on whether it holds/);
  assert.equal(q({ actual: true, cpals: ok(1.4) }).queue, 'scale');
  assert.equal(q({ actual: true, cpals: ok(1.4), sss: { value: 72, dCas: 0 } }).queue, 'validation');
  assert.equal(q({ actual: true, cpals: ok(1.4), pcs: ok(60) }).queue, 'validation');
  assert.equal(q({ actual: true, cpals: ok(1.4), stage: { value: 'plateau' }, sss: { value: 85, dCas: -0.1 } }).queue, 'replication');
  assert.equal(q({ mRm: ok(1.5) }).queue, 'scale');
  assert.equal(q({ sss: { value: 50, dCas: 0.3 } }).queue, 'validation');
  assert.equal(q({ iqp: ok(30), cas: ok(2.2), cce: ok(0.6) }).queue, 'optimization');
  assert.equal(q({ cfr: { value: 'high', parts: { A: true, B: true, C: true }, peerMedian: 1.1 }, cas: ok(0.8) }).queue, 'refresh');
  assert.equal(q({ cfr: { value: 'medium', parts: { A: true, B: true }, peerMedian: null }, cas: ok(0.85) }).queue, 'refresh');
  assert.equal(q({}, { patternTired: true }).queue, 'refresh');
  assert.equal(q({ stage: { value: 'declining', reason: 'below the benchmark and unsteady' }, sss: { value: 40, dCas: -0.3 } }).queue, 'refresh');
  assert.equal(q({ stage: { value: 'spike' } }).queue, 'refresh');
  assert.equal(q({ cas: { value: null, why: 'fewer than 1,000 impressions' } }).queue, null);
  assert.match(q({ cas: { value: null, why: 'fewer than 1,000 impressions' } }).reason, /^Not enough data yet: fewer than 1,000 impressions\.$/);
  assert.equal(q({ exposed: false, cas: ok(1.5) }).queue, null);
  assert.match(q({ exposed: false, cas: ok(1.5) }).reason, /below the exposure/);
  assert.equal(q({ cas: ok(1.0), cce: ok(-0.2), cfc: ok(-10) }).queue, null);
  assert.equal(q({ cas: ok(1.3), cce: { value: null }, csr: { value: null }, cfc: { value: null }, sss: { value: null }, pcs: { value: null }, iqp: { value: null } }).queue, null);
  // Fatigue comes before a strong business read.
  assert.equal(q({ actual: true, cpals: ok(2), cfr: { value: 'high', parts: { A: true, B: true, C: true }, peerMedian: 1.1 }, cas: ok(0.8) }).queue, 'refresh');
});

// evidence-standards.md, "Language": an observational system does not claim proof or cause.
test('the words: nothing in the module or the page claims proof, cause or an experiment', () => {
  const banned = /\b(proven|prove[sd]?|caused|causes|causal|natural experiment|control group|treatment effect|near-experimental|confirms)\b/i;
  for (const f of ['lib/paid-metrics.js', 'lib/paid.js', 'routes/paid.js']) {
    const text = fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8')
      .split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');   // comments may quote the rule itself
    assert.doesNotMatch(text, banned, f);
  }
});

test('the sample file: early ads on the defaults, later ones on the account\'s history, and every kind of proposal', async () => {
  const csv = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'paid-sample.csv'), 'utf8').trim().split('\n');
  const head = csv[0].split(',');
  const rows = csv.slice(1).map(l => Object.fromEntries(l.split(',').map((v, i) => [head[i], v])));
  assert.ok(rows.every(r => r.ad_id.startsWith('sample-') && r.ad_name.startsWith('Sample')), 'the sample is labelled as a sample');
  const ads = [...Map.groupBy(rows, r => `${r.platform}:${r.ad_id}`)].map(([key, list]) => ({
    key, platform: list[0].platform, ad_id: list[0].ad_id, name: list[0].ad_name, account: list[0].account, pattern: list[0].pattern,
    platform_objective: list[0].objective, objective: m.canonicalObjective(list[0].platform, list[0].objective), objectiveChanged: false,
    start: list[0].day, end: list.at(-1).day,
    days: list.map(r => ({ day: r.day, impressions: Number(r.impressions), clicks: Number(r.clicks), spend: Number(r.spend), conversions: Number(r.conversions), value: null })),
  }));
  const r = m.analyse(ads, { defaults: { tiktok: { ctr: 0.01, cvr: 0.05, cpc: null }, meta: { ctr: 0.01, cvr: 0.05, cpc: null } } });
  const by = Object.fromEntries(r.ads.map(x => [x.ad.ad_id, x]));
  assert.equal(by['sample-tt-01'].b.source, 'default');
  assert.equal(by['sample-tt-05'].b.source, 'account');
  assert.equal(by['sample-tt-05'].proposal.queue, 'scale');
  assert.equal(by['sample-tt-05'].stage.value, 'peak');
  assert.equal(by['sample-tt-06'].proposal.queue, 'optimization');
  assert.equal(by['sample-tt-07'].proposal.queue, 'refresh');
  assert.equal(by['sample-mt-04'].proposal.queue, 'validation');
  assert.equal(by['sample-tt-08'].proposal.queue, null);
  assert.equal(by['sample-tt-08'].stage.value, 'emerging');
  assert.equal(by['sample-mt-05'].ad.objective, m.UNMAPPED);
  assert.equal(r.portfolio.dsc.value, 'unclear');
  assert.equal(r.portfolio.pwds.value, null);
  assert.ok(r.portfolio.notes.some(n => /MESSAGES/.test(n)));
  const tt = r.accounts.find(a => a.key === 'tiktok:FeedMe');
  assert.equal(tt.ccr.pattern, 'POV craving');
  assert.equal(tt.ccr.tier, 'moderate');
});

test('an ad with no spend in its last days is stopped: no stage from its part day, no proposal', () => {
  const steady = i => ({ impressions: 40000, clicks: 400, spend: 20 });
  // Ran 1-10 Oct, stopped part-way through its last day; another ad runs to 31 Oct, so the data ends then.
  const stopped = ad('stopped', { objective: 'traffic', n: 10, day: i => (i === 9 ? { impressions: 4000, clicks: 20, spend: 2 } : steady(i)) });
  const running = ad('running', { objective: 'traffic', n: 31, day: steady });
  const r = m.analyse([stopped, running], { defaults: { tiktok: { ctr: 0.01, cvr: 0.05, cpc: 0.05 } } });
  const by = Object.fromEntries(r.ads.map(x => [x.ad.ad_id, x]));
  assert.deepEqual(by.stopped.stopped, { last: '2026-10-10' });
  assert.equal(by.stopped.stage.value, 'stopped');
  assert.equal(by.stopped.proposal.queue, null, 'nothing is proposed for an ad that is not running');
  assert.match(by.stopped.proposal.reason, /^Stopped: no spend since 10 Oct/);
  assert.equal(by.stopped.stage.reason, 'no spend since 10 Oct');
  assert.equal(by.running.stopped, null);
  assert.notEqual(by.running.stage.value, 'stopped');
  // The same ad, read on its own last day, is not stopped: an old export reads the same on any day.
  assert.equal(m.analyse([stopped]).ads[0].stopped, null);
  assert.equal(m.analyse([stopped], { today: '2026-10-12' }).ads[0].stopped, null, 'two quiet days are not enough');
  assert.deepEqual(m.analyse([stopped], { today: '2026-10-14' }).ads[0].stopped, { last: '2026-10-10' });
});

test('a declining ad above the benchmark is not called "below the benchmark"', () => {
  const s = { value: 10, dCas: -0.4 }, c = { value: 5, peak: 1 }, f = { value: 'low' };
  const t = { impressions: 100000, spend: 400 };
  const above = m.cls({ platform: 'tiktok' }, t, { cas: { value: 1.99 }, sss: s, cbr: c, cfr: f });
  assert.equal(above.value, 'declining');
  assert.doesNotMatch(above.reason, /below the benchmark/);
  assert.match(above.reason, /above the benchmark but falling from where it started, and unsteady/);
  const below = m.cls({ platform: 'tiktok' }, t, { cas: { value: 0.7 }, sss: s, cbr: c, cfr: { value: 'high' } });
  assert.equal(below.reason, 'below the benchmark, and tired');
});

test('conversions on a traffic or engagement ad are shown, never counted as installs or sales', () => {
  const day = () => ({ impressions: 20000, clicks: 200, spend: 20, conversions: 30 });
  const r = m.analyse([ad('click', { objective: 'traffic', day }), ad('install', { objective: 'app', day })]);
  const by = Object.fromEntries(r.ads.map(x => [x.ad.ad_id, x]));
  assert.equal(by.click.conversionsIgnored, true);
  assert.equal(by.click.t.conversions, 300, 'the number itself is kept');
  assert.equal(by.click.actual, false, 'no actuals from a click objective');
  assert.equal(by.install.conversionsIgnored, false);
  assert.equal(by.install.actual, true);
  assert.deepEqual([...m.CONVERTING], ['app', 'sales', 'leads']);
});
