// The brand end clip (system/CONTENT-BRAIN.md, section 4): 2 to 4 seconds of the brand's real app on a phone, a swipe on a
// dish, filmed by the team and uploaded once on the Brand brain page (routes/end-clip.js). A generated video plays it after
// its shots, under the end card (lib/hypit-source.js generatedSource), when its box is ticked (productions.end_clip_on: by
// default only for a branded piece), and so does its footage without text, which its variants are rendered on. Branding
// is the team's choice per piece (5 Oct 2026): a human piece may end with no brand at all.
// It is real footage, not AI, so the rule against phone screens in generated shots still holds. It costs nothing, so the
// estimate does not change.
// It is added after the last shot, and the video gets longer by the clip: every paid second of the shot list still plays,
// and the shot list keeps the 8, 10 or 15 s its timing was written for. Cutting the last shot short instead would pay for
// seconds nobody sees and could cut its payoff.
// The file lives in the uploads folder; a settings row says which one it is.
import fs from 'node:fs';
import path from 'node:path';
import { brandFileForRead } from './brand-files.js';
import { db, one, run, json } from './db.js';

db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
const KEY = 'brand_end_clip';

// mp4 or mov, by its type or, when the browser sends a generic type, by its extension.
const TYPES = { 'video/mp4': '.mp4', 'video/quicktime': '.mov' };
export const extOf = file => TYPES[file?.mimetype] || ['.mp4', '.mov'].find(x => path.extname(String(file?.originalname || '')).toLowerCase() === x) || null;
export const LIMITS = { min: 1, max: 6 };
const r1 = v => Math.round(Number(v) * 10) / 10;
// Its length on the timeline: at 0.1 s, and never past its last frame.
export const seconds = d => Math.floor(Number(d) * 10 + 1e-6) / 10;

// What refuses a clip. `meta` is { width, height, duration } from production.probe, turned upright already.
export function issues(meta) {
  const d = Number(meta?.duration) || 0;
  return [!(d >= LIMITS.min && d <= LIMITS.max) && `It is ${r1(d)} s long: the clip is ${LIMITS.min} to ${LIMITS.max} s.`,
    !(meta?.height > meta?.width) && `It is ${meta?.width}×${meta?.height}, not vertical: film it upright, 9:16.`].filter(Boolean);
}

// The clip in use, or null when none is set or its file is gone.
export function current() {
  const c = json(one('SELECT value FROM settings WHERE key = ?', KEY)?.value, null);
  return c?.file && fs.existsSync(fileOf(c)) ? c : null;
}
export const fileOf = c => brandFileForRead('uploads', path.basename(c.file));

// `file` is the upload's name in the uploads folder. A new clip replaces the old one and its file: a video already
// made keeps it, since its Hypit project has its own copy.
export function save(file, meta, userId = null) {
  const old = current();
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', KEY, JSON.stringify({
    file: path.basename(file), duration: seconds(meta.duration), width: meta.width, height: meta.height, audio: Boolean(meta.audio),
    by: userId, at: new Date().toISOString() }));
  if (old && old.file !== path.basename(file)) fs.rmSync(fileOf(old), { force: true });
}
export function remove() {
  const old = current();
  run('DELETE FROM settings WHERE key = ?', KEY);
  if (old) fs.rmSync(fileOf(old), { force: true });
}
