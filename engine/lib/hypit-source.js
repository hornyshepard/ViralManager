// Hypit Sources written by the engine (production/hypit).
// The words are drawn in a text look (lib/text-looks.js): TikTok Classic is the default and starting point (TikTok Sans,
// white, black outline), the brand look (Lilita One, the pink accent, the cream end card) the default for a piece marked
// "Branded" (the team, 7 Oct 2026); any piece, and any beat or text in it, can take any look of the font kit (TikTok's and
// Instagram's styles, the GRWM presets), with one of TikTok's backgrounds. Emoji are drawn in Noto Color Emoji. Two shapes,
// both with the end card last:
// - generated: a shot list (lib/shots.js) becomes one Nano Banana Pro first frame per shot and one Seedance 2.0 Mini
//   clip that starts on it, all through Cloudflare. With the mascot on, every frame that shows the brand's mascot takes its reference sheet;
//   frames after the first also take the first frame, so the cast and the room stay the same across shots.
//   Seedance also makes each clip's own sound: the place and the food only, never speech or music, because a person
//   picks the song (a TikTok sound when posting, or a song file mixed in locally by lib/production.js).
//   It renders on a 1080×1920 canvas: the 720p clips are scaled up and the words are typeset at full size.
// - supplied: an uploaded video or photo gets the beats and the end card typeset over it, rendered locally (no charge).
//   With the brand end clip ticked for the video (lib/end-clip.js), the team's real footage of the app plays after the
//   shots, under the end card: real, not AI, so the shots themselves still show no phone screen. It is in the footage without text too.
// - layers (lib/material.js): the team's own photos, videos and sounds from the adaptation chat, on top of the footage
//   of either shape. A picture sits in a card (or plain, for a logo) over the footage, under the words; a full-frame
//   cut-in covers it only for its window; a sound mixes over the footage's own sound. The footage itself stays.
// - voice (lib/voice.js): a generated video's voice lines, made first in their own build through Hypit's Voice Design
//   request, which the Cloudflare Provider sends to inworld/tts-2. The generated video then plays the exported lines
//   over its shots and shows captions that follow the words (the word being said in pink in the brand look).
// Every value from Claude or a person is escaped here; the Source never carries a secret.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as characters from './characters.js';
import { billed, compose, captureOf, lightOf, people, foods, mascotOf, SOUND_RULE } from './shots.js';
import { cues, lineId, outputOf, spokenText } from './voice.js';
import { colour } from './brandbook.js';
import { brandCtx } from './brand-kit-store.js';
import { FACES, LOOKS, DEFAULT_LOOK, isLook, lookOf, lookFor, look as lookNamed, svmlName, widthOf, layerFont, emojiRuns, hasEmoji } from './text-looks.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Text as element content, broken into lines here, at spaces: Hypit's own wrapping can break inside a word ("decid / e")
// when a line is too long for its frame. A line holds `room` ems of its typeface, measured with the font's own widths
// (lib/text-looks.js widthOf): the frame's width over the text size, less room for the tracking and the outline. Each look
// has its own rooms (lib/text-looks.js LOOKS); ROOM are the brand look's: the beat frame is 80% of the canvas at 9.2% type,
// the end card 80% at 8% inside its box, the caption 86% at 5.8% in Onest.
// When the text needs more than one line and each of its sentences fits on one, it breaks after the sentences
// ("Stop scrolling." / "Just eat."). A longer word keeps a line to itself.
export const ROOM = { beat: LOOKS.brand.beat.room, end: LOOKS.brand.end.room, caption: LOOKS.brand.caption.room };
export function wrap(text, room = ROOM.beat, font = 'display') {
  const fits = s => widthOf(s, font) <= room;
  return String(text ?? '').split(/\n+/).flatMap(para => {
    const sentences = para.trim().split(/(?<=[.!?])\s+/);
    if (!fits(para.trim()) && sentences.length > 1 && sentences.every(fits)) return sentences;
    const out = [];
    for (const w of para.trim().split(/\s+/).filter(Boolean)) {
      const last = out.length ? out[out.length - 1] : null;
      if (last !== null && fits(`${last} ${w}`)) out[out.length - 1] = `${last} ${w}`;
      else out.push(w);
    }
    return out;
  });
}
// Emoji are drawn in Noto Color Emoji (lib/text-looks.js FACES.emoji): each run of them is a Span in the emoji Style
// `emoji`, so the outline and the glow stay on the letters, as the apps draw them, and no machine needs an emoji font.
const rich = (line, emoji) => (emoji ? emojiRuns(line).map(r => (r.emoji ? `<typo:Span style={${emoji}}>${esc(r.text)}</typo:Span>` : esc(r.text))).join('') : esc(line));
const lines = (s, room, font, emoji = null) => wrap(s, room, font).map(l => rich(l, emoji)).join('<typo:Break/>');
const secs = v => `${Math.round(Number(v) * 10) / 10}s`;

export const CAPTURE = 'A vertical frame from real phone footage, real rather than glossy, with slightly uneven exposure, faint grain and deep focus, the background sharp. No stray people in the background.';
const BLANK = 'Any packaging, cup or bag is blank, with no label, no text and no markings.';
const NO_TEXT = 'No text, no logos, no readable labels, no phone screens.';
// The rules of every AI shot. The app on a phone is only ever the brand end clip, real footage (lib/end-clip.js).
const VIDEO_RULES = `Vertical 9:16. ${SOUND_RULE} No text, captions, logos or phone screens in the picture. Any person is an original adult, not a celebrity.`;
// The clips' own sound sits at a moderate level, so a song or a TikTok sound can go on top; under a voice it is quieter.
export const CLIP_GAIN = 0.7;
export const UNDER_VOICE_GAIN = 0.35;
export const CANVAS = { width: 1080, height: 1920 };
// Where the words go, in % of the canvas: the beats, the end card, a long caption line and the spoken captions. The
// layout pre-flight (lib/layout.js) measures the words inside these same frames.
export const FRAMES = {
  beat: { left: 8, top: 16, right: 88, bottom: 36 }, end: { left: 8, top: 17, right: 88, bottom: 29 },
  caption: { left: 7, top: 12, right: 93, bottom: 40 }, spoken: { left: 8, top: 62, right: 88, bottom: 74 },
};
const frameSvml = (id, f) => `  <space:Frame id="${id}" within={vertical} left="${f.left}%" top="${f.top}%" right="${f.right}%" bottom="${f.bottom}%"/>`;

// Plain sentences only: a "Label: value" line can come back drawn as text in the picture.
const bare = s => String(s || '').trim().replace(/[.;,]+$/, '').replace(/:\s+/g, ', ');
const sentence = s => { const t = bare(s); return t ? `${t}.` : ''; };
const lower = s => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
const and = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] || '');
export const hasPerson = (lock, shot) => (lock?.cast || []).some(x => !x.mascot && (shot?.uses || []).includes(x.name));
// The mascot of the lock when the shot shows it (lib/shots.js cleanLock), and the names that are not the mascot.
const mascotIn = (lock, shot) => (lock?.cast || []).find(x => x.mascot && (shot?.uses || []).includes(x.name)) || null;
const notMascot = lock => u => !(lock?.cast || []).some(x => x.mascot && x.name === u);
// The id the mascot's reference sheet has in a Source: its file name without the extension.
const sheetId = m => m.sheet.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-');

