// Test people, one per role on brand 1, and signing in as them the way a person does: the email, then the 6-digit code
// that a local copy without email shows on its own page (routes/core.js localCopy), then the session cookie.
// Nobody here has a password. The database is the test's own (ENGINE_DATA_DIR, or a file for a spawned server).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const PEOPLE = {
  owner: { id: 1, email: 'owner@example.com', name: 'Owner One', role: 'owner' },
  editor: { id: 2, email: 'editor@example.com', name: 'Editor Two', role: 'editor' },
  viewer: { id: 3, email: 'viewer@example.com', name: 'Viewer Three', role: 'viewer' },
};
const ADMIN = { id: 4, email: 'admin@example.com', name: 'Admin Four' };
const BRAND = 1;

const fileOf = dbFile => dbFile || path.join(process.env.ENGINE_DATA_DIR, 'engine.db');
function withDb(dbFile, fn) {
  const db = new DatabaseSync(fileOf(dbFile), { timeout: 5000 });
  try { return fn(db); } finally { db.close(); }
}
const cols = db => new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));

// One person, in place: the row with this id is made or brought to these values, so ids stay what the tests expect.
function put(db, p, { platformAdmin = 0 } = {}) {
  const c = cols(db);
  if (db.prepare('SELECT id FROM users WHERE id = ?').get(p.id)) {
    db.prepare('UPDATE users SET name = ?, email = ?, platform_admin = ?, disabled_at = NULL WHERE id = ?').run(p.name, p.email, platformAdmin, p.id);
  } else {
    db.prepare(`INSERT INTO users (id, name, role, api_token, email, platform_admin, created_at) VALUES (?, ?, 'member', ?, ?, ?, CURRENT_TIMESTAMP)`)
      .run(p.id, p.name, crypto.randomBytes(24).toString('base64url'), p.email, platformAdmin);
  }
  db.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, CURRENT_TIMESTAMP) WHERE id = ?').run(p.id);
  if (c.has('onboarded_at')) db.prepare('UPDATE users SET onboarded_at = COALESCE(onboarded_at, CURRENT_TIMESTAMP) WHERE id = ?').run(p.id);
}

function member(db, userId, role) {
  const m = db.prepare('SELECT id FROM memberships WHERE user_id = ? AND brand_id = ?').get(userId, BRAND);
  if (m) db.prepare('UPDATE memberships SET role = ?, removed_at = NULL WHERE id = ?').run(role, m.id);
  else db.prepare('INSERT INTO memberships (user_id, brand_id, role, api_token, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)')
    .run(userId, BRAND, role, crypto.randomBytes(24).toString('base64url'));
}

// The owner, the editor and the viewer of brand 1. Idempotent. `only` limits it to some of them.
export function addPeople(dbFile, { only = Object.keys(PEOPLE) } = {}) {
  withDb(dbFile, db => {
    for (const who of only) { put(db, PEOPLE[who]); member(db, PEOPLE[who].id, PEOPLE[who].role); }
  });
}

// A platform admin with no membership anywhere.
export function addAdmin(dbFile, { id = ADMIN.id, email = ADMIN.email } = {}) {
  withDb(dbFile, db => put(db, { ...ADMIN, id, email }, { platformAdmin: 1 }));
}

// ---------------------------------------------------------------- signing in
const COOKIE = () => process.env.ENGINE_SESSION_COOKIE || 'fm_session';
let ip = 0;
// Each sign-in comes from its own address (X-Forwarded-For, trusted from loopback), so the per-network code limit of
// the sign-in never counts the tests' own sign-ins against each other.
const nextIp = () => { ip++; return `198.18.${Math.floor(ip / 250) % 250}.${(ip % 250) + 1}`; };
const cache = new Map();
// The fetch of the moment this file loads: a test may put its own fake fetch on globalThis later.
const realFetch = globalThis.fetch;

function jar(res, into) {
  for (const c of res.headers.getSetCookie()) {
    const [kv, ...attrs] = c.split(';');
    const k = kv.slice(0, kv.indexOf('=')).trim();
    if (attrs.some(a => /max-age=0/i.test(a.trim()))) into.delete(k); else into.set(k, kv.slice(kv.indexOf('=') + 1));
  }
}
const cookieOf = m => [...m].map(([k, v]) => `${k}=${v}`).join('; ');

// When the page does not show the code (a test whose PUBLIC_BASE_URL is not local, or a second sign-in of one email
// inside the 30 s between two codes), the test does what the email would: it knows the code. A code of its own goes in
// login_codes the way lib/auth.js stores one (an HMAC with the session secret), with the signed "code on its way"
// cookie; the check of the code (POST /login/verify) is the app's own.
const secretOf = dbFile => process.env.SESSION_SECRET || fs.readFileSync(path.join(path.dirname(fileOf(dbFile)), '.session-secret'), 'utf8').trim();
function plantCode(jarMap, email, { next, dbFile }) {
  const secret = secretOf(dbFile);
  const e = String(email).trim().toLowerCase();
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const now = Date.now();
  withDb(dbFile, db => {
    db.prepare('UPDATE login_codes SET used_at = ? WHERE email = ? COLLATE NOCASE AND used_at IS NULL').run(now, e);
    db.prepare(`INSERT INTO login_codes (email, code_hash, purpose, created_at, expires_at) VALUES (?, ?, 'login', ?, ?)`)
      .run(e, crypto.createHmac('sha256', secret).update(`${e}\n${code}`).digest('hex'), now, now + 10 * 60 * 1000);
  });
  const body = Buffer.from(JSON.stringify({ email: e, next: next || '/hub', sentAt: now, exp: now + 15 * 60 * 1000 })).toString('base64url');
  jarMap.set(`${COOKIE()}_code`, `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`);
  return code;
}

