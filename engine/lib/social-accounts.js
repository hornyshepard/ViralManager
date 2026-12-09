// The accounts the pieces are posted on (Dumitru and Alina, 8 Oct 2026: the test with 4 TikTok accounts, since 27 Oct
// FMPT2, Fred Mey (PS2), Frank May (Real), Hongry Royalty). An account is a name, a platform and an @handle. It can
// exist with no API connection: then its posts are marked by hand on /to-post and their numbers are typed
// (lib/posted.js). A TikTok account connected through the API (lib/tiktok.js, lib/tiktok-accounts.js) is linked by
// tiktok_account_id: its drafts go there and its posts are pulled every 6 hours.
// Why a table of its own and not more rows in tiktok_accounts: that table is the API connection (tokens, OAuth). Every
// call there takes "a connected row" to mean "a token to use", a real connection deletes the demo rows, and Disconnect
// empties the tokens. An account with its plan, its link in bio and its numbers has to outlive all of that, exist before
// any connection, and also be an Instagram account. So the account is here, and the connection stays there.
// A piece carries its account (productions.account_id): chosen before it is made (vetto-flow, at "Make it") and kept
// until it is posted. A post carries the account it is on: posts.account_id (lib/post-records.js), or the piece's for a TikTok video
// linked through the API.
// Room for what comes next, empty until then:
//  - ct: the App Store campaign token of the account's link in bio (fmpt2, fred, frank, hongry), for /go/:code;
//  - daily_target: the posts a day the plan aims for, shown as the pace on /to-post (the plan card sets it, vetto-flow);
//  - defaults: the account's starting settings (look, branding, length, AI label), as JSON (vetto-flow);
//  - plan: the account's plan card (for whom, what we test, formats, how often, how we measure), as JSON (vetto-flow);
//  - the numbers per account and day (followers, link clicks, vouchers) go in a table of their own, by account_id.
import { db, one, all, run, addColumn } from './db.js';
import { B } from './brand-context.js';
import './production.js';
import * as tiktok from './tiktok.js';

