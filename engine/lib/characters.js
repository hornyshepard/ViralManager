// Our characters: the team's AI personas, today Fred May (the PS2 look) and Frank Mey (the realistic one), the same
// pink-buzzcut man in two looks (.claude/board/propunere-2026-10-11-personaje.md). Each lives in system/characters/<id>/:
// its sheet character.json (written by vetto-brand, schema vetto.character/1) with its reference pictures next to it.
//   { schema, id, name, look: "realistic" | "ps2", status: "approved" | "draft", approved_by, approved_at, is_ai: true,
//     who (one line for the model), outfit (one line), style (ps2 only), must_keep: [...], never: [...],
//     refs: [{ file, role, approved: true | false }] }
// The roles: his pictures (face, full, waist) and his reference sheets (sheet, turnaround, head, height, hands, nails,
// details, emotions, emotions-body; vetto-brand's sheets of 11 Oct 2026). A role this file does not know is shown as
// "Other" and never sent.
// Only the pictures marked approved reach a model (modelRefs), and by default only those that say who he is: face, full,
// waist, sheet, then a turnaround or a head sheet when there is room. The others (height, hands, nails, details, the
// emotions) are for a person, or for a frame that asks for one (`extra`). A character without an approved picture is
// shown on /characters, but it is not cast in a plan and nothing is generated with it.
// Where a character acts:
// - in a plan, as a member of the fixed cast (lib/shots.js cleanLock): its approved pictures go with every first frame
//   that shows it (lib/hypit-source.js references), like BLOB's sheet;
// - "Put our character in" on a video or a photo (lib/character-swap.js).
// Reads only: nothing here writes to the folder. ENGINE_CHARACTERS_DIR points elsewhere (the tests use their own sheets).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

export const SCHEMA = 'vetto.character/1';
export const dir = () => path.resolve(process.env.ENGINE_CHARACTERS_DIR || path.join(ROOT, '..', 'system', 'characters'));
// The order a model gets the pictures in: the face first (who he is), then the whole outfit, then the waist-up, then a
// sheet; a turnaround or a head sheet only when there is room. The rest only when a frame asks (modelRefs `extra`).
export const IDENTITY = ['face', 'full', 'waist', 'sheet'];
export const IF_ROOM = ['turnaround', 'head'];
export const ON_REQUEST = ['height', 'hands', 'nails', 'details', 'emotions', 'emotions-body'];
export const ROLES = [...IDENTITY, ...IF_ROOM, ...ON_REQUEST];
export const PICTURE_ROLES = ['face', 'full', 'waist'];   // his pictures; every other role is a reference sheet
export const ROLE_LABEL = { face: 'Face', full: 'Full body', waist: 'Waist up', sheet: 'Sheet', turnaround: 'Turnaround', head: 'Head',
  height: 'Height', hands: 'Hands', nails: 'Nails', details: 'Details', emotions: 'Emotions', 'emotions-body': 'Body language', other: 'Other' };
export const MAX_REFS = 32;
export const LOOKS = { realistic: 'Realistic', ps2: 'PS2' };
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const PICTURE = /\.(jpe?g|png|webp)$/i;
const str = (v, n) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, n);
const strings = (v, n, len) => (Array.isArray(v) ? v : []).map(x => str(x, len)).filter(Boolean).slice(0, n);

