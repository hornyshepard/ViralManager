// The ADC knowledge base (github.com/hornyshepard/adc-knowledge-base): atomic Romanian notes on strategy,
// insight, ideation, copy and channels, organised by skill. The Engine keeps a clone in data/knowledge,
// pulls it every 6 hours (it keeps growing), indexes the notes, and hands the relevant ones to Claude when it
// writes concepts, adaptations, lines and scripts. Claude cites the ids it used (stored with what it wrote), so every
// idea can be traced back to a note. Backend only: there is no page for it; `npm run kb:sync` pulls it by hand.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA_DIR } from './config.js';
import { db, one, all, run, tx } from './db.js';

export const KB_REPO = process.env.ENGINE_KB_REPO || 'hornyshepard/adc-knowledge-base';
export const KB_DIR = path.resolve(process.env.ENGINE_KB_DIR || path.join(DATA_DIR, 'knowledge', 'adc-knowledge-base'));
export const syncEnabled = () => process.env.ENGINE_KB_SYNC !== 'off';

db.exec(`CREATE TABLE IF NOT EXISTS kb_notes (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, title TEXT NOT NULL, skill TEXT, also TEXT NOT NULL DEFAULT '[]',
  kind TEXT, level TEXT, tags TEXT NOT NULL DEFAULT '[]', status TEXT, idea TEXT, application TEXT, example TEXT,
  body TEXT NOT NULL, path TEXT NOT NULL
)`);
db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
const getS = k => one('SELECT value FROM settings WHERE key = ?', k)?.value || null;
const setS = (k, v) => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v);

// ---------------------------------------------------------------- parsing (the subset of YAML the base uses)
export function parseNote(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) return null;
  const meta = {};
  let listKey = null;
  for (const line of m[1].split('\n')) {
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) { meta[listKey].push(clean(item[1])); continue; }
    const kv = /^([\w-]+):\s*(.*?)\s*(?:#.*)?$/.exec(line);
    if (!kv) continue;
    listKey = null;
    const [, k, v] = kv;
    if (v === '') { meta[k] = []; listKey = k; } else if (/^\[.*\]$/.test(v)) meta[k] = v.slice(1, -1).split(',').map(clean).filter(Boolean);
    else meta[k] = clean(v);
  }
  const body = m[2].replace(/<!--[\s\S]*?-->/g, '').trim();
  const section = name => {
    const s = new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(body);
    return s ? s[1].trim() : '';
  };
  const idea = /^>\s*\*\*Ideea în o frază:\*\*\s*(.+)$/m.exec(body)?.[1]?.trim() || '';
  return { meta, body, idea, application: section('Aplicare'), example: section('Exemplu') };
}
const clean = s => String(s).trim().replace(/^["']|["']$/g, '');

function* markdownFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === '90-library' || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* markdownFiles(p);
    else if (e.name.endsWith('.md')) yield p;
  }
}

