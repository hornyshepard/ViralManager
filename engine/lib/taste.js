// The taste log (20 Oct 2026). Vetto saw what the team chose, almost never why they said no. Every time someone in
// the team says no to something the platform proposed (a suggestion dismissed, a save archived, a remix passed over…), the
// no is recorded here, and they can add one optional line of why: after the action, never before it, so it never
// blocks. The recent reasons reach the prompts as precedents, never as rules (decisions.teamChoices, "What they said no
// to, and why"), and the Brand brain shows them under "What we're learning".
//
// The API, kept small on purpose (the campaign room calls record() on its gates: the brief's approval, the choice
// between campaign routes):
//   record({ kind, refId, verdict, reason, userId, what })  → the row's id. verdict: 'no' (default) | 'edit' | 'yes'.
//       kind: a short slug for what was judged (KINDS below, or a new one: 'campaign_brief', 'campaign_route'…).
//       what: the thing in a few words, as the team sees it (a hook, a title). reason: optional, one line.
//   explain(id, reason, { userId })  → true when the why was saved (the "Why? (optional)" field after a no).
//   withdraw(kind, refId)  → a no taken back (Restore, Bring back): its row goes, so it never reads as taste.
//   reasonOf(kind, refId)  → the why of the newest no on one thing, or ''.
//   lines({ limit, verdict })  → ['No to "<what>" (<kind>): <reason>', …], newest first, only rows with a reason.
//   text({ limit })  → the same lines as one block for a prompt ("- " each), or ''.
//   chips({ kind, limit })  → [{ reason, n }]: the team's own most-used reasons for a no, for one-tap chips (this kind's
//       first).
//   offGroups(kind)  → [[group, [reason, …]], …]: the set reasons "What's off?" offers for this kind (piece 2a, below).
//   units(reason)  → the reasons in one why: "Too salesy, Weak opening: Café owners…" is three (piece 2c).
//   learned()  → what Vetto reads from the nos, reason by reason (piece 2c): [{ key, reason, n, first, last, items }].
//   forget(key) / remember(key)  → a reason Vetto stops reading, or reads again (taste_forgotten); the nos stay.
//       forgotten() lists them. A forgotten reason leaves the prompts (recent, lines, text), the chips and the stacks;
//       the other reasons of the same no stay.
//   compose(picked, words)  → one line from the reasons tapped and the words typed: "Too salesy, Weak opening: …".
// Gate 1 keeps its own reason (gate_votes.reason, routes/gates.js), already in teamChoices' Gate 1 line and the Brand
// brain: it is not copied here. Demo text ([demo]) never reaches a prompt.
import { db, one, all, run } from './db.js';
import { B } from './brand-context.js';
import * as ledger from './ledger.js';
import * as decisions from './decisions.js';
import { OLD } from './legacy-names.js';

