// "Put our character in" (.claude/board/propunere-2026-10-11-personaje.md, step 2): one of our characters (lib/characters.js)
// takes the place of a person in a video or a photo, and everything else stays as it was. What the team does today by hand
// with the character-swap skill (~/.claude/skills/character-swap, 8-9 Oct 2026), in the platform:
// 1. The source: a Radar save (its original video), a clip the team sent (/footage), a piece's own footage, or an upload.
//    The team picks the character, writes what it wants, and says whether a real person is in it (a tick, on by default).
// 2. Claude reads the source (six frames, or the photo) and the request and writes the instructions (lib/prompts/production.js
//    writeSwap): whom he replaces, the scene, the pose of his first frame, the framing, the light. The model prompts are
//    composed here with the skill's lessons, so none is left out: "from the very first frame", the exact outfit, the face
//    described, the camera distance and "whole body visible down to the sneakers", no camera position in the scene.
// 3. The route, picked here, with its cost said before the click:
//    - a video with a real person: by default `kling`, Kling 3 Omni on Replicate (15 Oct 2026): the video itself is the base
//      that is edited, so the camera, the moves and the place stay, and his approved pictures say who he is. No anchor
//      picture: the anchor of swap 2 put him in a wider shot than the original and Pruna then followed the anchor, not the
//      moves. Pruna on Cloudflare at 720p stays as a choice: `animate` (an anchor picture first, seen and approved, then the
//      video animated from it) or `replace` (from his approved pictures, in one call). Pruna's video goes inline while the
//      whole request stays under about 1.75 MiB, else as a temporary URL on PUBLIC_BASE_URL, deleted after the call.
//    - a video with no real person (a game, an animation): Seedance 2.0 Mini with the video as a reference, in parts of at
//      most 10 s, his approved pictures as references, ByteDance's virtual-avatar route.
//    - a photo or a frame: Nano Banana Pro, as swap_frame.py.
//    A video with cuts is made in parts, one for each shot (11 Oct: in one call over a cut, the second dancer kept his
//    own shirt and watch): each part is its own call that says "from the very first frame" with the whole outfit, an
//    animate part gets its own anchor picture, and the parts are joined back with the original sound from t=0. The
//    estimate shows the parts and their cost. The video models get the short form of his sheet (characters.describeShort),
//    the pictures the full one; every person becomes him unless Claude says only one does.
//    A provider that refuses (Seedance refuses any video with a real person) gets a plain message and the right route.
//    The filters are never worked around: no masking, no blurring, no `disable_safety_checker`.
// 4. The money goes through the guards of every paid build: the approver approves with their own password, the production cap
//    ($30 a month, ENGINE_PRODUCE_MONTHLY_USD; a cap of its own for the characters is not decided yet) counts every call
//    (lib/spend.js), and no Cloudflare key means no button. Nothing paid is paid twice: the anchor and each Seedance part
//    that came back are kept for the next try.
// 5. After the video: the original sound back from t=0, checked for alignment (motion energy); upscaled here to 1080 wide;
//    -14 LUFS; checked (black bars, the first frames still in the old clothes, the usual video checks) and put next to
//    the original; a manifest with is_ai: true and human_review: pending. "Make a piece from it" sends it down the upload
//    path, marked AI, with the AI label ticked by default.
// 6. "Real background" (optional, after a finished video, lib/real-background.js): the original street or room is kept and
//    only the generated character goes over it, as on Noah's dance by hand (11 Oct). A free check first: with a moving
//    camera it is not offered, and the page says why. Two cut-outs (bria, about $0.0225 a second each; the original's is
//    kept for the next try, like the anchor), then a local composite. The first result stays: the team gets both and a
//    side-by-side, and chooses. Nothing is hidden from a model: it composes here, after the generation.
// The paid calls go to Cloudflare (Nano Banana, Pruna, Seedance) and to Replicate (Kling) from here, not through Hypit: its
// Provider has no Pruna and no reference video yet, and the temporary URL is the engine's own. The provider is replaceable
// (setProvider): the tests and the preview pay nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { DATA_DIR, config } from './config.js';
import { brandFile, brandFileForRead } from './brand-files.js';
import { db, one, all, run, json, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as characters from './characters.js';
import * as realbg from './real-background.js';
import * as production from './production.js';
import * as footage from './footage.js';
import * as spend from './spend.js';
import * as router from './router.js';
import * as qa from './qa.js';
import * as loudness from './loudness.js';
import { bin, photoPostId } from './videopack.js';
import { writeSwap } from './prompts/production.js';
import { longPost } from '../../production/hypit/packages/provider-cloudflare/src/post.js';
import { NANO_RATIOS, SEEDANCE_RATIOS } from '../../production/hypit/packages/provider-cloudflare/src/support.js';

db.exec(`CREATE TABLE IF NOT EXISTS character_swaps (
  id INTEGER PRIMARY KEY, character_id TEXT NOT NULL, source_kind TEXT NOT NULL, source_ref TEXT, source_title TEXT,
  other_creator INTEGER NOT NULL DEFAULT 0, file TEXT, input TEXT, media TEXT, meta TEXT, cuts TEXT, prompt TEXT,
  real_person INTEGER NOT NULL DEFAULT 1, prefer TEXT, route TEXT, plan TEXT, status TEXT NOT NULL DEFAULT 'preparing', stage TEXT,
  error TEXT, suggest TEXT, estimate_usd REAL, paid_usd REAL NOT NULL DEFAULT 0, calls TEXT NOT NULL DEFAULT '[]', anchor TEXT,
  parts TEXT, raw TEXT, result TEXT, compare TEXT, start_strip TEXT, qa TEXT, manifest TEXT, production_id INTEGER,
  created_by INTEGER, approved_by INTEGER, approved_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
)`);
// The "Real background" step, as one JSON (backgroundOf): the camera check, the cut-outs kept, its status and result.
addColumn('character_swaps', 'background', 'TEXT');
const log = (...a) => console.log('[character]', ...a);
const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const sum = xs => r2(xs.reduce((a, x) => a + (Number(x) || 0), 0));
const hex = () => crypto.randomBytes(6).toString('hex');
const up = f => (f ? brandFileForRead('uploads', path.basename(f)) : null);

export const get = id => one('SELECT * FROM character_swaps WHERE id = ? AND brand_id = ?', Number(id), B());
export const forCharacter = id => all('SELECT * FROM character_swaps WHERE character_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 50', String(id), B());
export const forSource = (kind, ref) => all('SELECT * FROM character_swaps WHERE source_kind = ? AND source_ref = ? AND brand_id = ? ORDER BY id DESC LIMIT 10', kind, String(ref), B());

// ---------------------------------------------------------------- routes and money
// The models and rates of a swap, from the one model table through the router (lib/models.js, lib/router.js, PR 2):
// Nano Banana Pro a 2K picture; with a real person, Kling V3 Omni (measured on a Replicate bill, 14 Oct 2026) or the two
// Pruna modes, per second with the video as the base; with no real person, Seedance 2.0 Mini with the video as input
// (measured on the 60 s gameplay, 8 Oct 2026). Calls refused at validation appeared not to be billed.
const sec = (task, i = 0) => { const o = router.offer(task, { seconds: 1, input: 'video' }); return o[i]; };
export const MODELS = { nano: router.route('image.picture').model, kling: sec('video.swap_real').model, animate: sec('video.swap_real', 1).model,
  replace: sec('video.swap_real', 2).model, seedance: sec('video.swap_other').model };
export const RATES = { image: production.RATES.image, pruna: sec('video.swap_real', 1).usd, seedance: sec('video.swap_other').usd, kling: sec('video.swap_real').usd };
export const MAX_SECONDS = 15;          // what a swap keeps of a video, as an upload keeps (production.UPLOAD_MAX_SECONDS)
export const SEGMENT_MAX = 10;          // seconds per Seedance call: it takes 4-12; the gameplay went in parts of 6-11 s
export const KLING_MIN = 3;             // Kling takes a reference video of 3-10 s: a shorter part is held on its last frame, a longer one split
export const KLING_MAX = 10;
// The whole Pruna request with the video inline (video, pictures and prompt as JSON): 1.95 MiB went through, 2.04 MiB came
// back "Request size limit exceeded" (15 Oct; on 9 Oct about 6.5 MB still went). Above it the video goes as a URL.
export const INLINE_MAX_BYTES = Math.round(1.75 * 1024 * 1024);
const inlineBytes = (file, rest) => 4 * Math.ceil(sizeOf(file) / 3) + 'data:video/mp4;base64,'.length + Buffer.byteLength(JSON.stringify(rest));
export const ROUTES = {
  kling: { label: 'Kling 3 Omni, edits the original video', short: 'Kling 3 Omni', why: 'A real person is in the video: Kling edits the video itself, so the camera, the moves and the place stay as they are, and he takes the person\'s place from his approved pictures. No first frame to check.' },
  animate: { label: 'Pruna animate, from an anchor picture', short: 'Pruna animate', why: 'A real person is in the video: first one picture of this scene with him in it, which you check, then the video moves it like the original. His face stays steadiest this way.' },
  replace: { label: 'Pruna replace, from his pictures', short: 'Pruna replace', why: 'A real person is in the video: the video is made in one call from his approved pictures. The moves follow tightly; the face can drift.' },
  seedance: { label: 'Seedance 2.0 Mini, with the video as a reference', short: 'Seedance', why: 'No real person in the video (a game or an animation): Seedance remakes it with him, in parts of at most 10 s.' },
  photo: { label: 'Nano Banana Pro', short: 'Nano Banana', why: 'A photo or a frame: one picture, everything else kept.' },
};
export function routeFor({ media, realPerson, prefer = null }) {
  if (media === 'photo') return 'photo';
  if (!realPerson) return 'seedance';
  return PRUNA_CHOICES.includes(prefer) ? prefer : 'kling';
}
// What the team can pick instead of Kling for a real person: the two Pruna modes.
export const PRUNA_CHOICES = ['animate', 'replace'];
// A Seedance part bills whole seconds, 4 at least, 12 at most; a Kling part 3 at least, 10 at most.
const billedOf = len => Math.min(12, Math.max(4, Math.ceil(len - 1e-9)));
const klingBilledOf = len => Math.min(KLING_MAX, Math.max(KLING_MIN, Math.ceil(len - 1e-9)));
const r3 = x => Math.round(x * 1000) / 1000;
// The level most of the frames around stay under (the 80th percentile): a clip with every frame doubled scores high and
// low by turns, and against its median every moving frame looked like a cut (a test pan, 11 Oct).
const upper = xs => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * 0.8))] : 0; };

