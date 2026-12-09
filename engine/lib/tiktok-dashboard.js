// The numbers of the TikTok dashboard (/tiktok, routes/tiktok.js): pure functions that turn the stored rows of
// lib/tiktok-store.js (videos, a snapshot per pull, account days, the target), lib/paid.js (paid_ad_days) and
// lib/connections.js into what the page draws, plus one thin load() that reads a brand's rows and calls build().
// - Every day is a UTC day ('YYYY-MM-DD'), except the target's month and today, which are the brand's (brands.timezone).
//   A window ends today: '7d' is today and the 6 days before, '28d' likewise, 'all' starts on the first day with data. Tiles also give the previous period of the same length ('all' has none).
// - Unknown is null, never 0: a metric the source does not give (Display API accounts have no reach, saves, watch time)
//   stays null in tiles, series and posts, and a sum over nothing is null.
// - Views per day come from the differences between a video's consecutive snapshots (they hold lifetime totals). A
//   difference below 0 (TikTok corrected its count down) counts as 0 and the day is flagged. A video's first snapshot
//   counts from 0 only when the video was posted at or after its account's first pull; otherwise it is the starting
//   point. A video pulled by both the Business and the Display API is read from its Business snapshots only.
// - Demo and real rows never add up: for each kind (video snapshots, account days, paid days), demo rows are used only
//   while the brand has no real row of that kind, and `demo` says whether any demo row was used.
// - A post's score is its views at 48 h (the snapshot nearest the 48 h mark, not the latest) over the exponentially
//   weighted median of the 48 h views of the same account's earlier posts of the same format (weight halves every 20
//   posts back). Boosted posts (the post of a paid ad) are labelled 'boosted' and never enter a median.
import { db, all, one } from './db.js';
import { listConnections } from './connections.js';
import { getTarget } from './tiktok-store.js';
import { pulledDays } from './followers.js';

export const WINDOWS = { '7d': 7, '28d': 28, all: null };
export const DEFAULT_WINDOW = '7d';
export const HIT = 1.25;            // score >= HIT: hit
export const MISS = 0.8;            // score <= MISS: miss
export const MIN_EARLIER = 5;       // fewer earlier posts than this: no score
export const HALF_LIFE_POSTS = 20;  // a post 20 places back weighs half as much in the median
export const H48_MS = 48 * 3600e3;
export const NEAR_48H_MS = 24 * 3600e3;  // the 48 h snapshot must lie within this of the 48 h mark, or there is no 48 h value
export const STALE_MS = 36 * 3600e3;     // as lib/connections.js: no new Display snapshot for this long is stale
export const TARGET_METRIC = 'views';

const DAY_MS = 86400e3;

