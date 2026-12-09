// The transparency view of one goal (phase 5, part 1, 8 Dec 2026; VETTO.md section 15). One answer, read the same by the
// page (Core → Test file → a goal), by GET /api/v1/goals/:id and by the MCP's vetto_scoreboard { goal }:
//   goal       what it counts, the baseline, the target, the last day
//   latest     the latest measured number, when it came in and from where (null is "not known yet", never 0)
//   pieces     the pieces made for the goal, each with its state, cost, post and the numbers measured for it
//   money      what the pieces cost, and this month's spend against the brand's two caps (content and ads)
//   decisions  the yes and the vetoes, with the person's words
//   next       the one next step
//   why        one plain sentence: where the latest number came from
// Pays for nothing. It writes only what forPiece settles: numbers already typed on Numbers become their checkpoint's.
//
// Three parts are read through one function each (`sources`), because other parts of phase 5 are making them one thing:
// the "next" rule, the decision log, and the measurement per piece. Each is swapped for the new one by replacing its
// function here, and the page, the API and the MCP follow. The next step is the brand's one rule (lib/next.js).
import { one, all, pieceRows, PULLS } from './db.js';
import { B } from './brand-context.js';
import * as goals from './goals.js';
import { METRICS } from './goal-metrics.js';
import { followerDays } from './followers.js';
import * as pieces from './pieces.js';
import * as stages from './stages.js';
import * as spend from './spend.js';
import { brandNext } from './next.js';
import { forProduction } from './checkpoints.js';
import * as postCheckpoints from './post-checkpoints.js';
import { listDecisions } from './decisions.js';
import { NUMBERS } from './posted.js';

const round = (n, d = 2) => (n === null || n === undefined ? null : Math.round(Number(n) * 10 ** d) / 10 ** d);
const nf = n => Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const plural = (n, one1, many = `${one1}s`) => `${n} ${n === 1 ? one1 : many}`;
const dayOf = s => (s ? String(s).slice(0, 10) : null);
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', Number(id))?.name || null : null);
const safe = (f, d) => { try { return f(); } catch { return d; } };
const short = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');

