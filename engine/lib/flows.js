// Vetto light (13 Nov 2026, prototype): a second way to use Vetto, next to the deep app. A flow is a chain of steps on a
// canvas, like ManyChat's flow builder: it runs step by step (research → you pick a pain point → … → content), stops
// where a person must pick (and emails them), stops again before anything that costs money, and goes on after a yes.
// Three ways in (13 Nov 2026): Chat (say what you want, Vetto draws the flow), From scratch (an empty plan, no step),
// Advanced (the app as it is today).
//
// The model takes the ideas of ngx-vflow and React Flow (studied in external/, nothing copied):
//   node = { id, kind, x, y, state, out, note }   kind: a step of CATALOG; x, y: its place on the canvas
//   edge = { id, from, to }                        always from a step's output to another step's input, never a loop
//   state: idle · done · waiting (a person picks) · cost (a yes for money) · skipped
//
// Prototype honesty: the steps do not call Claude or a paid model yet. Research reads what Vetto already has (Feelings,
// saves, the ads library) or says it has nothing; the other steps write a draft from the flow's own words; a paid step
// stops at its cost and, after the yes, points to the place in the deep app where the piece is made today.
//
// Case C34 of round 1 (9 Dec 2026, .claude/board/AUDIT-R1-FIXES-2026-12-09.md section 4): before any paid step Vetto says
// back what it understood (pick_understood: format, count, length, platform, goal, brand material, assumptions) and asks
// "Right?"; no paid step is reachable without it (withUnderstood, ensureUnderstood, and a check in advance). A video's
// cost stop offers the best model first and one cheaper, priced from one table (VIDEO_MODELS) × length × count.
import { db, one, all, run, json, addColumn } from './db.js';
import { send } from './mail.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as goals from './goals.js';
import * as decisions from './decisions.js';
import * as models from './models.js';
import * as router from './router.js';
import * as att from './attachments.js';
import { analysisUsd } from './analysis-cost.js';
import * as spend from './spend.js';
import { pieceLine } from './briefs.js';

db.exec(`CREATE TABLE IF NOT EXISTS flows (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, ask TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT 'scratch',
  nodes TEXT NOT NULL DEFAULT '[]', edges TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'draft',
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT,
  brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id)
)`);

// A space's rules (Mercury OS: nothing reaches you inside a space unless its rules say so). email: Vetto emails the
// person when a step waits for them (on by default).
addColumn('flows', 'rules', "TEXT NOT NULL DEFAULT '{}'");
// How many pieces a plan makes (8 Dec 2026): set by the way the person picked in the talk (lib/talk.js); an older plan
// reads it from its ask.
addColumn('flows', 'count', 'INTEGER');
// The talk a plan was drawn from (Start 7a, 10 Dec 2026): a node's params may name that talk's attachments (A1, A2…), and
// only that talk's, at this brand. Empty for a plan from scratch and for plans drawn before.
addColumn('flows', 'talk_id', 'INTEGER');
export const RULE_DEFAULTS = { email: true };

export const NAME_MAX = 80;
export const ASK_MAX = 600;
export const NODES_MAX = 40;

// The groups of the palette, in the order a flow usually runs. space: the space of the deep app the step comes from.
export const GROUPS = [
  ['start', 'Start'], ['read', 'Read'], ['research', 'Research'], ['pick', 'You pick'], ['brand', 'Brand'], ['plan', 'Plan'],
  ['make', 'Make'], ['post', 'Post'], ['measure', 'Measure'], ['control', 'Flow'],
];
// Every step a flow can hold. pick: it stops and waits for a person's choice; usd: it stops for a yes before it spends
// (per piece); deep: where the same work is done in the deep app (Advanced).
export const CATALOG = {
  start_chat: { group: 'start', label: 'You ask in chat', sub: 'What you typed', space: 'hub', start: true },
  start_save: { group: 'start', label: 'A new save', sub: 'A TikTok or Instagram link', space: 'lens', start: true, deep: '/radar' },
  start_week: { group: 'start', label: 'Every week', sub: 'Starts on Monday morning', space: 'hub', start: true },
  research_feelings: { group: 'research', label: 'Audience feelings', sub: 'The problems people keep coming back to', space: 'lens', deep: '/radar/tensions' },
  research_saves: { group: 'research', label: 'Trends we saved', sub: 'Saves and their patterns', space: 'lens', deep: '/radar/patterns' },
  research_ads: { group: 'research', label: 'Winning ads', sub: 'From the ads library', space: 'lens', deep: '/library' },
  pick_pain: { group: 'pick', label: 'Pick a pain point', sub: 'You choose one; Vetto emails you', space: 'lens', pick: true },
  pick_idea: { group: 'pick', label: 'Pick an idea', sub: 'You choose one; Vetto emails you', space: 'studio', pick: true },
  pick_approve: { group: 'pick', label: 'Approve or veto', sub: 'Nothing goes out without a yes', space: 'studio', pick: true },
  pick_understood: { group: 'pick', label: 'What I understood', sub: 'Format, count, length: you say right or change', space: 'studio', pick: true },
  // a static or a carousel is made only after its brief is approved (VETTO.md §4, 9 Dec 2026; lib/briefs.js)
  pick_brief: { group: 'pick', label: 'Write the brief', sub: 'Purpose, look, references, blocks: then your yes', space: 'studio', pick: true, deep: '/batches' },
  brand_check: { group: 'brand', label: 'Brand check', sub: 'Voice, precedents, what we said no to', space: 'core', deep: '/brand' },
  plan_ideas: { group: 'plan', label: 'Write 3 ideas', sub: 'Remixes of the pain point', space: 'studio', deep: '/batches' },
  plan_brief: { group: 'plan', label: 'Campaign brief', sub: 'Objective, insight, one benefit', space: 'stage', deep: '/campaigns' },
  plan_script: { group: 'plan', label: 'Hook and script', sub: 'The first second, then the beats', space: 'studio', deep: '/batches' },
  make_video: { group: 'make', label: 'Make videos', sub: 'The model and the length you pick', space: 'studio', usd: 1.2, models: 'video', deep: '/productions' },
  make_carousel: { group: 'make', label: 'Make carousels', sub: 'Slides with native text', space: 'studio', usd: 0.15, deep: '/productions' },
  make_static: { group: 'make', label: 'Make statics', sub: 'One image each', space: 'studio', usd: 0.08, deep: '/productions' },
  // a design piece built in Figma from its approved brief: by Claude with the brand-design skill, or placed by the Vetto
  // Figma plugin. No image generation is paid, so no cost stop (10 Dec 2026).
  make_figma: { group: 'make', label: 'Build it in Figma', sub: 'From the approved brief: Claude with brand-design, or the Vetto Figma plugin', space: 'studio', deep: '/productions' },
  make_character: { group: 'make', label: 'Put a character in', sub: 'Fred or Frank in a clip', space: 'studio', usd: 1.34, models: 'character', deep: '/characters/put' },
  post_queue: { group: 'post', label: 'Add to To post', sub: 'On the account you pick', space: 'studio', deep: '/to-post' },
  measure_numbers: { group: 'measure', label: 'Read the numbers', sub: 'Views, follows, downloads', space: 'signal', deep: '/to-post/posted' },
  measure_boost: { group: 'measure', label: 'Boost the winner', sub: 'About 5 USD a day', space: 'stage', usd: 5, once: true, deep: '/paid' },
  wait_day: { group: 'control', label: 'Wait a day', sub: 'Then go on', space: 'hub' },
  // ---- Start 7a (research/start-chat/PLAN.md 3.2, 10 Dec 2026): steps that read what was sent, and the stops they bring.
  // typed: the step takes params (3.1); Claude proposes typed steps from Start 7b on, so until then the talk's prompt
  // does not list them. Reading never stops for a yes (his decision): it runs under the content cap (guard('text')).
  read_image: { group: 'read', label: 'Look at the pictures', sub: 'What you sent, read under the content cap', space: 'hub', typed: true,
    params: { attachment: { type: 'attachment', of: ['image'], required: true }, person: { type: 'bool' } } },
  read_doc: { group: 'read', label: 'Read the PDF or document', sub: 'Facts with their page numbers', space: 'hub', typed: true,
    params: { attachment: { type: 'attachment', of: ['pdf', 'office'], required: true }, pages: { type: 'pages' } } },
  read_site: { group: 'read', label: 'Read the site', sub: 'Its text, read under the content cap', space: 'hub', typed: true,
    params: { url: { type: 'url', required: true } } },
  read_post: { group: 'read', label: 'Read the saved post', sub: 'Its Radar save and analysis', space: 'lens', typed: true, deep: '/radar',
    params: { save: { type: 'save', required: true }, why: { type: 'text' } } },
  read_figma: { group: 'read', label: 'Read the Figma file', sub: 'Frames and styles, with the brand\'s own Figma', space: 'core', typed: true,
    params: { url: { type: 'figma', required: true }, frames: { type: 'list' } } },
  keep_facts: { group: 'pick', label: 'Keep what is right', sub: 'You tick the facts Vetto keeps', space: 'core', pick: true, typed: true },
  ask_why: { group: 'pick', label: 'Why this reference?', sub: 'The sound, the picture, the trend or the words', space: 'studio', pick: true, typed: true },
  consent: { group: 'pick', label: 'Consent of the person shown', sub: 'In your words, kept in the decision log', space: 'studio', pick: true, typed: true },
  look_propose: { group: 'brand', label: 'Propose the visual language', sub: 'A look version from what was read; your yes approves it', space: 'core', pick: true, typed: true, deep: '/core/test?open=look' },
  research_stage: { group: 'research', label: 'The research stage', sub: 'Two directions, with its own estimate and yes', space: 'core', typed: true, deep: '/core/test?open=research' },
};

// ---------------------------------------------------------------- what a step needs upstream (Start 7a, PLAN.md 3.1)
// Before 7a the one such rule was written by hand in the talk (post_queue after pick_approve). Now it is data on the
// kind: needs = [{ kind, when, why }], the kind that must be upstream, when the rule applies (always when absent), and
// the reason said when a person tries to remove it. checkPlan puts a missing one in right before the step.
//   saved_post: the step comes from a saved post (start_save or read_post upstream) and nobody said why (C31);
//   person: a picture upstream shows a real person (read as such, or marked by the person) (C84);
//   reference: a character goes into something sent or saved (a picture or a post upstream) (C84).
CATALOG.post_queue.needs = [{ kind: 'pick_approve', why: 'Nothing goes out without a yes: the approval before To post stays.' }];
for (const [k, c] of Object.entries(CATALOG)) {
  if (c.group !== 'make') continue;
  c.needs = [
    { kind: 'ask_why', when: 'saved_post', why: 'A piece from a saved post waits for why that one: the why stays.' },
    { kind: 'consent', when: k === 'make_character' ? 'reference' : 'person', why: 'Nobody real is shown without their consent: the consent stays.' },
  ];
}
// The stops a person may not take away once they are in a plan (PLAN.md 3.5), with the reason said when they try.
export const KEPT = {
  pick_approve: 'Nothing goes out without a yes: the approval before To post stays.',
  pick_understood: 'No paid step without "What I understood" before it: it stays.',
  pick_brief: 'A static or a carousel is made only after its brief is approved: the brief stays.',
  consent: 'Nobody real is shown without their consent: the consent stays.',
};
export const kindOf = k => CATALOG[k] || null;

// ---------------------------------------------------------------- the price of a second of video: one table
// The video models a cost stop can offer, by the short key a plan stores, priced per second at 720p from a picture (a
// character: from a video). Since the model router (PR 2, research/model-router/PLAN.md) they come from the one table,
// lib/models.js, and what a stop offers, best first, from lib/router.js (VETTO.md §3.7 and §12: quality first, a cheaper
// choice next to it, never picked for the person). confirmed: the provider's page gives the rate.
const videoModel = id => { const m = models.get(id); return { id, label: m.label, usd_s: models.unitRate(id, m.short === 'kling-v3-omni' ? 'video' : 'image'), confirmed: m.confirmed, source: m.source, why: m.why }; };
export const VIDEO_MODELS = Object.fromEntries(['bytedance/seedance-2.0', 'bytedance/seedance-2.0-fast', 'bytedance/seedance-2.0-mini', 'kwaivgi/kling-v3-omni-video']
  .map(id => [models.get(id).short, videoModel(id)]));
