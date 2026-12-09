// "Real background" (fundal real) for a finished character swap (lib/character-swap.js): the original street or room is
// kept, and only the generated character is put over it. The video models redraw the whole background, and that is what
// shows as AI (the street breathes and shimmers); this step was made by hand on Noah's dance, 11 Oct 2026,
// and is the same method in Node + ffmpeg.
// Nothing is hidden from any model: it composes here, locally, after the generation.
// - Two cut-outs (paid, bria/v-rmbg-3.0 on Cloudflare, transparent ProRes 4444): the generated video's person and the
//   original's person. lib/character-swap.js makes the calls; everything here is free and local.
// - A clean plate of the street: the per-pixel median of the original's frames where its person (the cut-out, dilated)
//   is not, built from the cut-out and not from a difference with a plate. The cut-out misses limbs in motion blur, so
//   a second pass also leaves out what differs from the first plate near the person: a pixel is free only when it also
//   looks like the clean street.
// - Each frame: the original frame outside the person; the plate (brightness matched on a ring around the person) where
//   the original person hid the street, and where the frame differs from the street near him (a blurred arm; farther
//   away, a passing car or leaves stay as filmed, unlike the hand pass); the generated person on top, edge pulled in and feathered, a touch of sharpening
//   and fine grain so he sits in the phone picture. The hidden street is never filled from the current frame or from
//   "the nearest free frame" per pixel: that left seams.
// - It works only when the camera stands still: cameraCheck() looks first, for free, and the step is not offered when
//   the background moves (a pan, a zoom, a phone in the hand).
// Measured through the platform on Noah's dance with the cut-outs paid on 11 Oct (329 frames, measure() below): the
// original dancer showing in 0 frames, the street 1.44/255 from the original, street flicker 0.20 (the original 0.18,
// without this step 0.92). Still AI: his face and body; his colours are not relit to the street.
// Memory: the masks and the plate are worked at half the final size, the plate from at most PLATE_SAMPLES frames kept
// in a temporary file and read in bands; full-size frames are streamed through ffmpeg pipes, one at a time.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { bin } from './videopack.js';
import * as router from './router.js';

// The cut-out model and its rate per second of video (Cloudflare model page; Noah's 11 s cut-out was about $0.25,
// 11 Oct 2026), from the one model table through the router (lib/models.js, lib/router.js).
export const MODEL = router.route('cutout').model;
export const RATE = router.route('cutout', { seconds: 1 }).usd;
// The request that gave the transparent ProRes on Noah's dance. A data URI failed: the video goes as an https URL.
export const matteRequest = url => ({ video: url, background_color: 'Transparent', output_container_and_codec: 'mov_proresks', auto_zoom: false, preserve_audio: false, spill_suppression: 0 });
// How the generated person is finished, by the character's look. Realistic: Noah's numbers (unsharp 0.6, grain 1.4).
// PS2, painted (Fred on the same street, 11 Oct, free test with a Vision cut-out): sharpening brought out the
// compression blotches on his flat painted skin and made him gritty, so none; a lighter grain keeps him in the phone
// picture without dirtying the paint. The street the plate fills always gets the street's own grain (STREET_GRAIN).
export const LOOKS = {
  realistic: { sharpen: 0.6, grain: 1.4 },
  ps2: { sharpen: 0, grain: 1.0 },
};
export const STREET_GRAIN = 1.4;
export const lookSettings = look => LOOKS[look] || LOOKS.realistic;
export const PLATE_SAMPLES = 110;
const MAX_FPS = 30;

