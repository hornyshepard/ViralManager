// The marketing skills' prompts (4 Nov 2026): the store page audit (aso) and the hook matrix (ad-creative). Each gets
// its skill whole (lib/marketing-skills.js), the product marketing context, the confirmed offer facts only, and its own
// data; the engine checks the answer (scores in range, its own total, character limits, one voucher cell at most).
// The skill is a starting point: the house rules in the context and here beat it. Each prompt's demo answer sits next
// to it ([demo]), so the pages can be tried without a key.
import { modes } from '../config.js';
import { ask } from '../claude/client.js';
import { str, arr, VOUCHERS, outputLanguage } from './shared.js';
import { brandCtx } from '../brand-kit-store.js';
import { offerFacts } from './campaign.js';
import { promptRules } from '../rules.js';

const RULES = (ctx) => `HOUSE RULES (they beat the skill):
- Claim only the confirmed offer facts below. No price, delivery time, minimum order, end date or "up to".
- You propose; ${(ctx.people?.approvers || []).filter(Boolean).join(' and ') || 'the team'} decide. Nothing is changed, posted or paid by you.
- The skill is written for SaaS. Skip what does not fit ${ctx.words.consumer_line}.${promptRules(ctx, 'copy') ? `\n- The brand's own rules, set by its owner (they beat the skill): ${promptRules(ctx, 'copy')}` : ''}
CONFIRMED OFFER FACTS:
${offerFacts(ctx).map(f => `- ${f}`).join('\n')}`;
const block = (title, text) => (String(text || '').trim() ? `\n${title}:\n${String(text).trim()}\n` : `\n${title}: (none)\n`);

// ---------------------------------------------------------------- the store page audit (aso)
// The six parts and their weights, from the skill (Phase 2); the engine adds up the total, never the model.
export const STORE_PARTS = [
  ['title', 'Title and subtitle', 20], ['description', 'Description', 15], ['visuals', 'Screenshots and video', 25],
  ['ratings', 'Ratings and reviews', 20], ['metadata', 'Metadata and freshness', 10], ['conversion', 'Conversion signals', 10],
];
// Apple's limits on the texts a proposal may change (references/apple-specs.md).
export const STORE_LIMITS = { title: 30, subtitle: 30, promo: 170, keywords: 100, whats_new: 4000 };
export const STORE_FIELDS = { title: 'Title', subtitle: 'Subtitle', promo: 'Promotional text', keywords: 'Keyword field', whats_new: "What's New" };
export const gradeOf = t => (t >= 85 ? 'A' : t >= 70 ? 'B' : t >= 50 ? 'C' : t >= 30 ? 'D' : 'F');
export const totalOf = scores => Math.round(STORE_PARTS.reduce((s, [k, , w]) => s + (Number(scores[k]) || 0) * w, 0) / 10);

export function cleanAudit(a = {}, listing = {}) {
  const parts = Object.fromEntries(arr(a.parts, 12).map(p => [str(p?.key, 20), p]));
  const scores = {}, saw = {};
  for (const [k] of STORE_PARTS) {
    const n = Math.round(Number(parts[k]?.score));
    scores[k] = Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : 0;
    saw[k] = str(parts[k]?.saw, 240);
  }
  const total = totalOf(scores);
  const texts = arr(a.texts, 6).map(t => ({ field: str(t?.field, 20), next: str(t?.next, 4000).trim(), why: str(t?.why, 240) }))
    .filter(t => STORE_LIMITS[t.field] && t.next && [...t.next].length <= STORE_LIMITS[t.field] && !/up to|minimum|expires|until \d/i.test(t.next))
    .map(t => ({ ...t, now: str(t.field === 'promo' ? listing.promo : listing[t.field], 4000), chars: [...t.next].length, limit: STORE_LIMITS[t.field] }));
  return {
    tier: ['dominant', 'established', 'challenger'].includes(a.tier) ? a.tier : 'challenger', scores, saw, total, grade: gradeOf(total),
    quick_wins: arr(a.quick_wins, 4).map(x => str(x, 200)).filter(Boolean), texts,
    bigger: arr(a.bigger, 5).map(x => str(x, 240)).filter(Boolean), cannot_see: arr(a.cannot_see, 5).map(x => str(x, 200)).filter(Boolean),
  };
}

function demoAudit() {
  return {
    tier: 'challenger',
    parts: STORE_PARTS.map(([key, label], i) => ({ key, score: [3, 7, 6, 2, 5, 5][i], saw: `[demo] what the audit saw in the ${label.toLowerCase()}` })),
    quick_wins: ['[demo] Promotional text that names the voucher', '[demo] A subtitle with searched words', '[demo] A first video frame with the product and words'],
    texts: [{ field: 'subtitle', next: '[demo] Searched words first', why: '[demo] searched words in an indexed field' },
      { field: 'promo', next: '[demo] New here? Sign up and a voucher is waiting in the app.', why: '[demo] the offer, without an amount' }],
    bigger: ['[demo] One custom product page per account'], cannot_see: ['[demo] Page views and conversion are in App Store Connect'],
  };
}

export async function storeAudit({ listing, skill, context = '', refId = null, ctx = brandCtx() }) {
  if (modes.claude === 'demo') return cleanAudit(demoAudit(), listing);
  const prompt = `Audit ${ctx.core.name}'s ${ctx.capabilities.app_store ? 'App Store page' : 'store listing'} with the aso skill below, the way it says: Phase 1.5 (tier), Phase 2 (score each part 0-10 with its rubric), then the report's quick wins and text proposals.
