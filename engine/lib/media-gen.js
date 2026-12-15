// Pictures and video made by the platform for the chat (10 Dec 2026): the Vetto MCP asks, the platform pays with its own
// Cloudflare key (a secret of the environment), so no one keeps a provider key on their laptop any more. Before this, the
// plugin's studio.py called Cloudflare with each person's own key from ~/.vetto/config.env.
//
// The same models and inputs as studio.py: a picture is google/nano-banana-pro (up to 5 references as image_input), a
// clip is Seedance 2.0 (mini by default, or the full model) with a first frame, a last frame or up to 4 reference
// pictures, 4-12 s at 720p. Prices come from the model router (lib/router.js), so the chat quotes what the platform does.
//
// The money: a call is refused before it starts when the brand's cap (spend.guard 'media') or the key's own cap would be
// passed. A picture is a call each (count), started one after the other. A good call costs its estimate; a call the
// provider refused before it ran costs nothing; a call with no answer (a timeout, a lost download) may be billed, so it
// counts at its estimate, as studio.py did. Every cost is a row of outside_costs (the brand's and the key's caps count
// it), on the piece when one is named. The person's yes is the decision log's, with their words.
//
// A job runs in the background: start() answers at once with its id; the chat reads it with get() until it is done. A
// job still running when the engine stops is marked "no answer" on the next start (its cost counts: it may be billed).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { db, one, all, run, json } from './db.js';
import { B, withBrand } from './brand-context.js';
import { brandFile, brandFileForRead } from './brand-files.js';
import { config } from './config.js';
import * as stages from './stages.js';
import * as spend from './spend.js';
import * as keys from './api-keys.js';
import * as decisions from './decisions.js';
import * as pieces from './pieces.js';
import * as pieceRecord from './piece-record.js';
import * as brandPage from './brandpage.js';
import { cloudflare } from './character-swap.js';

