// The Claude API client: one request, its stream, retries, the effort, and the generation log (lib/trace.js).
// Every prompt builder (lib/prompts/*.js) calls ask(). The system prompt is in lib/prompts/shared.js. Owner: vetto-ops.
import { config } from '../config.js';
import * as trace from '../trace.js';
import * as openrouter from './openrouter.js';
import * as spend from '../spend.js';
import { SYSTEM } from '../prompts/shared.js';
import { brandCtx } from '../brand-kit-store.js';
import { needKit, softKit } from '../brand-kit.js';
import * as router from '../router.js';

export class ClaudeError extends Error {}

// Above 16k tokens the answer comes as a stream (server-sent events). Its headers arrive at once, so a long answer never
// meets fetch's five-minute wait for headers, and the text is collected as it comes; thinking is skipped.
// Found on 5 Oct 2026: "Adapt in detail" spent all 16k tokens thinking and was cut off twice, at about $0.20 each.
const STREAM_ABOVE = 16000;
export async function readStream(res) {
  const out = { usage: {}, stop_reason: null, error: null };
  let text = '';
  let buf = '';
  const decoder = new TextDecoder();
  const take = raw => {
    const data = raw.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
    let e;
    try { e = JSON.parse(data); } catch { return; }
    if (e.type === 'message_start') out.usage = { ...e.message?.usage };
    else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') text += e.delta.text;
    else if (e.type === 'message_delta') { out.stop_reason = e.delta?.stop_reason ?? out.stop_reason; out.usage = { ...out.usage, ...e.usage }; }
    else if (e.type === 'error') out.error = e.error || { message: 'stream error' };
  };
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 2); }
  }
  if (buf.trim()) take(buf);
  out.content = [{ type: 'text', text }];
  return out;
}