// ---------------------------------------------------------------- our characters (lib/characters.js)
// A cast member with `character` is one of our characters: its approved pictures go with the first frame of every shot that
// shows it, as the mascot's sheet does, and its look is read from its sheet (who, outfit, style), or kept from the lock when the
// sheet is gone. Its pictures are copied to production/hypit/assets/characters/<id>/ (installCharacters) and declared once
// in the Source as character-<id>-<role>.
export const MAX_REFERENCES = 3;   // Nano Banana Pro on Cloudflare (production/hypit/packages/provider-cloudflare/src/support.js)
const castCharacters = (lock, shot = null) => (lock?.cast || []).filter(x => x.character && (!shot || (shot.uses || []).includes(x.name)));
const sheetOf = x => (x ? characters.get(x.character) : null);
// A picture's id in the Source: the character and the file's own name ("character-frank-mey-face"), so two pictures of one
// role never share an id.
const refAsset = (x, r) => `character-${x.character}-${r.file.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`;
// The approved pictures of the characters in a shot, within `room` slots: the face first, then the whole outfit; with two
// characters in the shot each gets a face before either gets a second picture.
function characterRefs(lock, shot, room) {
  const each = castCharacters(lock, shot).map(x => ({ x, refs: characters.modelRefs(sheetOf(x)) }));
  const out = [];
  for (let k = 0; out.length < room && each.some(e => e.refs[k]); k += 1) {
    for (const e of each) {
      if (e.refs[k] && out.length < room) out.push({ image: refAsset(e.x, e.refs[k]), role: 'character', person: true, name: e.x.name, picture: e.refs[k].role, file: e.refs[k].file });
    }
  }
  return out;
}
// Every picture a Source declares for its characters (each shot's references), with the file to copy and its place under
// production/hypit/assets.
export function characterAssets(script, { mascot = false } = {}) {
  const seen = new Map();
  (script?.shots || []).forEach((s, i) => {
    for (const r of references(script, s, { mascot, index: i }).filter(x => x.role === 'character')) {
      if (seen.has(r.image)) continue;
      const member = castCharacters(script.locked).find(x => x.name === r.name);
      const ref = characters.modelRefs(sheetOf(member)).find(x => x.file === r.file);
      if (ref) seen.set(r.image, { id: r.image, character: member.character, file: ref.file, path: ref.path, src: `characters/${member.character}/${ref.file}` });
    }
  });
  return [...seen.values()];
}
// Copies a script's character pictures to production/hypit/assets/characters/<id>/, where its Source looks for them.
// A file already there with the same size is kept.
export function installCharacters(script, assetsDir, { mascot = false } = {}) {
  for (const a of characterAssets(script, { mascot })) {
    const to = path.join(assetsDir, a.src);
    if (fs.existsSync(to) && fs.statSync(to).size === fs.statSync(a.path).size) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(a.path, to);
  }
}
// The look of a character in a frame: from its sheet, or the lock's own words when the sheet is gone.
const characterLine = x => characters.describe(sheetOf(x), { name: x.name }) || `${x.name} is ${lower(bare(x.look))}.`;

// The images attached to a shot's first frame, in order: the mascot's sheet when the mascot is in the shot, then from shot 2 on the
// first frame of shot 1 (the place, the light), then the first frame of the shot just before when the two share a
// person or a dish, so a frame is chained on its neighbour and not only on the first. Nano Banana Pro takes up to 3.
// A frame that shows a person is attached only to a shot that shows a person: the image model copies people from its
// references, and a face in a first frame sent to Seedance without the person flag is refused as private information
// (production #25, 6 Oct 2026: shot 4, "an empty pale background", took frame 1 as "world", with "the same people").
// Each reference says whether its frame shows a person (`person`), so the flag can follow it (personFlag).
// One of our characters in the shot: its approved pictures come after the mascot's sheet, in the room the 3 leave once the first
// frame of shot 1 is kept (the place); the frame of the shot before goes only when there is room left.
export function references(script, shot, { mascot, index, ctx }) {
  const lock = script.locked;
  const prev = index > 0 ? script.shots[index - 1] : null;
  const first = script.shots[0];
  const person = hasPerson(lock, shot);
  const fits = from => person || !hasPerson(lock, from);
  const out = [];
  const m = mascot && mascotIn(lock, shot) ? mascotOf(ctx) : null;
  if (m) out.push({ image: sheetId(m), role: 'sheet', person: false });
  if (castCharacters(lock, shot).length) {
    const chained = index > 1 && prev.uses.some(u => notMascot(lock)(u) && shot.uses.includes(u));
    const place = index > 0 && fits(first);
    out.push(...characterRefs(lock, shot, MAX_REFERENCES - out.length - (place ? 1 : 0)));
    if (place) out.push({ image: 'frame-1.image', role: index === 1 ? 'previous' : chained || !person ? 'place' : 'world', person: hasPerson(lock, first) });
    if (chained && fits(prev) && out.length < MAX_REFERENCES) out.push({ image: `frame-${index}.image`, role: 'previous', person: hasPerson(lock, prev) });
    return out;
  }
  if (index === 1 && fits(first)) out.push({ image: 'frame-1.image', role: 'previous', person: hasPerson(lock, first) });
  if (index > 1) {
    const chained = prev.uses.some(u => notMascot(lock)(u) && shot.uses.includes(u));
    if (fits(first)) out.push({ image: 'frame-1.image', role: chained || !person ? 'place' : 'world', person: hasPerson(lock, first) });
    if (chained && fits(prev)) out.push({ image: `frame-${index}.image`, role: 'previous', person: hasPerson(lock, prev) });
  }
  return out;
}

// Seedance's person flag for a shot's first frame: on when the shot shows a locked person, or when any frame it was drawn
// from shows one. A frame that may show a person never goes without it (the Provider then takes ByteDance's virtual
// avatar route, which accepts a generated face).
export const personFlag = (script, shot, { mascot, index, ctx }) => hasPerson(script.locked, shot)
  || references(script, shot, { mascot, index, ctx }).some(r => r.person);

// What each attached image is for, by its number in the order it is attached. A shot without a person is not told to
// keep "the same people". The mascot's sheet is described by the brand's kit (identity.mascot.sheet_role).
const ROLES = {
  sheet: (n, index, person, m) => m.sheet_role.replace(/\{n\}/g, n),
  world: n => `Attached image ${n} is the first frame of shot 1 of this video. Keep its place, light and palette, and the same people and clothes.`,
  place: n => `Attached image ${n} is the first frame of shot 1 of this video. Keep its place, light and palette.`,
  previous: (n, index, person) => `Attached image ${n} is the first frame of shot ${index}, the shot just before this one. Keep the same ${[person && 'people, clothes', 'food', 'props', index === 1 && 'place, light', index === 1 && 'palette'].filter(Boolean).join(', ').replace(/, ([^,]+)$/, ' and $1')}.`,
};
// One of our characters' approved pictures (a reference with role 'character'): who it shows, and that only the person is taken.
const PICTURE_OF = { face: 'close-up of the face of', full: 'full-length picture of', waist: 'waist-up picture of', sheet: 'reference sheet of',
  turnaround: 'turnaround sheet of', head: 'sheet of the head, from several sides, of', height: 'height sheet of', hands: 'sheet of the hands of',
  nails: 'sheet of the nails of', details: 'sheet of details of', emotions: 'sheet of the expressions of', 'emotions-body': 'sheet of the body language of' };
const SHEET = r => !characters.PICTURE_ROLES.includes(r.picture);
const characterRole = (n, r) => `Attached image ${n} is an approved ${PICTURE_OF[r.picture] || 'picture of'} our character ${r.name}. Keep this exact face, hair and build${r.picture === 'face' ? '' : ' and these clothes'}; do not copy its background, framing or light.${SHEET(r) ? ` Draw exactly one ${r.name}.` : ''}`;
const COMPOSITION = 'The upper third of the frame stays calm and plain, a wall, a ceiling or the sky, with room for captions; faces and food sit in the lower two thirds, slightly off-centre.';
const FOOD = 'The food is at true size next to a hand, a fork or a glass, natural, not over-styled, with visible moisture, steam, caramelised edges or crumbs where they fit; close food is seen three-quarter from slightly above.';
// How the phone films. Not "seen from a phone held in one hand": the image model then draws the phone, or its frame,
// into the picture.
const HELD = { handheld: 'Filmed handheld on a phone; the phone itself is not in the picture.', propped: 'Filmed on a phone propped on a nearby surface, at its height; the phone itself is not in the picture.' };
// The people in a still look like people, not models (the team's verdict, 6 Oct 2026: generated people read "so AI").
export const ORDINARY = 'Everyone looks ordinary, with real skin texture, pores and small flaws, not model-like, not retouched.';

