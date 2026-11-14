// Posts made outside Vetto, brought in with their numbers (Vetto HQ, 20 Oct 2026). The team posted 26 TikToks on 4
// accounts from 8 to 19 Oct without Vetto, and their numbers sat in CSV files. A loop counts once its post and numbers
// are in: piece, posted, numbers, then a lesson (the precedents). So these posts come in the way a post marked by hand on
// /to-post does (lib/posted.js), and nothing new is stored:
// - the piece: a finished upload with upload_source 'outside' and no file: its caption, its length and its TikTok sound
//   as posted, on its account (productions.account_id);
// - the post: a row in manual_posts on its account (lib/social-accounts.js), dated when TikTok says it was posted;
// - the numbers: a snapshot in metric_snapshots, with the source posted.IMPORTED and the time they were read;
// - the followers, from a comparison file: the account's day in account_days (lib/account-numbers.js).
// The key is the TikTok video id in the link: a post already in Vetto (imported, marked by hand or linked) is never added
// twice. A newer file adds a new snapshot to it; the same file again adds nothing (a snapshot is one post at one time).
// An account is found by its @handle. One the import is told to use (`map`) learns the handle; a handle with no account
// gets a new one, provisional, named from `names` (scripts/import-tiktok-stats.mjs).
// A stats file: one row per post, with date, url, seconds, views, likes, saves, comments, shares, caption and sound
// (creative/accounts/<account>/stats-<day>.csv, read with yt-dlp from the public posts). A comparison file: one row per
// account, with account and followers. Free: no TikTok call, no Claude call.
import path from 'node:path';
import { one, run, tx, today } from './db.js';
import { B } from './brand-context.js';
import { parseCount } from './platforms.js';
import * as posted from './posted.js';
import * as social from './social-accounts.js';
import * as accountNumbers from './account-numbers.js';

export const OUTSIDE = 'outside';
const NUMBER_COLUMNS = ['views', 'likes', 'comments', 'shares', 'saves'];
const HANDLE = /^[a-z0-9._]{1,30}$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

// ---------------------------------------------------------------- reading the files
// A CSV as rows of { column: value } (columns in lowercase, values trimmed), each with the line it starts on. Quotes,
// doubled quotes, commas and line breaks inside quotes, a byte order mark and Windows line ends are read as a
// spreadsheet writes them.
export function parseCsv(text) {
  const s = String(text ?? '').replace(/^﻿/, '');
  const records = [];
  let row = [], field = '', quoted = false, line = 1, start = 1;
  const end = () => { row.push(field); records.push({ cells: row, line: start }); row = []; field = ''; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false;
      else { if (c === '\n') line++; field += c; }
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      end();
      start = ++line;
    } else field += c;
  }
  if (field !== '' || row.length) end();
  const [head, ...body] = records.filter(r => r.cells.some(x => x.trim() !== ''));
  if (!head) return [];
  const keys = head.cells.map(h => h.trim().toLowerCase());
  return body.map(r => ({ ...Object.fromEntries(keys.map((k, j) => [k, String(r.cells[j] ?? '').trim()])), line: r.line }));
}

const utc = d => d.toISOString().slice(0, 19).replace('T', ' ');
// When the numbers were read: `taken` ("2026-10-19" or "2026-10-19 10:52", the laptop's time), else the day in the
// file's name (stats-2026-10-19.csv) at noon. Today's file at noon not yet reached is read as now.
// Returns { at: the UTC time as SQLite keeps it, day: the calendar day }.
export function takenOf(file, taken = null, { now = new Date() } = {}) {
  const given = String(taken ?? '').trim();
  const m = given ? /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(given) : /(\d{4}-\d{2}-\d{2})/.exec(path.basename(String(file)));
  if (!m) throw new Error(given ? `--taken takes a day, or a day and a time: 2026-10-19 or "2026-10-19 10:52", not "${given}".`
    : `${path.basename(String(file))} has no date in its name: say when its numbers were read with --taken 2026-10-19.`);
  const [y, mo, d] = DAY.exec(m[1]).slice(1).map(Number);
  let at = new Date(y, mo - 1, d, m[2] === undefined ? 12 : Number(m[2]), m[3] === undefined ? 0 : Number(m[3]));
  if (Number.isNaN(at.getTime()) || today(at) !== m[1]) throw new Error(`${m[1]} is not a day on the calendar.`);
  if (at > now) {
    if (m[1] !== today(now) || m[2] !== undefined) throw new Error(`${m[1]}${m[2] !== undefined ? ` ${m[2]}:${m[3]}` : ''} has not happened yet.`);
    at = now;
  }
  return { at: utc(at), day: m[1] };
}

