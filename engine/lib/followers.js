// Phase 6, M4 (9 Dec 2026): one reader for an account's followers and link clicks per day.
// Before, the same account's followers lived twice, under two keys that never met:
//   - account_days (lib/account-numbers.js): typed each evening on Signal and /to-post/tonight, by social account id;
//   - tiktok_account_days (lib/tiktok-store.js): pulled from TikTok, by account_ref (the Display open_id, the Business id,
//     or a demo ref).
// Now tiktok_account_links ties a pulled account_ref to the social account it is, only where that is certain:
//   - api:    the social account is linked to the TikTok connection (social_accounts.tiktok_account_id) that pulls under
//             this ref (tiktok_accounts.open_id, or display-<id>, or the demo ref): the app's own link, set on Accounts;
//   - handle: the Business pull told the account's @username, and one TikTok account of the brand has that @handle.
// Nothing else is matched: a ref with no such link, or with two candidates, stays unmatched with the reason in `why`,
// and is listed on the Accounts page. The links are worked out again on every read (a few rows), and a row is written
// only when it changed, so a new connection, a new handle or a pull is seen at once and no start step is needed.
// Which number wins:
//   followers  the pulled one, when the account is linked and TikTok gave a real (not demo) count that day, since it
//              comes from TikTok itself; else the typed one. A typed number is kept, never overwritten or deleted.
//   link clicks the clicks Vetto counted on the account's tracked links (lib/links.js), when the account has one, since
//              they are counted click by click; else the typed one (account_days.link_clicks).
// Both tables stay as they are: nothing is deleted and no table is dropped.
// It imports only the database: the tables it reads are made by their own modules (account-numbers, tiktok-store,
// social-accounts, tiktok, links), and a table not made yet in this process reads as empty.
import { db, one, all as allRows, run } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS tiktok_account_links (
  brand_id INTEGER NOT NULL REFERENCES brands(id), account_ref TEXT NOT NULL, account_id INTEGER, how TEXT, handle TEXT,
  why TEXT, checked_at TEXT, PRIMARY KEY (brand_id, account_ref))`);

const b = v => Number(v);
const exists = t => Boolean(one("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", t));
const TABLE = /\b(?:FROM|JOIN)\s+(\w+)/gi;
// Rows of a query, or none when one of its tables does not exist (yet) in this process.
const all = (sql, ...p) => ([...sql.matchAll(TABLE)].every(m => exists(m[1])) ? allRows(sql, ...p) : []);
// The refs a Display or demo connection pulls under (lib/tiktok-organic.js pullOrganicIn, pullDisplay, pullDemo).
const refOf = row => (row.mode === 'demo' ? row.open_id || 'demo-display' : row.open_id || `display-${row.id}`);

// The Business pull's @username for its ref (kept for the handle match). Unknown usernames change nothing.
export function noteHandle(brandId, ref, username) {
  const h = String(username ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!ref || !h) return;
  run(`INSERT INTO tiktok_account_links (brand_id, account_ref, handle, checked_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (brand_id, account_ref) DO UPDATE SET handle = excluded.handle`, b(brandId), String(ref), h, new Date().toISOString());
}

// Works the links out again for a brand and writes the rows that changed. Returns the links:
// [{ account_ref, account_id | null, how, handle, why }].
export function refreshLinks(brandId) {
  const B = b(brandId);
  const have = new Map(all('SELECT * FROM tiktok_account_links WHERE brand_id = ?', B).map(r => [r.account_ref, r]));
  const refs = new Set([...have.keys(),
    ...all('SELECT DISTINCT account_ref FROM tiktok_account_days WHERE brand_id = ?', B).map(r => r.account_ref),
    ...all('SELECT DISTINCT account_ref FROM tiktok_videos WHERE brand_id = ? AND account_ref IS NOT NULL', B).map(r => r.account_ref)]);
  const accounts = all(`SELECT id, handle, tiktok_account_id, archived_at FROM social_accounts WHERE brand_id = ? AND platform = 'tiktok'`, B);
  // api: ref -> the social accounts linked to a connection that pulls under it (the live one first, as forApi does)
  const byApi = new Map();
  for (const row of all('SELECT id, mode, open_id FROM tiktok_accounts WHERE brand_id = ?', B)) {
    const linked = accounts.filter(a => a.tiktok_account_id === row.id);
    const live = linked.filter(a => !a.archived_at);
    const ref = refOf(row);
    refs.add(ref);
    byApi.set(ref, [...new Set([...(byApi.get(ref) || []), ...(live.length ? live : linked).map(a => a.id)])]);
  }
  const found = [...refs].sort().map(ref => {
    const old = have.get(ref) || {};
    const api = byApi.get(ref) || [];
    const byHandle = old.handle ? accounts.filter(a => a.handle === old.handle).map(a => a.id) : [];
    let account_id = null, how = null, why = null;
    if (api.length > 1) why = `linked from ${api.length} accounts on Accounts`;
    else if (api.length === 1 && byHandle.length && byHandle[0] !== api[0]) why = `the connection and @${old.handle} point to two accounts`;
    else if (api.length === 1) { account_id = api[0]; how = 'api'; }
    else if (byHandle.length === 1) { account_id = byHandle[0]; how = 'handle'; }
    else why = old.handle ? `no TikTok account here has @${old.handle}` : 'no account here is linked to this TikTok connection';
    return { ref, old, account_id, how, why };
  });
  // One pulled TikTok per account: an account two refs point to keeps the first api link (then the first handle link);
  // the other ref stays unmatched.
  const taken = new Map();
  for (const f of [...found.filter(x => x.how === 'api'), ...found.filter(x => x.how === 'handle')]) {
    if (taken.has(f.account_id)) Object.assign(f, { why: `the account already reads ${taken.get(f.account_id)}`, account_id: null, how: null });
    else taken.set(f.account_id, f.ref);
  }
  const out = [];
  for (const { ref, old, account_id, how, why } of found) {
    out.push({ account_ref: ref, account_id, how, handle: old.handle ?? null, why });
    if (!have.has(ref) || old.account_id !== account_id || old.how !== how || old.why !== why) {
      run(`INSERT INTO tiktok_account_links (brand_id, account_ref, account_id, how, handle, why, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (brand_id, account_ref) DO UPDATE SET account_id = excluded.account_id, how = excluded.how, why = excluded.why, checked_at = excluded.checked_at`,
      B, ref, account_id, how, old.handle ?? null, why, new Date().toISOString());
    }
  }
  return out;
}

// The pulled refs with real (not demo) days that are not tied to an account here, with why: [{ account_ref, handle, why }].
export function unmatched(brandId) {
  const real = new Set(all(`SELECT DISTINCT account_ref FROM tiktok_account_days WHERE brand_id = ? AND COALESCE(source, '') != 'demo'`, b(brandId)).map(r => r.account_ref));
  return refreshLinks(brandId).filter(l => l.account_id === null && real.has(l.account_ref));
}

// The pulled days (tiktok_account_days, every column) with the social account each is tied to (account_id, or null).
// demo: false leaves the demo pulls out. The TikTok dashboard and the learning jobs read through here.
export function pulledDays(brandId, { from = null, to = null, demo = true, order = false } = {}) {
  refreshLinks(brandId);
  return all(`SELECT d.*, l.account_id FROM tiktok_account_days d
    LEFT JOIN tiktok_account_links l ON l.brand_id = d.brand_id AND l.account_ref = d.account_ref
    WHERE d.brand_id = ? AND (? IS NULL OR d.day >= ?) AND (? IS NULL OR d.day <= ?) ${demo ? '' : "AND COALESCE(d.source, '') != 'demo'"}
    ${order ? 'ORDER BY d.day' : ''}`, b(brandId), from, from, to, to);
}

// Each account's followers per day, typed or pulled, the pulled one winning on a day that has both:
// [{ account_id, day, followers, typed, pulled, source: 'pulled' | 'typed' }], by account then day. Only days with a count.
export function followerDays(brandId, { from = null, to = null, accountId = null } = {}) {
  const map = new Map();
  const key = (a, d) => `${a}|${d}`;
  const at = (a, d) => map.get(key(a, d)) || map.set(key(a, d), { account_id: a, day: d, typed: null, pulled: null }).get(key(a, d));
  for (const r of all(`SELECT account_id, day, followers FROM account_days WHERE brand_id = ? AND followers IS NOT NULL
      AND (? IS NULL OR day >= ?) AND (? IS NULL OR day <= ?) AND (? IS NULL OR account_id = ?)`, b(brandId), from, from, to, to, accountId, accountId)) {
    at(r.account_id, r.day).typed = r.followers;
  }
  for (const r of pulledDays(brandId, { from, to, demo: false })) {
    if (r.account_id === null || r.followers === null || (accountId !== null && r.account_id !== Number(accountId))) continue;
    at(r.account_id, r.day).pulled = r.followers;
  }
  return [...map.values()].map(x => ({ ...x, followers: x.pulled ?? x.typed, source: x.pulled !== null ? 'pulled' : 'typed' }))
    .sort((x, y) => x.account_id - y.account_id || (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
}

// An account's followers on a day: { followers, source, typed, pulled }, or null when neither is known.
export const followersOn = (brandId, accountId, day) => followerDays(brandId, { from: day, to: day, accountId: Number(accountId) })[0] || null;

// Each account's last known followers: Map(account id -> { followers, day, source }).
export function latestFollowers(brandId) {
  const out = new Map();
  for (const r of followerDays(brandId)) out.set(r.account_id, { followers: r.followers, day: r.day, source: r.source });
  return out;
}

// An account's link clicks on a day: { shown, from: 'tracked' | 'typed' | null, tracked, typed, links }.
// tracked is null when the account has no tracked link; then the typed number (or null) is shown.
export function clicksOn(brandId, accountId, day) {
  if (!exists('tracked_links') || !exists('account_days')) return { shown: null, from: null, tracked: null, typed: null, links: 0 };
  const links = one('SELECT COUNT(*) AS n FROM tracked_links WHERE brand_id = ? AND account_id = ?', b(brandId), Number(accountId)).n;
  const typed = one('SELECT link_clicks FROM account_days WHERE brand_id = ? AND account_id = ? AND day = ?', b(brandId), Number(accountId), day)?.link_clicks ?? null;
  const tracked = links ? one(`SELECT COUNT(*) AS n FROM link_clicks c JOIN tracked_links l ON l.id = c.link_id AND l.brand_id = c.brand_id
    WHERE c.brand_id = ? AND l.account_id = ? AND c.day = ?`, b(brandId), Number(accountId), day).n : null;
  return { shown: tracked ?? typed, from: tracked !== null ? 'tracked' : typed !== null ? 'typed' : null, tracked, typed, links };
}
