// Brand 1's kit (scripts/brand1-kit.js) into its database, by hand: to try it on a copy of the live database before a deploy.
// lib/brand-migrate.js runs the same import at start once per KIT_FIELDS_VERSION, fields mode (fills what is empty); this script
// runs it on demand (no version check) and can also replace the groups.
//
// Run from the engine folder:
//   node scripts/brand1-import.js --db <copy.db> --dry-run    lists the groups it would write; changes nothing (the default)
//   node scripts/brand1-import.js --db <copy.db> --apply     writes (replaces) the 16 kit groups of brand 1
//   node scripts/brand1-import.js --db <copy.db> --mode=fields [--dry-run]  fills only the empty fields, as the start does
//   node scripts/brand1-import.js --db <copy.db> --rollback  deletes the kit:* rows of brand 1 and nothing else
//                                                            (add --dry-run to only count them)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
// brand-kit-write.js, not brand-kit-store.js: the store imports lib/db.js, which opens ENGINE_DATA_DIR/engine.db and runs the start
// migration on it, so a dry run against that file would write.
import { importKit, removeKit } from '../lib/brand-kit-write.js';
import { BRAND1_KIT } from './brand1-kit.js';

export function run(dbFile, { dryRun = true, rollback = false, mode = 'replace' } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    conn.exec('PRAGMA foreign_keys = ON');
    if (!conn.prepare('SELECT 1 FROM brands WHERE id = 1').get()) throw new Error('Brand 1 is not in this database.');
    if (rollback) {
      const n = Number(conn.prepare(`SELECT COUNT(*) AS n FROM brand_settings WHERE brand_id = 1 AND key LIKE 'kit:%'`).get().n);
      return { removed: dryRun ? n : removeKit(conn, 1), dryRun };
    }
    return { ...importKit(conn, 1, BRAND1_KIT, { dryRun, mode }), dryRun };
  } finally { conn.close(); }
}

function args(argv) {
  const out = { dryRun: false, apply: false, rollback: false, mode: 'replace' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--apply') out.apply = true;
    else if (a === '--rollback') out.rollback = true;
    else if (a === '--mode=fields') out.mode = 'fields';
    else if (a === '--db') { out.db = argv[++i]; if (!out.db || out.db.startsWith('--')) throw new Error('--db needs a value.'); }
    else throw new Error(`Unknown option: ${a}`);
  }
  if (out.apply && out.rollback) throw new Error('Pick one: --apply or --rollback.');
  if (out.apply && out.dryRun) throw new Error('Pick one: --dry-run or --apply.');
  if (out.mode === 'fields' && (out.apply || out.rollback)) throw new Error('--mode=fields writes by itself; use it alone or with --dry-run.');
  if (!out.db) throw new Error('Say which database with --db <file>. Try a copy of the live one first.');
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const o = args(process.argv.slice(2));
    const r = run(path.resolve(o.db), { dryRun: o.dryRun || !(o.apply || o.rollback || o.mode === 'fields'), rollback: o.rollback, mode: o.mode });
    if (o.rollback) console.log(r.dryRun ? `Would delete ${r.removed} kit rows of brand 1.` : `Deleted ${r.removed} kit rows of brand 1.`);
    else {
      console.log(`${r.dryRun ? 'Would write' : 'Wrote'} ${r.written.length} groups: ${r.written.join(', ')}.`);
      if (r.filled?.length) console.log(`${r.dryRun ? 'Would fill' : 'Filled'}: ${r.filled.join(', ')}.`);
      if (r.invalid?.length) console.log(`Left as they are, they do not validate: ${r.invalid.join('; ')}.`);
    }
  } catch (e) { console.error(e.message); process.exit(1); }
}
