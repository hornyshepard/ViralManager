// The taste game's rules (lib/taste-game.js, research/visual-onboarding/PLAN.md): the deck, the picks, the profile and the
// look-stage version it proposes. Nothing here is saved or paid; the look-stage shape is checked with lib/stages.js.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const game = await import('../lib/taste-game.js');
const stages = await import('../lib/stages.js');
const { FACES } = await import('../lib/text-looks.js');
const FONT_DIR = path.join(import.meta.dirname, '..', 'public', 'fonts');

// Always pick the card with this value on this axis when the pair changes it; otherwise the left.
const pickBy = (d, want) => d.pairs.map(p => {
  for (const [k, v] of Object.entries(want)) if (p.axes.includes(k)) return { n: p.n, pick: p.left.axes[k] === v ? 'left' : 'right' };
  return { n: p.n, pick: 'left' };
});

test('the deck: 12 pairs and a grid of 9, each pair changes two axes, every axis 3+ times, the same seed the same deck', () => {
  const d = game.deck('cafe-bica');
  assert.equal(d.pairs.length, game.PAIRS);
  assert.equal(d.grid.length, game.GRID);
  const count = Object.fromEntries(game.AXIS_KEYS.map(k => [k, 0]));
  for (const p of d.pairs) {
    const diff = game.AXIS_KEYS.filter(k => p.left.axes[k] !== p.right.axes[k]);
    assert.deepEqual(diff.sort(), [...p.axes].sort(), `pair ${p.n} changes exactly its two axes`);
    if (!p.repeat_of) p.axes.forEach(k => count[k]++);
    // the same space keeps the same layout, so only the two axes look different
    if (!p.axes.includes('space')) assert.equal(p.left.layout, p.right.layout, `pair ${p.n} keeps its layout`);
  }
  for (const k of game.AXIS_KEYS) assert.ok(count[k] >= 3, `${k} is in at least 3 fresh pairs`);
  // the repeats are earlier pairs with the sides swapped
  for (const p of d.pairs.filter(x => x.repeat_of)) {
    const first = d.pairs.find(x => x.n === p.repeat_of);
    assert.deepEqual(p.left.axes, first.right.axes);
    assert.deepEqual(p.right.axes, first.left.axes);
  }
  const ids = [...d.pairs.flatMap(p => [p.left.id, p.right.id]), ...d.grid.map(c => c.id)];
  assert.equal(new Set(ids).size, ids.length, 'card ids are unique');
  // every type shows in the grid, every binary value at least twice
  for (const t of game.AXES.type.values) assert.ok(d.grid.some(c => c.axes.type === t), `the grid shows ${t}`);
  for (const k of game.AXIS_KEYS.filter(x => game.AXES[x].values.length === 2)) for (const v of game.AXES[k].values) assert.ok(d.grid.filter(c => c.axes[k] === v).length >= 2);
  // the grid mixes: its axes are dealt apart, so it is not two looks repeated
  for (const seed of ['cafe-bica', 'programo', 'x']) assert.ok(new Set(game.deck(seed).grid.map(c => c.palette)).size >= 4, `${seed}: 4+ palettes in the grid`);
  assert.deepEqual(game.deck('cafe-bica'), d);
  assert.notDeepEqual(game.deck('programo'), d);
});

test('every font a card can show is one of ours, with its licence file next to it', () => {
  for (const f of game.FONTS) {
    assert.ok(fs.existsSync(path.join(FONT_DIR, f.file)), `${f.file} is served`);
    assert.ok(fs.existsSync(path.join(FONT_DIR, f.licence)), `${f.licence} is there`);
  }
  // each is an upright face of the text-look library, so an approved look sets it in the kit (lib/stage-handoff.js)
  for (const f of game.FONTS) assert.ok(Object.values(FACES).some(x => x.family.toLowerCase() === f.name.toLowerCase() && !/italic/i.test(x.style) && x.name === f.file), `${f.name} (${f.file}) is a library face`);
  for (const c of [...game.deck('x').grid, ...game.deck('x').pairs.flatMap(p => [p.left, p.right])]) {
    assert.ok(game.FONTS.some(f => f.id === c.font));
    assert.ok(game.PALETTES.some(p => p.id === c.palette));
  }
});

test('picks: "neither" needs a reason, the grid takes exactly 3 of its cards, next walks the pairs then the grid', () => {
  const d = game.deck('s');
  assert.throws(() => game.checkPick(d, { n: 1, pick: 'neither' }), /Say why neither/);
  assert.deepEqual(game.checkPick(d, { n: 1, pick: 'neither', reason: 'Too loud' }), { n: 1, pick: 'neither', reason: 'Too loud' });
  assert.throws(() => game.checkPick(d, { n: 99, pick: 'left' }), /not in this game/);
  assert.throws(() => game.checkPick(d, { n: 1, pick: 'up' }), /left, right or neither/);
  assert.throws(() => game.checkPick(d, { grid: ['g1', 'g2'] }), /Pick 3/);
  assert.throws(() => game.checkPick(d, { grid: ['g1', 'g2', 'p1a'] }), /not in this game/);
  assert.deepEqual(game.checkPick(d, { grid: ['g1', 'g2', 'g3'] }), { grid: ['g1', 'g2', 'g3'] });
  // stopping half-way and coming back resumes at the same pair
  const half = pickBy(d, {}).slice(0, 5);
  assert.equal(game.next(d, half).pair.n, 6);
  assert.equal(game.next(d, half).left, 7);
  assert.ok(game.next(d, pickBy(d, {})).grid);
  assert.equal(game.next(d, [...pickBy(d, {}), { grid: ['g1', 'g2', 'g3'] }]).done, true);
});

