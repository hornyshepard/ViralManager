// Text looks: how the words on screen are drawn, in the videos (lib/hypit-source.js) and the carousels (lib/carousel.js).
// The starting point (Dumitru, 7 Oct 2026): about 90% of the content should feel made by a person, in the text TikTok and
// Instagram draw themselves, without FeedMe's typefaces and colours. So the words start as TikTok Classic: TikTok Sans,
// white, with a black outline, no shadow and no animation, the end line on a plain white box. The brand look (Lilita One,
// the pink accent, the cream end card) is the default for the pieces the team marks "Branded" (campaigns and elaborate
// pieces). These are defaults, not limits: any piece, and any text in it, can take any look.
// A look is chosen by name for each text, so the font kit with shortcuts (production plan, step 1.8) adds entries to LOOKS
// and a choice on the text, and the drawing does not change.
import path from 'node:path';
import { ROOT } from './config.js';
import { COLOURS, FONTS, emWidth } from './brandbook.js';

const FONT_DIR = path.join(ROOT, 'public', 'fonts');
// The faces, by id. TikTok Sans is TikTok's own typeface, the one its Classic text is set in (github.com/tiktok/TikTokSans,
// taken from github.com/google/fonts, SIL Open Font License 1.1 with no reserved name: public/fonts/TikTokSans-OFL.txt).
// TikTokSans-Bold.ttf is its weight 700 at the 36 pt optical size, cut from the variable font as a static file with
// fontTools, because Hypit takes one exact face per file. The brand book's two faces are in lib/brandbook.js.
// The meme face (Barlow Condensed Bold) is the default for words over an original whose own words are clearly a meme
// caption, or when the item asks for it; it lives with Hypit's assets (production/hypit/assets/fonts), as before.
export const FACES = {
  native: { family: 'TikTok Sans', name: 'TikTokSans-Bold.ttf', file: path.join(FONT_DIR, 'TikTokSans-Bold.ttf'), weight: 700 },
  display: { family: FONTS.display.family, name: FONTS.display.name, file: FONTS.display.file, weight: 400 },
  reading: { family: FONTS.readingBold.family, name: FONTS.readingBold.name, file: FONTS.readingBold.file, weight: 700 },
  meme: { family: 'Barlow Condensed', name: 'BarlowCondensed-Bold.ttf', file: null, weight: 700 },
};
// The files the engine copies to Hypit's assets (lib/production.js ensureFonts): the brand book's and TikTok Sans.
export const FONT_FILES = [...Object.values(FONTS), FACES.native];

// TikTok Sans Bold's advance widths in thousandths of an em, read from the file with fontTools: the characters from space
// (U+0020) to tilde (U+007E), then the same few others as the brand book's tables (lib/brandbook.js).
const NATIVE_ADVANCE = [214, 335, 457, 676, 578, 869, 747, 242, 371, 370, 505, 643, 285, 386, 285, 391, 632, 440, 592, 617, 647, 581, 611,
  520, 630, 611, 285, 315, 643, 643, 643, 567, 946, 690, 641, 738, 696, 544, 522, 745, 701, 272, 541, 690, 525, 896, 725, 805, 635, 805, 672,
  608, 574, 685, 674, 983, 721, 666, 644, 339, 391, 339, 575, 437, 315, 545, 609, 553, 609, 565, 380, 601, 571, 242, 259, 572, 242, 869, 571,
  603, 609, 609, 358, 478, 370, 562, 563, 794, 583, 558, 509, 391, 250, 391, 643];
const NATIVE_OTHER = { '€': 718, '’': 324, '‘': 324, '“': 543, '”': 543, 'é': 565, 'è': 565, 'à': 545, 'ä': 545, 'ö': 603, 'ü': 562, 'ç': 553,
  '–': 500, '—': 1000, '…': 771, '·': 285, '×': 643 };
// Barlow Condensed Bold, as measured in Chrome (lib/statics.js fit): about 0.47 em a capital and 0.42 em anything else.
const MEME_EM = ch => (/[A-Z]/.test(ch) ? 470 : ch === ' ' ? 200 : 420);

