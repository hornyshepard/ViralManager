// Text looks: how the words on screen are drawn, in the videos (lib/hypit-source.js), the carousels (lib/carousel.js) and
// the statics (lib/statics.js). This file is the one registry of the looks, their faces and their shortcuts.
// The starting point (the team, 7 Oct 2026): about 90% of the content should feel made by a person, in the text TikTok and
// Instagram draw themselves, without the brand's typefaces and colours. So the words start as TikTok Classic: TikTok Sans,
// white, with a black outline, no shadow and no animation, the end line on a plain white box. The brand look (Lilita One,
// the pink accent, the cream end card) is the default for the pieces the team marks "Branded" (campaigns and elaborate
// pieces). These are defaults, not limits: any piece, and any text in it, can take any look.
// The font kit (production plan, step 1.8): TikTok's in-app styles (Classic, Typewriter, Handwriting, Neon, Serif), the
// 14 Instagram styles, and presets made from the GRWM examples the team sent. Each face is the original when it is freely
// licensed, else the closest free look-alike, compared by eye on rendered samples. Every file is from github.com/google/fonts
// and its licence is next to it in public/fonts. Each look has a one-key shortcut (`key`): 1-8 the TikTok ones, a letter
// the Instagram ones, 0 the brand look. A look can also take one of TikTok's backgrounds (`look@box`, BACKGROUNDS).
// Letter case is left as typed: a look never changes it.
import path from 'node:path';
import { ROOT } from './config.js';
import { WIDTHS, EMOJI_EM } from './font-widths.js';
import { colour, lookOf as kitLook } from './brandbook.js';
import { brandCtx } from './brand-kit-store.js';

const FONT_DIR = path.join(ROOT, 'public', 'fonts');
const face = (family, name, weight, { style = 'normal', axes = null, css = family, licence } = {}) =>
  ({ family, css, name, file: path.join(FONT_DIR, name), weight, style, ...(axes ? { axes } : {}), licence });
