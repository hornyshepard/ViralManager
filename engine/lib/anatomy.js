// The Radar's controlled vocabulary: one label per dimension for every saved video, so saves can be counted and
// compared, not only read. After creator-lab's "script anatomy" (github.com/artemnovitckii/creator-lab, MIT),
// adapted to short-form brand content. Hook type, angle, awareness and framework are the lists the concepts use
// (playbook.js, defined in creative/), so what works for others (Radar → Patterns) and for us (Learnings) line up.
// Labels are given blind: Claude does not see views, likes or shares while it labels, so success cannot colour them.
import * as playbook from './playbook.js';
import { brandCtx } from './brand-kit-store.js';

// v2 added offer, proof and objection (after ad-pattern-lab, MIT) for brand and ad research. A v1 label still counts
// for its own dimensions; it only lacks the three new ones until the save is labelled again.
export const VERSION = 'radar-anatomy-v2';
export const ACCEPTED = ['radar-anatomy-v1', VERSION];
export const ADDED_V2 = ['offer', 'proof', 'objection'];
export const current = an => ACCEPTED.includes(an?.version);
// A label under this is shown with "?" and left out by the "confident labels" filter.
export const REVIEW_BELOW = 0.65;
// A save needs a human look when a core label is unclear or a guess. Claude is cautious on the interpretive
// dimensions (payoff, awareness), so "any label under 0.65" would flag nearly every save and mean nothing.
export const CORE = ['hook_type', 'angle_type', 'framework'];
const GUESS_BELOW = 0.5;

const d = (label, question, values) => ({ label, question, values });
export const DIMENSIONS = {
  hook_type: d('Hook type', 'Why the first second makes you keep watching (the first on-screen text or line)', {
    curiosity: 'a question or a gap the video closes', specificity: 'an exact time, place, object or number',
    proof: 'something shown, not claimed', urgency: 'a now-or-never moment', contrarian: 'the opposite of what people expect',
    mechanism: 'how the thing works, in one move', identity: 'the viewer recognises themself' }),
  angle_type: d('Angle', 'The emotional door the video walks through', {
    pain: 'a moment that hurts a little', desire: 'something they want right now', proof: 'something they can see is real',
    identity: '"this is so me / so us"', contrarian: 'a belief turned around', urgency: 'a reason that is about now' }),
  awareness_stage: d('Awareness', 'Who it is written for (Schwartz)', {
    unaware: 'does not see the problem; the lived moment only', 'problem-aware': 'knows the pain; the pain in their words',
    'solution-aware': 'knows a kind of solution exists; the better way', 'product-aware': 'knows the product; the feature',
    'most-aware': 'already a user; the action' }),
  framework: d('Framework', 'The shape of the whole video', {
    'setup-payoff': 'a setup, then a payoff that flips it', pov: 'a POV situation the viewer lives',
    'problem-solution-proof': 'a problem, the fix, then proof', 'hook-demo-cta': 'a hook, a product demo, an ask',
    other: 'a clear shape outside these (list, reaction, story, trend template)' }),
  opening: d('Opening', 'The surface form of the first 1-3 seconds (what it is, not why it works)', {
    question: 'asks a question', statement: 'states a claim or observation', pov_text: 'on-screen "POV:" or "me when" text',
    dialogue: 'people talking or a quoted line', visual_action: 'an action or image without words', reaction: 'someone reacting',
    text_overlay: 'on-screen text carries it while nobody speaks' }),
  emotion: d('Emotion', 'The feeling the video asks for most explicitly (not how viewers actually felt)', {
    amusement: 'humour, entertainment', recognition: '"same", relief at being seen', craving: 'appetite, food you want now',
    aspiration: 'a better self or life', surprise: 'an unexpected reveal', concern: 'worry, risk, loss', neutral: 'mostly informative' }),
  humor: d('Humour device', 'The main comic device, if any', {
    none: 'not trying to be funny', exaggeration: 'a relatable thing blown up', irony: 'saying the opposite of what is meant',
    absurd: 'escalation past logic', self_deprecation: 'laughing at oneself', physical: 'bodies, faces, slapstick',
    wordplay: 'a pun or play on words', twist: 'the last beat flips the setup' }),
  payoff: d('Payoff', 'How the video resolves', {
    twist: 'an unexpected turn', punchline: 'a closing joke', reveal: 'something shown at the end', resolution: 'the problem gets solved',
    loop: 'the end runs back into the start', none: 'no clear payoff' }),
  cta: d('Call to action', 'The explicit ask, spoken or on screen (not the caption)', {
    none: 'no explicit ask', follow: 'follow or subscribe', engage: 'like, save or share', comment: 'comment or reply',
    tag_friend: 'tag or send to a friend', visit: 'link, profile or download', order: 'buy, order or book', multiple: 'several asks' }),
  brand_role: d('Brand role', 'Where the brand sits in the video', {
    no_brand: 'no brand at all', hero: 'the product is the protagonist', in_scene: 'the product is in the scene, not the subject',
    end_card: 'the brand appears only at the end', creator_partner: 'a creator speaks for the brand (paid or gifted)',
    brand_voice: 'the brand account talks in its own voice, often about culture, not the product' }),
  offer: d('Offer', 'The commercial offer, if any (FeedMe runs none; competitors do)', {
    none: 'no offer', discount: 'a price cut, code or % off', free_delivery: 'free or cheaper delivery',
    bundle: 'a combo, meal deal or multi-buy', new_item: 'a new or limited product', giveaway: 'a contest, freebie or sample',
    loyalty: 'points, a membership or a pass' }),
  proof: d('Proof', 'How it supports what it says (the support offered, not whether it is true)', {
    none: 'no support offered', demo: 'the product shown doing its job', testimonial: 'a customer or creator vouches for it',
    numbers: 'a number: minutes, price, rating, users', comparison: 'set against an alternative',
    authority: 'an expert, press, award or famous name', social: 'a crowd: everyone uses it, sold out, trending' }),
  objection: d('Objection', 'The doubt it answers, if any', {
    none: 'no doubt addressed', price: 'it costs too much', time: 'it takes too long or is a hassle', quality: 'is it good, fresh, real',
    trust: 'is it safe, honest, reliable', choice: 'too many options, cannot decide', fit: 'is it for someone like me' }),
  production: d('Production', 'How it was made', {
    phone_lofi: 'one phone, little editing', talking_head: 'a person talking to camera', edited_montage: 'many cuts, music, effects',
    animation: 'animation or illustration', screen_recording: 'a recorded screen or app', ugc_style: 'made to look like a customer video',
    studio: 'lit, staged, high production' }),
};
// What the pages show (vetto-brand's words, 8 Oct 2026): a short name and a short question per dimension, in three
// groups, for Radar → Patterns' "Group by". Display only: the prompts keep DIMENSIONS above.
export const GROUPS = [
  ['The video', ['opening', 'hook_type', 'framework', 'payoff', 'humor', 'production']],
  ['The viewer', ['angle_type', 'emotion', 'awareness_stage', 'objection']],
  ['The brand', ['brand_role', 'cta', 'offer', 'proof']],
];
const SHOWN = {
  opening: ['First seconds', 'What you see in the first 1-3 seconds'], hook_type: ['Hook', 'Why people keep watching after the first second'],
  framework: ['Shape', 'How the whole video is built'], payoff: ['Ending', 'How it lands'], humor: ['Joke type', 'The main comic device, if any'],
  production: ['Made with', 'Phone, studio, animation…'], angle_type: ['Way in', 'A pain, a wish, “so me”…'], emotion: ['Feeling', 'The feeling it asks for'],
  awareness_stage: ['Who it’s for', 'From “doesn’t see the problem” to “already a user”'], objection: ['Doubt it answers', 'The doubt it answers, if any'],
  brand_role: ['Where the brand is', 'Where the brand sits in the video'], cta: ['The ask', 'What it asks you to do'], offer: ['Offer', 'The commercial offer, if any'],
  proof: ['Proof', 'How it backs up what it says'],
};
export const shown = k => ({ name: SHOWN[k]?.[0] || DIMENSIONS[k]?.label || k, question: SHOWN[k]?.[1] || DIMENSIONS[k]?.question || '' });

