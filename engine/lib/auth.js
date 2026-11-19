import crypto from 'node:crypto';
import { config } from './config.js';
import { db, one, all, run, addColumn, token } from './db.js';
import { accessEmail, HEADER as ACCESS_HEADER } from './access.js';
import { grantPlatformAdmins } from './brand-migrate.js';

// Cookies are per host, not per port: a second copy of the app on localhost needs its own name, or the two log each other out.
const COOKIE = process.env.ENGINE_SESSION_COOKIE || 'fm_session';
const MAX_AGE = 14 * 24 * 3600;

// Sign-in is an email code or Cloudflare Access (PR4): there are no passwords. password_hash and password_set_at stay in
// the table with their data, never read, so going back to the code before PR4 still works (owner's answer 3; the PR
// notes). session_version still ends every session of a person ("Log out everywhere").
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
// Once: every admin by the old users.role becomes a platform admin, so nobody who ran a database loses the admin pages
// with the passwords (scripts/platform-admin-rollback.js takes exactly that back).
for (const id of grantPlatformAdmins(db)) console.log(`[auth] user ${id} (an admin by role) is now a platform admin`);

// One-time login codes. Never the code itself: an HMAC-SHA256 of email + code with SESSION_SECRET. purpose is 'login'
// now, 'join:<invitation id>' from stage S6. Times are milliseconds since 1970, compared in code.
// Sessions: the cookie holds the signed id (sid); the row says who, how (via: code or access; password and shared rows
// from before PR4 stay in the table and no longer sign in) and until when. brand_id stays NULL until stage S3 fills it.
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

// Writes the session cookie: { sid } (and, for a moment, the TikTok OAuth state). A cookie from before stage S2
// ({ uid, via, sv }, no row) is no longer read: that person signs in again.
export function setSession(req, res, data) {
  res.append('Set-Cookie', `${COOKIE}=${seal({ ...data, exp: Date.now() + MAX_AGE * 1000 })}; ${flags()}; Max-Age=${MAX_AGE}`);
}

// What a cookie written again must keep: the session id (the TikTok OAuth round trip).
export const sessionCookie = s => (s?.sid ? { sid: s.sid } : {});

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
// 'code' and 'access' are the person's own login, seen by the rest of the app as via 'own' (requireOwnLogin: approving
// a spend). A row of any other way (password, shared: before PR4) is not a session any more. The way is req.session.method.
const OWN = new Set(['code', 'access']);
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
  if (!s || !OWN.has(s.via)) return null;
  if (now - s.last_seen_at > SEEN_EVERY) run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', now, s.id);
  return s;
}

// Log out of this browser: its row is revoked, its cookie cleared, the Access bridge held back.
export function logout(req, res) {
  if (req.session?.sid) revokeSession(req.session.sid);
  clearSession(res);
  markOut(res);
}

// Never on a request: the password columns stay in the row, unread, and the Shortcut token is read only where the
// person is shown it (ownToken), so no page or answer can carry it by passing req.user along.
const safeUser = user => { const { password_hash, password_set_at, api_token, ...safe } = user; return safe; };

// The person's own Shortcut token (users.api_token), for the pages that show it to them.
export const ownToken = user => (user?.id ? one('SELECT api_token FROM users WHERE id = ?', user.id)?.api_token : null) || '';

// The first platform admin (PR4; no person is made by code). An email listed in PLATFORM_ADMINS (config.platformAdmins)
// that no user has yet, disabled ones included, becomes a user: named after the part before the @ (they can tell the
// admin page another), its email counted as checked (Access checked it), platform admin, no brand. Null when the email is
// not listed or a user already has it, so it happens once per email. Called with an email Access vouched for, and by
// scripts/bootstrap-admin.js.
export function bootstrapAdmin(email, { now = Date.now() } = {}) {
  const e = normEmail(email);
  if (!e || !okEmail(e) || !config.platformAdmins.includes(e)) return null;
  const at = new Date(now).toISOString().replace('T', ' ').slice(0, 19);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (one('SELECT id FROM users WHERE email = ? COLLATE NOCASE', e)) { db.exec('ROLLBACK'); return null; }
    const id = Number(run(`INSERT INTO users (name, role, api_token, email, email_verified_at, platform_admin, created_at) VALUES (?, 'member', ?, ?, ?, 1, ?)`,
      e.split('@')[0], token(), e, at, at).lastInsertRowid);
    db.exec('COMMIT');
    console.log(`[auth] user ${id} is the first platform admin (listed in PLATFORM_ADMINS, came in through Access)`);
    return one('SELECT * FROM users WHERE id = ?', id);
  } catch (err) { if (db.isTransaction) db.exec('ROLLBACK'); throw err; }
}

// The person Access vouches for on this request (a live user, or the first platform admin made now), or null. Used by
// the middleware and the sign-in page. An Access email that is neither makes nobody.
export async function accessUser(req) {
  if (!req.headers[ACCESS_HEADER]) return null;
  const email = await accessEmail(req);
  return liveUserByEmail(email) || bootstrapAdmin(email);
}

// Attaches req.user and req.session on every request. In order: a session row (the cookie's sid, opened by a code or
// Access); the Access bridge (a valid Cf-Access-Jwt-Assertion whose email is a live user opens a session, via 'access'), unless the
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
        req.session = { ...c, sid: row.id, uid: user.id, bid: row.brand_id, method: row.via, via: 'own' };
        req.user = safeUser(user);
      }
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

// Spending and managing people need the person's own login (email code or Access). Every session is one now; the guard
// stays on the paid and people routes so a session of any new kind has to earn it.
export function requireOwnLogin(req, res, next) {
  if (req.user && req.session.via === 'own') return next();
  res.status(403).send('Sign in with your own email code to do this.');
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