// The task kind of the router each paid step with models is priced as.
const ROUTE_OF = { video: 'video.from_brief', character: 'video.character' };
// What a paid step offers, best first. A character goes in with Kling only (the team's pick of 15 Oct 2026).
export const MODEL_CHOICES = Object.fromEntries(Object.entries(ROUTE_OF).map(([k, task]) => [k, router.offer(task).map(m => m.short)]));
// The model the deep app takes when nobody picked one: Productions, for a piece from before the pick, Seedance 2.0 mini;
// the character page Kling (lib/character-swap.js). Productions asks for the model again at its own cost stop and makes
// the clips with the one picked there (lib/production.js videoOf).
export const MADE_WITH = Object.fromEntries(Object.entries(ROUTE_OF).map(([k, task]) => { const r = router.route(task); return [k, models.get(r.makes || r.model).short]; }));
export const DEFAULT_LENGTH = 8; // seconds, when the ask names none (said as an assumption)
const r2 = x => Math.round(x * 100) / 100;
// The offer of a paid step: each model with its price for count pieces of length seconds.
export function offerOf(kind, count, length = DEFAULT_LENGTH) {
  const k = kindOf(kind);
  if (!k?.models) return [];
  return router.offer(ROUTE_OF[k.models], { count, seconds: length }).map(m => ({ key: m.short, ...VIDEO_MODELS[m.short], best: m.best, usd: r2(m.usd) }));
}
// What a paid step costs, at the model recommended first (or the one picked).
export function stepUsd(kind, count, length = DEFAULT_LENGTH, model = null) {
  const k = kindOf(kind);
  if (!k?.usd) return 0;
  if (k.once) return k.usd;
  const offer = offerOf(kind, count, length);
  if (offer.length) return (offer.find(m => m.key === model) || offer[0]).usd;
  return r2(k.usd * count);
}

// ---------------------------------------------------------------- chat → a flow
// What a person asks, read by plain words (no paid call): how many pieces, which format, a campaign or not. The flow it
// draws is a starting point: the person sees it, changes it on the canvas, then starts it.
const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, un: 1, unu: 1, una: 1, doua: 2, două: 2, trei: 3, patru: 4, cinci: 5 };
// Unsure means ask, never generate (VETTO.md §3.4). Until 8 Dec 2026 any ask with no format word became videos, so
// "make me a logo" drew a plan for 3 videos (research/evals/tasks.md, T36). Now an ask becomes videos only when it says
// so or plainly asks for content (posts, a campaign, a link, a trend…); anything else is not drawn: Vetto asks which
// pieces, and says so when the ask is something it does not make (a logo, a website, an app…).
const FORMAT_WORDS = [
  ['make_carousel', /carous|carus|slide/],
  ['make_static', /static|banner|poster|imag|poz/],
  ['make_character', /fred|frank|charact|personaj/],
  ['make_video', /video|tiktok|reel|\bclip(s|uri|urile|ul)?\b|\bshorts?\b|\bfilm|\bugc\b|\bstor(y|ies)\b/],
];
const CONTENT_WORDS = /\bposts?\b|postăr|postar|content|conținut|continut|campaign|campanie|\bads?\b|reclam|boost|promo|feeling|trend|every week|weekly|săptămân|saptaman|https?:\/\//;
const NOT_MADE = [
  ['a logo', /\blogo/],
  ['a visual identity', /identit|brand ?book|brandbook/],
  ['a website', /website|\bsite\b|web ?page|landing/],
  ['an app', /\bapps?\b|aplicați|aplicati/],
  ['merch', /merch|t-?shirt|tricou|hoodie|\bmugs?\b/],
  ['packaging', /packag|ambalaj/],
];
// What the words ask that Vetto does not make ("a logo"), whether or not they also name pieces (two asks in one).
export const notMadeOf = text => NOT_MADE.find(([, re]) => re.test(String(text || '').toLowerCase()))?.[0] || null;
// How many pieces: only a number next to a piece word ("3 videos", "trei clipuri", "a 15-second video ad" = 1), with at
// most two words between. Any other number is not a count (round 1 of the phase-6 test set, 9 Dec 2026: "5,000 on images"
// read as 5, "15-second video" as 15): "5,000", "1.5" and "15-second" never are.
const PIECE_WORD = String.raw`(?:videos?|tiktoks?|reels?|clip(?:s|uri|urile|ul)?|shorts?|films?|ugcs?|stor(?:y|ies)|carous\w*|carus\w*|slides?|statics?|banners?|posters?|imag\w*|poz\w*|characters?|personaj\w*|posts?|postăr\w*|postar\w*|ads?|reclam\w*)`;
const COUNT_RE = new RegExp(String.raw`(?<![\p{L}\d.,-])(\d{1,2}|${Object.keys(NUMBER_WORDS).join('|')})(?![\p{L}\d]|[.,]\d)\s+(?:[\p{L}\d-]+\s+){0,2}?${PIECE_WORD}(?![\p{L}])`, 'u');
export function countOf(text) {
  // "a 15 second video": the length is joined to its number first ("15-second"), so 15 is never read as a count
  const m = COUNT_RE.exec(String(text || '').toLowerCase().replace(LENGTH_GAP, '$1-$2'));
  if (!m) return null;
  return /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1]];
}
// How long each piece is, in seconds: "15 second", "15s", "30-second", "15 secunde". A length, never a count (C34).
const SECOND_WORD = String.raw`(?:s|secs?|seconds?|secunde|secundă|secunda)`;
const LENGTH_GAP = new RegExp(String.raw`(\d{1,3})\s+(${SECOND_WORD})(?![\p{L}])`, 'gu');
const LENGTH_RE = new RegExp(String.raw`(?<![\p{L}\d.,])(\d{1,3})\s*-?\s*${SECOND_WORD}(?![\p{L}])`, 'u');
export function lengthOf(text) {
  const m = LENGTH_RE.exec(String(text || '').toLowerCase());
  const s = m ? Number(m[1]) : 0;
  return s >= 1 && s <= 180 ? s : null;
}
// Where the pieces go, when the words say it.
const PLATFORMS = [['TikTok', /tik ?tok/], ['Instagram Reels', /\breels?\b/], ['Instagram', /instagram|\binsta\b|\big\b/],
  ['YouTube Shorts', /youtube|\bshorts\b/], ['LinkedIn', /linkedin/], ['Facebook', /facebook|\bfb\b/]];
export const platformOf = text => { const t = String(text || '').toLowerCase(); return PLATFORMS.find(([, re]) => re.test(t))?.[0] || null; };
// The format the words name themselves (videos, carousels…), not one read from "posts" or "a campaign".
export const namedFormat = text => FORMAT_WORDS.find(([, re]) => re.test(String(text || '').toLowerCase()))?.[0] || null;
export const FORMAT_LABELS = { make_video: 'Videos', make_carousel: 'Carousels', make_static: 'Statics', make_character: 'Character clips' };

// ---------------------------------------------------------------- a design piece, read by plain words
// "figma post", "post", "poster", "static", "carousel", "banner" and "logo" are design pieces, never videos (Start, 10 Dec
// 2026: "make a a figma post" was understood as 1 video and offered Seedance). A post is a design piece unless the words
// say video (a TikTok, a reel, a clip…). piece: which one, null while the words do not say (Vetto asks); route: figma
// (built in Figma, no image-generation cost) or generate (image generation, at its price), null when the words name
// neither or both ("you make them in figma or should i pay for the generation?"); connect: how Figma is reached, when the
// words say it (a link, the Vetto Figma plugin, the Vetto MCP in Claude).
const DESIGN_WORDS = /figma|poster|banner|flyer|afi[șs]|static|carous|carus|\blogo|\bdesign|\bposts?\b|postăr|postar/;
const SURE_DESIGN = /figma|poster|banner|flyer|afi[șs]|static|carous|carus|\blogo|\bdesign/;
const VIDEO_WORDS = /video|tiktok|reel|\bclip(s|uri|urile|ul)?\b|\bshorts?\b|\bfilm|\bugc\b|\bstor(y|ies)\b|fred|frank|charact|personaj/;
export const DESIGN_PIECES = { static: 'make_static', poster: 'make_static', carousel: 'make_carousel', logo: 'make_static' };
const PIECE_RE = [['carousel', /carous|carus|slide/], ['logo', /\blogo/], ['poster', /poster|banner|flyer|afi[șs]/], ['static', /static|\bimag|\bpoz|single (post|image)/]];
const CONNECT_RE = [['link', /figma\.com|figma link|paste a (figma )?link|\blink\b/], ['plugin', /plugin/], ['mcp', /\bmcp\b|in claude|claude/]];
export function designOf(text, picked = null) {
  const t = String(text || '').toLowerCase();
  if (picked && !DESIGN_STEPS.includes(picked)) return null;
  if (!DESIGN_WORDS.test(t) && !DESIGN_STEPS.includes(picked)) return null;
  if (VIDEO_WORDS.test(t) && !SURE_DESIGN.test(t)) return null;
  // "a campaign from the post that worked, with ads": the post is a saved one, the ask is content (videos, as before)
  if (!SURE_DESIGN.test(t) && CONTENT_WORDS.test(t.replace(/\bposts?\b|postăr\w*|postar\w*/g, ''))) return null;
  const piece = picked === 'make_carousel' ? 'carousel' : picked === 'make_static' ? 'static' : PIECE_RE.find(([, re]) => re.test(t))?.[0] || null;
  return { piece, ...routeOf(t) };
}
// How a design piece is made, as the words say it (a tapped answer alone, too: "Paste a Figma link").
export function routeOf(text) {
  const t = String(text || '').toLowerCase();
  const figma = /figma/.test(t), generate = /generat|\bpay\b|plăt|plati|\bai image|image gen|nano/.test(t);
  return { route: figma && !generate ? 'figma' : generate && !figma ? 'generate' : null, connect: figma ? CONNECT_RE.find(([, re]) => re.test(t))?.[0] || null : null };
}

// A format the person picked (the buttons under Vetto's question) wins over the words.
export function readAsk(text, picked = null) {
  const t = String(text || '').toLowerCase();
  const n = countOf(t) || 3;
  const design = FORMAT_LABELS[picked] && !DESIGN_STEPS.includes(picked) ? null : designOf(t, picked);
  const named = (FORMAT_LABELS[picked] ? picked : null) || (design ? DESIGN_PIECES[design.piece] || null : FORMAT_WORDS.find(([, re]) => re.test(t))?.[0] || null);
  const notMade = named || design ? null : NOT_MADE.find(([, re]) => re.test(t))?.[0] || null;
  // a design ask never falls back to videos: no piece named yet means Vetto asks which one
  const format = named || (!notMade && !design && CONTENT_WORDS.test(t) ? 'make_video' : null);
  return {
    ...(design ? { design } : {}),
    count: Math.min(Math.max(n, 1), 10),
    counted: Boolean(countOf(t)),
    length: lengthOf(t),
    platform: platformOf(t),
    format,
    ...(format ? {} : { notMade }),
    campaign: /campaign|campanie/.test(t),
    ads: /\bads?\b|reclam|boost|promo/.test(t),
    fromSave: /https?:\/\//.test(t),
    weekly: /every week|weekly|săptămân|saptaman/.test(t),
  };
}

// The steps of a flow made from an ask, top to bottom.
// Nothing when Vetto does not know what to make yet: it asks first (question below).
export function stepsFor(ask, picked = null) {
  const a = readAsk(ask, picked);
  if (!a.format) return [];
  // a design piece asked in Figma: the brief, then built there; otherwise the plan as before (the brief before its make step)
  if (a.design?.route === 'figma') return designSteps(a);
  if (a.design?.piece === 'logo') return designSteps(a, a.design.route || 'figma');   // a logo gets no plan of posts
  return [
    a.fromSave ? 'start_save' : a.weekly ? 'start_week' : 'start_chat',
    a.fromSave ? 'research_saves' : 'research_feelings',
    'pick_pain',
    'brand_check',
    a.campaign ? 'plan_brief' : null,
    'plan_ideas',
    'pick_idea',
    'plan_script',
    DESIGN_STEPS.includes(a.format) ? 'pick_brief' : null,
    'pick_understood',
    a.format,
    'pick_approve',
    'post_queue',
    'measure_numbers',
    a.ads ? 'measure_boost' : null,
  ].filter(Boolean);
}

// The steps of a design piece: the visual brief, then built in Figma (no image-generation cost) or made by image
// generation (its cost stop, after "What I understood"). Never a video step, never a script.
export function designSteps(a, route = a.design?.route) {
  const make = route === 'generate' ? ['pick_understood', a.format || 'make_static'] : ['make_figma'];
  return [a.fromSave ? 'start_save' : 'start_chat', 'brand_check', 'pick_brief', ...make, 'pick_approve', 'post_queue', 'measure_numbers'];
}

