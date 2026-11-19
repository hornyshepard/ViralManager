// The brand book as a knowledge base, read from the brand's kit (look, book and identity): the colours, the typefaces,
// the logo, the name, where the mascot lives, and what the book says, chapter by chapter, with its pages. It is
// reference, never a rule: it is not in the rulebook, and no prompt gets it by default, so it never steers how a save is
// analysed, adapted or produced. The platform takes from it only what a job needs:
// - the drawings: lib/statics.js and lib/hypit-source.js take their colours (colour), typefaces (fontsOf) and the widths
//   to break lines with (emWidth), and a static signs with the logo (faceOf) when a person ticks it;
// - the adaptation chat gets kitText() only when the team's message asks about colours, fonts, the logo, the mascot or
//   the brand book (asksForKit);
// - people read it on /brand/book, and other tools fetch /brand/book.json.
// Pure functions of the brand context: each takes `ctx` last and defaults to the brand of the request (brandCtx()).
// A brand with no palette, no library fonts or no logo gets the neutral look for that part.
import path from 'node:path';
import { ROOT } from './config.js';
import { brandDir } from './brand-files.js';
import { KitError, deepFreeze } from './brand-kit.js';
import { brandCtx } from './brand-kit-store.js';
import { FONT_FILES, tableWidth } from './text-looks.js';

const FONT_DIR = path.join(ROOT, 'public', 'fonts');
// text-looks.js reads this module at call time (the Branded look), so nothing here may use text-looks while modules load:
// the native face is written out (a test checks it is FACES.native) and the library is read when first asked.
const NATIVE = { family: 'TikTok Sans', file: 'TikTokSans-Bold.ttf' };

// The look of a brand with no kit look: plain white, near-black and one blue, in the library's native face, no logo.
export const NEUTRAL_LOOK = deepFreeze({
  colours: [
    { name: 'white', hex: '#FFFFFF', role: 'ground', note: 'the ground', look: 'plain white' },
    { name: 'black', hex: '#111111', role: 'structure', note: 'the structure', look: 'near black' },
    { name: 'blue', hex: '#2F6BFF', role: 'impulse', note: 'the impulse', look: 'bright blue' },
    { name: 'grey', hex: '#F5F5F5', role: 'lift', note: 'the lift', look: 'light grey' },
  ],
  fonts: { display: NATIVE, reading: NATIVE, reading_bold: NATIVE },
  logo: null,
});

// A brand's own uploads (routes/brand-files.js): the folder, and the fixed file names an upload gets, one per kind.
export const lookDir = id => brandDir('look', id);
export const UPLOAD_NAMES = { 'logo-face': 'face', 'app-icon': 'app-icon', 'font-display': 'font-display', 'font-reading': 'font-reading', 'font-reading-bold': 'font-reading-bold' };
const UPLOADED = new RegExp(`^(${Object.values(UPLOAD_NAMES).join('|')})\\.\\w+$`);
// A kit file name that is one of the brand's uploads (look.uploaded and an upload's name), not a file in public/.
const uploaded = (ctx, file) => Boolean(ctx?.look?.uploaded && UPLOADED.test(file || ''));
const fileUrl = (ctx, dir, file) => (uploaded(ctx, file) ? `/brand/files/${file}` : `/static/${dir}/${file}`);

let library = null;
// The brand's colours, fonts and logo; each part the kit lacks is the neutral one. The kit's fonts count only when the
// library or the brand's uploads have all three files. The logo carries its address (`url`).
export function lookOf(ctx = brandCtx()) {
  const look = ctx?.look || {};
  const fonts = look.fonts;
  library ||= new Set(FONT_FILES.map(f => f.name));
  const own = fonts && ['display', 'reading', 'reading_bold'].every(k => library.has(fonts[k]?.file) || uploaded(ctx, fonts[k]?.file));
  const logo = look.logo?.face && (look.logo.dir || uploaded(ctx, look.logo.face)) ? { ...look.logo, url: fileUrl(ctx, look.logo.dir, look.logo.face) } : NEUTRAL_LOOK.logo;
  return {
    colours: look.colours?.length ? look.colours : NEUTRAL_LOOK.colours,
    fonts: own ? fonts : NEUTRAL_LOOK.fonts,
    logo,
  };
}