// One sheet, read and checked. A picture counts only when it is a plain file name in the character's own folder, of an
// image type, and on disk; anything else is listed under `problems` and never reaches a model.
function read(id) {
  if (!ID.test(String(id || ''))) return null;
  const folder = path.join(dir(), id);
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.join(folder, 'character.json'), 'utf8')); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const problems = [];
  if (raw.schema !== SCHEMA) problems.push(`schema is ${raw.schema ? `"${raw.schema}"` : 'missing'}, not ${SCHEMA}`);
  if (raw.id && raw.id !== id) problems.push(`id "${raw.id}" differs from the folder name "${id}"`);
  const refs = (Array.isArray(raw.refs) ? raw.refs : []).slice(0, MAX_REFS).map(r => {
    const file = String(r?.file || '');
    const plain = file && file === path.basename(file) && PICTURE.test(file) && !file.startsWith('.');
    const exists = Boolean(plain && fs.existsSync(path.join(folder, file)));
    if (!plain) problems.push(`picture "${file}" is not a plain image file name`);
    else if (!exists) problems.push(`picture ${file} is missing`);
    return { file: plain ? file : '', role: ROLES.includes(r?.role) ? r.role : 'other', approved: r?.approved === true, exists };
  }).filter(r => r.file);
  return {
    id, name: str(raw.name, 60) || id, look: raw.look === 'ps2' ? 'ps2' : 'realistic', status: raw.status === 'approved' ? 'approved' : 'draft',
    approved_by: str(raw.approved_by, 60), approved_at: str(raw.approved_at, 40), is_ai: true,
    who: str(raw.who, 900), outfit: str(raw.outfit, 600), style: raw.look === 'ps2' ? str(raw.style, 600) : '',
    must_keep: strings(raw.must_keep, 12, 240), never: strings(raw.never, 12, 240),
    // What worked in frame so far (vetto-brand's notes), shown on the page; not sent to a model.
    precedents: strings(raw.in_frame_precedents, 8, 400), refs, problems, folder,
  };
}

// Every character with a readable sheet, by name.
export function list() {
  let ids = [];
  try { ids = fs.readdirSync(dir(), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { return []; }
  return ids.map(read).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}
export const get = id => read(id);

// The pictures a model may get, approved and on disk, `max` of them: face, full, waist, sheet, then a turnaround or a head
// sheet when there is room. `extra` adds roles a frame asks for (["hands"] for a close shot of his hands), after those.
export function modelRefs(c, { max = 4, extra = [] } = {}) {
  if (!c) return [];
  const order = [...IDENTITY, ...IF_ROOM, ...extra.filter(r => ON_REQUEST.includes(r))];
  return c.refs.map((r, i) => ({ r, i })).filter(({ r }) => r.approved && r.exists && order.includes(r.role))
    .sort((a, b) => order.indexOf(a.r.role) - order.indexOf(b.r.role) || a.i - b.i).slice(0, Math.max(0, max))
    .map(({ r }) => ({ ...r, path: path.join(c.folder, r.file) }));
}
export const load = get;
// A character can act once at least one of its pictures is approved.
export const usable = c => modelRefs(c, { max: 1 }).length > 0;
export const ready = () => list().filter(usable);
// The file behind one of a character's pictures, for the page; only a picture its sheet lists.
export function refFile(id, file) {
  const c = get(id);
  const r = c?.refs.find(x => x.file === file && x.exists);
  return r ? path.join(c.folder, r.file) : null;
}

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The characters a text names, by their full name as a word ("with Fred May", "fred may"), in the order they are listed.
export function mentioned(text, among = ready()) {
  const t = String(text || '');
  return among.filter(c => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(c.name)}($|[^\\p{L}\\p{N}])`, 'iu').test(t));
}
// The character a cast member stands for: by its id (`character`), or by its exact name.
export function forMember(member, among = ready()) {
  if (!member || member.mascot) return null;
  const id = String(member.character || '');
  const name = String(member.name || '').trim().toLowerCase();
  return among.find(c => (id && c.id === id) || (name && c.name.toLowerCase() === name)) || null;
}

// How a model hears about the character, in plain sentences: who he is, what he wears, and, for the PS2 look, its style.
// No "Label: value" lines, which a model can draw as text.
const bare = s => String(s || '').trim().replace(/[.;,]+$/, '').replace(/:\s+/g, ', ');
// "A young man…" reads "Fred May is a young man…"; a name or an acronym keeps its capital.
const lowerFirst = s => (/^(A|An|The)\s|^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export function describe(c, { name = c?.name } = {}) {
  if (!c) return '';
  return [c.who && `${name} is ${lowerFirst(bare(c.who))}.`, c.outfit && `${name} wears ${lowerFirst(bare(c.outfit))}.`,
    c.style && `${name} keeps the look of the approved pictures: ${lowerFirst(bare(c.style))}.`,
    c.must_keep.length && `Keep on ${name}: ${c.must_keep.map(bare).join('; ')}.`,
    c.never.length && `Avoid on ${name}: ${c.never.map(bare).join('; ')}.`].filter(Boolean).join(' ');
}
