// Paid measurement, an option the team turns on (the owner, 20 Oct 2026: TikTok Ads and Meta ads come soon, and measuring
// them must be an option on the platform). Off by default, and off nothing changes anywhere. On, /paid (routes/paid.js)
// shows each ad's numbers and the queue Vetto proposes for it (lib/paid-metrics.js), or what to import while there is
// nothing yet.
// - The setting: one row in `settings` (the key/value table of lib/scheduler.js and lib/knowledge.js), as JSON: on or
//   off, who turned it and when, and the default benchmarks the team types.
// - The numbers: one row per ad per day in paid_ad_days. metric_snapshots keeps running totals per variant or piece,
//   with no ad, campaign, objective or day, so it does not fit: the spend windows (SSS, CBR) need the days. An export
//   (CSV or JSON from TikTok Ads Manager or Meta Ads Manager) comes in through plan() and apply(), the way
//   lib/stats-import.js brings in organic posts. A later API pull (lib/tiktok-ads.js pullReport, a Meta one) writes the
//   same rows through save(). Free: no TikTok, Meta or Claude call.
// - The team's choices: a queue is a proposal, accepted or rejected in paid_choices. Accepting records it and nothing
//   else: Vetto launches, pauses and spends nothing; a budget changes in Ads Manager, by a person.
import { db, one, all, run, tx, json, addColumn } from './db.js';
import { B } from './brand-context.js';
import { BASELINES } from './evaluate.js';
import * as metrics from './paid-metrics.js';

