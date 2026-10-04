// Videos and photo posts without the platform's watermark, as files to edit.
// - TikTok serves every video twice: a "download" copy with the moving logo and @handle burned in, and the playback
//   copies without it (yt-dlp marks the first one "watermarked"). Only a clean copy is taken, in the best quality.
// - Instagram's files never carry a watermark: the logo comes only from the app's own Download button.
// - A TikTok photo post's images are the originals; its sound comes with them.
// A video leaves as an MP4 that every editor opens (CapCut, Premiere, iMovie, the phone): H.264 or HEVC as they came,
// anything else (Instagram's VP9) turned into H.264.
// Nothing is downloaded until someone asks. A Radar save keeps its copy until the save is deleted; a pasted link, a day.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { sh, bin, UA, toolStatus, downloadError, resolveTikTok, photoPostId, fetchPhotoPost } from './videopack.js';

export const CLEAN_DIR = path.join(DATA_DIR, 'clean');
const LINK_TTL_MS = 24 * 3600 * 1000;
const SLIDES_MAX = 35;   // TikTok's own limit for a photo post

// The best clean copy: never a format yt-dlp marks as watermarked (formats without a note pass).
export const FORMAT = 'bv*[format_note!*=?watermark]+ba/b[format_note!*=?watermark]';
export const radarKey = id => `radar-${Number(id)}`;
export const linkKey = url => `link-${crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 12)}`;
// The files a key can have: the video or the slides (ZIP), the sound alone, and each slide for the preview.
export const FILE_RE = /^((?:radar-\d+|link-[0-9a-f]{12}))(?:-sound|-slide-\d{2})?\.(mp4|zip|m4a|mp3|jpg|png|webp)$/;
const KEY_RE = /^(radar-\d+|link-[0-9a-f]{12})$/;

const platformLabel = p => (p === 'instagram' ? 'Instagram' : 'TikTok');
const slug = s => String(s || '').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
export const fileName = (m, ext, part = '') => `${[m.platform, slug(m.uploader), slug(m.post_id)].filter(Boolean).join('-')}${part}.${ext}`;

// What was downloaded for a key, or null (never asked, or a file has gone).
export function read(key) {
  if (!KEY_RE.test(String(key))) return null;
  try {
    const m = JSON.parse(fs.readFileSync(path.join(CLEAN_DIR, `${key}.json`), 'utf8'));
    return m.files.every(f => fs.existsSync(path.join(CLEAN_DIR, f.file))) ? m : null;
  } catch { return null; }
}

// Removes a key's files: a deleted Radar save takes its copy with it.
export function remove(key) {
  if (!KEY_RE.test(String(key)) || !fs.existsSync(CLEAN_DIR)) return;
  for (const f of fs.readdirSync(CLEAN_DIR)) if (f === `${key}.json` || FILE_RE.exec(f)?.[1] === key) fs.rmSync(path.join(CLEAN_DIR, f), { force: true });
}

// Pasted links are kept a day; a half-finished download (the app stopped mid-way) goes after an hour.
export function sweep(now = Date.now()) {
  if (!fs.existsSync(CLEAN_DIR)) return;
  for (const f of fs.readdirSync(CLEAN_DIR)) {
    const p = path.join(CLEAN_DIR, f);
    const st = fs.statSync(p, { throwIfNoEntry: false });   // gone already: removed with its key a moment ago
    if (!st) continue;
    const age = now - st.mtimeMs;
    if (f.startsWith('.tmp-') && age > 3600 * 1000) fs.rmSync(p, { recursive: true, force: true });
    else if (f.startsWith('link-') && f.endsWith('.json') && age > LINK_TTL_MS) remove(f.slice(0, -5));
  }
}

// One download per key at a time: a second click waits for the first instead of starting again.
const running = new Map();
export function get(key, url, platform) {
  const have = read(key);
  if (have) return Promise.resolve(have);
  if (!running.has(key)) running.set(key, download(key, url, platform).finally(() => running.delete(key)));
  return running.get(key);
}

