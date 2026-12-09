// Several TikTok accounts at once (the team, 5 Oct 2026: "each account with its own drafts and posts"). The brand's
// account and a person's own accounts are connected side by side on the TikTok page (routes/core.js). A draft
// remembers the account it went to, who sent it and when; a post belongs to the account it is on, and its numbers are
// read with that account's token (lib/posted.js, routes/sprints.js). A piece goes to one account.
// A draft sent before accounts were kept (tiktok_account_id NULL) went to the account connected then: its status is
// asked of each connected account until one knows it, and a post is looked for on every connected account.
import { one, all, run, addColumn, pieceRows } from './db.js';
import { B } from './brand-context.js';
import './production.js';
import * as tiktok from './tiktok.js';

for (const t of ['productions', 'variants']) {
  addColumn(t, 'tiktok_account_id', 'INTEGER');
  addColumn(t, 'publish_by', 'INTEGER');
  addColumn(t, 'publish_at', 'TEXT');
}

// An account's name on a page.
export const label = a => (a ? a.display_name || a.open_id || `account #${a.id}` : 'no account');

// The account of a piece (a production or a variant row) when it is connected, else null.
export const accountOf = row => tiktok.accountById(row?.tiktok_account_id);

// The line for a piece's account: its name, "(disconnected)" when it is no longer connected, or null when the piece
// has none recorded.
export function accountLine(row) {
  if (!row?.tiktok_account_id) return null;
  const a = tiktok.knownAccount(row.tiktok_account_id);
  if (!a) return 'an account that was removed';
  return a.disconnected_at ? `${label(a)} (disconnected)` : label(a);
}

// The account a person sends to unless they pick another: the one they sent their last draft to, else the first connected.
export function defaultFor(userId) {
  const last = userId ? one(`SELECT tiktok_account_id id FROM (
      SELECT tiktok_account_id, publish_at FROM productions WHERE brand_id = ? AND publish_by = ? AND tiktok_account_id IS NOT NULL
      UNION ALL SELECT tiktok_account_id, publish_at FROM variants WHERE publish_by = ? AND tiktok_account_id IS NOT NULL)
    ORDER BY publish_at DESC LIMIT 1`, B(), userId, userId) : null;
  return tiktok.accountById(last?.id) || tiktok.account();
}

// The account picked in the send form (its id), checked; with none picked, the person's default.
export function chosen(id, userId) {
  if (id) {
    const a = tiktok.accountById(id);
    if (!a) throw new Error('That TikTok account is no longer connected. Pick another one.');
    return a;
  }
  const a = defaultFor(userId);
  if (!a) throw new Error('Connect a TikTok account first, on the TikTok page.');
  return a;
}

const table = t => (t === 'variants' ? 'variants' : 'productions');