// ---------------------------------------------------------------- small helpers
// A number, or null for anything unknown (undefined, null, '', not a number).
export const num = v => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
// A moment in ms: ISO text, SQLite's 'YYYY-MM-DD HH:MM:SS' (UTC), a Date, or a unix time in seconds or ms. null if unknown.
export function ms(v) {
  if (v === undefined || v === null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v))) { const x = Number(v); return x < 1e12 ? x * 1000 : x; }
  const s = String(v);
  const t = Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s) ? `${s.replace(' ', 'T')}Z` : s);
  return Number.isNaN(t) ? null : t;
}
export const dayOf = t => new Date(t).toISOString().slice(0, 10);
export const addDays = (day, n) => dayOf(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
const inRange = (day, r) => Boolean(r) && day >= r.from && day <= r.to;
// The sum of the known values, or null when none is known.
const sum = values => values.reduce((a, v) => (v === null ? a : (a ?? 0) + v), null);
const ratio = (a, b, scale = 1) => (a === null || b === null || b === 0 ? null : (a / b) * scale);

// { value, previous, change }: change is (value - previous) / |previous|, null when either is unknown or previous is 0.
export const tile = (value, previous = null) => ({
  value, previous, change: value === null || previous === null || previous === 0 ? null : (value - previous) / Math.abs(previous),
});

// ---------------------------------------------------------------- the window
// { name, from, to, days, previous: { from, to } | null }. An unknown name is the default. `firstDay`: the first day with
// data, for 'all' (today when there is none).
export function windowOf(name, now, firstDay = null) {
  const key = Object.hasOwn(WINDOWS, name) ? name : DEFAULT_WINDOW;
  const to = dayOf(ms(now));
  const length = WINDOWS[key];
  if (length === null) {
    const from = firstDay && firstDay < to ? firstDay : to;
    return { name: key, from, to, days: daysBetween(from, to) + 1, previous: null };
  }
  const from = addDays(to, -(length - 1));
  return { name: key, from, to, days: length, previous: { from: addDays(from, -length), to: addDays(from, -1) } };
}

// ---------------------------------------------------------------- gains from snapshots
// Snapshots grouped by video, oldest first, each with its time in ms (t).
function byVideo(snapshots) {
  const map = new Map();
  for (const s of snapshots) {
    const t = ms(s.taken_at);
    if (t === null) continue;
    const id = String(s.video_id);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push({ ...s, t });
  }
  for (const list of map.values()) list.sort((a, b) => a.t - b.t);
  return map;
}

// What each pull added to `field`, as [{ video_id, day, value, corrected }]: value is the difference with the video's
// previous known value (0 when TikTok corrected down: corrected true). A snapshot with the field unknown is skipped.
// The first known value counts from 0 only for a video posted at or after its account's first pull (the earliest
// snapshot of any video of the same account_ref): an account connected later brings its back catalogue as a starting
// point, not as views gained on the day it connected.
export function gains(videos, snapshots, field) {
  const grouped = byVideo(snapshots);
  const accountOf = new Map(videos.map(v => [String(v.video_id), String(v.account_ref ?? '')]));
  const firstPull = new Map();
  for (const [id, list] of grouped) {
    const a = accountOf.get(id) ?? '';
    firstPull.set(a, Math.min(firstPull.get(a) ?? Infinity, list[0].t));
  }
  const posted = new Map(videos.map(v => [String(v.video_id), ms(v.created_at)]));
  const out = [];
  for (const [id, list] of grouped) {
    let last = null;
    for (const s of list) {
      const x = num(s[field]);
      if (x === null) continue;
      if (last === null) {
        const p = posted.get(id) ?? null;
        if (p !== null && p >= firstPull.get(accountOf.get(id) ?? '')) out.push({ video_id: id, day: dayOf(s.t), value: x, corrected: false });
      } else {
        const d = x - last;
        out.push({ video_id: id, day: dayOf(s.t), value: Math.max(0, d), corrected: d < 0 });
      }
      last = x;
    }
  }
  return out;
}

// The sum of gains in a range, or null when no gain falls in it.
const gainIn = (list, range) => (range ? sum(list.filter(g => inRange(g.day, range)).map(g => g.value)) : null);

// Per video, the sum of each field's gains in the range: Map video_id -> { field: number | null }.
function perVideo(G, fields, range) {
  const out = new Map();
  for (const f of fields) for (const g of G[f]) {
    if (!inRange(g.day, range)) continue;
    if (!out.has(g.video_id)) out.set(g.video_id, Object.fromEntries(fields.map(k => [k, null])));
    const row = out.get(g.video_id);
    row[f] = (row[f] ?? 0) + g.value;
  }
  return out;
}

// sum(numerator fields) / sum(views) * scale, over the videos that have every field in the range; null with none or 0 views.
function rateIn(G, fields, range, scale = 1) {
  if (!range) return null;
  let top = null, views = null;
  for (const r of perVideo(G, ['views', ...fields], range).values()) {
    if (r.views === null || fields.some(f => r[f] === null)) continue;
    top = (top ?? 0) + fields.reduce((a, f) => a + r[f], 0);
    views = (views ?? 0) + r.views;
  }
  return ratio(top, views, scale);
}

// ---------------------------------------------------------------- account days
// Net followers in a range, summed over the accounts that tell it: per account, gained - lost on the days that have both;
// an account with no such day uses its follower count at the end of the range minus the last count before it (or the
// first one in it). null when no account tells it.
export function netFollowersIn(accountDays, range) {
  if (!range) return null;
  const accounts = new Map();
  for (const d of accountDays) {
    const k = String(d.account_ref);
    if (!accounts.has(k)) accounts.set(k, []);
    accounts.get(k).push(d);
  }
  const byDay = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  const nets = [];
  for (const days of accounts.values()) {
    const inside = days.filter(d => inRange(d.day, range)).sort(byDay);
    const flows = inside.filter(d => num(d.followers_gained) !== null && num(d.followers_lost) !== null);
    if (flows.length) { nets.push(flows.reduce((a, d) => a + num(d.followers_gained) - num(d.followers_lost), 0)); continue; }
    const counted = inside.filter(d => num(d.followers) !== null);
    if (!counted.length) continue;
    const start = days.filter(d => d.day < range.from && num(d.followers) !== null).sort(byDay).at(-1) || counted[0];
    const end = counted.at(-1);
    if (start === end) continue;   // a single count tells no change
    nets.push(num(end.followers) - num(start.followers));
  }
  return sum(nets);
}

const accountSumIn = (accountDays, field, range) => (range ? sum(accountDays.filter(d => inRange(d.day, range)).map(d => num(d[field]))) : null);

// ---------------------------------------------------------------- organic tiles and daily series
// The six organic tiles of a window: views, reach, net_followers, profile_views, engagement_rate, saves_per_1000.
// G: { field: gains(...) } for views, reach, likes, comments, shares, saves.
export function organicTiles(G, accountDays, win) {
  const at = r => ({
    views: gainIn(G.views, r), reach: gainIn(G.reach, r), net_followers: netFollowersIn(accountDays, r),
    profile_views: accountSumIn(accountDays, 'profile_views', r),
    engagement_rate: rateIn(G, ['likes', 'comments', 'shares'], r), saves_per_1000: rateIn(G, ['saves'], r, 1000),
  });
  const now = at(win), before = at(win.previous);
  return Object.fromEntries(Object.keys(now).map(k => [k, tile(now[k], before[k])]));
}

// One entry per day of the window: { day, views, views_corrected, followers_gained, followers_lost }. A day with no gain
// (no pull) or no account day is null, not 0. views_corrected: TikTok counted a video down that day (counted as 0).
export function dailySeries(G, accountDays, win) {
  const out = [];
  for (let day = win.from; day <= win.to; day = addDays(day, 1)) {
    const g = G.views.filter(x => x.day === day);
    const a = accountDays.filter(d => d.day === day);
    out.push({
      day, views: sum(g.map(x => x.value)), views_corrected: g.some(x => x.corrected),
      followers_gained: sum(a.map(d => num(d.followers_gained))), followers_lost: sum(a.map(d => num(d.followers_lost))),
    });
  }
  return out;
}

// ---------------------------------------------------------------- posts and their score
// The 48 h value of a post: the views of the snapshot nearest created_at + 48 h (the earlier one on a tie), not the
// latest. { views, note }: views is null, with the note saying why, when the post is younger than 48 h ('too new'), has
// no post time, or no snapshot lies within NEAR_48H_MS of the mark.
export function views48(video, snaps, now) {
  const posted = ms(video.created_at);
  if (posted === null) return { views: null, note: 'no post time' };
  const mark = posted + H48_MS;
  if (ms(now) < mark) return { views: null, note: 'too new' };
  let best = null;
  for (const s of snaps) {
    const t = s.t ?? ms(s.taken_at);
    if (t === null || num(s.views) === null) continue;
    const d = Math.abs(t - mark);
    if (!best || d < best.d || (d === best.d && t < best.t)) best = { d, t, views: num(s.views) };
  }
  if (!best || best.d > NEAR_48H_MS) return { views: null, note: 'no snapshot near 48 h' };
  return { views: best.views, note: null };
}

// The weighted median: the smallest value whose cumulative weight reaches half the total (the mean of it and the next
// when it lands exactly on half, so equal weights give the usual median). items: [{ value, weight }].
export function weightedMedian(items) {
  const list = items.filter(i => i.weight > 0).sort((a, b) => a.value - b.value);
  if (!list.length) return null;
  const half = list.reduce((a, i) => a + i.weight, 0) / 2;
  let cum = 0;
  for (let i = 0; i < list.length; i++) {
    cum += list[i].weight;
    if (Math.abs(cum - half) <= 1e-9 * half && i + 1 < list.length) return (list[i].value + list[i + 1].value) / 2;
    if (cum >= half) return list[i].value;
  }
  return list.at(-1).value;
}

// The exponentially weighted median of earlier posts' 48 h views, given newest first: the k-th weighs 0.5^(k / 20).
export const ewMedian = valuesNewestFirst => weightedMedian(valuesNewestFirst.map((value, k) => ({ value, weight: 0.5 ** (k / HALF_LIFE_POSTS) })));

export const labelOf = score => (score === null ? null : score >= HIT ? 'hit' : score <= MISS ? 'miss' : 'normal');

// Every video's score: Map video_id -> { views_48h, baseline, score, label, note }. label is 'hit' | 'miss' | 'normal',
// 'boosted' (never scored), or null with a note: 'no post time', 'too new', 'no snapshot near 48 h', 'too few earlier
// posts', 'earlier posts have 0 views'. The baseline is per account and format, over earlier posts that are not boosted
// and have a 48 h value.
export function scores(videos, snapshots, now) {
  const grouped = byVideo(snapshots);
  const base = videos.map(v => ({ v, posted: ms(v.created_at), boosted: Boolean(num(v.boosted)),
    ...views48(v, grouped.get(String(v.video_id)) || [], now) }));
  const out = new Map();
  for (const p of base) {
    const id = String(p.v.video_id);
    if (p.boosted) { out.set(id, { views_48h: p.views, baseline: null, score: null, label: 'boosted', note: 'boosted: paid views' }); continue; }
    if (p.views === null) { out.set(id, { views_48h: null, baseline: null, score: null, label: null, note: p.note }); continue; }
    const earlier = base.filter(e => e !== p && !e.boosted && e.views !== null && e.posted < p.posted
      && String(e.v.account_ref ?? '') === String(p.v.account_ref ?? '') && (e.v.format || 'video') === (p.v.format || 'video'))
      .sort((a, b) => b.posted - a.posted);
    if (earlier.length < MIN_EARLIER) { out.set(id, { views_48h: p.views, baseline: null, score: null, label: null, note: 'too few earlier posts' }); continue; }
    const baseline = ewMedian(earlier.map(e => e.views));
    const score = baseline > 0 ? p.views / baseline : null;
    out.set(id, { views_48h: p.views, baseline, score, label: labelOf(score), note: score === null ? 'earlier posts have 0 views' : null });
  }
  return out;
}

// The post table: the videos posted in the window ('all': every video), each with its latest (lifetime) numbers and its
// score, sorted by share rate (unknown last), then views. vettoOnly: only Vetto's pieces (a production_id).
export function postTable(videos, snapshots, win, now, { vettoOnly = false } = {}) {
  const grouped = byVideo(snapshots);
  const scored = scores(videos, snapshots, now);
  const rows = [];
  for (const v of videos) {
    const id = String(v.video_id);
    const posted = ms(v.created_at);
    if (win.name !== 'all' && (posted === null || !inRange(dayOf(posted), win))) continue;
    const production = num(v.production_id);
    if (vettoOnly && production === null) continue;
    const s = grouped.get(id)?.at(-1) || {};
    const views = num(s.views), likes = num(s.likes), comments = num(s.comments), shares = num(s.shares), saves = num(s.saves);
    rows.push({
      video_id: id, account_ref: v.account_ref ?? null, created_at: posted === null ? null : new Date(posted).toISOString(),
      format: v.format || 'video', caption: v.caption ?? null, share_url: v.share_url ?? null, duration_s: num(v.duration_s),
      production_id: production, vetto: production !== null, boosted: Boolean(num(v.boosted)),
      updated_at: s.t ? new Date(s.t).toISOString() : null, source: s.source ?? null,
      views, reach: num(s.reach), likes, comments, shares, saves,
      share_rate: ratio(shares, views),
      engagement_rate: likes === null || comments === null || shares === null ? null : ratio(likes + comments + shares, views),
      saves_per_1000: ratio(saves, views, 1000),
      avg_watch_s: num(s.avg_watch_s), completion_rate: num(s.completion_rate), for_you_share: num(s.for_you_share),
      ...scored.get(id),
    });
  }
  const key = r => (r.share_rate === null ? -Infinity : r.share_rate);
  return rows.sort((a, b) => key(b) - key(a) || (b.views ?? -1) - (a.views ?? -1));
}

// ---------------------------------------------------------------- paid
// The paid numbers of a range from paid_ad_days rows (this brand's TikTok rows). The columns Task 3 adds (video_views,
// video_watched_2s, video_watched_6s) are read when present; missing is null. Money is null when the rows mix currencies.
function paidIn(rows, range) {
  const empty = { currency: null, spend: null, impressions: null, cpm: null, cost_per_1000_views: null, hook_rate: null, rate_6s: null };
  if (!range) return empty;
  const r = rows.filter(x => inRange(String(x.day), range));
  if (!r.length) return empty;
  const currencies = [...new Set(r.map(x => x.currency).filter(Boolean))];
  const mixed = currencies.length > 1;
  const spend = mixed ? null : sum(r.map(x => num(x.spend)));
  const impressions = sum(r.map(x => num(x.impressions)));
  const known = f => r.filter(x => num(x[f]) !== null);
  const withViews = known('video_views');
  const rateOf = f => { const k = known(f); return ratio(sum(k.map(x => num(x[f]))), sum(k.map(x => num(x.impressions)))); };
  return {
    currency: mixed ? 'mixed' : currencies[0] ?? null,
    spend, impressions, cpm: ratio(spend, impressions, 1000),
    cost_per_1000_views: mixed ? null : ratio(sum(withViews.map(x => num(x.spend))), sum(withViews.map(x => num(x.video_views))), 1000),
    hook_rate: rateOf('video_watched_2s'), rate_6s: rateOf('video_watched_6s'),
  };
}

// The paid tiles: { currency, previous_currency, spend, impressions, cpm, cost_per_1000_views, hook_rate, rate_6s }, each
// but the currencies a tile. currency: the window's one currency, 'mixed', or null. When the two periods' currencies
// differ, the money tiles (spend, cpm, cost_per_1000_views) have no change: they are not comparable.
const MONEY = ['spend', 'cpm', 'cost_per_1000_views'];
export function paidTiles(rows, win) {
  const { currency, ...now } = paidIn(rows, win);
  const { currency: previousCurrency, ...before } = paidIn(rows, win.previous);
  const differ = Boolean(currency && previousCurrency && currency !== previousCurrency);
  return { currency, previous_currency: previousCurrency,
    ...Object.fromEntries(Object.keys(now).map(k => {
      const t = tile(now[k], before[k]);
      return [k, differ && MONEY.includes(k) ? { ...t, change: null } : t];
    })) };
}

// ---------------------------------------------------------------- target
// The day of a moment in a time zone (an IANA name such as 'Europe/Amsterdam'); UTC with none or an unknown one.
export function localDay(now, timeZone = null) {
  if (timeZone) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms(now))); }
    catch { /* an unknown zone: UTC */ }
  }
  return dayOf(ms(now));
}

