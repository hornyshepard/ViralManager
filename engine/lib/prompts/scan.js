// The brand scan, said plainly (piece 3 of 5, 25 Nov 2026). REM collects the evidence (lib/brand-scan.js); this
// prompt writes the lines of "What we found" in words a brand's owner reads in a few seconds, and one or two sentences
// on how the brand gets customers today. Owner: vetto-brand.
// It runs without the brand's system prompt (shared.js SYSTEM), like lib/kb-pick.js: at the onboarding the brand has
// no kit yet, and these words describe what is public about it, not words in its voice. REM's analyst rules
// (vendor/rem/harness/guardrails.md, the evidence contract) go with it: no invented numbers or spend, a pixel is not
// an ad running, "likely" for an inference, and what could not be seen is unknown, never "they don't do it".
// Each line keeps its evidence ids next to it (lib/brand-scan.js found), so the words carry none.
import { config, modes } from '../config.js';
import * as trace from '../trace.js';
import * as spend from '../spend.js';
import * as openrouter from '../claude/openrouter.js';
import { parseJson } from '../claude/client.js';
import * as router from '../router.js';

export const TASK = 'scan_write';
export const LINE_WORDS = 25;
const VERDICT_MAX = 320, LINE_MAX = 220;

const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const evidenceText = (bundle, ids) => {
  const byId = new Map((bundle.evidence || []).map(e => [e.id, e]));
  return ids.slice(0, 3).map(id => byId.get(id)).filter(Boolean)
    .map(e => `    [${e.id}] ${clip(e.title, 160)}${e.data ? ` · ${clip(JSON.stringify(e.data), 360)}` : ''}`).join('\n');
};

// The words sent: the brand, the lines to rewrite with what REM saw and the evidence behind each, and what it could
// not see. guardrails: REM's evidence rules (vendor/rem/harness/guardrails.md), as they are. team: what the brand's team
// said after the scan (lib/brand-scan.js rewrite): { vetoed: { channels, people, posts, examples }, kept: [channels] };
// its findings are already out of the lines, and the words must not bring them back.
export function teamText(team) {
  const v = team?.vetoed || {};
  const out = [];
  if (v.channels?.length) out.push(`- Vetoed channels, not how this brand gets customers: ${v.channels.map(x => clip(x, 40)).join(', ')}`);
  if (v.people?.length) out.push(`- Vetoed people, not this brand's founders (strangers with a similar name): ${v.people.map(x => clip(x, 60)).join(', ')}`);
  if (v.posts) out.push(`- Vetoed posts and ads, not this brand's (${v.posts}), for example:\n${(v.examples || []).map(x => `    ${clip(x, 160)}`).join('\n')}`);
  if (team?.kept?.length) out.push(`- Confirmed by the team: ${team.kept.map(x => clip(x, 40)).join(', ')}`);
  return out.length ? `WHAT THE BRAND'S TEAM SAID AFTER THE SCAN (their word beats the scan's)\n${out.join('\n')}\nLeave out what they vetoed: do not count it, name it or build on it, even where the evidence above still shows it.\n\n` : '';
}
export function userText({ bundle, lines, guardrails = '', team = null }) {
  const unknowns = (bundle.unknowns || []).slice(0, 12).map(u => `- ${clip(u.channel, 40)}: ${clip(u.reason, 120)}`).join('\n');
  return `You read what a marketing scan found about one brand, from its public website, accounts and libraries, and say it plainly to the brand's owner during their first minutes in Vetto.

Brand: ${clip(bundle.brand, 80)} (${clip(bundle.target?.domain || bundle.target?.url || '', 120)})

LINES TO SAY PLAINLY (key · label · what the scan wrote · the evidence)
${lines.map(l => `- ${l.key} · ${l.label} · ${l.likely ? 'LIKELY, not confirmed · ' : ''}${clip(l.text, 300)}${l.evidence?.length ? `\n${evidenceText(bundle, l.evidence)}` : ''}`).join('\n')}

${teamText(team)}WHAT THE SCAN COULD NOT SEE
${unknowns || '- nothing listed'}

THE SCAN'S EVIDENCE RULES
${guardrails.trim()}
Here, write no evidence ids in the words: each line already carries its ids.

WRITE
- verdict: one or two sentences, at most 45 words, on how this brand seems to get customers today, from these lines only. If the lines show little, say that plainly.
- lines: for each key above, one sentence of at most ${LINE_WORDS} words, in everyday words a shop owner understands. Keep the real numbers. Say what a term means instead of using it: no "programmatic", "SEO", "GEO", "llms.txt", "pixel", "sitemap" unless explained in the same sentence. For a LIKELY line, say "likely" or "seems".
- unseen: one sentence on what could not be checked from outside, and that it is not the same as "they don't do it".
- English. No praise, no advice, no exclamation marks.

Answer as JSON only: {"verdict": "...", "lines": {"<key>": "..."}, "unseen": "..."}`;
}

// Only the keys asked for, short, plain text. A line Claude left out keeps the scan's own words (the caller's choice).
export function cleanScan(answer, keys) {
  const a = answer && typeof answer === 'object' ? answer : {};
  const lines = {};
  for (const k of keys) { const t = clip(a.lines?.[k], LINE_MAX); if (t) lines[k] = t; }
  return { verdict: clip(a.verdict, VERDICT_MAX), lines, unseen: clip(a.unseen, VERDICT_MAX) };
}

// No key: nothing is written, the lines keep the scan's own words.
export const DEMO = null;

// One call. Throws when it fails (the caller keeps the scan's own words). Logged as its own generation (task scan_write).
export async function writeScan({ bundle, lines, guardrails = '', team = null, model = router.route(TASK, { asked: true }).model, timeoutMs = 60000 }) {
  if (modes.claude === 'demo' || !lines.length) return DEMO;
  spend.guard('text');   // SpendCapError at the brand's cap, before the call
  const user = userText({ bundle, lines, guardrails, team });
  const or = openrouter.on();   // through OpenRouter on its one model (lib/claude/openrouter.js)
  if (or) model = openrouter.model();
  const payload = { model, max_tokens: 6000, output_config: { effort: 'low' }, messages: [{ role: 'user', content: user }] };
  const t0 = Date.now();
  const res = await fetch(or ? openrouter.ENDPOINT : 'https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(timeoutMs),
    headers: or ? openrouter.headers() : { 'x-api-key': config.claude.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(or ? openrouter.body(payload) : payload),
    }).catch(trace.onTimeout({ t0, task: TASK, model, prompt: user }));   // a timed-out call may be billed: written
  let d = await res.json().catch(() => ({}));
  if (or) d = openrouter.reply(d);
  if (!res.ok || (or && d.error)) throw new Error(`Claude (${model}): ${d.error?.message || `HTTP ${res.status}`}`);
  const text = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  await trace.context({ task: TASK }, async () => trace.record({ task: TASK, model, usage: d.usage, ms: Date.now() - t0, stop_reason: d.stop_reason, prompt: user, response: text }));
  return { ...cleanScan(parseJson(text), lines.map(l => l.key)), model };
}
