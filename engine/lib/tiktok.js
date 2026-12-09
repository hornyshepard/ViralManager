// TikTok integration. Real mode uses the official Login Kit, Display API and Content Posting API (upload to drafts).
// Demo mode simulates the same calls so the whole flow can be tested before any app approval.
// Several accounts can be connected at once (the brand's account and a person's own, lib/tiktok-accounts.js). Every call
// takes the account it acts for: a row, its id, or nothing for the first connected account.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { config, modes, redirectUri } from './config.js';
import { db, one, run, all, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as secrets from './secrets.js';
import { faceOf } from './brandbook.js';

const API = 'https://open.tiktokapis.com';
const VIDEO_FIELDS = 'id,title,video_description,create_time,cover_image_url,share_url,duration,view_count,like_count,comment_count,share_count';

db.exec(`CREATE TABLE IF NOT EXISTS demo_videos (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, publish_id TEXT, posted INTEGER NOT NULL DEFAULT 0,
  created_ms INTEGER NOT NULL
)`);

// Who connected the account. A disconnected account keeps its row without tokens, so its drafts and posts still name
// it, and connecting it again picks them up.
addColumn('tiktok_accounts', 'added_by', 'INTEGER');
addColumn('tiktok_accounts', 'disconnected_at', 'TEXT');
// The last failed dashboard pull of the account (lib/tiktok-organic.js), with a readable reason and no token; cleared by
// the next good pull. The dashboard's Display source shows 'failing' while one is set (lib/tiktok-dashboard.js).
addColumn('tiktok_accounts', 'pull_error', 'TEXT');
addColumn('tiktok_accounts', 'pull_error_at', 'TEXT');

// The rows as stored: with ENGINE_SECRET_KEY set, their tokens are sealed (lib/secrets.js) and only read where a call needs them.
// Every connected account, oldest first.
export const accounts = () => all('SELECT * FROM tiktok_accounts WHERE brand_id = ? AND disconnected_at IS NULL ORDER BY id', B());
// The first connected account, or null: the default where nothing names one, and the mode (demo or real) of the page.
export const account = () => one('SELECT * FROM tiktok_accounts WHERE brand_id = ? AND disconnected_at IS NULL ORDER BY id LIMIT 1', B()) || null;
// A connected account by its id, or null.
export const accountById = id => (id ? one('SELECT * FROM tiktok_accounts WHERE id = ? AND brand_id = ? AND disconnected_at IS NULL', Number(id), B()) || null : null);
// Any account row by its id, connected or not, for its name on a page.
export const knownAccount = id => (id ? one('SELECT * FROM tiktok_accounts WHERE id = ? AND brand_id = ?', Number(id), B()) || null : null);
const ACCESS = 'tiktok.access_token';
const REFRESH = 'tiktok.refresh_token';
// What a sealed token is bound to (lib/secrets.js, enc:v2): the row's brand and TikTok user.
const bindOf = row => `${row.brand_id}:${row.open_id}`;

// `http` is the HTTP status when TikTok answered (a refusal is a 4xx or an error code; a 5xx says nothing about whether it posted).
export class TikTokError extends Error {
  constructor(message, http = null) { super(message); this.http = http; }
}
// Whether a failed post call may have gone through anyway: no answer came (network, timeout: not a TikTokError) or it was a 5xx.
export const outcomeUnknown = e => !(e instanceof TikTokError) || (e.http !== null && e.http >= 500);

// The account a call acts for: a row, an id, or nothing for the first connected account.
function resolve(which) {
  const a = which && typeof which === 'object' ? accountById(which.id) : which ? accountById(which) : account();
  if (!a) throw new TikTokError(which ? 'That TikTok account is no longer connected. Connect it again on the TikTok page.' : 'No TikTok account connected.');
  return a;
}

async function call(path, { method = 'POST', body, token, form } = {}) {
  const headers = {};
  let payload;
  if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form); }
  else if (body) { headers['Content-Type'] = 'application/json; charset=UTF-8'; payload = JSON.stringify(body); }
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(API + path, { method, headers, body: payload, signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  const err = data.error && data.error.code && data.error.code !== 'ok' ? data.error : null;
  if (!res.ok || err || data.error_description) {
    const msg = err ? `${err.code}: ${err.message}` : data.error_description || `HTTP ${res.status}`;
    throw new TikTokError(`TikTok: ${msg}${err?.log_id ? ` (log ${err.log_id})` : ''}`, res.status);
  }
  return data;
}

// ---------------------------------------------------------------- OAuth
export function authorizeUrl(state) {
  const q = new URLSearchParams({
    client_key: config.tiktok.clientKey, response_type: 'code', scope: config.tiktok.scopes,
    redirect_uri: redirectUri(), state,
  });
  return `https://www.tiktok.com/v2/auth/authorize/?${q}`;
}

// A new row, or the same TikTok user's row again (connected before, or still connected): its tokens are replaced and
// it is connected again. Returns the row's id.
function saveTokens(t, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const mode = extra.mode || 'real';
  if (mode === 'real') secrets.requireKeyWhenPosting();
  const same = t.open_id ? one('SELECT id FROM tiktok_accounts WHERE open_id = ? AND mode = ? AND brand_id = ? ORDER BY id DESC LIMIT 1', t.open_id, mode, B()) : null;
  const bind = bindOf({ brand_id: B(), open_id: t.open_id ?? null });
  const tokens = [secrets.seal(t.access_token, ACCESS, bind), secrets.seal(t.refresh_token, REFRESH, bind),
    now + Number(t.expires_in || 0), now + Number(t.refresh_expires_in || 0), t.scope || ''];
  if (same) {
    run(`UPDATE tiktok_accounts SET access_token = ?, refresh_token = ?, expires_at = ?, refresh_expires_at = ?, scope = ?,
         disconnected_at = NULL, connected_at = CURRENT_TIMESTAMP, added_by = COALESCE(?, added_by) WHERE id = ? AND brand_id = ?`, ...tokens, extra.userId || null, same.id, B());
    return same.id;
  }
  return Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name, avatar_url, access_token, refresh_token,
       expires_at, refresh_expires_at, scope, added_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), mode, t.open_id, extra.display_name || null, extra.avatar_url || null, ...tokens, extra.userId || null).lastInsertRowid);
}

