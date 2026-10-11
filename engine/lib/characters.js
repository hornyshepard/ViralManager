// Our characters: the team's AI personas, today Fred May (the PS2 look) and Frank Mey (the realistic one), the same
// pink-buzzcut man in two looks (.claude/board/propunere-2026-10-11-personaje.md). Each lives in system/characters/<id>/:
// its sheet character.json (written by vetto-brand, schema vetto.character/1) with its reference pictures next to it.
//   { schema, id, name, look: "realistic" | "ps2", status: "approved" | "draft", approved_by, approved_at, is_ai: true,
//     who (one line for the model), outfit (one line), style (ps2 only), must_keep: [...], never: [...],
//     refs: [{ file, role: "face" | "full" | "waist" | "sheet", approved: true | false }] }
// Only the pictures marked approved reach a model (modelRefs). A character without one is shown on /characters, but
// it is not cast in a plan and nothing is generated with it.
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
// The order a model gets the pictures in: the face first (who he is), then the whole outfit, then the waist-up, then a sheet.
export const ROLES = ['face', 'full', 'waist', 'sheet'];
export const ROLE_LABEL = { face: 'Face', full: 'Full body', waist: 'Waist up', sheet: 'Sheet' };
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
  const refs = (Array.isArray(raw.refs) ? raw.refs : []).slice(0, 12).map(r => {
    const file = String(r?.file || '');
    const plain = file && file === path.basename(file) && PICTURE.test(file) && !file.startsWith('.');
    const exists = Boolean(plain && fs.existsSync(path.join(folder, file)));
    if (!plain) problems.push(`picture "${file}" is not a plain image file name`);
    else if (!exists) problems.push(`picture ${file} is missing`);
    return { file: plain ? file : '', role: ROLES.includes(r?.role) ? r.role : 'full', approved: r?.approved === true, exists };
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

// The pictures a model may get, approved and on disk, face first; `max` of them.
export function modelRefs(c, { max = 4 } = {}) {
  if (!c) return [];
  return c.refs.filter(r => r.approved && r.exists)
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role)).slice(0, Math.max(0, max))
    .map(r => ({ ...r, path: path.join(c.folder, r.file) }));
}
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
