// Checks on every finished video, before anyone posts it (system/CONTENT-BRAIN.md, section 4: "Checks before Gate 2").
// Free and local: one ffmpeg pass measures black frames, a picture that stands still, silence, loudness and true peak;
// ffprobe gives the size and the length. A contact sheet shows the hook, the cuts and frames spread over the video.
// Nothing here blocks: a warning or a failure is shown on the production's page with its reason.
// The thresholds follow ClipForge's published QA rules (AGPL-3.0: ideas and numbers only, no code or text).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { bin, parseCuts, parseLufs } from './videopack.js';

export const TARGET = { width: 1080, height: 1920, lufs: -14, lu: 4, peak: -0.5, black: 2, blackShare: 0.1, freeze: 4, silence: 2.5, duration: 0.5 };
const FILTERS = {
  video: `blackdetect=d=0.4:pix_th=0.1,freezedetect=n=-60dB:d=${TARGET.freeze},select='gt(scene,0.30)',showinfo`,
  audio: `silencedetect=n=-50dB:d=${TARGET.silence},ebur128=peak=true:framelog=quiet`,
};

function sh(cmd, args, timeout = 180000) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout, maxBuffer: 64 * 1024 * 1024 },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`))
      : resolve({ stdout: String(stdout), stderr: String(stderr) }))));
}

const r1 = x => Math.round(x * 10) / 10;
// Runs of [start, end] from lines like "black_start:0 black_end:2.5" or "silence_start: 0" … "silence_end: 5".
// A run still open at the end of the file lasts until the end.
function runs(stderr, startRe, endRe, duration) {
  const out = [];
  for (const line of stderr.split('\n')) {
    const s = startRe.exec(line);
    if (s) out.push([Number(s[1]), null]);
    const e = endRe.exec(line);
    if (e && out.length && out[out.length - 1][1] === null) out[out.length - 1][1] = Number(e[1]);
  }
  return out.map(([s, e]) => [r1(s), r1(e ?? duration)]);
}

// What the one ffmpeg pass printed, as numbers.
export function parseMeasure(stderr, duration) {
  const peak = [...stderr.matchAll(/Peak:\s+(-?[\d.]+|-inf) dBFS/g)].pop()?.[1];
  return {
    black: runs(stderr, /black_start:\s*([\d.]+)/, /black_end:\s*([\d.]+)/, duration),
    freeze: runs(stderr, /freeze_start:\s*([\d.]+)/, /freeze_end:\s*([\d.]+)/, duration),
    silence: runs(stderr, /silence_start:\s*(-?[\d.]+)/, /silence_end:\s*([\d.]+)/, duration).map(([s, e]) => [Math.max(0, s), e]),
    lufs: parseLufs(stderr),
    peak: peak === undefined ? null : peak === '-inf' ? -Infinity : Number(peak),
    cuts: parseCuts(stderr).map(r1),
  };
}

const span = list => list.map(([s, e]) => `${s}-${e} s`).join(', ');
const total = list => r1(list.reduce((a, [s, e]) => a + (e - s), 0));

// The checklist. `expect` = { duration, sound, size }: sound is false for a photo or a clip without sound; size is the
// frame, [width, height], when it is not 1080×1920 (a 4:5 or 1:1 version, lib/reframe.js).
export function judge(m, expect) {
  const checks = [];
  const add = (name, status, note) => checks.push({ name, status, note });
  const [w, h] = expect.size || [TARGET.width, TARGET.height];
  const shape = Math.abs(m.width / m.height - w / h) < 0.01;
  if (m.width >= w && m.height >= h && shape) add('Size', 'pass', `${m.width}×${m.height}`);
  else add('Size', 'warn', shape ? `${m.width}×${m.height}: below ${w}×${h}, so text looks soft` : `${m.width}×${m.height} is not ${expect.size ? `${w}×${h}` : '9:16'}`);

  const off = expect.duration ? Math.abs(m.duration - expect.duration) : 0;
  add('Length', off > TARGET.duration ? 'warn' : 'pass', `${r1(m.duration)} s${off > TARGET.duration ? `, expected ${expect.duration} s` : ''}`);

  const black = total(m.black);
  if (!m.black.length) add('Black frames', 'pass', 'none');
  else add('Black frames', black >= TARGET.black || black > m.duration * TARGET.blackShare ? 'fail' : 'warn', `black at ${span(m.black)}`);

  const frozen = m.freeze.filter(([s, e]) => e - s >= TARGET.freeze);
  // A picture the team asked for (a still of the original) stands still on purpose.
  if (expect.still) add('Movement', 'pass', 'a still picture, as planned');
  else add('Movement', frozen.length ? 'warn' : 'pass', frozen.length ? `the picture stands still at ${span(frozen)}` : 'no frozen stretch');

  // A piece made from a photo has no sound of its own: Hypit may still write a silent track, which is expected, not a
  // problem (it showed as "the sound track is silent" on every photo piece before 7 Oct 2026).
  if (!expect.sound) {
    const quiet = !m.audio || (m.silence.length && total(m.silence) >= m.duration - 0.2);
    add('Sound', 'info', quiet ? 'none, as expected: the source has no sound of its own; a song or a TikTok sound adds it' : `present${m.silence.length ? `, silent at ${span(m.silence)}` : ''}`);
  } else if (!m.audio) add('Sound', 'warn', 'no sound track');
  else if (m.silence.length && total(m.silence) >= m.duration - 0.2) add('Sound', 'warn', 'the sound track is silent');
  else add('Sound', m.silence.length ? 'warn' : 'pass', m.silence.length ? `silent at ${span(m.silence)}` : 'present all the way');

  if (m.audio && Number.isFinite(m.lufs) && m.lufs > -60) {
    const far = Math.abs(m.lufs - TARGET.lufs) > TARGET.lu;
    const hot = Number.isFinite(m.peak) && m.peak > TARGET.peak;
    add('Loudness', far || hot ? 'warn' : 'pass', [`${m.lufs} LUFS${far ? `, more than ${TARGET.lu} LU from TikTok's ${TARGET.lufs}` : ''}`,
      Number.isFinite(m.peak) ? `true peak ${m.peak} dBFS${hot ? ': it may clip' : ''}` : ''].filter(Boolean).join('; '));
  }
  const rank = { fail: 3, warn: 2, pass: 1, info: 0 };
  const status = checks.reduce((a, c) => (rank[c.status] > rank[a] ? c.status : a), 'pass');
  return { status, checks };
}

export async function measure(file) {
  const probe = JSON.parse((await sh('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file])).stdout);
  const v = (probe.streams || []).find(s => s.codec_type === 'video') || {};
  const audio = (probe.streams || []).some(s => s.codec_type === 'audio');
  const duration = Number(probe.format?.duration) || 0;
  const args = ['-nostdin', '-hide_banner', '-i', file, '-filter:v', FILTERS.video, ...(audio ? ['-filter:a', FILTERS.audio] : ['-an']), '-f', 'null', '-'];
  const { stderr } = await sh('ffmpeg', args);
  return { width: v.width || 0, height: v.height || 0, duration, audio, ...parseMeasure(stderr, duration) };
}

// When the sheet's frames are taken: the hook, just after each cut (spread out when there are many), then evenly spaced.
export function sheetTimes(duration, cuts = [], n = 6) {
  const end = Math.max(0, duration - 0.1);
  const at = t => r1(Math.min(Math.max(t, 0), end));
  const picks = [{ t: at(Math.min(0.5, duration / 2)), kind: 'hook' }];
  const add = (t, kind) => { if (picks.length < n && picks.every(p => Math.abs(p.t - t) >= 0.5)) picks.push({ t, kind }); };
  const inside = cuts.filter(c => c > 0.3 && c < end);
  const k = Math.min(inside.length, n - 2);
  for (let i = 0; i < k; i++) add(at(inside[Math.floor(i * inside.length / k)] + 0.2), 'cut');
  for (let i = 0; i < n; i++) add(at(duration * (i + 0.5) / n), 'frame');
  return picks.sort((a, b) => a.t - b.t);
}

export async function contactSheet(file, to, { duration, cuts }) {
  const stamps = sheetTimes(duration, cuts);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-sheet-'));
  try {
    for (const [i, s] of stamps.entries()) {
      await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', String(s.t), '-i', file, '-frames:v', '1',
        '-vf', 'scale=270:480:force_original_aspect_ratio=decrease,pad=270:480:(ow-iw)/2:(oh-ih)/2:color=0x16100C', path.join(tmp, `f${String(i).padStart(2, '0')}.png`)]);
    }
    await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-framerate', '1', '-i', path.join(tmp, 'f%02d.png'),
      '-vf', 'tile=3x2:padding=6:margin=6:color=0x16100C', '-frames:v', '1', to]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return stamps;
}

// One video: what was measured and the checklist.
export async function check(file, expect) {
  const m = await measure(file);
  return { ...judge(m, expect), measured: { width: m.width, height: m.height, duration: r1(m.duration), audio: m.audio, lufs: m.lufs,
    peak: Number.isFinite(m.peak) ? m.peak : null, cuts: m.cuts }, checked_at: new Date().toISOString() };
}
