// "Put our character in" (lib/character-swap.js, routes/characters.js): the route a source gets, the estimate before the
// click, the guards (no key, the cap, Dumitru's own password), a provider's refusal, the original sound put back (with a
// file made here), the anchor picture's two yeses, Seedance's parts kept after a failure, the photo, and that only
// approved pictures reach a model and no request carries a safety setting.
// The provider is simulated (setProvider): it records every request and answers with media made here by ffmpeg, so
// nothing leaves the machine and nothing is paid. Claude runs in demo mode. The sheets are test/fixtures/characters:
// Frank Mey has face.jpg and waist.jpg approved, full.jpg not, and a picture outside his folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-swap-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_CHARACTERS_DIR: path.join(import.meta.dirname, 'fixtures', 'characters'),
  CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', PUBLIC_BASE_URL: 'https://swap.test', ENGINE_PRODUCE_MONTHLY_USD: '30' });

const swap = await import('../lib/character-swap.js');
const production = await import('../lib/production.js');
const { aiOf } = await import('../lib/ads.js');
const { UPLOAD_DIR } = await import('../lib/config.js');
const { run, one } = await import('../lib/db.js');
const { createApp } = await import('../server.js');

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
// Over 6.5 MB, so Pruna gets it as a temporary link: noise compresses badly.
const BIG = made('big.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=720x1280:r=30:d=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-vf', 'noise=alls=100:allf=t',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '20M', '-maxrate', '20M', '-bufsize', '20M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
const PHOTO = made('photo.jpg', ['-f', 'lavfi', '-i', 'testsrc2=s=720x1280:d=1', '-frames:v', '1']);
const CHAR_JPG = fs.readFileSync(made('result.jpg', ['-f', 'lavfi', '-i', 'color=c=0xF0A0C0:s=1440x2560', '-frames:v', '1']));

// The simulated provider: Nano gives a pink picture; Pruna and Seedance give the video they got back, tinted, with a 1000 Hz
// tone instead of the original sound (so the mux is checked), moved later by `sim.late` seconds when asked.
const sim = { calls: [], fail: null, late: 0, hosted: [] };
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
const uploaded = (file, ext = path.extname(file)) => { const to = path.join(UPLOAD_DIR, `swap-upload-${Math.random().toString(16).slice(2)}${ext}`); fs.copyFileSync(file, to); return to; };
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
  assert.equal(swap.routeFor({ media: 'video', realPerson: true }), 'animate');
  assert.equal(swap.routeFor({ media: 'video', realPerson: true, prefer: 'replace' }), 'replace');
  assert.equal(swap.routeFor({ media: 'video', realPerson: false }), 'seedance');
  assert.equal(swap.estimate('photo').usd, 0.14);
  const animate = swap.estimate('animate', { duration: 15 });
  assert.deepEqual(animate.lines.map(l => [l.step, l.usd]), [['anchor', 0.14], ['video', 0.45]]);
  assert.equal(animate.usd, 0.59, '15 s with a real person: about $0.60');
  assert.equal(swap.estimate('animate', { duration: 15, kept: { anchor: true } }).usd, 0.45, 'an anchor already paid is not paid again');
  assert.equal(swap.estimate('replace', { duration: 12.4 }).usd, 0.39);
  assert.equal(swap.estimate('animate', { duration: 40 }).lines[1].usd, 0.45, 'at most 15 s');
  assert.deepEqual(swap.segments(15), [{ start: 0, end: 7.5, billed: 8 }, { start: 7.5, end: 15, billed: 8 }]);
  assert.equal(swap.estimate('seedance', { duration: 15 }).usd, 2.91, '15 s of gameplay: 16 billed seconds × $0.182');
  assert.deepEqual(swap.segments(15, [3, 7, 14]).map(p => p.end), [7, 15], 'cut at the scene change nearest the middle');
  assert.equal(swap.estimate('seedance', { duration: 15, cuts: [7] }).usd, 2.73, '7 + 8 billed seconds');
  assert.equal(swap.estimate('seedance', { duration: 15, kept: { parts: { 1: 'f' } } }).usd, 1.46, 'a part already paid is kept');
  assert.deepEqual(swap.segments(9).map(p => p.billed), [9]);
  assert.deepEqual(swap.segments(2.5).map(p => p.billed), [4], 'Seedance bills 4 s at least');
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
  assert.match(pruna, /He wears this outfit from the very first frame; nothing of the original person's clothes stays/);
  assert.match(pruna, /Everyone else stays exactly as they are\./);
  assert.match(pruna, /Keep every movement, the timing, the facial expressions, the camera, the place, the weather, the light and the sound exactly as in the source video/);
  const seed = swap.seedancePrompt({ ...c, look: 'ps2', style: 'a painted PS2 game character' }, { ...plan, others: 'all' });
  assert.match(seed, /^Character swap of the reference video\. Recreate the reference video exactly/);
  assert.match(seed, /replace every person \(every character\) in the video with Frank Mey/);
  assert.match(seed, /BOTH are this same man/);
  assert.equal(swap.withoutCamera('a man waits by the fridge, seen from inside the fridge, at night.'), 'a man waits by the fridge, at night.');
});

