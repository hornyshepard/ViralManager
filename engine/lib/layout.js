// The layout pre-flight, v1 (production plan step 0.4, the owner's yes of 7 Oct 2026): where the words and the team's
// pictures land, read from the plan before any paid build and shown on every piece's page. Each finding is a technical
// quality hint with a suggested fix. Nothing here blocks: the team can use it anyway. Free and local.
// It looks at:
// - TikTok's own interface over the video: its header (the top 10%), its caption and bottom bar (the bottom 22%) and its
//   buttons on the right (the right 14%, from a third of the height down, where the buttons are);
// - words over a face (found with macOS Vision, free and on this machine; skipped where it is not available) and words
//   over one of the team's pictures (a card, a sticker, a logo);
// - a paid AI shot hidden under a full-frame cut-in of the team's material;
// - the same words twice: in the beats and in the words placed on the picture, or in beats one after another.
// Found on real pieces (vetto-production board, 6 Oct 2026): #25 had its hook four times in a row and once more as a
// layer, GIFs over its paid shots from 0 to 7.2 s and a layer under TikTok's header; #22 had the hook over a face.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { FRAMES, CANVAS, wrap, layerFrame } from './hypit-source.js';
import { CUE } from './voice.js';
import { lookOf, look as lookNamed, widthOf } from './text-looks.js';
import { bin } from './videopack.js';

export const ZONES = { top: 10, bottom: 78, right: 86, rightFrom: 33 };
const SLACK = 0.5;          // % of the canvas: closer than this is not reported
const MIN_OVERLAP = 0.3;    // seconds on screen together before two things count as overlapping
const COVERED = 0.8;        // share of a paid shot hidden under the team's material before it is reported
const r1 = x => Math.round(x * 10) / 10;
const secs = (a, b) => `${r1(a)}-${r1(b)} s`;
const together = (a, b) => Math.min(a.end, b.end) - Math.max(a.start, b.start);
const meets = (a, b, pad = 0) => a.left < b.right - pad && b.left < a.right - pad && a.top < b.bottom - pad && b.top < a.bottom - pad;
const quote = s => `"${String(s).replace(/\s+/g, ' ').trim().slice(0, 60)}${String(s).trim().length > 60 ? '…' : ''}"`;
// Words compared by what they say: letters and digits, in lower case.
const said = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

// Where a text set in a frame really sits: the lines it breaks into, centred in the frame as Hypit draws them, with the
// outline around them and, for the end card, its box.
export function textBox(text, frame, part, { padX = 0, padY = 0 } = {}) {
  const size = CANVAS.width * part.size;
  const rows = wrap(text, part.room, part.face);
  const stroke = part.stroke?.width || 0;
  const w = Math.max(0, ...rows.map(r => widthOf(r, part.face))) * size + 2 * (stroke + padX);
  const h = rows.length * size * part.lineHeight + 2 * (stroke + padY);
  const cx = ((frame.left + frame.right) / 200) * CANVAS.width;
  const cy = ((frame.top + frame.bottom) / 200) * CANVAS.height;
  return { left: r1(((cx - w / 2) / CANVAS.width) * 100), right: r1(((cx + w / 2) / CANVAS.width) * 100),
    top: r1(((cy - h / 2) / CANVAS.height) * 100), bottom: r1(((cy + h / 2) / CANVAS.height) * 100) };
}

// The widest group of words a spoken caption shows at once: the groups follow lib/voice.js cues (at most CUE.words words
// and CUE.chars characters), split here from the line's text because the words' times exist only once the voice is made.
function widestCue(text, look) {
  const groups = [];
  let cur = [];
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
    if (cur.length && (cur.length >= CUE.words || [...cur, w].join(' ').length > CUE.chars)) { groups.push(cur.join(' ')); cur = []; }
    cur.push(w);
    if (/[.!?,;:]$/.test(w)) { groups.push(cur.join(' ')); cur = []; }
  }
  if (cur.length) groups.push(cur.join(' '));
  return groups.reduce((a, g) => (widthOf(g, look.spoken.face) > widthOf(a, look.spoken.face) ? g : a), '');
}

