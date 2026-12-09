// Recurring work while the app is running: scheduled TikTok posts sent when due (every minute), TikTok metrics every 6 hours, tensions on Monday mornings, coverage once a day,
// a daily database backup, old login codes and sessions cleared, the knowledge base pulled from GitHub every 6 hours. Each job records when it last ran, so a restart does not repeat work.
// The brand's work (metrics, tensions) runs for each live brand in turn, inside it, with its own record of when it last
// ran (brand_settings); the machine's own work (knowledge base, sign-in clean-up, backup) runs once, with no brand.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, modes } from './config.js';
import { db, one, all, run } from './db.js';
import * as jobs from './jobs.js';
import { account } from './tiktok.js';
import * as ads from './tiktok-ads.js';
import { pullOrganic } from './tiktok-organic.js';
import * as kb from './knowledge.js';
import { pruneAuth } from './auth.js';
import { B, withBrand, currentBrand } from './brand-context.js';
import { FEEDME_BRAND_ID } from './brand.js';
import { brandCtx } from './brand-kit-store.js';
import { promptMissing } from './brand-kit.js';
import * as trends from './trends.js';
import * as dailySet from './daily-set.js';
import * as nightly from './learning/nightly.js';
import * as coverage from './coverage.js';

db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
const get = k => one('SELECT value FROM settings WHERE key = ?', k)?.value || null;
const set = (k, v) => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v);
const log = (...a) => console.log('[schedule]', ...a);
// A brand's own record (when its metrics were last pulled, its tensions last run), in brand_settings. Brand 1's was in
// settings before brands: it is read from there until its first write here, so a deploy does not run it all again.
const bget = k => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', B(), k)?.value ?? (B() === FEEDME_BRAND_ID ? get(k) : null);
const bset = (k, v) => run('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value', B(), k, v);

const HOUR = 3600 * 1000;
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP_BACKUPS = 14;

// The open TikTok inbox sends (lib/publish.js), the sprint variants under test, and every production whose TikTok post was linked on its page (lib/posted.js),
// each read with the account it is on. One account failing does not stop the rest: the errors are thrown at the end.
export async function pullAllMetrics(deps = {}) {
  const { pullSprint } = await import('../routes/sprints.js');
  const posted = await import('./posted.js');
  const publish = await import('./publish.js');
  const checkpoints = await import('./checkpoints.js');
  const refreshOpen = deps.refreshOpen || publish.refreshOpen, pullAll = deps.pullAll || posted.pullAll, capture = deps.capture || checkpoints.capture;
  const sprints = all(`SELECT DISTINCT s.id FROM sprints s JOIN variants v ON v.sprint_id = s.id AND v.brand_id = s.brand_id
                       WHERE s.brand_id = ? AND s.status IN ('live', 'review') AND v.tiktok_video_id IS NOT NULL`, B());
  let n = 0;
  const errors = [];
  const step = async f => { try { n += await f(); } catch (e) { n += e.saved || 0; errors.push(e.message); } };
  await step(async () => (await refreshOpen()).linked); // the inbox sends first: a post TikTok published is linked, then pulled below
  for (const s of sprints) await step(() => pullSprint(s.id));
  await step(() => pullAll());
  await step(async () => capture()); // the 24h/48h/7d checkpoints from the numbers just pulled
  // every other post's checkpoints: numbers typed since fill the open one, and a taken checkpoint moves its piece to measured
  const settle = deps.settle || (await import('./post-checkpoints.js')).settle;
  await step(async () => { settle(); return 0; });
  if (errors.length) throw Object.assign(new Error([...new Set(errors)].join(' · ')), { saved: n });
  return n;
}

// The TikTok dashboard's pulls (organic, then paid), for every brand with a TikTok for Business or ads connection or a TikTok account
// (every brand when either TikTok mode is demo). One brand failing, in either pull, is logged and does not stop the next; so
// is each account error the organic pull returns. The paid pull is only asked of brands with an ads connection. Each pull
// records its own sync: on the connection, or on the tiktok_accounts row for a Display account.
export async function pullDashboards(deps = {}) {
  const organic = deps.pullOrganic || pullOrganic, report = deps.pullReport || ads.pullReport;
  const demo = modes.tiktok === 'demo' || modes.tiktokBiz === 'demo';
  const brands = demo ? all('SELECT id FROM brands ORDER BY id')
    : all(`SELECT id FROM brands WHERE id IN (SELECT brand_id FROM brand_connections WHERE kind IN ('tiktok_business', 'tiktok_ads'))
             OR id IN (SELECT brand_id FROM tiktok_accounts WHERE disconnected_at IS NULL) ORDER BY id`);
  for (const { id } of brands) await withBrand(id, async () => {   // each pull inside its brand (PR1f)
    try {
      const r = await organic(id);
      // A failed account is listed, not thrown (a Display account's error is also saved on its row for the dashboard).
      for (const e of r?.errors || []) log('organic pull failed for an account of brand', id, e.error);
    } catch (e) { log('organic pull failed for brand', id, e.message); }
    try { if (ads.enabled(id)) await report(id); } catch (e) { log('paid pull failed for brand', id, e.message); }
  });
  return brands.length;
}

