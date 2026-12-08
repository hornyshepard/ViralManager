// What Vetto sees (26 Nov 2026): Vetto speaking first in the Claude chat, from its own data, before anyone asks. Free:
// no model call, only what the brand's experiments, test file, scan, spend and taste log hold. Each insight is one
// thing to know or do, with the numbers behind it and the tool that acts on it:
//   { key, level: act | watch | good, about: next | experiments | stages | content | scan | spend | taste, text, numbers, do, tool }
// act: something to do today (a loser to stop, numbers missing, money going in before the sale is checked);
// watch: a trend or a gap to keep an eye on; good: something that worked. Read worst first.
// The chat says them as Vetto's ("Vetto: …"); the team decides what to do with them.
import { all, today, addDays } from './db.js';
import { B } from './brand-context.js';
import * as ex from './experiments.js';
import * as stages from './stages.js';
import * as scans from './brand-scan.js';
import * as spend from './spend.js';
import * as taste from './taste.js';

const ORDER = { act: 0, watch: 1, good: 2 };
const r2 = x => (x === null || x === undefined ? null : Math.round(x * 100) / 100);
const safe = (f, d = []) => { try { return f(); } catch { return d; } };
const yesterday = (now = today()) => addDays(-1, new Date(`${now}T12:00:00Z`));

// The experiments: the A/B call of every live round, arms that spend with nothing back, missing evening numbers, the
// week against the week before.
function experiments(now) {
  const out = [];
  const y = yesterday(now);
  for (const r of ex.reports({ now })) {
    const e = r.experiment;
    if (e.status !== 'running') continue;
    for (const round of r.rounds) {
      const live = round.arms.filter(a => !a.stopped_at);
      const c = round.call;
      if (c.verdict === 'winner') {
        const losers = live.filter(a => a.kind === 'ad' && a.id !== c.winner);
        if (losers.length) out.push({ key: `ab:${e.id}:${round.round}`, level: 'act', about: 'experiments', text: `${e.name}, round ${round.round}: ${c.why} Stop ${losers.map(a => a.label).join(', ')} and put its money on the winner.`,
          numbers: { ratio: r2(c.ratio) }, do: 'Stop the losing arm (after a yes), then start the next round against the winner.', tool: 'vetto_stop_arm' });
        else out.push({ key: `ab:${e.id}:${round.round}`, level: 'good', about: 'experiments', text: `${e.name}, round ${round.round}: ${c.why}`, numbers: { ratio: r2(c.ratio) } });
      } else if (c.verdict === 'no_winner') {
        out.push({ key: `ab:${e.id}:${round.round}`, level: 'watch', about: 'experiments', text: `${e.name}, round ${round.round}: ${c.why}`, do: 'Test a bigger difference next round (another angle, not another word).', tool: 'vetto_add_arm' });
      }
      for (const a of live) {
        if (a.kind === 'ad' && (a.t.spend ?? 0) >= 10 && !a.t.outcomes) {
          out.push({ key: `dry:${a.id}`, level: 'act', about: 'experiments', text: `${e.name} · ${a.label}: $${r2(a.t.spend)} spent, ${a.t.clicks ?? 0} clicks, no ${e.outcome.toLowerCase()} yet.`,
            numbers: { spend: r2(a.t.spend), clicks: a.t.clicks ?? 0 }, do: a.t.clicks ? 'The clicks come but nobody acts: check the page after the click (sale stage).' : 'Nobody clicks: the piece or the targeting, not the page.', tool: 'vetto_test_file' });
        }
        const spentBefore = a.days.some(d => (d.spend ?? 0) > 0);
        const hasYesterday = a.days.some(d => d.day === y && d.spend !== null);
        if (a.kind === 'ad' && spentBefore && !hasYesterday) {
          out.push({ key: `gap:${a.id}`, level: 'act', about: 'experiments', text: `${e.name} · ${a.label}: no numbers for ${y}. Without them the ROAS is wrong.`,
            do: 'Read the ads report and save the day.', tool: 'vetto_save_day' });
        }
      }
    }
    const tw = r.thisWeek.roas, lw = r.lastWeek.roas;
    if (tw !== null && lw !== null && lw > 0) {
      const ch = (tw - lw) / lw;
      if (Math.abs(ch) >= 0.2) out.push({ key: `roas:${e.id}`, level: ch > 0 ? 'good' : 'watch', about: 'experiments',
        text: `${e.name}: ROAS ${r2(tw)} this week against ${r2(lw)} last week (${ch > 0 ? '+' : ''}${Math.round(ch * 100)}%).`, numbers: { this_week: r2(tw), last_week: r2(lw) } });
    }
    if (r.total.spend && r.total.roas !== null) out.push({ key: `total:${e.id}`, level: r.total.roas >= 1 ? 'good' : 'watch', about: 'experiments',
      text: `${e.name}: $${r2(r.total.revenue ?? 0)} back for $${r2(r.total.spend)} spent, ROAS ${r2(r.total.roas)}${r.total.roas >= 1 ? '' : ' (under 1: each dollar brings back less than a dollar)'}.`,
      numbers: { spend: r2(r.total.spend), revenue: r2(r.total.revenue ?? 0), roas: r2(r.total.roas) } });
  }
  return out;
}