// Tokens written before ENGINE_SECRET_KEY was set are sealed at start-up. Without the key nothing changes and the
// log says the tokens are in clear. Returns the line for the start-up log, or null when there is nothing to say.
export function sealStoredTokens() {
  const status = secrets.keyStatus();
  if (status === 'invalid') return 'ENGINE_SECRET_KEY is set but is not 32 bytes in base64, so TikTok cannot be connected. Make one with: openssl rand -base64 32';
  if (status === 'missing') return 'WARNING: ENGINE_SECRET_KEY is not set, so the TikTok tokens are stored in clear. Set it before the app is public (system/DEPLOY.md).';
  let n = 0;
  // At server start, for every brand's tokens at once (machine maintenance, no brand behind it).
  for (const r of all('SELECT id, brand_id, open_id, access_token, refresh_token FROM tiktok_accounts WHERE disconnected_at IS NULL /* every brand */')) {
    // A value in clear is sealed; a v1 value is opened and sealed again bound to its row; a v2 value stays as it is.
    const bind = bindOf(r);
    const up = (v, f) => {
      if (!secrets.isV1(v)) return secrets.seal(v, f, bind);
      try { return secrets.seal(secrets.open(v, f), f, bind); } catch { return v; } // unreadable with this key: left untouched, the account must be connected again
    };
    const a = up(r.access_token, ACCESS), b = up(r.refresh_token, REFRESH);
    if (a !== r.access_token || b !== r.refresh_token) { run('UPDATE tiktok_accounts SET access_token = ?, refresh_token = ? WHERE id = ? /* every brand */', a, b, r.id); n++; }
  }
  return n ? `TikTok tokens encrypted on ${n} account row${n === 1 ? '' : 's'} (in clear before, or sealed again bound to their row).` : null;
}

// How many stored rows still hold a token in clear (for the doctor: the machine's own check, every brand's rows).
export const tokensInClear = () => all('SELECT access_token, refresh_token FROM tiktok_accounts /* every brand */')
  .filter(r => [r.access_token, r.refresh_token].some(v => v && !secrets.isSealed(v))).length;