export function backup(now = new Date()) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, `engine-${now.toISOString().slice(0, 10)}.db`);
  if (fs.existsSync(file)) fs.rmSync(file);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const old = fs.readdirSync(BACKUP_DIR).filter(f => /^engine-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().slice(0, -KEEP_BACKUPS);
  for (const f of old) fs.rmSync(path.join(BACKUP_DIR, f));
  return file;
}

function mondayMorning(d) {
  const x = new Date(d); x.setHours(8, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export async function tick(now = new Date(), deps = {}) {
  // Each live brand in turn; one brand failing does not stop the next one.
  for (const b of all('SELECT id, slug, name FROM brands WHERE archived_at IS NULL ORDER BY id')) {
    try { await withBrand(b, () => brandWork(now, deps)); } catch (e) { log(b.slug, 'failed:', e.message); }
  }
  await machineWork(now, deps);
}

async function brandWork(now, deps = {}) {
  const miss = promptMissing(brandCtx());
  if (miss.length) return log(currentBrand().slug, 'skipped: kit incomplete, missing', miss.join(', '));
  const ms = now.getTime();
  // metrics, every 6 hours, only with a connected account
  const lastPull = Number(bget('last_metrics_pull') || 0);
  if (account() && ms - lastPull >= 6 * HOUR) {
    bset('last_metrics_pull', String(ms));
    try { log(currentBrand().slug, 'metrics', await pullAllMetrics(), 'variants and posts updated'); }
    catch (e) { bset('last_metrics_error', e.message); log(currentBrand().slug, 'metrics failed:', e.message); }
  }
  // the daily set, once a day from DAILY_HOUR in the brand's time zone (lib/daily-set.js). Not awaited: its writing
  // calls would hold back the next brands and the machine's work. It keeps this brand (AsyncLocalStorage follows the
  // promise), and its set row goes in before its first await, so the next tick finds it. deps.onDaily gets the job (tests).
  try {
    if (dailySet.due(now)) {
      const slug = currentBrand().slug;
      const job = (deps.dailyBuild || dailySet.build)(now)
        .then(r => log(slug, 'daily set', r.setId, 'with', r.options, 'options'), e => log(slug, 'daily set failed:', e.message));
      deps.onDaily?.(job);
    }
  } catch (e) { log(currentBrand().slug, 'daily set failed:', e.message); }
  // trend radar, once a day (UTC): the day is recorded before the paid scan, so a crash cannot run it twice. Followed
  // accounts alone are enough to scan (3 Dec 2026).
  const utcDay = now.toISOString().slice(0, 10);
  const watched = trends.planned();
  if (trends.enabled() && (watched.terms.length || watched.accounts.length) && bget('last_trend_scan_day') !== utcDay) {
    bset('last_trend_scan_day', utcDay);
    try {
      const r = await trends.scan('daily', deps.trendFetch, now);
      log(currentBrand().slug, 'trend scan', r.terms, 'terms,', r.videos, 'videos', r.stopped ? `stopped: ${r.stopped}` : '', r.errors.length ? `${r.errors.length} errors` : '');
    } catch (e) { log(currentBrand().slug, 'trend scan failed:', String(e.message).slice(0, 200)); }
  }
  // coverage, once a day (UTC) while a push is on (lib/coverage.js due): free sources only, GDELT spaced 5 s apart, so
  // not awaited (it would hold back the next brands); the day is recorded first, so a crash does not run it twice.
  // deps.coverage: the tests' { fetchFn, sleep }; deps.onCoverage gets the job.
  if (bget('last_coverage_day') !== utcDay && coverage.due()) {
    bset('last_coverage_day', utcDay);
    const slug = currentBrand().slug;
    const job = coverage.collect({ now, ...deps.coverage })
      .then(r => log(slug, 'coverage', r.new, 'new,', r.unsure, 'to check', r.errors.length ? `(${r.errors.join(' · ')})` : ''), e => log(slug, 'coverage failed:', String(e.message).slice(0, 200)));
    deps.onCoverage?.(job);
  }
  // learning, once a night from 03:00 in the brand's time zone, only for a brand with learning on (lib/learning/nightly.js).
  // A failed step leaves the day open, so the next tick retries. deps.learning: the job's test stand-ins.
  if (nightly.due(now)) {
    const slug = currentBrand().slug;
    try {
      const r = await nightly.run(now, { deps: { pullAllMetrics: account() ? () => pullAllMetrics() : null, ...deps.learning } });
      log(slug, 'learning', r.day, Object.entries(r.steps).map(([k, v]) => `${k}: ${v}`).join(', '));
    } catch (e) { log(slug, 'learning failed:', String(e.message).slice(0, 200)); }
  }
  // tensions, once a week from Monday 08:00, only if there are new saves since the last run
  const week = mondayMorning(now);
  if (now >= week && bget('last_tensions_week') !== week.toISOString()) {
    const lastRun = one(`SELECT created_at FROM tension_runs WHERE brand_id = ? ORDER BY id DESC LIMIT 1`, B())?.created_at || '1970-01-01';
    const fresh = one(`SELECT COUNT(*) n FROM radar_items WHERE brand_id = ? AND signal = 'save' AND created_at > ?`, B(), lastRun).n;
    bset('last_tensions_week', week.toISOString());
    if (fresh >= 3) {
      const r = run('INSERT INTO tension_runs (brand_id, status) VALUES (?, ?)', B(), 'pending');
      jobs.spawn(jobs.tensions(Number(r.lastInsertRowid)));
      log(currentBrand().slug, 'weekly tensions started on', fresh, 'new saves');
    }
  }
}

// The due posts (lib/publish.js sendDue): scheduled TikTok posts whose time has come are sent, and rows stuck or very late are
// given up. Every tick runs it, and start() also runs it every minute, so a post goes out within a minute of its time (and
// of the container waking for it, cloudflare/src/due.js). The claim in sendDue makes a second run skip what the first took.
export async function sendDuePosts(now = new Date(), deps = {}) {
  const publish = deps.publish || await import('./publish.js');
  const r = await publish.sendDue({ now: () => now.getTime(), ...deps.send });
  if (r.sent || r.stuck || r.late) log('due posts: sent', r.sent, 'of', r.due, r.stuck ? `, ${r.stuck} stuck` : '', r.late ? `, ${r.late} late` : '');
  return r;
}

async function machineWork(now, deps = {}) {
  const ms = now.getTime();
  try { await sendDuePosts(now, deps); } catch (e) { log('due posts failed:', e.message); }
  // the TikTok dashboard (organic and paid), every 6 hours: one timer for the machine, each brand pulled in turn
  if (ms - Number(get('last_dashboard_pull') || 0) >= 6 * HOUR) {
    set('last_dashboard_pull', String(ms));
    try { log('dashboard pulls for', await pullDashboards(deps), 'brands'); }
    catch (e) { log('dashboard pulls failed:', e.message); }
  }
  // knowledge base, every 6 hours (the notes keep arriving while the base is being written), and at once when there is no
  // clone (on Cloudflare the disk is wiped at each start, and the campaign room's curated notes are read from the clone)
  const lastKb = Number(get('last_kb_sync') || 0);
  if (kb.syncEnabled() && (ms - lastKb >= 6 * HOUR || !kb.status().cloned)) {
    set('last_kb_sync', String(ms));
    try { const r = await kb.sync(); log('knowledge', r.notes, 'notes', r.lang, r.commit); } catch (e) { log(e.message); }
  }
  // backup, once a day
  const today = now.toISOString().slice(0, 10);
  // login codes and ended sessions older than 7 days, once a day (stage S2)
  if (get('last_auth_prune_day') !== today) {
    try { const r = pruneAuth(ms); set('last_auth_prune_day', today); if (r.codes || r.sessions) log('auth clean-up', r.codes, 'codes,', r.sessions, 'sessions'); }
    catch (e) { log('auth clean-up failed:', e.message); }
  }
  if (get('last_backup_day') !== today) {
    try { log('backup', backup(now)); set('last_backup_day', today); }
    catch (e) { log('backup failed:', e.message); }
  }
}

// The brand's own metrics record and the machine's backup, for the brand's pages.
export function status() {
  const lastPull = Number(bget('last_metrics_pull') || 0);
  return {
    lastPull: lastPull ? new Date(lastPull) : null,
    lastPullError: bget('last_metrics_error'),
    lastBackup: get('last_backup_day'),
    nextTensions: (() => { const m = mondayMorning(new Date()); if (new Date() >= m) m.setDate(m.getDate() + 7); return m; })(),
  };
}

export function start() {
  const safeTick = () => tick().catch(e => log('tick failed:', e.message));
  setTimeout(safeTick, 20 * 1000).unref();
  setInterval(safeTick, 15 * 60 * 1000).unref();
  // The due posts have their own, shorter clock: a post is not left waiting for the 15-minute tick.
  const safeDue = () => sendDuePosts().catch(e => log('due posts failed:', e.message));
  setTimeout(safeDue, 5 * 1000).unref();
  setInterval(safeDue, 60 * 1000).unref();
}