// Every answer is recorded in the generation log (lib/trace.js) with its tokens, cost and time, before it is parsed:
// a cut-off or unreadable answer was paid for too.
// `effort` (low | medium | high | xhigh | max) sets how much the model thinks before it answers; the model's own default
// is high. `routeModel` names the OpenRouter model for one call; it is ignored without OpenRouter. With no `model`, the
// model router picks it for the task (lib/router.js); a task with no route yet gets the engine default ('other'). Long, structured tasks with a big prompt run at medium, so the thinking leaves room for the answer.
// `documents` are PDFs ({ media_type: 'application/pdf', data: base64 }), read as document blocks (their text and page
// pictures). OpenRouter maps pictures only, so a call with a document goes to Anthropic directly, still under the same
// cap and in the same log (D9, research/start-chat/PLAN.md, 9 Dec 2026); without an Anthropic key it is refused.
export async function ask(prompt, { model = null, maxTokens = 4000, images = [], documents = [], timeoutMs = 180000, task = null, effort = null, routeModel = null, kit = 'strict' } = {}) {
  model ||= router.route(router.placed(task) ? task : 'other', { asked: true }).model;
  // throws NoBrand outside a brand, KitError on an incomplete kit, before anything is sent; kit 'soft' (the talk) thinks
  // on an incomplete kit with plain words where a field is blank (brand-kit.js softKit)
  const system = SYSTEM(kit === 'soft' ? softKit(brandCtx()) : needKit(brandCtx()));
  spend.guard('text');   // throws SpendCapError when the brand's month is at its cap (lib/spend.js), before anything is sent
  if (documents.length && !config.claude.apiKey) throw new ClaudeError('Claude: documents are read by Anthropic directly, and this Vetto has no Anthropic key.');
  const content = images.length || documents.length
    ? [...documents.map(d => ({ type: 'document', source: { type: 'base64', media_type: d.media_type || 'application/pdf', data: d.data } })),
      ...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.media_type || 'image/jpeg', data: i.data } })), { type: 'text', text: prompt }]
    : prompt;
  // Current models think before answering, and the thinking counts against max_tokens: leave room for both.
  const max = Math.max(maxTokens, 16000);
  const or = openrouter.on() && !documents.length;   // through OpenRouter on its one model, never streamed (openrouter.js); documents never (D9)
  if (or) model = routeModel || openrouter.model();   // routeModel: a named OpenRouter model for this call (the judge test)
  const stream = !or && max > STREAM_ABOVE;
  const payload = { model, max_tokens: max, ...(stream ? { stream: true } : {}), ...(effort ? { output_config: { effort } } : {}),
    system, messages: [{ role: 'user', content }] };
  const body = JSON.stringify(or ? openrouter.body(payload) : payload);
  // Retries when the API is busy or briefly down (429, 5xx, 529 overloaded, network errors).
  const t0 = Date.now();
  // A call that failed after Anthropic took it (no answer in time, an answer cut off mid-stream) may have been billed:
  // it is written to the generation log too, with the tokens known, else the prompt's own size (lib/spend.js counts it
  // under the brand's cap), and marked failed. A call refused before it ran (an HTTP 4xx, no connection) is not.
  const billedFailure = (attempt, usage, error) => {
    trace.billedFailure({ task, model, usage, prompt, images: images.length, ms: Date.now() - t0, attempts: attempt + 1, error: error.message });
    return error;
  };
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, lastErr?.retryAfter || Number(process.env.CLAUDE_RETRY_MS || 2000) * 3 ** (attempt - 1)));
    let res;
    try {
      res = await fetch(or ? openrouter.ENDPOINT : 'https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: or ? openrouter.headers() : { 'x-api-key': config.claude.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body, signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      lastErr = new ClaudeError(`Claude: ${e.name === 'TimeoutError' ? `no answer in ${Math.round(timeoutMs / 60000)} minutes` : e.message}`);
      if (e.name === 'TimeoutError') billedFailure(attempt, null, lastErr);
      continue;
    }
    let d;
    if (res.ok && /text\/event-stream/.test(res.headers.get('content-type') || '')) {
      try { d = await readStream(res); } catch (e) {
        // Cut off mid-answer: tokens may already be billed, so it is not sent again, and it is written as billed.
        throw billedFailure(attempt, null, new ClaudeError(`Claude: the answer stopped halfway (${e.name === 'TimeoutError' || e.name === 'AbortError' ? `no end in ${Math.round(timeoutMs / 60000)} minutes` : e.message}). Try again.`));
      }
      if (d.error) {
        lastErr = new ClaudeError(`Claude: ${d.error.message || d.error.type || 'the answer stopped halfway'}`);
        if (d.error.type === 'overloaded_error' && !d.usage?.output_tokens) continue;
        throw billedFailure(attempt, d.usage, lastErr);
      }
    } else d = await res.json().catch(() => ({}));
    if (or) d = openrouter.reply(d);
    if (res.ok && !(or && d.error)) {
      const text = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      const id = trace.record({ task, model, usage: d.usage, ms: Date.now() - t0, attempts: attempt + 1, stop_reason: d.stop_reason, prompt, response: text, images: images.length });
      const failed = e => { trace.fail(id, e.message); return e; };
      if (d.stop_reason === 'max_tokens') throw failed(new ClaudeError('Claude: the answer was cut off (too long). Try again.'));
      if (d.stop_reason === 'refusal') throw failed(new ClaudeError('Claude declined this request. Rephrase the brief and try again.'));
      try { return parseJson(text); } catch (e) { throw failed(e); }
    }
    lastErr = new ClaudeError(`Claude: ${d.error?.message || `HTTP ${res.status}`}`);
    if (![429, 500, 502, 503, 504, 529].includes(res.status)) throw lastErr;
    lastErr.retryAfter = Number(res.headers.get('retry-after')) * 1000 || 0;
  }
  throw lastErr;
}

export function parseJson(text) {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* fall through */ }
  const start = t.search(/[[{]/);
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (start >= 0 && end > start) {
    try { return JSON.parse(t.slice(start, end + 1)); } catch { /* fall through */ }
  }
  throw new ClaudeError('Claude did not return valid JSON.');
}
