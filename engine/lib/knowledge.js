// The ADC knowledge base: atomic notes on strategy, insight, ideation, copy and channels, organised by skill. The Engine
// keeps a clone in data/knowledge, pulls it every 6 hours (it keeps growing), indexes the notes, and hands the relevant
// ones to Claude when it writes concepts, adaptations, lines and scripts (a shortlist by word matching). Claude cites the
// ids it used (stored with what it wrote), so every idea can be traced back to a note. The campaign room gets its notes
// per step: the ones the base curates (forStep), or Claude's pick for the room's question (forCampaign, lib/kb-pick.js).
// Backend only: there is no page for it; `npm run kb:sync` pulls it by hand.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA_DIR } from './config.js';
import { db, one, all, run, tx } from './db.js';
import * as picker from './kb-pick.js';
import { brandCtx } from './brand-kit-store.js';

// Two editions, with the same ids, fields and links: the Romanian original and the English translation (30 Oct 2026).
// The engine reads the English one: the tasks are written in English, and word matching finds more useful notes in the
// same language (scripts/kb-eval/README.md, 1 Nov 2026). ENGINE_KB_LANG=ro goes back to the Romanian one, which is also
// read while the English one has no clone yet: its repository is private, so where git has no GitHub login of its own
// (Cloudflare) ENGINE_KB_TOKEN holds a read-only GitHub token, a secret, never a file. ENGINE_KB_REPO and ENGINE_KB_DIR
// point the chosen edition to another repository or folder.
export const EDITIONS = { en: 'hornyshepard/adc-knowledge-base-en', ro: 'hornyshepard/adc-knowledge-base' };
export const KB_LANG = process.env.ENGINE_KB_LANG === 'ro' ? 'ro' : 'en';
const repoOf = lang => (lang === KB_LANG && process.env.ENGINE_KB_REPO) || EDITIONS[lang];
const dirOf = lang => path.resolve((lang === KB_LANG && process.env.ENGINE_KB_DIR) || path.join(DATA_DIR, 'knowledge', EDITIONS[lang].split('/')[1]));
// The edition read now: the chosen one once its clone is there (or ENGINE_KB_DIR names its folder), else the Romanian one.
export function edition() {
  const lang = KB_LANG === 'ro' || process.env.ENGINE_KB_DIR || fs.existsSync(dirOf(KB_LANG)) ? KB_LANG : 'ro';
  return { lang, repo: repoOf(lang), dir: dirOf(lang) };
}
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
  // Both editions: the Romanian original and the English one (30 Oct 2026), with the same ids, fields and links.
  const idea = /^>\s*\*\*(?:Ideea în o frază|The idea in one sentence):\*\*\s*(.+)$/m.exec(body)?.[1]?.trim() || '';
  return { meta, body, idea, application: section('(?:Aplicare|Application)'), example: section('(?:Exemplu|Example)') };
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

// The notes of a clone, as rows of kb_notes. Only notes with an id and a type count; the rest (README, templates) is skipped.
export function readNotes(dir = edition().dir) {
  const rows = [];
  for (const file of markdownFiles(dir)) {
    const rel = path.relative(dir, file);
    if (rel.startsWith('_meta/templates')) continue;
    const n = parseNote(fs.readFileSync(file, 'utf8'));
    if (!n?.meta.id || !n.meta.type || !n.meta.title) continue;
    rows.push({ id: n.meta.id, type: n.meta.type, title: n.meta.title, skill: n.meta.skill || null,
      also: JSON.stringify(n.meta.also || []), kind: n.meta.kind || null, level: n.meta.level || null, tags: JSON.stringify(n.meta.tags || []),
      status: n.meta.status || null, idea: n.idea, application: n.application, example: n.example, body: n.body, path: rel });
  }
  return rows;
}

// Rebuilds the index from the clone.
export function index(dir = edition().dir) {
  if (!fs.existsSync(dir)) return 0;
  const rows = readNotes(dir);
  tx(() => {
    run('DELETE FROM kb_notes');
    for (const r of rows) {
      run(`INSERT OR REPLACE INTO kb_notes (id, type, title, skill, also, kind, level, tags, status, idea, application, example, body, path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, r.id, r.type, r.title, r.skill, r.also, r.kind, r.level, r.tags,
      r.status, r.idea, r.application, r.example, r.body, r.path);
    }
  });
  curated = null;
  return rows.length;
}

export function skills(dir = edition().dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, '_meta', 'skills.json'), 'utf8')).skills || []; } catch { return []; }
}

// ---------------------------------------------------------------- sync with GitHub
// The token reaches git through its environment, as a header for github.com only: never in the URL, the clone's
// .git/config or the process list.
function git(args, cwd) {
  const token = process.env.ENGINE_KB_TOKEN;
  const auth = token ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}` } : {};
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...auth } }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim().split('\n').pop().slice(0, 200)));
      else resolve(String(stdout).trim());
    });
  });
}

