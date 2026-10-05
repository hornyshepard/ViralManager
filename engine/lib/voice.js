// Voice over a generated video, with captions that follow the spoken words (system/CONTENT-BRAIN.md section 4).
// A person picks a voice on the production's page; there is none by default. The shot list's voice lines are then
// spoken by Cloudflare's inworld/tts-2, through the Hypit Provider (production/hypit/packages/provider-cloudflare), which
// maps Hypit's Voice Design request to it. One small Hypit build makes the voice first, line by line; the engine
// exports each line, reads where its words fall, and places the lines on the video's time without overlap. The video
// build then lays the voice over the shots (the clips' own sound goes quieter under it) and writes the captions:
// a few words at a time, the word being said in FeedMe coral.
// Where the words fall: the Provider asks Cloudflare for word timings and writes them into the audio file's comment
// tag ("feedme-words:" and JSON). Cloudflare documents the request field but not the answer, so without them the words
// are spread over the speech this laptop hears in the file (ffmpeg), by their length. The page says which it was.
// The real voice route is not confirmed by a paid call yet, so it stays off until ENGINE_VOICE=on. The one-cent test that
// confirms it is written down in production/hypit/README.md ("Voice").
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { bin } from './videopack.js';
import { run, json } from './db.js';

export const MODEL = 'inworld/tts-2';
// Published on the model page, checked 5 Oct 2026: $0.000025 per character of text.
export const RATE = 0.000025;
export const TEXT_MAX = 2000;
// A short list of Inworld's preset voices (Cloudflare's input schema lists about 100), with Inworld's own descriptions
// (docs.inworld.ai, List TTS Voices, read 5 Oct 2026). Hear them in the first real test before adding more.
export const VOICES = [
  { id: 'Ashley', note: 'a warm, natural woman' },
  { id: 'Alex', note: 'an energetic, expressive man, mid-range' },
  { id: 'Dennis', note: 'a middle-aged man, smooth, calm and friendly' },
];
export const voiceOf = id => VOICES.find(v => v.id === id) || null;
// The Runtime Profile binding that sends Hypit's Voice Design request to the FeedMe Provider.
export const BINDING = '@hypit/fishaudio-speech@1#voice-design-1';

export const enabled = () => /^(1|on|true|yes)$/i.test(String(process.env.ENGINE_VOICE || '').trim());

// Why voice cannot be chosen on this machine, or null when it can.
export function unavailable(hypitDir) {
  if (!enabled()) return 'Voice is off on this machine until its first real test passes (ENGINE_VOICE=on in engine/.env).';
  let profile = null;
  try { profile = JSON.parse(fs.readFileSync(path.join(hypitDir, 'hypit.runtime.json'), 'utf8')); } catch { /* reported below */ }
  if (!profile?.bindings?.[BINDING]) return `production/hypit/hypit.runtime.json does not send ${BINDING} to the Cloudflare Provider yet (see hypit.runtime.example.json).`;
  return null;
}

// ---------------------------------------------------------------- the lines and their cost
const clean = t => String(t ?? '').replace(/\s+/g, ' ').trim();
// The shot list's voice lines ({start, end, text}, claude.writeScript), in order, with their words cleaned.
export const linesOf = script => (script?.voice || []).map(v => ({ start: Math.max(0, Number(v.start) || 0), end: Number(v.end) || 0, text: clean(v.text).slice(0, TEXT_MAX) }))
  .filter(v => v.text).sort((a, b) => a.start - b.start);
export const characters = script => linesOf(script).reduce((n, l) => n + l.text.length, 0);
export const cost = script => characters(script) * RATE;
// Same lines in the same voice: the voice already made is used again.
export const keyOf = (voiceId, lines) => crypto.createHash('sha1').update(JSON.stringify([voiceId, lines.map(l => l.text)])).digest('hex').slice(0, 16);
export const wordsOf = text => clean(text).split(' ').filter(Boolean);

