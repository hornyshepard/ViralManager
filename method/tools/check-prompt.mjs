#!/usr/bin/env node
// Checks a timed multi-shot clip prompt (method/templates/07-clip-timed.md) before any money is spent.
//   node method/tools/check-prompt.mjs prompt.txt [--duration 12] [--max-chars 2000]
//   cat prompt.txt | node method/tools/check-prompt.mjs
// Errors stop you; warnings are for the team to weigh. Exit code 1 only when there is an error.
// What it checks: shot times touch and add up (notes/6-clips/timecodes-touch-and-sum), shot length, words per second of
// speech, handles declared and used, one line spoken once, "then", filler words, "Label: value" lines, the blocks of the
// template, "no music", and the length of the whole call (notes/6-clips/prompt-size-by-job).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const MAX_CHARS = 2000;          // our video call: past this a swap test came out half right
export const MIN_SHOT = 1.5;            // seconds
export const MAX_WORDS_PER_SECOND = 2.5; // the same ceiling as the script budget in creative/4-create
export const FILLER = ['stunning', 'beautiful', 'gorgeous', 'flawless', 'epic', 'breathtaking', 'amazing', 'masterpiece', '8k', 'ultra-realistic', 'hyper-realistic'];
export const BLOCKS = ['REFERENCES', 'LOOK', 'SHOTS', 'SOUND', 'KEEP CONSISTENT'];

const num = s => Number(String(s).replace(',', '.'));
// 0.0-1.5s, 0.0–1.5 s, 0-4s, 0:00 to 0:08 at the start of a line.
const RANGE = /^\s*(?:(\d+):(\d{2})|(\d+(?:\.\d+)?))\s*(?:s\b)?\s*(?:–|—|-|to)\s*(?:(\d+):(\d{2})|(\d+(?:\.\d+)?))\s*s?\b/i;
const clock = (m, a, b, c) => (m[a] !== undefined ? num(m[a]) * 60 + num(m[b]) : num(m[c]));

export function shots(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = RANGE.exec(line);
    if (!m) return;
    out.push({ start: clock(m, 1, 2, 3), end: clock(m, 4, 5, 6), line: i + 1, text: line });
  });
  // The text of a shot runs until the next shot or a block heading.
  out.forEach((s, k) => {
    const to = k + 1 < out.length ? out[k + 1].line - 1 : lines.length;
    let body = lines.slice(s.line - 1, to);
    const cut = body.findIndex((l, j) => j > 0 && /^(SOUND|KEEP CONSISTENT|CONTINUITY|LOOK|CHARACTERS)\b/.test(l));
    if (cut > 0) body = body.slice(0, cut);
    s.body = body.join('\n');
  });
  return out;
}

