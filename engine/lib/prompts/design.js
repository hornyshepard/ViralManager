// The Design MCP's three judgement calls (7 Dec 2026, system/DESIGN-MCP.md; code in lib/design-engine.js): the review of
// one web page, the plan of changes, and the blind critic of the finished mock. Owner: vetto-brand.
// Like scan.js, they call the API without the brand's system prompt (shared.js SYSTEM): the person's brand may have no
// kit (a sign-up from the chat), and what they judge is the page given, not words in a brand's voice. Each call is
// recorded in the generation log (task design_review, design_plan, design_critic), which is what the brand's spend counts.
// Only the judgement is here. Everything that can be counted or computed is done in code (lib/design-engine.js): contrast,
// fonts, colours, sections kept, images, the viewport. The prompts are told so, and told not to repeat them.
//
// The gates of .agents/skills/brand-design that apply to a web page, adapted, and why the others are left out:
//   Gate 1 (brief: one job, for whom, where it lives)      kept: the person's answers are the brief; the page must do one job.
//   Gate 2 (anti-default: the refuse list, the five AI
//           looks, overused faces)                         kept, but only what the input shows, and the brand's own look is never a defect.
//   Gate 4 (craft: hierarchy, type scale, spacing, CTA)     kept for a page; the banner sizes and the identity sheet are left out.
//   Gate 7 checklist (eye order, small size, facts, copy)   kept; its contrast line is computed in code, not asked here.
//   Gate 3 (real examples from the design library)          left out: a team research feed, not something the engine can read for a stranger.
//   Gate 5 (materials and licences)                         left out: the mock uses the site's own images, from their original URLs.
//   Gate 6 (build in Figma)                                 left out: the mock is one HTML file the person's agent writes.
//   Gate 8 (the team's veto)                                left out: the person decides, after the plan.
// The blind critic is blind-critic.md for one piece: it sees the renders and the brief (what the page is for), never the
// findings or the plan.
import { config, modes } from '../config.js';
import * as trace from '../trace.js';
import * as spend from '../spend.js';
import * as openrouter from '../claude/openrouter.js';
import { parseJson } from '../claude/client.js';
import * as router from '../router.js';

export const TASKS = { review: 'design_review', plan: 'design_plan', critic: 'design_critic' };
export const GATES = ['brief', 'anti-default', 'craft', 'checklist'];
export const SEVERITIES = ['high', 'medium', 'low'];
export const VERDICTS = ['pass', 'revise', 'fail'];

export const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// What the person said in the question form, as lines: the questions' own words with the picked labels.
export function answersText(answers, questions) {
  const lines = [];
  for (const q of questions) {
    const a = answers?.[q.key];
    if (!a) continue;
    const picked = (a.pick || []).map(v => q.options.find(o => o.value === v)?.label || v);
    const text = [...picked, a.text ? `"${clip(a.text, 200)}"` : ''].filter(Boolean).join('; ');
    if (text) lines.push(`- ${q.q} ${text}`);
  }
  return lines.length ? lines.join('\n') : '- the person answered nothing';
}

const tokenText = tokens => [
  `colours: ${tokens.colours.map(c => `${c.value}${c.role ? ` (${c.role})` : ''}${c.uses ? ` x${c.uses}` : ''}`).join(', ') || 'none given'}`,
  `fonts: ${tokens.fonts.map(f => `${f.family}${f.role ? ` (${f.role})` : ''}${f.weights ? ` ${f.weights.join('/')}` : ''}`).join(', ') || 'none given'}`,
  `spacing px: ${tokens.spacing.join(', ') || 'none given'}`,
  `radii px: ${tokens.radii.join(', ') || 'none given'}`,
].join('\n');

