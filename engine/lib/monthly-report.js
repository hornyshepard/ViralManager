// The monthly report (Signal → Report, 10 Dec 2026; PR 7 of research/strategy-next/PLAN.md, decision 5a): one page a
// manager can be sent, for one month of one brand. VETTO.md §1: Vetto is also where the work is shown. It reads what the
// other parts already keep, and invents nothing: a number Vetto does not have is said as "not known", never 0.
//   goals      each running goal: what it counts, where it started, where it is, the target and the last day
//   work       the posts of the month (marked as posted), how many have their link and their numbers, the views, the top 5
//   earned     the press: mentions, pull-through of the key messages, the outreach lists (written to, covered it), share of voice
//   strategies the ideas picked and vetoed this month, with the reason of each veto
//   money      what Vetto's work cost this month against the brand's cap, and the ad spend against the ads cap
//   decisions  the yes and the no of the month, with the person's words
//   next       the brand's one next step (only for the month that is running)
// Read-only, free. The same answer for the page, GET /api/v1/report and its text version (to paste in an email).
import { one, all, pieceRows } from './db.js';
import { B } from './brand-context.js';
import * as goals from './goals.js';
import * as spend from './spend.js';
import * as coverage from './coverage.js';
import { listDecisions } from './decisions.js';
import { brandNext } from './next.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const safe = (f, d) => { try { return f(); } catch { return d; } };
const r2 = n => (n === null || n === undefined ? null : Math.round(Number(n) * 100) / 100);
const plural = (n, one1, many = `${one1}s`) => `${n} ${n === 1 ? one1 : many}`;
const nf = n => (n === null || n === undefined ? 'not known' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }));
const usd = n => `$${(Number(n) || 0).toFixed(2)}`;

export const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);
const shift = (key, by) => { const [y, m] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };
export const label = key => new Date(`${key}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// { key, from, until (the last day), next_from, partial, prev, next } of a month 'YYYY-MM'; a bad key is this month.
export function period(month, now = new Date()) {
  const key = MONTH.test(String(month || '')) ? String(month) : monthKey(now);
  const nextKey = shift(key, 1);
  const until = new Date(Date.parse(`${nextKey}-01T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
  const current = monthKey(now);
  return { key, label: label(key), from: `${key}-01`, until, next_from: `${nextKey}-01`, partial: key === current, future: key > current,
    prev: shift(key, -1), next: nextKey <= current ? nextKey : null };
}

function goalsOf(p, now) {
  const end = p.partial ? now : new Date(`${p.until}T22:00:00Z`);
  return safe(() => goals.withProgress({ now: end }), []).map(g => ({
    id: g.id, name: g.name, main: Boolean(g.main), counts: g.label, baseline: g.baseline, latest: g.progress?.value ?? null, target: g.target,
    until: g.until, share: g.progress?.share === null || g.progress?.share === undefined ? null : Math.round(g.progress.share * 100) }));
}

function workOf(p) {
  const posts = safe(() => all(`SELECT id, production_id, url, platform, posted_at FROM hand_posts WHERE brand_id = ? AND date(posted_at) BETWEEN ? AND ?
    ORDER BY posted_at`, B(), p.from, p.until), []);
  const viewsOf = pid => (pid ? safe(() => one(`SELECT MAX(views) AS v FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND ${pieceRows()}`, pid, B()).v, null) : null);
  const rows = posts.map(x => ({ id: x.id, url: x.url || null, platform: x.platform || null, posted_on: String(x.posted_at || '').slice(0, 10), views: viewsOf(x.production_id) }));
  const measured = rows.filter(x => x.views !== null);
  const batches = safe(() => one('SELECT COUNT(*) AS n FROM board_batches WHERE brand_id = ? AND deleted_at IS NULL AND date(created_at) BETWEEN ? AND ?', B(), p.from, p.until).n, 0);
  return { posts: rows.length, linked: rows.filter(x => x.url).length, measured: measured.length,
    views: measured.length ? measured.reduce((s, x) => s + x.views, 0) : null, batches,
    top: [...measured].sort((a, b) => b.views - a.views).slice(0, 5) };
}

