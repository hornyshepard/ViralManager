// The content method (method/ in the repo, PR #124) next to a piece, so the team follows a recipe step by step and does
// not spend credits on a wrong try. It proposes and records; it never decides, never blocks and never pays:
// - recipes: the 12 playbooks (method/playbooks/P01-P12), read from their Markdown at start. A piece gets a proposed
//   recipe from its kind and its shot list (pickRecipe); a person can change it or hide it. Ticked steps are kept per
//   piece and per recipe (method_steps), so switching recipes loses nothing.
// - the QA grid: the seven checks of method/notes/9-check/qa-rubric.md, graded 0, 1 or 2 by a person, with the time, what
//   was seen, the likely input and one repair for each 0 or 1 (method_qa). It sits next to the automatic checks of
//   lib/qa.js and is never filled by the platform.
// - the run manifest: the fields of method/templates/12-run-manifest.json, recorded for a finished piece from the data the
//   engine already has (method_manifests). No new call is made for it.
// - retries: how many builds of the current shot list failed or were redone, against the repair protocol's two
//   (method/notes/9-check/repair-protocol.md). Shown at the estimate of a new try, as a warning only.
// Nothing here is sent to a model: no note reaches a prompt (that waits for a measured test, 12 Oct 2026).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './config.js';
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import * as production from './production.js';
import { isAi } from './ailabel.js';

export const METHOD_DIR = path.resolve(process.env.ENGINE_METHOD_DIR || path.join(ROOT, '..', 'method'));

db.exec(`CREATE TABLE IF NOT EXISTS method_recipes (
  production_id INTEGER PRIMARY KEY, playbook TEXT, hidden INTEGER NOT NULL DEFAULT 0, chosen_by INTEGER, chosen_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec(`CREATE TABLE IF NOT EXISTS method_steps (
  production_id INTEGER NOT NULL, playbook TEXT NOT NULL, step INTEGER NOT NULL, done_by INTEGER, done_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (production_id, playbook, step))`);
db.exec(`CREATE TABLE IF NOT EXISTS method_qa (
  id INTEGER PRIMARY KEY, production_id INTEGER NOT NULL, record TEXT NOT NULL, reviewer_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE INDEX IF NOT EXISTS method_qa_production ON method_qa (production_id)');
db.exec(`CREATE TABLE IF NOT EXISTS method_manifests (
  production_id INTEGER PRIMARY KEY, manifest TEXT NOT NULL, signature TEXT, recorded_at TEXT DEFAULT CURRENT_TIMESTAMP)`);

// ---------------------------------------------------------------- reading method/
// The stages of the spine (method/README.md), for a step's label.
export const STAGES = { S0: 'Intent', S1: 'Reference', S2: 'Story', S3: 'Lock', S4: 'Plates', S5: 'Frames', S6: 'Clips', S7: 'Sound', S8: 'Edit', S9: 'Check', S10: 'Post' };

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const list = dir => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
const field = (text, name) => new RegExp(`^\\*\\*${name}[^*]*\\*\\*\\s*(.+)$`, 'm').exec(text)?.[1].trim() || '';

// One playbook: its id, title, when to use it, its steps and its cost and watch lines. A step is a line
// "N. **S2 Split.** text": its stage (S2), its own label (Split) and its text, which keeps the [[note]] links.
export function parsePlaybook(text, file = '') {
  const id = /^(P\d{2})/.exec(path.basename(file))?.[1] || /^#\s*(P\d{2})\./m.exec(text)?.[1] || '';
  const title = /^#\s*P\d{2}\.\s*(.+)$/m.exec(text)?.[1].trim() || id;
  const steps = [];
  const body = text.split(/^\*\*Steps\*\*\s*$/m)[1] || '';
  for (const line of body.split('\n')) {
    const m = /^(\d+)\.\s+\*\*(.+?)\*\*\s*(.*)$/.exec(line);
    if (!m) {
      if (steps.length && !line.trim()) break; // the list ends at the first blank line after it
      continue;
    }
    const label = m[2].replace(/\.$/, '').trim();
    const s = /^(S\d{1,2})\b\s*(.*)$/.exec(label);
    steps.push({ n: Number(m[1]), stage: s ? s[1] : '', label: s ? [STAGES[s[1]] || s[1], s[2]].filter(Boolean).join(' · ') : label, text: m[3].trim() });
  }
  return { id, title, file: path.basename(file), use: field(text, 'Use when'), cost: field(text, 'Cost'), watch: field(text, 'Watch'), steps };
}

let cache = null;
// Every page of method/ a person can open from the app: the playbooks (P01), the notes by their id, the templates by
// number (11), the sources (S01) and the top pages (README). Read once; tests may reset it.
export function library({ fresh = false } = {}) {
  if (cache && !fresh) return cache;
  const out = { playbooks: [], pages: new Map() };
  const add = (kind, id, file, title) => out.pages.set(`${kind}/${id}`, { kind, id, file, title });
  for (const e of list(path.join(METHOD_DIR, 'playbooks'))) {
    if (!/^P\d{2}.*\.md$/.test(e.name)) continue;
    const file = path.join(METHOD_DIR, 'playbooks', e.name);
    const pb = parsePlaybook(read(file) || '', file);
    out.playbooks.push(pb);
    add('p', pb.id, file, `${pb.id}. ${pb.title}`);
  }
  out.playbooks.sort((a, b) => a.id.localeCompare(b.id));
  const walk = dir => {
    for (const e of list(dir)) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith('.md')) {
        const text = read(f) || '';
        const id = /^id:\s*(\S+)/m.exec(text)?.[1] || e.name.replace(/\.md$/, '');
        add('n', id, f, /^title:\s*(.+)$/m.exec(text)?.[1].trim() || id);
      }
    }
  };
  walk(path.join(METHOD_DIR, 'notes'));
  for (const e of list(path.join(METHOD_DIR, 'templates'))) {
    const m = /^(\d{2})-(.+)\.(md|json)$/.exec(e.name);
    if (m) add('t', m[1], path.join(METHOD_DIR, 'templates', e.name), `T${m[1]}. ${m[2].replace(/-/g, ' ')}`);
  }
  for (const e of list(path.join(METHOD_DIR, 'sources'))) {
    const m = /^(S\d{2})-(.+)\.md$/.exec(e.name);
    if (m) add('s', m[1], path.join(METHOD_DIR, 'sources', e.name), `${m[1]}. ${m[2].replace(/-/g, ' ')}`);
  }
  for (const e of list(METHOD_DIR)) {
    if (e.isFile() && /^[A-Z][A-Z0-9-]*\.md$/.test(e.name)) add('d', e.name.replace(/\.md$/, ''), path.join(METHOD_DIR, e.name), e.name.replace(/\.md$/, ''));
  }
  cache = out;
  return out;
}
export const playbooks = () => library().playbooks;
export const playbook = id => playbooks().find(p => p.id === id) || null;
export const pageOf = (kind, id) => library().pages.get(`${kind}/${id}`) || null;
// Where a [[link]] goes: a note, else a playbook or a source by its id.
export function hrefFor(id) {
  const lib = library();
  for (const kind of ['n', 'p', 's']) if (lib.pages.has(`${kind}/${id}`)) return `/method/${kind}/${encodeURIComponent(id)}`;
  return null;
}

