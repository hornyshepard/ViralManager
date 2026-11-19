// Video research pack for a Radar item, after the IG-Research pipeline:
// download (yt-dlp) → hook + timeline contact sheets → cuts, loudness, music-under-voice → Whisper transcript
// → the video's own stats and how far it sits above the creator's usual views.
// Research only: frames and numbers are kept, the downloaded video and audio are deleted afterwards (a copy to edit,
// without the watermark, is lib/clean.js, and only when someone asks for it).
// A TikTok photo post (a swipeable carousel of images over a sound) is read from its page instead: the slides become
// contact sheets the same way, and the images and the sound are deleted afterwards too.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA_DIR } from './config.js';
import { brandDir } from './brand-files.js';
import { B } from './brand-context.js';

// One save's pack folder (frames, sheets, pack.json, the ad's picture), in its brand's radar folder (lib/brand-files.js).
export const packDir = (itemId, brandId = B()) => path.join(brandDir('radar', brandId), String(Number(itemId)));
export const MODEL = process.env.WHISPER_MODEL || path.join(DATA_DIR, 'models', 'ggml-small.bin');
// Looked in after PATH, which is short under launchd or systemd: Homebrew on a Mac, the usual places on Linux.
// A folder that does not exist on this machine is simply skipped.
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

export function sh(name, args, timeout = 120000) {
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

// TikTok also serves its "download" file, with the watermark; `clean` asks for the files without it first.
export const NO_WATERMARK = 'b[ext=mp4][format_note!*=watermark]/bv*[format_note!*=watermark]+ba/b[ext=mp4]/bv*+ba/b';
export async function download(url, dir, platform, { clean = false } = {}) {
  try {
    await sh('yt-dlp', ['--no-playlist', '--no-progress', '--ignore-config', '--write-info-json',
      '-f', clean ? NO_WATERMARK : 'b[ext=mp4]/bv*+ba/b', '--merge-output-format', 'mp4', '-o', path.join(dir, 'video.%(ext)s'), '--', url], 240000);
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
  if (process.env.ENGINE_CREATOR_BASELINE === 'off') return null;
  const handle = stats.uploader && !/^\d+$/.test(stats.uploader) ? stats.uploader.replace(/^@/, '') : null;
  const url = stats.uploader_url || (handle ? `https://www.tiktok.com/@${handle}` : null);
  if (!url || !stats.views) return null;
  const { stdout } = await sh('yt-dlp', ['--flat-playlist', '--ignore-config', '--playlist-end', '30', '--print', '%(view_count)s', '--', url], 90000);
  const views = stdout.split('\n').map(Number).filter(n => Number.isFinite(n) && n > 0);
  if (views.length < 5) return null;
  const med = median(views);
  return { sample: views.length, median_views: med, outlier: +(stats.views / med).toFixed(2) };
}

// ---------------------------------------------------------------- TikTok photo posts
// yt-dlp has no photo posts. Their page, asked for as a video link, still carries the post's data: the images (signed
// links that expire, so they are downloaded at once), the caption, the sound and the numbers.
export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
export const SLIDES_MAX = 20;
export const photoPostId = url => /\/photo\/(\d+)/.exec(String(url || ''))?.[1] || null;
const isShortLink = url => /^https?:\/\/(vm|vt)\.tiktok\.com\/|^https?:\/\/(www\.)?tiktok\.com\/t\//i.test(String(url || ''));

// Where a short TikTok link (vt.tiktok.com/…) really goes; any other link is returned as it is.
export async function resolveTikTok(url) {
  if (!isShortLink(url)) return url;
  const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
  await res.body?.cancel().catch(() => {});
  return res.url || url;
}

export async function fetchPhotoPost(url) {
  const id = photoPostId(url);
  const handle = /tiktok\.com\/@([^/?#]+)/.exec(url)?.[1] || 'tiktok';
  const res = await fetch(`https://www.tiktok.com/@${handle}/video/${id}`, {
    headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(30000) });
  const page = await res.text();
  const raw = /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/.exec(page)?.[1];
  let item = null;
  try { item = JSON.parse(raw)?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct || null; } catch { /* reported below */ }
  if (!item?.imagePost?.images?.length) throw new Error('TikTok did not show this photo post\'s images: it may be removed, private, or not available in this region.');
  return item;
}

async function save(url, file, kind) {
  const res = await fetch(url, { headers: { 'user-agent': UA, referer: 'https://www.tiktok.com/' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok || !String(res.headers.get('content-type') || '').startsWith(`${kind}/`)) throw new Error(`no ${kind} (HTTP ${res.status})`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

function photoStats(item) {
  const st = { ...(item.stats || {}), ...(item.statsV2 || {}) };
  const n = v => (v === undefined || v === null || v === '' ? null : Number(v));
  const views = n(st.playCount);
  const shares = n(st.shareCount);
  const handle = item.author?.uniqueId || null;
  return {
    id: item.id || null, title: item.desc || null, description: item.desc || null, uploader: handle, channel: item.author?.nickname || null,
    uploader_url: handle ? `https://www.tiktok.com/@${handle}` : null,
    upload_date: item.createTime ? new Date(Number(item.createTime) * 1000).toISOString().slice(0, 10).replace(/-/g, '') : null,
    duration: null, views, likes: n(st.diggCount), comments: n(st.commentCount), shares, saves: n(st.collectCount),
    music: [item.music?.title, item.music?.authorName].filter(Boolean).join(' · ') || null,
    share_rate: views && shares !== null ? +(shares / views).toFixed(5) : null,
  };
}

// Slide 1 alone and large (the hook: what shows before any swipe), then the others four to an image (2x2), large
// enough for the text on them to be read.
async function slideSheets(files, dir) {
  const fit = (w, h) => `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x111111`;
  await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-i', files[0], '-vf', fit(768, 1024), '-frames:v', '1', '-q:v', '3', path.join(dir, 'sheet.jpg')]);
  const timeline = [];
  for (let k = 1; k < files.length; k += 4) {
    const tmp = path.join(dir, 'tiles');
    fs.mkdirSync(tmp, { recursive: true });
    for (const [j, f] of files.slice(k, k + 4).entries()) {
      await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-i', f, '-vf', fit(384, 512), '-frames:v', '1', '-q:v', '3', path.join(tmp, `t_${j}.jpg`)]);
    }
    const name = `s_${String(timeline.length + 1).padStart(2, '0')}.jpg`;
    await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-pattern_type', 'glob', '-i', path.join(tmp, 't_*.jpg'),
      '-filter_complex', 'tile=2x2:padding=4:color=0x333333', '-frames:v', '1', '-q:v', '3', path.join(dir, name)]);
    fs.rmSync(tmp, { recursive: true, force: true });
    timeline.push(name);
  }
  return { kind: 'slides', hook: 'sheet.jpg', timeline, stamps: [] };
}

async function photoPack(dir, url, onStage, { manual, platform, status }) {
  onStage('reading the photo post');
  const item = await fetchPhotoPost(url);
  const images = item.imagePost.images;
  const errors = [];
  const files = [];
  try {
    onStage(`downloading ${Math.min(images.length, SLIDES_MAX)} slides`);
    for (const [i, img] of images.slice(0, SLIDES_MAX).entries()) {
      const urls = img.imageURL?.urlList || [];
      const file = path.join(dir, `slide_${String(i + 1).padStart(2, '0')}.img`);
      for (const u of urls) { try { files.push(await save(u, file, 'image')); break; } catch { /* the next copy */ } }
    }
    if (!files.length) throw new Error('The photo post\'s images could not be downloaded.');
    if (files.length < Math.min(images.length, SLIDES_MAX)) errors.push(`${Math.min(images.length, SLIDES_MAX) - files.length} slides could not be downloaded`);
    onStage('measuring');
    const sheetsOut = await slideSheets(files, dir);
    let audio = { music: null, speech: null };
    if (item.music?.playUrl) {
      onStage(status.transcribe ? 'transcribing the sound' : 'measuring the sound');
      try { audio = await audioAnalysis(await save(item.music.playUrl, path.join(dir, 'sound.media'), 'audio'), dir, status.transcribe); }
      catch (e) { errors.push(`sound: ${e.message}`); }
    }
    const stats = withManual(photoStats(item), manual);
    let creator = null;
    onStage('comparing with the creator');
    try { creator = await creatorBaseline(stats); } catch { errors.push('creator history: not available'); }
    const first = images[0] || {};
    const pack = {
      version: 1, kind: 'photo', created_at: new Date().toISOString(), source: 'download', platform,
      slides: files.length, slides_total: images.length, duration: null, width: first.imageWidth || null, height: first.imageHeight || null,
      cuts: null, cut_times: [], avg_shot_s: null, lufs: null, music: audio.music, speech: audio.speech, stats, creator, sheets: sheetsOut, errors,
    };
    fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack, null, 2));
    return pack;
  } finally {
    // Keep the contact sheets and the numbers; never keep another creator's images or sound.
    for (const f of fs.readdirSync(dir)) if (/^slide_\d+\.img$|^sound\.media$/.test(f)) fs.rmSync(path.join(dir, f), { force: true });
  }
}

// ---------------------------------------------------------------- the whole pack
export async function buildPack(itemId, url, onStage = () => {}, { localFile = null, stats: manual = null, platform = 'tiktok' } = {}) {
  const status = toolStatus();
  if (!(localFile ? status.local : status.enabled)) return null;
  const dir = packDir(itemId);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  if (!localFile && platform === 'tiktok') {
    const real = await resolveTikTok(url).catch(() => url);
    if (photoPostId(real)) return photoPack(dir, real, onStage, { manual, platform, status });
  }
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

// A photo post sends every sheet (slide 1, then up to five 2x2 sheets: 20 slides); a video sends the grid and 40 seconds.
export function packImages(itemId, pack, max = pack?.kind === 'photo' ? 1 + Math.ceil((SLIDES_MAX - 1) / 4) : 3) {
  if (!pack?.sheets) return [];
  const dir = packDir(pack.from_item || itemId);
  return [pack.sheets.hook, ...pack.sheets.timeline].slice(0, max)
    .map(f => path.join(dir, f)).filter(f => fs.existsSync(f))
    .map(f => ({ name: path.basename(f), data: fs.readFileSync(f).toString('base64') }));
}

// A picture ad from the Ads library (platform 'web') has no video to measure: its own picture is saved with the save
// once, at the analysis, so the analysis and the chat see its style and layout, and the save's page shows it.
const PICTURE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
export const PICTURE_MAX = 5 * 1024 * 1024;
export const PICTURE_FILE = /^picture\.(jpg|png|webp|gif)$/;
export const pictureFile = itemId => {
  const dir = packDir(itemId);
  return fs.existsSync(dir) ? fs.readdirSync(dir).find(f => PICTURE_FILE.test(f)) || null : null;
};
// The picture's type from its first bytes: some image servers say only "binary/octet-stream".
export const sniffPicture = buf => (buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg'
  : buf.subarray(0, 4).toString('latin1') === '\x89PNG' ? 'image/png'
    : buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp'
      : buf.subarray(0, 4).toString('latin1') === 'GIF8' ? 'image/gif' : null);
export async function savePicture(itemId, urls = []) {
  if (pictureFile(itemId)) return true;
  for (const url of urls.filter(u => /^https?:\/\//i.test(u || ''))) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length || buf.length > PICTURE_MAX) continue;
      const said = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const type = sniffPicture(buf) || (PICTURE_TYPES[said] ? said : null);
      if (!type) continue;
      const dir = packDir(itemId);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `picture.${PICTURE_TYPES[type]}`), buf);
      return true;
    } catch (e) { console.log('[videopack] picture', itemId, e.message); }
  }
  return false;
}
export function pictureImages(itemId) {
  const f = pictureFile(itemId);
  if (!f) return [];
  const ext = f.split('.').pop();
  return [{ name: f, data: fs.readFileSync(path.join(packDir(itemId), f)).toString('base64'),
    media_type: Object.keys(PICTURE_TYPES).find(t => PICTURE_TYPES[t] === ext) }];
}

// blind: without the video's numbers (views, likes, shares, creator baseline), for labelling the video itself.
export function packBrief(pack, { blind = false } = {}) {
  if (!pack) return 'No video pack: only the caption and the curator note are available.';
  const s = pack.stats || {};
  const stamps = (pack.sheets?.stamps || []).map(t => `${t}s`);
  if (pack.kind === 'photo') {
    const groups = (pack.sheets?.timeline || []).map((f, k) => `slides ${2 + k * 4}-${Math.min(pack.slides, 5 + k * 4)}`);
    return [
      pack.slides_total === 1
        ? 'This is a TikTok photo post with a single still image over a sound, not a video: the image and the text on it carry the post.'
        : `This is a TikTok photo post: a swipeable carousel of ${pack.slides_total} still images over a sound, not a video.${pack.slides < pack.slides_total ? ` The first ${pack.slides} slides were read.` : ''} The viewer swipes at their own pace: the slides are the beats, and the text on them carries the post.`,
      'Image 1 ("sheet.jpg") is slide 1, the hook: what shows before any swipe.',
      groups.length ? `The next images are the following slides, four per image (2x2, read left to right, top to bottom): ${groups.join('; ')}. Read the text written on every slide.` : '',
      `Sound on TikTok: ${s.music || 'unknown'}${pack.music ? ` (${pack.music.verdict})` : ''}.`,
      blind ? '' : `Stats: ${s.views ?? '?'} views, ${s.likes ?? '?'} likes, ${s.comments ?? '?'} comments, ${s.shares ?? '?'} shares${s.share_rate !== null && s.share_rate !== undefined ? ` (share rate ${(s.share_rate * 100).toFixed(2)}%)` : ''}, ${s.saves ?? '?'} saves.`,
      blind ? '' : pack.creator ? `Creator baseline: median ${pack.creator.median_views} views over their last ${pack.creator.sample} posts, so this post is ${pack.creator.outlier}x their usual.` : 'Creator baseline: not available.',
      `Full caption: ${(s.description || s.title || '').slice(0, 1500)}`,
      pack.speech?.words ? `Words in the sound (${pack.speech.language || '?'}, ${pack.speech.words} words):\n${pack.speech.segments.map(x => `[${x.from}-${x.to}s] ${x.text}`).join('\n').slice(0, 3000)}` : 'Words in the sound: none.',
    ].filter(Boolean).join('\n');
  }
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
