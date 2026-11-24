// Boost tests (Stage → Boost tests, 4 Nov 2026): the ab-testing skill (.agents/skills/ab-testing) as arithmetic, so a
// plan is free and the same every time. The team's plan of 26 Oct: post a batch organically, boost each post with a
// small budget, then scale or kill. The skill adds what that plan lacked: one variable, a read point fixed in advance,
// and what the budget can and cannot detect.
//   plan(inputs)   → impressions per version to see the lift, days at the budget, the read point and its thresholds
//   verdict(t, r)  → wait | scale | kill | read again | no difference, for one reading (impressions, 6-second views)
// The metric is the 6-second view rate (6-second views per impression): the one a small boost can move enough to read.
// Follows and downloads are shown as what the budget cannot detect, with the impressions they would need.
// Vetto launches nothing: a person starts the boost in TikTok after a yes, and types the numbers back here.
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';

db.exec(`CREATE TABLE IF NOT EXISTS boost_tests (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, variable TEXT NOT NULL, hypothesis TEXT NOT NULL DEFAULT '', inputs TEXT NOT NULL,
  plan TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'planned', created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec(`CREATE TABLE IF NOT EXISTS boost_test_reads (
  id INTEGER PRIMARY KEY, test_id INTEGER NOT NULL REFERENCES boost_tests(id), label TEXT NOT NULL, impressions INTEGER NOT NULL,
  views_6s INTEGER NOT NULL, verdict TEXT NOT NULL, read_by INTEGER, read_at TEXT DEFAULT CURRENT_TIMESTAMP)`);

// The starting numbers: TikTok Ads, 2-10 Oct 2026 (.claude/board/TIKTOK-ADS-INVENTAR-2026-11-01.md): about 0.45 in the ad account's currency per
// 1,000 impressions, 1.2% 6-second views, 0.003% of impressions became a follow. A boost's price per 1,000 differs: the
// team types its own; these only fill the form.
export const DEFAULTS = { baseline: 0.012, lift: 0.5, cpm: 2, daily: 5, posts: 1, followRate: 0.00003 };
export const LIMITS = { baseline: [0.0005, 0.5], lift: [0.05, 3], cpm: [0.1, 50], daily: [1, 500], posts: [1, 30], followRate: [0.000001, 0.05] };
export const VARIABLES = ['the first 2 seconds (hook)', 'the words on screen', 'the sound', 'the length', 'the voucher', 'the account'];
export const STATUSES = { planned: 'Planned', running: 'Running', scaled: 'Scaled', killed: 'Killed', closed: 'Closed' };
const ALPHA = 0.05, POWER = 0.8;

// The inverse of the normal distribution (Acklam), enough for z values of tests.
export function zOf(p) {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) return -zOf(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// Impressions per version to tell p from p × (1 + lift), two-sided 5%, power 80% (two proportions).
export function perVersion(p, lift) {
  const p2 = Math.min(0.999, p * (1 + lift)), bar = (p + p2) / 2;
  const za = zOf(1 - ALPHA / 2), zb = zOf(POWER);
  return Math.ceil((za * Math.sqrt(2 * bar * (1 - bar)) + zb * Math.sqrt(p * (1 - p) + p2 * (1 - p2))) ** 2 / (p2 - p) ** 2);
}

const clampTo = (k, v) => { const n = Number(v); const [lo, hi] = LIMITS[k]; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : DEFAULTS[k]; };
export const cleanInputs = (o = {}) => Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, k === 'posts' ? Math.round(clampTo(k, o[k])) : clampTo(k, o[k])]));

// The whole plan from the team's numbers. Rates are fractions (0.012 = 1.2%), money in USD.
export function plan(raw) {
  const i = cleanInputs(raw);
  const perDay = (i.daily / i.cpm) * 1000;
  const need = perVersion(i.baseline, i.lift);
  // The read point: the impressions the lift needs, rounded up to a thousand.
  const readAt = Math.max(1000, Math.ceil(need / 1000) * 1000);
  // Each post read is one more chance of a false winner: the line moves out with the number of posts (Bonferroni).
  const z = zOf(1 - ALPHA / (2 * i.posts));
  const se = Math.sqrt((i.baseline * (1 - i.baseline)) / readAt);
  const followNeed = perVersion(i.followRate, i.lift);
  return {
    inputs: i, perDay: Math.round(perDay), need, days: Math.ceil(need / perDay), readAt, readAgainAt: readAt * 2,
    scaleAt: i.baseline + z * se, killAt: Math.max(0, i.baseline - z * se), z,
    // two reads per post, one-sided 2.5% each time, across the posts read
    falseWinner: 1 - (1 - (ALPHA / 2) * 2) ** i.posts,
    follows: { need: followNeed, days: Math.ceil(followNeed / perDay), expected: Math.round(perDay * 7 * i.followRate * 10) / 10 },
    spendPerVersion: Math.round((need / 1000) * i.cpm * 100) / 100,
  };
}

// One reading against the plan.
export function verdict(p, impressions, views6s) {
  const n = Number(impressions) || 0, v = Number(views6s) || 0;
  if (n < p.readAt) return 'wait';
  const rate = v / n;
  if (rate >= p.scaleAt) return 'scale';
  if (rate <= p.killAt) return 'kill';
  return n < p.readAgainAt ? 'read_again' : 'no_difference';
}
export const VERDICTS = {
  wait: 'Too early: read it at the read point', scale: 'Scale it, after a yes', kill: 'Stop it',
  read_again: 'In between: read it again at the second point', no_difference: 'No difference the budget can see: a person decides',
};

// ---------------------------------------------------------------- the rows
export function create({ name, variable, hypothesis = '', inputs }, userId = null) {
  const p = plan(inputs);
  const v = VARIABLES.includes(variable) ? variable : VARIABLES[0];
  return Number(run('INSERT INTO boost_tests (brand_id, name, variable, hypothesis, inputs, plan, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    B(), String(name || '').trim().slice(0, 80) || `Test of ${v}`, v, String(hypothesis || '').trim().slice(0, 300), JSON.stringify(p.inputs), JSON.stringify(p), userId).lastInsertRowid);
}
export const get = id => { const t = one('SELECT * FROM boost_tests WHERE id = ? AND brand_id = ?', Number(id), B()); return t ? { ...t, plan: json(t.plan, null) } : null; };
export const list = () => all('SELECT * FROM boost_tests WHERE brand_id = ? ORDER BY id DESC', B()).map(t => ({ ...t, plan: json(t.plan, null),
  reads: all('SELECT * FROM boost_test_reads WHERE test_id = ? AND brand_id = ? ORDER BY id', t.id, B()) }));
export function read(testId, { label, impressions, views6s }, userId = null) {
  const t = get(testId);
  if (!t) return null;
  const n = Math.max(0, Math.round(Number(impressions) || 0)), v = Math.max(0, Math.round(Number(views6s) || 0));
  if (v > n) throw new Error('There cannot be more 6-second views than impressions.');
  const out = verdict(t.plan, n, v);
  run('INSERT INTO boost_test_reads (brand_id, test_id, label, impressions, views_6s, verdict, read_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    B(), t.id, String(label || '').trim().slice(0, 60) || 'Version A', n, v, out, userId);
  if (t.status === 'planned') run("UPDATE boost_tests SET status = 'running' WHERE id = ? AND brand_id = ?", t.id, B());
  return out;
}
export function setStatus(testId, status) {
  if (!STATUSES[status]) return false;
  return run('UPDATE boost_tests SET status = ? WHERE id = ? AND brand_id = ?', status, Number(testId), B()).changes > 0;
}
