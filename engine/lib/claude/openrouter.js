// OpenRouter as the text provider (dev models, 19 Nov 2026): with OPENROUTER_API_KEY set, ask() (client.js) and the note
// picker (lib/kb-pick.js) send their calls to OpenRouter's chat completions API, all on one model (OPENROUTER_MODEL,
// anthropic/claude-haiku-5.5 by default), and its answer is read back into the Messages API shape they already use.
// Without the key nothing changes. Answers are not streamed here: the stream reader reads only the Messages API's events.
import { config } from '../config.js';

export const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const on = () => Boolean(config.openrouter.apiKey);
export const model = () => config.openrouter.model;
export const headers = () => ({ authorization: `Bearer ${config.openrouter.apiKey}`, 'content-type': 'application/json' });

// Messages API content (a string, or text and base64 image blocks) as chat content; cache_control is kept for Anthropic.
const parts = c => (typeof c === 'string' ? c : c.map(b => (b.type === 'image'
  ? { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } }
  : { type: 'text', text: b.text, ...(b.cache_control ? { cache_control: b.cache_control } : {}) })));

// A Messages API body as a chat completions body. The effort becomes reasoning.effort (OpenRouter has no "max").
export function body({ model: named, max_tokens, output_config, system, messages }) {
  const effort = output_config?.effort;
  return {
    model: named || model(), max_tokens, ...(effort ? { reasoning: { effort: effort === 'max' ? 'xhigh' : effort } } : {}),
    messages: [...(system ? [{ role: 'system', content: parts(system) }] : []), ...messages.map(m => ({ role: m.role, content: parts(m.content) }))],
  };
}

// A chat completions answer as a Messages API answer: text, stop reason and usage. prompt_tokens includes the cached
// tokens, so they are taken out of input_tokens; usage.cost (USD, when OpenRouter sends it) is kept for trace.cost().
const STOP = { stop: 'end_turn', length: 'max_tokens', content_filter: 'refusal', tool_calls: 'tool_use' };
export function reply(d) {
  const c = d.choices?.[0];
  const error = d.error || c?.error;
  if (!c) return { error };
  const u = d.usage || {};
  const read = u.prompt_tokens_details?.cached_tokens || 0;
  const write = u.prompt_tokens_details?.cache_write_tokens || 0;
  return {
    content: [{ type: 'text', text: c.message?.content || '' }],
    stop_reason: STOP[c.finish_reason] ?? c.finish_reason ?? null,
    usage: { input_tokens: (u.prompt_tokens || 0) - read - write, output_tokens: u.completion_tokens ?? null,
      cache_read_input_tokens: read, cache_creation_input_tokens: write, ...(typeof u.cost === 'number' ? { cost: u.cost } : {}) },
    ...(error ? { error } : {}),
  };
}