// ---------------------------------------------------------------- small image helpers (typed arrays, row-major)
// Binary dilation by `r` steps of the 4-neighbour cross (scipy's binary_dilation with iterations=r): every pixel within
// L1 distance r of a set pixel. Two passes of a city-block distance.
export function dilate(mask, w, h, r) {
  const n = w * h;
  const out = new Uint8Array(n);
  if (r <= 0) { for (let i = 0; i < n; i += 1) out[i] = mask[i] ? 1 : 0; return out; }
  const big = 0xffff;
  const d = new Uint16Array(n);
  for (let y = 0, i = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, i += 1) {
      if (mask[i]) { d[i] = 0; continue; }
      let v = big;
      if (y > 0 && d[i - w] + 1 < v) v = d[i - w] + 1;
      if (x > 0 && d[i - 1] + 1 < v) v = d[i - 1] + 1;
      d[i] = v;
    }
  }
  for (let y = h - 1, i = n - 1; y >= 0; y -= 1) {
    for (let x = w - 1; x >= 0; x -= 1, i -= 1) {
      let v = d[i];
      if (y < h - 1 && d[i + w] + 1 < v) v = d[i + w] + 1;
      if (x < w - 1 && d[i + 1] + 1 < v) v = d[i + 1] + 1;
      d[i] = v;
      out[i] = v <= r ? 1 : 0;
    }
  }
  return out;
}
export const erode = (mask, w, h, r) => {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < inv.length; i += 1) inv[i] = mask[i] ? 0 : 1;
  const d = dilate(inv, w, h, r);
  for (let i = 0; i < d.length; i += 1) d[i] = d[i] ? 0 : 1;
  return d;
};
// The largest value in the (2r+1)×(2r+1) square around each pixel (scipy's grey_dilation with size 2r+1).
export function squareMax(a, w, h, r) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      let m = -Infinity;
      for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k += 1) if (a[row + k] > m) m = a[row + k];
      tmp[row + x] = m;
    }
  }
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < h; y += 1) {
      let m = -Infinity;
      for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k += 1) if (tmp[k * w + x] > m) m = tmp[k * w + x];
      out[y * w + x] = m;
    }
  }
  return out;
}
const kernels = new Map();
function kernel(sigma) {
  if (!kernels.has(sigma)) {
    const r = Math.max(1, Math.ceil(sigma * 3));
    const k = new Float32Array(2 * r + 1);
    let s = 0;
    for (let i = -r; i <= r; i += 1) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
    for (let i = 0; i < k.length; i += 1) k[i] /= s;
    kernels.set(sigma, { k, r });
  }
  return kernels.get(sigma);
}
// A Gaussian blur of one channel, the edges mirrored.
export function blur(a, w, h, sigma) {
  const { k, r } = kernel(sigma);
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const at = (v, n) => (v < 0 ? -v - 1 : v >= n ? 2 * n - v - 1 : v);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      let s = 0;
      if (x >= r && x < w - r) for (let i = -r; i <= r; i += 1) s += a[row + x + i] * k[i + r];
      else for (let i = -r; i <= r; i += 1) s += a[row + at(x + i, w)] * k[i + r];
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let s = 0;
      if (y >= r && y < h - r) for (let i = -r; i <= r; i += 1) s += tmp[(y + i) * w + x] * k[i + r];
      else for (let i = -r; i <= r; i += 1) s += tmp[at(y + i, h) * w + x] * k[i + r];
      out[y * w + x] = s;
    }
  }
  return out;
}
// The largest of the three channel differences between an RGB frame and the plate, per pixel.
export function maxDiff(rgb, plate, n) {
  const out = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i += 1, j += 3) {
    const a = Math.abs(rgb[j] - plate[j]);
    const b = Math.abs(rgb[j + 1] - plate[j + 1]);
    const c = Math.abs(rgb[j + 2] - plate[j + 2]);
    out[i] = a > b ? (a > c ? a : c) : (b > c ? b : c);
  }
  return out;
}
// Half size, by averaging each 2×2 block (the full size is always even: finalSize in lib/character-swap.js).
export function half(rgb, W, H, ch = 3) {
  const w = W >> 1;
  const h = H >> 1;
  const out = new Uint8Array(w * h * ch);
  for (let y = 0; y < h; y += 1) {
    const a = 2 * y * W * ch;
    const b = a + W * ch;
    for (let x = 0; x < w; x += 1) {
      for (let c = 0; c < ch; c += 1) {
        const p = 2 * x * ch + c;
        out[(y * w + x) * ch + c] = (rgb[a + p] + rgb[a + p + ch] + rgb[b + p] + rgb[b + p + ch] + 2) >> 2;
      }
    }
  }
  return out;
}
// One channel at twice the size, bilinear, pixel centres aligned (as ffmpeg and PIL scale).
export function double(a, w, h, into = null) {
  const W = w * 2;
  const H = h * 2;
  const out = into || new Float32Array(W * H);
  for (let Y = 0; Y < H; Y += 1) {
    const fy = Math.min(h - 1, Math.max(0, (Y + 0.5) / 2 - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let X = 0; X < W; X += 1) {
      const fx = Math.min(w - 1, Math.max(0, (X + 0.5) / 2 - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const top = a[y0 * w + x0] + (a[y0 * w + x1] - a[y0 * w + x0]) * tx;
      const bot = a[y1 * w + x0] + (a[y1 * w + x1] - a[y1 * w + x0]) * tx;
      out[Y * W + X] = top + (bot - top) * ty;
    }
  }
  return out;
}
// The k-th smallest of a[0..n) (moves the values around).
export function select(a, n, k) {
  let lo = 0;
  let hi = n - 1;
  while (hi > lo) {
    const pivot = a[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < pivot) i += 1;
      while (a[j] > pivot) j -= 1;
      if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i += 1; j -= 1; }
    }
    if (k <= j) hi = j; else if (k >= i) lo = i; else return a[k];
  }
  return a[k];
}
// The plate of one band: per pixel and channel, the median of the samples where the pixel is free (busy[k][i] = 0).
// `rgb[k]` and `busy[k]` hold the band's rows of sample k. Returns the plate's rows and how many samples were free.
export function medianBand(rgb, busy, n) {
  const K = rgb.length;
  const plate = new Uint8Array(n * 3);
  const free = new Uint16Array(n);
  const vals = [new Uint8Array(K), new Uint8Array(K), new Uint8Array(K)];
  for (let i = 0; i < n; i += 1) {
    let m = 0;
    for (let k = 0; k < K; k += 1) {
      if (busy[k][i]) continue;
      const j = i * 3;
      vals[0][m] = rgb[k][j]; vals[1][m] = rgb[k][j + 1]; vals[2][m] = rgb[k][j + 2];
      m += 1;
    }
    free[i] = m;
    if (!m) continue;
    for (let c = 0; c < 3; c += 1) {
      const v = vals[c];
      const lo = select(v, m, (m - 1) >> 1);
      if (m % 2) plate[i * 3 + c] = lo;
      else {
        let hi = 255;
        for (let q = (m >> 1); q < m; q += 1) if (v[q] < hi) hi = v[q];
        plate[i * 3 + c] = (lo + hi + 1) >> 1;
      }
    }
  }
  return { plate, free };
}
// Pixels free in fewer than `min` samples take the colour of the nearest filled pixels, grown in from the edge.
export function fillHoles(plate, free, w, h, min = 3) {
  const hole = new Uint8Array(w * h);
  let left = 0;
  for (let i = 0; i < hole.length; i += 1) if (free[i] < min) { hole[i] = 1; left += 1; }
  const holes = left;
  if (left === hole.length) return { holes, share: 1 };
  while (left) {
    const next = [];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (!hole[i]) continue;
        let s0 = 0; let s1 = 0; let s2 = 0; let c = 0;
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (hole[j]) continue;
          s0 += plate[j * 3]; s1 += plate[j * 3 + 1]; s2 += plate[j * 3 + 2]; c += 1;
        }
        if (c) next.push(i, Math.round(s0 / c), Math.round(s1 / c), Math.round(s2 / c));
      }
    }
    for (let q = 0; q < next.length; q += 4) {
      const i = next[q];
      plate[i * 3] = next[q + 1]; plate[i * 3 + 1] = next[q + 2]; plate[i * 3 + 2] = next[q + 3];
      hole[i] = 0;
      left -= 1;
    }
  }
  return { holes, share: holes / hole.length };
}