// ---------------------------------------------------------------- the pieces of a goal
// A piece counts for its batch's goal (lib/board.js, 8 Dec 2026): a batch belongs to one goal, the brand's main goal when
// none is named, and goals that run at the same time do not share pieces (PIECES_RULE).
export const PIECES_RULE = 'The pieces of the goal\'s batches. A batch belongs to one goal (the brand\'s main goal unless another is named), and its pieces count for that goal only.';
function madeAt(p, history) {
  const first = history?.[0]?.at;
  const batch = one('SELECT created_at FROM board_batches WHERE id = ? AND brand_id = ?', p.batch.id, B())?.created_at;
  return [dayOf(first), dayOf(batch)].filter(Boolean).sort()[0] || null;
}
function piecesOf(g) {
  const { pieces: list } = pieces.list({ goal: g.id, limit: 200 });
  return list.map(p => {
    const full = safe(() => pieces.get(p.id), { ...p, history: [] });
    return { ...full, made_on: madeAt(p, full.history) };
  });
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
      AND ${k} IS NOT NULL AND ${pieceRows()} ORDER BY taken_at DESC, id DESC LIMIT 1`, B(), ...ids);
    if (!r) continue;
    latest[k] = r.v;
    if (!at || r.taken_at > at) { at = r.taken_at; from = r.source; }
  }
  const checkpoints = ids.flatMap(id => forProduction(id)).map(c => ({ mark: c.mark, views: c.views, likes: c.likes, comments: c.comments,
    shares: c.shares, taken_at: c.taken_at, late: Boolean(c.late), usual_views: c.median_views, against_usual: round(c.ratio) }));
  const measured = Object.keys(latest).length > 0;
  return { measured, latest: measured ? latest : null, at, from: from ? (PULLS.includes(from) ? 'pulled from TikTok' : from.startsWith('typed:') ? `typed on Numbers (${from.slice(6)})` : from) : null, checkpoints };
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
        verdict: h.to === 'approved' && !back ? 'yes' : 'veto', words: h.words || h.reason || null, by: h.by, words_note: h.words_note || null, said_in: h.said_in || null });
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// The next step: the brand's one rule (lib/next.js brandNext, phase 5 part 2), the same step Now, Start, the test file,
// vetto_test_file and vetto_insights name. what is the step, why its one sentence, where the page, tool the MCP's tool.
async function nextNow() {
  const s = await brandNext();
  return { what: s.label, why: s.why, where: s.href, link: s.link, tool: s.tool, by: s.by, branch: s.branch };
}

// The numbers of a piece, from the one reader per piece (lib/post-checkpoints.js forPiece, phase 5 part 4): every post
// has its 24 h, 48 h and 7 days checkpoints, whether it was pulled from TikTok, posted by hand or on Instagram, each with
// its state (upcoming, due, waiting, taken, missed). The latest numbers stay the newest snapshot in Numbers; with none,
// the newest taken checkpoint. forPiece first fills a checkpoint from numbers already typed on Numbers (settle).
const CP_NUMBERS = ['views', 'likes', 'comments', 'shares', 'saves'];
function numbersNow(piece) {
  const old = numbersToday(piece);
  let m = null;
  try { m = postCheckpoints.forPiece(piece.id); } catch { m = null; }
  const checkpoints = (m?.posts || []).flatMap(x => x.checkpoints.map(c => ({ post: x.key, channel: x.channel, mark: c.mark, label: c.label,
    state: c.state, due_at: c.due_at, closes_at: c.closes_at, source: c.source || null, taken_at: c.taken_at || null, late: Boolean(c.late),
    ...Object.fromEntries(CP_NUMBERS.map(k => [k, c.numbers?.[k] ?? null])),
    usual_views: c.median_views ?? null, against_usual: c.ratio === null || c.ratio === undefined ? null : round(c.ratio) })));
  let { latest, at, from } = old;
  const taken = checkpoints.filter(c => c.state === 'taken' && CP_NUMBERS.some(k => c[k] !== null)).sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)));
  if (!latest && taken.length) {
    const t = taken[taken.length - 1];
    latest = Object.fromEntries(CP_NUMBERS.filter(k => t[k] !== null).map(k => [k, t[k]]));
    at = t.taken_at;
    from = t.source === 'tiktok' ? `pulled from TikTok at the ${t.label} checkpoint` : `typed at the ${t.label} checkpoint`;
  }
  return { measured: Boolean(latest), latest: latest || null, at: at || null, from: from || null, checkpoints,
    next: m?.next || null, says: m?.says || null };
}

// The decisions, from the one decision log (lib/decisions.js listDecisions, phase 5 part 3): every yes, no, edit and
// skip of the brand, with the words, who and where. A piece's decision shows only for this goal's pieces.
const VERDICT_OF = { yes: 'yes', no: 'veto', skip: 'not needed', edit: 'edit' };
function decisionsNow(g, goalPieces) {
  const mine = new Set(goalPieces.map(p => String(p.id)));
  // the version of the goals stage that made this goal: its yes is marked "made this goal"
  const made = g.stage_version ? String(one(`SELECT id FROM brand_stages WHERE brand_id = ? AND stage = 'goals' AND version = ?`, B(), g.stage_version)?.id ?? '') || null : null;
  return listDecisions({ limit: 200 }).filter(d => d.about !== 'piece' || d.subject?.type !== 'piece' || mine.has(String(d.subject.id)))
    .map(d => ({ at: d.at, about: d.about, what: d.what, ...(d.subject?.type === 'piece' ? { piece: d.subject.id } : {}),
      verdict: VERDICT_OF[d.verdict] || d.verdict, words: d.words || d.reason || null, by: d.by || d.who?.name || null, written_by: d.written_by || null, words_by: d.words_by || null, words_note: d.words_note || null, said_in: d.said_in || null,
      ...(d.undone_at ? { undone_at: d.undone_at } : {}),
      ...((d.about === 'goal' && String(d.subject?.id) === String(g.id)) || (made && d.subject?.type === 'brand_stage' && String(d.subject.id) === made) ? { made_this_goal: true } : {}) }));
}

// The swap points. Each takes the same arguments and gives the same shape; replace one to change the view everywhere.
// Since phase 5 closed, all three read the one thing: the one rule, the one log, the one reader per piece.
export const sources = { numbers: numbersNow, decisions: decisionsNow, next: nextNow };

// ---------------------------------------------------------------- the latest number and where it came from
// { value, at, from, by, days } for the goal, read the way lib/goals.js progress reads it.
function latestOf(g, p) {
  const value = p?.value ?? null;
  const to = [g.until, p?.today || g.until].sort()[0];
  const base = { value, note: null, as_of: p?.today || null, from: g.metric === 'roas' ? goals.KINDS.roas.from : (METRICS[g.metric] || METRICS.custom).from };
  if (value === null) return { ...base, at: null, by: null };
  if (g.metric === 'custom') {
    const r = one('SELECT day, note, entered_by, entered_at FROM goal_days WHERE brand_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC LIMIT 1', B(), g.from, to);
    // what the number moved: from the total typed on the day before it, else from where the goal started
    const before = r?.day ? one('SELECT day, value FROM goal_days WHERE brand_id = ? AND day < ? AND day >= ? ORDER BY day DESC LIMIT 1', B(), r.day, g.from) : null;
    const previous = before ? { value: before.value, at: before.day } : g.baseline === null || g.baseline === undefined ? null : { value: g.baseline, at: null };
    return { ...base, at: r?.day || null, by: nameOf(r?.entered_by), note: r?.note || null, previous, from: 'the total so far, typed on the goal\'s page' };
  }
  const col = METRICS[g.metric]?.col;
  if (col) {
    const r = one('SELECT COUNT(*) AS n, MAX(day) AS last FROM daily_downloads WHERE brand_id = ? AND day BETWEEN ? AND ?', B(), g.from, to);
    const lastRow = r.last ? one('SELECT entered_by, goal_note FROM daily_downloads WHERE brand_id = ? AND day = ?', B(), r.last) : null;
    const by = nameOf(lastRow?.entered_by);
    return { ...base, at: r.last, by, note: lastRow?.goal_note || null, days: r.n, from: `the sum of ${plural(r.n, 'day')} typed on ${g.metric === 'downloads' ? 'Downloads' : 'the goal\'s page'}` };
  }
  if (g.metric === 'followers') {
    // one reader for followers (lib/followers.js, M4): pulled from TikTok where the account is linked, else typed
    const last = followerDays(B(), { from: g.from, to }).reduce((m, r) => (m && m > r.day ? m : r.day), null);
    return { ...base, at: last, by: null, from: 'the followers typed per account each evening on Signal, or pulled from TikTok on the days a linked account was pulled' };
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
    if (g.metric === 'custom' && !g.main) return `No number yet: only the main goal's own number is typed on the goal's page, so ${g.label} is not read for this goal.`;
    return `No number has come in yet for ${g.label}: it is ${latest.from}.`;
  }
  const who = latest.by ? ` by ${latest.by}` : '';
  const noted = latest.note ? ` (note: ${latest.note})` : '';
  const when = latest.at ? ` for ${short(dayOf(latest.at))}` : '';
  // what the latest number moved, plainly: "up 2 from 20 (the start)"
  const pv = latest.previous, diff = pv ? Math.round((latest.value - pv.value) * 100) / 100 : null;
  const moved = !pv ? '' : `, ${diff === 0 ? 'unchanged from' : `${diff > 0 ? 'up' : 'down'} ${nf(Math.abs(diff))} from`} ${nf(pv.value)} (${pv.at ? short(dayOf(pv.at)) : 'the start'})`;
  const head = (g.metric === 'custom' ? `${nf(latest.value)} ${g.label} is the total typed${who} on the goal's page${when}${moved}`
    : `${nf(latest.value)} ${g.label} is ${latest.from}${latest.at ? `, up to ${short(dayOf(latest.at))}` : ''}${who ? `, typed${who}` : ''}`) + noted;
  const base = g.baseline === null || (latest.previous && !latest.previous.at) ? '' : ` (it started at ${nf(g.baseline)})`;
  const cutoff = latest.at ? dayOf(latest.at) : latest.as_of;
  const before = goalPieces.filter(p => p.posts.some(x => dayOf(x.posted_at) <= cutoff));
  if (!before.length) return `${head}${base}; no piece of this goal was posted before it, so it does not come from Vetto's pieces.`;
  const best = before.filter(p => p.numbers?.latest?.views).sort((a, b) => b.numbers.latest.views - a.numbers.latest.views)[0];
  // none measured: when the first numbers are due (the earliest open checkpoint of these pieces)
  const soon = before.flatMap(p => (p.numbers?.checkpoints || []).filter(c => c.state === 'due' || c.state === 'upcoming').map(c => ({ ...c, code: p.code })))
    .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)))[0];
  const first = soon ? ` (the first numbers, the ${soon.label} checkpoint of ${soon.code}, ${soon.state === 'due' ? 'are due now' : `are due ${short(dayOf(soon.due_at))}`})` : '';
  const top = best ? `, the most viewed ${best.code} with ${nf(best.numbers.latest.views)} views` : `, none of them measured yet${first}`;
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

// One goal of the brand, or the main goal with id "main". null when there is no such goal. Async: the next step is.
export async function view(id, { now = new Date() } = {}) {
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
    next: await sources.next(g, latest),
  };
}

// Every running goal of the brand, short: for the list and to pick one.
export const list = ({ now = new Date() } = {}) => goals.withProgress({ now }).map(g => ({ id: g.id, name: g.name, counts: g.label, main: g.main,
  baseline: g.baseline, target: g.target, until: g.until, latest: g.progress?.value ?? null }));