// The still a shot opens on: only its first instant, with the looks from the lock, the place, its everyday objects
// and its one light. The motion that follows is the clip's prompt (shotPrompt), which leaves the looks to this frame.
export function framePrompt(script, shot, { mascot, index, ctx }) {
  const lock = script.locked;
  const prev = index > 0 ? script.shots[index - 1] : null;
  const props = lock?.scene?.props || [];
  // The shot before ends with its people; a shot without a person does not hear about them, or the model draws them in.
  const end = hasPerson(lock, shot) || !hasPerson(lock, prev) ? bare(prev?.end_state) : '';
  const named = new Set((lock?.cast || []).concat(lock?.food || []).map(x => x.name));
  // Our characters in the shot are described from their sheets; the PS2 look is not told to look ordinary.
  const cast = people(lock, shot);
  const plain = cast.filter(x => !(x.character && x.style));
  const ordinary = !plain.length ? '' : plain.length < cast.length ? ORDINARY.replace(/^Everyone /, 'Everyone else ') : ORDINARY;
  const m = mascot && mascotIn(lock, shot) ? mascotOf(ctx) : null;
  return [CAPTURE, HELD[captureOf(lock?.capture)],
    ...references(script, shot, { mascot, index, ctx }).map((r, k) => (r.role === 'character' ? characterRole(k + 1, r) : ROLES[r.role](k + 1, index, r.person && hasPerson(lock, shot), m))),
    m ? m.draw : '',
    shot.opening ? `The frame shows only the first instant of the shot. ${sentence(shot.opening)}`
      : `The frame shows only the first instant of this action, as it starts. ${sentence(shot.prompt)}`,
    end && `At the end of the shot before, ${named.has(end.split(/[\s,]/)[0]) ? end : lower(end)}.`,
    ...cast.map(x => (x.character ? characterLine(x) : `${x.name} is ${lower(bare(x.look))}.`)),
    ordinary,
    ...foods(lock, shot).map(x => `The ${x.name.replace(/^the\s+/i, '')} ${/[^s]s$/i.test(x.name) ? 'are' : 'is'} ${lower(bare(x.look))}.`),
    lock?.scene?.place && `The place is ${lower(bare(lock.scene.place))}.`,
    props.length && `${upper(and(props.map(bare)))} ${props.length > 1 ? 'are' : 'is'} in view.`,
    lock?.scene?.palette && `The palette is ${lower(bare(lock.scene.palette))}.`,
    `The only light is ${lower(bare(lightOf(lock))) || 'one window or one lamp'}, with no fill light and a visible falloff.`,
    COMPOSITION, foods(lock, shot).length ? FOOD : '', BLANK, NO_TEXT, 'Not studio, not commercial.'].filter(Boolean).join('\n');
}
// The motion after the first frame: the shot list's one prompt (lib/shots.js compose), with this model's fixed rules.
export const shotPrompt = (script, shot, ctx = brandCtx()) => compose(script, shot, { rules: VIDEO_RULES, ctx });

// The words on screen: the beats, then the end card in the last 1.6 s. A beat that repeats the end card, or that
// would run under it, is cut short or left out, so the two never overlap.
// Without an end card the words may run to the last frame. `caption` is TikTok's classic text (smaller, white with a
// black outline) for a long line, such as the team's own caption over the original video (lib/production.js).
// A beat that names its own look (lib/text-looks.js LOOKS) keeps it; the others take the piece's look (textBlock).
export function textLayers(beats, cta, duration) {
  const endAt = cta ? Math.max(0.5, duration - 1.6) : duration;
  const out = [];
  for (const b of beats || []) {
    if (!b.text || (cta && b.text.trim().toLowerCase() === cta.trim().toLowerCase())) continue;
    const start = Math.max(0.1, Number(b.start) || 0);
    const end = Math.min(Number(b.end) || 0, endAt);
    // 'coral' is the accent's name from before the brand book, kept in saved scripts: it is drawn in pink.
    const style = b.style === 'coral' ? 'pink' : b.style;
    if (end - start >= 0.5) out.push({ start, end, text: b.text, style: ['pink', 'caption'].includes(style) ? style : 'white', ...(isLook(b.look) ? { look: String(b.look) } : {}) });
  }
  return { beats: out, end: cta ? { start: endAt, end: duration, text: cta } : null };
}

// The team's material (layerParts): a full-frame cut-in over the footage, a card, or plain (a logo or a sticker).
// All under the words (stack order 50 and up). A card's border takes the piece's look: cream in the brand look, white in
// the native one.
const CARD = border => `stack-order: 20; fit: cover; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5; clip: rounded; radius: 28; border-width: 6; border-color: ${border}; shadows: "0 10 28 0 #00000066";`;
// A look's names for its Styles and Recipes: the brand look keeps the names every Source had before the looks ("beat-white",
// "text.beat", "layer-card"); another look adds its own name ("tiktok-classic-beat-white", "layer-card-tiktok-classic").
const named = (look, name) => (look === 'brand' ? name : `${svmlName(look)}-${name}`);
// Every native look borders a card in white, the brand look in cream: two card recipes, as before the font kit.
const cardLook = look => (String(look).split('@')[0] === 'brand' ? 'card' : 'card-tiktok-classic');
const LAYER_LOOKS = {
  full: 'stack-order: 10; fit: cover; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5;',
  'card-tiktok-classic': CARD(lookNamed(DEFAULT_LOOK).card), get card() { return CARD(lookNamed('brand').card); },   // the brand's ground, read when drawn
  plain: 'stack-order: 20; fit: contain; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5;',
  fill: 'stack-order: 20; fit: cover; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5;',
  // A file in the place of something it replaces, whole (never cut), over that place painted out or covered by a patch.
  fit: 'stack-order: 35; fit: contain; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5;',
  // The square behind words that replace the original's: stretched over their box.
  patch: 'stack-order: 30; fit: stretch; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5;',
};
// Every look's text Recipes, sized for the canvas width: the beat, the end card, the long caption line and, with a voice,
// the spoken words. The weight is the face's own: Hypit draws with the exact face it is given.
const textRecipe = (name, order, part, width) => `text.${name} { stack-order: ${order}; size: ${Math.round(width * part.size)}; weight: ${FACES[part.face].weight}; line-height: ${part.lineHeight};${part.tracking === undefined ? '' : ` tracking: ${part.tracking};`} align: center; block-align: center; wrap: word; }`;
// Only the looks the Source uses get recipes (`looks`); TikTok Classic and the brand look are always there, as before.
const textRecipes = (width, captions, looks) => [...new Set([DEFAULT_LOOK, 'brand', ...looks.map(lookOf)])].flatMap(k => {
  const L = lookNamed(k);
  return [textRecipe(named(k, 'beat'), 50, L.beat, width), textRecipe(named(k, 'end'), 60, L.end, width), textRecipe(named(k, 'caption'), 50, L.caption, width),
    ...(captions ? [textRecipe(named(k, 'spoken'), 55, L.spoken, width)] : [])];
});
// `captions` adds the recipes of the spoken-word captions (a video with a voice). They are named "spoken" so they never
// clash with `caption`, TikTok's classic text for a long line over the original video.
// `extra` are recipes of the layers that start inside their file (layerParts): Hypit takes a picture's trim in its Recipe.
export const recipes = ({ width, captions = false, extra = [], looks = [] }) => `<?svml using="@hypit/svs@1"?>

<sheet version="1">
  film.vertical { background: ${colour('structure')}; }
  media.cover { stack-order: 0; fit: cover; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5; }
${[...textRecipes(width, captions, looks), ...Object.entries(LAYER_LOOKS).map(([k, v]) => `media.layer-${k} { ${v} }`), ...extra].map(r => `  ${r}\n`).join('')}</sheet>
`;