// The steps that make a design piece: each gets "Write the brief" before it (lib/briefs.js: no static or carousel is
// made before its brief is approved). Its brief stop goes before "What I understood".
export const DESIGN_STEPS = ['make_static', 'make_carousel', 'make_figma'];
export function withBrief(kinds) {
  const out = [];
  for (const k of kinds) {
    if (k === 'pick_brief' && out.includes('pick_brief')) continue;
    if (DESIGN_STEPS.includes(k) && !out.includes('pick_brief')) {
      const u = out.lastIndexOf('pick_understood');
      if (u >= 0 && u === out.length - 1) out.splice(u, 0, 'pick_brief'); else out.push('pick_brief');
    }
    out.push(k);
  }
  return out.some(k => DESIGN_STEPS.includes(k)) ? out : out.filter(k => k !== 'pick_brief');
}

// No paid step without "What I understood" before it (C34): the step goes in right before the first paid step of a list.
// A design step also gets its brief stop (withBrief).
export function withUnderstood(kinds) {
  const out = [];
  for (const k of withBrief(kinds)) {
    if (kindOf(k)?.usd && !out.includes('pick_understood')) out.push('pick_understood');
    if (k === 'pick_understood' && out.includes('pick_understood')) continue;
    out.push(k);
  }
  // a "What I understood" with no paid step after it asks for nothing: it goes
  return out.some(k => kindOf(k)?.usd) ? out : out.filter(k => k !== 'pick_understood');
}

// The same rule on a graph from the canvas: every paid step gets a "What I understood" upstream; the edges into the paid
// step go into it instead. Idempotent.
// A design step on a graph (from the canvas, or redrawn when "What I understood" changed the format) gets "Write the
// brief" right before it when none is upstream. Idempotent.
export function ensureBrief(nodes, edges) {
  const ns = [...nodes], es = [...edges];
  const has = (id, seen = new Set()) => es.filter(e => e.to === id).some(e => {
    if (seen.has(e.from)) return false;
    seen.add(e.from);
    return ns.find(n => n.id === e.from)?.kind === 'pick_brief' || has(e.from, seen);
  });
  for (const d of nodes) {
    if (!DESIGN_STEPS.includes(d.kind) || has(d.id)) continue;
    // "What I understood" stays right before the paid step: the brief goes before it when it is the one step there and
    // not answered yet (an answered one already let the plan on: then the brief goes right before the paid step)
    const into = es.filter(e => e.to === d.id), u = into.length === 1 ? ns.find(x => x.id === into[0].from && x.kind === 'pick_understood' && (!x.state || x.state === 'idle')) : null;
    const n = u || d;
    let id = `b${d.id}`.slice(0, 24);
    for (let i = 2; ns.some(x => x.id === id); i++) id = `b${i}${n.id}`.slice(0, 24);
    ns.push({ id, kind: 'pick_brief', x: n.x, y: Math.max(0, (n.y || 0) - 60),
      ...(n.cx !== undefined ? { cx: n.cx, cy: Math.max(0, (n.cy || 0) - 60) } : {}), state: 'idle', out: null, note: '' });
    for (const e of es) if (e.to === n.id) e.to = id;
    let eid = `e${id}`.slice(0, 24);
    for (let i = 2; es.some(x => x.id === eid); i++) eid = `e${i}${id}`.slice(0, 24);
    es.push({ id: eid, from: id, to: n.id });
  }
  return { nodes: ns, edges: es.map(e => ({ ...e })) };
}

export function ensureUnderstood(nodes, edges) {
  const ns = [...nodes], es = [...edges];
  const has = (id, seen = new Set()) => es.filter(e => e.to === id).some(e => {
    if (seen.has(e.from)) return false;
    seen.add(e.from);
    return ns.find(n => n.id === e.from)?.kind === 'pick_understood' || has(e.from, seen);
  });
  for (const n of nodes) {
    if (!kindOf(n.kind)?.usd || has(n.id)) continue;
    let id = `u${n.id}`.slice(0, 24);
    for (let i = 2; ns.some(x => x.id === id); i++) id = `u${i}${n.id}`.slice(0, 24);
    ns.push({ id, kind: 'pick_understood', x: n.x, y: Math.max(0, (n.y || 0) - 60),
      ...(n.cx !== undefined ? { cx: n.cx, cy: Math.max(0, (n.cy || 0) - 60) } : {}), state: 'idle', out: null, note: '' });
    for (const e of es) if (e.to === n.id) e.to = id;
    let eid = `e${id}`.slice(0, 24);
    for (let i = 2; es.some(x => x.id === eid); i++) eid = `e${i}${id}`.slice(0, 24);
    es.push({ id: eid, from: id, to: n.id });
  }
  return { nodes: ns, edges: es.map(e => ({ ...e })) };
}

// A chain of steps placed one under the other, each joined to the next.
// A step is a kind ('make_video') or a typed step ({ kind: 'read_doc', params: { attachment: 'A2' } }, Start 7a).
export function chain(kinds, { x = 0, gap = 120 } = {}) {
  const nodes = kinds.map((k, i) => ({ id: `n${i + 1}`, kind: k?.kind || k, ...(k?.params ? { params: k.params } : {}), x, y: i * gap, state: 'idle', out: null, note: '' }));
  const edges = nodes.slice(1).map((n, i) => ({ id: `e${i + 1}`, from: nodes[i].id, to: n.id }));
  return { nodes, edges };
}

// What Vetto says when it does not know what to make: which pieces, or plainly that it does not make the thing asked.
export function question(ask, picked = null) {
  const a = readAsk(ask, picked);
  if (a.format) return null;
  // a logo is a design piece: built in Figma from a visual brief, never "not made" (lib/talk.js designRoute, 10 Dec 2026)
  if (a.notMade === 'a logo') return 'A logo gets no plan of posts: it is built in Figma from a visual brief, by Claude with brand-design or the Vetto Figma plugin, with no image-generation cost. Do you want videos, carousels, statics or character clips about it?';
  return a.notMade
    ? `Vetto does not make ${a.notMade} yet. It makes videos, carousels, statics and character clips. Do you want some of those, about it?`
    : 'What should Vetto make for this: videos, carousels, statics or character clips?';
}

// A design plan's name is a clean title, "A Figma post (one static)" (staging, Toqi, flow 22: the talk's answers were
// glued after the ask); how it is made (Figma not connected) is the step's state, never the title. full: everything said.
const COUNT_WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const DESIGN_NOUN = { static: ['static', 'statics'], poster: ['poster', 'posters'], carousel: ['carousel', 'carousels'], logo: ['logo', 'logos'] };
export function designTitle(ask, full = ask) {
  const a = readAsk(full), d = a.design;
  if (!d?.piece) return null;
  const first = String(ask || '').toLowerCase(), n = a.counted ? a.count : 1;
  const [one, many] = DESIGN_NOUN[d.piece];
  const post = /\bposts?\b/.test(first) && d.piece !== 'logo';
  const noun = post ? (n === 1 ? 'post' : 'posts') : n === 1 ? one : many;
  const lead = `${n === 1 ? 'A' : COUNT_WORDS[n] || n}${d.route === 'figma' ? ' Figma' : ''} ${noun}`;   // every noun here starts with a consonant
  const title = `${lead[0].toUpperCase()}${lead.slice(1)}${post ? ` (${COUNT_WORDS[n] || n} ${n === 1 ? one : many})` : ''}`;
  return title.slice(0, NAME_MAX);
}
export function nameFor(ask, picked = null, full = null) {
  const design = designTitle(String(ask || '').split('\n')[0], full || ask);
  if (design) return design;
  const a = readAsk(ask, picked);
  const what = { make_video: 'videos', make_carousel: 'carousels', make_static: 'statics', make_character: 'character clips' }[a.format];
  const first = String(ask || '').trim().replace(/\s+/g, ' ');
  return (first.length > 3 ? first : `${a.count} ${what}`).slice(0, NAME_MAX);
}

// ---------------------------------------------------------------- reading and writing
const out = f => f && { ...f, nodes: json(f.nodes, []), edges: json(f.edges, []), rules: { ...RULE_DEFAULTS, ...json(f.rules, {}) } };
export const get = id => out(one('SELECT * FROM flows WHERE id = ? AND brand_id = ? AND deleted_at IS NULL', Number(id), B()));
export const list = () => all('SELECT * FROM flows WHERE brand_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 50', B()).map(out);

// What Vetto understood from an ask, before anything is made: the steps it would draw, how many times it would stop
// for a pick, and what the paid steps would cost. Plain words only, nothing is called.
export function preview(ask, picked = null) {
  const a = readAsk(ask, picked);
  if (!a.format) return { name: nameFor(ask), count: a.count, known: false, say: question(ask), notMade: a.notMade, steps: [], picks: 0, usd: 0 };
  const kinds = stepsFor(ask, picked);
  const usd = kinds.reduce((s, k) => s + stepUsd(k, a.count, a.length || DEFAULT_LENGTH), 0);
  return { name: nameFor(ask), count: a.count, length: a.length, steps: kinds.map(k => ({ kind: k, label: CATALOG[k].label, space: CATALOG[k].space })),
    picks: kinds.filter(k => CATALOG[k].pick).length, usd: r2(usd), known: true };
}

export function setRules(id, rules) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  const next = { ...f.rules, ...(typeof rules?.email === 'boolean' ? { email: rules.email } : {}) };
  run('UPDATE flows SET rules = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(next), f.id, B());
  return get(f.id);
}

export function create({ name, ask = '', origin = 'scratch', userId = null, format = null }) {
  // From scratch is an empty plan (25 Nov 2026, his note: a first step "You ask in chat" made no sense when nobody
  // asked anything); the person adds the first step on the Plan.
  // From chat, only once Vetto knows what to make (the route asks first, see question()).
  if (origin === 'chat' && !readAsk(ask, format).format) throw new Error(question(ask, format));
  const graph = origin === 'chat' ? chain(stepsFor(ask, format)) : { nodes: [], edges: [] };
  const r = run('INSERT INTO flows (brand_id, name, ask, origin, nodes, edges, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', B(),
    String(name || (origin === 'chat' ? nameFor(ask) : 'New flow')).trim().slice(0, NAME_MAX) || 'New flow',
    String(ask).trim().slice(0, ASK_MAX), origin === 'chat' ? 'chat' : 'scratch', JSON.stringify(graph.nodes), JSON.stringify(graph.edges), userId);
  return get(r.lastInsertRowid);
}

// A plan from the way the person picked in the talk (lib/talk.js pick): its steps were checked there; drawn only now.
// A plan in lanes (Start 7b, PLAN.md 3.1): "research, then videos" (C64) is two lanes, the second waiting for the first.
// lanes: [{ steps, after }], after the index of the lane it waits for (its last step joins this lane's first), or null
// for a lane that starts from the start step with the others. Only lane 0 has the start; each lane is laid out in its
// own column. The graph meets checkPlan like any other.
export const LANES_MAX = 3;
export function laned(lanes, { gap = 120, width = 300 } = {}) {
  const nodes = [], edges = [];
  const firsts = [], lasts = [];
  lanes.slice(0, LANES_MAX).forEach((lane, li) => {
    const steps = (lane.steps || []).filter(k => kindOf(k?.kind || k) && (li === 0 || !kindOf(k?.kind || k).start));
    const ids = steps.map((k, i) => {
      const id = `l${li + 1}n${i + 1}`;
      nodes.push({ id, kind: k?.kind || k, ...(k?.params ? { params: k.params } : {}), x: li * width, y: i * gap, state: 'idle', out: null, note: '' });
      if (i) edges.push({ id: `e${id}`, from: `l${li + 1}n${i}`, to: id });
      return id;
    });
    firsts.push(ids[0] || null); lasts.push(ids.at(-1) || null);
  });
  lanes.slice(1, LANES_MAX).forEach((lane, j) => {
    const li = j + 1;
    if (!firsts[li]) return;
    const from = Number.isInteger(lane.after) && lane.after < li && lasts[lane.after] ? lasts[lane.after] : firsts[0];
    if (from) edges.push({ id: `j${li + 1}`, from, to: firsts[li] });
  });
  return { nodes, edges };
}

// talkId: the talk it comes from, whose attachments its steps may read. Its graph meets checkPlan like any other.
// lanes: a way drawn in lanes (laned); kinds: a way in one line.
export function createPlan({ name, ask = '', kinds = [], lanes = null, count = null, userId = null, talkId = null }) {
  const steps = kinds.filter(k => kindOf(k?.kind || k));
  if (!steps.length && !lanes?.length) throw new Error('That way has no steps.');
  // the way in one line: checked, then laid out again in the order it runs (the stops checkPlan put in, in their place);
  // a way in lanes keeps its lanes
  const graph = lanes?.length ? checkPlan(...Object.values(laned(lanes)), { talkId, ask })
    : chain(ordered(checkPlan(...Object.values(chain(steps.slice(0, NODES_MAX))), { talkId, ask })).map(n => ({ kind: n.kind, ...(n.params ? { params: n.params } : {}) })));
  if (!graph.nodes.length) throw new Error('That way has no steps.');
  const n = Number.isFinite(Number(count)) && Number(count) > 0 ? Math.min(Math.round(Number(count)), 10) : null;
  const r = run('INSERT INTO flows (brand_id, name, ask, origin, nodes, edges, created_by, count, talk_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', B(),
    String(name || 'New flow').trim().slice(0, NAME_MAX) || 'New flow', String(ask).trim().slice(0, ASK_MAX), 'chat',
    JSON.stringify(graph.nodes), JSON.stringify(graph.edges), userId, n, talkId ? Number(talkId) : null);
  return get(r.lastInsertRowid);
}

