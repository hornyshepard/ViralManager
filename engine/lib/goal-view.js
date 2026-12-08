// The transparency view of one goal (phase 5, part 1, 8 Dec 2026; VETTO.md section 15). One answer, read the same by the
// page (Core → Test file → a goal), by GET /api/v1/goals/:id and by the MCP's vetto_scoreboard { goal }:
//   goal       what it counts, the baseline, the target, the last day
//   latest     the latest measured number, when it came in and from where (null is "not known yet", never 0)
//   pieces     the pieces made for the goal, each with its state, cost, post and the numbers measured for it
//   money      what the pieces cost, and this month's spend against the brand's two caps (content and ads)
//   decisions  the yes and the vetoes, with the person's words
//   next       the one next step
//   why        one plain sentence: where the latest number came from
// Read-only: it writes nothing and pays for nothing.
//
// Three parts are read through one function each (`sources`), because other parts of phase 5 are making them one thing:
// the "next" rule, the decision log, and the measurement per piece. Today they read what exists; later each is swapped
// for the new one by replacing its function here, and the page, the API and the MCP follow.
import { one, all } from './db.js';
import { B } from './brand-context.js';
import * as goals from './goals.js';
import { METRICS } from './goal-metrics.js';
import * as pieces from './pieces.js';
import * as stages from './stages.js';
import * as spend from './spend.js';
import * as measure from './measure.js';
import { forProduction } from './checkpoints.js';
import { NUMBERS } from './posted.js';

const round = (n, d = 2) => (n === null || n === undefined ? null : Math.round(Number(n) * 10 ** d) / 10 ** d);
const nf = n => Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const plural = (n, one1, many = `${one1}s`) => `${n} ${n === 1 ? one1 : many}`;
const dayOf = s => (s ? String(s).slice(0, 10) : null);
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', Number(id))?.name || null : null);
const safe = (f, d) => { try { return f(); } catch { return d; } };
const short = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');

// ---------------------------------------------------------------- the pieces of a goal
// A piece is not tied to one goal yet (pieces.js has no goal), so a goal's pieces are those made from its first day to
// its last. Goals that run at the same time share them, and the answer says so (PIECES_RULE).
export const PIECES_RULE = 'The pieces made from the goal\'s first day to its last. A piece is not tied to one goal yet, so goals that run at the same time share them.';
function madeAt(p, history) {
  const first = history?.[0]?.at;
  const batch = one('SELECT created_at FROM board_batches WHERE id = ? AND brand_id = ?', p.batch.id, B())?.created_at;
  return [dayOf(first), dayOf(batch)].filter(Boolean).sort()[0] || null;
}
function piecesOf(g) {
  const { pieces: list } = pieces.list({ limit: 200 });
  return list.map(p => {
    const full = safe(() => pieces.get(p.id), { ...p, history: [] });
    return { ...full, made_on: madeAt(p, full.history) };
  }).filter(p => p.made_on && p.made_on >= g.from && p.made_on <= g.until);
}

// ---------------------------------------------------------------- the three swappable parts
// The numbers measured for a piece, today: its posts' snapshots in Numbers (metric_snapshots, pulled from TikTok or typed)
// and the 24 h / 48 h / 7 days checkpoints of a linked TikTok post (lib/checkpoints.js).
function numbersToday(piece) {
  const ids = [...new Set(piece.posts.map(x => x.production_id).filter(Boolean))];
  if (!ids.length) return { measured: false, latest: null, at: null, from: null, checkpoints: [] };
  const latest = {};
  let at = null, from = null;
  for (const k of Object.keys(NUMBERS)) {
    const r = one(`SELECT ${k} AS v, taken_at, source FROM metric_snapshots WHERE brand_id = ? AND production_id IN (${ids.map(() => '?').join(', ')})
      AND ${k} IS NOT NULL ORDER BY taken_at DESC, id DESC LIMIT 1`, B(), ...ids);
    if (!r) continue;
    latest[k] = r.v;
    if (!at || r.taken_at > at) { at = r.taken_at; from = r.source; }
  }
  const checkpoints = ids.flatMap(id => forProduction(id)).map(c => ({ mark: c.mark, views: c.views, likes: c.likes, comments: c.comments,
    shares: c.shares, taken_at: c.taken_at, late: Boolean(c.late), usual_views: c.median_views, against_usual: round(c.ratio) }));
  const measured = Object.keys(latest).length > 0;
  return { measured, latest: measured ? latest : null, at, from: from ? (from === 'tiktok' ? 'pulled from TikTok' : from.startsWith('typed:') ? `typed on Numbers (${from.slice(6)})` : from) : null, checkpoints };
}

