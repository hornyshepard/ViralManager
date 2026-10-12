// Free, local checks from the content method (../method, PR #124): what makes a paid clip come back wrong, caught before
// anything is paid. They sit next to the shot-list checks (lib/shots.js issues and realism, lib/copylint.js scriptIssues)
// and do not repeat them. Every hint names the method note that explains it (`note`, an id in method/notes), so the page
// can open the reason next to it. They warn or suggest; none of them blocks a generation: the team decides.
// The engine only reads the notes: nothing here changes a prompt a model gets.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { BILLED_MIN, billed } from './shots.js';

// The method folder, like the creative one (lib/playbook.js CREATIVE_DIR): ENGINE_METHOD_DIR, or ../method next to the
// engine. Read when a note is asked for, so a test can point it elsewhere.
export const methodDir = () => path.resolve(process.env.ENGINE_METHOD_DIR || path.join(ROOT, '..', 'method'));
export const notesDir = () => path.join(methodDir(), 'notes');
export const NOTE_ID = /^[a-z0-9-]+$/;

// ---------------------------------------------------------------- the notes (read only)
// A note's file is method/notes/<stage>/<id>.md (lint-notes.mjs keeps the file name and the id the same). Only plain
// files inside the notes folder are read: no symbolic links, nothing outside it.
function fileOf(id) {
  if (!NOTE_ID.test(String(id || ''))) return null;
  let root;
  try { root = fs.realpathSync(notesDir()); } catch { return null; }
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()); } catch { return null; }
  for (const d of dirs) {
    const f = path.join(root, d.name, `${id}.md`);
    let st;
    try { st = fs.lstatSync(f); } catch { continue; }
    if (!st.isFile()) continue;
    if (path.dirname(path.dirname(f)) !== root) continue;
    return f;
  }
  return null;
}

export const hasNote = id => Boolean(fileOf(id));

