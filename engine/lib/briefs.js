// The brief before a design piece (research/figma-plugin/PLAN.md §2, decided 9 Dec 2026, VETTO.md §4: "Other design
// pieces only after a full brief: purpose, what it must do, how it looks, which blocks"). A brief is for one thing:
//   target 'piece'   a static or a carousel (its uid): it is made only after its brief is approved (the gate below)
//   target 'avatar'  a brand's AI avatar: no picture of it is sent to generation before its brief is approved
// Vetto fills what it already knows (the batch's funnel stage, the kit's language, the approved look stage) and asks only
// for the rest, one question at a time (`next`), as taps where it can. The "how it looks" part is a VISUAL brief: at
// least 3 references the person picked (or their reason for none); the reference picker fills them (lib/references.js).
// States, never "done": brief missing · brief asked · brief written · brief approved. Approved needs the person: in the
// app, or their own words passed on by an agent (said_by "person"); it is a line of the one decision log, with the words.
// A change after the yes takes the brief back to written: it needs a new yes.
// Web pages: Vetto makes none yet (D1, 9 Dec 2026), so a brief for a page is refused with CANNOT_PAGE.
import crypto from 'node:crypto';
import { db, one, run, json } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as stages from './stages.js';
import * as ledger from './ledger.js';
import * as decisions from './decisions.js';

