// "Everyone's doing it" (Marino and Dumitru, 8 Oct 2026): a free check, from local data only, of how original a remix or
// a plan is. No Claude call, nothing paid. It is a precedent to read, never a block: Use and Make it stay.
// - How close it is to its original: the same hook, the same words on screen, the same scenes ("only the logo changed").
// - How many brands already use the trend's format: other saves in the Radar (same shape in the labels, or the same words
//   in the format's name) and the winning ads in the Ads library (the Spyglass category the format falls in).
// - For a remix, how many brands already did its new part: saves and ads that share its new words.
// Each answer is Fresh, Common or Everyone's doing it, with the proof: which brands, which saves, which ads.
import { all, json } from './db.js';
import { B } from './brand-context.js';
import * as winning from './winning.js';

export const LABELS = { fresh: 'Fresh', common: 'Common', everyone: "Everyone's doing it" };
export const TONES = { fresh: 'ok', common: '', everyone: 'warn' };
// Where the words change. Precedents, not rules: they are here to be moved when the team sees they read wrong.
export const LIMITS = {
  formatCommon: 3, formatEveryone: 8, // brands that already use the format
  mixCommon: 1, mixEveryone: 3, // brands that already did the remix's new part
  // The share of the shorter text's words found in the other, for "the same hook", "the same words on screen", "the same scenes".
  sameHook: 0.6, sameWords: 0.5, sameScenes: 0.6,
};

// ---------------------------------------------------------------- words
const STOP = new Set(`a an the and or but of to in on at for with from by is are was were be been being it its this that these those
i you he she we they me my your our their his her them us as so if then than too very just not no do does did have has had will would can could
into over under up down out about after before when while where who what which why how all any each more most some such only own same other there
here also one two three again still even get gets got make makes made like gets new old first last next every them its it's s t
video clip shot scene frame framed camera viewer people person call plan question present show line text caption time way thing moment end start
beat cut turn look take put say said post`.split(/\s+/));
// FeedMe's own words: a remix that says "swipe" or "order" is not a copy of anyone for that.
const OURS = new Set(['feedme', 'feedmeplzthank', 'swipe', 'order', 'ordering', 'food', 'app', 'delivery', 'dish', 'dinner', 'lunch', 'eat', 'hungry', 'meal', 'group',
  'voucher', 'deal', 'offer', 'menu', 'restaurant']);
const stem = w => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 4 && /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2)
  : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export const words = t => (String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]+/g) || [])
  .filter(w => w.length > 2 && !STOP.has(w)).map(stem);
const bag = t => new Set(words(t));
// The share of the smaller text's words that the other has too; 0 when either has fewer than two words.
export function overlap(a, b) {
  const A = a instanceof Set ? a : bag(a), B = b instanceof Set ? b : bag(b);
  if (A.size < 2 || B.size < 2) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}
const firstLine = t => String(t ?? '').split('\n')[0].trim();

// ---------------------------------------------------------------- the original
const label = (a, dim) => a?.anatomy?.labels?.[dim]?.value || null;
// The shape of a video in the Radar's labels: these four the same, and a framework more precise than "other".
const SHAPE = ['framework', 'opening', 'production', 'payoff'];
export function originalOf(a = {}) {
  return {
    hook: [a.hook?.on_screen_text, a.hook?.verbal, a.parts?.copy?.hook].filter(Boolean).join(' '),
    lines: [a.hook?.on_screen_text, a.parts?.copy?.hook, ...(a.parts?.copy?.lines || [])].filter(Boolean).join(' '),
    scenes: [a.video_summary, ...(a.structure || []).map(b => b.what)].filter(Boolean).join(' '),
    all: [a.format_name, a.format_definition, a.video_summary, a.mechanics, a.hook?.on_screen_text, a.hook?.verbal, ...(a.structure || []).map(b => b.what)].filter(Boolean).join(' '),
  };
}

