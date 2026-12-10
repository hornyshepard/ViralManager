// "Adapt this ad" on the Ads library (routes/library.js): a winning ad becomes a Radar save, so the normal analysis reads
// it with the same depth as a curator's save, with its four parts, and the team adapts it part by part (lib/parts.js).
// - A TikTok or Instagram post: saved as that post, and its video pack is measured as usual.
// - A direct video link (.mp4, .webm, .mov) the video pack can download: platform 'web', measured the same way.
// - Anything else: the save keeps the ad's words and thumbnail only, and the analysis works from the caption, as it does
//   today without a pack.
// The save's signal is 'library' and its note says where it comes from; the prompts read both (claude.js), and its
// adaptations are ads by default. The analysis is the only paid call (its estimate on the button, lib/analysis-cost.js), and only on the click. The save keeps the library id (library_id): the card links to
// it, and the unit page links back.
import { one, all, run, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { modes } from './config.js';
import { detect } from './platforms.js';
import * as winning from './winning.js';
import * as jobs from './jobs.js';
import { analysisUsd } from './analysis-cost.js';

addColumn('radar_items', 'library_id', 'TEXT');
export const VIDEO_LINK = /^https?:\/\/\S+\.(mp4|webm|mov|m4v)(?:[?#]|$)/i;

// Where the save's media comes from: { platform, url, video_id, media }.
export function sourceOf(x) {
  const post = detect(x?.media_url);
  if (post) return { platform: post.platform, url: post.url, video_id: post.platform === 'instagram' ? post.id : null, media: true };
  if (VIDEO_LINK.test(x?.media_url || '')) return { platform: 'web', url: x.media_url, video_id: null, media: true };
  return { platform: 'web', url: x?.media_url || x?.thumbnail_url || `/library?q=${encodeURIComponent(x?.brand || x?.id || '')}#ex-${x?.id}`, video_id: null, media: false };
}

export const noteOf = (x, ctx = brandCtx()) => {
  const proof = winning.proofText(x);
  return `Adapted from the ads library: ${x.brand || 'an unknown brand'}. A winning ad${proof ? ` (${proof})` : ''}: adapt it as a ${ctx.core.name} ad, part by part: style, layout, copy, strategy.`.slice(0, 500);
};
const captionOf = x => [...new Set([x.title, x.hook].filter(Boolean))].join(' / ').slice(0, 300) || null;

// The cost line next to the button.
export const costLine = x => `${modes.claude === 'demo' ? 'Claude is in demo mode: no cost.' : `The analysis is one Claude call, about $${analysisUsd().toFixed(2)}.`}${sourceOf(x).media ? '' : ' No video to download: it reads the ad\'s picture and words.'}`;

// The save for one library example, made once. An example already adapted, or a post already in the Radar, gives that
// save back (`duplicate`); the existing save is linked to the example when it had no link.
export function adapt(exampleId, { lib = winning.load(), userId = null, analyze = jobs.analyzeRadar } = {}) {
  const x = (lib?.items || []).find(w => w.id === String(exampleId));
  if (!x) throw new Error('This example is not in the library any more. Reload the page.');
  const had = one('SELECT id FROM radar_items WHERE library_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 1', x.id, B());
  if (had) return { id: had.id, duplicate: true };
  const src = sourceOf(x);
  const same = src.media ? one('SELECT id, library_id FROM radar_items WHERE url = ? AND brand_id = ?', src.url, B()) : null;
  if (same) {
    if (!same.library_id) run('UPDATE radar_items SET library_id = ? WHERE id = ? AND brand_id = ?', x.id, same.id, B());
    return { id: same.id, duplicate: true };
  }
  const id = Number(run(`INSERT INTO radar_items (brand_id, url, platform, video_id, author_name, title, thumbnail_url, why, signal, library_id, saved_by, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'library', ?, ?, 'library')`, B(), src.url, src.platform, src.video_id, x.brand || null, captionOf(x), x.thumbnail_url || null,
  noteOf(x), x.id, userId).lastInsertRowid);
  jobs.spawn(analyze(id));
  return { id, duplicate: false, media: src.media };
}

// For the library cards: example id → the latest save made from it.
export const adaptedMap = () => new Map(all('SELECT library_id, MAX(id) AS id FROM radar_items WHERE brand_id = ? AND library_id IS NOT NULL GROUP BY library_id', B()).map(r => [r.library_id, r.id]));