// The plan of a piece: its words and pictures with their places and times, from what the Sources are written from.
// `beats` and `end` are textLayers' (lib/hypit-source.js), `layers` the team's material, `shots` a shot list's shots
// with their price (`usd`), `look` the piece's text look. `spoken` are the voice lines ({ text, start, end }) of a piece
// with a voice: their captions sit in the fixed spoken frame (62-74% of the height), where the frames often put a face.
export function planOf({ beats = [], end = null, layers = [], shots = [], spoken = [], look = 'tiktok-classic' } = {}) {
  const piece = lookOf(look);
  const texts = beats.map((b, i) => {
    const L = lookNamed(b.look ?? piece);
    const caption = b.style === 'caption';
    return { label: `beat ${i + 1}`, n: i + 1, kind: 'beat', text: b.text, start: b.start, end: b.end,
      box: textBox(b.text, caption ? FRAMES.caption : FRAMES.beat, caption ? L.caption : L.beat) };
  });
  if (end) {
    const E = lookNamed(piece).end;
    const [px, py] = String(E.box?.padding || '0 0').split(/\s+/).map(Number);
    texts.push({ label: 'the end line', kind: 'end', text: end.text, start: end.start, end: end.end, box: textBox(end.text, FRAMES.end, E, { padX: px || 0, padY: py || 0 }) });
  }
  const L = lookNamed(piece);
  spoken.forEach((v, i) => {
    const cue = widestCue(v.text, L);
    if (cue && v.end > v.start) texts.push({ label: `the captions of voice line ${i + 1}`, kind: 'spoken', text: v.text, start: v.start, end: v.end, box: textBox(cue, FRAMES.spoken, L.spoken) });
  });
  const pictures = [];
  layers.forEach((l, i) => {
    const name = l.ref || `layer ${i + 1}`;
    if (l.kind === 'audio') return;
    if (l.kind === 'text') {
      texts.push({ label: `the words ${quote(l.text)} (${name})`, kind: 'layer', text: l.text, start: l.start, end: l.end, box: layerFrame(l), over: l.over || null });
      return;
    }
    const box = layerFrame(l);
    const area = ((box.right - box.left) * (box.bottom - box.top)) / 10000;
    const file = String(l.name || '');
    pictures.push({ label: `${name}${file ? ` (${file.length > 28 ? `${file.slice(0, 25)}…` : file})` : ''}`, ref: name, kind: l.kind, file: l.file || null, width: l.width, height: l.height,
      style: l.style, start: l.start, end: l.end, box, full: (l.position === 'full' && !l.box) || area >= 0.9 });
  });
  return { texts, pictures, shots };
}