test('the profile: the same picks give the same profile, consistent picks make a sure lean', () => {
  const d = game.deck('cafe-bica');
  const picks = [...pickBy(d, { energy: 'calm', type: 'serif', warmth: 'warm', space: 'airy', value: 'light', chroma: 'muted' }),
    { grid: d.grid.filter(c => c.axes.warmth === 'warm').slice(0, 3).map(c => c.id) }];
  const p = game.profile(d, picks);
  assert.deepEqual(game.profile(d, picks), p);
  assert.equal(p.axes.energy.lean, 'calm');
  assert.equal(p.axes.energy.state, 'sure');
  assert.equal(p.axes.warmth.lean, 'warm');
  assert.equal(p.consistent, true);
  assert.equal(p.picks, 13);
  assert.match(p.line, /calm/);
});

test('a flipped pair that disagrees with itself leaves its axes "not sure yet"', () => {
  const d = game.deck('cafe-bica');
  const picks = pickBy(d, { energy: 'calm', type: 'serif', warmth: 'warm', space: 'airy', value: 'light', chroma: 'muted' });
  const rep = d.pairs.find(p => p.repeat_of);
  const first = picks.find(x => x.n === rep.repeat_of);
  // the same side both times is the other card the second time
  const i = picks.findIndex(x => x.n === rep.n);
  picks[i] = { n: rep.n, pick: first.pick };
  const p = game.profile(d, picks);
  assert.equal(p.consistent, false);
  for (const k of rep.axes) { assert.equal(p.axes[k].state, 'not sure yet'); assert.equal(p.axes[k].lean, null); }
  // a pair picked again: the last pick counts
  const again = game.profile(d, [...picks, { n: rep.n, pick: first.pick === 'left' ? 'right' : 'left' }]);
  assert.equal(again.consistent, true);
});

test('"neither" teaches no lean and carries its reason to the donts', () => {
  const d = game.deck('n');
  const p = game.profile(d, d.pairs.map(x => ({ n: x.n, pick: 'neither', reason: 'Too cheap' })));
  for (const k of game.AXIS_KEYS) assert.equal(p.axes[k].lean, null);
  assert.equal(p.neither.length, game.PAIRS);
  const body = game.lookBody(d, p);
  assert.ok(body.donts.includes('Said "neither" because: Too cheap'));
});

test('the look-stage version: source picked, colours and fonts only from the grid picks, the stage check passes but for the voice', () => {
  const d = game.deck('cafe-bica');
  const chosen = d.grid.slice(0, 3);
  const p = game.profile(d, [...pickBy(d, { energy: 'loud' }), { grid: chosen.map(c => c.id) }]);
  const body = game.lookBody(d, p);
  assert.equal(body.source, 'picked');
  assert.equal(body.references.length, 3);
  const pals = chosen.map(c => game.PALETTES.find(x => x.id === c.palette));
  assert.ok(pals.some(x => x.bg === body.colours[0].hex), 'the colours are one of the picked cards\' palettes');
  const names = chosen.map(c => game.FONTS.find(f => f.id === c.font).name);
  for (const f of body.fonts) assert.ok(names.includes(f.name), `${f.name} was on a picked card`);
  // the game does not learn a voice: the stage says it lacks only that, and nothing once a voice is kept
  assert.deepEqual(stages.missing('look', body), ['voice.tone: how the brand talks, read from what it writes']);
  assert.deepEqual(stages.missing('look', game.lookBody(d, p, { voice: { tone: 'Warm, short, local' } })), []);
});

test('a brand with its own logo and colours: no colours and no fonts proposed, only how the content feels', () => {
  const d = game.deck('cafe-bica');
  const p = game.profile(d, [...pickBy(d, { energy: 'calm' }), { grid: ['g1', 'g2', 'g3'] }]);
  const body = game.lookBody(d, p, { has_logo: true, voice: { tone: 'Plain' } });
  assert.deepEqual(body.colours, []);
  assert.deepEqual(body.fonts, []);
  assert.equal(body.logo, undefined);
  assert.match(body.dos[0], /own logo and colours/);
  assert.deepEqual(stages.missing('look', body), []);
});

test('approved, a game\'s look puts its colours and fonts in the kit and asks for no font file', async () => {
  const handoff = await import('../lib/stage-handoff.js');
  const { brandCtx } = await import('../lib/brand-kit-store.js');
  for (const seed of ['a', 'b', 'c', 'd']) {
    const d = game.deck(seed);
    // the grid's first three, then every font of the deck once, so each one goes through the hand-off
    const p = game.profile(d, [...pickBy(d, {}), { grid: ['g1', 'g2', 'g3'] }]);
    const body = game.lookBody(d, p, { voice: { tone: 'Plain' } });
    const r = handoff.apply('look', body, { version: 900 });
    assert.equal(r.error, undefined, r.error);
    assert.equal(r.fonts_needed, undefined, `${seed}: no font asked for (${JSON.stringify(r.fonts_needed)})`);
    assert.equal(brandCtx().look.fonts.display.family, body.fonts[0].name);
    assert.equal(brandCtx().look.colours[0].hex, body.colours[0].hex.toUpperCase());
  }
  for (const f of game.FONTS) {
    const r = handoff.apply('look', { source: 'picked', colours: [], fonts: [{ name: f.name, use: 'display' }], voice: { tone: 'Plain' } }, { version: 901 });
    assert.equal(r.fonts_needed, undefined, `${f.name}: no font asked for`);
  }
});