// A file as { kind: 'posts' | 'followers', file, name, rows, taken }, by its columns. Its name keeps its folder, the
// account's: feedmeplzthanks2/stats-2026-10-19.csv.
export function readFile(file, text, { taken = null, now = new Date() } = {}) {
  const rows = parseCsv(text);
  const cols = new Set(Object.keys(rows[0] || {}));
  const name = String(file).split(/[\\/]/).filter(Boolean).slice(-2).join('/');
  if (!rows.length) throw new Error(`${name} has no rows.`);
  const kind = cols.has('url') ? 'posts' : cols.has('account') && cols.has('followers') ? 'followers' : null;
  if (!kind) throw new Error(`${name}: a stats file has a "url" column (one row per post), a comparison file "account" and "followers".`);
  return { kind, file, name, rows, taken: takenOf(file, taken, { now }) };
}

// ---------------------------------------------------------------- the plan
// When TikTok made the post: a video id carries its time in its first 32 bits. Null when it does not look like one.
export function postedAtOf(id, { now = new Date() } = {}) {
  try {
    const ms = Number(BigInt(String(id)) >> 32n) * 1000;
    return ms > Date.UTC(2016, 0, 1) && ms < now.getTime() + 864e5 ? new Date(ms) : null;
  } catch { return null; }
}
// The CSV's own date ("2026-10-14 21:03", the laptop's time), when the id gives none.
function localDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

