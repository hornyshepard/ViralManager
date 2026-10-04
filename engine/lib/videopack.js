// Video research pack for a Radar item, after the IG-Research pipeline:
// download (yt-dlp) → hook + timeline contact sheets → cuts, loudness, music-under-voice → Whisper transcript
// → the video's own stats and how far it sits above the creator's usual views.
// Research only: frames and numbers are kept, the downloaded video and audio are deleted afterwards.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA_DIR } from './config.js';

export const PACK_DIR = path.join(DATA_DIR, 'radar');
const MODEL = process.env.WHISPER_MODEL || path.join(DATA_DIR, 'models', 'ggml-small.bin');
const BIN_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];

export function bin(name) {
  for (const d of (process.env.PATH || '').split(':').concat(BIN_DIRS)) {
    const p = path.join(d, name);
    if (d && fs.existsSync(p)) return p;
  }
  return null;
}

export function toolStatus() {
  const t = { 'yt-dlp': bin('yt-dlp'), ffmpeg: bin('ffmpeg'), ffprobe: bin('ffprobe'), 'whisper-cli': bin('whisper-cli') };
  const model = fs.existsSync(MODEL);
  const on = process.env.ENGINE_VIDEO_PACK !== 'off';
  return {
    tools: t, model,
    enabled: on && Boolean(t['yt-dlp'] && t.ffmpeg && t.ffprobe),
    local: on && Boolean(t.ffmpeg && t.ffprobe),   // enough for an uploaded recording (no download)
    transcribe: Boolean(t['whisper-cli'] && model),
  };
}

