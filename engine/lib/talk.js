// Vetto talks before it draws (8 Dec 2026, his note after "make me a logo" drew 11 video steps; the 38-question
// interview, research/calls/prosus-nv-15/raspunsuri-transcript.txt [07:06], [13:25], [15:15], [22:56], [24:09], [26:30]).
// A request on Start is no longer a plan at once. Vetto talks with the person first, like a chat:
//   1. it reads what is asked: what to make, for which goal, for whom;
//   2. it looks in what it already knows (the almanac's cards, the brand's goals, the way of working the brand picked,
//      the plans made before) and says so, so it never asks again what it has;
//   3. it asks only what is missing, one question at a time, with answers to tap; or says plainly what it does not make;
//   4. once it knows enough, it recommends 1 or 2 ways of working, the best first, each with why, its steps, its stops
//      for the person and what it would cost;
//   5. only after the person picks a way does it draw the plan's steps (lib/flows.js createPlan).
// Two ways to think: Claude (one small call each turn, under the brand's cap, when Vetto has a key) or plain words (no
// model, free: the format words of lib/flows.js and two fixed ways). The answer says which ("by"). The same talk runs
// from the page (/flows/talk/:id) and from the API and the MCP (POST /api/v1/talks, vetto_talk, vetto_pick_way).
import { db, one, run, json } from './db.js';
import { B } from './brand-context.js';
import { modes } from './config.js';
import * as almanac from './almanac.js';
import * as goals from './goals.js';
import * as intake from './intake.js';
import * as flows from './flows.js';
import { ask as claude } from './claude/client.js';
import * as decisions from './decisions.js';

