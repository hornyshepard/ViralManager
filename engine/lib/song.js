// The song of a production (system/CONTENT-BRAIN.md, section 4 and decision 4): a person picks a specific song.
// - tiktok: a TikTok sound, added in TikTok when posting. The export keeps only its own sound, so the song sits on top.
// - file: a song file we have the rights to, mixed in on this laptop with ffmpeg (free). The video without it stays.
// Generated music is only a later fallback and is not built.
// The mix follows ClipForge's published numbers where they fit (AGPL-3.0: ideas and numbers only, no code or text).
import path from 'node:path';
import { execFile } from 'node:child_process';
import { bin } from './videopack.js';

export const KINDS = ['none', 'tiktok', 'file'];
// Browsers name the same audio types in several ways; the extension decides when the type is generic.
export const AUDIO_TYPES = { 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/m4a': '.m4a',
  'audio/aac': '.aac', 'audio/x-aac': '.aac', 'audio/aacp': '.aac', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav', 'audio/vnd.wave': '.wav' };
const EXTS = ['.mp3', '.m4a', '.wav', '.aac'];
export function audioExt(file) {
  const ext = path.extname(String(file?.originalname || '')).toLowerCase();
  return AUDIO_TYPES[file?.mimetype] || (EXTS.includes(ext) ? ext : null);
}

// The song's level in dB. On top: the clip's own sound plays 10 dB under the song. Under a voice: the song plays
// at about 0.18 (-15 dB) and dips further while the clip's sound is loud (sidechain ducking).
export const LEVELS = [
  { gain: 0, label: 'Song on top, the clip\'s own sound 10 dB under it' },
  { gain: -15, label: 'Song under a voice: low, and it dips while someone speaks' },
];
export const levelOf = gain => LEVELS.find(l => l.gain === Number(gain)) || LEVELS[0];
export const MIX = { fadeIn: 0.3, fadeOut: 0.8, longFadeOut: 3, longVideo: 30, bed: -10, join: 0.02, lufs: -14, truePeak: -1.5,
  duck: 'threshold=0.03:ratio=8:attack=20:release=400' };

// A link to a TikTok sound or post: only http(s), so the page never carries a script link.
export function cleanUrl(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return ['http:', 'https:'].includes(u.protocol) ? u.toString().slice(0, 500) : null;
  } catch { return null; }
}

function sh(cmd, args, timeout = 180000) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout, maxBuffer: 32 * 1024 * 1024 },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`))
      : resolve({ stdout: String(stdout), stderr: String(stderr) }))));
}

export async function audioInfo(file) {
  const out = JSON.parse((await sh('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file])).stdout);
  return { audio: (out.streams || []).some(s => s.codec_type === 'audio'), video: (out.streams || []).some(s => s.codec_type === 'video'),
    duration: Number(out.format?.duration) || 0 };
}

const n3 = x => (Math.round(x * 1000) / 1000).toString();
// The ffmpeg filter graph: [0] is the video, [1] the song from its start point.
export function mixGraph({ duration, songLength, gain, bed }) {
  const D = duration;
  const L = Math.min(D, songLength);
  const out = D >= MIX.longVideo ? MIX.longFadeOut : MIX.fadeOut;
  const song = `[1:a]atrim=0:${n3(L)},asetpts=PTS-STARTPTS,volume=${gain}dB,afade=t=in:st=0:d=${MIX.fadeIn},`
    + `afade=t=out:st=${n3(Math.max(0, L - out))}:d=${n3(Math.min(out, L))},apad=whole_dur=${n3(D)}`;
  const master = `atrim=0:${n3(D)},loudnorm=I=${MIX.lufs}:TP=${MIX.truePeak}:LRA=11,aresample=48000[out]`;
  if (!bed) return `${song},${master}`;
  const joins = `afade=t=in:st=0:d=${MIX.join},afade=t=out:st=${n3(Math.max(0, D - MIX.join))}:d=${MIX.join},apad=whole_dur=${n3(D)}`;
  if (gain > MIX.bed) return `${song}[song];[0:a]volume=${MIX.bed}dB,${joins}[bed];[song][bed]amix=inputs=2:duration=first:normalize=0,${master}`;
  return `${song}[pre];[0:a]${joins},asplit=2[bed][key];[pre][key]sidechaincompress=${MIX.duck}[song];`
    + `[song][bed]amix=inputs=2:duration=first:normalize=0,${master}`;
}

// The video with the song: the picture copied as it is, the sound mixed and brought to about -14 LUFS.
export async function mix({ video, song, start = 0, gain = 0, to }) {
  const v = await audioInfo(video);
  const s = await audioInfo(song);
  if (!s.audio) throw new Error('The song file has no sound in it.');
  const from = Math.max(0, Number(start) || 0);
  if (from >= s.duration - 0.5) throw new Error(`The song is ${s.duration.toFixed(1)} s long, so it cannot start at ${from} s.`);
  const graph = mixGraph({ duration: v.duration, songLength: s.duration - from, gain: Number(gain) || 0, bed: v.audio });
  await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', video, '-ss', String(from), '-i', song, '-filter_complex', graph,
    '-map', '0:v:0', '-map', '[out]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', n3(v.duration), '-movflags', '+faststart', to]);
  return { duration: v.duration, songLength: s.duration - from, bed: v.audio };
}
