import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { db, one, all, run, addColumn } from './db.js';
import { accessEmail, HEADER as ACCESS_HEADER } from './access.js';

// Cookies are per host, not per port: a second copy of the app on localhost needs its own name, or the two log each other out.
const COOKIE = process.env.ENGINE_SESSION_COOKIE || 'fm_session';
const MAX_AGE = 14 * 24 * 3600;

// Each person's own password (scrypt with a salt of its own). A session remembers how it was opened ('own' or 'shared')
// and the user's session version: setting a new password raises the version, which ends that person's other sessions.
addColumn('users', 'password_hash', 'TEXT');
addColumn('users', 'password_set_at', 'TEXT');
addColumn('users', 'session_version', 'INTEGER NOT NULL DEFAULT 0');

// ---------------------------------------------------------------- users: email, admin, dates (stage S2)
// The login is an email (.claude/board/PLAN-CONTURI-BRANDURI.md 1.1). addColumn cannot add UNIQUE, so a unique index
// does it; it is made again on every start, so a rebuild of the users table (stage S1) cannot lose it. Emails are kept
// in lower case. created_at has no default: SQLite cannot add a column with CURRENT_TIMESTAMP; new rows set it.
addColumn('users', 'email', 'TEXT');
addColumn('users', 'email_verified_at', 'TEXT');
addColumn('users', 'platform_admin', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'created_at', 'TEXT');
addColumn('users', 'last_login_at', 'TEXT');
addColumn('users', 'disabled_at', 'TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users (email COLLATE NOCASE)');

// One-time login codes. Never the code itself: an HMAC-SHA256 of email + code with SESSION_SECRET. purpose is 'login'
// now, 'join:<invitation id>' from stage S6. Times are milliseconds since 1970, compared in code.
// Sessions: the cookie holds the signed id (sid); the row says who, how (via: code, access, password, shared) and until
// when. brand_id stays NULL until stage S3 fills it.
db.exec(`
CREATE TABLE IF NOT EXISTS login_codes (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, purpose TEXT NOT NULL DEFAULT 'login',
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at INTEGER, ip TEXT
);
CREATE INDEX IF NOT EXISTS login_codes_email ON login_codes (email COLLATE NOCASE, created_at);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), brand_id INTEGER, via TEXT NOT NULL,
  created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER,
  ip TEXT, user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
`);

export const normEmail = v => String(v ?? '').trim().toLowerCase();
export const okEmail = v => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
// A person who may sign in: the email is theirs and they are not disabled.
export const liveUserByEmail = email => (email ? one('SELECT * FROM users WHERE email = ? COLLATE NOCASE AND disabled_at IS NULL', normEmail(email)) : null) || null;

// ---------------------------------------------------------------- cookies
const sign = v => crypto.createHmac('sha256', config.sessionSecret).update(v).digest('base64url');

export function readCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('='))
    .filter(p => p[0]).map(([k, ...v]) => { try { return [k, decodeURIComponent(v.join('='))]; } catch { return [k, '']; } }));
}

// A signed value, base64url(JSON).signature: the session cookie and the short "code on its way" cookie.
const seal = data => { const body = Buffer.from(JSON.stringify(data)).toString('base64url'); return `${body}.${sign(body)}`; };
function unseal(c) {
  if (!c) return {};
  const [body, sig] = c.split('.');
  if (!body || !sig) return {};
  const expected = sign(body);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return {};
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString());
    return s && s.exp > Date.now() ? s : {};
  } catch { return {}; }
}

export const getSession = req => unseal(readCookies(req)[COOKIE]);

// HttpOnly always; Secure when the public address is https. SameSite=Lax, not Strict: TikTok's OAuth callback is a
// top-level link back from tiktok.com and must carry the cookie. Lax still keeps it off cross-site form posts.
const flags = () => `Path=/; HttpOnly; SameSite=Lax${config.baseUrl.startsWith('https://') ? '; Secure' : ''}`;

// Writes the session cookie. Since stage S2 it holds { sid } (and, for a moment, the TikTok OAuth state). A cookie
// written before ({ uid, via, sv }, no row) is still read until it expires, so nobody is logged out by the deploy.
export function setSession(req, res, data) {
  res.append('Set-Cookie', `${COOKIE}=${seal({ ...data, exp: Date.now() + MAX_AGE * 1000 })}; ${flags()}; Max-Age=${MAX_AGE}`);
}