async function download(key, url, platform) {
  if (!toolStatus().enabled) throw new Error('The video tools are not installed on the laptop (yt-dlp and ffmpeg), so nothing can be downloaded.');
  fs.mkdirSync(CLEAN_DIR, { recursive: true });
  sweep();
  const tmp = fs.mkdtempSync(path.join(CLEAN_DIR, `.tmp-${key}-`));
  try {
    let real = url;
    if (platform === 'tiktok') real = await resolveTikTok(url).catch(() => url);
    const m = platform === 'tiktok' && photoPostId(real) ? await photos(key, real, tmp) : await video(key, url, platform, tmp);
    for (const f of m.files) fs.renameSync(path.join(tmp, f.file), path.join(CLEAN_DIR, f.file));
    fs.writeFileSync(path.join(CLEAN_DIR, `${key}.json`), JSON.stringify(m, null, 2));
    return m;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// yt-dlp's message when only the watermarked copy is offered.
export function cleanError(stderr = '', platform = 'tiktok') {
  if (/Requested format is not available/i.test(stderr)) {
    return `${platformLabel(platform)} offers this video only with its watermark right now. Try again in a few minutes.`;
  }
  return downloadError(stderr, platform).replace('Try "Analyze again"', 'Try again');
}

async function probe(file) {
  const { stdout } = await sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height', '-of', 'json', file]);
  const j = JSON.parse(stdout);
  const v = (j.streams || []).find(s => s.codec_type === 'video');
  const a = (j.streams || []).find(s => s.codec_type === 'audio');
  return { duration: Number(j.format?.duration || 0), width: v?.width || null, height: v?.height || null, vcodec: v?.codec_name || null, acodec: a?.codec_name || null };
}

async function video(key, url, platform, tmp) {
  try {
    await sh('yt-dlp', ['--no-playlist', '--no-progress', '--ignore-config', '--write-info-json', '-f', FORMAT,
      '--merge-output-format', 'mp4', '-o', path.join(tmp, 'src.%(ext)s'), '--', url], 240000);
  } catch (e) {
    throw new Error(e.killed ? 'The download took longer than 4 minutes and was stopped.' : cleanError(e.stderr, platform));
  }
  const src = fs.readdirSync(tmp).find(f => f.startsWith('src.') && !f.endsWith('.json'));
  if (!src) throw new Error('The video could not be downloaded (maybe private, removed or a photo post).');
  let info = {};
  try { info = JSON.parse(fs.readFileSync(path.join(tmp, 'src.info.json'), 'utf8')); } catch { /* the names fall back to the key */ }
  const p = await probe(path.join(tmp, src));
  if (!p.vcodec) throw new Error('This post has no video to download (a photo or an audio-only clip).');
  // H.264 and HEVC (TikTok's best copies) are kept as they are, HEVC tagged the way Apple's apps read it. Anything
  // else (Instagram's VP9) becomes H.264 at near-original quality: QuickTime, iMovie and many editors do not open VP9.
  const out = `${key}.mp4`;
  const video = p.vcodec === 'h264' ? ['-c:v', 'copy'] : p.vcodec === 'hevc' ? ['-c:v', 'copy', '-tag:v', 'hvc1']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p'];
  await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-i', path.join(tmp, src), '-map', '0:v:0', '-map', '0:a:0?', ...video,
    ...(p.acodec === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']),
    '-movflags', '+faststart', path.join(tmp, out)], 600000);
  const m = {
    // The @handle: yt-dlp calls it "uploader" on TikTok and "channel" on Instagram (where "uploader" is the full name).
    key, kind: 'video', platform, url, uploader: (platform === 'instagram' ? info.channel || info.uploader : info.uploader || info.channel) || null,
    post_id: info.id || null,
    title: String(info.title || info.description || '').slice(0, 200) || null,
    width: p.width, height: p.height, duration: +p.duration.toFixed(1), created_at: new Date().toISOString(), files: [],
  };
  m.files.push({ file: out, label: 'Video', name: fileName(m, 'mp4'), mime: 'video/mp4' });
  if (p.acodec) {
    const sound = `${key}-sound.m4a`;
    await sh('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-i', path.join(tmp, out), '-vn', '-c:a', 'copy', path.join(tmp, sound)]);
    m.files.push({ file: sound, label: 'Sound only', name: fileName(m, 'm4a', '-sound'), mime: 'audio/mp4' });
  }
  return m;
}

