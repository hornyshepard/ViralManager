// Why a post did not travel (Signal → Diagnosis, 4 Nov 2026), before anyone blames the hook. The ad-creative skill's
// iterate mode reads a weak post as a weak hook; on 30-31 Oct the same captions went out on FMPT2 and Hongry Royalty
// minutes apart, and in every pair one copy got hundreds of views and the other single digits. Its funnel has no row
// for "the platform did not show it", so this page adds it, from the posts the engine already holds:
//   groups() → the same caption on two accounts or more within WINDOW_MIN minutes, each copy with its views as last read
// A group is a hypothesis (TikTok may hold back a copy it sees as a duplicate): the files are not compared. Free: no call.
import { all, pieceRows } from './db.js';
import { B } from './brand-context.js';

export const WINDOW_MIN = 120;
// A copy this many times the other's views is a gap worth showing.
export const GAP = 10;

// The caption a post went out with: the piece's overlay caption (imports, lib/stats-import.js), else its title.
const captionOf = r => { try { const o = JSON.parse(r.overlay || '{}'); if (o && typeof o.caption === 'string' && o.caption.trim()) return o.caption; } catch { /* the title then */ } return r.title || ''; };
// Two captions match when their words match: hashtags, emoji, case and punctuation aside.
export const keyOf = s => String(s || '').toLowerCase().replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

export function posts() {
  return all(`SELECT m.id, m.account_id, m.posted_at, m.url, p.title, p.overlay, s.name AS account,
      (SELECT MAX(views) FROM metric_snapshots x WHERE x.production_id = m.production_id AND ${pieceRows('x')}) AS views
    FROM manual_posts m JOIN productions p ON p.id = m.production_id LEFT JOIN social_accounts s ON s.id = m.account_id
    WHERE p.brand_id = ? AND m.platform = 'tiktok' AND m.account_id IS NOT NULL AND m.posted_at IS NOT NULL ORDER BY m.posted_at`, B())
    .map(r => ({ id: r.id, account: r.account || `Account ${r.account_id}`, accountId: r.account_id, at: r.posted_at, url: r.url, views: r.views,
      caption: captionOf(r), key: keyOf(captionOf(r)) }));
}

const minutes = (a, b) => Math.abs(Date.parse(String(a).replace(' ', 'T') + (/[Z+]/.test(a) ? '' : 'Z')) - Date.parse(String(b).replace(' ', 'T') + (/[Z+]/.test(b) ? '' : 'Z'))) / 60000;

// Groups of copies, newest first: the same caption on two accounts or more, each copy within WINDOW_MIN minutes of the
// group's first. A caption of fewer than 3 words is too common to call a copy. A group has a gap when its most viewed
// copy has GAP times the views of its least viewed one (or more).
export function groups(list = posts()) {
  const out = [];
  const used = new Set();
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (used.has(a.id) || !a.key || a.key.split(' ').length < 3) continue;
    const copies = [a];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!used.has(b.id) && b.key === a.key && minutes(a.at, b.at) <= WINDOW_MIN && !copies.some(c => c.accountId === b.accountId)) copies.push(b);
    }
    if (copies.length < 2) continue;
    copies.forEach(c => used.add(c.id));
    const known = copies.filter(c => c.views !== null).map(c => c.views);
    const hi = known.length ? Math.max(...known) : 0, lo = known.length ? Math.min(...known) : 0;
    out.push({ caption: a.caption, copies, minutes: Math.round(minutes(copies[0].at, copies.at(-1).at)),
      gap: known.length >= 2 && hi >= GAP * Math.max(1, lo) });
  }
  return out.sort((x, y) => String(y.copies[0].at).localeCompare(String(x.copies[0].at)));
}
