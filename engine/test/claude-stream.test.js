// Long Claude answers (lib/claude.js ask): above 16k tokens the request streams, so a long answer never waits five
// minutes for headers and is collected as it comes; `effort` goes into output_config. Claude is simulated.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-stream-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const sent = [];
let reply = null;
globalThis.fetch = async (url, opts = {}) => { sent.push(JSON.parse(opts.body)); return reply(); };

// A server-sent event stream as the Messages API sends it, cut into uneven chunks.
const sse = (events, chunk = 37) => {
  const text = events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.slice(i, i + chunk)); c.close(); } }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
const answer = (json, stop = 'end_turn') => [
  { type: 'message_start', message: { id: 'm1', usage: { input_tokens: 1200, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'weighing the beats' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  ...[json.slice(0, 9), json.slice(9, 20), json.slice(20)].map(t => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t } })),
  { type: 'content_block_stop', index: 1 },
  { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 5400 } },
  { type: 'message_stop' },
];

const claude = await import('../lib/claude.js');
const { one } = await import('../lib/db.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('a long call streams, asks for the effort, and is put back together and logged', async () => {
  reply = () => sse(answer('[{"title":"same fries, 4th night"}]'));
  const out = await claude.ask('p', { maxTokens: 40000, effort: 'medium', task: 'adapt' });
  assert.deepEqual(out, [{ title: 'same fries, 4th night' }]);
  const body = sent.at(-1);
  assert.equal(body.stream, true);
  assert.equal(body.max_tokens, 40000);
  assert.deepEqual(body.output_config, { effort: 'medium' });
  const g = one(`SELECT * FROM generations WHERE task = 'adapt' ORDER BY id DESC LIMIT 1`);
  assert.deepEqual([g.input_tokens, g.output_tokens, g.stop_reason], [1200, 5400, 'end_turn']);
  assert.equal(g.response, '[{"title":"same fries, 4th night"}]', 'only the text is kept, not the thinking');
});

test('a short call stays a plain request, with no effort unless asked', async () => {
  reply = () => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
  assert.deepEqual(await claude.ask('p', { maxTokens: 4000, task: 'swap' }), { ok: true });
  const body = sent.at(-1);
  assert.equal(body.stream, undefined);
  assert.equal(body.max_tokens, 16000);
  assert.equal(body.output_config, undefined);
});

test('a streamed answer that still hits the limit, or an error in the stream, is reported and logged', async () => {
  reply = () => sse(answer('[{"title":"half', 'max_tokens'));
  await assert.rejects(claude.ask('p', { maxTokens: 40000, effort: 'medium', task: 'adapt' }), /cut off/);
  assert.equal(one(`SELECT stop_reason FROM generations WHERE task = 'adapt' ORDER BY id DESC LIMIT 1`).stop_reason, 'max_tokens');

  const calls = sent.length;
  reply = () => sse([{ type: 'message_start', message: { usage: { input_tokens: 5 } } }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]);
  await assert.rejects(claude.ask('p', { maxTokens: 40000, task: 'adapt' }), /Overloaded/);
  assert.equal(sent.length - calls, 3, 'an overload before any answer is tried again, at most three times');
});

test('the long calls use the stream and medium effort', () => {
  const src = fs.readFileSync(new URL('../lib/claude.js', import.meta.url), 'utf8');
  for (const task of ['adapt', 'adapt_chat', 'ads', 'iterate']) {
    const call = new RegExp(`\\{ maxTokens: (\\d+), effort: 'medium', timeoutMs: 600000,[^}]*task: '${task}' \\}`).exec(src);
    assert.ok(call, `${task} asks for medium effort with ten minutes`);
    assert.ok(Number(call[1]) > 16000, `${task} streams`);
  }
});