const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Bold, code, [[note]] links and [text](link) (shown as its text: the method's relative links do not resolve here).
function inline(s) {
  return escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[\[([a-z0-9-]+)\]\]/g, (m, id) => `<a href="/api/method/note/${id}">${id}</a>`)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
}
const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
// The note's Markdown as small, safe HTML: paragraphs, lists and tables. Everything is escaped first.
export function noteHtml(body) {
  const out = [];
  for (const block of String(body || '').split(/\r?\n\s*\r?\n/)) {
    const lines = block.split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) continue;
    if (lines.every(l => l.trim().startsWith('|'))) {
      const rows = lines.filter(l => !/^\s*\|?\s*:?-{2,}/.test(l)).map(cells);
      const [head, ...rest] = rows;
      out.push(`<table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rest.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    } else if (lines.every(l => /^\s*[-*]\s+/.test(l))) {
      out.push(`<ul>${lines.map(l => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`);
    } else {
      // A paragraph that opens a list ("**Starting point.**" then "- ..." lines) keeps both.
      const k = lines.findIndex(l => /^\s*[-*]\s+/.test(l));
      if (k > 0 && lines.slice(k).every(l => /^\s*[-*]\s+/.test(l))) {
        out.push(`<p>${inline(lines.slice(0, k).join(' '))}</p>`, `<ul>${lines.slice(k).map(l => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`);
      } else out.push(`<p>${lines.map(inline).join('<br>')}</p>`);
    }
  }
  return out.join('\n');
}

// One note: { id, title, status, stage, kind, links, body (Markdown), html }, or null when there is no such note.
export function note(id) {
  const f = fileOf(id);
  if (!f) return null;
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch { return null; }
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  if (meta.id && meta.id !== id) return null;
  const body = m[2].trim();
  return { id, title: meta.title || id, status: meta.status || '', stage: meta.stage || '', kind: meta.kind || '',
    links: String(meta.links || '').split(',').map(x => x.trim()).filter(x => NOTE_ID.test(x)), body, html: noteHtml(body) };
}

// ---------------------------------------------------------------- the new checks
const unquoted = s => String(s || '').replace(/"[^"]*"|“[^”]*”/g, ' ');
const quotes = s => [...String(s || '').matchAll(/"([^"\n]{2,})"|“([^”\n]{2,})”/g)].map(m => (m[1] || m[2]).trim());
const normal = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const wordCount = s => normal(s).split(' ').filter(Boolean).length;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const usd = x => `$${(Math.round(x * 100) / 100).toFixed(2)}`;

// camera-motion-not-equipment: a thing that carries the camera, named as an object, is drawn in the picture.
const CARRIER = /\b(fpv|drones?|quadcopters?|gimbals?|selfie[- ]sticks?|tripods?|steadicams?|camera ?(rigs?|operators?|crew|m[ae]n)|film crew)\b/i;
// The camera or the phone handled or set down as an object ("places the camera", "holds the phone", "the phone rests on").
const HANDLED = /\b(plac(e|es|ed|ing)|sets?|setting|puts?|putting|props?|propped|propping|leans?|leaning|leaned|rests?|resting|rested|lowers?|lowering|lowered|lifts?|lifting|lifted|rais(e|es|ed|ing)|picks? up|picked up|picking up|holds?|holding|held|grabs?|grabbed|grabbing|points?|pointing|pointed|aims?|aiming|aimed|flips?|flipped|flipping)\s+(?:(?:the|a|an|his|her|their|its|my|your|one)\s+)?(?:\w+\s+){0,2}?(camera|phone|smartphone|iphone)s?\b/i;
const LYING = /\b(camera|phone|smartphone|iphone)\s+(is|sits|lies|rests|stands|leans)\s+(on|in|against|by|next to)\b/i;

// closing-frame and the sound of our clips: someone talks in a shot. "No talking or lip movement", "without speaking"
// and "stops talking" are not talking.
const TALK_WORDS = 'talk(?:s|ed|ing)?|speak(?:s|ing)?|spoke|say(?:s|ing)?|said|tell(?:s|ing)?|told|explain(?:s|ed|ing)?|chat(?:s|ted|ting)?|whisper(?:s|ed|ing)?|shout(?:s|ed|ing)?|yell(?:s|ed|ing)?|sing(?:s|ing)?|sang|mouth(?:s|ed|ing)|lip[- ]?sync\\w*|lip movements?|monologue|rant(?:s|ed|ing)?|words?';
const TALK = new RegExp(`\\b(${TALK_WORDS.replace(/\|words\?$/, '')})\\b`, 'i');
const NOT_TALK = new RegExp(`\\b(no|not|without|never|stops?|stopped|stopping|finish(?:es|ed)?|done)\\s+(?:\\w+\\s+)?(?:${TALK_WORDS})(?:,?\\s+(?:or|and|nor)\\s+(?:${TALK_WORDS}))*\\b`, 'gi');
const talks = s => TALK.test(unquoted(s).replace(NOT_TALK, ' ')) || quotes(s).some(q => wordCount(q) >= 2);
// A defined last picture in the clip's own direction (the end state goes to the next shot's picture, not to this clip).
const CLOSES = /\b(ends? (on|with|holding|in|still|by|looking|frozen)|ending (on|with|in)|final (pose|frame|beat|state|look|position|picture)|hold(s|ing)? (still|the pose|a pose|her pose|his pose|their pose|the look|that look|the frame)|falls? silent|goes? quiet|mouth (closes|closed|shut)|lips? (close|closed|shut|together)|no (more )?(talking|lip movement))\b/i;
const FADE = /\b(fades? (out|away|to black|to white)|fade-?out|fading (out|away|to black)|dissolves? (to|into) black)\b/i;

// The hints of a script's shot list, with the note each comes from: [{ text, note, kind: 'warning' | 'suggestion' }].
// `rate` is what a second of clip costs (lib/production.js RATES.second), to say what a short shot leaves unused.
export function check(script, { rate = 0 } = {}) {
  if (!script?.locked) return [];
  const out = [];
  const add = (text, note, kind = 'warning') => out.push({ text, note, kind });
  const shots = script.shots || [];
  for (const [i, s] of shots.entries()) {
    const n = `shot ${i + 1}`;
    const direction = [s.prompt, s.opening, s.end_state].filter(Boolean).join('. ');
    const carrier = unquoted(`${direction}. ${s.camera || ''}`).match(CARRIER);
    const handled = unquoted(direction).match(HANDLED) || unquoted(direction).match(LYING);
    if (carrier) add(`${n}: "${carrier[0]}" is a thing the model can draw into the picture; describe how the picture moves instead ("a fast glide over the roofs", "the view lowers onto the table")`, 'camera-motion-not-equipment');
    else if (handled) add(`${n}: "${handled[0]}" names the ${/phone/i.test(handled[0]) ? 'phone' : 'camera'} as an object, so the model may draw it. If it is the camera filming, describe how the view moves; if it belongs in the picture, leave it`, 'camera-motion-not-equipment');

    const spoken = talks(`${s.prompt || ''} ${s.opening || ''}`);
    if (spoken) {
      add(`${n}: someone talks, but our clips are made without speech (any voice is added afterwards), so the lips move with no words. Keep the mouth closed in this shot, or use real footage of someone talking`, 'lip-sync-from-audio');
      if (!CLOSES.test(unquoted(s.prompt))) add(`${n}: you can try ending the direction with "ends holding a final pose, no talking or lip movement", so the last frames do not slip back to an earlier pose. Not tested by us yet; the sources disagree for fast action`, 'closing-frame', 'suggestion');
    }
    const fade = unquoted(direction).match(FADE);
    if (fade) add(`${n}: "${fade[0]}": the model really fades, and the seconds you pay for go dark. End on a cut and fade in the edit, for free`, 'closing-frame');
  }

  // canonical-lines: one line, said once.
  const lines = new Map();
  for (const [i, v] of (script.voice || []).entries()) {
    const k = normal(v?.text);
    if (k && wordCount(k) >= 2) lines.set(k, [...(lines.get(k) || []), `voice line ${i + 1}`]);
  }
  for (const [i, s] of shots.entries()) {
    for (const q of new Set(quotes(`${s.prompt || ''} ${s.opening || ''}`).map(normal))) {
      if (q && wordCount(q) >= 2) lines.set(q, [...(lines.get(q) || []), `shot ${i + 1}`]);
    }
  }
  for (const [k, where] of lines) {
    if (where.length > 1) add(`"${k}" is said in ${where.slice(0, -1).join(', ')} and ${where.at(-1)}; each line is said once, or the model and the voice repeat it`, 'canonical-lines');
  }

  // duration-headroom: a clip shorter than the shortest one the model renders is paid in full and cut.
  const short = shots.filter(s => s.end - s.start < BILLED_MIN - 1e-9);
  if (short.length) {
    const len = short.reduce((a, s) => a + (s.end - s.start), 0);
    const paid = short.reduce((a, s) => a + billed(s), 0);
    const lost = Math.round((paid - len) * 10) / 10;
    add(`${plural(short.length, 'shot')} under ${BILLED_MIN} s: the video model bills ${paid} s for ${Math.round(len * 10) / 10} s of picture, so ${lost} s${rate ? ` (about ${usd(lost * rate)})` : ''} ${lost === 1 ? 'is' : 'are'} paid and cut away. Joining a short shot to the one next to it costs less`, 'duration-headroom');
  }
  return out;
}

// ---------------------------------------------------------------- the note behind an existing check
// The shot-list, realism and copy checks (lib/shots.js, lib/copylint.js) stay as they are; this finds the method note that
// explains each one, so the page can open it. null when no note fits.
const EXPLAINS = [
  [/chains actions|actions in [\d.]+s/, 'one-action-per-shot'],
  [/the clip prompt has \d+ words/, 'prompt-size-by-job'],
  [/says nothing visible|pulls the picture toward an advert/, 'failure-ai-polish'],
  [/names something visible/, 'negatives-for-video'],
  [/names no move|keep one move|the phone is propped, so it cannot/, 'camera-vocabulary'],
  [/repeat the locked name word for word|but no locked person/, 'lock-before-shots'],
  [/hands handling food/, 'hands-and-utensils'],
  [/renders badly; (change the food|leave it out)/, 'format-food-asmr'],
  [/^voice line \d+: [\d.]+ words\/s|spoken words for/, 'line-length-math'],
  [/^shot 1 starts at|^the shots end at|^gap between shot|overlaps shot \d+$|^shot \d+: [\d.]+s \(m(in|ax)/, 'timecodes-touch-and-sum'],
];
export const explain = text => EXPLAINS.find(([re]) => re.test(String(text || '')))?.[1] || null;