// TikTok connects the account logged in on tiktok.com in this browser. A real account replaces the demo one; the other
// real accounts stay connected. Returns the account's row.
export async function exchangeCode(code, { userId = null } = {}) {
  secrets.requireKeyWhenPosting(); // before the code is spent and the demo row deleted: saveTokens would refuse after both
  const t = await call('/v2/oauth/token/', { form: {
    client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, code,
    grant_type: 'authorization_code', redirect_uri: redirectUri(),
  } });
  run(`DELETE FROM tiktok_accounts WHERE brand_id = ? AND mode = 'demo'`, B());
  const id = saveTokens(t, { userId });
  try {
    const u = await userInfo(id);
    run('UPDATE tiktok_accounts SET display_name = ?, avatar_url = ? WHERE id = ? AND brand_id = ?', u.display_name, u.avatar_url, id, B());
  } catch { /* name is cosmetic */ }
  return accountById(id);
}

export async function accessToken(which) {
  const a = resolve(which);
  if (a.mode === 'demo') return 'demo';
  secrets.requireKeyWhenPosting(); // before any refresh call: TikTok rotates the refresh token on use, new tokens could not be stored
  const now = Math.floor(Date.now() / 1000);
  if (a.expires_at - 60 > now) return secrets.open(a.access_token, ACCESS, bindOf(a));
  if (a.refresh_expires_at <= now) throw new TikTokError('The TikTok session expired. Connect the account again.');
  const t = await call('/v2/oauth/token/', { form: {
    client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret,
    grant_type: 'refresh_token', refresh_token: secrets.open(a.refresh_token, REFRESH, bindOf(a)),
  } });
  run('UPDATE tiktok_accounts SET access_token = ?, refresh_token = ?, expires_at = ?, refresh_expires_at = ?, scope = ? WHERE id = ? AND brand_id = ?',
    secrets.seal(t.access_token, ACCESS, bindOf(a)), secrets.seal(t.refresh_token, REFRESH, bindOf(a)), now + Number(t.expires_in), now + Number(t.refresh_expires_in), t.scope || a.scope, a.id, B());
  return t.access_token;
}

// One account: its tokens are revoked and deleted; the row stays, so its drafts and posts still name it. The demo
// account is removed. The other accounts stay connected.
export async function disconnect(which) {
  const a = which && typeof which === 'object' ? accountById(which.id) : which ? accountById(which) : account();
  if (!a) return;
  if (a.mode === 'demo') return run('DELETE FROM tiktok_accounts WHERE id = ? AND brand_id = ?', a.id, B());
  try {
    await call('/v2/oauth/revoke/', { form: {
      client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, token: secrets.open(a.access_token, ACCESS, bindOf(a)),
    } });
  } catch { /* token may already be invalid; we still forget it */ }
  run(`UPDATE tiktok_accounts SET access_token = NULL, refresh_token = NULL, disconnected_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, a.id, B());
}

export function connectDemo() {
  run('DELETE FROM tiktok_accounts WHERE brand_id = ?', B());
  saveTokens({ open_id: 'demo-open-id', access_token: 'demo', refresh_token: 'demo', expires_in: 10 ** 8,
    refresh_expires_in: 10 ** 8, scope: config.tiktok.scopes }, { mode: 'demo', display_name: 'Demo account' });
  if (!one('SELECT id FROM demo_videos WHERE brand_id = ? LIMIT 1', B())) {
    const base = Date.now() - 3 * 86400000;
    // A video id is unique on the whole machine: each brand's demo videos get their own ids (brand 1 keeps the first ones).
    const first = 7000000000000000000n + BigInt(B() - 1) * 1000n;
    ['POV: it is 2am and the fridge is empty', 'The group chat when you ask what we eat', 'Same 3 orders, for 3 months']
      .forEach((t, i) => run('INSERT INTO demo_videos (brand_id, id, title, posted, created_ms) VALUES (?, ?, ?, 1, ?)',
        B(), String(first + BigInt(i)), t, base + i * 3600000));
  }
}

// ---------------------------------------------------------------- Display API
export async function userInfo(which) {
  const token = await accessToken(which);
  if (token === 'demo') return { open_id: 'demo-open-id', display_name: 'Demo account', avatar_url: '' };
  const d = await call('/v2/user/info/?fields=open_id,union_id,avatar_url,display_name', { method: 'GET', token });
  return d.data.user;
}

function demoVideo(v) {
  const h = parseInt(crypto.createHash('sha1').update(v.title).digest('hex').slice(0, 8), 16);
  const minutes = Math.max(0, (Date.now() - v.created_ms) / 60000);
  const views = Math.round(1500 + (h % 1000) + Math.min(minutes, 5000) * 2);
  const shareRate = 0.008 + (h % 32) / 1000;
  return {
    id: v.id, title: v.title, video_description: v.title, create_time: Math.floor(v.created_ms / 1000),
    cover_image_url: faceOf()?.appIcon || undefined, share_url: `https://www.tiktok.com/@demo/video/${v.id}`, duration: 9,
    view_count: views, like_count: Math.round(views * 0.08), comment_count: Math.round(views * 0.01),
    share_count: Math.round(views * shareRate),
  };
}

