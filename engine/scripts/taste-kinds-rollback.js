// Undoes PR5's taste kind rename on a database file (lib/brand-migrate.js renameTasteKinds), for going back to code from
// before PR5: every reason under a new kind goes back to its old one. Stop the app first: an app with PR5 would rename
// them again at its next start.
//
// Run from the engine folder:
//   node scripts/taste-kinds-rollback.js --db <file> --dry-run   counts the rows it would change; changes nothing
//   node scripts/taste-kinds-rollback.js --db <file> --apply     a backup next to the file first, then the rollback
//
// --db  the database. Required, so the live one is never changed by accident. Try it on a copy first.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { OLD_KINDS, renameTasteKinds } from '../lib/brand-migrate.js';

const BACK = Object.fromEntries(Object.entries(OLD_KINDS).map(([from, to]) => [to, from]));

export function run(dbFile, { dryRun = true } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    const kinds = Object.keys(BACK);
    const rows = Number(conn.prepare(`SELECT COUNT(*) AS n FROM taste_reasons WHERE /* every brand */ kind IN (${kinds.map(() => '?').join(', ')})`).get(...kinds).n);
    if (dryRun || !rows) return { rows, changed: 0, backup: null };
    const dir = path.join(path.dirname(path.resolve(dbFile)), 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const backup = path.join(dir, `engine-before-taste-kinds-rollback-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    conn.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
    return { rows, changed: renameTasteKinds(conn, BACK), backup };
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
    const r = run(path.resolve(o.db), { dryRun: o.dryRun });
    const n = o.dryRun ? r.rows : r.changed;
    if (!r.rows) console.log('Nothing to undo.');
    else console.log(`${o.dryRun ? 'Would change' : 'Changed'} ${n} row${n === 1 ? '' : 's'} back to the old taste kind.${r.backup ? `\nBackup: ${r.backup}` : ''}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
