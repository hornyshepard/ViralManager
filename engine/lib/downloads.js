// A brand's downloads, one row per day, typed by a person from App Store Connect or the brand's own data.
// The month's target is the brand kit's goal.target (goalOf). summary() is what the pages show: the total against the
// target, the days left and the downloads needed per day, counted in the brand's own day (market.timezone). The page to
// post from (routes/posting.js) shows it, and Home can read it too. A day typed again replaces that day: the latest
// numbers win.
import { db, one, all, run, today, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx, getBrandContext, saveKitGroup } from './brand-kit-store.js';
import { todayIn } from './market.js';
import { parseCount } from './platforms.js';
import { METRICS, isDaily, progressOf } from './goal-metrics.js';
import * as goals from './goals.js';

// One row per day and per brand (brand_id, lib/brand-migrate.js rebuilds an older table at start).
db.exec(`CREATE TABLE IF NOT EXISTS daily_downloads (
  day TEXT NOT NULL, store_visits INTEGER, downloads INTEGER NOT NULL, signups INTEGER, vouchers INTEGER,
  source TEXT, note TEXT, entered_by INTEGER, entered_at TEXT DEFAULT CURRENT_TIMESTAMP,
  brand_id INTEGER NOT NULL REFERENCES brands(id), PRIMARY KEY (brand_id, day))`);

// A note on the goal's number of a day ("test value"): kept with the number, said in the goal view's why.
addColumn('goal_days', 'note', 'TEXT');
addColumn('daily_downloads', 'goal_note', 'TEXT');
export const NOTE_MAX = 120;
const noteOf = t => { const n = String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX); return n || null; };

// The month's target from the kit (goal.target): counted from `from` to `until`, both days included. null when the kit
// has no target, or its number is typed on Downloads (a daily metric) and the brand does not count downloads
// (capabilities.downloads): then no goal card and no goal line. `daily`: the progress is a sum of typed days.
export function goalOf(ctx = brandCtx()) {
  const t = ctx.goal?.target || {};
  if (!t.metric || !t.value || !t.from || !t.until || (isDaily(t.metric) && !ctx.capabilities?.downloads)) return null;
  return { metric: t.metric, label: t.label, room: t.room, unit: t.unit, target: t.value, from: t.from, until: t.until, daily: isDaily(t.metric) };
}
// Where the brand's goal stands (lib/goal-metrics.js progressOf): a number, or null when nothing has come in yet.
export function progress({ now = new Date(), ctx = brandCtx(), goal = goalOf(ctx) } = {}) {
  return goal ? progressOf(goal, { brandId: ctx.core.id, today: dayOf(now, ctx), now }) : null;
}
// The brand's day today.
export const todayOf = (now = new Date(), ctx = brandCtx()) => dayOf(now, ctx);