// This month's views target and pace: { metric, month, target, so_far, remaining, days_left, per_day_needed, reached }.
// The month and today are the brand's (timeZone, from brands.timezone; UTC without one); the views are summed over UTC
// days from the 1st to today. days_left counts today (1 on the last day of the month). so_far is null with no views
// data this month, and then remaining and per_day_needed are null too. null with no target.
export function targetPace(target, viewGains, now, timeZone = null) {
  if (num(target) === null) return null;
  const today = localDay(now, timeZone);
  const month = today.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const last = dayOf(Date.UTC(y, m, 0));
  const soFar = gainIn(viewGains, { from: `${month}-01`, to: today });
  const daysLeft = daysBetween(today, last) + 1;
  const remaining = soFar === null ? null : Math.max(0, num(target) - soFar);
  return { metric: TARGET_METRIC, month, target: num(target), so_far: soFar, remaining, days_left: daysLeft,
    per_day_needed: remaining === null ? null : remaining / daysLeft, reached: soFar !== null && soFar >= num(target) };
}

// ---------------------------------------------------------------- sources
// Each source with its health and last update: [{ kind, health, last_update, last_sync_at, error, demo, accounts? }].
// The brand's TikTok for Business connections come with lib/connections.js's health; the Display API accounts are one
// source, 'tiktok_display': 'failing' while an account's last pull failed (displayErrors, from tiktok_accounts.pull_error
// and pull_error_at: the newest reason and its time), else from the newest Display snapshot ('never', 'stale' after 36 h,
// else 'ok'). displayDemo: the Display accounts are demo accounts (tiktok_accounts.mode 'demo'), whose snapshots have
// source 'demo'.
export function sourceList(connections, { displayAccounts = 0, displayDemo = false, displayErrors = [], snapshots = [], now }) {
  const out = connections.map(c => ({ kind: c.kind, health: c.health, last_update: c.last_ok_at ?? null, last_sync_at: c.last_sync_at ?? null,
    error: c.last_error ?? null, demo: Boolean(c.config?.demo) }));
  const kinds = displayDemo ? ['display', 'demo'] : ['display'];
  const display = snapshots.filter(s => kinds.includes(s.source)).map(s => ms(s.taken_at)).filter(t => t !== null);
  if (displayAccounts || snapshots.some(s => s.source === 'display')) {
    const last = display.length ? Math.max(...display) : null;
    const failed = displayErrors.filter(e => e?.error).sort((a, b) => (ms(b.at) ?? 0) - (ms(a.at) ?? 0))[0] || null;
    out.push({ kind: 'tiktok_display', accounts: displayAccounts,
      health: failed ? 'failing' : last === null ? 'never' : ms(now) - last > STALE_MS ? 'stale' : 'ok',
      last_update: last === null ? null : new Date(last).toISOString(), last_sync_at: failed && ms(failed.at) !== null ? new Date(ms(failed.at)).toISOString() : null,
      error: failed ? String(failed.error) : null, demo: Boolean(displayDemo) });
  }
  return out;
}

