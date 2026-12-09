// The campaign room (lib/campaigns.js, 26 Oct 2026): one prompt per step of the fixed structure, after the ADC base's
// MAP-001 (the agency's flow from the business problem to the pitch). A campaign is built only on content the team
// marked "it worked" by hand: every step reads that proof first and extends it, never the reverse.
// Each step gets the brand brain (precedents, not rules), the confirmed offer facts only, the team's recent choices and
// nos, what the posts say by format, the steps before it, and the ADC notes chosen for it (kb.forStep and
// kb.forCampaign). The brand book's colours and type reach only the steps that plan banners and merch (`look`).
// The team decides: a note typed on a step is done as asked, with its risk named in one line, never refused.
// Each prompt's demo answer sits next to it ([demo]), so the room can be tried without a key.
import { modes } from '../config.js';
import { ask } from '../claude/client.js';
import { str, arr, kbBlock, validRefs, teamBlock, clampScore, voucherList, teamOf } from './shared.js';
import { brandCtx } from '../brand-kit-store.js';
import { demoWords } from './demo-words.js';
import { currencyName } from '../market.js';
import { RULEBOOK } from './brand.js';

// The confirmed offer facts (the team, 4-5 Oct 2026): the only deals and features a campaign states as facts. The voucher
// sentence only when the brand has vouchers; then the brand's verified features, in stored order.
export const offerFacts = (ctx = brandCtx()) => {
  const v = ctx.offer.vouchers;
  const amounts = ctx.capabilities.vouchers ? v.amounts || [] : [];
  return [
    ...(amounts.length ? [`The sign-up voucher: ${voucherList(ctx)}${v.terms ? `, ${v.terms}` : '.'}`] : []),
    ...(ctx.offer.verified_features || []).map(f => f.text).filter(Boolean),
  ];
};
// What a proof may show worked (the team ticks them when it marks a post; Claude reads the evidence).
export const PARTS = ['idea', 'tension', 'line', 'format', 'character'];
// The KPIs a campaign is judged on: the brand's goal.
export const kpis = (ctx = brandCtx()) => ctx.goal.kpis || [];
// How each KPI is tracked, one clause per capability the brand has (the measurement step's task).
export const measurementText = (ctx = brandCtx()) => {
  const c = ctx.capabilities;
  const counted = [c.downloads && 'downloads', c.vouchers && 'vouchers used'].filter(Boolean);
  return [
    c.tracked_links && `the drop page counts reservations by its ?${ctx.links?.utm_param || 'utm'}= code`,
    c.app_store && 'an App Store link carries a ct code per account',
    'the posts\' numbers are typed on Numbers at about 24 h',
    counted.length && `the ${ctx.core.name} app's ${counted.join(' and ')} are typed each evening`,
  ].filter(Boolean).join('; ');
};
// Where the many ideas come from (step 6, diverge): two ideas from each lens.
export const LENSES = ['insight', 'cultural moment', 'product truth', 'common enemy', 'community', 'stunt'];
export const IDEAS = 12;
export const ROUTES = 3;
export const MERCH = ['T-shirt', 'Hoodie', 'Cap', 'Tote bag', 'Poster'];

const line = (v, n = 300) => str(v, 4000).replace(/\s+/g, ' ').trim().slice(0, n);
const textOf = x => (x && typeof x === 'object' ? Object.values(x).filter(y => typeof y === 'string' || typeof y === 'number').join(': ') : x);
const lines = (v, n = 6, len = 200) => arr(v, n).map(x => line(textOf(x), len)).filter(Boolean);
const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '').trim()) ? String(v).trim() : '');
export const euros = v => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const t = String(v).replace(/[^\d.,]/g, '').replace(',', '.');
  const n = t ? Number(t) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
const pick = (v, list) => list.find(x => x === String(v ?? '').trim().toLowerCase()) || null;
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const demoText = (room, s) => `[demo] ${s}`.replace('{proof}', room.proofLine || 'the post that worked');

