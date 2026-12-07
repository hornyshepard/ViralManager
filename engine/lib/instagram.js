// Instagram posting through the Instagram API with Instagram Login (graph.instagram.com; system/INSTAGRAM.md).
// The same shape as lib/tiktok.js: an authorize URL, a code exchange, stored sealed tokens, a client for the posting calls.
//   connect:  authorizeUrl -> person signs in at Instagram -> exchangeCode: code -> short token -> long token (60 days)
//             -> user info (id, username, account_type) -> a row in instagram_accounts, linked to a social_accounts row.
//   refresh:  a long token is renewed in the last 7 days of its life (and only once it is 24 hours old), by liveToken
//             before every send, or by refreshDue() for a job; a token that ran out cannot be renewed: connect again.
//   publish:  sendInstagram() makes a media container (REELS, IMAGE, or CAROUSEL with children), polls it until FINISHED
//             (bounded), then media_publish. It returns { externalId, permalink } or throws an InstagramError. The error
//             says `uncertain` when the post may exist anyway (the answer to media_publish never arrived, or was a 5xx):
//             the caller must look before it sends again.
// Every call takes an injected fetch ({ fetch }, default the global one), so the tests never reach Meta. No function here
// puts a token in a message, a URL it logs, or an error.
// Not wired into lib/publish.js or the scheduler: the queue calls sendInstagram when it is ready for it.
import { db, one, all, run, addColumn } from './db.js';
import { B } from './brand-context.js';
import { config, instagramRedirectUri } from './config.js';
import * as secrets from './secrets.js';
import * as social from './social-accounts.js';

const AUTHORIZE = 'https://www.instagram.com/oauth/authorize';
const TOKEN_URL = 'https://api.instagram.com/oauth/access_token';
const GRAPH = 'https://graph.instagram.com';
const VERSION = 'v23.0';
export const SCOPES = 'instagram_business_basic,instagram_business_content_publish';

const DAY = 86400;
// A long token lives 60 days. It can be renewed once it is a day old and not yet expired; we renew in its last 7 days.
export const REFRESH_WINDOW_S = 7 * DAY;
export const MIN_AGE_FOR_REFRESH_S = DAY;
const CAPTION_MAX = 2200;
const CAROUSEL_MAX = 10;

