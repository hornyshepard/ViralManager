import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateGroup, requiredMissing, deepFreeze, SCHEMA, GROUPS } from '../lib/brand-kit.js';

const market = { country: 'US', country_name: 'the United States', place: '', currency: 'USD', locale: 'en-US', language: 'en' };

test('GROUPS lists the 17 stored groups', () => {
  assert.equal(GROUPS.length, 17);
  assert.ok(GROUPS.includes('hard_rules'));
  assert.ok(GROUPS.includes('look') && GROUPS.includes('book') && GROUPS.includes('files'));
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

const colour = { name: 'x', hex: '#FF2F89', role: 'accent', note: '', look: '' };

test('look rejects a bad hex', () => {
  assert.throws(() => validateGroup('look', { colours: [{ ...colour, hex: '#ff2f8' }] }), /kit:look: colours\[0\]\.hex/);
  assert.throws(() => validateGroup('look', { colours: [{ ...colour, role: 'loud' }] }), /colours\[0\]\.role/);
});

test('look rejects a reserved asset dir and a bad font path', () => {
  assert.throws(() => validateGroup('look', { logo: { dir: 'fonts' } }), /logo\.dir/);
  assert.throws(() => validateGroup('look', { logo: { dir: 'Bad Dir' } }), /logo\.dir/);
  assert.deepEqual(validateGroup('look', { logo: { dir: 'acme', face: 'face.svg', ratio: 1.4 } }).logo.dir, 'acme');
  assert.throws(() => validateGroup('look', { fonts: { display: { family: 'X', file: '../x.ttf' } } }), /fonts\.display\.file/);
  for (const family of ["Bob's Sans", 'x;}body{']) assert.throws(() => validateGroup('look', { fonts: { display: { family, file: 'x.ttf' } } }), /fonts\.display\.family/, family);
  validateGroup('look', { fonts: { display: { family: 'Lilita One', file: 'x.ttf' } } });
  assert.throws(() => validateGroup('look', { logo: { ratio: 11 } }), /logo\.ratio/);
});

test('book chapter text over 800 throws', () => {
  const ch = { title: 't', pages: '1', text: 'x'.repeat(801) };
  assert.throws(() => validateGroup('book', { chapters: [ch] }), /chapters\[0\]\.text too long/);
  assert.doesNotThrow(() => validateGroup('book', { chapters: [{ ...ch, text: 'x'.repeat(800) }] }));
});

test('identity.pronounce entries need word and say', () => {
  assert.throws(() => validateGroup('identity', { pronounce: [{ word: 'a' }] }), /pronounce\[0\]\.say is required/);
  assert.throws(() => validateGroup('identity', { pronounce: [{ say: 'a' }] }), /pronounce\[0\]\.word is required/);
  assert.deepEqual(validateGroup('identity', { pronounce: [{ word: 'a', say: 'b' }] }).pronounce, [{ word: 'a', say: 'b' }]);
  assert.throws(() => validateGroup('identity', { mascot: { sheet: 'a/b.png' } }), /mascot\.sheet/);
});

test('empty look and book are valid', () => {
  assert.deepEqual(validateGroup('look', {}), { colours: [] });
  assert.deepEqual(validateGroup('book', {}), { chapters: [] });
});

test('links.target is https and holds {code} exactly once', () => {
  for (const target of ['http://x/{code}', 'https://x/', 'https://x/{code}/{code}']) {
    assert.throws(() => validateGroup('links', { target }), /kit:links: target /, target);
  }
  assert.equal(validateGroup('links', { target: 'https://x/?c={code}' }).target, 'https://x/?c={code}');
  assert.equal(validateGroup('links', { target: '' }).target, '');
});

test('ads.advertisers ids are digits', () => {
  assert.throws(() => validateGroup('ads', { advertisers: [{ id: 'abc', name: 'A' }] }), /kit:ads: advertisers\[0\]\.id is malformed/);
  assert.deepEqual(validateGroup('ads', { advertisers: [{ id: '123456', name: 'A' }] }).advertisers, [{ id: '123456', name: 'A' }]);
});

test('goal.target checks its metric, value and days; empty means no goal', () => {
  const t = { metric: 'downloads', label: 'L', room: 'R', unit: 'u', value: 10, from: '2026-01-01', until: '2026-01-31' };
  assert.deepEqual(validateGroup('goal', { target: t }).target, t);
  assert.throws(() => validateGroup('goal', { target: { ...t, metric: 'likes' } }), /target\.metric/);
  assert.throws(() => validateGroup('goal', { target: { ...t, value: 0 } }), /target\.value/);
  assert.throws(() => validateGroup('goal', { target: { ...t, from: '1 Jan' } }), /target\.from/);
  assert.deepEqual(validateGroup('goal', {}).target, {});
});

test('a kit without native_share reads as 0.9', () => {
  assert.equal(validateGroup('content', { territories: [] }, { drop: true }).native_share, 0.9);
  assert.equal(validateGroup('content', { native_share: 0.5 }).native_share, 0.5);
});

test('content.watch_terms validates', () => {
  assert.throws(() => validateGroup('content', { watch_terms: ['x'.repeat(61)] }), /kit:content: watch_terms/);
  assert.throws(() => validateGroup('content', { watch_terms: Array.from({ length: 11 }, (_, i) => `term ${i}`) }), /kit:content: watch_terms/);
  assert.deepEqual(validateGroup('content', { watch_terms: ['desk setup'] }).watch_terms, ['desk setup']);
  assert.deepEqual(validateGroup('content', {}).watch_terms, []);
});

test('content.watch_terms refuses a term under 2 characters', () => {
  assert.throws(() => validateGroup('content', { watch_terms: ['x'] }), /kit:content: watch_terms\[0\] too short/);
});

test('hard_rules rejects an unknown ai_people', () => {
  assert.throws(() => validateGroup('hard_rules', { ai_people: 'never' }), /hard_rules.*ai_people/);
});

test('hard_rules safety over 10 lines throws', () => {
  assert.throws(() => validateGroup('hard_rules', { safety: Array.from({ length: 11 }, (_, i) => `No thing ${i}`) }), /hard_rules.*safety/);
});

test('empty hard_rules is valid', () => {
  assert.deepEqual(validateGroup('hard_rules', {}), { ai_people: 'when_asked', rules: [], safety: [] });
});

test('daily_options above 5 throws', () => {
  assert.throws(() => validateGroup('content', { daily_options: 6 }), /content.*daily_options/);
  assert.equal(validateGroup('content', {}).daily_options, 0);
});
