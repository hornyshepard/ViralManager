// Vetto light (13 Nov 2026, prototype): a second way to use Vetto, next to the deep app. A flow is a chain of steps on a
// canvas, like ManyChat's flow builder: it runs step by step (research → you pick a pain point → … → content), stops
// where a person must pick (and emails them), stops again before anything that costs money, and goes on after a yes.
// Three ways in (13 Nov 2026): Chat (say what you want, Vetto draws the flow), From scratch (an empty plan, no step),
// Advanced (the app as it is today).
//
// The model takes the ideas of ngx-vflow and React Flow (studied in external/, nothing copied):
//   node = { id, kind, x, y, state, out, note }   kind: a step of CATALOG; x, y: its place on the canvas
//   edge = { id, from, to }                        always from a step's output to another step's input, never a loop
//   state: idle · done · waiting (a person picks) · cost (a yes for money) · skipped
//
// Prototype honesty: the steps do not call Claude or a paid model yet. Research reads what Vetto already has (Feelings,
// saves, the ads library) or says it has nothing; the other steps write a draft from the flow's own words; a paid step
// stops at its cost and, after the yes, points to the place in the deep app where the piece is made today.
import { db, one, all, run, json, addColumn } from './db.js';
import { send } from './mail.js';
import { B } from './brand-context.js';

db.exec(`CREATE TABLE IF NOT EXISTS flows (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, ask TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT 'scratch',
  nodes TEXT NOT NULL DEFAULT '[]', edges TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'draft',
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT,
  brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id)
)`);

// A space's rules (Mercury OS: nothing reaches you inside a space unless its rules say so). email: Vetto emails the
// person when a step waits for them (on by default).
addColumn('flows', 'rules', "TEXT NOT NULL DEFAULT '{}'");
// How many pieces a plan makes (8 Dec 2026): set by the way the person picked in the talk (lib/talk.js); an older plan
// reads it from its ask.
addColumn('flows', 'count', 'INTEGER');
export const RULE_DEFAULTS = { email: true };

export const NAME_MAX = 80;
export const ASK_MAX = 600;
export const NODES_MAX = 40;

// The groups of the palette, in the order a flow usually runs. space: the space of the deep app the step comes from.
export const GROUPS = [
  ['start', 'Start'], ['research', 'Research'], ['pick', 'You pick'], ['brand', 'Brand'], ['plan', 'Plan'],
  ['make', 'Make'], ['post', 'Post'], ['measure', 'Measure'], ['control', 'Flow'],
];
// Every step a flow can hold. pick: it stops and waits for a person's choice; usd: it stops for a yes before it spends
// (per piece); deep: where the same work is done in the deep app (Advanced).
export const CATALOG = {
  start_chat: { group: 'start', label: 'You ask in chat', sub: 'What you typed', space: 'hub', start: true },
  start_save: { group: 'start', label: 'A new save', sub: 'A TikTok or Instagram link', space: 'lens', start: true, deep: '/radar' },
  start_week: { group: 'start', label: 'Every week', sub: 'Starts on Monday morning', space: 'hub', start: true },
  research_feelings: { group: 'research', label: 'Audience feelings', sub: 'The problems people keep coming back to', space: 'lens', deep: '/radar/tensions' },
  research_saves: { group: 'research', label: 'Trends we saved', sub: 'Saves and their patterns', space: 'lens', deep: '/radar/patterns' },
  research_ads: { group: 'research', label: 'Winning ads', sub: 'From the ads library', space: 'lens', deep: '/library' },
  pick_pain: { group: 'pick', label: 'Pick a pain point', sub: 'You choose one; Vetto emails you', space: 'lens', pick: true },
  pick_idea: { group: 'pick', label: 'Pick an idea', sub: 'You choose one; Vetto emails you', space: 'studio', pick: true },
  pick_approve: { group: 'pick', label: 'Approve or veto', sub: 'Nothing goes out without a yes', space: 'studio', pick: true },
  brand_check: { group: 'brand', label: 'Brand check', sub: 'Voice, precedents, what we said no to', space: 'core', deep: '/brand' },
  plan_ideas: { group: 'plan', label: 'Write 3 ideas', sub: 'Remixes of the pain point', space: 'studio', deep: '/batches' },
  plan_brief: { group: 'plan', label: 'Campaign brief', sub: 'Objective, insight, one benefit', space: 'stage', deep: '/campaigns' },
  plan_script: { group: 'plan', label: 'Hook and script', sub: 'The first second, then the beats', space: 'studio', deep: '/batches' },
  make_video: { group: 'make', label: 'Make videos', sub: 'Seedance, about 8 s each', space: 'studio', usd: 0.72, deep: '/productions' },
  make_carousel: { group: 'make', label: 'Make carousels', sub: 'Slides with native text', space: 'studio', usd: 0.15, deep: '/productions' },
  make_static: { group: 'make', label: 'Make statics', sub: 'One image each', space: 'studio', usd: 0.08, deep: '/productions' },
  make_character: { group: 'make', label: 'Put a character in', sub: 'Fred or Frank in a clip', space: 'studio', usd: 1.36, deep: '/characters/put' },
  post_queue: { group: 'post', label: 'Add to To post', sub: 'On the account you pick', space: 'studio', deep: '/to-post' },
  measure_numbers: { group: 'measure', label: 'Read the numbers', sub: 'Views, follows, downloads', space: 'signal', deep: '/to-post/posted' },
  measure_boost: { group: 'measure', label: 'Boost the winner', sub: 'About 5 USD a day', space: 'stage', usd: 5, once: true, deep: '/paid' },
  wait_day: { group: 'control', label: 'Wait a day', sub: 'Then go on', space: 'hub' },
};
export const kindOf = k => CATALOG[k] || null;

