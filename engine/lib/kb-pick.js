// Claude chooses the ADC notes for a task. It reads the catalogue of the notes the task's skills hold (id, the note's
// claim, its idea in one sentence) and picks the ones whose principle would change what gets made, by meaning: the
// notes are in Romanian and the task in English, which word matching could not bridge (eval of 20 Oct 2026,
// scripts/kb-eval.js). The catalogue is the same for every task of a purpose, so it is cached for 5 minutes.
// Claude Sonnet 5.5 by default: about 2 s; for a script's 182 notes about $0.07 when the cache has expired and $0.01
// when it is warm (generations a few minutes apart). ENGINE_KB_PICK_MODEL=claude-haiku-5-5 is cheaper and weaker
// (63% useful notes against 45% in the eval). ENGINE_KB_PICK=off, demo mode or any failure: lib/knowledge.js falls back
// to word matching.
import { config, modes } from './config.js';
import * as trace from './trace.js';

export const MODEL = process.env.ENGINE_KB_PICK_MODEL || 'claude-sonnet-5-5';
export const enabled = () => modes.claude === 'real' && process.env.ENGINE_KB_PICK !== 'off';

const SYSTEM = `You choose reference notes for a creative team. The catalogue lists notes of an advertising knowledge base (in Romanian): id, [skill], the note's claim :: its idea in one sentence.
Given a task, pick the notes whose principle, method or case would most improve what the team makes for this task. Judge by meaning, not by shared words. Prefer notes the team can apply directly over general background. Answer with JSON only: {"ids": ["...", ...]}, best first.`;

// In the index's order, which only changes when the base does, so the cached catalogue stays valid between tasks.
export const catalogue = notes => notes.map(n => `${n.id} [${n.skill}] ${n.title} :: ${n.idea}`).join('\n');
export const userText = ({ query, what, slots, k }) => {
  const mix = slots ? `\nAbout this mix of skills (skip a skill when nothing in it fits): ${Object.entries(slots).map(([s, n]) => `${s} ${n}`).join(', ')}.` : '';
  return `TASK (FeedMe, a food-delivery app in Amsterdam with swipe-to-choose and group ordering):\n${String(query).slice(0, 4000)}\n\nWhat will be made: ${what}.${mix}\nPick ${k + 3} notes.`;
};

// The notes Claude picked, in its order: only notes it was shown, at most k. Throws when the call fails.
export async function pick(notes, { query, what, slots = null, k = 15, model = MODEL, timeoutMs = 20000 }) {
  if (modes.claude === 'demo') return [];   // no key: nothing picked, the caller uses word matching
  const user = userText({ query, what, slots, k });
  const t0 = Date.now();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(timeoutMs),
    headers: { 'x-api-key': config.claude.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 4000, output_config: { effort: 'low' }, messages: [{ role: 'user', content: user }],
      system: [{ type: 'text', text: SYSTEM }, { type: 'text', text: `CATALOGUE\n${catalogue(notes)}`, cache_control: { type: 'ephemeral' } }] }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Claude (${model}): ${d.error?.message || `HTTP ${res.status}`}`);
  const text = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  // Logged as its own generation (task kb_pick), outside the caller's trace, so its citations stay the caller's.
  await trace.context({ task: 'kb_pick' }, async () => trace.record({ task: 'kb_pick', model, usage: d.usage, ms: Date.now() - t0, stop_reason: d.stop_reason, prompt: user, response: text }));
  // The ids are read from the answer as they come, so an answer that is not quite JSON still counts (on 20 Oct Sonnet
  // once wrote `[...].slice(0,18)` inside it). Only ids of notes it was shown survive.
  const byId = new Map(notes.map(n => [n.id, n]));
  const ids = text.match(/\b[A-Z]{3}-\d{3}\b/g) || [];
  return [...new Set(ids)].map(id => byId.get(id)).filter(Boolean).slice(0, k);
}
