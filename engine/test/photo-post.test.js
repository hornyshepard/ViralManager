// TikTok photo posts in the Radar (lib/videopack.js): a short link that leads to /photo/ is read from the post's page,
// its slides become contact sheets (slide 1 alone, then four per image), the sound and the numbers are kept, and the
// images and the sound are deleted. TikTok is simulated: no network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-photo-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_KB_SYNC: 'off', ENGINE_CREATOR_BASELINE: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '',
  PUBLIC_BASE_URL: 'http://localhost:0', WHISPER_MODEL: path.join(dir, 'no-model.bin'),
});

const vp = await import('../lib/videopack.js');
const ready = vp.toolStatus().enabled;

// Six slides of different colours and one short sound, made here.
const media = path.join(dir, 'media');
fs.mkdirSync(media, { recursive: true });
const slides = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'].map((c, i) => {
  const f = path.join(media, `${i + 1}.jpeg`);
  if (ready) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=1170x1618`, '-frames:v', '1', f]);
  return f;
});
const sound = path.join(media, 'sound.mp3');
if (ready) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-q:a', '5', sound]);

const item = (images = slides.map((_, i) => `https://img.test/${i + 1}.jpeg`)) => ({
  id: '7690683681664470273', desc: '#fyp #history #facts', createTime: 1790000000,
  author: { uniqueId: 'maker', nickname: 'Maker' },
  stats: { playCount: 6300000, diggCount: 676300, commentCount: 3643, shareCount: 21200 }, statsV2: { collectCount: '154426' },
  music: { title: 'original sound', authorName: 'Sepsi History', playUrl: 'https://snd.test/sound.mp3' },
  imagePost: { images: images.map(u => ({ imageURL: { urlList: [u] }, imageWidth: 1170, imageHeight: 1618 })) },
});
let post = item();
const asked = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  asked.push(u);
  if (u.startsWith('https://vt.tiktok.com/')) {
    const r = new Response('', { status: 200 });
    Object.defineProperty(r, 'url', { value: 'https://www.tiktok.com/@maker/photo/7690683681664470273?is_from_webapp=1' });
    return r;
  }
  if (u === 'https://www.tiktok.com/@maker/video/7690683681664470273') {
    const data = { __DEFAULT_SCOPE__: { 'webapp.video-detail': { statusCode: 0, itemInfo: { itemStruct: post } } } };
    return new Response(`<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(data)}</script></html>`, { headers: { 'content-type': 'text/html' } });
  }
  const m = /^https:\/\/img\.test\/(\d+)\.jpeg$/.exec(u);
  if (m) return new Response(fs.readFileSync(slides[Number(m[1]) - 1]), { headers: { 'content-type': 'image/jpeg' } });
  if (u === 'https://snd.test/sound.mp3') return new Response(fs.readFileSync(sound), { headers: { 'content-type': 'audio/mpeg' } });
  if (u.startsWith('http://127.0.0.1')) return realFetch(url, opts);
  return new Response('not found', { status: 404 });
};

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a photo post behind a short link becomes a pack of slides, sound and numbers, and its media is not kept', { skip: !ready && 'ffmpeg / yt-dlp not installed' }, async () => {
  const stages = [];
  const pack = await vp.buildPack(31, 'https://vt.tiktok.com/ZSphoto/', s => stages.push(s));
  assert.equal(pack.kind, 'photo');
  assert.deepEqual([pack.slides, pack.slides_total], [6, 6]);
  assert.equal(pack.sheets.hook, 'sheet.jpg');
  assert.deepEqual(pack.sheets.timeline, ['s_01.jpg', 's_02.jpg'], 'slides 2-5, then slide 6');
  assert.equal(pack.stats.views, 6300000);
  assert.equal(pack.stats.saves, 154426);
  assert.equal(pack.stats.share_rate, +(21200 / 6300000).toFixed(5));
  assert.equal(pack.stats.music, 'original sound · Sepsi History');
  assert.equal(pack.stats.uploader_url, 'https://www.tiktok.com/@maker');
  assert.ok(pack.music, 'the sound was measured');
  assert.ok(stages.includes('reading the photo post'));
  const left = fs.readdirSync(path.join(vp.PACK_DIR, '31')).sort();
  assert.deepEqual(left, ['pack.json', 's_01.jpg', 's_02.jpg', 'sheet.jpg'], 'only the contact sheets and the numbers stay');
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(vp.PACK_DIR, '31', 's_01.jpg')]).toString().trim().split(',').map(Number);
  assert.ok(w >= 768 && h >= 1024, `four slides per image, large enough to read (${w}x${h})`);

  const brief = vp.packBrief(pack);
  assert.match(brief, /TikTok photo post: a swipeable carousel of 6 still images over a sound, not a video/);
  assert.match(brief, /slides 2-5; slides 6-6/);
  assert.match(brief, /154426 saves/);
  assert.doesNotMatch(vp.packBrief(pack, { blind: true }), /6300000 views/);
  assert.equal(vp.packImages(31, pack).length, 3, 'slide 1 and both sheets go to Claude');

  // the save's page shows the slides, not a duration
  const id = Number(run(`INSERT INTO radar_items (id, url, platform, why, pack, analysis_status) VALUES (31, 'https://vt.tiktok.com/ZSphoto/', 'tiktok', 'w', ?, 'done')`, JSON.stringify(pack)).lastInsertRowid);
  const page = await (await realFetch(`${base}/radar/${id}`, { headers: { cookie } })).text();
  assert.match(page, /Photo post: 6 slides over a sound/);
  assert.match(page, /Slide 1: the hook, before any swipe\./);
  assert.match(page, /Slides 2–5/);
  assert.doesNotMatch(page, /<th>Duration<\/th>/);
  assert.equal((await realFetch(`${base}/radar/${id}/media/s_02.jpg`, { headers: { cookie } })).status, 200);
});

test('more than 20 slides: the first 20 are read and the brief says so; a post TikTok will not show gives a clear error', { skip: !ready && 'ffmpeg / yt-dlp not installed' }, async () => {
  post = item(Array.from({ length: 23 }, (_, i) => `https://img.test/${(i % 6) + 1}.jpeg`));
  const pack = await vp.buildPack(32, 'https://www.tiktok.com/@maker/photo/7690683681664470273', () => {});
  assert.deepEqual([pack.slides, pack.slides_total, pack.sheets.timeline.length], [20, 23, 5]);
  assert.match(vp.packBrief(pack), /The first 20 slides were read/);
  assert.equal(vp.packImages(32, pack).length, 6, 'all 20 slides reach Claude: slide 1 and five sheets');
  assert.match(vp.packBrief({ ...pack, slides: 1, slides_total: 1, sheets: { hook: 'sheet.jpg', timeline: [] } }), /a single still image over a sound/);

  post = { ...item(), imagePost: null };
  await assert.rejects(vp.buildPack(33, 'https://www.tiktok.com/@maker/photo/7690683681664470273', () => {}), /TikTok did not show this photo post's images/);
  post = item();
});

test('a normal short link to a video still goes the video way', { skip: !ready && 'ffmpeg / yt-dlp not installed' }, async () => {
  assert.equal(vp.photoPostId('https://www.tiktok.com/@a/video/123'), null);
  assert.equal(await vp.resolveTikTok('https://www.tiktok.com/@a/video/123'), 'https://www.tiktok.com/@a/video/123', 'a full link is not fetched');
  assert.ok(!asked.includes('https://www.tiktok.com/@a/video/123'));
});
