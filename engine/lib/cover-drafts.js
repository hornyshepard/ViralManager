// studio: the cover of a photo carousel is picked from drafts. A round paints a few backgrounds (one look each, from
// writeCoverDirections), a vision call checks every one against the hard rules and scores it, and the checker's own pick
// is stored but kept hidden until the person has picked: they judge first, then see whether the checker agrees.
// Only the newest round can be picked, and at most MAX_ROUNDS rounds are made. One round at a time, as lib/pictures.js.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { brandFile, brandFileForRead } from './brand-files.js';
import { one, all, run, addColumn } from './db.js';
import { B, withBrand } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as spend from './spend.js';
import * as production from './production.js';
import * as carousel from './carousel.js';
import { paint, imagePrompt, sizeFor, IMAGE_USD } from './images.js';
import { writeCoverDirections, inspectImage } from './prompts/carousel-ai.js';
import { checkImage, rubricScore } from './hard-rules.js';
import { record } from './ledger.js';
import { aiPeopleAllowed } from './rules.js';

run(`CREATE TABLE IF NOT EXISTS cover_drafts (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), production_id INTEGER NOT NULL,
  round INTEGER NOT NULL, idx INTEGER NOT NULL, prompt TEXT, why TEXT, seed INTEGER, file TEXT, usd REAL, passed INTEGER,
  score REAL, scores TEXT, check_json TEXT, note TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (brand_id, production_id, round, idx)
)`);
addColumn('productions', 'cover_draft_id', 'INTEGER');
addColumn('productions', 'cover_checker_id', 'INTEGER');
addColumn('productions', 'cover_why', 'TEXT');

export const MAX_ROUNDS = 3;
export const DRAFTS_PER_ROUND = Number(process.env.ENGINE_COVER_DRAFTS ?? 4);
export const INSPECT_USD = 0.004;
const DIRECTIONS_USD = 0.005;
const WHY_MAX = 200;
const NOTE_MAX = 400;
export const MEDIA = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

// What one round may cost: each draft is painted and inspected, and the directions are written once.
export const estimate = (n = DRAFTS_PER_ROUND) => Math.round((n * IMAGE_USD + n * INSPECT_USD + DIRECTIONS_USD) * 1e4) / 1e4;

// The rounds being made, as brand:production keys. In memory: a restart ends a round, and the person may start it again.
const active = new Set();
let chain = Promise.resolve();
const keyOf = id => `${B()}:${Number(id)}`;

const roundsMade = id => one('SELECT COUNT(DISTINCT round) AS n, COALESCE(MAX(round), 0) AS newest FROM cover_drafts WHERE production_id = ? AND brand_id = ?', Number(id), B());
const draftsOf = id => all('SELECT * FROM cover_drafts WHERE production_id = ? AND brand_id = ? ORDER BY round, idx', Number(id), B());

export function roundsOf(productionId) {
  const drafts = draftsOf(productionId);
  const newest = drafts.reduce((m, d) => Math.max(m, d.round), 0);
  const rounds = new Set(drafts.map(d => d.round)).size;
  return {
    newest,
    current: drafts.filter(d => d.round === newest),
    earlier: drafts.filter(d => d.round !== newest).sort((a, b) => b.round - a.round || a.idx - b.idx),
    redraftsLeft: Math.max(0, MAX_ROUNDS - rounds),
    running: active.has(keyOf(productionId)),
  };
}

// The id of the best draft: the highest score among those that kept every hard rule, a tie going to the lower idx.
export function checkerPick(drafts) {
  let best = null;
  for (const d of drafts || []) {
    if (d.passed !== 1 || d.score === null || d.score === undefined) continue;
    if (!best || d.score > best.score || (d.score === best.score && d.idx < best.idx)) best = d;
  }
  return best ? best.id : null;
}

// Scores and the checker's pick may be shown only once the person has picked.
export const revealed = p => Boolean(p?.cover_draft_id);

// Starts a round in the background (one at a time on the machine's queue). Refuses before any money is spent.
export function startRound(productionId, { note = '', userId = null } = {}) {
  const p = production.get(productionId);
  if (p?.kind !== 'carousel') throw new Error('This carousel does not exist.');
  if (active.has(keyOf(p.id))) throw new Error('Drafts are being painted.');
  const { n, newest } = roundsMade(p.id);
  if (n >= MAX_ROUNDS) throw new Error('No redrafts left.');
  spend.guard('media', estimate());
  const round = newest + 1;
  // A new round starts unpicked: the person picks again, and the scores stay hidden until they do.
  run('UPDATE productions SET cover_draft_id = NULL, cover_checker_id = NULL, cover_why = NULL WHERE id = ? AND brand_id = ?', p.id, B());
  active.add(keyOf(p.id));
  const brand = B();
  const clean = String(note || '').trim().slice(0, NOTE_MAX);
  const job = chain.then(() => withBrand(brand, () => draftRound(p.id, round, clean))).catch(e => console.error('[cover-drafts]', e.message))
    .finally(() => active.delete(`${brand}:${p.id}`));
  chain = job;
  return { round, done: job };
}

