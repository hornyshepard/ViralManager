// Every text call asks the brand's spend cap first (lib/spend.js guard): ask() and the note picker throw SpendCapError
// before anything is sent, and the picker's caller falls back to word matching. The model is simulated; a call that
// reaches it is counted. The media call sites are tested next to their own fakes (spend, pictures, character-swap tests).
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './as-feedme.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-spend-guard-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', ENGINE_KB_PICK: 'all' });

let calls = 0;
globalThis.fetch = async () => {
  calls++;
  return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { ask } = await import('../lib/claude/client.js');
const kbPick = await import('../lib/kb-pick.js');
const knowledge = await import('../lib/knowledge.js');
const spend = await import('../lib/spend.js');
const { run } = await import('../lib/db.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const notes = [{ id: 'ABC-001', skill: 'copywriting', title: 'desk setup', idea: 'i' }];
const over = () => {
  spend.setLimits(1, { cap: 0.01 });
  run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (1, 'seed', 'any/model', 0.02)`);
};
beforeEach(() => {
  calls = 0;
  run('DELETE FROM generations');
  spend.setLimits(1, { cap: null });
});

test('ask is blocked before fetch when over cap', async () => {
  over();
  await assert.rejects(ask('hi', { task: 't' }), e => e instanceof spend.SpendCapError && /\$0\.02 of \$0\.01.*Stage → Spend/.test(e.message));
  assert.equal(calls, 0);
});

test('kb-pick is blocked and the caller falls back', async () => {
  over();
  await assert.rejects(kbPick.pick(notes, { query: 'q', what: 'w' }), spend.SpendCapError);
  run(`INSERT OR REPLACE INTO kb_notes (id, type, title, skill, idea, application, body, path) VALUES ('ABC-001', 'zettel', 'desk setup', 'copywriting', 'desk setup idea', '', '', 'x.md')`);
  const got = await knowledge.inspiration('script', 'desk setup', { slots: { copywriting: 1 } });
  assert.deepEqual(got.map(n => n.id), ['ABC-001'], 'word matching');
  assert.equal(calls, 0);
  run(`DELETE FROM kb_notes`);
});

test('under the cap nothing changes', async () => {
  spend.setLimits(1, { cap: 100 });
  assert.deepEqual(await ask('hi', { task: 't' }), { ok: true });
  assert.equal(calls, 1);
});

test('a brand with no cap of its own is capped at $200', async () => {
  assert.equal(spend.limits(1).cap, spend.DEFAULT_CAP);
  assert.equal(spend.DEFAULT_CAP, 200);
  run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (1, 'seed', 'any/model', 200)`);
  await assert.rejects(ask('hi', { task: 't' }), spend.SpendCapError);
  assert.equal(calls, 0);
});