// ---------------------------------------------------------------- chat → a flow
// What a person asks, read by plain words (no paid call): how many pieces, which format, a campaign or not. The flow it
// draws is a starting point: the person sees it, changes it on the canvas, then starts it.
const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, un: 1, unu: 1, una: 1, doua: 2, două: 2, trei: 3, patru: 4, cinci: 5 };
// Unsure means ask, never generate (VETTO.md §3.4). Until 8 Dec 2026 any ask with no format word became videos, so
// "make me a logo" drew a plan for 3 videos (research/evals/tasks.md, T36). Now an ask becomes videos only when it says
// so or plainly asks for content (posts, a campaign, a link, a trend…); anything else is not drawn: Vetto asks which
// pieces, and says so when the ask is something it does not make (a logo, a website, an app…).
const FORMAT_WORDS = [
  ['make_carousel', /carous|carus|slide/],
  ['make_static', /static|banner|poster|imag|poz/],
  ['make_character', /fred|frank|charact|personaj/],
  ['make_video', /video|tiktok|reel|\bclip(s|uri|urile|ul)?\b|\bshorts?\b|\bfilm|\bugc\b|\bstor(y|ies)\b/],
];
const CONTENT_WORDS = /\bposts?\b|postăr|postar|content|conținut|continut|campaign|campanie|\bads?\b|reclam|boost|promo|feeling|trend|every week|weekly|săptămân|saptaman|https?:\/\//;
const NOT_MADE = [
  ['a logo', /\blogo/],
  ['a visual identity', /identit|brand ?book|brandbook/],
  ['a website', /website|\bsite\b|web ?page|landing/],
  ['an app', /\bapps?\b|aplicați|aplicati/],
  ['merch', /merch|t-?shirt|tricou|hoodie|\bmugs?\b/],
  ['packaging', /packag|ambalaj/],
];
// What the words ask that Vetto does not make ("a logo"), whether or not they also name pieces (two asks in one).
export const notMadeOf = text => NOT_MADE.find(([, re]) => re.test(String(text || '').toLowerCase()))?.[0] || null;
// How many pieces: only a number next to a piece word ("3 videos", "trei clipuri", "a 15-second video ad" = 1), with at
// most two words between. Any other number is not a count (round 1 of the phase-6 test set, 9 Dec 2026: "5,000 on images"
// read as 5, "15-second video" as 15): "5,000", "1.5" and "15-second" never are.
const PIECE_WORD = String.raw`(?:videos?|tiktoks?|reels?|clip(?:s|uri|urile|ul)?|shorts?|films?|ugcs?|stor(?:y|ies)|carous\w*|carus\w*|slides?|statics?|banners?|posters?|imag\w*|poz\w*|characters?|personaj\w*|posts?|postăr\w*|postar\w*|ads?|reclam\w*)`;
const COUNT_RE = new RegExp(String.raw`(?<![\p{L}\d.,-])(\d{1,2}|${Object.keys(NUMBER_WORDS).join('|')})(?![\p{L}\d]|[.,]\d)\s+(?:[\p{L}\d-]+\s+){0,2}?${PIECE_WORD}(?![\p{L}])`, 'u');
export function countOf(text) {
  const m = COUNT_RE.exec(String(text || '').toLowerCase());
  if (!m) return null;
  return /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1]];
}
// The format the words name themselves (videos, carousels…), not one read from "posts" or "a campaign".
export const namedFormat = text => FORMAT_WORDS.find(([, re]) => re.test(String(text || '').toLowerCase()))?.[0] || null;
export const FORMAT_LABELS = { make_video: 'Videos', make_carousel: 'Carousels', make_static: 'Statics', make_character: 'Character clips' };

