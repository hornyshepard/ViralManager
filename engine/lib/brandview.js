// The Brand brain as people read it (Option B, 8 Oct 2026: Dumitru, "perfect"; vetto-brand text.md §4). Display only:
// the entries' names, text and examples in the database stay word for word, so the prompts do not change.
// - GROUPS: 8 groups with plain names instead of one list of 31 entries; one group on screen.
// - place(): the group and the plain name an entry shows under ("ICP: who we talk to" reads "Audience").
// - splitSource(): "(Source: FeedMe Brand deck.)" leaves the text and becomes one "From: Brand deck" note under an "i".
// - people(): the Audience entry's persons ("Jane, 19, student. Channel: … Goal: …") as small cards.
// - example(): a No example's reason "(Any app could post it…)" becomes a short label, the same words as the swap test.
// - shows(): "What our pieces show", one line per thing with the figure first.
// Nothing here writes: a new word for an entry (a summary) only ever arrives as a suggestion a person uses.

export const GROUPS = [
  { id: 'shows', name: 'What our pieces show' },
  { id: 'are', name: 'Who we are', lede: 'What FeedMe is, and who it would be as a person.' },
  { id: 'who', name: 'Who we talk to', lede: 'The people a piece speaks to, and the moments it talks about.' },
  { id: 'sound', name: 'How we sound', lede: 'How our words read on screen and in captions.' },
  { id: 'look', name: 'How we look', lede: 'BLOB, recurring formats, colours, fonts and the end clip.' },
  { id: 'stop', name: 'Where we stop', lede: 'What we check before a piece goes out.' },
  { id: 'offer', name: 'What we offer', lede: 'What only FeedMe does, what people believe, and our deals.' },
  { id: 'grow', name: 'How we grow', lede: 'How pieces turn into views, follows and sign-ups.' },
  { id: 'more', name: 'More', lede: 'Entries that fit no group yet.' },
];
export const GROUP_IDS = GROUPS.map(g => g.id);
export const groupOf = id => GROUPS.find(g => g.id === id) || null;

// [the section's name, its group, its plain name, (by its text) a plainer name]. The order is the order on the page.
// A row whose text no longer fits its plainer name keeps the plain one (or its own section name).
const PLACES = [
  [/^positioning$/i, 'are', 'What FeedMe is'],
  [/^big idea$/i, 'are', 'Big idea'],
  [/^personality\b/i, 'are', 'Personality'],
  [/^trait\b/i, 'are', null, [[/\bfun\b/i, 'Fun, not serious'], [/\bfriendly\b/i, 'Friendly, not corporate'], [/\bbold\b/i, 'Bold, not traditional']]],
  [/^icp\b/i, 'who', 'Audience'],
  [/^territor/i, 'who', 'Topics'],
  [/^voice$/i, 'sound', 'Voice'],
  [/^humou?r$/i, 'sound', 'Humour'],
  [/^code: name play$/i, 'sound', 'Name play'],
  [/^code: slogan$/i, 'sound', 'Slogan'],
  [/^code: mascot$/i, 'look', 'BLOB'],
  [/^code: recurring format/i, 'look', 'Recurring format'],
  [/^code: colou?rs?$/i, 'look', 'Colours'],
  [/^code: (typefaces?|fonts?)$/i, 'look', 'Fonts'],
  [/^red line$/i, 'stop', 'Red line'],
  [/^caution$/i, 'stop', 'Careful with', [[/footage|audio/i, "Other creators' footage"], [/AI-generated person|real customer/i, 'AI people as customers'], [/AI label/i, "TikTok's AI label"]]],
  [/^final test$/i, 'stop', 'Group chat test'],
  [/^offer: what only/i, 'offer', 'Only FeedMe'],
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
  const s = String(section ?? '').trim().replace(/^code:\s*/i, '');
  return s ? s[0].toUpperCase() + s.slice(1) : 'Untitled';
};

// Where an entry shows and under which name: { group, name, rank }.
export function place(section, text = '') {
  const s = String(section ?? '').trim();
  const i = PLACES.findIndex(([re]) => re.test(s));
  if (i < 0) return { group: 'more', name: ownName(s), rank: PLACES.length };
  const [, group, name, byText] = PLACES[i];
  const better = byText?.find(([re]) => re.test(String(text ?? '')))?.[1];
  return { group, name: better || name || ownName(s), rank: i };
}

// ---------------------------------------------------------------- the text, read
export const words = s => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
const SOURCE = /\s*\(Source:\s*([^()]*?)\.?\)/g;
// "(Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)" → from: ['Brand deck', 'Funnel Matrix deck'], and the
// text without them. Other notes in brackets ("(Confirmed, 4 Oct 2026.)") are facts and stay in the text.
export function splitSource(text) {
  const from = [];
  const body = String(text ?? '').replace(/\r\n/g, '\n').replace(SOURCE, (m, s) => {
    for (const x of s.split(/;\s*/)) { const v = x.trim().replace(/^FeedMe\s+/i, ''); if (v && !from.includes(v)) from.push(v); }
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
// The labels are the swap test's words ("any food app", lib/swaptest.js) and the reasons the 5 Oct suggestions give most.
const TAGS = [
  [/laughs? at|mocks?\b/i, 'Laughs at a person'],
  [/narrows? the audience/i, 'Narrows the audience'],
  [/\bclaims?\b|we (?:do not|don't) have|we cannot claim/i, "Claims we can't make"],
  [/corporate|company talking|marketing/i, 'Marketing voice'],
  [/not our name|pun every food brand/i, 'Not our name'],
  [/nobody has tested|spreads? money|untested/i, 'Untested spend'],
  [/any brand could/i, 'any brand'],
  [/\bany (?:[a-z]+ )?(?:app|account|restaurant)s?\b|every food (?:account|brand)|generic/i, 'any food app'],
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