// What a cookie written again must keep: the session id, or an old cookie's own fields (the TikTok OAuth round trip).
export const sessionCookie = s => (s?.sid ? { sid: s.sid } : { uid: s?.uid, via: s?.via, sv: s?.sv });

export function clearSession(res) {
  res.append('Set-Cookie', `${COOKIE}=; ${flags()}; Max-Age=0`);
}

// The email a code was just sent to, while the code step is open: in a signed cookie, never in the address.
const PENDING = `${COOKIE}_code`;
const PENDING_AGE = 15 * 60;
export const getPending = req => unseal(readCookies(req)[PENDING]);
export function setPending(res, data) {
  res.append('Set-Cookie', `${PENDING}=${seal({ ...data, exp: Date.now() + PENDING_AGE * 1000 })}; ${flags()}; Max-Age=${PENDING_AGE}`);
}
export const clearPending = res => res.append('Set-Cookie', `${PENDING}=; ${flags()}; Max-Age=0`);

// After "Log out", Access would sign the person straight back in: this cookie (until the browser closes) holds the
// bridge back until they sign in again (with a code, or "Continue" on the sign-in page).
const OUT = `${COOKIE}_out`;
export const signedOut = req => readCookies(req)[OUT] === '1';
const markOut = res => res.append('Set-Cookie', `${OUT}=1; ${flags()}`);
const clearOut = res => res.append('Set-Cookie', `${OUT}=; ${flags()}; Max-Age=0`);

// ---------------------------------------------------------------- sessions (table)
// 'code', 'access' and 'password' are the person's own login, so the rest of the app sees them as via 'own'
// (requireOwnLogin: approving a spend); 'shared' stays 'shared'. The real way is req.session.method.
const OWN = new Set(['code', 'access', 'password']);
const SEEN_EVERY = 5 * 60 * 1000;

