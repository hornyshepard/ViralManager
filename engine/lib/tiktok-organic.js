// The organic pull of the TikTok dashboard: reads a brand's own TikTok accounts and writes their videos, a snapshot of
// each video's numbers, and (Business accounts) the account's numbers per day (lib/tiktok-store.js). Called by the sync
// job and the "refresh" button; the dashboard only reads the tables.
//   Display API accounts (tiktok_accounts of the brand): views, likes, comments, shares. Reach and the rest stay null.
//     Followers only when the token has the user.info.stats scope.
//   TikTok for Business accounts (connection tiktok_business): richer snapshots and per-day followers and profile views.
//     Their 24 h token is renewed once per pull; a failed renewal marks the connection failing and keeps earlier data.
// The Display token renewal goes through lib/tiktok.js, which uses the global fetch, not the injected one.
//   Demo accounts: simulated, deterministic, source = 'demo'. No network.
// Business data lags 24-48 h: a day TikTok does not return is left empty, never filled. Unknown is null, never 0.
// A token is never logged and never in an error message.
import crypto from 'node:crypto';
import { config } from './config.js';
import { all, one, run, sqlTime } from './db.js';
import { withBrand } from './brand-context.js';
import * as conns from './connections.js';
import * as store from './tiktok-store.js';
import { noteHandle } from './followers.js';
import { accessToken } from './tiktok.js';

const BIZ = 'https://business-api.tiktok.com';
const DISPLAY = 'https://open.tiktokapis.com';
const VIDEO_FIELDS = 'id,title,video_description,create_time,share_url,duration,view_count,like_count,comment_count,share_count';
const DAY = 86400000;
const MAX_PAGES = 200;   // a stop against a cursor that never ends

// Business endpoints and field names. system/TIKTOK-ADS.md confirms only that the organic login is a separate flow with a
// 24 h token and a one-year refresh; everything below is `// unconfirmed` and is one line each to fix.
const BUSINESS = {
  refreshPath: '/open_api/v1.3/tt_user/oauth2/refresh_token/',   // unconfirmed
  refreshBody: (rt) => ({ client_id: config.tiktokBiz.appId, client_secret: config.tiktokBiz.appSecret, grant_type: 'refresh_token', refresh_token: rt }),   // unconfirmed
  readToken: d => ({ token: d.access_token, refresh: d.refresh_token, expiresIn: d.expires_in }),   // unconfirmed
  infoPath: '/open_api/v1.3/business/get/',   // unconfirmed
  infoFields: ['username', 'display_name', 'followers_count', 'profile_views', 'new_followers', 'lost_followers'],   // unconfirmed
  readDays: d => (d.metrics || []).map(m => ({ day: String(m.date).slice(0, 10), followers: m.followers_count, gained: m.new_followers, lost: m.lost_followers, profileViews: m.profile_views })),   // unconfirmed
  readInfo: d => ({ name: d.display_name || d.username || null, handle: d.username || null, followers: d.followers_count }),   // unconfirmed
  videoPath: '/open_api/v1.3/business/video/list/',   // unconfirmed
  videoFields: ['item_id', 'create_time', 'caption', 'share_url', 'video_duration', 'media_type', 'video_views', 'likes', 'comments', 'shares', 'favorites', 'reach', 'average_time_watched', 'full_video_watched_rate', 'impression_sources'],   // unconfirmed
  readVideo: v => ({   // unconfirmed
    id: v.item_id, at: v.create_time, caption: v.caption, url: v.share_url, duration: v.video_duration, kind: v.media_type,
    views: v.video_views, likes: v.likes, comments: v.comments, shares: v.shares, saves: v.favorites, reach: v.reach,
    avgWatch: v.average_time_watched, completion: v.full_video_watched_rate,
    forYou: (v.impression_sources || []).find(s => /for.?you/i.test(s.impression_source || s.name || ''))?.percentage,
  }),
};

const iso = ms => new Date(ms).toISOString();
const secs = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? iso(Number(v) * 1000) : null);
// photo and carousel are named by the source; anything else, or nothing, is a video.
const formatOf = k => (/photo|image/i.test(k || '') ? 'photo' : /carousel/i.test(k || '') ? 'carousel' : 'video');
const numOrNull = v => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// TikTok answers an error with a non-2xx status, with a code inside a 200 answer, or with an error_description.
async function getJson(fetchFn, url, init, what) {
  let res, body;
  try {
    res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(20000) });
    body = await res.json().catch(() => ({}));
  } catch { throw new Error(`${what}: TikTok did not answer.`); }
  const dErr = body.error && body.error.code && body.error.code !== 'ok' ? body.error : null;
  const bizErr = body.code !== undefined && Number(body.code) !== 0;
  if (!res.ok || dErr || bizErr || body.error_description) {
    const msg = dErr ? `${dErr.code}: ${dErr.message || ''}` : bizErr ? body.message : body.error_description || `HTTP ${res.status}`;
    throw new Error(`${what}: ${String(msg || 'error').slice(0, 200)}`);
  }
  return body;
}