db.exec(`CREATE TABLE IF NOT EXISTS media_jobs (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), kind TEXT NOT NULL, task TEXT NOT NULL,
  model TEXT NOT NULL, prompt TEXT NOT NULL, settings TEXT NOT NULL DEFAULT '{}', refs TEXT NOT NULL DEFAULT '[]',
  count INTEGER NOT NULL DEFAULT 1, usd_estimate REAL NOT NULL, usd REAL NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'running',
  files TEXT NOT NULL DEFAULT '[]', errors TEXT NOT NULL DEFAULT '[]', piece TEXT, made_by INTEGER, membership_id INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS media_jobs_brand ON media_jobs (brand_id, id)');
// The engine stopped under a running job: its outcome is unknown, so it is closed as "no answer" and its estimate counts.
for (const j of all("SELECT * FROM media_jobs WHERE state = 'running' /* every brand */")) {
  const left = Math.max(0, j.count - json(j.files, []).length - json(j.errors, []).length);
  run(`UPDATE media_jobs SET state = ?, errors = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? /* every brand */`, json(j.files, []).length ? 'done' : 'failed',
    JSON.stringify([...json(j.errors, []), ...Array(left).fill({ error: 'The engine restarted while this was being made: no answer, it may be billed.', billed: true })]), j.id);
}

export const KINDS = {
  image: { task: 'image.picture', refs: 5, ratios: ['9:16', '4:5', '3:4', '1:1', '4:3', '16:9', '2:3', '3:2'], count: 4, timeoutMs: 600_000, ext: 'jpg' },
  video: { task: 'video.from_brief', refs: 4, ratios: ['9:16', '16:9', '1:1', '3:4', '4:3'], count: 2, timeoutMs: 900_000, ext: 'mp4', seconds: [4, 12] },
};
export const PROMPT_MAX = 4000;
export const REF_MAX_BYTES = 8 * 1024 * 1024;
export const RUNNING_MAX = 3;   // jobs running at once in one brand
const TYPES = { 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/jpeg': [0xff, 0xd8, 0xff], 'image/webp': [0x52, 0x49, 0x46, 0x46] };
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const r4 = x => Math.round(x * 10000) / 10000;

// The provider is replaceable (the tests pay nothing): { generate({ model, input, kind, timeoutMs }) -> { bytes, mediaType } },
// throwing an error with rejected or refused true when the call was stopped before it ran (not billed).
let provider = cloudflare;
export const setProvider = p => { provider = p || cloudflare; };
export const configured = () => provider !== cloudflare || Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);

// What is asked, checked: { kind, task, model, prompt, count, seconds, ratio, refs, first, last, character, piece }.
// A reference is { data: base64, type? } or { job, n } (a picture an earlier job of this brand made).
export function read(body = {}) {
  const kind = String(body.kind || '');
  const k = KINDS[kind];
  if (!k) throw bad(`kind: one of ${Object.keys(KINDS).join(', ')}.`);
  const prompt = String(body.prompt || '').trim();
  if (!prompt) throw bad('prompt: say what to make.');
  if (prompt.length > PROMPT_MAX) throw bad(`prompt: at most ${PROMPT_MAX} characters.`);
  const count = body.count === undefined ? 1 : Number(body.count);
  if (!Number.isInteger(count) || count < 1 || count > k.count) throw bad(`count: 1 to ${k.count} for a ${kind}.`);
  const ratio = body.ratio === undefined ? '9:16' : String(body.ratio);
  if (!k.ratios.includes(ratio)) throw bad(`ratio: one of ${k.ratios.join(', ')}.`);
  let seconds = 0;
  if (kind === 'video') {
    seconds = body.seconds === undefined ? 8 : Number(body.seconds);
    if (!Number.isInteger(seconds) || seconds < k.seconds[0] || seconds > k.seconds[1]) throw bad(`seconds: a whole number from ${k.seconds[0]} to ${k.seconds[1]}.`);
  }
  const refs = Array.isArray(body.refs) ? body.refs : body.refs === undefined ? [] : null;
  if (!refs) throw bad('refs: a list of pictures.');
  if (refs.length > k.refs) throw bad(`refs: at most ${k.refs} pictures for a ${kind}.`);
  const first = kind === 'video' && body.first !== undefined && body.first !== null ? body.first : null;
  const last = kind === 'video' && body.last !== undefined && body.last !== null ? body.last : null;
  if (kind === 'image' && (body.first || body.last)) throw bad('first and last are for a video.');
  if (first && refs.length) throw bad('A video takes a first frame OR reference pictures, not both (with a first frame the references are ignored).');
  if (last && !first) throw bad('last: give the first frame too.');
  const est = stages.estimate({ task: k.task, model: body.model || null, count: kind === 'video' ? 1 : count, seconds });
  const each = kind === 'video' ? est.usd : est.usd / count;
  return { kind, task: k.task, model: est.model, label: est.label, prompt, count, seconds, ratio, refs, first, last,
    character: kind === 'video' && body.character === true, piece: body.piece ? String(body.piece).slice(0, 40) : null,
    each_usd: r4(each), usd: r4(each * count), offer: est.offer };
}

// The precedents the piece's batch follows (brand page → Precedents): the brand's defaults and the batch's own picks. They
// go into the prompt as one plain line, shown in the estimate before the yes. Precedents, not rules.
function followed(piece) {
  if (!piece) return { list: [], line: '' };
  try {
    const list = brandPage.followedBy(pieces.get(piece, { history: false }).batch.id);
    return { list, line: brandPage.followedLine(list) };
  } catch { return { list: [], line: '' }; }
}

// The estimate the chat shows before the yes, with the caps after it. Free.
export function estimate(body, membershipId = null) {
  const a = read(body);
  const check = stages.canSpend(a.usd);
  if (check.allowed && membershipId) {
    try { keys.guard(membershipId, a.usd); } catch (e) { if (e.name !== 'KeyCapError') throw e; Object.assign(check, { allowed: false, why: e.message }); }
  }
  const what = a.kind === 'image' ? `${a.count} picture${a.count > 1 ? 's' : ''} with ${a.label}, ${a.ratio}, 2K` : `${a.count > 1 ? `${a.count} clips of ` : 'a clip of '}${a.seconds} s with ${a.label}, ${a.ratio}, 720p`;
  const now = one("SELECT COUNT(*) AS n FROM media_jobs WHERE brand_id = ? AND state = 'running'", B()).n;
  return { kind: a.kind, what, model: a.model, estimate_usd: a.usd, each_usd: a.each_usd, models: a.offer, spend_check: check,
    at_once: { max: RUNNING_MAX, running: now, note: `At most ${RUNNING_MAX} jobs are made at once in a brand (${now} now): start more after one ends.` },
    ...(a.piece ? {} : { piece_note: 'No piece named: the cost counts on the brand. Name piece now, or link the job to its piece later (vetto_generation with piece); never add its cost again with vetto_piece_cost.' }),
    ...(a.piece && followed(a.piece).line ? { precedents: followed(a.piece).list.map(p => ({ t: p.t, value: p.value, default: p.default })), prompt_added: followed(a.piece).line } : {}),
    paid_by: 'the platform (Vetto\'s own Cloudflare key): no key on your machine', ready: configured(),
    ...(configured() ? {} : { not_ready: 'This Vetto has no Cloudflare key yet: the team sets CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID as secrets.' }) };
}

// A reference as a data URI: pasted bytes (checked by their first bytes) or a picture an earlier job of this brand made.
function refUri(r, where) {
  if (r && typeof r === 'object' && r.job !== undefined) {
    const j = one('SELECT files FROM media_jobs WHERE id = ? AND brand_id = ?', Number(r.job), B());
    if (!j) throw bad(`${where}: no job ${r.job} in this brand.`, 404);
    const f = json(j.files, [])[Number(r.n ?? 1) - 1];
    if (!f) throw bad(`${where}: job ${r.job} has no file ${r.n ?? 1}.`, 404);
    if (!f.media_type.startsWith('image/')) throw bad(`${where}: job ${r.job}'s file ${r.n ?? 1} is not a picture.`);
    return `data:${f.media_type};base64,${fs.readFileSync(brandFileForRead('uploads', f.name)).toString('base64')}`;
  }
  const data = typeof r === 'string' ? r : r?.data;
  if (typeof data !== 'string' || !data) throw bad(`${where}: { data: base64 } or { job, n }.`);
  const bytes = Buffer.from(data.replace(/^data:[^;,]+;base64,/, ''), 'base64');
  if (!bytes.length) throw bad(`${where}: no picture in it.`);
  if (bytes.length > REF_MAX_BYTES) throw bad(`${where}: a reference picture may be at most ${REF_MAX_BYTES / 1024 / 1024} MB.`);
  const type = Object.entries(TYPES).find(([, sig]) => sig.every((b, i) => bytes[i] === b))?.[0];
  if (!type) throw bad(`${where}: a PNG, JPG or WebP picture.`);
  return `data:${type};base64,${bytes.toString('base64')}`;
}