// The Ads library's categories (Spyglass) a format falls in, read from its name and definition. Only the categories that
// are a format: "Organic" and "Discount or Offer" say how an ad runs, not what it looks like.
const CATEGORY_WORDS = [
  ['Street Interview', /\b(vox[- ]?pops?|street interviews?|stranger next to you|asks? strangers?)\b/],
  ['Skit', /\b(skits?|sketch(es)?|acted scene|role[- ]?play)\b/],
  ['Meme', /\b(memes?|meme template|parody|lip[- ]?sync(ed|ing)?)\b/],
  ['Text Overlay', /\b(text overlay|text[- ]on[- ](screen|photo)|caption over|static[- ]caption)\b/],
  ['Reply', /\b(repl(y|ies) to (a |the )?comments?|comment reply)\b/],
  ['Testimonial', /\b(testimonials?|customer review)\b/],
  ['Unboxing', /\bunbox(ing)?\b/],
  ['Storytime', /\bstory ?time\b/],
  ['Day in the life', /\b(day in the life|get ready with me|grwm|morning routine|vlog)\b/],
  ['Fake Interface', /\b(fake (interface|chat|screen|app)|chat[- ]screenshots?|notification|imessage|whatsapp)\b/],
  ['Comparison', /\b(comparison|compared?|versus|vs\.?|before[ /-]and[ /-]after|side by side|\d+[- ]years[- ]apart|then and now)\b/],
  ['Explainer', /\b(explainer|how it works|tutorial|step[- ]by[- ]step|life ?hacks?)\b/],
  ['Announcement', /\bannouncements?\b/],
];
export const categoriesOf = a => {
  const t = `${a?.format_name || ''} ${a?.format_definition || ''}`.toLowerCase();
  return CATEGORY_WORDS.filter(([, re]) => re.test(t)).map(([c]) => c);
};

// ---------------------------------------------------------------- who already uses it
const loadSaves = () => all(`SELECT id, author_name, signal, analysis, duplicate_of FROM radar_items WHERE brand_id = ? AND analysis IS NOT NULL ORDER BY id DESC`, B())
  .map(r => ({ id: r.id, author: r.author_name || '', signal: r.signal, dup: r.duplicate_of, a: json(r.analysis, null) || {} }))
  .filter(r => firstLine(r.a.format_name));
const brandsOf = (saves, ads) => [...new Set([...saves.map(s => s.author).filter(Boolean), ...ads.map(x => x.brand).filter(Boolean)])];

// The brands that already use this save's format: Radar saves with the same shape (framework, opening and production all
// labelled and equal) or with at least two of the same words in the format's name, and Ads library ads in its category.
// `ctx` ({ saves, lib }) lets a page check several things on one read of the data.
export function formatCrowd(item, ctx = {}) {
  const a = json(item?.analysis, null) || {};
  const { saves, lib } = ready(ctx);
  const shape = SHAPE.map(d => label(a, d));
  const shaped = shape.every(Boolean) && shape[0] !== 'other';
  const name = bag(a.format_name);
  const matched = saves.filter(s => s.id !== item.id && s.dup !== item.id && s.id !== item.duplicate_of && (
    (shaped && SHAPE.every((d, k) => label(s.a, d) === shape[k]))
    || (name.size >= 2 && [...bag(s.a.format_name)].filter(w => name.has(w)).length >= 2)));
  const cats = categoriesOf(a);
  const ads = cats.length ? (lib.items || []).filter(x => x.categories.some(c => cats.includes(c))) : [];
  const brands = brandsOf(matched, ads);
  const key = brands.length >= LIMITS.formatEveryone ? 'everyone' : brands.length >= LIMITS.formatCommon ? 'common' : 'fresh';
  return { key, label: LABELS[key], brands, categories: cats,
    saves: matched.map(s => ({ id: s.id, author: s.author, format: firstLine(s.a.format_name) })),
    ads: ads.map(x => ({ brand: x.brand, title: firstLine(x.title || x.hook) || x.categories.join(', '), categories: x.categories })) };
}

// The words for the remix prompt: how common the format is, and who uses it, so the remixes move away from them.
export function crowdLine(c) {
  if (!c?.brands.length) return '';
  const who = c.brands.slice(0, 6).join(', ');
  return `${c.brands.length === 1 ? '1 brand already uses' : `${c.brands.length} brands already use`} this format (${who}${c.brands.length > 6 ? ', …' : ''}): stay away from what they did.`;
}

