// Adds the 4 TikTok accounts of October's test (Dumitru and Alina, 8 Oct 2026), by the names the team gave them on
// 27 Oct (Dumitru: "astea sunt denumirile conturilor noastre"): FMPT2, Fred Mey (PS2), Frank May (Real) and Hongry
// Royalty, in that order. Each has its App Store campaign code (ct) for the link in bio, and the posts a day of the
// plan's starting pace (PLAN-CONTURI.md, kept from the account each one replaces). The handles stay empty: the first
// post marked with a link from each account fills it in. FMPT2 is linked to the connected TikTok account called FeedMe,
// as the FeedMe account was; the 3 others are posted by hand.
// The accounts added on 8 Oct under their first names (FeedMe, Dublura, Meme, Alina) are renamed in place: each takes
// its new name and code, and is no longer provisional. Its id, pieces, posts, plan and numbers stay. A code changed by
// hand on the Accounts page stays as it is.
// Run from the engine folder, by vetto-ops, after the merge and with Dumitru's yes:
//   node scripts/add-test-accounts.js --brand feedme --dry-run     lists what would be added, renamed or linked; changes nothing
//   node scripts/add-test-accounts.js --brand feedme --apply       makes a backup of the database, then does it
// --brand names the brand the accounts are added to, by its slug. Required.
// An account that is already there under its name (TikTok) is left as it is, so running it twice changes nothing.
// Without --apply nothing is written. Free: no TikTok call, no Claude call.
import fs from 'node:fs';
import path from 'node:path';
import { db, one } from '../lib/db.js';
import { DATA_DIR } from '../lib/config.js';
import * as social from '../lib/social-accounts.js';
import * as tiktok from '../lib/tiktok.js';
import { B, enterBrand } from '../lib/brand-context.js';
import { brandArg } from './brand-arg.js';

enterBrand(await brandArg());

const TEST_ACCOUNTS = [
  { name: 'FMPT2', ct: 'fmpt2', daily_target: 1, api: 'FeedMe', was: { name: 'FeedMe', ct: 'feedme' } },
  { name: 'Fred Mey (PS2)', ct: 'fred', daily_target: 2, was: { name: 'Dublura', ct: 'dublura' } },
  { name: 'Frank May (Real)', ct: 'frank', daily_target: 3, was: { name: 'Meme', ct: 'meme' } },
  { name: 'Hongry Royalty', ct: 'hongry', daily_target: 2, was: { name: 'Alina', ct: 'alina' } },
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
const existing = name => one(`SELECT * FROM social_accounts WHERE platform = 'tiktok' AND lower(name) = lower(?) AND archived_at IS NULL AND brand_id = ?`, name, B());
// The new code, unless the old account's code was changed by hand.
const newCt = (t, have) => (!have.ct || have.ct === t.was.ct ? t.ct : have.ct);

console.log(`Database: ${path.join(DATA_DIR, 'engine.db')}`);
const plan = TEST_ACCOUNTS.map(t => {
  const named = existing(t.name);
  const have = named || existing(t.was.name);
  const api = t.api ? apiNamed(t.api) : null;
  return { t, have, api, rename: Boolean(have && !named), link: api && (!have || !have.tiktok_account_id) && !social.forApi(api.id) };
});
for (const { t, have, api, link, rename } of plan) {
  const how = t.api ? (api ? `linked to the connected TikTok account "${api.display_name}" (#${api.id})` : `posted by hand: no connected TikTok account called "${t.api}"`) : 'posted by hand';
  const was = rename ? `to rename from ${have.name} (#${have.id})${newCt(t, have) !== have.ct ? ` · ct ${have.ct || '–'} → ${newCt(t, have)}` : ''}` : '';
  console.log(`  ${t.name.padEnd(16)} ${have ? `${was || `already there (#${have.id})`}${link ? `, ${how}` : ''}` : `to add · ct ${t.ct} · ${t.daily_target} a day · ${how}`}`);
}
const todo = plan.filter(x => !x.have || x.link || x.rename);
if (!apply) { console.log(`\nDry run: nothing changed. ${todo.length ? 'Add --apply to do it (a backup is made first).' : 'Nothing to do.'}`); process.exit(0); }
if (!todo.length) { console.log('Nothing to do.'); process.exit(0); }
console.log(`\nBackup: ${backup('test-accounts')}`);
for (const { t, have, api, link, rename } of todo) {
  const id = have ? have.id : social.add({ name: t.name, platform: 'tiktok', ct: t.ct, daily_target: t.daily_target, provisional: '0' });
  if (rename) social.update(id, { name: t.name, ct: newCt(t, have), provisional: '0' });
  if (link) social.linkApi(id, api.id);
  console.log(`  ${have ? [rename && `Renamed ${have.name} to ${t.name}`, link && 'Linked'].filter(Boolean).join(', ') : `Added: ${t.name}`} (#${id})`);
}
console.log('Done.');