export function openSession(req, res, user, via) {
  const id = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  run(`INSERT INTO sessions (id, user_id, brand_id, via, created_at, last_seen_at, expires_at, ip, user_agent) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
    id, user.id, via, now, now, now + MAX_AGE * 1000, String(req.ip || '').slice(0, 64), String(req.headers['user-agent'] || '').slice(0, 300));
  run('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', user.id);
  setSession(req, res, { sid: id });
  clearOut(res);
  return id;
}

export const revokeSession = sid => run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', Date.now(), String(sid)).changes;

// Ends every session of a person: the rows, and the old cookies (through the session version).
export function revokeAllSessions(userId) {
  const n = run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', Date.now(), Number(userId)).changes;
  run('UPDATE users SET session_version = session_version + 1 WHERE id = ?', Number(userId));
  return n;
}

export const liveSessions = userId => all(`SELECT id, via, created_at, last_seen_at, expires_at, ip, user_agent FROM sessions
  WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC`, Number(userId), Date.now());

function fromTable(sid) {
  const now = Date.now();
  const s = one('SELECT * FROM sessions WHERE id = ? AND revoked_at IS NULL AND expires_at > ?', String(sid), now);
  if (!s) return null;
  if (now - s.last_seen_at > SEEN_EVERY) run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', now, s.id);
  return s;
}

// Log out of this browser: its row is revoked, its cookie cleared, the Access bridge held back.
export function logout(req, res) {
  if (req.session?.sid) revokeSession(req.session.sid);
  clearSession(res);
  markOut(res);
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

// Sets a person's own password and ends their other sessions (rows and old cookies). Returns the new session version.
export async function setPassword(userId, pw) {
  const problem = passwordProblem(pw);
  if (problem) throw new Error(problem);
  run(`UPDATE users SET password_hash = ?, password_set_at = CURRENT_TIMESTAMP WHERE id = ?`, await hashPassword(pw), Number(userId));
  revokeAllSessions(userId);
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

// How a password login opens: 'own', 'shared' or null (refused). A disabled person never logs in.
export async function verifyLogin(user, given) {
  if (!user || user.disabled_at) return null;
  if (user.password_hash) return (await verifyPassword(given, user.password_hash)) ? 'own' : null;
  return sharedFor(user) && checkPassword(given) ? 'shared' : null;
}

// An old cookie (before stage S2): { uid, via, sv }. Still read until it expires; nothing writes one any more.
export const sessionFor = (user, via) => ({ uid: user.id, via, sv: user.session_version || 0 });

// A cookie from before own passwords has no "via": it was opened with the shared password.
function stillValid(s, user) {
  if ((s.sv || 0) !== (user.session_version || 0)) return false;
  return (s.via || 'shared') === 'own' ? Boolean(user.password_hash) : sharedFor(user);
}

const safeUser = user => { const { password_hash, ...safe } = user; return { ...safe, hasPassword: Boolean(password_hash) }; };

// The person Access vouches for on this request (a live user), or null. Used by the middleware and the sign-in page.
export async function accessUser(req) {
  if (!req.headers[ACCESS_HEADER]) return null;
  return liveUserByEmail(await accessEmail(req));
}

// Attaches req.user and req.session on every request. In order: a session row (the cookie's sid); an old cookie; the
// Access bridge (a valid Cf-Access-Jwt-Assertion whose email is a live user opens a session, via 'access'), unless the
// person logged out in this browser.
export async function sessionMiddleware(req, res, next) {
  try {
    const c = getSession(req);
    req.session = c;
    req.user = null;
    if (c.sid) {
      const row = fromTable(c.sid);
      const user = row ? one('SELECT * FROM users WHERE id = ? AND disabled_at IS NULL', row.user_id) : null;
      if (user) {
        req.session = { ...c, sid: row.id, uid: user.id, bid: row.brand_id, method: row.via, via: OWN.has(row.via) ? 'own' : 'shared' };
        req.user = safeUser(user);
      }
    } else if (c.uid) {
      const user = one('SELECT * FROM users WHERE id = ? AND disabled_at IS NULL', c.uid);
      if (user && stillValid(c, user)) { req.session = { ...c, method: c.via === 'own' ? 'password' : 'shared' }; req.user = safeUser(user); }
    }
    if (!req.user && !signedOut(req)) {
      const user = await accessUser(req);
      if (user) {
        const sid = openSession(req, res, user, 'access');
        req.session = { sid, uid: user.id, bid: null, method: 'access', via: 'own' };
        req.user = safeUser(user);
      }
    }
    next();
  } catch (e) { next(e); }
}

export function requireUser(req, res, next) {
  if (req.user) return next();
  res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

// A Vetto admin, for the machine's own pages (people's passwords, the doctor, the spaces): not for a brand's money.
export function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next();
  res.status(403).send('Only a Vetto admin can do this.');
}

// The brand's owner, or a member the owner named as an approver (req.membership, lib/brand-request.js): spending, public
// posts, characters and people, and the brand's own decisions. A Vetto admin outside the brand does not pass.
export const APPROVER_ONLY = 'Only this brand\'s owner, or an approver the owner named, can do this.';
export function requireApprover(req, res, next) {
  const m = req.membership;
  if (m && m.role !== 'staff' && m.role !== 'viewer' && m.approver) return next();
  res.status(403).send(APPROVER_ONLY);
}
// The brand's owner or an editor (req.membership): its Brain and its rules. A viewer reads only.
export function requireEditor(req, res, next) {
  if (['owner', 'editor'].includes(req.membership?.role)) return next();
  res.status(403).send('Only this brand\'s owner or an editor can do this.');
}
// The brand's owner only: the caps and who approves.
export function requireOwner(req, res, next) {
  if (req.membership?.role === 'owner') return next();
  res.status(403).send('Only this brand\'s owner can do this.');
}

// Spending and managing people need the person's own login (email code, Access or own password), not the shared password.
export function requireOwnLogin(req, res, next) {
  if (req.user && req.session.via === 'own') return next();
  res.status(403).send('Sign in with your own email code (or your own password) to do this, not the team\'s shared password.');
}

export function bearerUser(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  return m ? one('SELECT id, name, role FROM users WHERE api_token = ? AND disabled_at IS NULL', m[1].trim()) : null;
}

// ---------------------------------------------------------------- email codes (stage S2)
// 6 digits; one live code per email (a new one ends the old); 10 minutes; 5 tries, then the code is dead. The rate
// limits (3 per email per 15 minutes, 10 per address per hour, a new code after 30 s) sit on the routes (routes/core.js).
export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_TRIES = 5;
export const RESEND_MS = 30 * 1000;
const KEEP_MS = 7 * 24 * 3600 * 1000;

export const codeHash = (email, code) => crypto.createHmac('sha256', config.sessionSecret).update(`${normEmail(email)}\n${code}`).digest('hex');
export const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

// Makes a code for a live user's email and returns it (the caller emails it), or null when the email has no live user:
// unknown emails get nothing (sign-up is by invitation, stage S6), disabled people neither.
export function issueCode(email, { ip = null, now = Date.now() } = {}) {
  const e = normEmail(email);
  if (!liveUserByEmail(e)) return null;
  return storeCode(e, 'login', ip, now);
}

// A code for an open invitation (stage S6: 'join:<invitation id>'), sent to the invitation's own email whether or not
// it has an account yet. The caller checks the invitation first (lib/invitations.js).
export const issueJoinCode = (email, invitationId, { ip = null, now = Date.now() } = {}) =>
  storeCode(normEmail(email), `join:${Number(invitationId)}`, ip, now);

// A code for sign-up from the chat (the Vetto MCP, 3 Dec 2026; system/LENS-MCP.md): any email, with or without an
// account. The caller makes the account after the right code (lib/api-keys.js signUp).
export const issueSignupCode = (email, { ip = null, now = Date.now() } = {}) => storeCode(normEmail(email), 'api-signup', ip, now);
export const checkSignupCode = (email, typed, { now = Date.now() } = {}) => useCode(normEmail(email), typed, 'api-signup', now);

function storeCode(e, purpose, ip, now) {
  const code = newCode();
  run('UPDATE login_codes SET used_at = ? WHERE email = ? COLLATE NOCASE AND used_at IS NULL', now, e);
  run(`INSERT INTO login_codes (email, code_hash, purpose, created_at, expires_at, ip) VALUES (?, ?, ?, ?, ?, ?)`,
    e, codeHash(e, code), purpose, now, now + CODE_TTL_MS, ip ? String(ip).slice(0, 64) : null);
  return code;
}

export const WRONG_CODE = 'That code does not work. Check the latest email from Vetto, or send a new code.';

// Checks a typed code. { user } when it works, { error } otherwise: the same words whatever went wrong, so a wrong
// code, an old one and an unknown email look alike. Every try counts; the fifth wrong one ends the code.
export function checkCode(email, typed, { now = Date.now() } = {}) {
  const e = normEmail(email);
  if (!useCode(e, typed, 'login', now)) return { error: WRONG_CODE };
  const user = liveUserByEmail(e);
  if (!user) return { error: WRONG_CODE };   // disabled between the code and the try
  run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, CURRENT_TIMESTAMP) WHERE id = ?', user.id);
  return { user };
}

// The same check for a join code: true when the typed code is the live one for this invitation. The account is made
// by the caller (lib/invitations.js acceptInvitation).
export const checkJoinCode = (email, typed, invitationId, { now = Date.now() } = {}) =>
  useCode(normEmail(email), typed, `join:${Number(invitationId)}`, now);

// The live code of this purpose for this email: counts the try, ends the code when it works or on the fifth wrong one.
function useCode(e, typed, purpose, now) {
  const digits = String(typed ?? '').replace(/\D/g, '');
  const row = one(`SELECT * FROM login_codes WHERE email = ? COLLATE NOCASE AND purpose = ? AND used_at IS NULL AND expires_at > ? AND attempts < ?
    ORDER BY id DESC LIMIT 1`, e, purpose, now, CODE_TRIES);
  if (!row) return false;
  run('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?', row.id);
  const want = Buffer.from(row.code_hash, 'hex');
  const got = Buffer.from(codeHash(e, digits.length === 6 ? digits : '-'), 'hex');
  if (digits.length !== 6 || !crypto.timingSafeEqual(want, got)) {
    if (row.attempts + 1 >= CODE_TRIES) run('UPDATE login_codes SET used_at = ? WHERE id = ?', now, row.id);
    return false;
  }
  run('UPDATE login_codes SET used_at = ? WHERE id = ?', now, row.id);
  return true;
}

// The scheduler's clean-up: codes older than 7 days, and sessions that ended (revoked or expired) more than 7 days ago.
export function pruneAuth(now = Date.now()) {
  const codes = run('DELETE FROM login_codes WHERE created_at < ?', now - KEEP_MS).changes;
  const sessions = run('DELETE FROM sessions WHERE COALESCE(revoked_at, expires_at) < ?', now - KEEP_MS).changes;
  return { codes, sessions };
}
