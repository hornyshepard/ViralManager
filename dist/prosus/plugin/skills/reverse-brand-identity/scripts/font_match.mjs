#!/usr/bin/env node
// Which font is in the pictures? For every text line the OCR found (visual/measure/ocr.jsonl, from
// measure_layout.py --ocr), render the same words in each candidate font inside headless Chrome (it reads woff2),
// and compare the ink shapes. Candidates: the site's own font files (corpus/site/fonts), the free fonts in
// your work folder's fonts/, and any folder given with --fonts.
//   node font_match.mjs <B> [--fonts dir] [--max-lines 400]  -> <B>/visual/measure/fonts.json
// Works on flat designed pieces (posts, ads, site graphics); text photographed on objects or rotated rarely matches, judge those by eye. A low best score on a flat piece means the font is none of the candidates: identify it by eye and by the
// detective's sources, then put its file in corpus/site/fonts/ and run again.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.VETTO_HOME || path.join(process.env.HOME || '.', 'Vetto'));   // your work folder; playwright-core in its external/design-tools
const require = createRequire(path.join(ROOT, 'external/design-tools/package.json'));
const { chromium } = require('playwright-core');
const args = process.argv.slice(2);
const B = path.resolve(args[0] || '');
const opt = (k, d) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : d; };
const MAXL = +opt('--max-lines', 400);

const manifest = fs.readFileSync(path.join(B, 'corpus/manifest.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const byId = Object.fromEntries(manifest.map(r => [r.id, r]));
const ocrFile = path.join(B, 'visual/measure/ocr.jsonl');
if (!fs.existsSync(ocrFile)) { console.error('run measure_layout.py <B> --ocr first'); process.exit(1); }
const lines = fs.readFileSync(ocrFile, 'utf8').split('\n').filter(Boolean).map(JSON.parse)
  .filter(l => !l.none && l.text && l.text.replace(/\s/g, '').length >= 4 && (l.conf ?? 1) > 0.5 && l.h >= 18 && byId[l.id] && !byId[l.id].holdout)
  .sort((a, b) => b.h - a.h).slice(0, MAXL);

const dirs = [path.join(B, 'corpus/site/fonts'), path.join(ROOT, 'fonts'), opt('--fonts', null)].filter(d => d && fs.existsSync(d));
const cands = [];
for (const d of dirs) for (const f of fs.readdirSync(d)) if (/\.(woff2?|ttf|otf)$/i.test(f)) cands.push({ name: f.replace(/\.(woff2?|ttf|otf)$/i, ''), url: pathToFileURL(path.join(d, f)).href, from: path.relative(ROOT, d) });
console.log(`${lines.length} text lines, ${cands.length} candidate fonts`);

const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(B, 'corpus/manifest.jsonl')).href);
const loaded = await page.evaluate(async cands => {
  const ok = [];
  for (const [i, c] of cands.entries()) { try { const f = new FontFace('c' + i, `url(${c.url})`); await f.load(); document.fonts.add(f); ok.push(i); } catch {} }
  return ok;
}, cands);
const fonts = loaded.map(i => ({ ...cands[i], css: 'c' + i }));
console.log(`${fonts.length} fonts loaded`);