// The provider's input, as studio.py sends it.
function inputOf(a) {
  if (a.kind === 'image') {
    const inp = { prompt: a.prompt, aspect_ratio: a.ratio, image_size: '2K', output_format: 'jpg' };
    if (a.refs.length) inp.image_input = a.refs.map((r, i) => refUri(r, `refs[${i}]`));
    return inp;
  }
  const inp = { prompt: a.prompt, duration: a.seconds, resolution: '720p', aspect_ratio: a.ratio, fps: 24, camera_fixed: false,
    generate_audio: false, watermark: false, use_virtual_avatar: a.character };
  if (a.first) inp.image = refUri(a.first, 'first');
  if (a.last) inp.last_frame_image = refUri(a.last, 'last');
  if (a.refs.length) inp.reference_images = a.refs.map((r, i) => refUri(r, `refs[${i}]`));
  return inp;
}

// Starts a job after the person's yes (words: theirs, quoted). Answers the job at once; it runs in the background.
export function start(body, { userId = null, membershipId = null, words = null, said_in = 'api', request = null } = {}) {
  const a = read(body);
  if (!configured()) throw bad('This Vetto has no Cloudflare key yet: the team sets CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID as secrets of the environment.', 503);
  const w = String(words || '').trim();
  if (!w) throw bad('words: the person\'s own yes to this estimate, quoted. Show the estimate first and wait for it.');
  if (a.piece && !pieces.get(a.piece, { history: false })) throw bad(`No piece ${a.piece} in this brand.`, 404);
  const fl = followed(a.piece);
  if (fl.line && a.prompt.length + fl.line.length + 2 <= PROMPT_MAX) a.prompt = `${a.prompt}\n\n${fl.line}`;
  const running = one("SELECT COUNT(*) AS n FROM media_jobs WHERE brand_id = ? AND state = 'running'", B()).n;
  if (running >= RUNNING_MAX) throw bad(`${running} jobs are being made in this brand already: wait for one to end.`, 429);
  spend.guard('media', a.usd, B());               // the brand's cap (402 when passed)
  if (membershipId) keys.guard(membershipId, a.usd); // the key's own cap
  const input = inputOf(a);                        // the references read now, so a bad one stops before any money
  const refs = [...(a.first ? [{ role: 'first', ...(a.first.job ? { job: a.first.job, n: a.first.n ?? 1 } : {}) }] : []),
    ...(a.last ? [{ role: 'last', ...(a.last.job ? { job: a.last.job, n: a.last.n ?? 1 } : {}) }] : []),
    ...a.refs.map(r => ({ role: 'reference', ...(r?.job ? { job: r.job, n: r.n ?? 1 } : {}) }))];
  const id = Number(run(`INSERT INTO media_jobs (brand_id, kind, task, model, prompt, settings, refs, count, usd_estimate, piece, made_by, membership_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), a.kind, a.task, a.model, a.prompt,
  JSON.stringify({ ratio: a.ratio, seconds: a.seconds || undefined, character: a.character || undefined }), JSON.stringify(refs), a.count, a.usd, a.piece, userId, membershipId).lastInsertRowid);
  decisions.record({ about: 'spend', kind: `generate_${a.kind}`, subject: { type: 'media_job', id }, verdict: 'yes', userId, said_in, request,
    what: `${a.kind === 'image' ? `${a.count} picture${a.count > 1 ? 's' : ''}` : `${a.count > 1 ? `${a.count} clips` : 'a clip'} of ${a.seconds} s`} with ${a.label}, about $${a.usd.toFixed(2)}`, words: w });
  if (a.piece) pieces.move(a.piece, { state: 'sent_to_generation', said_in, request }, userId).catch(() => {});
  const brand = B();
  const done = withBrand(brand, () => work(id, a, input, userId));
  running_.set(id, done);
  done.finally(() => running_.delete(id));
  return get(id);
}
const running_ = new Map();
// For the tests: the job's work, awaited.
export const settled = id => running_.get(Number(id)) || Promise.resolve();

async function work(id, a, input, userId) {
  const k = KINDS[a.kind];
  for (let n = 1; n <= a.count; n++) {
    let made = null, failed = null;
    try {
      const out = await provider.generate({ model: a.model, input, kind: a.kind, timeoutMs: k.timeoutMs });
      if (!out?.bytes?.length) throw Object.assign(new Error('The model answered with an empty file.'), {});
      const type = out.mediaType || (a.kind === 'image' ? 'image/jpeg' : 'video/mp4');
      const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4' }[type] || k.ext;
      const name = `gen-${id}-${n}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(brandFile('uploads', name), out.bytes);
      made = { n, name, media_type: type, bytes: out.bytes.length, usd: a.each_usd };
    } catch (e) {
      const billed = !(e.rejected || e.refused);
      failed = { n, error: String(e.message || e).slice(0, 400), billed, ...(e.realPerson ? { real_person: true } : {}) };
    }
    const usd = made || failed.billed ? a.each_usd : 0;
    try {
      if (usd > 0) {
        const what = `${a.kind === 'image' ? 'Picture' : `Clip, ${a.seconds} s`} ${n}/${a.count}, job ${id}${failed ? ' [failed, may be billed]' : ''}`;
        const cost = { usd, what, provider: 'cloudflare', model: a.model, task: a.task };
        if (a.piece) pieces.addCost(a.piece, cost, userId); else stages.addCost(cost, userId);
      }
    } catch (e) { console.error(`[media-gen] job ${id}: the cost was not written: ${e.message}`); }
    const j = one('SELECT files, errors, usd FROM media_jobs WHERE id = ? AND brand_id = ?', id, B());
    run('UPDATE media_jobs SET files = ?, errors = ?, usd = ? WHERE id = ? AND brand_id = ?', JSON.stringify([...json(j.files, []), ...(made ? [made] : [])]),
      JSON.stringify([...json(j.errors, []), ...(failed ? [failed] : [])]), r4(j.usd + usd), id, B());
    if (failed && !failed.billed) break;   // the model refused it: the next try would be refused the same way
  }
  const j = one('SELECT files, errors FROM media_jobs WHERE id = ? AND brand_id = ?', id, B());
  const files = json(j.files, []);
  const left = a.count - files.length - json(j.errors, []).length;
  if (left > 0) run('UPDATE media_jobs SET errors = ? WHERE id = ? AND brand_id = ?', JSON.stringify([...json(j.errors, []), ...Array.from({ length: left }, (_, i) => ({ n: a.count - left + i + 1, error: 'Not tried: the model refused the one before.', billed: false }))]), id, B());
  run("UPDATE media_jobs SET state = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?", files.length ? 'done' : 'failed', id, B());
  if (a.piece && files.length) {
    try {
      pieces.addFiles(a.piece, files.map(f => ({ url: `${config.baseUrl}/files/${f.name}`, name: f.name, role: 'final', made_in: 'claude', made_with: `vetto_generate (${a.model})` })), userId);
      await pieces.move(a.piece, { state: 'generated', said_in: 'api' }, userId);
      recordMade(a.piece, j2(id), userId);
    } catch (e) { console.error(`[media-gen] job ${id}: the piece was not updated: ${e.message}`); }
  }
}