// One sign-in by email code, never cached: { cookie, location, setCookies } where location is where the sign-in sent the
// person and setCookies the Set-Cookie headers of that last answer.
// `next` is the page the sign-in form was asked for (the hidden field), as a browser sends it.
export async function codeSignIn(base, email, { next, dbFile } = {}) {
  const from = nextIp();
  const c = new Map();
  const go = async (method, url, form) => {
    const headers = { cookie: cookieOf(c), 'x-forwarded-for': from, accept: 'text/html' };
    let body;
    if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const r = await realFetch(base + url, { method, headers, body, redirect: 'manual' });
    jar(r, c);
    return r;
  };
  await go('POST', '/login/code', { email, ...(next ? { next } : {}) });
  const text = await (await go('GET', '/login?step=code')).text();
  let code = (/so the code is here: <b>(\d{6})<\/b>/.exec(text) || [])[1];
  if (!code) code = plantCode(c, email, { next, dbFile });
  const done = await go('POST', '/login/verify', { code });
  const v = c.get(COOKIE());
  if (!v) throw new Error(`signIn: ${email} got no session (status ${done.status}, to ${done.headers.get('location')})`);
  return { cookie: `${COOKIE()}=${v}`, location: done.headers.get('location'), setCookies: done.headers.getSetCookie() };
}

// The session cookie ("name=value") of a person signed in by email code. The same email in the same server is signed
// in once and the cookie reused (the sign-in allows one code per 30 s and three per 15 minutes for one email).
export async function signInEmail(base, email, { fresh = false, dbFile } = {}) {
  const key = `${base}\n${email}`;
  if (!fresh && cache.has(key)) return cache.get(key);
  const { cookie } = await codeSignIn(base, email, { dbFile });
  cache.set(key, cookie);
  return cookie;
}

// The Cookie header of the owner, editor, viewer or admin of brand 1 (addPeople / addAdmin first).
export const signIn = (base, who, opts) => signInEmail(base, who === 'admin' ? ADMIN.email : PEOPLE[who].email, opts);

// For the tests written when sign-in was a password form (POST /login with uid): the same answer's shape (a 302 whose
// set-cookie is the session), reached by email code. uid 1 is the owner, 2 the editor; any other user gets an email
// of their own if they have none. Makes the owner and editor first when the database has them as the old seed.
export async function loginAs(base, uid, { dbFile, fresh } = {}) {
  const id = Number(uid);
  const who = Object.keys(PEOPLE).find(k => PEOPLE[k].id === id);
  let email;
  if (who && who !== 'viewer') { addPeople(dbFile, { only: [who] }); email = PEOPLE[who].email; }
  else email = withDb(dbFile, db => {
    const u = db.prepare('SELECT id, email FROM users WHERE id = ?').get(id);
    if (!u) throw new Error(`loginAs: no user ${id}`);
    if (u.email) return u.email;
    const e = `user${id}@example.com`;
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(e, id);
    return e;
  });
  const cookie = await signInEmail(base, email, { fresh, dbFile });
  const headers = new Headers({ 'set-cookie': `${cookie}; Path=/; HttpOnly; SameSite=Lax`, location: '/hub' });
  return { status: 302, ok: false, headers, cookie, text: async () => '', json: async () => ({}) };
}

// The two people lib/db.js made on a fresh database before PR4 (no person is made by code now), for the older tests
// that were written against them: user 1, an admin by users.role (so a platform admin: the PR4 grant) and owner of
// brand 1; user 2, its editor. Each membership carries the person's own token, as the brand migration made it. No email.
export function formerSeed(dbFile) {
  withDb(dbFile, db => {
    const c = cols(db);
    for (const [id, name, role, pa, brandRole] of [[1, 'Dumitru', 'admin', 1, 'owner'], [2, 'Alina', 'editor', 0, 'editor']]) {
      if (!db.prepare('SELECT id FROM users WHERE id = ?').get(id)) {
        const tok = crypto.randomBytes(24).toString('base64url');
        db.prepare('INSERT INTO users (id, name, role, api_token) VALUES (?, ?, ?, ?)').run(id, name, role, tok);
        if (c.has('platform_admin')) db.prepare('UPDATE users SET platform_admin = ? WHERE id = ?').run(pa, id);
        if (c.has('onboarded_at')) db.prepare('UPDATE users SET onboarded_at = CURRENT_TIMESTAMP WHERE id = ?').run(id);
        if (!db.prepare('SELECT id FROM memberships WHERE user_id = ? AND brand_id = ?').get(id, BRAND)) {
          db.prepare('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)').run(id, BRAND, brandRole, tok);
        }
      }
    }
  });
}
