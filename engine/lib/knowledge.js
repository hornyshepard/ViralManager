// The ADC knowledge base (github.com/hornyshepard/adc-knowledge-base): atomic Romanian notes on strategy,
// insight, ideation, copy and channels, organised by skill. The Engine keeps a clone in data/knowledge,
// pulls it every 6 hours (it keeps growing), indexes the notes, and hands the relevant ones to Claude when it
// writes concepts and adaptations. Claude cites the ids it used, so every idea can be traced back to a note.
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

// Which skills feed which task: concepts (campaigns) and adaptations (re-made scenarios from a saved video).
export const PURPOSES = {
  concepts: { limit: 10, skills: ['creative-ideation', 'copywriting', 'storytelling-content', 'social-influencer', 'consumer-insight',
    'brand-strategy', 'advertising-strategy', 'creative-brief', 'art-direction', 'experiential-marketing'] },
  adaptations: { limit: 6, skills: ['creative-ideation', 'copywriting', 'storytelling-content', 'social-influencer', 'art-direction'] },
};
const KIND_BONUS = { method: 0.15, framework: 0.12, principle: 0.12, checklist: 0.1, case: 0.08, concept: 0.04, debate: 0.02 };
const STATUS_BONUS = { evergreen: 0.1, growing: 0.05, seed: 0 };
const text = n => `${n.title} ${n.idea} ${JSON.parse(n.tags || '[]').join(' ')} ${n.application}`;

// Notes from the task's skills, ranked by overlap with the task (tf-idf over the notes) plus how usable they are.
export function inspiration(purpose, query, { limit } = {}) {
  const p = PURPOSES[purpose];
  const notes = all(`SELECT * FROM kb_notes WHERE type = 'zettel'`)
    .filter(n => p.skills.includes(n.skill) || JSON.parse(n.also || '[]').some(s => p.skills.includes(s)));
  if (!notes.length) return [];
  const docs = notes.map(n => tokens(text(n)));
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  const q = new Set(tokens(query));
  const scored = notes.map((n, i) => {
    let overlap = 0, hits = 0;
    for (const t of new Set(docs[i])) if (q.has(t)) { overlap += Math.log(1 + notes.length / df.get(t)); hits++; }
    const primary = p.skills.includes(n.skill);
    return { n, primary, hits, s: overlap / Math.sqrt(docs[i].length + 1) + (KIND_BONUS[n.kind] || 0) + (STATUS_BONUS[n.status] || 0) + (primary ? 0.05 : 0) };
  });
  // A note whose home is another skill comes in only when it clearly matches the task (2+ shared words).
  return scored.filter(x => x.primary || x.hits >= 2).sort((a, b) => b.s - a.s).slice(0, limit || p.limit).map(x => x.n);
}

// The compact form Claude reads: id, claim, the one-line idea, and how to apply it.
export function brief(notes) {
  return notes.map(n => {
    const apply = n.application.split('\n').filter(l => /^\s*[-*\d]/.test(l)).slice(0, 3).map(l => l.replace(/^\s*(?:[-*]|\d+\.)\s*/, '')).join(' / ');
    return `[${n.id}] ${n.title}${n.idea ? ` :: ${n.idea}` : ''}${apply ? ` :: Apply: ${apply}` : ''}`.slice(0, 900);
  }).join('\n');
}

export const note = id => one('SELECT * FROM kb_notes WHERE id = ?', id);

export function search(query, limit = 40) {
  const q = new Set(tokens(query));
  if (!q.size) return [];
  return all('SELECT * FROM kb_notes').map(n => {
    const d = tokens(`${n.id} ${n.title} ${n.idea} ${n.tags} ${n.body}`);
    return { n, s: d.filter(t => q.has(t)).length / Math.sqrt(d.length + 1) + (String(n.id).toLowerCase() === String(query).trim().toLowerCase() ? 10 : 0) };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.n);
}

// ---------------------------------------------------------------- markdown → html (escaped first, then a small subset)
const escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function inline(s) {
  return escape(s)
    .replace(/\[\[([A-Z]{2,4}-\d{2,4})(?:-[^\]|]*)?(?:\|[^\]]*)?\]\]/g, (_, id) => `<a href="/knowledge/${id}">${id}</a>`)
    .replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, t, label) => escape(label || t))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
}
export function render(md) {
  const out = [];
  const lines = String(md).replace(/<!--[\s\S]*?-->/g, '').split('\n');
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (/^#{1,4}\s/.test(l)) { const h = Math.min(4, l.match(/^#+/)[0].length + 1); out.push(`<h${h}>${inline(l.replace(/^#+\s*/, ''))}</h${h}>`); i++; continue; }
    if (/^\s*\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const body = rows.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      out.push(`<table class="tbl"><thead><tr>${cells(body[0]).map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        body.slice(1).map(r => `<tr>${cells(r).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^>\s?/.test(l)) { const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${inline(q.join(' '))}</blockquote>`); continue; }
    if (/^\s*([-*]|\d+\.)\s/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/, ''));
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map(x => `<li>${inline(x)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const p = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*\||>|\s*([-*]|\d+\.)\s)/.test(lines[i])) p.push(lines[i++]);
    out.push(`<p>${inline(p.join(' '))}</p>`);
  }
  return out.join('\n');
}
