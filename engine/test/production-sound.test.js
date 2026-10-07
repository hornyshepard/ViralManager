// Sound and finish for Productions (lib/hypit-source.js, lib/song.js, lib/qa.js): the clips ask Seedance for their own
// sound, generated videos render at 1080×1920, a person picks the song (a TikTok sound or a song file mixed in locally),
// and every finished video is checked with ffmpeg and gets a contact sheet. Claude runs in demo mode; Hypit is a fake
// runner that hands back clips made with ffmpeg. Nothing here is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-sound-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: hypitDir, ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});

const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const probe = file => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]));
// What a person uploads and what the fake Hypit hands back: a 6 s 9:16 clip with a tone, the same at 1080×1920,
// one that opens on 2.5 s of black, a song (a 30 s tone) and a text file posing as one.
const upload = path.join(dir, 'upload.mp4');
const sharp = path.join(dir, 'sharp.mp4');
const black = path.join(dir, 'black.mp4');
const songFile = path.join(dir, 'song.mp3');
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '6', '-pix_fmt', 'yuv420p', '-shortest', upload);
ff('-f', 'lavfi', '-i', 'testsrc=size=1080x1920:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=330', '-t', '6', '-pix_fmt', 'yuv420p', '-shortest', sharp);
ff('-f', 'lavfi', '-i', 'color=black:size=360x640:rate=30:d=2.5', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30:d=3.5', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
  '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a', '-pix_fmt', 'yuv420p', '-shortest', black);
ff('-f', 'lavfi', '-i', 'sine=frequency=220:duration=30', '-c:a', 'libmp3lame', '-b:a', '128k', songFile);

const production = await import('../lib/production.js');
const src = await import('../lib/hypit-source.js');
const shots = await import('../lib/shots.js');
const qa = await import('../lib/qa.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { UPLOAD_DIR } = await import('../lib/config.js');

let nextClip = upload;
production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_sound'); return 'bld_sound'; },
  get: async ({ to }) => { fs.copyFileSync(nextClip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const postForm = (u, fields, file = null, uid = 1) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (file) fd.append(file.field, new Blob([fs.readFileSync(file.path)], { type: file.type }), file.name || path.basename(file.path));
  return fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid] }, body: fd });
};
const until = async (fn, ms = 15000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 25)); } };
const msg = r => { const u = new URL(r.headers.get('location'), base); return decodeURIComponent(u.searchParams.get('err') || u.searchParams.get('ok') || ''); };
const songFiles = () => fs.readdirSync(UPLOAD_DIR).filter(f => f.startsWith('song-'));
const outputs = id => JSON.parse(production.get(id).outputs);
const checksOf = (id, file) => JSON.parse(production.get(id).qa).videos[file];

async function uploadVideo(clip, uid = 1) {
  nextClip = clip;
  const r = await postForm('/productions/upload', {}, { field: 'file', path: upload, type: 'video/mp4' }, uid);
  const id = Number(r.headers.get('location').split('/').pop());
  await until(() => ['done', 'error'].includes(production.get(id).status));
  assert.equal(production.get(id).status, 'done', production.get(id).error || '');
  return id;
}