// ---------------------------------------------------------------- ffmpeg pipes
const ffmpeg = () => bin('ffmpeg') || 'ffmpeg';
const yieldNow = () => new Promise(r => setImmediate(r));
// The frames of a video, `size` bytes each, decoded by ffmpeg: one reused buffer, so a frame is good until the next one.
export async function* frames(args, size, label = 'decode') {
  const p = spawn(ffmpeg(), ['-nostdin', '-v', 'error', ...args, '-f', 'rawvideo', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err = (err + d).slice(-4000); });
  const closed = new Promise(r => p.on('close', code => r(code)));
  const frame = Buffer.allocUnsafe(size);
  let at = 0;
  try {
    for await (const chunk of p.stdout) {
      let off = 0;
      while (off < chunk.length) {
        const n = Math.min(size - at, chunk.length - off);
        chunk.copy(frame, at, off, off + n);
        at += n;
        off += n;
        if (at === size) { at = 0; yield frame; }
      }
    }
    const code = await closed;
    if (code) throw new Error(`ffmpeg (${label}) failed: ${err.trim().split('\n').pop()?.slice(0, 200) || code}`);
  } finally { if (p.exitCode === null && !p.killed) p.kill('SIGKILL'); }
}
// An encoder fed raw RGB frames: write(frame) waits when ffmpeg is behind; end() waits for the file.
function encoder(args, label = 'encode') {
  const p = spawn(ffmpeg(), ['-nostdin', '-v', 'error', '-y', ...args], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err = (err + d).slice(-4000); });
  const closed = new Promise(r => p.on('close', code => r(code)));
  let broken = null;
  p.stdin.on('error', e => { broken = e; });
  return {
    async write(buf) {
      if (broken) throw new Error(`ffmpeg (${label}) stopped: ${err.trim().split('\n').pop() || broken.message}`);
      if (!p.stdin.write(buf)) await Promise.race([new Promise(r => p.stdin.once('drain', r)), closed]);
    },
    async end() {
      p.stdin.end();
      const code = await closed;
      if (code) throw new Error(`ffmpeg (${label}) failed: ${err.trim().split('\n').pop()?.slice(0, 200) || code}`);
    },
    kill() { if (p.exitCode === null) p.kill('SIGKILL'); },
  };
}
const shell = (args, { timeout = 300_000 } = {}) => new Promise((resolve, reject) => execFile(bin('ffprobe') || 'ffprobe', args, { timeout, maxBuffer: 16 * 1024 * 1024 },
  (err, stdout, stderr) => (err ? reject(new Error(`ffprobe failed: ${String(stderr).trim().split('\n').pop() || err.message}`)) : resolve(String(stdout)))));