// ---------------------------------------------------------------- the proposed recipe
const firstLine = t => String(t || '').split('\n')[0];
// The recipe a piece starts from, with the reason in a few words. `ctx` = { item, account }: its Radar save and its
// account, when it has them. The team can always pick another one.
export function pickRecipe(p, { item = null, account = null } = {}) {
  if (!p) return null;
  const sc = json(p.script, null);
  const analysis = json(item?.analysis, {}) || {};
  const words = [analysis.format_name, firstLine(analysis.summary), sc?.title, sc?.framework, p.title, account?.name].filter(Boolean).join(' ').toLowerCase();
  const fromSave = Boolean(p.radar_item_id);
  const shots = sc?.shots?.length || 0;
  const spoken = (sc?.voice || []).length > 0;
  const pick = (id, why, also = []) => ({ id, why, also: also.filter(a => a !== id) });
  if (p.kind === 'carousel') return pick('P06', 'it is a carousel', ['P11']);
  if (p.kind === 'static') return pick('P06', 'it is a static ad', ['P11']);
  if (p.kind === 'upload') {
    if (p.upload_source === 'original') return pick('P07', 'it is made from the Radar save\'s own video');
    if (p.upload_source === 'character') return pick('P07', 'our character is put into real footage');
    if (p.upload_kind === 'photo') return pick('P06', 'it is a photo with words over it', ['P11']);
    return fromSave ? pick('P07', 'it is our own footage for a Radar save', ['P02']) : pick('P02', 'it is our own footage; the closest recipe is the talking head', ['P09']);
  }
  if (p.kind !== 'generate') return null;
  const also = fromSave ? ['P07'] : [];
  if (/\bmeme|comedy|skit|joke|prank|parody/.test(words)) return pick('P09', 'it reads as a meme or a comedy skit', ['P03', ...also]);
  if (/\basmr|food|unbox|product|recipe|cooking|bite/.test(words)) return pick('P10', 'it is about food or a product', ['P03', ...also]);
  if (/\bdance|music|song|lip ?sync|choreo/.test(words)) return pick('P12', 'it is a dance or music piece', ['P03', ...also]);
  if (/\banime|cartoon|claymation|stop motion|animated|pixar/.test(words)) return pick('P08', 'it is animated or stylised', ['P05', ...also]);
  if (spoken && shots <= 2) return pick('P02', `a person speaks in ${shots === 1 ? 'one shot' : `${shots} shots`}`, ['P03', ...also]);
  if (shots >= 4) return pick('P05', `${shots} shots: a storyboard first shows their order before any clip is paid`, ['P03', ...also]);
  if (p.ad_n !== null && p.ad_n !== undefined) return pick('P03', 'it is a short ad', ['P05', ...also]);
  return pick('P03', shots ? `a short piece in ${shots} shot${shots === 1 ? '' : 's'}` : 'a short generated piece', ['P05', ...also]);
}

