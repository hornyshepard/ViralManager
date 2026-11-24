// Vetto's memory of the brand: the last picks (with their why), the last edits, the precedents the team made strong or
// is trying (with how many pieces show them), and what was said no to. It is short (MEMORY_MAX characters), the brand's
// own, and empty while learning is off. The ranker reads it live (build); the writer prompts read the night's copy
// (memoryLines, from the snapshot) under teamChoices' "preferences, not rules" header.
// The veto guard: a no stays a no. After an option was vetoed, it may come back once (marked reproposed); from the
// second time on it is blocked, ranked last and never the top.
import crypto from 'node:crypto';
import { one, all } from '../db.js';
import { B } from '../brand-context.js';
import * as precedents from '../precedents.js';
import * as store from './store.js';
import { eventsAll } from './store.js';
import { fingerprint } from './predict.js';

export const MEMORY_MAX = 1500, EXAMPLES = 4, EDITS = 3, VETOES = 4;
const STRENGTHS = ['strong', 'experiment'];
const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const before = asOf => e => Date.parse(e.at) <= asOf;
const sha12 = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const setOf = e => `${e.subject_type}:${e.subject_id}`;

// What the chosen option was: the prediction's words for it, else its production's title, else its key.
function chosenWhat(pick) {
  const p = pick.payload || {};
  const pred = eventsAll({ kind: 'predict', action: 'rank', subjectType: pick.subject_type, subjectId: pick.subject_id })[0];
  const o = pred?.payload?.options?.find(x => String(x.key) === String(p.chosen));
  if (o?.what) return o.what;
  const pid = p.production_id ?? p.shown?.find(s => String(s.key) === String(p.chosen))?.production_id;
  if (pid != null) { try { const t = one('SELECT title FROM productions WHERE brand_id = ? AND id = ?', B(), Number(pid))?.title; if (t) return t; } catch { /* no productions table */ } }
  return `option ${p.chosen}`;
}

function examples(asOf, exclude) {
  const whys = new Map(eventsAll({ kind: 'decide', action: 'why' }).filter(before(asOf)).map(e => [e.parent_id, e.payload.reason]));
  return eventsAll({ kind: 'decide', action: 'pick' }).filter(before(asOf)).filter(e => !exclude.has(setOf(e))).slice(-EXAMPLES).reverse()
    .map(e => ({ set: setOf(e), chosen: e.payload.chosen, what: cut(chosenWhat(e), 120), others: (e.payload.losers || []).length, why: cut(whys.get(e.id) || '', 120) }));
}

function edits(asOf) {
  return eventsAll({ kind: 'change', action: 'edit' }).filter(before(asOf)).slice(-EDITS).reverse().map(e => {
    const c = (e.payload.changes || [])[0] || {};
    return { field: cut(c.field || 'text', 40), before: cut(c.before ?? '', 80), after: cut(c.after ?? e.payload.what ?? '', 80) };
  }).filter(x => x.after);
}

// The precedents the team made strong or is trying (lib/precedents.js), with the pieces that show them.
function strongPrecedents() {
  const out = [];
  let kinds = [];
  try { kinds = all(`SELECT DISTINCT kind FROM precedents WHERE brand_id = ? AND strength IN ('strong', 'experiment') ORDER BY kind`, B()).map(r => r.kind); } catch { /* no precedents table */ }
  for (const kind of kinds) {
    let ev;
    try { ev = precedents.evidenceFor(kind, { sync: false }); } catch { continue; }
    for (const v of ev.values) if (STRENGTHS.includes(v.strength)) out.push({ id: v.id, kind: ev.kind, value: cut(v.label || v.value, 120), n: v.count });
  }
  return out.sort((a, b) => b.n - a.n || a.id - b.id);
}

// The nos, by the fingerprint of what was vetoed (payload.fingerprint, else of payload.what): when first, how often.
export function vetoes(asOf = Date.now()) {
  const by = new Map();
  for (const e of eventsAll({ kind: 'decide', action: 'veto' }).filter(before(asOf))) {
    const what = e.payload.what || '';
    const fp = e.payload.fingerprint || (what ? fingerprint(what) : null);
    if (!fp) continue;
    const v = by.get(fp) || by.set(fp, { fingerprint: fp, what: cut(what, 120), times: 0, first: e.at }).get(fp);
    v.times++;
  }
  return [...by.values()];
}

// The memory as of asOf, without the picks of excludeSets ("type:id", for the replay).
export function build({ asOf = Date.now(), excludeSets = [] } = {}) {
  const empty = { text: '', items: { examples: [], edits: [], precedents: [], vetoes: [] }, version: '' };
  if (!store.learningOn()) return empty;
  const t = new Date(asOf).getTime();
  const items = { examples: examples(t, new Set(excludeSets.map(String))), edits: edits(t), precedents: strongPrecedents(), vetoes: vetoes(t).slice(-VETOES) };
  const lines = [
    ...items.examples.map(x => `- Picked "${x.what}"${x.others ? ` over ${x.others} other${x.others === 1 ? '' : 's'}` : ''}${x.why ? `, because: ${x.why}` : ''}.`),
    ...items.edits.map(x => (x.before ? `- Edited ${x.field}: "${x.before}" became "${x.after}".` : `- Edited ${x.field} to "${x.after}".`)),
    ...items.precedents.map(x => `- Preference${x.n ? ` (from ${x.n} ${x.n === 1 ? 'piece' : 'pieces'})` : ''}: ${x.value}.`),
    ...items.vetoes.map(x => `- Said no to "${x.what || x.fingerprint}"${x.times > 1 ? ` (${x.times} times)` : ''}. A no stays a no.`),
  ];
  let text = '';
  for (const l of lines) {
    if (text.length + l.length + 1 > MEMORY_MAX) break;
    text += `${text ? '\n' : ''}${l}`;
  }
  return { text, items, version: text ? sha12(text) : '' };
}

// The lines teamChoices adds under its header: the night's memory (the latest snapshot), [] when off or empty.
export function memoryLines() {
  if (!store.learningOn()) return [];
  const m = store.snapshot()?.memory || '';
  return m ? m.split('\n').filter(Boolean) : [];
}

// Marks each option { fingerprint } that was vetoed: the first time it comes back after the no it is reproposed, from
// the second time on it is blocked. "Comes back" counts every earlier prediction that offered it, exploration included.
export function vetoGuard(options, { asOf = Date.now() } = {}) {
  const t = new Date(asOf).getTime();
  const nos = new Map(vetoes(t).map(v => [v.fingerprint, Date.parse(v.first)]));
  if (!nos.size) return options;
  const preds = eventsAll({ kind: 'predict', action: 'rank' }).filter(before(t));
  return options.map(o => {
    const fp = o.fingerprint || fingerprint(o.what);
    if (!nos.has(fp)) return o;
    const since = nos.get(fp);
    const back = preds.filter(e => Date.parse(e.at) >= since && (e.payload.options || []).some(x => x.fingerprint === fp)).length;
    return back ? { ...o, blocked: true } : { ...o, reproposed: true };
  });
}