// The production (of this brand) that was posted as this TikTok video, or null.
const productionOf = (brandId, videoId) =>
  one('SELECT id FROM productions WHERE brand_id = ? AND tiktok_video_id = ? ORDER BY id LIMIT 1', Number(brandId), String(videoId))?.id ?? null;

function saveVideo(brandId, ref, v, snap, sink) {
  const piece = productionOf(brandId, v.id);
  store.upsertVideo(brandId, {
    video_id: v.id, account_ref: ref, created_at: v.at, duration_s: v.duration, caption: v.caption, share_url: v.url,
    format: v.kind ? formatOf(v.kind) : null, production_id: piece,
  });
  store.addSnapshot(brandId, v.id, { ...snap, production_id: piece });
  sink.videos++; sink.snapshots++;
}

// ---------------------------------------------------------------- Display API
async function pullDisplay(brandId, row, sink, fetchFn, now) {
  const ref = row.open_id || `display-${row.id}`;
  const token = await accessToken(row);
  const auth = { Authorization: `Bearer ${token}` };
  let cursor, pages = 0, hasMore = true;
  const takenAt = iso(now);
  while (hasMore && pages++ < MAX_PAGES) {
    const body = await getJson(fetchFn, `${DISPLAY}/v2/video/list/?fields=${VIDEO_FIELDS}`,
      { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ max_count: 20, ...(cursor !== undefined ? { cursor } : {}) }) }, 'TikTok video list');
    for (const v of body.data?.videos || []) {
      saveVideo(brandId, ref, { id: v.id, at: secs(v.create_time), caption: v.video_description || v.title, url: v.share_url, duration: v.duration },
        { taken_at: takenAt, source: 'display', views: v.view_count, likes: v.like_count, comments: v.comment_count, shares: v.share_count }, sink);
    }
    const next = body.data?.cursor;
    hasMore = Boolean(body.data?.has_more) && next !== undefined && next !== null && next !== '' && next !== cursor;
    cursor = next;
  }
  if (hasMore) throw new Error(`TikTok video list: stopped after ${MAX_PAGES} pages, the list is incomplete.`);
  // Followers only with the stats permission; without it they stay unknown.
  let followers = null;
  if (String(row.scope || '').split(/[\s,]+/).includes('user.info.stats')) {
    const body = await getJson(fetchFn, `${DISPLAY}/v2/user/info/?fields=follower_count`, { method: 'GET', headers: auth }, 'TikTok account info');
    followers = numOrNull(body.data?.user?.follower_count);
    if (followers !== null) store.upsertAccountDay(brandId, ref, takenAt.slice(0, 10), { source: 'display', followers });
  }
  return { ref, name: row.display_name || null, source: 'display', followers };
}

// ---------------------------------------------------------------- TikTok for Business
// The account's token pair. A token that ends within a minute is renewed once and saved sealed; the connection keeps
// working for the other accounts. Throws a readable error when the renewal fails.
async function businessToken(brandId, cfg, entry, tokens, fetchFn, now) {
  const t = tokens[entry.open_id];
  if (!t?.access_token) throw new Error('This TikTok account has no saved sign-in. Connect it again.');
  const expiresAt = Date.parse(entry.expires_at || '');
  if (Number.isFinite(expiresAt) && expiresAt - 60000 > now) return t.access_token;
  if (!t.refresh_token) throw new Error('The TikTok sign-in expired. Connect the account again.');
  const body = await getJson(fetchFn, BIZ + BUSINESS.refreshPath,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(BUSINESS.refreshBody(t.refresh_token)) }, 'TikTok sign-in renewal');
  const r = BUSINESS.readToken(body.data || {});
  if (!r.token) throw new Error('TikTok sign-in renewal: no token in the answer.');
  tokens[entry.open_id] = { access_token: r.token, refresh_token: r.refresh || t.refresh_token };
  entry.expires_at = iso(now + (Number(r.expiresIn) > 0 ? Number(r.expiresIn) : 86400) * 1000);   // no expires_in: the 24 h token life
  conns.saveConnection(brandId, 'tiktok_business', { config: cfg, secret: tokens }, conns.getConnection(brandId, 'tiktok_business').updated_by);
  return r.token;
}

