// FeedMe's downloads, one row per day, typed by a person from App Store Connect or FeedMe's own data.
// October 2026 is the proof for FeedMe: 1,500 downloads by 31 Oct (GOAL). summary() is what the pages show: the total
// against the target, the days left and the downloads needed per day. The page to post from (routes/posting.js) shows
// it, and Home can read it too. A day typed again replaces that day: the latest numbers win.
import { db, one, all, run, today } from './db.js';
import { B } from './brand-context.js';
import { parseCount } from './platforms.js';

// One row per day and per brand (brand_id, lib/brand-migrate.js rebuilds an older table at start).
db.exec(`CREATE TABLE IF NOT EXISTS daily_downloads (
  day TEXT NOT NULL, store_visits INTEGER, downloads INTEGER NOT NULL, signups INTEGER, vouchers INTEGER,
  source TEXT, note TEXT, entered_by INTEGER, entered_at TEXT DEFAULT CURRENT_TIMESTAMP,
  brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id), PRIMARY KEY (brand_id, day))`);

// The month's target: downloads counted from `from` to `until`, both days included.
export const GOAL = { target: 1500, from: '2026-10-01', until: '2026-10-31' };
// Where the numbers were read.
export const SOURCES = { asc: 'App Store Connect', feedme: 'FeedMe data' };
// What a person types for a day, with its label on the form.
export const FIELDS = { store_visits: 'App Store visits', downloads: 'Downloads', signups: 'Sign-ups', vouchers: 'Vouchers used' };
const MAX = 1e6;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const noon = day => new Date(`${day}T12:00:00Z`);
const isDay = s => DAY.test(String(s)) && noon(s).toISOString().slice(0, 10) === s;
// Days from a to b: 0 for the same day, negative when b is before a.
export const daysBetween = (a, b) => Math.round((noon(b) - noon(a)) / 86400000);
const next = day => { const d = noon(day); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

// A count as typed ("52", "1,204", "1.2K"); empty is null. A count that cannot be read is an error, never a 0.
function countOf(v, label) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseCount(v);
  if (n === null || n > MAX) throw new Error(`${label}: type a whole number, such as 52.`);
  return n;
}

// Saves one day. Downloads are required; the other numbers may stay empty (unknown, not 0). Returns { replaced }.
export function save({ day, store_visits, downloads, signups, vouchers, source, note } = {}, userId = null, { now = new Date() } = {}) {
  const d = String(day || '').trim();
  if (!isDay(d)) throw new Error('Pick the day, as on the calendar.');
  if (d > today(now)) throw new Error('That day has not happened yet.');
  const n = Object.fromEntries(Object.entries({ store_visits, downloads, signups, vouchers }).map(([k, v]) => [k, countOf(v, FIELDS[k])]));
  if (n.downloads === null) throw new Error('Type the downloads of that day (0 if there were none).');
  const replaced = Boolean(one('SELECT day FROM daily_downloads WHERE day = ? AND brand_id = ?', d, B()));
  run(`INSERT INTO daily_downloads (brand_id, day, store_visits, downloads, signups, vouchers, source, note, entered_by, entered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(brand_id, day) DO UPDATE SET store_visits = excluded.store_visits, downloads = excluded.downloads, signups = excluded.signups,
         vouchers = excluded.vouchers, source = excluded.source, note = excluded.note, entered_by = excluded.entered_by, entered_at = excluded.entered_at`,
  B(), d, n.store_visits, n.downloads, n.signups, n.vouchers, SOURCES[source] ? source : null, String(note || '').trim().slice(0, 200) || null, userId);
  return { day: d, ...n, replaced };
}

export function remove(day) {
  return run('DELETE FROM daily_downloads WHERE day = ? AND brand_id = ?', String(day), B()).changes > 0;
}

// The days typed so far, newest first, with who typed them.
export const get = day => one('SELECT * FROM daily_downloads WHERE day = ? AND brand_id = ?', String(day || ''), B()) || null;
export const list = (n = 62) => all(`SELECT d.*, u.name AS entered_by_name FROM daily_downloads d LEFT JOIN users u ON u.id = d.entered_by
  WHERE d.brand_id = ? ORDER BY d.day DESC LIMIT ?`, B(), n);

// Where the month stands. `left` is what is still missing to the target; `daysLeft` counts today until today's
// downloads are typed, then starts tomorrow; `perDay` is what each of those days needs. `missing` are the past days of
// the month with no numbers yet, so a person can type them. `pace` is the total at the end if every day left brings
// the average of the days typed (null before the first day).
export function summary({ now = new Date(), goal = GOAL } = {}) {
  const t = today(now);
  const rows = all('SELECT * FROM daily_downloads WHERE brand_id = ? AND day BETWEEN ? AND ? ORDER BY day', B(), goal.from, goal.until);
  const sum = k => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const total = sum('downloads');
  const left = Math.max(0, goal.target - total);
  const todayIn = rows.some(r => r.day === t);
  const start = [todayIn ? next(t) : t, goal.from].sort().pop();
  const daysLeft = Math.max(0, daysBetween(start, goal.until) + 1);
  const perDay = left === 0 ? 0 : daysLeft ? Math.ceil(left / daysLeft) : left;
  const typed = new Set(rows.map(r => r.day));
  const missing = [];
  for (let d = goal.from; d < t && d <= goal.until; d = next(d)) if (!typed.has(d)) missing.push(d);
  const average = rows.length ? total / rows.length : null;
  const last = rows[rows.length - 1] || null;
  return {
    target: goal.target, from: goal.from, until: goal.until, today: t, total, left, daysLeft, perDay, todayIn, missing,
    days: rows.length, average: average === null ? null : Math.round(average * 10) / 10,
    pace: average === null ? null : Math.round(total + average * daysLeft),
    last: last ? { day: last.day, downloads: last.downloads } : null,
    signups: sum('signups'), vouchers: sum('vouchers'), store_visits: sum('store_visits'),
  };
}

// "6 Oct" for a day.
export const dayLabel = day => noon(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
