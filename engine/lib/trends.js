// Trend radar core: search TikTok through treg, parse, score outperformance, and the three per-brand tables.
// Pure parts are tested in test/trends.test.js. The token comes from the caller (env TREG_TOKEN) and goes only in a
// request header: it is never logged or stored. Every function that calls out takes a fetcher so tests never use the network.
import crypto from 'node:crypto';
import { db, one, all, run, tx } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
// spend.js imports this file for the tables: the cycle is safe because neither module calls the other at load time.
import { guard, SpendCapError } from './spend.js';
import * as ledger from './ledger.js';

export const TREND_TOOL = 'tikhub.tiktok.search.videos';
// Followed accounts (3 Dec 2026, system/LENS-MCP.md): one call per account for its latest videos. Catalog price on 3 Dec
// 2026: $0.001 a call for both tools; the route cap below (X-Treg-Route-Max-Cost) is what one call may cost at most.
export const ACCOUNT_TOOL = 'tikhub.x.tiktok-app-v3-fetch-user-post-videos';
export const CALL_USD = 0.001;
export const MAX_CALL_USD = 0.01;
export const TREND_PER_TERM = 20;
export const MAX_WATCH_TERMS = 10;
export const MAX_WATCH_ACCOUNTS = 10;
export const HALF_LIFE_DAYS = 7;
export const MIN_FOLLOWERS = 1000;

export const enabled = () => Boolean(process.env.TREG_TOKEN);

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null);
const str = v => (typeof v === 'string' && v ? v : null);

// TikHub's search answer: data.search_item_list[].aweme_info. Ads are skipped and ids are unique; only the fields
// below are kept.
export function parseSearch(json) {
  const list = json?.data?.search_item_list;
  return Array.isArray(list) ? parseAwemes(list.map(item => item?.aweme_info)) : [];
}
// An account's latest videos (ACCOUNT_TOOL): data.aweme_list[], the same video objects as the search's.
export function parsePosts(json) {
  const list = json?.data?.aweme_list;
  return Array.isArray(list) ? parseAwemes(list) : [];
}
function parseAwemes(list) {
  const out = [];
  const seen = new Set();
  for (const a of list) {
    const id = str(a?.aweme_id);
    const created = num(a?.create_time);
    if (!a || !id || created === null || a.is_ads === true || seen.has(id)) continue;
    seen.add(id);
    const st = a.statistics ?? {};
    out.push({
      id,
      author: str(a.author?.unique_id),
      followers: num(a.author?.follower_count),
      desc: (str(a.desc) ?? '').slice(0, 2000),
      hashtags: Array.isArray(a.text_extra) ? a.text_extra.map(t => str(t?.hashtag_name)).filter(Boolean).slice(0, 30) : [],
      music: str(a.music?.title),
      duration: num(a.video?.duration),
      created_at: created,
      share_url: str(a.share_url),
      region: str(a.region),
      plays: num(st.play_count),
      likes: num(st.digg_count),
      comments: num(st.comment_count),
      shares: num(st.share_count),
      saves: num(st.collect_count),
    });
  }
  return out;
}

// Plays per follower (followers floored at MIN_FOLLOWERS so tiny accounts do not dominate), halved every HALF_LIFE_DAYS
// of video age. Unknown plays score 0.
export function outperformance(v, nowSec) {
  if (!v.plays || v.plays < 0) return 0;
  const ageDays = Math.max(0, nowSec - v.created_at) / 86400;
  return v.plays / Math.max(v.followers ?? 0, MIN_FOLLOWERS) * 0.5 ** (ageDays / HALF_LIFE_DAYS);
}

// A followed account: a TikTok @handle, without the @ or the profile url around it; '' when it is not one.
export function handleOf(v) {
  const h = String(v ?? '').trim().replace(/^https?:\/\/(www\.)?tiktok\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[\w.]{2,30}$/.test(h) ? h : '';
}
// Handles, case-insensitive duplicates dropped, at most MAX_WATCH_ACCOUNTS.
export function cleanAccounts(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const h = handleOf(x);
    if (h && !out.some(o => o.toLowerCase() === h.toLowerCase())) out.push(h);
    if (out.length === MAX_WATCH_ACCOUNTS) break;
  }
  return out;
}

