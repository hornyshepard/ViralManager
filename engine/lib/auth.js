import crypto from 'node:crypto';
import { config } from './config.js';
import { one } from './db.js';

// Cookies are per host, not per port: a second copy of the app on localhost needs its own name, or the two log each other out.
const COOKIE = process.env.ENGINE_SESSION_COOKIE || 'fm_session';
const MAX_AGE = 14 * 24 * 3600;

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

export function setSession(req, res, data) {
  const s = { ...data, exp: Date.now() + MAX_AGE * 1000 };
  const body = Buffer.from(JSON.stringify(s)).toString('base64url');
  const secure = config.baseUrl.startsWith('https://') ? '; Secure' : '';
  res.append('Set-Cookie', `${COOKIE}=${body}.${sign(body)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`);
}

export function clearSession(res) {
  res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function checkPassword(given) {
  if (!config.appPassword) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(config.appPassword);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Attaches req.user and req.session on every request.
export function sessionMiddleware(req, res, next) {
  req.session = getSession(req);
  req.user = req.session.uid ? one('SELECT * FROM users WHERE id = ?', req.session.uid) : null;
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

export function bearerUser(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  return m ? one('SELECT * FROM users WHERE api_token = ?', m[1].trim()) : null;
}