// ---------------------------------------------------------------- what every step reads
// room: { brand, kit, learnings, teamChoices, today, goal, proof, proofLine, steps, feelings, finalTest, people, skipped }
function roomText(room, { look = false, ctx = brandCtx() } = {}) {
  return `${RULEBOOK(ctx)}
${room.brand || '-'}

CONFIRMED OFFER FACTS (the only deals and features a campaign states as facts; nothing else is claimed: no delivery time, no price, no other deal):
${offerFacts(ctx).map(f => `- ${f}`).join('\n')}
${look && room.kit ? `\n${ctx.core.name.toUpperCase()} BRAND BOOK (knowledge for the banners and the merch only; colours and type are never rules):\n${room.kit}\n` : ''}
WHAT OUR POSTS SAY SO FAR, BY FORMAT (organic signal, not proof):
${room.learnings || 'No numbers by format yet.'}
${teamBlock(room.teamChoices)}
TODAY: ${room.today || '-'}. ${room.goal || ''}
The team: ${(room.people || []).join(' and ') || (ctx.people?.approvers || []).join(' and ') || 'the team'}. They decide every step and can veto any of it.

THE CAMPAIGN SO FAR
A campaign is built only on content that already performed: it extends what worked, never the reverse.
PROOF, the posted piece(s) the team marked "it worked" by hand:
${room.proof || '-'}
${room.steps ? `\n${room.steps}\n` : ''}`;
}

const noteText = note => (String(note || '').trim() ? `\nTHE TEAM'S NOTE FOR THIS STEP: "${line(note, 600)}"
Do what it asks, even when it goes against the defaults above; if it carries a risk, name it in one line in "risk". Never refuse it and never swap in another direction.\n` : '');
const tail = spec => `Return a JSON object with keys: ${spec}, kb_refs (array of the knowledge-base ids you actually used), risk (one line: the main risk of this step as written, or empty).`;