// The faces, by id. Hypit takes one exact face per file (`asset:Font`), so a variable family is cut to the one static
// instance a look uses (fontTools), except Dancing Script, whose licence reserves its name for unmodified files: its file is
// the original variable one and the look sets its weight axis when it draws (Hypit <typo:Axis>, CSS font-variation-settings).
// `css` is the family name the pages give each face (public/fonts.css, the carousels and the statics), unique per face.
// TikTok Sans: TikTok's own typeface (github.com/tiktok/TikTokSans, via github.com/google/fonts), weight 700 at 36 pt.
// display and reading are the library's Branded preset: Lilita One and Onest (the brand of a kit reads its own faces
// through lib/brandbook.js fontsOf). Barlow Condensed Bold is the meme face, for words over an original
// whose own words are clearly a meme caption.
export const FACES = {
  native: face('TikTok Sans', 'TikTokSans-Bold.ttf', 700, { licence: 'TikTokSans-OFL.txt' }),
  display: face('Lilita One', 'LilitaOne-Regular.ttf', 400, { licence: 'LilitaOne-OFL.txt' }),
  reading: face('Onest', 'Onest-Bold.ttf', 700, { licence: 'Onest-OFL.txt' }),
  meme: face('Barlow Condensed', 'BarlowCondensed-Bold.ttf', 700, { licence: 'BarlowCondensed-OFL.txt' }),
  typewriter: face('Courier Prime', 'CourierPrime-Bold.ttf', 700, { licence: 'CourierPrime-OFL.txt' }),
  handwriting: face('Dancing Script', 'DancingScript-Variable.ttf', 700, { axes: { wght: 700 }, licence: 'DancingScript-OFL.txt' }),
  neon: face('Barlow Condensed', 'BarlowCondensed-SemiBold.ttf', 600, { css: 'Barlow Condensed SemiBold', licence: 'BarlowCondensed-OFL.txt' }),
  serif: face('Gelasio', 'Gelasio-Bold.ttf', 700, { licence: 'Gelasio-OFL.txt' }),
  grwm: face('Sansita', 'Sansita-BlackItalic.ttf', 900, { style: 'italic', licence: 'Sansita-OFL.txt' }),
  modern: face('Instrument Sans', 'InstrumentSans-CondensedMedium.ttf', 500, { css: 'Instrument Sans Condensed', licence: 'InstrumentSans-OFL.txt' }),
  grotesk: face('Instrument Sans', 'InstrumentSans-Bold.ttf', 700, { licence: 'InstrumentSans-OFL.txt' }),
  signature: face('Meow Script', 'MeowScript-Regular.ttf', 400, { licence: 'MeowScript-OFL.txt' }),
  editor: face('Space Mono', 'SpaceMono-Regular.ttf', 400, { licence: 'SpaceMono-OFL.txt' }),
  poster: face('Calistoga', 'Calistoga-Regular.ttf', 400, { licence: 'Calistoga-OFL.txt' }),
  bubble: face('Coiny', 'Coiny-Regular.ttf', 400, { licence: 'Coiny-OFL.txt' }),
  deco: face('Didact Gothic', 'DidactGothic-Regular.ttf', 400, { licence: 'DidactGothic-OFL.txt' }),
  squeeze: face('Anton', 'Anton-Regular.ttf', 400, { licence: 'Anton-OFL.txt' }),
  strong: face('Montserrat', 'Montserrat-ExtraBoldItalic.ttf', 800, { style: 'italic', licence: 'Montserrat-OFL.txt' }),
  comic: face('Comic Neue', 'ComicNeue-Bold.ttf', 700, { licence: 'ComicNeue-OFL.txt' }),
  elegant: face('Bodoni Moda', 'BodoniModa-Italic.ttf', 400, { style: 'italic', licence: 'BodoniModa-OFL.txt' }),
  directional: face('Nunito Sans', 'NunitoSans-CondensedMedium.ttf', 500, { css: 'Nunito Sans Condensed', licence: 'NunitoSans-OFL.txt' }),
  literature: face('Source Serif 4', 'SourceSerif4-Regular.ttf', 400, { licence: 'SourceSerif4-OFL.txt' }),
  thin: face('Source Serif 4', 'SourceSerif4-Light.ttf', 300, { css: 'Source Serif 4 Light', licence: 'SourceSerif4-OFL.txt' }),
  // Colour emoji (✨📚🤫): Noto Color Emoji, its COLRv1 colour table (the one Chrome and Hypit's renderer draw) as WOFF2,
  // with no glyph removed. Bundled, so a server without emoji fonts draws them too.
  emoji: face('Noto Color Emoji', 'NotoColorEmoji-COLRv1.woff2', 400, { licence: 'NotoColorEmoji-OFL.txt' }),
};
// The files the engine copies to Hypit's assets (lib/production.js ensureFonts) and serves at /static/fonts: the brand
// Branded faces (with Onest's variable file, for the statics) and every face above, each once.
const ONEST_VARIABLE = { name: 'Onest-Variable.ttf', file: path.join(FONT_DIR, 'Onest-Variable.ttf') };
export const FONT_FILES = [...new Map([FACES.display, ONEST_VARIABLE, FACES.reading, ...Object.values(FACES)].map(f => [f.name, { name: f.name, file: f.file }])).values()];