// The width of a text in ems, in one face. A character outside the tables counts as wide: an emoji, or another script.
export function widthOf(text, face = 'native') {
  if (face === 'display' || face === 'reading') return emWidth(text, face);
  let w = 0;
  for (const ch of String(text ?? '')) {
    const c = ch.codePointAt(0);
    if (face === 'meme') w += c > 0x2000 ? 1000 : MEME_EM(ch);
    else w += c >= 0x20 && c <= 0x7e ? NATIVE_ADVANCE[c - 0x20] : NATIVE_OTHER[ch] ?? (c > 0x2000 ? 1000 : 650);
  }
  return w / 1000;
}

// The looks. Each part of the words has its face, its size (a share of the canvas width), its room (how many ems of that
// face a line holds in its frame: the frame's width over the size, less room for the outline), its paint and its motion.
// - beat: the words of the video, one beat after another; `accent` paints a beat the script marks "pink".
// - caption: TikTok's classic text for a long line, such as the team's own caption over the original video.
// - end: the end line, the last 1.6 s.
// - spoken: the captions of a voice, a few words at a time; `now` paints the word being said.
// - card: the border of a picture the team puts on top in a card (lib/material.js).
// - slide: a carousel's words, drawn by Chrome (lib/carousel.js).
// "brand" keeps exactly what every video had before 7 Oct 2026, so a Branded piece looks as it did.
const INK = COLOURS.ink;
export const LOOKS = {
  'tiktok-classic': {
    label: 'TikTok Classic',
    beat: { face: 'native', size: 0.067, room: 10.4, lineHeight: 1.12, tracking: 0, fill: '#FFFFFF', accent: '#FFFFFF', stroke: { color: '#000000', width: 5 }, shadow: null, motion: null },
    caption: { face: 'native', size: 0.058, room: 12.4, lineHeight: 1.12, tracking: 0, fill: '#FFFFFF', stroke: { color: '#000000', width: 5 } },
    end: { face: 'native', size: 0.062, room: 10.8, lineHeight: 1.3, fill: '#000000', box: { color: '#FFFFFF', padding: '8 18', radius: 12 }, motion: null },
    spoken: { face: 'native', size: 0.064, lineHeight: 1.1, tracking: 0, fill: '#FFFFFF', now: '#FFFFFF', stroke: { color: '#000000', width: 5 }, shadow: null },
    card: '#FFFFFF',
    slide: { face: 'native', fill: '#FFFFFF', stroke: '#000000' },
  },
  brand: {
    label: 'Brand',
    beat: { face: 'display', size: 0.092, room: 7.6, lineHeight: 1.02, tracking: 0.5, fill: '#FFFFFF', accent: COLOURS.pink, stroke: { color: INK, width: 6 }, shadow: { color: `${INK}99`, y: 4, blur: 10 }, motion: 'pop' },
    caption: { face: 'reading', size: 0.058, room: 12.4, lineHeight: 1.12, tracking: 0.3, fill: '#FFFFFF', stroke: { color: '#000000', width: 7 } },
    end: { face: 'display', size: 0.08, room: 8.8, lineHeight: 1.3, fill: INK, box: { color: COLOURS.cream, padding: '10 22', radius: 14 }, motion: 'pop' },
    spoken: { face: 'display', size: 0.074, lineHeight: 1.05, tracking: 0.5, fill: '#FFFFFF', now: COLOURS.pink, stroke: { color: INK, width: 5 }, shadow: { color: `${INK}99`, y: 3, blur: 8 } },
    card: COLOURS.cream,
    slide: { face: 'display', fill: '#FFFFFF', stroke: INK },
  },
};
export const DEFAULT_LOOK = 'tiktok-classic';
export const lookOf = name => (Object.hasOwn(LOOKS, String(name ?? '')) ? String(name) : DEFAULT_LOOK);
// The look a piece starts with, from its branding level (lib/claude.js BRANDING): the brand look when it is "Branded",
// TikTok Classic otherwise. A caller that knows the team's choice passes `look` instead.
export const lookFor = branding => (String(branding ?? '') === 'branded' ? 'brand' : DEFAULT_LOOK);

// Words that replace the original's own words keep the original's kind of lettering: TikTok Sans (native), unless the
// original's words are clearly a meme caption, written in capitals with an outline (the Impact meme), or the item says
// which face it wants (`font`: "native" or "meme").
export const LAYER_FONTS = ['native', 'meme'];
const allCaps = s => /[A-Z]/.test(s) && !/[a-z]/.test(s);
export const layerFont = l => (LAYER_FONTS.includes(l?.font) ? l.font : l?.over?.length && l.outline && allCaps(String(l.text || '')) ? 'meme' : 'native');