// ---------------------------------------------------------------- the steps
// For each step: what it asks, the keys it answers with, how the answer is cleaned, and its demo answer.
// `look`: the step gets the brand book (banners and merch). The idea step (6) has its own two prompts below.
export const STEP_SPECS = (ctx = brandCtx()) => ({
  proof: {
    task: `Read the proof. Say exactly what worked in the piece(s): the idea, the tension, the line, the format or the character, and only what the evidence supports. Read the numbers against each other (shares, saves and comments per view), never against a benchmark you do not have. Name what the campaign must keep from it.`,
    spec: `summary (two sentences: what the piece is and why it counts as proof), numbers (one line reading the numbers against each other), worked (array of 1-5 objects {part: one of ${PARTS.join(', ')}; what: the exact thing, quoted where you can; evidence: the number or comment that shows it}), keep (array of 1-3 things every part of the campaign keeps from the winner), unknown (one line: what the proof cannot tell yet)`,
    clean: r => ({
      summary: line(r.summary, 500), numbers: line(r.numbers, 300),
      worked: arr(r.worked, 5).map(w => (w && typeof w === 'object'
        ? `${cap(pick(w.part, PARTS) || 'other')}: ${line(w.what, 200)}${line(w.evidence, 160) ? ` (${line(w.evidence, 160)})` : ''}` : line(w, 300))).filter(x => x && !/^\w+: $/.test(x)),
      keep: lines(r.keep, 3), unknown: line(r.unknown),
    }),
    demo: room => ({ summary: demoText(room, 'A post the team marked as working: {proof}.'), numbers: '[demo] Shares are high for its views: people sent it on.',
      worked: [{ part: 'line', what: '[demo] the hook', evidence: '[demo] the shares' }, { part: 'format', what: '[demo] the format', evidence: '[demo] the saves' }],
      keep: ['[demo] the hook\'s tension', '[demo] the format'], unknown: '[demo] Whether it would work on a second account.' }),
  },
  objective: {
    task: `Turn the proof into the campaign's objective. Name ${ctx.core.name}'s business problem in one sentence (the brand's, not the post's). Pick one KPI. Propose a target, a budget in ${currencyName(ctx.market)} that fits ${teamOf(ctx)} (the paid parts are the only spend) and the dates: the start, the end and the debrief.`,
    spec: `problem (one sentence), kpi (one of: ${kpis(ctx).join(', ')}), target (a number with its unit, e.g. "300 downloads"), budget_eur (a number: the paid spend in ${currencyName(ctx.market)}), start, end, debrief (dates as YYYY-MM-DD, from today on; the debrief a few days after the end), why (one line: why this KPI and this target)`,
    clean: r => ({ problem: line(r.problem, 400), kpi: pick(r.kpi, kpis(ctx)) || kpis(ctx)[0], target: line(r.target, 80), budget_eur: euros(r.budget_eur),
      start: day(r.start), end: day(r.end), debrief: day(r.debrief), why: line(r.why) }),
    demo: room => ({ problem: `[demo] Too few people try ${demoWords(ctx).name} after a post they liked.`, kpi: 'downloads', target: '[demo] 300 downloads', budget_eur: 150,
      start: room.today || '', end: room.today || '', debrief: room.today || '', why: '[demo] Downloads are the month\'s proof.' }),
  },
  insight: {
    task: `Find the human truth behind the winner: why people shared, saved or commented, in their own words. An insight is a lived truth with the tension inside it, not a fact about the product and not a demographic. The Radar's feelings below are what the team keeps saving; use one only where it fits the proof.`,
    spec: `truth (one sentence, in the audience's own voice), tension (what pulls against what), evidence (where the proof or the comments show it), avoid (the obvious cliché this is not)`,
    clean: r => ({ truth: line(r.truth, 300), tension: line(r.tension), evidence: line(r.evidence, 400), avoid: line(r.avoid) }),
    demo: () => ({ truth: '[demo] "We all want to do it together, nobody wants to choose."', tension: '[demo] Wanting company against hating the decision.',
      evidence: '[demo] The comments tag friends.', avoid: '[demo] "Need it? Buy now."' }),
  },
  strategy: {
    task: `The strategy: who it is for, one single benefit and the effect we want. One benefit only: if you see two, keep the one the proof supports. The reason to believe comes only from the confirmed offer facts or from what the app visibly does.`,
    spec: `audience (specific people in a specific moment), benefit (one), effect (what they think, feel and do after it), reason (the reason to believe), tone (a few words, from the brand brain)`,
    clean: r => ({ audience: line(r.audience, 300), benefit: line(r.benefit, 200), effect: line(r.effect), reason: line(r.reason), tone: line(r.tone, 160) }),
    demo: () => { const w = demoWords(ctx); return ({ audience: '[demo] Friends in a shared flat, at 8 pm, with nothing decided.', benefit: '[demo] Decided in one step.',
      effect: `[demo] They send it to the group chat, then try ${w.name} together.`, reason: `[demo] What ${w.name} visibly does.`, tone: '[demo] dry, lowercase' }); },
  },
  brief: {
    task: `Write the one-page creative brief from the steps above, in short sentences, with one single message. This page is what the team approves at Gate 1 and what every channel follows.`,
    spec: `title, problem, audience, insight, message (the single-minded proposition, one sentence), reason (the reason to believe), tone, mandatories (array: what every piece must carry; nothing that is not a confirmed fact), kpi (the KPI and its target), budget (in words, with ${currencyName(ctx.market)}), timing (the dates in words)`,
    clean: r => ({ title: line(r.title, 120), problem: line(r.problem, 400), audience: line(r.audience), insight: line(r.insight), message: line(r.message, 240),
      reason: line(r.reason), tone: line(r.tone, 160), mandatories: lines(r.mandatories, 5), kpi: line(r.kpi, 160), budget: line(r.budget, 160), timing: line(r.timing, 160) }),
    demo: room => { const w = demoWords(ctx); return ({ title: demoText(room, `${w.name}, decided`), problem: `[demo] Too few people try ${w.name} after a post they liked.`, audience: '[demo] Friends in a shared flat at 8 pm.',
      insight: '[demo] We all want to decide together; nobody wants to choose.', message: `[demo] ${w.name} makes it one step.`, reason: `[demo] What ${w.name} visibly does.`,
      tone: '[demo] dry, lowercase', mandatories: [`[demo] The ${w.cash(10)} sign-up voucher, said as "your ${w.cash(10)} voucher is there when you create an account"`],
      kpi: '[demo] 300 downloads', budget: `[demo] ${w.cash(150)} on ads`, timing: '[demo] One week, then the debrief.' }); },
  },
  channels: {
    look: true,
    task: `Plan the chosen route across the slots Vetto can produce (listed above). For each slot: its role in the funnel, the message, the format, its KPI, a cost estimate in ${currencyName(ctx.market)} and its owner (one person of the team). A slot that would not serve this route is planned anyway but says so in its role, "skip: …" with the reason; a slot the team skipped is left out. Colours and type from the brand book only for the banners and the merch, as knowledge.`,
    spec: null,   // built from the slots (slotsSpec)
    clean: (r, { slots = [], people = [] } = {}) => {
      const got = r?.slots && typeof r.slots === 'object' ? r.slots : {};
      return { slots: Object.fromEntries(slots.map(s => {
        const x = got[s.key] && typeof got[s.key] === 'object' ? got[s.key] : {};
        const owner = people.find(p => p.toLowerCase() === String(x.owner ?? '').trim().toLowerCase()) || '';
        return [s.key, { role: line(x.role, 200), message: line(x.message, 240), format: line(x.format, 200), kpi: line(x.kpi, 160), cost_eur: euros(x.cost_eur), owner,
          ...(s.key === 'merch' ? { product: MERCH.find(m => m.toLowerCase() === String(x.product ?? '').trim().toLowerCase()) || MERCH[0], line: line(x.line, 140) } : {}) }];
      })) };
    },
    demo: (room, { slots = [], people = [] } = {}) => ({ slots: Object.fromEntries(slots.map((s, i) => [s.key, {
      role: DEMO_ROLES[s.key] || '[demo] TOFU', message: `[demo] ${s.label}: the group stops debating, it is decided.`, format: `[demo] ${s.label} format`,
      kpi: s.key === 'merch' ? '[demo] drop reservations' : '[demo] downloads', cost_eur: s.key === 'ads' ? 100 : s.key === 'merch' ? 50 : 0,
      owner: people[i % Math.max(1, people.length)] || '', ...(s.key === 'merch' ? { product: 'T-shirt', line: '[demo] decided, together.' } : {}) }])) }),
  },
  measurement: {
    task: `Measurement and calendar. A KPI and a target per slot, and how each is tracked: ${measurementText(ctx)}. Then the timeline from the start to the debrief, the budget split across the slots, and the debrief day. Its results become the proof of the next campaign.`,
    spec: null,   // built from the slots (measureSpec)
    clean: (r, { slots = [] } = {}) => {
      const per = r?.per_slot && typeof r.per_slot === 'object' ? r.per_slot : {};
      const budget = r?.budget && typeof r.budget === 'object' ? r.budget : {};
      return {
        per_slot: Object.fromEntries(slots.map(s => { const x = per[s.key] && typeof per[s.key] === 'object' ? per[s.key] : {}; return [s.key, { kpi: line(x.kpi, 160), target: line(x.target, 80), tracking: line(x.tracking, 240) }]; })),
        timeline: arr(r?.timeline, 10).map(t => (t && typeof t === 'object' ? `${day(t.when) || line(t.when, 20)}: ${line(t.what, 200)}` : line(t, 220))).filter(t => t && !/^: /.test(t)),
        budget: Object.fromEntries(slots.map(s => [s.key, euros(budget[s.key])])),
        debrief: day(r?.debrief),
      };
    },
    demo: (room, { slots = [] } = {}) => ({ per_slot: Object.fromEntries(slots.map(s => [s.key, { kpi: '[demo] downloads', target: '[demo] 50', tracking: `[demo] tracked for ${s.label}` }])),
      timeline: [{ when: room.today || '', what: '[demo] start' }, { when: room.today || '', what: '[demo] debrief' }],
      budget: Object.fromEntries(slots.map((s, i) => [s.key, i ? 0 : 100])), debrief: room.today || '' }),
  },
});

