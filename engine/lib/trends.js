// Trend radar core: search TikTok through treg, parse, score outperformance, and the three per-brand tables.
// Pure parts are tested in test/trends.test.js. The token comes from the caller (env TREG_TOKEN) and goes only in a
// request header: it is never logged or stored. Every function that calls out takes a fetcher so tests never use the network.
import { db } from './db.js';

export const TREND_TOOL = 'tikhub.tiktok.search.videos';
export const TREND_PER_TERM = 20;
export const MAX_WATCH_TERMS = 10;
export const HALF_LIFE_DAYS = 7;
export const MIN_FOLLOWERS = 1000;

export const enabled = () => Boolean(process.env.TREG_TOKEN);

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null);
const str = v => (typeof v === 'string' && v ? v : null);

// TikHub's search answer: data.search_item_list[].aweme_info. Ads are skipped and ids are unique; only the fields
// below are kept.
export function parseSearch(json) {
  const list = json?.data?.search_item_list;
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const a = item?.aweme_info;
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
  const res = await fetcher(url, {
    headers: { 'X-Treg-Token': token, 'Idempotency-Key': idempotencyKey, 'X-Treg-Route-Max-Cost': '0.01', accept: 'application/json' },
  });
  const micro = Number(res.headers.get('X-Treg-Cost-Micro') ?? 0);
  const costUsd = Number.isFinite(micro) && micro > 0 ? micro / 1e6 : 0;
  const callId = res.headers.get('X-Treg-Call-Id');
  const text = await res.text();
  if (!res.ok) throw new TregError({ status: res.status, message: `treg answered HTTP ${res.status}: ${text.slice(0, 200)}`, costUsd, callId });
  let body;
  try { body = JSON.parse(text); } catch { throw new TregError({ status: 502, message: 'treg answer is not JSON', costUsd, callId }); }
  return { videos: parseSearch(body), costUsd, callId };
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
