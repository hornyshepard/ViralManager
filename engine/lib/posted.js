// A production's own TikTok post, measured as a sprint variant is (routes/sprints.js pullSprint), with the token of the
// account it is on (lib/tiktok-accounts.js).
// A draft sent to the TikTok inbox (lib/ailabel.js sendProduction, lib/tiktok.js uploadDraft) only gets a publish_id.
// TikTok gives the video id once a person posts the draft in the app, and the Display API reads only posts. So the
// person pastes the post's link on the production's page; the id is taken from it, and the scheduler (lib/scheduler.js)
// pulls the views, likes, comments and shares into metric_snapshots every 6 hours. The unit page shows them per piece.
// Reading the Display API is free. A short link from the app (vm.tiktok.com) is resolved by following its redirect.
// The page to post from (routes/posting.js /to-post) lists the finished pieces with no post yet (toPost). A post made by
// hand, on Instagram or as a TikTok photo post, is marked there with its link (markPosted), and its numbers are typed.
// Every post is on an account (lib/social-accounts.js): picked when it is marked, or read from the link's @handle. A
// TikTok video on an account with no API connection is a post made by hand too: its numbers are typed, not pulled.
// A TikTok post made outside Vetto comes in the same way, with its numbers, from a stats file (lib/stats-import.js).
import { db, one, all, run, addColumn, json, pieceRows, stampPiece, SNAPSHOT_ROW } from './db.js';
import { B } from './brand-context.js';
import * as ledger from './ledger.js';
import * as tiktok from './tiktok.js';
import * as accounts from './tiktok-accounts.js';
import * as production from './production.js';
import * as ailabel from './ailabel.js';
import * as social from './social-accounts.js';
import { detect, parseCount } from './platforms.js';
import * as records from './post-records.js';

