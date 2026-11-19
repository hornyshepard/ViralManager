// The "what I learned today" card: plain template sentences from the numbers, no model call, so it costs nothing and
// says the same thing for the same numbers. Later tasks add their own lines through `extra` (a list of strings).
import { B } from '../brand-context.js';
import * as cp from '../checkpoints.js';
import { scorable } from './outcomes.js';
import { DIMENSIONS } from '../anatomy.js';

export const TITLE = 'What I learned today';
const pct = x => `${Math.round(x * 100)}%`;
const FORTNIGHT = 14 * 864e5;
const sqlTime = t => new Date(t).toISOString().replace('T', ' ').slice(0, 19);

// The brand's 48h checkpoints of posts from the last fortnight: how many, how many could be judged, how many beat the median.
export function outcomes48(now = Date.now()) {
  const rows = cp.forBrand(B(), { mark: '48h', since: sqlTime(new Date(now).getTime() - FORTNIGHT) });
  const judged = rows.filter(scorable);
  return { reached: rows.length, judged: judged.length, beat: judged.filter(r => r.ratio > 1).length };
}

const avg = x => String(Math.round(x * 10) / 10);
// The weekly replay's sentence (replay.js), or null (no sentence for a replay stopped by the spend limits).
export function replayLine(r) {
  if (r?.status === 'learning') return `Replay: the new memory ranked your pick higher (avg rank ${avg(r.oldMean)} → ${avg(r.newMean)}).`;
  if (r?.status === 'not_learning') return `Replay: Vetto is not learning: the new memory did not rank your pick higher (${avg(r.oldMean)} → ${avg(r.newMean)}).`;
  if (r?.status === 'too_few') return 'Replay: not enough sets to tell yet.';
  if (r?.status === 'no_baseline') return 'Replay starts next week.';
  return null;
}

// Where the team's picks and the results disagree (learners.disagreements), at most 3 sentences.
export const disagreementLines = list => list.slice(0, 3).map(x => {
  const what = `${String(x.value).replace(/[_-]/g, ' ')} (${(DIMENSIONS[x.dim]?.label || x.dim).toLowerCase()})`;
  return x.taste > 0 ? `Your picks favour ${what}, but results say it underperforms.` : `Your picks pass over ${what}, but results say it outperforms.`;
});

// The precedent proposals that wait for a yes, as one sentence, or null.
export const waitingLine = n => (n ? `${n} ${n === 1 ? 'precedent is' : 'precedents are'} waiting for your yes.` : null);

// calibration: the 7d calibration() (30 days); fortnight: the pick calibration() over 14 days (its topMatch).
export function build({ day, calibration, fortnight, outcomes, extra = [] }) {
  const lines = [];
  if (!outcomes.judged) lines.push('Not enough posts to judge yet.');
  else lines.push(`${outcomes.judged} ${outcomes.judged === 1 ? 'post' : 'posts'} reached 48h; ${outcomes.beat} beat the median.`);
  const tm = fortnight?.topMatch;
  if (tm?.n) lines.push(`Top pick matched your pick ${Math.round(tm.rate * tm.n)} of ${tm.n} times this fortnight.`);
  if (calibration?.n) lines.push(`Calibration: predictions said ${pct(calibration.predicted)}, ${pct(calibration.observed)} happened.`);
  lines.push(...extra.filter(Boolean));
  return { title: TITLE, day, lines,
    numbers: { reached48: outcomes.reached, judged48: outcomes.judged, beat48: outcomes.beat,
      topMatch: tm ? { n: tm.n, rate: tm.rate } : { n: 0, rate: null },
      calibration: calibration ? { n: calibration.n, brier: calibration.brier, predicted: calibration.predicted, observed: calibration.observed } : null } };
}
