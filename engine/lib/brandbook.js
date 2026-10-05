// The FeedMe brand book (feedmeplzthanks.com/kitchen/pantry/print.html, printed 5 Oct 2026): what Feed Me is, how it
// speaks and how it looks, as data. Two uses:
// - the rulebook (lib/db.js, applyBrandBook): the book's rules become Brand brain sections, so every prompt that takes the
//   rulebook knows them, and a person sees and edits them on /brand like any other rule;
// - the drawings: lib/statics.js and lib/hypit-source.js take their colours (COLOURS), typefaces (FONTS) and the widths
//   to break lines with (emWidth) from here, and the statics sign with FACE.
// Every section names the pages it comes from. Plain data: nothing here reads the database.
import path from 'node:path';
import { ROOT } from './config.js';

export const SOURCE = 'FeedMe brand book (feedmeplzthanks.com/kitchen/pantry/print.html, printed 5 Oct 2026)';

// The ground, the structure, the impulse and the lift (p. 8), then the accent palette for tags and stickers (p. 9).
export const COLOURS = {
  cream: '#FCF1D4', ink: '#16100C', pink: '#FF2F89', paper: '#FFFFF6',
  butter: '#F6E7C3', yellow: '#FFE22D', mint: '#6ED274', sky: '#4BC6FA', orange: '#FF9A38', lilac: '#C2A3FA', tagRed: '#CD2622',
};
// The face, the brand's signature (p. 5): the original vector, with its own ink and tongue pink. Never redrawn or recoloured.
export const FACE = { file: path.join(ROOT, 'public', 'feedme', 'face.svg'), url: '/static/feedme/face.svg', ink: '#010101', tongue: '#FF5087', ratio: 88.05 / 61.35 };
// Lilita One for display, Onest for reading (p. 10-11): from Google Fonts, under the SIL Open Font License
// (public/fonts/*-OFL.txt). Lilita One has one weight. Onest is variable, 100 to 900, for Chrome (the statics);
// Onest-Bold.ttf is its weight 700 cut as a static file with fontTools, for Hypit (the videos).
const FONT_DIR = path.join(ROOT, 'public', 'fonts');
export const FONTS = {
  display: { family: 'Lilita One', name: 'LilitaOne-Regular.ttf', file: path.join(FONT_DIR, 'LilitaOne-Regular.ttf') },
  reading: { family: 'Onest', name: 'Onest-Variable.ttf', file: path.join(FONT_DIR, 'Onest-Variable.ttf') },
  readingBold: { family: 'Onest', name: 'Onest-Bold.ttf', file: path.join(FONT_DIR, 'Onest-Bold.ttf') },
};
export const TYPE = { display: FONTS.display.family, reading: FONTS.reading.family };
// Advance widths in thousandths of an em, read from the font files with fontTools (Onest at weight 600): the characters
// from space (U+0020) to tilde (U+007E), then a few others. The drawings measure their words with them, so a line is
// broken before it runs out of its frame.
const ADVANCE = {
  display: [188, 287, 460, 833, 531, 798, 667, 301, 430, 422, 557, 602, 305, 525, 229, 573, 639, 406, 525, 528, 598, 524, 575, 500, 570, 565,
    277, 277, 484, 580, 450, 584, 867, 655, 594, 561, 616, 493, 472, 621, 644, 429, 462, 620, 435, 907, 648, 696, 570, 706, 590, 531, 502, 628,
    661, 953, 683, 615, 563, 385, 587, 385, 687, 636, 350, 517, 520, 424, 565, 486, 375, 516, 501, 273, 271, 531, 272, 788, 551, 513, 555, 511,
    396, 450, 368, 544, 521, 752, 557, 537, 454, 362, 628, 362, 459],
  reading: [278, 294, 394, 672, 661, 859, 704, 238, 338, 338, 446, 578, 288, 462, 272, 501, 662, 381, 562, 608, 635, 615, 623, 509, 624, 621,
    274, 287, 578, 578, 578, 524, 990, 698, 669, 711, 727, 618, 602, 728, 737, 283, 576, 657, 587, 885, 758, 769, 646, 769, 679, 657, 586, 734,
    704, 997, 643, 659, 611, 342, 501, 343, 578, 451, 593, 563, 617, 559, 618, 574, 378, 618, 600, 240, 263, 546, 240, 841, 600, 597, 617, 618,
    386, 511, 368, 582, 550, 859, 545, 610, 513, 399, 276, 399, 578],
};
const OTHER = {
  display: { '€': 574, '’': 314, '‘': 341, '“': 564, '”': 530, 'é': 486, 'è': 486, 'à': 517, 'ä': 517, 'ö': 513, 'ü': 544, 'ç': 424, '–': 469, '—': 789, '…': 909, '·': 309, '×': 610 },
  reading: { '€': 709, '’': 283, '‘': 283, '“': 500, '”': 500, 'é': 574, 'è': 574, 'à': 563, 'ä': 563, 'ö': 597, 'ü': 582, 'ç': 559, '–': 601, '—': 797, '…': 740, '·': 273, '×': 578 },
};
// The width of a text in ems. A character outside the tables counts as wide: an emoji, or a letter from another script.
export function emWidth(text, font = 'display') {
  let w = 0;
  for (const ch of String(text ?? '')) {
    const c = ch.codePointAt(0);
    w += c >= 0x20 && c <= 0x7e ? ADVANCE[font][c - 0x20] : OTHER[font][ch] ?? (c > 0x2000 ? 1000 : 650);
  }
  return w / 1000;
}
export const NAME = { everyday: 'Feed Me', full: 'feedmeplzthanks', site: 'feedmeplzthanks.com', tagline: 'Stop scrolling. Just eat.' };

