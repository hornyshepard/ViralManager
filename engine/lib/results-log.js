// The 2-minute daily results log (Vetto HQ, 20 Oct 2026; .claude/board/ANALIZA-CURS-2026-10-19.md §7, step 5). What
// Vetto proposes is grounded only once it knows what worked, and since 15 Oct the posts are made outside Vetto. So once a
// day, on a phone, a person types what was posted and how it did, on Posting → Numbers (routes/posting.js):
// - a post made outside Vetto (addPost): its link, its account, the day, its hook and its format, and, when there is
//   one, the Radar save it came from. It comes in the way lib/stats-import.js brings a post in, with no new table: a
//   finished upload with upload_source 'outside' and no file (its hook as its first words), its post in manual_posts,
//   its content format (POV, a skit…) as a precedent (lib/precedents.js, kind FORMAT_KIND). A post of a Vetto piece is
//   marked as posted the usual way (posted.markPosted), with its content format.
// - each recent post's views, likes, comments, shares and saves at about 24 h (posted.typeNumbers): the posts that are
//   due come first (posts, stateOf);
// - the FeedMe app's downloads and vouchers used that day (lib/downloads.js).
// From there the numbers reach what reads them: the prompts' team choices and the Brand brain (lib/decisions.js), the
// precedents' evidence, and Now's next step (lib/next.js, due). Nothing here calls TikTok, Instagram or Claude.
import { one, all, run, tx, today } from './db.js';
import { B } from './brand-context.js';
import * as posted from './posted.js';
import * as social from './social-accounts.js';
import * as tiktok from './tiktok.js';
import * as precedents from './precedents.js';
import { OUTSIDE, postedAtOf } from './stats-import.js';
import { FORMAT_KIND } from './learnings.js';

