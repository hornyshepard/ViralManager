// The brand's scoring rubric: a weight per label value (hook type, angle, framework) that nudges a prediction's score
// up or down. Views first: the results learner's lift (the Radar corpus); then, at RATE_WEIGHT, our own posts' share
// and like rates at 7 days. Each term is shrunk toward 0 on small samples and the sum is clipped. It changes every night
// on its own (no proposal): it only reorders what the model already judged close.
import crypto from 'node:crypto';
import { B } from '../brand-context.js';
import { CORE } from '../anatomy.js';
import * as cp from '../checkpoints.js';
import { median } from '../patterns.js';
import { results as resultsLift } from './learners.js';
import { snapshot, eventsAll } from './store.js';

export const SHRINK = 10, CLIP = 1, ALPHA = 0.5, RATE_WEIGHT = 0.5;
const IDENTITY = Object.freeze({ version: '', w: {} });
const shrink = x => (x && Number.isFinite(x.lift) ? x.lift * x.n / (x.n + SHRINK) : 0);
const clip = x => Math.max(-CLIP, Math.min(CLIP, x));
const logit = p => Math.log(p / (1 - p));
const sigmoid = x => 1 / (1 + Math.exp(-x));

// Our posts at 7 days, by the labels their prediction gave them: per value, how many and the lift of the median share
// and like rates (the mean of the two that can be computed) over all our posts'.
export function rates() {
  const labels = new Map();
  for (const e of eventsAll({ kind: 'predict', action: 'rank' })) {
    for (const o of e.payload.options || []) if (o.piece?.type === 'production' && o.features) labels.set(Number(o.piece.id), o.features);
  }
  const posts = cp.forBrand(B(), { mark: '7d' }).filter(r => r.views > 0 && labels.has(Number(r.production_id)))
    .map(r => ({ features: labels.get(Number(r.production_id)), share: (r.shares ?? NaN) / r.views, like: (r.likes ?? NaN) / r.views }));
  const base = { share: median(posts.map(p => p.share)), like: median(posts.map(p => p.like)) };
  return Object.fromEntries(CORE.map(d => {
    const by = new Map();
    for (const p of posts) { const v = p.features[d]; if (v) (by.get(v) || by.set(v, []).get(v)).push(p); }
    return [d, Object.fromEntries([...by].map(([v, ps]) => {
      const lifts = ['share', 'like'].map(k => { const m = median(ps.map(p => p[k])); return m > 0 && base[k] > 0 ? Math.log(m / base[k]) : null; }).filter(x => x !== null);
      return [v, { n: ps.length, lift: lifts.length ? lifts.reduce((s, x) => s + x, 0) / lifts.length : 0 }];
    }))];
  }));
}

// The weights from the two terms (computed when left out). version: 12 hex of their JSON.
export function weights({ results = resultsLift(), rates: own = rates() } = {}) {
  const w = {};
  for (const d of CORE) {
    const values = new Set([...Object.keys(results?.[d] || {}), ...Object.keys(own?.[d] || {})]);
    for (const v of [...values].sort()) {
      const x = clip(shrink(results?.[d]?.[v]) + RATE_WEIGHT * shrink(own?.[d]?.[v]));
      if (x) (w[d] ||= {})[v] = x;
    }
  }
  return { version: crypto.createHash('sha1').update(JSON.stringify(w)).digest('hex').slice(0, 12), w };
}

// The night's rubric (the latest snapshot), or the identity rubric.
export function current() {
  const r = snapshot()?.rubric;
  return r?.version ? { version: r.version, w: r.w || {} } : IDENTITY;
}

export const apply = (features, rubric) => CORE.reduce((s, d) => s + (rubric?.w?.[d]?.[features?.[d]] || 0), 0);

// The score a prediction ranks by: p moved by the rubric on the logit scale; p itself when the rubric says nothing.
export function score(p, features, rubric) {
  const a = apply(features, rubric);
  if (!a) return p;
  return sigmoid(logit(Math.min(0.99, Math.max(0.01, p))) + ALPHA * a);
}