// ---------------------------------------------------------------- widths
// Emoji, as the renderer sees them: one picture for a whole sequence (flags, keycaps, skin tones, joined families).
export const EMOJI = /(?:\p{RI}\p{RI}|[#*0-9]️?⃣|\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*)/gu;
export const hasEmoji = s => new RegExp(EMOJI.source, 'u').test(String(s ?? ''));
// A text cut into runs of words and runs of emoji, in order: [{ text, emoji }].
export function emojiRuns(s) {
  const out = [];
  let at = 0;
  for (const m of String(s ?? '').matchAll(EMOJI)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index), emoji: false });
    if (out.at(-1)?.emoji) out.at(-1).text += m[0]; else out.push({ text: m[0], emoji: true });
    at = m.index + m[0].length;
  }
  if (at < String(s ?? '').length) out.push({ text: String(s).slice(at), emoji: false });
  return out;
}
// Barlow Condensed Bold over the original, as measured in Chrome (lib/statics.js fit): about 0.47 em a capital and 0.42 em
// anything else. The meme lines are counted in characters (lib/hypit-source.js textFit), as before the kit.
const MEME_EM = ch => (/[A-Z]/.test(ch) ? 470 : ch === ' ' ? 200 : 420);
// The width of a text in ems, in one face, from the face's own advance widths (lib/font-widths.js, read from the files).
// An emoji counts as one Noto Color Emoji; a character outside the tables counts as wide (another script).
// A text's width from one file's table alone (no emoji runs); a file with no table counts as the native face. Onest is
// measured at weight 600 (its variable file's table).
export function tableWidth(text, fileName) {
  const { ascii, other } = WIDTHS[fileName] || WIDTHS[FACES.native.name];
  let w = 0;
  for (const ch of String(text ?? '')) {
    const c = ch.codePointAt(0);
    w += c >= 0x20 && c <= 0x7e ? ascii[c - 0x20] : other[ch] ?? (c > 0x2000 ? 1000 : 650);
  }
  return w / 1000;
}
export function widthOf(text, faceId = 'native') {
  if (faceId === 'display') return tableWidth(text, FACES.display.name);
  if (faceId === 'reading') return tableWidth(text, ONEST_VARIABLE.name);
  const T = WIDTHS[FACES[faceId]?.name] || WIDTHS[FACES.native.name];
  let w = 0;
  for (const run of emojiRuns(String(text ?? ''))) {
    if (run.emoji) { w += [...run.text.matchAll(EMOJI)].length * EMOJI_EM * 1000; continue; }
    for (const ch of run.text) {
      const c = ch.codePointAt(0);
      if (faceId === 'meme') w += c > 0x2000 ? 1000 : MEME_EM(ch);
      else if (c >= 0x20 && c <= 0x7e) w += T.ascii[c - 0x20];
      else if (c === 0xFE0F || c === 0x200D) continue;
      else w += T.other[ch] ?? (c > 0x2000 ? 1000 : 650);
    }
  }
  return w / 1000;
}

// ---------------------------------------------------------------- the looks
// Each part of the words has its face, its size (a share of the canvas width), its room (how many ems of that face a line
// holds in its frame: the frame's width over the size, less room for the outline), its paint and its motion.
// - beat: the words of the video, one beat after another; `accent` paints a beat the script marks "pink".
// - caption: TikTok's classic text for a long line, such as the team's own caption over the original video.
// - end: the end line, the last 1.6 s.
// - spoken: the captions of a voice, a few words at a time; `now` paints the word being said.
// - card: the border of a picture the team puts on top in a card (lib/material.js).
// - slide: a carousel's words and a static's headline, drawn by Chrome.
// A paint is { fill, stroke: { color, width } (outside the glyph), shadow: { color, y, blur }, glow: [{ color, blur, spread }],
// box: { color, padding, radius } (behind each line) }; widths and blurs are pixels at the beat's size on the 1080 canvas.
// "brand" is drawn as every video was before 7 Oct 2026, in the colours and faces of the brand's own kit (brandLook).
const BEAT_W = 0.80;   // the beat and end frames: 80% of the canvas width (lib/hypit-source.js FRAMES)
const CAPTION_W = 0.86;
const r1 = x => Math.round(x * 10) / 10;
const r3 = x => Math.round(x * 1000) / 1000;
const room = (share, size, fill = 0.87) => r1((share / size) * fill);
// A native look from its face and paint. The end line and the spoken captions keep the beat's paint; a "pink" beat stays
// in the look's own colour (pink is the brand's).
function native({ id, label, group, key, face: f, size, lineHeight = 1.15, fill = '#FFFFFF', stroke = null, shadow = null, glow = null, box = null,
  preset = false, outline = null, why }) {
  const paint = { fill, stroke, shadow, glow, box };
  return {
    id, label, group, key, preset, why, face: f, size, lineHeight, outline: outline || stroke?.color || (light(fill) ? '#000000' : '#FFFFFF'), ...paint,
    beat: { face: f, size, room: room(BEAT_W, size), lineHeight, tracking: 0, ...paint, accent: fill, motion: null },
    caption: { face: f, size: r3(size * 0.87), room: room(CAPTION_W, size * 0.87, 0.84), lineHeight, tracking: 0, ...paint },
    end: { face: f, size: r3(size * 0.93), room: room(BEAT_W, size * 0.93, 0.84), lineHeight: Math.max(lineHeight, 1.2), ...paint, motion: null },
    spoken: { face: f, size: r3(size * 0.955), lineHeight, tracking: 0, ...paint, now: fill },
    card: '#FFFFFF',
    slide: { face: f, size, lineHeight, ...paint },
  };
}
// A colour is light when its luminance is over half: a box behind it takes dark words, an outline around it is black.
export function light(hex) {
  const m = /^#?([0-9a-f]{6})/i.exec(String(hex || ''));
  if (!m) return true;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
}
// A soft shadow under plain words, as the apps keep plain text readable on a busy picture.
const SOFT = { color: '#00000059', y: 2, blur: 6 };
const tt = (key, id, label, more) => native({ id, label, group: 'tiktok', key, ...more });
const ig = (key, id, label, more) => native({ id, label, group: 'instagram', key, ...more });

