// 4:5 and 1:1 versions of a finished video, for the Meta feed (system/CONTENT-BRAIN.md, section 2 and phase 4: "the same,
// plus statics and 4:5 and 1:1 cuts"). Made on this laptop with ffmpeg, free, and checked like any video (lib/qa.js).
// - blur (the default): the whole 9:16 video sits in the middle at full height, over a blurred and darkened copy of
//   itself that fills the frame. Nothing is cut, so no word burned into the video is lost.
// - crop: the middle of the video fills the frame. The top and the bottom are cut, with any words there.
// Only filters this machine's ffmpeg has (scale, crop, boxblur, eq, lutyuv, overlay): no drawtext or libass.
// The versions are outputs of the same production ("Video 4:5", "Video 1:1"); making them again replaces them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { brandFile, brandFileForRead } from './brand-files.js';
import { run, json } from './db.js';
import { B } from './brand-context.js';
import { html } from './html.js';
import { bin } from './videopack.js';
import * as production from './production.js';
import * as qa from './qa.js';
// A brand upload (lib/brand-files.js): upFile to read (brand 1 falls back to the old folder during the one-week window), newFile to write.
const upFile = name => brandFileForRead('uploads', path.basename(String(name)));
const newFile = name => brandFile('uploads', name);

export const FORMATS = { '4:5': [1080, 1350], '1:1': [1080, 1080] };
export const MODES = { blur: 'Whole video on a blurred fill', crop: 'Centre crop' };
const log = (...a) => console.log('[reframe]', ...a);

