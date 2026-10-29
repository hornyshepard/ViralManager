// The sound of every finished video brought to TikTok's level: -14 LUFS integrated, true peak -1.5 dBTP (lib/qa.js
// TARGET, lib/song.js MIX). Production #7 measured -24.1 LUFS: Hypit's clips come out quiet, and only a mixed song
// file was brought up. Two ffmpeg loudnorm passes on this laptop, so it is free: the first measures, the second applies
// one gain from those numbers (linear, so the sound is not squashed). The picture is copied as it is (-c:v copy).
// lib/production.js runs it on every exported video and on the footage without text, so variants start at the same level.
// It never stops a production: a video without sound, a silent one or one already at the level is left as it is, and an
// ffmpeg error keeps the file as exported.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { bin } from './videopack.js';
import { MIX } from './song.js';

export const TARGET = { lufs: MIX.lufs, truePeak: MIX.truePeak, lra: 11 };
// Closer than this to the target, with the peak under it, the file is kept: a second encode would change nothing useful.
const CLOSE_LU = 0.5;
// Quieter than this is silence (ffmpeg's gate is -70): there is nothing to bring up.
const SILENT_LUFS = -60;

function sh(cmd, args, timeout = 300000) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout, maxBuffer: 64 * 1024 * 1024 },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`))
      : resolve({ stdout: String(stdout), stderr: String(stderr) }))));
}

const filter = extra => `loudnorm=I=${TARGET.lufs}:TP=${TARGET.truePeak}:LRA=${TARGET.lra}${extra}`;

// The numbers of the first pass, from the JSON block loudnorm prints at the end.
export function parseFirstPass(stderr) {
  const block = /\{[^{}]*"input_i"[^{}]*\}/.exec(String(stderr))?.[0];
  if (!block) return null;
  const d = JSON.parse(block);
  const num = v => (v === '-inf' ? -Infinity : v === 'inf' ? Infinity : Number(v));
  return { i: num(d.input_i), tp: num(d.input_tp), lra: num(d.input_lra), thresh: num(d.input_thresh), offset: num(d.target_offset) };
}

const audioStream = async file => JSON.parse((await sh('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', file])).stdout)
  .streams?.find(s => s.codec_type === 'audio');
const hasAudio = async file => Boolean(await audioStream(file));

// The first pass alone: { skipped: reason } when the file is left as it is, else { m } with the numbers the second pass
// needs. scripts/relevel.js reads it to say what it would change, without changing anything.
export async function measure(file) {
  if (!await hasAudio(file)) return { skipped: 'no sound track' };
  const { stderr } = await sh('ffmpeg', ['-nostdin', '-hide_banner', '-i', file, '-map', '0:a:0', '-af', filter(':print_format=json'), '-f', 'null', '-']);
  const m = parseFirstPass(stderr);
  if (!m || Number.isNaN(m.i)) return { skipped: 'the sound could not be measured' };
  if (!(m.i >= SILENT_LUFS)) return { skipped: 'the sound track is silent' };
  if (Math.abs(m.i - TARGET.lufs) <= CLOSE_LU && m.tp <= TARGET.truePeak) return { skipped: `already at ${m.i} LUFS`, before: m.i, peak: m.tp };
  return { m };
}

// Brings `file` to the target in place. Returns { skipped: reason } or { before, peak } (the measured LUFS and true peak).
export async function normalize(file) {
  const first = await measure(file);
  if (first.skipped) return first;
  const { m } = first;
  const tmp = path.join(path.dirname(file), `.loud-${path.basename(file)}`);
  // ffmpeg 7.1's loudnorm pads its last 100 ms frame with silence (the Linux image): the sound is cut back to its length.
  const length = Number((await audioStream(file))?.duration);
  const trim = length > 0 ? `,atrim=duration=${length}` : '';
  try {
    await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', file, '-map', '0:v?', '-map', '0:a:0', '-map_metadata', '0',
      '-af', filter(`:measured_I=${m.i}:measured_TP=${m.tp}:measured_LRA=${m.lra}:measured_thresh=${m.thresh}:offset=${m.offset}:linear=true`) + trim,
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', tmp]);
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
  return { before: m.i, peak: m.tp };
}
