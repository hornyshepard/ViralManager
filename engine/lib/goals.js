// A brand's goals (phase 3, PR A, 7 Dec 2026): several at once (a two-week format test and a 90-day campaign), each
// with the number it counts, where it starts (the baseline; unknown is allowed and said), the target and the last day.
// One is the main goal, picked by the client. Any measurable result can be the number: downloads, orders, reviews,
// sign-ups, leads, revenue per ad dollar (ROAS) only when revenue from ads is the point.
//
// This table is the one record. The kit's goal.target (lib/brand-kit.js), which the pages read (lib/downloads.js goalOf:
// Now, Signal, Downloads, campaigns), is a mirror of the main goal, written here: mirror(). Where a goal comes from:
//   stage   the Goals stage of the test file, when the team approves it (lib/stages.js decide)
//   signal  the target the team types on Signal (lib/downloads.js saveGoal)
//   kit     a target that was in the kit before this table (moved once, at start)
//   intake  the onboarding (phase 3, PR E)
//
// Progress is read, never typed here: the metrics of lib/goal-metrics.js, and "roas" from the ad arms of the brand's
// experiments (paid spend and the revenue on those arms only; organic outcomes never inflate it).
import { db, one, all, run, today } from './db.js';
import { B } from './brand-context.js';
import { getBrandContext, saveKitGroup } from './brand-kit-store.js';
import { todayIn } from './market.js';
import { METRICS, progressOf } from './goal-metrics.js';
import * as ex from './experiments.js';

db.exec(`CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id),
  name TEXT NOT NULL, metric TEXT NOT NULL, label TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '',
  baseline REAL, baseline_note TEXT NOT NULL DEFAULT '', target REAL NOT NULL,
  from_day TEXT NOT NULL, until_day TEXT NOT NULL,
  main INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'approved',
  source TEXT NOT NULL, stage_version INTEGER, made_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE INDEX IF NOT EXISTS goals_brand ON goals (brand_id, status)');

// What a goal can count: every metric Vetto reads by itself, plus ROAS. Anything else is "custom", named in the
// person's words (orders a week, Google reviews, leads).
export const KINDS = { ...METRICS, roas: { label: 'Revenue per ad dollar (ROAS)', unit: '× ad spend', from: 'read from the ad arms of the experiments' } };
const ALIASES = { roas: 'roas', 'return on ad spend': 'roas', 'revenue per ad dollar': 'roas', downloads: 'downloads', installs: 'downloads',
  'app downloads': 'downloads', signups: 'signups', 'sign-ups': 'signups', 'sign ups': 'signups', 'store visits': 'store_visits',
  vouchers: 'vouchers', followers: 'followers', 'new followers': 'followers', 'link taps': 'link_taps', taps: 'link_taps', views: 'views' };
// A metric in words (the Goals stage writes "orders per week", "ROAS", "Downloads") → a kind key, or custom.
export function kindOf(words) {
  const w = String(words || '').trim().toLowerCase();
  if (KINDS[w]) return w;
  return ALIASES[w] || ALIASES[w.replace(/[()]/g, '').trim()] || (/\broas\b/.test(w) ? 'roas' : 'custom');
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (s, n) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const out = g => (!g ? null : { id: g.id, name: g.name, metric: g.metric, label: g.label, unit: g.unit,
  baseline: g.baseline, baseline_note: g.baseline_note || (g.baseline === null ? 'unknown' : ''), target: g.target,
  from: g.from_day, until: g.until_day, main: Boolean(g.main), status: g.status, source: g.source, stage_version: g.stage_version });

const brandDay = (brandId, now = new Date()) => {
  const tz = getBrandContext(brandId).market?.timezone;
  return tz ? todayIn(tz, now) : today(now);
};

// A goal, checked: every sentence names the field, as the API answers it.
function clean(g, brandId) {
  const name = text(g.name ?? g.what, 120);
  if (name.length < 2) throw new Error('name: the goal in a few words, such as "More orders on weekdays".');
  const metric = g.metric && KINDS[g.metric] ? g.metric : kindOf(g.metric);
  const label = text(g.label || (metric === 'custom' ? g.metric : KINDS[metric].label), 60);
  if (metric === 'custom' && label.length < 2) throw new Error('metric: what the number counts, such as "orders a week".');
  const target = num(g.target);
  if (target === null || target <= 0) throw new Error('target: the number to reach, above 0.');
  const baseline = num(g.baseline);
  const note = text(g.baseline_note ?? (baseline === null && g.baseline !== undefined ? g.baseline : ''), 200);
  if (baseline !== null && baseline < 0) throw new Error('baseline: where the number starts, 0 or more, or "unknown".');
  const until = String(g.until ?? g.by ?? '').trim();
  if (!DAY.test(until)) throw new Error('by: the last day, YYYY-MM-DD.');
  const from = DAY.test(String(g.from || '')) ? String(g.from) : brandDay(brandId);
  if (from > until) throw new Error('by: the last day comes before the first day.');
  return { name, metric, label, unit: text(g.unit ?? (metric === 'custom' ? label.toLowerCase() : KINDS[metric].unit), 40),
    baseline, baseline_note: note, target, from_day: from, until_day: until };
}

export const list = ({ brandId = B(), ended = false } = {}) =>
  all(`SELECT * FROM goals WHERE brand_id = ? ${ended ? '' : "AND status != 'ended'"} ORDER BY main DESC, id`, brandId).map(out);
export const get = (id, brandId = B()) => out(one('SELECT * FROM goals WHERE id = ? AND brand_id = ?', Number(id), brandId));
export const main = (brandId = B()) => out(one("SELECT * FROM goals WHERE brand_id = ? AND main = 1 AND status = 'approved' ORDER BY id DESC LIMIT 1", brandId));

// A new goal. main: true makes it the main one (the others stay, no longer main).
export function add(g, { brandId = B(), source = 'chat', status = 'approved', stageVersion = null, userId = null, isMain = false } = {}) {
  const c = clean(g, brandId);
  if (isMain) run('UPDATE goals SET main = 0, updated_at = CURRENT_TIMESTAMP WHERE brand_id = ? AND main = 1', brandId);
  const id = run(`INSERT INTO goals (brand_id, name, metric, label, unit, baseline, baseline_note, target, from_day, until_day, main, status, source, stage_version, made_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, brandId, c.name, c.metric, c.label, c.unit, c.baseline, c.baseline_note, c.target,
    c.from_day, c.until_day, isMain ? 1 : 0, status, source, stageVersion, userId).lastInsertRowid;
  if (isMain) mirror(brandId);
  return get(id, brandId);
}
export function setMain(id, brandId = B()) {
  const g = get(id, brandId);
  if (!g || g.status === 'ended') throw Object.assign(new Error('No such goal running.'), { status: 404 });
  run('UPDATE goals SET main = CASE WHEN id = ? THEN 1 ELSE 0 END, updated_at = CURRENT_TIMESTAMP WHERE brand_id = ?', g.id, brandId);
  mirror(brandId);
  return get(g.id, brandId);
}
export function end(id, brandId = B()) {
  const g = get(id, brandId);
  if (!g) return null;
  run("UPDATE goals SET status = 'ended', main = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?", g.id, brandId);
  if (g.main) mirror(brandId);
  return get(g.id, brandId);
}