export async function listVideos(which) {
  const token = await accessToken(which);
  if (token === 'demo') {
    return all('SELECT * FROM demo_videos WHERE brand_id = ? AND posted = 1 ORDER BY created_ms DESC LIMIT 20', B()).map(demoVideo);
  }
  const d = await call(`/v2/video/list/?fields=${VIDEO_FIELDS}`, { token, body: { max_count: 20 } });
  return d.data.videos || [];
}

export async function queryVideos(ids, which) {
  if (!ids.length) return [];
  const token = await accessToken(which);
  if (token === 'demo') {
    return ids.map(id => one('SELECT * FROM demo_videos WHERE id = ? AND brand_id = ?', id, B())).filter(Boolean).map(demoVideo);
  }
  const d = await call(`/v2/video/query/?fields=${VIDEO_FIELDS}`, { token, body: { filters: { video_ids: ids.slice(0, 20) } } });
  return d.data.videos || [];
}

// ---------------------------------------------------------------- Content Posting API: upload to drafts (inbox)
const MB = 1024 * 1024;

export function chunkPlan(size) {
  // TikTok: chunks of 5-64 MB, the last one may be up to 128 MB; files under 64 MB go in one chunk.
  if (size <= 64 * MB) return { chunkSize: size, count: 1 };
  const chunkSize = 10 * MB;
  return { chunkSize, count: Math.floor(size / chunkSize) };
}

// The request body of a direct video post's init call (apart from the call, for a test): post_info carries the creator's
// choices. An inbox draft has none.
export const videoInitBody = ({ size, chunkSize, count, direct = null }) => ({
  ...(direct ? { post_info: {
    title: direct.title, privacy_level: direct.privacy, disable_comment: !direct.allowComment, disable_duet: !direct.allowDuet,
    disable_stitch: !direct.allowStitch, brand_content_toggle: direct.brandedContent, brand_organic_toggle: direct.yourBrand, is_aigc: direct.isAigc,
  } } : {}),
  source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunkSize, total_chunk_count: count },
});

// A video by FILE_UPLOAD: to the inbox as a draft, or posted at once (direct = the creator's choices). Never retried.
export async function uploadVideo(filePath, mime, title, which, direct = null) {
  const token = await accessToken(which);
  const size = fs.statSync(filePath).size;
  if (token === 'demo') {
    const publishId = `demo_pub_${crypto.randomBytes(6).toString('hex')}`;
    run('INSERT INTO demo_videos (brand_id, id, title, publish_id, posted, created_ms) VALUES (?, ?, ?, ?, 0, ?)',
      B(), `71${Date.now()}${crypto.randomInt(100000, 999999)}`, title || 'Draft', publishId, Date.now());
    return publishId;
  }
  const { chunkSize, count } = chunkPlan(size);
  const init = await call(direct ? '/v2/post/publish/video/init/' : '/v2/post/publish/inbox/video/init/', { token, body: videoInitBody({ size, chunkSize, count, direct }) });
  const { publish_id: publishId, upload_url: uploadUrl } = init.data;
  const fd = fs.openSync(filePath, 'r');
  try {
    for (let i = 0; i < count; i++) {
      const start = i * chunkSize;
      const end = i === count - 1 ? size - 1 : start + chunkSize - 1;
      const buf = Buffer.alloc(end - start + 1);
      fs.readSync(fd, buf, 0, buf.length, start);
      const res = await fetch(uploadUrl, { method: 'PUT', body: buf, headers: {
        'Content-Type': mime || 'video/mp4', 'Content-Length': String(buf.length),
        'Content-Range': `bytes ${start}-${end}/${size}`,
      } });
      if (!res.ok) throw new TikTokError(`TikTok upload failed at chunk ${i + 1}/${count}: HTTP ${res.status}`, res.status);
    }
  } finally { fs.closeSync(fd); }
  return publishId;
}

export const uploadDraft = (filePath, mime, title, which) => uploadVideo(filePath, mime, title, which);