// The Branded look in a brand's paint: its structure (ink), impulse (pink) and ground (cream) colours, and the faces of
// its display and reading fonts.
function brandLook({ ink: INK, pink: PINK, cream: CREAM, display, reading }) {
  return {
    id: 'brand', label: 'Brand', group: 'brand', key: '0', preset: false, why: 'The brand book\'s Lilita One and Onest (OFL), for Branded pieces and campaigns.',
    face: display, size: 0.092, lineHeight: 1.02, fill: '#FFFFFF', stroke: { color: INK, width: 6 }, shadow: { color: `${INK}99`, y: 4, blur: 10 }, glow: null, box: null, outline: INK,
    beat: { face: display, size: 0.092, room: 7.6, lineHeight: 1.02, tracking: 0.5, fill: '#FFFFFF', accent: PINK, stroke: { color: INK, width: 6 }, shadow: { color: `${INK}99`, y: 4, blur: 10 }, motion: 'pop' },
    caption: { face: reading, size: 0.058, room: 12.4, lineHeight: 1.12, tracking: 0.3, fill: '#FFFFFF', stroke: { color: '#000000', width: 7 } },
    end: { face: display, size: 0.08, room: 8.8, lineHeight: 1.3, fill: INK, box: { color: CREAM, padding: '10 22', radius: 14 }, motion: 'pop' },
    spoken: { face: display, size: 0.074, lineHeight: 1.05, tracking: 0.5, fill: '#FFFFFF', now: PINK, stroke: { color: INK, width: 5 }, shadow: { color: `${INK}99`, y: 3, blur: 8 } },
    card: CREAM,
    slide: { face: display, size: 0.092, lineHeight: 1.02, fill: '#FFFFFF', stroke: { color: INK, width: 9 } },
  };
}
export const LOOKS = {
  // TikTok's in-app styles. Classic is TikTok Sans itself; the four others are the closest free faces (the table in PR #82).
  'tiktok-classic': {
    // The outline is about a ninth of the letter size (8 px at 72 px), as thick as in the team's "get ready with me in
    // silence" example (the team's pick, 7 Oct 2026); the counters of e, a and o stay open, on carousels and statics too.
    id: 'tiktok-classic', label: 'TikTok Classic', group: 'tiktok', key: '1', preset: true, why: 'TikTok Sans is TikTok\'s own typeface, under the OFL.',
    face: 'native', size: 0.067, lineHeight: 1.12, fill: '#FFFFFF', stroke: { color: '#000000', width: 8 }, shadow: null, glow: null, box: null, outline: '#000000',
    beat: { face: 'native', size: 0.067, room: 10.4, lineHeight: 1.12, tracking: 0, fill: '#FFFFFF', accent: '#FFFFFF', stroke: { color: '#000000', width: 8 }, shadow: null, motion: null },
    caption: { face: 'native', size: 0.058, room: 12.4, lineHeight: 1.12, tracking: 0, fill: '#FFFFFF', stroke: { color: '#000000', width: 7 } },
    end: { face: 'native', size: 0.062, room: 10.8, lineHeight: 1.3, fill: '#000000', box: { color: '#FFFFFF', padding: '8 18', radius: 12 }, motion: null },
    spoken: { face: 'native', size: 0.064, lineHeight: 1.1, tracking: 0, fill: '#FFFFFF', now: '#FFFFFF', stroke: { color: '#000000', width: 8 }, shadow: null },
    card: '#FFFFFF',
    slide: { face: 'native', size: 0.067, lineHeight: 1.12, fill: '#FFFFFF', stroke: { color: '#000000', width: 8 } },
  },
  'tiktok-typewriter': tt('2', 'tiktok-typewriter', 'TikTok Typewriter', { face: 'typewriter', size: 0.058, lineHeight: 1.18, shadow: SOFT,
    why: 'TikTok\'s Typewriter is a bold monospaced slab; Courier Prime Bold has the same build (compared with a screenshot of TikTok\'s text tool).' }),
  'tiktok-handwriting': tt('3', 'tiktok-handwriting', 'TikTok Handwriting', { face: 'handwriting', size: 0.08, lineHeight: 1.2, shadow: SOFT, outline: '#FFFFFF',
    why: 'TikTok\'s Handwriting is a connected, slanted script; Dancing Script Bold matches its loops and weight.' }),
  'tiktok-neon': tt('4', 'tiktok-neon', 'TikTok Neon', { face: 'neon', size: 0.08, lineHeight: 1.12, fill: '#FFF8E1',
    glow: [{ color: '#F2CD46', blur: 34, spread: 8 }, { color: '#F2CD46', blur: 14, spread: 3 }, { color: '#FFE27A', blur: 5, spread: 1 }],
    why: 'TikTok\'s Neon is a condensed sans with a glow in the picked colour; Barlow Condensed SemiBold has its narrow, rounded build.' }),
  'tiktok-serif': tt('5', 'tiktok-serif', 'TikTok Serif', { face: 'serif', size: 0.064, lineHeight: 1.15, shadow: SOFT,
    why: 'TikTok\'s Serif is Georgia Bold; Gelasio is made metric-compatible with Georgia.' }),
  // Presets made from the team's GRWM examples (7 Oct 2026). TikTok Classic (key 1) is the first: white with a black outline.
  'grwm-serif-shadow': tt('6', 'grwm-serif-shadow', 'GRWM serif shadow', { preset: true, face: 'grwm', size: 0.075, lineHeight: 1.12,
    stroke: { color: '#000000', width: 7 }, shadow: { color: '#00000073', y: 4, blur: 8 },
    why: 'The "GRWM secret event" example: a heavy, soft italic; Sansita Black Italic matched it letter by letter.' }),
  'thin-serif': tt('7', 'thin-serif', 'Thin serif', { preset: true, face: 'thin', size: 0.078, lineHeight: 1.2, shadow: { color: '#00000059', y: 1, blur: 4 },
    why: 'The "Grwm trying new makeup" example: a light book serif; Source Serif 4 Light (Source Serif is also Instagram\'s Literature).' }),
  'pink-outline': tt('8', 'pink-outline', 'Pink, white outline ✨', { preset: true, face: 'grwm', size: 0.066, lineHeight: 1.15, fill: '#F7D7E9',
    stroke: { color: '#FFFFFF', width: 3 },
    why: 'The "GRWM ✨Makeup Tutorial✨" example: TikTok\'s light pink (#F7D7E9) in Sansita Black Italic, with a white outline, as TikTok\'s outline mode draws it (the team\'s pick, 7 Oct 2026).' }),
  // Instagram's 14 styles, from the "Instagram fonts matched in Canva" list, each compared with Instagram's own sample.
  'ig-modern': ig('o', 'ig-modern', 'Instagram Modern', { face: 'modern', size: 0.072,
    why: 'Modern is a condensed grotesque (Canva: Decalotype, not free); Instrument Sans Condensed Medium has its narrow forms.' }),
  'ig-classic': ig('c', 'ig-classic', 'Instagram Classic', { face: 'grotesk', size: 0.066,
    why: 'Classic is a bold neo-grotesque (Canva: Neue Montreal, not free); Instrument Sans Bold is the nearest free one.' }),
  'ig-signature': ig('s', 'ig-signature', 'Instagram Signature', { face: 'signature', size: 0.092, lineHeight: 1.2,
    why: 'Signature is a monoline connected script (Canva: Zing Rust Script, not free); Meow Script follows its rhythm.' }),
  'ig-editor': ig('e', 'ig-editor', 'Instagram Editor', { face: 'editor', size: 0.056, lineHeight: 1.2, why: 'Space Mono itself (OFL).' }),
  'ig-poster': ig('p', 'ig-poster', 'Instagram Poster', { face: 'poster', size: 0.066, why: 'Calistoga itself (OFL).' }),
  'ig-bubble': ig('b', 'ig-bubble', 'Instagram Bubble', { face: 'bubble', size: 0.064, why: 'Coiny itself (OFL).' }),
  'ig-deco': ig('d', 'ig-deco', 'Instagram Deco', { face: 'deco', size: 0.068, why: 'Deco is Century Gothic (not free); Didact Gothic has the same round, light geometry.' }),
  'ig-squeeze': ig('z', 'ig-squeeze', 'Instagram Squeeze', { face: 'squeeze', size: 0.078, lineHeight: 1.1, why: 'Anton itself (OFL).' }),
  'ig-typewriter': ig('t', 'ig-typewriter', 'Instagram Typewriter', { face: 'typewriter', size: 0.058, lineHeight: 1.18,
    why: 'Typewriter is Courier New (not free); Courier Prime is a free Courier, at the weight Instagram shows.' }),
  'ig-strong': ig('r', 'ig-strong', 'Instagram Strong', { face: 'strong', size: 0.062, why: 'Montserrat itself (OFL), ExtraBold Italic as Instagram shows it.' }),
  'ig-meme': ig('m', 'ig-meme', 'Instagram Meme', { face: 'comic', size: 0.066, why: 'Meme is Comic Sans (not free); Comic Neue Bold is its free redraw.' }),
  'ig-elegant': ig('g', 'ig-elegant', 'Instagram Elegant', { face: 'elegant', size: 0.074, why: 'Elegant is Bauer Bodoni Italic (not free); Bodoni Moda Italic is the free Bodoni.' }),
  'ig-directional': ig('i', 'ig-directional', 'Instagram Directional', { face: 'directional', size: 0.068,
    why: 'Nunito Sans (OFL) at its condensed width, as Canva\'s "Nunito Sans Cond." Instagram shows it in capitals: type capitals for that.' }),
  'ig-literature': ig('l', 'ig-literature', 'Instagram Literature', { face: 'literature', size: 0.066, lineHeight: 1.2, why: 'Source Serif (OFL), as Source Serif 4.' }),
  // The registry's Branded look, for its rooms, label and key; it is painted in the neutral look (lib/brandbook.js
  // NEUTRAL_LOOK, written out because that module reads this one). A piece is drawn in look('brand'): the brand's kit.
  brand: brandLook({ ink: '#111111', pink: '#2F6BFF', cream: '#FFFFFF', display: 'display', reading: 'reading' }),
};
export const DEFAULT_LOOK = 'tiktok-classic';
export const GROUPS = { tiktok: 'TikTok', instagram: 'Instagram', brand: 'Brand' };

