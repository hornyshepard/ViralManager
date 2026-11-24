import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amount } from '../lib/market.js';

test('amount: EUR in en-NL is the same as before', () => {
  assert.equal(amount(1234.5, 'EUR', { locale: 'en-NL', currency: 'EUR' }), '€1,234.50');
  assert.equal(amount(-1234.5, 'EUR', { locale: 'en-NL', currency: 'EUR' }), '−€1,234.50');
});

test('amount: USD in en', () => {
  assert.equal(amount(1234.5, 'USD', { locale: 'en' }), '$1,234.50');
});

test('amount: a currency written after the amount (de-DE) keeps the U+2212 minus', () => {
  assert.equal(amount(-1234.5, 'EUR', { locale: 'de-DE' }), '−1.234,50 €');
});

test('amount: no value is a dash', () => {
  assert.equal(amount(null, 'EUR', { locale: 'en' }), '–');
  assert.equal(amount(undefined, 'EUR', { locale: 'en' }), '–');
});

test('amount: a row with no currency is a plain number', () => {
  assert.equal(amount(5, null, { locale: 'en-NL', currency: 'EUR' }), '5.00');
  // the brand's own currency sets the separators, so brand 1 (en-NL, EUR) keeps 1,234.50
  assert.equal(amount(1234.5, null, { locale: 'en-NL', currency: 'EUR' }), '1,234.50');
  assert.equal(amount(-1234.5, null, { locale: 'de-DE', currency: 'EUR' }), '−1.234,50');
});

test('amount: a code Intl rejects is the number plus the code', () => {
  assert.equal(amount(5, 'XYZ1', { locale: 'en' }), '5.00 XYZ1');
});
