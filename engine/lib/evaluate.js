// Test evaluation against rules that were locked before the data came in.
import { one, all, today } from './db.js';
import { B } from './brand-context.js';

export const METRICS = {
  share_rate: { label: 'Share rate', num: 'shares', den: 'views', help: 'shares / views' },
  like_rate: { label: 'Like rate', num: 'likes', den: 'views', help: 'likes / views' },
  save_rate: { label: 'Save rate', num: 'saves', den: 'views', help: 'saves / views' },
  hook_rate: { label: 'Hook rate', num: 'views_2s', den: 'impressions', help: '2s views / impressions' },
  ctr: { label: 'CTR', num: 'clicks', den: 'impressions', help: 'clicks / impressions' },
  conversion: { label: 'Conversion', num: 'results', den: 'clicks', help: 'results / clicks' },
};

const FIELDS = ['impressions', 'views', 'views_2s', 'likes', 'comments', 'shares', 'saves', 'clicks', 'results', 'spend'];

// Latest value per field across snapshots (API and manual snapshots complement each other),
// plus reservations from a drop page tagged with this variant.
export function latestMetrics(variantId) {
  const snaps = all('SELECT * FROM metric_snapshots WHERE variant_id = ? AND brand_id = ? ORDER BY taken_at DESC, id DESC', variantId, B());
  const m = {};
  for (const f of FIELDS) {
    const s = snaps.find(x => x[f] !== null && x[f] !== undefined);
    m[f] = s ? s[f] : null;
  }
  const r = one(`SELECT COUNT(*) AS n FROM reservations WHERE utm = ? AND brand_id = ?`, `v${variantId}`, B()).n;
  if (r) m.results = Math.max(m.results || 0, r);
  m.snapshots = snaps.length;
  m.updated = snaps[0]?.taken_at || null;
  return m;
}

export function rate(m, metric) {
  const d = METRICS[metric];
  const num = m[d.num], den = m[d.den];
  return den ? { num: num || 0, den, value: (num || 0) / den } : { num: num || 0, den: den || 0, value: null };
}

function normCdf(z) {
  // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

export function twoProportionP(x1, n1, x2, n2) {
  if (!n1 || !n2) return 1;
  const p = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!se) return 1;
  const z = (x1 / n1 - x2 / n2) / se;
  return 2 * (1 - normCdf(Math.abs(z)));
}

// Views (or impressions) per variant to detect a relative lift at 95% confidence and 80% power
// (creative/3-question/question-sample-size.md). 7.849 = (1.95996 + 0.84162)².
export function requiredSample(baseline, lift) {
  const p1 = Number(baseline), p2 = p1 * (1 + Number(lift));
  if (!(p1 > 0 && p1 < 1 && p2 > p1 && p2 < 1)) return null;
  return Math.ceil(7.849 * (p1 * (1 - p1) + p2 * (1 - p2)) / (p2 - p1) ** 2);
}

// Typical baselines per metric, used to show what a sample size means before any data exists.
export const BASELINES = {
  share_rate: [0.005, 0.01, 0.02], like_rate: [0.04, 0.08, 0.12], save_rate: [0.002, 0.005, 0.01],
  hook_rate: [0.2, 0.25, 0.3], ctr: [0.005, 0.01, 0.015], conversion: [0.02, 0.05, 0.1],
};

export function currentRules(sprintId) {
  return one('SELECT * FROM test_rules WHERE sprint_id = ? AND brand_id = ? ORDER BY version DESC LIMIT 1', sprintId, B());
}

// One verdict per channel: an organic TikTok post and a Meta ad reach different people and are counted
// differently, so they are never compared with each other.
function evaluateGroup(group, rules, metric) {
  // A variant with no numbers at all has not started: it stays out of the comparison instead of holding it at
  // "not enough data" (a wrong or abandoned variant used to block the verdict for good).
  const rows = group.filter(x => x.metrics.snapshots > 0 || x.metrics.results);
  if (!rows.length) return { status: 'insufficient', text: `Not enough data: no numbers yet for ${group.map(x => x.variant.label).join(', ')}. Nothing gets decided yet.` };
  const waiting = group.length - rows.length;
  const note = waiting ? ` ${waiting} variant${waiting === 1 ? '' : 's'} with no numbers yet ${waiting === 1 ? 'is' : 'are'} left out until ${waiting === 1 ? 'it has' : 'they have'} some.` : '';
  const verdict = judge(rows, rules, metric);
  return { ...verdict, text: verdict.text + note };
}