// Where a piece stands with its recipe: the proposal, the team's choice, the ticks. `recipe` is the one in use.
export function recipeState(p, ctx = {}) {
  const proposed = pickRecipe(p, ctx);
  const row = one('SELECT * FROM method_recipes WHERE production_id = ? AND brand_id = ?', p.id, B()) || null;
  const chosen = row?.playbook && playbook(row.playbook) ? row.playbook : null;
  const id = chosen || proposed?.id || null;
  const recipe = id ? playbook(id) : null;
  const ticks = recipe ? new Set(all('SELECT step FROM method_steps WHERE production_id = ? AND brand_id = ? AND playbook = ?', p.id, B(), recipe.id).map(r => r.step)) : new Set();
  const done = recipe ? recipe.steps.filter(s => ticks.has(s.n)).length : 0;
  return { proposed, chosen, recipe, hidden: Boolean(row?.hidden), ticks, done, total: recipe?.steps.length || 0 };
}

// A person picks another recipe (an id from P01 to P12), goes back to the proposal ('' or null), hides or shows the card.
export function chooseRecipe(productionId, { playbook: id, hidden } = {}, userId = null) {
  if (id && !playbook(id)) throw new Error('There is no such recipe.');
  const row = one('SELECT * FROM method_recipes WHERE production_id = ? AND brand_id = ?', productionId, B());
  const next = { playbook: id === undefined ? row?.playbook ?? null : id || null, hidden: hidden === undefined ? row?.hidden ?? 0 : hidden ? 1 : 0 };
  run(`INSERT INTO method_recipes (brand_id, production_id, playbook, hidden, chosen_by, chosen_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (production_id) DO UPDATE SET playbook = excluded.playbook, hidden = excluded.hidden, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at`,
  B(), productionId, next.playbook, next.hidden, userId);
  return next;
}

// A tick on one step, or off. Steps that are not in the recipe are refused.
export function tickStep(productionId, id, step, done, userId = null) {
  const pb = playbook(id);
  if (!pb?.steps.some(s => s.n === Number(step))) throw new Error('There is no such step in this recipe.');
  if (done) run('INSERT OR IGNORE INTO method_steps (brand_id, production_id, playbook, step, done_by) VALUES (?, ?, ?, ?, ?)', B(), productionId, id, Number(step), userId);
  else run('DELETE FROM method_steps WHERE production_id = ? AND playbook = ? AND step = ? AND brand_id = ?', productionId, id, Number(step), B());
}
// The whole list at once (the form without JavaScript): exactly these steps ticked.
export function setSteps(productionId, id, steps, userId = null) {
  const pb = playbook(id);
  if (!pb) throw new Error('There is no such recipe.');
  const want = new Set(steps.map(Number).filter(n => pb.steps.some(s => s.n === n)));
  for (const s of pb.steps) tickStep(productionId, id, s.n, want.has(s.n), userId);
}

