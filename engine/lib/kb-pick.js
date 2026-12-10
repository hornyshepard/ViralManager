// Claude chooses the ADC notes for a step of the campaign room. It reads the catalogue of the whole base (id, the
// note's claim, its idea in one sentence) and picks the notes whose principle would change what the step makes, by
// meaning. In the eval of 20 Oct 2026 (the Romanian notes, English questions; scripts/kb-eval/README.md) it offered
// useful notes in 88% of the slots on 15 campaign steps, against 64% for the base's own curated list and 33% for word
// matching. The catalogue is the same for every step, so it is cached for 5 minutes. Measured on Claude Sonnet 5.5 (Haiku 5.5 since the router's PR 5): about 2 s,
// about $0.27 when the cache has expired and $0.03 when it is warm.
// Content (scripts, adaptations, lines, ads, concepts) keeps word matching: the team chose to change campaigns only
// (26 Oct 2026). ENGINE_KB_PICK=all turns the picker on for content too; ENGINE_KB_PICK=off turns it off everywhere.
import { config, modes } from './config.js';
import * as trace from './trace.js';
import { brandCtx } from './brand-kit-store.js';
import { needKit } from './brand-kit.js';
import * as openrouter from './claude/openrouter.js';
import * as spend from './spend.js';
import * as router from './router.js';

export const MODEL = router.route('kb_pick', { asked: true }).model;   // ENGINE_KB_PICK_MODEL, else the router's (lib/router.js)
// Where Claude picks: the campaign room by default; content only with ENGINE_KB_PICK=all. Never in demo mode.
export const mode = () => (['off', 'all'].includes(process.env.ENGINE_KB_PICK) ? process.env.ENGINE_KB_PICK : 'campaign');
export const enabled = (scope = 'campaign') => modes.claude === 'real' && (mode() === 'all' || (mode() === 'campaign' && scope === 'campaign'));

const SYSTEM = `You choose reference notes for a creative team. The catalogue lists notes of an advertising knowledge base: id, [skill], the note's claim :: its idea in one sentence.
Given a task, pick the notes whose principle, method or case would most improve what the team makes for this task. Judge by meaning, not by shared words. Prefer notes the team can apply directly over general background. Answer with JSON only: {"ids": ["...", ...]}, best first.`;

// In the index's order, which only changes when the base does, so the cached catalogue stays valid between tasks.
export const catalogue = notes => notes.map(n => `${n.id} [${n.skill}] ${n.title} :: ${n.idea}`).join('\n');
export const userText = ({ query, what, slots, k, ctx = brandCtx() }) => {
  const mix = slots ? `\nAbout this mix of skills (skip a skill when nothing in it fits): ${Object.entries(slots).map(([s, n]) => `${s} ${n}`).join(', ')}.` : '';
  return `TASK (${ctx.core.name}, ${ctx.words.pitch_kb}):\n${String(query).slice(0, 4000)}\n\nWhat will be made: ${what}.${mix}\nPick ${k + 3} notes.`;
};

// The notes Claude picked, in its order: only notes it was shown, at most k. Throws when the call fails.
export async function pick(notes, { query, what, slots = null, k = 15, model = router.route('kb_pick', { asked: true }).model, timeoutMs = 20000, ctx = brandCtx() }) {
  if (modes.claude === 'demo') return [];   // no key: nothing picked, the caller uses word matching
  needKit(ctx);
  spend.guard('text');   // SpendCapError at the brand cap, before the call: the caller falls back to word matching
  const user = userText({ query, what, slots, k, ctx });
  const t0 = Date.now();
  const or = openrouter.on();   // through OpenRouter on its one model (lib/claude/openrouter.js)
  if (or) model = openrouter.model();
  const payload = { model, max_tokens: 4000, output_config: { effort: 'low' }, messages: [{ role: 'user', content: user }],
    system: [{ type: 'text', text: SYSTEM }, { type: 'text', text: `CATALOGUE\n${catalogue(notes)}`, cache_control: { type: 'ephemeral' } }] };
  const res = await fetch(or ? openrouter.ENDPOINT : 'https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(timeoutMs),
    headers: or ? openrouter.headers() : { 'x-api-key': config.claude.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(or ? openrouter.body(payload) : payload),
    }).catch(trace.onTimeout({ t0, task: 'kb_pick', model, prompt: user }));   // a timed-out call may be billed: written
  let d = await res.json().catch(() => ({}));
  if (or) d = openrouter.reply(d);
  if (!res.ok || (or && d.error)) throw new Error(`Claude (${model}): ${d.error?.message || `HTTP ${res.status}`}`);
  const text = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  // Logged as its own generation (task kb_pick), outside the caller's trace, so its citations stay the caller's.
  await trace.context({ task: 'kb_pick' }, async () => trace.record({ task: 'kb_pick', model, usage: d.usage, ms: Date.now() - t0, stop_reason: d.stop_reason, prompt: user, response: text }));
  // The ids are read from the answer as they come, so an answer that is not quite JSON still counts (on 20 Oct Sonnet
  // once wrote `[...].slice(0,18)` inside it). Only ids of notes it was shown survive.
  const byId = new Map(notes.map(n => [n.id, n]));
  const ids = text.match(/\b[A-Z]{3}-\d{3}\b/g) || [];
  return [...new Set(ids)].map(id => byId.get(id)).filter(Boolean).slice(0, k);
}
