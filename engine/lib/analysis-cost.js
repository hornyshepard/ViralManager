// What reading a Radar save costs: its format analysis (lib/jobs.js analyzeRadar) is one Claude call on the model the
// router gives the task 'analysis' (lib/router.js, text.think), at that model's price (lib/models.js), for the tokens
// such a call really takes. The estimate was a fixed $0.08 until 10 Dec 2026, when one analysis on staging cost $0.13:
// the call moved to a dearer model and the number did not follow. Now it follows the model and the calls made.
//   - the tokens: the average of the last real analyses (any brand: the size of a call, not a brand's data), once there
//     are at least MIN_SEEN; before that, a typical call (the rulebook, the anatomy, the frames in; the reading out);
//   - the price: the model's list price per million tokens; a model with no price counts at the highest known rate.
// Rounded up to the cent, so the estimate is never under what a typical call costs.
import { all } from './db.js';
import { modes } from './config.js';
import * as router from './router.js';
import * as models from './models.js';
import { unpricedRate } from './trace.js';

export const TYPICAL = { input: 15000, output: 4000 };
export const MIN_SEEN = 3;

// every brand's calls: only their size is read, never a brand's prompt or answer
export function tokens() {
  const seen = all(`SELECT input_tokens AS i, output_tokens AS o FROM generations WHERE task = 'analysis' AND input_tokens > 0 AND output_tokens > 0
    ORDER BY id DESC LIMIT 20 /* every brand */`);
  if (seen.length < MIN_SEEN) return { ...TYPICAL, from: 'typical' };
  const avg = k => Math.round(seen.reduce((s, r) => s + Number(r[k]), 0) / seen.length);
  return { input: avg('i'), output: avg('o'), from: `the last ${seen.length} analyses` };
}

export function modelOf() {
  try { return router.route('analysis').model || null; } catch { return null; }
}

// USD, rounded up to the cent; 0 when Claude is in demo mode (nothing is paid).
export function analysisUsd() {
  if (modes.claude === 'demo') return 0;
  const m = modelOf();
  const rate = models.MODELS[m]?.unit === 'tokens' ? models.MODELS[m].rate : null;
  const per = rate ? { input: rate[0] / 1e6, output: rate[1] / 1e6 } : unpricedRate();
  const t = tokens();
  return Math.max(0.01, Math.ceil((t.input * per.input + t.output * per.output) * 100 - 1e-9) / 100);
}