// The findings: [{ check, what, fix }]. `faces` are [{ box, start, end, where }] in % of the canvas.
export function check(plan, { faces = [] } = {}) {
  const out = [];
  const add = (check, what, fix) => out.push({ check, what, fix });
  // TikTok's interface.
  const zones = (label, box, start, end) => {
    const at = `${label}, ${secs(start, end)}`;
    if (box.top < ZONES.top - SLACK) add('zone', `TikTok's header (the top ${ZONES.top}% of the screen) covers ${at}.`, `Move it down to start below ${ZONES.top}%.`);
    if (box.bottom > ZONES.bottom + SLACK) add('zone', `TikTok's caption and bottom bar (the bottom ${100 - ZONES.bottom}% of the screen) cover ${at}.`, `Move it up to end above ${ZONES.bottom}%.`);
    if (box.right > ZONES.right + SLACK && box.bottom > ZONES.rightFrom) add('zone', `TikTok's buttons on the right (the right ${100 - ZONES.right}% of the screen) cover ${at}.`, `Keep it left of ${ZONES.right}% of the width, or above ${ZONES.rightFrom}% of the height.`);
  };
  for (const t of plan.texts) zones(t.label, t.box, t.start, t.end);
  for (const p of plan.pictures.filter(x => !x.full)) zones(p.label, p.box, p.start, p.end);

  // Words over a face, and over one of the team's pictures (a face in one of them is said once, as a face).
  for (const t of plan.texts) {
    const face = faces.find(f => together(t, f) >= MIN_OVERLAP && meets(t.box, f.box, SLACK));
    if (face) add('face', `${upper(t.label)} and a face in ${face.where || 'the picture'} overlap, ${secs(Math.max(t.start, face.start), Math.min(t.end, face.end))}.`,
      t.kind === 'layer' ? 'Move the words, or the picture with the face.'
        : t.kind === 'spoken' ? `The spoken captions stay at ${FRAMES.spoken.top}-${FRAMES.spoken.bottom}% of the height: put the face higher in that shot, or pick a moment or a picture where the face is elsewhere.`
          : 'Move the words lower in the frame, or pick a moment or a picture where the face is elsewhere.');
    for (const p of unique(plan.pictures.filter(x => !x.full && x.label !== face?.where))) {
      if (together(t, p) >= MIN_OVERLAP && meets(t.box, p.box, SLACK)) {
        add('layer', `${upper(t.label)} and ${p.label} overlap, ${secs(Math.max(t.start, p.start), Math.min(t.end, p.end))}: the words cover part of the picture.`,
          `Move ${p.ref} lower or to the other side, or make it smaller.`);
      }
    }
  }

  // Paid shots hidden under the team's material.
  const fulls = plan.pictures.filter(p => p.full);
  for (const [i, s] of (plan.shots || []).entries()) {
    const len = s.end - s.start;
    if (!(len > 0)) continue;
    const hidden = fulls.reduce((a, p) => a + Math.max(0, together(s, p)), 0);
    if (hidden >= COVERED * len) {
      const by = [...new Set(fulls.filter(p => together(s, p) > 0).map(p => p.label))].join(' and ');
      add('covered', `AI shot ${i + 1} (${secs(s.start, s.end)}${s.usd ? `, about $${s.usd.toFixed(2)}` : ''}) is hidden under ${by} for ${r1(Math.min(hidden, len))} of its ${r1(len)} s.`,
        `Shorten the cut-in or make it a card, or take shot ${i + 1} out of the shot list${s.usd ? ` (saves about $${s.usd.toFixed(2)})` : ''}.`);
    }
  }

  // The same words twice.
  const beats = plan.texts.filter(t => t.kind === 'beat');
  for (let i = 0; i < beats.length;) {
    let j = i;
    while (j + 1 < beats.length && said(beats[j + 1].text) && said(beats[j + 1].text) === said(beats[i].text)) j++;
    if (j > i) add('repeat', `Beats ${beats[i].n}-${beats[j].n} show the same words, ${quote(beats[i].text)}, one after another (${secs(beats[i].start, beats[j].end)}).`,
      `Make it one beat from ${r1(beats[i].start)} to ${r1(beats[j].end)} s, or change the words of the others.`);
    i = j + 1;
  }
  const once = new Set();
  for (const t of plan.texts.filter(x => x.kind !== 'layer' && x.kind !== 'spoken')) {
    for (const l of plan.texts.filter(x => x.kind === 'layer')) {
      const [a, b] = [said(t.text), said(l.text)];
      const [short, long] = a.length <= b.length ? [a, b] : [b, a];
      if (!short || short.split(' ').length < 3 || !long.includes(short)) continue;
      const key = `${said(t.text)}|${l.label}`;
      if (once.has(key)) continue;
      once.add(key);
      add('twice', `The same words are on screen twice: ${t.label} and ${l.label}.`, 'Keep one of them: take the beat out, or the words on the picture.');
    }
  }
  return out;
}
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
// The same file placed twice at the same place and time counts once.
const unique = pics => pics.filter((p, i) => pics.findIndex(q => q.label === p.label && q.start === p.start && JSON.stringify(q.box) === JSON.stringify(p.box)) === i);