// ---------------------------------------------------------------- TikTok's backgrounds
// TikTok's "A" button cycles a text through its backgrounds; Instagram's does the same. Any look takes one, written after
// it: "tiktok-classic@box". `outline` keeps the look's colour with an outline; `box` puts the words on a box of the look's
// colour (dark words on a light box); `half-box` on a see-through box; `shadow` gives them a soft shadow; `none` is plain.
export const BACKGROUNDS = { none: 'Plain', outline: 'Outline', box: 'Box', 'half-box': 'See-through box', shadow: 'Shadow' };
const px = (L, em) => Math.max(1, Math.round(L.size * 1080 * em));
const BG = {
  none: () => ({ stroke: null, shadow: null, glow: null, box: null }),
  outline: L => ({ stroke: L.stroke || { color: L.outline, width: px(L, 0.07) }, shadow: null, glow: null, box: null }),
  box: L => ({ fill: light(L.fill) ? '#000000' : '#FFFFFF', stroke: null, shadow: null, glow: null,
    box: { color: L.fill, padding: `${px(L, 0.12)} ${px(L, 0.26)}`, radius: px(L, 0.17), continuity: 'joined' } }),
  'half-box': L => ({ fill: '#FFFFFF', stroke: null, shadow: null, glow: null,
    box: { color: light(L.fill) ? '#00000080' : `${L.fill}99`, padding: `${px(L, 0.12)} ${px(L, 0.26)}`, radius: px(L, 0.17), continuity: 'joined' } }),
  shadow: L => ({ stroke: null, glow: null, box: null, shadow: { color: '#00000080', y: px(L, 0.04), blur: px(L, 0.11) } }),
};
const PARTS = ['beat', 'caption', 'end', 'spoken', 'slide'];
function withBackground(L, base, bg) {
  const paint = BG[bg](L);
  const out = { ...L, id: `${base}@${bg}`, base, background: bg, label: `${L.label}, ${BACKGROUNDS[bg].toLowerCase()}`, preset: false, ...paint };
  for (const part of PARTS) {
    out[part] = { ...L[part], ...paint, ...(part === 'beat' ? { accent: paint.fill ?? L[part].accent } : {}), ...(part === 'spoken' ? { now: paint.fill ?? L[part].now } : {}) };
  }
  // The end line follows the background too: on a look whose end line had a box of its own, its words take the look's colour.
  out.end = { ...out.end, fill: paint.fill ?? (L.end.box ? L.fill : L.end.fill) };
  return out;
}

