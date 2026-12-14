// Figma jobs: route A of research/start-chat/PLAN.md §2.4 (step 10b), decided on 9 Dec 2026 (DECIZII.md), built 14 Dec
// 2026. The Vetto server cannot write into Figma (route B: Figma's MCP lets in only listed
// clients), so the platform asks and the person's own Claude builds, as the Hypit worker does for video:
//   1. "Make it in Figma" on a static or a carousel whose brief is approved (the piece's sheet, POST /api/v1/figma/jobs,
//      or vetto_figma_job_make) makes a job: the piece, its approved brief, the brand's approved look, the Figma file
//      and page to build in, and the person's extra words.
//   2. The person's Claude, with the Vetto MCP and the official Figma MCP, lists the open jobs (vetto_figma_jobs), takes
//      one, and runs the job's code with use_figma: the brand's kit as styles and the piece's frames from its brief,
//      placed by the same code the Vetto plugin for Figma runs (lib/figma-place.txt after figma-plugin/lib/core.js). It
//      finishes them with brand-design (pictures with upload_assets) and checks each one (vetto_piece_check).
//   3. vetto_figma_job_done links the frames to the piece (made_in claude, made_with figma-mcp), moves a piece not made
//      yet to generated, and answers the plan's "Build it in Figma" step when the job came from one. Nobody approves here:
//      the piece is approved only by a person, as before.
// The Vetto plugin can take the same jobs later (P7 of research/figma-plugin/PLAN.md): one jobs table, two takers.
import fs from 'node:fs';
import vm from 'node:vm';
import { db, one, all, run, json } from './db.js';
import { B, currentBrand } from './brand-context.js';
import { config } from './config.js';
import * as pieces from './pieces.js';
import * as briefs from './briefs.js';
import * as stages from './stages.js';