async function pullBusiness(brandId, cfg, entry, tokens, sink, fetchFn, now) {
  const ref = entry.open_id;
  const token = await businessToken(brandId, cfg, entry, tokens, fetchFn, now);
  const headers = { 'Access-Token': token, 'Content-Type': 'application/json' };
  const takenAt = iso(now);
  // Days: the 60 days up to yesterday. A day TikTok has not produced yet is simply absent.
  const end = iso(now - DAY).slice(0, 10), start = iso(now - 60 * DAY).slice(0, 10);
  const qs = new URLSearchParams({ business_id: ref, fields: JSON.stringify(BUSINESS.infoFields), start_date: start, end_date: end });
  const info = await getJson(fetchFn, `${BIZ}${BUSINESS.infoPath}?${qs}`, { method: 'GET', headers }, 'TikTok account info');
  for (const d of BUSINESS.readDays(info.data || {})) {
    store.upsertAccountDay(brandId, ref, d.day, { source: 'business', followers: d.followers, followers_gained: d.gained, followers_lost: d.lost, profile_views: d.profileViews });
  }
  const meta = BUSINESS.readInfo(info.data || {});
  noteHandle(brandId, ref, meta.handle);   // the @username, so the account can be tied to its social account (lib/followers.js)
  // Videos: every page.
  let cursor, pages = 0, hasMore = true;
  while (hasMore && pages++ < MAX_PAGES) {
    const vq = new URLSearchParams({ business_id: ref, fields: JSON.stringify(BUSINESS.videoFields), max_count: '20', ...(cursor !== undefined ? { cursor: String(cursor) } : {}) });
    const body = await getJson(fetchFn, `${BIZ}${BUSINESS.videoPath}?${vq}`, { method: 'GET', headers }, 'TikTok video list');
    for (const raw of body.data?.videos || []) {
      const v = BUSINESS.readVideo(raw);
      if (!v.id) continue;
      saveVideo(brandId, ref, { ...v, at: secs(v.at) },
        { taken_at: takenAt, source: 'business', views: v.views, likes: v.likes, comments: v.comments, shares: v.shares, saves: v.saves, reach: v.reach, avg_watch_s: v.avgWatch, completion_rate: v.completion, for_you_share: v.forYou }, sink);
    }
    const next = body.data?.cursor;
    hasMore = Boolean(body.data?.has_more) && next !== undefined && next !== null && next !== '' && next !== cursor;
    cursor = next;
  }
  if (hasMore) throw new Error(`TikTok video list: stopped after ${MAX_PAGES} pages, the list is incomplete.`);
  return { ref, name: entry.display_name || meta.name, source: 'business', followers: numOrNull(meta.followers) };
}

