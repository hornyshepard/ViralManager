// Deterministic copy checks from creative/4-create/create-language-qa.md, create-hook-killers.md and create-script-budget.md,
// plus the shot list from create-shot-list.md. They flag; people decide. Nothing is rewritten automatically.
import { issues as shotIssues } from './shots.js';
import { currentBrand } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { currencySymbol } from './market.js';

export const BANNED = [
  'crucial', 'essential', 'leverage', 'unlock', 'elevate', 'journey', 'authentic', 'game-changer', 'game changer',
  'seamless', 'hassle-free', 'next level', 'delicious', 'mouth-watering', 'mouthwatering', 'tasty', 'yummy', 'foodie',
  'taste buds', 'satisfy your cravings', 'treat yourself', 'look no further', 'say goodbye to', "whether you're",
  "in today's digital age", "we've got you covered",
];

// At the start of a hook or line (create-hook-killers: delay).
export const DEAD_OPENERS = ['let me explain', "let's talk about", 'story time', "you won't believe", 'wait till you see', 'wait until you see',
  'nobody talks about', 'no one tells you', "here's the thing", 'in this video'];
export const BAIT = ['let that sink in', 'read that again', 'this changes everything'];
const BIG_WORDS = 'mindset|vibes?|energy|everything|experience|lifestyle|feeling';
const HOLLOW = new RegExp(`\\b(?:it'?s|this is|that'?s) not (?:just |only )?(?:about )?[^.,;:!?]{1,40}[,.;:]?\\s+(?:it'?s|but) (?:about )?(?:the |an? )?(?:${BIG_WORDS})\\b`, 'i');

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BANNED_RE = BANNED.map(w => [w, new RegExp(`(^|[^a-z])${esc(w)}([^a-z]|$)`, 'i')]);

export const words = s => (String(s || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’.:-]*/gu) || []).length;

