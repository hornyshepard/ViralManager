// The Hypit provider's neutral names (PR5): the runtime example, the packages and the provider agree on
// @vetto/provider-cloudflare and the endpoint cloudflare.vetto, and the voice word tag is one string in engine and provider.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const voice = await import('../lib/voice.js');

test('the runtime example uses the neutral package and endpoint', () => {
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'production/hypit/hypit.runtime.example.json'), 'utf8'));
  const ours = Object.keys(p.endpoints).filter(k => k.startsWith('cloudflare.'));
  assert.deepEqual(ours, ['cloudflare.vetto']);
  assert.equal(p.endpoints['cloudflare.vetto'].use, '@vetto/provider-cloudflare');
  assert.equal(p.endpoints['cloudflare.vetto'].pool, 'cloudflare-vetto');
  assert.ok(Object.values(p.bindings).every(v => v === 'cloudflare.vetto'));
});

test('package, lockfile and provider agree on the name', () => {
  for (const f of ['production/hypit/package.json', 'production/hypit/package-lock.json', 'production/hypit/packages/provider-cloudflare/package.json',
    'production/hypit/packages/provider-cloudflare/src/provider.js', 'production/hypit/packages/provider-cloudflare/src/speech.js'])
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /feedme/i, f);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'production/hypit/package.json'), 'utf8'));
  assert.equal(pkg.dependencies['@vetto/provider-cloudflare'], 'file:packages/provider-cloudflare');
});

test('the voice word tag is the same in engine and provider', async () => {
  const speech = await import('../../production/hypit/packages/provider-cloudflare/src/speech.js');
  assert.equal(speech.WORDS_TAG, voice.WORDS_TAG);
  assert.equal(voice.WORDS_TAG, 'vetto-words:');
});