const results = [];
for (const l of lines) {
  const r = byId[l.id];
  const src = pathToFileURL(path.join(B, r.file)).href;
  const res = await page.evaluate(async ({ src, l, fonts }) => {
    const img = new Image(); img.src = src; await img.decode();
    const H = 64, pad = Math.round(l.h * 0.15);
    const sx = Math.max(0, l.x - pad), sy = Math.max(0, l.y - pad), sw = Math.min(img.width - sx, l.w + 2 * pad), sh = Math.min(img.height - sy, l.h + 2 * pad);
    const ink = (ctx, w, h, invert) => {                       // binary mask of the minority (ink) class
      const d = ctx.getImageData(0, 0, w, h).data; const lum = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) lum[i] = 0.2126 * d[4 * i] + 0.7152 * d[4 * i + 1] + 0.0722 * d[4 * i + 2];
      const sorted = Float32Array.from(lum).sort(); const t = (sorted[Math.floor(w * h * 0.1)] + sorted[Math.floor(w * h * 0.9)]) / 2;
      let dark = 0; for (const v of lum) if (v < t) dark++;
      const darkInk = invert === undefined ? dark < w * h / 2 : !invert;
      const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = darkInk ? lum[i] < t : lum[i] >= t; return m;
    };
    const bbox = (m, w, h) => { let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1, y1 }; };
    const norm = (m, w, h, bb, outH) => {                       // crop to ink, scale to outH keeping aspect
      const bw = bb.x1 - bb.x0 + 1, bh = bb.y1 - bb.y0 + 1, outW = Math.max(1, Math.round(bw * outH / bh)); const o = new Uint8Array(outW * outH);
      for (let y = 0; y < outH; y++) for (let x = 0; x < outW; x++) o[y * outW + x] = m[(bb.y0 + Math.floor(y * bh / outH)) * w + bb.x0 + Math.floor(x * bw / outW)];
      return { m: o, w: outW, h: outH };
    };
    const c1 = document.createElement('canvas'); const s = H / sh; c1.width = Math.max(1, Math.round(sw * s)); c1.height = H;
    const x1 = c1.getContext('2d', { willReadFrequently: true }); x1.drawImage(img, sx, sy, sw, sh, 0, 0, c1.width, H);
    const m1 = ink(x1, c1.width, H); const b1 = bbox(m1, c1.width, H); if (!b1) return null;
    const A = norm(m1, c1.width, H, b1, 48);
    const scores = [];
    for (const f of fonts) {
      const c2 = document.createElement('canvas'); c2.width = Math.max(64, Math.round(c1.width * 2)); c2.height = H * 2;
      const x2 = c2.getContext('2d', { willReadFrequently: true }); x2.fillStyle = '#fff'; x2.fillRect(0, 0, c2.width, c2.height);
      x2.fillStyle = '#000'; x2.font = `${H}px ${f.css}`; x2.textBaseline = 'middle'; x2.fillText(l.text, 4, H);
      const m2 = ink(x2, c2.width, c2.height, false); const b2 = bbox(m2, c2.width, c2.height); if (!b2) continue;
      const Bm = norm(m2, c2.width, c2.height, b2, 48);
      const w = Math.min(A.w, Bm.w); let inter = 0, uni = 0;
      for (let y = 0; y < 48; y++) for (let x = 0; x < Math.max(A.w, Bm.w); x++) { const a = x < A.w && A.m[y * A.w + x], b = x < Bm.w && Bm.m[y * Bm.w + x]; if (a && b) inter++; if (a || b) uni++; }
      const widthRatio = Math.min(A.w, Bm.w) / Math.max(A.w, Bm.w);
      scores.push({ font: f.name, iou: inter / Math.max(uni, 1), widthRatio, score: (inter / Math.max(uni, 1)) * Math.sqrt(widthRatio) });
    }
    return scores.sort((a, b) => b.score - a.score).slice(0, 3);
  }, { src, l, fonts }).catch(() => null);
  if (res && res.length) results.push({ id: l.id, text: l.text, h: l.h, best: res[0], next: res.slice(1) });
}
await browser.close();

const wins = {};
for (const r of results) { const f = r.best.font; wins[f] ??= { lines: 0, pieces: new Set(), scores: [] }; wins[f].lines++; wins[f].pieces.add(r.id); wins[f].scores.push(r.best.score); }
const ranking = Object.entries(wins).map(([font, w]) => ({ font, lines: w.lines, pieces: w.pieces.size, median_score: +w.scores.sort((a, b) => a - b)[Math.floor(w.scores.length / 2)].toFixed(3) }))
  .sort((a, b) => b.lines - a.lines);
const weak = results.filter(r => r.best.score < 0.45);
fs.mkdirSync(path.join(B, 'visual/measure'), { recursive: true });
fs.writeFileSync(path.join(B, 'visual/measure/fonts.json'), JSON.stringify({ candidates: fonts.map(f => ({ name: f.name, from: f.from })), ranking,
  weak_lines: weak.length, note: 'score = ink overlap (IoU) x sqrt(width ratio). Above ~0.6 = very likely the same font; under 0.45 = probably a font we do not have.', lines: results }, null, 1));
console.log('font ranking (lines won, pieces, median score):');
for (const r of ranking.slice(0, 10)) console.log(`  ${r.font}: ${r.lines} lines, ${r.pieces} pieces, ${r.median_score}`);
console.log(`${weak.length} of ${results.length} lines match no candidate well (<0.45): look at them by eye.`);
