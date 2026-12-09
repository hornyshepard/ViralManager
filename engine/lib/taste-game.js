// The taste game (VETTO.md §14, plan research/visual-onboarding/PLAN.md, the team's yes of 9 Dec 2026): about two minutes
// in which the person picks between drawn cards, so Vetto learns their taste. 12 pairs ("Which feels more like you?"),
// then one grid of 9 ("Pick the 3 you would post"). This file is the game's rules only: the deck, the scoring, the
// profile and the look-stage version it proposes. It reads and writes nothing, calls no model and pays for nothing:
// the same seed gives the same deck, the same picks give the same profile.
//
// A card is drawn in the browser from three things we own: a palette, one of our free fonts (OFL, in public/fonts, its
// licence next to it) and a layout, with the brand's own name and sentence on it. Each card carries its value on six
// axes; a pair differs on exactly two of them, so a pick teaches those two. Pairs 11 and 12 show pairs 3 and 7 again
// with the sides swapped: when they disagree with the first time, those axes say "not sure yet" instead of guessing.
// "Neither" needs one reason (a no always carries a reason, VETTO.md §12).
//
// The profile becomes a proposed look-stage version with source "picked" (lib/stages.js); the owner approves or vetoes
// it. A brand that already has its logo and colours keeps them: its proposal carries no colours and no fonts, only how
// its content should feel (decision 4 of the plan).

// ---------------------------------------------------------------- the axes
export const AXES = {
  warmth: { label: 'Colour warmth', values: ['warm', 'cool'] },
  value: { label: 'Light or dark', values: ['light', 'dark'] },
  chroma: { label: 'Colour strength', values: ['muted', 'bright'] },
  type: { label: 'Type', values: ['serif', 'sans', 'condensed', 'script', 'mono'] },
  energy: { label: 'Energy', values: ['calm', 'loud'] },
  space: { label: 'Space', values: ['airy', 'dense'] },
};
export const AXIS_KEYS = Object.keys(AXES);

// The palettes, one per warmth × value × chroma (8), so any colour axis can change alone. bg, ink and accent as #RRGGBB.
export const PALETTES = [
  { id: 'sand', name: 'Sand and terracotta', warmth: 'warm', value: 'light', chroma: 'muted', bg: '#F3E9DC', ink: '#3B2A20', accent: '#B5643C' },
  { id: 'sun', name: 'Sun and tomato', warmth: 'warm', value: 'light', chroma: 'bright', bg: '#FFE9A8', ink: '#2A1A0F', accent: '#F0441C' },
  { id: 'cocoa', name: 'Cocoa and brass', warmth: 'warm', value: 'dark', chroma: 'muted', bg: '#2E211B', ink: '#EADBC8', accent: '#B8925A' },
  { id: 'ember', name: 'Ember', warmth: 'warm', value: 'dark', chroma: 'bright', bg: '#2A0E0A', ink: '#FFE3D3', accent: '#FF5A1F' },
  { id: 'fog', name: 'Fog and slate', warmth: 'cool', value: 'light', chroma: 'muted', bg: '#E6EAEC', ink: '#1F2A33', accent: '#5B7486' },
  { id: 'pool', name: 'Pool and cobalt', warmth: 'cool', value: 'light', chroma: 'bright', bg: '#D9F2FF', ink: '#0A1A3A', accent: '#1F4BFF' },
  { id: 'ink', name: 'Ink and pine', warmth: 'cool', value: 'dark', chroma: 'muted', bg: '#141B22', ink: '#D5DEE3', accent: '#5E8C7B' },
  { id: 'neon', name: 'Night and neon', warmth: 'cool', value: 'dark', chroma: 'bright', bg: '#0B0F2A', ink: '#F2F5FF', accent: '#3DF5C8' },
];

