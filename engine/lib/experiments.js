// Experiments (Signal → Experiments, 25 Nov 2026): the three tests of Floris's plan (shop, affiliate, app) measured on
// revenue per ad dollar (ROAS) on the ad arms, with the A/B rule written before the ads start (pitch-mini-tests/two-weeks.html).
// The brand's own goal is lib/goals.js; ROAS is the experiment's number, and the brand's only when the goal says so.
//   experiment  one test of a brand: what counts as revenue (an outcome: a "Buy" with an email, a sale, a "Start Plus" tap)
//               and what one outcome is worth (value_each, in the brand's money; a typed revenue wins over it)
//   arm         one variant of a round (A, B…), with its own tracked link (lib/links.js), so Vetto counts its clicks itself;
//               kind 'ad' (paid, in the A/B) or 'organic' (posts, no spend: their outcomes count as revenue, not in the A/B)
//   day         what one arm did on one day: spend and impressions from the ads, outcomes and revenue from the shop, the
//               partner or the app. Typed on the page or written by Claude through the API (routes/api.js).
// Clicks are Vetto's own: the taps on the arm's /go/ link that day (bots not counted). A typed number replaces them for
// that day, for an arm whose link is not the one in the ad.
// Unknown is null, never 0. Nothing here spends: Vetto counts, a person (or Claude after a yes) runs the ads.
import { db, one, all, run, today, addDays, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as links from './links.js';
import { brandCtx, saveKitGroup } from './brand-kit-store.js';

db.exec(`CREATE TABLE IF NOT EXISTS experiments (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), name TEXT NOT NULL, question TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL DEFAULT 'Purchase intent', value_each REAL, status TEXT NOT NULL DEFAULT 'running',
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec(`CREATE TABLE IF NOT EXISTS experiment_arms (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), experiment_id INTEGER NOT NULL REFERENCES experiments(id),
  round INTEGER NOT NULL DEFAULT 1, label TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'ad', link_id INTEGER REFERENCES tracked_links(id),
  stopped_at TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec(`CREATE TABLE IF NOT EXISTS experiment_days (
  brand_id INTEGER NOT NULL REFERENCES brands(id), arm_id INTEGER NOT NULL REFERENCES experiment_arms(id), day TEXT NOT NULL,
  spend REAL, impressions INTEGER, clicks INTEGER, outcomes INTEGER, revenue REAL, source TEXT NOT NULL DEFAULT 'typed',
  entered_by INTEGER, entered_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (arm_id, day))`);
// The ad an ad arm is, when it is also imported from Ads Manager (lib/paid.js): "platform:ad id", as paid_ad_days keys
// it. The ads cap (lib/spend.js adsMonth) then counts that ad once a day, the larger of the arm's typed spend and the
// import, never both. An arm without it is not known to be any imported ad, so both keep counting (phase 6, fix F1).
addColumn('experiment_arms', 'ad_key', 'TEXT');

// The A/B rule (written before the ads start, plan of 24 Nov 2026): both arms past the impressions, one arm at least
// RATIO times the clicks per dollar of the next. Otherwise "no winner yet", and the cheaper arm is kept.
export const RULE = { minImpressions: 1000, ratio: 1.5 };
export const STATUSES = { running: 'Running', paused: 'Paused', stopped: 'Stopped' };
export const KINDS = { ad: 'Ad (in the A/B)', organic: 'Organic posts' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------- numbers in
const num = (v, { int = false } = {}) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const clean = String(v).replace(/[^\d.,-]/g, '').replace(',', '.');
  const n = /\d/.test(clean) ? Number(clean) : NaN;
  if (!Number.isFinite(n) || n < 0) throw new Error(`"${v}" is not a number of 0 or more.`);
  return int ? Math.round(n) : Math.round(n * 100) / 100;
};
const text = (v, max) => String(v ?? '').trim().slice(0, max);

// ---------------------------------------------------------------- experiments
// The arms are measured by tracked links, and /go/ answers only for a brand with tracked links on (its kit's
// capabilities). Starting an experiment turns them on for the brand; nothing else in the kit changes.
export function linksOn() {
  const cap = brandCtx().capabilities || {};
  if (cap.tracked_links) return false;
  saveKitGroup(B(), 'capabilities', { ...cap, tracked_links: true });
  return true;
}

// What the brand's onboarding told Vetto (lib/onboarding.js saveBrand): the website, and "What we understood", the
// six lines said back to the owner. A test starts from them: the brand is the test, the onboarding is its brief.
const setting = key => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', B(), key)?.value ?? null;
export function brief() {
  let lines = [];
  try { lines = JSON.parse(setting('understood') || '[]').filter(l => l?.text); } catch { lines = []; }
  const site = String(setting('link') || '').trim();
  return { lines, site: site ? (/^https?:\/\//i.test(site) ? site.replace(/^http:/i, 'https:') : `https://${site}`) : null };
}
// Where a new arm's link sends when the team says nothing: the brand kit's link, else the website from the onboarding.
export const defaultTarget = () => brandCtx().links?.target || brief().site;

export function create({ name, question, outcome, value_each } = {}, userId = null) {
  const n = text(name, 80);
  if (!n) throw new Error('Give the experiment a name, e.g. "Shop · Hongry Royalty".');
  const id = Number(run(`INSERT INTO experiments (brand_id, name, question, outcome, value_each, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    B(), n, text(question, 300), text(outcome, 60) || 'Purchase intent', num(value_each), userId).lastInsertRowid);
  linksOn();
  return get(id);
}
export const get = id => one('SELECT * FROM experiments WHERE id = ? AND brand_id = ?', Number(id), B()) || null;
export const list = () => all('SELECT * FROM experiments WHERE brand_id = ? ORDER BY id', B());

export function update(id, { name, question, outcome, value_each, status } = {}) {
  const e = get(id);
  if (!e) return null;
  run(`UPDATE experiments SET name = ?, question = ?, outcome = ?, value_each = ?, status = ? WHERE id = ? AND brand_id = ?`,
    text(name ?? e.name, 80) || e.name, text(question ?? e.question, 300), text(outcome ?? e.outcome, 60) || e.outcome,
    value_each === undefined ? e.value_each : num(value_each), STATUSES[status] ? status : e.status, e.id, B());
  return get(id);
}

// ---------------------------------------------------------------- arms
// An arm's link: an existing code of the brand, or a new one made here (target: where it sends; empty = the brand's own).
// ad: the imported ad this arm is ("tiktok:<ad id>"), so the ads cap counts it once; optional.
export function addArm(experimentId, { label, round, kind, code, target, ad } = {}, userId = null) {
  const e = get(experimentId);
  if (!e) throw new Error('That experiment is not in Vetto.');
  const l = text(label, 40);
  if (!l) throw new Error('Name the arm, e.g. "A · character".');
  const k = KINDS[kind] ? kind : 'ad';
  const adKey = adKeyOf(ad);
  if (adKey && k !== 'ad') throw new Error('Only an ad arm can name an imported ad.');
  if (adKey && one('SELECT 1 FROM experiment_arms WHERE ad_key = ? AND brand_id = ? AND stopped_at IS NULL', adKey, B())) throw new Error(`${adKey} is already the ad of another arm. Stop that arm first, or name this arm's own ad.`);
  const c = links.cleanCode(code);
  let link = null;
  if (c) {
    link = links.byCode(c);
    const to = String(target ?? '').trim() || (brandCtx().links?.target ? '' : brief().site || '');
    if (!link && !to && !brandCtx().links?.target) throw new Error(`The brand has no website yet: say where ${c} sends (https://…).`);
    if (!link) link = links.add({ code: c, label: `${e.name} · ${l}`, kind: kind === 'organic' ? 'other' : 'ad', target: to }, userId);
    if (one('SELECT 1 FROM experiment_arms WHERE link_id = ? AND brand_id = ? AND stopped_at IS NULL', link.id, B())) throw new Error(`${c} already measures another arm. Give this arm its own code.`);
  }
  const r = Math.max(1, Math.min(20, Math.round(Number(round) || 1)));
  const id = Number(run(`INSERT INTO experiment_arms (brand_id, experiment_id, round, label, kind, link_id, ad_key, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), e.id, r, l, k, link?.id ?? null, adKey, userId).lastInsertRowid);
  return arm(id);
}
// "platform:ad id" (the platform in lower case, as lib/paid.js keeps it), or null when none is given.
function adKeyOf(ad) {
  const v = String(ad ?? '').trim();
  if (!v) return null;
  const m = /^([A-Za-z]+):(\S+)$/.exec(v);
  if (!m) throw new Error(`An arm's ad is "platform:ad id", as in Ads Manager, e.g. tiktok:1790000000000001: ${v.slice(0, 60)}`);
  return `${m[1].toLowerCase()}:${m[2]}`;
}
export const arm = id => one(`SELECT a.*, l.code FROM experiment_arms a LEFT JOIN tracked_links l ON l.id = a.link_id AND l.brand_id = a.brand_id
  WHERE a.id = ? AND a.brand_id = ?`, Number(id), B()) || null;
export const armByCode = code => one(`SELECT a.*, l.code FROM experiment_arms a JOIN tracked_links l ON l.id = a.link_id AND l.brand_id = a.brand_id
  WHERE l.code = ? AND a.brand_id = ? ORDER BY a.stopped_at IS NOT NULL, a.id DESC LIMIT 1`, links.cleanCode(code), B()) || null;
export const arms = experimentId => all(`SELECT a.*, l.code FROM experiment_arms a LEFT JOIN tracked_links l ON l.id = a.link_id AND l.brand_id = a.brand_id
  WHERE a.experiment_id = ? AND a.brand_id = ? ORDER BY a.round, a.id`, Number(experimentId), B());
// A stopped arm keeps its days; it leaves the running list and its link can measure a new arm.
export const stopArm = id => run('UPDATE experiment_arms SET stopped_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND stopped_at IS NULL', Number(id), B()).changes > 0;

// ---------------------------------------------------------------- days
// One arm, one day. Fields left out (undefined) keep what was there; an empty one is unknown.
export function saveDay(armId, { day, spend, impressions, clicks, outcomes, revenue } = {}, { userId = null, source = 'typed' } = {}) {
  const a = arm(armId);
  if (!a) throw new Error('That arm is not in Vetto.');
  const d = String(day || today()).trim();
  if (!DAY.test(d) || d > today()) throw new Error('The day is a date (YYYY-MM-DD), today or before.');
  const had = one('SELECT * FROM experiment_days WHERE arm_id = ? AND day = ? AND brand_id = ?', a.id, d, B()) || {};
  const pick = (k, v, o) => (v === undefined ? had[k] ?? null : num(v, o));
  const row = { spend: pick('spend', spend), impressions: pick('impressions', impressions, { int: true }), clicks: pick('clicks', clicks, { int: true }),
    outcomes: pick('outcomes', outcomes, { int: true }), revenue: pick('revenue', revenue) };
  run(`INSERT INTO experiment_days (brand_id, arm_id, day, spend, impressions, clicks, outcomes, revenue, source, entered_by, entered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (arm_id, day) DO UPDATE SET spend = excluded.spend, impressions = excluded.impressions, clicks = excluded.clicks,
      outcomes = excluded.outcomes, revenue = excluded.revenue, source = excluded.source, entered_by = excluded.entered_by, entered_at = excluded.entered_at`,
  B(), a.id, d, row.spend, row.impressions, row.clicks, row.outcomes, row.revenue, text(source, 20) || 'typed', userId);
  return { arm: a.id, day: d, ...row };
}
export const removeDay = (armId, day) => run('DELETE FROM experiment_days WHERE arm_id = ? AND day = ? AND brand_id = ?', Number(armId), String(day), B()).changes > 0;
export const daysOf = armId => all('SELECT * FROM experiment_days WHERE arm_id = ? AND brand_id = ? ORDER BY day DESC', Number(armId), B());

// ---------------------------------------------------------------- the numbers
const add = (a, b) => (a === null && b === null ? null : (a || 0) + (b || 0));
const div = (a, b) => (a === null || b === null || !b ? null : a / b);
const tapsByDay = linkId => (linkId ? new Map(all('SELECT day, COUNT(*) AS n FROM link_clicks WHERE link_id = ? AND brand_id = ? GROUP BY day', linkId, B()).map(r => [r.day, r.n])) : new Map());

// An arm's days merged with its link's taps: one entry per day that has either. from/until bound the days (inclusive).
export function armDays(a, e, { from = null, until = null } = {}) {
  const typed = new Map(daysOf(a.id).map(d => [d.day, d]));
  const taps = tapsByDay(a.link_id);
  const days = [...new Set([...typed.keys(), ...taps.keys()])].filter(d => (!from || d >= from) && (!until || d <= until)).sort().reverse();
  return days.map(day => {
    const t = typed.get(day) || {};
    const clicks = t.clicks ?? (a.link_id ? taps.get(day) ?? 0 : null);
    const revenue = t.revenue ?? (t.outcomes != null && e.value_each != null ? Math.round(t.outcomes * e.value_each * 100) / 100 : null);
    return { day, spend: t.spend ?? null, impressions: t.impressions ?? null, clicks, clicksFrom: t.clicks != null ? 'typed' : 'link',
      outcomes: t.outcomes ?? null, revenue, source: t.source || null };
  });
}

export function totals(rows) {
  const t = rows.reduce((s, r) => ({ spend: add(s.spend, r.spend), impressions: add(s.impressions, r.impressions), clicks: add(s.clicks, r.clicks),
    outcomes: add(s.outcomes, r.outcomes), revenue: add(s.revenue, r.revenue) }), { spend: null, impressions: null, clicks: null, outcomes: null, revenue: null });
  return { ...t, clicksPerUsd: div(t.clicks, t.spend), roas: t.spend ? (t.revenue ?? 0) / t.spend : null, costPerOutcome: div(t.spend, t.outcomes) };
}

// The A/B call for one round, from its ad arms' totals: { verdict, winner, keep, why }.
//   wait       an arm is below the impressions (or has no spend): too early
//   winner     the best arm has RATIO times the clicks per dollar of the next
//   no_winner  both are past the impressions and the gap is smaller: keep the cheaper arm (the lower cost per click)
export function call(armTotals, rule = RULE) {
  const live = armTotals.filter(x => x.kind === 'ad');
  if (live.length < 2) return { verdict: 'single', why: 'One arm: nothing to compare yet.' };
  const short = live.filter(x => (x.t.impressions ?? 0) < rule.minImpressions || !x.t.spend);
  if (short.length) return { verdict: 'wait', why: `Too early: ${short.map(x => x.label).join(', ')} under ${rule.minImpressions.toLocaleString('en-GB')} impressions or no spend yet.` };
  const ranked = [...live].sort((a, b) => (b.t.clicksPerUsd ?? 0) - (a.t.clicksPerUsd ?? 0));
  const [best, next] = ranked;
  const ratio = next.t.clicksPerUsd ? best.t.clicksPerUsd / next.t.clicksPerUsd : (best.t.clicksPerUsd ? Infinity : 1);
  if (ratio >= rule.ratio) return { verdict: 'winner', winner: best.id, ratio, why: `${best.label} wins: ${fmt(best.t.clicksPerUsd)} clicks per dollar against ${fmt(next.t.clicksPerUsd)} (${ratio === Infinity ? 'no clicks on the other' : `${fmt(ratio)}×`}, the rule asks ${rule.ratio}×).` };
  const cheaper = [...live].sort((a, b) => (div(a.t.spend, a.t.clicks) ?? Infinity) - (div(b.t.spend, b.t.clicks) ?? Infinity))[0];
  return { verdict: 'no_winner', keep: cheaper.id, ratio, why: `No winner yet: ${fmt(ratio)}× is under ${rule.ratio}×. Keep the cheaper arm, ${cheaper.label}.` };
}
export const VERDICTS = { single: 'One arm', wait: 'Too early', winner: 'Winner', no_winner: 'No winner yet' };
const fmt = x => (x === null || x === undefined ? '–' : (Math.round(x * 100) / 100).toLocaleString('en-GB'));

// Monday of a day's week (YYYY-MM-DD).
export function weekOf(day) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Everything the page and the API show for one experiment.
export function report(experimentId, { now = today() } = {}) {
  const e = get(experimentId);
  if (!e) return null;
  const list = arms(e.id).map(a => {
    const days = armDays(a, e);
    return { ...a, days, t: totals(days) };
  });
  const rounds = [...new Set(list.map(a => a.round))].sort((x, y) => x - y).map(r => {
    const inRound = list.filter(a => a.round === r);
    return { round: r, arms: inRound, call: call(inRound) };
  });
  // the paid numbers come from the ad arms only: revenue from organic posts never inflates the ROAS (it is counted apart)
  const allDays = list.filter(a => a.kind !== 'organic').flatMap(a => a.days);
  const organicDays = list.filter(a => a.kind === 'organic').flatMap(a => a.days);
  const thisWeek = weekOf(now), lastWeek = weekOf(addDays(-7, new Date(`${now}T12:00:00Z`)));
  const weeks = [...new Set(allDays.map(d => weekOf(d.day)))].sort().reverse().map(w => ({ week: w, t: totals(allDays.filter(d => weekOf(d.day) === w)) }));
  return {
    experiment: e, arms: list, rounds, total: totals(allDays), organic: totals(organicDays), weeks,
    thisWeek: weeks.find(w => w.week === thisWeek)?.t || totals([]), lastWeek: weeks.find(w => w.week === lastWeek)?.t || totals([]),
  };
}

export const reports = (opts) => list().map(e => report(e.id, opts));
