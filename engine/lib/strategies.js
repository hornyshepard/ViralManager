// Strategy ideas (Core → Test file → Goals, 10 Dec 2026; PR 5 of research/strategy-next/PLAN.md, decision 3a: a part of
// the Goals stage, not a ninth stage). Once the goals are set, Vetto proposes 3 to 5 ways to reach them, across kinds
// (content, ads, activation, PR, partnership, creators), with the PESO mix (paid, owned, earned, shared) they make
// together. The method is research/strategy-next/activation-pr-ideas.md §2-4:
//   - the criteria are fixed and shown before any score (ADC IDE-023): strategy fit, distinct, brand link, cost, risk;
//   - every idea names the goal it serves and the notes it rests on; a PR idea carries the headline it hopes for and
//     1 to 4 key messages; nothing is sent or paid from here;
//   - the team picks or vetoes each idea, a veto with a reason; both go to the one decision log and the taste log, and
//     the vetoes are read back at the next proposal;
//   - a picked PR idea opens an outreach list (lib/outreach.js) with its key messages; a picked activation opens a batch
//     on the board (lib/board.js); the team's own idea is saved beside Vetto's, as the team's.
// Tables:
//   strategy_proposals  one per Vetto proposal: the PESO mix, the criteria as fixed then, the summary, why there are no
//                       ideas (when the goals cannot use any), the model and what it cost
//   strategy_ideas      one per idea, Vetto's (origin vetto, with its proposal) or the team's (origin team)
// A proposal is one Claude call (lib/prompts/strategy.js), counted under the brand's cap, on a person's yes.
import { db, one, all, run } from './db.js';
import { B } from './brand-context.js';
import * as taste from './taste.js';
import * as goals from './goals.js';
import * as stages from './stages.js';
import * as knowledge from './knowledge.js';
import * as outreach from './outreach.js';
import * as board from './board.js';
import * as writer from './prompts/strategy.js';
import * as spend from './spend.js';

