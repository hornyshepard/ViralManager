// Every post of our accounts and its numbers, read from TikTok and Instagram through treg (6 Nov 2026). treg
// (https://treg.to, github.com/superdesigndev/treg) is one token for a catalogue of paid public-data endpoints; it serves
// TikHub's public TikTok and Instagram readers at about 0.001 USD a call, billed to the team's prepaid treg balance.
// For each account on Posting → Accounts with a handle (lib/social-accounts.js), one sync reads:
// - its profile: the followers today (account_days, lib/account-numbers.js), and the id its posts are listed by;
// - its latest posts (one page; five on its first sync), each with views, likes, comments, shares and saves as the
//   public page counts them (Instagram gives views on reels only).
// The posts go in the way the account files do (lib/stats-import.js): a post not in Vetto yet becomes a piece made
// outside Vetto with its post, on its account; a post already there, made in Vetto or imported, gets a snapshot of its
// numbers (source import:tiktok or import:instagram) when they changed since the last one. So the Accounts page, the unit
// pages and the results log see a post within one sync of it going up, with no file and no typing.
// The scheduler (lib/scheduler.js) syncs every TREG_SYNC_MINUTES (60 by default, 0 = never); "Read now" on the Accounts
// page syncs at once. Every call is kept in treg_calls with what treg says it charged (X-Treg-Cost-Micro), and the sync
// stops for the month at TREG_MONTHLY_USD (10 by default). Without TREG_TOKEN (a secret, never in a file) nothing runs.
// 2 calls per account and sync: 9 accounts hourly is about 0.43 USD a day, 13 USD a month.
import { db, one, all, run, addColumn, today } from './db.js';
import * as social from './social-accounts.js';
import * as statsImport from './stats-import.js';

db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
db.exec(`CREATE TABLE IF NOT EXISTS treg_calls (
  id INTEGER PRIMARY KEY, endpoint TEXT NOT NULL, account_id INTEGER, status INTEGER, cost_micro INTEGER NOT NULL DEFAULT 0,
  error TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP)`);
// The last sync of each account: when, how many posts it saw, and what went wrong.
for (const c of ['treg_synced_at', 'treg_error']) addColumn('social_accounts', c, 'TEXT');
addColumn('social_accounts', 'treg_posts', 'INTEGER');

const getSetting = k => one('SELECT value FROM settings WHERE key = ?', k)?.value || null;
const setSetting = (k, v) => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v);

export const ENDPOINTS = {
  tiktok: { profile: 'tikhub.tiktok.user.profile', posts: 'tikhub.tiktok.user.videos' },
  instagram: { profile: 'tikhub.instagram.user.profile', posts: 'tikhub.instagram.user.posts' },
};
const NUMBER_COLUMNS = ['views', 'likes', 'comments', 'shares', 'saves'];
const FIRST_PAGES = 5;

export const configured = () => Boolean(process.env.TREG_TOKEN);
const base = () => String(process.env.TREG_BASE_URL || 'https://treg.to').replace(/\/+$/, '');
// Minutes between two syncs; 0 turns the scheduled sync off ("Read now" still works).
export function everyMinutes() {
  const v = process.env.TREG_SYNC_MINUTES;
  const n = v === undefined || v === '' ? 60 : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 60;
}
export function capUsd() {
  const n = Number(process.env.TREG_MONTHLY_USD || 10);
  return Number.isFinite(n) && n >= 0 ? n : 10;
}
// What treg charged this calendar month (UTC), in USD.
export const monthUsd = () => one(`SELECT COALESCE(SUM(cost_micro), 0) AS m FROM treg_calls WHERE at >= datetime('now', 'start of month')`).m / 1e6;

export class TregError extends Error {}

