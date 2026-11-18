// Brand 1's kit (scripts/brand1-kit.js) into its database, by hand: to try it on a copy of the live database before a deploy.
// lib/brand-migrate.js runs the same import at every start, insert-missing only; this script can also replace the groups.
//
// Run from the engine folder:
//   node scripts/brand1-import.js --db <copy.db> --dry-run    lists the groups it would write; changes nothing (the default)
//   node scripts/brand1-import.js --db <copy.db> --apply     writes (replaces) the 13 kit groups of brand 1
//   node scripts/brand1-import.js --db <copy.db> --rollback  deletes the kit:* rows of brand 1 and nothing else
//                                                            (add --dry-run to only count them)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { importKit, removeKit } from '../lib/brand-kit-store.js';
import { BRAND1_KIT } from './brand1-kit.js';

export function run(dbFile, { dryRun = true, rollback = false } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    conn.exec('PRAGMA foreign_keys = ON');
    if (!conn.prepare('SELECT 1 FROM brands WHERE id = 1').get()) throw new Error('Brand 1 is not in this database.');
    if (rollback) {
      const n = Number(conn.prepare(`SELECT COUNT(*) AS n FROM brand_settings WHERE brand_id = 1 AND key LIKE 'kit:%'`).get().n);
      return { removed: dryRun ? n : removeKit(conn, 1), dryRun };
    }
    return { ...importKit(conn, 1, BRAND1_KIT, { dryRun, mode: 'replace' }), dryRun };
  } finally { conn.close(); }
}

function args(argv) {
  const out = { dryRun: false, apply: false, rollback: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--apply') out.apply = true;
    else if (a === '--rollback') out.rollback = true;
    else if (a === '--db') { out.db = argv[++i]; if (!out.db || out.db.startsWith('--')) throw new Error('--db needs a value.'); }
    else throw new Error(`Unknown option: ${a}`);
  }
  if (out.apply && out.rollback) throw new Error('Pick one: --apply or --rollback.');
  if (out.apply && out.dryRun) throw new Error('Pick one: --dry-run or --apply.');
  if (!out.db) throw new Error('Say which database with --db <file>. Try a copy of the live one first.');
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const o = args(process.argv.slice(2));
    const r = run(path.resolve(o.db), { dryRun: o.dryRun || !(o.apply || o.rollback), rollback: o.rollback });
    if (o.rollback) console.log(r.dryRun ? `Would delete ${r.removed} kit rows of brand 1.` : `Deleted ${r.removed} kit rows of brand 1.`);
    else console.log(`${r.dryRun ? 'Would write' : 'Wrote'} ${r.written.length} groups: ${r.written.join(', ')}.`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
