// Audience context: the "creative strategist" Marino asked for (head creative, 8 Oct 2026; the owner: "da, începe").
// A context maker for an audience far from you: who they are, what they watch, hear and scroll, their words and what is
// cringe to them, food in their life, and the Radar saves that caught them. With it, an idea is built for someone.
//
// One sheet per audience, as a Brand brain entry named "Audience context: <who>":
// - a person of the Audience entry: "Audience context: Jane", "… Nico", "… Andrew";
// - an account's public: "Audience context: Hongry Royalty account" (FMPT2, Fred Mey (PS2), Frank May (Real), Hongry
//   Royalty). It matches the account by its campaign code (ct: fmpt2, fred, frank, hongry), its name or its @handle, so
//   a new name does not lose it.
// Its text is one line per field ("Who: …", "Watch: …"; FIELDS); Yes is a line that lands with them, No one that is
// cringe to them. A sheet is a guess to test, like any entry: it arrives as a suggestion and is an experiment once used.
//
// contextFor() is the only way a sheet reaches a prompt (db.brandText leaves them out, so the seven never ride along in
// every prompt): only the sheets a person has used or written, never a suggestion still waiting, never one set to
// "didn't work". Nothing used for that account or person: null, and the prompt goes on without it.
import { one, all, strengthOf, STRENGTHS, AUDIENCE_SECTIONS } from './db.js';
import { B } from './brand-context.js';
import { splitSource } from './brandview.js';

export const PREFIX = 'Audience context: ';
export const isContext = section => AUDIENCE_SECTIONS.test(String(section ?? '').trim());

// The fields of a sheet, in order: [key, label on the page].
export const FIELDS = [
  ['who', 'Who'], ['week', 'Week'], ['watch', 'Watch'], ['listen', 'Listen'], ['scroll', 'Scroll'],
  ['words', 'Words'], ['cringe', 'Cringe'], ['food', 'Food'], ['saves', 'Saves'],
];
const LABEL = new Map(FIELDS.map(([k, l]) => [l.toLowerCase(), k]));
const FIELD_LINE = /^([A-Za-z]+):\s*(.*)$/;

// "Meme account" → "meme"; "Brand One" → "brandone"; "@meme.feed" → "memefeed".
export const keyOf = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// A sheet's who, from its section: { kind: 'account' | 'person', name, key }, or null for another entry.
export function whoOf(section) {
  const s = String(section ?? '').trim();
  if (!isContext(s)) return null;
  const name = s.replace(AUDIENCE_SECTIONS, '').trim();
  const acc = /^(.*\S)\s+account$/i.exec(name);
  return acc ? { kind: 'account', name, key: keyOf(acc[1]) } : { kind: 'person', name, key: keyOf(name.split(/[\s,]/)[0]) };
}
export const sectionFor = ({ account = '', person = '' } = {}) => (account ? `${PREFIX}${account} account` : `${PREFIX}${person}`);