// A piece's name: the caption without its hashtags, else the account and the day.
export function titleOf(caption, handle, at) {
  const words = String(caption || '').replace(/(^|\s)#\S*/g, ' ').replace(/\s+/g, ' ').trim();
  if (words) return words.length > 80 ? `${words.slice(0, 79).replace(/\s+\S*$/, '')}…` : words;
  return `@${handle}, ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}

const numbersOf = (row, problem) => Object.fromEntries(NUMBER_COLUMNS.map(k => {
  const v = row[k];
  if (v === undefined || v === '') return [k, null];
  const n = parseCount(v);
  if (n === null) problem(`${k} "${v}" is not a count`);
  return [k, n];
}));
const sameNumbers = (a, b) => NUMBER_COLUMNS.every(k => (a[k] ?? null) === (b[k] ?? null));

// The Vetto account of each @handle. `map` names an account (its id or its name) for a handle; `names` the name a new
// account gets. Returns Map(handle → { handle, account, name, isNew, learnsHandle, problem }).
function accountsFor(handles, { map = {}, names = {} } = {}) {
  const out = new Map();
  const named = name => one(`SELECT * FROM social_accounts WHERE platform = 'tiktok' AND lower(name) = lower(?) AND archived_at IS NULL AND brand_id = ?`, name, B());
  for (const handle of handles) {
    const x = { handle, account: null, name: null, isNew: false, learnsHandle: false, problem: null };
    out.set(handle, x);
    const want = map[handle];
    const owner = social.byHandle('tiktok', handle);
    let a = null;
    if (want !== undefined && want !== null && String(want).trim() !== '') {
      a = /^\d+$/.test(String(want).trim()) ? social.get(Number(want)) : named(String(want).trim());
      if (!a) { x.problem = `there is no account "${want}" for @${handle}`; continue; }
      if (owner && owner.id !== a.id) { x.problem = `@${handle} is already the account "${owner.name}", not "${a.name}"`; continue; }
    } else if (owner) a = owner;
    else {
      const name = String(names[handle] || handle).trim().slice(0, 40);
      a = named(name);
      if (!a) { Object.assign(x, { name, isNew: true }); continue; }
    }
    if (a.archived_at) { x.problem = `"${a.name}" is archived: restore it on Posting → Accounts first`; continue; }
    if (a.platform !== 'tiktok') { x.problem = `"${a.name}" is not a TikTok account`; continue; }
    if (a.handle && a.handle !== handle) { x.problem = `"${a.name}" is @${a.handle}, not @${handle}`; continue; }
    Object.assign(x, { account: a, name: a.name, learnsHandle: !a.handle });
  }
  return out;
}

// The post already in Vetto for a TikTok video id: { productionId, accountId }, or null.
function postInVetto(id) {
  const m = one(`SELECT production_id, account_id FROM manual_posts WHERE platform = 'tiktok' AND post_id = ? AND brand_id = ? ORDER BY id LIMIT 1`, id, B());
  if (m) return { productionId: m.production_id, accountId: m.account_id };
  const p = one('SELECT id, account_id FROM productions WHERE tiktok_video_id = ? AND brand_id = ? ORDER BY id LIMIT 1', id, B());
  return p ? { productionId: p.id, accountId: p.account_id } : null;
}

// PLAN what the files would write, without writing anything. `files`: [{ file, text }] (or what readFile returns).
// Returns { files, accounts: [...], posts: [...], followers: [...], skipped: [...], problems: [...] }. Each post says what
// happens to it: 'new' (a piece, its post and its numbers), 'numbers' (the post is there: a new snapshot), 'update' (a
// snapshot of that time is there, with other numbers) or 'same' (nothing to do).
export async function plan(files, { map = {}, names = {}, taken = null, now = new Date() } = {}) {
  const problems = [];
  const read = [];
  for (const f of files) {
    try { read.push(f.kind ? f : readFile(f.file, f.text, { taken, now })); } catch (e) { problems.push(e.message); }
  }
  const rows = [];
  for (const f of read.filter(x => x.kind === 'posts')) {
    for (const r of f.rows) {
      const where = `${f.name}, line ${r.line}`;
      const said = [];
      const problem = m => said.push(m);
      let post = null;
      try { post = await posted.postOf(r.url, { follow: async () => null }); } catch { problem(`"${r.url || 'no link'}" is not the link of a TikTok post`); }
      const handle = social.handleOf(post?.url || r.url);
      if (post && !handle) problem('the link has no @account in it');
      const at = post ? postedAtOf(post.id, { now }) || localDate(r.date) : null;
      if (post && !at) problem(`no date for the post ("${r.date}")`);
      const seconds = r.seconds === undefined || r.seconds === '' ? null : Number(r.seconds);
      if (seconds !== null && !(seconds >= 0)) problem(`seconds "${r.seconds}" is not a length`);
      const numbers = numbersOf(r, problem);
      if (said.length) { problems.push(`${where}: ${said.join('; ')}.`); continue; }
      rows.push({ where, file: f.name, id: post.id, url: post.url || r.url, handle, postedAt: utc(at), date: at, seconds,
        caption: r.caption || '', sound: r.sound || '', photo: /-photos\/?$/.test(r.file || '') || /\/photo\//.test(post.url || ''),
        numbers, taken: f.taken });
    }
  }
  const followerRows = read.filter(x => x.kind === 'followers').flatMap(f => f.rows.map(r => ({ f, r })));
  const accounts = accountsFor([...new Set(rows.map(r => r.handle))], { map, names });
  for (const x of accounts.values()) if (x.problem) problems.push(`@${x.handle}: ${x.problem}.`);

  // The posts, in the order of the files. A video id met twice is one post, and each time its numbers were read is one
  // snapshot: the same post at the same time with other numbers is a problem, with the same numbers it is skipped.
  const seen = new Map();
  const posts = [];
  for (const r of rows) {
    const acct = accounts.get(r.handle);
    const there = seen.get(r.id) || (() => { const v = postInVetto(r.id); return v ? { ...v, inVetto: true } : null; })();
    const key = `${r.id}|${r.taken.at}`;
    const twice = posts.find(p => p.key === key);
    let action, snapshotId = null, note = '';
    if (twice) {
      if (!sameNumbers(twice.numbers, r.numbers)) { problems.push(`${r.where}: post ${r.id} is also in ${twice.where}, read at the same time with other numbers.`); continue; }
      action = 'same';
      note = `also in ${twice.where}`;
    } else if (there?.inVetto) {
      const s = one('SELECT * FROM metric_snapshots WHERE production_id = ? AND source = ? AND taken_at = ? AND brand_id = ? ORDER BY id DESC LIMIT 1',
        there.productionId, posted.IMPORTED, r.taken.at, B());
      action = !s ? 'numbers' : sameNumbers(s, r.numbers) ? 'same' : 'update';
      snapshotId = s?.id ?? null;
      const on = there.accountId ? social.get(there.accountId) : null;
      if (!acct.account || there.accountId !== acct.account.id) note = `already in Vetto as #${there.productionId}${on ? `, on ${on.name}` : ', with no account'}: it stays there`;
    } else action = there ? 'numbers' : 'new';
    if (!seen.has(r.id)) seen.set(r.id, there || { pending: true });
    posts.push({ ...r, key, action, account: acct, productionId: there?.productionId ?? null, snapshotId, note });
  }

  // The followers of each account on the comparison file's day: only for an account of this import, or one with that handle.
  const followers = [];
  const skipped = [];
  for (const { f, r } of followerRows) {
    const handle = String(r.account || '').trim().replace(/^@/, '').toLowerCase();
    const acct = HANDLE.test(handle) ? accounts.get(handle) || (social.byHandle('tiktok', handle) ? accountsFor([handle]).get(handle) : null) : null;
    if (!acct || acct.problem) { skipped.push(`${f.name}, line ${r.line}: "${r.account}" is not one of the accounts`); continue; }
    if (r.followers === undefined || r.followers === '') continue;
    const n = parseCount(r.followers);
    if (n === null) { problems.push(`${f.name}, line ${r.line}: followers "${r.followers}" is not a count.`); continue; }
    const day = f.taken.day;
    const had = acct.account ? accountNumbers.get(acct.account.id, day) : null;
    followers.push({ where: `${f.name}, line ${r.line}`, handle, account: acct, day, followers: n, had,
      action: had?.followers === n ? 'same' : had ? 'update' : 'new' });
  }
  return { files: read.map(f => ({ name: f.name, kind: f.kind, rows: f.rows.length, taken: f.taken })), accounts: [...accounts.values()],
    posts, followers, skipped, problems };
}