// The faces the looks use, from production/hypit/assets/fonts (lib/production.js copies them there from public/fonts),
// each declared once under its id in lib/text-looks.js FACES: "native" (TikTok Sans Bold), "display" (Lilita One), "reading"
// (Onest Bold), "grwm" (Sansita Black Italic), "emoji" (Noto Color Emoji) and the rest of the font kit, with its real style.
const faceAsset = (id, assets, as = id) => `  <asset:Font id="${as}" src="${assets}/fonts/${FACES[id].name}" weight="${FACES[id].weight}" style="${FACES[id].style}"/>`;
const strokeOf = s => (s ? `    <typo:Stroke color="${s.color}" width="${s.width}" placement="outside"/>\n` : '');
const shadowOf = s => (s ? `    <typo:Shadow color="${s.color}" x="0" y="${s.y}" blur="${s.blur}"/>\n` : '');
// A variable face drawn at a set axis (Dancing Script at weight 700): its axes, first in the Style.
const axesOf = faceId => Object.entries(FACES[faceId]?.axes || {}).map(([tag, v]) => `    <typo:Axis tag="${tag}" value="${v}"/>\n`).join('');
const glowOf = g => (g || []).map(x => `    <typo:Glow color="${x.color}" blur="${x.blur}"${x.spread ? ` spread="${x.spread}"` : ''}/>\n`).join('');
const boxOf = b => (b ? `    <typo:Box target="line" continuity="${b.continuity || 'isolated'}" color="${b.color}" padding="${b.padding}" radius="${b.radius}"/>\n` : '');
// A part's whole paint, in the order Hypit paints it: the box behind, the glow, the shadow, the outline, then the letters.
const paintOf = (part, fill = part.fill) => `${axesOf(part.face)}${boxOf(part.box)}${glowOf(part.glow)}${shadowOf(part.shadow)}${strokeOf(part.stroke)}    <typo:Fill color="${fill}"/>`;
// The Style of the emoji inside a part: the part's size, Noto Color Emoji, no outline.
const emojiStyle = (id, recipe, font = 'emoji') => `  <typo:Style id="${id}" recipe={look.text.${recipe}} font={${font}}>
    <typo:Fill color="#FFFFFF"/>
  </typo:Style>`;
const motionOf = part => (part.motion ? ` motion={${part.motion}}` : '');
const POP = `  <typo:Motion id="pop">
    <typo:ItemKeyframe at="0" scale="0.9" opacity="0"/>
    <typo:ItemKeyframe at="5" scale="1" opacity="1"/>
  </typo:Motion>`;
// One look's Styles: the beat in white and in its accent, the long caption line and the end card; with `emoji`, the Styles
// of the emoji in each of them.
function lookStyles(look, emoji = false) {
  const L = lookNamed(look);
  const style = (id, recipe, part, fill) => `  <typo:Style id="${named(look, id)}" recipe={look.text.${named(look, recipe)}} font={${part.face}}>
${paintOf(part, fill)}
  </typo:Style>`;
  return [style('beat-white', 'beat', L.beat, L.beat.fill), style('beat-pink', 'beat', L.beat, L.beat.accent), style('beat-caption', 'caption', L.caption, L.caption.fill),
    style('end-card', 'end', L.end, L.end.fill),
    ...(emoji ? [emojiStyle(named(look, 'beat-emoji'), named(look, 'beat')), emojiStyle(named(look, 'caption-emoji'), named(look, 'caption')),
      emojiStyle(named(look, 'end-emoji'), named(look, 'end'))] : [])].join('\n');
}

// The words track, in the piece's `look`; a beat that names its own look keeps it. TikTok Classic shows each text plainly,
// as TikTok does; the brand look pops it in. `declared` lists the faces (and "pop") it declares, for the spoken captions.
function textBlock({ beats, end }, assets, look = 'tiktok-classic') {
  const piece = lookOf(look);
  const lookOfBeat = b => lookOf(b.look ?? piece);
  const used = [...new Set([...beats.map(lookOfBeat), ...(end ? [piece] : [])])];
  const emoji = [...beats.map(b => b.text), end?.text].some(hasEmoji);
  const faces = [...new Set([...used.flatMap(k => [lookNamed(k).beat.face, lookNamed(k).caption.face, lookNamed(k).end.face]), ...(emoji ? ['emoji'] : [])])];
  const pops = used.some(k => [lookNamed(k).beat.motion, lookNamed(k).end.motion].includes('pop'));
  const area = (b, i) => {
    const k = lookOfBeat(b);
    const L = lookNamed(k);
    const part = b.style === 'caption' ? L.caption : L.beat;
    return `    <typo:Area id="beat-${i + 1}" placement={${b.style === 'caption' ? 'caption' : 'beat'}-frame} style={${named(k, `beat-${b.style}`)}}${motionOf(L.beat)} start="${secs(b.start)}" end="${secs(b.end)}"><typo:P>${lines(b.text, part.room, part.face, emoji && named(k, b.style === 'caption' ? 'caption-emoji' : 'beat-emoji'))}</typo:P></typo:Area>`;
  };
  const E = lookNamed(piece).end;
  const svml = `${faces.map(f => faceAsset(f, assets)).join('\n')}
${frameSvml('beat-frame', FRAMES.beat)}
${frameSvml('end-frame', FRAMES.end)}
${frameSvml('caption-frame', FRAMES.caption)}
${used.map(k => lookStyles(k, emoji)).join('\n')}
${pops ? `${POP}\n` : ''}  <typo:Track id="words" timeline={program.timeline}>
${beats.map(area).join('\n')}
${end ? `    <typo:Area id="end" placement={end-frame} style={${named(piece, 'end-card')}}${motionOf(E)} start="${secs(end.start)}" end="${secs(end.end)}"><typo:P>${lines(end.text, E.room, E.face, emoji && named(piece, 'end-emoji'))}</typo:P></typo:Area>` : ''}
  </typo:Track>`;
  return { svml, declared: [...faces, ...(pops ? ['pop'] : [])] };
}
// The looks a Source draws its words in, for its recipes: the piece's, the beats' own and the layers'.
const looksOf = (text, look, layers = []) => [lookOf(look), ...text.beats.map(b => lookOf(b.look ?? look)), ...(layers || []).filter(l => l.kind === 'text' && l.look).map(l => lookOf(l.look))];

const HEAD = `<?svml using="@hypit/markup@1"?>

<svml>
  <import as="text" from="@hypit/text@1"/>
  <import as="asset" from="@hypit/media@1"/>
  <import as="nano" from="@hypit/nano-banana@1"/>
  <import as="seedance" from="@hypit/seedance@1"/>
  <import as="pipeline" from="@hypit/media-pipeline@1"/>
  <import as="time" from="@hypit/timeline-author@1"/>
  <import as="media-track" from="@hypit/media-track@1"/>
  <import as="typo" from="@hypit/typography-track@1"/>
  <import as="space" from="@hypit/spatial@1"/>
  <import as="film" from="@hypit/film@1"/>
  <import as="render" from="@hypit/render-hyperframes@1"/>
  <import as="look" source="../recipes.svs"/>
`;

// `audio` is the Track output that carries the sound, or nothing for a silent video.
// `clean` adds a second render of the same timeline without the words track: the footage with its sound, exported as
// "Footage without text" so a variant (lib/production.js, iterate) can put new words over it, rendered locally at no
// charge. Both renders use the same clips, so the paid generation runs once.
// `voice` adds the voice and its captions to the final render only: the footage without text has neither, because a
// variant's new words would not match them. Its own sound then comes from `cleanAudio`, at the usual level.
// `words` false leaves out the words track: Hypit refuses a typography track with nothing in it.
// `layers` adds the team's material (layerParts): its pictures above the footage and its sound, in both renders.
const FOOT = (audio, { clean = false, voice = false, cleanAudio = audio, words = true, layers = null } = {}) => {
  let picture = layers?.visual ? '    <film:Track source={layers.visual}/>\n' : '';
  const sound = layers?.sound ? '    <film:Track source={layer-sound.audio}/>\n' : '';
  if (layers?.words) picture += '    <film:Track source={layer-words.track}/>\n';
  return `  <film:Film id="main" canvas={vertical} timeline={program.timeline} appearance={look.film.vertical}>
    <film:Track source={shots.visual}/>
${picture}${audio ? `    <film:Track source={${audio}}/>\n` : ''}${sound}${voice ? '    <film:Track source={voice.audio}/>\n' : ''}${words ? '    <film:Track source={words.track}/>\n' : ''}${voice ? '    <film:Track source={captions.track}/>\n' : ''}  </film:Film>
  <render:Video id="final" composition={main.composition} timeline={program.timeline}/>
${clean ? `  <film:Film id="clean-film" canvas={vertical} timeline={program.timeline} appearance={look.film.vertical}>
    <film:Track source={shots.visual}/>
${picture}${cleanAudio ? `    <film:Track source={${cleanAudio}}/>\n` : ''}${sound}  </film:Film>
  <render:Video id="clean" composition={clean-film.composition} timeline={program.timeline}/>
` : ''}</svml>
`;
};