// ---------------------------------------------------------------- where the words fall
const sh = (cmd, args) => new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout: 60000, maxBuffer: 8 * 1024 * 1024 },
  (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop() || err.message}`)) : resolve({ stdout: String(stdout), stderr: String(stderr) }))));
const r2 = v => Math.round(v * 100) / 100;

// The audio's length and its comment tag.
async function probeAudio(file) {
  const { stdout } = await sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags=comment', '-of', 'json', file]);
  const f = JSON.parse(stdout).format || {};
  const tags = Object.fromEntries(Object.entries(f.tags || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return { duration: Number(f.duration) || 0, comment: String(tags.comment || '') };
}

// The words the Provider wrote into the file: [{ w, s, e }] in seconds, or null.
export const WORDS_TAG = 'feedme-words:';
export function taggedWords(comment) {
  const at = String(comment || '').indexOf(WORDS_TAG);
  if (at < 0) return null;
  try {
    const list = JSON.parse(String(comment).slice(at + WORDS_TAG.length));
    const ok = Array.isArray(list) && list.length && list.every(x => typeof x?.w === 'string' && Number.isFinite(x.s) && Number.isFinite(x.e) && x.e >= x.s);
    return ok ? list : null;
  } catch { return null; }
}

// Where the speech starts and ends in the file, from the silence ffmpeg hears at its edges.
async function speechSpan(file, duration) {
  try {
    const { stderr } = await sh('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'silencedetect=noise=-40dB:d=0.08', '-f', 'null', '-']);
    const starts = [...stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map(m => Number(m[1]));
    const ends = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map(m => Number(m[1]));
    const from = starts.length && starts[0] <= 0.05 && ends.length ? ends[0] : 0;
    const lastStart = starts.at(-1);
    const to = lastStart !== undefined && lastStart > from && (ends.length < starts.length || ends.at(-1) >= duration - 0.05) ? lastStart : duration;
    return to - from >= 0.2 ? { from, to } : { from: 0, to: duration };
  } catch { return { from: 0, to: duration }; }
}

// The words spread over [from, to] by their length, a little longer after a comma or a full stop.
export function spread(words, from, to) {
  const weight = w => w.replace(/[^\p{L}\p{N}]/gu, '').length + 1.5 + (/[.!?]$/.test(w) ? 3 : /[,;:]$/.test(w) ? 1.5 : 0);
  const total = words.reduce((a, w) => a + weight(w), 0) || 1;
  let t = from;
  return words.map(w => {
    const len = (to - from) * weight(w) / total;
    const out = { text: w, start: r2(t), end: r2(t + len) };
    t += len;
    return out;
  });
}

// One spoken line: { duration, words: [{ text, start, end }] from the start of its file, timing: measured | estimated }.
// The words shown are the shot list's own; measured times are used when they match them one for one.
export async function measure(file, text) {
  const { duration, comment } = await probeAudio(file);
  if (!duration) throw new Error('The voice came back without sound.');
  const words = wordsOf(text);
  const tagged = taggedWords(comment);
  if (tagged && tagged.length === words.length) {
    return { duration: r2(duration), timing: 'measured', words: words.map((w, i) => ({ text: w, start: r2(tagged[i].s), end: r2(Math.min(duration, tagged[i].e)) })) };
  }
  const span = tagged ? { from: tagged[0].s, to: Math.min(duration, tagged.at(-1).e) } : await speechSpan(file, duration);
  return { duration: r2(duration), timing: 'estimated', words: spread(words, span.from, span.to) };
}

// ---------------------------------------------------------------- the lines on the video's time
// Each line starts at its time in the shot list, or just after the line before when that one is still speaking.
// A voice that runs past the end of the video stops the production here, before the video is paid for.
export const GAP = 0.15;
export function place(lines, measured, duration) {
  let free = 0;
  return lines.map((l, i) => {
    const m = measured[i];
    const at = r2(Math.max(l.start, free));
    free = at + m.duration + GAP;
    if (at + m.duration > duration + 0.05) {
      throw new Error(`The voice is too long for this ${duration} s video: line ${i + 1} ends at ${(at + m.duration).toFixed(1)} s. Shorten the voice lines, or write a longer shot list.`);
    }
    return { text: l.text, at, duration: m.duration, timing: m.timing, words: m.words.map(w => ({ text: w.text, start: r2(at + w.start), end: r2(at + w.end) })) };
  });
}

// The captions: at most 3 words or 16 characters on screen, a new group after a pause or a punctuation mark.
// A group stays a moment after its last word, never into the next one.
export const CUE = { words: 3, chars: 16, pause: 0.35, hold: 0.3 };
export function cues(placed) {
  const groups = [];
  for (const line of placed) {
    let cur = [];
    const flush = () => { if (cur.length) groups.push(cur); cur = []; };
    for (const w of line.words) {
      const prev = cur.at(-1);
      if (prev && (cur.length >= CUE.words || [...cur, w].map(x => x.text).join(' ').length > CUE.chars || w.start - prev.end > CUE.pause)) flush();
      cur.push(w);
      if (/[.!?,;:]$/.test(w.text)) flush();
    }
    flush();
  }
  return groups.map((words, k) => ({ words, start: words[0].start, end: r2(Math.min(words.at(-1).end + CUE.hold, groups[k + 1]?.[0].start ?? Infinity)) }));
}

// ---------------------------------------------------------------- the voice build
// Each line is one Voice Design request named line-<n>; Hypit exports its audio as line-<n>.reference.
export const lineId = n => `line-${n}`;
export const outputOf = n => `${lineId(n)}.reference`;

// Makes the voice of a production before its video: one Hypit build of only the lines (about RATE a character), each
// line exported into the uploads folder, measured and placed. The same lines in the same voice are used again, so a
// failed video build never pays for the voice twice. `project()` writes the voice's Hypit project and returns its Run
// file; `runner` is lib/production.js's. Saves and returns { key, voice_id, build_id, lines: [{ text, at, duration,
// timing, words, file }] }, or null when the shot list has no voice line.
export async function make(p, script, { runner, project, uploadDir }) {
  const lines = linesOf(script);
  if (!lines.length) return null;
  const key = keyOf(p.voice_id, lines);
  const before = json(p.voice, null);
  if (before?.key === key && filesOf(before).length === lines.length && filesOf(before).every(f => fs.existsSync(path.join(uploadDir, f)))) return before;
  run('UPDATE productions SET stage = ? WHERE id = ?', 'making the voice', p.id);
  const buildId = await runner.build({ runFile: project(lines), onBuild: () => {},
    onProgress: s => run('UPDATE productions SET stage = ? WHERE id = ?', `making the voice: ${s}`, p.id) });
  const files = lines.map((_, i) => `prod-${p.id}-voice-${i + 1}-${crypto.randomBytes(6).toString('hex')}.mp3`);
  let placed;
  try {
    for (const [i, f] of files.entries()) await runner.get({ build: buildId, output: outputOf(i + 1), to: path.join(uploadDir, f) });
    const measured = [];
    for (const [i, f] of files.entries()) measured.push(await measure(path.join(uploadDir, f), lines[i].text));
    placed = place(lines, measured, Number(script.duration));
  } catch (e) {
    for (const f of files) fs.rmSync(path.join(uploadDir, f), { force: true });
    throw e;
  }
  for (const f of filesOf(before)) fs.rmSync(path.join(uploadDir, path.basename(f)), { force: true });
  const made = { key, voice_id: p.voice_id, model: MODEL, build_id: buildId, lines: placed.map((l, i) => ({ ...l, file: files[i] })), made_at: new Date().toISOString() };
  run('UPDATE productions SET voice = ? WHERE id = ?', JSON.stringify(made), p.id);
  return made;
}

// What the page says about a voice already made.
export const timingText = made => (made?.lines?.every(l => l.timing === 'measured') ? 'word timings from the voice model'
  : made?.lines?.some(l => l.timing === 'measured') ? 'word timings partly from the voice model, partly estimated' : 'word timings estimated from the sound');
export const filesOf = made => (made?.lines || []).map(l => l.file).filter(Boolean);