${RULES(ctx)}
${block('PRODUCT MARKETING CONTEXT (read it first)', context)}
THE LISTING, as read from Apple today (JSON; screenshots are counted, not seen):
${JSON.stringify(listing, null, 1)}

${skill}

Answer with JSON only:
{"tier": "dominant|established|challenger",
 "parts": [${STORE_PARTS.map(([k, l]) => `{"key": "${k}", "score": 0-10, "saw": "what you saw in the ${l.toLowerCase()}, one sentence"}`).join(', ')}],
 "quick_wins": ["up to 3 changes under an hour each, no new app version"],
 "texts": [{"field": "${Object.keys(STORE_LIMITS).join('|')}", "next": "the exact new text, within Apple's limit (${Object.entries(STORE_LIMITS).map(([k, n]) => `${k} ${n}`).join(', ')})", "why": "one sentence"}],
 "bigger": ["up to 3 bigger moves"],
 "cannot_see": ["what this audit cannot know from the public page"]}
Write every text in ${outputLanguage(ctx)}, in ${ctx.core.name}'s voice. Do not add a total or a grade: the engine counts them.`;
  return cleanAudit(await ask(prompt, { task: 'store_audit', maxTokens: 6000 }), listing);
}

// ---------------------------------------------------------------- the hook matrix (ad-creative)
export const HOOK_SIZE = 3;
export function cleanHooks(h = {}) {
  const segments = arr(h.segments, HOOK_SIZE).map(s => ({ name: str(s?.name, 40), who: str(s?.who, 120), motivation: str(s?.motivation, 160), source: str(s?.source, 120) }));
  const formats = arr(h.formats, HOOK_SIZE).map(f => ({ name: str(f?.name, 40), how: str(f?.how, 120) }));
  let voucherUsed = false;
  const cells = [];
  for (const c of arr(h.cells, HOOK_SIZE * HOOK_SIZE)) {
    const s = Math.round(Number(c?.segment)), f = Math.round(Number(c?.format));
    if (!(s >= 0 && s < segments.length && f >= 0 && f < formats.length) || cells.some(x => x.segment === s && x.format === f)) continue;
    let voucher = VOUCHERS().includes(Number(c?.voucher)) ? Number(c.voucher) : null;
    if (voucher && voucherUsed) voucher = null;
    if (voucher) voucherUsed = true;
    const ad = str(c?.ad_text, 200).trim();
    cells.push({ segment: s, format: f, see: str(c?.see, 200), hear: str(c?.hear, 160), read: str(c?.read, 120), ad_text: [...ad].length <= 80 ? ad : `${[...ad].slice(0, 79).join('')}…`, voucher });
  }
  return { segments, formats, cells, hypotheses: arr(h.hypotheses, 4).map(x => str(x, 240)).filter(Boolean), note: str(h.note, 300) };
}