async function pull(lang) {
  const dir = dirOf(lang);
  if (fs.existsSync(path.join(dir, '.git'))) return git(['pull', '--ff-only', '--quiet'], dir);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  return git(['clone', '--quiet', `https://github.com/${repoOf(lang)}.git`, dir]);
}

export async function sync() {
  try {
    let fallback = '';
    try { await pull(KB_LANG); } catch (e) {
      // Without a clone of the chosen edition, the Romanian one; an older clone of it is still read as it is.
      if (edition().lang === KB_LANG) throw e;
      fallback = `${repoOf(KB_LANG)} could not be cloned (${e.message}), so the Romanian edition is read`;
      await pull('ro');
    }
    const { dir, lang } = edition();
    const commit = await git(['log', '-1', '--format=%h · %cd', '--date=format:%d %b %H:%M'], dir);
    const n = index();
    setS('kb_last_sync', new Date().toISOString()); setS('kb_commit', commit); setS('kb_error', fallback);
    return { notes: n, commit, lang };
  } catch (e) {
    setS('kb_error', e.message);
    throw new Error(`Knowledge base sync failed: ${e.message}`);
  }
}

export function status() {
  const count = all('SELECT type, COUNT(*) n FROM kb_notes GROUP BY type');
  const { lang, repo, dir } = edition();
  return {
    lang, repo, cloned: fs.existsSync(path.join(dir, '.git')), lastSync: getS('kb_last_sync'), commit: getS('kb_commit'),
    error: getS('kb_error') || null, counts: Object.fromEntries(count.map(c => [c.type, c.n])),
  };
}

// ---------------------------------------------------------------- choosing notes for a task
const STOP = new Set('the and for with that this you are not but our your from what when how who why can will was were has have its into than then them they their there here about more most also only just very a an to of in on at by is it be or as de la si sa se un o pe cu din ca nu mai care este sunt fi ce cum cand prin pentru fara dar sau iar le lui ei al ale cel cea'.split(' '));
const deaccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
// Words cut to their first 6 letters, so endings still match: hook / hooks, chatbot / chatbotul.
export const tokens = s => deaccent(s).toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length > 2 && !STOP.has(t)).map(t => t.slice(0, 6));

// A shortlist per task, with a mix of skills (ideas, insight, copy, channel), not one book's worth of notes; the
// generating prompt then uses the few that fit and cites them. Concepts are campaigns (30 notes); adaptations re-make a
// saved video (15); lines are copy first (15); a script is a story told in shots (15).
export const PURPOSES = {
  concepts: { 'creative-ideation': 6, 'consumer-insight': 5, copywriting: 5, 'social-influencer': 4, 'storytelling-content': 4,
    'brand-strategy': 3, 'art-direction': 2, 'creative-brief': 1 },
  adaptations: { 'creative-ideation': 4, copywriting: 4, 'storytelling-content': 3, 'social-influencer': 3, 'art-direction': 1 },
  lines: { copywriting: 6, 'consumer-insight': 3, 'brand-strategy': 3, 'social-influencer': 2, 'creative-ideation': 1 },
  script: { 'storytelling-content': 5, copywriting: 3, 'art-direction': 3, 'social-influencer': 2, 'creative-ideation': 2 },
};
const WHAT = ctx => ({
  concepts: 'campaign concepts (angle, hook, mechanism, format)',
  adaptations: `an adaptation plan or remixes that remake a saved TikTok for ${ctx.core.name} (keep the mechanism, change the rest)`,
  lines: 'campaign lines, end-card lines and caption openers',
  script: 'a short vertical video script (hook, beats with story turns, end card, caption)',
  ads: 'paid ad suggestions for TikTok and Meta, built from one content unit',
});
export const whatOf = (purpose, ctx = brandCtx()) => WHAT(ctx)[purpose];
const KIND_BONUS = { method: 0.3, framework: 0.25, principle: 0.25, checklist: 0.2, case: 0.15, concept: 0.05, debate: 0 };
const STATUS_BONUS = { evergreen: 0.2, growing: 0.1, seed: 0 };
export const noteText = n => `${n.title} ${n.title} ${n.idea} ${JSON.parse(n.tags || '[]').join(' ')} ${n.application}`;
export const zettels = slots => all(`SELECT * FROM kb_notes WHERE type = 'zettel'`).filter(n => !slots || slots[n.skill]);

