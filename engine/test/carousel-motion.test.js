// Carousel video motion (lib/carousel.js makeVideo / videoArgs): 'none' keeps the old ffmpeg arguments exactly,
// 'panzoom' zooms even slides in and pans odd slides left to right, same 1080x1920 size and length.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-carousel-motion-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { videoArgs } = await import('../lib/carousel.js');
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const skip = !hasFfmpeg && 'ffmpeg not installed';

test('default motion is unchanged', () => {
  const args = videoArgs(['/u/a.png', '/u/b.png'], { seconds: 2.5, out: '/u/x.mp4', list: '/t/list.txt' });
  assert.deepEqual(args, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', '/t/list.txt',
    '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,format=yuv420p',
    '-t', '5', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', '/u/x.mp4']);
});

const slideFiles = () => ['red', 'blue'].map((c, i) => {
  const f = path.join(dir, `s${i}.png`);
  // a gradient so zoom and pan visibly change the frame
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `gradients=s=1080x1920:c0=${c}:c1=white:x0=0:y0=0:x1=1080:y1=1920`, '-frames:v', '1', f]);
  return f;
});
const probe = (f, what) => execFileSync('ffprobe', ['-v', 'error', ...what, '-of', 'csv=p=0', f]).toString().trim();
const grab = (f, t, out) => { execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', f, '-frames:v', '1', out]); return fs.readFileSync(out); };

test('panzoom makes a 1080x1920 video of slides x seconds', { skip }, () => {
  const out = path.join(dir, 'pz.mp4');
  execFileSync('ffmpeg', videoArgs(slideFiles(), { seconds: 2.5, motion: 'panzoom', out }), { timeout: 120000 });
  assert.equal(probe(out, ['-select_streams', 'v:0', '-show_entries', 'stream=width,height']), '1080,1920');
  assert.ok(Math.abs(Number(probe(out, ['-show_entries', 'format=duration'])) - 5) <= 0.2);
});

test('the first and last frames differ', { skip }, () => {
  const out = path.join(dir, 'pz.mp4');
  if (!fs.existsSync(out)) execFileSync('ffmpeg', videoArgs(slideFiles(), { seconds: 2.5, motion: 'panzoom', out }), { timeout: 120000 });
  // first slide zooms in, so its frame at 0.1 s differs from its frame at 2.3 s
  assert.notDeepEqual(grab(out, 0.1, path.join(dir, 'a.png')), grab(out, 2.3, path.join(dir, 'b.png')));
});