// After a draft went to an account's inbox.
export function recordSend(t, id, { publishId, accountId, userId = null }) {
  run(`UPDATE ${table(t)} SET publish_id = ?, publish_status = 'PROCESSING_UPLOAD', publish_error = NULL, tiktok_account_id = ?,
       publish_by = ?, publish_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, publishId, accountId, userId, id, B());
}

// A draft's status, from the account it went to. A draft from before accounts were kept is asked of each connected
// account; the one that knows it becomes its account. Returns TikTok's status object.
export async function statusOf(t, row) {
  if (row.tiktok_account_id) {
    const own = accountOf(row);
    if (!own) throw new Error(`This draft went to ${accountLine(row)}. Connect that account again to check it.`);
    return tiktok.publishStatus(row.publish_id, own);
  }
  for (const a of tiktok.accounts()) {
    let st;
    try { st = await tiktok.publishStatus(row.publish_id, a); } catch { continue; }
    run(`UPDATE ${table(t)} SET tiktok_account_id = ? WHERE id = ? AND brand_id = ?`, a.id, row.id, B());
    return st;
  }
  throw new Error('None of the connected TikTok accounts knows this draft: it went to an account that is not connected now.');
}

// Where a post is: the piece's own account first, then every other connected account (TikTok only returns an
// account's own posts). Returns { account, video } when found, else { account: null, video: null, errors }.
export async function findPost(videoId, preferred = null) {
  const list = tiktok.accounts();
  const first = preferred ? list.find(a => a.id === preferred.id) : null;
  const errors = [];
  for (const a of first ? [first, ...list.filter(x => x.id !== first.id)] : list) {
    try {
      const [video] = await tiktok.queryVideos([String(videoId)], a);
      if (video) return { account: a, video };
    } catch (e) { errors.push(`${label(a)}: ${e.message}`); }
  }
  return { account: null, video: null, errors };
}

// The numbers of many posts, read per account, 20 posts a call (the Display API's limit). `rows` have id,
// tiktok_video_id and tiktok_account_id; save(row, video) runs for each post TikTok returned. A row with no account
// (from before) is read with the first account, and one whose account was disconnected waits for it. An account that
// fails does not stop the others: the error is thrown after them, with `saved`, the number saved. Returns that number.
export async function pullGrouped(rows, save) {
  const groups = new Map();
  for (const r of rows) {
    const a = r.tiktok_account_id ? tiktok.accountById(r.tiktok_account_id) : tiktok.account();
    if (!a) continue;
    if (!groups.has(a.id)) groups.set(a.id, { a, rows: [] });
    groups.get(a.id).rows.push(r);
  }
  let saved = 0;
  const errors = [];
  for (const { a, rows: list } of groups.values()) {
    try {
      for (let i = 0; i < list.length; i += 20) {
        const part = list.slice(i, i + 20);
        const vids = await tiktok.queryVideos(part.map(r => String(r.tiktok_video_id)), a);
        for (const r of part) {
          const v = vids.find(x => String(x.id) === String(r.tiktok_video_id));
          if (v) { save(r, v); saved++; }
        }
      }
    } catch (e) { errors.push(`${label(a)}: ${e.message}`); }
  }
  if (errors.length) throw Object.assign(new Error(errors.join(' · ')), { saved });
  return saved;
}

// What went to an account, newest first: drafts and posts of productions and sprint variants, who sent them, when, and
// the last views. With accountId null: the pieces sent before accounts were kept.
export function piecesOf(accountId, limit = 30) {
  const where = col => (accountId ? `${col} = ?` : `${col} IS NULL`);
  const args = accountId ? [Number(accountId)] : [];
  const sentBy = col => `(SELECT name FROM users WHERE id = ${col})`;
  const rows = [
    ...all(`SELECT 'production' kind, p.id, COALESCE(p.title, 'Production #' || p.id) title, p.publish_id, p.publish_status,
        p.publish_at, ${sentBy('p.publish_by')} sent_by, p.tiktok_video_id, p.tiktok_share_url,
        (SELECT views FROM metric_snapshots m WHERE m.production_id = p.id AND m.brand_id = p.brand_id AND ${pieceRows('m')} ORDER BY m.taken_at DESC, m.id DESC LIMIT 1) views
      FROM productions p WHERE p.brand_id = ? AND ${where('p.tiktok_account_id')} AND (p.publish_id IS NOT NULL OR p.tiktok_video_id IS NOT NULL)`, B(), ...args),
    ...all(`SELECT 'variant' kind, v.id, v.label title, v.publish_id, v.publish_status, v.publish_at, ${sentBy('v.publish_by')} sent_by,
        v.tiktok_video_id, v.tiktok_share_url,
        (SELECT views FROM metric_snapshots m WHERE m.variant_id = v.id AND m.brand_id = v.brand_id ORDER BY m.taken_at DESC, m.id DESC LIMIT 1) views
      FROM variants v WHERE v.brand_id = ? AND ${where('v.tiktok_account_id')} AND (v.publish_id IS NOT NULL OR v.tiktok_video_id IS NOT NULL)`, B(), ...args),
  ];
  return rows.sort((x, y) => String(y.publish_at || '').localeCompare(String(x.publish_at || '')) || y.id - x.id).slice(0, limit);
}
