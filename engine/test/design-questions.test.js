// The Design MCP's question set (lib/design-questions.js, 7 Dec 2026): tap-only, onboarding's words reused, and the
// check that decides which answers the engine accepts.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-design-q-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one } = await import('../lib/db.js');
const { designQuestions, checkAnswers } = await import('../lib/design-questions.js');
const { QUESTIONS } = await import('../lib/onboarding.js');

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('every question is tap-only, with a why, and keys are unique and well formed', () => {
  const qs = designQuestions();
  assert.deepEqual(qs.map(q => q.key), ['page_for', 'page_action', 'page_wrong', 'sell', 'payer', 'for', 'why', 'stage', 'goals']);
  assert.equal(new Set(qs.map(q => q.key)).size, qs.length);
  for (const q of qs) {
    assert.match(q.key, /^[a-z_]{1,30}$/);
    assert.ok(q.why && q.q, q.key);
    assert.ok(q.options.length >= 2 && q.options.every(o => o.value && o.label), `${q.key} has options to tap`);
  }
  assert.equal(qs.find(q => q.key === 'page_wrong').max, 3);
  assert.deepEqual(qs.find(q => q.key === 'page_wrong').exclusive, ['unsure']);
});

test('the six brand questions keep onboarding wording; only "for" gets options', () => {
  const qs = designQuestions();
  for (const key of ['sell', 'payer', 'for', 'why', 'stage', 'goals']) {
    const mine = qs.find(q => q.key === key), orig = QUESTIONS.find(q => q.key === key);
    assert.equal(mine.q, orig.q); assert.equal(mine.why, orig.why); assert.deepEqual(mine.text, orig.text);
    if (key !== 'for') assert.deepEqual(mine.options.map(o => [o.value, o.label]), orig.options);
  }
  assert.ok(qs.find(q => q.key === 'for').options.some(o => o.value === 'other'));
});

test('checkAnswers rejects what does not fit and accepts what does', () => {
  assert.equal(checkAnswers({ nope: { pick: ['x'] } }).ok, false, 'unknown key');
  assert.equal(checkAnswers({ page_for: { pick: ['teleport'] } }).ok, false, 'unknown pick');
  assert.equal(checkAnswers({ page_for: { pick: ['sell', 'book'] } }).ok, false, 'over max 1');
  assert.equal(checkAnswers({ page_wrong: { pick: ['dated', 'unclear', 'cluttered', 'mobile'] } }).ok, false, 'over max 3');
  assert.equal(checkAnswers({ page_wrong: { pick: ['unsure', 'dated'] } }).ok, false, 'exclusive with another');
  assert.equal(checkAnswers({ sell: { pick: ['product'], text: 'x'.repeat(201) } }).ok, false, 'text too long');
  const good = checkAnswers({ page_for: { pick: ['sell'] }, page_wrong: { pick: ['dated', 'mobile'], text: 'The hero' }, sell: { pick: ['other'], text: 'Coffee' }, goals: { pick: ['aware', 'customers'] } });
  assert.deepEqual(good, { ok: true, errors: [] });
  assert.equal(checkAnswers({}).ok, true);
  assert.equal(checkAnswers({ page_wrong: { pick: ['unsure'] } }).ok, true);
});

test('GET /api/v1/design/questions needs a key and returns the list', async () => {
  assert.equal((await fetch(`${base}/api/v1/design/questions`)).status, 401);
  const key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
  assert.ok(key, 'seeded key');
  const r = await fetch(`${base}/api/v1/design/questions`, { headers: { authorization: `Bearer ${key}` } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.deepEqual(j.questions, designQuestions());
});