db.exec(`CREATE TABLE IF NOT EXISTS social_accounts (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'tiktok', handle TEXT,
  tiktok_account_id INTEGER, ct TEXT, daily_target INTEGER, defaults TEXT, plan TEXT, position INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, archived_at TEXT)`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS social_accounts_handle ON social_accounts (platform, handle) WHERE handle IS NOT NULL');
addColumn('productions', 'account_id', 'INTEGER');
// A name not chosen yet (as Dublura, Meme and Alina were, 8-27 Oct): every page marks it the same way, "provisional",
// until someone unticks it on the Accounts page.
addColumn('social_accounts', 'provisional', 'INTEGER');
// The account each person last picked on Posting (routes/posting.js): the page opens there, "All" is one click away.
// `pick` is an account's id, "all", or "none" (the pieces with no account yet). One per person and brand (lib/brand-migrate.js).
db.exec('CREATE TABLE IF NOT EXISTS social_account_picks (user_id INTEGER NOT NULL, pick TEXT NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP, brand_id INTEGER NOT NULL REFERENCES brands(id), PRIMARY KEY (user_id, brand_id))');

export const PLATFORMS = { tiktok: 'TikTok', instagram: 'Instagram' };
const aPlatform = p => `${p === 'instagram' ? 'an' : 'a'} ${PLATFORMS[p] || p}`;
const HANDLE = /^[a-z0-9._]{1,30}$/;

// "@Meme.Feed " → "meme.feed"; empty → null. Anything else than letters, digits, "." and "_" is an error.
export function normHandle(s) {
  const h = String(s ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!h) return null;
  if (!HANDLE.test(h)) throw new Error('A handle has only letters, digits, "." and "_", up to 30, such as @yourbrand.');
  return h;
}

// The @handle in a post's link: tiktok.com/@handle/video/…, or instagram.com/handle/reel/… when it is there.
export function handleOf(url) {
  const s = String(url || '');
  const t = /tiktok\.com\/@([\w.]+)/i.exec(s)?.[1];
  if (t) return t.toLowerCase();
  const i = /instagram\.com\/([\w.]+)\/(?:reels?|p|tv)\//i.exec(s)?.[1];
  return i && !['reel', 'reels', 'p', 'tv'].includes(i.toLowerCase()) ? i.toLowerCase() : null;
}

export const get = id => (id ? one('SELECT * FROM social_accounts WHERE id = ? AND brand_id = ?', Number(id), B()) || null : null);
// The accounts in use, in the order set on the page (then the oldest first). With archived: the archived ones too.
export const list = ({ archived = false } = {}) => all(`SELECT * FROM social_accounts WHERE brand_id = ? ${archived ? '' : 'AND archived_at IS NULL'}
  ORDER BY archived_at IS NOT NULL, COALESCE(position, 1e9), id`, B());
export const byHandle = (platform, handle) => (handle ? one('SELECT * FROM social_accounts WHERE platform = ? AND handle = ? AND brand_id = ?', platform, handle, B()) || null : null);
// The account linked to an API connection (tiktok_accounts.id), or null.
export const forApi = tiktokAccountId => (tiktokAccountId
  ? one('SELECT * FROM social_accounts WHERE tiktok_account_id = ? AND brand_id = ? ORDER BY archived_at IS NOT NULL, id LIMIT 1', Number(tiktokAccountId), B()) || null : null);
// The API connection of a TikTok account while it is connected, else null: then it is posted by hand.
export const apiOf = a => (a?.platform === 'tiktok' && a.tiktok_account_id ? tiktok.accountById(a.tiktok_account_id) : null);
export const isLinked = a => Boolean(apiOf(a));

// "Hongry Royalty" · "Hongry Royalty (@hongryroyalty)".
export const label = a => (a ? `${a.name}${a.handle ? ` (@${a.handle})` : ''}` : 'no account');
// "TikTok · posted by hand", "TikTok · API (FeedMe)", "Instagram".
export function howText(a) {
  if (a.platform !== 'tiktok') return PLATFORMS[a.platform] || a.platform;
  const api = apiOf(a);
  return api ? `TikTok · API, ${tiktok.knownAccount(api.id)?.display_name || 'connected'}` : 'TikTok · posted by hand';
}

// A piece's account: the one chosen for it, else the account of the API connection its draft went to, else null.
export const pieceAccount = p => get(p?.account_id) || forApi(p?.tiktok_account_id);

function fieldsOf(body, { partial = false } = {}) {
  const out = {};
  const has = k => body[k] !== undefined;
  if (!partial || has('name')) {
    const name = String(body.name ?? '').trim();
    if (!name) throw new Error('Give the account a name, such as Meme.');
    if (name.length > 40) throw new Error('The name is up to 40 characters.');
    out.name = name;
  }
  if (!partial || has('platform')) {
    const platform = String(body.platform || 'tiktok');
    if (!PLATFORMS[platform]) throw new Error('Pick TikTok or Instagram.');
    out.platform = platform;
  }
  if (!partial || has('handle')) out.handle = normHandle(body.handle);
  if (!partial || has('daily_target')) {
    const t = String(body.daily_target ?? '').trim();
    if (t && !/^\d{1,2}$/.test(t)) throw new Error('Posts a day: a number from 0 to 99, or empty.');
    out.daily_target = t ? Number(t) : null;
  }
  if (!partial || has('ct')) {
    const ct = String(body.ct ?? '').trim().toLowerCase();
    if (ct && !/^[a-z0-9_-]{1,40}$/.test(ct)) throw new Error('The campaign code (ct) has only letters, digits, "-" and "_".');
    out.ct = ct || null;
  }
  // A tick box: the form sends a hidden "0" before it, so the last value wins.
  if (!partial || has('provisional')) out.provisional = [body.provisional].flat().pop() === '1' || body.provisional === true ? 1 : 0;
  return out;
}

function checkFree({ platform, handle, name }, id = 0) {
  if (handle) {
    // An @handle is one account on the whole machine (the unique index on platform and handle), whichever brand has it.
    const other = one('SELECT id, name, brand_id FROM social_accounts WHERE platform = ? AND handle = ? /* every brand */', platform, handle);
    if (other && other.id !== Number(id)) throw new Error(other.brand_id === B() ? `@${handle} is already the account "${other.name}".` : `@${handle} is already used by another brand.`);
  }
  if (name) {
    const same = one('SELECT name FROM social_accounts WHERE platform = ? AND lower(name) = lower(?) AND archived_at IS NULL AND id != ? AND brand_id = ?', platform, name, Number(id), B());
    if (same) throw new Error(`There is already ${aPlatform(platform)} account called "${same.name}".`);
  }
}

// A new account, posted by hand until it is linked to an API connection. Returns its id.
export function add(body = {}, userId = null) {
  const f = fieldsOf(body);
  checkFree(f);
  const pos = one('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM social_accounts WHERE brand_id = ?', B()).n;
  return Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle, daily_target, ct, provisional, position, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), f.name, f.platform, f.handle, f.daily_target, f.ct, f.provisional, pos, userId).lastInsertRowid);
}

// The fields sent are changed (name, handle, posts a day, ct); the platform stays.
export function update(id, body = {}) {
  const a = get(id);
  if (!a) throw new Error('That account does not exist.');
  const f = fieldsOf(body, { partial: true });
  delete f.platform;
  checkFree({ platform: a.platform, handle: f.handle, name: f.name }, a.id);
  const keys = Object.keys(f);
  const set = keys.map(k => `${k} = ?`).join(', ');
  if (keys.length) run(`UPDATE social_accounts SET ${set} WHERE id = ? AND brand_id = ?`, ...Object.values(f), a.id, B());
  return get(a.id);
}