// Rebuilds the index from the clone. Only notes with an id and a type count; the rest (README, templates) is skipped.
export function index(dir = KB_DIR) {
  if (!fs.existsSync(dir)) return 0;
  const rows = [];
  for (const file of markdownFiles(dir)) {
    const rel = path.relative(dir, file);
    if (rel.startsWith('_meta/templates')) continue;
    const n = parseNote(fs.readFileSync(file, 'utf8'));
    if (!n?.meta.id || !n.meta.type || !n.meta.title) continue;
    rows.push([n.meta.id, n.meta.type, n.meta.title, n.meta.skill || null,
      JSON.stringify(n.meta.also || []), n.meta.kind || null, n.meta.level || null, JSON.stringify(n.meta.tags || []),
      n.meta.status || null, n.idea, n.application, n.example, n.body, rel]);
  }
  tx(() => {
    run('DELETE FROM kb_notes');
    for (const r of rows) {
      run(`INSERT OR REPLACE INTO kb_notes (id, type, title, skill, also, kind, level, tags, status, idea, application, example, body, path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...r);
    }
  });
  return rows.length;
}

export function skills(dir = KB_DIR) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, '_meta', 'skills.json'), 'utf8')).skills || []; } catch { return []; }
}

// ---------------------------------------------------------------- sync with GitHub
function git(args, cwd) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim().split('\n').pop().slice(0, 200)));
      else resolve(String(stdout).trim());
    });
  });
}

export async function sync() {
  try {
    if (fs.existsSync(path.join(KB_DIR, '.git'))) await git(['pull', '--ff-only', '--quiet'], KB_DIR);
    else {
      fs.mkdirSync(path.dirname(KB_DIR), { recursive: true });
      await git(['clone', '--quiet', `https://github.com/${KB_REPO}.git`, KB_DIR]);
    }
    const commit = await git(['log', '-1', '--format=%h · %cd', '--date=format:%d %b %H:%M'], KB_DIR);
    const n = index();
    setS('kb_last_sync', new Date().toISOString()); setS('kb_commit', commit); setS('kb_error', '');
    return { notes: n, commit };
  } catch (e) {
    setS('kb_error', e.message);
    throw new Error(`Knowledge base sync failed: ${e.message}`);
  }
}

export function status() {
  const count = all('SELECT type, COUNT(*) n FROM kb_notes GROUP BY type');
  return {
    repo: KB_REPO, cloned: fs.existsSync(path.join(KB_DIR, '.git')), lastSync: getS('kb_last_sync'), commit: getS('kb_commit'),
    error: getS('kb_error') || null, counts: Object.fromEntries(count.map(c => [c.type, c.n])),
  };
}

// ---------------------------------------------------------------- choosing notes for a task
const STOP = new Set('the and for with that this you are not but our your from what when how who why can will was were has have its into than then them they their there here about more most also only just very a an to of in on at by is it be or as de la si sa se un o pe cu din ca nu mai care este sunt fi ce cum cand prin pentru fara dar sau iar le lui ei al ale cel cea'.split(' '));
const deaccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
// Words cut to their first 6 letters, so Romanian endings still match: chatbot / chatbotul, poziționare / poziționarea.
export const tokens = s => deaccent(s).toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length > 2 && !STOP.has(t)).map(t => t.slice(0, 6));

// A shortlist per task, with a mix of skills (ideas, insight, copy, channel), not one book's worth of notes.
// Word matching cannot tell an English task from a Romanian note, so Claude makes the final choice from the
// shortlist and cites what it used. Concepts are campaigns (30 notes); adaptations re-make a saved video (15);
// lines are copy first (15); a script is a story told in shots (15).
export const PURPOSES = {
  concepts: { 'creative-ideation': 6, 'consumer-insight': 5, copywriting: 5, 'social-influencer': 4, 'storytelling-content': 4,
    'brand-strategy': 3, 'art-direction': 2, 'creative-brief': 1 },
  adaptations: { 'creative-ideation': 4, copywriting: 4, 'storytelling-content': 3, 'social-influencer': 3, 'art-direction': 1 },
  lines: { copywriting: 6, 'consumer-insight': 3, 'brand-strategy': 3, 'social-influencer': 2, 'creative-ideation': 1 },
  script: { 'storytelling-content': 5, copywriting: 3, 'art-direction': 3, 'social-influencer': 2, 'creative-ideation': 2 },
};
const KIND_BONUS = { method: 0.3, framework: 0.25, principle: 0.25, checklist: 0.2, case: 0.15, concept: 0.05, debate: 0 };
const STATUS_BONUS = { evergreen: 0.2, growing: 0.1, seed: 0 };
const text = n => `${n.title} ${n.title} ${n.idea} ${JSON.parse(n.tags || '[]').join(' ')} ${n.application}`;

// BM25 relevance of each note to the task, within its skill; usability (kind, maturity) breaks ties.
export function inspiration(purpose, query, { slots = PURPOSES[purpose] } = {}) {
  const notes = all(`SELECT * FROM kb_notes WHERE type = 'zettel'`).filter(n => slots[n.skill]);
  if (!notes.length) return [];
  const docs = notes.map(n => tokens(text(n)));
  const avg = docs.reduce((a, d) => a + d.length, 0) / docs.length;
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  const q = new Set(tokens(query));
  const N = notes.length, k1 = 1.2, b = 0.75;
  const scored = notes.map((n, i) => {
    const tf = new Map();
    for (const t of docs[i]) if (q.has(t)) tf.set(t, (tf.get(t) || 0) + 1);
    let rel = 0;
    for (const [t, f] of tf) {
      const idf = Math.log(1 + (N - df.get(t) + 0.5) / (df.get(t) + 0.5));
      rel += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * docs[i].length / avg));
    }
    return { n, s: rel + (KIND_BONUS[n.kind] || 0) + (STATUS_BONUS[n.status] || 0) };
  }).sort((a, c) => c.s - a.s);
  const picked = [];
  for (const [skill, k] of Object.entries(slots)) picked.push(...scored.filter(x => x.n.skill === skill).slice(0, k));
  return picked.sort((a, c) => c.s - a.s).map(x => x.n);
}

// The compact form Claude reads: id, claim, the one-line idea, and the first way to apply it.
export function brief(notes) {
  return notes.map(n => {
    const apply = n.application.split('\n').find(l => /^\s*([-*]|\d+\.)\s/.test(l))?.replace(/^\s*(?:[-*]|\d+\.)\s*/, '') || '';
    return `[${n.id}] ${n.title}${n.idea ? ` :: ${n.idea}` : ''}${apply ? ` :: Apply: ${apply}` : ''}`.slice(0, 500);
  }).join('\n');
}

export const note = id => one('SELECT * FROM kb_notes WHERE id = ?', id);