// Trimmed, case-insensitive duplicates dropped, 2-60 characters each, at most MAX_WATCH_TERMS.
export function cleanTerms(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const t = String(x ?? '').trim();
    if (t.length < 2 || t.length > 60) continue;
    if (!out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length === MAX_WATCH_TERMS) break;
  }
  return out;
}

export class TregError extends Error {
  constructor({ status, message, costUsd = 0, callId = null }) {
    super(message);
    this.name = 'TregError';
    this.status = status;
    this.costUsd = costUsd;
    this.callId = callId;
  }
}

// One treg call. region is the caller's (the brand's market), never a constant here.
export async function searchTrend({ token, term, region, idempotencyKey }, fetcher = fetch) {
  const url = `${process.env.TREG_BASE_URL || 'https://treg.to'}/call/${TREND_TOOL}?keyword=${encodeURIComponent(term)}${region ? `&region=${encodeURIComponent(region)}` : ''}&count=${TREND_PER_TERM}&sort_type=0`;
  return callTreg(url, { token, idempotencyKey }, fetcher, parseSearch);
}
// A followed account's latest videos, one treg call.
export async function accountVideos({ token, handle, region, idempotencyKey }, fetcher = fetch) {
  const url = `${process.env.TREG_BASE_URL || 'https://treg.to'}/call/${ACCOUNT_TOOL}?unique_id=${encodeURIComponent(handle)}${region ? `&region=${encodeURIComponent(region)}` : ''}&count=${TREND_PER_TERM}&sort_type=0`;
  return callTreg(url, { token, idempotencyKey }, fetcher, parsePosts);
}
async function callTreg(url, { token, idempotencyKey }, fetcher, parse) {
  let res;
  try {
    res = await fetcher(url, {
      headers: { 'X-Treg-Token': token, 'Idempotency-Key': idempotencyKey, 'X-Treg-Route-Max-Cost': String(MAX_CALL_USD), accept: 'application/json' },
      signal: AbortSignal.timeout(30000),
    });
  } catch (e) {
    // No answer in time: the call may have run and been billed, so it counts at its most (the route's max cost). A call
    // that never left (no connection) counts nothing.
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new TregError({ status: 504, message: `treg: ${timedOut ? `no answer in 30 s (${e?.message || 'timeout'})` : e?.message || 'no connection'}`, costUsd: timedOut ? MAX_CALL_USD : 0 });
  }
  const micro = Number(res.headers.get('X-Treg-Cost-Micro') ?? 0);
  const costUsd = Number.isFinite(micro) && micro > 0 ? micro / 1e6 : 0;
  const callId = res.headers.get('X-Treg-Call-Id');
  const text = await res.text();
  if (!res.ok) throw new TregError({ status: res.status, message: `treg answered HTTP ${res.status}: ${text.slice(0, 200)}`, costUsd, callId });
  let body;
  try { body = JSON.parse(text); } catch { throw new TregError({ status: 502, message: 'treg answer is not JSON', costUsd, callId }); }
  return { videos: parse(body), costUsd, callId };
}

export function ensureTables(d) {
  d.exec(`CREATE TABLE IF NOT EXISTS trend_videos (
    brand_id INTEGER NOT NULL REFERENCES brands(id), id TEXT NOT NULL, author TEXT, followers INTEGER, "desc" TEXT, hashtags TEXT,
    music TEXT, duration INTEGER, created_at INTEGER NOT NULL, share_url TEXT, region TEXT, first_term TEXT, first_seen INTEGER,
    PRIMARY KEY (brand_id, id))`);
  d.exec(`CREATE TABLE IF NOT EXISTS trend_snapshots (
    brand_id INTEGER NOT NULL REFERENCES brands(id), video_id TEXT NOT NULL, plays INTEGER, likes INTEGER, comments INTEGER,
    shares INTEGER, saves INTEGER, followers INTEGER, taken_at INTEGER NOT NULL)`);
  d.exec('CREATE INDEX IF NOT EXISTS trend_snapshots_video ON trend_snapshots (brand_id, video_id, taken_at)');
  d.exec(`CREATE TABLE IF NOT EXISTS trend_scans (
    id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), term TEXT NOT NULL, trigger TEXT, tool TEXT, call_id TEXT,
    videos INTEGER NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0, ok INTEGER NOT NULL, error TEXT, created_at INTEGER NOT NULL)`);
  d.exec('CREATE INDEX IF NOT EXISTS trend_scans_created ON trend_scans (brand_id, created_at)');
}
ensureTables(db);

