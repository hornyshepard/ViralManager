import { test } from 'node:test';
import assert from 'node:assert/strict';
import { money, currencySymbol, currencyName, moneyPattern, todayIn, longDateIn, languageName } from '../lib/market.js';

const nl = { currency: 'EUR', locale: 'en-NL' };

test('money brand 1 renders exactly as before', () => {
  assert.equal(money(5, nl), '€5');
  assert.equal(money(7.5, nl), '€7.5');
  assert.equal(money(1500, nl), '€1,500');
});

test('money grouping: false keeps copy that never had a thousands separator', () => {
  assert.equal(money(1500, nl, { grouping: false }), '€1500');
  assert.equal(money(1500, nl), '€1,500');
});

test('money Test Brand', () => {
  // de-DE puts a U+00A0 between number and symbol; normalise it to a space before comparing.
  assert.equal(money(7, { currency: 'USD', locale: 'de-DE' }).replace(/ /g, ' '), '7 $');
});

test('currencySymbol', () => {
  assert.equal(currencySymbol(nl), '€');
});

test('currencyName', () => {
  assert.equal(currencyName(nl), 'euros');
  assert.equal(currencyName({ currency: 'USD', locale: 'en-US' }), 'US dollars');
});

test('moneyPattern', () => {
  const eur = () => moneyPattern(nl);
  for (const s of ['€5', '5 €', 'EUR 10']) assert.ok(eur().test(s), s);
  assert.ok(!eur().test('5 apples'));
  const usd = () => moneyPattern({ currency: 'USD', locale: 'en-US' });
  for (const s of ['$10', '10 $', 'USD 10']) assert.ok(usd().test(s), s);
});

test('todayIn crosses midnight by zone', () => {
  const d = new Date('2026-11-18T23:30:00Z');
  assert.equal(todayIn('Europe/Amsterdam', d), '2026-11-19');
  assert.equal(todayIn('America/New_York', d), '2026-11-18');
});

// Matches remix.js today() byte for byte (en-GB with weekday has a comma on Node 24 and 26), so brand 1 is unchanged.
test('longDateIn', () => {
  assert.equal(longDateIn('Europe/Amsterdam', new Date('2026-11-18T12:00:00Z')), 'Wednesday, 18 November 2026');
});

test('languageName', () => {
  assert.equal(languageName('en'), 'English');
  assert.equal(languageName('de-DE'), 'German');
});

test('an empty time zone means UTC, not an error', () => {
  const d = new Date('2026-11-18T23:30:00Z');
  assert.equal(todayIn('', d), todayIn('UTC', d));
  assert.equal(longDateIn('', d), longDateIn('UTC', d));
});
