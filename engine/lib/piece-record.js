// How a piece was made (brand page → Pieces → "How it was made"), written by the chat and read by the page and the chat.
// One row per piece in brand_page_items (section 'record', ref "<batch>-<n>"): lib/brandpage.js. Nothing here spends money.
//   kind     ai       generated: nothing real was used as a base
//            adapted  made from a real photo (src = the photo)
//            real     the person's own photo, not changed
//   route    one plain line: "Generated with Nano Banana Pro", "Edited from a photo of the dish"
//   shows    what the picture shows, and how real that is, in plain words
//   src      { label, url }  the real photo used as the base, if any
//   refs     pictures it took inspiration from (their ids on the Pictures page, or links)
//   brief    the brief or the prompt
//   applied  the precedents it followed, written when the piece was recorded: [{ t, v, def }]
// Vetto does not guess: a piece with no record says "Not recorded". A generation linked to a piece records 'ai', with its
// model, its cost and its references; only a person or the agent that knows says 'adapted' or 'real'.
import { one } from './db.js';
import { B } from './brand-context.js';
import * as bp from './brandpage.js';

export const KINDS = ['ai', 'adapted', 'real'];
const text = (v, n = 600) => String(v ?? '').trim().slice(0, n);
const list = (v, n = 8) => (Array.isArray(v) ? v : v ? [v] : []).map(x => text(x, 300)).filter(Boolean).slice(0, n);
export const nameOf = userId => (userId ? one('SELECT name FROM users WHERE id = ?', Number(userId))?.name || '' : '');

// The page's key for a piece: "<batch id>-<number in the batch>".
export function keyOf(uid) {
  const r = one('SELECT batch_id, n FROM board_units WHERE uid = ? AND brand_id = ?', String(uid), B());
  return r ? `${r.batch_id}-${r.n}` : null;
}
export const read = uid => { const k = keyOf(uid); return k ? bp.item('record', k) : null; };

// The precedents a piece's batch follows now: the brand's default, or the batch's own pick.
export function appliedFor(uid) {
  const r = one('SELECT batch_id FROM board_units WHERE uid = ? AND brand_id = ?', String(uid), B());
  if (!r) return [];
  const picks = new Map(bp.items('pick').map(p => [p.ref, p.o]));
  return bp.items('precedent').map(p => ({ t: p.t, v: picks.get(`${r.batch_id}:${p.ref}`) || p.def, def: p.def }));
}

// Write or update a piece's record. Only what is given changes; `applied` is taken once, at the first record.
export function write(uid, made = {}, { userId = null, title = '' } = {}) {
  const key = keyOf(uid);
  if (!key) return null;
  const was = bp.item('record', key) || {};
  const patch = {};
  if (made.kind !== undefined) {
    const k = String(made.kind).toLowerCase();
    if (!KINDS.includes(k)) throw Object.assign(new Error(`kind: one of ${KINDS.join(', ')} (ai: generated; adapted: made from a real photo; real: the person's photo, not changed).`), { status: 400 });
    patch.kind = k;
  }
  for (const f of ['route', 'shows', 'brief', 'model', 'cost']) if (made[f] !== undefined) patch[f] = text(made[f]);
  if (made.source_photo !== undefined || made.src !== undefined) {
    const s = made.src || {};
    const url = text(made.source_photo ?? s.url, 600);
    patch.src = url || s.label ? { label: text(s.label || url.split('/').pop() || 'Photo', 120), url } : null;
  }
  if (made.refs !== undefined) patch.refs = list(made.refs);
  if (made.precedents !== undefined) patch.applied = (Array.isArray(made.precedents) ? made.precedents : []).slice(0, 20).map(p => ({ t: text(p.t || p.name, 120), v: text(p.v ?? p.value, 80), def: text(p.def, 80) }));
  const next = { ...was, ...patch };
  if (!next.kind) next.kind = 'ai';
  if (!next.applied) next.applied = appliedFor(uid);
  if (!next.shows) next.shows = next.kind === 'ai' ? 'Generated. Nothing real was used as a base.' : next.kind === 'adapted' ? 'Made from a real photo, changed.' : 'A real photo, not changed.';
  if (!next.route) next.route = next.kind === 'ai' ? 'Generated' : next.kind === 'adapted' ? 'Edited from a real photo' : 'Used as it was';
  next.t = next.t || title || '';
  bp.put('record', key, Object.fromEntries(Object.entries(next).filter(([k]) => !['id', 'ref', 'by', 'how', 'at'].includes(k))), { by: nameOf(userId) || was.by || '', how: 'chat' });
  return bp.item('record', key);
}