db.exec(`CREATE TABLE IF NOT EXISTS briefs (
  id TEXT PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), target TEXT NOT NULL, target_id TEXT,
  fields TEXT NOT NULL DEFAULT '{}', state TEXT NOT NULL DEFAULT 'asked', approved_words TEXT, approved_by INTEGER, approved_at TEXT,
  created_by INTEGER, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS briefs_target ON briefs (brand_id, target, target_id) WHERE target_id IS NOT NULL');

export const CANNOT_PAGE = 'Vetto does not make web pages yet (decided 9 Dec 2026), landing pages included. It can make the statics or a carousel for it.';
// The kinds of piece that are design pieces: made only after an approved brief.
export const DESIGN_KINDS = ['static', 'carousel'];
export const STATES = [['missing', 'brief missing'], ['asked', 'brief asked'], ['written', 'brief written'], ['approved', 'brief approved']];
export const stateLabel = k => STATES.find(([s]) => s === k)?.[1] || null;
export const MIN_REFS = 3;
const FORMATS = ['1080x1920', '1080x1350', '1080x1080', '1200x628', '300x250', '728x90'];
const BLOCKS = ['headline', 'body', 'picture', 'product', 'price', 'offer', 'cta', 'logo', 'person', 'list', 'number'];
const MARKS = ['logo', 'face', 'mascot', 'character'];
const MADE_WHERE = ['engine', 'figma-hand', 'figma-claude'];
const MAX = { text: 600, words: 500, list: 20, refs: 30 };

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, n = MAX.text) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);
const lower = v => String(v ?? '').trim().toLowerCase();

// ---------------------------------------------------------------- the fields, in the order they are asked
// group: VETTO.md §4's four parts plus how it is made. need: for which targets it is required (a function of the brief).
const piece = b => b.target === 'piece';
const avatar = b => b.target === 'avatar';
const carousel = b => b.kind === 'carousel';
export const FIELDS = [
  // purpose
  { key: 'purpose', group: 'Purpose', type: 'text', need: piece, ask: 'What is the one thing the viewer must do or remember?' },
  { key: 'funnel', group: 'Purpose', type: 'choice', options: ['TOFU', 'MOFU', 'BOFU'], need: piece, ask: 'Which funnel stage is it for?' },
  { key: 'audience', group: 'Purpose', type: 'text', need: piece, ask: 'Who sees it, in a few words?' },
  // what it must do
  { key: 'action', group: 'What it must do', type: 'text', need: piece, ask: 'What should the viewer do? (the CTA words, or "nothing, just remember us")' },
  { key: 'link', group: 'What it must do', type: 'text', need: piece, ask: 'Where does it lead? (a tracked link, a page, or "none")' },
  { key: 'facts', group: 'What it must do', type: 'text', need: piece, ask: 'Which facts may it say (prices, offers, "coming soon")? "None" is fine. Nothing is invented.' },
  // how it looks (the visual brief)
  { key: 'branded', group: 'How it looks', type: 'yesno', need: piece, ask: 'Branded, or a piece that does not look like an ad from us?' },
  { key: 'look', group: 'How it looks', type: 'text', need: b => piece(b) || avatar(b), ask: 'Which look does it follow: the approved visual language, a reference, or something else?' },
  { key: 'marks', group: 'How it looks', type: 'marks', need: piece, ask: 'Logo, face, mascot, a character: which of them may be in it? Each one yes or no.' },
  { key: 'references', group: 'How it looks', type: 'refs', need: b => piece(b) || avatar(b), ask: `Pick at least ${MIN_REFS} references that feel right (or say why none).` },
  { key: 'avoid', group: 'How it looks', type: 'text', need: () => false, ask: 'Anything it must not have (words, colours, pictures)?' },
  // which blocks
  { key: 'format', group: 'Which blocks', type: 'choice', options: FORMATS, need: piece, ask: 'Which size?' },
  { key: 'slides', group: 'Which blocks', type: 'number', need: b => piece(b) && carousel(b), ask: 'How many slides?' },
  { key: 'blocks', group: 'Which blocks', type: 'list', options: BLOCKS, need: piece, ask: 'Which blocks, in order (headline, picture, price, CTA…)?' },
  { key: 'copy', group: 'Which blocks', type: 'text', need: piece, ask: 'The words of each text block (Vetto can propose them; you change them).' },
  { key: 'language', group: 'Which blocks', type: 'text', need: piece, ask: 'In which language?' },
  // the avatar
  { key: 'who', group: 'The avatar', type: 'text', need: avatar, ask: 'Who is the avatar: age, the kind of person, what they do?' },
  { key: 'style', group: 'The avatar', type: 'choice', options: ['realistic', 'drawn'], need: avatar, ask: 'Realistic or drawn?' },
  { key: 'clothes', group: 'The avatar', type: 'text', need: avatar, ask: 'What do they wear, usually?' },
  { key: 'setting', group: 'The avatar', type: 'text', need: avatar, ask: 'Where are they usually seen?' },
  { key: 'must_keep', group: 'The avatar', type: 'list', need: avatar, ask: 'What must always stay the same (hair, a prop, a colour)?' },
  { key: 'never', group: 'The avatar', type: 'list', need: avatar, ask: 'What must the avatar never do or look like?' },
  { key: 'where', group: 'The avatar', type: 'text', need: avatar, ask: 'Where will the avatar appear (which accounts, which kind of posts)?' },
  { key: 'real_person', group: 'The avatar', type: 'yesno', need: avatar, ask: 'Is it based on a real person? (Then that person\'s consent comes first.)' },
  // how it is made
  { key: 'made_where', group: 'Making', type: 'choice', options: MADE_WHERE, need: piece, ask: 'Where is it made: Vetto\'s statics, Figma by hand (the plugin), or Figma by Claude?' },
  { key: 'options', group: 'Making', type: 'number', need: () => false, ask: 'How many options to choose from? (3 by default)' },
];
const FIELD = Object.fromEntries(FIELDS.map(f => [f.key, f]));

// One field's value, cleaned; undefined when it is empty (so it stays missing).
function clean(f, v) {
  if (v === null || v === undefined) return undefined;
  switch (f.type) {
    case 'text': { const s = str(v); return s || undefined; }
    case 'choice': {
      const s = lower(v).replace(/×/g, 'x').replace(/\s+/g, '');
      const hit = f.options.find(o => lower(o) === s);
      if (!hit) throw bad(`${f.key}: one of ${f.options.join(', ')}.`);
      return hit;
    }
    case 'yesno': {
      if (typeof v === 'boolean') return v;
      const s = lower(v);
      if (['yes', 'y', 'true', 'da'].includes(s)) return true;
      if (['no', 'n', 'false', 'nu'].includes(s)) return false;
      throw bad(`${f.key}: yes or no.`);
    }
    case 'number': {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 20) throw bad(`${f.key}: a whole number from 1 to 20.`);
      return n;
    }
    case 'list': {
      const xs = (Array.isArray(v) ? v : String(v).split(/[,\n]/)).map(x => str(x, 120)).filter(Boolean).slice(0, MAX.list);
      if (f.options) { const off = xs.filter(x => !f.options.includes(lower(x))); if (off.length) throw bad(`${f.key}: each one of ${f.options.join(', ')} (not ${off.join(', ')}).`); return xs.map(lower); }
      return xs.length ? xs : undefined;
    }
    case 'marks': {
      if (typeof v !== 'object' || Array.isArray(v)) throw bad(`marks: { ${MARKS.map(m => `${m}: yes|no`).join(', ')} }.`);
      const out = {};
      for (const m of MARKS) if (v[m] !== undefined) out[m] = clean({ key: `marks.${m}`, type: 'yesno' }, v[m]);
      const extra = Object.keys(v).filter(k => !MARKS.includes(k));
      if (extra.length) throw bad(`marks: only ${MARKS.join(', ')} (not ${extra.join(', ')}).`);
      return out;
    }
    case 'refs': {
      // [{ ref, source?, words? }] or { none: "reason" }
      if (v && typeof v === 'object' && !Array.isArray(v) && v.none !== undefined) { const why = str(v.none, MAX.words); if (!why) throw bad('references.none: say why no references.'); return { none: why }; }
      const xs = (Array.isArray(v) ? v : [v]).map(x => (typeof x === 'string' ? { ref: x } : x)).filter(x => x && typeof x === 'object')
        .map(x => ({ ref: str(x.ref, 1000), source: str(x.source, 40) || null, words: str(x.words, MAX.words) || null, pick: x.pick ?? null })).filter(x => x.ref).slice(0, MAX.refs);
      return xs.length ? xs : undefined;
    }
    default: return undefined;
  }
}
const filled = (f, v, b) => {
  if (v === undefined || v === null) return false;
  if (f.type === 'marks') return MARKS.every(m => typeof v[m] === 'boolean');
  if (f.type === 'refs') return Boolean(v.none) || (Array.isArray(v) && v.length >= MIN_REFS);
  if (f.key === 'real_person' && avatar(b)) return v === false;   // a real person needs consent first: not through this brief
  return true;
};

// ---------------------------------------------------------------- reading
const row = id => one('SELECT * FROM briefs WHERE id = ? AND brand_id = ?', String(id || ''), B());
const rowFor = (target, targetId) => one('SELECT * FROM briefs WHERE brand_id = ? AND target = ? AND target_id = ?', B(), target, String(targetId));

// What a brief answers: its fields, what is still missing and the next question (with its options when it is a tap).
export function out(r, { kind = null } = {}) {
  const fields = json(r.fields, {});
  const b = { target: r.target, kind: kind || fields._kind || null };
  const need = FIELDS.filter(f => f.need(b));
  const missing = need.filter(f => !filled(f, fields[f.key], b)).map(f => f.key);
  const nf = missing.length ? FIELD[missing[0]] : null;
  const realPerson = r.target === 'avatar' && fields.real_person === true;
  const { _kind, _from, ...shown } = fields;
  return {
    id: r.id, target: r.target, target_id: r.target_id, kind: b.kind, state: r.state, state_label: stateLabel(r.state),
    fields: shown, from: _from || {}, missing,
    next: realPerson ? { key: 'real_person', ask: 'This avatar is based on a real person: their consent comes first, with their words, before any brief. Vetto stops here.' }
      : nf ? { key: nf.key, group: nf.group, ask: nf.ask, ...(nf.options ? { options: nf.options } : {}), ...(nf.type === 'yesno' ? { options: ['yes', 'no'] } : {}),
        ...(nf.type === 'marks' ? { options: MARKS } : {}) } : null,
    approved: r.state === 'approved' ? { words: r.approved_words, by: r.approved_by ? one('SELECT name FROM users WHERE id = ?', r.approved_by)?.name || null : null, at: r.approved_at } : null,
    note: missing.length ? `${missing.length} thing${missing.length === 1 ? '' : 's'} still to answer, one at a time.` : r.state === 'approved' ? 'Approved: the piece may be made.' : 'Complete: it needs the person\'s yes, in their own words.',
  };
}

export function get(id) {
  const r = row(id);
  if (!r) throw bad(`No brief ${str(id, 40)} in this brand.`, 404);
  return out(r);
}

// The brief of a piece: { id, state, … }, or a "missing" answer with what Vetto would fill and the first question.
export function ofPiece(p) {
  if (p.kind === 'page') throw bad(CANNOT_PAGE, 422);
  if (!DESIGN_KINDS.includes(p.kind)) return { target: 'piece', target_id: p.id, state: 'none', state_label: 'no brief needed', note: `Only ${DESIGN_KINDS.join(' and ')} pieces need a brief before they are made.` };
  const r = rowFor('piece', p.id);
  if (r) return out(r, { kind: p.kind });
  const pre = prefill(p);
  const fake = { id: null, target: 'piece', target_id: p.id, fields: JSON.stringify({ ...pre.fields, _kind: p.kind, _from: pre.from }), state: 'missing' };
  return { ...out(fake, { kind: p.kind }), state: 'missing', state_label: stateLabel('missing') };
}
// What the brief of a piece says in one line, for the piece's own answer.
export function pieceLine(p) {
  if (!DESIGN_KINDS.includes(p.kind)) return null;
  const r = rowFor('piece', p.id);
  if (!r) return { id: null, state: 'missing', state_label: stateLabel('missing') };
  const o = out(r, { kind: p.kind });
  return { id: o.id, state: o.state, state_label: o.state_label, missing: o.missing.length };
}

// ---------------------------------------------------------------- what Vetto already knows
function prefill(p = null) {
  const fields = {}, from = {};
  const l = p?.batch?.level ? String(p.batch.level).toUpperCase().match(/\b(TOF|MOF|BOF)U?\b/)?.[1] : null;   // the batch shows TOF, MOF, BOF (lib/board.js)
  const lvl = l ? `${l}U` : null;
  if (lvl) { fields.funnel = lvl; from.funnel = 'the batch'; }
  const lang = brandCtx()?.market?.language;
  if (lang) { fields.language = String(lang); from.language = 'the brand kit'; }
  try { if (stages.approved('look')) { fields.look = 'The approved visual language (test file, stage 6)'; from.look = 'the test file'; } } catch { /* no test file yet */ }
  fields.options = 3; from.options = 'the default';
  return { fields, from };
}

// ---------------------------------------------------------------- writing
const SAID_IN = ['page', 'chat', 'api'];
const byPerson = (said_in, saidBy) => said_in === 'page' || saidBy === 'person';

// Fills fields of a brief (making it on the first write) and, with approve, takes the person's yes.
//   target: 'piece' with the piece (from lib/pieces.js get), or 'avatar' with id (null for a new one)
export function write({ target, piece: p = null, id = null }, body = {}, userId = null, { said_in = 'api', request = null } = {}) {
  const where = SAID_IN.includes(said_in) ? said_in : 'api';
  if (target === 'piece') {
    if (p.kind === 'page') throw bad(CANNOT_PAGE, 422);
    if (!DESIGN_KINDS.includes(p.kind)) throw bad(`Only ${DESIGN_KINDS.join(' and ')} pieces take a brief here; a ${p.kind} has none.`);
  } else if (target !== 'avatar') throw bad('target: piece or avatar.');
  let r = target === 'piece' ? rowFor('piece', p.id) : id ? row(id) : null;
  if (target === 'avatar' && id && !r) throw bad(`No brief ${str(id, 40)} in this brand.`, 404);
  const given = body.fields && typeof body.fields === 'object' ? body.fields : {};
  const unknown = Object.keys(given).filter(k => !FIELD[k]);
  if (unknown.length) throw bad(`fields: unknown ${unknown.join(', ')}. The fields: ${FIELDS.map(f => f.key).join(', ')}.`);
  const kind = target === 'piece' ? p.kind : null;
  const changes = {};
  for (const [k, v] of Object.entries(given)) changes[k] = clean(FIELD[k], v);
  if (!r) {
    const pre = target === 'piece' ? prefill(p) : { fields: {}, from: {} };
    const newId = `br_${crypto.randomBytes(6).toString('hex')}`;
    run('INSERT INTO briefs (id, brand_id, target, target_id, fields, state, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      newId, B(), target, target === 'piece' ? p.id : newId, JSON.stringify({ ...pre.fields, _kind: kind, _from: pre.from }), 'asked', userId);
    r = row(newId);
  }
  const fields = { ...json(r.fields, {}) };
  const from = { ...(fields._from || {}) };
  let changed = false;
  for (const [k, v] of Object.entries(changes)) {
    if (JSON.stringify(fields[k]) === JSON.stringify(v)) continue;
    if (v === undefined) delete fields[k]; else fields[k] = v;
    from[k] = where === 'page' ? 'the person' : 'the chat';
    changed = true;
  }
  fields._from = from;
  let o = out({ ...r, fields: JSON.stringify(fields) }, { kind });
  let state = o.missing.length ? 'asked' : 'written';
  if (r.state === 'approved' && !changed) state = 'approved';
  const wasApproved = r.state === 'approved' && changed;
  run("UPDATE briefs SET fields = ?, state = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND brand_id = ?", JSON.stringify(fields), state, r.id, B());
  if (changed) ledger.record({ userId }, { kind: 'change', action: 'brief_fields', subject: { type: 'brief', id: r.id }, payload: { target, target_id: r.target_id, fields: Object.keys(changes), said_in: where, request } });
  if (body.approve === true || lower(body.approve) === 'true') {
    o = out({ ...r, fields: JSON.stringify(fields), state }, { kind });
    if (o.missing.length) throw bad(`The brief is not complete yet: ${o.missing.join(', ')}. ${o.next?.ask || ''}`.trim(), 409);
    const words = str(body.words, MAX.words);
    if (!byPerson(where, lower(body.said_by))) throw bad('Only a person approves a brief: pass their own words, quoted, with said_by "person" (or they approve it in the app).', 403);
    if (!words) throw bad('words: the person\'s yes, in their own words.');
    run("UPDATE briefs SET state = 'approved', approved_words = ?, approved_by = ?, approved_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND brand_id = ?", words, userId, r.id, B());
    const lid = ledger.record({ userId }, { kind: 'change', action: 'brief_approved', subject: { type: 'brief', id: r.id }, payload: { target, target_id: r.target_id, words, said_in: where, request } });
    decisions.record({ about: 'brief', kind: 'brief_approved', subject: { type: target, id: r.target_id }, what: `The ${target === 'avatar' ? 'avatar' : kind}'s brief`,
      verdict: 'yes', words, said_in: where, request, userId, origin: lid ? `learning_events:${lid}` : null, writtenBy: where === 'page' ? 'person' : 'agent', wordsBy: 'person' });
  }
  const done = out(row(r.id), { kind });
  return wasApproved ? { ...done, note: 'Changed after its yes: it needs the person\'s yes again.' } : done;
}

