import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { one, run, addColumn } from './db.js';

// Cookies are per host, not per port: a second copy of the app on localhost needs its own name, or the two log each other out.
const COOKIE = process.env.ENGINE_SESSION_COOKIE || 'fm_session';
const MAX_AGE = 14 * 24 * 3600;

// Each person's own password (scrypt with a salt of its own). A session remembers how it was opened ('own' or 'shared')
// and the user's session version: setting a new password raises the version, which ends that person's other sessions.
addColumn('users', 'password_hash', 'TEXT');
addColumn('users', 'password_set_at', 'TEXT');
addColumn('users', 'session_version', 'INTEGER NOT NULL DEFAULT 0');

const sign = v => crypto.createHmac('sha256', config.sessionSecret).update(v).digest('base64url');

export function readCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('='))
    .filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

export function getSession(req) {
  const c = readCookies(req)[COOKIE];
  if (!c) return {};
  const [body, sig] = c.split('.');
  if (!body || !sig) return {};
  const expected = sign(body);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return {};
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString());
    return s.exp > Date.now() ? s : {};
  } catch { return {}; }
}

// HttpOnly always; Secure when the public address is https. SameSite=Lax, not Strict: TikTok's OAuth callback is a
// top-level link back from tiktok.com and must carry the cookie. Lax still keeps it off cross-site form posts.
const flags = () => `Path=/; HttpOnly; SameSite=Lax${config.baseUrl.startsWith('https://') ? '; Secure' : ''}`;

export function setSession(req, res, data) {
  const s = { ...data, exp: Date.now() + MAX_AGE * 1000 };
  const body = Buffer.from(JSON.stringify(s)).toString('base64url');
  res.append('Set-Cookie', `${COOKIE}=${body}.${sign(body)}; ${flags()}; Max-Age=${MAX_AGE}`);
}

export function clearSession(res) {
  res.append('Set-Cookie', `${COOKIE}=; ${flags()}; Max-Age=0`);
}

// ---------------------------------------------------------------- passwords
// scrypt N=2^15, r=8, p=1: about 32 MB and a few tens of milliseconds per check. The parameters are stored with the
// hash, so they can be raised later without breaking the old ones.
const scrypt = promisify(crypto.scrypt);
const PARAMS = { N: 2 ** 15, r: 8, p: 1 };
const KEYLEN = 64;
export const PASSWORD_MIN = 10;

export function passwordProblem(pw) {
  const s = String(pw ?? '');
  if (s.length < PASSWORD_MIN) return `A password needs at least ${PASSWORD_MIN} characters.`;
  if (s.length > 200) return 'A password can have at most 200 characters.';
  return null;
}

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(String(pw), salt, KEYLEN, { ...PARAMS, maxmem: 64 * 1024 * 1024 });
  return `scrypt:${Math.log2(PARAMS.N)}:${PARAMS.r}:${PARAMS.p}:${salt.toString('base64url')}:${hash.toString('base64url')}`;
}

export async function verifyPassword(pw, stored) {
  const [kind, logN, r, p, salt, hash] = String(stored || '').split(':');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64url');
  const got = await scrypt(String(pw), Buffer.from(salt, 'base64url'), want.length,
    { N: 2 ** Number(logN), r: Number(r), p: Number(p), maxmem: 256 * 1024 * 1024 }).catch(() => null);
  return Boolean(got) && got.length === want.length && crypto.timingSafeEqual(got, want);
}

// Sets a person's own password and ends their other sessions. Returns the new session version.
export async function setPassword(userId, pw) {
  const problem = passwordProblem(pw);
  if (problem) throw new Error(problem);
  run(`UPDATE users SET password_hash = ?, password_set_at = CURRENT_TIMESTAMP, session_version = session_version + 1 WHERE id = ?`,
    await hashPassword(pw), Number(userId));
  return one('SELECT session_version FROM users WHERE id = ?', Number(userId))?.session_version ?? 0;
}

// The shared password works only while it is on and set, and only for someone who has no password of their own.
export const sharedPasswordOn = () => config.sharedPassword && Boolean(config.appPassword);
const sharedFor = user => sharedPasswordOn() && !user.password_hash;

export function checkPassword(given) {
  if (!config.appPassword) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(config.appPassword);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// How a login opens: 'own', 'shared' or null (refused).
export async function verifyLogin(user, given) {
  if (!user) return null;
  if (user.password_hash) return (await verifyPassword(given, user.password_hash)) ? 'own' : null;
  return sharedFor(user) && checkPassword(given) ? 'shared' : null;
}

export const sessionFor = (user, via) => ({ uid: user.id, via, sv: user.session_version || 0 });

// A cookie from before own passwords has no "via": it was opened with the shared password.
function stillValid(s, user) {
  if ((s.sv || 0) !== (user.session_version || 0)) return false;
  return (s.via || 'shared') === 'own' ? Boolean(user.password_hash) : sharedFor(user);
}

// Attaches req.user and req.session on every request.
export function sessionMiddleware(req, res, next) {
  req.session = getSession(req);
  const user = req.session.uid ? one('SELECT * FROM users WHERE id = ?', req.session.uid) : null;
  if (user && stillValid(req.session, user)) {
    const { password_hash, ...safe } = user;
    req.user = { ...safe, hasPassword: Boolean(password_hash) };
  } else req.user = null;
  next();
}

export function requireUser(req, res, next) {
  if (req.user) return next();
  res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

export function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next();
  res.status(403).send('Only Dumitru (brand) can do this.');
}

// Spending and managing people need a session opened with the person's own password, not the shared one.
export function requireOwnLogin(req, res, next) {
  if (req.user && req.session.via === 'own') return next();
  res.status(403).send('Log in with your own password to do this. Set it under Account → Password, then log in again.');
}

export function bearerUser(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  return m ? one('SELECT id, name, role FROM users WHERE api_token = ?', m[1].trim()) : null;
}
