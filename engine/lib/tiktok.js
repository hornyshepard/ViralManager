// TikTok integration. Real mode uses the official Login Kit, Display API and Content Posting API (upload to drafts).
// Demo mode simulates the same calls so the whole flow can be tested before any app approval.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { config, modes, redirectUri } from './config.js';
import { db, one, run, all } from './db.js';
import * as secrets from './secrets.js';

const API = 'https://open.tiktokapis.com';
const VIDEO_FIELDS = 'id,title,video_description,create_time,cover_image_url,share_url,duration,view_count,like_count,comment_count,share_count';

db.exec(`CREATE TABLE IF NOT EXISTS demo_videos (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, publish_id TEXT, posted INTEGER NOT NULL DEFAULT 0,
  created_ms INTEGER NOT NULL
)`);

// The row as stored: with ENGINE_SECRET_KEY set, its tokens are sealed (lib/secrets.js) and only read where a call needs them.
export const account = () => one('SELECT * FROM tiktok_accounts ORDER BY id DESC LIMIT 1');
const ACCESS = 'tiktok.access_token';
const REFRESH = 'tiktok.refresh_token';

export class TikTokError extends Error {}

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
    throw new TikTokError(`TikTok: ${msg}${err?.log_id ? ` (log ${err.log_id})` : ''}`);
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

function saveTokens(t, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  run(`INSERT INTO tiktok_accounts (mode, open_id, display_name, avatar_url, access_token, refresh_token,
       expires_at, refresh_expires_at, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    extra.mode || 'real', t.open_id, extra.display_name || null, extra.avatar_url || null, secrets.seal(t.access_token, ACCESS),
    secrets.seal(t.refresh_token, REFRESH), now + Number(t.expires_in || 0), now + Number(t.refresh_expires_in || 0), t.scope || '');
}

// Tokens written before ENGINE_SECRET_KEY was set are sealed at start-up. Without the key nothing changes and the
// log says the tokens are in clear. Returns the line for the start-up log, or null when there is nothing to say.
export function sealStoredTokens() {
  const status = secrets.keyStatus();
  if (status === 'invalid') return 'ENGINE_SECRET_KEY is set but is not 32 bytes in base64, so TikTok cannot be connected. Make one with: openssl rand -base64 32';
  if (status === 'missing') return 'WARNING: ENGINE_SECRET_KEY is not set, so the TikTok tokens are stored in clear. Set it before the app is public (system/DEPLOY.md).';
  let n = 0;
  for (const r of all('SELECT id, access_token, refresh_token FROM tiktok_accounts')) {
    const a = secrets.seal(r.access_token, ACCESS), b = secrets.seal(r.refresh_token, REFRESH);
    if (a !== r.access_token || b !== r.refresh_token) { run('UPDATE tiktok_accounts SET access_token = ?, refresh_token = ? WHERE id = ?', a, b, r.id); n++; }
  }
  return n ? `TikTok tokens encrypted on ${n} account row${n === 1 ? '' : 's'} that were in clear.` : null;
}

// How many stored rows still hold a token in clear (for the doctor).
export const tokensInClear = () => all('SELECT access_token, refresh_token FROM tiktok_accounts')
  .filter(r => [r.access_token, r.refresh_token].some(v => v && !secrets.isSealed(v))).length;

export async function exchangeCode(code) {
  const t = await call('/v2/oauth/token/', { form: {
    client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, code,
    grant_type: 'authorization_code', redirect_uri: redirectUri(),
  } });
  saveTokens(t);
  try {
    const u = await userInfo();
    run('UPDATE tiktok_accounts SET display_name = ?, avatar_url = ? WHERE id = ?', u.display_name, u.avatar_url, account().id);
  } catch { /* name is cosmetic */ }
}

async function accessToken() {
  const a = account();
  if (!a) throw new TikTokError('No TikTok account connected.');
  if (a.mode === 'demo') return 'demo';
  const now = Math.floor(Date.now() / 1000);
  if (a.expires_at - 60 > now) return secrets.open(a.access_token, ACCESS);
  if (a.refresh_expires_at <= now) throw new TikTokError('The TikTok session expired. Connect the account again.');
  const t = await call('/v2/oauth/token/', { form: {
    client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret,
    grant_type: 'refresh_token', refresh_token: secrets.open(a.refresh_token, REFRESH),
  } });
  run('UPDATE tiktok_accounts SET access_token = ?, refresh_token = ?, expires_at = ?, refresh_expires_at = ?, scope = ? WHERE id = ?',
    secrets.seal(t.access_token, ACCESS), secrets.seal(t.refresh_token, REFRESH), now + Number(t.expires_in), now + Number(t.refresh_expires_in), t.scope || a.scope, a.id);
  return t.access_token;
}

export async function disconnect() {
  const a = account();
  if (a && a.mode === 'real') {
    try {
      await call('/v2/oauth/revoke/', { form: {
        client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, token: secrets.open(a.access_token, ACCESS),
      } });
    } catch { /* token may already be invalid; we still forget it */ }
  }
  run('DELETE FROM tiktok_accounts');
}

export function connectDemo() {
  run('DELETE FROM tiktok_accounts');
  saveTokens({ open_id: 'demo-open-id', access_token: 'demo', refresh_token: 'demo', expires_in: 10 ** 8,
    refresh_expires_in: 10 ** 8, scope: config.tiktok.scopes }, { mode: 'demo', display_name: 'Demo account' });
  if (!one('SELECT id FROM demo_videos LIMIT 1')) {
    const base = Date.now() - 3 * 86400000;
    ['POV: it is 2am and the fridge is empty', 'The group chat when you ask what we eat', 'Same 3 orders, for 3 months']
      .forEach((t, i) => run('INSERT INTO demo_videos (id, title, posted, created_ms) VALUES (?, ?, 1, ?)',
        String(7000000000000000000n + BigInt(i)), t, base + i * 3600000));
  }
}

// ---------------------------------------------------------------- Display API
export async function userInfo() {
  const token = await accessToken();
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
    cover_image_url: '/static/feedme/app-icon.png', share_url: `https://www.tiktok.com/@demo/video/${v.id}`, duration: 9,
    view_count: views, like_count: Math.round(views * 0.08), comment_count: Math.round(views * 0.01),
    share_count: Math.round(views * shareRate),
  };
}

