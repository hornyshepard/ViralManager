// The weekly replay test: is Vetto learning? Last week's sets (predicted, then picked) are ranked again twice: with the
// memory of a week ago (the snapshot 7 or more days old) and with today's memory, built without the set's own pick so
// the answer is not in it. If today's memory puts the picks higher on average, it is learning. Mondays, from the nightly
// job. Every model call goes through the spend cap; one replay also stops at its own ceiling (RUN_CEILING_USD).
import { brandCtx } from '../brand-kit-store.js';
import { todayIn } from '../market.js';
import * as spend from '../spend.js';
import * as store from './store.js';
import { eventsAll } from './store.js';
import * as memory from './memory.js';
import { rankOptions, ESTIMATE_USD } from './predict.js';
import { replayLine } from './report.js';

export const MIN_SETS = 3;
export const RUN_CEILING_USD = 0.5;
const WEEK = 7 * 864e5;
const minusDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
const rankOf = (ranked, key) => ranked.find(r => String(r.key) === String(key))?.rank ?? null;

// Last week's sets that have both a prediction and a pick: [{set, chosen, options}].
function lastWeek(now) {
  const picks = new Map(eventsAll({ kind: 'decide', action: 'pick' }).map(e => [`${e.subject_type}:${e.subject_id}`, e]));
  return eventsAll({ kind: 'predict', action: 'rank' })
    .filter(e => { const t = Date.parse(e.at); return t >= now - WEEK && t <= now; })
    .map(e => ({ set: `${e.subject_type}:${e.subject_id}`, pick: picks.get(`${e.subject_type}:${e.subject_id}`), options: e.payload.options || [] }))
    .filter(x => x.pick && x.options.length >= 2)
    .map(x => ({ set: x.set, chosen: x.pick.payload.chosen, options: x.options.map(o => ({ key: o.key, what: o.what, blocked: Boolean(o.blocked) })) }));
}

// ceilingUsd: this replay's own limit on planned model spend (tests lower it).
export async function run(now = new Date(), { ceilingUsd = RUN_CEILING_USD } = {}) {
  const ms = new Date(now).getTime();
  const day = todayIn(brandCtx()?.market?.timezone, new Date(ms));
  const done = r => { const out = { ...r, ...(replayLine(r) ? { line: replayLine(r) } : {}) }; store.saveSnapshot(day, { replay: out }); return out; };
  const base = store.snapshotOnOrBefore(minusDays(day, 7));
  const sets = lastWeek(ms);
  if (!base) return done({ status: 'no_baseline', n: sets.length, oldMean: null, newMean: null, sets: [] });
  if (sets.length < MIN_SETS) return done({ status: 'too_few', n: sets.length, oldMean: null, newMean: null, sets: [] });
  const out = [];
  let planned = 0;
  for (const s of sets) {
    if (planned + 2 * ESTIMATE_USD > ceilingUsd) return done({ status: 'skipped_budget', n: out.length, oldMean: null, newMean: null, sets: out });
    try { spend.guard('text', 2 * ESTIMATE_USD); } catch (e) {
      if (e instanceof spend.SpendCapError) return done({ status: 'skipped_budget', n: out.length, oldMean: null, newMean: null, sets: out });
      throw e;
    }
    planned += 2 * ESTIMATE_USD;
    const old = await rankOptions(s.options, { memoryText: base.memory || '' });
    const fresh = await rankOptions(s.options, { memoryText: memory.build({ asOf: ms, excludeSets: [s.set] }).text });
    if (old.demo || fresh.demo) continue;   // a demo answer says nothing about the memory
    const oldRank = rankOf(old.ranked, s.chosen), newRank = rankOf(fresh.ranked, s.chosen);
    if (oldRank != null && newRank != null) out.push({ set: s.set, chosen: s.chosen, oldRank, newRank });
  }
  if (out.length < MIN_SETS) return done({ status: 'too_few', n: out.length, oldMean: null, newMean: null, sets: out });
  const oldMean = mean(out.map(s => s.oldRank)), newMean = mean(out.map(s => s.newRank));
  return done({ status: newMean < oldMean ? 'learning' : 'not_learning', n: out.length, oldMean, newMean, sets: out });
}