// A colour by its name ("pink") or its role ("impulse"), as #RRGGBB.
export function colour(nameOrRole, ctx = brandCtx()) {
  const all = lookOf(ctx).colours;
  const c = all.find(x => x.name === nameOrRole) || all.find(x => x.role === nameOrRole);
  if (!c) throw new KitError(`brand ${ctx?.core?.slug} (${ctx?.core?.id}): kit:look: colours.${nameOrRole} missing`);
  return c.hex;
}

// The typefaces: family, file name, path and address, for display, reading and bold reading.
export function fontsOf(ctx = brandCtx()) {
  const f = lookOf(ctx).fonts;
  const one = x => (uploaded(ctx, x.file) ? { family: x.family, name: x.file, file: path.join(lookDir(ctx.core.id), x.file), url: `/brand/files/${x.file}` }
    : { family: x.family, name: x.file, file: path.join(FONT_DIR, x.file), url: `/static/fonts/${x.file}` });
  return { display: one(f.display), reading: one(f.reading), readingBold: one(f.reading_bold) };
}

// The logo: the original file, its URL, its own ink and accent, its width over its height, and the app icon. Null without one.
export function faceOf(ctx = brandCtx()) {
  const l = lookOf(ctx).logo;
  if (!l) return null;
  const file = uploaded(ctx, l.face) ? path.join(lookDir(ctx.core.id), l.face) : path.join(ROOT, 'public', l.dir, l.face);
  return { file, url: l.url, ink: l.ink, tongue: l.accent, ratio: l.ratio,
    appIcon: l.app_icon ? fileUrl(ctx, l.dir, l.app_icon) : '' };
}

// The width of a text in ems, in the brand's display or reading face (lib/font-widths.js tables).
export const emWidth = (text, font = 'display', ctx = brandCtx()) => tableWidth(text, fontsOf(ctx)[font].name);

export function nameOf(ctx = brandCtx()) {
  const id = ctx?.identity || {};
  const everyday = id.everyday_name || ctx?.core?.name || '';
  return { everyday, full: id.full_name || everyday, site: id.site || '', tagline: id.end_card || '' };
}

export const sourceOf = (ctx = brandCtx()) => ctx?.book?.source || '';
export const chaptersOf = (ctx = brandCtx()) => ctx?.book?.chapters || [];

export const label = name => name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
// Whether the brand has a brand book at all: a source, chapters or a page reference.
export const hasBook = (ctx = brandCtx()) => Boolean(ctx?.book?.source || ctx?.book?.chapters?.length || Object.values(ctx?.book?.pages || {}).some(Boolean));