// The texts the new part of a remix is looked for in, and how many of them hold each word: a word most of them use
// ("group", "video") says nothing about who did the same thing.
const saveText = s => [s.a.format_name, s.a.format_definition, s.a.video_summary].join(' ');
const adText = x => [x.title, x.hook, x.mechanism].join(' ');
function corpus(ctx) {
  if (ctx.df) return ctx;
  const docs = [...(ctx.saves || []).map(saveText), ...((ctx.lib?.items) || []).map(adText)].map(bag);
  const df = new Map();
  for (const d of docs) for (const w of d) df.set(w, (df.get(w) || 0) + 1);
  return Object.assign(ctx, { df, docs: docs.length });
}
// A word is telling when at most this share of the texts hold it.
const RARE = 0.03;

// The saves and ads that share a remix's new part: at least two telling words of its twist that are neither the
// original's nor FeedMe's own.
function mixCrowd(x, item, o, ctx) {
  const own = bag(o.all);
  corpus(ctx);
  const rare = w => (ctx.df.get(w) || 0) <= Math.max(1, ctx.docs * RARE);
  const key = new Set(words(x.twist).filter(w => !own.has(w) && !OURS.has(w) && rare(w)));
  if (key.size < 2) return { saves: [], ads: [], brands: [] };
  const hits = text => [...bag(text)].filter(w => key.has(w)).length >= 2;
  const saves = ctx.saves.filter(s => s.id !== item.id && hits(saveText(s)));
  const ads = (ctx.lib.items || []).filter(y => hits(adText(y)));
  return { saves: saves.map(s => ({ id: s.id, author: s.author, format: firstLine(s.a.format_name) })), ads: ads.map(y => ({ brand: y.brand, title: firstLine(y.title || y.hook) })), brands: brandsOf(saves, ads) };
}

const verdict = (signs, crowd = 0, format = 'fresh') =>
  (signs >= 2 || crowd >= LIMITS.mixEveryone || (format === 'everyone' && signs >= 1) ? 'everyone' : signs === 1 || crowd >= LIMITS.mixCommon ? 'common' : 'fresh');

// One remix (lib/remix.js): its hook against the original's, its new part against the original's scenes, and who
// already did that new part. `format` is formatCrowd(item), shown with it.
export function checkRemix(x, item, ctx = {}, format = null) {
  const a = json(item?.analysis, null) || {};
  const o = originalOf(a);
  const signs = [];
  if (overlap(x.hook, o.hook) >= LIMITS.sameHook) signs.push(`The same hook as the original: “${firstLine(a.hook?.on_screen_text || a.parts?.copy?.hook || a.hook?.verbal)}”.`);
  if (overlap(x.twist, o.scenes) >= LIMITS.sameScenes) signs.push('Its new part retells the original’s scenes.');
  const mix = mixCrowd(x, item, o, ready(ctx));
  const why = [...signs, ...(mix.brands.length ? [`${mix.brands.length === 1 ? '1 brand' : `${mix.brands.length} brands`} already did something like its new part: ${mix.brands.slice(0, 5).join(', ')}.`] : [])];
  const key = verdict(signs.length, mix.brands.length, format?.key);
  return { key, label: LABELS[key], why, saves: mix.saves, ads: mix.ads, brands: mix.brands };
}

// One plan (a deep adaptation): its hook, its words on screen and its scenes against the original's.
export function checkPlan(x, item, format = null) {
  const a = json(item?.analysis, null) || {};
  const o = originalOf(a);
  const beats = x.timed_beats || [];
  const why = [];
  if (overlap(x.hook, o.hook) >= LIMITS.sameHook) why.push('The same hook as the original.');
  if (overlap(beats.map(b => b.on_screen).join(' '), o.lines) >= LIMITS.sameWords) why.push('The same words on screen.');
  if (overlap(beats.map(b => b.ours).join(' '), o.scenes) >= LIMITS.sameScenes) why.push('The same scenes.');
  const key = verdict(why.length, 0, format?.key);
  return { key, label: LABELS[key], why };
}

// Everything a page needs, on one read of the saves and the library.
export const context = () => ({ saves: loadSaves(), lib: winning.load() });
function ready(ctx) {
  if (!ctx.saves) ctx.saves = loadSaves();
  if (!ctx.lib) ctx.lib = winning.load();
  return ctx;
}