function sh(name, args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    execFile(bin(name) || name, args, { timeout, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        // Keep the full output for the logs, but a short message for the page (no command lines or paths).
        err.stderr = String(stderr || '').slice(-600);
        const last = err.stderr.split('\n').map(l => l.trim()).filter(l => l && !l.includes('/')).pop() || '';
        err.message = err.killed ? `${name} took too long and was stopped` : `${name} failed${last ? `: ${last.slice(0, 140)}` : ''}`;
        reject(err);
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

const pct = (vals, p) => { const s = [...vals].sort((a, b) => a - b); return s[Math.max(0, Math.min(s.length - 1, Math.round(p / 100 * (s.length - 1))))]; };
const median = vals => (vals.length ? pct(vals, 50) : null);

// ---------------------------------------------------------------- parsers (unit-tested)
export const parseCuts = stderr => [...stderr.matchAll(/pts_time:([\d.]+)/g)].map(m => Number(m[1]));
export function parseLufs(stderr) {
  const m = [...stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
  return m ? Number(m[1]) : null;
}
export function musicVerdict(rmsValues) {
  const vals = rmsValues.map(v => (Number.isFinite(v) ? v : -90));
  if (vals.length < 40) return null;
  const floor = pct(vals, 10), med = pct(vals, 50), peak = pct(vals, 90);
  const verdict = floor > -38 ? 'music under the voice (continuous layer)'
    : floor > -50 ? 'maybe faint music / ambience' : 'no music (silence between words)';
  return { floor_db: +floor.toFixed(1), median_db: +med.toFixed(1), peak_db: +peak.toFixed(1), verdict };
}
export function parseRms(stderr) {
  return [...stderr.matchAll(/RMS_level=(-?[\d.]+|-inf|inf|nan)/g)].map(m => (m[1] === '-inf' ? -Infinity : Number(m[1])));
}
export function timelineStamps(dur) {
  const hook = [0.3, 1, 2, 3].map(t => Math.min(t, Math.max(0, dur - 0.1)));
  const s = Math.min(4, dur * 0.3);
  const rest = Array.from({ length: 8 }, (_, i) => +(s + (dur - 0.4 - s) * i / 7).toFixed(2)).map(t => Math.max(0, Math.min(t, dur - 0.1)));
  return [...hook, ...rest];
}

// ---------------------------------------------------------------- steps
// yt-dlp's own error line, turned into something a person can act on.
export function downloadError(stderr = '', platform = 'tiktok') {
  const line = (String(stderr).split('\n').find(l => l.startsWith('ERROR:')) || '').replace(/^ERROR:\s*(\[[^\]]+\]\s*)?(\w+:\s*)?/, '').trim();
  if (platform === 'instagram') {
    // Public reels download without a login; Instagram limits anonymous requests now and then.
    if (/no video|No video formats/i.test(line)) return 'This Instagram post has no video (a photo or a carousel of images).';
    if (/login|rate.?limit|not available|empty media|private|HTTP Error 4\d\d/i.test(line)) return 'Instagram did not give this video without a login: it limits anonymous requests now and then, or the post is private or removed. Try "Analyze again" later, or add a screen recording.';
    if (/timed out|Unable to download webpage|Connection/i.test(line)) return 'Instagram did not answer in time. Try "Analyze again" in a few minutes.';
    return line ? `The video could not be downloaded: ${line.slice(0, 160)}` : 'The video could not be downloaded.';
  }
  if (/IP address is blocked|not available|status code 10\d{3}|private/i.test(line)) return 'TikTok would not serve this video: it may be removed, private, or not available in this region.';
  if (/Unsupported URL/i.test(line)) return 'This link is not a TikTok video (maybe a profile, a sound page or a photo post).';
  if (/timed out|Unable to download webpage|Connection/i.test(line)) return 'TikTok did not answer in time. Try "Analyze again" in a few minutes.';
  return line ? `The video could not be downloaded: ${line.slice(0, 160)}` : 'The video could not be downloaded.';
}

async function download(url, dir, platform) {
  try {
    await sh('yt-dlp', ['--no-playlist', '--no-progress', '--ignore-config', '--write-info-json',
      '-f', 'b[ext=mp4]/bv*+ba/b', '--merge-output-format', 'mp4', '-o', path.join(dir, 'video.%(ext)s'), '--', url], 240000);
  } catch (e) {
    throw new Error(e.killed ? 'The download took longer than 4 minutes and was stopped.' : downloadError(e.stderr, platform));
  }
  const video = path.join(dir, 'video.mp4');
  if (!fs.existsSync(video)) throw new Error('The video could not be downloaded (maybe private, removed or a photo post).');
  const infoFile = path.join(dir, 'video.info.json');
  const info = fs.existsSync(infoFile) ? JSON.parse(fs.readFileSync(infoFile, 'utf8')) : {};
  return { video, info };
}

async function probe(video) {
  const { stdout } = await sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', video]);
  const j = JSON.parse(stdout);
  const v = (j.streams || []).find(s => s.codec_type === 'video') || {};
  return { duration: Number(j.format?.duration || 0), width: v.width || null, height: v.height || null,
    hasAudio: (j.streams || []).some(s => s.codec_type === 'audio') };
}

async function sheets(video, dir, dur) {
  const stamps = timelineStamps(dur);
  const tmp = path.join(dir, 'frames');
  fs.mkdirSync(tmp, { recursive: true });
  for (const [i, t] of stamps.entries()) {
    await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-ss', String(t), '-i', video, '-frames:v', '1',
      '-vf', 'scale=240:426:force_original_aspect_ratio=decrease,pad=240:426:(ow-iw)/2:(oh-ih)/2:color=0x111111',
      '-q:v', '3', path.join(tmp, `f_${String(i).padStart(2, '0')}.jpg`)]);
  }
  await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-pattern_type', 'glob', '-i', path.join(tmp, 'f_*.jpg'),
    '-filter_complex', 'tile=4x3:padding=4:color=0x333333', '-frames:v', '1', '-q:v', '3', path.join(dir, 'sheet.jpg')]);
  fs.rmSync(tmp, { recursive: true, force: true });
  // 1 frame per second, 20 per sheet, first 2 minutes at most
  await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-t', '120', '-i', video, '-vf', 'fps=1,scale=200:-2,tile=5x4',
    '-q:v', '4', path.join(dir, 's_%02d.jpg')]);
  const timeline = fs.readdirSync(dir).filter(f => /^s_\d{2}\.jpg$/.test(f)).sort();
  return { stamps, hook: 'sheet.jpg', timeline };
}

async function cutsAndLoudness(video, hasAudio, dur) {
  // No "-v error" here: showinfo writes the lines we count at info level.
  const { stderr } = await sh('ffmpeg', ['-nostdin', '-i', video, '-filter:v', "select='gt(scene,0.30)',showinfo", '-an', '-f', 'null', '-'], 180000);
  const cutTimes = parseCuts(stderr);
  let lufs = null;
  if (hasAudio) {
    try { lufs = parseLufs((await sh('ffmpeg', ['-nostdin', '-i', video, '-vn', '-af', 'ebur128', '-f', 'null', '-'])).stderr); } catch { /* optional */ }
  }
  return { cuts: cutTimes.length, cut_times: cutTimes.slice(0, 80).map(t => +t.toFixed(2)),
    avg_shot_s: dur ? +(dur / (cutTimes.length + 1)).toFixed(2) : null, lufs };
}