const sectionText = s => [
  `[${s.id}]${s.kind ? ` ${s.kind}` : ''}${s.box ? ` (y ${Math.round(s.box.y)}, ${Math.round(s.box.width)}x${Math.round(s.box.height)})` : ''}`,
  s.heading ? `  heading: "${clip(s.heading, 200)}"` : '',
  s.text ? `  text: "${clip(s.text, 700)}"` : '',
  s.ctas?.length ? `  buttons and links: ${s.ctas.map(c => `"${clip(c.label, 60)}"`).join(', ')}` : '',
  s.images?.length ? `  images: ${s.images.length}${s.images.some(i => i.alt) ? `, alt: ${s.images.filter(i => i.alt).map(i => `"${clip(i.alt, 60)}"`).join(', ')}` : ''}` : '',
].filter(Boolean).join('\n');

export const pageText = input => `PAGE ${input.url} (read at ${input.viewport.width}x${input.viewport.height})

TOKENS, as the page renders them
${tokenText(input.tokens)}

SECTIONS, top to bottom
${input.sections.map(sectionText).join('\n')}`;

// ---------------------------------------------------------------- review
export function reviewText({ input, questions }) {
  const shots = input.screenshots.map((s, i) => `image ${i + 1}: ${s.section ? `section ${s.section}` : 'the whole page'}`).join('; ');
  return `You are Vetto's design reviewer. You judge one web page from what a person's agent read from it, and from screenshots. You find what is wrong with its design, with proof.

${pageText(input)}

${shots ? `SCREENSHOTS, in the order of the images attached: ${shots}\n\n` : ''}WHAT THE PERSON SAID
${answersText(input.answers, questions)}

THE GATES THAT APPLY (give each finding one gate)
- brief: does the page do the one job the person named, and for the person it is for? In two seconds a stranger should know what it is, for whom, and the one action. Is the first screen saying it? Are the claims backed (a number, a name, a proof near the claim)?
- anti-default: what looks templated. Only what the input shows: a row of same-size icon cards, a small uppercase label above every heading, gradient text, emoji used as icons, a system font as the display face, an overused face (Inter, Roboto, Open Sans, Lato, Montserrat, Arial, Helvetica) chosen by habit, copy like "streamline, empower, supercharge, next-generation, world-class". The brand's own look (its colours and fonts) is never a defect.
- craft: eye order and hierarchy (headline, then proof, then the action), the step between heading and body sizes, spacing that follows one scale (the spacing tokens), the action's prominence, what breaks on a phone.
- checklist: the one job and the eye order as a stranger sees them, the page at thumbnail and phone size, facts and copy.

LEFT TO CODE, so do not report them: contrast between text and background, more than three font families, too many colours, whether a section is missing.

RULES OF EVIDENCE
- Every finding names the section it is about: one id from SECTIONS above, or "page" when it concerns the whole page.
- Every finding gives evidence, a list of what proves it, each item one of: a section id as written above; a colour or font from TOKENS as written; words quoted exactly from the page; or "screenshot:<section id>" (or "screenshot:page") when a screenshot shows it.
- A finding with no evidence from this input is dropped. Never invent copy, numbers or sections. What you cannot see, you do not report.

WRITE
- summary: two sentences, at most 50 words, the page's biggest design problem and what is good enough to keep. Plain words.
- findings: at most 10, worst first. issue: one sentence, at most 35 words, plain words a shop owner follows, saying what is wrong and what it costs the visitor. severity: high (the page fails its job), medium, or low. No praise, no exclamation marks. English.

Answer as JSON only: {"summary": "...", "findings": [{"gate": "brief|anti-default|craft|checklist", "section": "<id or page>", "issue": "...", "severity": "high|medium|low", "evidence": ["..."]}]}`;
}

