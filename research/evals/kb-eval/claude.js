// The eval's own Claude calls: a system block that can be cached (the note catalogue), one user message, usage and cost.
// lib/claude/client.js always sends the brand's system prompt and logs every answer to the generation log; the eval
// needs neither, so it calls the API directly. Batches (the judge) go through the Message Batches API at half price.
import { config } from '../../../engine/lib/config.js';
import { parseJson } from '../../../engine/lib/claude/client.js';

// USD per million tokens: input, output, cache read, cache write (5 minutes). Anthropic list prices, October 2026.
// Haiku 5.5 costs five times more for a prompt over 100K tokens (cached tokens count): the whole catalogue is about 105K.
export const PRICES = {
  'claude-opus-5-5': [4, 20, 0.2, 5],
  'claude-sonnet-5-5': [2, 10, 0.2, 2.5],
  'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125],
};
const LONG = { 'claude-haiku-5-5': { above: 100000, p: [0.5, 2.5, 0.05, 0.625] } };
export const promptTokens = (u = {}) => (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
export const costOf = (model, u = {}, { batch = false } = {}) => {
  const p = LONG[model] && promptTokens(u) > LONG[model].above ? LONG[model].p : PRICES[model];
  if (!p) return null;
  const usd = ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1]
    + (u.cache_read_input_tokens || 0) * p[2] + (u.cache_creation_input_tokens || 0) * p[3]) / 1e6;
  return batch ? usd / 2 : usd;
};

const HEADERS = () => {
  if (!config.claude.apiKey) throw new Error('No ANTHROPIC_API_KEY: point ENGINE_ENV_FILE at the main checkout\'s engine/.env.');
  return { 'x-api-key': config.claude.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
};

// One request body. `cached` is the stable system text (cached for 5 minutes); `system` the short instructions before it.
export function body({ model, system = '', cached = '', user, maxTokens = 8000, effort = null }) {
  const sys = [system && { type: 'text', text: system }, cached && { type: 'text', text: cached, cache_control: { type: 'ephemeral' } }].filter(Boolean);
  return { model, max_tokens: maxTokens, ...(effort ? { output_config: { effort } } : {}), ...(sys.length ? { system: sys } : {}),
    messages: [{ role: 'user', content: user }] };
}

const textOf = d => (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');

export async function call(opts, { json = true, timeoutMs = 300000 } = {}) {
  const t0 = Date.now();
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 3000 * 2 ** attempt));
    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: HEADERS(), body: JSON.stringify(body(opts)), signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) { lastErr = e; continue; }
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      if (d.stop_reason === 'max_tokens') throw new Error(`${opts.model}: answer cut off at max_tokens`);
      const text = textOf(d);
      return { out: json ? parseJson(text) : text.trim(), usage: d.usage, cost: costOf(opts.model, d.usage), ms: Date.now() - t0 };
    }
    lastErr = new Error(`${opts.model}: ${d.error?.message || `HTTP ${res.status}`}`);
    if (![429, 500, 502, 503, 504, 529].includes(res.status)) throw lastErr;
  }
  throw lastErr;
}

// The Message Batches API: every request at once, polled until it ends, results by custom_id.
export async function batch(requests, { pollMs = 20000, log = () => {} } = {}) {
  const res = await fetch('https://api.anthropic.com/v1/messages/batches', { method: 'POST', headers: HEADERS(),
    body: JSON.stringify({ requests: requests.map(r => ({ custom_id: r.id, params: body(r) })) }) });
  let b = await res.json();
  if (!res.ok) throw new Error(`batch: ${b.error?.message || res.status}`);
  log(`batch ${b.id}: ${requests.length} requests sent`);
  while (b.processing_status !== 'ended') {
    await new Promise(r => setTimeout(r, pollMs));
    b = await (await fetch(`https://api.anthropic.com/v1/messages/batches/${b.id}`, { headers: HEADERS() })).json();
    log(`batch ${b.id}: ${b.processing_status} ${JSON.stringify(b.request_counts || {})}`);
  }
  const lines = (await (await fetch(b.results_url, { headers: HEADERS() })).text()).split('\n').filter(Boolean).map(l => JSON.parse(l));
  const byId = new Map(requests.map(r => [r.id, r]));
  return Object.fromEntries(lines.map(l => {
    const m = l.result?.message;
    if (l.result?.type !== 'succeeded') return [l.custom_id, { error: JSON.stringify(l.result?.error || l.result?.type) }];
    try { return [l.custom_id, { out: parseJson(textOf(m)), usage: m.usage, cost: costOf(byId.get(l.custom_id).model, m.usage, { batch: true }) }]; } catch (e) { return [l.custom_id, { error: e.message, raw: textOf(m).slice(0, 500) }]; }
  }));
}