// How a piece was made, written when a job's files go to it: generated (nothing real was used as a base: the agent says
// 'adapted' when it knows a real photo was), the model, what it cost, the references the model was given, the prompt.
const j2 = id => one('SELECT * FROM media_jobs WHERE id = ? AND brand_id = ?', Number(id), B());
function recordMade(piece, jobId, userId) {
  const j = typeof jobId === 'object' ? jobId : j2(jobId);
  if (!j) return;
  const refs = json(j.refs, []).filter(r => r.role === 'reference' || r.job).map(r => (r.job ? `generated picture: job ${r.job}, ${r.n ?? 1}` : 'a reference picture sent with the request'));
  const kindWord = j.kind === 'image' ? 'picture' : 'clip';
  pieceRecord.write(piece, { route: `Generated with ${j.model} (job ${j.id})`, model: j.model, cost: `$${Number(j.usd || j.usd_estimate || 0).toFixed(2)}`, brief: j.prompt,
    shows: `A generated ${kindWord}. Nothing real was used as a base unless the record says so.`, ...(refs.length ? { refs } : {}) }, { userId });
}

// A finished job made without a piece, given to its piece afterwards (14 Dec 2026, a staging test: the cost was on the brand,
// and adding it again with vetto_piece_cost counted it twice). Its cost rows move to the piece (counted once, as before,
// under the brand's cap), its files become the piece's, and a piece not made yet moves to generated. A job already on a
// piece stays there.
export async function linkPiece(id, piece, userId = null) {
  const j = one('SELECT * FROM media_jobs WHERE id = ? AND brand_id = ?', Number(id), B());
  if (!j) throw bad(`No job ${id} in this brand.`, 404);
  const p = pieces.get(String(piece || ''), { history: false });
  if (j.piece === p.id) return { job: view(j), piece: p, moved_costs: 0, note: 'The job was on this piece already.' };
  if (j.piece) throw bad(`Job ${j.id} belongs to piece ${j.piece} already.`, 409);
  if (j.state === 'running') throw bad(`Job ${j.id} is still being made: link it when it has ended.`, 409);
  const mine = all('SELECT id, what FROM outside_costs WHERE brand_id = ? AND piece IS NULL AND provider = ? AND what LIKE ?', B(), 'cloudflare', `%job ${j.id}%`)
    .filter(c => new RegExp(`\\bjob ${j.id}\\b`).test(c.what));
  for (const c of mine) run('UPDATE outside_costs SET piece = ?, what = ? WHERE id = ? AND brand_id = ?', p.id, `${p.code} · ${c.what}`.slice(0, 200), c.id, B());
  run('UPDATE media_jobs SET piece = ? WHERE id = ? AND brand_id = ?', p.id, j.id, B());
  const files = json(j.files, []);
  let notMoved = null;   // a static or carousel with no approved brief stays where it is (the brief's gate)
  if (files.length) {
    pieces.addFiles(p.id, files.map(f => ({ url: `${config.baseUrl}/files/${f.name}`, name: f.name, role: 'final', made_in: 'claude', made_with: `vetto_generate (${j.model})` })), userId);
    if (['script_written', 'reference_found', 'sent_to_generation'].includes(p.state)) {
      try { await pieces.move(p.id, { state: 'generated', said_in: 'api' }, userId); } catch (e) { notMoved = e.message; }
    }
  }
  if (files.length) { try { recordMade(p.id, j.id, userId); } catch (e) { console.error(`[media-gen] job ${j.id}: no record: ${e.message}`); } }
  return { job: get(j.id), piece: pieces.get(p.id, { history: false }), moved_costs: mine.length, ...(notMoved ? { not_moved: notMoved } : {}),
    note: mine.length ? `Its cost (${mine.length} row${mine.length > 1 ? 's' : ''}) now counts on ${p.code}, once: do not add it again with vetto_piece_cost.` : 'It had no cost to move.' };
}

