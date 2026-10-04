// The creative slip-box (../creative): atomic Markdown notes that tell Claude how to write concepts,
// iterations, scripts and lines. Each note's `use:` field names the generation tasks that receive it.
// The tag vocabularies live here so the engine can validate Claude's answers; a test keeps them in sync with the notes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './config.js';

export const CREATIVE_DIR = path.resolve(process.env.ENGINE_CREATIVE_DIR || path.join(ROOT, '..', 'creative'));

export const ANGLE_TYPES = ['pain', 'desire', 'proof', 'identity', 'contrarian', 'urgency'];
export const HOOK_TYPES = ['curiosity', 'specificity', 'proof', 'urgency', 'contrarian', 'mechanism', 'identity'];
export const AWARENESS = ['unaware', 'problem-aware', 'solution-aware', 'product-aware', 'most-aware'];
export const HOOK_TESTS = ['3_second', 'specific', 'relevant', 'curiosity_gap', 'true', 'platform_fit', 'say_it_out_loud'];
export const HOOK_KILLERS = ['delay', 'confusion', 'irrelevance', 'disinterest'];
export const ELEMENTS = ['hook', 'situation', 'format', 'visual', 'awareness', 'territory'];
export const FRAMEWORKS = ['setup-payoff', 'pov', 'problem-solution-proof', 'hook-demo-cta'];
export const LINE_FAMILIES = ['campaign', 'end_card', 'caption_opener'];
export const TASKS = ['concepts', 'iterate', 'script', 'lines'];

const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

export function parseNote(text, file = '') {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  if (!meta.id || !meta.title) return null;
  return { id: meta.id, title: meta.title, stage: meta.stage || '', use: list(meta.use), links: list(meta.links),
    source: meta.source || '', body: m[2].trim(), file };
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith('.md') ? [p] : [];
  });
}

// Read on every call: the folder is small, and an edited note takes effect without a restart.
export function notes(dir = CREATIVE_DIR) {
  return walk(dir).map(f => parseNote(fs.readFileSync(f, 'utf8'), path.relative(dir, f))).filter(Boolean);
}

// The notes for one task, as prompt text. [[links]] become plain words.
export function forTask(task, dir = CREATIVE_DIR) {
  return notes(dir).filter(n => n.use.includes(task))
    .map(n => `## ${n.title}\n${n.body.replace(/\[\[([^\]]+)\]\]/g, '$1')}`).join('\n\n');
}

// The ids of the notes a task receives, for the generation log (lib/trace.js).
export const idsForTask = (task, dir = CREATIVE_DIR) => notes(dir).filter(n => n.use.includes(task)).map(n => n.id);

// A short fingerprint of the whole slip-box; stored with everything Claude writes, like brand_version.
export function version(dir = CREATIVE_DIR) {
  const h = crypto.createHash('sha256');
  for (const n of notes(dir)) h.update(`${n.id}\n${n.use.join(',')}\n${n.body}\n`);
  return h.digest('hex').slice(0, 10);
}

export const pick = (v, allowed) => (allowed.includes(String(v || '').trim().toLowerCase()) ? String(v).trim().toLowerCase() : null);

export function hookChecks(v) {
  if (!v || typeof v !== 'object') return null;
  return Object.fromEntries(HOOK_TESTS.map(t => [t, v[t] === true]));
}

// The four hook killers (create-hook-killers): a flag counts only with the quoted words that cause it.
export function hookAudit(v) {
  if (!v || typeof v !== 'object') return null;
  return Object.fromEntries(HOOK_KILLERS.map(k => {
    const words = String(v[k]?.words ?? '').trim().replace(/^["“”']+|["“”']+$/g, '').slice(0, 160);
    return [k, { flag: v[k]?.flag === true && Boolean(words), words: v[k]?.flag === true ? words : '' }];
  }));
}
export const killerFlags = audit => (audit ? HOOK_KILLERS.filter(k => audit[k]?.flag) : []);

export const passCount = checks => (checks ? HOOK_TESTS.filter(t => checks[t]).length : null);