// The team sets the brand's own target on Signal (POST /signal/goal.json): what it counts (lib/goal-metrics.js
// METRICS, or a name of its own: metric "custom"), a number and a last day. It starts today, in the brand's day;
// changing a target that is still running keeps its first day. The labels come from the brand's name and the metric, so
// a new brand never reads another brand's goal. A goal typed on Downloads turns that page on (capabilities.downloads).
// Returns goalOf().
export function saveGoal({ metric = 'downloads', name, value, until, from } = {}, { brandId = B(), now = new Date() } = {}) {
  const ctx = getBrandContext(brandId);
  const m = METRICS[metric];
  if (!m) throw new Error('Pick what the goal counts.');
  const own = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (metric === 'custom' && (own.length < 2 || own.length > 60)) throw new Error('Name what the goal counts, such as newsletter sign-ups (2 to 60 characters).');
  const n = countOf(value, 'The goal');
  if (!n) throw new Error('Type the goal as a whole number above 0, such as 1500.');
  const t = dayOf(now, ctx), u = String(until || '').trim();
  if (!isDay(u)) throw new Error('Pick the last day of the goal, as on the calendar.');
  if (u < t) throw new Error('The last day has passed. Pick today or a day after it.');
  const old = ctx.goal?.target || {};
  const running = old.from && old.until && old.from <= t && t <= old.until && old.metric === metric;
  const f = isDay(String(from || '')) ? String(from) : running ? old.from : t;
  if (f > u) throw new Error('The first day comes after the last day.');
  const brand = ctx.core.name;
  const words = metric === 'custom' ? { label: own.charAt(0).toUpperCase() + own.slice(1), room: own, unit: own.toLowerCase() }
    : old.metric === metric && old.label ? { label: old.label, room: old.room, unit: old.unit }
    : metric === 'downloads' ? { label: `${brand} downloads`, room: `${brand} app downloads`, unit: 'downloads' }
    : { label: m.label, room: `${brand} ${m.unit}`, unit: m.unit };
  saveKitGroup(brandId, 'goal', { ...ctx.goal, target: { metric, ...words, value: n, from: f, until: u } });
  if (isDaily(metric) && !ctx.capabilities?.downloads) saveKitGroup(brandId, 'capabilities', { ...ctx.capabilities, downloads: true });
  goals.fromKit(brandId);   // the main goal follows (lib/goals.js)
  return goalOf(getBrandContext(brandId));
}
// No target: the pages say "No goal yet" and offer to set one. The Downloads page and the typed days stay.
export function clearGoal({ brandId = B() } = {}) {
  const ctx = getBrandContext(brandId);
  saveKitGroup(brandId, 'goal', { ...ctx.goal, target: {} });
  goals.fromKit(brandId);   // the main goal it mirrored ends (lib/goals.js)
}
// A goal of the brand's own (metric "custom"): the total so far, typed for today (the latest day counts).
export function saveProgress(value, userId = null, { brandId = B(), now = new Date(), day: on = null, note = null } = {}) {
  const ctx = getBrandContext(brandId), g = goalOf(ctx);
  if (!g || g.metric !== 'custom') throw new Error('Only a goal of your own is typed here; the others are read by Vetto.');
  const n = countOf(value, g.label);
  if (n === null) throw new Error(`Type ${g.unit} so far, as a whole number.`);
  const day = on || dayOf(now, ctx);
  run(`INSERT INTO goal_days (brand_id, day, value, entered_by, note) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(brand_id, day) DO UPDATE SET value = excluded.value, entered_by = excluded.entered_by, note = excluded.note, entered_at = CURRENT_TIMESTAMP`, brandId, day, n, userId, noteOf(note));
  return { day, value: n };
}
// ---------------------------------------------------------------- the goal's number of a day, by hand
// The same store as the goal's page, /downloads (the audit of 8 Dec 2026; the one place to type it since 9 Dec,
// lib/goal-page.js): a daily goal (downloads, sign-ups, store visits, vouchers) is that column of daily_downloads, a
// goal of the brand's own is its total so far in goal_days. The other goals are read by Vetto (followers per account,
// taps, views): they are not typed here. Used by the goal's page, GET/POST /api/v1/goal/number and the MCP.
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', id)?.name ?? null : null);
function goalDay(day, ctx, now) {
  const t = dayOf(now, ctx), d = day === undefined || day === null || day === '' ? t : String(day).trim();
  if (!isDay(d)) throw new Error('day: a day as on the calendar (YYYY-MM-DD), or leave it out for today.');
  if (d > t) throw new Error('That day has not happened yet.');
  return d;
}
const typedHow = g => (g.metric === 'custom' ? 'total' : g.daily ? 'day' : null);
// { goal, day, typed: 'day' | 'total' | null, value, by, at, source, read_in?, progress }; value null when nothing was typed that day.
export function goalNumber({ day, brandId = B(), now = new Date() } = {}) {
  const ctx = getBrandContext(brandId), g = goalOf(ctx);
  if (!g) throw Object.assign(new Error('This brand has no goal yet: set one on Signal, or confirm one at the intake.'), { status: 404 });
  const d = goalDay(day, ctx, now), how = typedHow(g);
  const head = { goal: { metric: g.metric, label: g.label, unit: g.unit, target: g.target, from: g.from, until: g.until }, day: d, typed: how,
    progress: progressOf(g, { brandId, today: dayOf(now, ctx), now }) };
  if (!how) return { ...head, value: null, by: null, at: null, source: null, note: `${g.label} is not typed: it is ${(METRICS[g.metric] || {}).from || 'read by Vetto'}.` };
  const r = how === 'total' ? one('SELECT value, note, entered_by, entered_at FROM goal_days WHERE brand_id = ? AND day = ?', brandId, d)
    : one(`SELECT ${METRICS[g.metric].col} AS value, goal_note AS note, source, entered_by, entered_at FROM daily_downloads WHERE brand_id = ? AND day = ?`, brandId, d);
  if (!r || r.value === null || r.value === undefined) return { ...head, value: null, by: null, at: null, source: null };
  // every number here is typed by a person (source "hand"); a day's count may say where they read it (App Store Connect)
  return { ...head, value: r.value, by: nameOf(r.entered_by), at: r.entered_at, source: 'hand', note: r.note || null, ...(r.source && sourcesOf(ctx)[r.source] ? { read_in: sourcesOf(ctx)[r.source] } : {}) };
}
// The goal's number of a day, typed by a person (source "hand", with their name): the day's count for a daily goal, the
// total so far for a goal of the brand's own. A day typed again replaces that day; a day left out is the brand's today
// (goalDay), on the goal's page and through the MCP alike.
export function typeGoalNumber(value, userId, { day, note = null, brandId = B(), now = new Date() } = {}) {
  const ctx = getBrandContext(brandId), g = goalOf(ctx);
  if (!g) throw Object.assign(new Error('This brand has no goal yet: set one on Signal, or confirm one at the intake.'), { status: 404 });
  const d = goalDay(day, ctx, now), how = typedHow(g);
  if (!how) throw new Error(`${g.label} is not typed by hand: it is ${(METRICS[g.metric] || {}).from || 'read by Vetto'}.`);
  if (how === 'total') saveProgress(value, userId, { brandId, now, day: d, note });
  else {
    const col = METRICS[g.metric].col, n = countOf(value, g.label);
    if (n === null) throw new Error(`value: ${g.unit} of ${d}, as a whole number (0 if there were none).`);
    // the other numbers of the day stay; downloads cannot be empty in this table, so a day first typed for another
    // metric holds 0 downloads (a brand whose goal is not downloads never reads them)
    run(`INSERT INTO daily_downloads (brand_id, day, downloads, ${col === 'downloads' ? '' : `${col}, `}entered_by, goal_note, entered_at) VALUES (?, ?, ?, ${col === 'downloads' ? '' : '?, '}?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(brand_id, day) DO UPDATE SET ${col} = excluded.${col}, entered_by = excluded.entered_by, goal_note = excluded.goal_note, entered_at = excluded.entered_at`,
    ...(col === 'downloads' ? [brandId, d, n, userId, noteOf(note)] : [brandId, d, 0, n, userId, noteOf(note)]));
  }
  return goalNumber({ day: d, brandId, now });
}
// The goal's number day by day, newest first, for the goal's page (lib/goal-page.js mode 'goal'): the totals typed for a
// goal of the brand's own, or the column of a daily goal that is not downloads. [] when the goal is not typed by hand.
export function goalDays(n = 62, { brandId = B() } = {}) {
  const g = goalOf(getBrandContext(brandId)), how = g && typedHow(g);
  if (!how) return [];
  return how === 'total'
    ? all(`SELECT d.day, d.value, d.note, d.entered_at, u.name AS entered_by_name FROM goal_days d LEFT JOIN users u ON u.id = d.entered_by
        WHERE d.brand_id = ? ORDER BY d.day DESC LIMIT ?`, brandId, n)
    : all(`SELECT d.day, d.${METRICS[g.metric].col} AS value, d.goal_note AS note, d.entered_at, u.name AS entered_by_name FROM daily_downloads d LEFT JOIN users u ON u.id = d.entered_by
        WHERE d.brand_id = ? AND d.${METRICS[g.metric].col} IS NOT NULL ORDER BY d.day DESC LIMIT ?`, brandId, n);
}
// Where the numbers were read. App Store Connect only for a brand with store analytics (capabilities.analytics).
export const sourcesOf = (ctx = brandCtx()) => ({ ...(ctx.capabilities?.analytics ? { asc: 'App Store Connect' } : {}), own: `${ctx.core.name} data` });
// The brand's day: its time zone (market.timezone), else the server's.
const dayOf = (now, ctx) => (ctx.market?.timezone ? todayIn(ctx.market.timezone, now) : today(now));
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
  if (d > dayOf(now, brandCtx())) throw new Error('That day has not happened yet.');
  const n = Object.fromEntries(Object.entries({ store_visits, downloads, signups, vouchers }).map(([k, v]) => [k, countOf(v, FIELDS[k])]));
  if (n.downloads === null) throw new Error('Type the downloads of that day (0 if there were none).');
  const replaced = Boolean(one('SELECT day FROM daily_downloads WHERE day = ? AND brand_id = ?', d, B()));
  run(`INSERT INTO daily_downloads (brand_id, day, store_visits, downloads, signups, vouchers, source, note, entered_by, entered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(brand_id, day) DO UPDATE SET store_visits = excluded.store_visits, downloads = excluded.downloads, signups = excluded.signups,
         vouchers = excluded.vouchers, source = excluded.source, note = excluded.note, entered_by = excluded.entered_by, entered_at = excluded.entered_at`,
  B(), d, n.store_visits, n.downloads, n.signups, n.vouchers, sourcesOf()[source] ? source : null, String(note || '').trim().slice(0, 200) || null, userId);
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
// the average of the days typed (null before the first day). null when the brand has no goal (goalOf). "Today" is the
// brand's day (market.timezone); ctx is the brand context (a test hands its own).
export function summary({ now = new Date(), ctx = brandCtx(), goal = goalOf(ctx) } = {}) {
  const col = goal && (goal.metric ? METRICS[goal.metric]?.col : 'downloads');
  if (!col) return null;   // no goal, or one Vetto reads elsewhere (followers, taps, views, a goal of the brand's own)
  const t = dayOf(now, ctx);
  const rows = all('SELECT * FROM daily_downloads WHERE brand_id = ? AND day BETWEEN ? AND ? ORDER BY day', B(), goal.from, goal.until);
  const sum = k => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const total = sum(col);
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
    label: goal.label, unit: goal.unit || 'downloads', target: goal.target, from: goal.from, until: goal.until, today: t, total, left, daysLeft, perDay, todayIn, missing,
    days: rows.length, average: average === null ? null : Math.round(average * 10) / 10,
    pace: average === null ? null : Math.round(total + average * daysLeft),
    last: last ? { day: last.day, downloads: last.downloads } : null,
    signups: sum('signups'), vouchers: sum('vouchers'), store_visits: sum('store_visits'),
  };
}

// "6 Oct" for a day.
export const dayLabel = day => noon(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
