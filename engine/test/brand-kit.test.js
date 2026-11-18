import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateGroup, requiredMissing, deepFreeze, SCHEMA, GROUPS } from '../lib/brand-kit.js';

const market = { country: 'US', country_name: 'the United States', place: '', currency: 'USD', locale: 'en-US', language: 'en' };

test('GROUPS lists the 13 stored groups', () => {
  assert.equal(GROUPS.length, 13);
  assert.deepEqual(Object.keys(SCHEMA), GROUPS);
});

test('validateGroup rejects unknown key', () => {
  assert.throws(() => validateGroup('market', { ...market, colour: 'x' }), /kit:market: colour unknown/);
});

test('validateGroup enforces length', () => {
  assert.throws(() => validateGroup('words', { category: 'x'.repeat(121) }), /words.*category too long/);
});

test('validateGroup rejects bad currency and locale', () => {
  assert.throws(() => validateGroup('market', { ...market, currency: 'EURO' }));
  assert.throws(() => validateGroup('market', { ...market, locale: 'xx_YY!' }));
});

test('validateGroup trims and returns a copy', () => {
  const input = { ...market, place: '  Amsterdam  ' };
  const out = validateGroup('market', input);
  assert.equal(out.place, 'Amsterdam');
  assert.equal(input.place, '  Amsterdam  ');
  assert.notEqual(out, input);
});

test('validateGroup checks nested shapes and a missing required field', () => {
  assert.throws(() => validateGroup('offer', { vouchers: { amounts: [1, 2, 3, 4, 5, 6], terms: '' } }), /amounts too long/);
  assert.throws(() => validateGroup('market', { ...market, country: undefined }), /country is required/);
  assert.deepEqual(validateGroup('characters', [{ name: 'Sig', role: 'host' }]), [{ name: 'Sig', role: 'host' }]);
});

test('requiredMissing on AI-news brand is empty', () => {
  const ctx = {
    core: { name: 'Signal Daily' }, words: { category: 'AI news account' },
    market: { country: 'US', currency: 'USD', language: 'en' }, brain: { voice: 'Calm, exact, no hype.' },
    offer: { verified_features: [{ text: 'Three AI stories a day, sources linked', checked: '2026-11-18' }], vouchers: { amounts: [], terms: '' } },
    capabilities: { vouchers: false, downloads: false, app_store: false },
  };
  assert.deepEqual(requiredMissing(ctx), []);
});

test('requiredMissing lists every gap', () => {
  assert.deepEqual(
    requiredMissing({ core: { name: '' }, words: {}, market: {}, brain: { voice: '___' }, offer: { verified_features: [] } }),
    ['core.name', 'words.category', 'market.country', 'market.currency', 'market.language', 'brain.voice', 'offer.verified_features'],
  );
});

test('deepFreeze freezes nested arrays', () => {
  const f = deepFreeze({ offer: { vouchers: { amounts: [5, 10] } } });
  assert.ok(Object.isFrozen(f.offer.vouchers.amounts));
});
