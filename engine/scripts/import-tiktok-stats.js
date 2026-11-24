// Brings in the TikTok and Instagram posts made outside Vetto, with their numbers (lib/stats-import.js). Each row of a stats file
// becomes a finished piece and its post, on its account, and its numbers a snapshot read on the file's day. A comparison
// file gives each account's followers on that day. The key is the video id in the post's link, so a post is never added
// twice: a newer file adds new numbers to it, the same file again adds nothing.
// Run from the engine folder, by vetto-ops, after the merge and with the brand owner's yes:
//   node scripts/import-tiktok-stats.js --brand <slug> --accounts <file.json> ../creative/accounts/*/stats-2026-10-19.csv ../creative/accounts/comparison-2026-10-19.csv
//       lists what it would write (a dry run, also with --dry-run); changes nothing
//   ... --apply                      makes a backup of the database, then writes it
//   ... --account somehandle=Name    puts a handle's posts on an account that is there (its id or its name), which
//                                    learns the handle; without it, a handle with no account gets a new one, provisional
//   ... --taken "2026-10-19 10:52"   when the numbers were read; by default the day in the file's name, at noon
// --brand names the brand the posts come into, by its slug. --accounts names the file whose "names" ({handle: name})
// name a new account for a handle. Both are required.
// The 2 Nov files: the same for the 5 TikTok accounts, followers from each profile page; the Instagram ones
// (creative/accounts/instagram/<account>/) from each public post page: likes, comments, the day and the caption. The
// folder's own accounts.json (its brand and its names, lib/stats-import.js) serves as the --accounts file.
//   node scripts/import-tiktok-stats.js --brand <slug> --accounts ../creative/accounts/accounts.json ../creative/accounts/*/stats-2026-11-02.csv ../creative/accounts/instagram/*/stats-2026-11-02.csv ../creative/accounts/comparison-2026-11-02.csv
// How the October files were made, for the daily refresh to come: yt-dlp 2026.08.19 read each public post with
// --write-info-json, next to its video in creative/accounts/<account>/; a row is one .info.json: view_count, like_count,
// save_count, comment_count, repost_count (shares), duration (seconds), description (caption) and track (sound).
// Without --apply nothing is written. Free: no TikTok call, no Claude call.
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../lib/db.js';
import { DATA_DIR } from '../lib/config.js';
import * as social from '../lib/social-accounts.js';
import * as stats from '../lib/stats-import.js';
import { enterBrand } from '../lib/brand-context.js';
import { brandArg, accountsArg } from './brand-arg.js';

enterBrand(await brandArg());

// The names for a handle with no account yet, from the --accounts file. They stay provisional until the team picks.
const NAMES = (await accountsArg()).names || {};

const args = process.argv.slice(2);
const apply = args.includes('--apply');
if (apply && args.includes('--dry-run')) { console.error('Pick one: --dry-run or --apply.'); process.exit(1); }
const files = [];
const map = {};
let taken = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--apply' || a === '--dry-run') continue;
  if (a === '--taken') { taken = args[++i]; continue; }
  if (a === '--brand' || a === '--accounts') { i++; continue; }
  if (a === '--account') {
    const [h, ...rest] = String(args[++i] ?? '').split('=');
    let handle = null;
    try { handle = social.normHandle(h); } catch { /* said below */ }
    if (!handle || !rest.join('=').trim()) { console.error('--account takes handle=account, such as --account somehandle=Name.'); process.exit(1); }
    map[handle] = rest.join('=').trim();
    continue;
  }
  if (a.startsWith('--')) { console.error(`Unknown option ${a}.`); process.exit(1); }
  files.push(a);
}
if (!files.length) { console.error('Name the stats files: node scripts/import-tiktok-stats.js ../creative/accounts/*/stats-2026-10-19.csv'); process.exit(1); }