// A format the person picked (the buttons under Vetto's question) wins over the words.
export function readAsk(text, picked = null) {
  const t = String(text || '').toLowerCase();
  const n = countOf(t) || 3;
  const named = (FORMAT_LABELS[picked] ? picked : null) || FORMAT_WORDS.find(([, re]) => re.test(t))?.[0] || null;
  const notMade = named ? null : NOT_MADE.find(([, re]) => re.test(t))?.[0] || null;
  const format = named || (!notMade && CONTENT_WORDS.test(t) ? 'make_video' : null);
  return {
    count: Math.min(Math.max(n, 1), 10),
    format,
    ...(format ? {} : { notMade }),
    campaign: /campaign|campanie/.test(t),
    ads: /\bads?\b|reclam|boost|promo/.test(t),
    fromSave: /https?:\/\//.test(t),
    weekly: /every week|weekly|săptămân|saptaman/.test(t),
  };
}

// The steps of a flow made from an ask, top to bottom.
// Nothing when Vetto does not know what to make yet: it asks first (question below).
export function stepsFor(ask, picked = null) {
  const a = readAsk(ask, picked);
  if (!a.format) return [];
  return [
    a.fromSave ? 'start_save' : a.weekly ? 'start_week' : 'start_chat',
    a.fromSave ? 'research_saves' : 'research_feelings',
    'pick_pain',
    'brand_check',
    a.campaign ? 'plan_brief' : null,
    'plan_ideas',
    'pick_idea',
    'plan_script',
    a.format,
    'pick_approve',
    'post_queue',
    'measure_numbers',
    a.ads ? 'measure_boost' : null,
  ].filter(Boolean);
}

// A chain of steps placed one under the other, each joined to the next.
export function chain(kinds, { x = 0, gap = 120 } = {}) {
  const nodes = kinds.map((kind, i) => ({ id: `n${i + 1}`, kind, x, y: i * gap, state: 'idle', out: null, note: '' }));
  const edges = nodes.slice(1).map((n, i) => ({ id: `e${i + 1}`, from: nodes[i].id, to: n.id }));
  return { nodes, edges };
}

// What Vetto says when it does not know what to make: which pieces, or plainly that it does not make the thing asked.
export function question(ask, picked = null) {
  const a = readAsk(ask, picked);
  if (a.format) return null;
  return a.notMade
    ? `Vetto does not make ${a.notMade} yet. It makes videos, carousels, statics and character clips. Do you want some of those, about it?`
    : 'What should Vetto make for this: videos, carousels, statics or character clips?';
}

export function nameFor(ask, picked = null) {
  const a = readAsk(ask, picked);
  const what = { make_video: 'videos', make_carousel: 'carousels', make_static: 'statics', make_character: 'character clips' }[a.format];
  const first = String(ask || '').trim().replace(/\s+/g, ' ');
  return (first.length > 3 ? first : `${a.count} ${what}`).slice(0, NAME_MAX);
}

// ---------------------------------------------------------------- reading and writing
const out = f => f && { ...f, nodes: json(f.nodes, []), edges: json(f.edges, []), rules: { ...RULE_DEFAULTS, ...json(f.rules, {}) } };
export const get = id => out(one('SELECT * FROM flows WHERE id = ? AND brand_id = ? AND deleted_at IS NULL', Number(id), B()));
export const list = () => all('SELECT * FROM flows WHERE brand_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 50', B()).map(out);

// What Vetto understood from an ask, before anything is made: the steps it would draw, how many times it would stop
// for a pick, and what the paid steps would cost. Plain words only, nothing is called.
export function preview(ask, picked = null) {
  const a = readAsk(ask, picked);
  if (!a.format) return { name: nameFor(ask), count: a.count, known: false, say: question(ask), notMade: a.notMade, steps: [], picks: 0, usd: 0 };
  const kinds = stepsFor(ask, picked);
  const usd = kinds.reduce((s, k) => s + (CATALOG[k].usd ? CATALOG[k].usd * (CATALOG[k].once ? 1 : a.count) : 0), 0);
  return { name: nameFor(ask), count: a.count, steps: kinds.map(k => ({ kind: k, label: CATALOG[k].label, space: CATALOG[k].space })),
    picks: kinds.filter(k => CATALOG[k].pick).length, usd: Math.round(usd * 100) / 100, known: true };
}