// ---------------------------------------------------------------- the team's material on top (lib/material.js)
// Where a picture goes, in % of the canvas: its frame keeps the file's own proportions, `size` sets its width (at most
// 42% of the height), and the position keeps clear of TikTok's header at the top (the top 10%: a top picture starts at 11%),
// its buttons on the right (the right 14%) and its caption at the bottom (below 76%). The words stay above every picture.
// "full" covers the frame for the layer's window.
const LAYER_WIDTH = { small: 0.36, medium: 0.52, large: 0.76 };
const LAYER_MAX_HEIGHT = 0.42;
const pct = v => Math.round(v * 10) / 10;
// A `box` ({ x, y, w, h } in %, from the grid frame) places it exactly; without h, the file's proportions give it.
// Words without a box get a band a tenth of the height.
export function layerFrame(l, canvas = CANVAS) {
  const aspect = l.width > 0 && l.height > 0 ? l.height / l.width : 1;
  if (l.box) {
    const { x, y, w } = l.box;
    const h = l.box.h || (l.kind === 'text' ? 10 : w * aspect * (canvas.width / canvas.height));
    return { left: pct(x), top: pct(y), right: pct(Math.min(100, x + w)), bottom: pct(Math.min(100, y + h)) };
  }
  if (l.position === 'full') return { left: 0, top: 0, right: 100, bottom: 100 };
  if (l.kind === 'text') {
    const f = layerFrame({ ...l, kind: 'photo', width: 10, height: 1 }, canvas);
    const mid = (f.top + f.bottom) / 2;
    return { ...f, top: pct(Math.max(0, mid - 5)), bottom: pct(Math.min(100, mid + 5)) };
  }
  let w = (LAYER_WIDTH[l.size] || LAYER_WIDTH.medium) * canvas.width;
  let h = w * aspect;
  if (h > LAYER_MAX_HEIGHT * canvas.height) { w *= (LAYER_MAX_HEIGHT * canvas.height) / h; h = LAYER_MAX_HEIGHT * canvas.height; }
  const W = (w / canvas.width) * 100;
  const H = (h / canvas.height) * 100;
  const [v, x] = l.position === 'center' ? ['center', 'center'] : l.position === 'top' || l.position === 'bottom' ? [l.position, 'center'] : String(l.position || 'center').split('-');
  const left = Math.max(2, x === 'left' ? 6 : x === 'right' ? 86 - W : 50 - W / 2);
  const top = Math.max(2, v === 'top' ? 11 : v === 'bottom' ? 76 - H : 56 - H / 2);
  return { left: pct(left), top: pct(top), right: pct(Math.min(98, left + W)), bottom: pct(Math.min(98, top + H)) };
}

// Words that replace words in the original's picture should look like the words they replace, not like the brand: they
// are in TikTok Sans Bold, the native text, unless the original's words are clearly a meme caption (lib/text-looks.js
// layerFont), which keeps Barlow Condensed Bold, the condensed bold of meme templates. Barlow has no width table, so its
// lines are counted in characters, at about 0.47 em a capital and 0.42 em a small letter, as measured in Chrome
// (lib/statics.js fit); TikTok Sans is measured with its own widths.
const wrapChars = (text, max) => String(text ?? '').split(/\n+/).flatMap(para => {
  const out = [];
  for (const w of para.trim().split(/\s+/).filter(Boolean)) {
    const last = out.length ? out[out.length - 1] : null;
    if (last !== null && `${last} ${w}`.length <= max) out[out.length - 1] = `${last} ${w}`;
    else out.push(w);
  }
  return out;
});
// Each layer face's line spacing and tracking, as in its Recipe.
const LAYER_TYPE = { native: { lineHeight: 1.08, tracking: 0 }, meme: { lineHeight: 1.02, tracking: 0.3 } };
// The largest size at which the words fill their box without breaking a word, and their lines at that size.
export function textFit(text, wPx, hPx, face = 'meme', { lineHeight = LAYER_TYPE.native.lineHeight } = {}) {
  const t = String(text || '');
  if (face !== 'meme') {
    const longest = Math.max(0.5, ...t.split(/\s+/).map(w => widthOf(w, face)));
    const lh = lineHeight + 0.02;
    for (let size = Math.min(220, Math.floor(hPx)); size > 16; size -= 2) {
      if (wPx / size < longest) continue;
      const rows = wrap(t, wPx / size, face);
      if (rows.length * size * lh <= hPx) return { size, rows };
    }
    return { size: 16, rows: wrap(t, Math.max(longest, wPx / 16), face) };
  }
  const em = t.replace(/[^A-Z]/g, '').length > t.replace(/[^a-z]/g, '').length ? 0.47 : 0.42;
  const longest = Math.max(1, ...t.split(/\s+/).map(w => w.length));
  for (let size = Math.min(220, Math.floor(hPx)); size > 16; size -= 2) {
    const max = Math.floor(wPx / (size * em));
    if (max < longest) continue;
    const rows = wrapChars(t, max);
    if (rows.length * size * 1.04 <= hPx) return { size, rows };
  }
  return { size: 16, rows: wrapChars(t, Math.max(longest, Math.floor(wPx / (16 * em)))) };
}

