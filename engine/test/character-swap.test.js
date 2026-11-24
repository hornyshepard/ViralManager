// "Put our character in" (lib/character-swap.js, routes/characters.js): the route a source gets, the estimate before the
// click, the guards (no key, the cap, Dumitru's own password), a provider's refusal, the original sound put back (with a
// file made here), the anchor picture's two yeses, Seedance's parts kept after a failure, the photo, and that only
// approved pictures reach a model and no request carries a safety setting.
// The provider is simulated (setProvider): it records every request and answers with media made here by ffmpeg, so
// nothing leaves the machine and nothing is paid. Claude runs in demo mode. The sheets are test/fixtures/characters:
// Frank Mey has face.jpg and waist.jpg approved, full.jpg not, and a picture outside his folder.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-swap-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_CHARACTERS_DIR: path.join(import.meta.dirname, 'fixtures', 'characters'),
  CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', REPLICATE_API_KEY: 'test-replicate-key', ENGINE_REPLICATE_POLL_MS: '5', PUBLIC_BASE_URL: 'https://swap.test', ENGINE_PRODUCE_MONTHLY_USD: '30' });

const swap = await import('../lib/character-swap.js');
const production = await import('../lib/production.js');
const { aiOf } = await import('../lib/ads.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { run, one } = await import('../lib/db.js');
const taste = await import('../lib/taste.js');
const { createApp } = await import('../server.js');
const { cleanSwap } = await import('../lib/prompts/production.js');

// ---------------------------------------------------------------- media made here
const ff = args => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args]);
const MEDIA = path.join(dir, 'media');
fs.mkdirSync(MEDIA, { recursive: true });
const made = (name, args) => { const f = path.join(MEDIA, name); ff([...args, f]); return f; };
// A 9:16 test pattern that moves, with a 440 Hz tone: the original sound is the 440 Hz one.
const video = (name, seconds, extra = []) => made(name, ['-f', 'lavfi', '-i', `testsrc2=s=360x640:r=30:d=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${seconds}`,
  ...extra, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
const SRC = video('src.mp4', 6);
const LONG = video('long.mp4', 12);
// A clip with a cut at 3 s: 3 s of the moving test pattern, then 3 s of a still orange shot, under one 440 Hz tone.
const CUT = made('cut.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=360x640:r=30:d=3', '-f', 'lavfi', '-i', 'color=c=0xE0A020:s=360x640:r=30:d=3', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=6',
  '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
// Over Pruna's inline limit, so Pruna gets it as a temporary link: noise compresses badly.
const BIG = made('big.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=720x1280:r=30:d=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-vf', 'noise=alls=100:allf=t',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '20M', '-maxrate', '20M', '-bufsize', '20M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
// A clip with a short second shot: 4 s of the moving test pattern, then 2 s of a still orange shot (Kling takes 3 s at least).
const CUT2 = made('cut2.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=360x640:r=30:d=4', '-f', 'lavfi', '-i', 'color=c=0xE0A020:s=360x640:r=30:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=6',
  '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
const PHOTO = made('photo.jpg', ['-f', 'lavfi', '-i', 'testsrc2=s=720x1280:d=1', '-frames:v', '1']);
const CHAR_JPG = fs.readFileSync(made('result.jpg', ['-f', 'lavfi', '-i', 'color=c=0xF0A0C0:s=1440x2560', '-frames:v', '1']));

// The simulated provider: Nano gives a pink picture; Pruna and Seedance give the video they got back, tinted, with a 1000 Hz
// tone instead of the original sound (so the mux is checked), moved later by `sim.late` seconds when asked.
const sim = { calls: [], fail: null, late: 0, hosted: [], seconds: [] };
const fromInput = async v => {
  if (v.startsWith('data:video/mp4;base64,')) { const f = path.join(MEDIA, `in-${sim.calls.length}.mp4`); fs.writeFileSync(f, Buffer.from(v.split(',')[1], 'base64')); return f; }
  const f = path.join(swap.TMP_DIR, path.basename(new URL(v).pathname));
  assert.ok(fs.existsSync(f), 'the temporary link serves the file while the call runs');
  sim.hosted.push(f);
  const r = await fetch(`${base}/swap-tmp/${path.basename(f)}`);
  assert.equal(r.status, 200, 'served at /swap-tmp/ without a login');
  return f;
};
swap.setProvider({
  generate: async ({ model, input, kind }) => {
    sim.calls.push({ model, input, kind });
    const failing = typeof sim.fail === 'function' ? sim.fail({ model, input }) : sim.fail;
    if (failing === 'refuse') throw new swap.ProviderError(`${model} returned HTTP 400: InputVideoSensitiveContentDetected.PrivacyInformation`, { status: 400, ...swap.classify('InputVideoSensitiveContentDetected.PrivacyInformation') });
    if (failing === 'timeout') throw new swap.ProviderError(`${model}: no answer (timed out after 900 s; the outcome is unknown and may be billed)`);
    if (kind === 'image') return { bytes: CHAR_JPG, mediaType: 'image/jpeg' };
    const from = await fromInput(input.video || input.reference_video);
    sim.seconds.push(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', from]).toString()));
    const out = path.join(MEDIA, `out-${sim.calls.length}.mp4`);
    const seconds = input.duration ? ['-t', String(input.duration)] : [];
    ff(['-i', from, '-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=48000', '-filter_complex', `[0:v]hue=h=120,scale=720:1280${sim.late ? `,tpad=start_duration=${sim.late}:start_mode=clone` : ''}${input.duration ? `,tpad=stop_mode=clone:stop_duration=${input.duration}` : ''}[v]`,
      '-map', '[v]', '-map', '1:a', ...seconds, ...(input.duration ? [] : ['-t', String(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', from]).toString()))]),
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', out]);
    return { bytes: fs.readFileSync(out), mediaType: 'video/mp4' };
  },
});
production.setOriginalSource(async () => ({ video: SRC, watermark: false }));

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const page = async (u, uid = 1) => (await fetch(base + u, { headers: { cookie: cookies[uid] } })).text();
const post = (u, fields, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
const msg = r => { const u = new URL(r.headers.get('location'), base); return decodeURIComponent(u.searchParams.get('err') || u.searchParams.get('ok') || ''); };
const until = async (id, statuses, ms = 60000) => {
  const t0 = Date.now();
  for (;;) {
    const s = swap.get(id);
    if (statuses.includes(s.status)) return s;
    if (Date.now() - t0 > ms) throw new Error(`still ${s.status} (${s.stage || ''}) ${s.error || ''}`);
    await new Promise(r => setTimeout(r, 50));
  }
};
// A file in the uploads, as the panel's upload leaves it.
const uploaded = (file, ext = path.extname(file)) => { const to = path.join(UPLOADS, `swap-upload-${Math.random().toString(16).slice(2)}${ext}`); fs.copyFileSync(file, to); return to; };
const prepared = async (file, opts = {}) => {
  const id = swap.create({ characterId: 'frank-mey', source: { kind: 'upload' }, file: uploaded(file), prompt: 'Frank instead of the person', realPerson: true, userId: 1, ...opts });
  await swap.prepare(id);
  return until(id, ['ready', 'error']);
};
const sentImages = input => [...(input.image_input || []), ...(input.images || []), ...(input.image ? [input.image] : []), ...(input.reference_images || [])];
// How loud the file is below 600 Hz and above 800 Hz: the 440 Hz original against the 1000 Hz stand-in.
const freq = file => {
  const measure = af => Number(/mean_volume: (-?[\d.]+) dB/.exec(spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', `${af},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1]);
  return { low: measure('lowpass=f=600,lowpass=f=600,lowpass=f=600'), high: measure('highpass=f=800,highpass=f=800,highpass=f=800') };
};

test('the route and the estimate: a photo, a video with a real person (anchor, then video), without one (Seedance in parts)', () => {
  assert.equal(swap.routeFor({ media: 'photo', realPerson: true }), 'photo');
  assert.equal(swap.routeFor({ media: 'video', realPerson: true }), 'kling', 'Kling edits the video itself: the default for a real person');
  assert.equal(swap.routeFor({ media: 'video', realPerson: true, prefer: 'animate' }), 'animate');
  assert.equal(swap.routeFor({ media: 'video', realPerson: true, prefer: 'replace' }), 'replace');
  assert.equal(swap.routeFor({ media: 'video', realPerson: false }), 'seedance');
  assert.equal(swap.estimate('photo').usd, 0.14);
  const animate = swap.estimate('animate', { duration: 15 });
  assert.deepEqual(animate.lines.map(l => [l.step, l.usd]), [['anchor', 0.14], ['video', 0.45]]);
  assert.equal(animate.usd, 0.59, '15 s with a real person: about $0.60');
  assert.equal(swap.estimate('animate', { duration: 15, kept: { anchor: true } }).usd, 0.45, 'an anchor already paid is not paid again');
  assert.equal(swap.estimate('replace', { duration: 12.4 }).usd, 0.39);
  assert.equal(swap.estimate('animate', { duration: 40 }).lines[1].usd, 0.45, 'at most 15 s');
  assert.deepEqual(swap.pieces(15).pieces.map(p => [p.start, p.end, p.billed]), [[0, 7.5, 8], [7.5, 15, 8]], 'one shot over 10 s: split evenly for Seedance');
  assert.equal(swap.estimate('seedance', { duration: 15 }).usd, 2.91, '15 s of gameplay: 16 billed seconds × $0.182');
  assert.equal(swap.estimate('seedance', { duration: 15, cuts: [7] }).usd, 2.73, '7 + 8 billed seconds');
  assert.equal(swap.estimate('seedance', { duration: 15, kept: { parts: { 1: 'f' } } }).usd, 1.46, 'a part already paid is kept');
  assert.deepEqual(swap.pieces(9).pieces.map(p => p.billed), [9]);
  assert.deepEqual(swap.pieces(2.5).pieces.map(p => p.billed), [4], 'Seedance bills 4 s at least');
  assert.deepEqual(swap.estimate('animate', { duration: 15 }).notes, [], 'no cut: no note');
});

test('a video with cuts is made in parts, one at each cut; a part under a second joins its shorter neighbour; the estimate shows them', () => {
  // The GTA clip of 11 Oct: cuts at 4.06, 7.94 and 9.56 s (between the frames), 10 s.
  const gta = swap.pieces(10, [4.063, 7.938, 9.563]);
  assert.deepEqual(gta.pieces.map(p => [p.start, p.end, p.billed]), [[0, 4.063, 5], [4.063, 7.938, 4], [7.938, 10, 4]], 'the last 0.44 s goes with the part before it');
  assert.deepEqual(gta.joined, [{ at: 9.563, seconds: 0.44, side: 'before' }]);
  const seed = swap.estimate('seedance', { duration: 10, cuts: [4.063, 7.938, 9.563] });
  assert.equal(seed.usd, 2.37, '5 + 4 + 4 billed seconds × $0.182: the same rate, a 2 s part bills 4 s');
  assert.equal(seed.lines.length, 1);
  assert.match(seed.lines[0].what, /^3 parts of 3 \(0-4\.1 s, 4\.1-7\.9 s, 7\.9-10 s\), 5 \+ 4 \+ 4 s × \$0\.182, Seedance 2\.0 Mini/);
  assert.deepEqual(seed.cuts, [4.063, 7.938, 9.563]);
  assert.equal(seed.pieces.length, 3);
  assert.match(seed.notes[0], /^The video cuts at 4\.1, 7\.9, 9\.6 s: each part is its own call/);
  assert.match(seed.notes[1], /^The cut at 9\.6 s leaves 0\.44 s: it is made with the part before it/);
  assert.match(seed.notes[2], /the 2\.06 s part bills 4 s/);
  assert.match(seed.notes[3], /One call over the cuts would bill 10 s \(about \$1\.82\)/);
  // Pruna: the same rate a second; animate makes an anchor picture for each part.
  const animate = swap.estimate('animate', { duration: 10, cuts: [4.063, 7.938] });
  assert.deepEqual(animate.lines.map(l => [l.step, l.usd]), [['anchor', 0.42], ['video', 0.36]]);
  assert.match(animate.lines[0].what, /^3 anchor pictures, one for each part/);
  assert.match(animate.lines[1].what, /^the video in 3 parts \(0-4\.1 s, 4\.1-7\.9 s, 7\.9-10 s\), 5 \+ 4 \+ 3 s × \$0\.03, Pruna at 720p$/);
  assert.equal(swap.estimate('animate', { duration: 10, cuts: [4.063, 7.938], kept: { anchors: [true, false, true] } }).lines[0].usd, 0.14, 'an anchor already made is kept');
  assert.match(swap.estimate('animate', { duration: 10, cuts: [4.063, 7.938], kept: { anchors: [true, false, true] } }).lines[0].what, /^1 of 3 anchor pictures/);
  assert.equal(swap.estimate('replace', { duration: 10, cuts: [4.063, 7.938] }).usd, 0.36);
  assert.equal(swap.estimate('replace', { duration: 10, cuts: [4.063, 7.938], kept: { parts: { 2: true } } }).usd, 0.24, 'a part already made is kept');
  // A short shot joins its shorter neighbour; at the start it joins the next one.
  assert.deepEqual(swap.pieces(10, [3, 3.5]).pieces.map(p => [p.start, p.end]), [[0, 3.5], [3.5, 10]]);
  assert.deepEqual(swap.pieces(10, [3, 3.5]).joined, [{ at: 3, seconds: 0.5, side: 'before' }]);
  assert.deepEqual(swap.pieces(10, [0.5]).pieces.map(p => [p.start, p.end]), [[0, 10]]);
  assert.deepEqual(swap.pieces(10, [0.5]).joined, [{ at: 0.5, seconds: 0.5, side: 'after' }]);
  // Seedance: a shot over 10 s between cuts is split evenly; Pruna takes it whole.
  assert.deepEqual(swap.pieces(15, [2]).pieces.map(p => [p.start, p.end, p.billed]), [[0, 2, 4], [2, 8.5, 7], [8.5, 15, 7]]);
  assert.deepEqual(swap.pieces(15, [2], { route: 'replace' }).pieces.map(p => [p.start, p.end, p.billed]), [[0, 2, 2], [2, 15, 13]]);
});

test('Kling: the video is the base, 3 to 10 s a call, 1080p at $0.168 a second', () => {
  const one = swap.estimate('kling', { duration: 6 });
  assert.deepEqual(one.lines.map(l => [l.step, l.usd]), [['video', 1.01]], 'no anchor picture to pay for');
  assert.equal(one.lines[0].what, 'the video, 6 s × $0.168, Kling 3 Omni at 1080p');
  const cut = swap.estimate('kling', { duration: 10, cuts: [4.063, 7.938] });
  assert.deepEqual(cut.pieces.map(p => p.billed), [5, 4, 3]);
  assert.equal(cut.usd, 2.02, '12 s × $0.168');
  assert.match(cut.lines[0].what, /^the video in 3 parts \(0-4\.1 s, 4\.1-7\.9 s, 7\.9-10 s\), 5 \+ 4 \+ 3 s × \$0\.168, Kling 3 Omni at 1080p$/);
  assert.match(cut.notes.at(-1), /^Kling takes 3 s at least: the 2\.06 s part is held on its last frame to 3 s\. The extra is cut off\.$/);
  assert.equal(swap.estimate('kling', { duration: 10, cuts: [4.063, 7.938], kept: { parts: { 1: true, 2: true } } }).usd, 0.5, 'parts already made are kept');
  assert.deepEqual(swap.pieces(15, [2], { route: 'kling' }).pieces.map(p => [p.start, p.end, p.billed]), [[0, 2, 3], [2, 8.5, 7], [8.5, 15, 7]], 'a shot over 10 s is split evenly');
  assert.deepEqual(swap.pieces(12, [], { route: 'kling' }).pieces.map(p => [p.start, p.end]), [[0, 6], [6, 12]]);
  assert.equal(swap.estimate('kling', { duration: 6, kept: { parts: { 1: true } } }).usd, 0);
});

test('the cuts: a jump in the scene score against the frames around it, not a fixed level', async () => {
  const rows = (scores, fps = 24) => scores.map((s, i) => ({ t: i / fps, s }));
  const flat = n => Array.from({ length: n }, (_, i) => 0.004 + (i % 3) * 0.002);
  // The GTA cut: 0.21 on the same dark skyline, about 0.005 around it. A fixed 0.3 found nothing.
  const gta = [...flat(98), 0.212, ...flat(60)];
  const [cut, ...more] = swap.findCuts(rows(gta));
  assert.ok(Math.abs(cut - 4.0625) < 0.001 && !more.length, `between the last frame before it (4.042) and the first after it (4.083): ${cut}`);
  // Fast dancing: 0.2-0.3 on every frame, no cut. A clip with every frame doubled: high and low by turns, no cut.
  assert.deepEqual(swap.findCuts(rows(Array.from({ length: 120 }, (_, i) => 0.2 + ((i * 7) % 10) / 100))), []);
  assert.deepEqual(swap.findCuts(rows(Array.from({ length: 120 }, (_, i) => (i % 2 ? 0.125 : 0.003)))), []);
  // Two frames of one cut count once; a cut at 1.0 is a cut wherever it is.
  const one = list => { assert.equal(list.length, 1, JSON.stringify(list)); return list[0]; };
  assert.ok(Math.abs(one(swap.findCuts(rows([...flat(48), 0.5, 0.3, ...flat(48)]))) - 1.979) < 0.001);
  assert.ok(Math.abs(one(swap.findCuts(rows([...Array(30).fill(0.3), 1, ...Array(30).fill(0.3)]))) - 1.229) < 0.001);
  assert.deepEqual(swap.parseScores('frame:0    pts:0       pts_time:0\nlavfi.scene_score=0.000000\nframe:1    pts:512     pts_time:0.0416667\nlavfi.scene_score=0.212465\n'),
    [{ t: 0, s: 0 }, { t: 0.0416667, s: 0.212465 }]);
  // A clip made here: 3 s of blue, then 2 s of orange, a cut at 3 s; the moving test pattern has none.
  const two = made('two-colours.mp4', ['-f', 'lavfi', '-i', 'color=c=0x2050C0:s=360x640:r=30:d=3', '-f', 'lavfi', '-i', 'color=c=0xE0A020:s=360x640:r=30:d=2',
    '-filter_complex', '[0][1]concat=n=2:v=1:a=0', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p']);
  const cuts = await swap.detectCuts(two);
  assert.equal(cuts.length, 1);
  assert.ok(cuts[0] > 2.96 && cuts[0] < 3, `the cut is just before the first orange frame (${cuts[0]})`);
  assert.deepEqual(await swap.detectCuts(SRC), [], 'a moving test pattern has no cut');
});

test('the prompts carry the skill\'s lessons, and no camera position', () => {
  const c = { name: 'Frank Mey', look: 'realistic', who: 'A real man with a narrow face and a long prominent nose.', outfit: 'A pale-blue zip-up jacket open over a white tee.', style: '', must_keep: ['the pink buzzcut'], never: ['lapels'] };
  const plan = { who_replaced: 'the young woman in the white top', people: 2, others: 'keep', scene: 'a young woman dances on a wet street, seen from across the road.', pose: 'she stands in the middle, arms up', framing: 'full', light: 'grey daylight' };
  const frame = swap.framePrompt(c, plan, { refs: 2 });
  assert.match(frame, /^Edit the FIRST image, a real frame from a phone video: A young woman dances on a wet street\. Replace ONLY the young woman in the white top with the man shown in the SECOND and THIRD images/);
  assert.doesNotMatch(frame, /across the road/, 'the camera position is left out');
  assert.match(frame, /The camera is as far away as in the original, and his whole body is visible down to the sneakers\./);
  assert.match(frame, /Frank Mey is a real man with a narrow face and a long prominent nose\. Frank Mey wears a pale-blue zip-up jacket/);
  assert.match(frame, /He is lit exactly as the young woman in the white top was: grey daylight\./);
  assert.doesNotMatch(swap.framePrompt(c, { ...plan, framing: 'waist' }), /sneakers/);
  const pruna = swap.videoInstruction(c, plan, 'animate');
  assert.match(pruna, /^Replace the young woman in the white top in the video with Frank Mey, the man in the image, from the very first frame\./);
  assert.match(pruna, /From the very first frame he wears a pale-blue zip-up jacket open over a white tee, and nothing of the original person's clothes, watch or jewellery stays\./);
  assert.match(pruna, /Everyone else stays exactly as they are\./);
  assert.match(pruna, /Keep every movement, the timing, the facial expressions, the camera, the place, the weather, the light and the sound exactly as in the source video/);
  const seed = swap.seedancePrompt({ ...c, look: 'ps2', style: 'a painted PS2 game character' }, { ...plan, others: 'all' });
  assert.match(seed, /^Character swap of the reference video\. Recreate it exactly/);
  assert.match(seed, /The only change: every person in it is Frank Mey, the man in the reference images, from the very first frame\./);
  assert.match(seed, /He is drawn as a painted PS2 game character, as in his reference images; only he has this look/);
  assert.match(seed, /If two people are in frame, both are him\./);
  assert.equal(swap.withoutCamera('a man waits by the fridge, seen from inside the fridge, at night.'), 'a man waits by the fridge, at night.');
  // A part after a cut: its anchor picture takes whoever is there, in their pose; Claude's first frame does not hold.
  const later = swap.framePrompt(c, { ...plan, others: 'all', people: 1 }, { refs: 2, later: true });
  assert.match(later, /^Edit the FIRST image, a real frame from a phone video: Replace ONLY the person with the man shown in the SECOND and THIRD images/);
  assert.match(later, /He takes exactly the pose of the person he replaces in the first image\./);
  assert.doesNotMatch(later, /arms up|wet street/);
});

// Fred May's sheet of 11 Oct as it is: the long one that made a 2,879-character Seedance prompt.
const FRED = {
  name: 'Fred May', look: 'ps2',
  who: 'A young man of about 25, 178 cm tall, with European features and a normal build: a short pentagon-shaped face with a pointed chin and a jaw of straight lines, a long prominent nose with a strong straight bridge and the tip slightly down, soft blurred features (the eyes two soft dark smudges, soft smoky brows, a soft closed mouth), no stubble, warm light-beige skin, and a bright hot-pink buzzcut drawn as one tight polygon cap, deeper magenta at the back and sides.',
  outfit: 'A plain boxy pale-blue jacket as one rigid block with a standing collar of two triangles, open over a plain white crew-neck tee that glows slightly, plain baggy dark grey trousers with each leg one block, and chunky white sneakers, each one block, no laces.',
  style: 'An early-2000s PlayStation 2 game character painted as a flat airbrushed picture on canvas: straight-line low-poly shapes, soft airbrush gradients inside each shape, no drawn outlines, a softly blurred face, a faint blue colour fringe on dark edges and a fine film grain.',
  must_keep: ['the short pentagon face with the pointed chin, not much longer than it is wide', 'the long prominent nose with a strong bridge, only lightly blurred so it keeps its shape', 'eyes as two soft dark smudges: no whites, no irises, no lashes',
    'the hot-pink buzzcut as one polygon cap, deeper magenta at the back and sides, one colour family, never a different colour per facet', 'the pale-blue block jacket with the two-triangle collar, open over the glowing white tee',
    'mitten hands: the four fingers fused into ONE block (at most shallow grooves), the thumb a separate block', 'calm, ordinary, slightly blank; young and smooth-faced'],
  never: ['a cartoon, mascot, doll, anime or Pixar look', 'modern low-poly art with differently coloured facets', 'any thin dark drawn outline', 'a longer, narrower or older-looking face', 'separate fingers, gaps between fingers or fingernails',
    'sharp eyes, eyelashes, pores, stubble, wrinkles or blush', 'grey shadows on the skin', 'pockets, seams, buttons, zips, folds or creases on the clothes', 'jewellery, a chain, glasses or a watch', 'logos, prints or text on him or his clothes'],
  video: null,
};

test('the video models get the short form: under the limit, the whole outfit, his style, from the very first frame; the pictures keep the full sheet', () => {
  const plan = { who_replaced: 'the dancing man', people: 1, scene: 'a GTA V game character dances alone on a rooftop at night.', pose: 'He stands in the middle.', framing: 'full', light: 'night' };
  const outfit = FRED.outfit.replace(/\.$/, '').replace(/^A /, 'a ');
  for (const [what, prompt] of [['Seedance', swap.seedancePrompt(FRED, plan)], ['Pruna animate', swap.videoInstruction(FRED, plan, 'animate')], ['Pruna replace', swap.videoInstruction(FRED, plan, 'replace')]]) {
    assert.ok(prompt.length <= swap.PROMPT_MAX, `${what}: ${prompt.length} characters, at most ${swap.PROMPT_MAX}`);
    assert.ok(prompt.includes(`From the very first frame he wears ${outfit}, and nothing of the original person's clothes, watch or jewellery stays.`), `${what}: the whole outfit, from the very first frame`);
    assert.match(prompt, /PlayStation 2 game character painted as a flat airbrushed picture/, `${what}: his style`);
    assert.match(prompt, /hot-pink buzzcut/, `${what}: his hair`);
    assert.match(prompt, /Keep: the short pentagon face with the pointed chin/, `${what}: what to keep, first of his list`);
    assert.doesNotMatch(prompt, /178 cm|mitten hands|logos, prints/, `${what}: not the whole sheet`);
  }
  assert.ok(swap.framePrompt(FRED, plan, { refs: 2 }).includes('the four fingers fused into ONE block'), 'the anchor picture keeps the full sheet');
  // Every person becomes him unless Claude says only one does.
  assert.match(swap.seedancePrompt(FRED, plan), /every person in it is Fred May/);
  assert.match(swap.videoInstruction(FRED, plan, 'replace'), /^Replace every person in the video with Fred May/);
  assert.match(swap.seedancePrompt(FRED, { ...plan, others: 'keep', people: 2 }), /The only change: the dancing man is Fred May.*Every other person stays exactly as in the reference video\./);
});

test('a video with a real person: instructions, then "Make it", the anchor and its yes, then the video with the original sound', async () => {
  const s = await prepared(SRC, { prefer: 'animate' });
  assert.equal(s.status, 'ready', s.error);
  assert.equal(s.route, 'animate');
  assert.equal(s.media, 'video');
  assert.equal(JSON.parse(s.meta).duration_kept, 6);
  assert.equal(s.estimate_usd, 0.32, 'anchor $0.14 + 6 s × $0.03');
  const view = await page(`/characters/swaps/${s.id}`);
  assert.match(view, />Pruna animate<\/span>/);
  assert.match(view, /first one picture of this scene with him in it, which you check/, 'why the route, under its "i"');
  assert.match(view, /Make it · \$0\.32/);
  assert.match(view, /<dt>the anchor picture, Nano Banana Pro<\/dt><dd>\$0\.14<\/dd>/);
  assert.match(view, /A cap of its own for the characters is not decided yet/);
  // Alina, with the shared password, cannot approve; Dumitru with his own can.
  assert.equal((await post(`/characters/swaps/${s.id}/make`, { confirm: '1' }, 2)).status, 403);
  assert.match(msg(await post(`/characters/swaps/${s.id}/make`, {})), /Tick the box/);
  sim.calls.length = 0;
  assert.match(msg(await post(`/characters/swaps/${s.id}/make`, { confirm: '1' })), /Making it/);
  const waiting = await until(s.id, ['anchor', 'error']);
  assert.equal(waiting.status, 'anchor', waiting.error);
  assert.equal(sim.calls.length, 1, 'only the anchor picture before the second yes');
  const [nano] = sim.calls;
  assert.equal(nano.model, 'google/nano-banana-pro');
  assert.equal(nano.input.image_input.length, 3, 'the frame and his two approved pictures');
  assert.deepEqual(JSON.parse(waiting.anchor).refs, ['face.jpg', 'waist.jpg'], 'only approved pictures: not full.jpg, not the one outside his folder');
  assert.equal(swap.monthOf().made, 0.32, 'the anchor paid, its video held');
  const anchorView = await page(`/characters/swaps/${s.id}`);
  assert.match(anchorView, /Looks good, make the video · \$0\.18/);
  assert.match(anchorView, /Redo the anchor picture · \$0\.14/);
  assert.match(msg(await post(`/characters/swaps/${s.id}/anchor`, { confirm: '1' })), /Making the video/);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  const pruna = sim.calls[1];
  assert.equal(pruna.model, 'pruna/p-video-animate');
  assert.match(pruna.input.video, /^data:video\/mp4;base64,/, 'a small video goes inline');
  assert.equal(pruna.input.resolution, '720p');
  assert.match(pruna.input.image, /^data:image\/jpeg;base64,/);
  assert.match(pruna.input.instruction_prompt, /from the very first frame/);
  // The result: 1080×1920, 6 s, the original's 440 Hz sound and not the model's 1000 Hz one.
  const result = path.join(UPLOADS, done.result);
  const m = await production.probe(result);
  assert.deepEqual([m.width, m.height, Math.round(m.duration), m.audio], [1080, 1920, 6, true]);
  const f = freq(result);
  const model = freq(path.join(UPLOADS, done.raw));
  assert.ok(model.high > model.low + 10, `the model's own sound is the 1000 Hz one (low ${model.low} dB, high ${model.high} dB)`);
  assert.ok(f.low > f.high + 20, `the original sound is back (low ${f.low} dB, high ${f.high} dB)`);
  const checks = JSON.parse(done.qa);
  assert.equal(checks.align.lag, 0, 'the picture lines up with the original');
  assert.ok(fs.existsSync(path.join(UPLOADS, done.compare)) && fs.existsSync(path.join(UPLOADS, done.start_strip)));
  const manifest = JSON.parse(done.manifest);
  assert.equal(manifest.is_ai, true);
  assert.equal(manifest.human_review, 'pending');
  assert.equal(manifest.ai_label, true);
  assert.equal(manifest.paid_usd, 0.32);
  assert.match(manifest.audio, /the original sound from t=0/);
  assert.ok(fs.existsSync(path.join(UPLOADS, `swap-${s.id}-manifest.json`)));
  const doneView = await page(`/characters/swaps/${s.id}`);
  assert.match(doneView, /<button class="primary">Use it<\/button>/);
  assert.match(doneView, /data-compare/, 'the original and the result play together');
  assert.match(doneView, /AI: yes · human review: pending/);
  // A piece from it: an upload, marked AI with its character, the AI label ticked by default.
  const pid = await swap.makePiece(s.id, 1);
  const p = production.get(pid);
  assert.deepEqual([p.kind, p.upload_source, p.character_id, p.is_ai, p.ai_label_default], ['upload', 'character', 'frank-mey', 1, 1]);
  assert.equal(aiOf(p), true);
  await assert.rejects(swap.makePiece(s.id, 1), /already/);
  assert.match(await page('/characters/frank-mey'), new RegExp(`#${pid} `), 'the sheet lists the piece');
});

test('the result late by 0.3 s: the original sound moves with the picture', async () => {
  const s = await prepared(SRC, { prefer: 'replace' });
  assert.equal(s.route, 'replace');
  sim.late = 0.3;
  try {
    await swap.make(s.id, 1);
  } finally { sim.late = 0; }
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  const { align } = JSON.parse(done.qa);
  assert.equal(align.lag, 0.3);
  assert.equal(align.applied, 0.3);
  assert.match(JSON.parse(done.manifest).audio, /moved 0\.3 s to the picture/);
  const replace = sim.calls.at(-1);
  assert.equal(replace.model, 'pruna/p-video-replace');
  assert.equal(replace.input.images.length, 2, 'his approved pictures, without the sheet');
});

test('a video over the inline limit goes to Pruna as a temporary link, deleted after the call', async () => {
  assert.ok(fs.statSync(BIG).size > swap.INLINE_MAX_BYTES, 'the test file is big enough');
  const s = await prepared(BIG, { prefer: 'replace' });
  // The 720p copy may come out smaller; the link is used whenever the copy is still above the limit.
  const input = path.join(UPLOADS, s.input);
  if (fs.statSync(input).size <= swap.INLINE_MAX_BYTES) fs.writeFileSync(input, Buffer.concat([fs.readFileSync(input), Buffer.alloc(swap.INLINE_MAX_BYTES)]));
  sim.hosted.length = 0;
  await swap.make(s.id, 1);
  const done = await until(s.id, ['done', 'error']);
  const call = sim.calls.at(-1);
  assert.match(call.input.video, /^https:\/\/swap\.test\/swap-tmp\/[0-9a-f]{32}\.mp4$/);
  assert.equal(sim.hosted.length, 1);
  assert.equal(fs.existsSync(sim.hosted[0]), false, 'gone after the call');
  assert.equal(done.status, 'done', done.error);
  assert.equal((await fetch(`${base}/swap-tmp/../../engine.db`)).status, 404);
  assert.equal((await fetch(`${base}/swap-tmp/${'a'.repeat(32)}.mp4`)).status, 404);
});

test('a small video whose request with the anchor picture is over the limit goes as a temporary link (swaps 2 and 3, 15 Oct)', async () => {
  const s = await prepared(SRC, { prefer: 'animate' });
  assert.equal(s.route, 'animate');
  // The video alone fits inline; with the anchor picture and the prompt the request does not (Pruna: "Request size limit exceeded").
  const input = path.join(UPLOADS, s.input);
  const want = Math.floor((swap.INLINE_MAX_BYTES - 2000 - 'data:video/mp4;base64,'.length) / 4) * 3;
  assert.ok(fs.statSync(input).size < want, 'the test file is small enough to pad');
  fs.writeFileSync(input, Buffer.concat([fs.readFileSync(input), Buffer.alloc(want - fs.statSync(input).size)]));
  assert.equal(swap.needsUrl(swap.get(s.id)), false, 'the video alone fits inline');
  await swap.make(s.id, 1);
  assert.equal((await until(s.id, ['anchor', 'error'])).status, 'anchor');
  sim.hosted.length = 0;
  swap.approveAnchor(s.id, 1);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  const call = sim.calls.at(-1);
  assert.equal(call.model, 'pruna/p-video-animate');
  assert.match(call.input.video, /^https:\/\/swap\.test\/swap-tmp\/[0-9a-f]{32}\.mp4$/);
  assert.match(call.input.image, /^data:image\/jpeg;base64,/, 'the anchor picture still goes inline');
  assert.ok(Buffer.byteLength(JSON.stringify(call.input)) <= swap.INLINE_MAX_BYTES, 'the request is under the limit');
  assert.equal(sim.hosted.length, 1);
});

test('a video with a real person goes to Kling as the base video: one call, no anchor picture, the original sound back', async () => {
  const s = await prepared(SRC);
  assert.equal(s.route, 'kling');
  assert.equal(s.estimate_usd, 1.01, '6 s × $0.168, nothing before it');
  const view = await page(`/characters/swaps/${s.id}`);
  assert.match(view, />Kling 3 Omni<\/span>/);
  assert.match(view, /edits the video itself, so the camera, the moves and the place stay/, 'why the route, under its "i"');
  assert.match(view, /Make it · \$1\.01/);
  assert.doesNotMatch(view, /First a frame with/, 'no first frame to check');
  assert.match(view, /<option value="" selected>Kling 3 Omni/);
  sim.calls.length = 0;
  assert.match(msg(await post(`/characters/swaps/${s.id}/make`, { confirm: '1' })), /Making it/);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  assert.equal(sim.calls.length, 1, 'one call: no anchor picture');
  const [call] = sim.calls;
  assert.equal(call.model, 'kwaivgi/kling-v3-omni-video');
  assert.match(call.input.reference_video, /^data:video\/mp4;base64,/);
  assert.deepEqual([call.input.video_reference_type, call.input.mode, call.input.keep_original_sound, call.input.generate_audio], ['base', 'pro', false, false]);
  assert.equal(call.input.reference_images.length, 2, 'his approved pictures: face and waist');
  assert.ok(sentImages(call.input).every(x => x.startsWith('data:image/jpeg;base64,')));
  // The test clip is 360x640 at 30 fps: Kling gets it at 720 px on the short side at least.
  fs.writeFileSync(path.join(MEDIA, 'kling-sent.mp4'), Buffer.from(call.input.reference_video.split(',')[1], 'base64'));
  const sent = await production.probe(path.join(MEDIA, 'kling-sent.mp4'));
  assert.deepEqual([sent.width, sent.height], [720, 1280], 'a source under 720 px is brought up to it');
  const [num, den] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'csv=p=0', path.join(MEDIA, 'kling-sent.mp4')]).toString().trim().split('/').map(Number);
  assert.ok(num / den >= 24, `at least 24 fps (${num / den})`);
  assert.match(call.input.prompt, /^Edit <<<video_1>>>: replace .+ in it with Frank Mey, the man shown in <<<image_1>>>, <<<image_2>>>, from the very first frame\./);
  assert.match(call.input.prompt, /exactly as in <<<video_1>>>; he is lit and affected by the weather like the original person\. Only the person changes\.$/);
  assert.ok(call.input.prompt.length <= 1500 && !Object.keys(call.input).some(x => /safety/i.test(x)));
  assert.deepEqual(JSON.parse(done.anchor || 'null'), null);
  const result = path.join(UPLOADS, done.result);
  const m = await production.probe(result);
  assert.deepEqual([m.width, m.height, Math.round(m.duration), m.audio], [1080, 1920, 6, true]);
  const f = freq(result);
  assert.ok(f.low > f.high + 20, `the original sound is back (low ${f.low} dB, high ${f.high} dB)`);
  const manifest = JSON.parse(done.manifest);
  assert.deepEqual([manifest.route, manifest.provider, manifest.resolution, manifest.models, manifest.paid_usd], ['kling', 'replicate', '1080p', ['kwaivgi/kling-v3-omni-video'], 1.01]);
});

test('Kling with a cut and a part under 3 s: each part is its own call, the short one held to 3 s and cut off again', async () => {
  const s = await prepared(CUT2);
  assert.equal(s.route, 'kling');
  assert.deepEqual(JSON.parse(s.cuts).length, 1);
  const est = swap.estimateOf(s);
  assert.deepEqual(est.pieces.map(p => p.billed), [4, 3]);
  assert.equal(est.usd, 1.18, '7 s × $0.168');
  sim.calls.length = 0;
  sim.seconds.length = 0;
  await swap.make(s.id, 1);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  assert.deepEqual(sim.calls.map(c => c.model), ['kwaivgi/kling-v3-omni-video', 'kwaivgi/kling-v3-omni-video'], 'a call a part, no anchor');
  assert.ok(sim.seconds[0] >= 3.9 && sim.seconds[0] <= 4.2, `part 1 is its own 4 s (${sim.seconds[0]})`);
  assert.ok(sim.seconds[1] >= 3 && sim.seconds[1] <= 3.4, `part 2 is 2 s held to 3 s (${sim.seconds[1]})`);
  assert.ok(sim.calls.every(c => /^Edit <<<video_1>>>/.test(c.input.prompt)), 'the whole instruction for every part');
  const m = await production.probe(path.join(UPLOADS, done.result));
  assert.deepEqual([Math.round(m.duration), m.audio], [6, true], 'the held seconds are cut off when the parts are joined');
  assert.equal(done.paid_usd, 1.17, 'each call is kept to the cent: $0.67 + $0.50');
});

test('no real person (a game): Seedance refuses a real one; the message says so and offers Kling, and nothing is counted', async () => {
  const s = await prepared(SRC, { realPerson: false });
  assert.equal(s.route, 'seedance');
  assert.equal(s.estimate_usd, 1.09, '6 s × $0.182');
  const before = swap.monthOf();
  sim.fail = 'refuse';
  try { await swap.make(s.id, 1); } finally { sim.fail = null; }
  const refused = await until(s.id, ['refused', 'error']);
  assert.equal(refused.status, 'refused');
  assert.match(refused.error, /^Seedance refused this video: it sees a real person in it/);
  assert.match(refused.error, /Tick "A real person is in it" and Vetto makes it with Kling instead, about \$1\.01\./);
  assert.equal(refused.suggest, 'kling');
  assert.deepEqual(swap.monthOf(), before, 'a refusal at the input is not counted');
  const call = sim.calls.at(-1);
  assert.equal(call.model, 'bytedance/seedance-2.0-mini');
  assert.equal(call.input.use_virtual_avatar, true);
  assert.equal(call.input.generate_audio, false);
  assert.match(call.input.reference_video, /^https:\/\/swap\.test\/swap-tmp\//);
  assert.equal(call.input.reference_images.length, 2, 'his approved pictures');
  assert.match(await page(`/characters/swaps/${s.id}`), /Use Kling instead/);
  assert.match(msg(await post(`/characters/swaps/${s.id}/route`, { real_person: '1' })), /Route: Kling 3 Omni/);
  assert.equal(swap.get(s.id).route, 'kling');
});

test('Seedance in two parts: a part with no answer may have been charged; the next try pays only for that part', async () => {
  const s = await prepared(LONG, { realPerson: false });
  assert.equal(JSON.parse(s.meta).duration_kept, 12);
  assert.equal(swap.pieces(12, JSON.parse(s.cuts)).pieces.length, 2);
  const n0 = sim.calls.length;
  let k = 0;
  sim.fail = () => (++k === 2 ? 'timeout' : null);
  try { await swap.make(s.id, 1); } finally { sim.fail = null; }
  const stopped = await until(s.id, ['error', 'done']);
  assert.equal(stopped.status, 'error');
  assert.match(stopped.error, /no answer/);
  assert.equal(Object.keys(JSON.parse(stopped.parts)).length, 1, 'part 1 is kept');
  const calls = JSON.parse(stopped.calls);
  assert.deepEqual(calls.map(c => c.outcome), ['done', 'unknown']);
  assert.ok(swap.monthOf().charged >= calls[1].usd, 'the part with no answer counts as may have been charged');
  assert.equal(swap.estimateOf(stopped).lines.length, 1);
  assert.match(swap.estimateOf(stopped).lines[0].what, /^1 part of 2/);
  await swap.make(s.id, 1);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  assert.equal(sim.calls.length - n0, 3, 'two parts, and only the second again');
  const m = await production.probe(path.join(UPLOADS, done.result));
  assert.equal(Math.round(m.duration), 12);
});

test('a game clip with a cut: one Seedance call a part, each reference as long as its call bills, joined with the original sound from t=0', async () => {
  const s = await prepared(CUT, { realPerson: false });
  assert.equal(s.status, 'ready', s.error);
  assert.equal(s.route, 'seedance');
  const cuts = JSON.parse(s.cuts);
  assert.equal(cuts.length, 1, `one cut found at prepare: ${s.cuts}`);
  assert.ok(cuts[0] > 2.96 && cuts[0] < 3, `just before the first orange frame: ${cuts[0]}`);
  const est = swap.estimateOf(s);
  assert.deepEqual(est.pieces.map(p => p.billed), [4, 4], 'two parts of about 3 s, 4 s billed each');
  assert.equal(est.usd, 1.46);
  assert.equal(s.estimate_usd, 1.46);
  assert.equal(typeof est.prompt_chars, 'number');
  assert.ok(est.prompt_chars <= swap.PROMPT_MAX && !est.prompt_warning, `${est.prompt_chars} characters`);
  assert.equal(est.prompt_for, 'Seedance');
  const view = await page(`/characters/swaps/${s.id}`);
  assert.match(view, /2 parts of 2 \(0-3 s, 3-6 s\), 4 \+ 4 s × \$0\.182/);
  assert.match(view, /The video cuts at 3 s: each part is its own call/);
  assert.match(view, new RegExp(`data-prompt-chars="${est.prompt_chars}">Instructions for the model \\(Seedance\\): ${est.prompt_chars.toLocaleString('en-US')} characters\\.`));
  const n0 = sim.calls.length;
  sim.seconds.length = 0;
  await swap.make(s.id, 1);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  const calls = sim.calls.slice(n0);
  assert.equal(calls.length, 2, 'one call a part');
  assert.ok(calls.every(c => c.model === 'bytedance/seedance-2.0-mini' && c.input.duration === 4 && /from the very first frame/.test(c.input.prompt)));
  assert.ok(sim.seconds.every(x => Math.abs(x - 4) < 0.1), `each reference held on its last frame to the 4 s it bills: ${sim.seconds}`);
  assert.deepEqual(JSON.parse(done.calls).map(c => c.step), ['part 1', 'part 2']);
  const kept = JSON.parse(done.parts);
  assert.deepEqual(Object.keys(kept), ['1', '2']);
  assert.equal(kept[2].start, cuts[0]);
  const result = path.join(UPLOADS, done.result);
  const m = await production.probe(result);
  assert.deepEqual([m.width, m.height, Math.round(m.duration), m.audio], [1080, 1920, 6, true], 'the parts joined back to 6 s');
  const f = freq(result);
  assert.ok(f.low > f.high + 20, `the original sound from t=0 (low ${f.low} dB, high ${f.high} dB)`);
  const manifest = JSON.parse(done.manifest);
  assert.deepEqual(manifest.cuts, cuts);
  assert.deepEqual(manifest.parts.map(p => p.billed_s), [4, 4]);
  assert.match(swap.backgroundOffer(done).reason, /^Not offered for this video: it cuts at 3 s\./);
});

test('a real-person clip with a cut: an anchor picture for each part, one redone alone, then a Pruna call a part, joined with the original sound', async () => {
  const s = await prepared(CUT, { prefer: 'animate' });
  assert.equal(s.route, 'animate');
  const est = swap.estimateOf(s);
  assert.deepEqual(est.lines.map(l => [l.step, l.usd]), [['anchor', 0.28], ['video', 0.21]], 'two anchors; 3 + 4 s at $0.03');
  assert.equal(est.prompt_for, 'Pruna');
  assert.match(await page(`/characters/swaps/${s.id}`), /Make it · \$0\.49/);
  const n0 = sim.calls.length;
  assert.match(msg(await post(`/characters/swaps/${s.id}/make`, { confirm: '1' })), /Making it/);
  const waiting = await until(s.id, ['anchor', 'error']);
  assert.equal(waiting.status, 'anchor', waiting.error);
  assert.deepEqual(sim.calls.slice(n0).map(c => c.model), ['google/nano-banana-pro', 'google/nano-banana-pro'], 'an anchor for each part, no video before the yes');
  assert.match(sim.calls.at(-1).input.prompt, /He takes exactly the pose of the person he replaces in the first image\./, 'the part after the cut: whoever is there');
  const anchors = swap.anchorsOf(waiting);
  assert.equal(anchors.length, 2);
  const cut = JSON.parse(s.cuts)[0];
  assert.ok(anchors[1].at >= cut, `the second anchor is from after the cut (${anchors[1].at} s, the cut ${cut} s)`);
  assert.equal(swap.monthOf().made >= 0.49, true, 'the anchors paid, the video held');
  assert.equal(waiting.estimate_usd, 0.21, 'what waits for the yes: the video');
  const view = await page(`/characters/swaps/${s.id}`);
  assert.match(view, /in the first frame of each part, after each cut/);
  assert.match(view, /Part 2, 3-6 s/);
  assert.match(view, /Redo the anchor picture of part 2 · \$0\.14/);
  for (const k of [0, 1]) assert.equal((await fetch(`${base}/characters/swaps/${s.id}/file/anchor?piece=${k}`, { headers: { cookie: cookies[1] } })).status, 200);
  // Redo only the second: one picture, the first one kept.
  const redo = await post(`/characters/swaps/${s.id}/anchor/redo`, { confirm: '1', piece: '1' });
  assert.match(msg(redo), /new anchor picture/);
  // "Not him?" is a no to that picture (lib/taste.js): the page asks "Why? (optional)" after it.
  const no = taste.get(new URL(redo.headers.get('location'), base).searchParams.get('why'));
  assert.deepEqual([no.kind, no.ref_id, no.verdict], ['character_frame', s.id, 'no']);
  assert.match(no.what, /\(part 2\)/);
  const again = await until(s.id, ['anchor', 'error']);
  assert.equal(again.status, 'anchor', again.error);
  assert.equal(sim.calls.length - n0, 3, 'one new picture');
  const after = swap.anchorsOf(again);
  assert.equal(after[0].file, anchors[0].file, 'the first part keeps its anchor');
  assert.notEqual(after[1].file, anchors[1].file);
  assert.throws(() => swap.redoAnchor(s.id, 1, { piece: 5 }), /There is no such part/);
  assert.match(msg(await post(`/characters/swaps/${s.id}/anchor`, { confirm: '1' })), /Making the video/);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  const video = sim.calls.slice(n0 + 3);
  assert.deepEqual(video.map(c => c.model), ['pruna/p-video-animate', 'pruna/p-video-animate'], 'a Pruna call a part');
  assert.ok(video.every(c => /^Replace every person in the video with Frank Mey/.test(c.input.instruction_prompt) && /^data:video\/mp4;base64,/.test(c.input.video)));
  assert.deepEqual(JSON.parse(done.calls).map(c => c.step), ['anchor 1', 'anchor 2', 'anchor 2', 'part 1', 'part 2']);
  const result = path.join(UPLOADS, done.result);
  const m = await production.probe(result);
  assert.equal(Math.round(m.duration), 6);
  const f = freq(result);
  assert.ok(f.low > f.high + 20, `the original sound (low ${f.low} dB, high ${f.high} dB)`);
  assert.ok(JSON.parse(done.manifest).prompts.anchor_after_cut, 'the manifest keeps the prompt of the anchor after a cut');
});

test('Claude\'s reading: every person becomes him unless it says only one does', () => {
  assert.equal(cleanSwap({}).others, 'all');
  assert.equal(cleanSwap({ others: 'all' }).others, 'all');
  assert.equal(cleanSwap({ others: 'keep' }).others, 'keep');
});

test('a photo: Nano Banana Pro with the photo and his approved pictures; no request carries a safety setting', async () => {
  const s = await prepared(PHOTO);
  assert.equal(s.route, 'photo');
  assert.equal(s.estimate_usd, 0.14);
  await swap.make(s.id, 1);
  const done = await until(s.id, ['done', 'error']);
  assert.equal(done.status, 'done', done.error);
  const call = sim.calls.at(-1);
  assert.equal(call.model, 'google/nano-banana-pro');
  assert.equal(call.input.image_input.length, 3);
  assert.equal(call.input.aspect_ratio, '9:16');
  assert.match(call.input.prompt, /a real photo/);
  assert.ok(fs.existsSync(path.join(UPLOADS, done.compare)));
  for (const c of sim.calls) {
    assert.ok(!Object.keys(c.input).some(x => /safety/i.test(x)), `${c.model}: no safety setting`);
    assert.ok(sentImages(c.input).every(x => x.startsWith('data:image/jpeg;base64,')));
  }
});

test('the guards: no Cloudflare key, the cap, a character with nothing approved, Seedance without a public address', async () => {
  const s = await prepared(SRC, { prefer: 'animate' });
  const keep = { ...process.env };
  try {
    process.env.CLOUDFLARE_API_TOKEN = '';
    assert.throws(() => swap.make(s.id, 1), /Not set up on this machine yet: the Cloudflare keys/);
    assert.match(await page(`/characters/swaps/${s.id}`), /Not set up on this machine yet/);
    process.env.CLOUDFLARE_API_TOKEN = 'test-token';
    process.env.ENGINE_PRODUCE_MONTHLY_USD = '30';
  } finally { Object.assign(process.env, keep); }
  // The cap: what is spent this month plus this one may not pass it.
  const spent = production.monthSpent();
  run(`INSERT INTO character_swaps (brand_id, character_id, source_kind, status, calls, approved_at) VALUES (1, 'frank-mey', 'upload', 'done', ?, CURRENT_TIMESTAMP)`,
    JSON.stringify([{ step: 'video', model: 'x', usd: production.MONTHLY_CAP_USD - spent - 0.1, outcome: 'done' }]));
  assert.throws(() => swap.make(s.id, 1), /This month's cap is \$30/);
  run(`DELETE FROM character_swaps WHERE source_kind = 'upload' AND file IS NULL`);
  // The brand's own cap (lib/spend.js) stops it too, under the machine's cap.
  const spend = await import('../lib/spend.js');
  spend.setLimits(1, { cap: 0.01 });
  try {
    assert.throws(() => swap.make(s.id, 1), e => e instanceof spend.SpendCapError && /Stage → Spend/.test(e.message));
    assert.equal(swap.get(s.id).status, 'ready', 'nothing started');
  } finally { spend.setLimits(1, { cap: null }); }
  assert.throws(() => swap.create({ characterId: 'nobody', source: { kind: 'upload' }, file: uploaded(SRC) }), /Nobody Yet has no approved picture yet/);
  assert.equal(swap.readiness({ route: 'seedance', input: s.input }).ok, true);
  // Kling needs the Replicate key and not Cloudflare's.
  try {
    process.env.REPLICATE_API_KEY = '';
    assert.match(swap.readiness({ route: 'kling' }).reason, /^Not set up on this machine yet: the Replicate key \(REPLICATE_API_KEY in engine\/\.env\)\.$/);
    process.env.REPLICATE_API_KEY = 'test-replicate-key';
    process.env.CLOUDFLARE_API_TOKEN = '';
    assert.equal(swap.readiness({ route: 'kling' }).ok, true);
  } finally { process.env.CLOUDFLARE_API_TOKEN = 'test-token'; process.env.REPLICATE_API_KEY = 'test-replicate-key'; }
  assert.match(swap.refusalMessage({ route: 'photo', media: 'photo' }, { refused: true }), /^Nano Banana refused this picture: its safety filter stopped it\. Vetto does not work around a filter\./);
});

test('the panel: on a Radar save it warns about another creator\'s video and offers the remake; on a piece it is folded', async () => {
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, platform, author_name, title, signal, status) VALUES (1, 'https://www.tiktok.com/@dancer/video/1', 'tiktok', 'dancer', 'the dance', 'save', 'analyzed')`).lastInsertRowid);
  const put = await page(`/characters/put?source=radar:${item}`);
  assert.match(put, /@dancer: the dance/);
  assert.match(put, /Someone else’s video/);
  assert.match(put, /The rule for using it is still open \(decision #2\)/);
  assert.match(put, /name="real_person" value="1" checked/);
  assert.match(put, /Frank Mey/);
  assert.doesNotMatch(put, /value="nobody"/, 'a character with nothing approved is not offered');
  const r = await post('/characters/put', { source: `radar:${item}`, character: 'frank-mey', prompt: 'same dance', real_person: '1' });
  const id = Number(/\/characters\/swaps\/(\d+)/.exec(r.headers.get('location'))[1]);
  const s = await until(id, ['ready', 'error']);
  assert.equal(s.status, 'ready', s.error);
  assert.equal(s.other_creator, 1);
  assert.match(await page(`/characters/swaps/${id}`), /Someone else’s video/);
  const pid = Number(run(`INSERT INTO productions (brand_id, kind, title, upload, upload_kind, status) VALUES (1, 'upload', 'own clip', ?, 'video', 'done')`, path.basename(uploaded(SRC))).lastInsertRowid);
  assert.match(await page(`/productions/${pid}`), /<details class="card swap-panel" id="put-character"><summary><h2>Put a character in<\/h2>/);
  assert.equal(one('SELECT COUNT(*) AS n FROM character_swaps WHERE source_kind = ?', 'radar').n, 1);
});

test('the Replicate provider: a prediction is made, polled and downloaded; refusals, bad requests and credit are told apart', async () => {
  const real = globalThis.fetch;
  const log = [];
  let script;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!/^https:\/\/(api\.replicate\.com|replicate\.test)\//.test(u)) return real(url, init);
    log.push({ url: u, method: init.method || 'GET', headers: init.headers, body: init.body });
    return script(u);
  };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const urls = { get: 'https://api.replicate.com/v1/predictions/p1' };
  const args = { model: 'kwaivgi/kling-v3-omni-video', input: { prompt: 'x' }, kind: 'video', timeoutMs: 5000 };
  const fails = async (want) => { try { await swap.replicate.generate(args); } catch (e) { return e; } assert.fail(`expected ${want}`); };
  try {
    let polls = 0;
    script = u => {
      if (u.endsWith('/predictions')) return reply(201, { id: 'p1', status: 'starting', urls });
      if (u.endsWith('/predictions/p1')) return reply(200, ++polls < 3 ? { id: 'p1', status: 'processing', urls } : { id: 'p1', status: 'succeeded', urls, output: 'https://replicate.test/out.mp4' });
      return new Response(Buffer.from('the video'), { headers: { 'content-type': 'video/mp4' } });
    };
    const out = await swap.replicate.generate(args);
    assert.equal(out.bytes.toString(), 'the video');
    assert.equal(out.mediaType, 'video/mp4');
    assert.equal(polls, 3, 'polled until it ended');
    assert.deepEqual([log[0].method, log[0].url], ['POST', 'https://api.replicate.com/v1/models/kwaivgi/kling-v3-omni-video/predictions']);
    assert.equal(log[0].headers.authorization, 'Bearer test-replicate-key');
    assert.equal(log[0].headers['user-agent'], 'vetto-engine/1.0', 'Replicate answers 403 without a User-Agent');
    assert.deepEqual(JSON.parse(log[0].body), { input: { prompt: 'x' } });
    // A request refused at validation: not billed.
    script = () => reply(422, { detail: 'reference_video: the duration must be 3-10 s' });
    let e = await fails('a validation error');
    assert.deepEqual([e.rejected, e.refused, e.status], [true, false, 422]);
    assert.match(e.message, /^kwaivgi\/kling-v3-omni-video returned HTTP 422: reference_video: the duration must be 3-10 s$/);
    // No credit.
    script = () => reply(402, { detail: 'Insufficient credit' });
    e = await fails('no credit');
    assert.equal(e.rejected, true);
    assert.match(e.message, /^Replicate: not enough credit\./);
    // A prediction its filter stopped: a refusal, not counted. One that failed another way: no answer, may be billed.
    script = u => (u.endsWith('/predictions') ? reply(201, { id: 'p1', status: 'starting', urls }) : reply(200, { id: 'p1', status: 'failed', urls, error: 'The input was flagged as sensitive content' }));
    e = await fails('a refusal');
    assert.deepEqual([e.refused, e.rejected], [true, false]);
    script = u => (u.endsWith('/predictions') ? reply(201, { id: 'p1', status: 'starting', urls }) : reply(200, { id: 'p1', status: 'failed', urls, error: 'out of memory' }));
    e = await fails('a failure');
    assert.deepEqual([e.refused, e.rejected], [false, false]);
    assert.match(e.message, /did not finish: out of memory/);
    // No key: nothing is sent.
    const keep = process.env.REPLICATE_API_KEY;
    process.env.REPLICATE_API_KEY = '';
    const before = log.length;
    try { e = await fails('no key'); } finally { process.env.REPLICATE_API_KEY = keep; }
    assert.equal(e.rejected, true);
    assert.equal(log.length, before);
  } finally { globalThis.fetch = real; }
});
