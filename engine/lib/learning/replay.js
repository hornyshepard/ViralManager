// The weekly replay test: is Vetto learning? Last week's sets (predicted, then picked) are ranked again twice: with the
// memory of a week ago (the snapshot 7 or more days old) and with today's memory, built without the set's own pick so
// the answer is not in it. If today's memory puts the picks higher on average, it is learning. Mondays, from the nightly
// job. Every model call goes through the spend cap; one replay also stops at its own ceiling (RUN_CEILING_USD).
// A challenger prompt (store.challenger) also ranks every set with today's memory; when it puts the picks higher than
// the champion two weeks in a row, it proposes a swap (prompt_swap) that waits for an admin's yes. It never swaps itself.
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
  const ch = store.challenger();
  const perSet = (ch ? 3 : 2) * ESTIMATE_USD;
  const out = [];
  let planned = 0;
  for (const s of sets) {
    if (planned + perSet > ceilingUsd) return done({ status: 'skipped_budget', n: out.length, oldMean: null, newMean: null, sets: out });
    try { spend.guard('text', perSet); } catch (e) {
      if (e instanceof spend.SpendCapError) return done({ status: 'skipped_budget', n: out.length, oldMean: null, newMean: null, sets: out });
      throw e;
    }
    planned += perSet;
    const old = await rankOptions(s.options, { memoryText: base.memory || '' });
    const memoryText = memory.build({ asOf: ms, excludeSets: [s.set] }).text;
    const fresh = await rankOptions(s.options, { memoryText });
    const trial = ch ? await rankOptions(s.options, { memoryText, prompt: ch }) : null;
    if (old.demo || fresh.demo || trial?.demo) continue;   // a demo answer says nothing about the memory
    const oldRank = rankOf(old.ranked, s.chosen), newRank = rankOf(fresh.ranked, s.chosen);
    const chRank = trial ? rankOf(trial.ranked, s.chosen) : null;
    if (oldRank != null && newRank != null && (!ch || chRank != null)) out.push({ set: s.set, chosen: s.chosen, oldRank, newRank, ...(ch ? { challengerRank: chRank } : {}) });
  }
  if (out.length < MIN_SETS) return done({ status: 'too_few', n: out.length, oldMean: null, newMean: null, sets: out });
  const oldMean = mean(out.map(s => s.oldRank)), newMean = mean(out.map(s => s.newRank));
  return done({ status: newMean < oldMean ? 'learning' : 'not_learning', n: out.length, oldMean, newMean, sets: out, ...(ch ? challengerWeek(day, ch, out, newMean) : {}) });
}

// This week's challenger result and the run of weeks it won in a row (the last Monday's snapshot); at 2, the proposal.
function challengerWeek(day, ch, sets, championMean) {
  const chMean = mean(sets.map(s => s.challengerRank));
  const wins = chMean < championMean;
  const prev = store.snapshot(minusDays(day, 7))?.replay;
  const streak = wins ? (prev?.challenger?.id === ch.id ? Number(prev.challenger_wins) || 0 : 0) + 1 : 0;
  const means = [...(streak > 1 ? prev.means || [] : []), { day, champion: championMean, challenger: chMean }].slice(-streak || -1);
  if (streak >= 2) {
    store.addProposal({ kind: 'prompt_swap', title: `Try ranking prompt "${ch.label}"`,
      body: `On the weekly replay, the ranking prompt "${ch.label}" put your picks higher than the current one ${streak} weeks in a row.`,
      evidence: { label: ch.label, weeks: streak, means }, ref: String(ch.id), dedupeKey: `prompt_swap:${ch.id}` });
  }
  return { challenger: { id: ch.id, label: ch.label, mean: chMean, wins }, challenger_wins: streak, means };
}
