// The brands migration (lib/brand-migrate.js migrateBrands) on a database file, by hand: to try it on a copy of the live
// database before a deploy runs it at start. PR1f adds its last steps: the triggers that refuse a row without a brand,
// and brand_id without a default (DEFAULT 1), each such table rebuilt with the same rows.
//
// Run from the engine folder:
//   node scripts/brands-migrate.js --db <copy.db> --dry-run   lists what it would change; changes nothing
//   node scripts/brands-migrate.js --db <copy.db> --apply     a backup next to the file first, then the migration
//
// --db  the database. Required, so the live one is never changed by accident. Try it on a copy first.
// It checks the row counts of every table and SQLite's integrity check, and stops on any difference.
// Undo: scripts/brands-refuse-rollback.js, or the backup it makes.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { migrateBrands, pending } from '../lib/brand-migrate.js';

export function run(dbFile, { dryRun = true, log = console.log } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    conn.exec('PRAGMA foreign_keys = ON');
    if (dryRun) return { steps: pending(conn), ran: false };
    return migrateBrands(conn, { backupDir: path.join(path.dirname(path.resolve(dbFile)), 'backups'), log });
  } finally { conn.close(); }
}

function args(argv) {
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
    const r = run(path.resolve(o.db), { dryRun: o.dryRun, log: (...a) => console.log('[brands]', ...a) });
    if (o.dryRun) console.log(r.steps.length ? `Would do ${r.steps.length} step${r.steps.length === 1 ? '' : 's'}:\n  ${r.steps.join('\n  ')}` : 'Nothing to do.');
    else console.log(r.ran ? `Done: ${r.steps.length} steps. Backup: ${r.backup}` : 'Nothing to do.');
  } catch (e) { console.error(e.message); process.exit(1); }
}