test('a video with a real person: instructions, then "Make it", the anchor and its yes, then the video with the original sound', async () => {
  const s = await prepared(SRC);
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
  const result = path.join(UPLOAD_DIR, done.result);
  const m = await production.probe(result);
  assert.deepEqual([m.width, m.height, Math.round(m.duration), m.audio], [1080, 1920, 6, true]);
  const f = freq(result);
  const model = freq(path.join(UPLOAD_DIR, done.raw));
  assert.ok(model.high > model.low + 10, `the model's own sound is the 1000 Hz one (low ${model.low} dB, high ${model.high} dB)`);
  assert.ok(f.low > f.high + 20, `the original sound is back (low ${f.low} dB, high ${f.high} dB)`);
  const checks = JSON.parse(done.qa);
  assert.equal(checks.align.lag, 0, 'the picture lines up with the original');
  assert.ok(fs.existsSync(path.join(UPLOAD_DIR, done.compare)) && fs.existsSync(path.join(UPLOAD_DIR, done.start_strip)));
  const manifest = JSON.parse(done.manifest);
  assert.equal(manifest.is_ai, true);
  assert.equal(manifest.human_review, 'pending');
  assert.equal(manifest.ai_label, true);
  assert.equal(manifest.paid_usd, 0.32);
  assert.match(manifest.audio, /the original sound from t=0/);
  assert.ok(fs.existsSync(path.join(UPLOAD_DIR, `swap-${s.id}-manifest.json`)));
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

test('a video over 6.5 MB goes to Pruna as a temporary link, deleted after the call', async () => {
  assert.ok(fs.statSync(BIG).size > swap.INLINE_MAX_BYTES, 'the test file is big enough');
  const s = await prepared(BIG, { prefer: 'replace' });
  // The 720p copy may come out smaller; the link is used whenever the copy is still above the limit.
  const input = path.join(UPLOAD_DIR, s.input);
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

test('no real person (a game): Seedance refuses a real one; the message says so and offers Pruna, and nothing is counted', async () => {
  const s = await prepared(SRC, { realPerson: false });
  assert.equal(s.route, 'seedance');
  assert.equal(s.estimate_usd, 1.09, '6 s × $0.182');
  const before = swap.monthOf();
  sim.fail = 'refuse';
  try { await swap.make(s.id, 1); } finally { sim.fail = null; }
  const refused = await until(s.id, ['refused', 'error']);
  assert.equal(refused.status, 'refused');
  assert.match(refused.error, /^Seedance refused this video: it sees a real person in it/);
  assert.match(refused.error, /Tick "A real person is in it" and Vetto makes it with Pruna instead, about \$0\.32\./);
  assert.equal(refused.suggest, 'animate');
  assert.deepEqual(swap.monthOf(), before, 'a refusal at the input is not counted');
  const call = sim.calls.at(-1);
  assert.equal(call.model, 'bytedance/seedance-2.0-mini');
  assert.equal(call.input.use_virtual_avatar, true);
  assert.equal(call.input.generate_audio, false);
  assert.match(call.input.reference_video, /^https:\/\/swap\.test\/swap-tmp\//);
  assert.equal(call.input.reference_images.length, 2, 'his approved pictures');
  assert.match(await page(`/characters/swaps/${s.id}`), /Use Pruna instead/);
  assert.match(msg(await post(`/characters/swaps/${s.id}/route`, { real_person: '1' })), /Route: Pruna animate/);
  assert.equal(swap.get(s.id).route, 'animate');
});

test('Seedance in two parts: a part with no answer may have been charged; the next try pays only for that part', async () => {
  const s = await prepared(LONG, { realPerson: false });
  assert.equal(JSON.parse(s.meta).duration_kept, 12);
  assert.equal(swap.segments(12, JSON.parse(s.cuts)).length, 2);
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
  const m = await production.probe(path.join(UPLOAD_DIR, done.result));
  assert.equal(Math.round(m.duration), 12);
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
  assert.ok(fs.existsSync(path.join(UPLOAD_DIR, done.compare)));
  for (const c of sim.calls) {
    assert.ok(!Object.keys(c.input).some(x => /safety/i.test(x)), `${c.model}: no safety setting`);
    assert.ok(sentImages(c.input).every(x => x.startsWith('data:image/jpeg;base64,')));
  }
});

test('the guards: no Cloudflare key, the cap, a character with nothing approved, Seedance without a public address', async () => {
  const s = await prepared(SRC);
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
  run(`INSERT INTO character_swaps (character_id, source_kind, status, calls, approved_at) VALUES ('frank-mey', 'upload', 'done', ?, CURRENT_TIMESTAMP)`,
    JSON.stringify([{ step: 'video', model: 'x', usd: production.MONTHLY_CAP_USD - spent - 0.1, outcome: 'done' }]));
  assert.throws(() => swap.make(s.id, 1), /This month's cap is \$30/);
  run(`DELETE FROM character_swaps WHERE source_kind = 'upload' AND file IS NULL`);
  assert.throws(() => swap.create({ characterId: 'nobody', source: { kind: 'upload' }, file: uploaded(SRC) }), /Nobody Yet has no approved picture yet/);
  assert.equal(swap.readiness({ route: 'seedance', input: s.input }).ok, true);
  assert.match(swap.refusalMessage({ route: 'photo', media: 'photo' }, { refused: true }), /^Nano Banana refused this picture: its safety filter stopped it\. Vetto does not work around a filter\./);
});

test('the panel: on a Radar save it warns about another creator\'s video and offers the remake; on a piece it is folded', async () => {
  const item = Number(run(`INSERT INTO radar_items (url, platform, author_name, title, signal, status) VALUES ('https://www.tiktok.com/@dancer/video/1', 'tiktok', 'dancer', 'the dance', 'save', 'analyzed')`).lastInsertRowid);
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
  const pid = Number(run(`INSERT INTO productions (kind, title, upload, upload_kind, status) VALUES ('upload', 'own clip', ?, 'video', 'done')`, path.basename(uploaded(SRC))).lastInsertRowid);
  assert.match(await page(`/productions/${pid}`), /<details class="card swap-panel" id="put-character"><summary><h2>Put a character in<\/h2>/);
  assert.equal(one('SELECT COUNT(*) AS n FROM character_swaps WHERE source_kind = ?', 'radar').n, 1);
});