// A look's name, checked: a look of the registry, or one with a background ("tiktok-classic@box"); anything else is the
// default. `isLook` says whether a name is one, for a person's choice.
const parse = name => {
  const [base, bg, extra] = String(name ?? '').split('@');
  return extra === undefined && Object.hasOwn(LOOKS, base) && (bg === undefined || Object.hasOwn(BACKGROUNDS, bg)) ? { base, bg } : null;
};
export const isLook = name => Boolean(parse(name));
export const lookOf = name => (parse(name) ? String(name) : DEFAULT_LOOK);
const made = new Map();
// A kit font's face in the library (FACES), else the native face.
const faceOfFile = file => Object.keys(FACES).find(k => FACES[k].name === file) || 'native';
// The look itself, with its parts, for a name (lookOf's rules). The Branded look is in the brand's kit (`ctx`, the brand of
// the request by default): its structure, impulse and ground colours, and its display and reading fonts when the
// library has them, the native face otherwise (lib/brandbook.js lookOf).
export function look(name, ctx) {
  const id = lookOf(name);
  const { base, bg } = parse(id);
  let key = id;
  let L = LOOKS[base];
  if (base === 'brand') {
    const c = ctx ?? brandCtx();
    const { fonts } = kitLook(c);
    const paint = { ink: colour('structure', c), pink: colour('impulse', c), cream: colour('ground', c),
      display: faceOfFile(fonts.display.file), reading: faceOfFile(fonts.reading_bold.file) };
    key = `${id} ${Object.values(paint).join(' ')}`;
    if (!made.has(key)) L = brandLook(paint);
  }
  if (!made.has(key)) made.set(key, bg ? withBackground(L, base, bg) : L);
  return made.get(key);
}
// The look a piece starts with, from its branding level (lib/claude.js BRANDING): the brand look when it is "Branded",
// TikTok Classic otherwise. A caller that knows the team's choice passes `look` instead.
export const lookFor = branding => (String(branding ?? '') === 'branded' ? 'brand' : DEFAULT_LOOK);
// The look a production draws in: the one the team picked for it (POST /productions/:id/look), else its branding's.
export const pieceLook = p => (isLook(p?.look) ? String(p.look) : lookFor(p?.branding));
// A look's name inside a Hypit Source, where "@" cannot be part of an id.
export const svmlName = id => String(id).replace('@', '--');