// The facts a job may ask for, in a few lines: colours, typefaces, the logo, the name and where the mascot lives. A line
// the kit has nothing for is left out; a page reference only when the book gives one.
export function kitText(ctx = brandCtx()) {
  const book = ctx?.book || {};
  const pages = book.pages || {};
  let cited = false;
  const ref = key => {
    if (!pages[key]) return '';
    const out = cited ? ` (p. ${pages[key]})` : ` (brand book p. ${pages[key]})`;
    cited = true;
    return out;
  };
  const lines = [];

  const colours = ctx?.look?.colours || [];
  if (colours.length) {
    const main = colours.filter(c => c.role !== 'accent').map(c => `${label(c.name)} ${c.hex}${c.note ? ` (${c.note})` : ''}`);
    const accents = colours.filter(c => c.role === 'accent').map(c => `${label(c.name)} ${c.hex}`);
    lines.push(`- Colours${ref('colours')}: ${[main.join(', '), accents.length ? `accents for tags and stickers: ${accents.join(', ')}` : ''].filter(Boolean).join('; ')}.`);
  }

  const fonts = ctx?.look?.fonts;
  if (fonts?.display?.family && fonts?.reading?.family) {
    const has = lookOf(ctx).fonts === fonts;
    lines.push(`- Typefaces${ref('typefaces')}: ${fonts.display.family} for display (headlines, the name, totals), ${fonts.reading.family} for reading (text, prices, labels).${
      has ? ' The platform has both and draws the statics and the video words with them.' : ''}`);
  }

  const logo = lookOf(ctx).logo;
  const noun = logo?.noun || 'logo';
  if (logo) {
    const paint = [logo.ink && `ink ${logo.ink}`, logo.accent && `${logo.accent_name || 'accent'} ${logo.accent}`].filter(Boolean);
    const ground = colours.find(c => c.role === 'ground');
    lines.push(`- The ${noun}, the brand's mark and monogram${ref('face')}${logo.shows ? `: ${logo.shows}` : ''}${paint.length ? ` (${paint.join(', ')})` : ''}.`
      + ` The original ${/\.svg$/.test(logo.face) ? 'vector' : 'file'} is ${uploaded(ctx, logo.face) ? `the brand's upload ${logo.face}` : `engine/public/${logo.dir}/${logo.face}`}`
      + `${logo.app_icon ? `; as the app icon it sits on a ${ground ? `${label(ground.name)} ` : ''}square` : ''}. Use the file; never redraw or generate it.`);
  }

  const name = nameOf(ctx);
  if (name.everyday) {
    const parts = [`${name.everyday} every day`, name.full !== name.everyday && `${name.full} in full${book.name_rule ? ` (${book.name_rule})` : ''}`,
      name.site && `the site ${name.site}`].filter(Boolean);
    lines.push(`- The name${ref('name')}: ${parts.join('; ')}.${name.tagline ? ` The tagline: "${name.tagline}"` : ''}`);
  }

  const mascot = ctx?.identity?.mascot || {};
  if (mascot.name) {
    const who = mascot.in_book ? `${mascot.name} is the brand's mascot, from the brand book` : `${hasBook(ctx) ? 'the brand book has none. ' : ''}${mascot.name} is the team's mascot`;
    lines.push(`- The mascot: ${who}${logo ? `, separate from the ${noun}` : ''}${mascot.sheet ? ` (reference sheet production/hypit/assets/${mascot.sheet})` : ''}.`);
  }

  const optional = [logo && `the ${noun} (the logo)`, mascot.name].filter(Boolean);
  if (optional.length) {
    const many = optional.length > 1;
    lines.push(`- Always optional, never required: ${optional.join(' and ')} ${many ? 'go' : 'goes'} into a piece only when a person asks for ${many ? 'them' : 'it'} or ticks ${many ? 'them' : 'it'}.`);
  }
  return lines.join('\n');
}

// Whether a message asks for something the kit holds (English or Romanian): colours, fonts, the logo, the mascot, merch
// or the brand book itself, or names the brand's own typefaces (the first word of each family) or its mascot.
const GENERIC = ['colou?r\\w*', 'palet\\w*', 'hex', 'culo\\w*', 'font\\w*', 'typeface\\w*', 'logo\\w*', 'monogra\\w*', 'wink', 'mascot\\w*',
  'brand ?book\\w*', 'identit\\w*', 'merch\\w*', 'sticker\\w*'];
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function asksForKit(text, ctx = brandCtx()) {
  const fonts = ctx?.look?.fonts || {};
  const own = [...Object.values(fonts).map(f => String(f?.family || '').split(/\s+/)[0]), ctx?.identity?.mascot?.name || '']
    .map(w => w.toLowerCase()).filter(Boolean);
  const words = [...GENERIC, ...[...new Set(own)].map(escape)];
  return new RegExp(`\\b(${words.join('|')})\\b`, 'i').test(String(text || ''));
}