// ---------------------------------------------------------------- cuts and parts
// The cuts of a video, from ffmpeg's scene score of every frame (0 the same picture, 1 nothing in common): a cut is a frame
// whose score jumps against the frames around it. A fixed threshold (0.3) missed all three cuts of the GTA dance of 11 Oct
// (0.17-0.21 on the same dark skyline, against about 0.005 around them), so the clip went as one call over the cuts and the
// second dancer kept his own shirt and watch. A cut here: 0.4 or more and twice its surroundings, or 0.1 or more, four
// times its surroundings and 0.08 above them; the highest within 0.3 s. Its surroundings: the 12 frames on each side,
// without the two next to it (upper). Measured on 11 Oct: the 3 cuts of the GTA clip and the 17 of its 60 s original, a
// cut between two colours, a time-lapse jump in a Radar save; none on 8 other Radar saves (fixed camera, fast dancing that
// scores 0.2-0.3 on every frame), a test pattern or a pan. A slow dissolve has no jump: not found.
// A cut is given as the moment between the last frame before it and the first after it, so a part cut there starts on
// the new shot's first frame.
export function findCuts(rows, { strong = 0.4, floor = 0.1, ratio = 4, margin = 0.08, win = 12, gap = 0.3 } = {}) {
  const out = [];
  for (let i = 1; i < rows.length; i += 1) {
    const { t, s } = rows[i];
    if (s < floor) continue;
    const near = [];
    for (let j = Math.max(0, i - win); j <= Math.min(rows.length - 1, i + win); j += 1) if (Math.abs(j - i) > 1) near.push(rows[j].s);
    const base = upper(near);
    let peak = true;
    for (let j = i - 1; j >= 0 && t - rows[j].t <= gap; j -= 1) if (rows[j].s >= s) peak = false;
    for (let j = i + 1; j < rows.length && rows[j].t - t <= gap; j += 1) if (rows[j].s > s) peak = false;
    if (peak && ((s >= strong && s >= 2 * base) || (s >= ratio * base && s >= base + margin))) out.push(r3((rows[i - 1].t + t) / 2));
  }
  return out;
}
// ffmpeg's metadata print: "frame:N pts:P pts_time:T" then "lavfi.scene_score=S", per frame.
export function parseScores(text) {
  const rows = [];
  let t = null;
  for (const line of String(text).split('\n')) {
    const m = /pts_time:(-?[\d.]+)/.exec(line);
    if (m) t = Number(m[1]);
    const s = /lavfi\.scene_score=([\d.]+)/.exec(line);
    if (s && t !== null) rows.push({ t, s: Number(s[1]) });
  }
  return rows;
}
export async function detectCuts(file) {
  try {
    const { stdout } = await sh('ffmpeg', ['-nostdin', '-v', 'error', '-i', file, '-an', '-vf', "select='gte(scene,0)',metadata=print:key=lavfi.scene_score:file=-", '-f', 'null', '-'], { timeout: 300_000 });
    return findCuts(parseScores(stdout));
  } catch (e) { log('cuts', e.message); return []; }
}
// The parts a video is made in: one for each shot between its cuts, so every part is its own call and he wears the whole
// outfit "from the very first frame" after every cut. A shot under MIN_PIECE (a flash, the last half second) joins its
// shorter neighbour, and `joined` says so. For Seedance a shot over SEGMENT_MAX is split evenly (no cut in it to use).
// `billed`: Seedance whole seconds, 4 at least (a 2 s part bills 4); Pruna whole seconds, at the same rate as before.
export const MIN_PIECE = 1;
export function pieces(duration, cuts = [], { route = 'seedance' } = {}) {
  const d = r2(Math.min(Number(duration) || 0, MAX_SECONDS));
  const at = [...new Set((cuts || []).map(Number).filter(c => c > 0.05 && c < d - 0.05))].sort((a, b) => a - b);
  const shots = [0, ...at].map((start, k, list) => ({ start, end: k + 1 < list.length ? list[k + 1] : d }));
  const joined = [];
  for (;;) {
    const short = shots.length > 1 ? shots.map((s, k) => ({ k, len: s.end - s.start })).filter(x => x.len < MIN_PIECE).sort((a, b) => a.len - b.len)[0] : null;
    if (!short) break;
    const { k } = short;
    const len = x => x.end - x.start;
    const into = !shots[k - 1] ? k + 1 : !shots[k + 1] ? k - 1 : len(shots[k - 1]) <= len(shots[k + 1]) ? k - 1 : k + 1;
    joined.push({ at: into < k ? shots[k].start : shots[k].end, seconds: r2(short.len), side: into < k ? 'before' : 'after' });
    const a = Math.min(k, into);
    shots.splice(a, 2, { start: shots[a].start, end: shots[a + 1].end });
  }
  const out = [];
  for (const s of shots) {
    const len = s.end - s.start;
    const cap = route === 'seedance' ? SEGMENT_MAX : route === 'kling' ? KLING_MAX : 0;
    const n = cap ? Math.max(1, Math.ceil(len / cap - 1e-9)) : 1;
    for (let i = 0; i < n; i += 1) {
      const start = r3(s.start + (len * i) / n);
      const end = i + 1 === n ? s.end : r3(s.start + (len * (i + 1)) / n);
      out.push({ start, end, seconds: r2(end - start), billed: route === 'seedance' ? billedOf(end - start) : route === 'kling' ? klingBilledOf(end - start) : Math.ceil(end - start - 1e-9) });
    }
  }
  return { pieces: out, cuts: at, joined: joined.sort((x, y) => x.at - y.at) };
}
const piecesOf = s => pieces(Number(json(s?.meta, {})?.duration_kept) || 0, json(s?.cuts, []) || [], { route: s?.route });
const pruna = s => `${s} s × $${RATES.pruna.toFixed(2)}, Pruna at 720p`;
const range = p => `${r1(p.start)}-${r1(p.end)} s`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// What each step costs. `kept` are what earlier tries already paid for, not paid again: `anchor` (all the anchor pictures)
// or `anchors` (one flag a part), and `parts` by number. With cuts the lines say the parts; `pieces`, `cuts`, `joined` and
// `notes` give the same as data for the page.
export function estimate(route, { duration = 0, cuts = [], kept = {} } = {}) {
  const s = Math.ceil(Math.min(duration, MAX_SECONDS) - 1e-9);
  if (route === 'photo') return { usd: RATES.image, lines: [{ step: 'photo', what: 'the picture, Nano Banana Pro', usd: RATES.image }], pieces: [], cuts: [], joined: [], notes: [] };
  const split = pieces(duration, cuts, { route });
  const parts = split.pieces.map((p, k) => ({ ...p, kept: Boolean(kept.parts?.[k + 1]), anchor: route === 'animate' ? Boolean(kept.anchor || kept.anchors?.[k]) : undefined }));
  const many = parts.length > 1;
  const todo = parts.filter(p => !p.kept);
  const lines = [];
  if (route === 'animate' || route === 'replace') {
    const anchors = route === 'animate' ? parts.filter(p => !p.anchor).length : 0;
    if (anchors) lines.push({ step: 'anchor', what: many ? `${anchors === parts.length ? anchors : `${anchors} of ${parts.length}`} anchor pictures, one for each part, Nano Banana Pro` : 'the anchor picture, Nano Banana Pro', usd: anchors * RATES.image });
    if (todo.length) {
      const secs = todo.map(p => p.billed);
      lines.push({ step: 'video', what: many ? `the video in ${todo.length === parts.length ? parts.length : `${todo.length} of ${parts.length}`} parts (${todo.map(range).join(', ')}), ${secs.join(' + ')} s × $${RATES.pruna.toFixed(2)}, Pruna at 720p` : `the video, ${pruna(s)}`,
        usd: secs.reduce((a, x) => a + x, 0) * RATES.pruna });
    }
  } else if (route === 'kling') {
    if (todo.length) {
      const secs = todo.map(p => p.billed);
      lines.push({ step: 'video', what: many ? `the video in ${todo.length === parts.length ? parts.length : `${todo.length} of ${parts.length}`} parts (${todo.map(range).join(', ')}), ${secs.join(' + ')} s × $${RATES.kling}, Kling 3 Omni at 1080p`
        : `the video, ${secs[0]} s × $${RATES.kling}, Kling 3 Omni at 1080p`, usd: secs.reduce((a, x) => a + x, 0) * RATES.kling });
    }
  } else if (todo.length) {
    const billed = todo.reduce((a, p) => a + p.billed, 0);
    lines.push({ step: 'video', what: `${plural(todo.length, 'part')} of ${parts.length}${many ? ` (${todo.map(range).join(', ')}), ${todo.map(p => p.billed).join(' + ')}` : `, ${billed}`} s × $${RATES.seedance}, Seedance 2.0 Mini with the video as a reference, 720p`,
      usd: billed * RATES.seedance });
  }
  const notes = [];
  if (split.cuts.length) notes.push(`The video cuts at ${split.cuts.map(r1).join(', ')} s: each part is its own call, so he wears the whole outfit from the first frame after every cut.`);
  for (const j of split.joined) notes.push(`The cut at ${r1(j.at)} s leaves ${j.seconds} s: it is made with the part ${j.side} it, as a part under ${MIN_PIECE} s is not made on its own.`);
  const brief = parts.filter(p => route === 'kling' && p.seconds < KLING_MIN);
  if (brief.length) notes.push(`Kling takes ${KLING_MIN} s at least: ${brief.map(p => `the ${p.seconds} s part is held on its last frame to ${KLING_MIN} s`).join(', ')}. The extra is cut off.`);
  const short = parts.filter(p => route === 'seedance' && p.billed - p.seconds >= 1);
  if (short.length) notes.push(`Seedance makes 4 s at least: ${short.map(p => `the ${p.seconds} s part bills ${p.billed} s`).join(', ')}. The extra is cut off.`);
  if (route === 'seedance' && split.cuts.length) {
    const one = billedOf(Math.min(duration, SEGMENT_MAX));
    if (Math.min(duration, MAX_SECONDS) <= SEGMENT_MAX) notes.push(`One call over the cuts would bill ${one} s (about $${(one * RATES.seedance).toFixed(2)}), but on 11 Oct the outfit did not carry over a cut that way.`);
  }
  return { usd: sum(lines.map(l => l.usd)), lines: lines.map(l => ({ ...l, usd: r2(l.usd) })), pieces: parts, cuts: split.cuts, joined: split.joined, notes };
}
// The anchor pictures of a swap, one a part, matched to its parts by where they start (an anchor written before parts
// existed is the first part's). The row keeps them as { file, frame, at, prompt, refs } of the first, plus `pieces`.
function anchorList(s, parts = piecesOf(s).pieces) {
  const a = json(s?.anchor, null);
  if (!a) return parts.map(() => null);
  const list = Array.isArray(a.pieces) ? a.pieces.filter(Boolean) : a.file ? [{ start: 0, file: a.file, frame: a.frame, at: a.at, prompt: a.prompt, refs: a.refs }] : [];
  return parts.map(p => list.find(x => Math.abs(Number(x.start) - p.start) < 0.0005 && x.file && fs.existsSync(up(x.file))) || null);
}
export const anchorsOf = s => {
  const parts = piecesOf(s).pieces;
  return anchorList(s, parts).map((a, k) => (a ? { ...a, k, start: parts[k].start, end: parts[k].end } : null)).filter(Boolean);
};
function saveAnchors(id, list) {
  const first = list.find(Boolean);
  run('UPDATE character_swaps SET anchor = ? WHERE id = ? AND brand_id = ?', first ? JSON.stringify({ file: first.file, frame: first.frame, at: first.at, prompt: first.prompt, refs: first.refs, pieces: list }) : null, id, B());
}
// The parts already made: a part counts when it is for the same stretch and route (and the same anchor picture), and its
// file is still here. Seedance parts kept before parts had cuts are kept by their number, as then.
function keptParts(s, parts = piecesOf(s).pieces, anchors = anchorList(s, parts)) {
  const done = json(s?.parts, {}) || {};
  return parts.map((p, k) => {
    const v = done[k + 1];
    const file = typeof v === 'string' ? (s.route === 'seedance' ? v : null)
      : v && v.route === s.route && Math.abs(v.start - p.start) < 0.0005 && Math.abs(v.end - p.end) < 0.0005 && (s.route !== 'animate' || v.anchor === anchors[k]?.file) ? v.file : null;
    return file && fs.existsSync(up(file)) ? file : null;
  });
}
const keptOf = s => {
  const parts = piecesOf(s).pieces;
  const anchors = anchorList(s, parts);
  return { anchor: anchors.every(Boolean), anchors: anchors.map(Boolean), parts: Object.fromEntries(keptParts(s, parts, anchors).map((f, k) => [k + 1, Boolean(f)])) };
};
// The estimate of a swap, with the length of the prompt its model gets (`prompt_chars`), and a warning above PROMPT_WARN
// for a video model, with the method note that explains it (`prompt_note`, routes/method.js why). The photo's prompt is
// the full sheet on purpose: no warning there.
export function estimateOf(s) {
  const est = estimate(s.route, { duration: Number(json(s.meta, {})?.duration_kept) || 0, cuts: json(s.cuts, []) || [], kept: keptOf(s) });
  return { ...est, ...promptSize(s) };
}
export function promptSize(s) {
  const c = characters.get(s?.character_id);
  const plan = json(s?.plan, null);
  if (!c || !plan || !s.route) return { prompt_chars: null, prompt_for: null, prompt_limit: PROMPT_WARN, prompt_warning: null, prompt_note: null };
  const [model, text] = s.route === 'seedance' ? ['Seedance', seedancePrompt(c, plan)] : s.route === 'photo' ? ['Nano Banana', framePrompt(c, plan, { medium: 'photo', refs: refsFor(c, 'photo').length })]
    : s.route === 'kling' ? ['Kling', klingInstruction(c, plan, refsFor(c, 'kling').length)] : ['Pruna', videoInstruction(c, plan, s.route)];
  const over = s.route !== 'photo' && text.length > PROMPT_WARN;
  return { prompt_chars: text.length, prompt_for: model, prompt_limit: PROMPT_WARN,
    prompt_warning: over ? `The prompt for ${model} is ${text.length.toLocaleString('en-US')} characters. Above about ${PROMPT_WARN.toLocaleString('en-US')} a video model drops details: on 11 Oct Fred lost his PS2 look and a dancer kept his own shirt.` : null,
    prompt_note: over ? 'prompt-size-by-job' : null };
}