// ---------------------------------------------------------------- the scan, per brand
const DAY = 86400;
const nowSecs = () => Math.floor(Date.now() / 1000);

// What a failed call leaves in trend_scans.error: short, and never the token or a whole upstream body.
function errorText(e, token) {
  const msg = String(e?.message ?? e).split(token).join('[token]').slice(0, 200);
  return e instanceof TregError ? `TregError ${e.status}: ${msg}` : msg;
}

function keepVideos(brandId, term, videos, at) {
  tx(() => {
    for (const v of videos) {
      run(`INSERT INTO trend_videos (brand_id, id, author, followers, "desc", hashtags, music, duration, created_at, share_url, region, first_term, first_seen)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (brand_id, id) DO UPDATE SET followers = COALESCE(excluded.followers, followers)`,
      brandId, v.id, v.author, v.followers, v.desc, JSON.stringify(v.hashtags), v.music, v.duration, v.created_at, v.share_url, v.region, term, at);
      run(`INSERT INTO trend_snapshots (brand_id, video_id, plays, likes, comments, shares, saves, followers, taken_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        brandId, v.id, v.plays, v.likes, v.comments, v.shares, v.saves, v.followers, at);
    }
  });
}

// The current brand's watch terms, one treg search each, then its followed accounts (content.watch_accounts, 3 Dec
// 2026), one call each for their latest videos, kept like a search's under the term "@handle". The cap is asked before
// every call; a call that fails still records what it cost. stopped: 'cap' (a call was not made), 'no_token', 'no_terms'
// (no term and no account), or null. `now` is the clock of the caller (the scheduler passes its own), used for the day in
// the Idempotency-Key and for the stored times. A daily scan's key is one per brand, day and term, so a retry is not paid
// twice; each manual scan gets its own run id in the key (product ruling), so a second Scan now on the same day is a new
// search, not the first one's replay. only: { terms, accounts } searches those instead of the kit's (a test search from
// lens_scan_now; the kit is not changed). runs: one line per call made.
export function planned(only = null) {
  const c = brandCtx().content || {};
  return { terms: cleanTerms(only ? only.terms : c.watch_terms), accounts: cleanAccounts(only ? only.accounts : c.watch_accounts) };
}
export async function scan(trigger = 'daily', fetcher = fetch, now = new Date(), only = null) {
  const out = { terms: 0, accounts: 0, videos: 0, costUsd: 0, stopped: null, errors: [], runs: [] };
  const token = process.env.TREG_TOKEN;
  if (!token) return { ...out, stopped: 'no_token' };
  const ctx = brandCtx();
  const { terms, accounts } = planned(only);
  if (!terms.length && !accounts.length) return { ...out, stopped: 'no_terms' };
  const brandId = B();
  const region = ctx.market?.country || undefined;
  const at = Math.floor(now.getTime() / 1000);
  const utcDay = now.toISOString().slice(0, 10);
  const runKey = trigger === 'manual' ? `:${crypto.randomUUID()}` : '';
  const jobs = [...terms.map(term => ({ term, tool: TREND_TOOL, call: k => searchTrend({ token, term, region, idempotencyKey: k }, fetcher) })),
    ...accounts.map(h => ({ term: `@${h}`, tool: ACCOUNT_TOOL, account: true, call: k => accountVideos({ token, handle: h, region, idempotencyKey: k }, fetcher) }))];
  for (const { term, tool, account, call } of jobs) {
    try { guard('trend'); } catch (e) {
      if (e instanceof SpendCapError) { out.stopped = 'cap'; break; }
      throw e;
    }
    out[account ? 'accounts' : 'terms']++;
    const idempotencyKey = `trend:${brandId}:${utcDay}:${trigger}${runKey}:${encodeURIComponent(term)}`;
    // Each scan row is also a ledger cost event, keyed to the row so it is written once.
    const row = (ok, videos, costUsd, callId, error) => {
      const id = Number(run(
        `INSERT INTO trend_scans (brand_id, term, trigger, tool, call_id, videos, cost_usd, ok, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        brandId, term, trigger, tool, callId, videos, costUsd, ok, error, at).lastInsertRowid);
      ledger.record({ vetto: true }, { kind: 'cost', action: 'trend_scan', subject: { type: 'trend_scan', id }, dedupeKey: `trend_scans:${id}`,
        payload: { task: 'trend_scan', usd: costUsd, term, tool, videos, ok: Boolean(ok) } });
      out.runs.push({ term, tool, videos, costUsd, ok: Boolean(ok) });
    };
    let r;
    try {
      r = await call(idempotencyKey);
      keepVideos(brandId, term, r.videos, at);
      row(1, r.videos.length, r.costUsd, r.callId, null);
      out.videos += r.videos.length;
      out.costUsd += r.costUsd;
    } catch (e) {
      // A failure after the paid search (the database) still records what that search cost.
      const cost = r ? r.costUsd : Number(e?.costUsd) || 0;
      const text = errorText(e, token);
      row(0, 0, cost, r ? r.callId : e?.callId ?? null, text);
      out.costUsd += cost;
      out.errors.push(`${term}: ${text}`);
    }
  }
  return out;
}

// A video id inside a url as /video/<id>, not as the start of a longer number.
const urlHas = (url, id) => {
  const i = String(url ?? '').indexOf(`/video/${id}`);
  return i >= 0 && !/\d/.test(String(url)[i + 7 + id.length] ?? '');
};

// The brand's videos first seen in the last 30 days, each with its latest snapshot, best outperformance first.
// saved: the brand has a radar item from it that is not archived (source 'trend:<id>', or its url). An archived one
// reads as not saved, so the page offers Save, which brings it back.
export function radar({ nowSec = nowSecs(), limit = 100 } = {}) {
  const rows = all(`SELECT v.id, v.author, s.followers AS followers, v."desc" AS "desc", v.hashtags, v.music, v.duration, v.created_at, v.share_url, v.region,
      v.first_term AS term, v.first_seen, s.plays, s.likes, s.comments, s.shares, s.saves, s.taken_at
    FROM trend_videos v JOIN trend_snapshots s ON s.brand_id = v.brand_id AND s.video_id = v.id AND s.rowid =
      (SELECT x.rowid FROM trend_snapshots x WHERE x.brand_id = v.brand_id AND x.video_id = v.id ORDER BY x.taken_at DESC, x.rowid DESC LIMIT 1)
    WHERE v.brand_id = ? AND v.first_seen >= ?`, B(), nowSec - 30 * DAY);
  const items = all(`SELECT url, source FROM radar_items WHERE brand_id = ? AND status IS NOT 'archived'`, B());
  const sources = new Set(items.map(i => i.source).filter(Boolean));
  return rows
    .map(r => ({
      ...r,
      hashtags: (() => { try { return JSON.parse(r.hashtags) ?? []; } catch { return []; } })(),
      score: outperformance(r, nowSec),
      saved: sources.has(`trend:${r.id}`) || items.some(i => urlHas(i.url, r.id)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Latest-snapshot outperformance for each of these TikTok ids the brand has (ids it has not seen are left out).
export function scoresFor(tiktokIds, nowSec = nowSecs()) {
  const out = new Map();
  const ids = [...new Set((tiktokIds ?? []).map(String))];
  for (let i = 0; i < ids.length; i += 400) {
    const part = ids.slice(i, i + 400);
    const rows = all(`SELECT v.id, v.created_at, s.plays, s.followers
      FROM trend_videos v JOIN trend_snapshots s ON s.brand_id = v.brand_id AND s.video_id = v.id AND s.rowid =
        (SELECT x.rowid FROM trend_snapshots x WHERE x.brand_id = v.brand_id AND x.video_id = v.id ORDER BY x.taken_at DESC, x.rowid DESC LIMIT 1)
      WHERE v.brand_id = ? AND v.id IN (${part.map(() => '?').join(',')})`, B(), ...part);
    for (const r of rows) out.set(r.id, outperformance(r, nowSec));
  }
  return out;
}

// The brand's latest scan day, summed: when it last ran, what it cost, how many videos it found. null before any scan.
export function lastScan() {
  const last = one('SELECT MAX(created_at) AS at FROM trend_scans WHERE brand_id = ?', B())?.at;
  if (last === null || last === undefined) return null;
  const t = one(`SELECT COALESCE(SUM(cost_usd), 0) AS cost, COALESCE(SUM(videos), 0) AS videos FROM trend_scans
    WHERE brand_id = ? AND strftime('%Y-%m-%d', created_at, 'unixepoch') = strftime('%Y-%m-%d', ?, 'unixepoch')`, B(), last);
  return { created_at: last, costUsd: t.cost, videos: t.videos };
}
