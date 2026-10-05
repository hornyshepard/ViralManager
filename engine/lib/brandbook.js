// The FeedMe brand book (feedmeplzthanks.com/kitchen/pantry/print.html, printed 5 Oct 2026) as a knowledge base: the
// colours, the typefaces, the face (the brand's mark), the name, where the mascot lives, and what the book says, chapter
// by chapter, with its pages. It is reference, never a rule: it is not in the rulebook, and no prompt gets it by default,
// so it never steers how a save is analysed, adapted or produced. The platform takes from it only what a job needs:
// - the drawings: lib/statics.js and lib/hypit-source.js take their colours (COLOURS), typefaces (FONTS) and the widths
//   to break lines with (emWidth), and a static signs with FACE when a person ticks it;
// - the adaptation chat gets kitText() only when the team's message asks about colours, fonts, the logo, the mascot or
//   the brand book (asksForKit);
// - people read it on /brand/book, and other tools fetch /brand/book.json.
// Plain data: nothing here reads the database.
import path from 'node:path';
import { ROOT } from './config.js';

export const SOURCE = 'FeedMe brand book (feedmeplzthanks.com/kitchen/pantry/print.html, printed 5 Oct 2026)';

// The ground, the structure, the impulse and the lift (p. 8), then the accent palette for tags and stickers (p. 9).
export const COLOURS = {
  cream: '#FCF1D4', ink: '#16100C', pink: '#FF2F89', paper: '#FFFFF6',
  butter: '#F6E7C3', yellow: '#FFE22D', mint: '#6ED274', sky: '#4BC6FA', orange: '#FF9A38', lilac: '#C2A3FA', tagRed: '#CD2622',
};
// The face, the brand's signature (p. 5): the original vector, with its own ink and tongue pink. Never redrawn or recoloured.
// appIcon is the face on its cream square, 512 px.
export const FACE = { file: path.join(ROOT, 'public', 'feedme', 'face.svg'), url: '/static/feedme/face.svg', ink: '#010101', tongue: '#FF5087', ratio: 88.05 / 61.35,
  appIcon: '/static/feedme/app-icon.png' };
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

// The mascot is not in the brand book. BLOB is the team's own and separate from the face (Dumitru, 5 Oct 2026). The face
// and BLOB are always optional: each goes into a piece only when a person asks for it or ticks it.
// (production/brand/mascot.png, despite its name, is the face as the app icon, kept for the old Python scripts.)
export const MASCOT = { name: 'BLOB', inBook: false, sheet: 'production/hypit/assets/blob-sheet.png' };