function demoHooks() {
  const segments = ['Jane', 'Andrew', 'Nico'].map((n, i) => ({ name: `[demo] ${n}`, who: '[demo] who they are', motivation: '[demo] what moves them', source: '[demo] audience sheet' }));
  const formats = ['POV text', 'Reaction + demo', 'Greenscreen'].map(n => ({ name: `[demo] ${n}`, how: '[demo] how it is shot' }));
  const cells = segments.flatMap((_, s) => formats.map((__, f) => ({ segment: s, format: f, see: '[demo] what you see in the first 3 seconds',
    hear: '[demo] the first words', read: '[demo] the words on screen', ad_text: '[demo] Everyone picks, one step.', voucher: s === 1 && f === 1 ? VOUCHERS()[1] : null })));
  return { segments, formats, cells, hypotheses: ['[demo] The main feature beats the second one on 6-second views'], note: '[demo] the audience sheets are guesses' };
}

export async function hookMatrix({ brief, skill, context = '', audience = '', posts = [], ctx = brandCtx() }) {
  if (modes.claude === 'demo') return cleanHooks(demoHooks());
  const postLines = posts.map(p => `- ${p.account} · ${p.views ?? 'unknown'} views · ${p.likes ?? '?'} likes · ${p.shares ?? '?'} shares · "${str(p.caption, 120)}"`).join('\n');
  const prompt = `Make a hook matrix for ${ctx.core.name}'s next TikTok ad with the ad-creative skill below: Segment → Motivation → Format → Hook, and every hook as three parts that never repeat each other (what you see in seconds 0-3, what you hear, what you read on screen).
${RULES(ctx)}
- Native TikTok look: TikTok's own text style, no brand fonts or colours, our own footage only (never third-party TV or a real person's chat).
${VOUCHERS(ctx).length ? '- At most one cell is a voucher test, and it names one value from the offer facts.\n' : ''}${block('PRODUCT MARKETING CONTEXT (read it first)', context)}
${block('THE BRIEF FROM THE TEAM', brief)}
${block('AUDIENCE SHEETS (guesses to test, low confidence)', audience)}
${block('OUR POSTS, most and least viewed (their words; what is on screen is not known)', postLines)}

${skill}

Answer with JSON only:
{"segments": [${HOOK_SIZE} × {"name": "a first name and age", "who": "their situation", "motivation": "the pain, want or objection in their words", "source": "where it comes from above"}],
 "formats": [${HOOK_SIZE} × {"name": "the format", "how": "how it is shot"}],
 "cells": [${HOOK_SIZE * HOOK_SIZE} × {"segment": 0-${HOOK_SIZE - 1}, "format": 0-${HOOK_SIZE - 1}, "see": "the visual action in seconds 0-3", "hear": "the spoken line", "read": "the words on screen", "ad_text": "the ad text, 80 characters at most", "voucher": null${VOUCHERS(ctx).length ? ` or one of ${JSON.stringify(VOUCHERS(ctx))}` : ''}}],
 "hypotheses": ["up to 3 tests that can lose, each with the metric that decides"],
 "note": "what this matrix rests on that is weak"}`;
  return cleanHooks(await ask(prompt, { task: 'hook_matrix', maxTokens: 6000 }));
}