test('the clips ask Seedance for their own sound, never speech or music, and render on a 1080×1920 canvas', () => {
  const script = { title: 'T', duration: 8, cta: 'Just eat.', beats: [{ start: 0.2, end: 3, text: 'the group chat never decides' }],
    locked: { cast: [{ name: 'Mia', look: 'a woman, 22, green hoodie' }], scene: { place: 'a kitchen' }, food: [] },
    shots: [{ start: 0, end: 2.5, prompt: 'Mia opens the fridge.', uses: ['Mia'] }, { start: 2.5, end: 8, prompt: 'Mia laughs.', uses: ['Mia'] }] };
  const { svml, recipes } = src.generatedSource(script, { mascot: false, assets: '../a' });
  assert.doesNotMatch(svml, /Silent|generate-audio="false"|audio="none"/);
  assert.equal(svml.match(/generate-audio="true"/g).length, 2);
  assert.equal(svml.match(/no speech, no singing, no music\./g).length, 2, 'every shot prompt carries the sound rule');
  assert.ok(src.shotPrompt(script, script.shots[0]).includes(shots.SOUND_RULE));
  assert.ok(shots.RULES.includes(shots.SOUND_RULE) && !/Silent/.test(shots.RULES), 'shots.json says the same');
  assert.match(svml, /<pipeline:Normalize id="shot-1-media" source=\{shot-1\.video\} video="primary-moving" audio="default"/);
  assert.match(svml, /<audio:Item id="shot-2-sound" source=\{shot-2-media\.media\} start="2\.5s" end="8s" playback="once" gain="0\.7"/);
  assert.match(svml, /<film:Track source=\{sound\.audio\}\/>/);
  assert.match(svml, /<space:Canvas id="vertical" width="1080" height="1920"\/>/);
  assert.match(svml, /resolution="720p"/, 'Seedance still renders 720p; the canvas scales it up');
  assert.match(recipes, /text\.beat \{[^}]*size: 99;/, 'the words are sized for a width of 1080');
  // Radar #69, 5 Oct 2026: no words and no end card. Hypit refuses an empty words track, so there is none.
  const bare = src.generatedSource({ ...script, beats: [], cta: '' }, { mascot: false, assets: '../a' }).svml;
  assert.doesNotMatch(bare, /typo:Track|words\.track|asset:Font/);
  assert.match(bare, /<render:Video id="final"[\s\S]*<render:Video id="clean"/, 'still the video and its footage without text');
  const photo = src.suppliedSource({ kind: 'photo', src: 'u.jpg', width: 600, height: 800 }, { duration: 7, beats: [], cta: 'x' }, { assets: '../a' });
  assert.doesNotMatch(photo.svml, /<film:Track source=\{(shots|sound)\.audio\}/, 'a photo has no sound track');
});

