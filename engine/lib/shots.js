// The shot list of a script (creative/4-create/create-shot-list.md): what stays the same in every shot (the lock),
// then one prompt per shot. Claude writes the lock and each shot's direction; the code composes the prompt a video
// model gets, so every shot repeats the locked looks word for word and the fixed rules are never left out.
// After the visual director of gossip-pipeline and The Ad Director of the PYNK library (ideas only, creative/SOURCES.md).

export const MAX_CAST = 3;
export const MAX_FOOD = 3;
export const SHOT_MIN = 1.5;   // seconds
export const SHOT_MAX = 10;    // the longest clip a video model makes in one request
export const BILLED_MIN = 4;   // the shortest clip the video models render (Seedance 2.0, Veo 3.1): a shorter shot is cut from it
export const MASCOT = 'BLOB';
const MASCOT_LOOK = 'the FeedMe mascot, on-model from its reference sheet';
// The same for every shot. Words on screen are typeset afterwards, never generated.
// The clip's own sound: the place and the food, never a voice or music (a person picks the song).
export const SOUND_RULE = 'Natural sound of the place and the food only: no speech, no singing, no music.';
export const RULES = `Vertical 9:16. ${SOUND_RULE} No text, captions, logos or phone screens in the picture. Any person is an original adult, not a celebrity.`;

const str = (v, n) => (v === null || v === undefined ? '' : String(v)).trim().slice(0, n);
const list = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
const named = (v, n, look) => {
  const seen = new Set();
  return list(v, 12).map(x => ({ name: str(x?.name, 40), look: str(x?.look, look) }))
    .filter(x => x.name && !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).slice(0, n);
};

// A name counts as used in a shot when the shot's direction or action says it as a word.
const mentions = (text, name) => new RegExp(`(^|[^\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text);

// The lock: at most three people and three dishes, one scene. The mascot comes on top of the three, also when Claude
// left it out of the cast but a shot names it. Its look comes from its reference sheet, so only its name is kept.
export function cleanLock(v, shots = []) {
  if (!v || typeof v !== 'object') return null;
  const people = named((Array.isArray(v.cast) ? v.cast : []).filter(c => String(c?.name).trim().toUpperCase() !== MASCOT), MAX_CAST, 300);
  const said = (Array.isArray(shots) ? shots : []).some(s => mentions(`${s?.prompt || ''} ${s?.action || ''}`, MASCOT)
    || (Array.isArray(s?.uses) && s.uses.some(u => String(u).trim().toUpperCase() === MASCOT)));
  const mascot = said || (Array.isArray(v.cast) && v.cast.some(c => String(c?.name).trim().toUpperCase() === MASCOT));
  return {
    cast: mascot ? [...people, { name: MASCOT, look: MASCOT_LOOK, mascot: true }] : people, food: named(v.food, MAX_FOOD, 200),
    scene: { place: str(v.scene?.place, 200), light: str(v.scene?.light, 160), palette: str(v.scene?.palette, 160) },
  };
}

// One shot: its time, what the camera sees, the camera, the emotion, which locked names appear, and the direction
// for the video model. Names outside the lock are dropped; locked names the shot says are added, in the lock's order,
// so a look is never missing from a shot that shows it. `t` clamps a time to the video.
export function cleanShot(s, t, lock) {
  const locked = [...(lock?.cast || []), ...(lock?.food || [])];
  const listed = new Set(list(s.uses, 6).map(x => String(x).trim().toLowerCase()));
  const shot = { start: t(s.start), end: t(s.end), action: str(s.action, 400),
    camera: str(s.camera, 160), emotion: str(s.emotion, 40), prompt: str(s.prompt, 900) };
  shot.uses = locked.filter(x => listed.has(x.name.toLowerCase()) || mentions(`${shot.prompt} ${shot.action}`, x.name)).map(x => x.name);
  return shot;
}

// The seconds a video model bills for a shot: whole seconds, never under its shortest clip.
export const billed = shot => Math.max(BILLED_MIN, Math.ceil(shot.end - shot.start - 1e-9));

// The voice lines spoken during a shot: those whose middle falls inside it.
export const voiceFor = (script, shot) => (script.voice || [])
  .filter(v => (v.start + v.end) / 2 >= shot.start && (v.start + v.end) / 2 < shot.end).map(v => v.text);

// The prompt a video model gets for one shot: the shot's direction, every locked element it uses, the scene, the rules.
// The duration goes to the model as a parameter, not in the words.
export function compose(script, shot) {
  const lock = script.locked;
  if (!lock || !shot.prompt) return '';
  const look = x => (x.mascot ? `${x.name} is ${x.look}.` : `${x.name}: ${x.look}.`);
  const used = [...lock.cast, ...lock.food].filter(x => shot.uses.includes(x.name));
  const scene = [lock.scene.place, lock.scene.light, lock.scene.palette && `palette ${lock.scene.palette}`].filter(Boolean).join('; ');
  const dir = /[.!?]$/.test(shot.prompt) ? shot.prompt : `${shot.prompt}.`;
  return [dir, ...used.map(look), scene && `Scene: ${scene}.`, RULES].filter(Boolean).join(' ');
}

// Timing and completeness of the shot list. Scripts written before the lock existed are not checked.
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