// ---------------------------------------------------------------- demo or real
// One kind of rows: the real ones (source other than 'demo') when there are any, else all of them (demo). { rows, demo }:
// demo is true when demo rows are what is used.
export function realOrDemo(rows) {
  const real = rows.filter(r => r.source !== 'demo');
  return real.length ? { rows: real, demo: false } : { rows, demo: rows.length > 0 };
}

// The snapshots to read: the dashboard's own, real or demo (realOrDemo), and for a video that has Business snapshots,
// those only (the Display API counts the same video a little differently; mixing the two in one chain would count drops
// and re-gains). The 6-hour pull's readings of a linked piece ('tiktok') come in only for a video the dashboard's own
// rows do not cover, and never next to demo rows: the clash rule of lib/db.js (one pull per video, never two).
// Videos left with no snapshot because their demo snapshots were set aside are dropped too. { videos, snapshots, demo }.
export function pickSnapshots(videos, snapshots) {
  const { rows, demo } = realOrDemo(snapshots.filter(s => s.source !== 'tiktok'));
  const business = new Set(rows.filter(s => s.source === 'business').map(s => String(s.video_id)));
  const own = rows.filter(s => s.source === 'business' || !business.has(String(s.video_id)));
  const ownIds = new Set(own.map(s => String(s.video_id)));
  const keep = new Set(own);
  if (!demo) for (const s of snapshots) if (s.source === 'tiktok' && !ownIds.has(String(s.video_id))) keep.add(s);
  const kept = snapshots.filter(s => keep.has(s));
  const keptIds = new Set(kept.map(s => String(s.video_id)));
  const setAside = new Set(snapshots.filter(s => s.source === 'demo' && !keptIds.has(String(s.video_id))).map(s => String(s.video_id)));
  return { videos: videos.filter(v => !setAside.has(String(v.video_id))), snapshots: kept, demo };
}

