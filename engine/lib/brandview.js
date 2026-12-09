// The Brand brain as people read it (Option B, 8 Oct 2026, approved by the team; vetto-brand text.md §4). Display only:
// the entries' names, text and examples in the database stay word for word, so the prompts do not change.
// - GROUPS: 8 groups with plain names instead of one list of 31 entries; one group on screen.
// - place(): the group and the plain name an entry shows under ("ICP: who we talk to" reads "Audience").
// - splitSource(): "(Source: <Brand> Brand deck.)" leaves the text and becomes one "From: Brand deck" note under an "i".
// - people(): the Audience entry's persons ("Jane, 19, nurse. Channel: … Goal: …") as small cards.
// - example(): a No example's reason "(Any app could post it…)" becomes a short label, the same words as the swap test.
// - shows(): "What our pieces show", one line per thing with the figure first.
// - Tests: the content method's proposed experiments (lib/methodtests.js), their own group after the brand's own groups.
// Nothing here writes: a new word for an entry (a summary) only ever arrives as a suggestion a person uses.

import { brandCtx } from './brand-kit-store.js';
import { mascotOf } from './shots.js';

// A lede is read when asked for: it names the active brand and its mascot (none: no mascot in the line).
export const GROUPS = [
  { id: 'shows', name: 'What our pieces show' },
  { id: 'are', name: 'Who we are', get lede() { return `What ${brandCtx().core.name} is, and who it would be as a person.`; } },
  { id: 'who', name: 'Who we talk to', lede: 'The people a piece speaks to, what they like, and the moments it talks about.' },
  { id: 'sound', name: 'How we sound', lede: 'How our words read on screen and in captions.' },
  { id: 'look', name: 'How we look', get lede() { const m = mascotOf(); return `${m ? `${m.name}, r` : 'R'}ecurring formats, colours, fonts and the end clip.`; } },
  { id: 'stop', name: 'Where we stop', lede: 'What we check before a piece goes out.' },
  { id: 'offer', name: 'What we offer', get lede() { return `What only ${brandCtx().core.name} does, what people believe, and our deals.`; } },
  { id: 'grow', name: 'How we grow', lede: 'How pieces turn into views, follows and sign-ups.' },
  { id: 'tests', name: 'Tests', lede: 'Small tests from the content method, where its sources disagree. None runs without a yes.' },
  { id: 'more', name: 'More', lede: 'Entries that fit no group yet.' },
];
export const GROUP_IDS = GROUPS.map(g => g.id);
export const groupOf = id => GROUPS.find(g => g.id === id) || null;

// [the section's name, its group, its plain name, (by its text) a plainer name]. The order is the order on the page.
// A row whose text no longer fits its plainer name keeps the plain one (or its own section name).
const PLACES = [
  [/^positioning$/i, 'are', () => `What ${brandCtx().core.name} is`],
  [/^big idea$/i, 'are', 'Big idea'],
  [/^personality\b/i, 'are', 'Personality'],
  [/^trait\b/i, 'are', null, [[/\bfun\b/i, 'Fun, not serious'], [/\bfriendly\b/i, 'Friendly, not corporate'], [/\bbold\b/i, 'Bold, not traditional']]],
  [/^icp\b/i, 'who', 'Audience'],
  [/^territor/i, 'who', 'Topics'],
  // An audience's context (lib/audience.js): "Audience context: Meme account" reads "Context: Meme account".
  [/^audience context:/i, 'who', null],
  [/^voice$/i, 'sound', 'Voice'],
  [/^humou?r$/i, 'sound', 'Humour'],
  [/^code: name play$/i, 'sound', 'Name play'],
  [/^code: slogan$/i, 'sound', 'Slogan'],
  [/^code: mascot$/i, 'look', () => mascotOf()?.name],
  [/^code: recurring format/i, 'look', 'Recurring format'],
  [/^code: colou?rs?$/i, 'look', 'Colours'],
  [/^code: (typefaces?|fonts?)$/i, 'look', 'Fonts'],
  [/^red line$/i, 'stop', 'Red line'],
  [/^caution$/i, 'stop', 'Careful with', [[/footage|audio/i, "Other creators' footage"], [/AI-generated person|real customer/i, 'AI people as customers'], [/AI label/i, "TikTok's AI label"]]],
  [/^final test$/i, 'stop', 'Group chat test'],
  [/^offer: what only/i, 'offer', () => `Only ${brandCtx().core.name}`],
  [/^offer: proof$/i, 'offer', 'Proof'],
  [/^offer: objections$/i, 'offer', 'Objections'],
  [/^offer: deals/i, 'offer', 'Deals'],
  [/^audience: false beliefs$/i, 'offer', 'What people believe'],
  [/^audience: myths$/i, 'offer', 'Myths'],
  [/^audience: the common enemy$/i, 'offer', 'Common enemy'],
  [/^content: the funnel$/i, 'grow', 'Funnel'],
  [/^content: test and scale$/i, 'grow', 'Test and scale'],
  [/^real life$/i, 'grow', 'Real life'],
  // A new entry goes by its prefix and keeps its own name ("Code: sound" reads "Sound").
  [/^(trait|personality)/i, 'are'], [/^code:/i, 'look'], [/^(offer|audience):/i, 'offer'], [/^content:/i, 'grow'],
  [/^(caution|red line|final test)/i, 'stop'], [/^(voice|tone)/i, 'sound'],
];
const ownName = section => {
  const s = String(section ?? '').trim().replace(/^code:\s*/i, '').replace(/^audience context:\s*/i, 'Context: ');
  return s ? s[0].toUpperCase() + s.slice(1) : 'Untitled';
};

