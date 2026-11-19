// OpenRouter as the text provider (lib/claude/openrouter.js): with OPENROUTER_API_KEY set, ask() and the note picker
// call OpenRouter's chat completions on one model and read its answer back into the Messages shape; without it they call
// the Messages API exactly as before. The model is simulated.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './as-feedme.js';   // the prompts run as brand 1

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-openrouter-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', CLAUDE_MODEL: 'claude-sonnet-5' });

const sent = [];
let reply = null;
globalThis.fetch = async (url, opts = {}) => { sent.push({ url, headers: opts.headers, body: JSON.parse(opts.body) }); return reply(); };
const json = d => new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json' } });

const claude = await import('../lib/claude.js');
const kbPick = await import('../lib/kb-pick.js');
const { config } = await import('../lib/config.js');
const { one } = await import('../lib/db.js');
after(() => { config.openrouter.apiKey = ''; fs.rmSync(dir, { recursive: true, force: true }); });

const notes = [{ id: 'ABC-001', skill: 's', title: 't', idea: 'i' }, { id: 'ABC-002', skill: 's', title: 't2', idea: 'i2' }];
const last = task => one(`SELECT * FROM generations WHERE task = ? ORDER BY id DESC LIMIT 1`, task);

test('with an OpenRouter key, ask() and the note picker call chat completions and read the answer back', async () => {
  config.openrouter.apiKey = 'or-test';
  try {
    const completion = (content, finish = 'stop') => json({ id: 'gen-1', model: 'anthropic/claude-haiku-5.5',
      choices: [{ index: 0, finish_reason: finish, message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 600, cache_write_tokens: 100 }, cost: 0.00123 } });
    reply = () => completion('{"ok":true}');
    assert.deepEqual(await claude.ask('p', { effort: 'medium', task: 'or_ask', images: [{ media_type: 'image/png', data: 'AAA' }] }), { ok: true });
    const s = sent.at(-1);
    assert.equal(s.url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(s.headers.authorization, 'Bearer or-test');
    assert.equal(s.headers['x-api-key'], undefined);
    assert.equal(s.body.model, 'anthropic/claude-haiku-5.5', 'the OpenRouter model, not the caller\'s Anthropic id');
    assert.equal(s.body.max_tokens, 16000);
    assert.deepEqual(s.body.reasoning, { effort: 'medium' });
    assert.equal(s.body.stream, undefined);
    assert.equal(s.body.output_config, undefined);
    assert.equal(s.body.messages[0].role, 'system');
    assert.match(s.body.messages[0].content, /brand strategist/);
    assert.deepEqual(s.body.messages[1], { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }, { type: 'text', text: 'p' }] });
    const g = last('or_ask');
    assert.deepEqual([g.model, g.input_tokens, g.output_tokens, g.cache_read_tokens, g.cache_write_tokens, g.stop_reason, g.cost_usd],
      ['anthropic/claude-haiku-5.5', 300, 50, 600, 100, 'end_turn', 0.00123]);

    // Over 16k tokens it still asks plainly: the stream reader reads only the Messages API's events.
    await claude.ask('p', { maxTokens: 40000, task: 'or_ask' });
    assert.equal(sent.at(-1).body.stream, undefined);
    assert.equal(sent.at(-1).body.max_tokens, 40000);

    reply = () => completion('{"half', 'length');
    await assert.rejects(claude.ask('p', { task: 'or_cut' }), /cut off/);
    assert.equal(last('or_cut').stop_reason, 'max_tokens');

    const calls = sent.length;
    reply = () => json({ error: { code: 502, message: 'Provider returned error' } });
    await assert.rejects(claude.ask('p', { task: 'or_err' }), /Provider returned error/);
    assert.equal(sent.length - calls, 1);

    // The note picker: the catalogue goes as a cached system part, the answer's ids come back.
    reply = () => completion('{"ids": ["ABC-002", "XYZ-999"]}');
    const picked = await kbPick.pick(notes, { query: 'q', what: 'w', k: 5 });
    assert.deepEqual(picked.map(n => n.id), ['ABC-002']);
    const k = sent.at(-1);
    assert.equal(k.url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(k.body.model, 'anthropic/claude-haiku-5.5');
    assert.deepEqual(k.body.reasoning, { effort: 'low' });
    assert.equal(k.body.messages[0].role, 'system');
    assert.deepEqual(k.body.messages[0].content[1].cache_control, { type: 'ephemeral' });
    assert.equal(last('kb_pick').model, 'anthropic/claude-haiku-5.5');
  } finally { config.openrouter.apiKey = ''; }
});

test('without an OpenRouter key, ask() and the note picker call the Messages API as before', async () => {
  reply = () => json({ content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } });
  assert.deepEqual(await claude.ask('p', { effort: 'medium', task: 'anth_ask' }), { ok: true });
  const s = sent.at(-1);
  assert.equal(s.url, 'https://api.anthropic.com/v1/messages');
  assert.deepEqual(s.headers, { 'x-api-key': 'sk-test', 'anthropic-version': '2023-06-01', 'content-type': 'application/json' });
  assert.deepEqual(Object.keys(s.body), ['model', 'max_tokens', 'output_config', 'system', 'messages']);
  assert.equal(s.body.model, 'claude-sonnet-5');
  assert.deepEqual(s.body.messages, [{ role: 'user', content: 'p' }]);
  const g = last('anth_ask');
  assert.equal(g.model, 'claude-sonnet-5');
  assert.equal(g.cost_usd, (10 * 2 + 5 * 10) / 1e6);

  reply = () => json({ content: [{ type: 'text', text: '{"ids": ["ABC-001"]}' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } });
  assert.deepEqual((await kbPick.pick(notes, { query: 'q', what: 'w', k: 5 })).map(n => n.id), ['ABC-001']);
  const k = sent.at(-1);
  assert.equal(k.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(k.headers['x-api-key'], 'sk-test');
  assert.deepEqual(Object.keys(k.body), ['model', 'max_tokens', 'output_config', 'messages', 'system']);
  assert.equal(k.body.model, kbPick.MODEL);
});

test('routeModel: the OpenRouter body uses it when set; model alone changes nothing', async () => {
  const ok = () => json({ id: 'g', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{"ok":true}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  config.openrouter.apiKey = 'or-test';
  try {
    reply = ok;
    await claude.ask('p', { task: 'route_on', model: 'claude-x', routeModel: 'vendor/other-model' });
    assert.equal(sent.at(-1).body.model, 'vendor/other-model');
    assert.equal(last('route_on').model, 'vendor/other-model');
    await claude.ask('p', { task: 'route_off', model: 'claude-x' });
    assert.equal(sent.at(-1).body.model, 'anthropic/claude-haiku-5.5', 'no routeModel: the configured OpenRouter model');
  } finally { config.openrouter.apiKey = ''; }
  // Without OpenRouter, routeModel is ignored and model goes to the Messages API.
  reply = () => json({ content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
  await claude.ask('p', { task: 'route_anth', model: 'claude-x', routeModel: 'vendor/other-model' });
  assert.equal(sent.at(-1).url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.at(-1).body.model, 'claude-x');
});