// ---------------------------------------------------------------- faces (macOS Vision, free, on this machine)
// Vision's face rectangles through JavaScript for Automation: [{ x, y, w, h }] as shares of the picture, from its top left.
const JXA = `ObjC.import('Foundation'); ObjC.import('Vision');
function run(argv) {
  const handler = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(argv[0]), $.NSDictionary.dictionary);
  const req = $.VNDetectFaceRectanglesRequest.alloc.init;
  if (!handler.performRequestsError($.NSArray.arrayWithObject(req), Ref())) return '[]';
  const out = [];
  for (let i = 0; i < req.results.count; i++) { const b = req.results.objectAtIndex(i).boundingBox;
    out.push({ x: b.origin.x, y: 1 - b.origin.y - b.size.height, w: b.size.width, h: b.size.height }); }
  return JSON.stringify(out);
}`;
const sh = (cmd, args, timeout = 30000) => new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout },
  (err, stdout) => (err ? reject(err) : resolve(String(stdout)))));
export const faceCheckAvailable = () => process.platform === 'darwin' && Boolean(bin('osascript'));
const visionFaces = async file => {
  try { return JSON.parse((await sh('osascript', ['-l', 'JavaScript', '-e', JXA, file])).trim() || '[]'); } catch { return []; }
};
let detector = visionFaces;
// Tests replace the detector; null restores Vision.
export const setFaceDetector = fn => { detector = fn || visionFaces; };
export const canFindFaces = () => detector !== visionFaces || faceCheckAvailable();

// The faces in a picture, or in a video at `at` seconds, kept by file, size, time and date so a page shows them at once
// the second time.
const cache = new Map();
export async function facesIn(file, { at = null } = {}) {
  if (!file || !fs.existsSync(file) || !canFindFaces()) return [];
  const st = fs.statSync(file);
  const key = `${file}|${st.size}|${st.mtimeMs}|${at}`;
  if (cache.has(key)) return cache.get(key);
  let found = [];
  if (at === null) found = await detector(file);
  else {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-faces-'));
    try {
      const png = path.join(tmp, 'frame.png');
      await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', String(Math.max(0, at)), '-i', file, '-frames:v', '1', '-vf', 'scale=540:-2', png], 60000);
      found = fs.existsSync(png) ? await detector(png) : [];
    } catch { found = []; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  if (cache.size > 500) cache.clear();
  cache.set(key, found);
  return found;
}

// A face found in a picture of `w`×`h`, placed in `frame` (% of the canvas) with `fit` (cover or contain, as Hypit draws
// it), as a box in % of the canvas.
export function placeFace(face, { w, h }, frame, fit = 'cover') {
  const fw = ((frame.right - frame.left) / 100) * CANVAS.width;
  const fh = ((frame.bottom - frame.top) / 100) * CANVAS.height;
  const k = (fit === 'contain' ? Math.min : Math.max)(fw / (w || fw), fh / (h || fh));
  const [dw, dh] = [(w || fw) * k, (h || fh) * k];
  const x0 = (frame.left / 100) * CANVAS.width + (fw - dw) / 2;
  const y0 = (frame.top / 100) * CANVAS.height + (fh - dh) / 2;
  const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return { left: r1(clip(((x0 + face.x * dw) / CANVAS.width) * 100, frame.left, frame.right)),
    right: r1(clip(((x0 + (face.x + face.w) * dw) / CANVAS.width) * 100, frame.left, frame.right)),
    top: r1(clip(((y0 + face.y * dh) / CANVAS.height) * 100, frame.top, frame.bottom)),
    bottom: r1(clip(((y0 + (face.y + face.h) * dh) / CANVAS.height) * 100, frame.top, frame.bottom)) };
}
