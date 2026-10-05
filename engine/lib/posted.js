// A production's own TikTok post, measured as a sprint variant is (routes/sprints.js pullSprint), with the token of the
// account it is on (lib/tiktok-accounts.js).
// A draft sent to the TikTok inbox (lib/ailabel.js sendProduction, lib/tiktok.js uploadDraft) only gets a publish_id.
// TikTok gives the video id once a person posts the draft in the app, and the Display API reads only posts. So the
// person pastes the post's link on the production's page; the id is taken from it, and the scheduler (lib/scheduler.js)
// pulls the views, likes, comments and shares into metric_snapshots every 6 hours. The unit page shows them per piece.
// Reading the Display API is free. A short link from the app (vm.tiktok.com) is resolved by following its redirect.
import { one, all, run, addColumn } from './db.js';
import * as tiktok from './tiktok.js';
import * as accounts from './tiktok-accounts.js';
import * as production from './production.js';

for (const c of ['tiktok_video_id', 'tiktok_share_url', 'tiktok_linked_at']) addColumn('productions', c, 'TEXT');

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

function saveSnapshot(productionId, vid) {
  run(`INSERT INTO metric_snapshots (production_id, source, views, likes, comments, shares) VALUES (?, 'tiktok', ?, ?, ?, ?)`,
    productionId, vid.view_count ?? null, vid.like_count ?? null, vid.comment_count ?? null, vid.share_count ?? null);
}

// Links the post to the production. With accounts connected, the post must be on one of them (the draft's account is
// asked first): that account becomes the piece's, and its first numbers are pulled. A new post replaces the earlier
// one and its numbers.
export async function link(id, text, { follow } = {}) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  if (p.status !== 'done') throw new Error('Only a finished piece is posted.');
  const post = await postOf(text, { follow });
  const other = one('SELECT id FROM productions WHERE tiktok_video_id = ? AND id != ?', post.id, p.id);
  if (other) throw new Error(`This post is already linked to production #${other.id}.`);
  let found = { account: null, video: null };
  if (tiktok.account()) {
    found = await accounts.findPost(post.id, accounts.accountOf(p));
    if (!found.video) throw new Error(`That post is not on a connected TikTok account.${found.errors.length ? ` ${found.errors.join(' · ')}` : ''}`);
  }
  const vid = found.video;
  if (p.tiktok_video_id && p.tiktok_video_id !== post.id) run('DELETE FROM metric_snapshots WHERE production_id = ?', p.id);
  run(`UPDATE productions SET tiktok_video_id = ?, tiktok_share_url = ?, tiktok_linked_at = CURRENT_TIMESTAMP,
       tiktok_account_id = COALESCE(?, tiktok_account_id) WHERE id = ?`, post.id, vid?.share_url || post.url, found.account?.id || null, p.id);
  if (vid) saveSnapshot(p.id, vid);
  return { id: post.id, measured: Boolean(vid), account: found.account };
}

// Every linked production, read with its own account, 20 posts per Display API call (its limit). Returns how many got
// new numbers.
export async function pullAll() {
  const rows = all('SELECT id, tiktok_video_id, tiktok_account_id FROM productions WHERE tiktok_video_id IS NOT NULL ORDER BY id');
  return accounts.pullGrouped(rows, (r, vid) => saveSnapshot(r.id, vid));
}

export async function pullOne(id) {
  const p = production.get(id);
  if (!p?.tiktok_video_id) throw new Error('Link the TikTok post first.');
  if (!tiktok.account()) throw new Error('Connect the TikTok account first, on the TikTok page.');
  const acct = p.tiktok_account_id ? accounts.accountOf(p) : tiktok.account();
  if (!acct) throw new Error(`This post is on ${accounts.accountLine(p)}. Connect that account again to pull its numbers.`);
  const [vid] = await tiktok.queryVideos([p.tiktok_video_id], acct);
  if (!vid) throw new Error('TikTok did not return the post.');
  saveSnapshot(p.id, vid);
}

// The last numbers of a production's post, with its share rate (shares / views), or null.
export function latest(id) {
  const s = one('SELECT * FROM metric_snapshots WHERE production_id = ? ORDER BY taken_at DESC, id DESC LIMIT 1', Number(id));
  return s ? { ...s, share_rate: s.views ? (s.shares || 0) / s.views : null } : null;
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
  const v = one('SELECT id FROM demo_videos WHERE publish_id = ? AND posted = 1', p.publish_id);
  return v ? `https://www.tiktok.com/@demo/video/${v.id}` : null;
}