export async function listVideos() {
  const token = await accessToken();
  if (token === 'demo') {
    return all('SELECT * FROM demo_videos WHERE posted = 1 ORDER BY created_ms DESC LIMIT 20').map(demoVideo);
  }
  const d = await call(`/v2/video/list/?fields=${VIDEO_FIELDS}`, { token, body: { max_count: 20 } });
  return d.data.videos || [];
}

export async function queryVideos(ids) {
  if (!ids.length) return [];
  const token = await accessToken();
  if (token === 'demo') {
    return ids.map(id => one('SELECT * FROM demo_videos WHERE id = ?', id)).filter(Boolean).map(demoVideo);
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

export async function uploadDraft(filePath, mime, title) {
  const token = await accessToken();
  const size = fs.statSync(filePath).size;
  if (token === 'demo') {
    const publishId = `demo_pub_${crypto.randomBytes(6).toString('hex')}`;
    run('INSERT INTO demo_videos (id, title, publish_id, posted, created_ms) VALUES (?, ?, ?, 0, ?)',
      `71${Date.now()}${crypto.randomInt(100000, 999999)}`, title || 'Draft', publishId, Date.now());
    return publishId;
  }
  const { chunkSize, count } = chunkPlan(size);
  const init = await call('/v2/post/publish/inbox/video/init/', { token, body: {
    source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunkSize, total_chunk_count: count },
  } });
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
      if (!res.ok) throw new TikTokError(`TikTok upload failed at chunk ${i + 1}/${count}: HTTP ${res.status}`);
    }
  } finally { fs.closeSync(fd); }
  return publishId;
}

export async function publishStatus(publishId) {
  const token = await accessToken();
  if (token === 'demo') {
    const v = one('SELECT * FROM demo_videos WHERE publish_id = ?', publishId);
    if (!v) return { status: 'FAILED', fail_reason: 'unknown' };
    return v.posted ? { status: 'PUBLISH_COMPLETE' } : { status: 'SEND_TO_USER_INBOX' };
  }
  const d = await call('/v2/post/publish/status/fetch/', { token, body: { publish_id: publishId } });
  return d.data;
}

// Demo only: what Alina does in the TikTok app after the draft notification.
export function simulatePost(publishId) {
  const v = one('SELECT * FROM demo_videos WHERE publish_id = ?', publishId);
  if (v) run('UPDATE demo_videos SET posted = 1, created_ms = ? WHERE id = ?', Date.now(), v.id);
  return v ? v.id : null;
}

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