// Beats in the timed structure use these roles.
export const BEATS = ['hook', 'setup', 'escalation', 'twist', 'payoff', 'cta', 'other'];

// The schema as prompt text. The offer question names brand 1 in the data (the Radar pages show it as it is); the prompt names the current brand.
export function spec(ctx = brandCtx()) {
  const dims = Object.entries(DIMENSIONS).map(([k, v]) =>
    `- ${k}: ${v.question.replaceAll('FeedMe', ctx.core.name)}. One of: ${Object.entries(v.values).map(([x, m]) => `${x} (${m})`).join('; ')}; or unclear.`).join('\n');
  return `anatomy: an object with one entry per dimension, each {value, confidence (0-1, how sure you are)}. Use "unclear" when the video does not show enough; do not guess.\n${dims}`;
}

// Claude's answer, held to the vocabulary: unknown values become "unclear", confidence is clamped.
export function clean(raw) {
  const labels = {};
  for (const [k, def] of Object.entries(DIMENSIONS)) {
    const a = raw?.[k];
    const value = String(a?.value ?? a ?? '').trim().toLowerCase().replace(/\s+/g, '_');
    const known = Object.hasOwn(def.values, value);
    const c = Number(a?.confidence);
    labels[k] = { value: known ? value : 'unclear', confidence: known && Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : 0 };
  }
  return { version: VERSION, labels, review: CORE.some(k => labels[k].value === 'unclear' || labels[k].confidence < GUESS_BELOW) };
}

export const beat = b => (BEATS.includes(String(b || '').toLowerCase()) ? String(b).toLowerCase() : 'other');
export const label = v => String(v || 'unclear').replace(/[_-]/g, ' ');

// A test keeps the shared lists equal to the slip-box's.
export const SHARED = { hook_type: playbook.HOOK_TYPES, angle_type: playbook.ANGLE_TYPES, awareness_stage: playbook.AWARENESS, framework: playbook.FRAMEWORKS };
