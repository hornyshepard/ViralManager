// Bake-offs, and a brand's own choice of model (research/model-router/PLAN.md sections 4-5, the router's PR 6).
//
// When it is unclear which model is best for a kind of work, the same input goes to 2-3 models side by side and a
// person picks. This module records that, never runs it: the calls are made where the work is done (the chat, through the
// MCP), each one paid only after its estimate and a yes (estimate() prices them alike), and each cost is written as any
// other (vetto_cost). A bake-off holds the kind, the input, each candidate's model, output and cost, and who judged
// (a person, or a judge model with its score). The pick is the person's, in their own words, and goes into the decision
// log (about 'model'). From then on the router gives that kind the winner at this brand, with source 'bakeoff'.
//
// The owner can also choose a text tier's model in Stage → Spend (decision 3b of the plan): source 'brand', logged with
// their words. That choice comes before a bake-off winner. Both stay at their brand (VETTO.md §12); a winner becomes
// everyone's default only by a PR to lib/router.js.
import { db, one, all, run, json } from './db.js';
import { B, currentBrand } from './brand-context.js';
import * as router from './router.js';
import * as models from './models.js';
import * as decisions from './decisions.js';

db.exec(`CREATE TABLE IF NOT EXISTS model_bakeoffs (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL,
  kind TEXT NOT NULL,                 -- a router kind: text.write, video.from_brief, ...
  input TEXT NOT NULL,                -- the input every candidate got, or a link to it
  candidates TEXT NOT NULL,           -- [{ model, output, usd }]: output is text or a file link
  judged_by TEXT,                     -- { by: 'person' } or { by: 'judge', model, scores: { model: score } }
  winner TEXT,
  words TEXT,                         -- the person's own words for the pick
  decided_by INTEGER,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS model_bakeoffs_brand ON model_bakeoffs (brand_id, kind, decided_at)');

const TIERS_KEY = 'models';   // brand_settings: { 'text.write': 'claude-opus-5-5', ... }
export const MIN = 2, MAX = 3;
const bad = msg => Object.assign(new Error(msg), { status: 400 });

// A kind a bake-off or a tier choice may name: a text tier, or a paid media kind with more than one model offered.
function kindOf(kind) {
  const k = String(kind || '');
  if (!router.KINDS.includes(k)) throw bad(`kind: one of ${router.KINDS.join(', ')}`);
  return k;
}
const isText = kind => router.TEXT_KINDS.includes(kind);
// A model a kind may use: any priced text model for a text tier; one of the models offered for a media kind.
function modelFor(kind, model) {
  const id = models.idOf(String(model || ''));
  if (isText(kind)) {
    if (!id || models.get(id)?.unit !== 'tokens') throw bad(`${model}: not a text model in lib/models.js`);
    return id;
  }
  const offered = router.MEDIA_KINDS[kind].offer;
  if (!offered.includes(id)) throw bad(`${model}: ${kind} offers ${offered.map(m => models.get(m)?.short || m).join(', ')}`);
  return id;
}
const label = id => models.get(id)?.label || id;

// What the candidates of a bake-off cost, each priced as the router prices it, and the total: shown before any call,
// with one yes for all of them. size: { inputTokens, outputTokens } for text; { count, seconds, input } for media.
export function estimate({ kind, candidates = [], ...size }) {
  const k = kindOf(kind);
  const list = [...new Set(candidates.map(m => modelFor(k, m)))];
  if (list.length < MIN || list.length > MAX) throw bad(`A bake-off compares ${MIN} or ${MAX} models.`);
  const lines = list.map(m => { const p = router.priceOf(m, k, size); return { model: m, label: label(m), usd: p.usd, confirmed: p.confirmed }; });
  const priced = lines.every(l => l.usd !== null);
  return { kind: k, candidates: lines, usd: priced ? Math.round(lines.reduce((a, l) => a + l.usd, 0) * 1e6) / 1e6 : null,
    confirmed: lines.every(l => l.confirmed), text: priced ? null : 'Give the expected tokens (or seconds) to price it.' };
}

const shape = r => r && { id: r.id, kind: r.kind, input: r.input, candidates: json(r.candidates, []), judged_by: json(r.judged_by, null),
  winner: r.winner, words: r.words, decided_by: r.decided_by, created_at: r.created_at, decided_at: r.decided_at };

// A bake-off that was run: the kind, the input and each candidate's output and cost. judged_by is optional: a judge
// model's scores help the person, they never pick.
export function record({ kind, input, candidates = [], judged_by = null, userId = null }) {
  const k = kindOf(kind);
  const text = String(input ?? '').trim();
  if (!text) throw bad('input: what every candidate was given (or a link to it).');
  if (!Array.isArray(candidates)) throw bad('candidates: [{ model, output, usd }]');
  const list = candidates.map(c => ({ model: modelFor(k, c?.model), output: String(c?.output ?? '').slice(0, 20000), usd: Number.isFinite(Number(c?.usd)) ? Number(c.usd) : null }));
  if (new Set(list.map(c => c.model)).size !== list.length) throw bad('Each model once.');
  if (list.length < MIN || list.length > MAX) throw bad(`A bake-off compares ${MIN} or ${MAX} models.`);
  const judge = judged_by && typeof judged_by === 'object' ? { by: judged_by.by === 'judge' ? 'judge' : 'person', ...(judged_by.model ? { model: String(judged_by.model) } : {}),
    ...(judged_by.scores && typeof judged_by.scores === 'object' ? { scores: judged_by.scores } : {}) } : null;
  const id = Number(run(`INSERT INTO model_bakeoffs (brand_id, kind, input, candidates, judged_by, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    B(), k, text.slice(0, 20000), JSON.stringify(list), judge ? JSON.stringify(judge) : null, userId).lastInsertRowid);
  return get(id);
}

