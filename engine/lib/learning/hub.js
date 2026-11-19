// The Hub's learning card (public/r16/spaces/hub.js, blocks "learned" and "yes"), only for a brand with learning on:
// the last "what I learned today" report, the calibration in brief, and the proposals that wait for a yes. Staff-safe:
// no cost and no prompt text (a prompt version is named by its label only), as every API response.
import * as store from './store.js';
import { calibration } from './calibration.js';

const KINDS = ['precedent', 'prompt_swap', 'autonomy'];

export function learningData(now = Date.now()) {
  const snap = store.snapshot();
  const c = calibration({ days: 30, checkpoint: '7d', now });
  const report = snap?.report?.lines ? { day: snap.day, title: snap.report.title || 'What I learned today', lines: snap.report.lines.map(String) } : null;
  return {
    report,
    replay: snap?.replay?.line ? { day: snap.day, line: String(snap.replay.line) } : null,
    ladder: snap?.items?.ladder?.line ? { line: String(snap.items.ladder.line) } : null,
    proposals: store.proposals({ status: 'pending' }).filter(p => KINDS.includes(p.kind))
      .map(p => ({ id: p.id, kind: p.kind, title: p.title, body: p.body, evidence: p.evidence })),
    calibration: { n: c.n, brier: c.brier, topMatch: c.topMatch },
  };
}
