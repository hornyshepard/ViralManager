// The Cloudflare Provider's limits (production/hypit/packages/provider-cloudflare/src/support.js), checked before a Build.
// Production #25 (5 Oct 2026): a first frame with two references still to be made was refused as "not 4",
// because each one was counted in its port and again in pendingInputs.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { nanoSupport, seedanceSupport } = await import('../../production/hypit/packages/provider-cloudflare/src/support.js');

const slot = input => ({ input });
const nano = (images, pending = []) => ({ constraints: { ports: { images, aspectRatio: ['9:16'], outputFormat: ['jpg'] } }, pendingInputs: pending });
const image = { artifact: { resource: 'r' } };

test('Nano Banana Pro: a reference still to be made counts once, the limit of 3 still holds', () => {
  assert.equal(nanoSupport(nano([{}, {}], [slot('images'), slot('images')])).status, 'supported', 'two pending references are two');
  assert.equal(nanoSupport(nano([image, {}, {}], [slot('images'), slot('images')])).status, 'supported', 'one made and two pending are three');
  assert.equal(nanoSupport(nano([image, image, image])).status, 'supported');
  assert.deepEqual(nanoSupport(nano([{}, {}, {}, {}], [slot('images'), slot('images'), slot('images'), slot('images')])),
    { status: 'unsupported', reason: "Cloudflare's Nano Banana Pro takes at most 3 reference images, not 4" });
  assert.equal(nanoSupport(nano([image, image, image, image])).status, 'unsupported');
});

test('Seedance: reference images count once too; a first frame still to be made is fine', () => {
  const seedance = (ports, pending = []) => ({ constraints: { ports: { duration: [4], resolution: ['720p'], aspectRatio: ['9:16'], ...ports } }, pendingInputs: pending });
  assert.equal(seedanceSupport(seedance({ firstFrame: [{}] }, [slot('firstFrame')])).status, 'supported');
  const four = Array.from({ length: 4 }, () => slot('referenceImage'));
  assert.equal(seedanceSupport(seedance({ referenceImage: [{}, {}, {}, {}] }, four)).status, 'supported', 'four pending references are four');
  assert.equal(seedanceSupport(seedance({ referenceImage: [{}, {}, {}, {}, {}] }, [...four, slot('referenceImage')])).status, 'unsupported');
});
