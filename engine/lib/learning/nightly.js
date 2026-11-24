// The learning job, once a night per brand with learning on (from 03:00 where the brand is): fresh metrics, the
// outcomes, the scores, the learners, the ladder, the weekly replay (Mondays), then the "what I learned today" report.
// Each step runs on its own: one failing does not stop the rest, and the day is marked done only when none failed, so
// the next tick retries. A rerun writes nothing twice (every event has a dedupe key, the snapshot is an upsert).
import { brandCtx } from '../brand-kit-store.js';
import { todayIn } from '../market.js';
import * as store from './store.js';
import * as outcomes from './outcomes.js';
import * as calibration from './calibration.js';
import * as report from './report.js';
import * as memory from './memory.js';
import * as replay from './replay.js';
import * as learners from './learners.js';
import * as rubric from './rubric.js';
import * as lessons from './lessons.js';
import * as autonomy from './autonomy.js';

export const HOUR_LOCAL = 3;
const HOUR = 3600 * 1000;
const tz = () => brandCtx()?.market?.timezone;
const hourIn = (zone, d) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone || 'UTC', hour: 'numeric', hourCycle: 'h23' })
  .formatToParts(d).find(p => p.type === 'hour').value);
const isMonday = day => new Date(`${day}T12:00:00Z`).getUTCDay() === 1;

// True once a day: learning is on, it is 03:00 or later where the brand is, and today's run has not finished.
export function due(now = new Date()) {
  if (!store.learningOn()) return false;
  if (hourIn(tz(), now) < HOUR_LOCAL) return false;
  return store.setting('last_learning_day') !== todayIn(tz(), now);
}

// deps.pullAllMetrics: the scheduler's metric pull (left out: no pull). deps.override[step]: a test's stand-in for a step.
export async function run(now = new Date(), { force = false, deps = {} } = {}) {
  if (!force && !store.learningOn()) return { day: null, steps: {}, report: null, off: true };
  const day = todayIn(tz(), now);
  const ms = now.getTime();
  const steps = {};
  const ctx = { now: ms, day, extra: [] };
  const STEPS = [
    ['metrics', async () => {
      const last = Number(store.setting('last_metrics_pull') || 0);
      if (!deps.pullAllMetrics || ms - last < 6 * HOUR) return 'skipped';
      store.setSetting('last_metrics_pull', String(ms));
      await deps.pullAllMetrics();
    }],
    ['outcomes', () => { outcomes.checkpoints(ms); outcomes.followers(ms); outcomes.abandoned(ms); }],
    ['score', () => { calibration.score(ms); }],
    ['learn', () => {
      const m = memory.build({ asOf: ms });
      const taste = learners.taste({ now: ms }), results = learners.results({ now: ms });
      store.saveSnapshot(day, { memory: m.text, taste, results, rubric: rubric.weights({ results }), items: { ...(store.snapshot(day)?.items || {}), memory: { ...m.items, version: m.version } } });
      ctx.extra.push(...report.disagreementLines(learners.disagreements(taste, results)));
      lessons.proposePrecedents({ taste, results });
      ctx.extra.push(...lessons.lessons({ taste, results }).slice(0, 3).map(l => l.sentence));
    }],
    ['ladder', () => {
      const r = autonomy.step(ms);
      store.saveSnapshot(day, { items: { ...(store.snapshot(day)?.items || {}), ladder: { level: r.level, line: r.line, gate: r.gate } } });
      if (r.dropped || r.proposed) ctx.extra.push(r.line);
    }],
    ['replay', async () => {
      if (!isMonday(day)) return 'skipped';
      const r = await replay.run(new Date(ms));
      if (r.line) ctx.extra.push(r.line);
    }],
    ['report', () => {
      const card = report.build({ day, outcomes: report.outcomes48(ms), extra: [...ctx.extra, report.waitingLine(store.proposals({ kind: 'precedent', status: 'pending' }).length)],
        calibration: calibration.calibration({ days: 30, checkpoint: '7d', now: ms }),
        fortnight: calibration.calibration({ days: 14, checkpoint: '7d', now: ms }) });
      store.saveSnapshot(day, { report: card });
      ctx.report = card;
    }],
  ];
  for (const [name, fn] of STEPS) {
    try { steps[name] = (await (deps.override?.[name] || fn)(ctx)) === 'skipped' ? 'skipped' : 'ok'; }
    catch (e) { steps[name] = String(e?.message || e).slice(0, 300) || 'failed'; }
  }
  const failed = Object.values(steps).some(v => v !== 'ok' && v !== 'skipped');
  if (!failed) store.setSetting('last_learning_day', day);
  return { day, steps, report: ctx.report || null, failed };
}
