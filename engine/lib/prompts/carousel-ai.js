// studio: the prompts of the photo carousel: cover directions, the picture inspector, the cover judge, the daily carousel.
// Each has a demo answer next to it and runs inside trace.context({task}). Text goes through ask(), pictures never here.
import { modes } from '../config.js';
import * as trace from '../trace.js';
import { ask } from '../claude/client.js';
import { str, arr, outputLanguage } from './shared.js';
import { brandCtx } from '../brand-kit-store.js';

export const SLIDE_MAX_WORDS = 22;
export const RUBRIC_KEYS = ['stopping_power', 'fits_hook', 'brand_fit', 'text_space', 'image_quality'];

const num = v => (typeof v === 'number' && v >= 0 && v <= 10 ? v : null);
const cleanScores = s => (s && typeof s === 'object' && RUBRIC_KEYS.every(k => num(s[k]) !== null) ? Object.fromEntries(RUBRIC_KEYS.map(k => [k, s[k]])) : null);
// ask() throws this one when the answer is prose: for the inspector and the judge that is "no answer", not a crash.
const isProse = e => /did not return valid JSON/.test(e?.message || '');

// ---------------------------------------------------------------- cover directions
// n different looks for a cover background; `note` is the team's redraft note (D134).
export async function writeCoverDirections({ title, slides = [], note = '', n = 3, ctx = brandCtx() }) {
  const count = Math.max(1, Math.min(6, Math.round(Number(n)) || 3));
  if (modes.claude === 'demo') return Array.from({ length: count }, (_, i) => ({ prompt: `[demo] Direction ${i + 1}: a calm ${ctx.words.domain} scene, no words.`, why: '[demo] –' }));
  const story = arr(slides, 8).map((s, i) => `${i + 1}. ${str(s?.text, 300)}`).join('\n');
  const r = await trace.context({ task: 'cover_directions' }, () => ask(`You art-direct the cover of a TikTok photo carousel for ${ctx.core.name}, ${ctx.words.descriptor}.
Carousel title: "${str(title, 200)}"
The slides, in order:
${story || '(no slides yet)'}
${note ? `\nThe team's note on the last cover (follow it): "${str(note, 400)}"\n` : ''}
Write ${count} different visual directions for the cover BACKGROUND. Each is one picture a photo model can paint: a subject, a setting, a light, a camera view. They must differ in subject and mood, not only in wording. The words are added later by a renderer, so the picture has no text, letters, numbers, logos or people unless a slide asks for them. Keep calm empty space in the upper third.

Return: {"directions": [{"prompt": string (the picture, 1-2 sentences), "why": string (one sentence: why it stops the scroll for this story)}]} with exactly ${count} items.`, { maxTokens: 2000, task: 'cover_directions' }));
  const list = Array.isArray(r) ? r : r?.directions;
  return arr(list, count).map(d => ({ prompt: str(d?.prompt, 500).trim(), why: str(d?.why, 300).trim() })).filter(d => d.prompt);
}

// ---------------------------------------------------------------- the picture inspector
// facts has the shape lib/hard-rules.js reads; breaks_safety holds 0-based numbers of ctx.hard_rules.safety.
const bool = v => (typeof v === 'boolean' ? v : null);
const cleanFacts = r => ({
  contains_text: bool(r.contains_text), contains_logo: bool(r.contains_logo), contains_people: bool(r.contains_people),
  breaks_safety: Array.isArray(r.breaks_safety) ? r.breaks_safety.slice(0, 20) : null,
  matches_description: bool(r.matches_description), notes: str(r.notes, 300),
});

export async function inspectImage({ image, slideText, background, ctx = brandCtx(), rubric = false }) {
  const lines = ctx.hard_rules?.safety || [];
  if (modes.claude === 'demo') {
    return { facts: { contains_text: false, contains_logo: false, contains_people: false, breaks_safety: [], matches_description: true, notes: '[demo] not checked' },
      scores: rubric ? Object.fromEntries(RUBRIC_KEYS.map(k => [k, 5])) : null };
  }
  const safety = lines.length ? lines.map((l, i) => `${i}. ${l}`).join('\n') : '(no lines)';
  const prompt = `You check one background picture for a slide of a TikTok photo carousel. Words are added later by a renderer, so the picture itself must contain no text. Look at the attached picture.
The slide says: "${str(slideText, 300)}"
The background should show: ${str(background, 500)}

The brand's safety lines, numbered:
${safety}

Return one JSON object: {"contains_text": boolean (any letters, words, numbers or watermarks visible), "contains_logo": boolean (any logo or brand mark), "contains_people": boolean (any person, face, hand, body or character), "breaks_safety": array of the numbers of the safety lines the picture breaks (empty when none), "matches_description": boolean (the main subject is what the background should show, with nothing wrong or impossible in it), "notes": string (one sentence)${rubric
    ? `, "scores": {"stopping_power": 0-10, "fits_hook": 0-10 (the picture suits what the slide says), "brand_fit": 0-10, "text_space": 0-10 (calm empty space where words can be read), "image_quality": 0-10 (no artefacts, no warped objects)}`
    : ''}}`;
  let r;
  try { r = await trace.context({ task: 'inspect_image' }, () => ask(prompt, { maxTokens: 1000, images: [image], task: 'inspect_image' })); } catch (e) {
    if (isProse(e)) return { facts: null, scores: null };
    throw e;
  }
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { facts: null, scores: null };
  return { facts: cleanFacts(r), scores: rubric ? cleanScores(r.scores) : null };
}

// ---------------------------------------------------------------- the cover judge (judge-v1)
// The model sees the cover and the caption, never the post's numbers or its date. `askOpts` lets the judge run pick a model.
export async function judgePost({ image = null, caption, ctx = brandCtx(), askOpts = {} }) {
  if (modes.claude === 'demo') return { scores: Object.fromEntries(RUBRIC_KEYS.map(k => [k, 5])), notes: '[demo] not judged' };
  const prompt = `You rate the cover of a TikTok photo carousel that a brand account has already posted. Judge how well it would make a viewer stop scrolling and open it. ${image ? 'The cover is the attached picture.' : 'No picture is available: rate from the caption alone.'}
Account: ${ctx.core.name}, ${ctx.words.descriptor}.
Caption: "${str(caption, 500)}"

Return one JSON object only, no markdown: {"scores": {"stopping_power": 0-10, "fits_hook": 0-10 (the cover and caption tell one clear story), "brand_fit": 0-10, "text_space": 0-10 (the words on the cover are easy to read), "image_quality": 0-10 (no artefacts, no warped objects)}, "notes": string (one sentence)}`;
  const r = await trace.context({ task: 'judge' }, () => ask(prompt, { maxTokens: 800, images: image ? [image] : [], task: 'judge', ...askOpts }));
  return { scores: cleanScores(r?.scores), notes: str(r?.notes, 300) };
}

// ---------------------------------------------------------------- the daily carousel
const asText = v => (v && typeof v === 'object' ? Object.values(v).filter(x => typeof x === 'string' && x).join(' - ') : str(v, 600));

export async function writeDailyCarousel({ item, remix = null, exploration = null, ctx = brandCtx() }) {
  if (modes.claude === 'demo') {
    return cleanDaily({ title: '[demo] Today\'s carousel', caption: '[demo] caption', slides: Array.from({ length: 5 }, (_, i) => ({ text: `[demo] slide ${i + 1}`, bg: `[demo] a calm ${ctx.words.domain} scene` })) });
  }
  const source = [`Idea: ${str(item?.title, 200)}`, item?.why && `Why it works: ${str(item.why, 300)}`, item?.territory && `Territory: ${str(item.territory, 120)}`, item?.mechanism && `Mechanism: ${str(item.mechanism, 120)}`].filter(Boolean).join('\n');
  const twist = remix ? `\nThe team's remix to follow: ${[remix.title, remix.hook && `hook "${str(remix.hook, 200)}"`, remix.twist && `twist: ${str(remix.twist, 300)}`, remix.for_whom && `for ${str(remix.for_whom, 120)}`].filter(Boolean).join('; ')}` : '';
  const explore = exploration ? `\nThis one is an exploration, a direction the account has not tried: ${asText(exploration)}` : '';
  const r = await trace.context({ task: 'daily_carousel' }, () => ask(`You write one TikTok photo carousel for ${ctx.core.name}, ${ctx.words.descriptor}. Write in ${outputLanguage(ctx)}.${ctx.audience?.primary ? ` The audience: ${ctx.audience.primary}.` : ''}
${source}${twist}${explore}

Write 5 to 8 slides. Slide 1 is the hook: it must stop the scroll alone. The last slide closes the story. Each slide's text is at most ${SLIDE_MAX_WORDS} words and stands without the others open. Each slide's bg describes its background picture: a subject, a setting, a light. A bg has no text, letters, numbers, logos or people. Invent no offers, prices or claims, and name no competitor.

Return: {"title": string (at most 8 words), "caption": string (under 150 characters plus at most 3 hashtags), "slides": [{"text": string, "bg": string}]}`, { maxTokens: 4000, task: 'daily_carousel' }));
  return cleanDaily(r);
}

function cleanDaily(r) {
  const slides = arr(r?.slides, 8).map(s => ({ text: str(s?.text, 300).trim(), bg: str(s?.bg, 300).trim() })).filter(s => s.text);
  if (slides.length < 3) throw new Error('The writer gave too few slides.');
  return { title: str(r.title, 120).trim(), caption: str(r.caption, 300).trim(), slides };
}