// A graph from the canvas, checked: known steps, ids that exist, at most one edge per pair, no loop, no edge into a start.
// Since Start 7a the rules of a plan are checkPlan's: clean is its name for the canvas.
export const clean = (nodes, edges, opts = {}) => checkPlan(nodes, edges, opts);
function structure(nodes, edges) {
  if (!Array.isArray(nodes) || !Array.isArray(edges)) throw new Error('The flow did not arrive whole. Reload the page.');
  if (nodes.length > NODES_MAX) throw new Error(`A flow holds at most ${NODES_MAX} steps.`);
  const ns = nodes.filter(n => n && kindOf(n.kind) && /^[\w-]{1,24}$/.test(String(n.id)))
    .map(n => ({ id: String(n.id), kind: n.kind, x: Math.round(Number(n.x) || 0), y: Math.round(Number(n.y) || 0),
      // its place on the Plan canvas (public/plan.js), apart from x, y of the Flow row; absent until the canvas sets it
      ...(Number.isFinite(Number(n.cx)) && n.cx !== null && n.cx !== '' ? { cx: Math.max(0, Math.round(Number(n.cx))), cy: Math.max(0, Math.round(Number(n.cy) || 0)) } : {}),
      ...(n.params && typeof n.params === 'object' && !Array.isArray(n.params) ? { params: n.params } : {}),
      state: ['idle', 'done', 'waiting', 'cost', 'skipped'].includes(n.state) ? n.state : 'idle', out: n.out ?? null,
      note: String(n.note || '').slice(0, 400) }));
  const ids = new Set(ns.map(n => n.id));
  const seen = new Set();
  const es = [];
  for (const e of edges) {
    const from = String(e?.from), to = String(e?.to), key = `${from}>${to}`;
    if (!ids.has(from) || !ids.has(to) || from === to || seen.has(key)) continue;
    if (kindOf(ns.find(n => n.id === to).kind).start) continue;
    if (reaches(es, to, from)) continue; // it would close a loop
    seen.add(key);
    es.push({ id: /^[\w-]{1,24}$/.test(String(e.id)) ? String(e.id) : `e${es.length + 1}`, from, to });
  }
  return { nodes: ns, edges: es };
}

// ---------------------------------------------------------------- checkPlan: one set of rules (Start 7a, PLAN.md 3.4)
// The one check of a plan, in the three places a plan changes or runs: when the talk draws a way (lib/talk.js
// cleanSteps), when the canvas, the API or the MCP saves (save), and when a step is about to run (advance). So a plan
// changed by hand meets the same rules as one Vetto drew:
//   1. only catalog kinds, valid params; an attachment named in params is this talk's, at this brand, of the right kind;
//   2. what a step needs is upstream (needs): a missing approval, consent or why goes in right before it; a design step
//      gets its brief, a paid step its "What I understood" (C34);
//   3. a stop that was in the plan (KEPT) is not taken away while the step that needs it stays: refused, with the reason;
//   4. at most NODES_MAX steps. What Vetto does not make has no kind, so it never becomes a step.
// Paid steps still stop at their cost (advance), the way's total is said against the cap (overCap), nothing posts from
// a plan (post_queue only adds to To post), and spend.guard still runs at the paid call itself.
// opts: talkId (whose attachments), ask (the plan's words: a why said there counts, C31), was (the plan before this
// change, for rule 3), drop (the talk: a step with bad params is left out instead of refused).
export class PlanError extends Error { constructor(m) { super(m); this.name = 'PlanError'; this.status = 400; } }
export function checkPlan(nodes, edges, { talkId = null, ask = '', was = null, drop = false } = {}) {
  let g = structure(nodes, edges);
  for (const n of [...g.nodes]) {
    try { const p = paramsOf(n, talkId); if (p) n.params = p; else delete n.params; } catch (e) {
      if (!drop || !(e instanceof PlanError)) throw e;
      g = without(g, n.id);
    }
  }
  if (was) keptStops(was, g);
  g = ensureNeeds(g.nodes, g.edges, { talkId, ask });
  const g0 = ensureBrief(g.nodes, g.edges);   // a design step gets its brief stop, then "What I understood"
  g = ensureUnderstood(g0.nodes, g0.edges);
  if (g.nodes.length > NODES_MAX) throw new PlanError(`A flow holds at most ${NODES_MAX} steps, with the stops each step needs.`);
  return g;
}

// A step taken out, the steps around it joined.
function without(g, id) {
  const ins = g.edges.filter(e => e.to === id).map(e => e.from), outs = g.edges.filter(e => e.from === id).map(e => e.to);
  const edges = g.edges.filter(e => e.from !== id && e.to !== id);
  for (const a of ins) for (const b of outs) if (!edges.some(e => e.from === a && e.to === b)) edges.push({ id: freeId(edges, `e${a}${b}`), from: a, to: b });
  return { nodes: g.nodes.filter(n => n.id !== id), edges };
}
const freeId = (xs, base) => { let id = base.slice(0, 24); for (let i = 2; xs.some(x => x.id === id); i++) id = `${base.slice(0, 20)}${i}`; return id; };

// A step's params, checked against its kind's schema. Unknown keys go; a required one missing, or a wrong one, is refused
// in words the person can act on.
const PAGES_RE = /^\s*\d{1,4}(\s*-\s*\d{1,4})?(\s*,\s*\d{1,4}(\s*-\s*\d{1,4})?){0,9}\s*$/;
// One typed step checked on its own (the talk, before a way is shown): the step with its params cleaned, or null.
export function stepOk(step, talkId = null) {
  const kind = step?.kind || step;
  if (!kindOf(kind)) return null;
  if (!kindOf(kind).params) return typeof step === 'string' ? kind : { kind };
  try { const p = paramsOf({ kind, params: step?.params || {} }, talkId); return { kind, ...(p ? { params: p } : {}) }; } catch (e) { if (e instanceof PlanError) return null; throw e; }
}
function paramsOf(n, talkId) {
  const k = kindOf(n.kind), schema = k.params;
  if (!schema) return null;
  const given = n.params || {}, out = {};
  for (const [key, rule] of Object.entries(schema)) {
    const v = given[key];
    if (v === undefined || v === null || v === '') {
      if (rule.required) throw new PlanError(`${k.label}: it needs ${PARAM_WORDS[rule.type]}.`);
      continue;
    }
    out[key] = paramValue(k, key, rule, v, talkId);
  }
  return out;
}
const PARAM_WORDS = { attachment: 'the file it reads (A1, A2…)', url: 'the address of the site', figma: 'the Figma link', save: 'the saved post', pages: 'the pages', text: 'some words', list: 'a list', bool: 'yes or no' };
function paramValue(k, key, rule, v, talkId) {
  const bad = why => new PlanError(`${k.label}: ${why}`);
  if (rule.type === 'attachment') {
    const r = String(v).trim().toUpperCase();
    if (!/^A\d{1,3}$/.test(r)) throw bad(`${clip(v)} is not a file of the talk (A1, A2…).`);
    if (!talkId) throw bad(`this plan comes from no talk, so it has no ${r}.`);
    const a = att.byRef(talkId, r);   // this talk, this brand (lib/attachments.js reads under B())
    if (!a) throw bad(`there is no ${r} in this talk.`);
    if (!rule.of.includes(a.kind)) throw bad(`${r} is a ${a.kind === 'image' ? 'picture' : a.kind}, not ${rule.of.includes('image') ? 'a picture' : 'a PDF or document'}.`);
    return r;
  }
  if (rule.type === 'url' || rule.type === 'figma') {
    let u = null;
    try { u = new URL(String(v).trim()); } catch { /* below */ }
    if (!u || !['http:', 'https:'].includes(u.protocol) || String(v).length > 500) throw bad(`${clip(v)} is not a web address.`);
    if (rule.type === 'figma' && !/(^|\.)figma\.com$/i.test(u.hostname)) throw bad(`${clip(v)} is not a Figma link.`);
    return u.toString();
  }
  if (rule.type === 'save') {
    const id = Number(v);
    const row = Number.isInteger(id) && id > 0 ? one('SELECT id FROM radar_items WHERE id = ? AND brand_id = ?', id, B()) : null;
    if (!row) throw bad(`there is no save #${clip(v)} at this brand.`);
    return id;
  }
  if (rule.type === 'pages') { if (!PAGES_RE.test(String(v))) throw bad(`${clip(v)} is not a list of pages (1-10, 12).`); return String(v).replace(/\s+/g, ''); }
  if (rule.type === 'bool') return v === true || v === 'true' || v === 1 || v === '1';
  if (rule.type === 'list') {
    if (!Array.isArray(v)) throw bad(`${key} is a list.`);
    return v.map(x => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 20);
  }
  return String(v).replace(/\s+/g, ' ').trim().slice(0, 400);
}
const clip = v => { const t = String(v); return t.length > 40 ? `${t.slice(0, 40)}…` : t; };

// Rule 3: a stop that was in the plan stays while a step that needed it stays (PLAN.md 3.5, C80).
function keptStops(was, g) {
  const ids = new Set(g.nodes.map(n => n.id));
  const wf = { nodes: was.nodes || [], edges: was.edges || [] };
  const needed = (stop, d) => (stop === 'pick_approve' && d.kind === 'post_queue') || (stop === 'pick_understood' && kindOf(d.kind)?.usd)
    || (stop === 'pick_brief' && DESIGN_STEPS.includes(d.kind)) || (stop === 'consent' && kindOf(d.kind)?.group === 'make');
  for (const x of wf.nodes) {
    if (!KEPT[x.kind] || ids.has(x.id)) continue;
    if (downstream(wf, x.id).some(d => ids.has(d.id) && needed(x.kind, d))) throw new PlanError(KEPT[x.kind]);
  }
}

// Rule 2: each step's needs (CATALOG[kind].needs), put in right before it when missing upstream.
const ancestors = (es, ns, id) => {
  const seen = new Set(), stack = [id], out = [];
  while (stack.length) { const x = stack.pop(); for (const e of es) if (e.to === x && !seen.has(e.from)) { seen.add(e.from); stack.push(e.from); const n = ns.find(y => y.id === e.from); if (n) out.push(n); } }
  return out;
};
// A why said with the link (C31): "make one like this, for the sound" needs no "Why this reference?".
const WHY_WORDS = /\bbecause\b|\bfor (its|the)\b|\bthe (sound|song|music|hook|edit|cut|format|trend|words|look|colou?rs?|joke)\b|\bi like\b|pentru c[ăa]|fiindc[ăa]|sunetul|muzica|trendul|formatul/i;
export const saidWhy = text => WHY_WORDS.test(String(text || '').replace(/https?:\/\/\S+/g, ' '));
function shows(n, talkId) {
  if (n.kind !== 'read_image') return false;
  if (n.params?.person === true) return true;
  try { return Boolean(talkId && n.params?.attachment && att.byRef(talkId, n.params.attachment)?.read?.person); } catch { return false; }
}
function applies(when, ups, { talkId, ask }) {
  if (!when) return true;
  if (when === 'saved_post') return ups.some(u => u.kind === 'start_save' || u.kind === 'read_post') && !ups.some(u => u.params?.why) && !saidWhy(ask);
  if (when === 'person') return ups.some(u => shows(u, talkId));
  if (when === 'reference') return ups.some(u => ['read_image', 'read_post', 'start_save'].includes(u.kind));
  return false;
}
function ensureNeeds(nodes, edges, ctx) {
  const ns = [...nodes], es = edges.map(e => ({ ...e }));
  for (const n of nodes) {
    for (const need of kindOf(n.kind)?.needs || []) {
      const ups = ancestors(es, ns, n.id);
      if (!applies(need.when, ups, ctx) || ups.some(u => u.kind === need.kind)) continue;
      putBefore(ns, es, n, need.kind);
    }
  }
  return { nodes: ns, edges: es };
}
// A new step right before n: the edges into n go into it, and it into n.
function putBefore(ns, es, n, kind) {
  const id = freeId(ns, `${kind[0]}${n.id}`);
  ns.push({ id, kind, x: n.x, y: Math.max(0, (n.y || 0) - 60),
    ...(n.cx !== undefined ? { cx: n.cx, cy: Math.max(0, (n.cy || 0) - 60) } : {}), state: 'idle', out: null, note: '' });
  for (const e of es) if (e.to === n.id) e.to = id;
  es.push({ id: freeId(es, `e${id}`), from: id, to: n.id });
}