export const get = id => shape(one('SELECT * FROM model_bakeoffs WHERE id = ? AND brand_id = ?', Number(id), B()));
export const list = ({ kind = null, limit = 50 } = {}) => all(`SELECT * FROM model_bakeoffs WHERE brand_id = ?${kind ? ' AND kind = ?' : ''} ORDER BY id DESC LIMIT ?`,
  ...[B(), ...(kind ? [kindOf(kind)] : []), Math.max(1, Math.min(200, Number(limit) || 50))]).map(shape);

// The person's pick, only in their own words. It goes into the decision log; from then on this kind takes the winner here.
export function decide(id, { winner, words, userId = null, said_in = null }) {
  const b = get(id);
  if (!b) throw Object.assign(new Error('No such bake-off at this brand.'), { status: 404 });
  if (b.winner) throw bad(`Already decided: ${label(b.winner)}.`);
  const said = String(words ?? '').trim();
  if (!said) throw bad('words: the person\'s own words for the pick.');
  const w = models.idOf(String(winner || ''));
  if (!b.candidates.some(c => c.model === w)) throw bad(`winner: one of ${b.candidates.map(c => models.get(c.model)?.short || c.model).join(', ')}`);
  run(`UPDATE model_bakeoffs SET winner = ?, words = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, w, said.slice(0, 500), userId, b.id, B());
  const others = b.candidates.filter(c => c.model !== w).map(c => label(c.model)).join(' and ');
  decisions.record({ about: 'model', kind: 'bakeoff', subject: { type: 'bakeoff', id: b.id }, verdict: 'yes', userId, said_in, words: said,
    what: `${b.kind}: ${label(w)} over ${others}, from bake-off ${b.id}`, origin: `bakeoff:${b.id}` });
  return get(b.id);
}

// ---------------------------------------------------------------- the owner's choice of a text tier's model
export const tiers = (brandId = B()) => json(one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', brandId, TIERS_KEY)?.value, {}) || {};
// model null or '' goes back to Vetto's default for the tier.
export function setTier(kind, model, { userId = null, words = null, said_in = null } = {}) {
  const k = kindOf(kind);
  if (!isText(k)) throw bad('Only a text tier is chosen here; a media model is picked at its cost stop.');
  const now = tiers();
  const id = model ? modelFor(k, model) : null;
  if (id) now[k] = id; else delete now[k];
  run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value`, B(), TIERS_KEY, JSON.stringify(now));
  decisions.record({ about: 'model', kind: 'tier', subject: { type: 'tier', id: k }, verdict: 'yes', userId, said_in, words: String(words ?? '').trim() || null,
    what: id ? `${k}: ${label(id)} for this brand, instead of Vetto's ${label(router.TIER_MODELS[k])}` : `${k}: back to Vetto's ${label(router.TIER_MODELS[k])}`,
    origin: `tier:${k}:${Date.now()}` });
  return now;
}

// What the router asks inside a brand's work: the owner's tier choice, else the latest bake-off winner for the kind.
export function choiceFor(kind) {
  const brand = currentBrand();
  if (!brand) return null;
  const own = isText(kind) ? tiers(brand.id)[kind] : null;
  if (own) return { model: own, source: 'brand', why: 'chosen by the brand\'s owner in Stage → Spend' };
  const won = one(`SELECT id, winner FROM model_bakeoffs WHERE brand_id = ? AND kind = ? AND winner IS NOT NULL ORDER BY decided_at DESC, id DESC LIMIT 1`, brand.id, kind);
  return won ? { model: won.winner, source: 'bakeoff', why: `the winner of bake-off ${won.id} at this brand`, ref: `bakeoff:${won.id}` } : null;
}
router.setBrandChoice(choiceFor);