// The kit's goal.target follows the main goal, for the pages that read it. A main goal the pages cannot count (ROAS)
// clears it: those pages say "no goal" and the scoreboard shows the goal instead.
export function mirror(brandId = B()) {
  const ctx = getBrandContext(brandId), m = main(brandId);
  const target = m && METRICS[m.metric]
    ? { metric: m.metric, label: m.label, room: m.metric === 'custom' ? m.label : `${ctx.core?.name || ''} ${m.unit}`.trim(), unit: m.unit,
      value: Math.max(1, Math.round(m.target)), from: m.from, until: m.until }
    : {};
  saveKitGroup(brandId, 'goal', { ...ctx.goal, target });
}

// Signal's own target (lib/downloads.js saveGoal wrote the kit): the main goal follows it, so the two never disagree.
export function fromKit(brandId = B(), userId = null) {
  const t = getBrandContext(brandId).goal?.target || {};
  const m = main(brandId);
  // a main goal typed on Signal before ends; one the team approved in the Goals stage stays, no longer main
  const step = () => m && run(`UPDATE goals SET ${['signal', 'kit'].includes(m.source) ? "status = 'ended', " : ''}main = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, m.id, brandId);
  if (!t.metric || !t.value || !t.from || !t.until) { if (m && METRICS[m.metric]) step(); return null; }
  if (m && m.metric === t.metric && m.target === t.value && m.from === t.from && m.until === t.until) return m;
  step();
  const id = run(`INSERT INTO goals (brand_id, name, metric, label, unit, baseline, baseline_note, target, from_day, until_day, main, status, source, made_by)
    VALUES (?, ?, ?, ?, ?, NULL, 'unknown', ?, ?, ?, 1, 'approved', 'signal', ?)`, brandId, text(t.room || t.label, 120) || 'The month\'s target',
    t.metric, text(t.label || KINDS[t.metric]?.label, 60) || 'Goal', text(t.unit, 40), t.value, t.from, t.until, userId).lastInsertRowid;
  return get(id, brandId);
}

// The Goals stage, approved: its primary goal becomes the main goal and each secondary goal with a target and a day
// becomes a goal too. The goals of an earlier approved version of the stage end.
export function fromStage(body, { brandId = B(), version = null, userId = null } = {}) {
  run("UPDATE goals SET status = 'ended', main = 0, updated_at = CURRENT_TIMESTAMP WHERE brand_id = ? AND source = 'stage' AND status != 'ended'", brandId);
  const made = [];
  const p = body?.primary || {};
  try { made.push(add({ ...p, name: p.what }, { brandId, source: 'stage', stageVersion: version, userId, isMain: true })); }
  catch (e) { return { made, skipped: [`primary: ${e.message}`] }; }
  const skipped = [];
  for (const s of Array.isArray(body?.secondary) ? body.secondary : []) {
    if (num(s?.target) === null || !s?.by) { skipped.push(`${text(s?.what, 60) || 'a secondary goal'}: no target or day, kept as words only`); continue; }
    try { made.push(add({ ...s, name: s.what }, { brandId, source: 'stage', stageVersion: version, userId })); }
    catch (e) { skipped.push(`${text(s?.what, 60)}: ${e.message}`); }
  }
  return { made, skipped };
}

// Where a goal stands today: { value, baseline, target, share, days_left }. value null is "not known yet", never 0.
export function progress(g, { brandId = B(), now = new Date() } = {}) {
  if (!g) return null;
  const t = brandDay(brandId, now), to = [g.until, t].sort()[0];
  let value = null;
  if (g.metric === 'roas') value = roas(g.from, to);
  else if (g.main || g.metric !== 'custom') value = progressOf({ metric: g.metric, from: g.from, until: g.until }, { brandId, today: t, now });
  const from = g.baseline ?? 0;
  const share = value === null || g.target === from ? null : Math.max(0, Math.min(1, (value - from) / (g.target - from)));
  const days_left = Math.max(0, Math.round((Date.parse(`${g.until}T12:00:00Z`) - Date.parse(`${t}T12:00:00Z`)) / 864e5));
  return { value: value === null ? null : Math.round(value * 100) / 100, baseline: g.baseline, target: g.target, share, days_left, today: t };
}
// Paid revenue ÷ paid spend over the ad arms of every experiment of the brand, from–to inclusive. null with no spend.
function roas(from, to) {
  let spend = 0, revenue = 0;
  for (const e of ex.list()) for (const a of ex.arms(e.id)) {
    if (a.kind !== 'ad') continue;
    for (const d of ex.armDays(a, e, { from, until: to })) { spend += d.spend || 0; revenue += d.revenue || 0; }
  }
  return spend ? revenue / spend : null;
}
export const withProgress = (opts = {}) => list(opts).map(g => ({ ...g, progress: progress(g, opts) }));

// One line for prompts: what the brand is after, in its own words.
export function sentence(brandId = B()) {
  const m = main(brandId);
  if (!m) return 'No goal is set yet: the Goals stage sets it.';
  const base = m.baseline === null ? 'starting point unknown' : `from ${m.baseline}`;
  return `Main goal: ${m.name} (${m.label}: ${base} to ${m.target} by ${m.until}).`;
}

// Once, at start: a target already in a brand's kit becomes its main goal, and an approved Goals stage that is not yet
// a goal becomes goals (main only when the kit had none). Nothing is lost, and running this again changes nothing.
export function moveOld() {
  const brands = all('SELECT id FROM brands /* every brand */');
  for (const { id } of brands) {
    if (one('SELECT COUNT(*) AS n FROM goals WHERE brand_id = ?', id).n) continue;
    const t = getBrandContext(id).goal?.target || {};
    const hasKit = Boolean(t.metric && t.value && t.from && t.until);
    if (hasKit) fromKit(id);
    const st = one("SELECT version, body FROM brand_stages WHERE brand_id = ? AND stage = 'goals' AND status = 'approved' ORDER BY version DESC LIMIT 1", id);
    if (!st) continue;
    let body = {};
    try { body = JSON.parse(st.body); } catch { continue; }
    const p = body.primary || {};
    try { add({ ...p, name: p.what, by: p.by || t.until }, { brandId: id, source: 'stage', stageVersion: st.version, isMain: !hasKit }); }
    catch { /* an old version without a target or day stays in the stage, as words */ }
  }
}
try { moveOld(); } catch { /* a fresh database: the tables it reads are made later, and there is nothing to move */ }