// Every paid call is on its row (`calls`): what it was for, its model, its price and how it ended. This month's count for
// the cap: a call that came back, or is running, counts in full; one that got no answer (a timeout, a server error, a
// restart) may have been charged and counts too; a refusal or a request rejected at validation counts nothing. The video
// waiting for the anchor's yes is held, so the month never pays an anchor for a video it could not finish.
// A call counts in the month it was sent (its `at`): the real background can be approved in a later month than the swap.
// The real background's cut-outs still to come are held while it runs, like the video behind an anchor.
// One total for the machine (one Cloudflare account and one Replicate key pay), and one per brand for its own cap.
// With no arguments, this month for the machine; with a month key ('YYYY-MM') and a brand, that brand's month
// (lib/spend.js brandMonth). A background still running holds its rest in the current month only.
export function monthOf(key, brandId) {
  let made = 0;
  let charged = 0;
  const [when, at] = spend.inMonth('approved_at', key);
  const since = key === undefined ? one("SELECT datetime('now', 'start of month') AS t").t : `${key}-01 00:00:00`;
  const until = key === undefined ? null : one("SELECT datetime(?, '+1 month') AS t", since).t;
  const inMonth = c => { const t = String(c.at).replace('T', ' ').slice(0, 19); return !c.at || (t >= since && (until === null || t < until)); };
  const now = key === undefined || key === spend.monthKey();
  for (const r of all(`SELECT status, estimate_usd, calls, background, ${when} AS current FROM character_swaps
      WHERE (${when} OR background LIKE '%"approved_at"%') AND (? IS NULL OR brand_id = ?) /* every brand */`, ...at, ...at, ...spend.brandSql(brandId))) {
    const calls = (json(r.calls, []) || []).filter(inMonth);
    for (const c of calls) {
      if (['done', 'running'].includes(c.outcome)) made += Number(c.usd) || 0;
      else if (c.outcome === 'unknown') charged += Number(c.usd) || 0;
    }
    if (r.status === 'anchor' && r.current) made += Number(r.estimate_usd) || 0;
    const bg = json(r.background, null);
    if (now && bg?.status === 'running') {
      const sent = (json(r.calls, []) || []).filter(c => c.model === realbg.MODEL && c.at >= bg.approved_at && ['done', 'running', 'unknown'].includes(c.outcome));
      made += Math.max(0, (Number(bg.estimate_usd) || 0) - sent.reduce((a, c) => a + (Number(c.usd) || 0), 0));
    }
  }
  return { made: r2(made), charged: r2(charged) };
}
spend.countAlso(monthOf);
// The production cap (production.MONTHLY_CAP_USD). `own` is what this swap holds already (the video behind its anchor).
function canSpend(usd, what, own = 0) {
  const spent = r2(production.monthSpent() - own);
  if (spent + usd > production.MONTHLY_CAP_USD + 1e-9) {
    throw new Error(`This month's cap is $${production.MONTHLY_CAP_USD}: $${spent.toFixed(2)} is spent, running or held, and ${what} needs about $${usd.toFixed(2)}.`);
  }
  spend.guard('media', Math.max(0, usd - own));   // the brand's own cap (lib/spend.js), which counts `own` already
}

// A swap still running or being prepared when the app stopped: what was sent may have been charged, and is said so.
// At start, for every brand; nothing is started again.
for (const r of all(`SELECT id, calls FROM character_swaps WHERE status IN ('running', 'preparing') /* every brand */`)) {
  const calls = (json(r.calls, []) || []).map(c => (c.outcome === 'running' ? { ...c, outcome: 'unknown', error: 'interrupted by a restart' } : c));
  const sent = calls.some(c => c.error === 'interrupted by a restart');
  run(`UPDATE character_swaps SET status = 'error', stage = NULL, calls = ?, error = ? WHERE id = ? /* every brand */`, JSON.stringify(calls),
    sent ? 'Interrupted by a restart while Cloudflare was making it: that call may have been charged. What came back before is kept.' : 'Interrupted by a restart. Nothing was sent to Cloudflare.', r.id);
}
// The same for a real background that was being made: the swap's own result is untouched.
for (const r of all(`SELECT id, calls, background FROM character_swaps WHERE background LIKE '%"status":"running"%' /* every brand */`)) {
  const bg = json(r.background, {}) || {};
  if (bg.status !== 'running') continue;
  const calls = (json(r.calls, []) || []).map(c => (c.outcome === 'running' ? { ...c, outcome: 'unknown', error: 'interrupted by a restart' } : c));
  const sent = calls.some(c => c.error === 'interrupted by a restart');
  run('UPDATE character_swaps SET calls = ?, background = ? WHERE id = ? /* every brand */', JSON.stringify(calls), JSON.stringify({ ...bg, status: 'error', stage: null,
    error: sent ? 'Interrupted by a restart while a cut-out was being made: that call may have been charged. What came back before is kept.' : 'Interrupted by a restart. Nothing paid was lost.' }), r.id);
}

