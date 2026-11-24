// Two learners, kept apart. Taste: what the team picks (each pick against the labels the prediction gave its options).
// Results: what performs (the brand's Radar corpus: each label's median outlier against the corpus median, from videos
// 7 days or older). Where they pull in opposite directions on enough evidence, Vetto says so instead of averaging them.
// Lifts are natural logs: 0 is no difference, above 0 more than usual, below 0 less.
import { CORE } from '../anatomy.js';
import * as patterns from '../patterns.js';
import { eventsAll } from './store.js';

export const MIN_N = 5, MIN_LIFT = 0.2;
const MIN_AGE_DAYS = 7;
const DAY = 864e5;
const setOf = e => `${e.subject_type}:${e.subject_id}`;

// For each label value: how often it was shown, how often picked, and the lift of its pick share over the dimension's.
export function taste({ days = 90, now = Date.now() } = {}) {
  const from = now - days * DAY;
  const picks = new Map(eventsAll({ kind: 'decide', action: 'pick' }).filter(e => { const t = Date.parse(e.at); return t >= from && t <= now; }).map(e => [setOf(e), e.payload.chosen]));
  const counts = Object.fromEntries(CORE.map(d => [d, new Map()]));
  for (const e of eventsAll({ kind: 'predict', action: 'rank' })) {
    if (!picks.has(setOf(e))) continue;
    const chosen = String(picks.get(setOf(e)));
    for (const o of e.payload.options || []) {
      for (const d of CORE) {
        const v = o.features?.[d];
        if (!v) continue;
        const c = counts[d].get(v) || counts[d].set(v, { shown: 0, picked: 0 }).get(v);
        c.shown++;
        if (String(o.key) === chosen) c.picked++;
      }
    }
  }
  return Object.fromEntries(CORE.map(d => {
    const vals = [...counts[d]];
    const S = vals.reduce((s, [, c]) => s + c.shown, 0), P = vals.reduce((s, [, c]) => s + c.picked, 0);
    return [d, Object.fromEntries(vals.map(([v, c]) => [v, { n: c.shown, shown: c.shown, picked: c.picked,
      lift: Math.log(((c.picked + 1) / (c.shown + 2)) / ((P + 1) / (S + 2))) }]))];
  }));
}

// For each label value in the brand's Radar corpus: how many videos, and the lift of their median outlier.
export function results({ now = Date.now() } = {}) {
  const rows = patterns.rows(now).filter(r => r.anatomy && !r.duplicate && r.age !== null && r.age >= MIN_AGE_DAYS && typeof r.outlier === 'number' && r.outlier > 0);
  return Object.fromEntries(CORE.map(d => {
    const by = new Map();
    for (const r of rows) {
      const l = r.anatomy.labels?.[d];
      if (!l?.value || l.value === 'unclear') continue;
      (by.get(l.value) || by.set(l.value, []).get(l.value)).push(r.outlier);
    }
    const base = patterns.median([...by.values()].flat());
    return [d, base ? Object.fromEntries([...by].map(([v, xs]) => [v, { n: xs.length, lift: Math.log(patterns.median(xs) / base) }])) : {}];
  }));
}

// The label values where the team's picks and the results pull in opposite directions, both on enough evidence.
export function disagreements(t, r) {
  const out = [];
  for (const d of CORE) {
    for (const [value, a] of Object.entries(t?.[d] || {})) {
      const z = r?.[d]?.[value];
      if (!z || a.n < MIN_N || z.n < MIN_N || Math.abs(a.lift) < MIN_LIFT || Math.abs(z.lift) < MIN_LIFT || Math.sign(a.lift) === Math.sign(z.lift)) continue;
      out.push({ dim: d, value, taste: a.lift, results: z.lift, n: { taste: a.n, results: z.n } });
    }
  }
  return out.sort((x, y) => Math.min(Math.abs(y.taste), Math.abs(y.results)) - Math.min(Math.abs(x.taste), Math.abs(x.results)));
}