function earnedOf(p) {
  const mentions = safe(() => coverage.mentions({ from: p.from, until: p.until }), null);
  const pull = safe(() => coverage.pullThrough({ from: p.from, until: p.until }), null);
  const written = safe(() => one(`SELECT COUNT(*) AS n FROM outreach_people WHERE brand_id = ? AND written_on BETWEEN ? AND ?`, B(), p.from, p.until).n, 0);
  const covered = safe(() => one(`SELECT COUNT(*) AS n FROM outreach_people WHERE brand_id = ? AND state = 'covered' AND COALESCE(updated_at, created_at) >= ? AND COALESCE(updated_at, created_at) < ?`,
    B(), p.from, p.next_from).n, 0);
  const lists = safe(() => one('SELECT COUNT(*) AS n FROM outreach_lists WHERE brand_id = ? AND archived_at IS NULL', B()).n, 0);
  return { mentions, pull_through: pull && pull.scored ? pull : null, outreach: { lists, written, covered },
    share_of_voice: p.partial ? safe(() => coverage.shareOfVoice(), null) : null };
}

function strategiesOf(p) {
  const rows = safe(() => all(`SELECT kind, title, decision, reason FROM strategy_ideas WHERE brand_id = ? AND decision != 'open' AND decided_at >= ? AND decided_at < ?
    ORDER BY decided_at`, B(), p.from, p.next_from), []);
  const open = safe(() => one("SELECT COUNT(*) AS n FROM strategy_ideas WHERE brand_id = ? AND decision = 'open'", B()).n, 0);
  return { picked: rows.filter(r => r.decision === 'picked').map(r => ({ kind: r.kind, title: r.title })),
    vetoed: rows.filter(r => r.decision === 'vetoed').map(r => ({ kind: r.kind, title: r.title, reason: r.reason })), open };
}

function moneyOf(p) {
  const m = safe(() => spend.brandMonth(B(), p.key), null);
  const cap = safe(() => spend.limits(B()).cap, null);
  return { spent_usd: m ? r2(m.total) : null, parts: m ? Object.fromEntries(Object.entries(m.parts).map(([k, v]) => [k, r2(v)])) : null, cap_usd: cap,
    ads_usd: safe(() => r2(spend.adsMonth(B(), p.key).total), null), ads_cap_usd: safe(() => spend.adsCap(B()), null) };
}

function decisionsOf(p) {
  const list = safe(() => listDecisions({ since: p.from, until: p.next_from, limit: 200 }), []).filter(d => !d.undone_at);
  return { yes: list.filter(d => d.verdict === 'yes').length, no: list.filter(d => d.verdict === 'no').length,
    list: list.filter(d => d.verdict === 'yes' || d.verdict === 'no').slice(0, 12)
      .map(d => ({ at: String(d.at).slice(0, 10), what: d.what, verdict: d.verdict, words: d.words || d.reason || null, who: d.who?.name || null })) };
}

// The report of one month. now is for tests.
export async function report({ month = null, now = new Date() } = {}) {
  const p = period(month, now);
  const brand = one('SELECT name FROM brands WHERE id = ?', B())?.name || 'the brand';
  const out = { brand, period: p, goals: goalsOf(p, now), work: workOf(p), earned: earnedOf(p), strategies: strategiesOf(p), money: moneyOf(p), decisions: decisionsOf(p) };
  if (p.partial) { const n = await brandNext().catch(() => null); out.next = n ? { label: n.label, why: n.why, href: n.href } : null; }
  out.headline = headline(out);
  return out;
}