async function audioAnalysis(video, dir, withTranscript) {
  const wav = path.join(dir, 'audio.wav');
  await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', wav]);
  // 800 samples at 16 kHz = 50 ms windows, as in IG-Research
  const { stderr } = await sh('ffmpeg', ['-nostdin', '-i', wav, '-af',
    'asetnsamples=800,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level', '-f', 'null', '-']);
  const music = musicVerdict(parseRms(stderr));
  let speech = null;
  if (withTranscript) {
    const out = path.join(dir, 'transcript');
    await sh('whisper-cli', ['-m', MODEL, '-f', wav, '-l', 'auto', '-oj', '-osrt', '-of', out, '-np'], 600000);
    const j = JSON.parse(fs.readFileSync(`${out}.json`, 'utf8'));
    const segments = (j.transcription || []).map(s => ({
      from: +(s.offsets?.from / 1000 || 0).toFixed(1), to: +(s.offsets?.to / 1000 || 0).toFixed(1), text: String(s.text || '').trim(),
    })).filter(s => s.text && !/^\[.*\]$|^\(.*\)$/.test(s.text));
    const text = segments.map(s => s.text).join(' ').replace(/\s+/g, ' ').trim();
    speech = { language: j.result?.language || null, words: text ? text.split(' ').length : 0, text: text.slice(0, 6000), segments: segments.slice(0, 120) };
  }
  fs.rmSync(wav, { force: true });
  return { music, speech };
}

// Numbers the curator typed from the screen (Instagram, or a recording) fill what the download did not give.
export function withManual(stats, manual) {
  if (!manual) return stats;
  const s = { ...stats };
  for (const k of ['views', 'likes', 'comments', 'shares']) if (Number.isFinite(manual[k])) s[k] = manual[k];
  s.share_rate = s.views && Number.isFinite(s.shares) ? +(s.shares / s.views).toFixed(5) : null;
  s.from_curator = true;
  return s;
}

function videoStats(info) {
  const views = info.view_count ?? null;
  const shares = info.repost_count ?? info.share_count ?? null;
  return {
    id: info.id || null, title: info.title || null, description: info.description || null, uploader: info.uploader || info.uploader_id || null,
    channel: info.channel || null, uploader_url: info.uploader_url || info.channel_url || null, upload_date: info.upload_date || null,
    duration: info.duration ?? null, views, likes: info.like_count ?? null, comments: info.comment_count ?? null, shares,
    saves: info.save_count ?? null, music: [info.track, info.artist].filter(Boolean).join(' · ') || null,
    share_rate: views && shares !== null ? +(shares / views).toFixed(5) : null,
  };
}

async function creatorBaseline(stats) {
  const handle = stats.uploader && !/^\d+$/.test(stats.uploader) ? stats.uploader.replace(/^@/, '') : null;
  const url = stats.uploader_url || (handle ? `https://www.tiktok.com/@${handle}` : null);
  if (!url || !stats.views) return null;
  const { stdout } = await sh('yt-dlp', ['--flat-playlist', '--ignore-config', '--playlist-end', '30', '--print', '%(view_count)s', '--', url], 90000);
  const views = stdout.split('\n').map(Number).filter(n => Number.isFinite(n) && n > 0);
  if (views.length < 5) return null;
  const med = median(views);
  return { sample: views.length, median_views: med, outlier: +(stats.views / med).toFixed(2) };
}