db.exec(`CREATE TABLE IF NOT EXISTS figma_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, brand_id INTEGER NOT NULL REFERENCES brands(id), piece TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open', file_url TEXT, page TEXT, note TEXT, flow_id INTEGER, flow_node TEXT,
  frames TEXT NOT NULL DEFAULT '[]', result TEXT, made_by INTEGER, taken_by INTEGER, taken_at TEXT, done_by INTEGER, done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
db.exec('CREATE INDEX IF NOT EXISTS figma_jobs_brand ON figma_jobs (brand_id, state)');

export const STATES = [['open', 'waiting for Claude'], ['taken', 'being built in Figma'], ['done', 'built in Figma'], ['dropped', 'dropped']];
const LABEL = Object.fromEntries(STATES);
const OPEN = ['open', 'taken'];
// the piece states before it is made: a built frame moves such a piece to generated (as the plugin's Send does)
const BEFORE_MADE = ['script_written', 'reference_found', 'sent_to_generation'];
const MAX = { note: 600, url: 500, page: 80, frames: 20, result: 600 };
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);

// figma-plugin/lib/core.js (layoutOf, kitOf, lookOf, frameLink) and lib/figma-place.txt, read once: the same files the
// plugin is built from, so a frame Claude places and a frame the plugin places are the same frame.
const CORE_FILE = new URL('../../figma-plugin/lib/core.js', import.meta.url);
const PLACE_FILE = new URL('./figma-place.txt', import.meta.url);
let core = null, coreText = null, placeText = null;
function sources() {
  if (!coreText) {
    coreText = fs.readFileSync(CORE_FILE, 'utf8').replace(/\nif \(typeof module[^\n]*\n?$/, '\n');
    placeText = fs.readFileSync(PLACE_FILE, 'utf8');
    core = vm.runInNewContext(`${coreText}; VettoCore`, {});
  }
  return { core, coreText, placeText };
}

// A Figma link as the job keeps it: a design file on figma.com, nothing else.
const FIGMA_URL = /^https:\/\/(www\.)?figma\.com\/(design|file)\/[A-Za-z0-9]{10,}/;
function fileOf(v) {
  const u = str(v, MAX.url);
  if (!u) return null;
  if (!FIGMA_URL.test(u)) throw bad('file: a Figma design link, https://www.figma.com/design/<key>/…');
  return u;
}
export const fileKeyOf = url => /figma\.com\/(?:design|file)\/([A-Za-z0-9]+)/.exec(String(url || ''))?.[1] || null;
// A frame's link, from { url } (a Figma link with node-id) or { node } and the file's key.
function frameOf(f, i, fileKey) {
  const url = str(f?.url, MAX.url);
  if (url) {
    if (!FIGMA_URL.test(url) || !/node-id=[0-9I]/.test(url)) throw bad(`frames[${i}]: a Figma link to the frame, with its node-id.`);
    return { url, name: str(f?.name, 80) || `Frame ${i + 1}` };
  }
  const node = str(f?.node ?? f?.id, 60);
  if (!/^I?\d+:\d+(;\d+:\d+)*$/.test(node)) throw bad(`frames[${i}]: { url } or { node: "12:34" } (with file_key).`);
  if (!fileKey) throw bad(`frames[${i}]: a node id needs file_key (or the job's Figma file).`);
  return { url: sources().core.frameLink(fileKey, node), name: str(f?.name, 80) || node, node };
}

const env = () => (/staging/.test(config.baseUrl) ? 'staging' : /vetto\.world/.test(config.baseUrl) ? 'production' : 'local');
const rowOf = id => one('SELECT * FROM figma_jobs WHERE id = ? AND brand_id = ?', Number(id) || 0, B());
function mustRow(id) {
  const r = rowOf(id);
  if (!r) throw bad(`No Figma job ${str(id, 20)} in this brand. List them with vetto_figma_jobs (GET /api/v1/figma/jobs).`, 404);
  return r;
}
const pageOf = p => str(`Vetto · ${p.batch?.name || p.code}`, MAX.page);

// The short line a list shows.
function line(r) {
  let p = null;
  try { p = pieces.get(r.piece, { history: false }); } catch { /* the piece was removed */ }
  return { id: r.id, state: r.state, state_label: LABEL[r.state] || r.state, piece: r.piece, code: p?.code || null, kind: p?.kind || null,
    file: r.file_url || null, page: r.page || null, note: r.note || '', frames: json(r.frames, []), created_at: r.created_at,
    ...(r.done_at ? { done_at: r.done_at } : {}), ...(r.flow_id ? { flow: r.flow_id, step: r.flow_node } : {}) };
}

// Makes a job for a piece. Refused when the piece is not a static or a carousel, or its brief is not approved: nothing is
// built before the person's yes to the brief. One open job a piece: asking again answers the open one.
export function create({ piece, file = null, page = null, note = '', flow = null, node = null } = {}, userId = null) {
  const p = pieces.get(str(piece, 40), { history: false });
  if (!briefs.DESIGN_KINDS.includes(p.kind)) throw bad(`${p.code} is a ${p.kind || 'piece with no kind'}: only a static or a carousel is built in Figma.`, 422);
  const br = briefs.ofPiece(p);
  if (br.state !== 'approved') throw bad(`${p.code}'s brief is ${br.state_label}: it is built only after the person approves its brief (vetto_piece_brief, or the piece's sheet on Studio → Batches).`, 409);
  const open = one(`SELECT * FROM figma_jobs WHERE brand_id = ? AND piece = ? AND state IN ('open', 'taken') ORDER BY id DESC LIMIT 1`, B(), p.id);
  if (open) return { ...line(open), again: true };
  const id = Number(run('INSERT INTO figma_jobs (brand_id, piece, file_url, page, note, flow_id, flow_node, made_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    B(), p.id, fileOf(file), str(page, MAX.page) || pageOf(p), str(note, MAX.note), flow ? Number(flow) || null : null, node ? str(node, 40) : null, userId).lastInsertRowid);
  return line(rowOf(id));
}

// The open jobs first (what a Claude takes), then the latest done ones; state: one state only.
export function list({ state = null, limit = 20 } = {}) {
  const n = Math.max(1, Math.min(100, Number(limit) || 20));
  if (state && !LABEL[state]) throw bad(`state: one of ${Object.keys(LABEL).join(', ')}.`);
  const rows = state ? all('SELECT * FROM figma_jobs WHERE brand_id = ? AND state = ? ORDER BY id DESC LIMIT ?', B(), state, n)
    : all(`SELECT * FROM figma_jobs WHERE brand_id = ? ORDER BY CASE WHEN state IN ('open', 'taken') THEN 0 ELSE 1 END, id DESC LIMIT ?`, B(), n);
  return { jobs: rows.map(line), open: rows.filter(r => OPEN.includes(r.state)).length, states: STATES.map(([key, label]) => ({ key, label })) };
}
// The open job of a piece, or null (the piece's sheet shows it).
export function ofPiece(uid) {
  const r = one('SELECT * FROM figma_jobs WHERE brand_id = ? AND piece = ? ORDER BY id DESC LIMIT 1', B(), String(uid || ''));
  return r ? line(r) : null;
}

// The pictures the piece already has (its files and the platform's generated ones for it): Claude places them with the
// Figma MCP's upload_assets. A file behind the sign-in is downloaded with the key (download), never made public.
function picturesOf(p) {
  const out = (p.files || []).filter(f => f.url && !/figma\.com/.test(f.url)).map(f => ({ name: f.name, role: f.role || 'final', url: f.url }));
  for (const j of all("SELECT id, files FROM media_jobs WHERE brand_id = ? AND piece = ? AND state = 'done' ORDER BY id", B(), p.id)) {
    for (const f of json(j.files, [])) if (/^image\//.test(f.media_type)) out.push({ name: f.name, role: 'generated', download: `/api/v1/generate/${j.id}/files/${f.n}`, job: j.id, n: f.n });
  }
  return out.slice(0, 20);
}

// The code Claude runs with use_figma: the brand's kit as styles, then the frames, on the job's page. JOB is data only.
export function codeOf(job) {
  const { coreText: c, placeText: p } = sources();
  return `// Vetto Figma job ${job.id}: the brand's kit as styles and ${job.code}'s frames from its approved brief, on the page
// "${String(job.page).replace(/[\r\n"]/g, ' ')}". It adds styles and frames only: it changes and deletes nothing that is already there.
${c}
${p}
const JOB = ${JSON.stringify({ layout: job.layout, kit: job.kit, piece: { id: job.piece, code: job.code }, brand: job.brand, page: job.page })};
let pg = figma.root.children.find(x => x.name === JOB.page);
if (!pg) { pg = figma.createPage(); pg.name = JOB.page; }
await figma.setCurrentPageAsync(pg);
const kit = await addKit(JOB.kit);
const placed = await place(JOB);
if (placed.missing_fonts) return { missing_fonts: placed.missing_fonts, kit, note: 'Nothing was placed: install these fonts first, never another font in their place.' };
return { file_key: figma.fileKey || null, page: { id: pg.id, name: pg.name }, frames: placed.frames, kit };
`;
}

const NEXT = [
  'Open the brand\'s Figma file (file; when there is none, ask the person which file, then pass it to vetto_figma_job_take).',
  'Run figma_code with the Figma MCP\'s use_figma on that file: it adds the brand\'s kit as styles and places the frames from the approved brief on the job\'s page. missing_fonts: tell the person which fonts to install; never another font in their place.',
  'Finish the frames with the brand-design skill: the brief\'s words exactly, the pictures listed (download a generated one with the key, then upload_assets), no logo, face, mascot or character the brief did not tick.',
  'Check each frame with vetto_piece_check (its node id), and fix what fails.',
  'Then vetto_figma_job_done with the frames (their links, or node ids and file_key). The person approves the piece, never you.',
];

// One job, with everything Claude needs to build it: the brief, the look, the layout and the kit, the pictures, and
// figma_code (code is the piece's name, as everywhere).
export function get(id) {
  const r = mustRow(id);
  const p = pieces.get(r.piece, { history: false });
  const brief = briefs.ofPiece(p);
  const { core: C } = sources();
  let lookStage = null;
  try { lookStage = stages.approved('look'); } catch { /* no test file yet */ }
  const look = C.lookOf(lookStage ? { approved: lookStage } : null);
  const layout = C.layoutOf(brief, look, p);
  const b = currentBrand() || {};
  const job = { ...line(r), brief: { id: brief.id, state: brief.state, fields: brief.fields, approved: brief.approved },
    look: { approved: look.approved, version: look.version, colours: look.colours, fonts: look.fonts, tone: look.tone, ...(look.note ? { note: look.note } : {}) },
    pictures: picturesOf(p), brand: { env: env(), slug: b.slug || null, name: b.name || null } };
  if (layout.error) return { ...job, cannot_place: layout.error, next: OPEN.includes(r.state) ? [`The frames cannot be placed yet: ${layout.error}`, 'Tell the person; nothing is built on a guess.'] : [] };
  const built = { ...job, layout, kit: C.kitOf(look, b.name), fonts: layout.fonts, notes: layout.notes };
  return OPEN.includes(r.state) ? { ...built, figma_code: codeOf(built), next: NEXT } : built;
}

// Claude takes a job before it builds (two Claudes never build the same piece twice); file: the Figma file, when the job
// had none.
export function take(id, { file = null } = {}, userId = null) {
  const r = mustRow(id);
  if (r.state === 'taken' && r.taken_by && r.taken_by !== userId) throw bad(`Job ${r.id} is being built by someone else since ${r.taken_at}.`, 409);
  if (!OPEN.includes(r.state)) throw bad(`Job ${r.id} is ${LABEL[r.state]}: nothing to take.`, 409);
  run(`UPDATE figma_jobs SET state = 'taken', taken_by = ?, taken_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), file_url = COALESCE(?, file_url) WHERE id = ? AND brand_id = ?`,
    userId, fileOf(file), r.id, B());
  return get(r.id);
}

// The frames are built: linked to the piece as its final files, the piece moves to generated when it was not made yet,
// and the plan's "Build it in Figma" step is answered when the job came from one. Never an approval.
export async function done(id, { frames, file_key = null, note = '' } = {}, userId = null) {
  const r = mustRow(id);
  if (!OPEN.includes(r.state)) throw bad(`Job ${r.id} is ${LABEL[r.state]} already.`, 409);
  if (!Array.isArray(frames) || !frames.length) throw bad('frames: the built frames, [{ url }] or [{ node: "12:34", name? }] with file_key.');
  const key = str(file_key, 60) || fileKeyOf(r.file_url);
  const list0 = frames.slice(0, MAX.frames).map((f, i) => frameOf(f, i, key));
  const p0 = pieces.get(r.piece, { history: false });
  pieces.addFiles(r.piece, list0.map(f => ({ url: f.url, name: f.name, role: 'final', made_in: 'claude', made_with: 'figma-mcp' })), userId);
  if (BEFORE_MADE.includes(p0.state)) {
    try { await pieces.move(r.piece, { state: 'generated', said_in: 'api' }, userId); } catch (e) { console.error(`[figma-jobs] job ${r.id}: the piece did not move: ${e.message}`); }
  }
  run(`UPDATE figma_jobs SET state = 'done', frames = ?, result = ?, done_by = ?, done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    file_url = COALESCE(file_url, ?) WHERE id = ? AND brand_id = ?`, JSON.stringify(list0), str(note, MAX.result) || null, userId,
    key ? `https://www.figma.com/design/${key}` : null, r.id, B());
  let step = null;
  if (r.flow_id && r.flow_node) {
    try {
      const flows = await import('./flows.js');
      flows.answer(r.flow_id, r.flow_node, { own: r.piece }, { userId, saidIn: 'api' });
      step = { flow: r.flow_id, step: r.flow_node, answered: true };
    } catch (e) { step = { flow: r.flow_id, step: r.flow_node, answered: false, why: e.message }; }
  }
  return { job: line(rowOf(r.id)), piece: pieces.get(r.piece, { history: false }), ...(step ? { plan: step } : {}),
    next: 'Show the person the frames and ask for their yes or veto in their own words (vetto_piece_state approved with said_by "person" only after it).' };
}

// A job nobody will build (the piece changed, the person said no): dropped, with why. The piece stays as it is.
export function drop(id, { reason = '' } = {}, userId = null) {
  const r = mustRow(id);
  if (!OPEN.includes(r.state)) throw bad(`Job ${r.id} is ${LABEL[r.state]} already.`, 409);
  const why = str(reason, MAX.result);
  if (!why) throw bad('reason: why the job is dropped.');
  run(`UPDATE figma_jobs SET state = 'dropped', result = ?, done_by = ?, done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND brand_id = ?`, why, userId, r.id, B());
  return line(rowOf(r.id));
}