function backup(what) {
  const dir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  let file = path.join(dir, `engine-before-${what}-${stamp}.db`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `engine-before-${what}-${stamp}-${n}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

const when = s => new Date(`${s.replace(' ', 'T')}Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const fmt = n => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en'));
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const ACTION = { new: 'new post', numbers: 'new numbers', update: 'update', same: 'already in' };

const read = [];
const missing = [];
for (const f of files) {
  try { read.push({ file: f, text: fs.readFileSync(f, 'utf8') }); } catch { missing.push(`No such file: ${f}`); }
}
const p = await stats.plan(read, { map, names: NAMES, taken });
p.problems.unshift(...missing);

console.log(`Database: ${path.join(DATA_DIR, 'engine.db')}`);
for (const f of p.files) console.log(`  ${f.name}: ${f.kind === 'posts' ? plural(f.rows, 'post') : plural(f.rows, 'account')}, read ${when(f.taken.at)}`);
for (const a of p.accounts) {
  const mine = p.posts.filter(x => x.key === a.key);
  const how = a.problem ? `problem: ${a.problem}` : a.isNew ? 'new account, provisional' : `account #${a.account.id}${a.learnsHandle ? ', learns the handle' : ''}`;
  console.log(`\n${a.name || '?'} (@${a.handle}${a.platform === 'instagram' ? ', Instagram' : ''}): ${how} · ${plural(mine.length, 'post')}`);
  for (const x of mine) {
    const n = x.numbers;
    console.log(`  ${ACTION[x.action].padEnd(11)} ${x.id}  ${when(x.postedAt).padEnd(14)} ${String(x.seconds ?? '–').padStart(3)} s  ${fmt(n.views).padStart(6)} views ${fmt(n.likes).padStart(4)} likes ${fmt(n.saves).padStart(3)} saves ${fmt(n.comments).padStart(3)} comments ${fmt(n.shares).padStart(3)} shares  ${x.photo ? '[photo] ' : ''}"${cut(x.caption, 50)}"${x.note ? `  (${x.note})` : ''}`);
  }
}
if (p.followers.length) {
  console.log(`\nFollowers: ${p.followers.map(x => `${x.account.name} ${fmt(x.followers)} on ${x.day}${x.action === 'same' ? ' (already in)' : x.action === 'update' ? ` (was ${fmt(x.had.followers)})` : ''}`).join(' · ')}`);
}
if (p.skipped.length) console.log(`Skipped: ${p.skipped.join('; ')}.`);

const by = k => p.posts.filter(x => x.action === k).length;
const posts = new Set(p.posts.map(x => x.id)).size;
const accounts = new Set(p.posts.map(x => x.key)).size;
console.log(`\n${plural(p.posts.length, 'row')}: ${plural(posts, 'post')} on ${plural(accounts, 'account')}. ${plural(by('new'), 'new post')} (a piece made outside Vetto, its post and its numbers), ${plural(by('numbers'), 'new snapshot')} on posts already in, ${by('update')} to update, ${by('same')} already in.`);
const added = p.accounts.filter(a => a.isNew).length;
if (added) console.log(`${plural(added, 'new account')}, provisional: rename them on Posting → Accounts, or put a handle on an account that is there with --account handle=name.`);
if (p.problems.length) {
  console.log(`\n${plural(p.problems.length, 'problem')}, so nothing can be written until ${p.problems.length === 1 ? 'it is' : 'they are'} fixed:`);
  for (const x of p.problems) console.log(`  ${x}`);
  process.exit(1);
}
const todo = p.posts.some(x => x.action !== 'same') || p.followers.some(x => x.action !== 'same');
if (!apply) { console.log(`\nDry run: nothing changed. ${todo ? 'Add --apply to write it (a backup is made first).' : 'Nothing to write.'}`); process.exit(0); }
if (!todo) { console.log('Nothing to write.'); process.exit(0); }
console.log(`\nBackup: ${backup('tiktok-stats')}`);
const r = stats.apply(p);
console.log(`Written: ${plural(r.accounts, 'new account')}, ${plural(r.handles, 'handle')} learned, ${plural(r.pieces, 'new post')}, ${plural(r.snapshots, 'new snapshot')}, ${r.updated} updated, ${plural(r.followers, 'followers count', 'followers counts')}.`);
console.log('They show on Posting → Posted (the last 7 days) with their account and numbers; type newer numbers there or run this again with a newer file.');