export function setRules(id, rules) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  const next = { ...f.rules, ...(typeof rules?.email === 'boolean' ? { email: rules.email } : {}) };
  run('UPDATE flows SET rules = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(next), f.id, B());
  return get(f.id);
}

export function create({ name, ask = '', origin = 'scratch', userId = null, format = null }) {
  // From scratch is an empty plan (25 Nov 2026, his note: a first step "You ask in chat" made no sense when nobody
  // asked anything); the person adds the first step on the Plan.
  // From chat, only once Vetto knows what to make (the route asks first, see question()).
  if (origin === 'chat' && !readAsk(ask, format).format) throw new Error(question(ask, format));
  const graph = origin === 'chat' ? chain(stepsFor(ask, format)) : { nodes: [], edges: [] };
  const r = run('INSERT INTO flows (brand_id, name, ask, origin, nodes, edges, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', B(),
    String(name || (origin === 'chat' ? nameFor(ask) : 'New flow')).trim().slice(0, NAME_MAX) || 'New flow',
    String(ask).trim().slice(0, ASK_MAX), origin === 'chat' ? 'chat' : 'scratch', JSON.stringify(graph.nodes), JSON.stringify(graph.edges), userId);
  return get(r.lastInsertRowid);
}

// A plan from the way the person picked in the talk (lib/talk.js pick): its steps were checked there; drawn only now.
export function createPlan({ name, ask = '', kinds = [], count = null, userId = null }) {
  const graph = chain(kinds.filter(k => kindOf(k)).slice(0, NODES_MAX));
  if (!graph.nodes.length) throw new Error('That way has no steps.');
  const n = Number.isFinite(Number(count)) && Number(count) > 0 ? Math.min(Math.round(Number(count)), 10) : null;
  const r = run('INSERT INTO flows (brand_id, name, ask, origin, nodes, edges, created_by, count) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', B(),
    String(name || 'New flow').trim().slice(0, NAME_MAX) || 'New flow', String(ask).trim().slice(0, ASK_MAX), 'chat',
    JSON.stringify(graph.nodes), JSON.stringify(graph.edges), userId, n);
  return get(r.lastInsertRowid);
}

// A graph from the canvas, checked: known steps, ids that exist, at most one edge per pair, no loop, no edge into a start.
export function clean(nodes, edges) {
  if (!Array.isArray(nodes) || !Array.isArray(edges)) throw new Error('The flow did not arrive whole. Reload the page.');
  if (nodes.length > NODES_MAX) throw new Error(`A flow holds at most ${NODES_MAX} steps.`);
  const ns = nodes.filter(n => n && kindOf(n.kind) && /^[\w-]{1,24}$/.test(String(n.id)))
    .map(n => ({ id: String(n.id), kind: n.kind, x: Math.round(Number(n.x) || 0), y: Math.round(Number(n.y) || 0),
      // its place on the Plan canvas (public/plan.js), apart from x, y of the Flow row; absent until the canvas sets it
      ...(Number.isFinite(Number(n.cx)) && n.cx !== null && n.cx !== '' ? { cx: Math.max(0, Math.round(Number(n.cx))), cy: Math.max(0, Math.round(Number(n.cy) || 0)) } : {}),
      state: ['idle', 'done', 'waiting', 'cost', 'skipped'].includes(n.state) ? n.state : 'idle', out: n.out ?? null,
      note: String(n.note || '').slice(0, 400) }));
  const ids = new Set(ns.map(n => n.id));
  const seen = new Set();
  const es = [];
  for (const e of edges) {
    const from = String(e?.from), to = String(e?.to), key = `${from}>${to}`;
    if (!ids.has(from) || !ids.has(to) || from === to || seen.has(key)) continue;
    if (kindOf(ns.find(n => n.id === to).kind).start) continue;
    if (reaches(es, to, from)) continue; // it would close a loop
    seen.add(key);
    es.push({ id: /^[\w-]{1,24}$/.test(String(e.id)) ? String(e.id) : `e${es.length + 1}`, from, to });
  }
  return { nodes: ns, edges: es };
}
function reaches(edges, from, to) {
  const stack = [from], seen = new Set();
  while (stack.length) {
    const x = stack.pop();
    if (x === to) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const e of edges) if (e.from === x) stack.push(e.to);
  }
  return false;
}

