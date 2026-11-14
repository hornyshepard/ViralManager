// The Cloudflare Access bridge (PLAN-CONTURI-BRANDURI.md section 5; decision of 3 Nov 2026: Access stays, the engine
// reads its email, so one login). Access lets a person through after its own email code and adds a signed header to
// every request: Cf-Access-Jwt-Assertion, a JWT (RS256) with the person's email. The Worker passes every header on to
// the container (cloudflare/src/engine-fetch.js, forwarded()).
//
// Checked here, with node:crypto only: the signature against the team's public keys (fetched from the certs address,
// kept for an hour, fetched again for a key id we do not know, at most once a minute), the algorithm, the audience tag of
// the Access application (ACCESS_AUD, one per environment; several may be given, separated by commas), the issuer and
// the expiry. Without ACCESS_AUD the bridge is off and the header is ignored.
import crypto from 'node:crypto';

const TEAM = () => (process.env.ACCESS_TEAM_DOMAIN || 'https://flumeai.cloudflareaccess.com').replace(/\/$/, '');
const CERTS = () => process.env.ACCESS_CERTS_URL || `${TEAM()}/cdn-cgi/access/certs`;
export const audiences = () => String(process.env.ACCESS_AUD || '').split(',').map(s => s.trim()).filter(Boolean);
export const accessOn = () => audiences().length > 0;
export const HEADER = 'cf-access-jwt-assertion';

const KEEP_MS = 60 * 60 * 1000;
const RETRY_MS = 60 * 1000;
let cache = { keys: new Map(), at: 0, tried: 0 };

// For tests: forget the keys, or hand in a set of JWKs directly.
export function resetKeys(jwks = null) {
  cache = { keys: new Map(), at: 0, tried: 0 };
  if (jwks) load(jwks, Date.now());
}

function load(jwks, now) {
  const keys = new Map();
  for (const k of jwks?.keys || []) {
    if (k.kty !== 'RSA' || !k.kid) continue;
    try { keys.set(k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })); } catch { /* a key we cannot read is skipped */ }
  }
  cache = { keys, at: now, tried: now };
}

async function keyFor(kid) {
  const now = Date.now();
  const fresh = now - cache.at < KEEP_MS;
  if (fresh && cache.keys.has(kid)) return cache.keys.get(kid);
  if (now - cache.tried < RETRY_MS && cache.keys.size) return cache.keys.get(kid) || null;
  cache.tried = now;
  try {
    const r = await fetch(CERTS(), { signal: AbortSignal.timeout(5000) });
    if (r.ok) load(await r.json(), now);
  } catch (e) { console.error(`[access] could not read the certs: ${e.message}`); }
  return cache.keys.get(kid) || null;
}

const part = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

// The verified email (lower case) of an Access JWT, or null. `why` collects the reason a token was refused (tests, logs).
export async function verifyAccessJwt(token, { now = Date.now(), why = null } = {}) {
  const no = reason => { if (why) why.reason = reason; return null; };
  if (!accessOn()) return no('ACCESS_AUD is not set');
  const bits = String(token || '').split('.');
  if (bits.length !== 3) return no('not a JWT');
  let head, claims;
  try { head = part(bits[0]); claims = part(bits[1]); } catch { return no('unreadable'); }
  if (head.alg !== 'RS256' || !head.kid) return no('wrong algorithm');
  const key = await keyFor(head.kid);
  if (!key) return no('unknown key');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${bits[0]}.${bits[1]}`), key, Buffer.from(bits[2], 'base64url'));
  if (!ok) return no('bad signature');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.some(a => audiences().includes(a))) return no('wrong audience');
  if (claims.iss && claims.iss.replace(/\/$/, '') !== TEAM()) return no('wrong issuer');
  const sec = Math.floor(now / 1000);
  if (typeof claims.exp !== 'number' || claims.exp <= sec) return no('expired');
  if (typeof claims.nbf === 'number' && claims.nbf > sec + 60) return no('not yet valid');
  const email = String(claims.email || '').trim().toLowerCase();
  return email || no('no email');
}

// The email Access vouches for on this request, or null.
export async function accessEmail(req, opts) {
  const token = req.headers[HEADER];
  return token ? verifyAccessJwt(token, opts) : null;
}
