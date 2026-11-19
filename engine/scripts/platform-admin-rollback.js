// Undoes PR4's one-shot grant on a database file (lib/brand-migrate.js grantPlatformAdmins): the users it made platform
// admins (because their users.role was 'admin') go back to platform_admin = 0, and its settings row goes. A platform
// admin from before the grant, or one made later by hand, is not touched. For going back to code from before PR4,
// together with the code (passwords were never deleted: the old sign-in works again).
// Stop the app first: an app with PR4 would make the grant again at its next start.
//
// Run from the engine folder:
//   node scripts/platform-admin-rollback.js --db <file> --dry-run   lists the users it would change; changes nothing
//   node scripts/platform-admin-rollback.js --db <file> --apply     a backup next to the file first, then the rollback
//
// --db  the database. Required, so the live one is never changed by accident. Try it on a copy first.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { ADMIN_GRANT_KEY } from '../lib/brand-migrate.js';

// { ids, backup }: the users given platform_admin by the grant that still have it.
export function run(dbFile, { dryRun = true } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    const hasSettings = conn.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settings'`).get();
    const row = hasSettings ? conn.prepare('SELECT value FROM settings WHERE key = ?').get(ADMIN_GRANT_KEY) : null;
    if (!row) return { ids: [], backup: null };
    const given = (JSON.parse(row.value).ids || []).map(Number);
    const ids = given.filter(id => conn.prepare('SELECT 1 FROM users WHERE id = ? AND platform_admin = 1').get(id));
    if (dryRun) return { ids, backup: null };
    const dir = path.join(path.dirname(path.resolve(dbFile)), 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const backup = path.join(dir, `engine-before-admin-rollback-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    conn.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
    conn.exec('BEGIN IMMEDIATE');
    try {
      const take = conn.prepare('UPDATE users SET platform_admin = 0 WHERE id = ?');
      for (const id of ids) take.run(id);
      conn.prepare('DELETE FROM settings WHERE key = ?').run(ADMIN_GRANT_KEY);
      conn.exec('COMMIT');
    } catch (e) { if (conn.isTransaction) conn.exec('ROLLBACK'); throw e; }
    return { ids, backup };
  } finally { conn.close(); }
}

export function args(argv) {
  const out = { dryRun: false, apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--apply') out.apply = true;
    else if (a === '--db') { out.db = argv[++i]; if (!out.db || out.db.startsWith('--')) throw new Error('--db needs a value.'); }
    else throw new Error(`Unknown option: ${a}`);
  }
  if (out.dryRun === out.apply) throw new Error('Pick one: --dry-run or --apply.');
  if (!out.db) throw new Error('Say which database with --db <file>. Try a copy of the live one first.');
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const o = args(process.argv.slice(2));
    const r = run(path.resolve(o.db), { dryRun: o.dryRun });
    if (!r.ids.length) console.log('Nothing to undo.');
    else console.log(`${o.dryRun ? 'Would take' : 'Took'} platform admin back from user${r.ids.length === 1 ? '' : 's'} ${r.ids.join(', ')}.${r.backup ? `\nBackup: ${r.backup}` : ''}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
