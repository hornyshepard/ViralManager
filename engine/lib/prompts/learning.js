// The learning jobs' one prompt: rank a set of options by their chance of beating the account's rolling median views at
// 7 days, with one reason each and the anatomy labels of each (lib/learning/predict.js). It is not in the lib/claude.js
// facade: callers import it from here. Brand facts come only from the kit (brandCtx()); the system prompt is ask()'s.
import { modes } from '../config.js';
import { ask } from '../claude/client.js';
import { brandCtx } from '../brand-kit-store.js';
import * as anatomy from '../anatomy.js';

export const RANK_MODEL = 'anthropic/claude-haiku-5.5';

const DEFAULT_INSTRUCTION = `For each option, give p: the chance (0 to 1) that it beats this account's rolling median views at 7 days.
Judge it as a viewer scrolling past would: the first second, the angle, the shape. Give one plain sentence of reason for each.
Label each option with the values below that fit it best.`;

const values = dim => Object.keys(anatomy.DIMENSIONS[dim].values).join(' | ');

// The prompt text. options: [{key, what}]. memory: learned preferences, '' adds nothing. version: a competing prompt
// version ({text}) whose text replaces the default instruction.
export function rankPrompt({ options, memory = '', rubricNote = '', version = null, ctx = brandCtx() }) {
  const brand = [ctx?.identity?.everyday_name, ctx?.words?.descriptor].filter(Boolean).join(', ');
  const who = ctx?.audience?.primary ? `\nAudience: ${ctx.audience.primary}.` : '';
  return `Rank today's options for ${brand || 'this brand'}.${who}

${(version?.text || DEFAULT_INSTRUCTION).trim()}
${memory ? `\nWhat this team has preferred before (preferences, not rules):\n${memory.trim()}\n` : ''}${rubricNote ? `\n${rubricNote.trim()}\n` : ''}
Labels:
- hook_type: ${values('hook_type')}
- angle_type: ${values('angle_type')}
- framework: ${values('framework')}
- format: a few words

Options:
${options.map(o => `[${o.key}] ${String(o.what || '').replace(/\s+/g, ' ').trim()}`).join('\n')}

Answer with JSON only:
{"options":[{"key":<the key in brackets>,"p":<0 to 1>,"reason":"<one sentence>","features":{"hook_type":"","angle_type":"","framework":"","format":""}}]}`;
}

// The model's answer, or the demo answer (every option 0.5, marked) in demo mode.
export async function rankAsk({ options, memory = '', rubricNote = '', version = null }) {
  if (modes.claude === 'demo') {
    return { demo: true, options: options.map(o => ({ key: o.key, p: 0.5, reason: '[demo] no model in demo mode', features: {} })) };
  }
  return ask(rankPrompt({ options, memory, rubricNote, version }), { task: 'learning_rank', routeModel: RANK_MODEL, maxTokens: 2000, timeoutMs: 60000 });
}