// The fonts: only faces served from public/fonts with their licence file there (fonts.css names them), and only upright
// faces of the text-look library (lib/text-looks.js FACES), so an approved look puts them in the kit without asking for a
// file (lib/stage-handoff.js). name is the family, css the page's name for that face. Two per type, one calm and one
// loud, so type and energy can change apart.
export const FONTS = [
  { id: 'source-serif', name: 'Source Serif 4', css: 'Source Serif 4', file: 'SourceSerif4-Regular.ttf', licence: 'SourceSerif4-OFL.txt', type: 'serif', energy: 'calm' },
  { id: 'gelasio', name: 'Gelasio', css: 'Gelasio', file: 'Gelasio-Bold.ttf', licence: 'Gelasio-OFL.txt', type: 'serif', energy: 'loud' },
  { id: 'didact', name: 'Didact Gothic', css: 'Didact Gothic', file: 'DidactGothic-Regular.ttf', licence: 'DidactGothic-OFL.txt', type: 'sans', energy: 'calm' },
  { id: 'instrument', name: 'Instrument Sans', css: 'Instrument Sans', file: 'InstrumentSans-Bold.ttf', licence: 'InstrumentSans-OFL.txt', type: 'sans', energy: 'loud' },
  { id: 'nunito-cond', name: 'Nunito Sans', css: 'Nunito Sans Condensed', file: 'NunitoSans-CondensedMedium.ttf', licence: 'NunitoSans-OFL.txt', type: 'condensed', energy: 'calm' },
  { id: 'anton', name: 'Anton', css: 'Anton', file: 'Anton-Regular.ttf', licence: 'Anton-OFL.txt', type: 'condensed', energy: 'loud' },
  { id: 'dancing', name: 'Dancing Script', css: 'Dancing Script', file: 'DancingScript-Variable.ttf', licence: 'DancingScript-OFL.txt', type: 'script', energy: 'calm' },
  { id: 'meow', name: 'Meow Script', css: 'Meow Script', file: 'MeowScript-Regular.ttf', licence: 'MeowScript-OFL.txt', type: 'script', energy: 'loud' },
  { id: 'courier', name: 'Courier Prime', css: 'Courier Prime', file: 'CourierPrime-Bold.ttf', licence: 'CourierPrime-OFL.txt', type: 'mono', energy: 'calm' },
  { id: 'space-mono', name: 'Space Mono', css: 'Space Mono', file: 'SpaceMono-Regular.ttf', licence: 'SpaceMono-OFL.txt', type: 'mono', energy: 'loud' },
];

// The layouts: airy (a lot of room, small words) or dense (big words, little room), each with two arrangements so two
// cards on the same space do not look identical.
export const LAYOUTS = [
  { id: 'airy-centre', space: 'airy', align: 'centre' },
  { id: 'airy-corner', space: 'airy', align: 'corner' },
  { id: 'dense-stack', space: 'dense', align: 'stack' },
  { id: 'dense-bleed', space: 'dense', align: 'bleed' },
];

export const NEITHER_REASONS = ['Too loud', 'Too cheap', 'Too cold', 'Not us'];
export const PAIRS = 12, FRESH = 10, GRID = 9, GRID_PICK = 3;
// Pairs 11 and 12 repeat these fresh pairs (0-based), sides swapped.
export const REPEATS = [2, 6];
// Which two axes each fresh pair changes: each axis 3 or 4 times in the 10, the colour axes never twice together.
const SCHEDULE = [
  ['type', 'energy'], ['warmth', 'space'], ['value', 'type'], ['chroma', 'energy'], ['warmth', 'type'],
  ['space', 'value'], ['energy', 'warmth'], ['chroma', 'space'], ['type', 'value'], ['chroma', 'energy'],
];