// The SVML of the layers: their assets, frames and the tracks "layers" (pictures), "layer-words" and "layer-sound".
// Each layer is { kind: photo | video | audio | text, src, width, height, start, end, from, box, position, size, style,
// sound, gain }; words also have text, color, bg (with bgSrc, the square of that colour), align, outline and font.
// Placed after the Canvas and the Clock. `assets` is the path to production/hypit/assets, for the fonts; `look` is the
// piece's text look, for the border of a card.
const LAYER_FONT_ID = { native: 'layer-font', meme: 'layer-meme-font', emoji: 'layer-emoji-font' };
const layerFontId = face => LAYER_FONT_ID[face] || `layer-${face}-font`;
// A look's part at another size: its outline, shadow, glow and box keep their share of the letters.
function scaled(part, sizePx) {
  const k = sizePx / (part.size * CANVAS.width);
  const n = v => Math.max(1, Math.round(v * k));
  return { ...part, stroke: part.stroke && { ...part.stroke, width: n(part.stroke.width) }, shadow: part.shadow && { ...part.shadow, y: n(part.shadow.y), blur: n(part.shadow.blur) },
    glow: part.glow && part.glow.map(g => ({ ...g, blur: n(g.blur), ...(g.spread ? { spread: n(g.spread) } : {}) })),
    box: part.box && { ...part.box, padding: String(part.box.padding).split(/\s+/).map(v => n(Number(v))).join(' '), radius: n(part.box.radius || 0) } };
}
export function layerParts(layers = [], { assets = '', look: textLook = 'tiktok-classic' } = {}) {
  if (!layers?.length) return null;
  const defs = [];
  const items = [];
  const sounds = [];
  const looks = [];
  const words = [];
  const faces = new Set();
  layers.forEach((l, i) => {
    const id = `layer-${i + 1}`;
    const span = Math.max(0.1, Number(l.end) - Number(l.start));
    const from = Number(l.from) || 0;
    if (l.kind === 'text') {
      const f = layerFrame(l);
      defs.push(`  <space:Frame id="${id}-frame" within={vertical} left="${f.left}%" top="${f.top}%" right="${f.right}%" bottom="${f.bottom}%"/>`);
      if (l.bgSrc) {
        defs.push(`  <asset:Image id="${id}-bg" src="${esc(l.bgSrc)}"/>
  <space:Extent id="${id}-bg-extent" width="64" height="64"/>`);
        items.push(`    <media-track:Item id="${id}-bg-item" image={${id}-bg} extent={${id}-bg-extent} frame={${id}-frame} start="${secs(l.start)}" end="${secs(l.end)}" appearance={look.media.layer-patch}/>`);
      }
      // A look picked for these words (POST /productions/:id/look, "layer:<n>") gives them its face and paint; without one they
      // keep the original's lettering, colour and outline.
      const picked = isLook(l.look) ? lookNamed(l.look).beat : null;
      const face = picked ? picked.face : layerFont(l);
      faces.add(face);
      const lh = picked ? picked.lineHeight : LAYER_TYPE[face].lineHeight;
      const fit = textFit(l.text, ((f.right - f.left) / 100) * CANVAS.width * 0.96, ((f.bottom - f.top) / 100) * CANVAS.height * 0.94, face, { lineHeight: lh });
      // Hypit names the sides by the flow of the text: start (left), center, end (right).
      const align = { left: 'start', right: 'end' }[l.align] || 'center';
      const emoji = hasEmoji(l.text);
      if (emoji) faces.add('emoji');
      looks.push(`text.${id} { stack-order: 45; size: ${fit.size}; weight: ${picked ? FACES[face].weight : 700}; line-height: ${lh}; tracking: ${picked ? 0 : LAYER_TYPE[face].tracking}; align: ${align}; block-align: center; wrap: word; }`);
      defs.push(`  <typo:Style id="${id}-style" recipe={look.text.${id}} font={${layerFontId(face)}}>
${picked ? paintOf(scaled(picked, fit.size)) : `${l.outline ? '    <typo:Stroke color="#000000" width="5" placement="outside"/>\n' : ''}    <typo:Fill color="${esc(l.color || '#FFFFFF')}"/>`}
  </typo:Style>${emoji ? `\n${emojiStyle(`${id}-emoji`, id, layerFontId('emoji'))}` : ''}`);
      words.push(`    <typo:Area id="${id}-words" placement={${id}-frame} style={${id}-style} start="${secs(l.start)}" end="${secs(l.end)}"><typo:P>${fit.rows.map(r => rich(r, emoji && `${id}-emoji`)).join('<typo:Break/>')}</typo:P></typo:Area>`);
      return;
    }
    if (l.kind === 'photo') {
      defs.push(`  <asset:Image id="${id}" src="${esc(l.src)}"/>
  <space:Extent id="${id}-extent" width="${Math.round(l.width) || 1080}" height="${Math.round(l.height) || 1080}"/>`);
    } else if (l.kind === 'video') {
      defs.push(`  <asset:Video id="${id}" src="${esc(l.src)}"/>
  <pipeline:Normalize id="${id}-media" source={${id}} video="primary-moving" audio="${l.sound ? 'default' : 'none'}" span-authority="video" clock={clock}/>`);
    } else {
      defs.push(`  <asset:Audio id="${id}" src="${esc(l.src)}"/>
  <pipeline:Normalize id="${id}-media" source={${id}} video="none" audio="default" span-authority="audio" clock={clock}/>`);
    }
    if (l.kind !== 'audio') {
      const f = layerFrame(l);
      // A file over something in the picture takes its place: whole, over that place painted out in the frame (`cleared`)
      // or covered by a patch of the picture's colour; without either, it fills the box (cropped), so nothing old shows.
      const replaces = l.over?.length && l.style !== 'card';
      if (replaces && l.bgSrc && !l.cleared) {
        defs.push(`  <asset:Image id="${id}-bg" src="${esc(l.bgSrc)}"/>
  <space:Extent id="${id}-bg-extent" width="64" height="64"/>`);
        items.push(`    <media-track:Item id="${id}-bg-item" image={${id}-bg} extent={${id}-bg-extent} frame={${id}-frame} start="${secs(l.start)}" end="${secs(l.end)}" appearance={look.media.layer-patch}/>`);
      }
      let look = l.position === 'full' && !l.box ? 'full' : l.style === 'card' ? cardLook(lookOf(textLook)) : replaces ? (l.cleared || l.bgSrc ? 'fit' : 'fill') : 'plain';
      if (l.kind === 'video' && from > 0) {
        looks.push(`media.${id} { ${LAYER_LOOKS[look]} trim-start: ${frame(from)}; trim-end: ${Math.floor((from + span) * FPS)}; }`);
        look = `${i + 1}`;
      }
      defs.push(`  <space:Frame id="${id}-frame" within={vertical} left="${f.left}%" top="${f.top}%" right="${f.right}%" bottom="${f.bottom}%"/>`);
      items.push(`    <media-track:Item id="${id}-item" ${l.kind === 'photo' ? `image={${id}} extent={${id}-extent}` : `media={${id}-media.media}`} frame={${id}-frame} start="${secs(l.start)}" end="${secs(l.end)}" appearance={look.media.layer-${look}}/>`);
    }
    if (l.sound) {
      const trim = from > 0 ? ` trim-start="${secs(from)}" trim-end="${secs(from + span)}"` : '';
      sounds.push(`    <audio:Item id="${id}-sound" source={${id}-media.media} start="${secs(l.start)}" end="${secs(l.end)}" playback="once" gain="${Number(l.gain) || 0.7}"${trim} fade-in="20ms" fade-out="60ms"/>`);
    }
  });
  const svml = [`  <!-- The team's material on top: ${layers.map(l => `${esc(l.ref || (l.kind === 'text' ? `"${l.text}"` : l.kind))} ${secs(l.start)}-${secs(l.end)}`).join(', ')}. -->`,
    ...[...faces].map(face => faceAsset(face, assets, layerFontId(face))), ...defs,
    items.length ? `  <media-track:Track id="layers" timeline={program.timeline} canvas={vertical}>\n${items.join('\n')}\n  </media-track:Track>` : '',
    words.length ? `  <typo:Track id="layer-words" timeline={program.timeline}>\n${words.join('\n')}\n  </typo:Track>` : '',
    sounds.length ? `  <audio:Track id="layer-sound" timeline={program.timeline}>\n${sounds.join('\n')}\n  </audio:Track>` : ''].filter(Boolean).join('\n');
  return { svml, visual: items.length > 0, words: words.length > 0, sound: sounds.length > 0, recipes: looks };
}

// ---------------------------------------------------------------- voice and captions (lib/voice.js)
// Captions and the voice are placed on frames (30 a second), since a spoken word can be shorter than 0.1 s.
const FPS = 30;
const frame = t => Math.max(0, Math.round(Number(t) * FPS));

// The voice lines alone, for the build before the video (lib/voice.js make): one Voice Design request per line, which
// the Runtime Profile sends to the Cloudflare Provider and so to inworld/tts-2. The description names the preset
// voice; the Provider refuses any description that does not. Each line is exported as line-<n>.reference.
export function voiceSource(lines, voiceId) {
  const svml = `<?svml using="@hypit/markup@1"?>

<svml>
  <import as="text" from="@hypit/text@1"/>
  <import as="fish" from="@hypit/fishaudio-speech@1"/>
  <!-- ${lines.length} voice line${lines.length === 1 ? '' : 's'} in the preset voice ${esc(voiceId)} of inworld/tts-2 (Cloudflare). Written by the engine. -->
${lines.map((l, i) => `  <text:Value id="${lineId(i + 1)}-words">${esc(spokenText(l.text))}</text:Value>
  <fish:VoiceDesign id="${lineId(i + 1)}" speech={${lineId(i + 1)}-words}>inworld/tts-2 voice ${esc(voiceId)}</fish:VoiceDesign>`).join('\n')}
</svml>
`;
  return { svml, run: runOf(lines.map((_, i) => outputOf(i + 1))) };
}

