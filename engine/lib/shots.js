// The shot list of a script (creative/4-create/create-shot-list.md): what stays the same in every shot (the lock),
// then one prompt per shot. Claude writes the lock and each shot's direction; the code composes the prompt a video
// model gets, so the fixed rules are never left out and every shot is written in the same slot order.
// After the visual director of gossip-pipeline and The Ad Director of the PYNK library (ideas only), and the Seedance
// prompt craft of creative/4-create/create-shot-realism.md (creative/SOURCES.md, creative/LICENSES-THIRD-PARTY.md).
import { brandCtx } from './brand-kit-store.js';
import { logoAllowed, mascotAllowed, promptRules } from './rules.js';

export const MAX_CAST = 3;
export const MAX_FOOD = 3;
export const MAX_PROPS = 4;
export const SHOT_MIN = 1.5;   // seconds
export const SHOT_MAX = 10;    // the longest clip a video model makes in one request
export const BILLED_MIN = 4;   // the shortest clip the video models render (Seedance 2.0, Veo 3.1): a shorter shot is cut from it
// The brand's mascot from its kit (identity.mascot), or null when the brand has none: then nothing is a mascot.
export const mascotOf = (ctx = brandCtx()) => (ctx.identity.mascot.name && mascotAllowed(ctx) ? ctx.identity.mascot : null);   // the brand's mascot switch (lib/rules.js) can turn it off
// The same for every shot. Words on screen are typeset afterwards, never generated.
// The clip's own sound: the place and the food, never a voice or music (a person picks the song).
export const SOUND_RULE = 'Natural sound of the place and the food only: no speech, no singing, no music.';
export const RULES = `Vertical 9:16. ${SOUND_RULE} No text, captions, logos or phone screens in the picture. Any person is an original adult, not a celebrity.`;

// How the phone films: in a hand, or propped on a surface. One camera move per shot, from this list, with one speed word.
export const CAPTURES = ['handheld', 'propped'];
export const CAMERA_MOVES = ['handheld', 'static', 'push-in', 'pull-back', 'pan', 'follow', 'tilt'];
export const SPEEDS = ['slow', 'gentle', 'subtle', 'fast'];
export const PROMPT_WORDS = 200;   // past this a video model starts to drop instructions (the sources range from 80 to 260; the fixed rules take about 110)
export const SHORT_SHOT = 6;       // seconds: a shorter shot holds at most 2 actions

const str = (v, n) => (v === null || v === undefined ? '' : String(v)).trim().slice(0, n);
const list = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
const named = (v, n, look) => {
  const seen = new Set();
  return list(v, 12).map(x => ({ name: str(x?.name, 40), look: str(x?.look, look) }))
    .filter(x => x.name && !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).slice(0, n);
};
const strings = (v, n, len) => {
  const seen = new Set();
  return (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[;,]/) : []).map(x => str(x, len))
    .filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, n);
};