// One catalogue call: GET <base>/call/<endpoint>?<query> with the team's token. Returns the provider's JSON. A team token
// needs nothing else; a personal one also names the team (TREG_ORG). An answer that is not 2xx, or a provider error in a
// 2xx body, throws a TregError saying what to do.
export async function call(endpoint, query = {}, { accountId = null, fetchImpl = fetch } = {}) {
  if (!configured()) throw new TregError('treg is not set up: TREG_TOKEN is missing.');
  const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)]));
  const headers = { 'X-Treg-Token': process.env.TREG_TOKEN, 'X-Treg-Client': 'vetto-engine', accept: 'application/json' };
  if (process.env.TREG_ORG) headers['X-Treg-Org'] = process.env.TREG_ORG;
  let res, body = null, error = null;
  try {
    res = await fetchImpl(`${base()}/call/${endpoint}${q.size ? `?${q}` : ''}`, { headers, signal: AbortSignal.timeout(60_000) });
    const text = await res.text();
    try { body = JSON.parse(text); } catch { body = null; }
    if (!res.ok) {
      const d = body?.detail && typeof body.detail === 'object' ? body.detail : body || {};
      error = res.status === 402 ? `the treg balance is empty${d.topup_url ? `: top up at ${d.topup_url}` : ' (treg topup)'}`
        : res.status === 401 || res.status === 403 ? 'treg refused the token: check TREG_TOKEN (and TREG_ORG for a personal token)'
          : `treg answered ${res.status}${d.error ? ` (${d.error})` : typeof d.detail === 'string' ? ` (${d.detail.slice(0, 120)})` : ''}`;
    } else if (body?.error || body?.errors) error = `the provider said: ${JSON.stringify(body.error || body.errors).slice(0, 160)}`;
    else if (!body) error = 'treg answered something that is not JSON';
  } catch (e) {
    error = e.name === 'TimeoutError' ? 'treg did not answer within 60 seconds' : `treg could not be reached (${e.message})`;
  }
  const cost = Number(res?.headers?.get('x-treg-cost-micro'));
  run('INSERT INTO treg_calls (endpoint, account_id, status, cost_micro, error) VALUES (?, ?, ?, ?, ?)',
    endpoint, accountId, res?.status ?? null, Number.isFinite(cost) && cost > 0 ? Math.round(cost) : 0, error);
  if (error) throw new TregError(error);
  return body;
}

// ---------------------------------------------------------------- reading the answers
const pad = n => String(n).padStart(2, '0');
// A Unix time as the account files write it: "2026-10-14 21:03", this machine's time.
export const localStamp = secs => {
  const d = new Date(Number(secs) * 1000);
  return Number.isNaN(d.getTime()) ? '' : `${today(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const count = v => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? '' : String(Math.round(Number(v))));

// A TikTok profile answer: { followers, listId } (the secUid the posts are listed by), or null when it has no user.
export function tiktokProfile(body) {
  const u = body?.data?.userInfo;
  if (!u?.user?.secUid) return null;
  return { followers: Number(u.statsV2?.followerCount ?? u.stats?.followerCount ?? NaN), listId: u.user.secUid };
}
// A TikTok post as a row of a stats file.
export function tiktokRow(item, handle) {
  return {
    date: localStamp(item.createTime), url: `https://www.tiktok.com/@${handle}/${item.imagePost ? 'photo' : 'video'}/${item.id}`,
    seconds: count(item.video?.duration || null), views: count(item.stats?.playCount ?? item.statsV2?.playCount),
    likes: count(item.stats?.diggCount ?? item.statsV2?.diggCount), comments: count(item.stats?.commentCount ?? item.statsV2?.commentCount),
    shares: count(item.stats?.shareCount ?? item.statsV2?.shareCount), saves: count(item.stats?.collectCount ?? item.statsV2?.collectCount),
    caption: String(item.desc || ''), sound: String(item.music?.title || ''), file: '',
  };
}
export function instagramProfile(body) {
  const u = body?.data?.data?.user || body?.data?.user;
  if (!u?.id) return null;
  return { followers: Number(u.edge_followed_by?.count ?? u.follower_count ?? NaN), listId: String(u.id) };
}
// An Instagram post as a row: a reel by its link, any other post as /p/. Views only where Instagram counts them.
export function instagramRow(item, handle) {
  const reel = item.product_type === 'clips' || item.media_type === 2;
  return {
    date: localStamp(item.taken_at), url: `https://www.instagram.com/${handle}/${reel ? 'reel' : 'p'}/${item.code}/`,
    seconds: count(item.video_duration), views: count(item.play_count ?? item.ig_play_count ?? item.view_count),
    likes: count(item.like_count), comments: count(item.comment_count), shares: count(item.reshare_count), saves: '',
    caption: String(item.caption?.text || ''), sound: '', file: '',
  };
}