// The frame rate the step works at: the original's, at most 30.
export async function frameRate(file) {
  const out = JSON.parse(await shell(['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate,r_frame_rate', '-of', 'json', file]));
  const s = out.streams?.[0] || {};
  const rate = v => { const [a, b] = String(v || '0/1').split('/').map(Number); return b ? a / b : 0; };
  const f = rate(s.avg_frame_rate) || rate(s.r_frame_rate) || MAX_FPS;
  return Math.max(1, Math.min(MAX_FPS, Math.round(f)));
}
// The decoder arguments for one input at a size, a rate and a length. `alpha`: the cut-out's transparency, as gray.
const input = (file, { w, h, fps, seconds, alpha = false, extra = '', flags = 'bilinear' }) => ['-i', file, '-t', String(seconds), '-an',
  '-vf', `fps=${fps},scale=${w}:${h}:flags=${flags}${extra}${alpha ? ',format=yuva444p,alphaextract,format=gray' : ',format=rgb24'}`, '-pix_fmt', alpha ? 'gray' : 'rgb24'];

// ---------------------------------------------------------------- does the camera stand still? (free)
// The original at 6 frames a second, gray, small: each frame is compared with the median of all of them, block by block
// (textured blocks only). A block that matches best where it is votes "still"; one that matches clearly better a few
// pixels away votes "moved"; one that matches nowhere well (the person, a passing car) does not vote. A fixed camera
// leaves the voting blocks still in nearly every frame, however much of the frame the person covers; a pan, a zoom or a
// phone in the hand moves them, or blurs the median so that few blocks match at all.
export const CAMERA = { width: 180, fps: 6, block: 12, reach: 3, texture: 2.0, still: 0.8, low: 0.6, lowShare: 0.15, lowRun: 4, voting: 0.25 };
export const MOVING = 'the background does not stay still (the camera moves or zooms, or the video cuts to another shot)';
// `frames`: per frame { still, moved } votes; `textured`: blocks with detail; `blocks`: all blocks. Fixed: most voting
// blocks still in the typical frame, few frames where they are not, and never for longer than about two thirds of a
// second (a cut, a pan at the end, a light change).
export function cameraVerdict(frames, textured, blocks) {
  if (!frames.length) return { fixed: false, reason: 'the video is too short to check' };
  if (textured < Math.max(8, blocks * 0.08)) return { fixed: false, still: 0, textured, reason: 'the background has too little detail to check that the camera stands still' };
  const r2 = x => Math.round(x * 100) / 100;
  const shares = frames.map(f => (f.still + f.moved >= Math.max(4, textured * CAMERA.voting) ? f.still / (f.still + f.moved) : 0));
  const sorted = [...shares].sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  const low = shares.filter(s => s < CAMERA.low).length / shares.length;
  let run = 0;
  let longest = 0;
  for (const s of shares) { run = s < CAMERA.low ? run + 1 : 0; longest = Math.max(longest, run); }
  const fixed = median >= CAMERA.still && low <= CAMERA.lowShare && longest < CAMERA.lowRun;
  return { fixed, still: r2(median), low: r2(low), run: r2(longest / CAMERA.fps), textured, reason: fixed ? 'the camera stands still' : MOVING };
}
export async function cameraCheck(file, { seconds, width = CAMERA.width, detail = false } = {}) {
  const meta = JSON.parse(await shell(['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', file])).streams?.[0];
  if (!meta) throw new Error('No picture found in the file.');
  const w = width;
  const h = Math.max(16, Math.round((width * meta.height) / meta.width / 2) * 2);
  const n = w * h;
  const all = [];
  for await (const f of frames(['-i', file, ...(seconds ? ['-t', String(seconds)] : []), '-an', '-vf', `fps=${CAMERA.fps},scale=${w}:${h}:flags=area,format=gray`, '-pix_fmt', 'gray'], n, 'camera check')) all.push(Uint8Array.from(f));
  if (all.length < 4) return { ...cameraVerdict([], 0, 0), frames: all.length };
  // The median of all frames, per pixel.
  const ref = new Uint8Array(n);
  const vals = new Uint8Array(all.length);
  for (let i = 0; i < n; i += 1) {
    for (let k = 0; k < all.length; k += 1) vals[k] = all[k][i];
    ref[i] = select(vals, all.length, all.length >> 1);
  }
  const { block: B, reach: R } = CAMERA;
  const blocks = [];
  for (let by = R; by + B + R <= h; by += B) {
    for (let bx = R; bx + B + R <= w; bx += B) {
      let g = 0;
      for (let y = by; y < by + B; y += 1) for (let x = bx; x < bx + B; x += 1) g += Math.abs(ref[y * w + x] - ref[y * w + x + 1]) + Math.abs(ref[y * w + x] - ref[(y + 1) * w + x]);
      if (g / (B * B) >= CAMERA.texture) blocks.push([bx, by, g / (B * B)]);
    }
  }
  const total = Math.floor((w - 2 * R) / B) * Math.floor((h - 2 * R) / B);
  const votes = [];
  for (const f of all) {
    let still = 0;
    let moved = 0;
    for (const [bx, by, g] of blocks) {
      let d0 = 0;
      let best = Infinity;
      let bestAt = 0;
      for (let dy = -R; dy <= R; dy += 1) {
        for (let dx = -R; dx <= R; dx += 1) {
          let s = 0;
          for (let y = by; y < by + B; y += 1) {
            const a = y * w;
            const b = (y + dy) * w + dx;
            for (let x = bx; x < bx + B; x += 1) s += Math.abs(f[b + x] - ref[a + x]);
          }
          s /= B * B;
          if (!dx && !dy) d0 = s;
          if (s < best) { best = s; bestAt = Math.abs(dx) + Math.abs(dy); }
        }
      }
      // It matches somewhere (not hidden by the person), then: here, or clearly better elsewhere.
      if (best > 3 + 0.25 * g) continue;
      if (!bestAt || d0 <= best + Math.max(0.6, best * 0.15)) still += 1;
      else moved += 1;
    }
    votes.push({ still, moved });
    await yieldNow();
  }
  return { ...cameraVerdict(votes, blocks.length, total), frames: all.length, ...(detail ? { votes } : {}) };
}

