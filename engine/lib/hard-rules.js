// The hard-rule checker for carousel slides. Pure: the kit comes in as ctx, nothing is written.
// Image rules are answered by a vision call (facts) and fail closed; text rules are plain pattern checks.
// A failure flags; it never forbids. A repaint can fix a picture, never the words.
import { MONEY, rivalIn } from './ads.js';
import { aiPeopleAllowed, logoAllowed } from './rules.js';

export const IMAGE_HARD = ['no_text_in_image', 'no_brand_marks', 'no_unrequested_people', 'safety'];
export const SOFT = ['matches_slide'];
export const TEXT = ['money_offer', 'rival_mark'];

export const LABEL = {
  no_text_in_image: 'text in the picture', no_brand_marks: 'a logo or brand mark', no_unrequested_people: 'a person nobody asked for',
  safety: 'a safety line', money_offer: 'an offer amount the kit does not list', rival_mark: 'names a competitor',
};

const OFFER_WORDS = /\b(voucher|discount|off|deal|code|coupon|bonus|free|save)\b/i;
const WEIGHTS = { stopping_power: 0.3, fits_hook: 0.25, brand_fit: 0.2, text_space: 0.15, image_quality: 0.1 };

const NO_ANSWER = 'no answer';
const bool = v => typeof v === 'boolean';

// facts come from the vision call. A missing answer fails the rule.
export function checkImage(facts, { ctx, peopleAsked = false } = {}) {
  const f = facts && typeof facts === 'object' ? facts : {};
  const results = [];
  const yesNo = (rule, key, okWhen, why) => results.push(!bool(f[key])
    ? { rule, passed: false, detail: NO_ANSWER }
    : { rule, passed: okWhen(f[key]), detail: okWhen(f[key]) ? '' : why });
  yesNo('no_text_in_image', 'contains_text', v => !v, 'the picture has words in it');
  yesNo('no_brand_marks', 'contains_logo', v => !v || Boolean(ctx && logoAllowed(ctx)), 'the picture shows a logo or brand mark');   // the brand's logo switch: on allows it
  const peopleOk = (ctx && aiPeopleAllowed(ctx)) || peopleAsked;
  yesNo('no_unrequested_people', 'contains_people', v => !v || peopleOk, 'the picture shows a person nobody asked for');
  const lines = ctx?.hard_rules?.safety || [];
  const unmapped = Array.isArray(f.breaks_safety) && f.breaks_safety.some(i => !Number.isInteger(i) || i < 0 || i >= lines.length);
  if (!Array.isArray(f.breaks_safety) || unmapped) results.push({ rule: 'safety', passed: false, detail: NO_ANSWER });
  else {
    const hit = f.breaks_safety.map(i => lines[i]);
    results.push({ rule: 'safety', passed: hit.length === 0, detail: hit.length ? `breaks: ${hit.join('; ')}` : '' });
  }
  const passed = results.every(r => r.passed);
  const matches = f.matches_description === true;
  return { passed, matches, repaint: !passed || !matches, results };
}

// Failures only, 0-based slide index.
export function checkText(slides, ctx) {
  const fails = [];
  const allowed = ctx.capabilities?.vouchers ? (ctx.offer?.vouchers?.amounts || []).map(Number) : null;
  (slides || []).forEach((s, slide) => {
    const text = String(s?.text ?? '');
    if (OFFER_WORDS.test(text)) {
      const amounts = [...new Set([...text.matchAll(MONEY(ctx))].map(m => Number(String(m[1] ?? m[2] ?? '').replace(',', '.')) || m[0]))];
      const bad = amounts.filter(a => !allowed || !allowed.includes(a));
      if (bad.length) fails.push({ slide, rule: 'money_offer', passed: false, detail: `${bad.join(', ')}: ${allowed ? 'not in the kit vouchers' : 'the kit lists no vouchers'}` });
    }
    const rival = rivalIn(text, ctx);
    if (rival) fails.push({ slide, rule: 'rival_mark', passed: false, detail: rival });
  });
  return fails;
}

// 'Check before posting: slide 2 (text in the picture), slide 4 (names a competitor)'
export function flagLine(fails) {
  if (!fails?.length) return null;
  const by = new Map();
  for (const { slide, rule } of fails) {
    const labels = by.get(slide) || [];
    if (!labels.includes(LABEL[rule] || rule)) labels.push(LABEL[rule] || rule);
    by.set(slide, labels);
  }
  const parts = [...by].sort((a, b) => a[0] - b[0]).map(([s, l]) => `slide ${s + 1} (${l.join(', ')})`);
  return `Check before posting: ${parts.join(', ')}`;
}

// Reel Mill's rubric weights; null unless every score is 0-10.
export function rubricScore(scores) {
  let sum = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) {
    const v = scores?.[k];
    if (typeof v !== 'number' || !(v >= 0 && v <= 10)) return null;
    sum += v * w;
  }
  return Math.round(sum * 100) / 100;
}