// The rulebook's first codes were guessed from the site. Each is rewritten from the book while it still holds its first
// text; a section a person has already rewritten is left alone.
export const CODES = [
  {
    section: 'Code: colours', was: 'Cream #FCF1D4, ink #16100C, coral #FF5C5C (from the site).',
    rule: 'Paper. Ink. A little impulse. The ground is cream #FCF1D4; ink #16100C gives everything its shape; pink #FF2F89 is the impulse that tells you where to go next (the button, the reason, the one word to notice); paper #FFFFF6 lifts a surface. The accents earn their place: butter #F6E7C3, yellow #FFE22D, mint #6ED274, sky #4BC6FA, orange #FF9A38, lilac #C2A3FA and tag red #CD2622, mixed for variety, rhythm and contrast across tags and stickers. A colour never stands for a cuisine or a craving. Yellow marks the arrival time on the recommendation card; butter is the flat fill of information. The face keeps its own ink #010101 and tongue pink #FF5087. Colour never explains an action on its own. (Source: FeedMe brand book, p. 5, 8-9, 17-18, 25, 30.)',
    yes: 'Ink words on cream, one pink button.',
    no: 'Coral #FF5C5C (a guess from the site, not a FeedMe colour) · a colour tied to a cuisine (sushi always blue)',
  },
  {
    section: 'Code: typeface', was: 'Barlow Condensed.',
    rule: 'Two typefaces, each with one job. Lilita One (display, regular 400) brings the confidence: headlines, dish names, totals and counts, as short confident statements with tight line spacing and room around the words. Onest (reading, variable 100-900) makes the conversation easy: 500 for text, bolder weights for prices and key details, and labels in Onest bold, uppercase, with a little tracking, never long passages. The main thought is set in Lilita One, the useful details in Onest. The wordmark is "Feed Me" in Lilita One beside the face. (Source: FeedMe brand book, p. 10-14.)',
    yes: '"One good pick." in Lilita One; "€ 22,50" in bold Onest right under the dish name',
    no: 'Barlow Condensed (not a FeedMe typeface) · a long paragraph in Lilita One · a third typeface',
  },
  {
    section: 'Code: slogan', was: '"Stop scrolling. Just eat."',
    rule: '"Stop scrolling. Just eat." is the promise, exactly as written: the same words, in the same order, with both full stops. Line breaks can follow the format. It stays the same on the cover, in campaigns and in the footer; product prompts can vary with the task. (Source: FeedMe brand book, p. 2, 4, 36.)',
    yes: '"Stop scrolling." and "Just eat." on two lines',
    no: '"Stop scrolling, just eat!" · "Just eat. Stop scrolling." · "Stop the scroll."',
  },
];