// The steps of a graph in the order they run (ties in the order they were listed): the talk shows a way this way.
export function ordered(g) {
  const left = new Map(g.nodes.map(n => [n.id, g.edges.filter(e => e.to === n.id).length])), out = [];
  const queue = g.nodes.filter(n => !left.get(n.id));
  while (queue.length) {
    const n = queue.shift();
    out.push(n);
    for (const e of g.edges.filter(x => x.from === n.id)) {
      left.set(e.to, left.get(e.to) - 1);
      if (!left.get(e.to)) queue.push(g.nodes.find(x => x.id === e.to));
    }
    queue.sort((a, b) => g.nodes.indexOf(a) - g.nodes.indexOf(b));
  }
  return out;
}
// The talk's way: kinds (or typed steps) in, the checked kinds out, in the order they run. A step whose params do not
// hold is left out (the talk drew it; nothing was asked of the person yet).
export function checkKinds(kinds, opts = {}) {
  const steps = kinds.filter(k => kindOf(k?.kind || k)).slice(0, NODES_MAX);
  if (!steps.length) return [];
  return ordered(checkPlan(...Object.values(chain(steps)), { ...opts, drop: true }));
}
// Rule 4: a way over what is left of the content cap is drawn, and says so (its paid steps refuse at the call itself).
export function overCap(usd) {
  try {
    const st = spend.status();
    if (st.limits.cap === null || st.limits.cap === undefined) return null;
    const left = Math.max(0, st.limits.cap - st.month.total);
    return usd > left ? `About ${r2(usd)} USD is over what is left of the content cap (${r2(left)} USD): raise the cap or make fewer.` : null;
  } catch { return null; }
}
function reaches(edges, from, to) {
  const stack = [from], seen = new Set();
  while (stack.length) {
    const x = stack.pop();
    if (x === to) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const e of edges) if (e.from === x) stack.push(e.to);
  }
  return false;
}