test('every finished video is checked and gets a contact sheet; a warning never blocks', async () => {
  const id = await uploadVideo(sharp);
  const p = production.get(id);
  const out = outputs(id);
  assert.deepEqual(out.map(o => o.kind), ['video', 'sheet']);
  const sheet = production.fileOf(p, out[1].file);
  const img = probe(sheet).streams[0];
  assert.equal(img.codec_name, 'png');
  assert.ok(img.width > 800 && img.height > 900, 'six frames, three by two');
  const rec = JSON.parse(p.qa);
  assert.ok(rec.sheet.stamps.length >= 4 && rec.sheet.stamps[0].kind === 'hook');
  const c = rec.videos[out[0].file];
  assert.equal(c.status, 'pass', 'the tone was quieter than -14 LUFS; its sound was brought to the level (lib/loudness.js)');
  const by = Object.fromEntries(c.checks.map(x => [x.name, x]));
  assert.equal(by.Size.status, 'pass');
  assert.equal(by.Size.note, '1080×1920');
  assert.equal(by.Length.status, 'pass');
  assert.equal(by['Black frames'].status, 'pass');
  assert.equal(by.Movement.status, 'pass');
  assert.equal(by.Sound.status, 'pass');
  assert.equal(by.Loudness.status, 'pass');
  assert.ok(Math.abs(c.measured.lufs + 14) <= 1, `${c.measured.lufs} LUFS`);
  assert.ok(c.measured.peak <= -0.5, `true peak ${c.measured.peak}`);

  const page = (await get(`/productions/${id}`, 2)).text;
  assert.match(page, /<h2>Checks<\/h2>/);
  assert.match(page, /<b>Size:<\/b> 1080×1920/);
  assert.match(page, /Contact sheet: frames of the video/);
  assert.match(page, /A warning never blocks the video/);
  assert.match(page, /contact-sheet|Download the contact sheet/);
  const dl = await fetch(`${base}/productions/${id}/file/1?download=1`, { headers: { cookie: cookies[2] } });
  assert.match(dl.headers.get('content-disposition'), /-contact-sheet\.png"/);
});

test('black frames at the start fail the check, and the video is still ready', async () => {
  const id = await uploadVideo(black);
  const c = checksOf(id, outputs(id)[0].file);
  const by = Object.fromEntries(c.checks.map(x => [x.name, x]));
  assert.equal(c.status, 'fail');
  assert.equal(by['Black frames'].status, 'fail');
  assert.equal(by['Black frames'].note, 'black at 0-2.5 s');
  assert.equal(by.Size.status, 'warn', '360×640 is below 1080×1920');
  assert.equal(production.get(id).status, 'done');
  assert.match((await get(`/productions/${id}`)).text, /<span class="pill bad">fail<\/span> <b>Black frames:<\/b> black at 0-2\.5 s/);
});

test('the checks read silence, a frozen picture and loudness', () => {
  const m = { width: 1080, height: 1920, duration: 10, audio: true, black: [], freeze: [[2, 7]], silence: [[0, 10]], lufs: -70, peak: -Infinity };
  const r = qa.judge(m, { duration: 10, sound: true });
  assert.deepEqual(r.checks.filter(c => c.status !== 'pass').map(c => [c.name, c.note]),
    [['Movement', 'the picture stands still at 2-7 s'], ['Sound', 'the sound track is silent']]);
  assert.equal(qa.judge({ ...m, freeze: [], silence: [], lufs: -14.3, peak: -0.2 }, { duration: 10, sound: true }).checks.at(-1).note,
    '-14.3 LUFS; true peak -0.2 dBFS: it may clip');
  assert.equal(qa.judge({ ...m, audio: false, freeze: [], silence: [] }, { duration: 10, sound: false }).status, 'pass', 'a photo is not expected to have sound');
  // A photo piece whose render has a silent sound track: expected, so information, not a warning (step 0.7).
  const photo = qa.judge({ ...m, freeze: [] }, { duration: 10, sound: false, still: true });
  assert.equal(photo.status, 'pass');
  assert.deepEqual(photo.checks.find(c => c.name === 'Sound'), { name: 'Sound', status: 'info', note: 'none, as expected: the source has no sound of its own; a song or a TikTok sound adds it' });
  assert.equal(qa.judge({ ...m, freeze: [], silence: [[0, 4]] }, { duration: 10, sound: false }).checks.find(c => c.name === 'Sound').status, 'info');
  assert.equal(qa.judge({ ...m, audio: false, freeze: [], silence: [] }, { duration: 10, sound: true }).checks.find(c => c.name === 'Sound').note, 'no sound track');
  const measured = qa.parseMeasure('[blackdetect] black_start:0 black_end:0.6 black_duration:0.6\n[silencedetect] silence_start: 4\n', 9);
  assert.deepEqual(measured.black, [[0, 0.6]]);
  assert.deepEqual(measured.silence, [[4, 9]], 'a silence still open at the end lasts to the end');
  assert.equal(qa.judge({ ...m, black: [[0, 0.6]], freeze: [], silence: [], lufs: -14 }, { duration: 10, sound: true }).checks.find(c => c.name === 'Black frames').status, 'warn');
  const times = qa.sheetTimes(10, [3, 6.5]);
  assert.deepEqual(times.filter(t => t.kind !== 'frame').map(t => [t.t, t.kind]), [[0.5, 'hook'], [3.2, 'cut'], [6.7, 'cut']]);
  assert.equal(times.length, 6);
});

test('a TikTok sound: title and link, said where the video is downloaded; the save\'s own sound is suggested', async () => {
  const item = Number(run(`INSERT INTO radar_items (url, platform, territory, why, signal, pack) VALUES (?, 'tiktok', 'Group chat chaos', 'x', 'save', ?)`,
    'https://www.tiktok.com/@a/video/123', JSON.stringify({ version: 1, stats: { music: 'Wonderful, Wonderful · Johnny Mathis' } })).lastInsertRowid);
  const id = Number(run(`INSERT INTO productions (kind, radar_item_id, title, status, outputs, duration) VALUES ('generate', ?, 'Remake', 'draft', '[]', 8)`, item).lastInsertRowid);
  let page = (await get(`/productions/${id}`, 2)).text;
  assert.match(page, /<h2>Song<\/h2>/);
  assert.match(page, /Suggested from the Radar save: its own sound/);
  assert.match(page, /name="song_title" value="Wonderful, Wonderful · Johnny Mathis"/);
  assert.match(page, /name="song_url" type="url" value="https:\/\/www\.tiktok\.com\/@a\/video\/123"/);
  assert.match(page, /business account can only use TikTok's Commercial Music Library/);

  assert.match(msg(await postForm(`/productions/${id}/song`, { song_kind: 'tiktok', song_title: 'x', song_url: 'javascript:alert(1)' }, null, 2)), /must be a web address/);
  assert.match(msg(await postForm(`/productions/${id}/song`, { song_kind: 'tiktok', song_title: ' ' }, null, 2)), /name of the TikTok sound/);
  const r = await postForm(`/productions/${id}/song`, { song_kind: 'tiktok', song_title: 'Espresso · Sabrina Carpenter', song_url: 'https://www.tiktok.com/music/espresso-1' }, null, 2);
  assert.equal(msg(r), 'The song is saved.', 'Alina can pick the song');
  assert.match(r.headers.get('location'), /\?ok=.+#song$/);
  const p = production.get(id);
  assert.deepEqual([p.song_kind, p.song_title, p.song_url], ['tiktok', 'Espresso · Sabrina Carpenter', 'https://www.tiktok.com/music/espresso-1']);
  page = (await get(`/productions/${id}`)).text;
  assert.doesNotMatch(page, /Suggested from the Radar save/);
  assert.match(page, /Add this sound in TikTok when posting:<\/b>\s*<a href="https:\/\/www\.tiktok\.com\/music\/espresso-1" target="_blank" rel="noopener noreferrer">Espresso · Sabrina Carpenter<\/a>/);

  // Once the video exists, the download area says it too.
  const done = await uploadVideo(sharp);
  await postForm(`/productions/${done}/song`, { song_kind: 'tiktok', song_title: 'Espresso' });
  page = (await get(`/productions/${done}`)).text;
  const result = page.slice(page.indexOf('<h2>Result</h2>'), page.indexOf('<h2>Checks</h2>'));
  assert.match(result, /Add this sound in TikTok when posting:<\/b>\s*Espresso\. The export keeps no music/);
  assert.equal(outputs(done).filter(o => o.kind === 'video').length, 1, 'no music is mixed for a TikTok sound');
});

test('a song file: the rights tick (optional, a warning without it), the type, then "Mix the song" makes a video with the song at about -14 LUFS', async () => {
  // Without the rights tick the song is saved with a warning, nobody is named as confirming the rights, and the save is
  // recorded as an override: the team decides.
  const skip = await uploadVideo(upload);
  const mp3 = { field: 'song', path: songFile, type: 'audio/mpeg', name: 'My Song.mp3' };
  assert.equal(msg(await postForm(`/productions/${skip}/song`, { song_kind: 'file' }, mp3, 2)),
    'The song is saved. The rights to this song are not ticked: check that you may use it before posting. You decide.');
  assert.deepEqual([production.get(skip).song_kind, production.get(skip).song_rights_by], ['file', null]);
  const o = one(`SELECT * FROM overrides WHERE kind = 'song_rights' AND ref_id = ?`, skip);
  assert.equal(o.user_id, 2);
  assert.match(o.note, /without the rights tick/);
  assert.match((await get(`/productions/${skip}`)).text, /Rights not ticked: saved by Alina, /);

  const id = await uploadVideo(upload);
  const before = songFiles().length;
  assert.match(msg(await postForm(`/productions/${id}/song`, { song_kind: 'file', rights: '1' }, { field: 'song', path: upload, type: 'text/plain', name: 'notes.txt' }, 2)), /not accepted/);
  assert.match(msg(await postForm(`/productions/${id}/song`, { song_kind: 'file', rights: '1', song_start: '29.8' }, mp3, 2)), /30\.0 s long, so it cannot start at 29\.8 s/);
  assert.equal(songFiles().length, before, 'refused files are deleted at once');
  assert.match(msg(await post(`/productions/${id}/mix`, {}, 2)), /Add a song file first/);

  assert.equal(msg(await postForm(`/productions/${id}/song`, { song_kind: 'file', rights: '1', song_start: '12', song_gain: '0' }, mp3, 2)), 'The song is saved.');
  let p = production.get(id);
  assert.deepEqual([p.song_kind, p.song_title, p.song_start, p.song_gain, p.song_rights_by], ['file', 'My Song', 12, 0, 2]);
  assert.equal((await fetch(`${base}/productions/${id}/song`, { headers: { cookie: cookies[1] } })).status, 200, 'the song can be heard on the page');
  let page = (await get(`/productions/${id}`)).text;
  assert.match(page, /<b>Song file:<\/b> My Song, from 12 s\. Song on top/);
  assert.match(page, /Rights confirmed by Alina/);
  assert.match(page, />Mix the song<\/button>/);

  const r = await post(`/productions/${id}/mix`, {}, 2);
  assert.equal(msg(r), 'The video with the song is ready.', 'Alina can mix: it is free');
  const out = outputs(id);
  assert.deepEqual(out.map(o => o.label), ['Video 9:16', 'Video with song', 'Contact sheet']);
  const mixed = production.fileOf(production.get(id), out[1].file);
  const streams = probe(mixed).streams;
  const audio = streams.find(s => s.codec_type === 'audio');
  const video = streams.find(s => s.codec_type === 'video');
  assert.ok(audio, 'the video with the song has sound');
  assert.ok(Math.abs(Number(audio.duration) - 6) < 0.1, `the song is cut to the video's 6 s (${audio.duration})`);
  assert.equal(video.codec_name, probe(production.fileOf(production.get(id), out[0].file)).streams.find(s => s.codec_type === 'video').codec_name, 'the picture is copied');
  const c = checksOf(id, out[1].file);
  const loud = c.checks.find(x => x.name === 'Loudness');
  assert.equal(loud.status, 'pass', loud.note);
  assert.ok(Math.abs(c.measured.lufs + 14) <= 1, `about -14 LUFS (${c.measured.lufs})`);
  assert.ok(checksOf(id, out[0].file), 'the video without the song keeps its checks');
  page = (await get(`/productions/${id}`)).text;
  assert.match(page, /Download video with song/);
  assert.match(page, /<h3>Video with song <span class="pill/);
  const dl = await fetch(`${base}/productions/${id}/file/1?download=1`, { headers: { cookie: cookies[1] } });
  assert.match(dl.headers.get('content-disposition'), /-with-song\.mp4"/);

  // Under a voice: another start and level, mixed again, replaces the earlier video with the song.
  await postForm(`/productions/${id}/song`, { song_kind: 'file', song_start: '3', song_gain: '-15' }, null, 2);
  assert.equal(production.get(id).song_gain, -15);
  assert.equal(outputs(id).length, 3, 'a new start point keeps the mixed video until it is mixed again');
  await post(`/productions/${id}/mix`, {});
  const again = outputs(id);
  assert.deepEqual(again.map(o => o.label), ['Video 9:16', 'Video with song', 'Contact sheet']);
  assert.notEqual(again[1].file, out[1].file);
  assert.ok(!fs.existsSync(mixed), 'the earlier video with the song is deleted');
  assert.equal(Object.keys(JSON.parse(production.get(id).qa).videos).length, 2);

  // Another kind of song removes the file and the video mixed with it.
  const file = production.get(id).song_file;
  await postForm(`/productions/${id}/song`, { song_kind: 'tiktok', song_title: 'Espresso' });
  p = production.get(id);
  assert.equal(p.song_file, null);
  assert.ok(!fs.existsSync(path.join(UPLOAD_DIR, file)));
  assert.deepEqual(outputs(id).map(o => o.label), ['Video 9:16', 'Contact sheet']);
  await post(`/productions/${id}/song`, { song_kind: 'none' });
  assert.equal(production.get(id).song_kind, 'none');
});

test('a video without sound gets the song as its only sound; delete removes the song file too', async () => {
  const silent = path.join(dir, 'silent.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '5', '-pix_fmt', 'yuv420p', silent);
  const id = await uploadVideo(silent);
  await postForm(`/productions/${id}/song`, { song_kind: 'file', rights: '1' }, { field: 'song', path: songFile, type: 'application/octet-stream', name: 'track.mp3' });
  assert.equal(production.get(id).song_kind, 'file', 'a generic type is accepted by its extension');
  await post(`/productions/${id}/mix`, {});
  const out = outputs(id);
  const audio = probe(production.fileOf(production.get(id), out[1].file)).streams.find(s => s.codec_type === 'audio');
  assert.ok(audio && Math.abs(Number(audio.duration) - 5) < 0.1);
  const p = production.get(id);
  const files = [p.song_file, ...out.map(o => o.file)].map(f => path.join(UPLOAD_DIR, f));
  await post(`/productions/${id}/delete`, {});
  assert.ok(files.every(f => !fs.existsSync(f)));
});