export async function publishStatus(publishId, which) {
  const token = await accessToken(which);
  if (token === 'demo') {
    const v = one('SELECT * FROM demo_videos WHERE publish_id = ? AND brand_id = ?', publishId, B());
    if (!v) return { status: 'FAILED', fail_reason: 'unknown' };
    return v.posted ? { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [v.id] } : { status: 'SEND_TO_USER_INBOX' }; // TikTok's spelling
  }
  const d = await call('/v2/post/publish/status/fetch/', { token, body: { publish_id: publishId } });
  return d.data;
}

// Demo only: what a person does in the TikTok app after the draft notification.
export function simulatePost(publishId) {
  const v = one('SELECT * FROM demo_videos WHERE publish_id = ? AND brand_id = ?', publishId, B());
  if (v) run('UPDATE demo_videos SET posted = 1, created_ms = ? WHERE id = ? AND brand_id = ?', Date.now(), v.id, B());
  return v ? v.id : null;
}

// ---------------------------------------------------------------- Content Posting API: photo posts (inbox, or direct)
// Needs video.publish. TikTok answers an error code (e.g. spam_risk_too_many_posts) when the creator cannot post now.
export async function creatorInfo(which) {
  const token = await accessToken(which);
  if (token === 'demo') return { creator_nickname: 'Demo account', privacy_level_options: ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'], comment_disabled: false };
  const d = await call('/v2/post/publish/creator_info/query/', { token, body: {} });
  const c = d.data || {};
  return { ...c, privacy_level_options: Array.isArray(c.privacy_level_options) ? c.privacy_level_options : [] };
}

// The request body for /v2/post/publish/content/init/, apart from the call so a test can check what leaves. `direct` (the
// creator's choices) makes it a direct post; without it the photos go to the inbox.
export const photoInitBody = ({ title, description, imageUrls, isAigc, direct = null }) => ({
  media_type: 'PHOTO', post_mode: direct ? 'DIRECT_POST' : 'MEDIA_UPLOAD', is_aigc: isAigc,
  post_info: { title, description, ...(direct ? {
    privacy_level: direct.privacy, disable_comment: !direct.allowComment, auto_add_music: false,
    brand_content_toggle: direct.brandedContent, brand_organic_toggle: direct.yourBrand,
  } : {}) },
  source_info: { source: 'PULL_FROM_URL', photo_images: imageUrls, photo_cover_index: 0 },
});

// Never retried: a second init could post twice.
export async function initPhotoPost(which, p) {
  const token = await accessToken(which);
  if (token === 'demo') {
    const publishId = `demo_pub_${crypto.randomBytes(6).toString('hex')}`;
    run('INSERT INTO demo_videos (brand_id, id, title, publish_id, posted, created_ms) VALUES (?, ?, ?, ?, 0, ?)',
      B(), `71${Date.now()}${crypto.randomInt(100000, 999999)}`, p.title || 'Draft', publishId, Date.now());
    return publishId;
  }
  const d = await call('/v2/post/publish/content/init/', { token, body: photoInitBody(p) });
  if (!d.data?.publish_id) throw new TikTokError('TikTok returned no publish_id');
  return d.data.publish_id;
}

// Whether the account was granted a scope (the stored scope is split on commas or spaces).
export const hasScope = (which, s) => String(resolve(which).scope || '').split(/[,\s]+/).includes(s);

// ---------------------------------------------------------------- oEmbed (public, no key)
export async function oembed(url) {
  const meta = parseUrl(url);
  if (!config.oembed) return meta;
  try {
    const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return meta;
    const d = await res.json();
    const id = /data-video-id="(\d+)"/.exec(d.html || '')?.[1];
    return { ...meta, title: d.title || meta.title, author_name: d.author_name || meta.author_name,
      author_url: d.author_url || meta.author_url, thumbnail_url: d.thumbnail_url || null, video_id: id || meta.video_id };
  } catch { return meta; }
}

export function parseUrl(url) {
  const handle = /tiktok\.com\/@([^/?#]+)/.exec(url)?.[1];
  const id = /\/video\/(\d+)/.exec(url)?.[1];
  return { title: null, author_name: handle ? `@${handle}` : null, author_url: handle ? `https://www.tiktok.com/@${handle}` : null,
    thumbnail_url: null, video_id: id || null };
}

export const isTikTokUrl = u => /^https:\/\/(www\.|vm\.|vt\.|m\.)?tiktok\.com\//i.test(u);
export const tiktokMode = () => account()?.mode || modes.tiktok;