// Paints and checks the drafts of one round, then stores the checker's pick. A draft whose picture could not be made is kept
// as a failed one with its error, so the round always has its rows.
export async function draftRound(productionId, round, note = '') {
  const p = production.get(productionId);
  if (p?.kind !== 'carousel') throw new Error('This carousel does not exist.');
  const ctx = brandCtx();
  const slides = carousel.slidesOf(p);
  const frame = p.frame === '9:16' ? '9:16' : '3:4';
  const people = aiPeopleAllowed(ctx);
  const put = (idx, f) => run(`INSERT INTO cover_drafts (brand_id, production_id, round, idx, prompt, why, seed, file, usd, passed, score, scores, check_json, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), p.id, round, idx, f.prompt ?? null, f.why ?? null, f.seed ?? null, f.file ?? null,
  f.usd ?? null, f.passed ? 1 : 0, f.score ?? null, f.scores ? JSON.stringify(f.scores) : null, f.check ? JSON.stringify(f.check) : null, f.note ?? null);
  let dirs;
  try {
    dirs = await writeCoverDirections({ title: p.title, slides, note, n: DRAFTS_PER_ROUND, ctx });
  } catch (e) { dirs = []; note = `The directions were not written: ${e.message}`; }
  if (!dirs.length) put(0, { passed: false, note: String(note).slice(0, 300) || 'No directions came back.' });
  for (const [idx, d] of dirs.entries()) {
    const seed = Math.floor(Math.random() * 2 ** 31);
    let made;
    try {
      made = await paint({ prompt: imagePrompt(d.prompt, { people, ctx }), seed, frame, productionId: p.id, purpose: 'draft' });
    } catch (e) { put(idx, { prompt: d.prompt, why: d.why, seed, passed: false, note: String(e.message).slice(0, 300) }); continue; }
    const row = { prompt: d.prompt, why: d.why, seed, file: made.file, usd: made.usd };
    try {
      const data = fs.readFileSync(brandFileForRead('uploads', path.basename(made.file))).toString('base64');
      const seen = await inspectImage({ image: { data, media_type: MEDIA[path.extname(made.file)] || 'image/png' }, slideText: slides[0]?.text || '', background: d.prompt, ctx, rubric: true });
      const check = checkImage(seen.facts, { ctx });
      Object.assign(row, { passed: check.passed, check, scores: seen.scores, score: rubricScore(seen.scores), note: seen.facts?.notes || (seen.facts ? null : 'The picture check gave no answer.') });
    } catch (e) { Object.assign(row, { passed: false, note: `The picture was not checked: ${String(e.message).slice(0, 250)}` }); }
    put(idx, row);
  }
  const rows = all('SELECT * FROM cover_drafts WHERE production_id = ? AND round = ? AND brand_id = ? ORDER BY idx', p.id, round, B());
  const pick = checkerPick(rows);
  run('UPDATE productions SET cover_checker_id = ? WHERE id = ? AND brand_id = ?', pick, p.id, B());
  // The checker's prediction, made before the person sees the round. No draft passed: the checker picked nothing.
  if (pick !== null) {
    const shown = rows.map(d => d.id);
    record({ vetto: true }, { kind: 'decide', action: 'pick', subject: { type: 'cover_round', id: `${p.id}:${round}` },
      dedupeKey: `cover_drafts:${p.id}:${round}:checker`,
      payload: { chosen: pick, shown, losers: shown.filter(x => x !== pick), by: 'checker', scores: Object.fromEntries(rows.map(d => [d.id, d.score])) } });
  }
}

// The person's pick, from the newest round. Puts the draft on slide 1 as an AI picture and says whether the checker agrees.
export function pick(productionId, draftId, { userId = null, why = '' } = {}) {
  const p = production.get(productionId);
  if (p?.kind !== 'carousel') throw new Error('This carousel does not exist.');
  if (active.has(keyOf(p.id))) throw new Error('Drafts are being painted.');
  const draft = one('SELECT * FROM cover_drafts WHERE id = ? AND production_id = ? AND brand_id = ?', Number(draftId), p.id, B());
  if (!draft) throw new Error('This draft does not exist.');
  if (draft.round !== roundsMade(p.id).newest) throw new Error('That draft is from an earlier round');
  if (!draft.passed || !draft.file) throw new Error('This draft broke a hard rule');
  if (p.cover_draft_id) throw new Error('A cover is already picked for this round');
  const reason = String(why || '').trim().slice(0, WHY_MAX);
  const [w, h] = sizeFor(p.frame === '9:16' ? '9:16' : '3:4');
  // The slide gets its own copy: carousel code deletes slide files, and the draft row keeps its picture.
  const copy = `ai-${crypto.randomBytes(8).toString('hex')}${path.extname(draft.file)}`;
  fs.copyFileSync(brandFileForRead('uploads', path.basename(draft.file)), brandFile('uploads', copy));
  carousel.setGenerated(p.id, carousel.slideKey(p.id, 0), { file: copy, w, h, ai: true });
  run('UPDATE productions SET cover_draft_id = ?, cover_why = ? WHERE id = ? AND brand_id = ?', draft.id, reason || null, p.id, B());
  const agrees = p.cover_checker_id === draft.id;
  const shown = all('SELECT id FROM cover_drafts WHERE production_id = ? AND round = ? AND brand_id = ? ORDER BY idx', p.id, draft.round, B()).map(d => d.id);
  const key = `cover_drafts:${p.id}:${draft.round}:pick`;
  const subject = { type: 'cover_round', id: `${p.id}:${draft.round}` };
  record({ userId }, { kind: 'decide', action: 'pick', subject, dedupeKey: key,
    payload: { chosen: draft.id, shown, losers: shown.filter(x => x !== draft.id), checker: p.cover_checker_id ?? null, agrees } });
  if (reason) record({ userId }, { kind: 'decide', action: 'why', subject, parent: key, dedupeKey: `${key}:why`, payload: { reason } });
  return { draft, checker: p.cover_checker_id ?? null, agrees };
}
