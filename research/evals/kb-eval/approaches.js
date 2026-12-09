// The ways of choosing ADC notes the eval compares. Each one gets a query from queries.json and returns note ids, best
// first, plus what it cost and how long it took at query time (preparation, done once, is counted apart).
//   bm25        today's code: BM25 over 6-letter word prefixes of the Romanian note, English task as it is
//   bm25-ro     the task translated into Romanian first (Claude Haiku 5.5), then the same BM25
//   bm25-bi     a bilingual index: each note also carries an English summary and keywords (Haiku, made once)
//   vec         bge-m3 vectors (Cloudflare), cosine between the task and each note
//   hybrid      vec and bm25-bi fused by reciprocal rank (RRF, k = 60)
//   claude-*    Claude reads the catalogue of all notes (title + one-line idea, cached) and picks
//   sonnet-pool lib/kb-pick.js for content (Sonnet 5.5, ENGINE_KB_PICK=all): the catalogue of the task's own skills only
//   curated     campaign steps only: the notes MAP-001 and the skills' agent routes name for the step (kb.forStep)
//   curated-vec campaign steps only: the same curated notes, ordered by vec for this query
//   bm25-en     real tasks only (1 Nov 2026): today's BM25 over the English edition of the base
//               (hornyshepard/adc-knowledge-base-en, the same ids and fields; its clone in KB_EVAL_EN_DIR)
//   bm25-en-bi  the same, each note also carrying the English summary and keywords of bm25-bi
// Real tasks use the caller's slots (the same mix of skills as today, lib/knowledge.js PURPOSES); campaign steps take the
// best 10 of the whole base, except bm25, which shows what today's code would return ('concepts' slots).
import crypto from 'node:crypto';
import * as kb from '../../../engine/lib/knowledge.js';
import * as vectors from './vectors.js';
import { KB_SLOTS as ADS_SLOTS } from '../../../engine/lib/ads.js';
import { db, all, one, run, tx } from '../../../engine/lib/db.js';
import * as claude from './claude.js';
import * as kbPick from '../../../engine/lib/kb-pick.js';

export const STEP_K = 10;
export const HAIKU = 'claude-haiku-5-5', SONNET = 'claude-sonnet-5-5';
export const slotsOf = q => (q.kind === 'step' ? null : q.purpose === 'ads' ? ADS_SLOTS : kb.PURPOSES[q.purpose]);
export const kOf = q => (q.kind === 'step' ? STEP_K : Object.values(slotsOf(q)).reduce((a, b) => a + b, 0));

// Real tasks: the slots' mix. Steps: the best k overall.
const select = (q, ranked) => (q.kind === 'step' ? ranked.slice(0, STEP_K).map(x => x.n) : kb.bySlots(ranked, slotsOf(q)));
const poolOf = q => kb.zettels(slotsOf(q));