function sh(cmd, args, timeout = 300000) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout, maxBuffer: 32 * 1024 * 1024 },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`)) : resolve(stdout))));
}

// The video the versions are made from: the one with the song when it is mixed in, else the finished video.
export const sourceOf = p => production.songVideo(p) || production.baseVideo(p);
export const can = p => Boolean(p && p.status === 'done' && !['carousel', 'static'].includes(p.kind) && sourceOf(p));
export const versionsOf = p => json(p?.outputs, []).filter(o => o.kind === 'video' && FORMATS[o.ratio]);

// The ffmpeg picture for one frame. The fill is drawn at an eighth of the size, blurred, then scaled up: fast and soft.
export function filterOf([w, h], mode = 'blur') {
  if (mode === 'crop') return `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,format=yuv420p[v]`;
  const [fw, fh] = [Math.round(w / 8), Math.round(h / 8)];
  return `[0:v]split=2[a][b];[a]scale=${fw}:${fh}:force_original_aspect_ratio=increase,crop=${fw}:${fh},boxblur=6:2,scale=${w}:${h},`
    + `eq=saturation=0.8,lutyuv=y=val*0.55,setsar=1[fill];[b]scale=${w}:${h}:force_original_aspect_ratio=decrease,setsar=1[fit];`
    + '[fill][fit]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]';
}

// The sound is copied as it is. No MP4 edit list, for Meta (section 8: finishing for Meta).
const encode = (from, to, size, mode) => sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', from, '-filter_complex', filterOf(size, mode),
  '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'copy', '-movflags', '+faststart', '-use_editlist', '0', to]);

const making = new Set();
export const busy = id => making.has(Number(id));

// Both versions, then their checks. It takes a few seconds, so the page waits for it (like mixing a song).
export async function make(id, { mode = 'blur' } = {}) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  if (!can(p)) throw new Error('The 4:5 and 1:1 versions are made from a finished video.');
  if (!Object.hasOwn(MODES, mode)) throw new Error('Pick the blurred fill or the centre crop.');
  if (making.has(p.id)) throw new Error('The 4:5 and 1:1 versions are already being made.');
  making.add(p.id);
  const src = sourceOf(p);
  const made = [];
  try {
    for (const [ratio, size] of Object.entries(FORMATS)) {
      const tag = ratio.replace(':', 'x');
      const name = `prod-${p.id}-${tag}-${crypto.randomBytes(6).toString('hex')}.mp4`;
      await encode(upFile(src.file), newFile(name), size, mode);
      made.push({ kind: 'video', file: name, label: `Video ${ratio}${src.song ? ' with song' : ''}${mode === 'crop' ? ', centre crop' : ''}`, mime: 'video/mp4',
        ratio, reframe: mode, from: src.file, suffix: `${src.song ? 'with-song-' : ''}${tag}${mode === 'crop' ? '-crop' : ''}` });
    }
    // The checks of each version: the size of its own frame, the production's length, and sound when its source has it.
    const now = production.get(p.id);
    const record = json(now.qa, null) || { videos: {}, sheet: null };
    record.videos ||= {};
    for (const o of made) {
      try {
        const result = await qa.check(newFile(o.file), { ...production.expectFor(now, src), size: FORMATS[o.ratio] });
        record.videos[o.file] = { label: o.label, ...result };
      } catch (e) { log(p.id, 'checks', e.message); record.error = `The checks could not run: ${e.message}`; }
    }
    const old = versionsOf(now);
    for (const o of old) delete record.videos[o.file];
    const outputs = [...json(now.outputs, []).filter(o => !old.some(x => x.file === o.file)), ...made];
    run('UPDATE productions SET outputs = ?, qa = ? WHERE id = ? AND brand_id = ?', JSON.stringify(outputs), JSON.stringify(record), p.id, B());
    for (const o of old) fs.rmSync(newFile(path.basename(o.file)), { force: true });
    return made;
  } catch (e) {
    for (const o of made) fs.rmSync(newFile(o.file), { force: true });
    throw e;
  } finally { making.delete(p.id); }
}

// ---------------------------------------------------------------- on the pages
// `back` is where the page returns after the click (the unit page's piece card), else the production's own page.
export const button = (p, { back = '', label = null } = {}) => html`<form method="post" action="/productions/${p.id}/reframe" class="row small">
  <input type="hidden" name="mode" value="blur">${back ? html`<input type="hidden" name="back" value="${back}">` : ''}
  <button>${label || (versionsOf(p).length ? 'Make 4:5 and 1:1 again' : 'Make 4:5 and 1:1')}</button></form>`;

// On a finished video's page: "Ad formats". The versions show with the other files, and their checks with the others.
// A static ad can start from a still of this video (lib/statics.js).
export function card(p) {
  if (!can(p)) return '';
  const have = versionsOf(p);
  const src = sourceOf(p);
  return html`<section class="card" id="formats"><h2>Ad formats</h2>
    <h3>4:5 and 1:1</h3>
    <p class="small muted">For the Meta feed: 1080×1350 and 1080×1080, made from ${src.song ? 'the video with the song' : 'this video'} on this laptop, at no charge, then checked like the video.
      ${have.length ? html`Made: ${have.map((o, k) => html`${k ? ', ' : ''}<b>${o.label}</b>`)}. Making them again replaces them.` : ''}</p>
    <form method="post" action="/productions/${p.id}/reframe" class="stack">
      <label class="check"><input type="radio" name="mode" value="blur" checked> <span><b>${MODES.blur}</b>: the whole video in the middle, a blurred and darkened copy behind it. No word in the video is cut.</span></label>
      <label class="check"><input type="radio" name="mode" value="crop"> <span><b>${MODES.crop}</b>: the middle fills the frame. Words near the top or the bottom are cut.</span></label>
      <div class="form-actions"><button class="primary">${have.length ? 'Make 4:5 and 1:1 again' : 'Make 4:5 and 1:1'}</button></div>
    </form>
    <h3>Static ad</h3>
    <form method="post" action="/statics" class="row">
      <input type="hidden" name="from_production" value="${p.id}"><button>Make a static from a still of this video</button>
      <span class="small muted">Our own layouts in 9:16, 4:5 and 1:1, drawn on this laptop at no charge.</span></form></section>`;
}