// onScreen: text shown in the video or the static (stricter: no !, no emoji, no hashtags).
export function lint(text, { maxWords = 0, onScreen = false } = {}) {
  const t = String(text || '').replace(/[’‘]/g, "'");
  const issues = [];
  for (const [w, re] of BANNED_RE) if (re.test(t)) issues.push(`generic: "${w}"`);
  const start = t.trim().toLowerCase().replace(/^["“'(]+/, '');
  for (const o of DEAD_OPENERS) if (start.startsWith(o)) issues.push(`dead opener: "${o}"`);
  if (/^\s*pov:\s*(\S+\s*){0,2}$/i.test(t)) issues.push('empty "POV:": put the situation in the same line');
  if (HOLLOW.test(t)) issues.push('hollow "not X, it\'s Y": make Y concrete');
  for (const b of BAIT) if (t.toLowerCase().includes(b)) issues.push(`bait: "${b}"`);
  if (/[—–]/.test(t)) issues.push('dash: use a full stop, colon or comma');
  if (onScreen && t.includes('!')) issues.push('exclamation mark on screen');
  if (onScreen && /#\w/.test(t)) issues.push('hashtag on screen');
  if (onScreen && /\p{Extended_Pictographic}/u.test(t)) issues.push('emoji on screen');
  if (maxWords && words(t) > maxWords) issues.push(`${words(t)} words (max ${maxWords})`);
  return issues;
}

// A first-person experience told as proof (creative/4-create/create-ai-voice-facts.md). An AI voice or a generated person
// has tried nothing, so "I love it" or "I use it every day" reads as a review nobody gave. Story lines ("I'm starving")
// pass. It warns; people decide.
// The lines name the brand (its name and everyday name) and its currency sign; outside a brand there is neither, and "saved 5"
// and "the app" still match.
const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const experience = ctx => {
  const c = ctx ?? (currentBrand() ? brandCtx() : null);
  const sign = c ? reEsc(currencySymbol(c.market)) : '';
  const names = c ? [...new Set([c.core.name, c.identity.everyday_name].filter(Boolean).map(n => reEsc(n.toLowerCase())))] : [];
  const app = [...names, 'the app'].join('|');
  return [
    ['I love it', new RegExp(`\\bi (?:really |just |honestly |absolutely )?(?:love|adore) (?:it|this|that|them|${app})\\b`, 'i')],
    ['my favourite', /\bmy (?:new |all-time )?(?:favou?rite|go-to)\b/i],
    ['obsessed', /\bobsessed\b/i],
    ['finally got it', /\bfinally (?:got|bought|tried|ordered)\b/i],
    ['been wanting this', /\bbeen wanting (?:this|it|one|these|that)\b/i],
    ['I use it every day', new RegExp(`\\bi (?:use|order (?:with|on|from)) (?:it|this|${app})\\b`, 'i')],
    ['changed my life', /\bchanged my life\b/i],
    ['I saved so much', new RegExp(`\\bi(?:'ve| have)? saved (?:so much|a lot|money|${sign ? `${sign}|` : ''}\\d)`, 'i')],
    ['the best thing I own', /\b(?:best|only|favou?rite|most \w+) thing i(?:'ve)? (?:own|bought|tried)\b/i],
    ["can't live without", /\bcan'?t live without\b/i],
  ];
};

export function experienceClaims(text, ctx) {
  const t = String(text || '').replace(/[’‘]/g, "'");
  return experience(ctx).filter(([, re]) => re.test(t)).map(([label]) => `own experience "${label}": an AI voice states facts, not what it tried`);
}

export const LINE_MAX_WORDS = { campaign: 6, end_card: 5, caption_opener: 14 };

// Timing rules for a script; returns plain-language issues.
export function scriptIssues(s) {
  const issues = [];
  const dur = Number(s.duration) || 0;
  const beats = s.beats || [];
  const generatedPeople = (s.locked?.cast || []).length > 0;   // everyone a shot list casts is generated
  if (!beats.length) issues.push('no on-screen text');
  else if (beats[0].start > 1.0) issues.push(`first on-screen text at ${beats[0].start}s (by 1.0s)`);
  for (const [i, b] of beats.entries()) {
    if (b.end > dur + 0.01) issues.push(`beat ${i + 1} ends after the video (${b.end}s > ${dur}s)`);
    if (i && b.start < beats[i - 1].end - 0.01) issues.push(`beat ${i + 1} overlaps beat ${i}`);
    if (words(b.text) > 7) issues.push(`beat ${i + 1}: ${words(b.text)} words (max 7)`);
    for (const x of lint(b.text, { onScreen: true })) issues.push(`beat ${i + 1}: ${x}`);
    if (generatedPeople) for (const x of experienceClaims(b.text)) issues.push(`beat ${i + 1}: ${x}`);
  }
  let spoken = 0;
  for (const [i, v] of (s.voice || []).entries()) {
    const n = words(v.text);
    spoken += n;
    const slot = Math.max(0.1, v.end - v.start);
    if (n / slot > 2.5) issues.push(`voice line ${i + 1}: ${(n / slot).toFixed(1)} words/s (max 2.5)`);
    if (v.end > dur + 0.01) issues.push(`voice line ${i + 1} ends after the video`);
    for (const x of lint(v.text)) issues.push(`voice line ${i + 1}: ${x}`);
    for (const x of experienceClaims(v.text)) issues.push(`voice line ${i + 1}: ${x}`);   // the voice is generated
  }
  if (dur && spoken > 2.2 * dur) issues.push(`${spoken} spoken words for ${dur}s (max ${Math.floor(2.2 * dur)})`);
  for (const x of lint(s.caption)) issues.push(`caption: ${x}`);
  if (((s.caption || '').match(/#\w+/g) || []).length > 3) issues.push('caption: more than 3 hashtags');
  for (const x of lint(s.cta, { onScreen: true, maxWords: 5 })) issues.push(`CTA: ${x}`);
  issues.push(...shotIssues(s));   // the lock and the shot list (create-shot-list)
  return issues;
}
