// Carousels (lib/carousel.js, routes/carousels.js): a Radar photo post remade with the team's pictures and words,
// drawn on this laptop by headless Chrome. Checks the slides, their order, the drawing (words really on the picture,
// a wide picture on black), the zip, the sound, the Radar and unit pages, and that deleting takes the files.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-carousel-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_KB_SYNC: 'off', ENGINE_CREATOR_BASELINE: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '',
  PUBLIC_BASE_URL: 'http://localhost:0',
});

const carousel = await import('../lib/carousel.js');
const production = await import('../lib/production.js');
const { UPLOAD_DIR } = await import('../lib/config.js');
const { run, one } = await import('../lib/db.js');
const { createApp } = await import('../server.js');
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const ready = hasFfmpeg && carousel.ready();
const skip = !ready && 'ffmpeg or Google Chrome not installed';

const media = path.join(dir, 'media');
fs.mkdirSync(media, { recursive: true });
const picture = (name, color, size) => {
  const f = path.join(media, name);
  if (hasFfmpeg) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}`, '-frames:v', '1', f]);
  return f;
};
const tall = picture('tall.jpg', 'red', '1170x1618');
const wide = picture('wide.jpg', 'blue', '1600x900');
const square = picture('square.png', 'green', '1000x1000');
// The brightest and darkest light in a band of a picture (0-255): white words show as a high maximum.
const band = (file, y, h) => {
  const out = execFileSync('ffprobe', ['-v', 'error', '-f', 'lavfi', '-i', `movie=${file},crop=iw:${h}:0:${y},signalstats`,
    '-show_entries', 'frame_tags=lavfi.signalstats.YMAX,lavfi.signalstats.YMIN', '-of', 'csv=p=0']).toString().trim().split(',').map(Number);
  return { max: Math.max(...out), min: Math.min(...out) };
};
const size = file => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim();

let server, base, cookie;
const get = (u, o = {}) => fetch(`${base}${u}`, { redirect: 'manual', ...o, headers: { cookie, ...(o.headers || {}) } });
const post = (u, body) => get(u, { method: 'POST', body: body instanceof FormData ? body : new URLSearchParams(body) });
const flashOf = r => decodeURIComponent(/[?&](?:ok|err)=([^&#]*)/.exec(r.headers.get('location') || '')?.[1] || '');
const form = (fields, files = []) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  for (const [k, file, type] of files) f.append(k, new Blob([fs.readFileSync(file)], { type }), path.basename(file));
  return f;
};
const until = async (fn, ms = 60000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 200)); } };

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  const pack = { version: 1, kind: 'photo', slides: 3, slides_total: 3, sheets: { kind: 'slides', hook: 'sheet.jpg', timeline: [], stamps: [] }, stats: { music: 'original sound · Maker' } };
  const analysis = { format_name: 'Mystery Dump Carousel', adaptations: [{ title: 'Plain idea', hook: 'h', beats: 'b', why: 'w' },
    { title: 'Unsolved Group Chat Mysteries', hook: 'nobody has ever survived a group food order', deep: true, format: 'carousel', route: 'photo',
      timed_beats: [{ t: 'slide 1', role: 'hook', ours: 'a phone', on_screen: 'nobody has ever survived a group food order' },
        { t: 'slide 2', role: 'setup', ours: 'a receipt', on_screen: 'who actually pays' }] }] };
  run(`INSERT INTO radar_items (id, url, platform, why, pack, analysis, analysis_status) VALUES (66, 'https://www.tiktok.com/@maker/photo/1', 'tiktok', 'w', ?, ?, 'done')`,
    JSON.stringify(pack), JSON.stringify(analysis));
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the words of a slide: blocks, places, sizes, escaping and the fit of the picture', () => {
  assert.deepEqual(carousel.blocksOf({ text: 'one', place: 'top' }).map(b => b.top), [18]);
  assert.deepEqual(carousel.blocksOf({ text: 'a\n\nb\n\nc' }).map(b => b.top), [15, 50, 85]);
  assert.equal(carousel.blocksOf({ text: 'x'.repeat(100) })[0].size, 52);
  assert.deepEqual(carousel.blocksOf({ text: '  \n\n ' }), []);
  const page = carousel.slideHtml({ text: '<script>alert(1)</script>\nline two', w: 1600, h: 900, fit: 'auto' }, '9:16', 'file:///x.jpg');
  assert.match(page, /&lt;script&gt;/);
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /width:1080px;height:1920px/);
  assert.match(page, /object-fit:contain/, 'a wide picture shows whole on black');
  assert.equal(carousel.fitOf({ w: 1170, h: 1618, fit: 'auto' }, [1080, 1440]), 'fill', 'a near-3:4 picture fills the frame');
  assert.equal(carousel.fitOf({ w: 1170, h: 1618, fit: 'fit' }, [1080, 1440]), 'fit');
});

test('a Radar photo post becomes a carousel; pictures, words, order and the drawing', { skip }, async () => {
  // the save's page offers it, with the post's own number of slides
  const radar = await (await get('/radar/66')).text();
  assert.match(radar, /Remake it as a carousel/);
  assert.match(radar, /The same 3 slides/);
  assert.match(radar, /Make the carousel/, 'the adaptation written as a carousel has its own button');

  let r = await post('/productions/carousel', { radar_item_id: '66', count: '3' });
  const id = Number(/\/productions\/(\d+)/.exec(r.headers.get('location'))[1]);
  let p = production.get(id);
  assert.equal(p.kind, 'carousel');
  assert.equal(carousel.slidesOf(p).length, 3);
  assert.equal(p.title, 'Mystery Dump Carousel, FeedMe version');

  // three pictures at once, in order, and the words
  r = await post(`/productions/${id}/carousel`, form({ title: 'Mysteries', frame: '3:4', text_0: 'biggest mysteries in history', text_1: 'The bermuda Triangle',
    text_2: 'still unsolved\n\nhow feedme keeps recommending me great places', credit_1: 'Map: someone, CC BY 4.0', ai_2: '1', action: 'save' },
  [['pictures', tall, 'image/jpeg'], ['pictures', wide, 'image/jpeg'], ['pictures', square, 'image/png']]));
  assert.match(flashOf(r), /3 pictures added/);
  p = production.get(id);
  let slides = carousel.slidesOf(p);
  assert.deepEqual(slides.map(s => [s.w, s.h]), [[1170, 1618], [1600, 900], [1000, 1000]]);
  assert.equal(slides[2].ai, true);
  assert.equal(p.title, 'Mysteries');

  // move, add, refuse to draw with an empty slide, remove it
  await post(`/productions/${id}/carousel`, form({ action: 'down:0' }));
  assert.deepEqual(carousel.slidesOf(production.get(id)).map(s => s.text.split('\n')[0]), ['The bermuda Triangle', 'biggest mysteries in history', 'still unsolved']);
  await post(`/productions/${id}/carousel`, form({ action: 'up:1' }));
  await post(`/productions/${id}/carousel`, form({ action: 'add' }));
  r = await post(`/productions/${id}/carousel`, form({ action: 'render' }));
  assert.equal(flashOf(r), 'Slide 4 has no picture yet.');
  await post(`/productions/${id}/carousel`, form({ action: 'remove:3' }));
  assert.equal(carousel.slidesOf(production.get(id)).length, 3);

  // drawing: three slides at 1080x1440 and a zip, words on the picture, a wide picture on black
  r = await post(`/productions/${id}/carousel`, form({ action: 'render' }));
  assert.match(flashOf(r), /Drawing the slides/);
  await until(() => production.get(id).status !== 'running');
  p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  const out = JSON.parse(p.outputs);
  assert.deepEqual(out.map(o => o.kind), ['image', 'image', 'image', 'zip']);
  const file = n => path.join(UPLOAD_DIR, out[n].file);
  assert.equal(size(file(0)), '1080,1440');
  assert.ok(band(file(0), 660, 120).max > 220, 'white words in the middle of slide 1');
  assert.ok(band(file(0), 1100, 120).max < 160, 'no words lower down: only the red picture');
  assert.ok(band(file(1), 0, 200).max < 40, 'the wide picture leaves black above it');
  assert.ok(band(file(2), 150, 130).max > 220 && band(file(2), 1150, 130).max > 220, 'two blocks: one high, one low');
  const listing = execFileSync('unzip', ['-l', file(3)]).toString();
  assert.match(listing, /FeedMe-\d+-slide-01\.jpg[\s\S]*slide-02[\s\S]*slide-03/);

  const pageText = await (await get(`/productions/${id}`)).text();
  assert.match(pageText, /Download all slides/);
  assert.match(pageText, /Turn on the AI label/);
  assert.match(pageText, /Slide 2: Map: someone, CC BY 4.0/);
  assert.match(pageText, /Suggested from the Radar save/);
  assert.match(pageText, /The original, for reference/);
  const dl = await get(`/productions/${id}/file/0?download=1`);
  assert.match(dl.headers.get('content-disposition'), /FeedMe-\d+-mysteries-slide-01\.jpg/);

  // the slides open in a pop-up, on the carousel page and on the unit page, which offers no button per slide
  assert.match(pageText, new RegExp(`<dialog class="slideview" id="slides-${id}"`));
  assert.equal((pageText.split(`<dialog class="slideview" id="slides-${id}"`)[1].split('</dialog>')[0].match(/<figure /g) || []).length, 3);
  assert.match(pageText, new RegExp(`data-slides="slides-${id}" data-start="2"`), 'a slide opens the pop-up on itself');
  let unitPage = await (await get('/units/66')).text();
  assert.match(unitPage, /class="piece-cover" data-slides="slides-\d+"/);
  assert.match(unitPage, /3 slides · preview/);
  assert.match(unitPage, /Preview slides/);
  assert.doesNotMatch(unitPage, /Download slide 1/);
  assert.doesNotMatch(unitPage, /not checked/, 'a carousel has no video checks to show');

  // a TikTok sound for the photo post, or the team's own song in a video version
  await post(`/productions/${id}/song`, form({ song_kind: 'tiktok', song_title: 'original sound · Maker' }));
  assert.equal(production.get(id).song_kind, 'tiktok');
  r = await post(`/productions/${id}/carousel/video`, { seconds: '2' });
  assert.match(flashOf(r), /The video version is ready/);
  let videos = JSON.parse(production.get(id).outputs).filter(o => o.kind === 'video');
  assert.equal(videos.length, 1);
  const v = path.join(UPLOAD_DIR, videos[0].file);
  assert.equal(size(v), '1080,1920');
  assert.ok(Math.abs(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', v]).toString()) - 6) < 0.2, 'three slides of 2 s');
  const tune = path.join(media, 'tune.mp3');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=12', '-q:a', '5', tune]);
  r = await post(`/productions/${id}/song`, form({ song_kind: 'file', song_title: 'Our tune', rights: '1' }, [['song', tune, 'audio/mpeg']]));
  assert.equal(production.get(id).song_kind, 'file', flashOf(r));
  r = await post(`/productions/${id}/carousel/video`, { seconds: '2.5' });
  assert.match(flashOf(r), /with your song/);
  videos = JSON.parse(production.get(id).outputs).filter(o => o.kind === 'video');
  assert.deepEqual(videos.map(o => o.label), ['Video version', 'Video with song'], 'the old video is replaced');
  assert.ok(!fs.existsSync(v), 'and its file deleted');
  const streams = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', path.join(UPLOAD_DIR, videos[1].file)]).toString();
  assert.match(streams, /audio/);
  assert.match(await (await get(`/productions/${id}`)).text(), /post the <a href="#video">video version<\/a>/);
  unitPage = await (await get('/units/66')).text();
  assert.match(unitPage, /Download video with song/);
  await assert.rejects(production.createVariants(id, { axis: 'caption' }), /changed slide by slide/);

  // an edit after drawing makes it a draft again; the unit and Radar pages show it
  await post(`/productions/${id}/carousel`, form({ text_0: 'biggest mysteries in history!', action: 'save' }));
  assert.equal(production.get(id).status, 'draft');
  assert.match(await (await get(`/productions/${id}`)).text(), /changed since: draw them again/);
  assert.match(await (await get('/units/66')).text(), /Carousel · 3 slides/);
  assert.match(await (await get('/radar/66')).text(), /Carousel · 3 slides/);

  // deleting takes the pictures and the slides
  const files = [...carousel.slidesOf(production.get(id)).map(s => s.file), ...out.map(o => o.file)];
  await post(`/productions/${id}/delete`, {});
  assert.equal(production.get(id), undefined);
  assert.ok(files.every(f => !fs.existsSync(path.join(UPLOAD_DIR, f))));
});

test('an adaptation written as a carousel gives one slide per beat, with its words; 9:16 draws full screen', { skip }, async () => {
  const r = await post('/productions/carousel', { radar_item_id: '66', adaptation: '1' });
  const id = Number(/\/productions\/(\d+)/.exec(r.headers.get('location'))[1]);
  const p = production.get(id);
  assert.equal(p.title, 'Unsolved Group Chat Mysteries');
  assert.deepEqual(carousel.slidesOf(p).map(s => s.text), ['nobody has ever survived a group food order', 'who actually pays']);
  await post(`/productions/${id}/carousel`, form({ frame: '9:16', action: 'save' }, [['pictures', tall, 'image/jpeg'], ['pictures', tall, 'image/jpeg']]));
  await post(`/productions/${id}/carousel`, form({ action: 'render' }));
  await until(() => production.get(id).status !== 'running');
  const out = JSON.parse(production.get(id).outputs);
  assert.equal(size(path.join(UPLOAD_DIR, out[0].file)), '1080,1920');
  assert.equal(one('SELECT frame FROM productions WHERE id = ?', id).frame, '9:16');
});