// A name counts as used in a shot when the shot's direction, opening or action says it as a word.
const mentions = (text, name) => new RegExp(`(^|[^\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text);
const said = s => `${s?.prompt || ''} ${s?.opening || ''} ${s?.action || ''}`;

export const captureOf = v => (/prop|mount|tripod|stand|lean|rest|fixed/i.test(String(v ?? '')) ? 'propped' : 'handheld');
// The one named light. Scripts written before it had its own field kept it in the scene.
export const lightOf = lock => lock?.light || lock?.scene?.light || '';

// The lock: how the phone films, the one light, at most three people and three dishes, one scene with its everyday
// objects. The brand's mascot (its kit) comes on top of the three, also when Claude left it out of the cast but a shot
// names it. Its look comes from its reference sheet, so only its name is kept. A brand without a mascot has none.
// `characters` are our characters that may act (lib/characters.js ready): one named in the cast, or in a shot like the mascot,
// is a locked person under its own name, first in the cast, with `character` (its id) and its look from its sheet; its
// approved pictures go with every first frame that shows it (lib/hypit-source.js). The PS2 look keeps its `style` for
// the clip's prompt. Without characters the lock is what it was.
export function cleanLock(v, shots = [], { characters = [], ctx } = {}) {
  if (!v || typeof v !== 'object') return null;
  const castIn = Array.isArray(v.cast) ? v.cast : [];
  const charOf = c => characters.find(k => (c?.character && String(c.character) === k.id) || String(c?.name ?? '').trim().toLowerCase() === k.name.toLowerCase());
  const inAnyShot = name => (Array.isArray(shots) ? shots : []).some(s => mentions(said(s), name)
    || (Array.isArray(s?.uses) && s.uses.some(u => String(u).trim().toLowerCase() === name.toLowerCase())));
  const chars = characters.length ? [...new Set([...castIn.map(charOf).filter(Boolean), ...characters.filter(k => inAnyShot(k.name))])].slice(0, MAX_CAST) : [];
  const actors = chars.map(k => ({ name: k.name, look: str(k.who, 900), character: k.id, ...(k.style ? { style: str(k.style, 600) } : {}) }));
  const m = mascotOf(ctx);
  const isMascot = name => !!m && String(name).trim().toUpperCase() === m.name.toUpperCase();
  const people = named(castIn.filter(c => !isMascot(c?.name) && !(chars.length && charOf(c))), MAX_CAST - chars.length, 300);
  const inShots = !!m && (Array.isArray(shots) ? shots : []).some(s => mentions(said(s), m.name)
    || (Array.isArray(s?.uses) && s.uses.some(isMascot)));
  const mascot = inShots || (Array.isArray(v.cast) && v.cast.some(c => isMascot(c?.name)));
  return {
    capture: captureOf(v.capture), light: str(v.light || v.scene?.light, 160),
    cast: mascot ? [...actors, ...people, { name: m.name, look: m.shot_look, mascot: true }] : [...actors, ...people], food: named(v.food, MAX_FOOD, 200),
    scene: { place: str(v.scene?.place, 200), palette: str(v.scene?.palette, 160), props: strings(v.scene?.props ?? v.props, MAX_PROPS, 60) },
  };
}

// One shot: its time, what the camera sees, its first instant (for the first frame), the camera, the emotion, which
// locked names appear, the direction for the video model and how it ends. Names outside the lock are dropped; locked
// names the shot says are added, in the lock's order, so a look is never missing from a shot that shows it.
// `t` clamps a time to the video.
export function cleanShot(s, t, lock) {
  const locked = [...(lock?.cast || []), ...(lock?.food || [])];
  const listed = new Set(list(s.uses, 6).map(x => String(x).trim().toLowerCase()));
  const shot = { start: t(s.start), end: t(s.end), action: str(s.action, 400), opening: str(s.opening, 400),
    camera: str(s.camera, 160), emotion: str(s.emotion, 200), prompt: str(s.prompt, 900), end_state: str(s.end_state, 300) };
  shot.uses = locked.filter(x => listed.has(x.name.toLowerCase()) || mentions(said(shot), x.name)).map(x => x.name);
  return shot;
}

// The seconds a video model bills for a shot: whole seconds, never under its shortest clip.
export const billed = shot => Math.max(BILLED_MIN, Math.ceil(shot.end - shot.start - 1e-9));

// The voice lines spoken during a shot: those whose middle falls inside it.
export const voiceFor = (script, shot) => (script.voice || [])
  .filter(v => (v.start + v.end) / 2 >= shot.start && (v.start + v.end) / 2 < shot.end).map(v => v.text);

// Who and what a shot shows, from the lock.
export const people = (lock, shot) => (lock?.cast || []).filter(x => !x.mascot && shot.uses.includes(x.name));
export const foods = (lock, shot) => (lock?.food || []).filter(x => shot.uses.includes(x.name));
// The video's opening shot: it starts at 0 (issues() blocks a shot list that does not).
export const isFirst = shot => Number(shot.start) <= 0.05;

// The camera moves a camera field names, in the vocabulary's spelling.
const MOVE_WORDS = [['handheld', /\bhand-?held\b/], ['static', /\b(static|locked[- ]off|still camera|fixed camera)\b/],
  ['push-in', /\b(push(es|ing)?|dolly(ing)?|zoom(s|ing)?)[- ]in\b/], ['pull-back', /\b(pull(s|ing)?|dolly(ing)?|zoom(s|ing)?)[- ](back|out)\b/],
  ['pan', /\bpan(s|ning)?\b/], ['follow', /\b(follow(s|ing)?|track(s|ing)?)\b/], ['tilt', /\btilt(s|ing)?\b/]];
export const moves = camera => MOVE_WORDS.filter(([, re]) => re.test(String(camera || '').toLowerCase())).map(([m]) => m);

const sentence = s => { const t = String(s || '').trim().replace(/:\s+/g, ', '); return !t ? '' : /[.!?]$/.test(t) ? t : `${t}.`; };
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
const and = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] || '');

// How the phone moves: a hand sways a little; a propped phone does not move unless the shot asks for a move.
function cameraLine(lock, shot) {
  const cam = String(shot.camera || '').trim().replace(/[.;:]+$/, '').replace(/:\s+/g, ', ');
  const still = !moves(cam).some(m => !['handheld', 'static'].includes(m));
  const how = captureOf(lock.capture) === 'propped'
    ? `phone propped on a surface${still ? ', camera locked, no movement' : ''}`
    : `handheld phone${still ? ' held still' : ''}, slight sway, normal autofocus`;
  return `${upper(cam ? `${cam}, ${how}` : how)}.`;
}

// The emotion as the video model reads it: the feeling, then its cues as their own clause, then how big it is. The field
// is "the feeling, then a cue or two" ("delighted, eyes widen, a wide grin", or "bored: heavy eyelids"); written into one
// "looks" sentence it read "Sam looks delighted, eyes widen, a wide grin." Real people react a little, so the reaction is
// asked small and natural (generated people read "so AI" to the team when they acted, 6 Oct 2026).
export function feeling(names, emotion) {
  const parts = String(emotion || '').trim().replace(/[.;]+$/, '').split(/\s*[:,;]\s*/).map(x => x.trim()).filter(Boolean);
  if (!parts.length) return '';
  const [first, ...cues] = parts;
  const word = /^(a|an|the|his|her|their)\s/i.test(first) ? null : first;
  const said = word ? `${and(names)} ${names.length > 1 ? 'look' : 'looks'} ${word}` : `${and(names)} ${names.length > 1 ? 'show' : 'shows'} ${first}`;
  return `${said}${cues.length ? `; ${cues.join(', ')}` : ''}. The reaction stays small and natural, not acted or posed.`;
}

// The prompt the video model gets for one shot, in a fixed slot order: the subject and its motion, the scene, the
// camera, the light, the emotion, then the constraints. Every clip starts on its own first frame (lib/hypit-source.js),
// so the prompt describes the motion only: the looks are in the first frame, and saying them again makes the model
// redraw them. No "Label: value" lines, which a model can draw as text. The duration goes to the model as a parameter.
// `rules` are the fixed rules of the model that gets the prompt (hypit-source passes its own, the same text today).
// The brand's logo switch and its own rules for clips (lib/rules.js) on top of the fixed rules; with no ctx, the fixed rules as they are.
const ownRules = (rules, ctx) => (ctx ? [logoAllowed(ctx) ? rules.replace('captions, logos or phone', 'captions or phone') : rules, promptRules(ctx, 'video')].filter(Boolean).join(' ') : rules);
export function compose(script, shot, { rules = RULES, ctx } = {}) {
  const lock = script.locked;
  if (!lock || !shot.prompt) return '';
  const cast = people(lock, shot);
  const mascot = (lock.cast || []).find(x => x.mascot && shot.uses.includes(x.name));
  const food = foods(lock, shot).length > 0;
  const feels = cast.length ? cast.map(x => x.name) : mascot ? [mascot.name] : [];
  const light = lightOf(lock).replace(/[.;]+$/, '');
  // One of our characters in the PS2 look keeps it while he moves, as the mascot stays a drawing.
  const styled = cast.filter(x => x.character && x.style);
  return [
    isFirst(shot) && 'The action is already underway at the first frame.',
    sentence(shot.prompt),
    mascot && mascotOf(ctx)?.motion,
    ...styled.map(x => `${x.name} keeps the look of the first frame while moving, ${x.style.replace(/[.;]+$/, '')}.`),
    'Everything else stays still; people, clothes, food, place and light stay exactly as in the first frame. Do not guess, invent, redesign, beautify or alter unclear or unseen details.',
    cameraLine(lock, shot),
    light && `The only light is ${light}.`,
    feels.length && feeling(feels, shot.emotion),
    cast.length && 'Natural blinking, micro-expressions, subtle facial motion; no frozen stare, mannequin-like stillness or beauty filter.',
    `Real-time speed; no slow motion, cinematic feeling, film lighting, studio polish${food ? ', beautified food' : ''}, drift, deformation or flicker.`,
    ownRules(rules, ctx),
  ].filter(Boolean).join(' ');
}

// Timing and completeness of the shot list: these block a paid generation. Scripts written before the lock existed are not checked.
export function issues(script) {
  if (!script.locked) return [];
  const out = [];
  const dur = Number(script.duration) || 0;
  const shots = script.shots || [];
  if (!script.locked.scene.place) out.push('lock: no scene');
  if (!shots.length) return [...out, 'no shots'];
  if (shots[0].start > 0.05) out.push(`shot 1 starts at ${shots[0].start}s (from 0)`);
  if (dur && shots.at(-1).end < dur - 0.05) out.push(`the shots end at ${shots.at(-1).end}s, before the video (${dur}s)`);
  for (const [i, s] of shots.entries()) {
    const len = Math.round((s.end - s.start) * 10) / 10;
    if (len < SHOT_MIN) out.push(`shot ${i + 1}: ${len}s (min ${SHOT_MIN}s)`);
    if (len > SHOT_MAX) out.push(`shot ${i + 1}: ${len}s (max ${SHOT_MAX}s, one clip)`);
    if (i && s.start > shots[i - 1].end + 0.05) out.push(`gap between shot ${i} and shot ${i + 1}`);
    if (i && s.start < shots[i - 1].end - 0.05) out.push(`shot ${i + 1} overlaps shot ${i}`);
    if (!s.prompt) out.push(`shot ${i + 1}: no prompt`);
  }
  return out;
}

// ---------------------------------------------------------------- realism (create-shot-realism)
// What makes a generated clip look fake or smear, checked before any money is spent. Warnings, not blocking:
// a person reads them and decides.
export const FILLER = ['beautiful', 'stunning', 'epic', 'amazing', 'breathtaking', 'flawless', 'gorgeous'];
export const POLISH = ['cinematic', 'filmic', 'film look', 'movie-like', 'hollywood', 'masterpiece', '4k', '8k', 'ultra-detailed',
  'hyper-realistic', 'photorealistic', 'high quality', 'professional lighting'];
// Things a prompt may say "no" to: a track, words on screen, or a defect. Anything else after "no" is a visible
// object, and naming it is how it gets drawn.
const NEGATABLE = new Set(['text', 'texts', 'caption', 'captions', 'subtitle', 'subtitles', 'overlay', 'overlays', 'logo', 'logos',
  'label', 'labels', 'watermark', 'watermarks', 'marking', 'markings', 'words', 'music', 'sound', 'sounds', 'audio', 'voice', 'voices',
  'speech', 'dialogue', 'drift', 'deformation', 'flicker', 'flickering', 'warping', 'warp', 'jitter', 'cut', 'cuts', 'slow',
  'slow-motion', 'filter', 'movement', 'motion', 'longer', 'more', 'fill']);
const BACKREF = /\b(as before|as earlier|like before|from the (last|previous|earlier) shot|the same (man|woman|person|guy|girl|boy|character|friend|couple|people|one))\b/i;
// Someone in a shot without a locked person: their face would reach Seedance in the first frame without the person flag
// (lib/hypit-source.js personFlag), which it refuses as private information (production #25, 6 Oct 2026).
const SOMEONE = /\b(man|men|woman|women|person|people|guy|guys|girl|girls|boy|boys|friends?|couple|someone|somebody|face|faces|kid|kids|child|children|roommates?|flatmates?|colleagues?|waiter|waitress|courier|crowd)\b/i;
const CHAIN = /\b(and then|then|followed by)\b/i;
const LABEL = /(^|[.!?]\s+)([A-Z][\w' -]{0,24}):\s/;
const CLOSE = /\b(close[- ]?up|macro|insert|extreme close)\b/i;
const HANDS = /\b(hands?|fingers?|fingertips|palm|grip(s|ping)?|pinch(es|ing)?)\b/i;
const BAD_FOOD = [
  [/\bcheese[- ]?pulls?\b|\b(stretch\w*|string\w*|gooey|melt\w*)\s+(\w+\s+)?cheese\b|\bcheese\s+(stretch\w*|strings?)\b/i, 'a cheese pull'],
  [/\b(cut|sliced|halved|split|cross[- ]section of)\s+(open\s+)?(\w+\s+)?(fruit|oranges?|lemons?|limes?|apples?|avocados?|kiwis?|melons?|watermelons?|strawberr(y|ies)|peach(es)?|mangos?|grapefruits?|pomegranates?|figs?)\b|\b(fruit|orange|lemon|lime|apple|avocado|kiwi|melon|watermelon|strawberry|peach|mango|grapefruit|pomegranate|fig)\s+(slices|wedges|halves|cut in half|cross[- ]section)\b/i, 'the inside of cut fruit'],
  [/\b(dozens? of|hundreds of|a pile of|a heap of|a mountain of|rows of|a tray of)\b|\b([6-9]|[1-9]\d|six|seven|eight|nine|ten|eleven|twelve|twenty)\s+(?!(seconds?|secs|minutes|frames|years|steps|metres|meters|feet|inches|cm)\b)([\w-]+\s+)?[\w-]+s\b/i, 'many identical small items'],
  [/(?<!\b(no|without|blank|plain|unbranded)\s)\b(branded|logos?|labels?|labell?ed|wordmarks?|brand names?)\b/i, 'branded packaging'],
];

const unquoted = s => String(s || '').replace(/"[^"]*"|“[^”]*”/g, ' ');
const countWords = s => String(s || '').split(/\s+/).filter(Boolean).length;
const found = (vocab, text) => vocab.filter(w => new RegExp(`(^|[^\\p{L}\\p{N}])${w}($|[^\\p{L}\\p{N}])`, 'iu').test(text));

// The actions a direction chains: one, plus each clause joined by ";", "then", "while", "and" before a verb, or a comma
// before a verb ("…, glancing down", "…, grins"). A rough count, made to catch a 4-second shot asked to do five things.
export function actionCount(text) {
  const t = unquoted(text).toLowerCase();
  const joins = t.match(/;|\bthen\b|\bwhile\b|\band\s+\w+(?:s|ing)\b|,\s+\w+(?:s|ing)\b/g) || [];
  return 1 + joins.length;
}

// What a direction says "no" to that is not a track, words on screen or a defect.
export function negations(text) {
  const out = [];
  for (const m of unquoted(text).matchAll(/\b(no|without)\s+((?:[\w'-]+\s+){0,2}[\w'-]+)(?=[\s.,;!?]|$)/gi)) {
    const ws = m[2].toLowerCase().split(/\s+/);
    if (m[1].toLowerCase() === 'no' && ['one', 'longer', 'more', 'matter'].includes(ws[0])) {
      if (ws[0] === 'one') out.push(m[0]);
      continue;
    }
    if (ws[0].endsWith('ing') || ws.some(w => NEGATABLE.has(w))) continue;   // "without moving" is motion, "no talking" a track
    out.push(m[0]);
  }
  for (const m of unquoted(text).matchAll(/\b(don'?t|do not|never)\s+show\w*\b[^.;,]*/gi)) out.push(m[0].trim());
  return out;
}

export function realism(script, ctx = brandCtx()) {
  const lock = script.locked;
  if (!lock) return [];
  const out = [];
  // Our characters' looks come from their approved sheets, not from Claude: they are not checked here.
  const lockText = [...lock.cast.filter(x => !x.mascot && !x.character).map(x => x.look), ...lock.food.map(x => x.look), lock.scene.place, lightOf(lock), ...(lock.scene.props || [])].join(' ');
  for (const w of found(FILLER, lockText)) out.push(`lock: "${w}" says nothing visible; name what is seen`);
  for (const w of found(POLISH, lockText)) out.push(`lock: "${w}" pulls the picture toward an advert`);
  const foodText = lock.food.map(x => `${x.name} ${x.look}`).join(' ');
  for (const [re, what] of BAD_FOOD) if (re.test(foodText)) out.push(`lock: ${what} renders badly; change the food or how it looks`);
  const capture = captureOf(lock.capture);
  for (const [i, s] of (script.shots || []).entries()) {
    const n = `shot ${i + 1}`;
    const len = Math.round((s.end - s.start) * 10) / 10;
    const direction = [s.prompt, s.opening].filter(Boolean).join(' ');
    const text = [direction, s.end_state, s.camera, s.emotion].filter(Boolean).join(' ');
    const mv = moves(s.camera);
    const moving = mv.filter(m => !['handheld', 'static'].includes(m));
    if (!mv.length) out.push(`${n}: the camera "${s.camera || '–'}" names no move (${CAMERA_MOVES.join(', ')})`);
    if (moving.length > 1) out.push(`${n}: the camera makes ${and(moving)}; keep one move`);
    if (capture === 'propped' && moving.length) out.push(`${n}: the phone is propped, so it cannot ${moving[0]}; make the camera static or the capture handheld`);
    const acts = actionCount(s.prompt);
    if (len < SHORT_SHOT && acts > 2) out.push(`${n}: ${acts} actions in ${len}s (at most 2 under ${SHORT_SHOT} s)`);
    const chain = unquoted(direction).match(CHAIN);
    if (chain) out.push(`${n}: "${chain[0].toLowerCase()}" chains actions; one action per shot`);
    const w = countWords(compose(script, s, { ctx }));   // what is sent: with the brand's logo switch and rules
    if (w > PROMPT_WORDS) out.push(`${n}: the clip prompt has ${w} words (keep it under ${PROMPT_WORDS}); shorten the direction`);
    for (const f of found(FILLER, text)) out.push(`${n}: "${f}" says nothing visible; name what is seen`);
    for (const f of found(POLISH, text)) out.push(`${n}: "${f}" pulls the picture toward an advert`);
    const back = text.match(BACKREF);
    if (back) out.push(`${n}: "${back[0]}": repeat the locked name word for word`);
    const someone = !people(lock, s).length && unquoted(direction).match(SOMEONE);
    if (someone) out.push(`${n}: names "${someone[0]}" but no locked person; a face in its first frame would go to Seedance without the person flag and be refused. Add them to the cast and the shot, or leave them out`);
    const label = [s.prompt, s.opening, s.end_state].map(x => String(x || '').match(LABEL)).find(Boolean);
    if (label) out.push(`${n}: "${label[2]}:" reads as a label, which a model can draw as text; write a sentence`);
    for (const neg of negations([direction, s.end_state].filter(Boolean).join('. '))) out.push(`${n}: "${neg}" names something visible; describe what is there instead`);
    if (foods(lock, s).length && CLOSE.test(`${s.camera} ${direction}`) && HANDS.test(direction)) {
      out.push(`${n}: hands handling food in a close-up render badly; frame it wider or keep the hand still`);
    }
    for (const [re, what] of BAD_FOOD) if (re.test(direction)) out.push(`${n}: ${what} renders badly; leave it out of the shot`);
  }
  return out;
}
