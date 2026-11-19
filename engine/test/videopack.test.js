// Runs the real video pack (ffmpeg + Whisper) on a generated clip. Skipped when the tools are not installed.
import { test } from 'node:test';
import './as-feedme.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-pack-'));
process.env.ENGINE_DATA_DIR = dir;
process.env.ENGINE_VIDEO_PACK = 'on';   // test/setup.js turns it off; this test runs it on a local clip
const realModel = path.resolve(import.meta.dirname, '..', 'data', 'models', 'ggml-small.bin');
if (fs.existsSync(realModel)) process.env.WHISPER_MODEL = realModel;
const vp = await import('../lib/videopack.js');
const ready = vp.toolStatus().enabled;

test('video pack on a generated clip: frames, one cut, music, no leftover video', { skip: !ready && 'ffmpeg / yt-dlp not installed' }, async () => {
  const clip = path.join(dir, 'clip.mp4');
  // 3 s red + 3 s blue (one hard cut at 3 s), with a continuous tone underneath
  execFileSync('ffmpeg', ['-y', '-v', 'error',
    '-f', 'lavfi', '-i', 'color=c=red:s=360x640:d=3:r=30', '-f', 'lavfi', '-i', 'color=c=blue:s=360x640:d=3:r=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip]);
  const stages = [];
  const pack = await vp.buildPack(7, 'local', s => stages.push(s), { localFile: clip });
  assert.ok(Math.abs(pack.duration - 6) < 0.3, `duration ${pack.duration}`);
  assert.equal(pack.cuts, 1);
  assert.ok(Math.abs(pack.cut_times[0] - 3) < 0.2);
  assert.match(pack.music.verdict, /music under the voice/);
  assert.equal(pack.sheets.stamps.length, 12);
  const out = vp.packDir(7, 1);
  assert.ok(fs.existsSync(path.join(out, 'sheet.jpg')));
  assert.ok(fs.existsSync(path.join(out, 's_01.jpg')));
  assert.ok(!fs.existsSync(path.join(out, 'video.mp4')), 'the video file is deleted');
  assert.ok(!fs.existsSync(path.join(out, 'audio.wav')), 'the audio file is deleted');
  assert.equal(vp.packImages(7, pack).length, 2);
  assert.match(vp.packBrief(pack), /1 scene cuts at 3/);
  assert.ok(stages.includes('measuring'));
  fs.rmSync(dir, { recursive: true, force: true });
});
