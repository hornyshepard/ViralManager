#!/usr/bin/env node
// Lints the method slip-box and builds INDEX.md.
//   node method/tools/lint-notes.mjs          check only (exit 1 on a problem)
//   node method/tools/lint-notes.mjs --index  check, then rewrite method/INDEX.md
// A note is method/notes/<stage>/<id>.md with frontmatter: id, title, stage, kind, applies, status, sources, links.
// Checks: unique ids that match the file name, the stage matches the folder, every link and [[link]] resolves, sources
// are known, status and kind are in the lists, templates and playbooks named in a note exist, and the notes stay short.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOTES = path.join(ROOT, 'notes');

export const STATUS = ['converged', 'single-source', 'contested', 'ours', 'time-sensitive'];
export const KINDS = ['principle', 'recipe', 'vocab', 'failure', 'route', 'format', 'cost'];
export const MAX_WORDS = 260;

const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : e.name.endsWith('.md') ? [p] : [];
}).sort();

export function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: m[2].trim() };
}
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

export function load() {
  return walk(NOTES).map(f => {
    const p = parse(fs.readFileSync(f, 'utf8'));
    return p && { ...p, file: path.relative(ROOT, f), folder: path.basename(path.dirname(f)) };
  });
}

export function lint() {
  const problems = [];
  const files = walk(NOTES);
  const notes = load();
  const sourceIds = new Set(fs.readdirSync(path.join(ROOT, 'sources')).map(f => /^(S\d+)/.exec(f)?.[1]).filter(Boolean));
  const byId = new Map();
  notes.forEach((n, i) => {
    const file = path.relative(ROOT, files[i]);
    if (!n) return problems.push(`${file}: no frontmatter`);
    const { meta, body } = n;
    for (const k of ['id', 'title', 'stage', 'kind', 'status', 'sources']) if (!meta[k]) problems.push(`${file}: missing ${k}`);
    if (meta.id !== path.basename(file, '.md')) problems.push(`${file}: id "${meta.id}" does not match the file name`);
    if (meta.stage !== n.folder) problems.push(`${file}: stage "${meta.stage}" is not its folder`);
    if (!STATUS.includes(meta.status)) problems.push(`${file}: unknown status "${meta.status}"`);
    if (!KINDS.includes(meta.kind)) problems.push(`${file}: unknown kind "${meta.kind}"`);
    for (const s of list(meta.sources)) if (!/^OURS:/.test(s) && !sourceIds.has(s)) problems.push(`${file}: unknown source "${s}"`);
    if (body.split(/\s+/).length > MAX_WORDS) problems.push(`${file}: over ${MAX_WORDS} words`);
    if (byId.has(meta.id)) problems.push(`${file}: duplicate id ${meta.id}`);
    byId.set(meta.id, n);
  });
  for (const n of notes.filter(Boolean)) {
    const linked = [...list(n.meta.links), ...[...n.body.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => m[1])];
    for (const l of linked) if (!byId.has(l)) problems.push(`${n.file}: links to missing note "${l}"`);
    for (const t of n.body.matchAll(/`templates\/([^`]+)`/g)) {
      if (!fs.existsSync(path.join(ROOT, 'templates', t[1]))) problems.push(`${n.file}: missing template ${t[1]}`);
    }
  }
  // Playbooks, templates and sources may link to any note here or to a note in ../creative.
  const creative = path.resolve(ROOT, '..', 'creative');
  const outside = new Set();
  if (fs.existsSync(creative)) {
    const w = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? w(path.join(d, e.name)) : e.name.endsWith('.md') ? [path.join(d, e.name)] : []));
    for (const f of w(creative)) { const id = /^id:\s*(\S+)/m.exec(fs.readFileSync(f, 'utf8'))?.[1]; if (id) outside.add(id); }
  }
  for (const dir of ['playbooks', 'templates', 'sources']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      const text = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      for (const m of text.matchAll(/\[\[([^\]]+)\]\]/g)) if (!byId.has(m[1]) && !outside.has(m[1])) problems.push(`${dir}/${f}: links to missing note "${m[1]}"`);
    }
  }
  return { problems, notes: notes.filter(Boolean) };
}

const STAGE_TITLES = {
  '0-intent': 'S0 Intent', '1-reference': 'S1 Reference', '2-story': 'S2 Story', '3-lock': 'S3 Lock', '4-plates': 'S4 Plates (images)',
  '5-frames': 'S5 Frames', '6-clips': 'S6 Clips', '7-sound': 'S7 Sound', '8-edit': 'S8 Edit', '9-check': 'S9 Check',
  '10-post': 'S10 Post and learn', failures: 'Failures and fixes', formats: 'Formats', routes: 'Routes and models', swap: 'Swap: our character in place of a person',
};
const ORDER = Object.keys(STAGE_TITLES);
const BADGE = { converged: 'converged', 'single-source': 'one source', contested: 'CONTESTED', ours: 'ours', 'time-sensitive': 'dated' };

export function indexText(notes) {
  const out = ['# Index of notes', '', 'Generated by `node method/tools/lint-notes.mjs --index`. Do not edit by hand.', '',
    `${notes.length} notes. Status: converged (two or more sources agree), one source, CONTESTED (sources disagree: see TESTS.md), ours (from our own work), dated (vendor facts that will age).`, ''];
  for (const stage of ORDER) {
    const ns = notes.filter(n => n.folder === stage).sort((a, b) => a.meta.id.localeCompare(b.meta.id));
    if (!ns.length) continue;
    out.push(`## ${STAGE_TITLES[stage]}`, '', '| Note | One line | Status |', '|---|---|---|');
    for (const n of ns) out.push(`| [${n.meta.id}](${n.file.replace(/^/, '')}) | ${n.meta.title} | ${BADGE[n.meta.status]} |`);
    out.push('');
  }
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problems, notes } = lint();
  if (problems.length) { console.error(problems.join('\n')); console.error(`\n${problems.length} problem(s)`); process.exit(1); }
  console.log(`${notes.length} notes, no problems`);
  if (process.argv.includes('--index')) {
    fs.writeFileSync(path.join(ROOT, 'INDEX.md'), indexText(notes));
    console.log('wrote method/INDEX.md');
  }
}
