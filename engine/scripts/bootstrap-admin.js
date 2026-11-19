// Makes the first platform admin on a database file by hand, the way lib/auth.js bootstrapAdmin does at an Access sign-in:
// a user with this email, named after the part before the @, email counted as checked, platform admin, no brand. For a
// copy with no Access in front (or to try it on a copy first). Nothing happens when a user already has the email.
// No person is made by code anywhere else (PR4).
//
// Run from the engine folder, with the app stopped or on a copy:
//   node scripts/bootstrap-admin.js --email <e> --db <file> --dry-run   says what it would do; changes nothing
//   node scripts/bootstrap-admin.js --email <e> --db <file> --apply     makes the admin
//
// --db is required, so the live database is never changed by accident. The email is never printed back.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const okEmail = v => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

// { id, made }: made is false when a user already has the email (id is theirs) or on a dry run (id null).
export function run(dbFile, email, { dryRun = true, now = Date.now() } = {}) {
  const e = String(email ?? '').trim().toLowerCase();
  if (!okEmail(e)) throw new Error('That is not an email address.');
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}. Start the app once first, so it makes its tables.`);
  const conn = new DatabaseSync(dbFile, { timeout: 5000 });
  try {
    const cols = new Set(conn.prepare('PRAGMA table_info(users)').all().map(c => c.name));
    for (const c of ['email', 'email_verified_at', 'platform_admin', 'created_at']) {
      if (!cols.has(c)) throw new Error(`users.${c} is missing: start the app once on this database first.`);
    }
    const have = conn.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(e);
    if (have) return { id: have.id, made: false, already: true };
    if (dryRun) return { id: null, made: false, already: false };
    const at = new Date(now).toISOString().replace('T', ' ').slice(0, 19);
    const r = conn.prepare(`INSERT INTO users (name, role, api_token, email, email_verified_at, platform_admin, created_at) VALUES (?, 'member', ?, ?, ?, 1, ?)`)
      .run(e.split('@')[0], crypto.randomBytes(24).toString('base64url'), e, at, at);
    return { id: Number(r.lastInsertRowid), made: true, already: false };
  } finally { conn.close(); }
}

export function args(argv) {
  const out = { dryRun: false, apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--apply') out.apply = true;
    else if (a === '--db' || a === '--email') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${a} needs a value.`);
      out[a.slice(2)] = v;
    } else throw new Error(`Unknown option: ${a}`);
  }
  if (out.dryRun === out.apply) throw new Error('Pick one: --dry-run or --apply.');
  if (!out.db) throw new Error('Say which database with --db <file>. Try a copy of the live one first.');
  if (!out.email) throw new Error('Say whom with --email <address>.');
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const o = args(process.argv.slice(2));
    const r = run(path.resolve(o.db), o.email, { dryRun: o.dryRun });
    if (r.already) console.log(`A user already has that email (user ${r.id}). Nothing done.`);
    else if (o.dryRun) console.log('Would make a platform admin with that email. Nothing written.');
    else console.log(`Made user ${r.id}, a platform admin. They sign in with an email code or through Access.`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