// One sentence a manager reads first: the main goal against its target, else what went out.
export function headline(r) {
  const g = r.goals.find(x => x.main) || r.goals[0];
  const went = `${plural(r.work.posts, 'post')}${r.earned.mentions ? `, ${plural(r.earned.mentions, 'mention')} in the press` : ''}`;
  if (!g) return `${r.period.label}: no goal set yet; ${went}.`;
  const where = g.latest === null ? `no number yet, target ${nf(g.target)}` : `${nf(g.latest)} of ${nf(g.target)}${g.share === null ? '' : ` (${g.share}% of the way)`}`;
  return `${r.period.label}: ${g.name}, ${where}; ${went}.`;
}

// The same report as plain text, to paste in an email or a chat.
export function text(r) {
  const L = [`${r.brand}: monthly report, ${r.period.label}${r.period.partial ? ' (so far)' : ''}`, '', r.headline, ''];
  L.push('GOALS');
  if (!r.goals.length) L.push('- No goal set yet.');
  for (const g of r.goals) L.push(`- ${g.name}${g.main ? ' (main)' : ''}: ${g.latest === null ? 'no number yet' : `${nf(g.latest)} now`}, started at ${g.baseline === null ? 'unknown' : nf(g.baseline)}, target ${nf(g.target)} by ${g.until}${g.share === null ? '' : `, ${g.share}% of the way`}`);
  L.push('', 'WHAT WENT OUT', `- ${plural(r.work.posts, 'post')}, ${r.work.linked} with their link, ${r.work.measured} with numbers${r.work.views === null ? '' : `, ${nf(r.work.views)} views`}`);
  if (r.work.batches) L.push(`- ${plural(r.work.batches, 'new batch', 'new batches')}`);
  for (const t of r.work.top) L.push(`- ${nf(t.views)} views: ${t.url || `a post of ${t.posted_on}`}`);
  L.push('', 'PRESS AND OUTREACH', `- ${r.earned.mentions === null ? 'Mentions not known' : plural(r.earned.mentions, 'mention')}`);
  if (r.earned.pull_through) L.push(`- Key messages carried in ${r.earned.pull_through.carried} of ${r.earned.pull_through.scored} scored mentions (${r.earned.pull_through.pct}%)`);
  if (r.earned.outreach.written || r.earned.outreach.covered) L.push(`- Outreach: ${plural(r.earned.outreach.written, 'person', 'people')} written to, ${r.earned.outreach.covered} covered it`);
  if (r.earned.share_of_voice?.share !== null && r.earned.share_of_voice?.share !== undefined) L.push(`- Share of voice: ${r.earned.share_of_voice.share}% (last 7 days)`);
  if (r.strategies.picked.length || r.strategies.vetoed.length) {
    L.push('', 'STRATEGIES');
    for (const s of r.strategies.picked) L.push(`- Picked: ${s.title}`);
    for (const s of r.strategies.vetoed) L.push(`- Vetoed: ${s.title}${s.reason ? ` (${s.reason})` : ''}`);
  }
  L.push('', 'MONEY', `- Vetto's work: ${r.money.spent_usd === null ? 'not known' : usd(r.money.spent_usd)}${r.money.cap_usd === null ? '' : ` of a ${usd(r.money.cap_usd)} cap`}`);
  if (r.money.ads_usd) L.push(`- Ads: ${usd(r.money.ads_usd)}${r.money.ads_cap_usd === null ? '' : ` of a ${usd(r.money.ads_cap_usd)} cap`}`);
  L.push('', 'DECISIONS', `- ${r.decisions.yes} yes, ${r.decisions.no} no`);
  for (const d of r.decisions.list) L.push(`- ${d.at} ${d.verdict === 'yes' ? 'Yes' : 'No'} to ${d.what}${d.words ? `: "${d.words}"` : ''}${d.who ? ` (${d.who})` : ''}`);
  if (r.next) L.push('', 'NEXT', `- ${r.next.label}${r.next.why ? `: ${r.next.why}` : ''}`);
  return L.join('\n');
}