// BM25 relevance of each note to the task; usability (kind, maturity) breaks ties. Returns every note, best first.
export function bm25(notes, query, text = noteText) {
  if (!notes.length) return [];
  const docs = notes.map(n => tokens(text(n)));
  const avg = docs.reduce((a, d) => a + d.length, 0) / docs.length;
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  const q = new Set(tokens(query));
  const N = notes.length, k1 = 1.2, b = 0.75;
  return notes.map((n, i) => {
    const tf = new Map();
    for (const t of docs[i]) if (q.has(t)) tf.set(t, (tf.get(t) || 0) + 1);
    let rel = 0;
    for (const [t, f] of tf) {
      const idf = Math.log(1 + (N - df.get(t) + 0.5) / (df.get(t) + 0.5));
      rel += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * docs[i].length / avg));
    }
    return { n, s: rel + (KIND_BONUS[n.kind] || 0) + (STATUS_BONUS[n.status] || 0) };
  }).sort((a, c) => c.s - a.s);
}

// The mix: the best k of each skill the slots name, then all of them best first.
export function bySlots(ranked, slots) {
  const picked = [];
  for (const [skill, k] of Object.entries(slots)) picked.push(...ranked.filter(x => x.n.skill === skill).slice(0, k));
  return picked.sort((a, c) => c.s - a.s).map(x => x.n);
}

// The word-matching shortlist (BM25 within each skill; the best k of the whole base without slots).
export function lexical(purpose, query, { slots = PURPOSES[purpose], k = 10 } = {}) {
  const ranked = bm25(zettels(slots), query);
  return slots ? bySlots(ranked, slots) : ranked.slice(0, k).map(x => x.n);
}

// The notes for a content task: word matching (lexical), as before 20 Oct 2026. With ENGINE_KB_PICK=all Claude picks
// them instead, from the catalogue of the task's skills (63% useful notes against 23% for the Opus judge on 25 real
// tasks; Dumitru's own grades on a sample did not show that gap, so it stays off: scripts/kb-eval/README.md).
export async function inspiration(purpose, query, { slots = PURPOSES[purpose], k = null, what = null } = {}) {
  const notes = zettels(slots);
  if (!notes.length) return [];
  const size = k ?? (slots ? Object.values(slots).reduce((a, b) => a + b, 0) : 10);
  if (picker.enabled('content')) {
    try {
      const got = await picker.pick(notes, { query, what: what || whatOf(purpose) || purpose, slots, k: size });
      if (got.length) return got;
    } catch (e) { console.log(`[knowledge] Claude could not pick notes for ${purpose} (${e.message}); word matching instead.`); }
  }
  return lexical(purpose, query, { slots, k: size });
}

// ---------------------------------------------------------------- the campaign room's steps
// A campaign follows MAP-001, the agency's flow from the business problem to the pitch. Each step's notes are curated by
// the base itself: the map's own section for the step, then the skills' routes for an AI agent ("How an AI agent uses
// this skill", in Romanian "Cum folosește un agent AI acest skill", in 20-skills/<skill>/SKILL.md, numbered: route n is
// the n-th "When you are asked…" item). Both editions give the same lists. Steps the map
// does not cover (paid ads, outdoor, merch, events, creators) come from the routes only. Read from the clone, so the
// lists follow the base when it changes; the order is the base's (the map first, then each route as written).
export const STEPS = {
  business_problem: { label: 'Business problem', map: 1, routes: [['marketing-fundamentals', 1], ['advertising-strategy', 1]] },
  insight: { label: 'People and insight', map: 2, routes: [['consumer-insight', 1], ['consumer-insight', 3]] },
  positioning: { label: 'Target and positioning', map: 3, routes: [['brand-strategy', 1], ['marketing-fundamentals', 2]] },
  creative_brief: { label: 'Creative brief', map: 4, routes: [['creative-brief', 1], ['creative-brief', 2]] },
  big_idea: { label: 'The idea', map: 5, routes: [['creative-ideation', 1], ['creative-ideation', 5], ['art-direction', 2]] },
  idea_evaluation: { label: 'Evaluate the ideas', routes: [['creative-ideation', 2], ['advertising-strategy', 2], ['consumer-insight', 2], ['creative-brief', 4]] },
  execution: { label: 'Words and pictures', map: 6, routes: [['copywriting', 3], ['storytelling-content', 1]] },
  channel_plan: { label: 'Channels and media', map: 7, routes: [['advertising-strategy', 3], ['digital-marketing', 1], ['social-influencer', 1]] },
  paid_ads: { label: 'Paid ads', routes: [['digital-marketing', 2], ['advertising-strategy', 4]] },
  banners_ooh: { label: 'Banners and outdoor', routes: [['copywriting', 1], ['art-direction', 1], ['art-direction', 5]] },
  merch: { label: 'Merch', routes: [['brand-strategy', 5], ['copywriting', 2], ['art-direction', 4], ['brand-strategy', 3]] },
  event_activation: { label: 'Event and activation', routes: [['experiential-marketing', 1], ['experiential-marketing', 5]] },
  creators_ugc: { label: 'Creators and UGC', routes: [['social-influencer', 2], ['storytelling-content', 4]] },
  measurement: { label: 'Measurement', map: 9, routes: [['digital-marketing', 5], ['experiential-marketing', 4]] },
  pitch: { label: 'Presenting to the client', map: 8, routes: [['pitch-presentation', 2], ['client-business', 2]] },
};