// ---------------------------------------------------------------- readiness
const publicBase = () => (/^https:\/\//.test(config.baseUrl) ? config.baseUrl : null);
const sizeOf = f => { try { return fs.statSync(f).size; } catch { return 0; } };
// Seedance takes its reference video only as a web URL; Pruna takes a bigger request only that way. Before the call the
// pictures are not made yet, so this counts the video alone; the call itself counts everything (runVideo).
export const needsUrl = s => s.route === 'seedance' || (['animate', 'replace'].includes(s.route) && inlineBytes(up(s.input), {}) > INLINE_MAX_BYTES);
export function readiness(s = null) {
  const missing = [];
  if (s?.route === 'kling') { if (!process.env.REPLICATE_API_KEY) missing.push('the Replicate key (REPLICATE_API_KEY in engine/.env)'); }
  else if (!(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID)) missing.push('the Cloudflare keys (CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in engine/.env)');
  if (!bin('ffmpeg') || !bin('ffprobe')) missing.push('ffmpeg');
  if (s?.route && needsUrl(s) && !publicBase()) missing.push('a public https address in PUBLIC_BASE_URL, which the model fetches the video from');
  return { ok: !missing.length, missing, reason: missing.length ? `Not set up on this machine yet: ${missing.join('; ')}.` : null };
}

// ---------------------------------------------------------------- the provider (replaceable in tests and the preview)
// Cloudflare's partner models at POST /accounts/{id}/ai/run ({ model, input }), synchronous: the answer comes when the media
// exists, with a short-lived URL downloaded at once. A call without an answer is never retried here: its outcome is unknown.
export class ProviderError extends Error {
  constructor(message, { status = 0, refused = false, realPerson = false, rejected = false } = {}) {
    super(message);
    Object.assign(this, { status, refused, realPerson, rejected });
  }
}
// What a provider's error says: a refusal by its safety filter, and whether it is the real-person one (ByteDance:
// InputVideoSensitiveContentDetected.PrivacyInformation).
export function classify(text) {
  const t = String(text || '');
  const realPerson = /PrivacyInformation|real (person|people|human)/i.test(t);
  return { realPerson, refused: realPerson || /SensitiveContent|content polic|safety|nsfw|moderat|flagged|not allowed|prohibited|violat|refus/i.test(t) };
}
const redact = s => String(s).replace(/https?:\/\/\S+/gi, '[url]').replace(/data:[^"'\s]{40,}/g, '[data]').slice(0, 400);
function resultUrl(body, kind) {
  for (const r of [body?.result?.result, body?.result, body]) {
    const v = r?.[kind] ?? r?.[`${kind}s`]?.[0] ?? r?.output ?? r?.url;
    if (typeof v === 'string' && /^https:\/\//.test(v)) return v;
  }
  const deep = o => (typeof o === 'string' ? (/^https:\/\//.test(o) ? o : null) : o && typeof o === 'object' ? Object.values(o).map(deep).find(Boolean) || null : null);
  return deep(body?.result);
}
export const cloudflare = {
  async generate({ model, input, kind, timeoutMs }) {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    const account = process.env.CLOUDFLARE_ACCOUNT_ID;
    if (!token || !account) throw new ProviderError('No Cloudflare key on this machine.', { rejected: true });
    let res;
    try {
      res = await longPost(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run`, { headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, input }), timeoutMs });
    } catch (e) {
      throw new ProviderError(`${model}: no answer (${e.name === 'TimeoutError' ? `timed out after ${Math.round(timeoutMs / 1000)} s; the outcome is unknown and may be billed` : e.message})`);
    }
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = undefined; }
    const errors = (body?.errors || []).map(e => e?.message || String(e)).join('; ') || (body ? '' : text.slice(0, 300));
    if (/insufficient balance/i.test(errors)) throw new ProviderError('Cloudflare: not enough AI credits. Top up before running again.', { rejected: true });
    if (!res.ok || body?.success === false) {
      const k = classify(errors);
      throw new ProviderError(`${model} returned HTTP ${res.status}${errors ? `: ${redact(errors)}` : ''}`, { status: res.status, ...k, rejected: !k.refused && res.status >= 400 && res.status < 500 });
    }
    const url = resultUrl(body, kind);
    if (!url) throw new ProviderError(`${model} answered without a ${kind}; its filter may have stopped it`, classify(JSON.stringify(body?.result || {})));
    const file = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!file.ok) throw new ProviderError(`Downloading the ${kind} returned HTTP ${file.status}`);
    return { bytes: Buffer.from(await file.arrayBuffer()), mediaType: file.headers.get('content-type')?.split(';')[0] || '' };
  },
};
// Replicate's models (Kling): a prediction is created, then polled until it ends; its output is a URL downloaded at once.
// Replicate answers 403 to a request without a User-Agent. A failed prediction may have been billed: it counts as "no answer"
// unless its error is a refusal; a request refused at validation (4xx) is not billed.
const REPLICATE = 'https://api.replicate.com/v1';
const pause = ms => new Promise(r => setTimeout(r, ms));
export const replicate = {
  async generate({ model, input, kind, timeoutMs }) {
    const key = process.env.REPLICATE_API_KEY;
    if (!key) throw new ProviderError('No Replicate key on this machine.', { rejected: true });
    const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'user-agent': 'vetto-engine/1.0' };
    const ask = async (url, init = {}) => {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(180_000), ...init });
      const text = await res.text();
      let body;
      try { body = JSON.parse(text); } catch { body = undefined; }
      return { res, body, text };
    };
    let made;
    try { made = await ask(`${REPLICATE}/models/${model}/predictions`, { method: 'POST', body: JSON.stringify({ input }) }); } catch (e) {
      throw new ProviderError(`${model}: no answer (${e.message}; the outcome is unknown and may be billed)`);
    }
    if (!made.res.ok) {
      const why = made.body?.detail || made.body?.title || made.text.slice(0, 300);
      if (made.res.status === 402 || /insufficient|credit|billing/i.test(why)) throw new ProviderError('Replicate: not enough credit. Top up before running again.', { rejected: true });
      const k = classify(why);
      throw new ProviderError(`${model} returned HTTP ${made.res.status}: ${redact(why)}`, { status: made.res.status, ...k, rejected: !k.refused && made.res.status >= 400 && made.res.status < 500 });
    }
    let pred = made.body;
    const until = Date.now() + timeoutMs;
    let misses = 0;
    while (pred && !['succeeded', 'failed', 'canceled'].includes(pred.status)) {
      if (Date.now() > until) throw new ProviderError(`${model}: no answer (timed out after ${Math.round(timeoutMs / 1000)} s; the outcome is unknown and may be billed)`);
      await pause(Number(process.env.ENGINE_REPLICATE_POLL_MS) || 4000);
      try { pred = (await ask(pred.urls?.get || `${REPLICATE}/predictions/${pred.id}`)).body || pred; misses = 0; } catch (e) {
        if (++misses >= 8) throw new ProviderError(`${model}: no answer (${e.message}; the outcome is unknown and may be billed)`);
      }
    }
    if (pred?.status !== 'succeeded') {
      const why = pred?.error || pred?.status || 'no reason given';
      throw new ProviderError(`${model} did not finish: ${redact(why)}`, classify(String(why)));
    }
    const url = [pred.output].flat().find(v => typeof v === 'string' && /^https:\/\//.test(v));
    if (!url) throw new ProviderError(`${model} answered without a ${kind}`);
    const file = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!file.ok) throw new ProviderError(`Downloading the ${kind} returned HTTP ${file.status}`);
    return { bytes: Buffer.from(await file.arrayBuffer()), mediaType: file.headers.get('content-type')?.split(';')[0] || '' };
  },
};
// Kling is on Replicate; the rest is on Cloudflare.
const routed = { generate: args => (args.model.startsWith('kwaivgi/') ? replicate : cloudflare).generate(args) };
let provider = routed;
export const setProvider = p => { provider = p || routed; };

// Where the video waits while a model fetches it: a random name in the data folder, served at /swap-tmp/<name>
// (routes/characters.js) for the length of the call, then deleted.
export const TMP_DIR = path.join(DATA_DIR, 'swap-tmp');
export const TMP_NAME = /^[0-9a-f]{32}\.mp4$/;
export async function hosted(file, fn) {
  const base = publicBase();
  if (!base) throw new Error('The video needs a public https address (PUBLIC_BASE_URL) for the model to fetch it.');
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.mp4`;
  const at = path.join(TMP_DIR, name);
  fs.copyFileSync(file, at);
  try { return await fn(`${base}/swap-tmp/${name}`); } finally { fs.rmSync(at, { force: true }); }
}

// One paid call, recorded on the row before it is sent and after it ends. Inputs are built in this file only; the safety
// checker stays on whatever is passed.
async function paid(id, { step, model, usd, input, kind, timeoutMs }) {
  if (Object.keys(input).some(k => /safety/i.test(k))) throw new Error('A safety setting in a request: not sent.');
  const calls = json(get(id).calls, []) || [];
  const at = calls.length;
  calls.push({ at: new Date().toISOString(), step, model, usd: r2(usd), outcome: 'running' });
  run('UPDATE character_swaps SET calls = ? WHERE id = ? AND brand_id = ?', JSON.stringify(calls), id, B());
  const end = (outcome, error = null) => {
    const now = json(get(id).calls, []) || [];
    now[at] = { ...now[at], outcome, ...(error ? { error: String(error).slice(0, 300) } : {}) };
    run(`UPDATE character_swaps SET calls = ?, paid_usd = ? WHERE id = ? AND brand_id = ?`, JSON.stringify(now), sum(now.filter(c => c.outcome === 'done').map(c => c.usd)), id, B());
  };
  try {
    const out = await provider.generate({ model, input, kind, timeoutMs });
    if (!out?.bytes?.length) throw new ProviderError(`${model} gave back an empty ${kind}`);
    end('done');
    return out;
  } catch (e) {
    end(e.refused ? 'refused' : e.rejected ? 'rejected' : 'unknown', e.message);
    throw e;
  }
}

// ---------------------------------------------------------------- local media (free)
function sh(cmd, args, { timeout = 180_000, buffer = false } = {}) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout, maxBuffer: 256 * 1024 * 1024, ...(buffer ? { encoding: 'buffer' } : {}) },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`)) : resolve({ stdout, stderr: String(stderr) }))));
}
const isPicture = file => /\.(jpe?g|png|webp|heic)$/i.test(file);
// A picture as a data URI, at most `max` px on its long side (the skill's 1536 for references).
async function jpegUri(file, max = 1536) {
  const { stdout } = await sh('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=w=${max}:h=${max}:force_original_aspect_ratio=decrease`, '-frames:v', '1', '-q:v', '3', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'], { buffer: true });
  return `data:image/jpeg;base64,${Buffer.from(stdout).toString('base64')}`;
}
const nearest = (ratios, w, h) => ratios.reduce((b, r) => { const v = x => { const [a, c] = x.split(':').map(Number); return a / c; }; return Math.abs(v(r) - w / h) < Math.abs(v(b) - w / h) ? r : b; });
// One frame at `t`, full size and upright.
const frameAt = (file, t, to) => sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', String(Math.max(0, t)), '-i', file, '-frames:v', '1', '-q:v', '2', to]);
// The first frame that is not dark, within the first second of a part (from `start`, `len` long): the anchor picture's
// moment. Never before the part's start, so a part after a cut gets its own shot.
async function anchorTime(file, start = 0, len = 1) {
  try {
    const { stdout } = await sh('ffmpeg', ['-v', 'error', ...(start ? ['-ss', String(start)] : []), '-t', String(Math.max(0.1, Math.min(1, len))), '-i', file, '-vf', 'fps=10,scale=64:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-']);
    let t = 0;
    for (const line of String(stdout).split('\n')) {
      if (line.includes('pts_time:')) t = Number(line.split('pts_time:')[1].split(/\s/)[0]);
      else if (line.includes('YAVG=') && Number(line.split('=')[1]) >= 20) return start ? r3(start + Math.max(0, t)) : r1(t);
    }
  } catch { /* the first frame */ }
  return start ? r3(start) : 0;
}
// The size the result is brought to here: 1080×1920 for a 9:16 source, else 1080 on the short side.
export function finalSize(w, h) {
  if (Math.abs(w / h - 9 / 16) < 0.02) return { width: 1080, height: 1920 };
  const even = x => Math.round(x / 2) * 2;
  return w <= h ? { width: 1080, height: even((1080 * h) / w) } : { width: even((1080 * w) / h), height: 1080 };
}
// The motion of a video, frame to frame, as one number a frame (gray 32×32, 10 frames a second).
async function motion(file, seconds) {
  const { stdout } = await sh('ffmpeg', ['-v', 'error', '-t', String(seconds), '-i', file, '-vf', 'fps=10,scale=32:32,format=gray', '-f', 'rawvideo', 'pipe:1'], { buffer: true });
  const buf = Buffer.from(stdout);
  const n = Math.floor(buf.length / 1024);
  const out = [];
  for (let i = 1; i < n; i += 1) {
    let d = 0;
    for (let k = 0; k < 1024; k += 1) d += Math.abs(buf[i * 1024 + k] - buf[(i - 1) * 1024 + k]);
    out.push(d / 1024);
  }
  return out;
}
// How far the result's motion is from the original's, in seconds (positive: the result is late), and how sure (0-1).
export function bestLag(a, b, maxLag = 10) {
  let best = { lag: 0, score: -1 };
  for (let lag = -maxLag; lag <= maxLag; lag += 1) {
    const pairs = [];
    for (let t = 0; t < a.length; t += 1) if (t + lag >= 0 && t + lag < b.length) pairs.push([a[t], b[t + lag]]);
    if (pairs.length < 5) continue;
    const ma = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
    const mb = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
    let num = 0; let da = 0; let db2 = 0;
    for (const [x, y] of pairs) { num += (x - ma) * (y - mb); da += (x - ma) ** 2; db2 += (y - mb) ** 2; }
    const score = da && db2 ? num / Math.sqrt(da * db2) : 0;
    if (score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && Math.abs(lag) < Math.abs(best.lag))) best = { lag, score };
  }
  return { lag: r2(best.lag / 10), score: r2(Math.max(0, best.score)) };
}
// The share of the frame that is not black bars, across and down (ffmpeg's cropdetect over the whole video).
async function cropShare(file, w, h) {
  try {
    const { stderr } = await sh('ffmpeg', ['-nostdin', '-hide_banner', '-i', file, '-vf', 'cropdetect=limit=24:round=2:reset=0', '-f', 'null', '-']);
    const m = [...stderr.matchAll(/crop=(\d+):(\d+):\d+:\d+/g)].pop();
    return m ? { x: Number(m[1]) / w, y: Number(m[2]) / h } : { x: 1, y: 1 };
  } catch { return { x: 1, y: 1 }; }
}
// The colours of one frame, 8 levels a channel, for comparing two frames (0 the same, 1 nothing in common).
async function colours(file, t) {
  const { stdout } = await sh('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=48:48,format=rgb24', '-f', 'rawvideo', 'pipe:1'], { buffer: true });
  const buf = Buffer.from(stdout);
  const hist = new Array(512).fill(0);
  for (let i = 0; i + 2 < buf.length; i += 3) hist[(buf[i] >> 5) * 64 + (buf[i + 1] >> 5) * 8 + (buf[i + 2] >> 5)] += 1;
  const n = Math.max(1, buf.length / 3);
  return hist.map(x => x / n);
}
const distance = (a, b) => r2(a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / 2);
// Original over result (over the result on the original street), at the same moments, in one picture: the comparison a
// person looks at first. `rows`: the files, top to bottom.
async function sideBySide(rows, times, out, { tile = [216, 384] } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swap-cmp-'));
  try {
    const files = [];
    for (const [row, file] of rows.entries()) {
      for (const [k, t] of times.entries()) {
        const f = path.join(tmp, `${row}-${k}.png`);
        await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...(isPicture(file) ? [] : ['-ss', String(t)]), '-i', file, '-frames:v', '1',
          '-vf', `scale=${tile[0]}:${tile[1]}:force_original_aspect_ratio=decrease,pad=${tile[0]}:${tile[1]}:(ow-iw)/2:(oh-ih)/2:color=0x16100C`, f]);
        files.push(f);
      }
    }
    const n = times.length;
    const inputs = files.flatMap(f => ['-i', f]);
    const row = r => `${[...Array(n).keys()].map(i => `[${r * n + i}]`).join('')}hstack=inputs=${n}[r${r}]`;
    const graph = n > 1 ? `${rows.map((f, r) => row(r)).join(';')};${rows.map((f, r) => `[r${r}]`).join('')}vstack=inputs=${rows.length}`
      : `${rows.map((f, r) => `[${r}]`).join('')}hstack=inputs=${rows.length}`;
    await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...inputs, '-filter_complex', graph, '-frames:v', '1', '-q:v', '3', out]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- the prompts (composed in code, from Claude's reading)
const bare = s => String(s || '').trim().replace(/[.;,]+$/, '').replace(/:\s+/g, ', ');
const sentence = s => { const t = bare(s); return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : ''; };
const lowerFirst = s => (/^(A|An|The)\s|^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const theWho = w => (/^(the|a|an|his|her|their)\s/i.test(w) ? lowerFirst(w) : `the ${w}`);
// Where the camera is, said in the scene, makes the image model draw the camera's surroundings ("seen from inside the fridge"
// drew a fridge door and pulled the camera back, 8 Oct): such a clause is left out.
export const withoutCamera = s => String(s || '').replace(/,?\s*\b(seen|viewed|shot|filmed|photographed|framed)\s+from\b[^.,;]*/gi, '').replace(/\s+([.,;])/g, '$1').replace(/^[,\s]+/, '').trim();
// The pictures a model gets of him (characters.modelRefs: who he is, face first): Nano 2 (the frame is the first of its 3),
// Pruna replace and Kling 3, Seedance 4. A sheet goes only when no picture of him is approved, except to Seedance, which took a
// turnaround well. Hands, nails, details and emotions sheets do not go by default.
export function refsFor(c, route) {
  const approved = characters.modelRefs(c, { max: 4 });
  const plain = approved.filter(r => characters.PICTURE_ROLES.includes(r.role));
  const pick = plain.length ? plain : approved;
  return route === 'seedance' ? approved.slice(0, 4) : ['replace', 'kling'].includes(route) ? pick.slice(0, 3) : pick.slice(0, 2);
}
// The picture: one frame or a photo with him in the place of the person (the skill's swap_frame.py prompt).
// For a part after a cut (`later`), Claude's reading of the first frame does not hold: the person may be someone else, so
// he takes the place and pose of whoever is there, and every person when every person becomes him.
export function framePrompt(c, plan, { medium = 'frame from a phone video', refs = 2, later = false } = {}) {
  if (later) plan = { ...plan, who_replaced: everyone(plan) && plan.people > 1 ? 'person (every person)' : everyone(plan) ? 'person' : plan.who_replaced, pose: 'He takes exactly the pose of the person he replaces in the first image.', scene: '' };
  const who = bare(plan.who_replaced).replace(/^(the|a|an)\s+/i, '') || 'person';
  const which = refs > 1 ? 'SECOND and THIRD images' : 'SECOND image';
  const shown = c.look === 'ps2' ? `the man shown in the ${which}, approved pictures of our character ${c.name}`
    : `the man shown in the ${which}, ${refs > 1 ? 'real photographs of the same man' : 'a real photograph of him'}, our character ${c.name}`;
  return `Edit the FIRST image, a real ${medium}:${plan.scene ? ` ${sentence(withoutCamera(plan.scene))}` : ''} Replace ONLY the ${who} with ${shown}. Everything else stays pixel for pixel as it is in the first image: the room, the furniture, every object, the lights, the colours and the exposure. The camera does not move and does not zoom. Do not add anything at the edges and do not add any new object. Where the ${who}'s body or hair covered the background, show the background behind it.

FRAMING AND POSE. He takes exactly the ${who}'s place and size in the frame. ${sentence(plan.pose)} The camera is as far away as in the original${plan.framing === 'full' ? ', and his whole body is visible down to the sneakers' : ''}.

THE MAN, exactly as in the ${which.replace(' images', '').replace(' image', '').toLowerCase()} ${refs > 1 ? 'images' : 'image'}: ${characters.describe(c)} No jewellery, no rings, no watch.${c.look === 'ps2' ? ' He keeps that painted look inside the real photographed place, which stays a real photograph.' : ''}

HANDS. Natural male hands with short, clean, unpainted nails. Do not copy the ${who}'s nails, rings or bracelets.

LIGHT. The picture keeps exactly the light, colour and exposure of the original. He is lit exactly as the ${who} was: ${bare(plan.light) || 'the same soft light from the same direction and the same shadows'}. The same camera noise and softness. He must not look brighter or sharper than the room, and it must not look like a studio photo.

AVOID: a brighter or lit-up person, studio lighting, a wider view, a smaller or bigger person, new objects, the plain backgrounds of the reference photos, painted or long nails, any change to the room, text, captions, watermark, frame.`;
}
// The video models get the short form of his sheet (characters.describeShort): the whole Seedance or Pruna prompt stays
// within about PROMPT_MAX characters. Above PROMPT_WARN the estimate says so: Fred's 2,879-character Seedance prompt of
// 11 Oct lost his PS2 look and let a dancer keep his own shirt. The pictures (Nano Banana) keep the full sheet.
export const PROMPT_MAX = 1400;
export const PROMPT_WARN = 2000;
// Every person becomes him unless Claude says only one does (`others: 'keep'`): at a cut the dancer can be someone else.
const everyone = plan => plan?.others !== 'keep';
// The prompt with his short form (`null` marks its place) fitted in what is left of PROMPT_MAX. Its outfit sentence says
// "from the very first frame", with nothing of the original person's clothes, watch or jewellery.
const fitted = (c, parts) => {
  const fixed = parts.filter(Boolean).join(' ').length + 1;
  return parts.map(p => (p === null ? characters.describeShort(c, { max: Math.max(300, PROMPT_MAX - fixed), replacing: true }) : p)).filter(Boolean).join(' ');
};
// Pruna's instruction (animate and replace): the skill's lessons, each of which cost a retry on the dance (8 Oct): "from the
// very first frame", the outfit exactly, the face described (or it drifts to a generic face with pink hair). Each part of a
// video cut at its cuts gets it whole, so "from the very first frame" holds after every cut.
export function videoInstruction(c, plan, route) {
  const every = everyone(plan);
  return fitted(c, [`Replace ${every ? 'every person' : theWho(bare(plan.who_replaced) || 'person')} in the video with ${c.name}, the man in the ${route === 'animate' ? 'image' : 'reference images'}, from the very first frame.`,
    null,
    !every && plan.people > 1 ? 'Everyone else stays exactly as they are.' : '',
    'Keep every movement, the timing, the facial expressions, the camera, the place, the weather, the light and the sound exactly as in the source video; he is lit and affected by the weather like the original person. Only the person changes.']);
}
// Kling's instruction: the video is the base (<<<video_1>>>) and his pictures are <<<image_1>>>... (Kling's own tags, the
// House of Errors reel of 14 Oct), the same lessons as Pruna's. At most 2,500 characters for Kling; this stays within PROMPT_MAX.
export function klingInstruction(c, plan, refs = 2) {
  const every = everyone(plan);
  const shown = Array.from({ length: Math.max(1, refs) }, (_, i) => `<<<image_${i + 1}>>>`).join(', ');
  return fitted(c, [`Edit <<<video_1>>>: replace ${every ? 'every person' : theWho(bare(plan.who_replaced) || 'person')} in it with ${c.name}, the man shown in ${shown}, from the very first frame.`,
    null,
    !every && plan.people > 1 ? 'Everyone else stays exactly as they are.' : '',
    'Keep every movement, the timing, the facial expressions, the camera, the place, the weather, the light and the sound exactly as in <<<video_1>>>; he is lit and affected by the weather like the original person. Only the person changes.']);
}
// Seedance's prompt for a game or an animation (the gameplay of 8 Oct), for
// one part of the video: the place is in the reference video itself, so it is not described again.
export function seedancePrompt(c, plan) {
  const every = everyone(plan);
  return fitted(c, ['Character swap of the reference video. Recreate it exactly: the same place, light, camera angle and camera movement, the same timing, and every body movement and pose.',
    `The only change: ${every ? 'every person in it is' : `${theWho(bare(plan.who_replaced) || 'person')} is`} ${c.name}, the man in the reference images, from the very first frame.`,
    null,
    every ? 'If two people are in frame, both are him.' : plan.people > 1 ? 'Every other person stays exactly as in the reference video.' : '',
    'No new objects, text, effects or people.']);
}

// ---------------------------------------------------------------- the source
// What a source is, for the panel and the page: its title, whether it is another creator's, and where it lives.
export function sourceInfo(kind, ref) {
  if (kind === 'radar') {
    const item = one('SELECT id, url, platform, author_name, title FROM radar_items WHERE id = ? AND brand_id = ?', Number(ref), B());
    if (!item) return null;
    return { title: `${item.author_name ? `@${item.author_name}: ` : ''}${item.title || 'a Radar save'}`.slice(0, 120), otherCreator: true, link: `/radar/${item.id}`,
      photoPost: item.platform === 'tiktok' && Boolean(photoPostId(item.url)) };
  }
  if (kind === 'footage') {
    const f = footage.get(Number(ref));
    if (!f) return null;
    const by = f.sent_by ? one('SELECT name FROM users WHERE id = ?', f.sent_by)?.name : null;
    return { title: `${f.kind === 'photo' ? 'A photo' : 'A clip'}${by ? ` from ${by}` : ''}${f.note ? `: ${f.note}` : ''}`.slice(0, 120), otherCreator: false, link: '/footage', media: f.kind };
  }
  if (kind === 'piece') {
    const p = production.get(Number(ref));
    if (!p) return null;
    return { title: `#${p.id} ${p.title || 'a piece'}`.slice(0, 120), otherCreator: p.upload_source === 'original', link: `/productions/${p.id}` };
  }
  if (kind === 'upload') return { title: 'An uploaded file', otherCreator: false, link: null };
  return null;
}
// The source's file, copied into the uploads under the swap's own name. A Radar save's video is its clean copy or a fresh
// download (free, local); a piece gives its own footage before its words.
async function fetchSource(s) {
  const to = ext => brandFile('uploads', `swap-${s.id}-source-${hex()}${ext}`);
  const copy = from => { const t = to(path.extname(from) || '.mp4'); try { fs.linkSync(from, t); } catch { fs.copyFileSync(from, t); } return t; };
  if (s.source_kind === 'radar') {
    const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(s.source_ref), B());
    if (!item) throw new Error('That Radar save is gone.');
    if (item.platform === 'tiktok' && photoPostId(item.url)) throw new Error('This save is a photo post: save one of its pictures and upload it here.');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `swap-${s.id}-`));
    try { return copy((await production.originalVideo(item, tmp)).video); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  if (s.source_kind === 'footage') {
    const f = footage.get(Number(s.source_ref));
    if (!f || !fs.existsSync(up(f.file))) throw new Error('That clip is gone.');
    return copy(up(f.file));
  }
  if (s.source_kind === 'piece') {
    const p = production.get(Number(s.source_ref));
    if (!p) throw new Error('That piece is gone.');
    const out = json(p.outputs, []) || [];
    const file = [p.upload && up(p.upload), up(out.find(o => o.kind === 'footage')?.file), up(out.find(o => o.kind === 'video')?.file), up(out.find(o => o.kind === 'image')?.file)]
      .find(f => f && fs.existsSync(f));
    if (!file) throw new Error('That piece has no footage yet.');
    return copy(file);
  }
  throw new Error('The uploaded file is missing.');
}

// ---------------------------------------------------------------- the steps
const stage = (id, text) => run('UPDATE character_swaps SET stage = ? WHERE id = ? AND brand_id = ?', text, id, B());
function fail(id, e) {
  log(id, e.message);
  const s = get(id);
  const refused = e instanceof ProviderError && e.refused;
  const message = refused ? refusalMessage(s, e) : String(e.message).slice(0, 600);
  const suggest = refused && e.realPerson && s?.route === 'seedance' ? 'kling' : null;
  run(`UPDATE character_swaps SET status = ?, stage = NULL, error = ?, suggest = ? WHERE id = ? AND brand_id = ?`, refused ? 'refused' : 'error', message, suggest, id, B());
}
// A refusal in plain words, with the route that works. The filter itself is never worked around.
export function refusalMessage(s, e) {
  const name = { photo: 'Nano Banana', animate: 'The model', replace: 'Pruna', kling: 'Kling', seedance: 'Seedance' }[s?.route] || 'The model';
  if (e.realPerson && s?.route === 'seedance') {
    const alt = estimate('kling', { duration: Number(json(s.meta, {})?.duration_kept) || 0, cuts: json(s.cuts, []) || [] });
    return `Seedance refused this video: it sees a real person in it, and ByteDance does not take videos of real people. Tick "A real person is in it" and Vetto makes it with Kling instead, about $${alt.usd.toFixed(2)}.`;
  }
  return `${name} refused this ${s?.media === 'photo' ? 'picture' : 'video'}: its safety filter stopped it. Vetto does not work around a filter. Try another source or moment, or ask for something else.`;
}

// A new swap: the source, the character, what the team asked, and whether a real person is in it (`realPerson`, the
// team's tick). Returns its id; the caller starts prepare(id) in the background.
export function create({ characterId, source, file = null, prompt = '', realPerson = true, prefer = null, userId = null }) {
  const c = characters.get(characterId);
  if (!c) throw new Error('Pick a character.');
  if (!characters.usable(c)) throw new Error(`${c.name} has no approved picture yet, so nothing can be made with him.`);
  const kind = ['radar', 'footage', 'piece', 'upload'].includes(source?.kind) ? source.kind : null;
  if (!kind) throw new Error('Pick what to put him in.');
  if (kind === 'upload' && !file) throw new Error('Choose the video or the photo first.');
  const info = sourceInfo(kind, kind === 'upload' ? null : source.ref);
  if (!info) throw new Error('That source is gone.');
  return Number(run(`INSERT INTO character_swaps (brand_id, character_id, source_kind, source_ref, source_title, other_creator, file, prompt, real_person, prefer, status, stage, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'preparing', 'getting the source', ?)`, B(), c.id, kind, kind === 'upload' ? null : String(source.ref), info.title, info.otherCreator ? 1 : 0,
  file ? path.basename(file) : null, String(prompt || '').trim().slice(0, 600), realPerson ? 1 : 0, PRUNA_CHOICES.includes(prefer) ? prefer : null, userId).lastInsertRowid);
}

// Free: the source in the uploads, a 720p copy of at most 15 s for the models, its scene changes, Claude's instructions
// (one call, about $0.02), the route and the estimate. Waits as 'ready' for "Make it".
export async function prepare(id, { prompt } = {}) {
  try {
    if (prompt !== undefined) run(`UPDATE character_swaps SET prompt = ?, status = 'preparing', stage = 'reading it again', error = NULL, suggest = NULL WHERE id = ? AND brand_id = ?`, String(prompt || '').trim().slice(0, 600), id, B());
    let s = get(id);
    const c = characters.get(s.character_id);
    if (!characters.usable(c)) throw new Error(`${c?.name || 'The character'} has no approved picture any more.`);
    const source = s.file && fs.existsSync(up(s.file)) ? up(s.file) : await fetchSource(s);
    run('UPDATE character_swaps SET file = ? WHERE id = ? AND brand_id = ?', path.basename(source), id, B());
    const meta = await production.probe(source);
    const media = isPicture(source) ? 'photo' : 'video';
    let input = source;
    let kept = 0;
    let cuts = [];
    if (media === 'video') {
      if (meta.duration < 1) throw new Error('The video is shorter than a second.');
      kept = r1(Math.min(meta.duration, MAX_SECONDS));
      if (!s.input || !fs.existsSync(up(s.input))) {
        stage(id, `getting the video ready: 720p, ${kept} s`);
        input = brandFile('uploads', `swap-${id}-in-${hex()}.mp4`);
        const scale = meta.width <= meta.height ? `scale=${Math.min(720, meta.width - (meta.width % 2))}:-2` : `scale=-2:${Math.min(720, meta.height - (meta.height % 2))}`;
        await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', source, '-t', String(kept), '-vf', scale, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
          ...(meta.audio ? ['-c:a', 'aac', '-b:a', '160k'] : ['-an']), '-movflags', '+faststart', input], { timeout: 300_000 });
      } else input = up(s.input);
      stage(id, 'finding the cuts');
      cuts = await detectCuts(input);
    }
    stage(id, 'Claude is writing the instructions');
    const images = (await production.pictureFor(input, media, kept)).map(i => ({ media_type: 'image/jpeg', data: i.data }));
    s = get(id);
    const plan = await writeSwap({ character: c, media, duration: kept, prompt: s.prompt, images, cuts: cuts.map(r1) });
    const route = routeFor({ media, realPerson: Boolean(s.real_person), prefer: s.prefer });
    run(`UPDATE character_swaps SET status = 'ready', stage = NULL, error = NULL, input = ?, media = ?, meta = ?, cuts = ?, plan = ?, route = ? WHERE id = ? AND brand_id = ?`,
      path.basename(input), media, JSON.stringify({ ...meta, duration_kept: kept }), JSON.stringify(cuts), JSON.stringify(plan), route, id, B());
    run('UPDATE character_swaps SET estimate_usd = ? WHERE id = ? AND brand_id = ?', estimateOf(get(id)).usd, id, B());
  } catch (e) { fail(id, e); }
}

// The team's tick changed, or it picked a Pruna mode instead of Kling: a new route and estimate, no new Claude call.
export function setRoute(id, { realPerson, prefer = null }) {
  const s = get(id);
  if (!s || !s.plan) throw new Error('It is not ready yet.');
  if (!['ready', 'refused', 'error'].includes(s.status)) throw new Error('It is being made: wait for it to finish.');
  const route = routeFor({ media: s.media, realPerson: Boolean(realPerson), prefer });
  run(`UPDATE character_swaps SET real_person = ?, prefer = ?, route = ?, status = 'ready', error = NULL, suggest = NULL WHERE id = ? AND brand_id = ?`, realPerson ? 1 : 0, PRUNA_CHOICES.includes(prefer) ? prefer : null, route, id, B());
  run('UPDATE character_swaps SET estimate_usd = ? WHERE id = ? AND brand_id = ?', estimateOf(get(id)).usd, id, B());
  return route;
}

function readyToPay(s) {
  const c = characters.get(s.character_id);
  if (!characters.usable(c)) throw new Error(`${c?.name || 'The character'} has no approved picture any more.`);
  const ready = readiness(s);
  if (!ready.ok) throw new Error(ready.reason);
  return c;
}
// "Make it · $X": the yes. The animate route makes its anchor picture first and waits for a second yes; the others go to the end.
export function make(id, userId) {
  const s = get(id);
  if (!s) throw new Error('This does not exist.');
  if (!['ready', 'refused', 'error'].includes(s.status) || !s.plan) {
    throw new Error({ running: 'It is already being made.', anchor: 'Its anchor picture is waiting for a yes.', done: 'It is made already.', error: 'Write the instructions again first.' }[s.status] || 'It is still being prepared.');
  }
  readyToPay(s);
  const est = estimateOf(s);
  const anchorsFirst = s.route === 'animate' && !keptOf(s).anchor;
  const first = anchorsFirst ? sum(est.lines.filter(l => l.step === 'anchor').map(l => l.usd)) : est.usd;
  canSpend(est.usd, 'this');
  run(`UPDATE character_swaps SET status = 'running', stage = 'starting', error = NULL, suggest = NULL, estimate_usd = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, first, userId, id, B());
  return anchorsFirst ? runAnchor(id) : runVideo(id);
}
// The anchor's yes: the video, animated from it (from each part's own anchor when the video has cuts).
export function approveAnchor(id, userId) {
  const s = get(id);
  if (s?.status !== 'anchor') throw new Error('There is no anchor picture waiting for a yes.');
  readyToPay(s);
  if (!keptOf(s).anchor) throw new Error('An anchor picture is missing: redo it first.');
  const usd = estimateOf(s).usd;
  canSpend(usd, 'the video', Number(s.estimate_usd) || 0);
  run(`UPDATE character_swaps SET status = 'running', stage = 'starting', estimate_usd = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, usd, userId, id, B());
  return runVideo(id);
}
// "Redo the anchor": a new picture at its price, for one part (`piece`, from 0) or for all of them; the video still waits
// for a yes. The other parts' anchors are kept.
export function redoAnchor(id, userId, { piece = null } = {}) {
  const s = get(id);
  if (s?.status !== 'anchor') throw new Error('There is no anchor picture waiting for a yes.');
  readyToPay(s);
  const parts = piecesOf(s).pieces;
  const list = anchorList(s, parts);
  const which = piece === null || piece === undefined || piece === '' ? parts.map((p, k) => k) : [Number(piece)];
  if (which.some(k => !Number.isInteger(k) || k < 0 || k >= parts.length)) throw new Error('There is no such part.');
  const usd = r2(RATES.image * which.length);
  canSpend(r2(usd + estimateOf(s).usd), which.length > 1 ? 'new anchor pictures and the video' : 'a new anchor picture and its video', Number(s.estimate_usd) || 0);
  for (const k of which) list[k] = null;
  saveAnchors(id, list);
  run(`UPDATE character_swaps SET status = 'running', stage = 'starting', estimate_usd = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, usd, userId, id, B());
  return runAnchor(id);
}

// The anchor pictures still missing, one a part: Nano Banana Pro with the part's first frame that is not dark and his
// approved pictures. Each one is kept as soon as it comes back, so a failure later does not lose it.
async function runAnchor(id) {
  try {
    const s = get(id);
    const c = characters.get(s.character_id);
    const plan = json(s.plan);
    const source = up(s.file);
    const parts = piecesOf(s).pieces;
    const list = anchorList(s, parts);
    const refs = refsFor(c, 'animate');
    const images = await Promise.all(refs.map(r => jpegUri(r.path)));
    for (const [k, p] of parts.entries()) {
      if (list[k]) continue;
      stage(id, parts.length > 1 ? `making the anchor picture for part ${k + 1} of ${parts.length}` : 'making the anchor picture');
      const at = await anchorTime(up(s.input), p.start, p.end - p.start);
      const frame = brandFile('uploads', `swap-${id}-frame-${hex()}.jpg`);
      await frameAt(source, at, frame);
      const m = await production.probe(frame);
      const prompt = framePrompt(c, plan, { refs: refs.length, later: k > 0 });
      const out = await paid(id, { step: parts.length > 1 ? `anchor ${k + 1}` : 'anchor', model: MODELS.nano, usd: RATES.image, kind: 'image', timeoutMs: 300_000,
        input: { prompt, aspect_ratio: nearest(NANO_RATIOS, m.width, m.height), image_size: '2K', output_format: 'jpg', image_input: [await jpegUri(frame, 2560), ...images] } });
      const file = `swap-${id}-anchor-${hex()}.jpg`;
      fs.writeFileSync(up(file), out.bytes);
      list[k] = { start: p.start, end: p.end, file, frame: path.basename(frame), at, prompt, refs: refs.map(r => r.file) };
      saveAnchors(id, list);
    }
    run(`UPDATE character_swaps SET status = 'anchor', stage = NULL, estimate_usd = ? WHERE id = ? AND brand_id = ?`, estimateOf(get(id)).usd, id, B());
  } catch (e) { fail(id, e); }
}

// The video (or the photo), then the free steps after it.
async function runVideo(id) {
  try {
    const s = get(id);
    const c = characters.get(s.character_id);
    const plan = json(s.plan);
    if (s.route === 'photo') return await runPhoto(id, s, c, plan);
    const input = up(s.input);
    const raw = brandFile('uploads', `swap-${id}-raw-${hex()}.mp4`);
    const prompts = {};
    const parts = piecesOf(s).pieces;
    const anchors = anchorList(s, parts);
    const made = keptParts(s, parts, anchors);
    const record = () => run('UPDATE character_swaps SET parts = ? WHERE id = ? AND brand_id = ?', JSON.stringify(Object.fromEntries(made.map((file, k) => [k + 1, file ? { file, start: parts[k].start, end: parts[k].end, route: s.route, ...(s.route === 'animate' ? { anchor: anchors[k]?.file } : {}) } : null]).filter(([, v]) => v))), id, B());
    // One part of the video, cut here: from its first frame to its end, held on its last frame up to `hold` seconds.
    const cutPart = async (p, k, { sound, hold = 0 }) => {
      const seg = path.join(os.tmpdir(), `swap-${id}-seg-${k + 1}-${hex()}.mp4`);
      // Kling takes a reference video of 24 fps at least and 720 px at least on each side: a small or slow source is brought up.
      const vf = [...(s.route === 'kling' ? ['fps=30', "scale='if(gte(iw,ih),-2,max(iw,720))':'if(gte(iw,ih),max(ih,720),-2)'"] : []), ...(hold > 0.04 ? [`tpad=stop_mode=clone:stop_duration=${r3(hold)}`] : [])];
      await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', String(p.start), '-t', String(r3(p.end - p.start)), '-i', input, ...(vf.length ? ['-vf', vf.join(',')] : []),
        ...(sound && !(hold > 0.04) ? ['-c:a', 'aac', '-b:a', '160k'] : ['-an']), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', seg]);
      return seg;
    };
    if (s.route === 'seedance') {
      const refs = refsFor(c, 'seedance');
      const images = await Promise.all(refs.map(r => jpegUri(r.path)));
      prompts.seedance = seedancePrompt(c, plan);
      for (const [k, p] of parts.entries()) {
        if (made[k]) continue;
        stage(id, `making part ${k + 1} of ${parts.length}`);
        // The reference lasts what the call bills (a 2 s part bills 4 s): held on its last frame, so the model has nothing
        // to stretch and its first seconds follow the part; the rest is cut off when the parts are joined.
        const seg = await cutPart(p, k, { sound: false, hold: p.billed - (p.end - p.start) });
        try {
          const m = await production.probe(seg);
          const out = await hosted(seg, url => paid(id, { step: `part ${k + 1}`, model: MODELS.seedance, usd: p.billed * RATES.seedance, kind: 'video', timeoutMs: 900_000,
            input: { prompt: prompts.seedance, duration: p.billed, resolution: '720p', aspect_ratio: nearest(SEEDANCE_RATIOS, m.width, m.height), fps: 24, camera_fixed: false,
              generate_audio: false, watermark: false, use_virtual_avatar: true, reference_video: url, reference_images: images } }));
          made[k] = `swap-${id}-part-${k + 1}-${hex()}.mp4`;
          fs.writeFileSync(up(made[k]), out.bytes);
          record();
        } finally { fs.rmSync(seg, { force: true }); }
      }
      stage(id, parts.length > 1 ? 'joining the parts' : 'trimming it');
      await joinParts(parts, made.map(up), raw);
    } else {
      const refs = ['replace', 'kling'].includes(s.route) ? refsFor(c, s.route) : [];
      const images = refs.length ? await Promise.all(refs.map(r => jpegUri(r.path))) : null;
      prompts.instruction = s.route === 'kling' ? klingInstruction(c, plan, refs.length) : videoInstruction(c, plan, s.route);
      const send = async (file, p, k) => {
        if (s.route === 'kling') {
          // The part is the base that Kling edits; its own sound is not wanted (the original's is put back at the end).
          stage(id, `making ${parts.length > 1 ? `part ${k + 1} of ${parts.length}` : 'the video'} with ${ROUTES.kling.short}`);
          return paid(id, { step: parts.length > 1 ? `part ${k + 1}` : 'video', model: MODELS.kling, usd: p.billed * RATES.kling, kind: 'video', timeoutMs: 1_500_000,
            input: { prompt: prompts.instruction, mode: 'pro', reference_video: `data:video/mp4;base64,${fs.readFileSync(file).toString('base64')}`, video_reference_type: 'base',
              reference_images: images, keep_original_sound: false, generate_audio: false } });
        }
        const base = { resolution: '720p', save_audio: true, instruction_prompt: prompts.instruction, ...(s.route === 'animate' ? { image: await jpegUri(up(anchors[k].file)) } : { images }) };
        const inline = inlineBytes(file, base) <= INLINE_MAX_BYTES;
        const call = video => paid(id, { step: parts.length > 1 ? `part ${k + 1}` : 'video', model: MODELS[s.route], usd: p.billed * RATES.pruna, kind: 'video', timeoutMs: 1_200_000, input: { video, ...base } });
        stage(id, `making ${parts.length > 1 ? `part ${k + 1} of ${parts.length}` : 'the video'} with ${ROUTES[s.route].short}${inline ? '' : ' (sent as a temporary link)'}`);
        return inline ? call(`data:video/mp4;base64,${fs.readFileSync(file).toString('base64')}`) : hosted(file, call);
      };
      if (s.route === 'animate' && anchors.some(a => !a)) throw new Error('An anchor picture is missing: make it again.');
      if (parts.length === 1 && s.route !== 'kling') {
        // No cut: the whole video in one call, as before.
        fs.writeFileSync(raw, (await send(input, parts[0], 0)).bytes);
      } else {
        for (const [k, p] of parts.entries()) {
          if (made[k]) continue;
          // Kling takes 3-10 s: a shorter part is held on its last frame (cut off again when the parts are joined).
          const seg = s.route === 'kling' ? await cutPart(p, k, { sound: false, hold: Math.max(0, KLING_MIN + 0.1 - (p.end - p.start)) }) : await cutPart(p, k, { sound: Boolean(json(s.meta, {}).audio) });
          try {
            const out = await send(seg, p, k);
            made[k] = `swap-${id}-part-${k + 1}-${hex()}.mp4`;
            fs.writeFileSync(up(made[k]), out.bytes);
            record();
          } finally { fs.rmSync(seg, { force: true }); }
        }
        stage(id, parts.length > 1 ? 'joining the parts' : 'trimming it');
        await joinParts(parts, made.map(up), raw);
      }
      if (refs.length) prompts.refs = refs.map(r => r.file);
    }
    if (s.route === 'animate') {
      const used = anchors.filter(Boolean);
      prompts.anchor = used[0]?.prompt;
      if (used.length > 1) prompts.anchor_after_cut = used[1].prompt;
    }
    run('UPDATE character_swaps SET raw = ? WHERE id = ? AND brand_id = ?', path.basename(raw), id, B());
    await finishVideo(id, raw, prompts);
  } catch (e) { fail(id, e); }
}

// The parts back in one video: each trimmed to its own length (a model's extra seconds cut off), at one size and 30 fps.
async function joinParts(parts, files, out) {
  const { width, height } = await production.probe(files[0]);
  const chains = parts.map((p, k) => `[${k}:v]trim=0:${r3(p.end - p.start)},setpts=PTS-STARTPTS,scale=${width}:${height},fps=30,setsar=1[v${k}]`).join(';');
  await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `${chains};${parts.map((p, k) => `[v${k}]`).join('')}concat=n=${parts.length}:v=1:a=0[v]`,
    '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', out], { timeout: 300_000 });
}

async function runPhoto(id, s, c, plan) {
  const source = up(s.file);
  const m = await production.probe(source);
  const refs = refsFor(c, 'photo');
  const prompt = framePrompt(c, plan, { medium: 'photo', refs: refs.length });
  stage(id, 'making the picture');
  const out = await paid(id, { step: 'photo', model: MODELS.nano, usd: RATES.image, kind: 'image', timeoutMs: 300_000,
    input: { prompt, aspect_ratio: nearest(NANO_RATIOS, m.width, m.height), image_size: '2K', output_format: 'jpg', image_input: [await jpegUri(source, 2560), ...(await Promise.all(refs.map(r => jpegUri(r.path))))] } });
  const result = `swap-${id}-final-${hex()}.jpg`;
  fs.writeFileSync(up(result), out.bytes);
  stage(id, 'putting it next to the original');
  const compare = `swap-${id}-compare-${hex()}.jpg`;
  await sideBySide([source, up(result)], [0], up(compare), { tile: [540, 960] });
  const r = await production.probe(up(result));
  const checks = [{ name: 'Size', status: Math.min(r.width, r.height) >= 1080 ? 'pass' : 'warn', note: `${r.width}×${r.height}` },
    { name: 'Look', status: 'info', note: 'Compare it with the original: the face, the outline, the hands, the area he covered, the edges.' }];
  done(id, { result, compare, qa: { status: checks.some(x => x.status === 'warn') ? 'warn' : 'pass', checks, hints: [] }, prompts: { photo: prompt, refs: refs.map(x => x.file) } });
}

// A picture at the final size with the original sound from t=0 (moved by `offset` s to follow the picture), -14 LUFS.
async function withOriginalSound(s, picture, out, offset = 0) {
  const meta = json(s.meta, {});
  const kept = Number(meta.duration_kept);
  const size = finalSize(meta.width, meta.height);
  await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', picture, ...(meta.audio ? [...(offset ? ['-itsoffset', String(offset)] : []), '-i', up(s.input)] : []),
    '-map', '0:v:0', ...(meta.audio ? ['-map', '1:a:0'] : []), '-vf', `scale=${size.width}:${size.height}:flags=lanczos,setsar=1`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p',
    ...(meta.audio ? ['-c:a', 'aac', '-b:a', '192k'] : []), '-t', String(kept), '-movflags', '+faststart', out], { timeout: 600_000 });
  if (meta.audio) { try { await loudness.normalize(out); } catch (e) { log(s.id, 'loudness', e.message); } }
  return size;
}

// After the video, all free and local: the original sound from t=0 (moved to the picture when the motion shows an offset),
// 1080 wide, -14 LUFS, the checks, the comparison, whether the real background can be offered, and the manifest.
async function finishVideo(id, raw, prompts) {
  const s = get(id);
  const meta = json(s.meta, {});
  const input = up(s.input);
  const kept = Number(meta.duration_kept);
  stage(id, 'putting the original sound back');
  let align = { lag: 0, score: 0 };
  try { align = bestLag(await motion(input, kept), await motion(raw, kept)); } catch (e) { log(id, 'alignment', e.message); }
  // Only an offset the motion is sure of, and small, moves the sound; otherwise it starts at 0, as the original's.
  const offset = Math.abs(align.lag) >= 0.05 && Math.abs(align.lag) <= 0.5 && align.score >= 0.3 ? align.lag : 0;
  const result = `swap-${id}-final-${hex()}.mp4`;
  const size = await withOriginalSound(s, raw, up(result), offset);
  stage(id, 'checking it');
  const checked = await qa.check(up(result), { duration: kept, sound: Boolean(meta.audio), size: [size.width, size.height] });
  const hints = [];
  // Black bars: the result's picture narrower than the original's (a dark scene crops the same on both).
  const src = await production.probe(input);
  const a = await cropShare(input, src.width, src.height);
  const b = await cropShare(up(result), size.width, size.height);
  if (a.x - b.x > 0.03 || a.y - b.y > 0.03) hints.push({ what: 'Black bars: the result is narrower than the original.', fix: 'Make it again at 720p; Pruna at 1080p gave two black bars on the dance.' });
  // The first frames of the video, and of each part after a cut: still the original person or clothes there?
  for (const p of piecesOf(s).pieces) {
    try {
      const at = p.start ? r3(p.start + 0.05) : 0;
      const later = r3(p.start + Math.min(1, (p.end - p.start) / 2));
      const d0 = distance(await colours(input, at), await colours(up(result), at));
      const d1 = distance(await colours(input, later), await colours(up(result), later));
      if (d1 > 0.03 && d0 < d1 * 0.35) {
        hints.push(p.start ? { what: `After the cut at ${r1(p.start)} s the first frames may still show the original person or clothes: that start barely changed while later frames did.`, fix: 'Watch that moment next to the original. If so, make that part again; its call already says "from the very first frame".' }
          : { what: 'The first frames may still show the original person or clothes: the start barely changed while later frames did.', fix: 'Look at the start strip. If so, make it again; the instruction already says "from the very first frame".' });
      }
    } catch (e) { log(id, 'first frames', e.message); }
  }
  if (align.score < 0.3) hints.push({ what: `The result's moves follow the original only loosely (motion match ${align.score}).`, fix: 'Watch it next to the original before using it.' });
  stage(id, 'putting it next to the original');
  const compare = `swap-${id}-compare-${hex()}.jpg`;
  const startStrip = `swap-${id}-start-${hex()}.jpg`;
  // With cuts, a moment from each part (just after its cut), where a dancer's own clothes would show.
  const after = piecesOf(s).pieces.slice(1).map(p => p.start + Math.min(0.4, (p.end - p.start) / 2));
  await sideBySide([input, up(result)], (after.length ? [0.5, ...after.slice(0, 5)] : [0, 0.5, kept * 0.25, kept * 0.5, kept * 0.9]).map(t => r2(Math.min(t, kept - 0.05))), up(compare));
  await sideBySide([input, up(result)], [0, 0.2, 0.4, 0.7, 1.0].filter(t => t < kept), up(startStrip));
  const status = hints.length && ['pass', 'info'].includes(checked.status) ? 'warn' : checked.status;
  stage(id, 'checking whether the camera stands still');
  const background = await freshBackground(get(id), raw);
  done(id, { result, compare, startStrip, qa: { ...checked, status, hints, align: { ...align, applied: offset } }, prompts, background });
}

// The end of a swap: its manifest (is_ai, human_review pending, the AI label on by default), on the row and next to the file.
function done(id, { result, compare, startStrip = null, qa: checked, prompts, background = null }) {
  const s = get(id);
  const c = characters.get(s.character_id);
  const bytes = fs.readFileSync(up(result));
  const calls = json(s.calls, []) || [];
  const manifest = {
    schema: 'vetto.swap/1', file: result, kind: `${s.media} ${s.route}`, made_at: new Date().toISOString(),
    source: { kind: s.source_kind, ref: s.source_ref, title: s.source_title, other_creator: Boolean(s.other_creator), file: s.file },
    character: { id: c?.id || s.character_id, name: c?.name || s.character_id, look: c?.look || null },
    request: s.prompt, instructions: json(s.plan, {}), route: s.route, provider: s.route === 'kling' ? 'replicate' : 'cloudflare-workers-ai',
    models: [...new Set(calls.filter(x => x.outcome === 'done').map(x => x.model))], resolution: s.media === 'photo' ? '2K' : s.route === 'kling' ? '1080p' : '720p, upscaled here',
    prompts, calls, estimate_usd: s.estimate_usd, paid_usd: s.paid_usd,
    ...(s.media === 'photo' ? {} : (() => {
      const split = piecesOf(s);
      return { cuts: split.cuts, parts: split.pieces.map(p => ({ start: p.start, end: p.end, billed_s: p.billed })), ...(split.joined.length ? { joined: split.joined } : {}) };
    })()),
    audio: s.media === 'photo' ? null : json(s.meta, {}).audio ? `the original sound from t=0${checked.align?.applied ? `, moved ${checked.align.applied} s to the picture` : ''}` : 'none (the source has none)',
    output_sha256: crypto.createHash('sha256').update(bytes).digest('hex'), qa_status: checked.status,
    ...(s.media === 'photo' ? {} : { background: 'generated' }),
    is_ai: true, human_review: 'pending', ai_label: true,
  };
  fs.writeFileSync(brandFile('uploads', `swap-${id}-manifest.json`), JSON.stringify(manifest, null, 2));
  run(`UPDATE character_swaps SET status = 'done', stage = NULL, error = NULL, result = ?, compare = ?, start_strip = ?, qa = ?, manifest = ?, finished_at = CURRENT_TIMESTAMP${background ? ', background = ?' : ''} WHERE id = ? AND brand_id = ?`,
    result, compare, startStrip, JSON.stringify(checked), JSON.stringify(manifest), ...(background ? [JSON.stringify(background)] : []), id, B());
}

// ---------------------------------------------------------------- the real background (lib/real-background.js)
// Optional, after a finished video: the original street under the generated character. Its state is one JSON on the row:
// { check, matte_orig, matte_gen, status, stage, error, estimate_usd, approved_by, approved_at, result, compare, sides, qa,
//   manifest, production_id }. The swap's own result is never replaced.
export const backgroundOf = s => json(s?.background, null) || {};
function setBackground(id, patch) {
  const next = { ...backgroundOf(get(id)), ...patch };
  run('UPDATE character_swaps SET background = ? WHERE id = ? AND brand_id = ?', JSON.stringify(next), id, B());
  return next;
}
const cents = x => Math.round(x * 100 + 1e-6) / 100;
// A cut-out still good for this swap: the original's while the video sent to the models is the same (a new try of the
// swap keeps it, as the anchor), the result's while the result is the same.
function keptCutOut(s, bg, key) {
  const k = bg?.[key];
  const of = key === 'matte_orig' ? s.input : s.raw;
  return k?.file && of && k.of === path.basename(of) && fs.existsSync(up(k.file)) ? k.file : null;
}
// What the step costs now: a cut-out of each video, about $0.0225 a second; the original's is not paid again when kept.
export function backgroundEstimate(s) {
  const secs = Math.ceil(Math.min(Number(json(s.meta, {})?.duration_kept) || 0, MAX_SECONDS) - 1e-9);
  const bg = backgroundOf(s);
  const name = characters.get(s.character_id)?.name || 'the character';
  const usd = cents(secs * realbg.RATE);
  const kept = { original: Boolean(keptCutOut(s, bg, 'matte_orig')), result: Boolean(keptCutOut(s, bg, 'matte_gen')) };
  const lines = [...(kept.original ? [] : [{ step: 'original', what: `the cut-out of the person in the original, ${secs} s × $${realbg.RATE}, bria`, usd }]),
    ...(kept.result ? [] : [{ step: 'result', what: `the cut-out of ${name} in the result, ${secs} s × $${realbg.RATE}, bria`, usd }])];
  return { usd: sum(lines.map(l => l.usd)), lines, kept };
}
// The cut-outs go to the model as a web URL (a data URI failed on Noah's dance), so a public https address is needed.
export function backgroundReadiness() {
  const missing = [];
  if (!(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID)) missing.push('the Cloudflare keys (CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in engine/.env)');
  if (!bin('ffmpeg') || !bin('ffprobe')) missing.push('ffmpeg');
  if (!publicBase()) missing.push('a public https address in PUBLIC_BASE_URL, which the cut-out model fetches the videos from');
  return { ok: !missing.length, missing, reason: missing.length ? `Not set up on this machine yet: ${missing.join('; ')}.` : null };
}
// The free check, on the video sent to the models: does the camera stand still?
async function cameraOf(s) {
  const at = new Date().toISOString();
  try {
    const r = await realbg.cameraCheck(up(s.input), { seconds: Number(json(s.meta, {})?.duration_kept) || undefined });
    return { fixed: r.fixed, reason: r.reason, still: r.still, low: r.low, run: r.run, at };
  } catch (e) { return { fixed: false, reason: `the camera could not be checked (${String(e.message).slice(0, 120)})`, error: true, at }; }
}
// The step's state for a video just finished: the camera checked, the original's cut-out kept if it still fits;
// what was made for an earlier result is left behind (its files stay on disk).
async function freshBackground(s, raw) {
  const before = backgroundOf(s);
  const keep = keptCutOut({ ...s, raw: path.basename(raw) }, before, 'matte_orig') ? { matte_orig: before.matte_orig } : {};
  return { ...keep, check: await cameraOf(s) };
}
// A swap finished before this step existed has no check yet: it runs once, in the background, when its page is opened.
const checking = new Set();
export const checkingCamera = id => checking.has(Number(id));
export async function checkCamera(id) {
  id = Number(id);
  if (checking.has(id)) return;
  checking.add(id);
  try {
    const s = get(id);
    if (s?.status === 'done' && s.media === 'video' && !backgroundOf(s).check) setBackground(id, { check: await cameraOf(s) });
  } finally { checking.delete(id); }
}
// Whether the step is offered on this swap, and if not, why, in plain words.
export function backgroundOffer(s) {
  if (s?.status !== 'done' || s.media !== 'video' || !s.raw) return { offered: false };
  const bg = backgroundOf(s);
  if (!fs.existsSync(up(s.raw)) || !fs.existsSync(up(s.input))) return { offered: false, reason: 'The videos it needs are no longer on this machine.' };
  const cuts = json(s.cuts, []) || [];
  if (cuts.length) return { offered: false, reason: `Not offered for this video: it cuts at ${cuts.map(r1).join(', ')} s. The original street can only be kept when the phone stands still for the whole clip.` };
  if (!bg.check) return { offered: false, checking: true };
  if (!bg.check.fixed) return { offered: false, reason: `Not offered for this video: ${bg.check.reason}. The original street can only be kept when the phone stands still for the whole clip.` };
  return { offered: true, estimate: backgroundEstimate(s), ready: backgroundReadiness() };
}
// "Keep the real background · $X": the approver's yes, then the cut-outs (paid) and the composite (free).
export function makeBackground(id, userId) {
  const s = get(id);
  if (!s) throw new Error('This does not exist.');
  if (backgroundOf(s).status === 'running') throw new Error('The real background is being made already.');
  const offer = backgroundOffer(s);
  if (!offer.offered) throw new Error(offer.reason || (offer.checking ? 'The camera is still being checked: try again in a moment.' : 'The real background is for a finished video.'));
  if (!offer.ready.ok) throw new Error(offer.ready.reason);
  canSpend(offer.estimate.usd, 'the real background');
  setBackground(id, { status: 'running', stage: 'starting', error: null, estimate_usd: offer.estimate.usd, approved_by: userId, approved_at: new Date().toISOString() });
  return runBackground(id);
}
async function hasAlpha(file) {
  const { stdout } = await sh('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt', '-of', 'csv=p=0', file]);
  return /^(yuva|rgba|bgra|argb|abgr|gbrap|ya)/.test(String(stdout).trim());
}
function failBackground(id, e) {
  log(id, 'real background:', e.message);
  const refused = e instanceof ProviderError && e.refused;
  setBackground(id, { status: refused ? 'refused' : 'error', stage: null,
    error: refused ? 'The cut-out model refused this video: its safety filter stopped it. Vetto does not work around a filter. The version without the real background stays as it is.' : String(e.message).slice(0, 600) });
}
// The checks of the composite, as lines and hints (never a block): the original person showing, the street against the
// original, the street's flicker against the original and the version without this step, the clean plate.
export function backgroundChecks(m, made, { name = 'him', people = 1 } = {}) {
  const checks = [
    { name: 'Original person showing', status: m.leak_frames ? 'warn' : 'pass', note: `${m.leak_frames} of ${m.frames} frames${m.leak_frames ? ` (at most ${m.leak_max_px} pixels at half size)` : ''}` },
    { name: 'Street', status: m.street_diff <= 3 ? 'pass' : 'warn', note: `${m.street_diff}/255 from the original, on average` },
    { name: 'Street flicker', status: m.flicker.with <= Math.max(m.flicker.original * 2, m.flicker.original + 0.15) ? 'pass' : 'warn',
      note: `${m.flicker.with} (the original ${m.flicker.original}${m.flicker.without !== null ? `, without this step ${m.flicker.without}` : ''})` },
    { name: 'Clean street', status: made.plate_holes_pct <= 2 ? 'pass' : 'info', note: `${made.plate_holes_pct}% of it never seen without the person: filled from around it` },
    { name: 'Still AI', status: 'info', note: `${name}'s face and body are generated, and his colours are not relit to match the street` },
  ];
  const hints = [];
  if (m.leak_frames) hints.push({ what: `The original person still shows in ${m.leak_frames} frame${m.leak_frames === 1 ? '' : 's'}, where ${name} does not cover them.`, fix: 'Watch the side-by-side at those moments; if it shows, use the version without the real background.' });
  if (checks[1].status === 'warn') hints.push({ what: 'The street differs from the original more than expected.', fix: 'Compare the three side by side; the light may have changed during the clip.' });
  if (checks[2].status === 'warn') hints.push({ what: 'The street flickers more than in the original.', fix: 'Watch where the original person was: the clean street may move a little against the frame.' });
  if (people > 1) hints.push({ what: 'More than one person is in the frame: the others stay as the model redrew them.', fix: 'Check the other people in the side-by-side.' });
  return { checks, hints };
}
// Three videos next to each other, the same height, with the sound of the last: the original, without, with.
async function threeUp(files, out, seconds) {
  const chains = files.map((f, i) => `[${i}:v]fps=30,scale=-2:640,setsar=1[v${i}]`).join(';');
  await sh('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `${chains};${files.map((f, i) => `[v${i}]`).join('')}hstack=inputs=${files.length}[v]`,
    '-map', '[v]', '-map', `${files.length - 1}:a?`, '-t', String(seconds), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], { timeout: 600_000 });
}

async function runBackground(id) {
  try {
    let s = get(id);
    const c = characters.get(s.character_id);
    const name = c?.name || s.character_id;
    const meta = json(s.meta, {});
    const kept = Number(meta.duration_kept);
    const input = up(s.input);
    const raw = up(s.raw);
    const stageOf = text => setBackground(id, { stage: text });
    const cutOuts = {};
    for (const [key, file, step, doing] of [['matte_orig', input, 'cut-out of the original', 'cutting out the person in the original'], ['matte_gen', raw, `cut-out of ${name}`, `cutting out ${name}`]]) {
      const have = keptCutOut(get(id), backgroundOf(get(id)), key);
      if (have) { cutOuts[key] = up(have); continue; }
      stageOf(`${doing} (bria)`);
      const out = await hosted(file, url => paid(id, { step, model: realbg.MODEL, usd: cents(Math.ceil(kept - 1e-9) * realbg.RATE), kind: 'video', timeoutMs: 1_200_000, input: realbg.matteRequest(url) }));
      const saved = `swap-${id}-cutout-${key === 'matte_orig' ? 'original' : 'result'}-${hex()}.mov`;
      fs.writeFileSync(up(saved), out.bytes);
      if (!await hasAlpha(up(saved))) throw new Error(`The ${step} came back without transparency, so it cannot be used. It was paid; a new try makes it again.`);
      setBackground(id, { [key]: { file: saved, of: path.basename(file) } });
      cutOuts[key] = up(saved);
    }
    s = get(id);
    const source = s.file && fs.existsSync(up(s.file)) && !isPicture(s.file) ? up(s.file) : input;
    const size = finalSize(meta.width, meta.height);
    const fps = await realbg.frameRate(input);
    const plate = await realbg.cleanPlate({ original: source, matte: cutOuts.matte_orig, w: size.width >> 1, h: size.height >> 1, fps, seconds: kept, onStage: stageOf });
    const picture = path.join(os.tmpdir(), `swap-${id}-real-${hex()}.mp4`);
    const result = `swap-${id}-real-${hex()}.mp4`;
    let made;
    try {
      made = await realbg.composite({ original: source, generated: raw, matteOriginal: cutOuts.matte_orig, matteGenerated: cutOuts.matte_gen, plate, out: picture,
        width: size.width, height: size.height, fps, seconds: kept, look: c?.look, onStage: stageOf });
      stageOf('putting the original sound back');
      await withOriginalSound(s, picture, up(result), Number(json(s.qa, {})?.align?.applied) || 0);
    } finally { fs.rmSync(picture, { force: true }); }
    stageOf('checking it');
    const checked = await qa.check(up(result), { duration: kept, sound: Boolean(meta.audio), size: [size.width, size.height] });
    const measured = await realbg.measure({ original: source, result: up(result), without: up(s.result), matteOriginal: cutOuts.matte_orig, matteGenerated: cutOuts.matte_gen, plate,
      width: size.width, height: size.height, fps, seconds: kept });
    const ours = backgroundChecks(measured, made, { name, people: Number(json(s.plan, {})?.people) || 1 });
    stageOf('putting the three next to each other');
    const compare = `swap-${id}-real-compare-${hex()}.jpg`;
    const sides = `swap-${id}-sides-${hex()}.mp4`;
    await sideBySide([input, up(s.result), up(result)], [0.5, kept * 0.25, kept * 0.5, kept * 0.75, kept * 0.9].map(r1), up(compare));
    await threeUp([input, up(s.result), up(result)], up(sides), kept);
    const status = ours.hints.length && ['pass', 'info'].includes(checked.status) ? 'warn' : checked.status;
    const qaOut = { ...checked, status, checks: [...ours.checks, ...checked.checks], hints: ours.hints, measured };
    // Its manifest: the swap's, for this file, with the cut-outs among the calls and the background marked original.
    const now = get(id);
    const bytes = fs.readFileSync(up(result));
    const calls = json(now.calls, []) || [];
    const manifest = {
      ...json(now.manifest, {}), file: result, kind: `${now.media} ${now.route}, real background`, made_at: new Date().toISOString(),
      background: 'original',
      real_background: { what: 'the original frames, a clean plate of the street where the original person was (per-pixel median of the frames without the person, from its cut-out), the generated person over it with a feathered edge; composed locally after the generation',
        cutout_model: realbg.MODEL, look: c?.look || null, settings: made.settings, street_grain: realbg.STREET_GRAIN, fps, plate_holes_pct: made.plate_holes_pct, plate_samples: made.plate_samples,
        camera: backgroundOf(now).check, measured, from: now.result, still_ai: `${name}'s face and body are generated; his colours are not relit to match the street` },
      models: [...new Set(calls.filter(x => x.outcome === 'done').map(x => x.model))], calls, estimate_usd: r2((Number(now.estimate_usd) || 0) + (Number(backgroundOf(now).estimate_usd) || 0)), paid_usd: now.paid_usd,
      output_sha256: crypto.createHash('sha256').update(bytes).digest('hex'), qa_status: status, is_ai: true, human_review: 'pending', ai_label: true,
    };
    fs.writeFileSync(brandFile('uploads', `swap-${id}-real-manifest.json`), JSON.stringify(manifest, null, 2));
    setBackground(id, { status: 'done', stage: null, error: null, result, compare, sides, qa: qaOut, manifest, finished_at: new Date().toISOString() });
  } catch (e) { failBackground(id, e); }
}

// "Make a piece from it": the result goes down the upload path (lib/production.js createUpload, then runUpload writes the
// words and renders, free), under a file of its own, marked AI with its character, and the AI label ticked by default.
// `version: 'real'` makes it from the result on the real background instead; each version can give one piece.
export async function makePiece(id, userId = null, { version = 'model' } = {}) {
  const s = get(id);
  if (s?.status !== 'done') throw new Error('It is not made yet.');
  const real = version === 'real';
  const bg = backgroundOf(s);
  if (real && bg.status !== 'done') throw new Error('The real background is not made yet.');
  const made = real ? bg.production_id : s.production_id;
  if (made && production.get(made)) throw new Error(`A piece was made from it already: #${made}.`);
  const from = up(real ? bg.result : s.result);
  if (!fs.existsSync(from)) throw new Error('Its file is missing.');
  const to = brandFile('uploads', `src-${crypto.randomBytes(12).toString('hex')}${path.extname(from)}`);
  fs.copyFileSync(from, to);
  try {
    const pid = await production.createUpload({ path: to, mimetype: s.media === 'photo' ? 'image/jpeg' : 'video/mp4' }, { userId });
    production.markCharacter(pid, s.character_id);
    if (real) setBackground(id, { production_id: pid });
    else run('UPDATE character_swaps SET production_id = ? WHERE id = ? AND brand_id = ?', pid, id, B());
    return pid;
  } catch (e) { fs.rmSync(to, { force: true }); throw e; }
}