// The shortcuts, one key per look: 1-8 the TikTok styles and presets, a letter the Instagram ones, 0 the brand look.
export const KEYS = Object.fromEntries(Object.values(LOOKS).map(L => [L.key, L.id]));
// The backgrounds in the order TikTok's "A" button cycles them, for a picker that cycles too.
export const BACKGROUND_ORDER = Object.keys(BACKGROUNDS);
// What the look picker shows (lib/html.js lookBar, public/app.js shortcuts): each look with its key, group, face and paint
// (its widest glow, as lookPaint takes one).
export const pickerLooks = () => Object.values(LOOKS).map(R => {
  const L = R.id === 'brand' ? look('brand') : R;   // the brand's own paint and faces
  const f = FACES[L.face];
  return { id: L.id, label: L.label, group: L.group, key: L.key, preset: Boolean(L.preset),
    font: { family: f.css, file: `/static/fonts/${f.name}`, weight: f.weight, style: f.style, ...(f.axes ? { axes: f.axes } : {}) },
    fill: L.fill, stroke: L.stroke || null, box: L.box || null, shadow: L.shadow || null, glow: L.glow?.[0] || null, licence: `/static/fonts/${f.licence}` };
});

// ---------------------------------------------------------------- drawing with Chrome (carousels and statics)
// The @font-face rules for some faces, with `url` turning a face into its address (a file:// URL for headless Chrome, or
// /static/fonts on a page). Each face has its own family name (`css`), so two weights of one family never mix.
export const fontFaceCss = (ids, url) => [...new Set(ids)].map(id => {
  const f = FACES[id];
  return `@font-face{font-family:'${f.css}';src:url('${url(f)}')${/\.woff2$/.test(f.name) ? " format('woff2')" : " format('truetype')"};font-weight:${f.axes?.wght ? '100 1000' : f.weight}${f.style === 'normal' ? '' : `;font-style:${f.style}`}}`;
}).join('\n');
// The CSS of one part's paint at a font size in pixels: the face (emoji from Noto Color Emoji), the colour, the outline
// outside the letters (Chrome centres its stroke, so it is twice as wide, under the fill), the shadow and the glow.
// Sizes in a look are pixels at the look's video size; here they scale with the font size. Without a font size (`null`)
// they are in ems, for words whose size each layout sets (the statics).
const scaler = (part, fontPx) => {
  const lookSize = part.size || 0.067;
  if (fontPx === null) return v => `${Math.round((v / (lookSize * 1080)) * 1000) / 1000}em`;
  const k = fontPx / (lookSize * 1080);
  return (v, round = false) => `${round ? Math.round(v * k) : Math.round(v * k * 10) / 10}px`;
};
export function paintCss(part, fontPx) {
  const f = FACES[part.face];
  const n = scaler(part, fontPx);
  const shadows = [...(part.glow || []).flatMap(g => [`0 0 ${n(g.blur)} ${g.color}`, ...(g.spread ? [`0 0 ${n(g.spread * 2)} ${g.color}`] : [])]),
    ...(part.shadow ? [`0 ${n(part.shadow.y)} ${n(part.shadow.blur)} ${part.shadow.color}`] : [])];
  return [`font-family:'${f.css}','${FACES.emoji.css}',sans-serif`, `font-weight:${f.weight}`, `font-style:${f.style}`, 'font-synthesis:none',
    ...(f.axes ? [`font-variation-settings:${Object.entries(f.axes).map(([a, v]) => `"${a}" ${v}`).join(',')}`] : []),
    `color:${part.fill}`, ...(part.stroke ? [`-webkit-text-stroke:${n(2 * part.stroke.width, true)} ${part.stroke.color}`, 'paint-order:stroke fill'] : []),
    ...(shadows.length ? [`text-shadow:${shadows.join(',')}`] : [])].join(';');
}
// The CSS of a part's box behind each line (the words sit in a <span class="bx">), or nothing.
export function boxCss(part, fontPx) {
  if (!part.box) return '';
  const n = scaler(part, fontPx);
  const [py, pxx] = String(part.box.padding || '8 18').split(/\s+/).map(Number);
  return `background:${part.box.color};padding:${n(py, true)} ${n(pxx ?? py, true)};border-radius:${n(part.box.radius || 0, true)};-webkit-box-decoration-break:clone;box-decoration-break:clone`;
}
// Escaped words for a page, each emoji run in a span of its own: drawn in Noto Color Emoji, without the outline or the
// glow, as the apps draw an emoji in outlined text.
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const emojiHtml = s => emojiRuns(String(s ?? '')).map(r => (r.emoji ? `<span class="emj">${escHtml(r.text)}</span>` : escHtml(r.text))).join('');
export const EMOJI_CSS = `.emj{font-family:'${FACES.emoji.css}';font-style:normal;font-weight:400;font-variation-settings:normal;-webkit-text-stroke:0;text-shadow:none}`;

// ---------------------------------------------------------------- words over the original
// Words that replace the original's own words keep the original's kind of lettering: TikTok Sans (native), unless the
// original's words are clearly a meme caption, written in capitals with an outline (the Impact meme), or the item says
// which face it wants (`font`: "native" or "meme"). A look picked for that text (`look`) replaces both.
export const LAYER_FONTS = ['native', 'meme'];
const allCaps = s => /[A-Z]/.test(s) && !/[a-z]/.test(s);
export const layerFont = l => (LAYER_FONTS.includes(l?.font) ? l.font : l?.over?.length && l.outline && allCaps(String(l.text || '')) ? 'meme' : 'native');