const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function fetchTo(u, file, kind) {
  const res = await fetch(u, { headers: { 'user-agent': UA, referer: 'https://www.tiktok.com/' }, signal: AbortSignal.timeout(60000) });
  const type = String(res.headers.get('content-type') || '').split(';')[0].trim();
  if (!res.ok || !type.startsWith(`${kind}/`)) throw new Error(`no ${kind} (HTTP ${res.status})`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return type;
}

async function photos(key, url, tmp) {
  const item = await fetchPhotoPost(url);
  const images = item.imagePost.images.slice(0, SLIDES_MAX);
  const m = {
    key, kind: 'photo', platform: 'tiktok', url, uploader: item.author?.uniqueId || null, post_id: item.id || null,
    title: String(item.desc || '').slice(0, 200) || null, width: images[0]?.imageWidth || null, height: images[0]?.imageHeight || null,
    slides: 0, slides_total: item.imagePost.images.length, created_at: new Date().toISOString(), files: [],
  };
  const slides = [];
  for (const [i, img] of images.entries()) {
    const base = `${key}-slide-${String(i + 1).padStart(2, '0')}`;
    for (const u of img.imageURL?.urlList || []) {
      try {
        const type = await fetchTo(u, path.join(tmp, `${base}.part`), 'image');
        const file = `${base}.${IMAGE_EXT[type] || 'jpg'}`;
        fs.renameSync(path.join(tmp, `${base}.part`), path.join(tmp, file));
        slides.push({ file, label: `Slide ${i + 1}`, name: fileName(m, IMAGE_EXT[type] || 'jpg', `-${i + 1}`), mime: type });
        break;
      } catch { /* the next copy of the same image */ }
    }
  }
  if (!slides.length) throw new Error('The photo post\'s images could not be downloaded. Try again in a few minutes.');
  m.slides = slides.length;
  let sound = null;
  if (item.music?.playUrl) {
    try {
      const type = await fetchTo(item.music.playUrl, path.join(tmp, `${key}-sound.part`), 'audio');
      const ext = /mp4|m4a|aac/.test(type) ? 'm4a' : 'mp3';
      fs.renameSync(path.join(tmp, `${key}-sound.part`), path.join(tmp, `${key}-sound.${ext}`));
      sound = { file: `${key}-sound.${ext}`, label: 'Sound only', name: fileName(m, ext, '-sound'), mime: type };
    } catch { /* the slides still come */ }
  }
  // All the slides (and the sound) in one ZIP, under the names they download with.
  if (!bin('zip')) throw new Error('zip is not installed on the laptop, so the slides cannot be packed.');
  const pack = path.join(tmp, 'pack');
  fs.mkdirSync(pack);
  for (const f of [...slides, ...(sound ? [sound] : [])]) fs.copyFileSync(path.join(tmp, f.file), path.join(pack, f.name));
  await sh('zip', ['-j', '-q', '-X', path.join(tmp, `${key}.zip`), ...fs.readdirSync(pack).sort().map(f => path.join(pack, f))]);
  m.files.push({ file: `${key}.zip`, label: slides.length === 1 ? 'The slide' : `All ${slides.length} slides`, name: fileName(m, 'zip'), mime: 'application/zip' });
  if (sound) m.files.push(sound);
  m.files.push(...slides);
  return m;
}
