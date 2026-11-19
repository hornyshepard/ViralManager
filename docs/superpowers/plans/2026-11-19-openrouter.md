# OpenRouter text provider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When an OpenRouter key is set, the engine's text model calls go through OpenRouter's chat completions API; without it, nothing changes.

**Architecture:** One small module, `engine/lib/claude/openrouter.js`, turns a Messages API body into a chat completions body and reads the answer back into the Messages shape (`content`, `stop_reason`, `usage`). The two call sites (`lib/claude/client.js` `ask()` and `lib/kb-pick.js` `pick()`) keep building the Messages body as today and switch only the URL, headers, body and answer when `openrouter.on()`.

**Tech Stack:** Node 22 ESM, global `fetch`, `node:test`. No new dependency.

**Spec:** `reelmill/docs/handoff/vetto-goal-brief.md` section 4 "Models (dev)"; controller ruling R5 (text through OpenRouter `anthropic/claude-haiku-5.5`; prices for it and `black-forest-labs/flux-3-image-klein` in `trace.PRICES`).

## Global Constraints

- Env names: `OPENROUTER_API_KEY` (key, group "keys"), `OPENROUTER_MODEL` (optional, default `anthropic/claude-haiku-5.5`). Both in `lib/doctor.js` `ENV`.
- With `OPENROUTER_API_KEY` empty: the URL, headers and body sent to `api.anthropic.com` are byte-identical to today.
- With the key set, every text call uses `OPENROUTER_MODEL`, whatever model the caller passed (the callers pass Anthropic ids that OpenRouter does not know).
- `trace.cost()` prefers `usage.cost` when OpenRouter returns it.
- No new dependency. The 53+ prompt snapshots stay byte-identical; `test/leftover.test.js` stays green.
- `test/setup.js` must blank `OPENROUTER_*` like the other keys, so a shell key never reaches the tests.

## Review Focus

- OpenRouter answers 200 with an `error` body (upstream failure): ask() must throw a ClaudeError, not parse empty text.
- `finish_reason: "length"`: must map to `max_tokens`, so the "cut off" error still fires.
- Cached prompt tokens: OpenRouter counts them inside `prompt_tokens`; `input_tokens` must exclude them so the price is not double counted.
- Images in ask(): Messages `image` blocks become `image_url` data URLs.
- Long answers (> 16k max tokens) are not streamed through OpenRouter; a very long answer could meet fetch's five-minute header wait (not tested; noted).

---

### Task 1: OpenRouter switch for ask() and kb-pick, prices, env

**Files:**
- Create: `engine/lib/claude/openrouter.js`
- Modify: `engine/lib/config.js` (`config.openrouter`, `modes.claude` real with either key), `engine/lib/claude/client.js` (`ask`), `engine/lib/kb-pick.js` (`pick`), `engine/lib/trace.js` (`PRICES`, `cost`), `engine/lib/doctor.js` (`ENV`), `engine/test/setup.js` (blank `OPENROUTER_*`)
- Test: `engine/test/openrouter.test.js`

**Interfaces:**
- Produces: `openrouter.on(): boolean`, `openrouter.model(): string`, `openrouter.ENDPOINT`, `openrouter.headers(): object`, `openrouter.body(messagesBody): object` (chat completions body), `openrouter.reply(d): { content, stop_reason, usage, error? }`.
- Mapping: `finish_reason` stop→end_turn, length→max_tokens, content_filter→refusal; `usage.prompt_tokens - cached - cache_write`→input_tokens, `completion_tokens`→output_tokens, `prompt_tokens_details.cached_tokens`→cache_read_input_tokens, `prompt_tokens_details.cache_write_tokens`→cache_creation_input_tokens, `usage.cost`→`usage.cost`. `output_config.effort`→`reasoning.effort` (max→xhigh).

- [ ] **Step 1: Write the failing tests** in `engine/test/openrouter.test.js`, stubbing `globalThis.fetch`:
  - `with an OpenRouter key, ask() and the note picker call chat completions and read the answer back`: URL is `https://openrouter.ai/api/v1/chat/completions`, `authorization: Bearer <test key>`, body `model === 'anthropic/claude-haiku-5.5'`, first message `role: 'system'`, `reasoning.effort === 'medium'`; ask returns the parsed JSON; the generation row has the OpenRouter model, input tokens net of cache, `cost_usd === usage.cost`; `finish_reason: 'length'` rejects with /cut off/; 200 with `error` rejects.
  - `without an OpenRouter key, ask() and the note picker call the Messages API as before`: URL `https://api.anthropic.com/v1/messages`, `x-api-key` header, body keys `model, max_tokens, system, messages` with the caller's model.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/openrouter.test.js` — expect the OpenRouter test to fail.
- [ ] **Step 3: Implement** the module and the switch at both call sites; prices `anthropic/claude-haiku-5.5: [0.1, 0.5, 0.01, 0.125]` and `black-forest-labs/flux-3-image-klein: [0, 1.916, 0, 0]` (from openrouter.ai/api/v1/models on 19 Nov 2026; Haiku's tier above 100k prompt tokens is 5x and not modelled).
- [ ] **Step 4: Run** the new test, then the full suite `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`; grep `not ok`/`✖`; rerun timing failures alone.
- [ ] **Step 5: Commit** on `claude/openrouter`, no push.