// A job as the chat sees it: the files with the path that downloads them with the key.
export function get(id) {
  const j = one('SELECT * FROM media_jobs WHERE id = ? AND brand_id = ?', Number(id), B());
  if (!j) throw bad(`No job ${id} in this brand.`, 404);
  return view(j);
}
const view = j => ({ id: j.id, kind: j.kind, model: j.model, prompt: j.prompt, ...json(j.settings, {}), count: j.count, state: j.state,
  estimate_usd: j.usd_estimate, usd: j.usd, piece: j.piece || null, created_at: j.created_at, finished_at: j.finished_at,
  files: json(j.files, []).map(f => ({ n: f.n, name: f.name, media_type: f.media_type, bytes: f.bytes, download: `/api/v1/generate/${j.id}/files/${f.n}`, page: `${config.baseUrl}/files/${f.name}` })),
  errors: json(j.errors, []), refs: json(j.refs, []) });
export const list = ({ limit = 20 } = {}) => all('SELECT * FROM media_jobs WHERE brand_id = ? ORDER BY id DESC LIMIT ?', B(), Math.min(100, Number(limit) || 20)).map(view);

// The file of a job, for the download (the key's brand only).
export function fileOf(id, n) {
  const j = one('SELECT files FROM media_jobs WHERE id = ? AND brand_id = ?', Number(id), B());
  if (!j) throw bad(`No job ${id} in this brand.`, 404);
  const f = json(j.files, []).find(x => x.n === Number(n));
  if (!f) throw bad(`Job ${id} has no file ${n}.`, 404);
  return { path: brandFileForRead('uploads', f.name), type: f.media_type, name: f.name };
}
// Whether a file of the uploads folder is one a job made (the signed-in page /files/:name serves it).
export const madeHere = name => all("SELECT files FROM media_jobs WHERE brand_id = ? AND files LIKE ?", B(), `%${String(name).replace(/[%_]/g, '')}%`)
  .some(j => json(j.files, []).some(f => f.name === name));