// The decision log, today: the team's word on each stage of the test file (brand_stages: approved, vetoed, not needed,
// with the words and where they were said), and each piece's yes (approved, with the words) or no (a step back, with
// the reason) from the learning ledger (pieces.stateHistory).
function decisionsToday(g, goalPieces) {
  const out = [];
  for (const s of all(`SELECT stage, version, status, reason, words, said_in, decided_by, decided_at FROM brand_stages
      WHERE brand_id = ? AND status IN ('approved', 'vetoed', 'skipped') AND decided_at IS NOT NULL ORDER BY decided_at`, B())) {
    out.push({ at: s.decided_at, about: 'stage', what: `${stages.STAGES[s.stage]?.label || s.stage} v${s.version}`,
      verdict: s.status === 'approved' ? 'yes' : s.status === 'vetoed' ? 'veto' : 'not needed',
      words: s.words || s.reason || null, by: nameOf(s.decided_by), said_in: s.said_in || null,
      ...(s.stage === 'goals' && s.version === g.stage_version ? { made_this_goal: true } : {}) });
  }
  for (const p of goalPieces) {
    for (const h of p.history || []) {
      const back = h.from && pieces.STATES.findIndex(([k]) => k === h.to) < pieces.STATES.findIndex(([k]) => k === h.from);
      if (h.to !== 'approved' && !back) continue;
      out.push({ at: h.at, about: 'piece', what: `Piece ${p.code}, ${h.label}`, piece: p.id,
        verdict: h.to === 'approved' && !back ? 'yes' : 'veto', words: h.words || h.reason || null, by: h.by, said_in: h.said_in || null });
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// The next step, today: the first stage of the test file not yet approved (lib/stages.js overview, what vetto_test_file
// answers); with every stage done, the first measurement that did not come back this week (lib/measure.js, worst first);
// then the goal's own number when none came in yet.
function nextToday(g, latest) {
  const o = stages.overview();
  if (o.next) return { what: `${o.next.label}: ${o.next.status === 'empty' ? 'write it in the chat' : o.next.status === 'proposed' ? 'approve or veto it' : 'write a new version'}.`,
    where: `/core/test?open=${o.next.stage}#s-${o.next.stage}`, from: 'the test file' };
  const w = safe(() => measure.week(), null);
  if (w?.first) return { what: `${w.first.label}: ${w.first.line}`, where: w.first.href, from: 'what came back this week' };
  if (latest.value === null) return { what: `Type the first number of ${g.label}.`, where: g.metric === 'custom' ? '/signal' : '/downloads', from: 'the goal' };
  return null;
}

// The swap points. Each takes the same arguments and gives the same shape; replace one to change the view everywhere.
export const sources = { numbers: numbersToday, decisions: decisionsToday, next: nextToday };

// ---------------------------------------------------------------- the latest number and where it came from
// { value, at, from, by, days } for the goal, read the way lib/goals.js progress reads it.
function latestOf(g, p) {
  const value = p?.value ?? null;
  const to = [g.until, p?.today || g.until].sort()[0];
  const base = { value, as_of: p?.today || null, from: g.metric === 'roas' ? goals.KINDS.roas.from : (METRICS[g.metric] || METRICS.custom).from };
  if (value === null) return { ...base, at: null, by: null };
  if (g.metric === 'custom') {
    const r = one('SELECT day, entered_by, entered_at FROM goal_days WHERE brand_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC LIMIT 1', B(), g.from, to);
    return { ...base, at: r?.day || null, by: nameOf(r?.entered_by), from: 'the total so far, typed on Signal' };
  }
  const col = METRICS[g.metric]?.col;
  if (col) {
    const r = one('SELECT COUNT(*) AS n, MAX(day) AS last FROM daily_downloads WHERE brand_id = ? AND day BETWEEN ? AND ?', B(), g.from, to);
    const by = r.last ? nameOf(one('SELECT entered_by FROM daily_downloads WHERE brand_id = ? AND day = ?', B(), r.last)?.entered_by) : null;
    return { ...base, at: r.last, by, days: r.n, from: `the sum of ${plural(r.n, 'day')} typed on Downloads` };
  }
  if (g.metric === 'followers') {
    const r = one('SELECT MAX(day) AS last FROM account_days WHERE brand_id = ? AND followers IS NOT NULL AND day BETWEEN ? AND ?', B(), g.from, to);
    return { ...base, at: r?.last || null, by: null, from: 'the followers typed per account each evening on Signal' };
  }
  if (g.metric === 'link_taps') {
    const r = one('SELECT MAX(day) AS last FROM link_clicks WHERE brand_id = ? AND day BETWEEN ? AND ?', B(), g.from, to);
    return { ...base, at: r?.last || null, by: null, from: 'the taps on the tracked links, counted by Vetto' };
  }
  return { ...base, at: p?.today || null, by: null };
}

// One plain sentence: the number, where it came from, and what went out before it. Vetto does not say a piece made the
// number: it says what was posted before it, and which post had the most views.
export function why(g, latest, goalPieces) {
  if (latest.value === null) {
    if (g.metric === 'custom' && !g.main) return `No number yet: only the main goal's own number is typed on Signal, so ${g.label} is not read for this goal.`;
    return `No number has come in yet for ${g.label}: it is ${latest.from}.`;
  }
  const who = latest.by ? ` by ${latest.by}` : '';
  const when = latest.at ? ` for ${short(dayOf(latest.at))}` : '';
  const head = g.metric === 'custom' ? `${nf(latest.value)} ${g.label} is the total typed${who} on Signal${when}`
    : `${nf(latest.value)} ${g.label} is ${latest.from}${latest.at ? `, up to ${short(dayOf(latest.at))}` : ''}${who ? `, typed${who}` : ''}`;
  const base = g.baseline === null ? '' : ` (it started at ${nf(g.baseline)})`;
  const cutoff = latest.at ? dayOf(latest.at) : latest.as_of;
  const before = goalPieces.filter(p => p.posts.some(x => dayOf(x.posted_at) <= cutoff));
  if (!before.length) return `${head}${base}; no piece of this goal was posted before it, so it does not come from Vetto's pieces.`;
  const best = before.filter(p => p.numbers?.latest?.views).sort((a, b) => b.numbers.latest.views - a.numbers.latest.views)[0];
  const top = best ? `, the most viewed ${best.code} with ${nf(best.numbers.latest.views)} views` : ', none of them measured yet';
  return `${head}${base}; before it ${plural(before.length, 'piece was', 'pieces were')} posted${top}, and Vetto does not tie the number to one of them.`;
}

// ---------------------------------------------------------------- the money
function moneyOf(goalPieces) {
  const s = spend.status();
  const lvl = (spent, cap) => (cap === null ? 'no cap' : spent >= cap - 1e-9 ? 'over' : spent >= cap * s.limits.warnShare - 1e-9 ? 'near' : 'ok');
  return {
    pieces_usd: round(goalPieces.reduce((t, p) => t + (p.cost_usd || 0), 0), 4),
    month: spend.monthKey(),
    content: { spent_usd: round(s.month.total), cap_usd: s.limits.cap, state: lvl(s.month.total, s.limits.cap) },
    ads: { spent_usd: round(s.ads.spent), cap_usd: s.ads.cap, state: lvl(s.ads.spent, s.ads.cap) },
  };
}

// ---------------------------------------------------------------- the view
const pieceOut = p => ({ id: p.id, code: p.code, kind: p.kind, made_in: p.made_in, made_with: p.made_with, made_on: p.made_on,
  state: p.state, state_label: p.state_label, cost_usd: p.cost_usd, post: p.post,
  posts: p.posts.map(x => ({ channel: x.channel, account: x.account, url: x.url, posted_at: x.posted_at, source: x.source })), numbers: p.numbers });

// One goal of the brand, or the main goal with id "main". null when there is no such goal.
export function view(id, { now = new Date() } = {}) {
  const g = String(id) === 'main' ? goals.main() : goals.get(id);
  if (!g) return null;
  const progress = goals.progress(g, { now });
  const latest = latestOf(g, progress);
  const goalPieces = piecesOf(g).map(p => ({ ...p, numbers: sources.numbers(p) }));
  return {
    goal: { id: g.id, name: g.name, counts: g.label, unit: g.unit, metric: g.metric, baseline: g.baseline, baseline_note: g.baseline_note,
      target: g.target, from: g.from, until: g.until, main: g.main, status: g.status, source: g.source,
      share: progress?.share ?? null, days_left: progress?.days_left ?? null },
    latest,
    why: why(g, latest, goalPieces),
    pieces: goalPieces.map(pieceOut),
    pieces_rule: PIECES_RULE,
    money: moneyOf(goalPieces),
    decisions: sources.decisions(g, goalPieces),
    next: sources.next(g, latest),
  };
}

// Every running goal of the brand, short: for the list and to pick one.
export const list = ({ now = new Date() } = {}) => goals.withProgress({ now }).map(g => ({ id: g.id, name: g.name, counts: g.label, main: g.main,
  baseline: g.baseline, target: g.target, until: g.until, latest: g.progress?.value ?? null }));