const quoted = s => [...s.matchAll(/["“]([^"”\n]{2,})["”]/g)].map(m => m[1].trim());
const words = s => (s.match(/[\p{L}\p{N}']+/gu) || []).length;

const HEADING = /^[A-Z][A-Z ]{3,}(\b|$)/;
// The lines of a block: from its heading to the next all-caps heading.
export function blockText(text, name) {
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex(l => new RegExp(`^${name}\\b`).test(l));
  if (i < 0) return null;
  let j = i + 1;
  while (j < lines.length && !HEADING.test(lines[j])) j++;
  return { from: i, to: j, text: lines.slice(i + 1, j).join('\n') };
}

const norm = h => h.replace(/\s+/g, ' ').toLowerCase();

// A handle is declared at the start of a line in REFERENCES: "@name: ..." or "Image 2: ...".
export function declaredHandles(text) {
  const b = blockText(text, 'REFERENCES');
  const handles = new Set();
  for (const m of (b?.text || '').matchAll(/^\s*[-*]?\s*(@[\w-]+|Image\s*\d+)\s*[:\u2014-]/gim)) handles.add(norm(m[1]));
  return handles;
}

export function usedHandles(text) {
  const b = blockText(text, 'REFERENCES');
  const lines = text.split(/\r?\n/);
  const rest = b ? [...lines.slice(0, b.from), ...lines.slice(b.to)].join('\n') : text;
  const used = new Set();
  for (const m of rest.matchAll(/(@[\w-]+|\bImage\s*\d+\b)/gi)) used.add(norm(m[1]));
  return used;
}

export function check(text, { duration, maxChars = MAX_CHARS } = {}) {
  const errors = [];
  const warnings = [];
  const sh = shots(text);
  if (!sh.length) { errors.push('no timed shots found (write "0.0-1.5s: ..." at the start of a line)'); }

  if (sh.length) {
    if (Math.abs(sh[0].start) > 0.05) errors.push(`the first shot starts at ${sh[0].start}s, not 0`);
    sh.forEach((s, k) => {
      if (s.end <= s.start) errors.push(`line ${s.line}: shot ends (${s.end}s) before it starts (${s.start}s)`);
      const len = s.end - s.start;
      if (len > 0 && len < MIN_SHOT - 0.001) warnings.push(`line ${s.line}: shot of ${len.toFixed(1)}s is under ${MIN_SHOT}s; the model may not resolve it`);
      if (k > 0 && Math.abs(s.start - sh[k - 1].end) > 0.05) errors.push(`line ${s.line}: starts at ${s.start}s but the shot before ends at ${sh[k - 1].end}s (shots must touch)`);
    });
    const total = sh[sh.length - 1].end;
    const declared = duration ?? (/(\d+(?:\.\d+)?)[- ]?(?:second|s)\b(?!\w)/i.exec(text.split(/\r?\n/).slice(0, 4).join(' '))?.[1]);
    if (declared !== undefined && Math.abs(total - num(declared)) > 0.05) errors.push(`shots add up to ${total}s but the clip is declared as ${declared}s`);
    if (total > 12.001) warnings.push(`${total}s is over our 12 s limit per request; split it into two generations`);

    sh.forEach(s => {
      const spoken = quoted(s.body);
      const len = Math.max(s.end - s.start, 0.01);
      const w = spoken.reduce((a, q) => a + words(q), 0);
      if (spoken.length && w / len > MAX_WORDS_PER_SECOND) warnings.push(`line ${s.line}: ${w} spoken words in ${len.toFixed(1)}s is ${(w / len).toFixed(1)} words/s (max ${MAX_WORDS_PER_SECOND}); cut words first`);
      if (/\b(then|followed by|and then)\b/i.test(s.body.replace(/"[^"]*"/g, ''))) warnings.push(`line ${s.line}: "then" in a shot; one action per shot (split it or cut it)`);
      if (!/BACKGROUND/i.test(s.body)) warnings.push(`line ${s.line}: no BACKGROUND line in this shot`);
    });

    const spokenAll = new Map();
    sh.forEach(s => quoted(s.body).forEach(q => spokenAll.set(q, [...(spokenAll.get(q) || []), s.line])));
    for (const [q, at] of spokenAll) if (at.length > 1) errors.push(`"${q}" is spoken in more than one shot (lines ${at.join(', ')}); each line is spoken exactly once`);
  }

  for (const b of BLOCKS) if (!new RegExp(`^${b}\\b`, 'm').test(text)) warnings.push(`block "${b}" is missing (see templates/07-clip-timed.md)`);
  if (!/\bno music\b|\bno score\b|\bno music\b/i.test(text)) warnings.push('no "no music" line; add it to SOUND');

  const decl = declaredHandles(text);
  const used = usedHandles(text);
  for (const h of used) if (decl.size && !decl.has(h)) errors.push(`handle ${h} is used but not declared in REFERENCES`);
  for (const h of decl) if (!used.has(h)) warnings.push(`handle ${h} is declared but never used`);

  for (const f of FILLER) if (new RegExp(`(^|[^\\p{L}\\p{N}])${f}($|[^\\p{L}\\p{N}])`, 'iu').test(text)) warnings.push(`filler word "${f}": write what you see instead`);
  sh.forEach(s => s.body.split(/\r?\n/).forEach((l, i) => {
    const bare = i === 0 ? l.replace(RANGE, '').replace(/^\s*[:\u2014\u2013-]\s*/, '') : l;
    if (/^[A-Z][a-z]+: \S/.test(bare) && !/^BACKGROUND/.test(bare)) warnings.push(`line ${s.line + i}: a "Label: value" line can be drawn as text; use a sentence`);
  }));

  if (text.length > maxChars) warnings.push(`${text.length} characters; over ${maxChars} one call drops instructions (the sources range from 80 to 260 words per shot)`);
  return { errors, warnings, shots: sh.length, chars: text.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const duration = opt('--duration');
  const maxChars = opt('--max-chars');
  const file = args[0];
  const text = fs.readFileSync(file || 0, 'utf8');
  const r = check(text, { duration: duration && num(duration), maxChars: maxChars ? Number(maxChars) : MAX_CHARS });
  for (const e of r.errors) console.log(`ERROR  ${e}`);
  for (const w of r.warnings) console.log(`warn   ${w}`);
  console.log(`${r.shots} shots, ${r.chars} characters, ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
  process.exit(r.errors.length ? 1 : 0);
}