// count: how many pieces the plan makes (the param sheet of a make step, Start 8), 1 to 10; absent keeps it.
export function save(id, { name, nodes, edges, count }) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  const g = checkPlan(nodes ?? f.nodes, edges ?? f.edges, { talkId: f.talk_id, ask: f.ask, was: f });
  run(`UPDATE flows SET name = ?, nodes = ?, edges = ?, count = COALESCE(?, count), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
    String(name ?? f.name).trim().slice(0, NAME_MAX) || f.name, JSON.stringify(g.nodes), JSON.stringify(g.edges), countIn(count), f.id, B());
  return get(f.id);
}
const countIn = c => (c === undefined || c === null || c === '' || !Number.isFinite(Number(c)) ? null : Math.min(Math.max(Math.round(Number(c)), 1), 10));

// ---------------------------------------------------------------- a plan seen and changed from anywhere (Start 8, PLAN.md 3.5, 4)
// What the plan costs as drawn: every paid step at the model recommended first, for the plan's pieces.
export function planUsd(f) {
  const a = readAsk(f.ask || '');
  const count = f.count || a.count, length = a.length || DEFAULT_LENGTH;
  return r2((f.nodes || []).reduce((s, n) => s + stepUsd(n.kind, count, length), 0));
}
// One step as the API and the MCP show it: what it is, where it stands, what it waits for.
export function stepView(n) {
  const k = kindOf(n.kind) || {}, o = n.out || {};
  return { id: n.id, kind: n.kind, label: k.label || n.kind, state: n.state, ...(n.params ? { params: n.params } : {}),
    ...(k.usd ? { paid: true } : {}), ...(k.pick ? { stop: true } : {}), ...(KEPT[n.kind] ? { kept: KEPT[n.kind] } : {}),
    ...(o.text ? { says: o.text } : {}), ...(o.items?.length ? { options: o.items.map(it => it.title) } : {}),
    ...(o.picked ? { picked: o.picked } : {}), ...(o.usd !== undefined ? { usd: o.usd } : {}),
    ...(o.models?.length ? { models: o.models.map(m => ({ key: m.key, label: m.label, usd: m.usd, best: m.best })) } : {}),
    ...(o.piece ? { piece: { code: o.piece.code, link: o.piece.link || null } } : {}) };
}
export function planView(f) {
  const usd = planUsd(f);
  return { id: f.id, name: f.name, ask: f.ask, status: f.status, count: f.count || readAsk(f.ask || '').count, talk: f.talk_id ?? null,
    path: `/flows/${f.id}`, base: f.updated_at, usd, over: overCap(usd),
    steps: ordered(f).map(stepView), edges: f.edges.map(e => ({ from: e.from, to: e.to })),
    waiting: f.nodes.filter(n => n.state === 'waiting' || n.state === 'cost').map(n => n.id) };
}
// The steps a plan may take, with their params (what vetto_plan_edit may add).
export const addable = () => Object.entries(CATALOG).filter(([, k]) => !k.start)
  .map(([kind, k]) => ({ kind, label: k.label, ...(k.params ? { params: Object.fromEntries(Object.entries(k.params).map(([p, r]) => [p, `${r.type}${r.required ? ', required' : ''}`])) } : {}) }));

// A change by parts (the API and the MCP; the canvas saves the whole graph): steps added (after a step, or at the end),
// steps taken out (the ones around them joined), params set, the pieces counted. Through checkPlan, as every save: a
// stop the plan keeps is refused with its reason (C80). A step that already ran is not taken out or changed.
export function edit(id, { add = [], remove: out = [], params = {}, count } = {}) {
  const f = get(id);
  if (!f) return null;
  let g = { nodes: f.nodes.map(n => ({ ...n })), edges: f.edges.map(e => ({ ...e })) };
  const node = nid => { const n = g.nodes.find(x => x.id === String(nid)); if (!n) throw new PlanError(`There is no step ${clip(nid)} in this plan.`); return n; };
  const ran = n => { if (n.state === 'done') throw new PlanError(`${kindOf(n.kind).label} already ran: it stays as it is.`); };
  for (const nid of [].concat(out || [])) { const n = node(nid); ran(n); g = without(g, n.id); }
  for (const [nid, p] of Object.entries(params || {})) {
    const n = node(nid); ran(n);
    if (!kindOf(n.kind).params) throw new PlanError(`${kindOf(n.kind).label} takes no settings.`);
    n.params = p && typeof p === 'object' && !Array.isArray(p) ? { ...(n.params || {}), ...p } : {};
  }
  for (const a of [].concat(add || [])) {
    const kind = a?.kind || a;
    if (!kindOf(kind) || kindOf(kind).start) throw new PlanError(`There is no step called ${clip(kind)} to add (vetto_plan lists them).`);
    g = addAfter(g, kind, a?.after ? node(a.after).id : null, a?.params);
  }
  return save(f.id, { nodes: g.nodes, edges: g.edges, count });
}
// A new step after one (it takes that step's lines out), or after the last step that runs.
function addAfter(g, kind, after = null, params = null) {
  const at = after ? g.nodes.find(n => n.id === after) : ordered(g).at(-1);
  const n = { id: freeId(g.nodes, `n${g.nodes.length + 1}`), kind, x: at ? at.x + 280 : 0, y: at ? at.y : 0, state: 'idle', out: null, note: '',
    ...(params && typeof params === 'object' ? { params } : {}) };
  const edges = g.edges.map(e => ({ ...e }));
  if (at) {
    const outs = edges.filter(e => e.from === at.id);
    const kept = edges.filter(e => e.from !== at.id);
    kept.push({ id: freeId(kept, `e${at.id}${n.id}`), from: at.id, to: n.id });
    for (const e of outs) kept.push({ id: freeId(kept, `e${n.id}${e.to}`), from: n.id, to: e.to });
    return { nodes: [...g.nodes, n], edges: kept };
  }
  return { nodes: [...g.nodes, n], edges };
}

// ---------------------------------------------------------------- a change in words (Start 8, PLAN.md 3.5, C81)
// "Drop the videos, make it 5 statics": read by plain words (no paid call), answered as a before/after with the new cost,
// applied only with confirm (the person's yes). base: the plan the before/after was made from (its updated_at): a plan
// that changed since is not changed blindly. What the words do not settle is said, never guessed.
const WORD_KINDS = [
  [/campaign brief/, 'plan_brief'], [/\bboost/, 'measure_boost'], [/\bnumbers\b|\bmeasur/, 'measure_numbers'], [/\bwait/, 'wait_day'],
  [/brand check/, 'brand_check'], [/\bscript|\bhook/, 'plan_script'], [/\bideas?\b/, 'plan_ideas'], [/\bpain/, 'pick_pain'],
  [/feelings|\baudience/, 'research_feelings'], [/\btrends?\b|\bsaves\b/, 'research_saves'], [/winning ads|ads library/, 'research_ads'],
  [/approv|\bveto/, 'pick_approve'], [/to post|\bqueue/, 'post_queue'], [/\bbrief\b/, 'pick_brief'], [/understood/, 'pick_understood'],
  [/consent/, 'consent'], [/\bresearch\b/, 'research_stage'],
  [/\bvideos?\b|tiktoks?|reels?/, 'make_video'], [/statics?\b/, 'make_static'], [/carousels?/, 'make_carousel'], [/\bcharacter/, 'make_character'], [/figma/, 'make_figma'],
];
const PAIRED = { plan_ideas: ['pick_idea'] };   // a step taken out with the one that only picks from it
const kindsIn = phrase => { let t = ` ${phrase} `; const out = []; for (const [re, k] of WORD_KINDS) if (re.test(t)) { out.push(k); t = t.replace(re, ' '); } return out; };
const FORMAT_KINDS = ['make_video', 'make_static', 'make_carousel', 'make_character'];
const VIDEO_ONLY = ['plan_script'];
const DROP_RE = /\b(?:drop|remove|delete|take out|take away|cut|skip|without|no more|scoate|fără|fara)\b([^,.;]*)/g;
const ADD_RE = /\b(?:add|plus|adaugă|adauga)\b([^,.;]*)/g;
const INSTEAD_RE = /\b(?:instead of|in place of|rather than|în loc de|in loc de)\b/;
export function changeInWords(id, text, { confirm = false, base = null } = {}) {
  const f = get(id);
  if (!f) return null;
  const said = String(text || '').trim().slice(0, 400);
  if (!said) throw new PlanError('Say what to change, in your words: make it 5 statics, drop the boost, add a day\'s wait.');
  const t = said.toLowerCase();
  let g = { nodes: f.nodes.map(n => ({ ...n })), edges: f.edges.map(e => ({ ...e })) };
  const did = [];
  const ran = n => { if (n.state === 'done') throw new PlanError(`${kindOf(n.kind).label} already ran: it stays as it is.`); };
  // 1. the format: the words before "instead of" (or all of them) name the new one
  const left = t.split(INSTEAD_RE)[0];
  const said0 = left.match(/\b(?:make it|make them|switch to|change to|turn (?:it|them) into|only|just)\b([^,.;]*)/);
  const asked = said0 ? namedFormat(said0[1]) : INSTEAD_RE.test(t) ? namedFormat(left) : null;
  if (asked) {
    const olds = g.nodes.filter(n => FORMAT_KINDS.includes(n.kind) && n.kind !== asked);
    for (const o of olds) {
      ran(o);
      // a new step in its place (a new id: the stops of the old one are weighed against what is left, rule 3)
      const n = { ...o, id: freeId(g.nodes, `n${g.nodes.length + 1}`), kind: asked, out: null, state: 'idle' };
      g.nodes.push(n);
      for (const e of g.edges) { if (e.from === o.id) e.from = n.id; if (e.to === o.id) e.to = n.id; }
      g.nodes = g.nodes.filter(x => x.id !== o.id);
    }
    const had = g.nodes.some(n => n.kind === asked);
    if (!had) {
      const approve = g.nodes.find(n => n.kind === 'pick_approve');
      g = addAfter(g, asked, approve ? g.edges.find(e => e.to === approve.id)?.from || null : null);
    }
    if (olds.length || !had) did.push(`makes ${FORMAT_LABELS[asked].toLowerCase()}`);
    // a design piece has no hook and script; one that is no longer made needs no brief
    if (DESIGN_STEPS.includes(asked)) for (const n of g.nodes.filter(x => VIDEO_ONLY.includes(x.kind) && x.state !== 'done')) g = without(g, n.id);
    if (!g.nodes.some(n => DESIGN_STEPS.includes(n.kind))) for (const n of g.nodes.filter(x => x.kind === 'pick_brief' && x.state !== 'done')) g = without(g, n.id);
  }
  // 2. how many
  const was = f.count || readAsk(f.ask || '').count;
  const n0 = countOf(t);
  const count = n0 ? Math.min(Math.max(n0, 1), 10) : was;
  if (count !== was) did.push(`${count} pieces`);
  // 3. steps taken out, then steps added
  for (const m of t.matchAll(DROP_RE)) {
    for (const kind of kindsIn(m[1])) {
      if (asked && FORMAT_KINDS.includes(kind)) continue;   // the format above already took care of it
      for (const n of g.nodes.filter(x => x.kind === kind || (PAIRED[kind] || []).includes(x.kind))) { ran(n); g = without(g, n.id); }
      did.push(`without ${kindOf(kind).label.toLowerCase()}`);
    }
  }
  for (const m of t.matchAll(ADD_RE)) {
    for (const kind of kindsIn(m[1])) {
      if (g.nodes.some(n => n.kind === kind)) continue;
      const anchor = ['brand_check', 'research_feelings', 'research_saves', 'research_ads'].includes(kind) ? g.nodes.find(n => kindOf(n.kind).start)?.id
        : kind === 'measure_boost' ? g.nodes.find(n => n.kind === 'measure_numbers')?.id : null;
      g = addAfter(g, kind, anchor || null);
      did.push(`with ${kindOf(kind).label.toLowerCase()}`);
    }
  }
  if (!did.length) throw new PlanError('Vetto saw no change to this plan in those words. Say it like: make it 5 statics instead of videos, drop the boost, add a day\'s wait.');
  // through the same rules as every save: a stop the plan keeps is refused with its reason (C80)
  const after = checkPlan(g.nodes, g.edges, { talkId: f.talk_id, ask: f.ask, was: f });
  const ids0 = new Set(f.nodes.map(n => n.id)), ids1 = new Set(after.nodes.map(n => n.id));
  const label = n => kindOf(n.kind).label;
  const usd0 = planUsd(f), usd1 = planUsd({ ...f, nodes: after.nodes, count });
  const added = after.nodes.filter(n => !ids0.has(n.id)).map(label), removed = f.nodes.filter(n => !ids1.has(n.id)).map(label);
  const out = { before: ordered(f).map(stepView), after: ordered(after).map(stepView), added, removed,
    count: { before: was, after: count }, usd: { before: usd0, after: usd1 }, over: overCap(usd1), base: f.updated_at, words: said,
    line: `Before: ${f.nodes.length} steps, about ${usd0.toFixed(2)} USD. After: ${after.nodes.length} steps, about ${usd1.toFixed(2)} USD.`
      + `${added.length ? ` Adds: ${added.join(', ')}.` : ''}${removed.length ? ` Takes out: ${removed.join(', ')}.` : ''}${count !== was ? ` Pieces: ${was} → ${count}.` : ''}` };
  if (!confirm) return { ...out, applied: false, line: `${out.line} It changes only on your yes.` };
  if (base && String(base) !== String(f.updated_at)) throw new PlanError('The plan changed since that before/after: ask for the change again.');
  run('UPDATE flows SET nodes = ?, edges = ?, count = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?',
    JSON.stringify(after.nodes), JSON.stringify(after.edges), count, f.id, B());
  return { ...out, applied: true, base: get(f.id).updated_at, line: `${out.line} Changed.` };
}

export function remove(id) {
  run('UPDATE flows SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', Number(id), B());
}

// ---------------------------------------------------------------- running
// A step is ready when every step before it is done (or skipped). Steps with nothing before them other than a start
// are ready at once. A flow is "running" until every step is done, "waiting" when a person must act.
const before = (f, id) => f.edges.filter(e => e.to === id).map(e => f.nodes.find(n => n.id === e.from)).filter(Boolean);
const finished = n => n.state === 'done' || n.state === 'skipped';
// The nearest output upstream that a step reads: a picked option, else the last list.
function upstream(f, id, test) {
  const seen = new Set(), queue = [...before(f, id)];
  while (queue.length) {
    const n = queue.shift();
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    if (n.out && test(n)) return n;
    queue.push(...before(f, n.id));
  }
  return null;
}
// The brief stop (pick_brief): the plan has no piece yet, so the stop says what comes first and asks for a yes or a stop.
const BRIEF_TEXT = 'Before any static or carousel is made, its brief is written and approved: Vetto asks one question at a time (purpose, look, at least 3 references you pick, the blocks and the words), then your yes in your words. It is done on each piece\'s sheet on Studio → Batches, or in Claude with vetto_piece_brief. Vetto makes no web pages yet.';
const BRIEF_ITEMS = [{ title: 'Yes: each piece gets its brief first', why: 'Nothing is made before its brief is approved.' }, { title: 'No, stop here' }];
const OWN_ITEMS = ['pick_approve', 'pick_understood', 'pick_brief', 'consent', 'look_propose', 'ask_why', 'research_stage']; // a yes, a no or a reason, never content
const pickedText = (f, id) => upstream(f, id, n => n.out?.picked && !OWN_ITEMS.includes(n.kind))?.out.picked || '';
const optionsFor = (f, id) => upstream(f, id, n => !OWN_ITEMS.includes(n.kind) && Array.isArray(n.out?.items) && n.out.items.length)?.out.items || [];

// What Vetto already knows, for research. Real rows where they exist; an honest empty list where they do not.
function research(kind) {
  if (kind === 'research_feelings') {
    return all(`SELECT label, summary FROM tensions WHERE brand_id = ? ORDER BY strength DESC, id DESC LIMIT 5`, B()).map(t => ({ title: t.label, why: t.summary || '' }));
  }
  if (kind === 'research_saves') {
    return all(`SELECT COALESCE(NULLIF(title, ''), url) title, COALESCE(why, mechanism, '') why FROM radar_items WHERE brand_id = ? ORDER BY id DESC LIMIT 5`, B())
      .map(r => ({ title: String(r.title).slice(0, 120), why: String(r.why).slice(0, 200) }));
  }
  return [];
}
const safeResearch = kind => { try { return research(kind); } catch { return []; } };

function ideas(f, id) {
  const pain = pickedText(f, id) || f.ask || 'the pain point';
  return [
    { title: `The confession: “${pain}”, said straight to camera`, why: 'One person, one take, native text.' },
    { title: `The group chat: ${pain}, as a chat that goes wrong`, why: 'A screen recording, the joke in the last message.' },
    { title: `The remix: a trend we saved, turned to ${pain}`, why: 'A known format, our twist in the first second.' },
  ];
}

// ---------------------------------------------------------------- reading steps and their stops (Start 7a, PLAN.md 3.2)
// A plan does not call Claude by itself (this prototype's honesty, top of the file): a reading step says what was read
// in the talk (the attachment's own record, lib/attachments.js) or the save (Radar), and plainly what is not read yet.
const researchApproved = () => { try { return Boolean(one(`SELECT 1 AS ok FROM brand_stages WHERE brand_id = ? AND stage = 'research' AND status = 'approved' LIMIT 1`, B())); } catch { return false; } };
const RESEARCH_WAIT = 'The research stage is done in the test file, in two directions, with its own estimate and its own yes there. The steps after this one wait until it is approved.';
const RESEARCH_TEXT = 'Research is the test file\'s first stage, in two directions (market and brand; culture and audience). It shows its own estimate and spends only after a yes there.';
function readOut(f, n) {
  const p = n.params || {};
  if (n.kind === 'read_image' || n.kind === 'read_doc') {
    const a = f.talk_id && p.attachment ? att.byRef(f.talk_id, p.attachment) : null;
    if (!a) return { text: `${p.attachment || 'The file'} is gone from the talk: nothing to read.` };
    if (a.status === 'read' && a.read && Array.isArray(a.read.facts)) {
      // a document's facts, each with its place, and its number for keep_facts (Start PR 4: only a kept fact is known)
      const r = a.read, src = r.source || `${a.ref}, ${a.name}`;
      const facts = r.facts.map((x, i) => ({ title: x.text, source: [src, x.where].filter(Boolean).join(', '), ref: a.ref, n: i + 1 }));
      return { ref: a.ref, facts, person: r.person === true, text: `${a.ref} read: ${r.about || `${facts.length} facts`}${r.pages ? ` (pages ${r.pages})` : ''}.` };
    }
    if (a.status === 'read' && a.read) {
      const r = a.read, facts = [r.shows, r.text].filter(Boolean).map(t => ({ title: t, source: r.source || `${a.ref}, ${a.name}` }));
      return { ref: a.ref, facts, person: r.person === true, text: `${a.ref} read: ${r.shows || r.text || 'nothing said about it'}${p.pages ? ` (pages ${p.pages})` : ''}.` };
    }
    return { ref: a.ref, facts: [], text: `${a.ref} (${a.name}) is not read yet. It is read in the talk with Claude, under the content cap and with no stop: send a message there.` };
  }
  if (n.kind === 'read_post') {
    const r = one(`SELECT id, COALESCE(NULLIF(title, ''), url) title, COALESCE(why, mechanism, '') why FROM radar_items WHERE id = ? AND brand_id = ?`, p.save, B());
    if (!r) return { text: `Save #${p.save} is gone: nothing to read.` };
    return { save: r.id, facts: r.why ? [{ title: String(r.why).slice(0, 200), source: `Save #${r.id}` }] : [],
      text: `Save #${r.id}: ${String(r.title).slice(0, 120)}.${r.why ? ` ${String(r.why).slice(0, 200)}` : ` Its analysis is made in Radar after a yes to its estimate (about ${analysisUsd().toFixed(2)} USD, under the content cap): tap Analyze on its page.`}` };
  }
  if (n.kind === 'read_site') return { text: `${p.url} is not read yet: reading sites from a plan comes with its own build. Nothing was fetched.` };
  if (n.kind === 'read_figma') return { text: 'Reading Figma needs the brand\'s own Figma connection, which is not built yet. Nothing was read.' };
  return { text: 'Done.' };
}
// What each new stop asks (items and words), from what was read upstream.
const readUp = (f, id) => { const out = []; const seen = new Set(), queue = [...before(f, id)]; while (queue.length) { const n = queue.shift(); if (seen.has(n.id)) continue; seen.add(n.id); if (kindOf(n.kind)?.group === 'read' && n.out) out.push(n); queue.push(...before(f, n.id)); } return out; };
const OWN_STOPS = {
  keep_facts: (f, n) => {
    const facts = readUp(f, n.id).flatMap(r => r.out.facts || []).slice(0, 10);
    return facts.length ? { items: facts.map(x => ({ title: x.title, why: x.source, ...(x.ref && x.n ? { ref: x.ref, n: x.n } : {}) })), text: 'Pick what is right: only what you keep goes into what Vetto knows, with its source.' }
      : { items: [], text: 'Nothing read yet to keep. Write what is right, in your own words, or read the file in the talk first.' };
  },
  ask_why: () => ({ items: [], text: 'Why this reference: the sound, the picture, the trend or the words? Say it in your own words; nothing is made before.' }),
  consent: () => ({ items: [{ title: 'Yes: they agreed to be shown' }, { title: 'No, stop here' }],
    text: 'A real person is shown. Nothing is made with them before their consent: say who agreed and how, in your own words. It is kept in the decision log.' }),
  look_propose: (f, n) => {
    const read = readUp(f, n.id).flatMap(r => r.out.facts || []).length;
    return { items: [{ title: 'Yes, approve this look' }, { title: 'No, not this look' }],
      text: `Vetto proposes a look version from ${read ? 'what was read' : 'what the brand already has'}. It is written in the look stage and approved only with your yes; Vetto never picks a logo.` };
  },
};

// What a step that needs no one says when it is done (picked: the nearest pick upstream, or '').
const about = p => (p ? ` for “${p}”` : '');
const DONE_TEXT = {
  brand_check: p => `Checked${about(p)} against the Brand brain: voice, precedents, what the team said no to.`,
  plan_brief: p => `Brief drafted${about(p)}: one objective, one insight, one benefit.`,
  plan_script: p => `Hook and script drafted${about(p)}.`,
  measure_numbers: () => 'The numbers are read 24 hours after posting, then each evening.',
  wait_day: () => 'Waited a day (in this prototype it goes on at once).',
};