// ---------------------------------------------------------------- everything
// The whole page from rows: { window, demo, organic, daily, posts, paid, target, sources }.
// input: { videos, snapshots, accountDays, paidRows, target, timeZone, connections, displayAccounts, displayDemo,
// displayErrors, window, now, vettoOnly }. demo: some demo rows were used (each kind of rows is real or demo, never both: realOrDemo).
export function build({ videos: allVideos = [], snapshots: allSnapshots = [], accountDays: allDays = [], paidRows: allPaid = [],
  target = null, timeZone = null, connections = [], displayAccounts = 0, displayDemo = false, displayErrors = [], window = DEFAULT_WINDOW,
  now = Date.now(), vettoOnly = false } = {}) {
  const { videos, snapshots, demo: demoSnapshots } = pickSnapshots(allVideos, allSnapshots);
  const { rows: accountDays, demo: demoDays } = realOrDemo(allDays);
  const { rows: paidRows, demo: demoPaid } = realOrDemo(allPaid);
  const days = [...snapshots.map(s => ms(s.taken_at)).filter(t => t !== null).map(dayOf),
    ...accountDays.map(d => String(d.day)), ...paidRows.map(r => String(r.day))].sort();
  const win = windowOf(window, now, days[0] ?? null);
  const G = Object.fromEntries(['views', 'reach', 'likes', 'comments', 'shares', 'saves'].map(f => [f, gains(videos, snapshots, f)]));
  const demo = demoSnapshots || demoDays || demoPaid;
  return {
    window: win, demo,
    organic: organicTiles(G, accountDays, win),
    daily: dailySeries(G, accountDays, win),
    posts: postTable(videos, snapshots, win, now, { vettoOnly }),
    paid: paidTiles(paidRows, win),
    target: targetPace(target, G.views, now, timeZone),
    sources: sourceList(connections, { displayAccounts, displayDemo, displayErrors, snapshots: allSnapshots, now }),
  };
}

