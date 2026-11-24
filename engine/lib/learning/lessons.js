// Lessons: label values where the team's picks (taste) and the results agree, strongly and on enough evidence. Each
// becomes a precedent proposal that waits for an admin's yes on the Hub; approved, it is a precedent of the brand (kind:
// the anatomy dimension, value: the label): strong when both favour it, didn't work when both avoid it. A no may be asked
// once more (a second proposal), never a third time. What the yes does is store.APPLY.precedent.
import { DIMENSIONS } from '../anatomy.js';
import { MIN_N } from './learners.js';
import * as store from './store.js';

export const PRECEDENT_LIFT = 0.3;
const what = (dim, value) => `${String(value).replace(/[_-]/g, ' ')} (${(DIMENSIONS[dim]?.label || dim).toLowerCase()})`;

// [{dim, value, taste, results, n:{taste, results}, sentence}], strongest first.
export function lessons({ taste, results }) {
  const out = [];
  for (const [dim, values] of Object.entries(taste || {})) {
    for (const [value, a] of Object.entries(values || {})) {
      const z = results?.[dim]?.[value];
      if (!z || a.n < MIN_N || z.n < MIN_N || Math.abs(a.lift) < PRECEDENT_LIFT || Math.abs(z.lift) < PRECEDENT_LIFT || Math.sign(a.lift) !== Math.sign(z.lift)) continue;
      const sentence = a.lift > 0 ? `Your picks favour ${what(dim, value)}, and results agree: it outperforms.`
        : `Your picks pass over ${what(dim, value)}, and results agree: it underperforms.`;
      out.push({ dim, value, taste: a.lift, results: z.lift, n: { taste: a.n, results: z.n }, sentence });
    }
  }
  return out.sort((x, y) => Math.min(Math.abs(y.taste), Math.abs(y.results)) - Math.min(Math.abs(x.taste), Math.abs(x.results)));
}

// Proposes each lesson not yet waiting, approved or asked twice. Returns how many it added.
export function proposePrecedents({ taste, results }) {
  const had = store.proposals({ kind: 'precedent' });
  let added = 0;
  for (const l of lessons({ taste, results })) {
    const ref = `${l.dim}:${l.value}`;
    const before = had.filter(p => p.ref === ref);
    if (before.length >= 2 || before.some(p => p.status !== 'rejected')) continue;
    const strong = l.taste > 0;
    const id = store.addProposal({ kind: 'precedent', ref, body: l.sentence,
      title: strong ? `Make "${l.value}" a strong precedent (${l.dim.replace(/_/g, ' ')})` : `Mark "${l.value}" as didn't work (${l.dim.replace(/_/g, ' ')})`,
      evidence: { taste: l.taste, results: l.results, n: l.n, strength: strong ? 'strong' : 'didnt_work' },
      dedupeKey: `precedent:${ref}${before.length ? ':2' : ''}` });
    if (id) added++;
  }
  return added;
}