db.exec(`CREATE TABLE IF NOT EXISTS instagram_accounts (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), ig_user_id TEXT NOT NULL, username TEXT,
  account_type TEXT, access_token TEXT, expires_at INTEGER, token_issued_at INTEGER, scope TEXT, added_by INTEGER,
  connected_at TEXT DEFAULT CURRENT_TIMESTAMP, disconnected_at TEXT, refresh_error TEXT)`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS instagram_accounts_user ON instagram_accounts (brand_id, ig_user_id)');
// The Vetto account (social_accounts) a connection posts for. The platform column is already 'instagram' there.
addColumn('social_accounts', 'instagram_account_id', 'INTEGER');

const FIELD = 'instagram.access_token';
// What a sealed token is bound to (lib/secrets.js, enc:v2): the row's brand and Instagram user.
const bindOf = row => `${row.brand_id}:${row.ig_user_id}`;

// ---------------------------------------------------------------- errors
// `uncertain`: the outcome is unknown, the post may exist. `reconnect`: the person must connect the account again.
// `transient`: nothing was wrong with the request itself (no answer, 5xx, rate limit): trying again later may work.
export class InstagramError extends Error {
  constructor(message, { uncertain = false, reconnect = false, transient = false, code = null, status = null } = {}) {
    super(message);
    this.name = 'InstagramError';
    Object.assign(this, { uncertain, reconnect, transient, code, status });
  }
}

const RECONNECT = 'Instagram no longer accepts this connection. Connect the account again on the Connect page.';
// Instagram's error subcodes and codes in plain words; anything else keeps Instagram's own sentence.
const BY_SUBCODE = {
  2207003: 'Instagram could not download the file from our media address in time. Try again.',
  2207001: 'Instagram had a server error while making the post. Try again later.',
  2207020: 'The post was prepared too long ago and expired. Send it again.',
  2207023: 'Instagram does not accept this kind of media here.',
  2207026: 'Instagram does not accept this video format. Use MP4 (H.264 video, AAC audio).',
  2207027: 'Instagram was not done preparing the media. Try again in a minute.',
  2207032: 'Instagram could not create the post. Try again.',
  2207042: 'This account reached Instagram’s limit of posts for 24 hours.',
  2207050: 'Instagram restricted this account, so it cannot post now.',
};
function reasonOf(data, status) {
  const e = data?.error || {};
  const code = Number(e.code) || null;
  const sub = Number(e.error_subcode) || null;
  if (code === 190 || status === 401) return { message: RECONNECT, reconnect: true, code };
  if (code === 4 || code === 17 || code === 32 || code === 613) return { message: 'Instagram says there were too many requests. Try again in a while.', transient: true, code };
  if (code === 9 || code === 10 || code === 200) return { message: sub && BY_SUBCODE[sub] ? BY_SUBCODE[sub] : 'The Instagram account is not allowed to post this (a permission is missing, or the account is not a Business or Creator account).', code };
  if (sub && BY_SUBCODE[sub]) return { message: BY_SUBCODE[sub], code };
  const text = String(e.error_user_msg || e.message || data?.error_message || data?.error_description || `HTTP ${status}`).replace(/access_token=[^\s&]+/g, 'access_token=…').slice(0, 200);
  return { message: `Instagram: ${text}`, code };
}

// One call. A GET carries the token in the query, a POST in its form body; the URL never reaches an error message.
// `afterPublish`: a call that may have made the post (media_publish): when it gets no answer or a 5xx, the error is uncertain.
async function call(url, { method = 'GET', params = {}, token, fetch: f = globalThis.fetch, afterPublish = false } = {}) {
  const all_ = { ...params, ...(token ? { access_token: token } : {}) };
  let res, data;
  try {
    if (method === 'GET') res = await f(`${url}?${new URLSearchParams(all_)}`, { signal: AbortSignal.timeout(20000) });
    else res = await f(url, { method, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(all_), signal: AbortSignal.timeout(20000) });
    data = await res.json().catch(() => ({}));
  } catch {
    throw new InstagramError('Instagram did not answer in time. Try again in a minute.', { transient: true, uncertain: afterPublish });
  }
  if (res.status >= 500) throw new InstagramError('Instagram had a server error. Try again in a minute.', { transient: true, uncertain: afterPublish, status: res.status });
  if (!res.ok || data.error || data.error_type || data.error_message) {
    const r = reasonOf(data, res.status);
    throw new InstagramError(r.message, { reconnect: Boolean(r.reconnect), transient: Boolean(r.transient), code: r.code, status: res.status });
  }
  return data;
}

// ---------------------------------------------------------------- OAuth
export const authorizeUrl = state => `${AUTHORIZE}?${new URLSearchParams({
  client_id: config.instagram.appId, redirect_uri: instagramRedirectUri(), response_type: 'code', scope: SCOPES, state,
})}`;

// Who the token belongs to: { id, username, accountType }.
export async function userInfo(token, opts = {}) {
  const d = await call(`${GRAPH}/${VERSION}/me`, { params: { fields: 'user_id,username,account_type' }, token, fetch: opts.fetch });
  const id = String(d.user_id || d.id || '');
  if (!id) throw new InstagramError('Instagram did not say whose account this is. Try again.');
  return { id, username: d.username ? String(d.username) : null, accountType: d.account_type ? String(d.account_type) : null };
}

// The sign-in code -> a short token (1 hour) -> a long one (60 days) -> who it is.
// Returns { igUserId, username, accountType, token, expiresAt (epoch seconds), scope }.
export async function exchangeToken(code, opts = {}) {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const clean = String(code || '').replace(/#_$/, '');   // Instagram appends "#_" to the code
  const short = await call(TOKEN_URL, { method: 'POST', fetch: opts.fetch, params: {
    client_id: config.instagram.appId, client_secret: config.instagram.appSecret, grant_type: 'authorization_code',
    redirect_uri: instagramRedirectUri(), code: clean,
  } });
  const first = Array.isArray(short.data) ? short.data[0] : short;   // older answers wrap it in data[]
  if (!first?.access_token) throw new InstagramError('Instagram sent no access token. Start again.');
  const long = await call(`${GRAPH}/access_token`, { fetch: opts.fetch, params: {
    grant_type: 'ig_exchange_token', client_secret: config.instagram.appSecret,
  }, token: first.access_token });
  if (!long.access_token) throw new InstagramError('Instagram sent no long-lived token. Start again.');
  const who = await userInfo(long.access_token, opts);
  return {
    igUserId: who.id, username: who.username, accountType: who.accountType, token: long.access_token,
    expiresAt: now + Number(long.expires_in || 60 * DAY), scope: Array.isArray(first.permissions) ? first.permissions.join(',') : String(first.permissions || SCOPES),
  };
}

// Renews a long token: { token, expiresAt }.
export async function refreshToken(token, opts = {}) {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const d = await call(`${GRAPH}/refresh_access_token`, { fetch: opts.fetch, params: { grant_type: 'ig_refresh_token' }, token });
  if (!d.access_token) throw new InstagramError('Instagram sent no renewed token.');
  return { token: d.access_token, expiresAt: now + Number(d.expires_in || 60 * DAY) };
}

// 'ok' | 'due' (renew now) | 'expired' (cannot be renewed: connect again). Epoch seconds in the row, `now` in ms.
export function refreshState(row, now = Date.now()) {
  const t = Math.floor(now / 1000);
  const exp = Number(row?.expires_at);
  if (!Number.isFinite(exp) || exp <= t) return 'expired';
  const issued = Number(row.token_issued_at) || 0;
  return exp - t <= REFRESH_WINDOW_S && t - issued >= MIN_AGE_FOR_REFRESH_S ? 'due' : 'ok';
}

// ---------------------------------------------------------------- the stored connections
// Every call that takes a row acts inside that row's brand (its brand_id), and the rows are read for the current brand.
export const accounts = () => all('SELECT * FROM instagram_accounts WHERE brand_id = ? AND disconnected_at IS NULL ORDER BY id', B());
export const accountById = id => (id ? one('SELECT * FROM instagram_accounts WHERE id = ? AND brand_id = ? AND disconnected_at IS NULL', Number(id), B()) || null : null);
export const knownAccount = id => (id ? one('SELECT * FROM instagram_accounts WHERE id = ? AND brand_id = ?', Number(id), B()) || null : null);
// The connection of a Vetto account (social_accounts.id), while it is connected; the queue uses it to find the sender's account.
export function forSocialAccount(socialId) {
  const s = social.get(socialId);
  return s?.platform === 'instagram' && s.instagram_account_id ? accountById(s.instagram_account_id) : null;
}
// The secrets still missing (names only), so a page can say which one to set. Empty: the feature is on.
export const missingSecrets = () => [['INSTAGRAM_APP_ID', config.instagram.appId], ['INSTAGRAM_APP_SECRET', config.instagram.appSecret]].filter(x => !x[1]).map(x => x[0]);
// The Vetto account (social_accounts) a connection posts for, or null.
export const socialOf = row => one('SELECT * FROM social_accounts WHERE instagram_account_id = ? AND brand_id = ? ORDER BY archived_at IS NOT NULL, id LIMIT 1', row.id, B()) || null;

// A new row, or the same Instagram user's row again (its token is replaced and it is connected again). Returns the row's id.
export function saveConnection(t, { userId = null, now = Date.now() } = {}) {
  secrets.requireKeyWhenPosting();
  const issued = Math.floor(now / 1000);
  const sealed = secrets.seal(t.token, FIELD, `${B()}:${t.igUserId}`);
  const same = one('SELECT id FROM instagram_accounts WHERE brand_id = ? AND ig_user_id = ?', B(), t.igUserId);
  if (same) {
    run(`UPDATE instagram_accounts SET username = ?, account_type = ?, access_token = ?, expires_at = ?, token_issued_at = ?, scope = ?,
         disconnected_at = NULL, refresh_error = NULL, connected_at = CURRENT_TIMESTAMP, added_by = COALESCE(?, added_by) WHERE id = ? AND brand_id = ?`,
    t.username, t.accountType, sealed, t.expiresAt, issued, t.scope || SCOPES, userId, same.id, B());
    return same.id;
  }
  return Number(run(`INSERT INTO instagram_accounts (brand_id, ig_user_id, username, account_type, access_token, expires_at, token_issued_at, scope, added_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), t.igUserId, t.username, t.accountType, sealed, t.expiresAt, issued, t.scope || SCOPES, userId).lastInsertRowid);
}

// The Vetto account the connection posts for: the one with its @handle, or a new one. Returns { id } or { error } (the
// handle belongs to another brand's account): the connection still works, it only has no Vetto account yet.
export function linkAccount(row, userId = null) {
  const handle = row.username ? row.username.toLowerCase() : null;
  try {
    let a = handle ? social.byHandle('instagram', handle) : null;
    if (a?.archived_at) throw new Error(`@${handle} is the archived account "${a.name}". Restore it on the Accounts page first.`);
    if (!a) a = social.get(social.add({ name: row.username || `Instagram ${row.ig_user_id}`, platform: 'instagram', handle }, userId));
    run('UPDATE social_accounts SET instagram_account_id = ? WHERE id = ? AND brand_id = ?', row.id, a.id, B());
    return { id: a.id };
  } catch (e) { return { error: e.message }; }
}

// The whole sign-in return: code -> tokens -> row -> Vetto account. Returns the row, with `link` ({ id } or { error }).
export async function connect(code, { userId = null, ...opts } = {}) {
  secrets.requireKeyWhenPosting();   // before the code is spent: saving would refuse after it
  const t = await exchangeToken(code, opts);
  const id = saveConnection(t, { userId, now: opts.now });
  const row = knownAccount(id);
  return { ...row, link: linkAccount(row, userId) };
}

// Disconnect: the token is deleted. The row stays (its Vetto account, posts and name keep pointing to it), and connecting the
// same Instagram user again picks it up.
export const disconnect = row => run('UPDATE instagram_accounts SET access_token = NULL, expires_at = NULL, disconnected_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', row.id, row.brand_id);

// The row's token in clear, renewed first when it is in its last 7 days. A failed renewal is kept on the row and the
// token still valid is used. An expired token cannot be used: the error says to connect again.
export async function liveToken(row, opts = {}) {
  const now = opts.now ?? Date.now();
  const stored = one('SELECT * FROM instagram_accounts WHERE id = ? AND brand_id = ?', row.id, row.brand_id);
  if (!stored || stored.disconnected_at || !stored.access_token) throw new InstagramError('That Instagram account is not connected. Connect it again on the Connect page.', { reconnect: true });
  const state = refreshState(stored, now);
  if (state === 'expired') throw new InstagramError('The Instagram connection ran out (a token lasts 60 days). Connect the account again on the Connect page.', { reconnect: true });
  let token = secrets.open(stored.access_token, FIELD, bindOf(stored));
  if (state === 'due') {
    try {
      const r = await refreshToken(token, opts);
      token = r.token;
      run('UPDATE instagram_accounts SET access_token = ?, expires_at = ?, token_issued_at = ?, refresh_error = NULL WHERE id = ? AND brand_id = ?',
        secrets.seal(r.token, FIELD, bindOf(stored)), r.expiresAt, Math.floor(now / 1000), stored.id, stored.brand_id);
    } catch (e) {
      run('UPDATE instagram_accounts SET refresh_error = ? WHERE id = ? AND brand_id = ?', String(e.message).slice(0, 200), stored.id, stored.brand_id);
    }
  }
  return token;
}

// Renews every connected account (any brand) whose token is due: for a job that runs once a day. Returns { renewed, failed }.
export async function refreshDue(opts = {}) {
  let renewed = 0, failed = 0;
  for (const r of all('SELECT * FROM instagram_accounts WHERE disconnected_at IS NULL AND access_token IS NOT NULL /* every brand */')) {
    if (refreshState(r, opts.now ?? Date.now()) !== 'due') continue;
    await liveToken(r, opts).catch(() => {});
    const after = one('SELECT refresh_error FROM instagram_accounts WHERE id = ? AND brand_id = ?', r.id, r.brand_id);
    if (after?.refresh_error) failed++; else renewed++;
  }
  return { renewed, failed };
}

// ---------------------------------------------------------------- publishing
// { used, total } of the posts made in the last 24 hours (Instagram allows 100 through the API), or null when it cannot be read.
export async function publishingLimit(row, opts = {}) {
  try {
    const token = await liveToken(row, opts);
    const d = await call(`${GRAPH}/${VERSION}/${row.ig_user_id}/content_publishing_limit`, { params: { fields: 'quota_usage,config' }, token, fetch: opts.fetch });
    const x = d.data?.[0];
    return x ? { used: Number(x.quota_usage ?? 0), total: Number(x.config?.quota_total ?? 100) } : null;
  } catch { return null; }
}

const isVideo = url => /\.(mp4|mov)(\?|#|$)/i.test(String(url));

async function waitFinished(id, token, opts) {
  const sleep = opts.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const polls = opts.maxPolls ?? 36;
  let last = null;
  for (let i = 0; i < polls; i++) {
    try {
      const d = await call(`${GRAPH}/${VERSION}/${id}`, { params: { fields: 'status_code,status' }, token, fetch: opts.fetch });
      if (d.status_code === 'FINISHED') return;
      if (d.status_code === 'ERROR' || d.status_code === 'EXPIRED') {
        const why = d.status_code === 'EXPIRED' ? 'It waited too long and expired.' : String(d.status || '').replace(/\s+/g, ' ').slice(0, 160);
        throw new InstagramError(`Instagram could not process the media.${why ? ` ${why}` : ''}`, { code: d.status_code });
      }
      last = null;
    } catch (e) {
      if (!e.transient) throw e;   // a real answer that says no ends the wait; a missing answer is tried again
      last = e;
    }
    await sleep(opts.pollMs ?? 5000);
  }
  throw last || new InstagramError('Instagram is still processing the media after a long wait. Check the account before sending again.', { transient: true });
}

// What a send may carry: a Reel (one video), an image (one), or a carousel (2 to 10 images or videos).
async function makeContainer({ kind, urls, caption }, row, token, opts) {
  const base = `${GRAPH}/${VERSION}/${row.ig_user_id}/media`;
  const post = params => call(base, { method: 'POST', params, token, fetch: opts.fetch });
  const withCaption = p => (caption ? { ...p, caption } : p);
  if (kind === 'reel') return (await post(withCaption({ media_type: 'REELS', video_url: urls[0] }))).id;
  if (kind === 'image') return (await post(withCaption({ image_url: urls[0] }))).id;
  const children = [];
  for (const u of urls) {
    const c = (await post(isVideo(u) ? { media_type: 'VIDEO', video_url: u, is_carousel_item: 'true' } : { image_url: u, is_carousel_item: 'true' })).id;
    if (!c) throw new InstagramError('Instagram gave no id for a carousel item.');
    children.push(c);
  }
  for (const c of children) await waitFinished(c, token, opts);
  return (await post(withCaption({ media_type: 'CAROUSEL', children: children.join(',') }))).id;
}

// Posts to one connected account. kind: 'reel' | 'image' | 'carousel'. mediaUrls: public https addresses Instagram pulls
// from (the media host, cloudflare/src/media-host.js). accountId: the instagram_accounts id of the current brand.
// Returns { externalId, permalink }. Throws InstagramError; `uncertain` is true only when media_publish was called and
// its outcome is unknown. `opts`: { fetch, sleep, now, pollMs, maxPolls } for the tests.
export async function sendInstagram({ accountId, kind, mediaUrls, caption = '' } = {}, opts = {}) {
  const urls = Array.isArray(mediaUrls) ? mediaUrls.map(String) : [];
  const [min, max] = kind === 'carousel' ? [2, CAROUSEL_MAX] : [1, 1];
  if (!['reel', 'image', 'carousel'].includes(kind)) throw new InstagramError('An Instagram post is a reel, an image or a carousel.');
  if (urls.length < min || urls.length > max) throw new InstagramError(kind === 'carousel' ? `A carousel has 2 to ${CAROUSEL_MAX} items.` : `A ${kind} has exactly one file.`);
  if (urls.some(u => !/^https:\/\//i.test(u))) throw new InstagramError('Instagram pulls media from a public https address.');
  if (kind === 'reel' && !isVideo(urls[0])) throw new InstagramError('A reel needs a video file (.mp4).');
  if (String(caption).length > CAPTION_MAX) throw new InstagramError(`An Instagram caption is up to ${CAPTION_MAX} characters.`);
  const row = accountById(accountId);
  if (!row) throw new InstagramError('That Instagram account is not connected. Connect it again on the Connect page.', { reconnect: true });
  const token = await liveToken(row, opts);
  const limit = await publishingLimit(row, opts);
  if (limit && limit.used >= limit.total) throw new InstagramError('This account reached Instagram’s limit of posts for 24 hours. Try again later.', { transient: true });

  const creation = await makeContainer({ kind, urls, caption: String(caption) }, row, token, opts);
  if (!creation) throw new InstagramError('Instagram gave no id for the post. Try again.');
  await waitFinished(creation, token, opts);

  // From here on the post may exist even if this call says otherwise.
  const pub = await call(`${GRAPH}/${VERSION}/${row.ig_user_id}/media_publish`, { method: 'POST', params: { creation_id: creation }, token, fetch: opts.fetch, afterPublish: true });
  if (!pub.id) throw new InstagramError('Instagram did not say whether the post went out. Check the account before sending again.', { uncertain: true });
  let permalink = null;
  try { permalink = (await call(`${GRAPH}/${VERSION}/${pub.id}`, { params: { fields: 'permalink' }, token, fetch: opts.fetch })).permalink || null; } catch { /* the post is out; its link is a nicety */ }
  return { externalId: String(pub.id), permalink };
}
