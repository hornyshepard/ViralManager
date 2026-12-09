// Undoes PR1f's database steps on a database file (lib/brand-migrate.js undoRefusal), for going back to code from
// before PR1f: the triggers that refuse a row without a brand go, the transitional trigger comes back (a row without a
// brand is brand 1's), and a NOT NULL brand_id gets DEFAULT 1 again (each such table rebuilt with the same rows).
// Stop the app first: an app with PR1f would make the refusal again at its next start.
//
// Run from the engine folder:
//   node scripts/brands-refuse-rollback.js --db <file> --dry-run   lists what it would change; changes nothing
//   node scripts/brands-refuse-rollback.js --db <file> --apply     a backup next to the file first, then the rollback
//
// --db  the database. Required, so the live one is never changed by accident. Try it on a copy first.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { undoRefusal, refusalSteps, rowCounts } from '../lib/brand-migrate.js';

export function run(dbFile, { dryRun = true } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    conn.exec('PRAGMA foreign_keys = ON');
    if (dryRun) return { steps: refusalSteps(conn), backup: null };
    const dir = path.join(path.dirname(path.resolve(dbFile)), 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const backup = path.join(dir, `engine-before-refuse-rollback-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    conn.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
    const before = rowCounts(conn);
    const steps = undoRefusal(conn);
    const after = rowCounts(conn);
    const changed = Object.keys(before).filter(t => before[t] !== after[t]);
    if (changed.length) throw new Error(`Row counts changed in ${changed.join(', ')}. Restore ${backup}.`);
    return { steps, backup };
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
    if (!r.steps.length) console.log('Nothing to undo.');
    else console.log(`${o.dryRun ? 'Would undo' : 'Undid'} ${r.steps.length} step${r.steps.length === 1 ? '' : 's'}:\n  ${r.steps.join('\n  ')}${r.backup ? `\nBackup: ${r.backup}` : ''}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