const DEMO_ROLES = { ads: '[demo] MOFU: turns the post\'s viewers into downloads', organic: '[demo] TOFU: keeps the winner\'s format going',
  statics: '[demo] BOFU: the voucher at the moment of choice', merch: '[demo] Love: a keepsake for the people who already order' };
// The channels' answer, one object per slot (lib/campaigns.js SLOTS: the list grows there).
const slotsSpec = (slots, people, ctx) => `slots (an object with one key per slot: ${slots.map(s => s.key).join(', ')}; each {role: its funnel role (TOFU, MOFU, BOFU or love) and its job in one line, message, format, kpi, cost_eur (a number), owner (one of: ${people.join(', ') || (ctx.people?.approvers || []).join(', ')})${slots.some(s => s.key === 'merch') ? `; the merch slot also has product (one of: ${MERCH.join(', ')}) and line (the words on it: the campaign line)` : ''}})`;
const measureSpec = (slots, ctx) => `per_slot (an object with one key per slot: ${slots.map(s => s.key).join(', ')}; each {kpi, target, tracking: how it is counted}), timeline (array of {when: YYYY-MM-DD, what}), budget (an object: ${currencyName(ctx.market)} per slot, the same keys), debrief (YYYY-MM-DD)`;
const slotList = (slots, skipped = []) => `THE SLOTS VETTO CAN PRODUCE:
${slots.map(s => `- ${s.key}: ${s.label}. ${s.what}`).join('\n')}${skipped.length ? `\nSkipped by the team (leave them out): ${skipped.join(', ')}.` : ''}`;