const linked = text => [...String(text).matchAll(/\[\[([A-Z]{3}-\d{3})[^\]]*\]\]/g)].map(m => m[1]);
const sectionOf = (md, heading) => {
  const lines = md.replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const at = lines.findIndex(l => heading.test(l));
  if (at < 0) return '';
  const end = lines.findIndex((l, i) => i > at && /^## /.test(l));
  return lines.slice(at + 1, end < 0 ? undefined : end).join('\n');
};
let curated = null;   // step -> ids, built once per index
function curate() {
  const { dir } = edition();
  const read = rel => { try { return fs.readFileSync(path.join(dir, rel), 'utf8'); } catch { return ''; } };
  const mapFile = fs.existsSync(path.join(dir, '30-maps')) ? fs.readdirSync(path.join(dir, '30-maps')).find(f => f.startsWith('MAP-001')) : null;
  const map = mapFile ? read(path.join('30-maps', mapFile)) : '';
  const routes = new Map();
  const routeOf = (skill, n) => {
    if (!routes.has(skill)) {
      const items = sectionOf(read(path.join('20-skills', skill, 'SKILL.md')), /^## (?:How an AI agent uses|Cum folosește un agent AI)/).split(/\n(?=\d+\.\s)/);
      routes.set(skill, new Map(items.map(t => [Number(/^(\d+)\./.exec(t.trim())?.[1]), t])));
    }
    return routes.get(skill).get(n) || '';
  };
  return Object.fromEntries(Object.entries(STEPS).map(([step, s]) => [step,
    [...new Set([...(s.map ? linked(sectionOf(map, new RegExp(`^## ${s.map}\\. `))) : []), ...s.routes.flatMap(([skill, n]) => linked(routeOf(skill, n)))])]]));
}

// The notes the base curates for a step of the campaign room, in the base's order; notes not in the index are skipped.
export function forStep(step, { limit = 12 } = {}) {
  if (!STEPS[step]) throw new Error(`Unknown campaign step: ${step}. Steps: ${Object.keys(STEPS).join(', ')}.`);
  curated ||= curate();
  return curated[step].map(note).filter(Boolean).slice(0, limit);
}

// The notes for one step of the campaign room and the room's actual question (for example "plan a one-evening street
// activation in Amsterdam"): Claude picks the best k of the whole base (lib/kb-pick.js). In demo mode, with
// ENGINE_KB_PICK=off, or when the call fails or picks nothing, the base's own curated notes for the step (forStep).
export async function forCampaign(step, question, { k = 10 } = {}) {
  const s = STEPS[step];
  if (!s) throw new Error(`Unknown campaign step: ${step}. Steps: ${Object.keys(STEPS).join(', ')}.`);
  if (picker.enabled('campaign')) {
    try {
      const got = await picker.pick(zettels(), { query: question || s.label, what: `one step of a campaign built from content that already performed: ${s.label}`, k });
      if (got.length) return got;
      console.log(`[knowledge] Claude picked no note for the ${step} step; the curated notes instead.`);
    } catch (e) { console.log(`[knowledge] Claude could not pick notes for the ${step} step (${e.message}); the curated notes instead.`); }
  }
  return forStep(step, { limit: k });
}

// The compact form Claude reads: id, claim, the one-line idea, and the first way to apply it.
export function brief(notes) {
  return notes.map(n => {
    const apply = n.application.split('\n').find(l => /^\s*([-*]|\d+\.)\s/.test(l))?.replace(/^\s*(?:[-*]|\d+\.)\s*/, '') || '';
    return `[${n.id}] ${n.title}${n.idea ? ` :: ${n.idea}` : ''}${apply ? ` :: Apply: ${apply}` : ''}`.slice(0, 500);
  }).join('\n');
}

export const note = id => one('SELECT * FROM kb_notes WHERE id = ?', id);