// ---------------------------------------------------------------- the clean plate
// Rows per band so that the samples of one band stay under about `budget` bytes.
const bandRows = (K, w, h, budget = 48 * 1024 * 1024) => Math.max(8, Math.min(h, Math.floor(budget / (K * w * 4))));
// The original's half-size frames and its person's transparency, every `step`-th frame, in a temporary folder.
async function samples({ original, matte, w, h, fps, seconds, tmp, max = PLATE_SAMPLES }) {
  const total = Math.max(1, Math.round(seconds * fps));
  const step = Math.max(1, Math.ceil(total / max));
  const rgbFile = path.join(tmp, 'plate.rgb');
  const alphaFile = path.join(tmp, 'plate.alpha');
  const n = w * h;
  const a = fs.openSync(rgbFile, 'w');
  const b = fs.openSync(alphaFile, 'w');
  let K = 0;
  try {
    const O = frames(input(original, { w, h, fps, seconds, flags: 'area' }), n * 3, 'the original');
    const M = frames(input(matte, { w, h, fps, seconds, alpha: true }), n, 'the original cut-out');
    for (let t = 0; ; t += 1) {
      const [o, m] = await Promise.all([O.next(), M.next()]);
      if (o.done || m.done) { await Promise.all([O.return?.(), M.return?.()]); break; }
      if (t % step) continue;
      fs.writeSync(a, o.value);
      fs.writeSync(b, m.value);
      K += 1;
    }
  } finally { fs.closeSync(a); fs.closeSync(b); }
  return { rgbFile, alphaFile, K };
}
const readRows = (fd, frameBytes, k, y0, y1, rowBytes) => {
  const buf = Buffer.allocUnsafe((y1 - y0) * rowBytes);
  fs.readSync(fd, buf, 0, buf.length, k * frameBytes + y0 * rowBytes);
  return buf;
};
// Where the original person is, plus a margin, in each sample: from the cut-out alone (first pass), then also what
// differs from the first plate near the person (second pass). Written next to the samples.
async function busyMasks({ alphaFile, rgbFile, K, w, h, plate = null, tmp, name }) {
  const n = w * h;
  const out = path.join(tmp, name);
  const fa = fs.openSync(alphaFile, 'r');
  const fr = plate ? fs.openSync(rgbFile, 'r') : null;
  const fo = fs.openSync(out, 'w');
  try {
    for (let k = 0; k < K; k += 1) {
      const alpha = readRows(fa, n, k, 0, h, w);
      const person = new Uint8Array(n);
      for (let i = 0; i < n; i += 1) person[i] = alpha[i] > 25 ? 1 : 0;
      if (plate) {
        const rgb = readRows(fr, n * 3, k, 0, h, w * 3);
        const near = dilate(person, w, h, 30);
        const diff = blur(maxDiff(rgb, plate, n), w, h, 1.0);
        for (let i = 0; i < n; i += 1) if (near[i] && diff[i] > 22) person[i] = 1;
      }
      fs.writeSync(fo, dilate(person, w, h, 12));
      await yieldNow();
    }
  } finally { fs.closeSync(fa); if (fr !== null) fs.closeSync(fr); fs.closeSync(fo); }
  return out;
}
async function medianPlate({ rgbFile, busyFile, K, w, h }) {
  const n = w * h;
  const plate = new Uint8Array(n * 3);
  const free = new Uint16Array(n);
  const fr = fs.openSync(rgbFile, 'r');
  const fb = fs.openSync(busyFile, 'r');
  try {
    const rows = bandRows(K, w, h);
    for (let y0 = 0; y0 < h; y0 += rows) {
      const y1 = Math.min(h, y0 + rows);
      const rgb = [];
      const busy = [];
      for (let k = 0; k < K; k += 1) { rgb.push(readRows(fr, n * 3, k, y0, y1, w * 3)); busy.push(readRows(fb, n, k, y0, y1, w)); }
      const band = medianBand(rgb, busy, (y1 - y0) * w);
      plate.set(band.plate, y0 * w * 3);
      free.set(band.free, y0 * w);
      await yieldNow();
    }
  } finally { fs.closeSync(fr); fs.closeSync(fb); }
  const filled = fillHoles(plate, free, w, h);
  return { plate, holes: Math.round(filled.share * 10000) / 100 };
}
// The clean street at half size, from the original and its person's cut-out.
export async function cleanPlate({ original, matte, w, h, fps, seconds, onStage = () => {} }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'real-bg-'));
  try {
    onStage('building the clean street');
    const s = await samples({ original, matte, w, h, fps, seconds, tmp });
    if (!s.K) throw new Error('No frame could be read from the original.');
    const first = await medianPlate({ ...s, busyFile: await busyMasks({ ...s, w, h, tmp, name: 'busy1' }), w, h });
    const second = await medianPlate({ ...s, busyFile: await busyMasks({ ...s, w, h, plate: first.plate, tmp, name: 'busy2' }), w, h });
    return { ...second, samples: s.K };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- the composite
// Fine grain: Gaussian noise blurred a little (sigma 0.7), scaled to a standard deviation of 1, in a tile repeated over
// the frame at a new offset each frame. Seeded, so a run can be made again exactly.
function grainTile(seed = 8, size = 256) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const raw = new Float32Array(size * size);
  for (let i = 0; i < raw.length; i += 2) {
    const u = Math.max(1e-9, rnd());
    const v = rnd();
    const m = Math.sqrt(-2 * Math.log(u));
    raw[i] = m * Math.cos(2 * Math.PI * v);
    if (i + 1 < raw.length) raw[i + 1] = m * Math.sin(2 * Math.PI * v);
  }
  const b = blur(raw, size, size, 0.7);
  let sq = 0;
  for (const x of b) sq += x * x;
  const sd = Math.sqrt(sq / b.length) || 1;
  for (let i = 0; i < b.length; i += 1) b[i] /= sd;
  return { tile: b, size, rnd };
}
// The masks of one frame at half size: where the street is taken from the plate (0-1), and the plate's brightness gain.
export function frameMasks({ Oh, Ah, plate, w, h }) {
  const n = w * h;
  const person = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) person[i] = Ah[i] > 25 ? 1 : 0;
  const near = dilate(person, w, h, 30);
  const diff = blur(maxDiff(Oh, plate, n), w, h, 1.0);
  const bad = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) if (near[i] && diff[i] > 22) { bad[i] = 1; person[i] = 1; }
  const busy = dilate(person, w, h, 12);
  // Brightness: the street around the person now, against the plate there.
  const ring = dilate(busy, w, h, 10);
  const cur = [0, 0, 0];
  const ref = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    if (!ring[i] || busy[i]) continue;
    count += 1;
    for (let c = 0; c < 3; c += 1) { cur[c] += Oh[i * 3 + c]; ref[c] += plate[i * 3 + c]; }
  }
  const gain = count > 200 ? cur.map((v, c) => Math.min(1.1, Math.max(0.9, v / Math.max(1, ref[c])))) : [1, 1, 1];
  // Where the plate shows: the original person (its cut-out, soft) and what differs from the street near it, grown and
  // feathered so no outline of the original dancer stays.
  const badWide = dilate(bad, w, h, 2);
  const cover = new Float32Array(n);
  for (let i = 0; i < n; i += 1) cover[i] = Math.max(Ah[i] / 255, badWide[i]);
  const soft = blur(squareMax(cover, w, h, 5), w, h, 2.0);
  for (let i = 0; i < n; i += 1) soft[i] = Math.min(1, soft[i] * 1.6);
  return { cover: soft, gain };
}
// One output frame: the original street (the plate where the original person was), the generated person on top.
// O, G: full-size RGB; A: the generated person's transparency at full size, already pulled in and feathered (0-255);
// cover: full size 0-1; plateFull: the plate at full size; out: a Uint8ClampedArray.
export function blendFrame({ O, G, A, cover, plateFull, gain, out, W, H, grain, ox = 0, oy = 0, ox2 = 0, oy2 = 0 }) {
  const { tile, size, amount, street } = grain;
  const mask = size - 1;
  for (let y = 0; y < H; y += 1) {
    const ty1 = ((y + oy) & mask) * size;
    const ty2 = ((y + oy2) & mask) * size;
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      const a = cover[i];
      const p = A[i];
      const j = i * 3;
      if (a < 0.002 && p === 0) { out[j] = O[j]; out[j + 1] = O[j + 1]; out[j + 2] = O[j + 2]; continue; }
      const nb = street * tile[ty1 + ((x + ox) & mask)];
      const np = amount * tile[ty2 + ((x + ox2) & mask)];
      const al = p / 255;
      for (let c = 0; c < 3; c += 1) {
        const o = O[j + c];
        const bg = a < 0.002 ? o : o + a * (plateFull[j + c] * gain[c] + nb - o);
        out[j + c] = al ? bg + al * (G[j + c] + np - bg) : bg;
      }
    }
  }
  return out;
}

