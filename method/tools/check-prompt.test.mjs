// Run: node --test method/tools/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, shots, declaredHandles, usedHandles } from './check-prompt.mjs';
import { lint, indexText } from './lint-notes.mjs';

// An invented clip: two friends at a bakery counter. Not taken from any source.
const GOOD = `A 9-second live-action sketch, 9:16. Two friends at a bakery counter; a tap on a phone moves them to a market.

REFERENCES
Image 1: Ola, take face and clothes, ignore the grey backdrop.
Image 2: the bakery, geometry only.

LOOK
Phone footage, one warm window light, no fill.

CHARACTERS
Ola: dry and quick; never laughs.

SHOTS
0.0-2.5s: Locked 24mm wide from the open side. Ola at the counter, Image 1. BACKGROUND: the bread shelves and the window. She lifts a roll and sniffs it.
2.5-6.0s: Low 16mm push-in. Ola looks at Image 2's till. BACKGROUND: the till and a chalkboard. She says "Two of these." at 3.0-4.0s.
6.0-9.0s: Match cut, same lens and move. BACKGROUND: market stalls. She bites the roll.

SOUND
Quiet shop ambience, market ambience after the cut. No music.
Lines, each spoken exactly once and nothing else: 3.0 Ola "Two of these."

KEEP CONSISTENT
- Ola's face and coat exactly as Image 1.
- One roll in her hand.
`;

test('a clean prompt has no errors', () => {
  const r = check(GOOD);
  assert.deepEqual(r.errors, []);
  assert.equal(r.shots, 3);
});

test('shots are read from the start of a line and cover the clip', () => {
  const s = shots(GOOD);
  assert.deepEqual(s.map(x => [x.start, x.end]), [[0, 2.5], [2.5, 6], [6, 9]]);
});

test('a gap between shots is an error', () => {
  const r = check(GOOD.replace('2.5-6.0s', '3.0-6.0s'));
  assert.ok(r.errors.some(e => e.includes('must touch')));
});

test('the total must match the declared duration', () => {
  const r = check(GOOD.replace('6.0-9.0s', '6.0-8.0s'));
  assert.ok(r.errors.some(e => e.includes('declared as 9s')));
});

test('a clip over 12 seconds is a warning', () => {
  const r = check(GOOD, { duration: 9 });
  assert.ok(!r.warnings.some(w => w.includes('12 s')));
  const long = GOOD.replace('6.0-9.0s', '6.0-14.0s').replace('9-second', '14-second');
  assert.ok(check(long).warnings.some(w => w.includes('12 s limit')));
});

test('speech faster than 2.5 words per second is a warning', () => {
  const fast = GOOD.replace('"Two of these."', '"Two of these, please, and one more for my friend over there."');
  assert.ok(check(fast).warnings.some(w => w.includes('words/s')));
});

test('a line spoken in two shots is an error', () => {
  const twice = GOOD.replace('She bites the roll.', 'She bites the roll. "Two of these."');
  assert.ok(check(twice).errors.some(e => e.includes('more than one shot')));
});

test('handles are declared and used', () => {
  assert.deepEqual([...declaredHandles(GOOD)].sort(), ['image 1', 'image 2']);
  assert.deepEqual([...usedHandles(GOOD)].sort(), ['image 1', 'image 2']);
  const bad = GOOD.replace('Image 2: the bakery, geometry only.\n', '');
  assert.ok(check(bad).errors.some(e => e.includes('image 2 is used but not declared')));
  const unused = GOOD.replace("Ola looks at Image 2's till.", 'Ola looks at the till.');
  assert.ok(check(unused).warnings.some(w => w.includes('declared but never used')));
});

test('"no music", filler words, then and label lines are flagged', () => {
  const r = check(GOOD.replace(' No music.', '').replace('Phone footage', 'Stunning phone footage').replace('She bites the roll.', 'She bites the roll.\nMood: warm. She sniffs it then bites.'));
  assert.ok(r.warnings.some(w => w.includes('"no music"')));
  assert.ok(r.warnings.some(w => w.includes('filler word "stunning"')));
  assert.ok(r.warnings.some(w => w.includes('Label: value')));
  assert.ok(r.warnings.some(w => w.includes('"then"')));
});

test('the character block is not a label line', () => {
  assert.ok(!check(GOOD).warnings.some(w => w.includes('Label: value')));
});

test('a long call is a warning', () => {
  assert.ok(check(GOOD, { maxChars: 500 }).warnings.some(w => w.includes('characters')));
});

test('text without times is an error', () => {
  assert.ok(check('Just a paragraph about a clip.').errors.length > 0);
});

test('the slip-box is consistent and the index can be built', () => {
  const { problems, notes } = lint();
  assert.deepEqual(problems, []);
  assert.ok(notes.length > 100);
  assert.match(indexText(notes), /# Index of notes/);
});
