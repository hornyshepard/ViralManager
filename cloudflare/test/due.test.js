import test from 'node:test';
import assert from 'node:assert/strict';
import { postDue, shouldWake, NEXT_DUE_KEY, SIX_HOURLY } from '../src/due.js';

const bucket = body => ({ get: async key => (key === NEXT_DUE_KEY && body !== undefined ? { json: async () => (typeof body === 'function' ? body() : body) } : null) });
const NOW = Date.parse('2026-12-07T10:00:00Z');

test('Worker wakes only when a post is due', async () => {
  assert.equal(await postDue(bucket({ next_due_at: '2026-12-07T09:59:00Z' }), NOW), true, 'due');
  assert.equal(await postDue(bucket({ next_due_at: '2026-12-07T10:00:00Z' }), NOW), true, 'due exactly now');
  assert.equal(await postDue(bucket({ next_due_at: '2026-12-07T10:05:00Z' }), NOW), false, 'later');
  assert.equal(await postDue(bucket({ next_due_at: null }), NOW), false, 'nothing scheduled');
  assert.equal(await postDue(bucket(undefined), NOW), false, 'no object');
  assert.equal(await postDue(bucket(() => { throw new Error('bad json'); }), NOW), false, 'unreadable');
  assert.equal(await postDue(undefined, NOW), false, 'no bucket bound');
  // The 5-minute cron follows the object; the 6-hourly one always wakes.
  assert.equal(await shouldWake('*/5 * * * *', { ENGINE_FILES: bucket({ next_due_at: '2026-12-07T10:05:00Z' }) }, NOW), false);
  assert.equal(await shouldWake('*/5 * * * *', { ENGINE_FILES: bucket({ next_due_at: '2026-12-07T09:00:00Z' }) }, NOW), true);
  assert.equal(await shouldWake(SIX_HOURLY, { ENGINE_FILES: bucket(undefined) }, NOW), true);
});