for (const c of ['tiktok_video_id', 'tiktok_share_url', 'tiktok_linked_at']) addColumn('productions', c, 'TEXT');
// A post made by hand: on Instagram, or on TikTok for a piece with no video (a carousel or a static, as a photo post).
db.exec(`CREATE TABLE IF NOT EXISTS manual_posts (
  id INTEGER PRIMARY KEY, production_id INTEGER NOT NULL, platform TEXT NOT NULL, post_id TEXT, url TEXT,
  posted_by INTEGER, posted_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE INDEX IF NOT EXISTS manual_posts_production ON manual_posts (production_id)');
addColumn('manual_posts', 'account_id', 'INTEGER');
// Since M3 (9 Dec 2026) manual_posts is no longer written: every post is a row of `posts` (lib/post-records.js), and the
// posts kept by hand are read through the view hand_posts, with manual_posts' columns. Its rows are copied in once.
records.migratePosts();
// A linked TikTok video's account: the piece's, else the account of the API connection the post was found on.
const LINKED_ACCOUNT = `COALESCE(p.account_id, (SELECT s.id FROM social_accounts s WHERE s.tiktok_account_id = p.tiktok_account_id AND s.brand_id = p.brand_id ORDER BY s.id LIMIT 1))`;

export const PLATFORMS = { tiktok: 'TikTok', instagram: 'Instagram' };
// The numbers a person types from the app, in metric_snapshots with the source "typed:<platform>".
export const NUMBERS = { views: 'Views', likes: 'Likes', comments: 'Comments', shares: 'Shares', saves: 'Saves' };
// The public numbers of a TikTok post made outside Vetto, read from a stats file (lib/stats-import.js).
export const IMPORTED = 'import:tiktok';
// The same for an Instagram post: its likes and comments as the public page shows them (no views without a login).
export const IMPORTED_INSTAGRAM = 'import:instagram';
// A platform's numbers: TikTok's pulled, typed and imported ones; Instagram's typed and imported ones. TikTok's pulled
// ones are the 6-hour pull's ('tiktok'), or the dashboard's ('business', 'display') for a post the 6-hour pull has no
// row of: the clash rule (lib/db.js pieceRows).
const sourcesOf = platform => (platform === 'instagram' ? ['typed:instagram', IMPORTED_INSTAGRAM] : ['tiktok', 'typed:tiktok', IMPORTED, 'business', 'display']);

const POST_ID = /tiktok\.com\/.*\/(?:video|photo)\/(\d+)/i;
const SHORT = /^https:\/\/(vm|vt)\.tiktok\.com\//i;

// The address a short link points to, from its redirect, without opening the page. Null when it cannot be read.
async function followShort(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(5000) });
    return res.headers.get('location');
  } catch { return null; }
}

// What a person pastes: a post's link (tiktok.com/@account/video/123…, or /photo/ for a photo post), a short link
// from the app, or the id itself. Returns { id, url }: the video id and the link to keep, when there is one.
export async function postOf(text, { follow = followShort } = {}) {
  const typed = String(text || '').trim();
  const s = /^((www|vm|vt|m)\.)?tiktok\.com\//i.test(typed) ? `https://${typed}` : typed;
  if (/^\d{15,25}$/.test(s)) return { id: s, url: null };
  if (!tiktok.isTikTokUrl(s)) throw new Error('Paste the link of the TikTok post: https://www.tiktok.com/@account/video/…');
  const direct = POST_ID.exec(s)?.[1];
  if (direct) return { id: direct, url: s.split(/[?#]/)[0] };
  const to = SHORT.test(s) ? await follow(s) : null;
  const id = to && POST_ID.exec(to)?.[1];
  if (id) return { id, url: to.split(/[?#]/)[0] };
  throw new Error('This link has no video id. Open the post in a browser and paste the link from the address bar.');
}

function saveSnapshot(productionId, vid, videoId = vid.id) {
  run(`INSERT INTO metric_snapshots (brand_id, production_id, video_id, source, views, likes, comments, shares) VALUES (?, ?, ?, 'tiktok', ?, ?, ?, ?)`,
    B(), productionId, videoId == null ? null : String(videoId), vid.view_count ?? null, vid.like_count ?? null, vid.comment_count ?? null, vid.share_count ?? null);
}

// Links the post to the production. With accounts connected, the post must be on one of them (the draft's account is
// asked first): that account becomes the piece's, and its first numbers are pulled. A new post replaces the earlier
// one and its numbers. `accountId` is the account it is posted on (lib/social-accounts.js); without it, the account
// linked to the API connection the post was found on, when there is one.
export async function link(id, text, { follow, accountId = null, userId = null, supersedes = null, row = null } = {}) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  if (p.status !== 'done') throw new Error('Only a finished piece is posted.');
  const post = await postOf(text, { follow });
  const other = one('SELECT id FROM productions WHERE brand_id = ? AND tiktok_video_id = ? AND id != ?', B(), post.id, p.id);
  if (other) throw new Error(`This post is already linked to production #${other.id}.`);
  let found = { account: null, video: null };
  if (tiktok.account()) {
    found = await accounts.findPost(post.id, accounts.accountOf(p));
    if (!found.video) throw new Error(`That post is not on a connected TikTok account.${found.errors.length ? ` ${found.errors.join(' · ')}` : ''}`);
  }
  const vid = found.video;
  if (p.tiktok_video_id && p.tiktok_video_id !== post.id) run(`DELETE FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND source IN ('tiktok', 'typed:tiktok', ?)`, p.id, B(), IMPORTED);
  const onAccount = accountId || social.forApi(found.account?.id)?.id || null;
  run(`UPDATE productions SET tiktok_video_id = ?, tiktok_share_url = ?, tiktok_linked_at = CURRENT_TIMESTAMP,
       tiktok_account_id = COALESCE(?, tiktok_account_id), account_id = COALESCE(?, account_id) WHERE id = ? AND brand_id = ?`,
    post.id, vid?.share_url || post.url, found.account?.id || null, onAccount, p.id, B());
  stampPiece(B(), p.id, post.id);   // the dashboard's readings of the new post are this piece's; those of an earlier post no longer
  // the one post record (lib/post-records.js): `row` (a post kept by hand getting its link), the row of this post, or a new one
  records.linked(p.id, { post_id: post.id, url: vid?.share_url || post.url, account_id: onAccount, posted_by: userId, row });
  if (vid) saveSnapshot(p.id, vid, post.id);
  // The caption the video went out with against the one live on TikTok (null when TikTok gave none to compare).
  const sent = captionOf(p), live = vid?.video_description ?? null;
  recordPosted(p.id, userId, 'link', `productions:${p.id}:posted:${post.id}`, { caption_sent: sent, caption_live: live, caption_changed: live == null ? null : sent.trim() !== String(live).trim(), ...(supersedes ? { supersedes: 'manual' } : {}) }, supersedes?.id ?? null);
  return { id: post.id, measured: Boolean(vid), account: found.account };
}

// A post kept by hand is keyed in the decision log by its id: manual_posts:<mid>:posted:<g>, where g counts this brand's
// earlier events for that mid. manual_posts.id was a plain rowid, reused after a delete; since M3 the id is posts.id (the
// copied rows kept theirs), and a post is removed, never deleted, so an id is no longer reused. The generation stays.
const keyRange = (mid) => { const lo = `manual_posts:${mid}:posted:`; return [lo, lo.slice(0, -1) + ';']; };
const nextGen = (mid) => {
  try { return one('SELECT COUNT(*) AS n FROM learning_events WHERE brand_id = ? AND dedupe_key >= ? AND dedupe_key < ?', B(), ...keyRange(mid))?.n || 0; } catch { return 0; }
};
// The newest posted event of that manual post: { id, g }, or null.
const lastPosted = (mid, productionId) => {
  try {
    const r = one('SELECT id, dedupe_key FROM learning_events WHERE brand_id = ? AND dedupe_key >= ? AND dedupe_key < ? AND subject_type = \'production\' AND subject_id = ? ORDER BY id DESC LIMIT 1', B(), ...keyRange(mid), String(productionId));
    return r ? { id: r.id, g: Number(r.dedupe_key.split(':').pop()) || 0 } : null;
  } catch { return null; }
};

// One outcome/posted row per post, not per production, so a re-post after an undo and a link to a new video both record
// (the same post marked twice is ignored by the dedupe key).
const recordPosted = (productionId, userId, how, dedupeKey, extra = {}, parent = null) => ledger.record({ userId }, { kind: 'outcome', action: 'posted',
  subject: { type: 'production', id: productionId }, dedupeKey, parent, payload: { posted: true, how, ...extra } });

// Every linked production, read with its own account, 20 posts per Display API call (its limit). Returns how many got
// new numbers.
export async function pullAll() {
  const rows = all('SELECT id, tiktok_video_id, tiktok_account_id FROM productions WHERE brand_id = ? AND tiktok_video_id IS NOT NULL ORDER BY id', B());
  return accounts.pullGrouped(rows, (r, vid) => saveSnapshot(r.id, vid, r.tiktok_video_id));
}

export async function pullOne(id) {
  const p = production.get(id);
  if (!p?.tiktok_video_id) throw new Error('Link the TikTok post first.');
  if (!tiktok.account()) throw new Error('Connect the TikTok account first, on the TikTok page.');
  const acct = p.tiktok_account_id ? accounts.accountOf(p) : tiktok.account();
  if (!acct) throw new Error(`This post is on ${accounts.accountLine(p)}. Connect that account again to pull its numbers.`);
  const [vid] = await tiktok.queryVideos([p.tiktok_video_id], acct);
  if (!vid) throw new Error('TikTok did not return the post.');
  saveSnapshot(p.id, vid, p.tiktok_video_id);
}

// The last numbers of a production's post on a platform, pulled or typed, with its share rate (shares / views), or null.
export function latest(id, platform = 'tiktok') {
  const src = sourcesOf(platform);
  const s = one(`SELECT ${SNAPSHOT_ROW.join(', ')} FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND source IN (${src.map(() => '?').join(', ')})
    AND ${pieceRows()} ORDER BY taken_at DESC, id DESC LIMIT 1`, Number(id), B(), ...src);
  return s ? { ...s, share_rate: s.views && s.shares !== null ? s.shares / s.views : null } : null;
}
// Each number's last known value on a platform (a snapshot may hold only some of them), or null with none at all.
export function lastKnown(id, platform = 'tiktok') {
  const src = sourcesOf(platform);
  const rows = all(`SELECT ${SNAPSHOT_ROW.join(', ')} FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND source IN (${src.map(() => '?').join(', ')})
    AND ${pieceRows()} ORDER BY taken_at DESC, id DESC`, Number(id), B(), ...src);
  if (!rows.length) return null;
  return Object.fromEntries(Object.keys(NUMBERS).map(k => [k, rows.find(r => r[k] !== null && r[k] !== undefined)?.[k] ?? null]));
}
export const metricsText = m => (m ? [`${Number(m.views || 0).toLocaleString('en')} views`,
  m.share_rate === null ? null : `share rate ${(m.share_rate * 100).toFixed(2)}%`].filter(Boolean).join(' · ') : 'no numbers yet');

// Demo mode: the TikTok draft of this production posted on the demo account, as a person would in the app.
// Returns the post's link, to paste.
export function simulate(id) {
  const p = production.get(id);
  if (tiktok.account()?.mode !== 'demo') throw new Error('Demo mode only.');
  if (!p?.publish_id) throw new Error('Send it to the TikTok drafts first.');
  const videoId = tiktok.simulatePost(p.publish_id);
  if (!videoId) throw new Error('The demo draft is gone.');
  return demoLink(p);
}
// The link of a draft posted on the demo account, or null.
export function demoLink(p) {
  if (!p?.publish_id || tiktok.account()?.mode !== 'demo') return null;
  const v = one('SELECT id FROM demo_videos WHERE publish_id = ? AND brand_id = ? AND posted = 1', p.publish_id, B());
  return v ? `https://www.tiktok.com/@demo/video/${v.id}` : null;
}

// ---------------------------------------------------------------- what is left to post, and the posts made by hand
// Where a piece comes from: "original" when it, or the piece it was made from, is built on another creator's video;
// "ai" when it is AI-made (lib/ailabel.js isAi); else "own", the team's own material.
export const ROUTES = { own: 'Own material', ai: 'AI-made', original: 'Another creator\'s video' };
export function routeOf(p, ai = ailabel.isAi(p)) {
  for (let cur = p, seen = new Set(); cur && !seen.has(cur.id); seen.add(cur.id), cur = cur.parent_id ? production.get(cur.parent_id) : null) {
    if (cur.upload_source === 'original') return 'original';
  }
  return ai ? 'ai' : 'own';
}
// An offer variant (5, 10, 15 in the brand's money), or a static with a voucher.
export const isVoucher = p => p?.variant_axis === 'offer' || Number(json(p?.design, null)?.words?.voucher) > 0;
// The post caption: a video's or a variant's words, else a static's ad text. Empty when none was written.
export const captionOf = p => production.wordsOf(p).caption || json(p.design, null)?.ad?.primary_text || '';
const isVideo = p => Boolean(production.songVideo(p) || production.baseVideo(p));

// The finished pieces with no post yet, in the order to post them: the team's own material, then AI-made, then the
// vouchers (secondary: 1-2 voucher posts, the rest on organic interest), then the pieces built on another creator's
// video (their rule is not decided yet). In each group a piece already in the TikTok drafts comes first, then the one
// that has waited longest. A piece made outside Vetto (lib/stats-import.js) has no file to post: it never waits here.
const groupOf = x => (x.route === 'original' ? 3 : x.voucher ? 2 : x.route === 'ai' ? 1 : 0);
export function toPost() {
  const rows = all(`SELECT * FROM productions p WHERE p.brand_id = ? AND p.status = 'done' AND p.tiktok_video_id IS NULL
    AND COALESCE(p.upload_source, '') != 'outside'
    AND NOT EXISTS (SELECT 1 FROM hand_posts m WHERE m.production_id = p.id AND m.brand_id = p.brand_id)`, B());
  return rows.map(p => { const ai = ailabel.isAi(p); return { p, ai, route: routeOf(p, ai), voucher: isVoucher(p), account: social.pieceAccount(p) }; })
    .sort((a, b) => groupOf(a) - groupOf(b) || Number(Boolean(b.p.publish_id)) - Number(Boolean(a.p.publish_id))
      || String(a.p.finished_at || a.p.created_at).localeCompare(String(b.p.finished_at || b.p.created_at)) || a.p.id - b.p.id);
}

// Typed numbers as counts ("1,204", "1.2K"); an empty field stays null. A number that cannot be read is an error.
function numbersOf(body = {}) {
  return Object.fromEntries(Object.entries(NUMBERS).map(([k, label]) => {
    const v = body[k];
    if (v === undefined || v === null || String(v).trim() === '') return [k, null];
    const n = parseCount(v);
    if (n === null) throw new Error(`${label}: type a number, such as 1,204 or 1.2K.`);
    return [k, n];
  }));
}
const saveNumbers = (id, platform, n) => run(`INSERT INTO metric_snapshots (brand_id, production_id, source, ${Object.keys(NUMBERS).join(', ')})
  VALUES (?, ?, ?, ${Object.keys(NUMBERS).map(() => '?').join(', ')})`, B(), id, `typed:${platform}`, ...Object.values(n));

// Numbers typed from the app for a piece's post on `platform`. Returns false when every field was empty.
export function typeNumbers(id, platform, body = {}) {
  if (!PLATFORMS[platform]) throw new Error('Pick TikTok or Instagram.');
  const n = numbersOf(body);
  if (Object.values(n).every(v => v === null)) return false;
  saveNumbers(Number(id), platform, n);
  return true;
}

// "Mark as posted", from the post's link and the account it is on (`accountId`, picked on the page; the link's @handle
// wins when it is a known account). A TikTok video on an account connected through the API goes through link(), so its
// numbers are pulled. An Instagram post, a TikTok carousel or static, or a TikTok video on an account posted by hand is
// kept as a post made by hand. Numbers typed with it are saved for that platform.
// Returns { platform, measured, typed, account, note }.
export async function markPosted(id, text, { userId = null, numbers = {}, follow, accountId = null } = {}) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  if (p.status !== 'done') throw new Error('Only a finished piece is posted.');
  const n = numbersOf(numbers);
  const { typed, platform, post, where } = await parsePost(text, { follow });
  let measured = false;
  const { account, note } = social.forPost({ chosen: accountId, url: where, platform });
  // With no account added yet (account null), a TikTok video goes through link() as before.
  if (pulled(p, platform, account)) measured = (await link(p.id, typed, { follow, accountId: account?.id, userId })).measured;
  else { const mid = keep(p, platform, post.id, post.url, userId, account?.id); if (mid) recordPosted(p.id, userId, 'manual', `manual_posts:${mid}:posted:${nextGen(mid)}`); }
  const has = Object.values(n).some(v => v !== null);
  if (has) saveNumbers(p.id, platform, n);
  return { platform, measured, typed: has, account, note };
}
// A pasted link: its platform, the post's id and the link to keep, and the address its @handle is read from.
export async function parsePost(text, { follow } = {}) {
  const typed = String(text || '').trim();
  const full = /^((www|m)\.)?instagram\.com\//i.test(typed) ? `https://${typed}` : typed;
  const ig = detect(full);
  if (ig?.platform === 'instagram') return { typed, platform: 'instagram', post: { id: ig.shortcode, url: ig.url }, where: full };
  if (!/tiktok\.com\//i.test(typed) && !/^\d{15,25}$/.test(typed)) throw new Error('Paste the link of the post, from TikTok or Instagram.');
  const post = await postOf(typed, { follow });
  return { typed, platform: 'tiktok', post, where: post.url || typed };
}
// A TikTok video on an account connected through the API (or before any account exists) is linked, so its numbers are
// pulled; everything else is kept as a post made by hand.
const pulled = (p, platform, account) => platform === 'tiktok' && isVideo(p) && (!account || social.isLinked(account));

// "Mark as posted" before the link is at hand (several pieces at once, from the queue on Posting): the post is kept on
// its account's platform with no link yet. Its numbers are typed that evening, and its link is added on Posted.
// The account is the one given, else the piece's. With accounts in use, a piece with none is refused.
// Returns { account, platform }.
export function markWithoutLink(id, { userId = null, accountId = null } = {}) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  if (p.status !== 'done') throw new Error('it is not finished yet.');
  if (p.tiktok_video_id || one('SELECT id FROM hand_posts WHERE production_id = ? AND brand_id = ?', p.id, B())) throw new Error('it is posted already.');
  const account = accountId ? social.get(accountId) : social.pieceAccount(p);
  if (account?.archived_at) throw new Error(`it is for ${account.name}, which is archived.`);
  if (!account && social.list().length) throw new Error('it has no account yet: move it to one first.');
  const platform = account?.platform || 'tiktok';
  const mid = records.add({ kind: 'hand', production_id: p.id, platform, post_id: null, url: null, posted_by: userId, account_id: account?.id || null }, { fresh: true }).id;
  if (account) run('UPDATE productions SET account_id = COALESCE(account_id, ?) WHERE id = ? AND brand_id = ?', account.id, p.id, B());
  recordPosted(p.id, userId, 'manual', `manual_posts:${mid}:posted:${nextGen(mid)}`);
  return { account, platform };
}

// The link of a post kept by hand, added later (or changed). On a TikTok video whose account is connected through the
// API, the post is linked like any other (link(): its numbers are pulled from then on) and the row kept by hand goes.
// Returns { measured, account, note, productionId }.
export async function addLink(postId, text, { follow, userId = null } = {}) {
  const m = one('SELECT * FROM hand_posts WHERE id = ? AND brand_id = ?', Number(postId), B());
  if (!m) throw new Error('That post was removed.');
  const p = production.get(m.production_id);
  if (!p) throw new Error('This production does not exist.');
  const { typed, platform, post, where } = await parsePost(text, { follow });
  if (platform !== m.platform) throw new Error(`This post is marked on ${PLATFORMS[m.platform]}: paste its ${PLATFORMS[m.platform]} link.`);
  const { account, note } = social.forPost({ chosen: m.account_id, url: where, platform });
  if (pulled(p, platform, account)) {
    // the row kept by hand becomes the linked post (lib/post-records.js linked): it is no longer deleted
    const r = await link(p.id, typed, { follow, accountId: account?.id, userId, supersedes: lastPosted(m.id, p.id), row: m.id });
    return { measured: r.measured, account, note, productionId: p.id };
  }
  const other = one('SELECT production_id FROM hand_posts WHERE platform = ? AND post_id = ? AND id != ? AND brand_id = ?', platform, post.id, m.id, B());
  if (other) throw new Error(`This post is already linked to production #${other.production_id}.`);
  run('UPDATE posts SET post_id = ?, url = ?, account_id = COALESCE(?, account_id) WHERE id = ? AND brand_id = ?', post.id, post.url, account?.id || null, m.id, B());
  return { measured: false, account, note, productionId: p.id };
}
function keep(p, platform, postId, url, userId, accountId = null) {
  const other = one('SELECT production_id FROM hand_posts WHERE platform = ? AND post_id = ? AND production_id != ? AND brand_id = ?', platform, postId, p.id, B());
  if (other) throw new Error(`This post is already linked to production #${other.production_id}.`);
  const had = one('SELECT id FROM hand_posts WHERE production_id = ? AND platform = ? AND post_id = ? AND brand_id = ?', p.id, platform, postId, B());
  if (had) return null;   // already kept: its posted row was recorded then
  // a post a piece already recorded (lib/pieces.js recordPost) is filled in, not added again (the duplicate rule)
  const mid = records.add({ kind: 'hand', production_id: p.id, platform, post_id: postId, url, posted_by: userId, account_id: accountId, source: 'hand' }).id;
  // The piece keeps the account it was made for; a piece with none takes the account of its first post.
  if (accountId) run('UPDATE productions SET account_id = COALESCE(account_id, ?) WHERE id = ? AND brand_id = ?', accountId, p.id, B());
  return mid;
}

// A post marked by mistake: gone, with its typed (or imported) numbers. The piece is back in the queue, unless it was
// made outside Vetto (it has no file to post).
export function unmark(postId, { userId = null } = {}) {
  const m = one('SELECT * FROM hand_posts WHERE id = ? AND brand_id = ?', Number(postId), B());
  if (!m) return null;
  records.remove(m.id);   // removed, not deleted
  if (!one('SELECT id FROM hand_posts WHERE production_id = ? AND platform = ? AND brand_id = ?', m.production_id, m.platform, B())) {
    run('DELETE FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND source IN (?, ?)', m.production_id, B(), `typed:${m.platform}`, `import:${m.platform}`);
  }
  const last = lastPosted(m.id, m.production_id);
  ledger.record({ userId }, { kind: 'decide', action: 'undo', subject: { type: 'production', id: m.production_id }, parent: last?.id ?? null,
    dedupeKey: last ? `manual_posts:${m.id}:undo:${last.g}` : `manual_posts:${m.id}:undo:orphan:${m.production_id}:${nextGen(m.id)}`, payload: { undid: 'posted' } });
  return m;
}

// The posts of the last `days` days, newest first: TikTok videos linked to their piece, and the posts made by hand,
// each with its last numbers. `posted_at` is when it was linked or marked.
export function recent({ days = 7 } = {}) {
  const since = `-${Number(days) || 7} days`;
  const linked = all(`SELECT p.id AS production_id, p.title, 'tiktok' AS platform, p.tiktok_share_url AS url, p.tiktok_video_id AS post_id,
    p.tiktok_linked_at AS posted_at, NULL AS manual_id, ${LINKED_ACCOUNT} AS account_id
    FROM productions p WHERE p.brand_id = ? AND p.tiktok_video_id IS NOT NULL AND p.tiktok_linked_at >= datetime('now', ?)`, B(), since);
  const made = all(`SELECT m.production_id, p.title, m.platform, m.url, m.post_id, m.posted_at, m.id AS manual_id, m.account_id
    FROM hand_posts m JOIN productions p ON p.id = m.production_id AND p.brand_id = m.brand_id WHERE p.brand_id = ? AND m.posted_at >= datetime('now', ?)`, B(), since);
  return [...linked, ...made].sort((a, b) => String(b.posted_at).localeCompare(String(a.posted_at)))
    .map(x => ({ ...x, numbers: latest(x.production_id, x.platform) }));
}
// How many posts were linked or marked today, on the laptop's calendar.
export const postedToday = () => one(`SELECT
  (SELECT COUNT(*) FROM productions WHERE brand_id = ? AND tiktok_video_id IS NOT NULL AND date(tiktok_linked_at, 'localtime') = date('now', 'localtime'))
  + (SELECT COUNT(*) FROM hand_posts WHERE brand_id = ? AND date(posted_at, 'localtime') = date('now', 'localtime')) AS n`, B(), B()).n;
// The same, per account: a Map from the account's id (null: no account) to today's posts.
export function postedTodayBy() {
  const rows = all(`SELECT account_id, COUNT(*) AS n FROM (
      SELECT ${LINKED_ACCOUNT} AS account_id FROM productions p
        WHERE p.brand_id = ? AND p.tiktok_video_id IS NOT NULL AND date(p.tiktok_linked_at, 'localtime') = date('now', 'localtime')
      UNION ALL SELECT account_id FROM hand_posts WHERE brand_id = ? AND date(posted_at, 'localtime') = date('now', 'localtime'))
    GROUP BY account_id`, B(), B());
  return new Map(rows.map(r => [r.account_id, r.n]));
}