// ---------------------------------------------------------------- writing
// WRITE a plan with no problems, in one transaction. Returns { accounts, pieces, snapshots, updated, followers }: what
// was added or changed.
export function apply(p, { userId = null } = {}) {
  if (p.problems.length) throw new Error(`Nothing written: ${p.problems.length} problem${p.problems.length === 1 ? '' : 's'} to fix first.`);
  const count = { accounts: 0, handles: 0, pieces: 0, snapshots: 0, updated: 0, followers: 0 };
  return tx(() => {
    const ids = new Map();
    const accountOf = x => {
      if (ids.has(x.handle)) return ids.get(x.handle);
      let id = x.account?.id;
      if (x.isNew) { id = social.add({ name: x.name, platform: 'tiktok', handle: x.handle, provisional: '1' }, userId); count.accounts++; }
      else if (x.learnsHandle) { social.update(id, { handle: x.handle }); count.handles++; }
      ids.set(x.handle, id);
      return id;
    };
    for (const x of p.accounts) accountOf(x);
    const pieces = new Map();
    for (const x of p.posts) {
      if (x.action === 'same') continue;
      let pid = x.productionId ?? pieces.get(x.id);
      if (!pid) {
        const account = accountOf(x.account);
        pid = Number(run(`INSERT INTO productions (brand_id, kind, title, duration, overlay, upload_kind, upload_source, song_kind, song_title, status,
            account_id, created_by, created_at, finished_at) VALUES (?, 'upload', ?, ?, ?, ?, ?, ?, ?, 'done', ?, ?, ?, ?)`,
        B(), titleOf(x.caption, x.handle, x.date), x.seconds, JSON.stringify({ beats: [], caption: x.caption }), x.photo ? 'photo' : 'video', OUTSIDE,
        x.sound ? 'tiktok' : null, x.sound || null, account, userId, x.postedAt, x.postedAt).lastInsertRowid);
        run('INSERT INTO manual_posts (brand_id, production_id, platform, post_id, url, posted_by, posted_at, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          B(), pid, 'tiktok', x.id, x.url, userId, x.postedAt, account);
        count.pieces++;
      }
      pieces.set(x.id, pid);
      const n = NUMBER_COLUMNS.map(k => x.numbers[k]);
      const earlier = x.snapshotId ?? one('SELECT id FROM metric_snapshots WHERE production_id = ? AND source = ? AND taken_at = ? AND brand_id = ?', pid, posted.IMPORTED, x.taken.at, B())?.id;
      if (earlier) {
        const set = NUMBER_COLUMNS.map(k => `${k} = ?`).join(', ');
        run(`UPDATE metric_snapshots SET ${set} WHERE id = ? AND brand_id = ?`, ...n, earlier, B());
        count.updated++;
      } else {
        run(`INSERT INTO metric_snapshots (brand_id, production_id, source, ${NUMBER_COLUMNS.join(', ')}, taken_at) VALUES (?, ?, ?, ${NUMBER_COLUMNS.map(() => '?').join(', ')}, ?)`,
          B(), pid, posted.IMPORTED, ...n, x.taken.at);
        count.snapshots++;
      }
    }
    for (const x of p.followers) {
      if (x.action === 'same') continue;
      const id = accountOf(x.account);
      const had = accountNumbers.get(id, x.day) || {};
      accountNumbers.save(id, x.day, { followers: x.followers, link_clicks: had.link_clicks ?? null, vouchers: had.vouchers ?? null }, userId);
      count.followers++;
    }
    return count;
  });
}
