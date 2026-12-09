// Archives the old Radar saves that were never adapted (the owner of brand 1, 7 Oct 2026: "the 26 old saves, not adapted, are
// archived; they can be brought back at any time"). Nothing is deleted: an archived save leaves the saves to adapt, the
// Radar's list, the content units and Home's numbers, and waits under Radar → Archived, where Restore brings it back.
// Run from the engine folder, by vetto-ops, after the merge and with the brand owner's yes:
//   node scripts/archive-old-saves.js --brand <slug> --dry-run              lists exactly what would be archived; changes nothing
//   node scripts/archive-old-saves.js --brand <slug> --apply                makes a backup of the database, then archives that list
//   node scripts/archive-old-saves.js --brand <slug> --until 2026-10-01     the last day of the saves counted as old (this is the default)
//   node scripts/archive-old-saves.js --brand <slug> --restore-all --dry-run / --apply    brings every archived save back
// --brand names the brand whose saves it archives or restores, by its slug. Required.
// Without --apply nothing is written. Free: no Claude call, no download.
import fs from 'node:fs';
import path from 'node:path';
const { db, json } = await import('../lib/db.js');
const { DATA_DIR } = await import('../lib/config.js');
const shelf = await import('../lib/radar-archive.js');
const { enterBrand } = await import('../lib/brand-context.js');
const { brandArg } = await import('./brand-arg.js');
enterBrand(await brandArg());

const args = process.argv.slice(2);
const flag = f => args.includes(f);
const valueOf = f => { const k = args.indexOf(f); return k >= 0 ? args[k + 1] : undefined; };
const until = valueOf('--until') || '2026-10-01';
const apply = flag('--apply');
if (apply && flag('--dry-run')) { console.error('Pick one: --dry-run or --apply.'); process.exit(1); }
if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) { console.error('--until takes a day, such as 2026-10-01.'); process.exit(1); }

const line = i => {
  const a = json(i.analysis, {});
  return `#${String(i.id).padEnd(4)} ${String(i.created_at).slice(0, 10)}  ${(i.author_name || i.platform || '').slice(0, 28).padEnd(28)}  ${[a.format_name, i.territory].filter(Boolean).join(' · ').slice(0, 70)}`;
};

// A copy of the database before any change, next to the daily backups (the scheduler keeps its own names only).
function backup(what) {
  const dir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  let file = path.join(dir, `engine-before-${what}-${stamp}.db`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `engine-before-${what}-${stamp}-${n}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

console.log(`Database: ${path.join(DATA_DIR, 'engine.db')}`);
if (flag('--restore-all')) {
  const list = shelf.archived();
  console.log(`${list.length} archived save${list.length === 1 ? '' : 's'} to bring back:`);
  for (const i of list) console.log(`  ${line(i)}`);
  if (!apply) { console.log('\nDry run: nothing changed. Add --apply to restore them.'); process.exit(0); }
  if (!list.length) process.exit(0);
  console.log(`\nBackup: ${backup('restore')}`);
  console.log(`Restored: ${shelf.restore(list.map(i => i.id)).length}.`);
  process.exit(0);
}

const list = await shelf.oldToAdapt({ until });
console.log(`${list.length} save${list.length === 1 ? '' : 's'} to archive: analysed, nothing adapted (no plan, no chat), saved on or before ${until}.`);
for (const i of list) console.log(`  ${line(i)}`);
if (!apply) { console.log('\nDry run: nothing changed. Add --apply to archive them (a backup is made first).'); process.exit(0); }
if (!list.length) process.exit(0);
console.log(`\nBackup: ${backup('archive')}`);
const done = shelf.archive(list.map(i => i.id));
console.log(`Archived: ${done.length}. They wait under Radar → Archived; "node scripts/archive-old-saves.js --brand <slug> --restore-all --apply" brings them all back.`);
