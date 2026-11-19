// "Real background" (lib/real-background.js, the step in lib/character-swap.js): the image helpers, the camera check, the
// clean plate, the composite and its measurements on small videos made here by ffmpeg, and the paid step with a simulated
// provider: the cost before the click, the guards, the cut-outs as URLs, the original's cut-out kept for a new try, both
// versions kept, the manifest, a piece from either version, and no step on a moving camera. Nothing leaves the machine.
//
// The made-up scene: a static, textured "street" with a little sensor noise; the original has a blue box (the dancer in
// denim) moving across it; the "generated" video redraws the street (another hue, much more noise from frame to frame)
// with a smaller pink box (our character) inside the blue one's place, so any blue left over is the original showing.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-realbg-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_CHARACTERS_DIR: path.join(import.meta.dirname, 'fixtures', 'characters'),
  CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', PUBLIC_BASE_URL: 'https://swap.test', ENGINE_PRODUCE_MONTHLY_USD: '30' });

const rb = await import('../lib/real-background.js');
const swap = await import('../lib/character-swap.js');
const production = await import('../lib/production.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { run } = await import('../lib/db.js');
const { createApp } = await import('../server.js');

// ---------------------------------------------------------------- media made here
const ff = args => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args]);
const MEDIA = path.join(dir, 'media');
fs.mkdirSync(MEDIA, { recursive: true });
const at = name => path.join(MEDIA, name);
const W = 360;
const H = 640;
const SECONDS = 3;   // a piece needs 3 s at least
// The street: one frame of a test pattern with fixed noise on it (texture), bigger than the frame so it can pan.
ff(['-f', 'lavfi', '-i', `testsrc2=s=${W + 80}x${H}:d=1`, '-vf', 'noise=alls=30', '-frames:v', '1', at('street-wide.png')]);
ff(['-i', at('street-wide.png'), '-vf', `crop=${W}:${H}:40:0`, at('street.png')]);
// The blue box moves 100 px a second from x=40; the pink box sits inside its place.
const BLUE = { w: 60, h: 200, x: '40+t*100', y: 300 };
const PINK = { w: 44, h: 180, x: '48+t*100', y: 310 };
const box = (b, colour, base) => [`-f`, 'lavfi', '-i', `color=c=${colour}:s=${b.w}x${b.h}:r=30:d=${SECONDS}`, base, `overlay=x='${b.x}':y=${b.y}:shortest=1`];
const scene = (name, { street = at('street.png'), streetVf = 'noise=alls=3:allf=t', b, colour, audio = true }) => {
  ff(['-loop', '1', '-framerate', '30', '-t', String(SECONDS), '-i', street, '-f', 'lavfi', '-i', `color=c=${colour}:s=${b.w}x${b.h}:r=30:d=${SECONDS}`,
    ...(audio ? ['-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${SECONDS}`] : []),
    '-filter_complex', `[0:v]${streetVf},format=yuv420p[s];[s][1:v]overlay=x='${b.x}':y=${b.y}:shortest=1[v]`, '-map', '[v]', ...(audio ? ['-map', '2:a', '-c:a', 'aac'] : []),
    '-t', String(SECONDS), '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', at(name)]);
  return at(name);
};
// A cut-out as bria gives it: transparent ProRes 4444, the box opaque.
const cutOut = (name, b, size = [W, H]) => {
  ff(['-f', 'lavfi', '-i', `color=c=black@0.0:s=${size[0]}x${size[1]}:r=30:d=${SECONDS},format=rgba`, '-f', 'lavfi', '-i', `color=c=white:s=${Math.round(b.w * size[0] / W)}x${Math.round(b.h * size[0] / W)}:r=30:d=${SECONDS},format=rgba`,
    '-filter_complex', `[0][1]overlay=x='(${b.x})*${size[0] / W}':y=${b.y * size[0] / W}:shortest=1,format=yuva444p10le`, '-t', String(SECONDS), '-c:v', 'prores_ks', '-profile:v', '4444', at(name)]);
  return at(name);
};
const ORIGINAL = scene('original.mp4', { b: BLUE, colour: '0x2050C0' });
const GENERATED = scene('generated.mp4', { streetVf: 'hue=h=25,noise=alls=24:allf=t', b: PINK, colour: '0xF06090', audio: false });
const CUT_ORIGINAL = cutOut('cut-original.mov', BLUE);
const CUT_GENERATED = cutOut('cut-generated.mov', PINK);
// The same scene filmed by a phone that pans 60 px over the two seconds.
ff(['-loop', '1', '-framerate', '30', '-t', String(SECONDS), '-i', at('street-wide.png'), '-f', 'lavfi', '-i', `color=c=0x2050C0:s=60x200:r=30:d=${SECONDS}`,
  '-filter_complex', `[0:v]crop=${W}:${H}:'10+30*t':0,noise=alls=3:allf=t,format=yuv420p[s];[s][1:v]overlay=x='40+t*100':y=300:shortest=1[v]`, '-map', '[v]',
  '-t', String(SECONDS), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', at('panning.mp4')]);
const raw = (file, w, h, fmt = 'rgb24') => new Uint8Array(execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=area,format=${fmt}`, '-f', 'rawvideo', '-pix_fmt', fmt, '-'], { maxBuffer: 1e8 }));

// ---------------------------------------------------------------- the image helpers
test('dilate, erode, the square max and the blur behave like scipy\'s', () => {
  const w = 9;
  const h = 9;
  const dot = new Uint8Array(w * h);
  dot[4 * w + 4] = 1;
  const d2 = rb.dilate(dot, w, h, 2);
  assert.equal(d2.reduce((a, x) => a + x, 0), 13, 'a diamond of radius 2: 13 pixels');
  assert.equal(d2[4 * w + 6], 1);
  assert.equal(d2[5 * w + 6], 0, 'L1 distance 3 is outside');
  assert.deepEqual([...rb.erode(d2, w, h, 1)].reduce((a, x) => a + x, 0), 5, 'eroded by one: the cross of radius 1');
  const sq = rb.squareMax(Float32Array.from(dot), w, h, 1);
  assert.equal(sq.reduce((a, x) => a + x, 0), 9, 'a 3×3 square');
  const flat = new Float32Array(w * h).fill(7);
  assert.ok(rb.blur(flat, w, h, 1.5).every(x => Math.abs(x - 7) < 1e-4), 'a flat image stays flat');
  const blurred = rb.blur(Float32Array.from(dot), w, h, 1.0);
  assert.ok(Math.abs(blurred.reduce((a, x) => a + x, 0) - 1) < 0.01, 'the blur keeps the total');
  const up = rb.double(Float32Array.from([0, 1, 0, 1]), 2, 2);
  assert.equal(up.length, 16);
  assert.ok(up.every(x => x >= 0 && x <= 1));
  const halfImg = rb.half(Uint8Array.from([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]), 2, 2);
  assert.deepEqual([...halfImg], [55, 65, 75], 'the average of the 2×2 block');
});

test('the plate: the median of the free samples only, holes filled from around', () => {
  const k = [[10, 10, 10], [12, 12, 12], [200, 0, 0], [11, 11, 11], [250, 250, 250]];
  const rgb = k.map(c => Uint8Array.from(c));
  const busy = [[0], [0], [1], [0], [1]].map(b => Uint8Array.from(b));
  const { plate, free } = rb.medianBand(rgb, busy, 1);
  assert.deepEqual([...plate], [11, 11, 11], 'the busy samples (the person) are left out');
  assert.equal(free[0], 3);
  const even = rb.medianBand([Uint8Array.from([10, 10, 10]), Uint8Array.from([20, 20, 20])], [Uint8Array.of(0), Uint8Array.of(0)], 1);
  assert.deepEqual([...even.plate], [15, 15, 15]);
  const p = Uint8Array.from([100, 100, 100, 0, 0, 0, 0, 0, 0]);
  const filled = rb.fillHoles(p, Uint16Array.from([5, 0, 1]), 3, 1);
  assert.deepEqual([...p], [100, 100, 100, 100, 100, 100, 100, 100, 100]);
  assert.equal(filled.holes, 2);
  const a = Uint8Array.from([5, 1, 9, 3, 7]);
  assert.equal(rb.select(a, 5, 2), 5);
});

test('the camera verdict: still blocks in nearly every frame; a run of moving frames, or too little detail, says no', () => {
  const still = Array.from({ length: 60 }, () => ({ still: 90, moved: 5 }));
  assert.equal(rb.cameraVerdict(still, 120, 300).fixed, true);
  const cut = still.map((f, i) => (i >= 20 && i < 26 ? { still: 2, moved: 1 } : f));
  const v = rb.cameraVerdict(cut, 120, 300);
  assert.equal(v.fixed, false, 'one second without matching blocks: a cut or a move');
  assert.equal(v.reason, rb.MOVING);
  assert.equal(rb.cameraVerdict(still.map(() => ({ still: 20, moved: 70 })), 120, 300).fixed, false);
  assert.match(rb.cameraVerdict(still, 5, 300).reason, /too little detail/);
});

test('one frame: the street where the original person was, the generated person on top, the rest untouched', () => {
  const w = 40;
  const h = 40;
  const n = w * h;
  const O = new Uint8Array(n * 3).fill(100);
  const plate = new Uint8Array(n * 3).fill(100);
  const Ah = new Uint8Array(n);
  for (let y = 15; y < 25; y += 1) for (let x = 15; x < 25; x += 1) { Ah[y * w + x] = 255; O.set([20, 40, 200], (y * w + x) * 3); }
  const { cover, gain } = rb.frameMasks({ Oh: O, Ah, plate, w, h });
  assert.ok(cover[20 * w + 20] > 0.99, 'the original person is covered');
  assert.ok(cover[2 * w + 2] < 0.002, 'far away, the original frame');
  assert.deepEqual(gain, [1, 1, 1]);
  const G = new Uint8Array(n * 3).fill(30);
  const A = new Uint8Array(n);
  for (let y = 18; y < 22; y += 1) for (let x = 18; x < 22; x += 1) A[y * w + x] = 255;
  const out = new Uint8ClampedArray(n * 3);
  rb.blendFrame({ O, G, A, cover, plateFull: plate, gain, out, W: w, H: h, grain: { tile: new Float32Array(256 * 256), size: 256, amount: 0, street: 0 } });
  assert.deepEqual([...out.slice((20 * w + 20) * 3, (20 * w + 20) * 3 + 3)], [30, 30, 30], 'the generated person');
  assert.deepEqual([...out.slice((16 * w + 16) * 3, (16 * w + 16) * 3 + 3)], [100, 100, 100], 'the street where the blue was and he is not');
  assert.deepEqual([...out.slice((2 * w + 2) * 3, (2 * w + 2) * 3 + 3)], [100, 100, 100]);
});

// ---------------------------------------------------------------- the local pipeline, on the made-up scene
test('the camera check: the fixed scene passes, the panning one does not', async () => {
  const fixed = await rb.cameraCheck(ORIGINAL, { seconds: SECONDS });
  assert.equal(fixed.fixed, true, JSON.stringify(fixed));
  const pan = await rb.cameraCheck(at('panning.mp4'), { seconds: SECONDS });
  assert.equal(pan.fixed, false, JSON.stringify(pan));
  assert.equal(pan.reason, rb.MOVING);
});

test('the clean plate, the composite and its numbers: no blue left, the street as the original, less flicker than the model\'s', async () => {
  const fps = await rb.frameRate(ORIGINAL);
  assert.equal(fps, 30);
  const plate = await rb.cleanPlate({ original: ORIGINAL, matte: CUT_ORIGINAL, w: W / 2, h: H / 2, fps, seconds: SECONDS });
  assert.equal(plate.plate.length, (W / 2) * (H / 2) * 3);
  // Where the box stood at the start, the plate is the street as the last frame shows it, the box long gone.
  const last = new Uint8Array(execFileSync('ffmpeg', ['-v', 'error', '-ss', String(SECONDS - 0.1), '-i', ORIGINAL, '-frames:v', '1', '-vf', `scale=${W / 2}:${H / 2}:flags=area,format=rgb24`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e8 }));
  let diff = 0;
  let count = 0;
  for (let y = 150; y < 250; y += 1) for (let x = 20; x < 50; x += 1) for (let c = 0; c < 3; c += 1) { const i = (y * (W / 2) + x) * 3 + c; diff += Math.abs(last[i] - plate.plate[i]); count += 1; }
  assert.ok(diff / count < 6, `the plate is the street without the box (${(diff / count).toFixed(2)})`);
  const out = at('composite.mp4');
  const made = await rb.composite({ original: ORIGINAL, generated: GENERATED, matteOriginal: CUT_ORIGINAL, matteGenerated: CUT_GENERATED, plate, out, width: W, height: H, fps, seconds: SECONDS });
  assert.equal(made.frames, SECONDS * 30);
  assert.deepEqual(made.settings, rb.LOOKS.realistic);
  const m = await production.probe(out);
  assert.deepEqual([m.width, m.height, Math.round(m.duration)], [W, H, SECONDS]);
  const measured = await rb.measure({ original: ORIGINAL, result: out, without: GENERATED, matteOriginal: CUT_ORIGINAL, matteGenerated: CUT_GENERATED, plate, width: W, height: H, fps, seconds: SECONDS });
  assert.equal(measured.frames, SECONDS * 30);
  assert.equal(measured.leak_frames, 0, `no blue from the original (${JSON.stringify(measured)})`);
  assert.ok(measured.street_diff < 3, `the street is the original's (${measured.street_diff})`);
  assert.ok(measured.flicker.with < measured.flicker.without / 2, `the street flickers like the original, not like the model's (${JSON.stringify(measured.flicker)})`);
  // And without the step the "measure" sees the redrawn street.
  const baseline = await rb.measure({ original: ORIGINAL, result: GENERATED, matteOriginal: CUT_ORIGINAL, matteGenerated: CUT_GENERATED, plate, width: W, height: H, fps, seconds: SECONDS });
  assert.ok(baseline.street_diff > measured.street_diff * 3, `the model's street is another street (${baseline.street_diff})`);
  // The painted look: no sharpening, lighter grain on him.
  assert.deepEqual(rb.lookSettings('ps2'), { sharpen: 0, grain: 1.0 });
  assert.deepEqual(rb.lookSettings('unknown'), rb.LOOKS.realistic);
});

// ---------------------------------------------------------------- the paid step, simulated
// The provider: Pruna gives back the generated scene at 720×1280; bria gives back the cut-out of whichever video it was
// sent, told apart by width (the original's copy for the models stays 360 wide). Every request is recorded.
const sim = { calls: [], fail: null };
swap.setProvider({
  generate: async ({ model, input, kind }) => {
    sim.calls.push({ model, input, kind });
    const failing = typeof sim.fail === 'function' ? sim.fail({ model, input }) : sim.fail;
    if (failing === 'timeout') throw new swap.ProviderError(`${model}: no answer (timed out after 1200 s; the outcome is unknown and may be billed)`);
    if (kind === 'image') return { bytes: fs.readFileSync(at('street.png')), mediaType: 'image/png' };
    if (model === 'bria/v-rmbg-3.0') {
      const url = new URL(input.video);
      assert.equal(url.origin, 'https://swap.test');
      const hostedFile = path.join(swap.TMP_DIR, path.basename(url.pathname));
      assert.ok(fs.existsSync(hostedFile), 'the video is served while the cut-out is made');
      const r = await fetch(`${base}/swap-tmp/${path.basename(hostedFile)}`);
      assert.equal(r.status, 200);
      const { width } = await production.probe(hostedFile);
      return { bytes: fs.readFileSync(width === 720 ? CUT_GENERATED_720 : CUT_ORIGINAL), mediaType: 'video/quicktime' };
    }
    return { bytes: fs.readFileSync(GENERATED_720), mediaType: 'video/mp4' };
  },
});
// The 720p versions the models see and return (prepare() makes a 720 wide copy of the source).
const GENERATED_720 = at('generated-720.mp4');
ff(['-i', GENERATED, '-vf', 'scale=720:1280', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', GENERATED_720]);
const CUT_GENERATED_720 = cutOut('cut-generated-720.mov', PINK, [720, 1280]);

let server;
let base;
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
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const page = async (u, uid = 1) => (await fetch(base + u, { headers: { cookie: cookies[uid] } })).text();
const post = (u, fields, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
const msg = r => { const u = new URL(r.headers.get('location'), base); return decodeURIComponent(u.searchParams.get('err') || u.searchParams.get('ok') || ''); };
const until = async (id, ok, ms = 120000) => {
  const t0 = Date.now();
  for (;;) {
    const s = swap.get(id);
    if (ok(s)) return s;
    if (Date.now() - t0 > ms) throw new Error(`still ${s.status} (${s.stage || ''}) ${s.error || ''} ${s.background || ''}`);
    await new Promise(r => setTimeout(r, 50));
  }
};
const uploaded = file => { const to = path.join(UPLOADS, `swap-upload-${Math.random().toString(16).slice(2)}${path.extname(file)}`); fs.copyFileSync(file, to); return to; };
// A swap of `file` made to the end with Pruna replace (one call), as the team would.
async function finished(file) {
  const id = swap.create({ characterId: 'frank-mey', source: { kind: 'upload' }, file: uploaded(file), prompt: 'Frank instead of the dancer', realPerson: true, prefer: 'replace', userId: 1 });
  await swap.prepare(id);
  await until(id, s => ['ready', 'error'].includes(s.status));
  await swap.make(id, 1);
  return until(id, s => ['done', 'error'].includes(s.status));
}

test('the real background: checked for free, its cost before the yes, the cut-outs as links, both versions kept, a piece from either', async () => {
  const s = await finished(ORIGINAL);
  assert.equal(s.status, 'done', s.error);
  const bg0 = swap.backgroundOf(s);
  assert.equal(bg0.check.fixed, true, JSON.stringify(bg0.check));
  assert.equal(JSON.parse(s.manifest).background, 'generated', 'the first version says its background is the model\'s');
  const est = swap.backgroundEstimate(s);
  assert.deepEqual(est.lines.map(l => [l.step, l.usd]), [['original', 0.07], ['result', 0.07]], '3 s × $0.0225, each');
  assert.equal(est.usd, 0.14);
  const view = await page(`/characters/swaps/${s.id}`);
  assert.match(view, />Real background<\/h2>/);
  assert.match(view, /<dt>the cut-out of the person in the original, 3 s × \$0.0225, bria<\/dt><dd>\$0\.07<\/dd>/);
  assert.match(view, /Keep the real background · \$0\.14/);
  // Alina with the shared password cannot approve; the box must be ticked.
  assert.equal((await post(`/characters/swaps/${s.id}/background`, { confirm: '1' }, 2)).status, 403);
  assert.match(msg(await post(`/characters/swaps/${s.id}/background`, {})), /Tick the box/);
  // Without a public address, it says so and sends nothing.
  const { config } = await import('../lib/config.js');
  const was = config.baseUrl;
  config.baseUrl = 'http://localhost:8820';
  try { assert.throws(() => swap.makeBackground(s.id, 1), /public https address in PUBLIC_BASE_URL/); } finally { config.baseUrl = was; }
  assert.equal(sim.calls.filter(c => c.model === 'bria/v-rmbg-3.0').length, 0);
  // The cut-out of the result gets no answer: the original's is kept, the next try pays only for the other one.
  const before = sim.calls.length;
  sim.fail = ({ model, input }) => (model === 'bria/v-rmbg-3.0' && sim.calls.filter(c => c.model === 'bria/v-rmbg-3.0').length === 2 ? 'timeout' : null);
  try {
    swap.makeBackground(s.id, 1);
    await until(s.id, x => ['error', 'done'].includes(swap.backgroundOf(x).status));
  } finally { sim.fail = null; }
  const stopped = swap.get(s.id);
  assert.equal(swap.backgroundOf(stopped).status, 'error');
  assert.match(swap.backgroundOf(stopped).error, /no answer/);
  const bria = sim.calls.slice(before);
  assert.equal(bria.length, 2);
  for (const c of bria) {
    assert.equal(c.model, 'bria/v-rmbg-3.0');
    assert.deepEqual({ ...c.input, video: 'url' }, { video: 'url', background_color: 'Transparent', output_container_and_codec: 'mov_proresks', auto_zoom: false, preserve_audio: false, spill_suppression: 0 });
    assert.match(c.input.video, /^https:\/\/swap\.test\/swap-tmp\/[0-9a-f]{32}\.mp4$/);
    assert.ok(!Object.keys(c.input).some(k => /safety/i.test(k)));
  }
  assert.equal(fs.readdirSync(swap.TMP_DIR).length, 0, 'the temporary links are gone');
  assert.deepEqual(JSON.parse(stopped.calls).filter(c => c.model === 'bria/v-rmbg-3.0').map(c => c.outcome), ['done', 'unknown']);
  assert.equal(stopped.result, s.result, 'the first result is untouched');
  const again = swap.backgroundEstimate(stopped);
  assert.deepEqual(again.lines.map(l => l.step), ['result'], 'the original\'s cut-out is kept');
  assert.match(await page(`/characters/swaps/${s.id}`), /The cut-out of the original is paid already and kept\./);
  // The cap counts both cut-outs: the one that came back, and the one that may have been charged.
  const month = swap.monthOf();
  assert.ok(month.charged >= 0.07);
  // The second try: one call, then the composite, the sound, the checks, the three side by side.
  const n0 = sim.calls.length;
  assert.match(msg(await post(`/characters/swaps/${s.id}/background`, { confirm: '1' })), /Keeping the real background/);
  const done = await until(s.id, x => ['error', 'done'].includes(swap.backgroundOf(x).status));
  const bg = swap.backgroundOf(done);
  assert.equal(bg.status, 'done', bg.error);
  assert.equal(sim.calls.length - n0, 1, 'only the missing cut-out');
  assert.equal(done.result, s.result, 'both versions are kept');
  assert.ok(fs.existsSync(path.join(UPLOADS, s.result)) && fs.existsSync(path.join(UPLOADS, bg.result)));
  const m = await production.probe(path.join(UPLOADS, bg.result));
  assert.deepEqual([m.width, m.height, Math.round(m.duration), m.audio], [1080, 1920, SECONDS, true], '1080×1920, the original sound');
  assert.ok(fs.existsSync(path.join(UPLOADS, bg.compare)) && fs.existsSync(path.join(UPLOADS, bg.sides)));
  const names = bg.qa.checks.map(c => c.name);
  for (const x of ['Original person showing', 'Street', 'Street flicker', 'Clean street', 'Still AI', 'Size', 'Loudness']) assert.ok(names.includes(x), x);
  assert.equal(bg.qa.measured.leak_frames, 0, JSON.stringify(bg.qa.measured));
  const manifest = bg.manifest;
  assert.equal(manifest.schema, 'vetto.swap/1');
  assert.equal(manifest.background, 'original');
  assert.equal(manifest.is_ai, true);
  assert.equal(manifest.human_review, 'pending');
  assert.equal(manifest.calls.filter(c => c.model === 'bria/v-rmbg-3.0').length, 3);
  assert.ok(manifest.models.includes('bria/v-rmbg-3.0'));
  assert.equal(manifest.file, bg.result);
  assert.ok(fs.existsSync(path.join(UPLOADS, `swap-${s.id}-real-manifest.json`)));
  const doneView = await page(`/characters/swaps/${s.id}`);
  assert.match(doneView, /Without: the model's background/);
  assert.match(doneView, /With: the original street/);
  assert.match(doneView, /Make a piece from this version/);
  assert.match(doneView, /<button class="primary">Use it<\/button>/, 'the first version can still give its own piece');
  assert.equal((await fetch(`${base}/characters/swaps/${s.id}/file/real-manifest`, { headers: { cookie: cookies[1] } })).status, 200);
  // A piece from the real background, marked AI; the first version keeps its own.
  const r = await post(`/characters/swaps/${s.id}/piece`, { version: 'real' });
  const pid = Number(/\/productions\/(\d+)/.exec(r.headers.get('location'))?.[1]);
  assert.ok(pid, msg(r));
  const p = production.get(pid);
  assert.deepEqual([p.kind, p.character_id, p.is_ai, p.ai_label_default], ['upload', 'frank-mey', 1, 1]);
  assert.equal(swap.backgroundOf(swap.get(s.id)).production_id, pid);
  assert.equal(swap.get(s.id).production_id, null);
  await assert.rejects(swap.makePiece(s.id, 1, { version: 'real' }), /already/);
  run('UPDATE productions SET status = ? WHERE id = ?', 'done', pid);
});

test('a moving camera: the step is not offered, and the page says why', async () => {
  const s = await finished(at('panning.mp4'));
  assert.equal(s.status, 'done', s.error);
  assert.equal(swap.backgroundOf(s).check.fixed, false);
  const offer = swap.backgroundOffer(s);
  assert.equal(offer.offered, false);
  assert.match(offer.reason, /^Not offered for this video: the background does not stay still/);
  const view = await page(`/characters/swaps/${s.id}`);
  assert.match(view, /Not offered for this video/);
  assert.doesNotMatch(view, /Keep the real background ·/);
  assert.throws(() => swap.makeBackground(s.id, 1), /Not offered/);
  // A swap finished before this step existed gets its check when its page is opened.
  run('UPDATE character_swaps SET background = NULL WHERE id = ?', s.id);
  assert.match(await page(`/characters/swaps/${s.id}`), /Checking whether the camera stands still/);
  await until(s.id, x => Boolean(swap.backgroundOf(x).check));
});