// ---------------------------------------------------------------- demo
// Same brand and account give the same numbers: a hash of both, never a random call. One video every two days for 30
// days; each video gets a snapshot at 48 h (once, at a fixed time) and one at the pull.
const h32 = s => parseInt(crypto.createHash('sha1').update(s).digest('hex').slice(0, 8), 16);
function pullDemo(brandId, ref, name, sink, now) {
  const seed = `${brandId}:${ref}`;
  const today = Math.floor(now / DAY) * DAY;
  let followers = 800 + (h32(seed) % 400);
  for (let i = 30; i >= 1; i--) {   // to yesterday: real Business data lags 24-48 h
    const gained = 8 + (h32(`${seed}:g:${i}`) % 40), lost = 2 + (h32(`${seed}:l:${i}`) % 12);
    followers += gained - lost;
    store.upsertAccountDay(brandId, ref, iso(today - i * DAY).slice(0, 10), { source: 'demo', followers, followers_gained: gained, followers_lost: lost, profile_views: 40 + (h32(`${seed}:p:${i}`) % 160) });
  }
  for (let i = 0; i < 15; i++) {
    const created = today - (29 - i * 2) * DAY + 12 * 3600000;
    if (created > now) continue;
    const id = `demo-${brandId}-${(h32(`${seed}:id:${i}`) % 1e9).toString().padStart(9, '0')}`;
    const h = h32(`${seed}:v:${i}`);
    const base = 1500 + (h % 6000), mult = [0.5, 0.7, 1, 1, 1.1, 1.4, 2.2][h % 7];
    const at48 = Math.round(base * mult), age = Math.min(1, (now - created) / (2 * DAY));
    const mk = views => ({ views, likes: Math.round(views * 0.07), comments: Math.round(views * 0.008), shares: Math.round(views * 0.01), saves: Math.round(views * 0.015),
      reach: Math.round(views * 0.8), avg_watch_s: 4 + (h % 50) / 10, completion_rate: 0.15 + (h % 30) / 100, for_you_share: 0.6 + (h % 35) / 100 });
    const piece = productionOf(brandId, id);
    store.upsertVideo(brandId, { video_id: id, account_ref: ref, created_at: iso(created), duration_s: 9 + (h % 20), caption: `Demo video ${i + 1}`, share_url: null, format: 'video', production_id: piece });
    sink.videos++;
    if (created + 2 * DAY <= now && !one(`SELECT 1 AS x FROM metric_snapshots WHERE brand_id = ? AND video_id = ? AND source = 'demo' AND taken_at = ?`, brandId, id, sqlTime(created + 2 * DAY))) {
      store.addSnapshot(brandId, id, { ...mk(at48), taken_at: iso(created + 2 * DAY), source: 'demo', production_id: piece }); sink.snapshots++;
    }
    store.addSnapshot(brandId, id, { ...mk(Math.round(at48 * (age < 1 ? age : 1 + ((now - created) / DAY - 2) * 0.03))), taken_at: iso(now), source: 'demo', production_id: piece }); sink.snapshots++;
  }
  return { ref, name, source: 'demo', followers };
}

// ---------------------------------------------------------------- the pull
// Pulls every TikTok account of the brand. One account failing does not stop the others: its error is listed and its
// earlier data stays. A Display or demo account's failure is saved on its tiktok_accounts row (pull_error, pull_error_at)
// and a good pull clears it. Returns counts of the videos and snapshots written, the accounts read, and the errors.
// A brand's pull runs inside that brand (multi-brand plan, PR1f), whoever starts it: the scheduler, a page, a test.
export const pullOrganic = (brandId, opts) => withBrand(Number(brandId), () => pullOrganicIn(brandId, opts));
async function pullOrganicIn(brandId, { now = Date.now(), fetch: fetchFn = (...a) => globalThis.fetch(...a) } = {}) {
  const t = now instanceof Date ? now.getTime() : Number(now);
  const out = { accounts: [], videos: 0, snapshots: 0, errors: [] };
  const attempt = async (label, fn) => {
    try { out.accounts.push(await fn()); return true; }
    catch (e) { out.errors.push({ account: label, error: String(e.message || e).slice(0, 300) }); return false; }
  };

  for (const row of all('SELECT * FROM tiktok_accounts WHERE brand_id = ? AND disconnected_at IS NULL ORDER BY id', Number(brandId))) {
    const label = row.display_name || row.open_id || `account ${row.id}`;
    const ok = row.mode === 'demo' ? await attempt(label, async () => pullDemo(brandId, row.open_id || 'demo-display', row.display_name || 'Demo account', out, t))
      : await attempt(label, () => pullDisplay(brandId, row, out, fetchFn, t));
    run('UPDATE tiktok_accounts SET pull_error = ?, pull_error_at = ? WHERE id = ? AND brand_id = ?', ok ? null : out.errors.at(-1).error, ok ? null : iso(t), row.id, Number(brandId));
  }

  const conn = conns.getConnection(brandId, 'tiktok_business');
  if (conn) {
    if (conn.config.demo) {
      await attempt('Demo account', async () => pullDemo(brandId, 'demo-business', 'Demo account', out, t));
      conns.recordSync(brandId, 'tiktok_business', { ok: true });
    } else {
      let tokens = {}, failed = null;
      try { tokens = JSON.parse(conns.secretOf(brandId, 'tiktok_business') || '{}'); }
      catch { failed = 'The saved TikTok sign-in cannot be read. Connect the account again.'; }
      const entries = conn.config.accounts || [];
      if (failed) out.errors.push({ account: 'TikTok for Business', error: failed });
      else for (const entry of entries) {
        const label = entry.display_name || entry.open_id;
        if (!await attempt(label, () => pullBusiness(brandId, conn.config, entry, tokens, out, fetchFn, t))) failed = failed || out.errors[out.errors.length - 1].error;
      }
      conns.recordSync(brandId, 'tiktok_business', failed ? { ok: false, error: failed } : { ok: true });
    }
  }
  return out;
}