// ---------------------------------------------------------------- reading the rows
// The snapshots build() needs when its numbers start on day `from` (a 'YYYY-MM-DD'), instead of every snapshot of the
// brand (a Display pull adds one per video every 6 hours, forever). The result equals the full read for everything from
// `from` on. Per video, every query on the (brand_id, video_id, taken_at) index:
// - every snapshot taken on or after `from`;
// - per source: its first snapshot (the first pull of the account, the demo-or-real choice and the Business-or-Display
//   choice of pickSnapshots), its latest (the post table's lifetime numbers, the Display source's last update), and its
//   latest before `from`, plus, for a field unknown there but known after `from`, the latest before `from` that knows it
//   (the starting point of each field's gains);
// - the snapshots within a day around the 48 h mark (views48 then picks the nearest within NEAR_48H_MS).
// Days before `from` may then hold wrong gains; nothing reads them. Sorted as the full read: video, time, id.
// A video's readings are rows of metric_snapshots (phase 6, M1): the dashboard's pull ('business', 'display', 'demo') and
// the 6-hour pull of a linked piece ('tiktok'), each with video_id. They are read in the columns and the ISO time the
// dashboard's own table had, so the page and its answers keep their shape.
const SOURCES = ['business', 'display', 'demo', 'tiktok'];
const FIELDS = ['views', 'reach', 'likes', 'comments', 'shares', 'saves'];
const COLUMNS = `id, brand_id, video_id, strftime('%Y-%m-%dT%H:%M:%fZ', taken_at) AS taken_at, source, views, likes, comments, shares, saves, reach,
  avg_watch_s, completion_rate, for_you_share`;