// An account's followers and latest posts, as rows: { followers, rows }. `pages` pages of posts at most.
export async function readAccount(a, { pages = 1, fetchImpl } = {}) {
  const ep = ENDPOINTS[a.platform];
  if (!ep) throw new TregError(`${a.platform} is not read through treg.`);
  if (!a.handle) throw new TregError('the account has no @handle yet.');
  const opts = { accountId: a.id, fetchImpl };
  const tt = a.platform === 'tiktok';
  const prof = (tt ? tiktokProfile : instagramProfile)(await call(ep.profile, tt ? { uniqueId: a.handle } : { username: a.handle }, opts));
  if (!prof) throw new TregError(`@${a.handle} was not found on ${social.PLATFORMS[a.platform]}.`);
  const rows = [];
  let cursor = null;
  for (let page = 0; page < pages; page++) {
    const body = await call(ep.posts, tt ? { secUid: prof.listId, count: 30, cursor } : { user_id: prof.listId, count: 12, max_id: cursor }, opts);
    const d = body?.data || {};
    const items = tt ? d.itemList || [] : d.items || [];
    for (const it of items) {
      if (tt ? !it?.id : !it?.code) continue;
      rows.push(tt ? tiktokRow(it, a.handle) : instagramRow(it, a.handle));
    }
    cursor = tt ? (d.hasMore ? d.cursor : null) : (d.more_available ? d.next_max_id : null);
    if (!cursor || !items.length) break;
  }
  return { followers: Number.isFinite(prof.followers) ? prof.followers : null, rows };
}

// ---------------------------------------------------------------- syncing
const utc = d => d.toISOString().slice(0, 19).replace('T', ' ');
const same = (a, b) => NUMBER_COLUMNS.every(k => (a[k] ?? null) === (b[k] ?? null));

// One account: read it, then write through the importer what is new. A post whose numbers did not move since its last
// snapshot gets none. Returns { posts, pieces, moved, followers } (moved: the posts already in Vetto with newer numbers); throws a TregError when nothing could be read.
export async function syncAccount(a, { fetchImpl, now = new Date(), userId = null } = {}) {
  try {
    const { followers, rows } = await readAccount(a, { pages: a.treg_synced_at ? 1 : FIRST_PAGES, fetchImpl });
    const taken = { at: utc(now), day: today(now) };
    const name = `treg/${statsImport.keyOf(a.platform, a.handle)}`;
    const files = [{ kind: 'posts', file: name, name, rows: rows.map((r, i) => ({ ...r, line: i + 1 })), taken }];
    if (followers !== null) files.push({ kind: 'followers', file: name, name, rows: [{ account: a.handle, followers: String(followers), platform: a.platform, line: 1 }], taken });
    const p = await statsImport.plan(files, { now });
    const stuck = p.accounts.find(x => x.problem);
    if (stuck) throw new TregError(stuck.problem);
    for (const x of p.posts) {
      if (x.action !== 'numbers' || !x.productionId) continue;
      const last = one('SELECT * FROM metric_snapshots WHERE production_id = ? AND source = ? ORDER BY taken_at DESC, id DESC LIMIT 1', x.productionId, x.source);
      if (last && same(last, x.numbers)) x.action = 'same';
    }
    // A row the importer could not read (a post with no date) is left out; the rest come in.
    const r = statsImport.apply({ ...p, problems: [] }, { userId });
    const note = p.problems.length ? `${p.problems.length} post${p.problems.length === 1 ? '' : 's'} left out: ${p.problems[0]}` : null;
    run('UPDATE social_accounts SET treg_synced_at = ?, treg_posts = ?, treg_error = ? WHERE id = ?', utc(now), rows.length, note, a.id);
    return { posts: rows.length, pieces: r.pieces, moved: r.snapshots + r.updated - r.pieces, followers };
  } catch (e) {
    run('UPDATE social_accounts SET treg_error = ? WHERE id = ?', e.message, a.id);
    throw e;
  }
}

