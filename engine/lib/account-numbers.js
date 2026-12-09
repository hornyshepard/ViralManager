// Each account's numbers of the day, typed in the evening (PLAN-CONTURI.md, "seara, 21:00": followers, link clicks,
// vouchers), one row per account and day. They are the numbers the test is judged on, per account: who grows, whose
// link in bio is clicked, whose vouchers are used. The posts' own numbers (views, likes, shares) stay in
// metric_snapshots (lib/posted.js). Both are typed on one page, with one Save (routes/posting.js, /to-post/tonight).
// An empty field is unknown, never 0. A day typed again replaces that day's numbers.
import { db, one, all, run, today, pieceRows } from './db.js';
import { B } from './brand-context.js';
import { parseCount } from './platforms.js';
import './social-accounts.js';
import { latestFollowers } from './followers.js';

db.exec(`CREATE TABLE IF NOT EXISTS account_days (
  account_id INTEGER NOT NULL, day TEXT NOT NULL, followers INTEGER, link_clicks INTEGER, vouchers INTEGER,
  entered_by INTEGER, entered_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (account_id, day))`);

export const FIELDS = { followers: 'Followers', link_clicks: 'Link clicks', vouchers: 'Vouchers' };
const MAX = 1e8;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// A count as typed ("1,204", "1.2K"); empty is null. One that cannot be read is an error, never a 0.
export function countOf(v, label) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseCount(v);
  if (n === null || n > MAX) throw new Error(`${label}: type a whole number, such as 1,204 or 1.2K.`);
  return n;
}

// The numbers typed for an account's day, as counts (null when empty). Throws on a number that cannot be read.
export const read = (body = {}, prefix = '') => Object.fromEntries(Object.entries(FIELDS).map(([k, label]) => [k, countOf(body[`${prefix}${k}`], label)]));
export const isEmpty = n => Object.values(n).every(v => v === null);

export const get = (accountId, day) => one('SELECT * FROM account_days WHERE account_id = ? AND day = ? AND brand_id = ?', Number(accountId), day, B()) || null;
// The last day typed before `day` (for the grey hints on the form), or null.
export const before = (accountId, day) => one('SELECT * FROM account_days WHERE account_id = ? AND day < ? AND brand_id = ? ORDER BY day DESC LIMIT 1', Number(accountId), day, B()) || null;
// An account's days, newest first.
export const days = (accountId, limit = 31) => all('SELECT * FROM account_days WHERE account_id = ? AND brand_id = ? ORDER BY day DESC LIMIT ?', Number(accountId), B(), limit);

// Saves an account's day; every field is replaced (an empty one becomes unknown). Returns { replaced }.
export function save(accountId, day, n, userId = null, { now = new Date() } = {}) {
  if (!DAY.test(String(day))) throw new Error('Pick the day, as on the calendar.');
  if (day > today(now)) throw new Error('That day has not happened yet.');
  const replaced = Boolean(get(accountId, day));
  run(`INSERT INTO account_days (brand_id, account_id, day, followers, link_clicks, vouchers, entered_by, entered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (account_id, day) DO UPDATE SET followers = excluded.followers, link_clicks = excluded.link_clicks,
      vouchers = excluded.vouchers, entered_by = excluded.entered_by, entered_at = excluded.entered_at`,
  B(), Number(accountId), day, n.followers, n.link_clicks, n.vouchers, userId);
  return { replaced };
}

// Each account's posts and their numbers as last read, for the Accounts page: Map(account id → { posts, views, likes,
// followers, followersDay, followersFrom: 'pulled' | 'typed' }). A post's numbers only grow, so its highest views and likes are its last. A number no post
// has (an Instagram post's views) stays null, never 0.
export function totals() {
  const brand = B();
  const posts = all(`SELECT x.account_id, COUNT(*) AS posts, SUM(m.views) AS views, SUM(m.likes) AS likes FROM (
      SELECT account_id, production_id FROM manual_posts WHERE account_id IS NOT NULL AND brand_id = ?
      UNION SELECT account_id, id FROM productions WHERE tiktok_video_id IS NOT NULL AND account_id IS NOT NULL AND brand_id = ?) x
    LEFT JOIN (SELECT production_id, MAX(views) AS views, MAX(likes) AS likes FROM metric_snapshots
      WHERE production_id IS NOT NULL AND brand_id = ? AND ${pieceRows()} GROUP BY production_id) m
      ON m.production_id = x.production_id
    GROUP BY x.account_id`, brand, brand, brand);
  const out = new Map(posts.map(r => [r.account_id, { posts: r.posts, views: r.views, likes: r.likes, followers: null, followersDay: null }]));
  // followers: each account's last count, pulled from TikTok on a day a linked account was pulled, else typed (M4)
  for (const [id, f] of latestFollowers(brand)) {
    const t = out.get(id) || { posts: 0, views: null, likes: null };
    out.set(id, { ...t, followers: f.followers, followersDay: f.day, followersFrom: f.source });
  }
  return out;
}
