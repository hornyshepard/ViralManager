// Lens's two alive blocks on the saves page (rebrand stage 5; PLAN-ALIVE.md parts 11 and 12, picked by Dumitru 1-2 Nov
// 2026): the latest saves as a fan, and In focus, one save with why it matters. This file only chooses; routes/radar.js
// draws the still version and public/fx/lens.js adds the motion.
// - The fan: the newest saves that have a picture (an ad's picture, or a frame of the video).
// - In focus: among the recent saves, the one with the most look-alikes: saves with the same hook type, the default
//   dimension of Radar → Patterns (lib/patterns.js). If no two recent saves share one, the latest analysed save.
// - Pinned (R16): a person can pin one save of the brand to In focus. It stays there, whatever the ranking, until it is
//   unpinned or archived. The pin is the brand's (brand_settings 'focus_pin'), one at a time.
import fs from 'node:fs';
import path from 'node:path';
import { one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import * as shelf from './radar-archive.js';
import * as patterns from './patterns.js';
import * as anatomy from './anatomy.js';
import * as trends from './trends.js';
import { packDir, pictureFile, sh, bin } from './videopack.js';

export const RECENT = 30;   // "recent saves": the last 30 the team saved (not archived, not an account study)
export const FAN_MAX = 6;
export const DIMENSION = 'hook_type';

export const recent = () => all(`SELECT * FROM radar_items WHERE brand_id = ? AND signal != 'study' AND ${shelf.NOT_ARCHIVED} ORDER BY id DESC LIMIT ?`, B(), RECENT);

const packOf = i => { const p = json(i.pack, null); return p && !p.failed && p.sheets?.hook ? p : null; };
export const hasPicture = i => Boolean(packOf(i) || pictureFile(i.id));
// Same origin on purpose: the fan may draw the pictures in WebGL, which needs them unblocked (no CORS).
export const coverUrl = i => `/radar/${i.id}/cover`;

export const fan = (list = recent()) => list.filter(hasPicture).slice(0, FAN_MAX);

export const PIN_KEY = 'focus_pin';
// The pinned save, or null (none, deleted, or archived).
export function pinned() {
  const id = Number(one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', B(), PIN_KEY)?.value);
  return id ? one(`SELECT * FROM radar_items WHERE id = ? AND brand_id = ? AND ${shelf.NOT_ARCHIVED}`, id, B()) || null : null;
}
// Pins a save of this brand (replacing the pin before it). false: no such save, or it is archived.
export function pin(id) {
  if (!one(`SELECT id FROM radar_items WHERE id = ? AND brand_id = ? AND ${shelf.NOT_ARCHIVED}`, Number(id), B())) return false;
  run('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value', B(), PIN_KEY, String(Number(id)));
  return true;
}
export const unpin = () => run('DELETE FROM brand_settings WHERE brand_id = ? AND key = ?', B(), PIN_KEY).changes > 0;

const tiktokIdOf = i => String(i.url || '').match(/\/(video|photo)\/(\d+)/)?.[2];

// The pick. list: newest first. Returns null when nothing is analysed yet and nothing is pinned.
// A pinned save (pin: pinned() by default) is the pick, why = 'pinned', with its look-alikes when it has some.
// With trend data (trends.scoresFor: outperformance of the save's own TikTok video) the pick ranks by score x look-alikes
// and says why = 'radar'; without it the most look-alikes wins as before and why = 'lookalikes'.
export function pick(list = recent(), { scores, pin = pinned() } = {}) {
  const done = list.filter(i => i.analysis_status === 'done');
  if (!done.length) return pin ? { save: pin, seen: null, why: 'pinned' } : null;
  const ids = new Set(done.map(i => i.id));
  // minAgeDays 0: a save's look-alikes count whatever the video's age; duplicates count once
  const g = patterns.group(patterns.rows().filter(r => ids.has(r.id)), DIMENSION, { source: 'save', minAgeDays: 0 });
  if (pin) {
    const grp = g.groups.find(x => x.n > 1 && x.items.some(r => r.id === pin.id));
    return { save: pin, why: 'pinned', seen: grp ? { n: grp.n, of: done.length, dimension: DIMENSION, value: grp.value,
      meaning: anatomy.DIMENSIONS[DIMENSION].values[grp.value] || '' } : null };
  }
  const newest = ids => Math.max(...ids);
  const ids2 = done.map(tiktokIdOf).filter(Boolean);
  const sc = scores ?? (ids2.length ? trends.scoresFor(ids2) : new Map());
  const score = i => sc.get(tiktokIdOf(i)) || 0;
  if (done.some(i => score(i) > 0)) {
    const groupOf = i => g.groups.find(x => x.items.some(r => r.id === i.id));
    const rank = i => score(i) * Math.max(1, groupOf(i)?.n || 1);
    const save = [...done].sort((x, y) => rank(y) - rank(x) || hasPicture(y) - hasPicture(x) || y.id - x.id)[0];
    const grp = groupOf(save);
    return {
      save,
      seen: grp && grp.n > 1 ? { n: grp.n, of: done.length, dimension: DIMENSION, value: grp.value,
        meaning: anatomy.DIMENSIONS[DIMENSION].values[grp.value] || '' } : null,
      why: 'radar',
    };
  }
  const best = g.groups.filter(x => x.n > 1)
    .sort((a, b) => b.n - a.n || newest(b.items.map(r => r.id)) - newest(a.items.map(r => r.id)))[0];
  const pool = best ? done.filter(i => best.items.some(r => r.id === i.id)) : done;
  const save = pool.find(hasPicture) || pool[0];
  return {
    save,
    seen: best ? { n: best.n, of: done.length, dimension: DIMENSION, value: best.value,
      meaning: anatomy.DIMENSIONS[DIMENSION].values[best.value] || '' } : null,
    why: 'lookalikes',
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
  if (pic) return path.join(packDir(i.id), pic);
  const p = packOf(i);
  if (!p) return null;
  const dir = packDir(p.from_item || i.id), sheet = path.join(dir, p.sheets.hook);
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