// The test file: money going in before the sale is checked, the last veto. The next step is not here: it is the brand's
// one rule (lib/next.js brandNext), put first by fromNext.
function file(o) {
  const out = [];
  const by = Object.fromEntries(o.stages.map(s => [s.stage, s]));
  const paid = o.content_money.batches.filter(b => b.mode && b.mode !== 'organic');
  if (paid.length && by.sale.status !== 'approved') out.push({ key: 'sale-before-money', level: 'act', about: 'stages',
    text: `${paid.length} paid batch${paid.length === 1 ? '' : 'es'} planned, but the point of sale is not approved yet: money would go to a page nobody checked end to end.`, do: 'Check the sale end to end first.', tool: 'vetto_method' });
  for (const s of o.stages) if (s.status === 'vetoed') {
    const last = safe(() => stages.latest(s.stage), null);
    if (last?.reason) out.push({ key: `veto:${s.stage}`, level: 'act', about: 'stages', text: `${s.label} v${last.version} was vetoed: "${last.reason}". A new version should answer that.`, tool: 'vetto_recommend' });
  }
  return out;
}

// The content money: batches over budget, paid batches that started with nothing spent, promotions past their days.
function content(o, now) {
  const out = [];
  const plan = safe(() => (stages.approved('content') || stages.latest('content'))?.body?.batches || [], []);
  o.content_money.batches.forEach((b, i) => {
    const p = plan[i] || {};
    if (b.budget_usd && b.spent_usd !== null && b.spent_usd > b.budget_usd) out.push({ key: `over:${b.code || i}`, level: 'act', about: 'content',
      text: `Batch "${b.name}": $${r2(b.spent_usd)} spent of a $${r2(b.budget_usd)} budget.`, do: 'Stop it, or raise the budget with a yes.', tool: 'vetto_save_stage' });
    if (b.mode && b.mode !== 'organic' && p.from && p.from <= now && !b.spent_usd) out.push({ key: `idle:${b.code || i}`, level: 'watch', about: 'content',
      text: `Batch "${b.name}" was due to start on ${p.from}, and its arm shows no spend yet${b.arm ? ` (${b.arm})` : ''}.`, do: 'Is the ad running? If yes, save its days.', tool: 'vetto_save_day' });
    if (p.from && Number(p.promo_days) > 0) {
      const end = addDays(Number(p.promo_days), new Date(`${p.from}T12:00:00Z`));
      if (end < now && b.mode !== 'organic') out.push({ key: `ended:${b.code || i}`, level: 'watch', about: 'content', text: `Batch "${b.name}" ran its ${p.promo_days} days (until ${end}). ROAS ${b.roas === null ? 'unknown' : r2(b.roas)}.`,
        do: b.roas !== null && b.roas >= 1 ? 'It paid back: plan the next batch from it.' : 'Stop the spend; keep what it taught in the next batch.', tool: 'vetto_save_stage' });
    }
  });
  return out;
}

// The brand scan: none yet, still running, or what it says and what it could not see.
function scan() {
  const s = safe(() => scans.latest(B()), null);
  if (!s) return [{ key: 'scan:none', level: 'watch', about: 'scan', text: 'Vetto has not scanned this brand yet: research starts without what is public about it.', do: 'Start the brand scan.', tool: 'vetto_scan_start' }];
  if (s.status === 'running') return [{ key: 'scan:running', level: 'watch', about: 'scan', text: 'The brand scan is still running.', tool: 'vetto_scan' }];
  const f = scans.found(s);
  const out = [];
  if (f.verdict) out.push({ key: `scan:${s.id}`, level: 'watch', about: 'scan', text: `From the brand scan: ${f.verdict}`, numbers: { unseen: f.unseen }, tool: 'vetto_scan' });
  if (!s.paid && scans.paidReady()) out.push({ key: `scan-paid:${s.id}`, level: 'watch', about: 'scan', text: `The scan did not read ads or social numbers (${scans.paidNote()}).`, do: 'Run the paid part, after the owner\'s yes.', tool: 'vetto_scan_start' });
  return out;
}

// The month's money against the cap.
function money() {
  const s = spend.status();
  if (s.level === 'ok' || !s.limits.cap) return [];
  return [{ key: 'spend', level: s.level === 'over' ? 'act' : 'watch', about: 'spend', text: `This month: $${r2(s.month.total)} of the $${s.limits.cap} cap.`, tool: 'vetto_spend' }];
}

// What the team keeps saying no to: the reasons that came back three times or more.
function said() {
  const rows = safe(() => all(`SELECT reason, COUNT(*) AS n FROM taste_reasons WHERE brand_id = ? AND verdict = 'no' AND reason != '' GROUP BY lower(reason) HAVING n >= 3 ORDER BY n DESC LIMIT 3`, B()));
  return rows.map(r => ({ key: `taste:${r.reason.toLowerCase()}`, level: 'watch', about: 'taste', text: `The team said no ${r.n} times for "${r.reason}". Vetto keeps it out of what it proposes.`, numbers: { times: r.n } }));
}

// The brand's one next step (lib/next.js brandNext) as an insight: always something to act on, with its tool and link.
export const fromNext = step => ({ key: `next:${step.branch}`, level: 'act', about: 'next', text: `Next: ${step.label}. ${step.why}`,
  do: step.label, tool: step.tool?.name || null, ...(step.tool && Object.keys(step.tool.args || {}).length ? { args: step.tool.args } : {}), where: step.link || step.href });

export function list({ now = today(), about = null } = {}) {
  const o = stages.overview();
  const all_ = [...safe(() => experiments(now)), ...safe(() => file(o)), ...safe(() => content(o, now)), ...scan(), ...safe(() => money()), ...safe(() => said())];
  return all_.filter(i => !about || i.about === about).sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

// One line for the top of a chat: how many to act on, to watch, and what went well.
export function headline(items) {
  const n = l => items.filter(i => i.level === l).length;
  return `${n('act')} to act on, ${n('watch')} to watch, ${n('good')} good.`;
}