// New sections. `after` names the sections to place it after, the first one found; without any, it goes `fallback`
// ('start' or 'end'). Status "ok": the book is FeedMe's own; the product section waits for a check in the app.
export const SECTIONS = [
  {
    section: 'Brand book: the promise', after: ['Positioning'], fallback: 'start', status: 'ok',
    rule: 'An appetite, not an assignment. You are hungry; you do not need another thing to figure out. Feed Me takes your mood, your taste and who is eating, and turns them into a pick worth getting excited about. It shortens the route from "I\'m hungry" to a meal you want: the recommendation is a head start, and the menu, the details and the ways to change the order stay within reach. Our job: fewer steps, with the choice still yours. Three principles: have a point of view (lead with the pick, give it space, let one idea carry the composition); make it feel human (a wink, a warm question, a satisfying press: personality lives in the details); keep the choice open (make the route simpler without narrowing what someone can do). (Source: FeedMe brand book, p. 1, 32-33.)',
    yes: 'One good pick. Your kind of food.',
    no: 'Saying the app decides for you (the choice stays yours) · a list of 40 restaurants to compare',
  },
  {
    section: 'Voice: the brand book', after: ['Voice'], fallback: 'end', status: 'ok',
    rule: 'Say less. Mean it. Warm enough to care, sure enough to choose. Speak plainly, ask like a person, and keep the joke out of the way when someone needs help. Sentence case, short sentences and familiar words, as someone speaking; button labels start with an action. When someone needs help, clarity comes first: name the problem and the next step, and skip the joke around payment, addresses, allergies and account changes. The app\'s own lines: "Hungry? We can fix that." (welcome: a feeling first, a promise second), "Anything off the table?" (preferences: a question, without the questionnaire), "Picking your one." (while we work: say what is happening), "No dinner yet. Something went sideways." (when it goes wrong). Product lets the food lead; marketing turns up the personality. (Source: FeedMe brand book, p. 3-4, 25, 27-28.)',
    yes: 'Hungry? We can fix that. · Go on. Give it a press. · go on. shooo. · plz thanks',
    no: 'A joke next to an allergy, a payment or an address · Title Case On Buttons · "Unlock your culinary journey"',
  },
  {
    section: 'Code: the face', after: ['Code: mascot'], fallback: 'end', status: 'ok',
    rule: 'A wink says plenty. Our face is our signature: one open eye, one wink, a smile and a pink tongue that says the food is going to be good. One face, two roles: the free-standing face signs the brand (let the ground show through), and the app icon gives it a place on the home screen. Ink #010101, tongue pink #FF5087. Use the original artwork (engine/public/feedme/face.svg), scaled as one piece: never redraw, recolour, crop or rearrange it, never have AI draw it, and keep nearby text and edges outside its clear space. A campaign signs off with the face and the name. It moves only as supplied: it winks once, then rests (blink, the tongue sweeps along the smile, settle), and respects reduced motion. On wood or steel, the wink, smile and tongue contour are engraved. (Source: FeedMe brand book, p. 5-7, 13, 36.)',
    yes: 'The face beside "Feed Me" at the sign-off, on cream',
    no: 'An AI-drawn smiley · the face recoloured · a winking emoji in its place · lettering or a logo generated inside a photo',
  },
  {
    section: 'Code: name', after: ['Code: slogan'], fallback: 'end', status: 'ok',
    rule: 'Hungry, with manners. In copy people see, the everyday name is Feed Me: in conversation, in navigation and in the wordmark. The full name is feedmeplzthanks: one word, all lowercase, always spelled with "plz", joined, with no spaces or punctuation. "plzthanks" gives it the ease of a text to a friend: hungry, a little cheeky and grateful in advance. The site is feedmeplzthanks.com. (Source: FeedMe brand book, p. 2.)',
    yes: 'Feed Me · feedmeplzthanks · feedmeplzthanks.com',
    no: 'FeedMe · Feedme · FeedMePlzThanks · feedmeplsthanks · "feed me plz thanks" written as the name',
  },
  {
    section: 'Code: layout', after: ['Code: name play', 'Code: name'], fallback: 'end', status: 'ok',
    rule: 'Give the idea the floor. Start with the thing someone should remember and make it the loudest thing on the page; align the supporting details, leave some air, and sign it Feed Me. A campaign piece: one inset of 6% of the shorter side, shared by the name, the headline and the sign-off; the face and "Feed Me" at the top; the headline in Lilita One (three lines in portrait); the details in Onest; the sign-off with the name and the promise (feedmeplzthanks.com). Line breaks change with the format; the words and their order do not. A headline can carry a whole layout: add a product screen or a food illustration only with a reason. Marketing turns up the personality (bigger type, confident crops, a little tilt); product layouts stay straight. Depth is a promise: what can be pressed is raised (ink outline, hard offset shadow) and sinks when pressed; information stays flat. Corners: 30 pt on deck cards, 24 pt on cards, 16 pt on controls. (Source: FeedMe brand book, p. 13-14, 25-26, 28.)',
    yes: 'A cream poster: the face and Feed Me at the top, "Stop scrolling. Just eat." big, "One good pick. Your kind of food." and feedmeplzthanks.com at the bottom',
    no: 'Three ideas fighting on one poster · a raised shadow on something that cannot be pressed',
  },
  {
    section: 'Code: capsules and illustration', after: ['Code: layout'], fallback: 'end', status: 'ok',
    rule: 'A craving with a body. The capsule is a recognisable part of the product: a food name in Lilita One, a food illustration, a bold fill from the accent palette, an ink outline and a hard offset depth (in the app: 56 pt high, a 21 pt label, 34 pt artwork, a 2 pt outline and 5 pt of depth). The app\'s cravings include Comfort food, Sushi, Munchies, Something light, Fresh & green, Indian, Turkish and Surprise me (ink, with a pink edge). Balance the colours of the group: the label and the illustration carry the meaning, the fill adds variety. In the app a tag is an action; as a sticker it is a souvenir of that action; a campaign needs its own idea before it needs a tag. The original library holds 124 food illustrations (19 with motion), household pictures for partner, kid, guest and friend, and functional icons in simple ink strokes. Use the originals, never redraw them, and pair an unfamiliar picture with words. (Source: FeedMe brand book, p. 15-19, 41.)',
    yes: 'A row of capsules: Sushi on sky, Munchies on lilac, Surprise me on ink',
    no: 'A capsule as the only idea of a campaign · an AI copy of the burger illustration',
  },
  {
    section: 'Code: imagery', after: ['Code: capsules and illustration'], fallback: 'end', status: 'ok',
    rule: 'Let the meal be the meal. Dish imagery answers "what am I getting?"; lifestyle imagery answers "what does this make possible?": give each its own brief. In a recommendation, stay informative: keep the dish, the portion and useful context, and keep generated or illustrative imagery identified. In a campaign, find the human moment: a phone put down, a plate passed across, warm available light, ordinary surroundings. At the crop, protect the subject: leave room for hands and the edge of the plate, put words on a quiet area or a separate paper panel, and keep the food recognisable at small sizes. Never retouch a meal into a different promise; let the meal feel worth being present for. The key scene, "Phone down, dinner on": the phone face down, the meal arrived, someone passing a plate, with "Stop scrolling. Just eat." big enough to read first and the face and the name signing off. The words and the face are typeset from the originals, never lettered inside a generated picture. (Source: FeedMe brand book, p. 21-24, 36-37.)',
    yes: 'Friends at a kitchen table, a phone face down, a plate passed across, warm lamp light',
    no: 'A glossy studio burger twice its real size · the slogan generated inside the photo · an AI picture shown as a real restaurant\'s dish',
  },
  {
    section: 'Code: merch', after: ['Code: imagery'], fallback: 'end', status: 'ok',
    rule: 'Made to keep, made to use: the identity belongs to the object. The everyday tee: ecru cotton, a small wink on the chest and a considered back signature (a Lilita One and Onest lockup), a matte screen print in ink and tongue pink. Chopsticks: the name and the wink engraved into the upper shaft, the eating end kept clear. Bottle opener: bare brushed steel, the wink recessed into the handle. Stickers: the app\'s capsules (name, food, outline and depth) as one die-cut object with a small quiet border. Cotton takes a screen print; wood and steel take an engraving, and the material gives the tone. The merch pictures in the book are generated studies, not samples: proof scale, depth and colour before a run. (Source: FeedMe brand book, p. 38-41.)',
    yes: 'An ecru tee with a small chest wink and the name on the back',
    no: 'A logo across the whole front · a sticker sheet made from screenshots instead of the original vectors',
  },
  {
    section: 'Product: the app in the brand book', after: ['Offer: what only FeedMe does'], fallback: 'end', status: 'to confirm',
    rule: 'What the brand book\'s iOS captures show. Check each in the app before an ad claims it: ads claim only what the Offer sections say. A warm welcome; a confident pick; room for everyone at the table; a household (partner, kid, guest, friend); preferences ("Anything off the table?"). The recommendation card answers, in one reading order, what it is, who makes it, why this one, when it arrives and what it costs: the food photo, a yellow arrival badge tilted 5°, a Menu chip, the dish name, the restaurant, a pink why-line, a dashed divider, and the total with its fee note. Left skips; right continues to review. The restaurant menu stays one tap away: browse, search, read the details and change the basket. The prices in the captures are examples, not live prices. (Source: FeedMe brand book, p. 28-35.)',
    yes: '',
    no: '',
  },
];