// The exported lines (`src` relative to the Source) at their places, louder than the clips' own sound.
function voiceTrack(lines, end) {
  return `${lines.map((l, i) => `  <asset:Audio id="voice-${i + 1}-file" src="${esc(l.src)}"/>
  <pipeline:Normalize id="voice-${i + 1}-media" source={voice-${i + 1}-file} video="none" audio="default" span-authority="audio" clock={clock}/>`).join('\n')}
  <audio:Track id="voice" timeline={program.timeline}>
${lines.map((l, i) => `    <audio:Item id="voice-${i + 1}-item" source={voice-${i + 1}-media.media} start="${frame(l.at)}f" end="${Math.min(end, Math.ceil((l.at + l.duration) * FPS))}f" playback="once" gain="1" fade-in="10ms" fade-out="40ms"/>`).join('\n')}
  </audio:Track>`;
}

// The captions: a few spoken words at a time in the lower middle of the frame, inside the safe zone (create-script-budget:
// 15-75% of the height, out of the right 12%). Each word has its own moment, with the whole group on screen and that word
// in the look's `now` paint (pink in the brand look, which pops the group in with its first word; plain in TikTok
// Classic, like TikTok's own captions). `declared` are the faces (and "pop") the words track declared already.
function captionTrack(lines, end, { look = 'tiktok-classic', assets = '', declared = [] } = {}) {
  const k = lookOf(look);
  const S = lookNamed(k).spoken;
  const pop = lookNamed(k).beat.motion === 'pop';
  const areas = cues(lines).flatMap((c, n) => c.words.map((w, i) => {
    const from = Math.max(3, frame(i ? w.start : c.start));
    const to = Math.min(end, frame(i < c.words.length - 1 ? c.words[i + 1].start : c.end));
    if (to <= from) return null;
    const words = c.words.map((x, j) => (j === i ? `<typo:Span style={${named(k, 'spoken-now')}}>${esc(x.text)}</typo:Span>` : esc(x.text))).join(' ');
    return `    <typo:Area id="cue-${n + 1}-${i + 1}" placement={spoken-frame} style={${named(k, 'spoken')}}${i || !pop ? '' : ' motion={pop}'} start="${from}f" end="${to}f"><typo:P>${words}</typo:P></typo:Area>`;
  })).filter(Boolean);
  const style = (id, fill) => `  <typo:Style id="${named(k, id)}" recipe={look.text.${named(k, 'spoken')}} font={${S.face}}>
${paintOf(S, fill)}
  </typo:Style>`;
  return `${declared.includes(S.face) ? '' : `${faceAsset(S.face, assets)}\n`}${pop && !declared.includes('pop') ? `${POP}\n` : ''}${frameSvml('spoken-frame', FRAMES.spoken)}
${style('spoken', S.fill)}
${style('spoken-now', S.now)}
  <typo:Track id="captions" timeline={program.timeline}>
${areas.join('\n')}
  </typo:Track>`;
}

// The length of a generated video: its shot list, then the brand end clip when there is one.
export const totalLength = (script, endClip = null) => Math.round((Number(script.duration) + (endClip ? Number(endClip.duration) : 0)) * 10) / 10;

// A shot list made into a video. `assets` is the path from the Source's folder to production/hypit/assets.
// `voice` is { lines: [{ src, at, duration, words }] } (lib/voice.js make), or nothing for a video without a voice.
// `endClip` is the brand end clip, { src, duration, audio } (lib/end-clip.js), or nothing. It is added after the last shot,
// so every paid second still plays; the end card keeps the last 1.6 s, now over the clip.
// `layers` are the team's material on top (layerParts), in the final render and in the footage without text.
// `branding` is the piece's level (lib/claude.js BRANDING): it picks the text look (lib/text-looks.js lookFor), TikTok
// Classic unless the piece is "Branded"; `look` names one directly.
// `model` is the clips' Seedance model, as the Hypit Seedance package names it (standard, fast, mini): the person's pick
// (lib/production.js videoOf); mini for a piece from before the pick.
export function generatedSource(script, { mascot, assets, resolution = '720p', model = 'mini', voice = null, endClip = null, layers = [], branding = null, look = lookFor(branding), ctx = brandCtx() }) {
  const shots = script.shots;
  const duration = Number(script.duration);
  const total = totalLength(script, endClip);
  const text = textLayers(script.beats, script.cta, total);
  const spoken = Boolean(voice?.lines?.length);
  const end = frame(total);
  // Each clip's own sound, cut to its shot, and the end clip's own sound when it has one.
  const sound = (id, gain) => `<audio:Track id="${id}" timeline={program.timeline}>
${shots.map((s, i) => `    <audio:Item id="shot-${i + 1}-${id}" source={shot-${i + 1}-media.media} start="${secs(s.start)}" end="${secs(s.end)}" playback="once" gain="${gain}" fade-in="20ms" fade-out="20ms"/>`).join('\n')}${endClip?.audio ? `
    <audio:Item id="end-clip-${id}" source={end-clip-media.media} start="${secs(duration)}" end="${secs(total)}" playback="once" gain="${CLIP_GAIN}" fade-in="20ms" fade-out="40ms"/>` : ''}
  </audio:Track>`;
  const parts = [HEAD + '  <import as="audio" from="@hypit/audio-track@1"/>\n', `  <!-- ${esc(script.title || `${(ctx || brandCtx()).core.name} production`)}: ${shots.length} shots, ${duration} s, mascot ${mascot ? 'on' : 'off'}${castCharacters(script.locked).length ? `, with our character${castCharacters(script.locked).length > 1 ? 's' : ''} ${esc(castCharacters(script.locked).map(x => x.name).join(' and '))}` : ''}${spoken ? `, a voice of ${voice.lines.length} line${voice.lines.length === 1 ? '' : 's'} with captions` : ''}${endClip ? `, then the brand end clip (${endClip.duration} s, real footage): ${total} s` : ''}. Written by the engine. -->`];
  const m = mascot ? mascotOf(ctx) : null;
  if (m) parts.push(`  <asset:Image id="${sheetId(m)}" src="${assets}/${esc(m.sheet)}"/>`);
  for (const a of characterAssets(script, { mascot })) parts.push(`  <asset:Image id="${a.id}" src="${assets}/${esc(a.src)}"/>`);
  shots.forEach((s, i) => {
    const n = i + 1;
    const refs = references(script, s, { mascot, index: i, ctx }).map(r => `    <nano:Reference image={${r.image}}/>`);
    parts.push(`  <text:Value id="frame-${n}-prompt">${esc(framePrompt(script, s, { mascot, index: i, ctx }))}</text:Value>
  <nano:ProImage id="frame-${n}" prompt={frame-${n}-prompt} aspect-ratio="9:16" resolution="2K" output-format="jpg"${refs.length ? `>\n${refs.join('\n')}\n  </nano:ProImage>` : '/>'}
  <text:Value id="shot-${n}-prompt">${esc(shotPrompt(script, s, ctx))}</text:Value>
  <seedance:FrameVideo id="shot-${n}" model="${model}" prompt={shot-${n}-prompt} duration="${billed(s)}" resolution="${resolution}" aspect-ratio="9:16"
    generate-audio="true" first-frame={frame-${n}.image} first-frame-person-reference="${personFlag(script, s, { mascot, index: i, ctx })}"/>`);
  });
  parts.push(`  <time:Clock id="clock" frame-rate="30"/>
  <time:Timeline id="program" clock={clock} end="${secs(total)}"/>
${shots.map((s, i) => `  <pipeline:Normalize id="shot-${i + 1}-media" source={shot-${i + 1}.video} video="primary-moving" audio="default" span-authority="video" clock={clock}/>`).join('\n')}${endClip ? `
  <asset:Video id="end-clip" src="${esc(endClip.src)}"/>
  <pipeline:Normalize id="end-clip-media" source={end-clip} video="primary-moving" audio="${endClip.audio ? 'default' : 'none'}" span-authority="video" clock={clock}/>` : ''}
  <space:Canvas id="vertical" width="${CANVAS.width}" height="${CANVAS.height}"/>
  <space:Frame id="full" within={vertical} left="0%" top="0%" right="100%" bottom="100%"/>
  <media-track:Track id="shots" timeline={program.timeline} canvas={vertical}>
${shots.map((s, i) => `    <media-track:Item id="shot-${i + 1}-item" media={shot-${i + 1}-media.media} frame={full} start="${secs(s.start)}" end="${secs(s.end)}" appearance={look.media.cover}/>`).join('\n')}${endClip ? `
    <media-track:Item id="end-clip-item" media={end-clip-media.media} frame={full} start="${secs(duration)}" end="${secs(total)}" appearance={look.media.cover}/>` : ''}
  </media-track:Track>
  ${sound('sound', spoken ? UNDER_VOICE_GAIN : CLIP_GAIN)}${spoken ? `\n  ${sound('sound-clean', CLIP_GAIN)}` : ''}`);
  const layered = layerParts(layers, { assets, look });
  if (layered) parts.push(layered.svml);
  if (spoken) parts.push(voiceTrack(voice.lines, end));
  // No words and no end card (the team asked for none): no words track, which Hypit would refuse empty.
  const words = Boolean(text.beats.length || text.end);
  const block = words ? textBlock(text, assets, look) : null;
  if (block) parts.push(block.svml);
  if (spoken) parts.push(captionTrack(voice.lines, end, { look, assets, declared: block?.declared || [] }));
  parts.push(FOOT('sound.audio', { clean: true, voice: spoken, cleanAudio: spoken ? 'sound-clean.audio' : 'sound.audio', words, layers: layered }));
  return { svml: parts.join('\n'), recipes: recipes({ width: CANVAS.width, captions: spoken, extra: layered?.recipes, looks: looksOf(text, look, layers) }), run: CLEAN_RUN };
}