export const STEP_ORDER = ['proof', 'objective', 'insight', 'strategy', 'brief', 'idea', 'channels', 'measurement'];
export const STEP_LABELS = { proof: 'Proof', objective: 'Objective', insight: 'Insight', strategy: 'Strategy', brief: 'Brief', idea: 'Campaign idea', channels: 'Channels', measurement: 'Measurement and calendar' };
const stepHead = step => `NOW: STEP ${STEP_ORDER.indexOf(step) + 1} OF ${STEP_ORDER.length}, ${STEP_LABELS[step].toUpperCase()}.`;

// One step of the structure (all but the idea). Returns { data, kb_refs, risk }.
// slots: [{ key, label, what }] (channels and measurement), skipped: the slots the team skipped.
export async function writeStep({ step, room, kbNotes = [], note = '', slots = [], skipped = [], ctx = brandCtx() }) {
  const s = STEP_SPECS(ctx)[step];
  if (!s) throw new Error(`Unknown campaign step: ${step}.`);
  const live = slots.filter(x => !skipped.includes(x.key));
  const opts = { slots: live, people: room.people || [] };
  const finish = r => ({ data: s.clean(r || {}, opts), kb_refs: validRefs(r?.kb_refs, kbNotes), risk: line(r?.risk) });
  if (modes.claude === 'demo') return finish({ ...s.demo(room, opts), kb_refs: kbNotes.slice(0, 2).map(n => n.id), risk: '' });
  const spec = step === 'channels' ? slotsSpec(live, room.people || [], ctx) : step === 'measurement' ? measureSpec(live, ctx) : s.spec;
  const r = await ask(`${roomText(room, { look: Boolean(s.look), ctx })}
${step === 'insight' && room.feelings ? `THE RADAR'S FEELINGS (lived problems the team keeps saving):\n${room.feelings}\n` : ''}${['channels', 'measurement'].includes(step) ? `${slotList(slots, skipped)}\n` : ''}
${stepHead(step)}
${s.task}
${kbBlock(kbNotes, 'this step')}${noteText(note)}
${tail(spec)}`, { maxTokens: 6000, effort: 'medium', task: `campaign_${step}` });
  return finish(r && typeof r === 'object' && !Array.isArray(r) ? r : {});
}

// ---------------------------------------------------------------- step 6, the campaign idea
// Diverge: many ideas from different lenses, each extending the winner. Returns { ideas, kb_refs }.
export async function divergeIdeas({ room, kbNotes = [], note = '', ctx = brandCtx() }) {
  const clean = r => {
    const list = Array.isArray(r) ? r : r?.ideas;
    return { ideas: arr(list, IDEAS + 4).map(x => ({ lens: pick(x?.lens, LENSES) || 'insight', title: line(x?.title, 80), idea: line(x?.idea, 400), extends: line(x?.extends, 240) }))
      .filter(x => x.idea).slice(0, IDEAS), kb_refs: validRefs(r?.kb_refs, kbNotes) };
  };
  if (modes.claude === 'demo') {
    return clean({ ideas: Array.from({ length: IDEAS }, (_, i) => ({ lens: LENSES[i % LENSES.length], title: `[demo] Idea ${i + 1}`,
      idea: `[demo] A ${LENSES[i % LENSES.length]} idea that keeps what worked in ${room.proofLine || 'the post'}.`, extends: '[demo] keeps the hook\'s tension' })),
    kb_refs: kbNotes.slice(0, 1).map(n => n.id) });
  }
  const r = await ask(`${roomText(room, { ctx })}
${stepHead('idea')} PART 1 OF 2: DIVERGE.
Write ${IDEAS} campaign ideas, two from each lens: ${LENSES.join(', ')}. Every idea extends the winner (it keeps what worked) and serves the brief's single message. Ideas, not executions: one or two sentences each. Go wide: the critic comes next, so a strange idea is welcome here.
${kbBlock(kbNotes, 'the ideas')}${noteText(note)}
Return a JSON object with keys: ideas (array of ${IDEAS} objects {lens: one of ${LENSES.join(', ')}; title: at most 6 words; idea; extends: what it keeps from the winner}), kb_refs (array of the knowledge-base ids you actually used).`,
  { maxTokens: 8000, effort: 'medium', task: 'campaign_diverge' });
  return clean(r);
}

// Critic, then converge: every idea scored with the base's evaluation grids (IDE-023: serves the strategy, stands out,
// stays tied to the brand), the brand brain's Final test and our feasibility; then 3 routes, each extending the winner.
// Returns { scores, routes, kb_refs, risk }.
export async function critiqueIdeas({ room, ideas = [], kbNotes = [], note = '', ctx = brandCtx() }) {
  const n = ideas.length;
  const clean = r => ({
    scores: arr(r?.scores, n + 4).map(s => ({ n: Number(s?.n), strategy: clampScore(s?.strategy), stands_out: clampScore(s?.stands_out), brand: clampScore(s?.brand),
      group_chat: s?.group_chat === true || /^y/i.test(String(s?.group_chat ?? '')), feasible: clampScore(s?.feasible), note: line(s?.note, 200) }))
      .filter(s => Number.isInteger(s.n) && s.n >= 1 && s.n <= n),
    routes: arr(r?.routes, ROUTES).map(x => ({ from: [...new Set(arr(x?.from, 4).map(Number).filter(k => Number.isInteger(k) && k >= 1 && k <= n))],
      title: line(x?.title, 80), idea: line(x?.idea, 600), line: line(x?.line, 120), extends: line(x?.extends, 240), why: line(x?.why), risk: line(x?.risk) })).filter(x => x.idea),
    kb_refs: validRefs(r?.kb_refs, kbNotes), risk: line(r?.risk),
  });
  if (modes.claude === 'demo') {
    return clean({ scores: ideas.map((x, i) => ({ n: i + 1, strategy: 5 - (i % 3), stands_out: 3 + (i % 3), brand: 4 - (i % 2), group_chat: i % 3 !== 2, feasible: 5 - (i % 4), note: '[demo] score' })),
      routes: Array.from({ length: Math.min(ROUTES, n) }, (_, i) => ({ from: [i + 1, i + 4].filter(k => k <= n), title: `[demo] Route ${'ABC'[i]}`,
        idea: `[demo] Route ${'ABC'[i]} grows ${room.proofLine || 'the post'} into a campaign.`, line: ['[demo] decided, together.', '[demo] the group stops debating.', '[demo] nobody picks. it is picked.'][i],
        extends: '[demo] the same tension, bigger', why: '[demo] it keeps what worked', risk: '[demo] it may feel like an ad' })),
      kb_refs: kbNotes.slice(0, 1).map(k => k.id), risk: '' });
  }
  const r = await ask(`${roomText(room, { ctx })}
THE IDEAS (from the diverge step):
${ideas.map((x, i) => `${i + 1}. [${x.lens}] ${x.title}: ${x.idea}${x.extends ? ` (keeps: ${x.extends})` : ''}`).join('\n')}

${stepHead('idea')} PART 2 OF 2: CRITIC, THEN CONVERGE.
1. Be the critic. Score every idea from 1 to 5 with the evaluation grids in the notes (IDE-023 when it is there: does it serve the strategy, does it stand out, does it stay tied to the brand), then the brand brain's Final test: "${room.finalTest || 'Would you send this to your group chat without feeling used by a brand?'}" (yes or no), then feasibility for ${teamOf(ctx)} on the objective's budget, with the slots Vetto can produce. Be honest: most ideas do not get a 5.
2. Converge: ${ROUTES} routes, each built from the strongest ideas, each extending the winner in a different way. For each route: the campaign line, how it extends the winner, why it should work and its risk.
${kbBlock(kbNotes, 'the scores and the routes')}${noteText(note)}
Return a JSON object with keys: scores (array of {n: the idea's number; strategy; stands_out; brand; group_chat: true or false; feasible; note: one line}), routes (array of ${ROUTES} objects {from: array of the ideas' numbers it builds on; title: at most 5 words; idea: two or three sentences; line: the campaign line, under 10 words; extends; why; risk}), kb_refs (array of the knowledge-base ids you actually used), risk (one line, or empty).`,
  { maxTokens: 10000, effort: 'medium', task: 'campaign_converge' });
  return clean(r);
}