// A sheet's text, read: { fields: { who, watch, … }, rest: [lines in no field], from: [sources] }.
export function parse(text) {
  const { body, from } = splitSource(text);
  const fields = {}, rest = [];
  for (const line of body.split(/\n+/).map(l => l.trim()).filter(Boolean)) {
    const m = FIELD_LINE.exec(line);
    const k = m && LABEL.get(m[1].toLowerCase());
    if (k && m[2].trim()) fields[k] = fields[k] ? `${fields[k]} ${m[2].trim()}` : m[2].trim();
    else rest.push(line);
  }
  return { fields, rest, from };
}
// The saves a sheet names: "#67 …; #70 …" → [67, 70].
export const saveIds = text => [...new Set([...String(text ?? '').matchAll(/#(\d+)\b/g)].map(m => Number(m[1])))];

// The keys an account goes by: its campaign code, its name, its @handle. None when there is no such account.
function accountKeys(accountId) {
  if (accountId === null || accountId === undefined || accountId === '') return [];
  if (!one(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'social_accounts'`)) return [];
  const a = one('SELECT name, ct, handle FROM social_accounts WHERE id = ? AND brand_id = ?', Number(accountId), B());
  return a ? [...new Set([a.ct, a.name, a.handle].map(keyOf).filter(Boolean))] : [];
}

// The sheets in the Brand brain that a person used or wrote: a text, and not "didn't work". In the page's order.
export function sheets() {
  return all(`SELECT * FROM brand_rules WHERE brand_id = ? AND TRIM(rule) != '' ORDER BY position`, B())
    .filter(r => isContext(r.section) && !r.rule.includes('___') && strengthOf(r.status) !== 'didnt_work')
    .map(r => ({ id: r.id, section: r.section.trim(), ...whoOf(r.section), strength: strengthOf(r.status), ...parse(r.rule),
      yes: r.yes_example.trim(), no: r.no_example.trim() }));
}

// The sheets for a piece: its account's, then each person's (persona: a name, or several). Empty when none is used.
export function entriesFor({ accountId = null, persona = null } = {}) {
  const list = sheets();
  const acc = accountKeys(accountId);
  const people = [persona].flat().map(p => keyOf(String(p ?? '').trim().split(/[\s,]/)[0])).filter(Boolean);
  const out = [];
  for (const s of list) if (s.kind === 'account' && acc.includes(s.key) && !out.includes(s)) out.push(s);
  for (const k of people) for (const s of list) if (s.kind === 'person' && s.key === k && !out.includes(s)) out.push(s);
  return out;
}

// ---------------------------------------------------------------- the block for a prompt
const MAX = 240; // characters a field keeps in a prompt; the page shows it whole
const clip = (s, n = MAX) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n * 0.6)).replace(/[\s,;:.]+$/, '')}…`;
};
export const HEAD = 'Audience context, from the Brand brain. Guesses to test, not facts: use them to pick references, words and tone for these people. [experiment] = vary freely; [strong precedent] = follow unless the piece calls for something else.';
function block(s) {
  const f = s.fields;
  const bare = s => s.replace(/[.;\s]+$/, '');
  const likes = [f.watch && `they watch ${bare(f.watch)}`, f.listen && `listen to ${bare(f.listen)}`, f.scroll && `scroll ${bare(f.scroll)}`]
    .filter(Boolean).map(x => clip(x, 200)).join('; ');
  const lines = [
    f.who && `Who: ${clip(f.who)}`,
    f.week && `Their week: ${clip(f.week)}`,
    likes && `What they like: ${likes}`,
    f.words && `Their words: ${clip(f.words)}`,
    f.cringe && `Cringe to them: ${clip(f.cringe)}`,
    f.food && `Food in their life: ${clip(f.food)}`,
    f.saves && `Saves that caught them: ${clip(f.saves, 320)}`,
    ...s.rest.slice(0, 2).map(l => clip(l)),
    (s.yes || s.no) && [s.yes && `A line that lands: ${clip(s.yes, 160)}`, s.no && `A line that does not: ${clip(s.no, 160)}`].filter(Boolean).join(' | '),
  ].filter(Boolean);
  const name = s.kind === 'account' ? s.name : `${s.name} (a person we talk to)`;
  return [`- [${STRENGTHS[s.strength]}] ${name}`, ...lines.map(l => `  ${l}`)].join('\n');
}

// The audience context for a prompt: a short block (who they are, what they like, their words, the saves that caught
// them) for the piece's account and/or a person of the Audience entry. Only used sheets; null when there is none.
//   contextFor({ accountId: 3 })                     the Meme account's public
//   contextFor({ persona: 'Jane' })                  Jane
//   contextFor({ accountId: 1, persona: ['Jane', 'Andrew'] })
export function contextFor({ accountId = null, persona = null } = {}) {
  const list = entriesFor({ accountId, persona });
  return list.length ? [HEAD, ...list.map(block)].join('\n') : null;
}
