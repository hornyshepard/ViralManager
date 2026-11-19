// Predictions: before a person picks from a set of options, Vetto ranks them by the chance each beats the account's
// rolling median views at 7 days, with one reason each, and records that as a predict/rank event on the set. The pick
// (decide/pick on the same subject) and the results (lib/checkpoints.js) later score it (calibration.js).
// Off unless learning is on for the brand; one prediction per set; never after the pick; never past the spend cap.
import crypto from 'node:crypto';
import * as ledger from '../ledger.js';
import * as spend from '../spend.js';
import { learningOn, champion, snapshot } from './store.js';
import { disagreements } from './learners.js';
import * as rubricMod from './rubric.js';
import * as memory from './memory.js';
import { rankAsk, RANK_MODEL } from '../prompts/learning.js';
import { one, all } from '../db.js';
import { B } from '../brand-context.js';

export const ESTIMATE_USD = 0.002;   // one rank call on Haiku 5.5, planned (about 3k tokens in, 1k out)
const FEATURES = ['hook_type', 'angle_type', 'framework', 'format'];

// Test seam: replaces the model call. fn({options, memory, rubricNote, version}) -> {options:[{key, p, reason, features}]}
let ranker = null;
export const _setRanker = fn => { ranker = fn; };

export const fingerprint = what => crypto.createHash('sha1').update(String(what ?? '').toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12);

const clamp01 = x => (Number.isFinite(Number(x)) ? Math.min(1, Math.max(0, Number(x))) : 0.5);
const cleanFeatures = f => Object.fromEntries(FEATURES.map(k => [k, typeof f?.[k] === 'string' ? f[k].trim().toLowerCase().slice(0, 60) || null : null]));

// The pure ranking step (replay reuses it). Options the model left out get p 0.5. Ranked by score, highest first;
// a blocked option always comes last. prompt: the version to rank with ({label, text}); left out, the brand's champion,
// else the built-in default. Answers promptVersion, its label or 'default'.
export async function rankOptions(options, { memoryText = '', rubric = null, prompt, apply = null } = {}) {
  const version = prompt === undefined ? champion() : prompt;
  const before = one('SELECT MAX(id) AS id FROM generations WHERE brand_id = ?', B())?.id ?? 0;
  const answer = await (ranker || rankAsk)({ options: options.map(o => ({ key: o.key, what: o.what })), memory: memoryText, version: version ? { label: version.label, text: version.text } : null });
  const ids = all(`SELECT id FROM generations WHERE brand_id = ? AND id > ? AND task = 'learning_rank' ORDER BY id`, B(), before).map(r => r.id);
  const byKey = new Map((Array.isArray(answer?.options) ? answer.options : []).map(o => [String(o?.key), o]));
  const ranked = options.map(o => {
    const a = byKey.get(String(o.key)) || {};
    const p = clamp01(a.p);
    const features = cleanFeatures(a.features);
    const score = apply ? apply(p, features, rubric) : p;
    return { key: o.key, p, score, reason: String(a.reason || '').trim().slice(0, 300) || 'no reason given', features, blocked: Boolean(o.blocked) };
  });
  ranked.sort((x, y) => Number(x.blocked) - Number(y.blocked) || y.score - x.score);
  ranked.forEach((r, i) => { r.rank = i + 1; });
  return { ranked, generationIds: ids, demo: Boolean(answer?.demo), promptVersion: version?.label || 'default' };
}

const subjectOf = set => ({ type: String(set.type), id: String(set.id) });

// Ranks a set's options and records predict/rank. options: [{key, what, piece?:{type,id}, exploration?}]. Returns the
// event id, or null: learning off, fewer than 2 options, already picked, over the cap, demo mode or a model failure.
export async function forSet({ set, options }, { userId = null } = {}) {
  if (!learningOn() || !set || !Array.isArray(options) || options.length < 2) return null;
  const subject = subjectOf(set);
  const dedupeKey = `predict:${subject.type}:${subject.id}`;
  if (ledger.count({ kind: 'decide', action: 'pick', subjectType: subject.type, subjectId: subject.id })) return null;
  const had = ledger.events({ kind: 'predict', action: 'rank', subjectType: subject.type, subjectId: subject.id, limit: 1 })[0];
  if (had) return had.id;
  // A no stays a no (memory.vetoGuard): a vetoed option back for the second time is blocked; all blocked, no prediction.
  const guarded = memory.vetoGuard(options.map(o => ({ ...o, fingerprint: fingerprint(o.what) })));
  if (guarded.every(o => o.blocked)) return null;
  try { spend.guard('text', ESTIMATE_USD); } catch (e) { if (e instanceof spend.SpendCapError) return null; throw e; }
  const mem = memory.build();
  const rubric = rubricMod.current();
  let out;
  try { out = await rankOptions(guarded, { memoryText: mem.text, rubric, apply: rubricMod.score }); } catch { return null; }
  if (out.demo) return null;   // a demo answer is not a prediction
  // Picked while the model was thinking: the prediction would see the answer.
  if (ledger.count({ kind: 'decide', action: 'pick', subjectType: subject.type, subjectId: subject.id })) return null;
  const input = new Map(guarded.map(o => [String(o.key), o]));
  const ranked = out.ranked.map(r => {
    const o = input.get(String(r.key));
    return { key: r.key, rank: r.rank, score: r.score, p: r.p, reason: r.reason, features: r.features, fingerprint: o.fingerprint,
      what: String(o.what ?? '').slice(0, 160), exploration: Boolean(o.exploration), blocked: r.blocked, ...(o.reproposed ? { reproposed: true } : {}), piece: o.piece || null };
  });
  const top = ranked.find(r => !r.blocked).key;
  // Where the night's learners disagree (learners.disagreements), the options whose labels it touches.
  const snap = snapshot();
  const split = snap ? disagreements(snap.taste, snap.results) : [];
  const disagree = ranked.flatMap(r => split.filter(x => r.features?.[x.dim] === x.value).map(x => ({ key: r.key, dim: x.dim, value: x.value })));
  return ledger.record({ userId, vetto: true }, { kind: 'predict', action: 'rank', subject, dedupeKey,
    payload: { set: `${subject.type}:${subject.id}`, options: ranked, top, memory_version: mem.version, rubric_version: rubric.version, prompt_version: out.promptVersion, disagree },
    provenance: { model: RANK_MODEL, generation_ids: out.generationIds, memory: { kb_offered: false, precedent_ids: mem.items.precedents.map(p => p.id) } } });
}

// The set's prediction, or null.
export const predictionFor = set => ledger.events({ kind: 'predict', action: 'rank', subjectType: String(set.type), subjectId: String(set.id), limit: 1 })[0] || null;
