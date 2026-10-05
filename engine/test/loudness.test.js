// Loudness (lib/loudness.js): every exported video and its footage without text are brought to TikTok's -14 LUFS with
// a two-pass ffmpeg loudnorm, the picture copied as it is. Production #7 measured -24.1 LUFS; here a quiet clip made
// with ffmpeg (a tone peaking at -30 dBFS) stands in. Hypit is a fake runner and nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-loud-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: hypitDir, ENGINE_PICKUP_POLL_MS: '20', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});

const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const streams = file => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', file])).streams;
const pictureHash = file => String(execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-'])).trim();
// A 3 s 9:16 clip whose tone peaks at -30 dBFS (about -34 LUFS), one without sound and one with a silent track.
const quiet = path.join(dir, 'quiet.mp4');
const mute = path.join(dir, 'mute.mp4');
const silent = path.join(dir, 'silent.mp4');
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'aevalsrc=0.0316*sin(2*PI*440*t):s=48000', '-t', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', quiet);
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '3', '-pix_fmt', 'yuv420p', mute);
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', silent);

const loudness = await import('../lib/loudness.js');
const qa = await import('../lib/qa.js');
const production = await import('../lib/production.js');
const { run } = await import('../lib/db.js');
const { UPLOAD_DIR } = await import('../lib/config.js');

const copy = (from, name) => { const to = path.join(dir, name); fs.copyFileSync(from, to); return to; };

test('a quiet clip is brought to -14 LUFS under a -1.5 dBTP peak, the picture untouched; the checks then pass', async () => {
  const file = copy(quiet, 'q1.mp4');
  const before = await qa.measure(file);
  assert.ok(before.lufs < -30, `the clip starts quiet: ${before.lufs} LUFS`);
  const picture = pictureHash(file);
  const r = await loudness.normalize(file);
  assert.ok(r.before < -30 && !r.skipped, JSON.stringify(r));
  const after = await qa.measure(file);
  assert.ok(Math.abs(after.lufs - -14) <= 0.5, `${after.lufs} LUFS`);
  assert.ok(after.peak <= -1, `true peak ${after.peak}`);
  assert.equal(pictureHash(file), picture, 'the picture is copied, not encoded again');
  assert.ok(Math.abs(after.duration - before.duration) < 0.1, 'same length');
  const audio = streams(file).find(s => s.codec_type === 'audio');
  assert.deepEqual([audio.codec_name, audio.sample_rate], ['aac', '48000']);
  const loud = qa.judge(after, { duration: 3, sound: true }).checks.find(c => c.name === 'Loudness');
  assert.equal(loud.status, 'pass', loud.note);
  assert.ok(fs.readdirSync(dir).every(f => !f.startsWith('.loud-')), 'no temporary file left');
  // Already at the level: kept as it is, not encoded again.
  const size = fs.statSync(file).size;
  assert.match((await loudness.normalize(file)).skipped, /^already at -1[34]\.\d+ LUFS$/);
  assert.equal(fs.statSync(file).size, size);
});

test('a video without sound, or with a silent track, is left as it is', async () => {
  for (const [from, reason] of [[mute, 'no sound track'], [silent, 'the sound track is silent']]) {
    const file = copy(from, `kept-${path.basename(from)}`);
    const bytes = fs.readFileSync(file);
    assert.equal((await loudness.normalize(file)).skipped, reason);
    assert.ok(fs.readFileSync(file).equals(bytes));
  }
  assert.equal(loudness.parseFirstPass('no json here'), null);
  assert.deepEqual(loudness.parseFirstPass('[Parsed_loudnorm_0]\n{\n "input_i" : "-24.10",\n "input_tp" : "-6.20",\n "input_lra" : "3.40",\n "input_thresh" : "-34.30",\n "target_offset" : "0.10"\n}'),
    { i: -24.1, tp: -6.2, lra: 3.4, thresh: -34.3, offset: 0.1 });
});

test('a finished generated video and its footage without text are both levelled before the checks', async () => {
  production.setRunner({
    available: () => true,
    build: async () => { throw new Error('no new build in this test'); },
    get: async ({ to }) => { fs.copyFileSync(quiet, to); return to; },
    status: async () => ({ done: true, outcome: 'complete' }),
  });
  // A paid build that outlived the app: picking it up exports and checks it, for free.
  const id = Number(run(`INSERT INTO productions (kind, status, build_id, duration, estimate_usd, error, outputs)
    VALUES ('generate', 'error', 'bld_quiet', 3, 1.2, 'Interrupted by a restart. Hypit may still finish build bld_quiet.', '[]')`).lastInsertRowid);
  await production.pickUp(id, { pollMs: 10 });
  const p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  const out = JSON.parse(p.outputs);
  assert.deepEqual(out.map(o => o.kind), ['video', 'footage', 'sheet']);
  for (const o of out.filter(x => x.kind !== 'sheet')) {
    const m = await qa.measure(path.join(UPLOAD_DIR, o.file));
    assert.ok(Math.abs(m.lufs - -14) <= 0.5, `${o.label}: ${m.lufs} LUFS`);
  }
  const checked = JSON.parse(p.qa).videos[out[0].file];
  const loud = checked.checks.find(c => c.name === 'Loudness');
  assert.equal(loud.status, 'pass', loud.note);
  assert.ok(Math.abs(checked.measured.lufs - -14) <= 0.5);
  fs.rmSync(dir, { recursive: true, force: true });
});
