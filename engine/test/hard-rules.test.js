import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkImage, checkText, flagLine, rubricScore, IMAGE_HARD } from '../lib/hard-rules.js';

const NOV = { capabilities: { vouchers: false }, offer: { vouchers: { amounts: [] } }, market: { currency: 'USD', locale: 'en-US' },
  words: { competitor_names: ['big ai news'], competitor_codes: [] }, hard_rules: { ai_people: 'when_asked', safety: ['No weapons'] } };
const V5 = { ...NOV, capabilities: { vouchers: true }, offer: { vouchers: { amounts: [5] } } };
const CLEAN = { contains_text: false, contains_logo: false, contains_people: false, breaks_safety: [], matches_description: true, notes: '' };

test('a clean image passes', () => {
  const r = checkImage(CLEAN, { ctx: NOV });
  assert.equal(r.passed, true); assert.equal(r.repaint, false); assert.equal(r.results.length, 4);
});
test('text in the picture fails and repaints', () => {
  const r = checkImage({ ...CLEAN, contains_text: true }, { ctx: NOV });
  assert.equal(r.passed, false); assert.equal(r.repaint, true);
  assert.equal(r.results.find(x => x.rule === 'no_text_in_image').passed, false);
});
test('a wrong subject repaints but stays passed', () => {
  const r = checkImage({ ...CLEAN, matches_description: false }, { ctx: NOV });
  assert.equal(r.passed, true); assert.equal(r.matches, false); assert.equal(r.repaint, true);
});
test('people fail unless allowed or asked', () => {
  const f = { ...CLEAN, contains_people: true };
  assert.equal(checkImage(f, { ctx: { ...NOV, hard_rules: { ...NOV.hard_rules, ai_people: 'allowed' } } }).passed, true);
  assert.equal(checkImage(f, { ctx: NOV, peopleAsked: true }).passed, true);
  assert.equal(checkImage(f, { ctx: NOV }).passed, false);
});
test('a broken safety line fails with its text in detail', () => {
  const r = checkImage({ ...CLEAN, breaks_safety: [0] }, { ctx: NOV });
  const s = r.results.find(x => x.rule === 'safety');
  assert.equal(s.passed, false); assert.ok(s.detail.includes('No weapons'));
});
test('no answer fails closed', () => {
  const r = checkImage(null, { ctx: NOV });
  assert.equal(r.passed, false);
  for (const rule of IMAGE_HARD) assert.equal(r.results.find(x => x.rule === rule).detail, 'no answer');
});
test('news money passes', () => assert.deepEqual(checkText([{ text: 'OpenAI raised $40B' }], NOV), []));
test('an offer amount fails without vouchers', () => {
  const r = checkText([{ text: 'Get $5 off today' }], NOV);
  assert.equal(r.length, 1); assert.equal(r[0].rule, 'money_offer'); assert.equal(r[0].slide, 0);
});
test('a listed voucher passes, another fails', () => {
  assert.deepEqual(checkText([{ text: '$5 off' }], V5), []);
  assert.equal(checkText([{ text: '$7 off' }], V5).length, 1);
});
test('a competitor name fails', () => {
  const r = checkText([{ text: 'fine' }, { text: 'Better than Big AI News' }], NOV);
  assert.equal(r.length, 1); assert.equal(r[0].rule, 'rival_mark'); assert.equal(r[0].slide, 1);
});
test('flagLine joins per slide', () => {
  assert.equal(flagLine([{ slide: 1, rule: 'no_text_in_image' }, { slide: 3, rule: 'rival_mark' }]),
    'Check before posting: slide 2 (text in the picture), slide 4 (names a competitor)');
  assert.equal(flagLine([{ slide: 0, rule: 'safety' }, { slide: 0, rule: 'rival_mark' }]),
    'Check before posting: slide 1 (a safety line, names a competitor)');
  assert.equal(flagLine([]), null);
});
test('rubricScore weights', () => {
  assert.equal(rubricScore({ stopping_power: 10, fits_hook: 0, brand_fit: 0, text_space: 0, image_quality: 0 }), 3);
  assert.equal(rubricScore({ stopping_power: 10, fits_hook: 0, brand_fit: 0, text_space: 0 }), null);
  assert.equal(rubricScore({ stopping_power: 11, fits_hook: 0, brand_fit: 0, text_space: 0, image_quality: 0 }), null);
});
test('a safety index the kit cannot map fails closed', () => {
  for (const bad of [[3], [1.5], ['0'], [-1], [0, 9]]) {
    const s = checkImage({ ...CLEAN, breaks_safety: bad }, { ctx: NOV }).results.find(x => x.rule === 'safety');
    assert.equal(s.passed, false); assert.equal(s.detail, 'no answer');
  }
});
test('rubricScore all tens', () => assert.equal(rubricScore({ stopping_power: 10, fits_hook: 10, brand_fit: 10, text_space: 10, image_quality: 10 }), 10));