export function save(id, { name, nodes, edges }) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  const g = clean(nodes ?? f.nodes, edges ?? f.edges);
  run(`UPDATE flows SET name = ?, nodes = ?, edges = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
    String(name ?? f.name).trim().slice(0, NAME_MAX) || f.name, JSON.stringify(g.nodes), JSON.stringify(g.edges), f.id, B());
  return get(f.id);
}

export function remove(id) {
  run('UPDATE flows SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', Number(id), B());
}

// ---------------------------------------------------------------- running
// A step is ready when every step before it is done (or skipped). Steps with nothing before them other than a start
// are ready at once. A flow is "running" until every step is done, "waiting" when a person must act.
const before = (f, id) => f.edges.filter(e => e.to === id).map(e => f.nodes.find(n => n.id === e.from)).filter(Boolean);
const finished = n => n.state === 'done' || n.state === 'skipped';
// The nearest output upstream that a step reads: a picked option, else the last list.
function upstream(f, id, test) {
  const seen = new Set(), queue = [...before(f, id)];
  while (queue.length) {
    const n = queue.shift();
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    if (n.out && test(n)) return n;
    queue.push(...before(f, n.id));
  }
  return null;
}
const pickedText = (f, id) => upstream(f, id, n => n.out?.picked && n.kind !== 'pick_approve')?.out.picked || '';
const optionsFor = (f, id) => upstream(f, id, n => Array.isArray(n.out?.items) && n.out.items.length)?.out.items || [];

// What Vetto already knows, for research. Real rows where they exist; an honest empty list where they do not.
function research(kind) {
  if (kind === 'research_feelings') {
    return all(`SELECT label, summary FROM tensions WHERE brand_id = ? ORDER BY strength DESC, id DESC LIMIT 5`, B()).map(t => ({ title: t.label, why: t.summary || '' }));
  }
  if (kind === 'research_saves') {
    return all(`SELECT COALESCE(NULLIF(title, ''), url) title, COALESCE(why, mechanism, '') why FROM radar_items WHERE brand_id = ? ORDER BY id DESC LIMIT 5`, B())
      .map(r => ({ title: String(r.title).slice(0, 120), why: String(r.why).slice(0, 200) }));
  }
  return [];
}
const safeResearch = kind => { try { return research(kind); } catch { return []; } };

function ideas(f, id) {
  const pain = pickedText(f, id) || f.ask || 'the pain point';
  return [
    { title: `The confession: “${pain}”, said straight to camera`, why: 'One person, one take, native text.' },
    { title: `The group chat: ${pain}, as a chat that goes wrong`, why: 'A screen recording, the joke in the last message.' },
    { title: `The remix: a trend we saved, turned to ${pain}`, why: 'A known format, our twist in the first second.' },
  ];
}

// What a step that needs no one says when it is done (picked: the nearest pick upstream, or '').
const about = p => (p ? ` for “${p}”` : '');
const DONE_TEXT = {
  brand_check: p => `Checked${about(p)} against the Brand brain: voice, precedents, what the team said no to.`,
  plan_brief: p => `Brief drafted${about(p)}: one objective, one insight, one benefit.`,
  plan_script: p => `Hook and script drafted${about(p)}.`,
  post_queue: () => 'In To post: it waits for its account and its day.',
  measure_numbers: () => 'The numbers are read 24 hours after posting, then each evening.',
  wait_day: () => 'Waited a day (in this prototype it goes on at once).',
};

// Runs every ready step until the flow stops (a pick, a cost) or ends. Returns the steps that now wait on a person.
export function advance(id, { userId = null } = {}) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  const asked = [];
  for (let guard = 0; guard < NODES_MAX * 2; guard++) {
    const ready = f.nodes.filter(n => n.state === 'idle' && before(f, n.id).every(finished));
    if (!ready.length) break;
    for (const n of ready) {
      const k = kindOf(n.kind);
      if (k.start) n.out = { text: f.ask || 'Started by hand.' };
      else if (k.group === 'research') {
        const items = safeResearch(n.kind);
        n.out = items.length ? { items, text: `${items.length} found in what Vetto already has.` }
          : { items: [], text: 'Nothing yet in Vetto for this. In the deep app it fills as the team saves.' };
      } else if (k.pick) {
        const items = n.kind === 'pick_approve' ? [{ title: 'Yes, go on' }, { title: 'No, stop here' }] : optionsFor(f, n.id);
        n.out = { items, text: items.length ? '' : 'Nothing to pick from: write your own.' };
        n.state = 'waiting';
        asked.push(n);
        continue;
      } else if (n.kind === 'plan_ideas') n.out = { items: ideas(f, n.id), text: 'Three remixes, drafts to pick from.' };
      else if (k.usd) {
        const count = k.once ? 1 : f.count || readAsk(f.ask).count;
        n.out = { usd: Math.round(k.usd * count * 100) / 100, count, text: `${count} × about ${k.usd.toFixed(2)} USD.` };
        n.state = 'cost';
        asked.push(n);
        continue;
      } else n.out = { text: DONE_TEXT[n.kind]?.(pickedText(f, n.id)) || 'Done.' };
      n.state = 'done';
    }
  }
  const status = f.nodes.every(finished) ? 'done' : f.nodes.some(n => n.state === 'waiting' || n.state === 'cost') ? 'waiting' : 'running';
  run('UPDATE flows SET nodes = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), status, f.id, B());
  if (asked.length) notify(get(f.id), asked, userId);
  return asked;
}

// A person's answer to a step that waits: a pick (an option's index, or their own words), or a yes/no on money.
export function answer(id, nodeId, { pick = null, own = '', yes = null } = {}, { userId = null } = {}) {
  const f = get(id);
  const n = f?.nodes.find(x => x.id === String(nodeId));
  if (!n) throw new Error('That step is gone.');
  if (n.state === 'waiting') {
    const items = n.out?.items || [];
    const text = String(own || '').trim().slice(0, 200) || items[Number(pick)]?.title;
    if (!text) throw new Error('Pick one, or write your own.');
    if (n.kind === 'pick_approve' && Number(pick) === 1) return stop(f, n, 'Vetoed. The flow stops here.');
    n.out = { ...n.out, picked: text };
    n.state = 'done';
  } else if (n.state === 'cost') {
    if (!yes) return stop(f, n, 'No to the cost. Nothing was spent.');
    n.out = { ...n.out, approved: true, text: `Yes to about ${n.out.usd} USD. In this prototype nothing is spent: the piece is made in the deep app.` };
    n.state = 'done';
  } else throw new Error('That step does not wait for an answer.');
  run('UPDATE flows SET nodes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), f.id, B());
  advance(f.id, { userId });
  return get(f.id);
}
function stop(f, n, text) {
  n.out = { ...n.out, text };
  n.state = 'done';
  for (const x of downstream(f, n.id)) x.state = 'skipped';
  run('UPDATE flows SET nodes = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(f.nodes), 'done', f.id, B());
  return get(f.id);
}
function downstream(f, id) {
  const seen = new Set(), stack = [id];
  while (stack.length) {
    const x = stack.pop();
    for (const e of f.edges.filter(y => y.from === x)) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); }
  }
  return f.nodes.filter(n => seen.has(n.id));
}

// Back to the start: every step idle, nothing kept.
export function reset(id) {
  const f = get(id);
  if (!f) throw new Error('That flow is gone.');
  for (const n of f.nodes) { n.state = 'idle'; n.out = null; }
  run(`UPDATE flows SET nodes = ?, status = 'draft', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(f.nodes), f.id, B());
  return get(f.id);
}

// ---------------------------------------------------------------- the email when a step waits
export const sent = []; // the last emails, for the page's "Emailed" line and the tests
export function notify(f, steps, userId) {
  if (f.rules?.email === false) return; // the space's rules say: no email
  const u = userId ? one('SELECT name, email FROM users WHERE id = ?', userId) : null;
  const base = process.env.PUBLIC_BASE_URL || '';
  const lines = steps.map(n => `- ${kindOf(n.kind).label}${n.state === 'cost' ? ` (about ${n.out.usd} USD, needs your yes)` : ''}`);
  const mail = {
    to: u?.email || null,
    subject: `Vetto: “${f.name}” waits for you`,
    text: `Your flow “${f.name}” stopped at:\n${lines.join('\n')}\n\nOpen it: ${base}/flows/${f.id}`,
  };
  sent.unshift({ flow: f.id, at: new Date().toISOString(), to: mail.to, subject: mail.subject });
  sent.length = Math.min(sent.length, 20);
  if (mail.to) send(mail).then(r => { if (!r.sent) console.log(`[flows] email not sent (${r.reason}): ${mail.subject}`); });
  else console.log(`[flows] no email for this person: ${mail.subject}`);
}