// A post's numbers are due once it is this old: the plan says "at 24 h", and a post from late last night is typed with
// the rest at 21:00.
export const DUE_AFTER_H = 18;
const HOUR = 3.6e6;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const utc = d => d.toISOString().slice(0, 19).replace('T', ' ');
// SQLite keeps UTC as "YYYY-MM-DD HH:MM:SS": as milliseconds, 0 when missing.
const ms = s => { const t = s ? Date.parse(`${String(s).replace(' ', 'T')}${/Z|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z'}`) : NaN; return Number.isNaN(t) ? 0 : t; };
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const dayLabel = at => new Date(ms(at)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// ---------------------------------------------------------------- the posts whose numbers are typed
// Where a post's numbers at about 24 h stand: 'early' (under 18 h old), 'due' (18 h or older, and nothing typed or
// pulled since it turned 18 h), or 'done'.
export function stateOf(x, now = Date.now()) {
  const at = ms(x.posted_at);
  if (at && now - at < DUE_AFTER_H * HOUR) return 'early';
  const taken = ms(x.numbers?.taken_at);
  return taken && (!at || taken - at >= DUE_AFTER_H * HOUR) ? 'done' : 'due';
}

// The posts of the last 7 days whose numbers a person types (made by hand or outside Vetto; every post while TikTok is
// not connected, since a post linked through the API is pulled every 6 hours), each with its state and its age in hours.
export function posts({ now = Date.now() } = {}) {
  const api = Boolean(tiktok.account());
  return posted.recent().filter(x => x.manual_id || !api)
    .map(x => ({ ...x, state: stateOf(x, now), hours: ms(x.posted_at) ? Math.floor((now - ms(x.posted_at)) / HOUR) : null }));
}
// The posts whose numbers at about 24 h are due now, oldest first.
export const due = ({ now = Date.now() } = {}) => posts({ now }).filter(x => x.state === 'due').reverse();

// ---------------------------------------------------------------- adding a post
// The content formats typed before, the most used first: the field's suggestions.
export const formats = () => all(`SELECT p.value FROM precedents p LEFT JOIN precedent_evidence e ON e.precedent_id = p.id
  WHERE p.brand_id = ? AND p.kind = ? GROUP BY p.id ORDER BY COUNT(e.id) DESC, p.value LIMIT 30`, B(), FORMAT_KIND).map(r => r.value);
// A format as typed, written the way it was written before when it is the same word ("Skit" is "skit").
function formatOf(v) {
  const f = clean(v, 60);
  return f ? one('SELECT value FROM precedents WHERE brand_id = ? AND kind = ? AND lower(value) = lower(?)', B(), FORMAT_KIND, f)?.value || f : '';
}
// The pieces a post can be: the finished ones with no post yet (posted.toPost), newest first.
export const pieces = (n = 30) => posted.toPost().map(x => x.p).sort((a, b) => b.id - a.id).slice(0, n);
// The saves a post can come from: the newest on the Radar.
export const saves = (n = 30) => all(`SELECT id, author_name, title FROM radar_items WHERE brand_id = ? AND status != 'archived' AND signal != 'study'
  ORDER BY id DESC LIMIT ?`, B(), n);

// When it was posted, as SQLite keeps it: a TikTok link carries the time; else the day picked (today: now; an earlier
// day: its noon, on the laptop's calendar).
function postedAt(platform, postId, day, now) {
  const fromId = platform === 'tiktok' ? postedAtOf(postId, { now }) : null;
  if (fromId) return utc(fromId);
  const d = String(day ?? '').trim() || today(now);
  const [y, m, dd] = d.split('-').map(Number);
  const noon = new Date(y, m - 1, dd, 12);
  if (!DAY.test(d) || today(noon) !== d) throw new Error('Pick the day it was posted, as on the calendar.');
  if (d > today(now)) throw new Error('That day has not happened yet.');
  return utc(d === today(now) ? now : noon);
}

// The day a post kept by hand went up, set again (Dumitru, 9 Nov 2026): a post moved to another link kept the old one's
// time. A TikTok link carries its own time, so for it the day may be left out, and a day other than the link's is
// refused; an Instagram post takes the day picked. Returns the post with its new time.
export function setDay(postId, day, { now = new Date() } = {}) {
  const m = one('SELECT * FROM manual_posts WHERE id = ?', Number(postId));
  if (!m) throw new Error('That post was removed.');
  const d = String(day ?? '').trim();
  const fromId = m.platform === 'tiktok' ? postedAtOf(m.post_id, { now }) : null;
  if (fromId && d && today(fromId) !== d) throw new Error(`Its TikTok link says it went up on ${today(fromId)}.`);
  if (!fromId && !d) throw new Error('Pick the day it was posted, as on the calendar.');
  const at = postedAt(m.platform, m.post_id, d, now);
  run('UPDATE manual_posts SET posted_at = ? WHERE id = ?', at, m.id);
  return { ...m, posted_at: at };
}

// After a post kept by hand moves to another TikTok link, its time is the new link's. Nothing for Instagram, or a post
// no longer kept by hand (linked through the API instead).
export function retime(postId) {
  const m = one('SELECT platform FROM manual_posts WHERE id = ?', Number(postId));
  return m?.platform === 'tiktok' ? setDay(postId, '') : null;
}

// The piece a post already is in Vetto (a post kept by hand, or a TikTok video linked to its piece): its id, or null.
export const pieceOfPost = (platform, postId) => (one('SELECT production_id FROM manual_posts WHERE platform = ? AND post_id = ? AND brand_id = ? ORDER BY id LIMIT 1', platform, postId, B())
  || (platform === 'tiktok' ? one('SELECT id AS production_id FROM productions WHERE tiktok_video_id = ? AND brand_id = ? ORDER BY id LIMIT 1', postId, B()) : null))?.production_id ?? null;

// ADD a post from the daily log. `body`: { url, account, day, hook, format, piece, save }. With `piece`, the post is that
// Vetto piece's (posted.markPosted: a TikTok video on an account connected through the API is linked, so its numbers are
// pulled). Without it, it is a post made outside Vetto. A post already in Vetto is refused, so nothing is counted twice.
// Returns { productionId, platform, account, note, postedAt, outside }.
export async function addPost(body = {}, { userId = null, follow, now = new Date() } = {}) {
  const url = String(body.url ?? '').trim();
  if (!url) throw new Error('Paste the link of the post, from TikTok or Instagram.');
  const accountId = Number(body.account) || null;
  const format = formatOf(body.format);
  const pieceId = Number(body.piece) || null;
  if (pieceId) {
    const r = await posted.markPosted(pieceId, url, { userId, follow, accountId });
    const m = one('SELECT * FROM manual_posts WHERE production_id = ? AND platform = ? AND brand_id = ? ORDER BY id DESC LIMIT 1', pieceId, r.platform, B());
    const at = m ? postedAt(r.platform, m.post_id, body.day, now) : null;
    if (m) run('UPDATE manual_posts SET posted_at = ? WHERE id = ? AND brand_id = ?', at, m.id, B());
    if (format) precedents.record({ kind: FORMAT_KIND, value: format, piece: pieceId, userId });
    return { productionId: pieceId, platform: r.platform, account: r.account, note: r.note, postedAt: at, outside: false };
  }
  const { platform, post, where } = await posted.parsePost(url, { follow });
  const there = pieceOfPost(platform, post.id);
  if (there) throw new Error(`This post is already in Vetto, as #${there}: type its numbers below.`);
  const { account, note } = social.forPost({ chosen: accountId, url: where, platform });
  const at = postedAt(platform, post.id, body.day, now);
  const saveId = Number(body.save) || null;
  if (saveId && !one('SELECT id FROM radar_items WHERE id = ? AND brand_id = ?', saveId, B())) throw new Error('That save is not on the Radar any more.');
  const hook = clean(body.hook, 150);
  const photo = /\/photo\//i.test(post.url || '') || (platform === 'instagram' && /\/p\//i.test(post.url || ''));
  const title = hook || `${account?.name || posted.PLATFORMS[platform]}, ${dayLabel(at)}`;
  return tx(() => {
    // The hook is the piece's first words (about 3 s), so its length counts with the other pieces' (precedents' voice).
    const pid = Number(run(`INSERT INTO productions (brand_id, kind, title, overlay, upload_kind, upload_source, status, account_id, radar_item_id,
        created_by, created_at, finished_at) VALUES (?, 'upload', ?, ?, ?, ?, 'done', ?, ?, ?, ?, ?)`,
    B(), title, JSON.stringify({ beats: hook ? [{ start: 0, end: 3, text: hook }] : [], caption: '' }), photo ? 'photo' : 'video', OUTSIDE,
    account?.id ?? null, saveId, userId, at, at).lastInsertRowid);
    run('INSERT INTO manual_posts (brand_id, production_id, platform, post_id, url, posted_by, posted_at, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      B(), pid, platform, post.id, post.url, userId, at, account?.id ?? null);
    if (format) precedents.record({ kind: FORMAT_KIND, value: format, piece: pid, userId });
    return { productionId: pid, platform, account, note, postedAt: at, outside: true };
  });
}
