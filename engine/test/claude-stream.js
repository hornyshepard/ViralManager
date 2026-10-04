// The Claude API streams its answer as server-sent events (lib/claude.js asks with stream: true).
// This builds that stream for a text answer, so the simulated API answers the way the real one does.
export function claudeEvents(text, stopReason = 'end_turn') {
  const ev = (type, data = {}) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const half = Math.ceil(text.length / 2);
  return [
    ev('message_start', { message: { role: 'assistant', content: [], usage: { input_tokens: 10, output_tokens: 1 } } }),
    ev('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '' } }),
    ev('content_block_stop', { index: 0 }),
    ev('content_block_start', { index: 1, content_block: { type: 'text', text: '' } }),
    ev('content_block_delta', { index: 1, delta: { type: 'text_delta', text: text.slice(0, half) } }),
    ev('content_block_delta', { index: 1, delta: { type: 'text_delta', text: text.slice(half) } }),
    ev('content_block_stop', { index: 1 }),
    ev('message_delta', { delta: { stop_reason: stopReason }, usage: { output_tokens: 5 } }),
    ev('message_stop'),
  ].join('');
}