db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
db.exec(`CREATE TABLE IF NOT EXISTS paid_ad_days (
  id INTEGER PRIMARY KEY, platform TEXT NOT NULL, ad_id TEXT NOT NULL, day TEXT NOT NULL,
  ad_name TEXT, account TEXT, campaign TEXT, platform_objective TEXT, objective TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0, spend REAL NOT NULL DEFAULT 0, currency TEXT,
  conversions REAL, conversion_value REAL, pattern TEXT, post_id TEXT,
  source TEXT NOT NULL, file TEXT, imported_by INTEGER, imported_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (platform, ad_id, day)
)`);
// What the API pull adds (lib/tiktok-ads.js pullReport). An export has none of these, so they stay NULL (unknown, not 0).
export const EXTRA = ['reach', 'video_views', 'video_watched_2s', 'video_watched_6s', 'avg_play_s', 'follows', 'profile_visits', 'likes', 'shares', 'comments'];
for (const c of EXTRA) addColumn('paid_ad_days', c, c === 'avg_play_s' ? 'REAL' : 'INTEGER');
db.exec(`CREATE TABLE IF NOT EXISTS paid_choices (
  id INTEGER PRIMARY KEY, ad_key TEXT NOT NULL, queue TEXT NOT NULL, verdict TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
db.exec('CREATE INDEX IF NOT EXISTS paid_choices_ad ON paid_choices (ad_key, id)');

// ---------------------------------------------------------------- the setting
export const KEY = 'paid_measurement';
// The defaults before the team types its own: the middle of the typical click and conversion rates in lib/evaluate.js,
// labelled on the page as Vetto's starting guess. There is no starting cost per click: Vetto has no number for it, and
// an invented one would run through every cost metric. Until the team types one, or there is history, the cost metrics
// say "not enough data yet".
export const START = { ctr: BASELINES.ctr[1], cvr: BASELINES.conversion[1], cpc: null };
const stored = () => json(one('SELECT value FROM settings WHERE key = ?', KEY)?.value, null) || {};
const write = s => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', KEY, JSON.stringify(s));

// { on, by, at, defaults: { tiktok: { ctr, cpc, cvr }, meta: {...} }, typed: what the team typed, value, valueBy }.
export function setting() {
  const s = stored();
  const typed = s.defaults || {};
  const defaults = Object.fromEntries(Object.keys(metrics.PLATFORMS).map(p => [p, { ...START, ...(typed[p] || {}) }]));
  return { on: s.on === true, by: s.by ?? null, at: s.at ?? null, defaults, typed, typedBy: s.typedBy ?? null, typedAt: s.typedAt ?? null,
    value: Number(s.value) > 0 ? Number(s.value) : null };
}
export const isOn = () => setting().on;
export function turn(on, userId = null) {
  write({ ...stored(), on: Boolean(on), by: userId, at: new Date().toISOString() });
}

// The default benchmarks from the form: a click rate and a conversion rate in % ("1.2"), a cost per click and a value
// per conversion in the account's currency ("0.45"). An empty field goes back to the starting guess.
const DEFAULT_FIELDS = { ctr: 'percent', cpc: 'money', cvr: 'percent' };
export function saveDefaults(body = {}, userId = null) {
  const read = (name, kind) => {
    const v = String(body[name] ?? '').trim();
    if (!v) return null;
    const n = numberOf(v);
    if (n === null || n <= 0 || (kind === 'percent' && n >= 100)) throw new Error(`${kind === 'percent' ? 'A rate is a percentage above 0 and under 100' : 'A cost or a value is a number above 0'}: "${v}".`);
    return kind === 'percent' ? Math.round(n * 1e4) / 1e6 : n;
  };
  const defaults = {};
  for (const p of Object.keys(metrics.PLATFORMS)) {
    const d = Object.fromEntries(Object.entries(DEFAULT_FIELDS).map(([k, kind]) => [k, read(`${p}_${k}`, kind)]).filter(([, v]) => v !== null));
    if (Object.keys(d).length) defaults[p] = d;
  }
  write({ ...stored(), defaults, value: read('value', 'money'), typedBy: userId, typedAt: new Date().toISOString() });
}

// ---------------------------------------------------------------- reading an export
export const COLUMNS = ['platform', 'account', 'campaign', 'ad_id', 'ad_name', 'objective', 'day', 'impressions', 'clicks', 'spend',
  'currency', 'conversions', 'conversion_value', 'pattern', 'post_id'];
// The names an export may give each column, in lowercase; the first one a file has wins. "Amount spent (EUR)" is
// matched by its start and gives the currency. TikTok's and Meta's own names are to check against a real export.
const ALIASES = {
  platform: ['platform'],
  account: ['account', 'account name', 'advertiser name', 'identity'],
  campaign: ['campaign', 'campaign name', 'campaign_name'],
  ad_id: ['ad_id', 'ad id'],
  ad_name: ['ad_name', 'ad name'],
  objective: ['objective', 'platform_objective', 'campaign objective', 'objective_type', 'objective type'],
  day: ['day', 'date', 'by day', 'reporting starts', 'stat_time_day'],
  impressions: ['impressions'],
  clicks: ['clicks', 'link clicks', 'clicks (destination)', 'clicks (all)'],
  spend: ['spend', 'cost', 'amount spent', 'total cost'],
  currency: ['currency'],
  conversions: ['conversions', 'conversion', 'results'],
  conversion_value: ['conversion_value', 'conversion value', 'purchases conversion value', 'total purchase value'],
  pattern: ['pattern'],
  post_id: ['post_id', 'post id', 'tiktok_item_id'],
};
const PLATFORM_NAMES = { tiktok: 'tiktok', 'tik tok': 'tiktok', 'tiktok ads': 'tiktok', meta: 'meta', facebook: 'meta', instagram: 'meta', 'meta ads': 'meta' };
export const platformOf = v => PLATFORM_NAMES[String(v ?? '').trim().toLowerCase()] || null;

// A number as an export writes it: "1,234.56", "12,40", "€12.40", "1.2K". Empty, "-" or "N/A" is unknown (null).
export function numberOf(v) {
  let s = String(v ?? '').trim().replace(/[\s€$£]/g, '').replace(/^(EUR|USD|GBP)/i, '');
  if (!s || s === '-' || /^n\/?a$/i.test(s)) return null;
  const k = /^(\d+(?:[.,]\d+)?)([KM])$/i.exec(s);
  if (k) return Number(k[1].replace(',', '.')) * (k[2].toUpperCase() === 'K' ? 1e3 : 1e6);
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// The columns of a file, as { canonical: the header it has }, and the currency a header names.
function columnsOf(headers) {
  const out = {};
  let currency = null;
  for (const [k, names] of Object.entries(ALIASES)) {
    const h = names.map(n => headers.find(x => x === n || x.startsWith(`${n} (`))).find(Boolean);
    if (!h) continue;
    out[k] = h;
    const c = /\(([a-z]{3})\)$/i.exec(h)?.[1];
    if (c && k === 'spend') currency = c.toUpperCase();
  }
  return { columns: out, currency };
}

// The rows of one file, as { canonical column: text } with the line each starts on. JSON: a list of rows, or
// { rows: [...] }, with the same column names. `name` decides the format; a JSON file is read as JSON whatever its name.
function recordsOf(name, text, parseCsv) {
  const s = String(text ?? '').replace(/^﻿/, '').trim();
  if (/\.json$/i.test(name) || /^[[{]/.test(s)) {
    let data;
    try { data = JSON.parse(s); } catch { throw new Error(`${name} is not valid JSON.`); }
    const list = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : null;
    if (!list) throw new Error(`${name}: a JSON file is a list of rows, or { "rows": [...] }.`);
    return list.map((r, i) => ({ ...Object.fromEntries(Object.entries(r && typeof r === 'object' ? r : {}).map(([k, v]) => [String(k).trim().toLowerCase(), v === null ? '' : String(v)])), line: i + 1 }));
  }
  return parseCsv(s);
}

const DAY = /^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T].*)?$/;
const real = d => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

// One file's rows in the shape every source writes: { platform, account, campaign, ad_id, ad_name, platform_objective
// (as the file says it), objective (canonical, or 'unmapped': never guessed), day, impressions, clicks, spend, currency,
// conversions, conversion_value, pattern, post_id }. `platform` is the form's choice, for a file with no platform column.
// `parseCsv` is lib/stats-import.js's reader, passed in (plan does) so that this module stays light: lib/html.js reads
// isOn() from it, and lib/stats-import.js leads back to lib/html.js.
export function readFile(name, text, { platform = null, parseCsv } = {}) {
  const records = recordsOf(name, text, parseCsv);
  if (!records.length) throw new Error(`${name} has no rows.`);
  const { columns, currency } = columnsOf(Object.keys(records[0]).filter(k => k !== 'line'));
  const missing = ['ad_id', 'day', 'impressions', 'clicks', 'spend'].filter(k => !columns[k]);
  if (missing.length) throw new Error(`${name} has no ${missing.join(', ')} column${missing.length === 1 ? '' : 's'}. The columns Vetto reads: ${COLUMNS.join(', ')}.`);
  if (!columns.platform && !platformOf(platform)) throw new Error(`${name} has no platform column: choose TikTok or Meta for it.`);
  const rows = [], problems = [];
  for (const r of records) {
    const get = k => (columns[k] ? String(r[columns[k]] ?? '').trim() : '');
    const said = [];
    const p = platformOf(get('platform') || platform);
    if (!p) said.push(`platform "${get('platform')}" is not TikTok or Meta`);
    const adId = get('ad_id');
    if (!adId) said.push('no ad id');
    else if (/e\+?\d+$/i.test(adId)) said.push(`the ad id ${adId} was rounded by a spreadsheet: export it as text`);
    const m = DAY.exec(get('day'));
    const day = m ? `${m[1]}-${m[2]}-${m[3]}` : null;
    if (!day || !real(day)) said.push(`"${get('day')}" is not a day (2026-10-14)`);
    const count = k => {
      const v = get(k);
      const n = numberOf(v);
      if (v && v !== '-' && (n === null || n < 0)) said.push(`${k} "${v}" is not a number`);
      return n === null ? 0 : n;
    };
    const maybe = k => { const n = numberOf(get(k)); if (get(k) && n !== null && n < 0) said.push(`${k} is below 0`); return n; };
    const impressions = Math.round(count('impressions')), clicks = Math.round(count('clicks')), spend = count('spend');
    if (clicks > impressions) said.push(`${clicks} clicks on ${impressions} impressions: check that the right columns were exported`);
    if (said.length) { problems.push(`${name}, line ${r.line}: ${said.join('; ')}.`); continue; }
    const raw = get('objective');
    rows.push({ platform: p, account: get('account') || null, campaign: get('campaign') || null, ad_id: adId, ad_name: get('ad_name') || null,
      platform_objective: raw || null, objective: metrics.canonicalObjective(p, raw), day, impressions, clicks, spend: Math.round(spend * 100) / 100,
      currency: (get('currency') || currency || '').toUpperCase() || null, conversions: maybe('conversions'), conversion_value: maybe('conversion_value'),
      pattern: get('pattern') || null, post_id: get('post_id') || null, line: r.line, file: name });
  }
  return { name, rows, problems };
}

const NUMBERS = ['impressions', 'clicks', 'spend', 'conversions', 'conversion_value'];
const FIELDS = ['ad_name', 'account', 'campaign', 'platform_objective', 'objective', ...NUMBERS, 'currency', 'pattern', 'post_id'];
const same = (a, b) => FIELDS.every(k => (a[k] ?? null) === (b[k] ?? null));

// PLAN what the files would write, without writing anything. `files`: [{ name, text }]. Each row says what happens to
// it: 'new', 'update' (that ad's day is there with other numbers) or 'same' (nothing to do). The same ad and day twice
// in the files, with other numbers, is a problem: nothing is written until it is fixed.
export async function plan(files, { platform = null } = {}) {
  const { parseCsv } = await import('./stats-import.js');
  const problems = [], read = [];
  for (const f of files) {
    try { const r = readFile(f.name, f.text, { platform, parseCsv }); read.push(r); problems.push(...r.problems); } catch (e) { problems.push(e.message); }
  }
  const seen = new Map(), rows = [];
  for (const r of read.flatMap(f => f.rows)) {
    const key = `${r.platform}|${r.ad_id}|${r.day}`;
    const twice = seen.get(key);
    if (twice) {
      if (!same(twice, r)) problems.push(`${r.file}, line ${r.line}: ad ${r.ad_id} on ${r.day} is also on line ${twice.line} of ${twice.file}, with other numbers.`);
      continue;
    }
    seen.set(key, r);
    const had = one('SELECT * FROM paid_ad_days WHERE source != \'demo\' AND platform = ? AND ad_id = ? AND day = ? AND brand_id = ?', r.platform, r.ad_id, r.day, B());
    rows.push({ ...r, action: !had ? 'new' : same(had, r) ? 'same' : 'update' });
  }
  const count = a => rows.filter(r => r.action === a).length;
  const unmapped = [...new Set(rows.filter(r => r.objective === metrics.UNMAPPED).map(r => r.platform_objective || 'empty'))];
  return { files: read.map(f => ({ name: f.name, rows: f.rows.length })), rows, problems, unmapped,
    counts: { new: count('new'), update: count('update'), same: count('same'), ads: new Set(rows.map(r => `${r.platform}|${r.ad_id}`)).size } };
}

// WRITE rows in the shape readFile gives, a day per ad: a day already there is replaced. The one way in, for an export
// and for a later API pull. Returns how many rows were written.
// Rows are written for the brand they belong to (the current one, or `brandId` for the API pull), and never overwrite
// another brand's row of the same ad and day. The extra API columns keep a known value when a later write brings none.
export function save(rows, { source = 'import', userId = null, brandId = B() } = {}) {
  const cols = ['platform', 'ad_id', 'day', ...FIELDS, ...EXTRA, 'source', 'file', 'imported_by', 'brand_id'];
  const set = cols.slice(3).filter(c => c !== 'brand_id').map(c => (EXTRA.includes(c) ? `${c} = COALESCE(excluded.${c}, ${c})` : `${c} = excluded.${c}`));
  const sql = `INSERT INTO paid_ad_days (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
    ON CONFLICT (platform, ad_id, day) DO UPDATE SET ${set.join(', ')}, imported_at = CURRENT_TIMESTAMP WHERE paid_ad_days.brand_id = excluded.brand_id`;
  const val = (r, c) => (c === 'source' ? source : c === 'imported_by' ? userId : c === 'brand_id' ? Number(brandId) : r[c] ?? null);
  return tx(() => rows.reduce((n, r) => n + Number(run(sql, ...cols.map(c => val(r, c))).changes), 0));
}

// WRITE a plan with no problems. Returns { added, updated, ads }.
export function apply(p, { userId = null } = {}) {
  if (p.problems.length) throw new Error(`Nothing imported: ${p.problems.length} problem${p.problems.length === 1 ? '' : 's'} to fix first.`);
  save(p.rows.filter(r => r.action !== 'same'), { source: 'import', userId });
  return { added: p.counts.new, updated: p.counts.update, ads: p.counts.ads };
}

export const hasData = () => Boolean(one("SELECT id FROM paid_ad_days WHERE brand_id = ? AND source != 'demo' LIMIT 1", B()));

// ---------------------------------------------------------------- the ads, as lib/paid-metrics.js reads them
// The piece behind an ad, when the export names its post (a Spark Ad on a Vetto post): its Radar save's format is the
// ad's pattern unless the file gives one.
function pieces(postIds) {
  const out = new Map();
  for (const id of postIds) {
    const p = one(`SELECT p.id, p.title, r.analysis FROM productions p LEFT JOIN radar_items r ON r.id = p.radar_item_id AND r.brand_id = ?
      WHERE p.brand_id = ? AND (p.tiktok_video_id = ? OR p.id IN (SELECT production_id FROM manual_posts WHERE post_id = ? AND brand_id = p.brand_id)) ORDER BY p.id LIMIT 1`, B(), B(), id, id);
    if (p) out.set(id, { id: p.id, title: p.title, format: json(p.analysis, null)?.format_name || null });
  }
  return out;
}

// One entry per ad, its days in order. The latest day's name, account, campaign and objective win; an ad with two
// objectives over its days is marked objectiveChanged (lib/paid-metrics.js keeps it out of every benchmark).
export function ads() {
  const rows = all("SELECT * FROM paid_ad_days WHERE brand_id = ? AND source != 'demo' ORDER BY platform, ad_id, day", B());
  const linked = pieces([...new Set(rows.map(r => r.post_id).filter(Boolean))]);
  return [...Map.groupBy(rows, r => `${r.platform}:${r.ad_id}`)].map(([key, days]) => {
    const last = k => [...days].reverse().find(d => d[k])?.[k] ?? null;
    const piece = linked.get(last('post_id')) || null;
    return {
      key, platform: days[0].platform, ad_id: days[0].ad_id, name: last('ad_name'), account: last('account'), campaign: last('campaign'),
      platform_objective: last('platform_objective'), objective: days.at(-1).objective,
      objectiveChanged: new Set(days.map(d => d.objective)).size > 1, pattern: last('pattern') || piece?.format || null, piece,
      currency: last('currency'), start: days[0].day, end: days.at(-1).day,
      days: days.map(d => ({ day: d.day, impressions: d.impressions, clicks: d.clicks, spend: d.spend, conversions: d.conversions, value: d.conversion_value })),
    };
  });
}

// The variety score (CDS) for PWDS comes from lib/variety.js, a separate piece of work, when it is there: its cds()
// gives the score of the ads' portfolio, 0-100 (a number, or { score }). It is read, never approximated: without it
// PWDS is unavailable. Loaded in the background, so this module stays synchronous for lib/html.js; report() waits for it.
let variety = null;
const varietyLoaded = import('./variety.js').then(m => { variety = m; }, e => {
  if (e?.code !== 'ERR_MODULE_NOT_FOUND') console.log('[paid] lib/variety.js did not load:', e.message);
});
export function cds() {
  if (typeof variety?.cds !== 'function') return null;
  try {
    const v = variety.cds();
    const n = v !== null && typeof v === 'object' ? (v.score ?? v.cds ?? null) : v;
    return n !== null && Number.isFinite(Number(n)) ? Number(n) : null;
  } catch { return null; }
}

export async function report() {
  await varietyLoaded;
  const s = setting();
  return metrics.analyse(ads(), { defaults: s.defaults, valuePerConversion: s.value, cds: cds() });
}

// ---------------------------------------------------------------- the team's choices
export const VERDICTS = { accepted: 'Accepted', rejected: 'Rejected' };
export function choose(adKey, queue, verdict, { userId = null, note = '' } = {}) {
  if (!metrics.QUEUES[queue]) throw new Error('That queue does not exist.');
  if (!VERDICTS[verdict]) throw new Error('Accept or reject a proposal.');
  if (!one('SELECT id FROM paid_ad_days WHERE source != \'demo\' AND platform || \':\' || ad_id = ? AND brand_id = ? LIMIT 1', String(adKey), B())) throw new Error('That ad is not in the paid numbers.');
  return Number(run('INSERT INTO paid_choices (brand_id, ad_key, queue, verdict, note, user_id) VALUES (?, ?, ?, ?, ?, ?)',
    B(), String(adKey), queue, verdict, String(note || '').slice(0, 500), userId).lastInsertRowid);
}
// The latest choice per ad, with the person's name: Map(ad key → row).
export function choices() {
  return new Map(all(`SELECT c.*, u.name FROM paid_choices c LEFT JOIN users u ON u.id = c.user_id
    WHERE c.id IN (SELECT MAX(id) FROM paid_choices WHERE brand_id = ? GROUP BY ad_key)`, B()).map(c => [c.ad_key, c]));
}