// ---------------------------------------------------------------- plan
export function planText({ input, findings, questions, look, request, last }) {
  return `You are Vetto's design planner. From the findings of a review of one web page, you write the changes a person's agent will make to the page, in one HTML mock. The agent writes the HTML; you decide what it does, and why.

${pageText(input)}

WHAT THE PERSON SAID
${answersText(input.answers, questions)}

FINDINGS OF THE REVIEW (id · gate · section · severity · issue · evidence)
${findings.map(f => `- ${f.id} · ${f.gate} · ${f.section} · ${f.severity} · ${clip(f.issue, 300)} · ${f.evidence.map(e => clip(e, 80)).join(' | ')}`).join('\n')}
${last ? `\nTHE LAST PLAN, which the mock follows now\n${last.changes.map(c => `- ${c.finding} · ${c.section} · ${clip(c.change, 200)}`).join('\n')}\n` : ''}${request ? `\nTHE PERSON'S CHANGE REQUEST, for the mock they have seen (their word beats the findings)\n"${clip(request, 600)}"\n` : ''}
THE LOOK: ${look === 'bold'
    ? 'bold. Propose a new look: new colours and fonts that fit what the person said, each with the reason in "why". Still keep every section and every real image of the page.'
    : 'keep. The brand\'s own look stays: its colours and fonts from the tokens above. Fix layout, message and hierarchy only. Do not propose new colours or fonts.'}

WRITE
- changes: each one ties to a finding by its id${request ? ', or cites "request" when it answers the person\'s request' : ''}. section: the section id it changes (or "page"). change: what to do, concretely, in one or two sentences an HTML writer can follow (sizes, order, wording, what goes first). why: one sentence. No change without a finding${request ? ' or the request' : ''}. At most 12.
- keep: up to 6 things to leave as they are, quoted or named from the page (the brand's colours, a strong headline).
- tokens: ${look === 'bold'
    ? 'the colours ({"value": "#rrggbb", "role": "text|background|accent|border|other", "why": "..."}) and fonts ({"family": "...", "role": "heading|body|other", "why": "..."}) of the new look, at most 8 colours and 3 fonts, fonts that Google Fonts or the system has.'
    : 'leave "colours" and "fonts" as empty lists: the code puts the page\'s own in.'}
- English, plain words, no praise.

Answer as JSON only: {"changes": [{"finding": "<finding id${request ? ' or request' : ''}>", "section": "<id or page>", "change": "...", "why": "..."}], "keep": ["..."], "tokens": {"colours": [], "fonts": []}}`;
}

// ---------------------------------------------------------------- the blind critic
// blind-critic.md for one piece, rendered at two sizes. It has not seen the findings or the plan.
export function criticText({ input, questions }) {
  return `You are a senior creative director judging one web page design, blind. You do not know who made it or how; judge only what you see.

The brief: the page is ${input.url}. What the person said about it:
${answersText(input.answers, questions)}

Two images follow: the page at 1440 px wide (a desktop screen), then at 390 px wide (a phone). Look closely at each, then imagine a real visitor on that screen.

Score 1-5 on:
1. one_job: in two seconds, do I get what this is, for whom, and the one action?
2. audience: does it speak to the people in the brief, from their side?
3. idea: is there a real idea, specific to this business, or could it be any business's page?
4. not_templated: does it look authored, or like a generic template or a typical AI-made page?
5. craft: type and hierarchy, spacing, legibility at both sizes, picture quality, nothing broken or empty.
6. phone: does the phone render keep the order and the action, with nothing cut off or crammed?

Then give the verdict: "pass" (a team could ship it after small edits), "revise" (a real weakness a designer would fix first), "fail" (broken, empty, unreadable, or off the brief).
Be honest and specific; do not hedge. notes: at most 80 words, the single biggest weakness and the fix. English, no praise padding.

Answer as JSON only: {"scores": {"one_job": 1, "audience": 1, "idea": 1, "not_templated": 1, "craft": 1, "phone": 1}, "verdict": "pass|revise|fail", "notes": "..."}`;
}

// ---------------------------------------------------------------- the demo answers (no Claude key)
// Written from the input alone, so a demo gives the same words for the same page, with evidence that exists.
export function demoReview(input) {
  const s0 = input.sections[0];
  const findings = [];
  const hero = input.sections.find(s => s.kind === 'hero') || s0;
  if (!hero.ctas?.length) {
    findings.push({ gate: 'brief', section: hero.id, issue: 'The first screen gives the visitor no action to take.', severity: 'high', evidence: [hero.id] });
  } else if (hero.ctas.length > 2) {
    findings.push({ gate: 'brief', section: hero.id, issue: 'The first screen offers several actions, so none stands out.', severity: 'medium', evidence: [hero.id, hero.ctas[0].label] });
  }
  const long = input.sections.find(s => (s.text || '').length > 600);
  if (long) findings.push({ gate: 'craft', section: long.id, issue: 'One block holds too much text to read at a glance.', severity: 'medium', evidence: [long.id] });
  if (!findings.length) {
    findings.push({ gate: 'craft', section: hero.id, issue: 'The headline is the first thing read: check it names the one thing to do.',
      severity: 'low', evidence: [hero.heading ? hero.heading : hero.id] });
  }
  return { summary: 'Demo review: written from the page given, without Claude.', findings };
}

export function demoPlan({ input, findings, look, request }) {
  const changes = findings.slice(0, 8).map(f => ({ finding: f.id, section: f.section, change: `Fix this first: ${clip(f.issue, 160)}`, why: 'The review found it.' }));
  if (request) changes.push({ finding: 'request', section: 'page', change: `Do what the person asked: ${clip(request, 160)}`, why: 'The person asked for it.' });
  return { changes, keep: input.sections.filter(s => s.heading).slice(0, 2).map(s => s.heading),
    tokens: look === 'bold'
      ? { colours: [{ value: '#ff5a36', role: 'accent', why: 'A strong accent for the one action.' }], fonts: [{ family: 'Georgia', role: 'heading', why: 'A warm serif both systems have.' }] }
      : { colours: [], fonts: [] } };
}

export const demoCritic = () => ({ scores: { one_job: 3, audience: 3, idea: 3, not_templated: 3, craft: 3, phone: 3 }, verdict: 'revise', notes: 'Demo critic: no model looked at this render.' });

// ---------------------------------------------------------------- the call
// One call, with the images if any. Throws when it fails (status 502: the engine could not get an answer). The brand's cap
// is checked before it is sent. Logged as its own generation, which is what the brand's spend counts (lib/spend.js).
async function call({ task, user, images = [], effort = 'medium', maxTokens = 6000, model = router.route(task, { asked: true }).model, timeoutMs = 120000 }) {
  spend.guard('text');   // SpendCapError at the brand's cap, before the call
  const or = openrouter.on();
  if (or) model = openrouter.model();
  const content = images.length
    ? [...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.media_type, data: i.data } })), { type: 'text', text: user }]
    : user;
  const payload = { model, max_tokens: maxTokens, output_config: { effort }, messages: [{ role: 'user', content }] };
  const t0 = Date.now();
  const fail = m => Object.assign(new Error(m), { status: 502 });
  let res;
  try {
    res = await fetch(or ? openrouter.ENDPOINT : 'https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(timeoutMs),
      headers: or ? openrouter.headers() : { 'x-api-key': config.claude.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify(or ? openrouter.body(payload) : payload),
    });
  } catch (e) {
    if (e.name === 'TimeoutError') trace.billedFailure({ task, model, prompt: user, images: images.length, ms: Date.now() - t0, error: 'no answer in time' });   // it may be billed
    throw fail(`Claude: ${e.name === 'TimeoutError' ? 'no answer in time' : e.message}`);
  }
  let d = await res.json().catch(() => ({}));
  if (or) d = openrouter.reply(d);
  if (!res.ok || (or && d.error)) throw fail(`Claude (${model}): ${d.error?.message || `HTTP ${res.status}`}`);
  const text = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const id = trace.record({ task, model, usage: d.usage, ms: Date.now() - t0, stop_reason: d.stop_reason, prompt: user, response: text, images: images.length });
  try { return parseJson(text); } catch (e) { trace.fail(id, e.message); throw fail(e.message); }
}

// In demo mode each returns the demo answer, with no call and no spend.
export const askReview = ({ input, questions, images }) => (modes.claude === 'demo' ? demoReview(input)
  : call({ task: TASKS.review, user: reviewText({ input, questions }), images }));
export const askPlan = args => (modes.claude === 'demo' ? demoPlan(args) : call({ task: TASKS.plan, user: planText(args) }));
export const askCritic = ({ input, questions, images }) => (modes.claude === 'demo' ? demoCritic()
  : call({ task: TASKS.critic, user: criticText({ input, questions }), images, effort: 'low', maxTokens: 3000 }));
