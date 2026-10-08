// Adds the 4 TikTok accounts of October's test (Dumitru and Alina, 8 Oct 2026): FeedMe, which exists and is connected,
// and 3 new ones whose names are not chosen yet, so they are marked provisional and can be renamed on Posting → Accounts.
// Each has its App Store campaign code (ct) for the link in bio, and the posts a day of the plan's starting pace
// (PLAN-CONTURI.md: FeedMe 1, Dublura 1-2, Meme 2-3, Alina 1-2; the higher number is the aim). The handles stay empty:
// the first post marked with a link from each account fills it in. FeedMe is linked to the connected TikTok account
// called FeedMe, so its drafts go there and its numbers are pulled; the 3 new ones are posted by hand.
// Run from the engine folder, by vetto-ops, after the merge and with Dumitru's yes:
//   node scripts/add-test-accounts.js --dry-run     lists what would be added or linked; changes nothing
//   node scripts/add-test-accounts.js --apply       makes a backup of the database, then adds them
// An account that is already there (same name, TikTok) is left as it is, so running it twice adds nothing. One exception:
// the 3 new names were added on live (8 Oct, 13:59) before an account could be marked provisional; an account of the
// test whose mark was never set (provisional NULL) gets it. One unticked on the Accounts page (0) stays as it is.
// Without --apply nothing is written. Free: no TikTok call, no Claude call.
import fs from 'node:fs';
import path from 'node:path';
import { db, one } from '../lib/db.js';
import { DATA_DIR } from '../lib/config.js';
import * as social from '../lib/social-accounts.js';
import * as tiktok from '../lib/tiktok.js';

const TEST_ACCOUNTS = [
  { name: 'FeedMe', ct: 'feedme', daily_target: 1, api: 'FeedMe' },
  { name: 'Dublura', ct: 'dublura', daily_target: 2, provisional: true },
  { name: 'Meme', ct: 'meme', daily_target: 3, provisional: true },
  { name: 'Alina', ct: 'alina', daily_target: 2, provisional: true },
];

const args = process.argv.slice(2);
const apply = args.includes('--apply');
if (apply && args.includes('--dry-run')) { console.error('Pick one: --dry-run or --apply.'); process.exit(1); }

function backup(what) {
  const dir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  let file = path.join(dir, `engine-before-${what}-${stamp}.db`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `engine-before-${what}-${stamp}-${n}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

// The connected TikTok account with that name (its display name on TikTok), or null.
const apiNamed = name => tiktok.accounts().find(a => a.mode === 'real' && String(a.display_name || '').toLowerCase() === name.toLowerCase()) || null;
const existing = name => one(`SELECT * FROM social_accounts WHERE platform = 'tiktok' AND lower(name) = lower(?) AND archived_at IS NULL`, name);

console.log(`Database: ${path.join(DATA_DIR, 'engine.db')}`);
const plan = TEST_ACCOUNTS.map(t => {
  const have = existing(t.name);
  const api = t.api ? apiNamed(t.api) : null;
  return { t, have, api, link: api && (!have || !have.tiktok_account_id) && !social.forApi(api.id),
    mark: Boolean(t.provisional && have && (have.provisional === null || have.provisional === undefined)) };
});
for (const { t, have, api, link, mark } of plan) {
  const how = t.api ? (api ? `linked to the connected TikTok account "${api.display_name}" (#${api.id})` : `posted by hand: no connected TikTok account called "${t.api}"`) : 'posted by hand';
  console.log(`  ${t.name.padEnd(8)} ${have ? `already there (#${have.id})${link ? `, ${how}` : ''}${mark ? ', to mark as a provisional name' : ''}` : `to add · ct ${t.ct} · ${t.daily_target} a day · ${how}${t.provisional ? ' · provisional name' : ''}`}`);
}
const todo = plan.filter(x => !x.have || x.link || x.mark);
if (!apply) { console.log(`\nDry run: nothing changed. ${todo.length ? 'Add --apply to add them (a backup is made first).' : 'Nothing to add.'}`); process.exit(0); }
if (!todo.length) { console.log('Nothing to add.'); process.exit(0); }
console.log(`\nBackup: ${backup('test-accounts')}`);
for (const { t, have, api, link, mark } of todo) {
  const id = have ? have.id : social.add({ name: t.name, platform: 'tiktok', ct: t.ct, daily_target: t.daily_target, provisional: t.provisional ? '1' : '0' });
  if (link) social.linkApi(id, api.id);
  if (mark) social.update(id, { provisional: '1' });
  console.log(`  ${have ? [link && 'Linked', mark && 'Marked provisional'].filter(Boolean).join(', ') : 'Added'}: ${t.name} (#${id})`);
}
console.log('Done. Rename them on Posting → Accounts once the names are chosen, and untick "provisional".');
