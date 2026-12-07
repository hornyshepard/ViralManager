// The page input check of the Design MCP (lib/design-input.js): what passes is normalised, what does not names its path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePageInput } from '../lib/design-input.js';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const valid = () => ({
  url: 'https://brand.com/pricing',
  captured_at: '2026-12-07T10:00:00Z',
  tokens: {
    colours: [{ value: '#ABC', role: 'accent', uses: 3 }, { value: '#FF0000' }],
    fonts: [{ family: 'Inter', weights: [400, 700], role: 'body', uses: 9 }],
    spacing: [4, 8, 16],
    radii: [8],
  },
  sections: [
    { id: 'hero', kind: 'hero', heading: 'Hi', text: 'Body', ctas: [{ label: 'Go', href: '/go' }], images: [{ src: 'a.png', alt: 'A' }], box: { x: 0, y: 0, width: 1440, height: 600 } },
    { id: 'faq', kind: 'faq' },
  ],
  screenshots: [{ section: 'hero', image: PNG }],
  answers: { goal: { pick: ['sales'], text: 'more sign-ups' } },
});
const errorsOf = (raw) => {
  const r = parsePageInput(raw);
  assert.equal(r.ok, false);
  return r.errors;
};
const has = (errors, path) => assert.ok(errors.some((e) => e.startsWith(path + ':')), `${path} in ${JSON.stringify(errors)}`);

test('a full valid input round-trips, normalised', () => {
  const r = parsePageInput(valid());
  assert.equal(r.ok, true);
  assert.equal(r.input.tokens.colours[0].value, '#aabbcc');
  assert.equal(r.input.tokens.colours[1].value, '#ff0000');
  assert.deepEqual(r.input.viewport, { width: 1440, height: 900 });
  assert.equal(r.input.url, 'https://brand.com/pricing');
  assert.deepEqual(r.input.sections[0].ctas, [{ label: 'Go', href: '/go' }]);
  assert.deepEqual(r.input.answers, { goal: { pick: ['sales'], text: 'more sign-ups' } });
  assert.equal(r.input.screenshots[0].section, 'hero');
});

test('rejections name their path', () => {
  let raw = valid(); raw.url = 'ftp://brand.com'; has(errorsOf(raw), 'url');
  raw = valid(); raw.tokens.colours[1].value = 'red'; has(errorsOf(raw), 'tokens.colours[1].value');
  raw = valid(); raw.tokens.colours = Array.from({ length: 41 }, () => ({ value: '#000' })); has(errorsOf(raw), 'tokens.colours');
  raw = valid(); raw.sections[1].id = 'hero'; has(errorsOf(raw), 'sections[1].id');
  raw = valid(); raw.sections[0].kind = 'banner'; has(errorsOf(raw), 'sections[0].kind');
  raw = valid(); raw.sections[0].text = 'x'.repeat(4001); has(errorsOf(raw), 'sections[0].text');
  raw = valid(); raw.screenshots[0].image = 'data:image/gif;base64,AAAA'; has(errorsOf(raw), 'screenshots[0].image');
  raw = valid(); raw.screenshots[0].image = 'data:image/png;base64,' + 'A'.repeat(2 * 1024 * 1024 * 4 / 3 + 8); has(errorsOf(raw), 'screenshots[0].image');
  raw = valid(); raw.screenshots[0].section = 'nope'; has(errorsOf(raw), 'screenshots[0].section');
  raw = valid(); raw.sections = []; has(errorsOf(raw), 'sections');
  raw = valid(); raw.sections[0].ctas[0].href = 'javascript:alert(1)'; has(errorsOf(raw), 'sections[0].ctas[0].href');
});

test('all errors are collected, and a non-object is refused', () => {
  const raw = valid(); raw.url = 'nope'; raw.sections[0].kind = 'x';
  assert.equal(errorsOf(raw).length, 2);
  assert.equal(parsePageInput('x').ok, false);
  assert.equal(parsePageInput(null).ok, false);
});

test('unknown fields are dropped and raw is not mutated', () => {
  const raw = valid();
  raw.extra = 1; raw.tokens.extra = 1; raw.sections[0].extra = 1; raw.sections[0].ctas[0].extra = 1;
  const copy = structuredClone(raw);
  const r = parsePageInput(raw);
  assert.equal(r.ok, true);
  assert.deepEqual(raw, copy);
  assert.equal('extra' in r.input, false);
  assert.equal('extra' in r.input.tokens, false);
  assert.equal('extra' in r.input.sections[0], false);
  assert.equal('extra' in r.input.sections[0].ctas[0], false);
  r.input.sections[0].heading = 'changed';
  assert.equal(raw.sections[0].heading, 'Hi');
});