// The accounts a sync reads: every TikTok and Instagram account with a handle, not archived.
export const syncable = () => social.list().filter(a => a.handle && ENDPOINTS[a.platform]);

let running = null;
// Every account, one after the other. One failing does not stop the rest. Returns { accounts, pieces, moved, errors,
// usd } for this sync; a second call while one runs waits for it. Stops before any call once the month's cap is reached.
export function syncAll(opts = {}) {
  if (running) return running;
  running = (async () => {
    if (!configured()) throw new TregError('treg is not set up: TREG_TOKEN is missing.');
    const before = monthUsd();
    if (before >= capUsd()) throw new TregError(`this month's treg cap is reached (${before.toFixed(2)} of ${capUsd()} USD): raise TREG_MONTHLY_USD to read more.`);
    const out = { accounts: 0, pieces: 0, moved: 0, errors: [] };
    for (const a of syncable()) {
      try { const r = await syncAccount(a, opts); out.accounts++; out.pieces += r.pieces; out.moved += r.moved; }
      catch (e) { out.errors.push(`${a.name}: ${e.message}`); }
    }
    out.usd = Math.round((monthUsd() - before) * 1e4) / 1e4;
    setSetting('treg_last_sync', JSON.stringify({ at: new Date().toISOString(), ...out }));
    return out;
  })().finally(() => { running = null; });
  return running;
}

export const isRunning = () => Boolean(running);

// For the Accounts page: set up or not, the last sync, the month's spend and cap, each account's last read.
export function status() {
  let last = null;
  try { last = JSON.parse(getSetting('treg_last_sync') || 'null'); } catch { last = null; }
  return {
    configured: configured(), every: everyMinutes(), cap: capUsd(), month: monthUsd(), last, running: isRunning(),
    accounts: syncable().map(a => ({ id: a.id, name: a.name, platform: a.platform, handle: a.handle, at: a.treg_synced_at, posts: a.treg_posts, error: a.treg_error })),
  };
}

// The latest posts of our accounts with their newest numbers and how much they moved since the snapshot before, newest
// post first: [{ productionId, platform, url, postedAt, account, views, likes, comments, shares, saves, takenAt, viewsBefore }].
// A post is a manual_posts row (marked by hand or imported) or a TikTok post linked to a piece made in Vetto.
export function latestPosts(limit = 30) {
  return all(`WITH p AS (
      SELECT m.production_id, m.platform, m.url, m.posted_at, m.account_id FROM manual_posts m
        WHERE m.account_id IS NOT NULL AND m.id = (SELECT MIN(y.id) FROM manual_posts y WHERE y.production_id = m.production_id)
      UNION ALL
      SELECT r.id, 'tiktok', r.tiktok_share_url, r.tiktok_linked_at, r.account_id FROM productions r
        WHERE r.tiktok_video_id IS NOT NULL AND r.account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM manual_posts y WHERE y.production_id = r.id))
    SELECT p.production_id AS productionId, p.platform, p.url, p.posted_at AS postedAt, s.name AS account,
      n.views, n.likes, n.comments, n.shares, n.saves, n.taken_at AS takenAt,
      (SELECT b.views FROM metric_snapshots b WHERE b.production_id = p.production_id AND b.taken_at < n.taken_at
        ORDER BY b.taken_at DESC, b.id DESC LIMIT 1) AS viewsBefore
    FROM p
    JOIN social_accounts s ON s.id = p.account_id
    JOIN metric_snapshots n ON n.id = (SELECT x.id FROM metric_snapshots x WHERE x.production_id = p.production_id
      ORDER BY x.taken_at DESC, x.id DESC LIMIT 1)
    ORDER BY p.posted_at DESC LIMIT ?`, limit);
}