const PULLED = `source IN (${SOURCES.map(s => `'${s}'`).join(', ')})`;
const SNAP = `SELECT ${COLUMNS} FROM metric_snapshots WHERE brand_id = ? AND video_id = ? AND ${PULLED}`;
function snapshotsFrom(b, from, videos, now) {
  const q = {
    start: db.prepare('SELECT MIN(video_id) AS id FROM metric_snapshots WHERE brand_id = ? AND video_id IS NOT NULL'),
    next: db.prepare('SELECT MIN(video_id) AS id FROM metric_snapshots WHERE brand_id = ? AND video_id > ?'),
    after: db.prepare(`${SNAP} AND metric_snapshots.taken_at >= ?`),
    first: db.prepare(`${SNAP} AND source = ? ORDER BY metric_snapshots.taken_at, id LIMIT 1`),
    last: db.prepare(`${SNAP} AND source = ? ORDER BY metric_snapshots.taken_at DESC, id DESC LIMIT 1`),
    before: db.prepare(`${SNAP} AND source = ? AND metric_snapshots.taken_at < ? ORDER BY metric_snapshots.taken_at DESC, id DESC LIMIT 1`),
    known: Object.fromEntries(FIELDS.map(f => [f, db.prepare(`${SNAP} AND source = ? AND metric_snapshots.taken_at < ? AND ${f} IS NOT NULL ORDER BY metric_snapshots.taken_at DESC, id DESC LIMIT 1`)])),
    near: db.prepare(`${SNAP} AND metric_snapshots.taken_at >= ? AND metric_snapshots.taken_at < ?`),
  };
  const posted = new Map(videos.map(v => [String(v.video_id), ms(v.created_at)]));
  const rows = new Map();
  const add = r => { if (r) rows.set(r.id, r); };
  // Every video id with a snapshot, one index seek each (a video may have snapshots and no tiktok_videos row).
  for (let id = q.start.get(b)?.id; id !== null && id !== undefined; id = q.next.get(b, id)?.id) {
    const after = q.after.all(b, id, from);
    after.forEach(add);
    for (const src of SOURCES) {
      const first = q.first.get(b, id, src);
      if (!first) continue;
      add(first); add(q.last.get(b, id, src));
      const before = q.before.get(b, id, src, from);
      add(before);
      for (const f of FIELDS) {
        if (before && num(before[f]) !== null) continue;
        if (after.some(r => r.source === src && num(r[f]) !== null)) add(q.known[f].get(b, id, src, from));
      }
    }
    const p = posted.get(String(id)) ?? null;
    if (p !== null && now >= p + H48_MS) {
      for (const r of q.near.all(b, id, addDays(dayOf(p + H48_MS - NEAR_48H_MS), -1), addDays(dayOf(p + H48_MS + NEAR_48H_MS), 2))) add(r);
    }
  }
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  return [...rows.values()].sort((x, y) => cmp(String(x.video_id), String(y.video_id)) || cmp(x.taken_at, y.taken_at) || x.id - y.id);
}