// An uploaded video or photo with the words over it. `media` is { kind: 'video' | 'photo', src, width, height, duration }.
// A photo gets a slow push-in; a video keeps its own sound. `layers` are the team's material on top (layerParts).
// `branding` and `look` pick the text look, as for a generated video.
export function suppliedSource(media, overlay, { assets, layers = [], branding = null, look = lookFor(branding), ctx }) {
  const duration = Number(overlay.duration);
  const text = textLayers(overlay.beats, overlay.cta, duration);
  const words = Boolean(text.beats.length || text.end);
  const photo = media.kind === 'photo';
  const source = photo
    ? `  <asset:Image id="upload" src="${esc(media.src)}"/>
  <space:Extent id="upload-extent" width="${Math.round(media.width)}" height="${Math.round(media.height)}"/>`
    : `  <asset:Video id="upload" src="${esc(media.src)}"/>
  <pipeline:Normalize id="upload-media" source={upload} video="primary-moving" audio="${media.audio ? 'default' : 'none'}" span-authority="video" clock={clock}/>`;
  const item = photo
    ? `    <media-track:Item id="upload-item" image={upload} extent={upload-extent} frame={full} start="0s" end="${secs(duration)}" appearance={look.media.cover}>
      <media-track:Sampling at="start" zoom="1"/>
      <media-track:Sampling at="end" zoom="1.08"/>
    </media-track:Item>`
    : `    <media-track:Item id="upload-item" media={upload-media.media} frame={full} start="0s" end="${secs(duration)}" appearance={look.media.cover}${media.audio ? ' source-audio="content"' : ''}/>`;
  const layered = layerParts(layers, { assets, look });
  const svml = [HEAD + (layered?.sound ? '  <import as="audio" from="@hypit/audio-track@1"/>\n' : ''), `  <!-- ${esc(overlay.title || `${(ctx || brandCtx()).core.name} adaptation`)}: an uploaded ${photo ? 'photo' : 'video'}, ${duration} s. Written by the engine. -->`,
    `  <time:Clock id="clock" frame-rate="30"/>
  <time:Timeline id="program" clock={clock} end="${secs(duration)}"/>`, source,
    `  <space:Canvas id="vertical" width="${CANVAS.width}" height="${CANVAS.height}"/>
  <space:Frame id="full" within={vertical} left="0%" top="0%" right="100%" bottom="100%"/>
  <media-track:Track id="shots" timeline={program.timeline} canvas={vertical}>
${item}
  </media-track:Track>`, ...(layered ? [layered.svml] : []), ...(words ? [textBlock(text, assets, look).svml] : []),
  FOOT(!photo && media.audio ? 'shots.audio' : null, { words, layers: layered })].join('\n');
  return { svml, recipes: recipes({ width: CANVAS.width, extra: layered?.recipes, looks: looksOf(text, look, layers) }) };
}

// A Run may declare several Targets (Hypit docs, production/runs.md). A generated video asks for both renders.
const runOf = targets => `<?svml using="@hypit/run-markup@1"?>

<svrun version="1">
  <author source="../authors/main.svml"/>
${targets.map(t => `  <target output="${t}"/>`).join('\n')}
</svrun>
`;
export const RUN = runOf(['final.video']);
export const CLEAN_OUTPUT = 'clean.video';
export const CLEAN_RUN = runOf(['final.video', CLEAN_OUTPUT]);

// ---------------------------------------------------------------- the paid requests, and reusing what was paid
// A generated video pays for two kinds of request: a first frame (frame-<n>.image, Nano Banana Pro) and a clip
// (shot-<n>.video, Seedance). `requests` reads them out of a generated Source (this one or one written earlier, still on
// disk): each with a key, the hash of its prompt and its request exactly as sent, and the paid outputs it is made from
// (a frame's attached frames, a clip's first frame). Two requests with the same key and made from the same pictures are
// the same request: a build that pays for it once can hand it to the next one (stepRun), so a retry pays only for what
// it did not get (lib/production.js, the build in two steps).
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 20);
const PAID_REF = /\{((?:frame-\d+\.image))\}/g;
// The element that starts at `from` (`<tag ...`), self-closing or with children, as written by generatedSource.
function elementAt(svml, from, tag) {
  const open = svml.indexOf('>', from);
  if (open < 0) return '';
  if (svml[open - 1] === '/') return svml.slice(from, open + 1);
  const close = svml.indexOf(`</${tag}>`, open);
  return close < 0 ? '' : svml.slice(from, close + tag.length + 3);
}
export function requests(svml) {
  const out = [];
  const text = String(svml || '');
  const read = (kind, tag, name) => {
    const re = new RegExp(`<text:Value id="${kind}-(\\d+)-prompt">([\\s\\S]*?)</text:Value>\\s*<${tag} id="${kind}-\\1"`, 'g');
    for (const m of text.matchAll(re)) {
      const el = elementAt(text, m.index + m[0].lastIndexOf(`<${tag}`), tag);
      if (!el) continue;
      const seconds = kind === 'shot' ? Number(/\bduration="([\d.]+)"/.exec(el)?.[1]) || 0 : 0;
      out.push({ name: name(m[1]), n: Number(m[1]), kind: kind === 'frame' ? 'image' : 'video', key: hash(`${m[2]}\n${el}`),
        deps: [...new Set([...el.matchAll(PAID_REF)].map(x => x[1]))], ...(kind === 'shot' ? { seconds } : {}) });
    }
  };
  read('frame', 'nano:ProImage', n => `frame-${n}.image`);
  read('shot', 'seedance:FrameVideo', n => `shot-${n}.video`);
  return out;
}
// The paid outputs a Run selected from earlier builds (its `satisfy` lines), so a build's own result is told apart from
// what it was handed.
export const keptIn = run => [...String(run || '').matchAll(/<satisfy output="([^"]+)"/g)].map(m => m[1]);
// A Run that makes `targets` and takes `keep` ([{ output, build }]) from the earlier builds that made them, so Hypit sends
// no new request for those (Hypit docs, production/runs.md: build-record and satisfy).
export const stepRun = (targets, keep = []) => `<?svml using="@hypit/run-markup@1"?>

<svrun version="1">
  <author source="../authors/main.svml"/>
${targets.map(t => `  <target output="${t}"/>`).join('\n')}
${keep.map((k, i) => `  <build-record id="kept-${i + 1}" build="${esc(k.build)}" output="${esc(k.output)}"/>
  <satisfy output="${esc(k.output)}" candidate="kept-${i + 1}"/>`).join('\n')}
</svrun>
`.replace(/\n\n<\/svrun>/, '\n</svrun>');
export const FINAL_TARGETS = ['final.video', CLEAN_OUTPUT];
