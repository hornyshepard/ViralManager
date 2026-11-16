// Lens's two alive blocks on the saves page (rebrand stage 5; PLAN-ALIVE.md parts 11 and 12, picked by Dumitru 1-2 Nov
// 2026): the latest saves as a fan, and In focus, one save with why it matters. This file only chooses; routes/radar.js
// draws the still version and public/fx/lens.js adds the motion.
// - The fan: the newest saves that have a picture (an ad's picture, or a frame of the video).
// - In focus: among the recent saves, the one with the most look-alikes: saves with the same hook type, the default
//   dimension of Radar → Patterns (lib/patterns.js). If no two recent saves share one, the latest analysed save.
import fs from 'node:fs';
import path from 'node:path';
import { all, json } from './db.js';
import { B } from './brand-context.js';
import * as shelf from './radar-archive.js';
import * as patterns from './patterns.js';
import * as anatomy from './anatomy.js';
import { PACK_DIR, pictureFile, sh, bin } from './videopack.js';

export const RECENT = 30;   // "recent saves": the last 30 the team saved (not archived, not an account study)
export const FAN_MAX = 6;
export const DIMENSION = 'hook_type';

export const recent = () => all(`SELECT * FROM radar_items WHERE brand_id = ? AND signal != 'study' AND ${shelf.NOT_ARCHIVED} ORDER BY id DESC LIMIT ?`, B(), RECENT);

const packOf = i => { const p = json(i.pack, null); return p && !p.failed && p.sheets?.hook ? p : null; };
export const hasPicture = i => Boolean(packOf(i) || pictureFile(i.id));
// Same origin on purpose: the fan may draw the pictures in WebGL, which needs them unblocked (no CORS).
export const coverUrl = i => `/radar/${i.id}/cover`;

export const fan = (list = recent()) => list.filter(hasPicture).slice(0, FAN_MAX);

// The pick. list: newest first. Returns null when nothing is analysed yet.
export function pick(list = recent()) {
  const done = list.filter(i => i.analysis_status === 'done');
  if (!done.length) return null;
  const ids = new Set(done.map(i => i.id));
  // minAgeDays 0: a save's look-alikes count whatever the video's age; duplicates count once
  const g = patterns.group(patterns.rows().filter(r => ids.has(r.id)), DIMENSION, { source: 'save', minAgeDays: 0 });
  const newest = ids => Math.max(...ids);
  const best = g.groups.filter(x => x.n > 1)
    .sort((a, b) => b.n - a.n || newest(b.items.map(r => r.id)) - newest(a.items.map(r => r.id)))[0];
  const pool = best ? done.filter(i => best.items.some(r => r.id === i.id)) : done;
  const save = pool.find(hasPicture) || pool[0];
  return {
    save,
    seen: best ? { n: best.n, of: done.length, dimension: DIMENSION, value: best.value,
      meaning: anatomy.DIMENSIONS[DIMENSION].values[best.value] || '' } : null,
  };
}

// What the side card says, only from the save's own analysis: never a word that is not there.
export function why(i) {
  const a = json(i.analysis, {});
  const hook = a.hook?.verbal || a.hook?.on_screen_text || a.hook?.visual || '';
  return { title: a.format_name || a.comic_mechanism || '', format: a.format_definition || '', hook, why: a.hook?.why || a.keep || '' };
}

// The picture of a save, one frame: the ad's picture; slide 1 of a photo post; or the second frame of the video's hook
// sheet (the frame the Radar's list shows), cut once with ffmpeg and kept next to the sheet. null: nothing to show.
export async function coverFile(i) {
  const pic = pictureFile(i.id);
  if (pic) return path.join(PACK_DIR, String(i.id), pic);
  const p = packOf(i);
  if (!p) return null;
  const dir = path.join(PACK_DIR, String(p.from_item || i.id)), sheet = path.join(dir, p.sheets.hook);
  if (!fs.existsSync(sheet)) return null;
  if (p.kind === 'photo') return sheet;
  const out = path.join(dir, 'cover.jpg');
  if (fs.existsSync(out)) return out;
  if (!bin('ffmpeg')) return sheet;
  const tmp = path.join(dir, `cover-${process.pid}-${Date.now()}.jpg`);
  try {
    // the sheet: 4 x 3 frames of 240 x 426, 4 px apart (lib/videopack.js, sheets)
    await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-i', sheet, '-vf', 'crop=240:426:244:0', '-frames:v', '1', '-q:v', '3', tmp], 20000);
    fs.renameSync(tmp, out);
    return out;
  } catch { fs.rmSync(tmp, { force: true }); return sheet; }
}
