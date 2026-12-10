// The model router: one answer to "which model for this task, what will it cost, and why". A task goes in (a task kind
// such as 'video.from_brief', or the engine's own task name of a text call such as 'proofread'); out come the model, the
// price estimate (and whether that price is confirmed on the provider's page), the reason, where the choice came from,
// and the other models the person may pick instead. Plan: research/model-router/PLAN.md (approved 9 Dec 2026).
//
// The router never calls a model and never spends: the brand's cap (lib/spend.js guard) is still asked before every
// paid call, by the code that makes it. Prices come from one table, lib/models.js.
//
// PR 1 put the router in with today's choices; PR 2 moved the callers here, PR 3 added the records and the MCP, PR 4 the
// cost stop for the clips, and PR 5 the text tiers' own defaults approved on 9 Dec 2026 (TIER_MODELS).
import { config } from './config.js';
import * as models from './models.js';

// The text tiers, and every engine task name of a text call in one of them. A task not listed is refused, so a new
// text call has to be placed in a tier (test/router.test.js scans lib/ for task names). A campaign step's task is
// `campaign_<step>` (lib/campaigns.js), placed by its prefix.
export const TEXT_TASKS = {
  'text.check': ['proofread', 'kb_pick', 'learning_rank', 'judge', 'inspect_image', 'design_critic'],
  'text.talk': ['talk'],
  'text.think': ['profile', 'compare', 'tensions', 'campaign_diverge', 'campaign_converge', 'analysis', 'store_audit', 'stage_recommend', 'strategy_ideas', 'scan_write',
    'design_review', 'design_plan'],
  'text.write': ['script', 'rewrite', 'headlines', 'ads', 'overlay', 'remix', 'swap', 'parts', 'iterate', 'concepts', 'daily_carousel',
    'cover_directions', 'brand_suggest', 'hook_matrix', 'lines', 'trend_scan', 'adapt_chat', 'other'],
  'text.top': [],
};
export const TEXT_KINDS = Object.keys(TEXT_TASKS);
export const TEXT_PREFIXES = { campaign_: 'text.think' };

// The kinds of paid media work. offer: what the cost stop shows, best first (VETTO.md §3.7: quality first, a cheaper
// choice next to it, never picked for the person). makes: the model a piece takes when nobody picked one (a production
// written before the pick, PR 4 of the router), when that is not the first one offered. input: what goes in when the
// caller does not say.
export const MEDIA_KINDS = {
  'image.picture': { offer: ['google/nano-banana-pro'], input: 'text' },
  'image.carousel': { offer: ['black-forest-labs/flux-3-image-klein'], input: 'text' },
  'video.from_brief': { offer: ['bytedance/seedance-2.0', 'bytedance/seedance-2.0-mini'], makes: 'bytedance/seedance-2.0-mini', input: 'image' },
  'video.character': { offer: ['kwaivgi/kling-v3-omni-video'], input: 'video' },
  'video.swap_real': { offer: ['kwaivgi/kling-v3-omni-video', 'pruna/p-video-animate', 'pruna/p-video-replace'], input: 'video' },
  'video.swap_other': { offer: ['bytedance/seedance-2.0-mini'], input: 'video' },
  voice: { offer: ['inworld/tts-2'], input: 'text' },
  cutout: { offer: ['bria/v-rmbg-3.0'], input: 'video' },
};
export const KINDS = [...TEXT_KINDS, ...Object.keys(MEDIA_KINDS)];

export class RouteError extends Error {}

// Whether a task has a route (kindOf would not throw).
export const placed = task => { try { kindOf(task); return true; } catch { return false; } };

// The kind of a task: a kind itself, or the tier a text task name sits in. Throws RouteError for anything else.
export function kindOf(task) {
  if (KINDS.includes(task)) return task;
  const k = TEXT_KINDS.find(x => TEXT_TASKS[x].includes(task))
    || Object.entries(TEXT_PREFIXES).find(([p]) => typeof task === 'string' && task.startsWith(p))?.[1];
  if (!k) throw new RouteError(`No model route for the task "${task}". Place it in a tier in lib/router.js.`);
  return k;
}

const r6 = x => Math.round(x * 1e6) / 1e6;   // to a millionth of a dollar: a voice character is 0.000025
const env = name => (name && process.env[name] ? { model: process.env[name], source: 'env', why: `set by ${name}` } : null);

