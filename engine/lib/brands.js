// Brands: the Radar's videos grouped by the account that posted them, an account study (its recent TikToks,
// analysed like saves), a written profile per account and comparisons between accounts.
// After content-brain's per-creator "patterns + playbook" (ideas only; that repository has no license),
// with the unit changed from a creator to a brand. Every claim in a profile cites the videos it rests on.
import { execFile } from 'node:child_process';
import { db, one, all, run, json, brandText } from './db.js';
import { B } from './brand-context.js';
import { modes } from './config.js';
import * as anatomy from './anatomy.js';
import * as patterns from './patterns.js';
import * as claude from './claude.js';
import * as jobs from './jobs.js';
import { toolStatus } from './videopack.js';

// One profile per studied account and per brand (brand_id, lib/brand-migrate.js rebuilds an older table at start).
db.exec(`CREATE TABLE IF NOT EXISTS brand_profiles (
  key TEXT NOT NULL, status TEXT NOT NULL, error TEXT, profile TEXT, item_ids TEXT NOT NULL DEFAULT '[]', mode TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP, brand_id INTEGER NOT NULL REFERENCES brands(id), PRIMARY KEY (brand_id, key)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS brand_comparisons (
  id INTEGER PRIMARY KEY, keys TEXT NOT NULL, status TEXT NOT NULL, error TEXT, result TEXT, mode TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
const log = (...a) => console.log('[brands]', ...a);

// ---------------------------------------------------------------- accounts
// "tiktok:barstoolsports", from the profile link the analysis stored (or the @name when there is no link).
export function accountKey(item) {
  const u = String(item.author_url || '');
  const h = /tiktok\.com\/@([^/?#]+)/i.exec(u)?.[1] || /instagram\.com\/([^/?#]+)/i.exec(u)?.[1]
    || (/^@[\w.]+$/.test(item.author_name || '') ? item.author_name.slice(1) : null);
  return h ? `${item.platform || 'tiktok'}:${h.toLowerCase()}` : null;
}
export const splitKey = key => { const [platform, handle] = String(key).split(':'); return { platform, handle }; };
export const profileUrl = key => { const { platform, handle } = splitKey(key);
  return platform === 'instagram' ? `https://www.instagram.com/${handle}/` : `https://www.tiktok.com/@${handle}`; };

export function accounts() {
  const items = all(`SELECT id, platform, signal, author_name, author_url FROM radar_items WHERE brand_id = ? AND analysis_status IN ('done', 'pending', 'waiting')`, B());
  const rows = new Map(patterns.rows().map(r => [r.id, r]));
  const out = new Map();
  for (const i of items) {
    const key = accountKey(i);
    if (!key) continue;
    const a = out.get(key) || out.set(key, { key, ...splitKey(key), name: i.author_name || splitKey(key).handle, ids: [], saves: 0, studied: 0, rows: [] }).get(key);
    a.ids.push(i.id);
    if (i.signal === 'study') a.studied++; else a.saves++;
    if (rows.has(i.id)) a.rows.push(rows.get(i.id));
  }
  return [...out.values()].map(a => ({
    ...a, n: a.ids.length, analyzed: a.rows.length,
    outlier: { median: patterns.median(a.rows.map(r => r.outlier)), n: a.rows.filter(r => r.outlier != null).length },
    shareRate: { median: patterns.median(a.rows.map(r => r.shareRate)), n: a.rows.filter(r => r.shareRate != null).length },
    profile: one('SELECT status, updated_at FROM brand_profiles WHERE key = ? AND brand_id = ?', a.key, B()) || null,
  })).sort((x, y) => y.n - x.n || x.key.localeCompare(y.key));
}
export const account = key => accounts().find(a => a.key === key) || null;

// How often each label appears in the account's labelled videos (unclear left out), most frequent first.
export function labelMix(rows) {
  const mix = {};
  for (const [k] of Object.entries(anatomy.DIMENSIONS)) {
    const counts = {};
    for (const r of rows) { const l = r.anatomy?.labels?.[k]; if (l && l.value !== 'unclear') counts[l.value] = (counts[l.value] || 0) + 1; }
    const list = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    if (list.length) mix[k] = list;
  }
  return mix;
}

// ---------------------------------------------------------------- account study (TikTok)
// yt-dlp --flat-playlist prints one "id" per line for the account's latest videos; nothing is downloaded yet.
export function parseListing(stdout) {
  return [...new Set(String(stdout).split('\n').map(l => l.trim()).filter(l => /^\d{8,25}$/.test(l)))];
}
export const STUDY_MAX = 30;

export async function study(handleOrUrl, count, userId) {
  const handle = (/tiktok\.com\/@([\w.]+)/i.exec(handleOrUrl)?.[1] || String(handleOrUrl || '').trim().replace(/^@/, '')).toLowerCase();
  if (!/^[\w.]{2,30}$/.test(handle)) throw new Error('Enter a TikTok account, like @barstoolsports or its link.');
  if (/instagram\.com/i.test(handleOrUrl)) throw new Error('Account studies work for TikTok only: listing an Instagram account needs a logged-in session or Apify.');
  if (!toolStatus().enabled) throw new Error('Video tools are not installed (yt-dlp, ffmpeg), so the account cannot be studied.');
  const n = Math.max(1, Math.min(STUDY_MAX, Math.round(Number(count) || 12)));
  const stdout = await new Promise((resolve, reject) => execFile('yt-dlp', ['--flat-playlist', '--ignore-config', '--playlist-end', String(n),
    '--print', '%(id)s', '--', `https://www.tiktok.com/@${handle}`], { timeout: 120000, maxBuffer: 8 * 1024 * 1024 },
    (err, out, errOut) => (err ? reject(new Error(String(errOut || err.message).split('\n').find(l => l.startsWith('ERROR')) || 'TikTok did not list the account.')) : resolve(out))));
  const ids = parseListing(stdout).slice(0, n);
  if (!ids.length) throw new Error(`No videos listed for @${handle}. The account may be private, empty or not exist.`);
  let added = 0;
  const pending = [];
  for (const vid of ids) {
    if (one('SELECT id FROM radar_items WHERE brand_id = ? AND (video_id = ? OR url LIKE ?)', B(), vid, `%/video/${vid}%`)) continue;
    const r = run(`INSERT INTO radar_items (brand_id, url, platform, video_id, why, signal, saved_by, author_url, source) VALUES (?, ?, 'tiktok', ?, ?, 'study', ?, ?, 'study')`,
      B(), `https://www.tiktok.com/@${handle}/video/${vid}`, vid, `Account study: @${handle}`, userId, `https://www.tiktok.com/@${handle}`);
    pending.push(jobs.spawn(jobs.analyzeRadar(Number(r.lastInsertRowid))));
    added++;
  }
  return { key: `tiktok:${handle}`, listed: ids.length, added, jobs: pending };
}

// ---------------------------------------------------------------- profiles and comparisons (Claude)
function videoBrief(r, item) {
  const a = json(item.analysis, {});
  const L = r.anatomy?.labels || {};
  const labels = Object.entries(L).filter(([, l]) => l.value !== 'unclear').map(([k, l]) => `${k}=${l.value}`).join(', ');
  const nums = [r.views != null && `${r.views} views`, r.outlier != null && `${r.outlier}x creator median`,
    r.shareRate != null && `share rate ${(r.shareRate * 100).toFixed(2)}%`, r.likes != null && `${r.likes} likes`].filter(Boolean).join(', ');
  return `#${r.id} | ${a.format_name || '-'}: ${a.format_definition || ''} | hook: ${a.hook?.on_screen_text || a.hook?.verbal || '-'} | ${labels || 'no labels'} | ${nums || 'numbers unknown'}`;
}

export function startProfile(key) {
  const a = account(key);
  if (!a?.rows.length) throw new Error('No analysed videos for this account yet.');
  run(`INSERT INTO brand_profiles (brand_id, key, status, item_ids) VALUES (?, ?, 'pending', ?) ON CONFLICT(brand_id, key) DO UPDATE SET status = 'pending', error = NULL`, B(), key, JSON.stringify(a.rows.map(r => r.id)));
  return jobs.spawn(writeProfile(key));
}

export async function writeProfile(key) {
  try {
    const a = account(key);
    const items = new Map(all(`SELECT id, analysis FROM radar_items WHERE brand_id = ? AND id IN (${a.rows.map(() => '?').join(',')})`, B(), ...a.rows.map(r => r.id)).map(i => [i.id, i]));
    const videos = a.rows.map(r => videoBrief(r, items.get(r.id)));
    const p = await claude.brandProfile({ name: a.name, handle: a.handle, platform: a.platform, ids: a.rows.map(r => r.id) }, videos, labelMix(a.rows), brandText());
    run(`UPDATE brand_profiles SET status = 'done', error = NULL, profile = ?, item_ids = ?, mode = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ? AND brand_id = ?`,
      JSON.stringify(p), JSON.stringify(a.rows.map(r => r.id)), modes.claude, key, B());
  } catch (e) {
    log('profile', key, e.message);
    run(`UPDATE brand_profiles SET status = 'error', error = ? WHERE key = ? AND brand_id = ?`, e.message, key, B());
  }
}

export function startComparison(keys) {
  const list = [...new Set(keys)].filter(k => one(`SELECT key FROM brand_profiles WHERE key = ? AND brand_id = ? AND status = 'done'`, k, B()));
  if (list.length < 2) throw new Error('Choose 2 to 4 accounts that have a written profile.');
  const r = run(`INSERT INTO brand_comparisons (brand_id, keys, status) VALUES (?, ?, 'pending')`, B(), JSON.stringify(list.slice(0, 4)));
  const id = Number(r.lastInsertRowid);
  comparing.set(B(), jobs.spawn(writeComparison(id)));
  return id;
}

const comparing = new Map(); // brand id → the last comparison started, until the next restart
export const lastComparison = () => comparing.get(B()) ?? Promise.resolve();
export async function writeComparison(id) {
  const c = one('SELECT * FROM brand_comparisons WHERE id = ? AND brand_id = ?', id, B());
  try {
    const keys = json(c.keys, []);
    const profiles = keys.map(k => ({ key: k, name: account(k)?.name || k, profile: json(one('SELECT profile FROM brand_profiles WHERE key = ? AND brand_id = ?', k, B())?.profile, {}),
      mix: labelMix(account(k)?.rows || []) }));
    const result = await claude.compareBrands(profiles, brandText());
    run(`UPDATE brand_comparisons SET status = 'done', error = NULL, result = ?, mode = ? WHERE id = ? AND brand_id = ?`, JSON.stringify(result), modes.claude, id, B());
  } catch (e) {
    log('comparison', id, e.message);
    run(`UPDATE brand_comparisons SET status = 'error', error = ? WHERE id = ? AND brand_id = ?`, e.message, id, B());
  }
}

// Jobs live in memory: after a restart, a profile or comparison that was being written is marked interrupted.
export function recover() {
  run(`UPDATE brand_profiles SET status = 'error', error = 'Interrupted by a restart. Write it again.' WHERE status = 'pending' /* every brand */`);
  run(`UPDATE brand_comparisons SET status = 'error', error = 'Interrupted by a restart. Compare again.' WHERE status = 'pending' /* every brand */`);
}