// ---------------------------------------------------------------- what Vetto understood (C34)
// The brief a "What I understood" step says back, from the plan's ask, the person's changes (kept on the step) and the
// brand's own data. Every guess is named in assumed.
const PIECE_NAMES = { make_video: ['video', 'videos'], make_carousel: ['carousel', 'carousels'], make_static: ['static', 'statics'], make_character: ['character clip', 'character clips'] };
const madeAfter = (f, id) => downstream(f, id).find(n => kindOf(n.kind)?.usd && kindOf(n.kind).group === 'make');
function goalLine() {
  try {
    const g = goals.main();
    if (!g) return null;
    return `${g.name || g.label}${g.target !== null && g.target !== undefined ? `: ${g.target} ${g.unit || ''}`.trimEnd() : ''}${g.until ? ` by ${g.until}` : ''}`;
  } catch { return null; }
}
function materialLines(format) {
  const out = [];
  try {
    const k = brandCtx() || {};
    const colours = (k.look?.colours || []).map(c => c.name).filter(Boolean);
    const font = k.look?.fonts?.display?.family || k.look?.fonts?.display?.name || null;
    if (colours.length) out.push(`the brand's colours (${colours.slice(0, 4).join(', ')})`);
    if (font) out.push(`its display font (${font})`);
    if (k.words && Object.keys(k.words).length) out.push('its voice, from the brand kit');
  } catch { /* no kit: said below */ }
  if (format === 'make_character') out.push('a character (Fred or Frank: you pick in Studio)');
  return out;
}
export function briefOf(f, id, change = null) {
  const a = readAsk(f.ask);
  const n = f.nodes.find(x => x.id === id);
  const kept = n?.out?.brief || {};
  const made = madeAfter(f, id);
  const format = kept.format || made?.kind || a.format || 'make_video';
  const count = kept.count || f.count || (a.counted ? a.count : null);
  const timed = format === 'make_video' || format === 'make_character';
  const length = timed ? kept.length || a.length || null : null;
  const platform = kept.platform || a.platform || null;
  const assumed = [];
  if (!count) assumed.push(`${a.count} pieces: the ask named no number`);
  if (timed && !length) assumed.push(`${DEFAULT_LENGTH} seconds each: the ask named no length`);
  if (!platform) assumed.push('vertical 9:16, for TikTok and Instagram Reels: the ask named no platform');
  if (!kept.format && !made && !a.format) assumed.push('videos: the ask named no format');
  const b = { format, count: count || a.count, length: timed ? length || DEFAULT_LENGTH : null, platform: platform || 'TikTok and Instagram Reels',
    goal: goalLine(), material: materialLines(format), assumed, changes: kept.changes || [] };
  if (change) b.changes = [...b.changes, change].slice(-5);
  return b;
}
export function sayBrief(b) {
  const [one, many] = PIECE_NAMES[b.format] || ['piece', 'pieces'];
  const lines = [
    `What I understood: ${b.count} ${b.count === 1 ? one : many}${b.length ? ` of ${b.length} seconds${b.count === 1 ? '' : ' each'}` : ''}, for ${b.platform}.`,
    b.goal ? `It serves the main goal: ${b.goal}.` : 'The brand has no approved main goal yet, so it serves no goal of record.',
    b.material.length ? `From the brand it uses ${b.material.join(', ')}. The logo only if you say so.` : 'The brand kit has no look or voice filled in yet, so nothing from it goes in.',
    b.assumed.length ? `I assumed ${b.assumed.join('; ')}.` : 'I assumed nothing else.',
    ...(b.changes.length ? [`Your changes: ${b.changes.map(c => `“${c}”`).join(', ')}.`] : []),
    'Right?',
  ];
  return lines.join(' ');
}
const UNDERSTOOD_ITEMS = [{ title: 'Yes' }, { title: 'Change something' }];
// The person's change, in their own words: what it names is kept, the rest stays a note; the paid step after it follows.
function change(f, n, words) {
  const b = briefOf(f, n.id, words);
  const c = { count: countOf(words), length: lengthOf(words), platform: platformOf(words), format: namedFormat(words) };
  if (c.count) b.count = Math.min(Math.max(c.count, 1), 10);
  if (c.length && b.length !== null) b.length = c.length;
  if (c.platform) b.platform = c.platform;
  if (c.format && c.format !== b.format) {
    b.format = c.format;
    const made = madeAfter(f, n.id);
    if (made && made.kind !== 'make_character') made.kind = c.format; // the step after redraws to the new format
    b.length = c.format === 'make_video' || c.format === 'make_character' ? (c.length || b.length || DEFAULT_LENGTH) : null;
  }
  // what the words settled is no longer assumed
  b.assumed = b.assumed.filter(x => !(c.count && /pieces:/.test(x)) && !(c.length && /seconds each/.test(x)) && !(c.platform && /platform/.test(x)) && !(c.format && /format/.test(x)));
  if (c.count) f.count = b.count;
  n.out = { brief: b, text: sayBrief(b), items: UNDERSTOOD_ITEMS };
  n.state = 'waiting';
}
// Every "What I understood" upstream of a step is answered Yes.
const agreed = (f, id) => {
  const ups = [], seen = new Set(), stack = [...before(f, id)];
  while (stack.length) { const x = stack.pop(); if (seen.has(x.id)) continue; seen.add(x.id); if (x.kind === 'pick_understood') ups.push(x); stack.push(...before(f, x.id)); }
  return { ok: ups.length > 0 && ups.every(x => x.state === 'done' && x.out?.agreed === true), ups };
};

// ---------------------------------------------------------------- a make step waits for a real piece (10 Dec 2026)
// Staging, Toqi, flow 22: "Build it in Figma" passed by itself, "Approve or veto" asked a yes on nothing, and "Add to To
// post" said it was there when nothing was made. A plan makes no piece by itself, so a make step is done only when a real
// piece exists: frames the Vetto Figma plugin sent, a piece Claude saved with the Vetto MCP (a piece with a final file),
// a Figma link or a piece's id given on the step. Until then it waits and says plainly what to do.
const MAKES = { make_figma: ['static', 'carousel'], make_static: ['static'], make_carousel: ['carousel'], make_video: ['video', 'story'], make_character: ['video', 'story'] };
const PIECE_ID = /^pc_[0-9a-f]{6,}$/i;
const finals = files => (Array.isArray(files) ? files : []).filter(x => x && x.url && (x.role || 'final') === 'final');
function pieceOut(r) {
  const files = finals(json(r.files, []));
  return { id: r.uid, kind: r.kind || null, code: r.subject ? `${r.subject} #${r.n}` : `Piece #${r.n}`, files: files.map(x => ({ url: x.url, name: x.name || 'file' })),
    link: files[0]?.url || null, href: '/batches' };
}
const PIECE_SQL = `SELECT u.uid, u.kind, u.files, u.n, b.subject FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id
  WHERE u.brand_id = ? AND u.removed_at IS NULL AND b.deleted_at IS NULL AND u.uid IS NOT NULL`;
// The newest piece of these kinds with a final file sent since the step began to wait (the plugin's Send, the MCP's files).
export function pieceSince(since, kinds) {
  const rows = all(`${PIECE_SQL} AND u.files IS NOT NULL AND u.files <> '[]' ORDER BY u.rowid DESC LIMIT 200`, B());
  for (const r of rows) {
    if (kinds?.length && r.kind && !kinds.includes(r.kind)) continue;
    if (finals(json(r.files, [])).some(x => !since || String(x.at || '') >= since)) return pieceOut(r);
  }
  return null;
}
const pieceById = uid => { const r = one(`${PIECE_SQL} AND u.uid = ?`, B(), String(uid)); return r && finals(json(r.files, [])).length ? pieceOut(r) : null; };
const pieceOfLink = url => ({ id: null, kind: null, code: /figma\.com/i.test(url) ? 'The Figma frame' : 'The piece', files: [{ url, name: url }], link: url, href: null });
// The piece made upstream of a step (the nearest make step's), or null: nothing was made.
const briefLine = p => { try { return pieceLine({ id: p.id, kind: p.kind }); } catch { return null; } };
const madeUp = (f, id) => upstream(f, id, n => Boolean(n.out?.piece))?.out.piece || null;
const genKind = f => { const k = readAsk(f.ask).format; return k === 'make_carousel' ? 'make_carousel' : 'make_static'; };
const FIGMA_HOW = 'Nothing is built yet: this step waits until the piece exists. Build it from the approved brief, one of three ways. '
  + '1) The Vetto Figma plugin: in the Figma desktop app, Plugins → Development → Import plugin from manifest (figma-plugin/manifest.json), run Vetto, '
  + 'paste your key from Signal → Experiments, then Pieces → Place it, and Send the frames. 2) Paste the Figma link of the frame here. '
  + '3) "Make it in Figma" on the piece\'s sheet (Studio → Batches, under its approved brief): then in Claude, with the Vetto MCP and the official Figma MCP, say "build my Vetto Figma jobs"; Claude builds it in your file and links the frames back. '
  + 'Then tap Check again.';
function makingOut(f, n, since = new Date().toISOString()) {
  if (n.kind === 'make_figma') {
    const gen = genKind(f), usd = CATALOG[gen].usd;
    return { making: true, since, text: FIGMA_HOW, items: [{ title: 'Check again', why: 'Vetto looks for the frames the plugin sent, or the piece Claude saved.' },
      { title: 'Make it by image generation instead', why: `About ${usd} USD ${gen === 'make_carousel' ? 'a carousel' : 'a static'}, only after your yes to the cost.` }],
    figma: 'Figma: not connected to this brand yet. Use the plugin, a link, or Claude with the Vetto MCP.' };
  }
  const k = kindOf(n.kind);
  return { ...n.out, making: true, since, items: [{ title: 'Check again', why: 'Vetto looks for the piece made since your yes.' }],
    text: `${n.out?.text ? `${n.out.text} ` : ''}Nothing is made yet: this step waits until the piece exists. Make it in ${k.deep ? `the deep app (${k.deep})` : 'the deep app'}, or paste its link or its piece id (pc_…) here, then tap Check again.` };
}