// What the book says, as reference for people (shown on /brand/book). Its own words, shortened; each names its pages.
export const CHAPTERS = [
  { title: 'The promise', pages: '1, 32-33', text: 'An appetite, not an assignment. You are hungry; you do not need another thing to figure out. Feed Me takes your mood, your taste and who is eating, and turns them into a pick worth getting excited about. It shortens the route from "I\'m hungry" to a meal you want: the recommendation is a head start, and the menu, the details and the ways to change the order stay within reach. Our job: fewer steps, with the choice still yours. Three principles: have a point of view (lead with the pick, give it space, let one idea carry the composition); make it feel human (a wink, a warm question, a satisfying press); keep the choice open.' },
  { title: 'The name', pages: '2', text: 'Hungry, with manners. The everyday name is Feed Me: in conversation, in navigation and in the wordmark. The full name is feedmeplzthanks: one word, all lowercase, always spelled with "plz", joined, with no spaces or punctuation. "plzthanks" gives it the ease of a text to a friend: hungry, a little cheeky and grateful in advance. The site is feedmeplzthanks.com.' },
  { title: 'The tagline', pages: '2, 4', text: '"Stop scrolling. Just eat." is the promise, exactly as written: the same words, in the same order, with both full stops; line breaks can follow the format. It stays the same on the cover, in campaigns and in the footer; product prompts can vary with the task.' },
  { title: 'Voice', pages: '3-4, 28', text: 'Say less. Mean it. Warm enough to care, sure enough to choose. Speak plainly, ask like a person, and keep the joke out of the way when someone needs help. Sentence case, short sentences and familiar words; button labels start with an action. Around payment, addresses, allergies and account changes, clarity comes first. The app\'s own lines: "Hungry? We can fix that.", "Anything off the table?", "Picking your one.", "No dinner yet. Something went sideways." Product lets the food lead; marketing turns up the personality.' },
  { title: 'The face', pages: '5-7, 36', text: 'A wink says plenty. The face is the brand\'s signature: one open eye, one wink, a smile and a pink tongue (ink #010101, tongue pink #FF5087). One face, two roles: the free-standing face signs the brand (the ground shows through), and the app icon puts it on a cream square on the home screen. The book asks for the original artwork, scaled as one piece, with room around it, never redrawn or lettered inside a generated picture. In motion it winks once, then rests. On wood or steel, the wink, smile and tongue are engraved.' },
  { title: 'Colours', pages: '8-9, 30', text: 'Paper. Ink. A little impulse. Cream #FCF1D4 is the ground, ink #16100C the structure, pink #FF2F89 the impulse that says where to go next, paper #FFFFF6 the lift. The accents for tags and stickers: butter #F6E7C3, yellow #FFE22D, mint #6ED274, sky #4BC6FA, orange #FF9A38, lilac #C2A3FA, tag red #CD2622, mixed for variety; a colour does not stand for a cuisine or a craving. On the recommendation card, yellow marks the arrival time and pink the reason for the pick.' },
  { title: 'Typefaces', pages: '10-14', text: 'Big appetite. Small talk. Lilita One (display, regular 400) brings the confidence: headlines, dish names, totals and counts, short statements with tight line spacing. Onest (reading, variable 100-900) makes the conversation easy: 500 for text, bolder weights for prices and key details, and labels in bold uppercase with a little tracking. The wordmark is "Feed Me" in Lilita One beside the face.' },
  { title: 'Layout', pages: '13-14, 25-26, 28', text: 'Give the idea the floor: the thing to remember is the loudest thing on the page, the details are aligned, and it is signed Feed Me. The proposed campaign construction: one inset of 6% of the shorter side; the face and "Feed Me" at the top; the headline in Lilita One; the details in Onest; the name and the promise at the bottom. Marketing turns up the personality (bigger type, confident crops, a little tilt); product layouts stay straight. What can be pressed is raised (ink outline, hard offset shadow); information stays flat. Corners: 30 pt on deck cards, 24 pt on cards, 16 pt on controls.' },
  { title: 'Capsules and illustration', pages: '15-19, 41', text: 'A craving with a body: a food name in Lilita One, a food illustration, a bold accent fill, an ink outline and a hard offset depth (56 pt high, a 21 pt label, 34 pt artwork, a 2 pt outline and 5 pt of depth). The app\'s cravings include Comfort food, Sushi, Munchies, Something light, Fresh & green, Indian, Turkish and Surprise me. In the app a tag is an action; as a sticker it is a souvenir of it. The original library holds 124 food illustrations (19 with motion), household pictures for partner, kid, guest and friend, and simple ink icons.' },
  { title: 'Imagery', pages: '21-24, 36-37', text: 'Let the meal be the meal. Dish imagery answers "what am I getting?"; lifestyle imagery answers "what does this make possible?". In a recommendation, keep the dish, the portion and useful context, and keep generated imagery identified. In a campaign, the book looks for the human moment: a phone put down, a plate passed across, warm available light, ordinary surroundings. At the crop, leave room for hands and the plate\'s edge; never retouch a meal into a different promise. Its key art, "Phone down, dinner on", shows the phone face down, the meal arrived and someone passing a plate.' },
  { title: 'Merch', pages: '38-41', text: 'Made to keep, made to use. The everyday tee: ecru cotton, a small wink on the chest, a back signature in Lilita One and Onest, a matte screen print in ink and tongue pink. Chopsticks: the name and the wink engraved into the upper shaft. Bottle opener: brushed steel with the wink recessed into the handle. Stickers: the app\'s capsules as one die-cut object. The book\'s merch pictures are generated studies, not samples.' },
  { title: 'The app, in its captures', pages: '28-35', text: 'The book shows iOS captures: a warm welcome, a confident pick, room for everyone at the table, a household (partner, kid, guest, friend) and preferences ("Anything off the table?"). The recommendation card reads in one order: the food photo, a yellow arrival badge, a Menu chip, the dish name, the restaurant, a pink why-line, a dashed divider, and the total with its fee note. Left skips; right continues to review; the menu stays one tap away. The prices in the captures are examples. What an ad may claim is still decided by the rulebook\'s Offer sections.' },
];

// The facts a job may ask for, in a few lines: colours, typefaces, the face, the name and where the mascot lives.
export function kitText() {
  return [
    `- Colours (brand book p. 8-9): cream ${COLOURS.cream} (the ground), ink ${COLOURS.ink} (the structure), pink ${COLOURS.pink} (the impulse: where to go next), paper ${COLOURS.paper}; accents for tags and stickers: butter ${COLOURS.butter}, yellow ${COLOURS.yellow}, mint ${COLOURS.mint}, sky ${COLOURS.sky}, orange ${COLOURS.orange}, lilac ${COLOURS.lilac}, tag red ${COLOURS.tagRed}.`,
    `- Typefaces (p. 10-11): ${TYPE.display} for display (headlines, the name, totals), ${TYPE.reading} for reading (text, prices, labels). The platform has both and draws the statics and the video words with them.`,
    `- The face, the brand's mark and monogram (p. 5): one open eye, one wink, a smile and a pink tongue (ink ${FACE.ink}, tongue ${FACE.tongue}). The original vector is engine/public/feedme/face.svg; as the app icon it sits on a cream square. Use the file; never redraw or generate it.`,
    `- The name (p. 2): ${NAME.everyday} every day; ${NAME.full} in full (one word, lowercase, with "plz"); the site ${NAME.site}. The tagline: "${NAME.tagline}"`,
    `- The mascot: the brand book has none. ${MASCOT.name} is the team's mascot, separate from the face (reference sheet ${MASCOT.sheet}).`,
    '- Always optional, never required: the face (the logo) and BLOB go into a piece only when a person asks for them or ticks them.',
  ].join('\n');
}

// Whether a message asks for something the kit holds (English or Romanian): colours, fonts, the logo, the face, the
// mascot, merch or the brand book itself.
export const asksForKit = text => /\b(colou?r\w*|palet\w*|hex|culo\w*|font\w*|typeface\w*|lilita|onest|logo\w*|monogra\w*|wink|mascot\w*|blob|brand ?book\w*|identit\w*|merch\w*|sticker\w*)\b/i.test(String(text || ''));