db.exec(`CREATE TABLE IF NOT EXISTS strategy_proposals (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), summary TEXT, peso TEXT NOT NULL DEFAULT '{}',
  criteria TEXT NOT NULL DEFAULT '[]', criteria_fixed_at TEXT, no_ideas_why TEXT, asked TEXT, model TEXT, cost_usd REAL,
  made_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec(`CREATE TABLE IF NOT EXISTS strategy_ideas (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), proposal_id INTEGER, goal_id INTEGER,
  kind TEXT NOT NULL, title TEXT NOT NULL, headline TEXT, key_messages TEXT NOT NULL DEFAULT '[]', format TEXT, serves TEXT,
  why TEXT, notes TEXT NOT NULL DEFAULT '[]', score TEXT NOT NULL DEFAULT '{}', measure TEXT, origin TEXT NOT NULL DEFAULT 'vetto',
  decision TEXT NOT NULL DEFAULT 'open', reason TEXT, decided_by INTEGER, decided_at TEXT, outreach_list_id INTEGER, batch_id INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE INDEX IF NOT EXISTS strategy_ideas_proposal ON strategy_ideas (proposal_id)');

export const KINDS = { content: 'Content', ads: 'Ads', activation: 'Activation', pr: 'PR', partnership: 'Partnership', creators: 'Creators' };
// The PESO mix: where each idea's reach comes from.
export const PESO = { paid: 'Paid', owned: 'Owned', earned: 'Earned', shared: 'Shared' };
// The criteria, fixed before anything is scored (ADC IDE-023): each 1 to 5, and for cost and risk 5 is the cheapest and the
// safest, so a higher score is always better.
export const CRITERIA = [
  { key: 'strategy', label: 'Strategy fit', means: 'moves the goal it serves' },
  { key: 'distinct', label: 'Distinct', means: 'not what the category already does' },
  { key: 'brand_link', label: 'Brand link', means: 'only this brand could do it' },
  { key: 'cost', label: 'Cost', means: '5 is the cheapest to run' },
  { key: 'risk', label: 'Risk', means: '5 is the safest' },
];
export const DECISIONS = { open: 'Open', picked: 'Picked', vetoed: 'Vetoed' };
export const MIN_IDEAS = 3, MAX_IDEAS = 5;
export const TASTE_KIND = 'strategy_idea';
export const PROPOSE_USD = 0.15;   // one Claude call, like a stage recommendation (routes/api.js RECOMMEND_USD)

const fail = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const parse = (v, d) => { try { return JSON.parse(v); } catch { return d; } };

const ideaOut = i => (i ? {
  id: i.id, proposal_id: i.proposal_id, goal_id: i.goal_id, kind: i.kind, kind_label: KINDS[i.kind] || i.kind, title: i.title,
  headline: i.headline || null, key_messages: parse(i.key_messages, []), format: i.format || null, serves: i.serves || null, why: i.why || null,
  notes: parse(i.notes, []), score: parse(i.score, {}), measure: i.measure || null, origin: i.origin, decision: i.decision,
  reason: i.reason || null, decided_by: i.decided_by, decided_at: i.decided_at, outreach_list_id: i.outreach_list_id, batch_id: i.batch_id,
  created_at: i.created_at,
} : null);
const proposalOut = p => p && ({
  id: p.id, summary: p.summary || '', peso: parse(p.peso, {}), criteria: parse(p.criteria, []), criteria_fixed_at: p.criteria_fixed_at,
  no_ideas_why: p.no_ideas_why || null, asked: p.asked || null, model: p.model || null, cost_usd: p.cost_usd, created_at: p.created_at,
  ideas: all('SELECT * FROM strategy_ideas WHERE brand_id = ? AND proposal_id = ? ORDER BY id', B(), p.id).map(ideaOut),
});

export const idea = (id, brandId = B()) => ideaOut(one('SELECT * FROM strategy_ideas WHERE id = ? AND brand_id = ?', Number(id) || 0, brandId));
export const latestProposal = () => proposalOut(one('SELECT * FROM strategy_proposals WHERE brand_id = ? ORDER BY id DESC LIMIT 1', B()));

// Everything on the page: the latest proposal with its ideas, the team's own ideas, and every idea decided before.
export function overview() {
  const latest = latestProposal();
  const team = all("SELECT * FROM strategy_ideas WHERE brand_id = ? AND origin = 'team' ORDER BY id DESC", B()).map(ideaOut);
  const earlier = all(`SELECT * FROM strategy_ideas WHERE brand_id = ? AND origin = 'vetto' AND decision != 'open' AND (proposal_id IS NULL OR proposal_id != ?)
    ORDER BY decided_at DESC, id DESC LIMIT 30`, B(), latest?.id ?? 0).map(ideaOut);
  const n = one(`SELECT COUNT(*) AS ideas, SUM(decision = 'picked') AS picked, SUM(decision = 'vetoed') AS vetoed FROM strategy_ideas WHERE brand_id = ?`, B());
  return { criteria: CRITERIA, kinds: KINDS, latest, team, earlier,
    counts: { ideas: n.ideas || 0, picked: n.picked || 0, vetoed: n.vetoed || 0 }, can_propose: canPropose(), estimate_usd: PROPOSE_USD };
}

// ---------------------------------------------------------------- what Vetto reads before it proposes
// The goals (approved), the Goals stage as approved (or its latest), the ADC notes for activation and for the goals
// stage, what the team said no to, and the strategy ideas vetoed before with their reasons.
export function method() {
  const notes = [], seen = new Set();
  for (const step of ['event_activation', 'business_problem', 'measurement']) {
    try { for (const n of knowledge.forStep(step, { limit: 5 })) if (!seen.has(n.id)) { seen.add(n.id); notes.push({ id: n.id, title: n.title, idea: n.idea || '' }); } } catch { /* the base is optional */ }
  }
  const stage = stages.approved('goals') || stages.latest('goals');
  return {
    goals: goals.list().filter(g => g.status === 'approved').map(g => ({ id: g.id, name: g.name, main: Boolean(g.main), counts: g.label || g.metric || null, baseline: g.baseline ?? null, target: g.target ?? null, by: g.until_day || null })),
    goals_stage: stage ? { version: stage.version, status: stage.status, summary: stage.summary, body: stage.body } : null,
    criteria: CRITERIA, kinds: Object.keys(KINDS),
    rules: [
      `${MIN_IDEAS} to ${MAX_IDEAS} ideas across at least two kinds, only for a goal that can use them; when no goal can, no ideas and say why.`,
      'Each idea names the goal it serves (serves) and the ADC notes it rests on (notes, by id).',
      'Score each idea on the fixed criteria only, 1 to 5; for cost and risk 5 is the cheapest and the safest.',
      'A PR idea carries the headline it hopes to earn and 1 to 4 key messages, each a claim a journalist could repeat.',
      'Nothing is sent, booked or paid: the team does each step. The client\'s own products are out of scope.',
      'Do not propose again what the team vetoed; answer its reasons.',
    ],
    said_no_before: taste.lines({ limit: 8, verdict: 'no' }),
    vetoed_before: all(`SELECT kind, title, reason FROM strategy_ideas WHERE brand_id = ? AND decision = 'vetoed' ORDER BY decided_at DESC LIMIT 12`, B()),
    notes,
  };
}

export const canPropose = () => writer.canWrite();

// The ideas Claude wrote, held to the rules: kinds known, a PR idea with its headline and messages, at most five. What
// fell out is listed with why, so the page can say it.
export function keep(list) {
  const kept = [], dropped = [];
  for (const x of (Array.isArray(list) ? list : []).slice(0, MAX_IDEAS + 3)) {
    const kind = String(x?.kind || '').toLowerCase();
    const title = text(x?.title, 120);
    if (!title) { dropped.push({ title: '(no title)', why: 'no title' }); continue; }
    if (!KINDS[kind]) { dropped.push({ title, why: `kind "${kind}" is not one of ${Object.keys(KINDS).join(', ')}` }); continue; }
    let msgs = [];
    if (kind === 'pr') {
      try { msgs = outreach.cleanMessages(x.key_messages); } catch (e) { dropped.push({ title, why: e.message }); continue; }
      if (!text(x.headline, 160)) { dropped.push({ title, why: 'a PR idea needs the headline it hopes to earn' }); continue; }
    }
    if (kept.length >= MAX_IDEAS) { dropped.push({ title, why: `more than ${MAX_IDEAS}` }); continue; }
    const score = Object.fromEntries(CRITERIA.map(c => [c.key, Math.min(5, Math.max(1, Math.round(Number(x?.score?.[c.key])) || 0)) || null]));
    kept.push({ kind, title, headline: kind === 'pr' ? text(x.headline, 160) : null, key_messages: msgs, format: text(x.format, 120) || null,
      serves: text(x.serves, 120) || null, why: text(x.why, 600) || null, notes: (Array.isArray(x.notes) ? x.notes : []).map(n => text(n, 20)).filter(Boolean).slice(0, 8),
      score, measure: text(x.measure, 200) || null });
  }
  return { kept, dropped };
}

const goalIdOf = serves => {
  const s = String(serves || '').trim().toLowerCase();
  if (!s) return goals.main()?.id ?? null;
  const gs = goals.list().filter(g => g.status === 'approved');
  return (gs.find(g => String(g.id) === s || String(g.name).toLowerCase() === s) || (s === 'primary' || s === 'main' ? goals.main() : null) || gs.find(g => s.includes(String(g.name).toLowerCase())))?.id ?? null;
};

// Vetto's proposal: one Claude call, saved with its ideas, each open for the team's pick or veto.
export async function propose({ ask = '', material = '' } = {}, userId = null) {
  if (!writer.canWrite()) fail('Vetto has no Claude key here, so it cannot propose ideas.', 503);
  const m = method();
  if (!m.goals.length && !m.goals_stage) fail('Set the goals first: the ideas serve a goal (Test file → Goals).', 409);
  // the brand's cap, before the call: the same check vetto_spend_check gives (lib/stages.js canSpend), page and API alike
  spend.guard('media', PROPOSE_USD, B());   // as a planned cost: stops when the call would pass the cap, like canSpend
  const brand = one('SELECT name FROM brands WHERE id = ?', B()) || { name: 'the brand' };
  const fixedAt = new Date().toISOString();
  const out = await writer.write({ brand, method: m, material: typeof material === 'string' ? material : JSON.stringify(material ?? ''), ask: String(ask || '') });
  const { kept, dropped } = keep(out.ideas);
  const noIdeas = kept.length ? null : text(out.no_ideas_why, 600) || (dropped.length ? 'Every idea broke a rule; see what was dropped.' : 'Vetto found no idea a goal could use.');
  const pid = Number(run(`INSERT INTO strategy_proposals (brand_id, summary, peso, criteria, criteria_fixed_at, no_ideas_why, asked, model, cost_usd, made_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), text(out.summary, 1200), JSON.stringify(cleanPeso(out.peso)), JSON.stringify(CRITERIA), fixedAt, noIdeas,
  text(ask, 500) || null, out.model || null, out.cost_usd ?? null, userId).lastInsertRowid);
  // serves is kept in words: the goal's name when Claude named a goal of the brand (by id or name), else what it wrote
  for (const i of kept) { const g = goalIdOf(i.serves); insert({ ...i, goal_id: g, serves: g ? goals.get(g)?.name || i.serves : i.serves }, { proposalId: pid, origin: 'vetto', userId }); }
  return { proposal: proposalOut(one('SELECT * FROM strategy_proposals WHERE id = ? AND brand_id = ?', pid, B())), dropped,
    ...(kept.length && kept.length < MIN_IDEAS ? { short: `Only ${kept.length} idea${kept.length === 1 ? '' : 's'} kept of the ${MIN_IDEAS} to ${MAX_IDEAS} asked.` } : {}),
    ...(kept.length && new Set(kept.map(i => i.kind)).size < 2 ? { one_kind: 'All the ideas are of one kind; the method asks for at least two.' } : {}) };
}

function cleanPeso(p) {
  const x = p && typeof p === 'object' ? p : {};
  return { ...Object.fromEntries(Object.keys(PESO).map(k => [k, text(x[k], 300) || null])), why: text(x.why, 600) || null };
}

function insert(i, { proposalId = null, origin = 'vetto', userId = null }) {
  return Number(run(`INSERT INTO strategy_ideas (brand_id, proposal_id, goal_id, kind, title, headline, key_messages, format, serves, why, notes, score, measure, origin, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), proposalId, i.goal_id ?? null, i.kind, i.title, i.headline || null, JSON.stringify(i.key_messages || []),
  i.format || null, i.serves || null, i.why || null, JSON.stringify(i.notes || []), JSON.stringify(i.score || {}), i.measure || null, origin, userId).lastInsertRowid);
}

// The team's own idea: { kind, title, why?, serves? (a goal's id or name), headline? and key_messages (a PR idea), format?,
// measure? }. It stays open like Vetto's, and is picked or vetoed the same way.
export function addOwn(b = {}, userId = null) {
  const kind = String(b.kind || '').toLowerCase();
  if (!KINDS[kind]) fail(`kind: one of ${Object.keys(KINDS).join(', ')}.`);
  const title = text(b.title, 120);
  if (!title) fail('title: the idea in one line.');
  let msgs = [], headline = null;
  if (kind === 'pr') {
    headline = text(b.headline, 160);
    if (!headline) fail('headline: a PR idea says the headline it hopes to earn.');
    msgs = outreach.cleanMessages(b.key_messages);
  }
  let goalId = null;
  if (b.serves !== undefined && b.serves !== null && String(b.serves).trim() !== '') {
    goalId = goalIdOf(b.serves);
    if (!goalId) fail('serves: a goal of this brand, by its id or name.', 404);
  } else goalId = goals.main()?.id ?? null;
  const g = goalId ? goals.get(goalId) : null;
  const id = insert({ kind, title, headline, key_messages: msgs, format: text(b.format, 120) || null, serves: g?.name || null, why: text(b.why, 600) || null,
    notes: [], score: {}, measure: text(b.measure, 200) || null, goal_id: goalId }, { origin: 'team', userId });
  return idea(id);
}

// The team's word on an idea: { verdict: picked | vetoed, reason (a veto's is required), account (for an activation, the
// board account its batch goes on), words, said_in, request }. Goes to the taste log and the one decision log. A picked PR
// idea opens an outreach list with its key messages; a picked activation opens a batch on the board.
export function decide(id, { verdict, reason = '', account = null, words = null, said_in = null, request = null } = {}, userId = null) {
  const i = idea(id);
  if (!i) fail('That idea is not in Vetto.', 404);
  if (!['picked', 'vetoed'].includes(verdict)) fail('verdict: picked or vetoed.');
  if (i.decision !== 'open') fail(`This idea was already ${DECISIONS[i.decision].toLowerCase()}.`, 409);
  const why = text(reason, taste.REASON_MAX);
  if (verdict === 'vetoed' && !why) fail('reason: a veto says why, so the next proposal answers it.');
  const made = {};
  if (verdict === 'picked' && i.kind === 'pr') {
    const l = outreach.create({ name: i.title, messages: i.key_messages, goal: i.goal_id ?? undefined }, userId);
    made.outreach_list_id = l.id;
  }
  if (verdict === 'picked' && i.kind === 'activation') {
    const accounts = board.accounts().filter(a => !a.archived_at);
    const acc = account ? accounts.find(a => String(a.id) === String(account)) : accounts.length === 1 ? accounts[0] : null;
    if (account && !acc) fail('account: not an account of this brand.', 404);
    if (!acc && accounts.length > 1) fail(`account: the account the activation's batch goes on (${accounts.map(a => `${a.id} ${a.name}`).join(', ')}).`);
    if (acc) made.batch_id = board.createBatch(acc.id, { level: 'TOFU', subject: i.title, goal: i.goal_id ?? null }, userId).id;
    else made.batch_note = 'No account on the board yet: add one in Posting → Accounts, then make the batch by hand.';
  }
  run(`UPDATE strategy_ideas SET decision = ?, reason = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP, outreach_list_id = COALESCE(?, outreach_list_id),
    batch_id = COALESCE(?, batch_id) WHERE id = ? AND brand_id = ?`, verdict, why || null, userId, made.outreach_list_id ?? null, made.batch_id ?? null, i.id, B());
  taste.record({ kind: TASTE_KIND, refId: i.id, verdict: verdict === 'picked' ? 'yes' : 'no', reason: why, userId,
    what: `${KINDS[i.kind]} idea: ${i.title}`, words, said_in, request });
  return { idea: idea(i.id), ...made };
}