db.exec(`CREATE TABLE IF NOT EXISTS taste_reasons (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref_id INTEGER, verdict TEXT NOT NULL DEFAULT 'no',
  what TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '', user_id INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, reason_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS taste_reasons_ref ON taste_reasons (kind, ref_id)');
// "Forget" in What Vetto learned (piece 2c, 24 Nov 2026): a reason (its key: the words in lower case) the brand told Vetto
// to stop reading. The nos stay; only that reason leaves what Vetto reads.
db.exec(`CREATE TABLE IF NOT EXISTS taste_forgotten (
  brand_id INTEGER NOT NULL, key TEXT NOT NULL, user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (brand_id, key)
)`);

export const VERDICTS = ['no', 'edit', 'yes'];
export const REASON_MAX = 200; // one line
export const WHAT_MAX = 120;
// What each kind is, in the words a prompt and the Brand brain read. A kind not listed reads as its slug.
const REWRITE_LABEL = 'a "more on-brand" rewrite of a hook';
export const KINDS = {
  brand_proposal: 'a Brand brain suggestion',
  radar_save: 'a Radar save',
  remix: 'remixes of a save',
  pictures: 'AI pictures before the video',
  ad: 'a set of ad suggestions',
  variant: 'a variant',
  character_frame: "a character's first frame",
  brand_rewrite: REWRITE_LABEL,
  [OLD.rewriteKind]: REWRITE_LABEL, // rows written before the rename (lib/legacy-names.js) read the same
  older_saves: 'older saves, archived together',
  campaign_brief: 'a campaign brief',
  campaign_route: 'a campaign route',
  campaign_slot: 'a campaign channel',
  store_text: 'a proposed App Store text',
  hook: 'a hook from the hook matrix',
  brand_stage: 'a stage of the test file (research to content)',
  reference_pick: 'a reference shown to pick from (the taste game, a brief)',
  strategy_idea: 'a strategy idea for the goals (content, ads, activation, PR, partnership, creators)',
};
const VERB = { no: 'No to', edit: 'Changed', yes: 'Yes to' };

// "What's off?" (the onboarding plan of 24 Nov 2026, piece 2a; his comment of 18 Nov: never a bare "Not good enough",
// always a way to say what is wrong, by a tap or in words). The set reasons, in groups, by the kind of thing judged: a
// piece (a video, a picture, a hook, an ad, a text), a save or an idea, or something about the brand (a proposal, a
// brief, a campaign route). The team's own words stay too: chips() above, and a free line.
const PIECE = [['Idea', ['Not our topic', 'Seen it before', 'Wrong moment']], ['Words', ['Wrong tone', 'Too salesy', 'Too long', 'Weak opening']],
  ['Look', ['Looks AI', 'Not our style', 'Low quality']], ['Facts', ['Wrong about us', 'Wrong price or offer']], ['Fit', ['Not for this channel', 'Not our people']]];
const SAVE = [['Idea', ['Not our topic', 'Seen it before', 'Wrong moment']], ['Look', ['Low quality', 'Not our style']], ['Fit', ['Not our people', 'Not for our channels']]];
const ABOUT_US = [['Fit', ['Not us', 'Too vague', 'Not now']], ['Facts', ['Wrong about us', 'Wrong price or offer']]];
const OFF_BY_KIND = { radar_save: SAVE, older_saves: SAVE, remix: SAVE, brand_proposal: ABOUT_US, campaign_brief: ABOUT_US, campaign_route: ABOUT_US, campaign_slot: ABOUT_US, brand_stage: ABOUT_US, strategy_idea: ABOUT_US };
export const offGroups = kind => OFF_BY_KIND[slug(kind)] || PIECE;
// One line from what was tapped and what was typed, within REASON_MAX.
export function compose(picked = [], words = '') {
  const tags = [...new Set((Array.isArray(picked) ? picked : [picked]).map(x => String(x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 6);
  const own = String(words ?? '').replace(/\s+/g, ' ').trim();
  return line(tags.length && own ? `${tags.join(', ')}: ${own}` : tags.join(', ') || own, REASON_MAX);
}

// The reasons in one why (piece 2c). A why made by "What's off?" is the set reasons tapped, then ": " and the words typed
// (compose, above); each counts on its own. Any other why (typed before 2a, or words alone) is one reason, commas and all.
const SET_REASONS = new Set([PIECE, SAVE, ABOUT_US].flatMap(gs => gs.flatMap(([, xs]) => xs.map(x => x.toLowerCase()))));
const isSet = x => SET_REASONS.has(x.toLowerCase());
export function units(reason) {
  const r = line(reason, REASON_MAX);
  if (!r) return [];
  const at = r.indexOf(': '), head = at > 0 ? r.slice(0, at) : r, rest = at > 0 ? r.slice(at + 2).trim() : '';
  const tags = head.split(', ').map(x => x.trim()).filter(Boolean);
  if (tags.length && tags.every(isSet)) return rest ? [...tags, rest] : tags;
  return [r];
}
const keyOfUnit = u => u.toLowerCase();
const forgottenKeys = () => new Set(all('SELECT key FROM taste_forgotten WHERE brand_id = ?', B()).map(r => r.key));
// A why without its forgotten reasons ('' when none is left), written back the way compose writes it.
function kept(reason, gone) {
  const us = units(reason);
  if (!gone.size || !us.some(u => gone.has(keyOfUnit(u)))) return line(reason, REASON_MAX);
  const left = us.filter(u => !gone.has(keyOfUnit(u)));
  return compose(left.filter(isSet), left.filter(u => !isSet(u)).join('; '));
}
export const kindLabel = k => KINDS[k] || String(k).replace(/_/g, ' ');
const line = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const slug = k => String(k ?? '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

// The ledger's name for the thing a taste kind judges (the kind itself when not listed).
const SUBJECT = { hook: 'hook_cell', store_text: 'store_cell', radar_save: 'radar_item', brand_proposal: 'proposal' };
// Generation of a taste row on its subject: ids are reused after a withdraw (no AUTOINCREMENT), so the dedupe key carries
// the number of undos already recorded in the brand (not per subject: a reused id can land on another subject).
const gen = () => ledger.countSafe({ kind: 'decide', action: 'undo' });
// The record event of THIS taste row (its newest keep/veto/edit: a key taste_reasons:<id>:<k>, a ':' to ';' range so id 5 never
// matches 50), for a why or an undo to point at. Not the subject's newest: a subject can hold several rows. Never throws.
const liveOf = r => { try { return db.prepare(`SELECT id, dedupe_key FROM learning_events WHERE brand_id = ? AND dedupe_key >= ? AND dedupe_key < ? AND
  ((kind = 'decide' AND action IN ('keep', 'veto')) OR (kind = 'change' AND action = 'edit')) ORDER BY id DESC LIMIT 1`).get(B(), `taste_reasons:${r.id}:`, `taste_reasons:${r.id};`) ?? null; } catch { return null; } };
// The parent and the key children are named from: the row's own event, else this row's key at the current generation.
const keyOf = r => { const e = liveOf(r); return { parent: e?.id ?? null, key: e?.dedupe_key || `taste_reasons:${r.id}:${gen()}` }; };
export const subjectOf = r => ({ type: SUBJECT[r.kind] || r.kind, id: r.ref_id ?? `taste_reasons:${r.id}` });

// Every row also goes to the one decision log (lib/decisions.js), with what it was about (about: 'stage' for a stage of the
// test file, else 'proposal'), the person's words (words), where they said it (said_in) and the step log's request id.
export function record({ kind, refId = null, verdict = 'no', reason = '', userId = null, what = '', about = null, words = null, said_in = null, request = null } = {}) {
  const k = slug(kind);
  if (!k) throw new Error('A taste reason needs its kind.');
  if (!VERDICTS.includes(verdict)) throw new Error(`A verdict is ${VERDICTS.join(', ')}.`);
  const why = line(reason, REASON_MAX);
  const id = Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id, reason_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), k, refId === null || refId === undefined || refId === '' ? null : Number(refId), verdict, line(what, WHAT_MAX), why, userId,
    why ? new Date().toISOString() : null).lastInsertRowid);
  const w = line(what, WHAT_MAX), subject = subjectOf({ kind: k, ref_id: refId === null || refId === undefined || refId === '' ? null : Number(refId), id });
  const key = `taste_reasons:${id}:${gen()}`;
  ledger.record({ userId }, verdict === 'edit'
    ? { kind: 'change', action: 'edit', subject, dedupeKey: key, payload: { what: w, changes: [{ field: 'text', before: null, after: w }], taste_kind: k, ...(why && { reason: why }) } }
    : { kind: 'decide', action: verdict === 'yes' ? 'keep' : 'veto', subject, dedupeKey: key, payload: { what: w, taste_kind: k, ...(why && { reason: why }) } });
  decisions.record({ about: about || decisions.aboutOfTaste(k), kind: k, subject: k === 'brand_stage' ? { type: 'brand_stage', id: refId } : subject, what: w, verdict,
    reason: why, words, said_in, request, userId, origin: decisions.tasteOrigin(id), tasteId: id });
  return id;
}

export const get = id => (/^\d+$/.test(String(id ?? '')) ? one('SELECT * FROM taste_reasons WHERE id = ? AND brand_id = ?', Number(id), B()) ?? null : null);

// The why, added after the no. Only by the person who said it, and never over a why already given.
export function explain(id, reason, { userId = null } = {}) {
  const r = get(id);
  const why = line(reason, REASON_MAX);
  if (!r || !why || r.reason) return false;
  if (r.user_id !== null && userId !== r.user_id) return false;
  const saved = run(`UPDATE taste_reasons SET reason = ?, reason_at = ? WHERE id = ? AND brand_id = ? AND reason = ''`, why, new Date().toISOString(), r.id, B()).changes > 0;
  if (saved) { const s = subjectOf(r), { parent, key } = keyOf(r); ledger.record({ userId }, { kind: 'decide', action: 'why', subject: s, parent, dedupeKey: `${key}:why:1`, payload: { reason: why } }); decisions.why({ tasteId: r.id }, why, { userId }); }
  return saved;
}

// A no taken back: the newest no on this thing goes.
export function withdraw(kind, refId) {
  const r = one(`SELECT * FROM taste_reasons WHERE brand_id = ? AND kind = ? AND ref_id = ? AND verdict = 'no' ORDER BY id DESC LIMIT 1`, B(), slug(kind), Number(refId));
  const gone = r ? run('DELETE FROM taste_reasons WHERE id = ? AND brand_id = ?', r.id, B()).changes > 0 : false;
  if (gone) { const s = subjectOf(r), { parent, key } = keyOf(r); ledger.record({}, { kind: 'decide', action: 'undo', subject: s, parent, dedupeKey: `${key}:undo`, payload: { undid: 'veto' } }); decisions.undo({ tasteId: r.id }); }
  return gone;
}

export const reasonOf = (kind, refId) => one(`SELECT reason FROM taste_reasons WHERE brand_id = ? AND kind = ? AND ref_id = ? AND verdict = 'no' AND reason != ''
  ORDER BY id DESC LIMIT 1`, B(), slug(kind), Number(refId))?.reason || '';

// The rows with a reason, newest first: the why is the point, a bare no is already in the thing's own state. A reason the
// team told Vetto to forget is taken out of the why (piece 2c); a row with nothing left is not read.
export function recent({ limit = 6, verdict = null } = {}) {
  const v = VERDICTS.includes(verdict) ? verdict : null, gone = forgottenKeys();
  return all(`SELECT t.*, u.name FROM taste_reasons t LEFT JOIN users u ON u.id = t.user_id
    WHERE t.brand_id = ? AND t.reason != '' ${v ? 'AND t.verdict = ?' : ''} ORDER BY COALESCE(t.reason_at, t.created_at) DESC, t.id DESC LIMIT ?`, B(), ...(v ? [v] : []), Math.max(limit * 3, limit + 10))
    .filter(r => !`${r.what} ${r.reason}`.includes('[demo]'))
    .map(r => ({ ...r, reason: kept(r.reason, gone) })).filter(r => r.reason).slice(0, limit);
}

export const sentence = r => `${VERB[r.verdict] || VERB.no} ${r.what ? `"${line(r.what, 60)}"` : kindLabel(r.kind)}${r.what ? ` (${kindLabel(r.kind)})` : ''}: ${line(r.reason, 100)}`;
export const lines = ({ limit = 6, verdict = null } = {}) => recent({ limit, verdict }).map(sentence);
export function text({ limit = 6, verdict = null } = {}) {
  return lines({ limit, verdict }).map(l => `- ${l}`).join('\n');
}

// One-tap reasons: the team's own for a no, the most used first (this kind's before the others'), short enough for a chip.
export const CHIP_MAX = 40;
export function chips({ kind = null, limit = 4 } = {}) {
  const k = slug(kind), groups = new Map(), gone = forgottenKeys();
  // The newest 500 nos with a why, reason by reason (units); a reason's newest spelling names it; forgotten ones stay out.
  for (const r of all(`SELECT id, kind, reason FROM taste_reasons WHERE brand_id = ? AND verdict = 'no' AND reason != ''
    AND reason NOT LIKE '%[demo]%' ORDER BY id DESC LIMIT 500`, B())) {
    for (const u of units(r.reason)) {
      const key = keyOfUnit(u);
      if (u.length > CHIP_MAX || gone.has(key)) continue;
      const g = groups.get(key) || groups.set(key, { reason: u, n: 0, here: false, last: r.id }).get(key);
      g.n++;
      if (r.kind === k) g.here = true;
    }
  }
  return [...groups.values()].sort((a, b) => b.here - a.here || b.n - a.n || b.last - a.last).slice(0, limit).map(({ reason, n }) => ({ reason, n }));
}

// What you vetoed (Core, round 15 "D", 2 Nov 2026): every no with a why, grouped by its reason (the same words, case and
// spaces aside), the tallest first. Each stack: the reason (its newest spelling), how many nos, the newest few things.
export function stacks({ limit = 5, items = 3 } = {}) {
  const groups = new Map(), gone = forgottenKeys();
  for (const r of all(`SELECT id, kind, what, reason FROM taste_reasons WHERE brand_id = ? AND verdict = 'no' AND TRIM(reason) != ''
    ORDER BY id DESC LIMIT 2000`, B())) {
    if (`${r.what} ${r.reason}`.includes('[demo]')) continue;
    for (const reason of units(r.reason)) {
      const key = keyOfUnit(reason);
      if (gone.has(key)) continue;
      const g = groups.get(key) || groups.set(key, { key, reason, n: 0, items: [], last: r.id }).get(key);
      g.n++;
      if (g.items.length < items) g.items.push(line(r.what, 60) || kindLabel(r.kind));
    }
  }
  return [...groups.values()].sort((a, b) => b.n - a.n || b.last - a.last).slice(0, limit);
}

// ---------------------------------------------------------------- what Vetto learned (piece 2c)
// The nos with a why, reason by reason (units), as Vetto reads them before it writes: how many, from when to when, the
// newest few things. The forgotten ones apart, with the same counts.
function byReason(wantForgotten, items) {
  const groups = new Map(), gone = forgottenKeys();
  for (const r of all(`SELECT id, kind, what, reason, COALESCE(reason_at, created_at) AS at FROM taste_reasons
    WHERE brand_id = ? AND verdict = 'no' AND TRIM(reason) != '' ORDER BY id DESC LIMIT 2000`, B())) {
    if (`${r.what} ${r.reason}`.includes('[demo]')) continue;
    for (const reason of units(r.reason)) {
      const key = keyOfUnit(reason);
      if (gone.has(key) !== wantForgotten) continue;
      const g = groups.get(key) || groups.set(key, { key, reason, n: 0, first: r.at, last: r.at, items: [] }).get(key);
      g.n++;
      if (r.at < g.first) g.first = r.at;
      if (r.at > g.last) g.last = r.at;
      if (g.items.length < items) g.items.push(line(r.what, 60) || kindLabel(r.kind));
    }
  }
  return [...groups.values()].sort((a, b) => b.n - a.n || String(b.last).localeCompare(String(a.last)));
}
export const learned = ({ items = 3 } = {}) => byReason(false, items);
export const forgotten = ({ items = 3 } = {}) => byReason(true, items);
// Forget a reason: how many nos carry it (0: no such reason, nothing kept). Remember: true when it was forgotten.
export function forget(key, { userId = null } = {}) {
  const k = String(key ?? '').trim().toLowerCase();
  const n = k ? learned({ items: 0 }).find(g => g.key === k)?.n || 0 : 0;
  if (n) run('INSERT OR IGNORE INTO taste_forgotten (brand_id, key, user_id) VALUES (?, ?, ?)', B(), k, userId);
  return n;
}
export const remember = key => run('DELETE FROM taste_forgotten WHERE brand_id = ? AND key = ?', B(), String(key ?? '').trim().toLowerCase()).changes > 0;