// The default model of each text tier (PLAN.md section 3, approved 9 Dec 2026, PR 5): checking, sorting and short answers
// on Haiku 5.5; the talk and writing on Sonnet 5.5; thinking (profiles, comparisons, strategy) on Opus 5.5. Fable 5.2 only
// where a bake-off or the person asks for it. A task moves to a cheaper tier only after a bake-off shows the same quality.
export const TIER_MODELS = {
  'text.check': 'claude-haiku-5-5',
  'text.talk': 'claude-sonnet-5-5',
  'text.write': 'claude-sonnet-5-5',
  'text.think': 'claude-opus-5-5',
  'text.top': 'claude-fable-5-2',
};
// What a setting on the machine can still choose, before the tier's default: one task's own model, or the model of the
// talk and writing (CLAUDE_MODEL) or of thinking (CLAUDE_SYNTH_MODEL). A setting wins over the default (source: env).
const TASK_ENV = { proofread: 'CLAUDE_PROOFREAD_MODEL', kb_pick: 'ENGINE_KB_PICK_MODEL', stage_recommend: 'ENGINE_STAGE_MODEL' };
const TIER_ENV = { 'text.talk': 'CLAUDE_MODEL', 'text.write': 'CLAUDE_MODEL', 'text.think': 'CLAUDE_SYNTH_MODEL' };

// A brand's own choice for a kind, when it has one (PLAN.md sections 4-5, PR 6): the owner's pick of a text tier's model
// in Stage → Spend, or the winner of a bake-off at that brand. lib/bakeoffs.js registers the reader, so the router keeps
// no database of its own: kind → { model, source: 'brand' | 'bakeoff', why, ref } or null. It is asked only inside a
// brand's work; a winner at one brand is never used at another (VETTO.md §12).
let brandChoice = () => null;
export const setBrandChoice = fn => { brandChoice = typeof fn === 'function' ? fn : () => null; };
const chosen = kind => { try { return brandChoice(kind) || null; } catch { return null; } };

// The text model for a task: through OpenRouter every call goes to its one model, the learning ranker to its own;
// otherwise a task's own setting on the machine, then the brand's choice (its owner's, or a bake-off winner), then the
// tier's setting, else the tier's default.
// asked: the model the code asks for, before OpenRouter replaces it (a module's MODEL, the key of a cached answer).
function textChoice(task, asked = false) {
  if (config.openrouter.apiKey && !asked) {
    if (task === 'learning_rank') return { model: 'anthropic/claude-haiku-5.5', source: 'env', why: 'through OpenRouter, the ranker\'s own model' };
    return { model: config.openrouter.model, source: 'env', why: 'through OpenRouter, on its one model (OPENROUTER_MODEL)' };
  }
  const tier = kindOf(task);
  return env(TASK_ENV[task]) || chosen(tier) || env(TIER_ENV[tier]) || { model: TIER_MODELS[tier], source: 'default' };
}

// How much of the unit one call uses: seconds × count for video, pictures for a picture, characters for a voice.
function units(unit, { count = 1, seconds = 0, characters = 0 }) {
  if (unit === 'second') return Number(count) * Number(seconds);
  if (unit === 'character') return Number(characters);
  return Number(count);
}

// A carousel or cover picture is estimated at ENGINE_IMAGE_USD when set, whatever model ENGINE_IMAGE_MODEL names.
const carouselRate = () => Number(process.env.ENGINE_IMAGE_USD ?? models.unitRate('black-forest-labs/flux-3-image-klein'));
// One model's line: what it is, and its price for this call (null when it cannot be known, such as a text call with no
// token counts given).
function line(id, kind, opts) {
  const m = models.get(id);
  if (!m && kind === 'image.carousel') return { model: id, label: id, provider: 'openrouter', unit: 'picture', usd: r6(carouselRate() * units('picture', opts)), confirmed: false, why: `set by ENGINE_IMAGE_MODEL` };
  if (!m) return { model: id, label: id, provider: null, unit: null, usd: null, confirmed: false, why: 'a model not in lib/models.js: no price' };
  let usd = null;
  if (m.unit === 'tokens') {
    if (opts.inputTokens !== undefined || opts.outputTokens !== undefined) usd = r6(models.tokensUsd(id, { input_tokens: opts.inputTokens || 0, output_tokens: opts.outputTokens || 0 }));
  } else {
    const rate = kind === 'image.carousel' ? carouselRate() : models.unitRate(id, opts.input || MEDIA_KINDS[kind]?.input);
    usd = r6(rate * units(m.unit, opts));
  }
  return { model: id, ...(m.short ? { short: m.short } : {}), label: m.label, provider: m.provider, unit: m.unit, usd, confirmed: m.confirmed, why: m.why };
}