// The brand's videos and the snapshots a window needs: every snapshot for 'all', else those from the day before the
// window's previous period, or before this month (the target's), whichever is earlier.
function videosAndSnapshots(b, win, now, timeZone, { target = true } = {}) {
  const videos = all('SELECT * FROM tiktok_videos WHERE brand_id = ?', b);
  if (!win.previous) return { videos, snapshots: all(`SELECT ${COLUMNS} FROM metric_snapshots WHERE brand_id = ? AND video_id IS NOT NULL AND ${PULLED} ORDER BY video_id, metric_snapshots.taken_at, id`, b) };
  const month = `${localDay(now, timeZone).slice(0, 7)}-01`;
  const from = addDays(target && month < win.previous.from ? month : win.previous.from, -1);
  return { videos, snapshots: snapshotsFrom(b, from, videos, now) };
}

// Reads the brand's rows and builds the page. Every query names brand_id. paid_ad_days is read with SELECT *, so the
// columns Task 3 adds are used when they exist and read as null when they do not.
export function load(brandId, window = DEFAULT_WINDOW, now = Date.now(), { vettoOnly = false } = {}) {
  const b = Number(brandId);
  const at = ms(now);
  const timeZone = one('SELECT timezone FROM brands WHERE id = ?', b)?.timezone || null;
  const display = all('SELECT mode, pull_error, pull_error_at FROM tiktok_accounts WHERE brand_id = ? AND disconnected_at IS NULL', b);
  return build({
    ...videosAndSnapshots(b, windowOf(window, at), at, timeZone),
    accountDays: pulledDays(b),   // the pulled days, through the one followers reader (lib/followers.js, M4)
    paidRows: all(`SELECT * FROM paid_ad_days WHERE brand_id = ? AND platform = 'tiktok'`, b),
    target: getTarget(b, TARGET_METRIC, localDay(at, timeZone).slice(0, 7)), timeZone,
    connections: listConnections(b, at),
    displayAccounts: display.length, displayDemo: display.length > 0 && display.every(r => r.mode === 'demo'),
    displayErrors: display.filter(r => r.pull_error).map(r => ({ error: r.pull_error, at: r.pull_error_at })),
    window, now: at, vettoOnly,
  });
}

// TikTok views gained from `from` to `to` (YYYY-MM-DD, both included), counted as the dashboard counts them: the brand's
// goal when it counts views (lib/goal-metrics.js). null when no view is known in the range.
export function viewsIn(brandId, from, to, now = Date.now()) {
  const read = videosAndSnapshots(Number(brandId), { from, to, previous: null }, ms(now), null, { target: false });
  const { videos, snapshots } = pickSnapshots(read.videos, read.snapshots);
  return gainIn(gains(videos, snapshots, 'views'), { from, to });
}

// The Hub's TikTok card (public/r16/spaces/hub.js, via lib/r16-data.js): this week's views against the week before and
// the post with the most views posted this week. { views: { value, previous, change }, top: { caption, views, label,
// share_url } | null, demo, href }. Views unknown stay null, never 0. The same numbers as load('7d'), with only what
// the card shows: the two weeks' snapshots, the view gains and the post table.
export function hubCard(brandId, now = Date.now()) {
  const b = Number(brandId);
  const at = ms(now);
  const win = windowOf('7d', at);
  const read = videosAndSnapshots(b, win, at, null, { target: false });
  const { videos, snapshots, demo: demoSnapshots } = pickSnapshots(read.videos, read.snapshots);
  const views = gains(videos, snapshots, 'views');
  const demo = demoSnapshots || realOrDemo(all('SELECT source FROM tiktok_account_days WHERE brand_id = ?', b)).demo
    || realOrDemo(all(`SELECT source FROM paid_ad_days WHERE brand_id = ? AND platform = 'tiktok'`, b)).demo;
  const top = postTable(videos, snapshots, win, at).filter(p => p.views !== null).sort((x, y) => y.views - x.views)[0] || null;
  return { views: tile(gainIn(views, win), gainIn(views, win.previous)), demo, href: '/tiktok',
    top: top && { caption: top.caption, views: top.views, label: top.label, share_url: top.share_url } };
}