// ---------------------------------------------------------------- (b) the task in Romanian
db.exec('CREATE TABLE IF NOT EXISTS kb_eval_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
const cached = (key, fn) => async (...a) => {
  const k = `${key}:${crypto.createHash('sha1').update(JSON.stringify(a)).digest('hex').slice(0, 16)}`;
  const hit = one('SELECT value FROM kb_eval_cache WHERE key = ?', k);
  if (hit) return { ...JSON.parse(hit.value), cachedRun: true };
  const r = await fn(...a);
  run('INSERT OR REPLACE INTO kb_eval_cache (key, value) VALUES (?, ?)', k, JSON.stringify(r));
  return r;
};
const TRANSLATE = 'Translate the task below into Romanian, the way a Romanian advertising strategist would write it, using the marketing terms Romanian textbooks use (insight, big idea, brief, hook, poziționare, target). Keep brand names and quoted on-screen text as they are. Answer with the translation only.';
export const translate = cached('ro', async text => {
  const r = await claude.call({ model: HAIKU, system: TRANSLATE, user: text, maxTokens: 4000, effort: 'low' }, { json: false });
  return { text: r.out, cost: r.cost, ms: r.ms };
});

// ---------------------------------------------------------------- (c) the bilingual index
db.exec('CREATE TABLE IF NOT EXISTS kb_notes_en (id TEXT PRIMARY KEY, hash TEXT NOT NULL, summary TEXT NOT NULL, keywords TEXT NOT NULL)');
const enHash = n => crypto.createHash('sha1').update(`${n.title}\n${n.idea}\n${n.application}`).digest('hex').slice(0, 16);
const EN_PROMPT = `Each note below is from a Romanian advertising knowledge base. For every note write, in English:
- summary: one sentence saying what the note claims and when a creative team would use it;
- keywords: 10 to 15 English keywords and short phrases: its concepts and techniques, the channels and formats it is about, and the kinds of tasks it helps with (for example "TikTok hook", "poster headline", "creative brief"), with common synonyms.
Return JSON: {"notes": [{"id": "...", "summary": "...", "keywords": ["..."]}]} with every id exactly once.`;
const enInput = n => `[${n.id}] (${n.skill}, ${n.kind}) ${n.title}\nIdea: ${n.idea}\nApply: ${n.application.slice(0, 700)}\nTags: ${JSON.parse(n.tags || '[]').join(', ')}`;
export const enMissing = () => kb.zettels().filter(n => one('SELECT hash FROM kb_notes_en WHERE id = ?', n.id)?.hash !== enHash(n));
export async function buildEnglish({ log = console.log } = {}) {
  const todo = enMissing();
  let cost = 0, done = 0;
  const one = async part => {
    let r;
    try { r = await claude.call({ model: HAIKU, system: EN_PROMPT, user: part.map(enInput).join('\n\n'), maxTokens: 16000, effort: 'low' }); } catch (e) {
      // An answer that is not valid JSON: the same notes again, in smaller groups.
      if (part.length > 1 && /valid JSON/.test(e.message)) { for (let i = 0; i < part.length; i += 5) await one(part.slice(i, i + 5)); return; }
      throw e;
    }
    const got = new Map((r.out.notes || []).map(x => [String(x.id), x]));
    tx(() => part.forEach(n => {
      const x = got.get(n.id);
      if (x?.summary) run('INSERT OR REPLACE INTO kb_notes_en (id, hash, summary, keywords) VALUES (?, ?, ?, ?)', n.id, enHash(n), String(x.summary), JSON.stringify(x.keywords || []));
    }));
    cost += r.cost;
    done += part.length;
    log(`English index: ${done}/${todo.length} notes, $${cost.toFixed(3)}`);
  };
  for (let i = 0; i < todo.length; i += 25) await one(todo.slice(i, i + 25));
  return { notes: todo.length, cost };
}
let en = null;
const english = () => (en ||= new Map(all('SELECT * FROM kb_notes_en').map(r => [r.id, r])));
const biText = n => { const e = english().get(n.id); return `${kb.noteText(n)} ${e ? `${e.summary} ${e.summary} ${JSON.parse(e.keywords).join(' ')}` : ''}`; };

// ---------------------------------------------------------------- the English edition (30 Oct 2026)
// The same notes, translated: read from its clone, in the same pool (the caller's skills) as the Romanian notes.
export const EN_DIR = process.env.KB_EVAL_EN_DIR || null;
let enEdition = null;
const enNotes = () => (enEdition ||= new Map(kb.readNotes(EN_DIR).filter(n => n.type === 'zettel').map(n => [n.id, n])));
const enPoolOf = q => poolOf(q).map(n => enNotes().get(n.id)).filter(Boolean);

// ---------------------------------------------------------------- (e) Claude picks from the catalogue
const catalogue = () => kb.zettels().map(n => `${n.id} [${n.skill}] ${n.title} :: ${n.idea}`).join('\n');
const PICK = `You choose reference notes for a creative team. The catalogue lists every note of an advertising knowledge base (in Romanian): id, [skill], the note's claim :: its idea in one sentence.
Given a task, pick the notes whose principle, method or case would most improve what the team makes for this task. Judge by meaning, not by shared words. Prefer notes the team can apply directly over general background. Answer with JSON only: {"ids": ["...", ...]}, best first.`;
const WHAT = {
  script: 'a short vertical video script (hook, beats with story turns, end card, caption)',
  adaptations: 'an adaptation plan or remixes that remake a saved TikTok for FeedMe (keep the mechanism, change the rest)',
  lines: 'campaign lines, end-card lines and caption openers',
  ads: 'paid ad suggestions for TikTok and Meta, built from one content unit',
};
export const whatOf = q => (q.kind === 'step' ? `one step of a campaign: ${kb.STEPS[q.step]?.label || q.step}` : WHAT[q.purpose]);
const pickUser = (q, k) => {
  const slots = slotsOf(q);
  const mix = slots ? `\nOnly notes from these skills, about this mix (skip a skill when nothing in it fits): ${Object.entries(slots).map(([s, n]) => `${s} ${n}`).join(', ')}.` : '';
  return `TASK (FeedMe, a food-delivery app in Amsterdam with swipe-to-choose and group ordering):\n${q.text}\n\nWhat will be made: ${whatOf(q)}.${mix}\nPick ${k + 3} notes.`;
};
const askPick = cached('pick', async (model, user) => {
  const r = await claude.call({ model, system: PICK, cached: `CATALOGUE\n${catalogue()}`, user, maxTokens: 8000, effort: 'low' });
  return { ids: (r.out.ids || []).map(String), cost: r.cost, ms: r.ms, usage: r.usage };
});
const pickWith = model => async q => {
  const k = kOf(q);
  const r = await askPick(model, pickUser(q, k));
  const pool = new Set(poolOf(q).map(n => n.id));
  // The cost from the tokens, so a price fix reaches answers already cached; `cold` is the same call when the cached
  // catalogue has expired (the app's usual case: generations are minutes apart).
  const u = r.usage || {};
  const cold = { ...u, cache_read_input_tokens: 0, cache_creation_input_tokens: (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) };
  return { ...r, cost: claude.costOf(model, u), cold: claude.costOf(model, cold), ids: [...new Set(r.ids)].filter(id => pool.has(id)).slice(0, k), offered: r.ids.length };
};

// lib/kb-pick.js as content would use it (ENGINE_KB_PICK=all): the catalogue holds only the task's own skills, so it is a quarter to half the
// size. Real tasks only; the campaign steps already saw the whole catalogue above. Cost and time from the generation log.
const askPool = cached('pickpool', async (model, qid) => {
  const q = QUERIES_BY_ID.get(qid);
  const notes = await kbPick.pick(poolOf(q), { query: q.text, what: whatOf(q), slots: slotsOf(q), k: kOf(q), model });
  const g = one(`SELECT cost_usd, ms, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens FROM generations /* every brand */ WHERE task = 'kb_pick' ORDER BY id DESC LIMIT 1`);
  const usage = { input_tokens: g.input_tokens, output_tokens: g.output_tokens, cache_read_input_tokens: g.cache_read_tokens, cache_creation_input_tokens: g.cache_write_tokens };
  return { ids: notes.map(n => n.id), usage, ms: g.ms };
});
let QUERIES_BY_ID = new Map();
export const useQueries = qs => { QUERIES_BY_ID = new Map(qs.map(q => [q.id, q])); };
const poolPick = model => async q => {
  if (q.kind === 'step') return null;
  const r = await askPool(model, q.id);
  const u = r.usage || {};
  const cold = { ...u, cache_read_input_tokens: 0, cache_creation_input_tokens: (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) };
  return { ...r, cost: claude.costOf(model, u), cold: claude.costOf(model, cold) };
};

// ---------------------------------------------------------------- the approaches
const timed = async (fn, extra = {}) => { const t0 = performance.now(); const ids = await fn(); return { ids, ms: Math.round(performance.now() - t0), cost: 0, ...extra }; };
const ids = list => list.map(n => n.id);
const rrf = (...lists) => {
  const s = new Map(), byId = new Map();
  for (const l of lists) l.forEach((x, r) => { s.set(x.n.id, (s.get(x.n.id) || 0) + 1 / (60 + r + 1)); byId.set(x.n.id, x.n); });
  return [...s].map(([id, v]) => ({ n: byId.get(id), s: v })).sort((a, b) => b.s - a.s);
};
const qvec = cached('qvec', async text => { const t0 = performance.now(); const [v] = await vectors.embed([text]); return { v: Array.from(v), ms: Math.round(performance.now() - t0) }; });
// The time of a vector approach: the task's embedding call (as first measured; re-runs read it from the cache) plus the
// ranking done here.
const vecRank = async (q, pool) => {
  const e = await qvec(q.text);
  const t0 = performance.now();
  const ranked = await vectors.rank(pool, q.text, { vec: Float32Array.from(e.v) });
  return { ranked, ms: e.ms, t0 };
};
const VEC_COST = q => vectors.tokensOf([q.text]) * vectors.PRICE_PER_M / 1e6;

export const APPROACHES = {
  bm25: async q => timed(() => ids(q.kind === 'step' ? kb.lexical('concepts', q.text).slice(0, STEP_K) : select(q, kb.bm25(poolOf(q), q.text)))),
  'bm25-ro': async q => {
    const t = await translate(q.text);
    const r = await timed(() => ids(q.kind === 'step' ? kb.lexical('concepts', t.text).slice(0, STEP_K) : select(q, kb.bm25(poolOf(q), t.text))));
    return { ...r, ms: r.ms + t.ms, cost: t.cost, translation: t.text };
  },
  'bm25-bi': async q => timed(() => ids(select(q, kb.bm25(poolOf(q), q.text, biText)))),
  'bm25-en': async q => (q.kind === 'step' || !EN_DIR ? null : timed(() => ids(select(q, kb.bm25(enPoolOf(q), q.text))))),
  'bm25-en-bi': async q => (q.kind === 'step' || !EN_DIR ? null : timed(() => ids(select(q, kb.bm25(enPoolOf(q), q.text, biText))))),
  vec: async q => {
    const { ranked, ms, t0 } = await vecRank(q, poolOf(q));
    return { ids: ids(select(q, ranked)), ms: ms + Math.round(performance.now() - t0), cost: VEC_COST(q) };
  },
  hybrid: async q => {
    const pool = poolOf(q);
    const { ranked, ms, t0 } = await vecRank(q, pool);
    return { ids: ids(select(q, rrf(ranked, kb.bm25(pool, q.text, biText)))), ms: ms + Math.round(performance.now() - t0), cost: VEC_COST(q) };
  },
  'claude-haiku': pickWith(HAIKU),
  'claude-sonnet': pickWith(SONNET),
  'sonnet-pool': poolPick(SONNET),
  curated: async q => (q.kind === 'step' ? timed(() => ids(kb.forStep(q.step, { limit: STEP_K }))) : null),
  'curated-vec': async q => {
    if (q.kind !== 'step') return null;
    const { ranked, ms, t0 } = await vecRank(q, kb.forStep(q.step, { limit: 100 }));
    return { ids: ids(ranked.slice(0, STEP_K).map(x => x.n)), ms: ms + Math.round(performance.now() - t0), cost: VEC_COST(q) };
  },
};
export const PAID = { 'sonnet-pool': 'anthropic', 'bm25-ro': 'anthropic', 'claude-haiku': 'anthropic', 'claude-sonnet': 'anthropic', vec: 'cloudflare', hybrid: 'cloudflare', 'curated-vec': 'cloudflare', 'bm25-bi': 'prepared', 'bm25-en-bi': 'prepared' };
export { catalogue, pickUser, PICK, EN_PROMPT, enInput, TRANSLATE };