// Links a TikTok account to an API connection (a connected tiktok_accounts row), or unlinks it with null.
export function linkApi(id, tiktokAccountId) {
  const a = get(id);
  if (!a) throw new Error('That account does not exist.');
  if (!tiktokAccountId) { run('UPDATE social_accounts SET tiktok_account_id = NULL WHERE id = ? AND brand_id = ?', a.id, B()); return get(a.id); }
  if (a.platform !== 'tiktok') throw new Error('Only a TikTok account is connected through the API.');
  const api = tiktok.accountById(tiktokAccountId);
  if (!api) throw new Error('That TikTok connection is not connected now.');
  const other = forApi(api.id);
  if (other && other.id !== a.id && !other.archived_at) throw new Error(`That connection is already the account "${other.name}".`);
  run('UPDATE social_accounts SET tiktok_account_id = ? WHERE id = ? AND brand_id = ?', api.id, a.id, B());
  return get(a.id);
}

// Archived: out of the lists and the choices; its pieces and posts keep its name. Restore brings it back.
export const archive = id => run('UPDATE social_accounts SET archived_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND archived_at IS NULL', Number(id), B()).changes > 0;
export const restore = id => run('UPDATE social_accounts SET archived_at = NULL WHERE id = ? AND brand_id = ?', Number(id), B()).changes > 0;

// The account's starting settings and its plan card (vetto-flow, lib/account-plans.js), as JSON; null clears them.
export const setDefaults = (id, obj) => run('UPDATE social_accounts SET defaults = ? WHERE id = ? AND brand_id = ?', obj ? JSON.stringify(obj) : null, Number(id), B()).changes > 0;
export const setPlan = (id, obj) => run('UPDATE social_accounts SET plan = ? WHERE id = ? AND brand_id = ?', obj ? JSON.stringify(obj) : null, Number(id), B()).changes > 0;

// The account a piece is made for (vetto-flow sets it at "Make it"; /to-post sets it too). Null clears it.
export function setPiece(productionId, accountId) {
  const a = accountId ? get(accountId) : null;
  if (accountId && (!a || a.archived_at)) throw new Error('Pick one of the accounts.');
  run('UPDATE productions SET account_id = ? WHERE id = ? AND brand_id = ?', a?.id || null, Number(productionId), B());
  return a;
}

// The account a post is on, from what a person picked and the link they pasted. The link's @handle wins when it is a
// known account. An account with no handle yet learns it from the link. With no account at all yet (before the test
// accounts are added), null: the post is kept as before, without an account.
// Returns { account, note }: the note says when the link changed the pick or taught a handle.
export function forPost({ chosen = null, url = '', platform = 'tiktok' } = {}) {
  const handle = handleOf(url);
  const known = byHandle(platform, handle);
  const pick = chosen ? get(chosen) : null;
  if (chosen && (!pick || pick.archived_at)) throw new Error('Pick one of the accounts.');
  if (known) {
    if (known.archived_at) throw new Error(`@${handle} is the archived account "${known.name}". Restore it on the Accounts page first.`);
    return { account: known, note: pick && pick.id !== known.id ? `The link is on @${handle}, so it is kept on ${known.name}, not ${pick.name}.` : '' };
  }
  if (pick) {
    if (pick.platform !== platform) throw new Error(`${pick.name} is ${aPlatform(pick.platform)} account, and this is ${aPlatform(platform)} post.`);
    if (handle && pick.handle && pick.handle !== handle) throw new Error(`This post is on @${handle}, but ${pick.name} is @${pick.handle}. Pick the right account, or add @${handle} on the Accounts page.`);
    if (handle && !pick.handle) { run('UPDATE social_accounts SET handle = ? WHERE id = ? AND brand_id = ?', handle, pick.id, B()); return { account: get(pick.id), note: `${pick.name} is @${handle} from now on.` }; }
    return { account: pick, note: '' };
  }
  if (!list().length) return { account: null, note: '' };
  throw new Error(handle ? `@${handle} is not one of the accounts. Pick the account, or add it on the Accounts page.` : 'Pick the account it is posted on.');
}

// The account a person last picked on Posting (routes/posting.js): an active account's id (as a string), "none", or
// "all" (the default, also when the account picked last was archived since).
export function lastPick(userId) {
  const p = userId ? one('SELECT pick FROM social_account_picks WHERE user_id = ? AND brand_id = ?', Number(userId), B())?.pick : null;
  if (p === 'none') return 'none';
  const a = /^\d+$/.test(String(p || '')) ? get(p) : null;
  return a && !a.archived_at ? String(a.id) : 'all';
}
export function rememberPick(userId, pick) {
  if (!userId) return;
  run(`INSERT INTO social_account_picks (user_id, brand_id, pick, at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (user_id, brand_id) DO UPDATE SET pick = excluded.pick, at = excluded.at`, Number(userId), B(), String(pick));
}
