// A brand's TikTok for Business connections (the TikTok dashboard, Nov 2026). One row per brand and kind:
//   tiktok_ads       the advertiser token (config: advertiser_ids)
//   tiktok_business  the TikTok accounts the brand authorised (config: one entry per account; secret: JSON of each
//                    account's access and refresh token, by open_id)
// The secret is sealed with the brand and kind in its field name, so a sealed value copied to another brand's row cannot
// be opened. Read by the sign-in routes (routes/connections.js) and the sync jobs. No function here returns a secret
// except secretOf, which is for server code that calls TikTok; its result never goes to a page or a log.
import crypto from 'node:crypto';
import { db, one, all, run } from './db.js';
import { config } from './config.js';
import * as secrets from './secrets.js';

export const KINDS = ['tiktok_ads', 'tiktok_business'];
// A connection with no good pull for this long is shown as stale.
export const STALE_MS = 36 * 60 * 60 * 1000;

db.exec(`CREATE TABLE IF NOT EXISTS brand_connections (
  brand_id INTEGER NOT NULL REFERENCES brands(id), kind TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}', secret TEXT,
  updated_by INTEGER, updated_at TEXT, last_sync_at TEXT, last_ok_at TEXT, last_error TEXT,
  PRIMARY KEY (brand_id, kind))`);

const field = (brandId, kind) => `connection:${brandId}:${kind}`;
const checkKind = kind => { if (!KINDS.includes(kind)) throw new Error(`Unknown connection kind: ${kind}`); };
const parse = s => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };
const iso = () => new Date().toISOString();

// What a page or a job may see: the row without its secret.
function view(r) {
  if (!r) return null;
  const { secret, config: cfg, ...rest } = r;
  return { ...rest, config: parse(cfg), has_secret: Boolean(secret) };
}

// Saves (or replaces) a connection. A new sign-in clears the last error: the next sync tells whether it works.
// `secret` may be a string, or an object (written as JSON). null keeps no secret (a demo connection).
export function saveConnection(brandId, kind, { config: cfg = {}, secret = null } = {}, userId = null) {
  checkKind(kind);
  const plain = secret === null || secret === undefined ? null : typeof secret === 'string' ? secret : JSON.stringify(secret);
  run(`INSERT INTO brand_connections (brand_id, kind, config, secret, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (brand_id, kind) DO UPDATE SET config = excluded.config, secret = excluded.secret, updated_by = excluded.updated_by,
         updated_at = excluded.updated_at, last_error = NULL`,
    Number(brandId), kind, JSON.stringify(cfg), plain === null ? null : secrets.seal(plain, field(brandId, kind)), userId, iso());
  return getConnection(brandId, kind);
}

// One connection without its secret, or null.
export const getConnection = (brandId, kind) => view(one('SELECT * FROM brand_connections WHERE brand_id = ? AND kind = ?', Number(brandId), kind));

// Every connection of the brand without secrets, each with its health.
export const listConnections = (brandId, now = Date.now()) =>
  all('SELECT * FROM brand_connections WHERE brand_id = ? ORDER BY kind', Number(brandId)).map(r => ({ ...view(r), health: health(r, now) }));

// The secret as the string that was saved (for tiktok_business: JSON text), or null. Throws SecretError if it was
// sealed for another brand or kind, or with another key.
export function secretOf(brandId, kind) {
  const r = one('SELECT secret FROM brand_connections WHERE brand_id = ? AND kind = ?', Number(brandId), kind);
  return r?.secret ? secrets.open(r.secret, field(brandId, kind)) : null;
}

// A sync finished: ok clears the error and stamps last_ok_at; a failure keeps last_ok_at and records the reason.
export function recordSync(brandId, kind, { ok, error = null }) {
  const now = iso();
  if (ok) run('UPDATE brand_connections SET last_sync_at = ?, last_ok_at = ?, last_error = NULL WHERE brand_id = ? AND kind = ?', now, now, Number(brandId), kind);
  else run('UPDATE brand_connections SET last_sync_at = ?, last_error = ? WHERE brand_id = ? AND kind = ?', now, String(error || 'The pull failed.').slice(0, 300), Number(brandId), kind);
}

// 'never' (no pull yet) · 'failing' (the last pull failed) · 'stale' (no good pull for 36 h) · 'ok'. `now`: ms or Date.
export function health(conn, now = Date.now()) {
  if (!conn || !conn.last_sync_at) return 'never';
  if (conn.last_error) return 'failing';
  const ok = Date.parse(conn.last_ok_at || '');
  return Number.isFinite(ok) && Number(now instanceof Date ? now.getTime() : now) - ok <= STALE_MS ? 'ok' : 'stale';
}

// ---------------------------------------------------------------- the "state" of a sign-in round trip
// Signed with the session secret, names the brand, the person and the kind, lives 15 minutes and works once (the nonces
// are kept in memory: a restart in the middle of a sign-in only asks the person to start again).
const STATE_TTL_MS = 15 * 60 * 1000;
const open_ = new Map();   // nonce -> expiry
const mac = body => crypto.createHmac('sha256', config.sessionSecret).update(`connection-state\n${body}`).digest('base64url');

export function makeState(brandId, userId, kind, now = Date.now()) {
  for (const [n, exp] of open_) if (exp < now) open_.delete(n);
  const nonce = crypto.randomBytes(16).toString('base64url');
  open_.set(nonce, now + STATE_TTL_MS);
  const body = Buffer.from(JSON.stringify({ b: Number(brandId), u: Number(userId), k: kind, n: nonce })).toString('base64url');
  return `${body}.${mac(body)}`;
}

// { brandId, userId, kind } when the state is genuine, unused and unexpired; else null. Using it spends it.
export function consumeState(state, now = Date.now()) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig) return null;
  const expected = mac(body);
  const a = Buffer.from(sig), b = Buffer.from(expected);   // byte lengths: a multi-byte signature must not throw
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let d;
  try { d = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
  const exp = open_.get(d?.n);
  if (!exp) return null;
  open_.delete(d.n);
  return exp >= now ? { brandId: d.b, userId: d.u, kind: d.k } : null;
}