// ---------------------------------------------------------------- a seeded deck
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function rng(seed) {
  let a = hash(seed);
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pickOne = (r, xs) => xs[Math.floor(r() * xs.length)];
const other = (r, axis, v) => pickOne(r, AXES[axis].values.filter(x => x !== v));

// The six values → a card: the palette, font and layout that carry them.
// like: a card whose layout to keep when the space is the same (the two cards of a pair differ only on their two axes).
function cardOf(id, ax, r, like = null) {
  const palette = PALETTES.find(p => p.warmth === ax.warmth && p.value === ax.value && p.chroma === ax.chroma);
  const font = FONTS.find(f => f.type === ax.type && f.energy === ax.energy);
  const layout = like && like.axes.space === ax.space ? LAYOUTS.find(l => l.id === like.layout) : pickOne(r, LAYOUTS.filter(l => l.space === ax.space));
  return { id, source: 'drawn', axes: { ...ax }, palette: palette.id, font: font.id, layout: layout.id, title: `${palette.name}, ${font.name}, ${ax.space}` };
}
const randomAxes = r => Object.fromEntries(AXIS_KEYS.map(k => [k, pickOne(r, AXES[k].values)]));

// { seed, pairs: [{ n, left, right, axes: [two], repeat_of? }], grid: [9 cards] }. Card ids are unique in the deck.
export function deck(seed = 'taste') {
  const r = rng(seed), pairs = [];
  SCHEDULE.forEach((axes, i) => {
    const a = randomAxes(r), b = { ...a };
    for (const k of axes) b[k] = other(r, k, a[k]);
    const left = cardOf(`p${i + 1}a`, a, r);
    pairs.push({ n: i + 1, axes: [...axes], left, right: cardOf(`p${i + 1}b`, b, r, left) });
  });
  REPEATS.forEach((i, j) => {
    const p = pairs[i];
    pairs.push({ n: FRESH + j + 1, axes: [...p.axes], repeat_of: p.n,
      left: { ...p.right, id: `p${FRESH + j + 1}a` }, right: { ...p.left, id: `p${FRESH + j + 1}b` } });
  });
  // the grid: 9 different cards, every value of every binary axis at least twice, every type at least once
  // each axis is dealt on its own (a shuffled column of values), so the cards mix freely and no two axes move together
  const shuffle = xs => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const column = k => shuffle(Array.from({ length: GRID }, (_, i) => AXES[k].values[i % AXES[k].values.length]));
  const cols = Object.fromEntries(AXIS_KEYS.map(k => [k, column(k)]));
  const grid = [];
  for (let i = 0; i < GRID; i++) grid.push(cardOf(`g${i + 1}`, Object.fromEntries(AXIS_KEYS.map(k => [k, cols[k][i]])), r));
  return { seed: String(seed), pairs, grid };
}

// ---------------------------------------------------------------- picks
// A pick: { n, pick: 'left'|'right'|'neither', reason? } for a pair; { grid: [3 card ids] } for the grid.
// Checks one pick against the deck and returns it cleaned; throws with a plain sentence when it cannot be taken.
export function checkPick(d, p = {}) {
  if (Array.isArray(p.grid)) {
    const ids = [...new Set(p.grid.map(String))];
    if (ids.length !== GRID_PICK) throw new Error(`Pick ${GRID_PICK} cards.`);
    if (ids.some(id => !d.grid.some(c => c.id === id))) throw new Error('That card is not in this game.');
    return { grid: ids };
  }
  const pair = d.pairs.find(x => x.n === Number(p.n));
  if (!pair) throw new Error('That pair is not in this game.');
  if (!['left', 'right', 'neither'].includes(p.pick)) throw new Error('Pick left, right or neither.');
  if (p.pick === 'neither') {
    const reason = String(p.reason || '').trim();
    if (!reason) throw new Error(`Say why neither: ${NEITHER_REASONS.join(', ')}, or in your words.`);
    return { n: pair.n, pick: 'neither', reason: reason.slice(0, 120) };
  }
  return { n: pair.n, pick: p.pick };
}

// The next thing to show after these picks: { pair } | { grid } | { done: true }. Picks may come in any order; the
// first pair with no pick is next, then the grid.
export function next(d, picks = []) {
  const done = new Set(picks.filter(p => p.n).map(p => Number(p.n)));
  const pair = d.pairs.find(p => !done.has(p.n));
  if (pair) return { pair, left: d.pairs.length - done.size };
  if (!picks.some(p => Array.isArray(p.grid))) return { grid: d.grid };
  return { done: true };
}

// ---------------------------------------------------------------- the profile
const SURE = 3; // wins on one value, ahead of the others, before a lean is "sure"
const AXIS_WORDS = {
  warmth: { warm: 'warm colours', cool: 'cool colours' }, value: { light: 'on light', dark: 'on dark' }, chroma: { muted: 'muted', bright: 'bright' },
  type: { serif: 'serif type', sans: 'sans type', condensed: 'condensed type', script: 'script type', mono: 'typewriter type' },
  energy: { calm: 'calm', loud: 'loud' }, space: { airy: 'airy', dense: 'dense' },
};

// The last pick wins for a pair picked twice (the person went back and changed it).
const lastPicks = picks => {
  const byN = new Map(); let grid = null;
  for (const p of picks) { if (Array.isArray(p.grid)) grid = p; else if (p.n) byN.set(Number(p.n), p); }
  return { pairs: [...byN.values()], grid };
};

// { axes: { <axis>: { lean, state: 'sure'|'leaning'|'not sure yet'|'no picks', wins: {value: n}, shown: {value: n} } },
//   neither: [{ n, reason }], grid: [ids], picks, consistent: true|false|null, line }
export function profile(d, picks = []) {
  const { pairs, grid } = lastPicks(picks);
  const wins = Object.fromEntries(AXIS_KEYS.map(k => [k, Object.fromEntries(AXES[k].values.map(v => [v, 0]))]));
  const shown = JSON.parse(JSON.stringify(wins));
  const neither = [];
  for (const p of pairs) {
    const pair = d.pairs.find(x => x.n === Number(p.n));
    if (!pair) continue;
    for (const k of pair.axes) { shown[k][pair.left.axes[k]]++; shown[k][pair.right.axes[k]]++; }
    if (p.pick === 'neither') { neither.push({ n: pair.n, reason: p.reason }); continue; }
    const won = p.pick === 'left' ? pair.left : pair.right;
    for (const k of pair.axes) wins[k][won.axes[k]]++;
  }
  if (grid) for (const c of d.grid) {
    const chosen = grid.grid.includes(c.id);
    for (const k of AXIS_KEYS) { shown[k][c.axes[k]]++; if (chosen) wins[k][c.axes[k]]++; }
  }
  // the repeats: a pair and its flipped copy should pick the same card
  const unsure = new Set(); let checked = 0, agreed = 0;
  for (const rep of d.pairs.filter(p => p.repeat_of)) {
    const a = pairs.find(p => Number(p.n) === rep.repeat_of), b = pairs.find(p => Number(p.n) === rep.n);
    if (!a || !b || a.pick === 'neither' || b.pick === 'neither') continue;
    checked++;
    // the copy has its sides swapped: the same card is the other side
    if (a.pick !== b.pick) agreed++; else rep.axes.forEach(k => unsure.add(k));
  }
  const axes = {};
  for (const k of AXIS_KEYS) {
    const ranked = Object.entries(wins[k]).sort((x, y) => y[1] - x[1] || AXES[k].values.indexOf(x[0]) - AXES[k].values.indexOf(y[0]));
    const [top, second] = ranked, any = Object.values(shown[k]).some(n => n > 0);
    let state = !any ? 'no picks' : top[1] === 0 || top[1] === second?.[1] ? 'not sure yet' : top[1] - (second?.[1] || 0) >= 2 && top[1] >= SURE ? 'sure' : 'leaning';
    if (unsure.has(k) && state !== 'no picks') state = 'not sure yet';
    axes[k] = { lean: state === 'sure' || state === 'leaning' ? top[0] : null, state, wins: wins[k], shown: shown[k] };
  }
  const said = AXIS_KEYS.filter(k => axes[k].lean).map(k => `${axes[k].state === 'leaning' ? 'a little ' : ''}${AXIS_WORDS[k][axes[k].lean]}`);
  return {
    axes, neither, grid: grid ? grid.grid : [], picks: pairs.length + (grid ? 1 : 0),
    consistent: checked ? agreed === checked : null,
    line: said.length ? `${said.join(', ')}.`.replace(/^./, c => c.toUpperCase()) : 'Not sure yet: play more pairs.',
  };
}

// ---------------------------------------------------------------- the look-stage version it proposes
const paletteOf = id => PALETTES.find(p => p.id === id);
const fontOf = id => FONTS.find(f => f.id === id);
export const describe = c => ({ id: c.id, source: c.source, title: c.title, axes: c.axes,
  colours: (({ bg, ink, accent }) => ({ bg, ink, accent }))(paletteOf(c.palette)), font: fontOf(c.font).name, layout: c.layout });

// The body of a look-stage version (lib/stages.js shape), source "picked". has_logo: the brand has its own logo and
// colours (onboarding "have": logo, or a kit with colours); then no colours and no fonts are proposed. voice: the voice
// of the latest look version, kept as it is (the game does not learn a voice; without one the stage says it lacks it).
export function lookBody(d, prof, { has_logo = false, voice = null } = {}) {
  const chosen = d.grid.filter(c => prof.grid.includes(c.id));
  const leans = AXIS_KEYS.filter(k => prof.axes[k].lean);
  const sure = leans.filter(k => prof.axes[k].state === 'sure');
  const body = {
    source: 'picked',
    from: [],
    picked: { shown: [...d.pairs.flatMap(p => [p.left.id, p.right.id]), ...d.grid.map(c => c.id)], chosen: prof.line, game: { seed: d.seed, picks: prof.picks, consistent: prof.consistent } },
    references: chosen.map(describe),
    dos: sure.map(k => `Lean ${AXIS_WORDS[k][prof.axes[k].lean]} (${prof.axes[k].wins[prof.axes[k].lean]} picks)`),
    donts: [
      ...sure.map(k => AXES[k].values.filter(v => v !== prof.axes[k].lean).map(v => `Avoid ${AXIS_WORDS[k][v]}`)).flat(),
      ...[...new Set(prof.neither.map(x => x.reason))].map(r => `Said "neither" because: ${r}`),
    ],
    colours: [],
    fonts: [],
    ...(voice && typeof voice === 'object' ? { voice } : {}),
  };
  if (has_logo) {
    body.dos.unshift('Keep the brand\'s own logo and colours as they are; the picks shape only how the content feels.');
    return body;
  }
  // colours and fonts only from cards the person picked in the grid; the most picked first
  const count = (xs) => [...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([x]) => x);
  const pal = count(chosen.map(c => c.palette))[0];
  if (pal) {
    const p = paletteOf(pal);
    body.colours = [{ hex: p.bg, role: 'background' }, { hex: p.ink, role: 'text' }, { hex: p.accent, role: 'accent' }];
  }
  const fonts = count(chosen.map(c => c.font)).map(fontOf);
  if (fonts[0]) body.fonts.push({ name: fonts[0].name, use: 'display' });
  const reading = fonts.find(f => f !== fonts[0] && ['sans', 'serif'].includes(f.type));
  if (reading) body.fonts.push({ name: reading.name, use: 'reading' });
  return body;
}

// The summary a stage version carries (lib/stages.js save: summary).
export const summaryOf = prof => `Taste game: ${prof.line}${prof.consistent === false ? ' Some picks disagreed with themselves, so those stay open.' : ''}`;

// ---------------------------------------------------------------- a card in the shared reference shape
// lib/references.js (shared with the visual brief) and public/fx/picker.js take one card shape. A drawn card maps its six
// axes onto the shared ones and carries `draw`, what the picker needs to draw it: no image, no licence beyond our fonts'.
// brand: { id, name, line } (the name and the sentence on the card).
export function asReference(c, brand = {}) {
  const pal = paletteOf(c.palette), font = fontOf(c.font);
  return {
    id: c.id, source: 'drawn', title: c.title, thumb: null, url: null, credit: 'Drawn by Vetto', licence: `Vetto's own; font ${font.name} (SIL OFL)`,
    axes: { colour: `${c.axes.warmth} ${c.axes.value} ${c.axes.chroma}`, type: c.axes.type, layout: c.axes.space, picture: 'type', energy: c.axes.energy, era: null },
    brand_id: brand.id ?? null, why: '',
    draw: { bg: pal.bg, ink: pal.ink, accent: pal.accent, font: font.css, layout: c.layout, text: String(brand.name || 'Your brand').slice(0, 40), line: String(brand.line || '').slice(0, 80) },
  };
}