db.exec(`CREATE TABLE IF NOT EXISTS talks (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id), user_id INTEGER,
  messages TEXT NOT NULL DEFAULT '[]', reply TEXT, status TEXT NOT NULL DEFAULT 'talking', flow_id INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

export const TURNS_MAX = 12;        // messages from the person in one talk
export const QUESTIONS_MAX = 3;     // after three questions Vetto recommends, saying what it assumed
export const STEPS_MAX = 16;
export const TALK_USD = 0.03;       // one turn with Claude: a short prompt, a short answer (about; the log has the exact)
const KINDS = ['ask', 'cannot', 'ways'];
const STATUS = { ask: 'talking', cannot: 'talking', ways: 'ready' };

const clip = (v, n) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const arr = v => (Array.isArray(v) ? v : []);
const r2 = x => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- what Vetto already knows
// The cards that answer this request, the strategy cards (what the brand is, its goals), the main goal, the way of
// working the brand picked at its onboarding, and the plans made before. Read only, nothing paid.
export function known(text) {
  const safe = (fn, d) => { try { return fn(); } catch { return d; } };
  const found = safe(() => almanac.search(text, { limit: 6 }), []);
  const strategy = safe(() => almanac.chapters().find(c => c.key === 'strategy')?.cards || [], []);
  const goal = safe(() => (goals.main() ? goals.sentence() : null), null);
  // the goal is said once, from Goals: its almanac card says the same
  const seen = new Set(), cards = [];
  for (const c of [...found, ...strategy]) if (c && !seen.has(c.id) && !(goal && /goal/i.test(c.id)) && cards.length < 10) { seen.add(c.id); cards.push(c); }
  const feelings = safe(() => almanac.chapters().filter(c => ['people', 'culture'].includes(c.key)).reduce((t, c) => t + c.cards.length, 0), 0);
  const picked = safe(() => intake.wayOf(B()), null), wayKey = typeof picked === 'string' ? picked : picked?.key;
  const plans = safe(() => flows.list().slice(0, 5).map(f => f.name), []);
  return { cards, feelings, goal: goal || null, way: wayKey && intake.WAYS[wayKey] ? { key: wayKey, ...intake.WAYS[wayKey] } : null, plans };
}
const sourceOf = c => c.source?.label || c.chapter_label || almanac.chapterLabel(c.chapter);
const cardLine = c => ({ text: clip(`${c.title}${c.text ? `: ${c.text}` : (c.items?.length ? `: ${c.items.slice(0, 3).join('; ')}` : '')}`, 220), source: sourceOf(c), card: c.id });

// What the person said so far, as one text (the words way reads it whole: "a campaign" then "Carousels" = carousels).
const saidOf = messages => messages.filter(m => m.who === 'person').map(m => m.text).join('\n');
const questionsAsked = messages => messages.filter(m => m.who === 'vetto' && m.kind === 'ask').length;

// ---------------------------------------------------------------- a way of working: its steps, checked
// Steps only from the catalog, one start at the top, nothing posted without a yes before it, at most STEPS_MAX.
export function cleanSteps(kinds) {
  const out = [];
  for (const k of arr(kinds)) {
    const c = flows.kindOf(k);
    if (!c || (c.start && out.length) || out.at(-1) === k) continue;
    if (k === 'post_queue' && !out.includes('pick_approve')) out.push('pick_approve');
    out.push(k);
  }
  if (!out.length || !flows.kindOf(out[0]).start) out.unshift('start_chat');
  return out.slice(0, STEPS_MAX);
}
const makes = kinds => kinds.filter(k => flows.kindOf(k).group === 'make');
export function wayOut(w, i, count) {
  const steps = cleanSteps(w.steps);
  const n = Math.min(Math.max(Math.round(Number(w.count) || count || 3), 1), 10);
  const usd = steps.reduce((s, k) => { const c = flows.kindOf(k); return s + (c.usd ? c.usd * (c.once ? 1 : n) : 0); }, 0);
  return { key: String(w.key || `way${i + 1}`).replace(/[^\w-]/g, '').slice(0, 24) || `way${i + 1}`, name: clip(w.name, 80) || `Way ${i + 1}`,
    why: clip(w.why, 400), count: n, steps, labels: steps.map(k => flows.kindOf(k).label),
    picks: steps.filter(k => flows.kindOf(k).pick).length, usd: r2(usd) };
}

// ---------------------------------------------------------------- thinking by plain words (no model, free)
const FORMAT_OPTIONS = Object.values(flows.FORMAT_LABELS);
const CANNOT_QUESTION = 'Do you want posts about it instead: videos, carousels, statics or character clips?';
function byWords(messages, k) {
  const said = saidOf(messages);
  // after QUESTIONS_MAX questions Vetto stops asking: it recommends videos and says it assumed so (eval T40)
  const tired = questionsAsked(messages) >= QUESTIONS_MAX;
  const read = flows.readAsk(said), a = !read.format && !read.notMade && tired ? { ...read, format: 'make_video', assumed: true } : read;
  const have = [...(k.goal ? [{ text: k.goal, source: 'Goals' }] : []), ...k.cards.slice(0, 4).map(cardLine)];
  if (!a.format) {
    return a.notMade
      ? { kind: 'cannot', understood: `You want ${a.notMade}.`, have, missing: [],
        say: `Vetto does not make ${a.notMade} yet. It makes videos, carousels, statics and character clips.`,
        question: CANNOT_QUESTION, options: FORMAT_OPTIONS, ways: [] }
      : { kind: 'ask', understood: 'You want something made, but not yet which pieces.', have, missing: ['which pieces'],
        say: 'Before I draw anything I need to know what to make.', question: 'What should Vetto make for this: videos, carousels, statics or character clips?',
        options: FORMAT_OPTIONS, ways: [] };
  }
  const label = flows.FORMAT_LABELS[a.format].toLowerCase();
  const feeling = { key: 'from_feeling', name: a.fromSave ? 'From the post you saved' : 'From what the audience feels',
    why: a.fromSave ? 'Starts from the post you sent: Vetto reads it, you pick the pain point and the idea.'
      : k.feelings ? 'Starts from the problems your audience keeps coming back to, so the pieces answer something real. You pick the pain point and the idea.'
        : 'Starts from what your audience feels. Vetto has nothing saved about that yet, so that step will say so and you write the pain point.',
    steps: flows.stepsFor(said) };
  const straight = { key: 'straight', name: 'Straight to the pieces', why: 'Fastest: you already know what to say. Vetto writes ideas from your words, you pick one, then the script and the pieces.',
    steps: ['start_chat', 'brand_check', a.campaign ? 'plan_brief' : null, 'plan_ideas', 'pick_idea', 'plan_script', a.format, 'pick_approve', 'post_queue', 'measure_numbers', a.ads ? 'measure_boost' : null].filter(Boolean) };
  const ways = (k.feelings || a.fromSave ? [feeling, straight] : [straight, feeling]).map((w, i) => wayOut(w, i, a.count));
  return { kind: 'ways', understood: `${a.count} ${label}${a.campaign ? ' as a campaign' : ''}${a.ads ? ', with ads' : ''}.`, have, missing: [],
    say: `${a.assumed ? `I assumed ${label}, the format most posts are: say so if you meant something else. ` : ''}Two ways to make it. Pick one and I draw its steps; you can change any step after.`,
    question: null, options: [], ways };
}

// ---------------------------------------------------------------- thinking with Claude
const catalogText = () => Object.entries(flows.CATALOG).map(([k, c]) => `${k}: ${c.label} (${c.sub})${c.pick ? ' [stops for the person]' : ''}${c.usd ? ` [costs ~${c.usd} USD${c.once ? '' : ' each'}]` : ''}`).join('\n');
export function prompt(messages, k) {
  const talk = messages.map(m => `${m.who === 'person' ? 'PERSON' : 'VETTO'}: ${m.text}`).join('\n');
  const cards = k.cards.map(c => `[${c.id}] ${cardLine(c).text} (source: ${sourceOf(c)})`).join('\n') || '(no cards yet)';
  return `You are Vetto, talking with a person on the brand's Start page before anything is made. Your job in this turn:
read what they ask, check what Vetto already knows, and either ask the ONE thing still missing, say plainly what Vetto
does not make, or recommend 1 or 2 ways of working. You never draw or make anything in this turn.

What Vetto already knows about the brand (never ask what this answers; cite the card ids you use):
${cards}
Main goal: ${k.goal || 'none set yet'}
Way of working the brand picked at onboarding (background only: never offer it unless they ask about it): ${k.way ? `${k.way.label}: ${k.way.line}` : 'none'}
Audience feelings saved: ${k.feelings ? `${k.feelings} cards` : 'none yet'}
Plans made before: ${k.plans.join('; ') || 'none'}

What Vetto makes, as steps of a plan (use only these keys, in the order they run):
${catalogText()}
Vetto does not make logos, visual identities, websites, apps, merch or packaging.

The conversation so far:
${talk}

Rules:
- Unsure means ask, never guess. Ask about what changes the plan: what to make, for which goal or audience, how many,
  organic or with ads. One question per turn, with 2 to 5 short answers to tap. Vetto has asked ${questionsAsked(messages)} of
  at most ${QUESTIONS_MAX} questions: at ${QUESTIONS_MAX}, recommend and say what you assumed.
- For something Vetto does not make (kind "cannot"): one short sentence naming only the thing they asked for (not the
  whole list), then ask whether they want pieces Vetto makes ABOUT that same thing (e.g. a logo: posts or a reel that
  show the brand's look). The question and 2 to 5 options are required. Never offer work unrelated to what they asked.
- A way of working: a name, why it fits THIS brand (its goal, its cards), the steps (catalog keys, one start step first,
  pick_approve before post_queue), and how many pieces. The best way first. Two ways only when they really differ.
- Speak to the person as "you", in the language they write in, short and plain, no marketing words. "understood" too:
  "You want …", never "They want …".

Answer only JSON:
{"kind":"ask|cannot|ways","understood":"what they want, one sentence","have":[{"text":"what Vetto knows that matters here","card":"card id or null"}],
"missing":["what is still unknown"],"say":"what Vetto says, 1-2 sentences","question":"the one question, or null","options":["short answers"],
"ways":[{"key":"short_key","name":"…","why":"…","count":3,"steps":["start_chat","…"]}]}`;
}
function cleanClaude(raw, messages, k) {
  const said = saidOf(messages), count = flows.readAsk(said).count;
  const kind = KINDS.includes(raw?.kind) ? raw.kind : null;
  if (!kind) return null;
  const byId = new Map(k.cards.map(c => [c.id, c]));
  const have = arr(raw.have).slice(0, 6).map(h => {
    const c = byId.get(String(h?.card || ''));
    return { text: clip(h?.text, 220), source: c ? sourceOf(c) : (k.goal && /goal/i.test(h?.text || '') ? 'Goals' : 'What Vetto knows'), card: c?.id || null };
  }).filter(h => h.text);
  const ways = kind === 'ways' ? arr(raw.ways).slice(0, 2).map((w, i) => wayOut(w, i, count)).filter(w => makes(w.steps).length) : [];
  if (kind === 'ways' && !ways.length) return null;
  // a "cannot" or an ask is never a dead end (8 Dec 2026, staging: "make me a logo" got no question and no taps):
  // without its own question and taps, a "cannot" gets the plain one
  let question = kind === 'ways' ? null : clip(raw.question, 300) || null;
  let options = kind === 'ways' ? [] : arr(raw.options).slice(0, 5).map(o => clip(o, 60)).filter(Boolean);
  if (kind === 'ask' && !question) return null;
  if (kind === 'cannot' && (!question || !options.length)) { question = CANNOT_QUESTION; options = FORMAT_OPTIONS; }
  return { kind, understood: clip(raw.understood, 300).replace(/^(they|the (person|user|client)) wants?\b/i, 'You want'), have, missing: arr(raw.missing).slice(0, 5).map(m => clip(m, 120)).filter(Boolean),
    say: clip(raw.say, 500), question, options, ways };
}

// One turn of thinking. by: 'auto' (Claude when Vetto has a key, else words) or 'words'.
export async function think(messages, { by = 'auto' } = {}) {
  const k = known(saidOf(messages));
  if (by !== 'words' && modes.claude === 'real') {
    try {
      const r = cleanClaude(await claude(prompt(messages, k), { task: 'talk', effort: 'low', maxTokens: 2000, timeoutMs: 90000 }), messages, k);
      if (r && !(r.kind === 'ask' && questionsAsked(messages) >= QUESTIONS_MAX)) return { ...r, by: 'claude' };
      if (r) return { ...byWords(messages, k), by: 'words', note: `After ${QUESTIONS_MAX} questions Vetto recommends instead of asking again.` };
      return { ...byWords(messages, k), by: 'words', note: 'Claude\'s answer could not be used, so Vetto read this by plain words.' };
    } catch (e) {
      return { ...byWords(messages, k), by: 'words', note: `Vetto read this by plain words: ${clip(e.message, 200)}` };
    }
  }
  return { ...byWords(messages, k), by: 'words' };
}

// ---------------------------------------------------------------- the talk, kept
const out = t => t && { ...t, messages: json(t.messages, []), reply: json(t.reply, null) };
export const get = id => out(one('SELECT * FROM talks WHERE id = ? AND brand_id = ?', Number(id), B()));

// The person says something (a first ask, an answer, a tapped option): Vetto thinks and answers. A new talk when id is
// null. A talk whose plan was drawn is closed: a new ask starts a new talk.
export async function say(id, text, { userId = null, by = 'auto' } = {}) {
  const words = clip(text, flows.ASK_MAX);
  if (!words) throw new Error('Write what you want first.');
  let t = id ? get(id) : null;
  if (id && !t) throw Object.assign(new Error('That talk is gone.'), { status: 404 });
  if (t?.status === 'made') throw new Error('This talk already has its plan. Start a new one on Start.');
  const messages = [...(t?.messages || []), { who: 'person', text: words, at: new Date().toISOString() }];
  if (messages.filter(m => m.who === 'person').length > TURNS_MAX) throw new Error('This talk is long enough. Pick a way, or start again on Start.');
  const reply = await think(messages, { by });
  messages.push({ who: 'vetto', kind: reply.kind, text: [reply.say, reply.question].filter(Boolean).join(' '), at: new Date().toISOString() });
  if (!t) {
    const r = run('INSERT INTO talks (brand_id, user_id, messages, reply, status) VALUES (?, ?, ?, ?, ?)', B(), userId, JSON.stringify(messages), JSON.stringify(reply), STATUS[reply.kind]);
    return get(r.lastInsertRowid);
  }
  run('UPDATE talks SET messages = ?, reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(messages), JSON.stringify(reply), STATUS[reply.kind], t.id, B());
  return get(t.id);
}

// The person picks a way: only now are the steps drawn, as a plan. The pick is kept in the talk.
export function pick(id, key, { userId = null } = {}) {
  const t = get(id);
  if (!t) throw Object.assign(new Error('That talk is gone.'), { status: 404 });
  if (t.status === 'made' && t.flow_id) return { talk: t, flow: flows.get(t.flow_id) };
  const way = arr(t.reply?.ways).find(w => w.key === String(key));
  if (!way) throw new Error('Pick one of the ways Vetto proposed.');
  const said = saidOf(t.messages);
  const f = flows.createPlan({ name: flows.nameFor(t.messages.find(m => m.who === 'person')?.text || said), ask: said, kinds: way.steps, count: way.count, userId });
  const messages = [...t.messages, { who: 'person', text: `I pick: ${way.name}`, at: new Date().toISOString(), way: way.key }];
  // the person's pick, in the one decision log (lib/decisions.js), like the way picked at onboarding
  decisions.record({ about: 'way', kind: 'talk_way', subject: { type: 'talk', id: t.id }, what: `${way.name}: ${way.count} pieces, ${way.steps.length} steps`, verdict: 'yes', userId, origin: `talk:${t.id}:${way.key}` });
  run(`UPDATE talks SET messages = ?, status = 'made', flow_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(messages), f.id, t.id, B());
  return { talk: get(t.id), flow: f };
}

// What the API and the MCP answer: the talk in plain fields.
export const view = t => t && { id: t.id, status: t.status, flow_id: t.flow_id || null, by: t.reply?.by || null, note: t.reply?.note || null,
  kind: t.reply?.kind || null, understood: t.reply?.understood || '', have: t.reply?.have || [], missing: t.reply?.missing || [],
  says: t.reply?.say || '', question: t.reply?.question || null, options: t.reply?.options || [],
  ways: (t.reply?.ways || []).map(w => ({ key: w.key, name: w.name, why: w.why, pieces: w.count, steps: w.labels, stops_for_you: w.picks, usd: w.usd })),
  messages: t.messages.map(m => ({ who: m.who, text: m.text })) };