// ---------------------------------------------------------------- the QA grid (method/templates/11-qa-record.md)
export const QA_CHECKS = [
  { key: 'sequence', name: 'Shot sequence', hint: 'every beat once, in order' },
  { key: 'lock', name: 'Identity and product lock', hint: 'face, clothes, geometry, colours, logos stay' },
  { key: 'handoff', name: 'State handoff', hint: 'props, hands, positions change only by a visible action' },
  { key: 'motion', name: 'Motion and physics', hint: 'no teleporting, merging or changing counts' },
  { key: 'space', name: 'Spatial continuity', hint: 'the set, the side of a door, the direction of travel' },
  { key: 'audio', name: 'Audio', hint: 'lines, ambience and effects match the shot' },
  { key: 'hygiene', name: 'Output hygiene', hint: 'length, ratio, resolution, subtitles, watermark, stray text' },
];
export const DECISIONS = { keep: 'Keep', repair: 'Repair', change: 'Change the plan' };
const NOTE_FIELDS = ['time', 'seen', 'input', 'repair'];
const clip = (s, n = 300) => String(s ?? '').trim().slice(0, n);

// A person's review from the form: a grade (0, 1 or 2) or nothing (not applicable) per check, the notes for a 0 or a 1,
// the retries they count and their decision. Nothing is filled in for them.
export function qaFromForm(body = {}) {
  const checks = {};
  for (const c of QA_CHECKS) {
    const raw = String(body[`score_${c.key}`] ?? '');
    const score = ['0', '1', '2'].includes(raw) ? Number(raw) : null;
    const notes = Object.fromEntries(NOTE_FIELDS.map(f => [f, clip(body[`${f}_${c.key}`])]));
    if (score !== null || NOTE_FIELDS.some(f => notes[f])) checks[c.key] = { score, ...notes };
  }
  const retries = String(body.retries ?? '').trim() === '' ? null : Math.max(0, Math.min(9, Math.round(Number(body.retries)) || 0));
  const decision = DECISIONS[body.decision] ? body.decision : null;
  return { checks, retries, decision, note: clip(body.note, 600) };
}
export function saveQa(productionId, record, userId = null) {
  if (!Object.values(record.checks).some(c => c.score !== null) && !record.decision) throw new Error('Grade at least one check, or pick a decision.');
  return Number(run('INSERT INTO method_qa (brand_id, production_id, record, reviewer_id) VALUES (?, ?, ?, ?)', B(), productionId, JSON.stringify(record), userId).lastInsertRowid);
}
export const qaReviews = productionId => all(`SELECT q.*, u.name AS reviewer FROM method_qa q LEFT JOIN users u ON u.id = q.reviewer_id
  WHERE q.production_id = ? AND q.brand_id = ? ORDER BY q.id DESC`, productionId, B()).map(r => ({ ...r, record: json(r.record, { checks: {} }) }));
// The grades of one review in a few words: "5 graded · 1 below 2 (a 0)", and the checks that need a note.
export function qaSummary(record) {
  const graded = QA_CHECKS.filter(c => record?.checks?.[c.key]?.score !== null && record?.checks?.[c.key]?.score !== undefined);
  const low = graded.filter(c => record.checks[c.key].score < 2);
  const zeros = low.filter(c => record.checks[c.key].score === 0).length;
  const missing = low.filter(c => !record.checks[c.key].time || !record.checks[c.key].repair).map(c => c.name);
  return { graded: graded.length, low: low.length, zeros, missing };
}

// ---------------------------------------------------------------- retries (method/notes/9-check/repair-protocol.md)
export const MAX_RETRIES = 2;
// ISO stamps (attempts, written_at) and SQLite's "YYYY-MM-DD HH:MM:SS" (UTC), as milliseconds; 0 when missing.
const ms = s => {
  if (!s) return 0;
  const t = Date.parse(String(s).includes('T') ? s : `${String(s).replace(' ', 'T')}Z`);
  return Number.isNaN(t) ? 0 : t;
};
// Tries after the first on the current shot list. A try is a failed build or a round of pictures that came back (a
// redo is a new round); the clips that follow good pictures are part of that try. A shot list written again is a new
// plan, so the count starts again from it.
export function retriesOf(p) {
  if (!p) return 0;
  const since = ms(json(p.script, null)?.written_at);
  const tries = production.attemptsOf(p).filter(a => ms(a.at) >= since);
  // A build from before the attempts were kept (7 Oct 2026) that failed is only on the piece itself.
  const legacy = p.status === 'error' && p.build_id && !production.attemptsOf(p).some(a => a.build === p.build_id) ? 1 : 0;
  const failed = tries.filter(a => a.outcome === 'failed').length + legacy;
  const rounds = tries.filter(a => a.step === 'pictures' && a.outcome === 'done').length;
  return Math.max(0, failed + rounds - 1);
}