// The whole step, local: the plate, then every frame, encoded without sound (the caller puts the original sound back).
// original: the source at full quality; generated: the model's video; the two cut-outs; out: an .mp4.
// `plate`: cleanPlate()'s result at half this size.
export async function composite({ original, generated, matteOriginal, matteGenerated, plate: clean, out, width: W, height: H, fps, seconds, look = 'realistic', onStage = () => {} }) {
  const w = W >> 1;
  const h = H >> 1;
  const settings = lookSettings(look);
  const { plate, holes, samples: K } = clean;
  // The plate at full size, once (bicubic).
  const plateFull = await new Promise((resolve, reject) => {
    const p = spawn(ffmpeg(), ['-nostdin', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', 'pipe:0', '-vf', `scale=${W}:${H}:flags=bicubic`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const parts = [];
    let err = '';
    p.stdout.on('data', d => parts.push(d));
    p.stderr.on('data', d => { err += d; });
    p.on('close', code => (code ? reject(new Error(`ffmpeg (the plate) failed: ${err.trim().split('\n').pop()}`)) : resolve(Buffer.concat(parts))));
    p.stdin.end(Buffer.from(plate.buffer, plate.byteOffset, plate.length));
  });
  if (plateFull.length !== W * H * 3) throw new Error('The plate came out at the wrong size.');
  onStage('putting him on the original street');
  const N = W * H;
  const sharpen = settings.sharpen > 0 ? `,unsharp=7:7:${settings.sharpen}:7:7:0` : '';
  const O = frames(input(original, { w: W, h: H, fps, seconds, flags: 'lanczos' }), N * 3, 'the original');
  const G = frames(input(generated, { w: W, h: H, fps, seconds, flags: 'lanczos', extra: sharpen }), N * 3, 'the generated video');
  // The generated person's edge: pulled in by one pixel, feathered (sigma 1.1), then the faint fringe dropped.
  const A = frames(['-i', matteGenerated, '-t', String(seconds), '-an', '-vf', `fps=${fps},scale=${W}:${H}:flags=bilinear,format=yuva444p,alphaextract,format=gray,erosion,gblur=sigma=1.1,lut=y='clip((val-20.4)/0.84\\,0\\,255)'`, '-pix_fmt', 'gray'], N, 'the generated cut-out');
  const M = frames(input(matteOriginal, { w, h, fps, seconds, alpha: true }), w * h, 'the original cut-out');
  const enc = encoder(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], 'the composite');
  const grain = { ...grainTile(8), amount: settings.grain, street: STREET_GRAIN };
  const coverFull = new Float32Array(N);
  let count = 0;
  try {
    for (;;) {
      const [o, g, a, m] = await Promise.all([O.next(), G.next(), A.next(), M.next()]);
      if (o.done || g.done || a.done || m.done) break;
      const masks = frameMasks({ Oh: half(o.value, W, H), Ah: m.value, plate, w, h });
      double(masks.cover, w, h, coverFull);
      const frame = Buffer.allocUnsafe(N * 3);
      const r = () => Math.floor(grain.rnd() * grain.size);
      blendFrame({ O: o.value, G: g.value, A: a.value, cover: coverFull, plateFull, gain: masks.gain, out: new Uint8ClampedArray(frame.buffer, frame.byteOffset, frame.length), W, H,
        grain, ox: r(), oy: r(), ox2: r(), oy2: r() });
      await enc.write(frame);
      count += 1;
      if (count % 30 === 0) onStage(`putting him on the original street: ${Math.round(count / fps)} s of ${Math.round(seconds)} s`);
      await yieldNow();
    }
    await enc.end();
  } catch (e) { enc.kill(); throw e; } finally { await Promise.all([O.return?.(), G.return?.(), A.return?.(), M.return?.()]); }
  if (!count) throw new Error('No frame was made: the videos could not be read together.');
  return { frames: count, plate_holes_pct: holes, plate_samples: K, settings };
}

// ---------------------------------------------------------------- the checks (free)
// At half size, on the street (where neither person is, with a margin) and where the original person was:
// - leaks: pixels of the original person still showing where the generated one does not cover them (the result is
//   clearly not street and closer to the original frame, or it is the original's non-street pixel); a frame counts
//   from 20 of them;
// - street: the mean difference from the original on the street, 0-255;
// - flicker: the mean change of the street from one frame to the next, for the original, the result without the step
//   (`without`) and with it.
export async function measure({ original, result, without = null, matteOriginal, matteGenerated, plate: clean, width: W, height: H, fps, seconds }) {
  const w = W >> 1;
  const h = H >> 1;
  const n = w * h;
  const { plate } = clean;
  const open = (file, alpha = false) => frames(input(file, { w, h, fps, seconds, alpha, flags: 'area' }), alpha ? n : n * 3, path.basename(file));
  const streams = { O: open(original), R: open(result), Ao: open(matteOriginal, true), Ag: open(matteGenerated, true), ...(without ? { B: open(without) } : {}) };
  const keys = Object.keys(streams);
  const prev = {};
  const stats = { frames: 0, leakFrames: 0, leakMax: 0, streetSum: 0, streetN: 0, flick: { O: [0, 0], R: [0, 0], B: [0, 0] } };
  let prevStreet = null;
  try {
    for (;;) {
      const got = await Promise.all(keys.map(k => streams[k].next()));
      if (got.some(g => g.done)) break;
      const f = Object.fromEntries(keys.map((k, i) => [k, Uint8Array.from(got[i].value)]));
      const po = new Uint8Array(n);
      const pg = new Uint8Array(n);
      for (let i = 0; i < n; i += 1) { po[i] = f.Ao[i] > 25 ? 1 : 0; pg[i] = f.Ag[i] > 25 ? 1 : 0; }
      const either = new Uint8Array(n);
      for (let i = 0; i < n; i += 1) either[i] = po[i] | pg[i];
      const people = dilate(either, w, h, 8);
      const zone = erode(po, w, h, 2);
      const covered = dilate(pg, w, h, 6);
      let leaks = 0;
      for (let i = 0; i < n; i += 1) {
        const j = i * 3;
        if (!people[i]) {
          stats.streetSum += (Math.abs(f.R[j] - f.O[j]) + Math.abs(f.R[j + 1] - f.O[j + 1]) + Math.abs(f.R[j + 2] - f.O[j + 2])) / 3;
          stats.streetN += 1;
        }
        if (zone[i] && !covered[i]) {
          // The result shows the original person: it is clearly not street and closer to the original than to the
          // street, or the original pixel is clearly not street and the result is that pixel.
          const most = (x, y) => Math.max(Math.abs(x[j] - y[j]), Math.abs(x[j + 1] - y[j + 1]), Math.abs(x[j + 2] - y[j + 2]));
          const toPlate = Math.abs(f.R[j] - plate[j]) + Math.abs(f.R[j + 1] - plate[j + 1]) + Math.abs(f.R[j + 2] - plate[j + 2]);
          const toOrig = Math.abs(f.R[j] - f.O[j]) + Math.abs(f.R[j + 1] - f.O[j + 1]) + Math.abs(f.R[j + 2] - f.O[j + 2]);
          if ((most(f.R, plate) > 40 && toOrig < toPlate) || (most(f.O, plate) > 40 && most(f.R, f.O) < 12)) leaks += 1;
        }
      }
      if (leaks >= 20) stats.leakFrames += 1;
      stats.leakMax = Math.max(stats.leakMax, leaks);
      const street = new Uint8Array(n);
      for (let i = 0; i < n; i += 1) street[i] = people[i] ? 0 : 1;
      if (prevStreet) {
        for (const k of ['O', 'R', 'B']) {
          if (!f[k]) continue;
          let s = 0;
          let c = 0;
          for (let i = 0; i < n; i += 1) {
            if (!street[i] || !prevStreet[i]) continue;
            const j = i * 3;
            s += Math.abs((f[k][j] + f[k][j + 1] + f[k][j + 2]) - (prev[k][j] + prev[k][j + 1] + prev[k][j + 2])) / 3;
            c += 1;
          }
          stats.flick[k][0] += c ? s / c : 0;
          stats.flick[k][1] += 1;
        }
      }
      for (const k of ['O', 'R', 'B']) if (f[k]) prev[k] = f[k];
      prevStreet = street;
      stats.frames += 1;
      await yieldNow();
    }
  } finally { await Promise.all(keys.map(k => streams[k].return?.())); }
  const r2 = x => Math.round(x * 100) / 100;
  const fl = k => (stats.flick[k][1] ? r2(stats.flick[k][0] / stats.flick[k][1]) : null);
  return { frames: stats.frames, leak_frames: stats.leakFrames, leak_max_px: stats.leakMax, street_diff: r2(stats.streetN ? stats.streetSum / stats.streetN : 0),
    flicker: { original: fl('O'), without: without ? fl('B') : null, with: fl('R') } };
}