// Runs every ready step until the flow stops (a pick, a cost) or ends. Returns the steps that now wait on a person.
export function advance(id, { userId = null } = {}) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  // every run meets the plan's rules first (checkPlan): a plan saved before gets the stops it needs now (C34, briefs,
  // Start 7a needs), and a step whose params no longer hold (a file removed) is refused before anything runs
  const g = checkPlan(f.nodes, f.edges, { talkId: f.talk_id, ask: f.ask });
  f.nodes = g.nodes; f.edges = g.edges;
  const asked = [];
  // a research stage approved since the plan stopped there lets its lane go on (C64)
  if (f.nodes.some(n => n.kind === 'research_stage' && n.state === 'waiting') && researchApproved()) {
    for (const n of f.nodes) if (n.kind === 'research_stage' && n.state === 'waiting') { n.out = { text: RESEARCH_TEXT, link: kindOf(n.kind).deep }; n.state = 'done'; }
  }
  for (let guard = 0; guard < NODES_MAX * 2; guard++) {
    const ready = f.nodes.filter(n => n.state === 'idle' && before(f, n.id).every(finished));
    if (!ready.length) break;
    for (const n of ready) {
      const k = kindOf(n.kind);
      if (k.start) n.out = { text: f.ask || 'Started by hand.' };
      else if (k.group === 'read') n.out = readOut(f, n);
      else if (n.kind === 'research_stage') {
        // the lane after it waits for the research stage's own approval (C64): it is never approved from the plan
        if (!researchApproved()) { n.out = { text: RESEARCH_WAIT, link: k.deep, items: [] }; n.state = 'waiting'; asked.push(n); continue; }
        n.out = { text: RESEARCH_TEXT, link: k.deep };
      }
      else if (k.group === 'research') {
        const items = safeResearch(n.kind);
        n.out = items.length ? { items, text: `${items.length} found in what Vetto already has.` }
          : { items: [], text: 'Nothing yet in Vetto for this. In the deep app it fills as the team saves.' };
      } else if (n.kind === 'pick_understood') {
        const b = briefOf(f, n.id);
        n.out = { brief: b, text: sayBrief(b), items: UNDERSTOOD_ITEMS };
        n.state = 'waiting';
        asked.push(n);
        continue;
      } else if (n.kind === 'make_figma') {
        n.out = makingOut(f, n);
        n.state = 'waiting';
        asked.push(n);
        continue;
      } else if (n.kind === 'pick_approve' && !madeUp(f, n.id)) {
        // no approval stop on nothing: a plan whose make step made no piece has nothing to approve, and nothing goes on
        n.out = { text: 'Nothing was made, so there is nothing to approve.' };
        n.state = 'done';
        for (const x of downstream(f, n.id)) { x.state = 'skipped'; x.out = { text: 'Skipped: nothing was made.' }; }
        continue;
      } else if (k.pick) {
        const own = OWN_STOPS[n.kind]?.(f, n);
        const items = own ? own.items : n.kind === 'pick_approve' ? [{ title: 'Yes, go on' }, { title: 'No, stop here' }]
          : n.kind === 'pick_brief' ? BRIEF_ITEMS : optionsFor(f, n.id);
        const piece = n.kind === 'pick_approve' ? madeUp(f, n.id) : null;
        const brief = piece?.id ? briefLine(piece) : null;
        n.out = { items, ...(piece ? { piece, ...(brief ? { brief } : {}) } : {}),
          text: own ? own.text : n.kind === 'pick_brief' ? BRIEF_TEXT : piece ? `Look at ${piece.code}${piece.link ? ` (${piece.link})` : ''}${brief ? `, made from its brief (${brief.state_label})` : ''}, then say yes or veto.` : items.length ? '' : 'Nothing to pick from: write your own.' };
        n.state = 'waiting';
        asked.push(n);
        continue;
      } else if (n.kind === 'plan_ideas') n.out = { items: ideas(f, n.id), text: 'Three remixes, drafts to pick from.' };
      else if (k.usd) {
        // never a cost stop without a Yes to "What I understood" before it: ask that again instead
        const u = agreed(f, n.id);
        if (!u.ok) {
          for (const x of u.ups) if (x.state === 'done' && x.out?.agreed !== true) { x.state = 'idle'; x.out = null; }
          if (!u.ups.length) throw new Error('A paid step has no "What I understood" before it.');
          continue;
        }
        const b = u.ups.map(x => x.out.brief).find(Boolean) || {};
        const count = k.once ? 1 : b.count || f.count || readAsk(f.ask).count;
        const offer = k.once ? [] : offerOf(n.kind, count, b.length || DEFAULT_LENGTH);
        if (offer.length) {
          const [best, cheap] = offer, length = b.length || DEFAULT_LENGTH;
          const price = m => `${m.label}, ${m.usd_s} USD a second${m.confirmed ? '' : ' (price not confirmed)'}: about ${m.usd} USD`;
          n.out = { usd: best.usd, count, length, model: best.key, models: offer.map(({ key, label, usd_s, usd, confirmed, best: top, why }) => ({ key, label, usd_s, usd, confirmed, best: top, why })),
            text: `${count} × ${length} s. Vetto recommends ${price(best)}, ${best.why}.${cheap ? ` Cheaper: ${price(cheap)}, ${cheap.why}; ${r2(best.usd - cheap.usd)} USD less.` : ''} You pick.` };
        } else n.out = { usd: r2(k.usd * count), count, text: `${count} × about ${k.usd.toFixed(2)} USD.` };
        n.state = 'cost';
        asked.push(n);
        continue;
      } else if (n.kind === 'post_queue') {
        // never "in To post" without a piece: it names the piece and links to it
        const piece = madeUp(f, n.id);
        n.out = piece ? { piece, text: `${piece.code} is ready for To post${piece.link ? `: ${piece.link}` : ''}. It goes out when you post it on the account you pick.` }
          : { text: 'Nothing to post: no piece was made in this plan.' };
      } else n.out = { text: DONE_TEXT[n.kind]?.(pickedText(f, n.id)) || 'Done.' };
      n.state = 'done';
    }
  }
  const status = f.nodes.every(finished) ? 'done' : f.nodes.some(n => n.state === 'waiting' || n.state === 'cost') ? 'waiting' : 'running';
  run('UPDATE flows SET nodes = ?, edges = ?, status = ?, count = COALESCE(?, count), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?',
    JSON.stringify(f.nodes), JSON.stringify(f.edges), status, f.count ?? null, f.id, B());
  if (asked.length) notify(get(f.id), asked, userId);
  return asked;
}

// A person's answer to a step that waits: a pick (an option's index, or their own words), or a yes/no on money.
// model: the key of the model picked at a video's cost stop (the one recommended first when none); words: what the person
// tapped or typed, kept in the decision log as theirs.
export function answer(id, nodeId, { pick = null, own = '', yes = null, model = null, words = '' } = {}, { userId = null, saidIn = 'page' } = {}) {
  const f = get(id);
  const n = f?.nodes.find(x => x.id === String(nodeId));
  if (!n) throw new Error('That step is gone.');
  if (n.state === 'waiting' && n.kind === 'pick_understood') {
    const said = String(own || '').trim().slice(0, 200);
    if (said) change(f, n, said);
    else if (Number(pick) === 1) throw new Error('Say what to change, in your own words.');
    else { n.out = { ...n.out, picked: 'Yes', agreed: true, text: `${n.out?.text || ''} Yes.`.trim() }; n.state = 'done'; }
    run('UPDATE flows SET nodes = ?, count = COALESCE(?, count), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.count ?? null, f.id, B());
    if (n.state === 'done') advance(f.id, { userId });
    return get(f.id);
  }
  if (n.state === 'waiting' && n.out?.making) {
    const said = String(own || words || '').trim();
    const k = n.kind;
    if (k === 'make_figma' && Number(pick) === 1 && !said) {
      // switched to image generation: the step becomes the generated one, with "What I understood" and its cost stop
      n.kind = genKind(f); n.state = 'idle'; n.out = null;
      run('UPDATE flows SET nodes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.id, B());
      advance(f.id, { userId });
      return get(f.id);
    }
    const piece = !said ? pieceSince(n.out.since, MAKES[k]) : PIECE_ID.test(said) ? pieceById(said) : /^https?:\/\/\S+$/i.test(said) ? pieceOfLink(said) : null;
    if (said && !piece) throw new Error(PIECE_ID.test(said) ? `Piece ${said} has no file yet: send its frames or link its file first.` : 'Paste the piece\'s link (https://…) or its id (pc_…).');
    if (!piece) {
      n.out = { ...n.out, checked: new Date().toISOString(), note: 'Nothing yet: no frames sent and no piece saved since this step began.' };
      run('UPDATE flows SET nodes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.id, B());
      return get(f.id);
    }
    n.out = { ...n.out, making: false, items: [], note: null, piece, text: `Made: ${piece.code}${piece.link ? `, ${piece.link}` : ''}.` };
    n.state = 'done';
    run('UPDATE flows SET nodes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.id, B());
    advance(f.id, { userId });
    return get(f.id);
  }
  if (n.state === 'waiting' && n.kind === 'research_stage') {
    // no tap approves research here: it goes on once the stage is approved in the test file
    if (!researchApproved()) throw new Error('This goes on once the research stage is approved in the test file.');
    n.out = { text: RESEARCH_TEXT, link: kindOf(n.kind).deep };
    n.state = 'done';
    run('UPDATE flows SET nodes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.id, B());
    advance(f.id, { userId });
    return get(f.id);
  }
  if (n.state === 'waiting') {
    const items = n.out?.items || [];
    const text = String(own || '').trim().slice(0, 200) || items[Number(pick)]?.title;
    if (!text) throw new Error('Pick one, or write your own.');
    if (n.kind === 'pick_approve' && Number(pick) === 1) return stop(f, n, 'Vetoed. The flow stops here.');
    if (n.kind === 'pick_brief' && Number(pick) === 1) return stop(f, n, 'No brief, so nothing is made: a static or a carousel is made only after its brief is approved. The flow stops here.');
    if (n.kind === 'pick_brief' && String(own || '').trim()) throw new Error('Pick one: the brief comes first, or stop here.');
    if (n.kind === 'consent' && Number(pick) === 1) return stop(f, n, 'No consent, so nothing is made with them. The plan stops here.');
    if (n.kind === 'consent') {
      // a consent is a yes in the person's own words, kept in the decision log (C84); a tap alone is not one
      const said = String(own || words || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!said || said === items[0]?.title) throw new Error('Say it in your own words: who agreed to be shown, and how.');
      decisions.record({ about: 'way', kind: 'flow_consent', subject: { type: 'flow', id: f.id }, verdict: 'yes', userId, said_in: saidIn,
        what: `${f.name}: consent of the person shown, before any piece is made with them`, words: said, origin: `flow:${f.id}:${n.id}:consent` });
      n.out = { ...n.out, picked: 'Yes', consent: said, text: `Consent: “${said}”. Kept in the decision log.` };
      n.state = 'done';
      run('UPDATE flows SET nodes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.id, B());
      advance(f.id, { userId });
      return get(f.id);
    }
    // a fact picked here is kept like a tick in the talk (lib/attachments.js keep): it goes to the almanac with its source
    const item = String(own || '').trim() ? null : items[Number(pick)];
    if (n.kind === 'keep_facts' && item?.ref && item?.n && f.talk_id) {
      const a = att.byRef(f.talk_id, item.ref);
      const had = a?.kept_as === 'fact' ? (a.kept || []).map(x => x.n) : [];
      att.keep(f.talk_id, item.ref, { facts: [...had, item.n], as: 'fact', userId });
      n.out = { ...n.out, kept: [...(n.out?.kept || []), `${item.ref}:${item.n}`] };
    }
    n.out = { ...n.out, picked: text };
    n.state = 'done';
  } else if (n.state === 'cost') {
    if (!yes) return stop(f, n, 'No to the cost. Nothing was spent.');
    const models = n.out.models || [];
    if (model && models.length && !models.some(m => m.key === model)) throw new Error('Pick one of the models offered.');
    const m = models.find(x => x.key === model) || models[0] || null;
    const usd = m ? m.usd : n.out.usd;
    const k = kindOf(n.kind);
    const what = m ? `${n.out.count} × ${n.out.length} s on ${m.label}` : `${k.label}, ${n.out.count} × about ${k.usd.toFixed(2)} USD`;
    // honest (C34): this plan makes nothing by itself; the yes covers this estimate, and the piece is made where it says
    n.out = { ...n.out, approved: true, usd, ...(m ? { model: m.key } : {}),
      text: `Yes to about ${usd} USD: ${what}. This yes covers that estimate only. The plan does not make the piece itself: it is made in ${k.deep ? `the deep app (${k.deep})` : 'the deep app'}, which shows its own cost again and spends only after a yes there.${m && models.length > 1 ? ` The deep app offers the same models before it spends and makes it with the one picked there; your pick of ${m.label} is kept here and in the decision log.` : ''}` };
    // the yes covers the estimate; the step waits for the piece itself (never done on a yes alone)
    n.out = makingOut(f, n);
    n.state = 'waiting';
    decisions.record({ about: 'spend', kind: m ? 'flow_model' : 'flow_cost', subject: { type: 'flow', id: f.id }, verdict: 'yes', userId, said_in: saidIn,
      what: `${f.name}: ${what}, about ${usd} USD${m && !m.best ? ` (the cheaper choice; the best was ${models[0].label} at about ${models[0].usd} USD)` : ''}${m && !m.confirmed ? ' (price not confirmed)' : ''}`,
      words: String(words || '').trim().slice(0, 200) || `Yes, ${m ? m.label : 'go on'}, about ${usd} USD`, origin: `flow:${f.id}:${n.id}:${Date.now()}` });
  } else throw new Error('That step does not wait for an answer.');
  run('UPDATE flows SET nodes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.id, B());
  advance(f.id, { userId });
  return get(f.id);
}
function stop(f, n, text) {
  n.out = { ...n.out, text };
  n.state = 'done';
  for (const x of downstream(f, n.id)) x.state = 'skipped';
  run('UPDATE flows SET nodes = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), 'done', f.id, B());
  return get(f.id);
}
function downstream(f, id) {
  const seen = new Set(), stack = [id];
  while (stack.length) {
    const x = stack.pop();
    for (const e of f.edges.filter(y => y.from === x)) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); }
  }
  return f.nodes.filter(n => seen.has(n.id));
}

// Back to the start: every step idle, nothing kept.
export function reset(id) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  for (const n of f.nodes) { n.state = 'idle'; n.out = null; }
  run(`UPDATE flows SET nodes = ?, status = 'draft', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(f.nodes), f.id, B());
  return get(f.id);
}

// ---------------------------------------------------------------- the email when a step waits
export const sent = []; // the last emails, for the page's "Emailed" line and the tests
export function notify(f, steps, userId) {
  if (f.rules?.email === false) return; // the space's rules say: no email
  const u = userId ? one('SELECT name, email FROM users WHERE id = ?', userId) : null;
  const base = process.env.PUBLIC_BASE_URL || '';
  const lines = steps.map(n => `- ${kindOf(n.kind).label}${n.state === 'cost' ? ` (about ${n.out.usd} USD, needs your yes)` : ''}`);
  const mail = {
    to: u?.email || null,
    subject: `Vetto: “${f.name}” waits for you`,
    text: `Your flow “${f.name}” stopped at:\n${lines.join('\n')}\n\nOpen it: ${base}/flows/${f.id}`,
  };
  sent.unshift({ flow: f.id, at: new Date().toISOString(), to: mail.to, subject: mail.subject });
  sent.length = Math.min(sent.length, 20);
  if (mail.to) send(mail).then(r => { if (!r.sent) console.log(`[flows] email not sent (${r.reason}): ${mail.subject}`); });
  else console.log(`[flows] no email for this person: ${mail.subject}`);
}