// ---------------------------------------------------------------- the run manifest (method/templates/12-run-manifest.json)
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
function fileHash(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); } catch { return ''; }
}
// The manifest of a finished piece, from what the engine already recorded: the shot list's prompts (hashed), the paid
// pictures and clips with their request keys and builds, the measured output, the cost and who approved it.
export function manifestOf(p) {
  const sc = json(p.script, null);
  const outs = json(p.outputs, []) || [];
  const qa = json(p.qa, null);
  const main = outs.find(o => o.kind === 'video') || outs.find(o => o.kind === 'image') || null;
  const measured = main ? qa?.videos?.[main.file]?.measured || null : null;
  const generated = p.kind === 'generate';
  const paid = json(p.paid, {}) || {};
  const approver = p.approved_by ? one('SELECT name FROM users WHERE id = ?', p.approved_by)?.name || '' : '';
  const ratio = measured?.width && measured?.height ? (Math.abs(measured.width / measured.height - 9 / 16) < 0.01 ? '9:16'
    : Math.abs(measured.width / measured.height - 4 / 5) < 0.01 ? '4:5' : Math.abs(measured.width / measured.height - 1) < 0.01 ? '1:1' : `${measured.width}:${measured.height}`) : (generated ? '9:16' : '');
  const file = main ? production.fileOf(p, main.file) : null;
  const prompts = (sc?.shots || []).map(s => s.prompt || '').join('\n');
  return {
    piece: `#${p.id} ${p.title || ''}`.trim(),
    stage: generated ? 'video' : p.kind,
    model: generated ? 'bytedance/seedance-2.0-mini' : null,
    image_model: generated ? 'nano-banana-pro' : null,
    platform: generated ? 'cloudflare' : 'local render',
    date: p.finished_at || '',
    duration_seconds: measured?.duration ?? (Number(p.duration) || 0),
    aspect: ratio,
    resolution: generated ? '720p clips, 2K first frames, rendered at 1080x1920' : measured ? `${measured.width}x${measured.height}` : '',
    seed: null,
    prompt_sha256: prompts.trim() ? sha256(prompts) : '',
    inputs: Object.entries(paid).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .map(([output, r]) => ({ role: output.startsWith('frame-') ? 'first frame' : 'clip', output, build: r.build || '', request_key: r.key || '', usd: r.usd ?? null })),
    task_id: p.build_id || '',
    output: main?.file || '',
    output_sha256: file ? fileHash(file) : '',
    derived: outs.filter(o => o !== main && ['video', 'image'].includes(o.kind)).map(o => ({ operation: o.label || o.kind, path: o.file })),
    cost_usd: Number(p.cost_usd ?? p.paid_usd ?? 0) || 0,
    estimate_usd: Number(p.estimate_usd ?? 0) || 0,
    approved_by: approver,
    is_ai: Boolean(isAi(p)),
    human_review: 'pending',
  };
}
// What makes a recorded manifest stale: a new build, a new finish, new outputs.
const signatureOf = p => [p.build_id, p.finished_at, p.cost_usd, (json(p.outputs, []) || []).map(o => o.file).join(',')].join('|');
// Kept with the piece the first time it is seen finished, and again when it is rebuilt. Free: no call, local hashes only.
export function recordManifest(p) {
  if (!p || p.status !== 'done') return null;
  const row = one('SELECT * FROM method_manifests WHERE production_id = ? AND brand_id = ?', p.id, B());
  const sig = signatureOf(p);
  if (row && row.signature === sig) return json(row.manifest, null);
  const m = manifestOf(p);
  run(`INSERT INTO method_manifests (brand_id, production_id, manifest, signature, recorded_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (production_id) DO UPDATE SET manifest = excluded.manifest, signature = excluded.signature, recorded_at = excluded.recorded_at`, B(), p.id, JSON.stringify(m), sig);
  return m;
}
// The manifest with its review state from the latest QA grid: pending until a person saved one, then their decision.
export function manifestFor(p) {
  const m = recordManifest(p);
  if (!m) return null;
  const last = qaReviews(p.id)[0];
  return { ...m, human_review: last ? `reviewed${last.record.decision ? `: ${DECISIONS[last.record.decision].toLowerCase()}` : ''} by ${last.reviewer || 'a person'}` : 'pending' };
}