function judge(rows, rules, metric) {
  const short = rows.filter(x => x.r.den < rules.min_sample);
  if (short.length) {
    return { status: 'insufficient',
      text: `Not enough data: ${short.map(x => x.variant.label).join(', ')} ${short.length === 1 ? 'has' : 'have'} fewer than ${rules.min_sample} ${metric.den}. Nothing gets decided yet.` };
  }
  if (rows.length === 1) {
    return { status: 'baseline', text: `Only one variant: ${metric.label} ${(rows[0].r.value * 100).toFixed(1)}%. That is a baseline, not a winner.` };
  }
  const [best, second] = [...rows].sort((a, b) => b.r.value - a.r.value);
  const lift = second.r.value ? (best.r.value - second.r.value) / second.r.value : Infinity;
  const p = twoProportionP(best.r.num, best.r.den, second.r.num, second.r.den);
  const detail = `${best.variant.label}: ${(best.r.value * 100).toFixed(2)}% vs ${second.variant.label}: ${(second.r.value * 100).toFixed(2)}% · lift ${Number.isFinite(lift) ? `${Math.round(lift * 100)}%` : '∞'} · ${p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(3)}`}`;
  if (lift >= rules.threshold_rel && p < 0.05) {
    return { status: 'winner', winner: best.variant, lift, p, text: `Winner under the locked rules: ${best.variant.label}. ${detail}.` };
  }
  return { status: 'inconclusive', lift, p,
    text: `Inconclusive: does not clear +${Math.round(rules.threshold_rel * 100)}% with p < 0.05. ${detail}. Kill rule: ${rules.kill_rule}` };
}

const RANK = { winner: 4, inconclusive: 3, baseline: 2, insufficient: 1 };

export function evaluateSprint(sprintId) {
  const rules = one('SELECT * FROM test_rules WHERE sprint_id = ? AND brand_id = ? AND locked_at IS NOT NULL ORDER BY version DESC LIMIT 1', sprintId, B());
  const variants = all('SELECT v.*, c.hook FROM variants v JOIN concepts c ON c.id = v.concept_id AND c.brand_id = v.brand_id WHERE v.sprint_id = ? AND v.brand_id = ? ORDER BY v.id', sprintId, B());
  if (!rules) return { status: 'no_rules', text: 'The rules are not locked yet.', rows: [], groups: [] };
  const metric = METRICS[rules.primary_metric];
  const rows = variants.map(v => { const m = latestMetrics(v.id); return { variant: v, metrics: m, r: rate(m, rules.primary_metric) }; });
  const base = { rules, rows, metric };
  if (!rows.length) return { ...base, status: 'empty', text: 'No variant in test.', groups: [] };
  const channels = [...new Set(rows.map(x => x.variant.channel))];
  const groups = channels.map(ch => ({ channel: ch, ...evaluateGroup(rows.filter(x => x.variant.channel === ch), rules, metric) }));
  const top = [...groups].sort((a, b) => RANK[b.status] - RANK[a.status])[0];
  // Before the decision date the numbers are shown, but they are provisional: stopping at the first
  // good-looking moment inflates false winners (every extra look is another chance for noise to pass).
  const provisional = Boolean(rules.decide_on && today() < rules.decide_on);
  if (provisional) for (const g of groups) if (g.status === 'winner' || g.status === 'inconclusive') g.text = `Provisional until ${rules.decide_on}. ${g.text}`;
  return {
    ...base, groups, status: top.status, provisional, decide_on: rules.decide_on || null,
    winner: groups.find(g => g.winner)?.winner || null,
    winners: groups.filter(g => g.winner).map(g => g.winner.id),
    text: groups.map(g => (groups.length > 1 ? `${g.channel}: ${g.text}` : g.text)).join(' '),
  };
}
