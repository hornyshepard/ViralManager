// Puts in Posting → Numbers the posts of the batch board's units that were marked Posted, with the post's link, before
// a save did it on its own (lib/board.js toNumbers, the team's decision of 28 Oct 2026). A unit counted already, one with
// no link, or one whose link is not a post's is left alone. Run from the engine folder, with the brand owner's yes:
//   node scripts/board-to-numbers.js --brand <slug> --dry-run   lists the units it would count, and the Posted units with no link
//   node scripts/board-to-numbers.js --brand <slug> --apply     makes a backup of the database, then counts them
// --brand names the brand whose board it reads, by its slug. Required.
// Without --apply nothing is written. Free: no Claude call; a short TikTok link (vm.tiktok.com) is read once.
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../lib/db.js';
import { DATA_DIR } from '../lib/config.js';
import * as board from '../lib/board.js';
import * as social from '../lib/social-accounts.js';
import { enterBrand } from '../lib/brand-context.js';
import { brandArg } from './brand-arg.js';

enterBrand(await brandArg());

const args = process.argv.slice(2);
const apply = args.includes('--apply');
if (apply && args.includes('--dry-run')) { console.error('Pick one: --dry-run or --apply.'); process.exit(1); }

const name = id => social.get(id)?.name || `account #${id}`;
const line = u => `${name(u.account_id).padEnd(16)} ${u.code.padEnd(4)} ${(u.subject || 'Untitled').slice(0, 32).padEnd(32)} posted ${u.posted_on || '?'}  ${u.final_link}`;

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
const list = board.uncounted();
console.log(`${list.length} Posted unit${list.length === 1 ? '' : 's'} with a post's link, not in Numbers yet:`);
for (const u of list) console.log(`  ${line(u)}`);
const bare = board.units().filter(u => ['nolink', 'notpost'].includes(board.countState(u)));
if (bare.length) console.log(`\n${bare.length} Posted unit${bare.length === 1 ? '' : 's'} with no post link (left alone; the card asks for it): ${bare.map(u => `${name(u.account_id)} ${u.code}`).join(', ')}.`);
if (!apply) { console.log('\nDry run: nothing changed. Add --apply to count them (a backup is made first).'); process.exit(0); }
if (!list.length) process.exit(0);
console.log(`\nBackup: ${backup('board-to-numbers')}`);
for (const id of new Set(list.map(u => u.batch_id))) {
  for (const r of await board.toNumbers(id)) console.log(`  ${r.code}: ${r.error ? `not counted, ${r.error}` : `in Numbers as #${r.productionId}${r.added ? '' : ' (it was there already)'}`}`);
}