// ---------------------------------------------------------------- the whole pack
export async function buildPack(itemId, url, onStage = () => {}, { localFile = null, stats: manual = null, platform = 'tiktok' } = {}) {
  const status = toolStatus();
  if (!(localFile ? status.local : status.enabled)) return null;
  const dir = path.join(PACK_DIR, String(itemId));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const errors = [];
  onStage(localFile ? 'reading the recording' : 'downloading');
  const { video, info } = localFile
    ? (fs.copyFileSync(localFile, path.join(dir, 'video.mp4')), { video: path.join(dir, 'video.mp4'), info: {} })
    : await download(url, dir, platform);
  try {
    const p = await probe(video);
    if (!p.width) throw new Error('This looks like a photo post or an audio-only clip: there are no video frames to analyze.');
    onStage('measuring');
    const sh1 = await sheets(video, dir, p.duration);
    const edit = await cutsAndLoudness(video, p.hasAudio, p.duration);
    let audio = { music: null, speech: null };
    if (p.hasAudio) {
      onStage(status.transcribe ? 'transcribing' : 'measuring');
      try { audio = await audioAnalysis(video, dir, status.transcribe); } catch (e) { errors.push(`audio: ${e.message}`); }
    }
    const stats = withManual(videoStats(info), manual);
    let creator = null;
    onStage('comparing with the creator');
    try { creator = await creatorBaseline(stats); } catch (e) { errors.push('creator history: not available'); }
    const pack = {
      version: 1, created_at: new Date().toISOString(), source: localFile ? 'screen recording' : 'download', platform,
      duration: +p.duration.toFixed(1), width: p.width, height: p.height,
      ...edit, music: audio.music, speech: audio.speech, stats, creator, sheets: sh1, errors,
    };
    fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack, null, 2));
    return pack;
  } finally {
    // Keep frames and numbers; never keep another creator's media file.
    for (const f of ['video.mp4', 'video.info.json']) fs.rmSync(path.join(dir, f), { force: true });
  }
}

export function packImages(itemId, pack, max = 3) {
  if (!pack?.sheets) return [];
  const dir = path.join(PACK_DIR, String(pack.from_item || itemId));
  return [pack.sheets.hook, ...pack.sheets.timeline].slice(0, max)
    .map(f => path.join(dir, f)).filter(f => fs.existsSync(f))
    .map(f => ({ name: path.basename(f), data: fs.readFileSync(f).toString('base64') }));
}

// blind: without the video's numbers (views, likes, shares, creator baseline), for labelling the video itself.
export function packBrief(pack, { blind = false } = {}) {
  if (!pack) return 'No video pack: only the caption and the curator note are available.';
  const s = pack.stats || {};
  const stamps = (pack.sheets?.stamps || []).map(t => `${t}s`);
  return [
    pack.source === 'screen recording' ? 'Source: a screen recording the curator made on their phone. The app interface (buttons, counters, caption overlay, status bar) is visible in the frames: ignore it. The first and last second may show the phone, not the post. The numbers below were typed by the curator from the screen.' : '',
    `Duration ${pack.duration}s, ${pack.width}x${pack.height}.`,
    `Image 1 ("sheet.jpg") is a 4x3 grid read left to right, top to bottom. Row 1 is the hook at ${stamps.slice(0, 4).join(', ')}; rows 2-3 are ${stamps.slice(4).join(', ')}.`,
    pack.sheets?.timeline?.length ? `The next images are timeline sheets: 1 frame per second, 20 per sheet (5x4), read in rows; sheet 1 = 0-19s, sheet 2 = 20-39s.` : '',
    `Editing: ${pack.cuts} scene cuts${pack.cut_times?.length ? ` at ${pack.cut_times.slice(0, 30).join(', ')}s` : ''}; average shot ${pack.avg_shot_s}s.`,
    `Audio: ${pack.music ? `${pack.music.verdict} (floor ${pack.music.floor_db} dB, median ${pack.music.median_db} dB)` : 'no audio measured'}; loudness ${pack.lufs ?? '?'} LUFS.`,
    pack.source === 'screen recording' ? '' : `Sound on ${pack.platform === 'instagram' ? 'Instagram' : 'TikTok'}: ${s.music || 'unknown'}.`,
    !blind && pack.platform === 'instagram' && s.views == null ? 'Instagram does not show views without a login: judge the reach by likes and comments.' : '',
    blind ? '' : `Stats: ${s.views ?? '?'} views, ${s.likes ?? '?'} likes, ${s.comments ?? '?'} comments, ${s.shares ?? '?'} shares${s.share_rate !== null && s.share_rate !== undefined ? ` (share rate ${(s.share_rate * 100).toFixed(2)}%)` : ''}.`,
    blind ? '' : pack.creator ? `Creator baseline: median ${pack.creator.median_views} views over their last ${pack.creator.sample} videos, so this video is ${pack.creator.outlier}x their usual.` : 'Creator baseline: not available.',
    `Full caption: ${(s.description || s.title || '').slice(0, 1500)}`,
    pack.speech ? `Transcript (${pack.speech.language || '?'}, ${pack.speech.words} words):\n${pack.speech.segments.map(x => `[${x.from}-${x.to}s] ${x.text}`).join('\n').slice(0, 5000)}` : 'Transcript: none (no speech or not transcribed).',
  ].filter(Boolean).join('\n');
}
