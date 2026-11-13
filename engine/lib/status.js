// Ask Vetto, part A: the status line (PLAN-ALIVE.md part 13, 2 Nov 2026). One plain line on what Vetto did or is
// doing, from real data only: the productions in progress (lib/production.js) and the last answers from Claude (the
// generations table, lib/trace.js, one row per answer once it is back). Read only; nothing here calls Claude.
// The orb's state follows it: something in progress → thinking, something finished in the last 10 minutes → speaking,
// otherwise idle. Nothing in progress and nothing in the last 3 hours → "All quiet".
// The machine's own line: it reads every brand's work (multi-brand plan, PR1d).
import { all } from './db.js';
import { currentBrand } from './brand-context.js';
import './trace.js'; // makes sure the generations table exists

const QUIET_H = 3, FRESH_MIN = 10;

// What each task did, in words (task names from trace.context and ask() in lib/). [one, several, noun for several]
const TASKS = {
  analysis: ['Analysed a save', n => `Analysed ${n} saves`],
  parts: ['Read a save by its parts', n => `Read ${n} saves by their parts`],
  script: ['Wrote a script', n => `Wrote ${n} scripts`],
  overlay: ['Wrote the words for a video', n => `Wrote the words for ${n} videos`],
  iterate: ['Wrote new versions of a piece', n => `Wrote new versions of ${n} pieces`],
  rewrite: ['Rewrote a text', n => `Rewrote ${n} texts`],
  remix: ['Wrote a remix', n => `Wrote ${n} remixes`],
  proofread: ['Proofread a text', n => `Proofread ${n} texts`],
  headlines: ['Wrote headlines', () => 'Wrote headlines'],
  lines: ['Wrote lines', () => 'Wrote lines'],
  ads: ['Suggested ads', () => 'Suggested ads'],
  brand_suggest: ['Suggested a change to the brand', n => `Suggested ${n} changes to the brand`],
  swap: ['Checked words against the brand', () => 'Checked words against the brand'],
  kb_pick: ['Picked notes from the knowledge base', () => 'Picked notes from the knowledge base'],
  tensions: ['Read the feelings in the saves', () => 'Read the feelings in the saves'],
  profile: ['Studied an account', n => `Studied ${n} accounts`],
  compare: ['Compared two versions', n => `Compared ${n} pairs of versions`],
  campaign_diverge: ['Opened ideas for a campaign', () => 'Opened ideas for a campaign'],
  campaign_converge: ['Narrowed a campaign to its best ideas', () => 'Narrowed a campaign to its best ideas'],
  adapt_chat: ['Answered in the plan chat', n => `Answered ${n} times in the plan chat`],
};
const said = (task, n) => {
  const t = TASKS[task];
  if (!t) return n > 1 ? `Finished ${n} tasks` : 'Finished a task';
  return n > 1 ? t[1](n) : t[0];
};

// SQLite's CURRENT_TIMESTAMP is UTC without a zone
const when = s => (s ? Date.parse(`${String(s).replace(' ', 'T')}Z`) : NaN);
export const ago = (ms, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return `${h} h ago`;
};

// The brand's productions being made right now (the same test as inProgress() in lib/production.js)
const busy = brand => {
  try {
    return all(`SELECT id, title, status, stage, script_status FROM productions
      WHERE brand_id = ? AND (status IN ('running', 'writing') OR script_status = 'pending') ORDER BY id DESC LIMIT 20`, brand);
  } catch { return []; } // no productions table yet
};
const doneLately = (brand, since) => {
  try {
    return all(`SELECT id, title, finished_at FROM productions WHERE brand_id = ? AND status = 'done' AND finished_at >= ? ORDER BY finished_at DESC LIMIT 3`, brand, since);
  } catch { return []; }
};

const clip = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 48);

// { state: 'thinking'|'speaking'|'idle', line, lines: [up to 3], at }. The brand's own work only: the line shows on every
// page of a brand, to its members. A page with no brand (the account, the onboarding) stays quiet.
export function status(now = Date.now()) {
  const brand = currentBrand()?.id;
  if (!brand) return { state: 'idle', line: 'All quiet', lines: ['All quiet'], at: new Date(now).toISOString() };
  const sqlTime = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  const since = sqlTime(now - QUIET_H * 3600e3);
  const lines = [];
  let fresh = false;

  const making = busy(brand);
  if (making.length === 1) {
    const p = making[0];
    const what = clip(p.title) ? `“${clip(p.title)}”` : `piece ${p.id}`;
    lines.push(p.script_status === 'pending' ? `Writing the shot list for ${what}` : p.status === 'writing' ? `Writing the words for ${what}` : `Making ${what}`);
  } else if (making.length > 1) lines.push(`${making.length} productions in progress`);

  // the last answers, the same task next to each other told once ("Analysed 3 saves · 4 min ago")
  let gens = [];
  try { gens = all('SELECT task, error, created_at FROM generations WHERE brand_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 12', brand, since); } catch { gens = []; }
  const runs = [];
  for (const g of gens) {
    const last = runs.at(-1);
    if (last && last.task === g.task && !!last.error === !!g.error) last.n++;
    else runs.push({ task: g.task, error: g.error, n: 1, at: when(g.created_at) });
  }
  const finished = doneLately(brand, since).map(p => ({ line: `Finished ${clip(p.title) ? `“${clip(p.title)}”` : `piece ${p.id}`}`, at: when(p.finished_at) }));
  const recent = [...runs.map(r => ({ line: r.error ? `${said(r.task, r.n)}, with a problem` : said(r.task, r.n), at: r.at })), ...finished]
    .filter(r => Number.isFinite(r.at)).sort((a, b) => b.at - a.at);
  for (const r of recent) {
    if (lines.length >= 3) break;
    lines.push(`${r.line} · ${ago(r.at, now)}`);
    if (now - r.at <= FRESH_MIN * 60e3) fresh = true;
  }

  const state = making.length ? 'thinking' : fresh ? 'speaking' : 'idle';
  return { state, line: lines[0] || 'All quiet', lines: lines.length ? lines : ['All quiet'], at: new Date(now).toISOString() };
}