// route(task, { count, seconds, characters, input, inputTokens, outputTokens, asked }) →
//   { task, kind, model, label, provider, unit, usd, confirmed, why, source, alternatives, makes }
// - input: 'text', 'image' or 'video', what goes in (it can change the price: Seedance mini from a video costs twice);
// - alternatives: the other models the cost stop offers, each with its price and why (empty for text today);
// - makes: the model a piece takes when nobody picked one (a piece from before the pick), when it differs from the one
//   recommended.
export function route(task, opts = {}) {
  const kind = kindOf(task);
  if (TEXT_TASKS[kind]) {
    const c = textChoice(task, opts.asked);
    const l = line(c.model, kind, opts);
    return { task, kind, ...l, why: c.why ? `${l.why} (${c.why})` : l.why, source: c.source, ...(c.ref ? { ref: c.ref } : {}), alternatives: [], makes: null };
  }
  const k = MEDIA_KINDS[kind];
  // a bake-off winner at this brand is offered first, with its why; the others stay as choices
  const won = chosen(kind);
  const order = won && k.offer.includes(won.model) ? [won.model, ...k.offer.filter(id => id !== won.model)] : k.offer;
  const lines = order.map(id => line(id, kind, opts));
  const [best, ...rest] = lines;
  if (kind === 'image.carousel' && process.env.ENGINE_IMAGE_MODEL) return { task, kind, ...line(process.env.ENGINE_IMAGE_MODEL, kind, opts), source: 'env', alternatives: [], makes: null };
  const fromWin = won && best.model === won.model;
  return { task, kind, ...best, ...(fromWin ? { why: `${best.why} (${won.why})`, ref: won.ref } : {}), source: fromWin ? won.source : 'default',
    alternatives: rest, makes: k.makes && k.makes !== best.model ? k.makes : null };
}

// The model a piece takes when nobody picked one, and its price: the one recommended, or `makes` when they differ.
export function made(task, opts = {}) {
  const r = route(task, opts);
  return { ...line(r.makes || r.model, r.kind, opts), source: r.source };
}

// What a cost stop shows for a task: every model it offers, best first, each with its price.
export function offer(task, opts = {}) {
  const r = route(task, opts);
  const { alternatives, makes, task: t, kind, source, ...best } = r;
  return [{ ...best, best: true }, ...alternatives.map(a => ({ ...a, best: false }))];
}

// The person's pick at a cost stop, by its id or short key: the offered line with its price. A model that is not offered
// is refused (PLAN.md section 4: the best first, at most two others, a pick outside the offer refused).
export function pick(task, key, opts = {}) {
  const lines = offer(task, opts);
  const m = lines.find(x => x.model === key || (x.short && x.short === key));
  if (!m) throw new RouteError(`Pick one of the models offered: ${lines.map(x => x.short || x.model).join(', ')}.`);
  return m;
}

// The cost stop in words (PLAN.md section 4): the best first with its price and why, then at most two cheaper or other
// choices, each with what it saves. Nothing is picked for the person.
const money = x => `${Number(x).toFixed(2)} USD`;
export function stopText(task, opts = {}) {
  const [best, ...rest] = offer(task, opts);
  const unconfirmed = m => (m.confirmed ? '' : ' (price not confirmed)');
  const head = `Vetto recommends ${best.label}: about ${money(best.usd)}${unconfirmed(best)}, ${best.why}.`;
  const others = rest.slice(0, 2).map(m => {
    const less = Math.round((best.usd - m.usd) * 100) / 100;
    return `${less > 0 ? 'Cheaper' : 'Also'}: ${m.label}, about ${money(m.usd)}${unconfirmed(m)}, ${m.why}${less > 0 ? `; ${money(less)} less` : ''}.`;
  });
  return [head, ...others, rest.length ? 'You pick.' : ''].filter(Boolean).join(' ');
}

// One model's price for a kind of work, as route() prices it (a bake-off's candidates, each estimated alike).
export const priceOf = (model, kind, opts = {}) => line(model, kindOf(kind), opts);