// ---------------------------------------------------------------- the gate (lib/pieces.js, on every move and new piece)
// A design piece goes to "sent to generation" or later only with its brief approved. A piece made by hand and saved
// afterwards may skip it: the skip is kept as a line of the decision log, with the reason (the person's, or the default).
export const GATE_FROM = 'sent_to_generation';
export function gate({ uid = null, kind, madeIn, from = null, to, rankOf, skipReason = '', said_in = 'api', userId = null, request = null, code = '' }) {
  if (!DESIGN_KINDS.includes(kind)) return null;
  if (rankOf(to) < rankOf(GATE_FROM)) return null;
  if (from && rankOf(from) >= rankOf(GATE_FROM)) return null;   // made before the gate, or already past it
  const r = uid ? rowFor('piece', uid) : null;
  if (r?.state === 'approved') return null;
  if (madeIn === 'hand') return { skip: str(skipReason, MAX.words) || 'Made by hand and saved afterwards.', said_in, userId, request, code };
  const o = r ? out(r, { kind }) : null;
  const what = o ? (o.missing.length ? `still to answer: ${o.missing.join(', ')}` : 'complete, waiting for the person\'s yes') : 'not written yet';
  throw bad(`A ${kind} is made only after its brief is approved (VETTO.md §4). The brief is ${what}. Fill it with POST /api/v1/pieces/${uid || '<id>'}/brief (vetto_piece_brief), then the person's yes.${uid ? '' : ' Save the piece as script written first.'}`, 409);
}
// The skip of a hand-made piece, once the piece exists: a decision with its reason.
export function recordSkip(uid, s) {
  if (!s) return;
  const lid = ledger.record({ userId: s.userId }, { kind: 'change', action: 'brief_skipped', subject: { type: 'piece', id: uid }, payload: { reason: s.skip, said_in: s.said_in, request: s.request } });
  decisions.record({ about: 'brief', kind: 'brief_skipped', subject: { type: 'piece', id: uid }, what: `${s.code || uid}: no brief, made by hand`, verdict: 'skip',
    reason: s.skip, said_in: s.said_in, request: s.request, userId: s.userId, origin: lid ? `learning_events:${lid}` : null });
}

// ---------------------------------------------------------------- a reference the person picked (lib/references.js)
// Added to the brief's references, once; a brief already approved goes back to written, as with any change.
export function addReference(id, ref, userId = null, { said_in = 'api', request = null } = {}) {
  const r = row(id);
  if (!r) throw bad(`No brief ${str(id, 40)} in this brand.`, 404);
  const fields = json(r.fields, {});
  const now = Array.isArray(fields.references) ? fields.references : [];
  if (now.some(x => x.ref === ref.ref)) return out(r, { kind: fields._kind || null });
  const next = [...now, { ref: str(ref.ref, 1000), source: str(ref.source, 40) || null, words: str(ref.words, MAX.words) || null, pick: ref.pick ?? null }].slice(-MAX.refs);
  const target = r.target === 'piece' ? { target: 'piece', piece: { id: r.target_id, kind: fields._kind } } : { target: r.target, id: r.id };
  return write(target, { fields: { references: next } }, userId, { said_in, request });
}