// Where an entry shows and under which name: { group, name, rank }.
export function place(section, text = '') {
  const s = String(section ?? '').trim();
  const i = PLACES.findIndex(([re]) => re.test(s));
  if (i < 0) return { group: 'more', name: ownName(s), rank: PLACES.length };
  const [, group, name, byText] = PLACES[i];
  const better = byText?.find(([re]) => re.test(String(text ?? '')))?.[1];
  return { group, name: better || (typeof name === 'function' ? name() : name) || ownName(s), rank: i };
}

// ---------------------------------------------------------------- the text, read
export const words = s => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
const SOURCE = /\s*\(Source:\s*([^()]*?)\.?\)/g;
// "(Source: <Brand> Brand deck.) (Source: Funnel Matrix deck.)" → from: ['Brand deck', 'Funnel Matrix deck'], and the
// text without them. Other notes in brackets ("(Confirmed, 4 Oct 2026.)") are facts and stay in the text.
export function splitSource(text) {
  const from = [];
  const own = new RegExp(`^${brandCtx().core.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i');
  const body = String(text ?? '').replace(/\r\n/g, '\n').replace(SOURCE, (m, s) => {
    for (const x of s.split(/;\s*/)) { const v = x.trim().replace(own, ''); if (v && !from.includes(v)) from.push(v); }
    return '';
  }).replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  return { body, from };
}
export const paragraphs = text => String(text ?? '').split(/\n+/).map(l => l.trim()).filter(Boolean);

// The Audience entry: one person per line, "Name, age, role. Channel: …. Goal: …. Pain: …. What helps: …."
// Lines that are not a person stay as text after the cards. Null when no line is a person.
const PERSON = /^([A-Z][\p{L}'’-]+), (\d{1,3}), ([^.]+)\.\s*(.*)$/u;
const FIELDS = /(Channels?|Goal|Pain|What helps):\s*(.*?)(?=\s+(?:Channels?|Goal|Pain|What helps):|$)/g;
const LABELS = { channel: 'Channel', channels: 'Channel', goal: 'Goal', pain: 'Pain', 'what helps': 'Helps' };
const noStop = s => s.trim().replace(/\.$/, '');
export function people(text) {
  const out = [], rest = [];
  for (const line of paragraphs(text)) {
    const m = PERSON.exec(line);
    if (!m) { rest.push(line); continue; }
    const fields = [...m[4].matchAll(FIELDS)].map(([, k, v]) => ({ label: LABELS[k.toLowerCase()], value: noStop(v) })).filter(f => f.value);
    if (!fields.some(f => f.label !== 'Channel')) { rest.push(line); continue; }
    out.push({ name: m[1], age: Number(m[2]), role: m[3].trim(), channel: fields.find(f => f.label === 'Channel')?.value || '',
      fields: fields.filter(f => f.label !== 'Channel') });
  }
  return out.length ? { people: out, rest } : null;
}

// A Yes or No example, read: its words and, for a No, the reason in brackets at the end as a short label.
// The labels are the swap test's words (lib/swaptest.js; stored suggestions from before brands still say "any food app") and the reasons the 5 Oct suggestions give most.
const TAGS = [
  [/laughs? at|mocks?\b/i, 'Laughs at a person'],
  [/narrows? the audience/i, 'Narrows the audience'],
  [/\bclaims?\b|we (?:do not|don't) have|we cannot claim/i, "Claims we can't make"],
  [/corporate|company talking|marketing/i, 'Marketing voice'],
  [/not our name|pun every food brand/i, 'Not our name'],
  [/nobody has tested|spreads? money|untested/i, 'Untested spend'],
  [/any brand could/i, 'any brand'],
  [/\bany (?:[a-z]+ )?(?:app|account|restaurant)s?\b|every food (?:account|brand)|generic/i, 'any brand in the category'],
];
export function reasonTag(reason) {
  const r = String(reason ?? '').trim();
  if (!r) return '';
  const hit = TAGS.find(([re]) => re.test(r));
  if (hit) return hit[1];
  const first = r.split(/[.:;,]/)[0].trim();
  const w = first.split(/\s+/);
  return w.length > 5 ? `${w.slice(0, 5).join(' ')}…` : first;
}
export function example(text) {
  const t = String(text ?? '').trim();
  const m = /^(.*\S)\s*\(([^()]+)\)\s*$/s.exec(t);
  return m ? { text: m[1], reason: m[2].trim(), tag: reasonTag(m[2]) } : { text: t, reason: '', tag: '' };
}

// ---------------------------------------------------------------- a suggestion, as a difference
// Use still writes the whole text (lib/proposals.js); the page shows only what changes. Sentences that stay fold into
// one "…" line before a change; a sentence that changes a little shows only its changed words; green is added, struck is
// taken out. Rows: { op: 'ctx' | 'add' | 'del' | 'chg', text } and, for 'chg', parts: [{ op: 'eq' | 'add' | 'del', text }].
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
// A line's sentences: a break after . ! ? … before a capital, a quote or a bracket, never inside quotes ("Stop scrolling.
// Just eat." is one); a source note in brackets is a sentence of its own.
const NOTE = /^\((?:Source|Confirmed|Verified|Decided)\b/;
function splitLine(line) {
  const out = [];
  let start = 0, quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted; else if (c === '“') quoted = true; else if (c === '”') quoted = false;
    if (quoted || c !== ' ' || i === start) continue;
    const before = line.slice(start, i), after = line.slice(i + 1);
    if ((/[.!?…]["”')]*$/.test(before) && /^["“'(\p{Lu}\d]/u.test(after)) || NOTE.test(after)) { out.push(before); start = i + 1; }
  }
  out.push(line.slice(start));
  return out;
}
export const sentences = text => paragraphs(text).flatMap(splitLine).map(norm).filter(Boolean);
// The longest common run of two lists (by equal), as ops in order.
function lcs(a, b, eq = (x, y) => x === y) {
  const n = a.length, m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = eq(a[i], b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { ops.push({ op: 'eq', a: a[i], b: b[j] }); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) ops.push({ op: 'del', a: a[i++] }); else ops.push({ op: 'add', b: b[j++] });
  }
  while (i < n) ops.push({ op: 'del', a: a[i++] });
  while (j < m) ops.push({ op: 'add', b: b[j++] });
  return ops;
}
const wordsOf = s => norm(s).split(' ').filter(Boolean);
const bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}€$%]/gu, '');
// How alike two sentences are: the share of the shorter one's words found in the other.
function alike(x, y) {
  const a = new Set(wordsOf(x).map(bare).filter(Boolean)), b = new Set(wordsOf(y).map(bare).filter(Boolean));
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both / Math.min(a.size, b.size);
}
// Word by word, for two alike sentences: runs of equal, taken out and added words.
export function wordDiff(x, y) {
  const parts = [];
  for (const o of lcs(wordsOf(x), wordsOf(y))) {
    const op = o.op, text = o.op === 'add' ? o.b : o.a;
    const last = parts.at(-1);
    if (last?.op === op) last.text += ` ${text}`; else parts.push({ op, text });
  }
  return parts;
}
// Two sentences of about the same length (a long one rewritten into short ones is taken out, then added).
const near = (x, y) => { const [a, b] = [wordsOf(x).length, wordsOf(y).length]; return Math.min(a, b) / Math.max(a, b) >= 0.4; };
const tail = (s, n = 8) => { const w = wordsOf(s); return w.length > n ? `…${w.slice(-n).join(' ')}` : s; };
export function diffText(before, after) {
  const ops = lcs(sentences(before), sentences(after));
  const rows = [];
  let lastEq = null, shown = false;
  for (let k = 0; k < ops.length;) {
    // The line before a change is the last sentence that stays (a source note says nothing about where we are).
    if (ops[k].op === 'eq') { if (!NOTE.test(ops[k].a)) { lastEq = ops[k].a; shown = false; } k++; continue; }
    const dels = [], adds = [];
    while (k < ops.length && ops[k].op !== 'eq') { const o = ops[k++]; if (o.op === 'del') dels.push(o.a); else adds.push(o.b); }
    if (lastEq && !shown) rows.push({ op: 'ctx', text: tail(lastEq) });
    shown = true;
    // A taken-out sentence that is close to an added one is one changed sentence: added index → taken-out index.
    const pairOf = new Map();
    dels.forEach((d, di) => {
      let best = -1, score = 0.6;
      adds.forEach((a, ai) => { if (!pairOf.has(ai) && near(d, a)) { const s = alike(d, a); if (s >= score) { best = ai; score = s; } } });
      if (best >= 0) pairOf.set(best, di);
    });
    const paired = new Set(pairOf.values());
    dels.forEach((d, di) => { if (!paired.has(di)) rows.push({ op: 'del', text: d }); });
    adds.forEach((a, ai) => rows.push(pairOf.has(ai) ? { op: 'chg', text: a, parts: wordDiff(dels[pairOf.get(ai)], a) } : { op: 'add', text: a }));
  }
  return rows;
}
// An example (Yes or No) as rows: nothing when it stays; a changed one word by word when close, else out and in.
export function diffExample(label, before, after) {
  const [b, a] = [norm(before), norm(after)];
  if (!a || a === b) return [];
  if (!b) return [{ op: 'add', label, ...example(a) }];
  if (alike(b, a) >= 0.6) return [{ op: 'chg', label, text: a, parts: wordDiff(b, a) }];
  return [{ op: 'del', label, text: b }, { op: 'add', label, ...example(a) }];
}
// A new entry, as it will read: one row per line ("Who: 19, …" keeps "Who" as its label), its sources last.
const LABELLED = /^(\p{Lu}[\p{L}]{1,11}):\s+(.+)$/u;
export function newText(text) {
  const { body, from } = splitSource(text);
  const rows = paragraphs(body).map(l => { const m = LABELLED.exec(l); return m ? { op: 'add', label: m[1], text: m[2] } : { op: 'add', text: l }; });
  return from.length ? [...rows, { op: 'ctx', text: `From: ${from.join(', ')}` }] : rows;
}
// Everything a suggestion changes in its entry (the entry's text, Yes and No), in that order.
export function suggestionDiff(p, rule = null) {
  // A summary for the page: the new line, or how it differs from the one there now.
  if (p.kind === 'summary') return norm(rule?.summary) ? diffExample('', rule.summary, p.text).map(({ label, ...x }) => x) : [{ op: 'add', text: norm(p.text) }];
  const text = !rule ? newText(p.text) : norm(p.text) && norm(p.text) !== norm(rule.rule) ? diffText(rule.rule || '', p.text) : [];
  return [...text, ...diffExample('Yes', rule?.yes_example, p.yes_example), ...diffExample('No', rule?.no_example, p.no_example)];
}
// The suggestion's own label: where it comes from and how sure, in a few words.
export function suggestionSource(p) {
  const from = /^audit, 5 Oct/i.test(p.source) ? 'Brand deck review, 5 Oct' : /learned from your choices/i.test(p.source) ? 'From your choices'
    : p.source.replace(/^vetto-[a-z]+, (\d+ \w+)( \d{4})?$/i, 'Vetto, $1');
  const sure = /Confidence:\s*(high|medium|low)/i.exec(p.evidence || '')?.[1];
  return [from, sure && `${sure[0].toUpperCase()}${sure.slice(1).toLowerCase()} confidence`].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------- what the pieces show, at a glance
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
// One row per kind (lib/precedents.js overview().kinds): the value on most pieces first, then what else was tried.
export function shows(kinds = []) {
  return kinds.filter(ev => ev.values.length).map(ev => {
    const [top, ...others] = ev.values;
    const ms = ev.kind === 'hook_length' ? ev.values.flatMap(v => v.pieces).map(x => x.measure).filter(n => Number.isFinite(n)) : [];
    return { kind: ev.kind, what: ev.label, basis: ev.basis, total: ev.total, id: top.id, value: ev.kind === 'casing' ? cap(top.label) : top.label,
      count: top.count, median: ms.length ? median(ms) : null, bestViews: top.bestViews, strength: top.strength, strengthLabel: top.strengthLabel,
      top, others };
  });
}
