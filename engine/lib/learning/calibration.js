// Scoring Vetto's predictions (predict/rank) against what happened: at the pick (was the predicted top the pick, and
// where did the pick rank), then at 48h and 7d (did the picked piece beat the account's rolling median, and the Brier
// score of the predicted chance). The results are lib/checkpoints.js's rows. Each score is a predict/score event
// under its prediction, written once.
import * as ledger from '../ledger.js';
import * as cp from '../checkpoints.js';
import { eventsAll } from './store.js';
import { scorable } from './outcomes.js';

const DAY = 864e5;
const r4 = x => Math.round(x * 1e4) / 1e4;
const SCORED_MARKS = ['48h', '7d'];

const pickOf = e => ledger.events({ kind: 'decide', action: 'pick', subjectType: e.subject_type, subjectId: e.subject_id, limit: 1 })[0] || null;

// Writes the scores that are due. Returns how many it wrote.
export function score(now = Date.now()) {
  const t = new Date(now).getTime();
  let added = 0;
  const put = (e, checkpoint, payload) => {
    if (ledger.record({ vetto: true }, { kind: 'predict', action: 'score', subject: { type: e.subject_type, id: e.subject_id }, parent: e.id,
      dedupeKey: `score:${e.id}:${checkpoint}`, payload: { checkpoint, ...payload } })) added++;
  };
  for (const e of eventsAll({ kind: 'predict', action: 'rank', since: new Date(t - 90 * DAY) })) {
    const pick = pickOf(e);
    if (!pick) continue;
    const chosen = pick.payload.chosen;
    const opt = (e.payload.options || []).find(o => String(o.key) === String(chosen));
    if (!opt) continue;
    put(e, 'pick', { top_match: String(e.payload.top) === String(chosen), chosen_rank: opt.rank, chosen });
    if (opt.piece?.type !== 'production') continue;
    for (const row of cp.forProduction(opt.piece.id)) {
      if (!SCORED_MARKS.includes(row.mark) || !scorable(row)) continue;
      const beat = row.ratio > 1;
      put(e, row.mark, { chosen, predicted_p: opt.p, ratio: row.ratio, beat_median: beat, brier: r4((opt.p - (beat ? 1 : 0)) ** 2) });
    }
  }
  return added;
}

// The calibration of the last `days`: how many scores at that checkpoint, the mean Brier score, five buckets of the
// predicted chance with what happened in each, and how often the predicted top was the pick.
export function calibration({ days = 30, checkpoint = '7d', now = Date.now() } = {}) {
  const since = new Date(new Date(now).getTime() - days * DAY);
  const all = eventsAll({ kind: 'predict', action: 'score', since });
  const at = all.filter(e => e.payload.checkpoint === checkpoint);
  const picks = all.filter(e => e.payload.checkpoint === 'pick');
  const mean = xs => (xs.length ? r4(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const buckets = [0, 0.2, 0.4, 0.6, 0.8].map(lo => {
    const hi = r4(lo + 0.2);
    const xs = at.filter(e => e.payload.predicted_p >= lo && (hi === 1 ? e.payload.predicted_p <= 1 : e.payload.predicted_p < hi));
    return { lo, hi, n: xs.length, predicted: mean(xs.map(e => e.payload.predicted_p)), observed: mean(xs.map(e => (e.payload.beat_median ? 1 : 0))) };
  });
  return { n: at.length, brier: mean(at.map(e => e.payload.brier)), buckets,
    predicted: mean(at.map(e => e.payload.predicted_p)), observed: mean(at.map(e => (e.payload.beat_median ? 1 : 0))),
    topMatch: { n: picks.length, rate: mean(picks.map(e => (e.payload.top_match ? 1 : 0))) } };
}
