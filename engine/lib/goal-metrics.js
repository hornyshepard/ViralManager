// What a brand's goal can count (25 Nov 2026: the team picks one of the numbers Vetto already reads, or names its own).
// Each metric says where its progress comes from, from the goal's first day to its last (or today):
//   col        a column of daily_downloads, typed on the goal's page (/downloads, lib/goal-page.js): the days are summed
//   followers  each account's followers (lib/followers.js): pulled from TikTok where linked, else typed each evening;
//              new followers since the first day
//   link_taps  people's taps on the brand's tracked links (lib/links.js)
//   views      TikTok views gained (lib/tiktok-dashboard.js viewsIn), once TikTok is connected
//   mentions   the press and web items that name the brand, collected on Signal → Coverage (lib/coverage.js)
//   pull_through  the % of the scored mentions that carry a key message of the outreach list (lib/coverage-score.js)
//   custom     a number the team names; the team types the total so far (goal_days), the latest day counts
// A progress Vetto cannot read is null ("not known yet"), never 0. The kit's goal.target.metric lists the same keys
// (lib/brand-kit.js); test/goal-metrics.test.js keeps the two lists equal.
import { db, one, all } from './db.js';
import { viewsIn } from './tiktok-dashboard.js';
import { followerDays } from './followers.js';
import { mentions, pullThrough } from './coverage.js';

export const METRICS = {
  downloads: { label: 'Downloads', unit: 'downloads', col: 'downloads', from: 'typed each day on Downloads' },
  signups: { label: 'Sign-ups', unit: 'sign-ups', col: 'signups', from: 'typed each day on the goal\'s page' },
  store_visits: { label: 'App Store visits', unit: 'store visits', col: 'store_visits', from: 'typed each day on the goal\'s page' },
  vouchers: { label: 'Vouchers used', unit: 'vouchers', col: 'vouchers', from: 'typed each day on the goal\'s page' },
  followers: { label: 'New followers', unit: 'new followers', from: 'from the followers typed per account each evening on Signal, or pulled from TikTok on the days a linked account was pulled' },
  link_taps: { label: 'Taps on tracked links', unit: 'taps', from: 'counted on the tracked links by themselves' },
  views: { label: 'TikTok views', unit: 'views', from: 'read from TikTok by themselves, once it is connected' },
  mentions: { label: 'Mentions', unit: 'mentions', from: 'collected each day on Signal → Coverage from free news sources, plus the links pasted there' },
  pull_through: { label: 'Pull-through', unit: '% carrying a key message', from: 'scored on Signal → Coverage against the outreach list\'s key messages, after a yes on its cost' },
  custom: { label: 'Your own', unit: '', from: 'the total so far, typed by the team on the goal\'s page' },
};
export const isDaily = metric => Boolean(METRICS[metric]?.col);

// The custom goal's numbers: one total per brand and day, the latest typed wins.
db.exec(`CREATE TABLE IF NOT EXISTS goal_days (
  brand_id INTEGER NOT NULL REFERENCES brands(id), day TEXT NOT NULL, value INTEGER NOT NULL, entered_by INTEGER,
  entered_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (brand_id, day))`);

// Where the goal stands: a number, or null when nothing has come in yet. `today` is the brand's day.
export function progressOf(goal, { brandId, today, now = Date.now() }) {
  // a metric Vetto does not know reads nothing (F4, 9 Dec 2026): never another brand's downloads
  const m = METRICS[goal.metric];
  if (!m) return null;
  const from = goal.from, to = [goal.until, today].sort()[0];
  if (to < from) return null;
  if (m.col) {
    const r = one(`SELECT COUNT(*) AS rows, SUM(${m.col}) AS n FROM daily_downloads WHERE brand_id = ? AND day BETWEEN ? AND ?`, brandId, from, to);
    return r.rows ? Number(r.n) || 0 : null;
  }
  if (goal.metric === 'followers') {
    // per account: the last count up to `to`, minus the last count before the first day (or the first count in the range).
    // A day's count is the one pulled from TikTok when the account is linked and was pulled that day, else the typed one
    // (lib/followers.js, M4 of 9 Dec 2026).
    let total = null;
    const byAccount = new Map();
    for (const r of followerDays(brandId, { to })) byAccount.set(r.account_id, [...(byAccount.get(r.account_id) || []), r]);
    for (const days of byAccount.values()) {
      const inRange = days.filter(r => r.day >= from);
      const end = inRange.at(-1);
      if (!end) continue;
      const start = days.filter(r => r.day < from).at(-1) || inRange[0];
      total = (total ?? 0) + Math.max(0, end.followers - start.followers);
    }
    return total;
  }
  if (goal.metric === 'link_taps') {
    if (!one('SELECT COUNT(*) AS n FROM tracked_links WHERE brand_id = ?', brandId).n) return null;
    return one('SELECT COUNT(*) AS n FROM link_clicks WHERE brand_id = ? AND day BETWEEN ? AND ?', brandId, from, to).n;
  }
  if (goal.metric === 'views') return viewsIn(brandId, from, to, now);
  if (goal.metric === 'mentions') {
    if (!one('SELECT 1 FROM coverage_items WHERE brand_id = ? LIMIT 1', brandId)) return null;
    return mentions({ from, until: to, brandId });
  }
  if (goal.metric === 'pull_through') return pullThrough({ from, until: to, brandId }).pct;
  if (goal.metric === 'custom') return one('SELECT value FROM goal_days WHERE brand_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC LIMIT 1', brandId, from, to)?.value ?? null;
  return null;
}
