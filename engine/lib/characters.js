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
// Each brand has its own folder (dir): the one its kit names under system/ (files.characters), else
// <data>/brands/<brand id>/characters, made empty when missing. Reads only: nothing here writes a sheet.
// ENGINE_CHARACTERS_DIR points elsewhere (the tests use their own sheets).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA_DIR } from './config.js';
import { brandCtx } from './brand-kit-store.js';

export const SCHEMA = 'vetto.character/1';
export function dir(ctx) {
  if (process.env.ENGINE_CHARACTERS_DIR) return path.resolve(process.env.ENGINE_CHARACTERS_DIR);
  const c = ctx || brandCtx();
  if (c.files?.characters) return path.resolve(ROOT, '..', 'system', c.files.characters);
  const own = path.join(DATA_DIR, 'brands', String(c.core.id), 'characters');
  fs.mkdirSync(own, { recursive: true });
  return own;
}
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
    // The short form for the video models, when the sheet writes one ({ face, outfit, style, keep: [3], avoid: [3] }, all
    // optional); otherwise brief() makes it from the full sheet.
    video: raw.video && typeof raw.video === 'object' ? { face: str(raw.video.face, 300), outfit: str(raw.video.outfit, 300), style: raw.look === 'ps2' ? str(raw.video.style, 240) : '',
      keep: strings(raw.video.keep, 3, 120), avoid: strings(raw.video.avoid, 3, 100) } : null,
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

// ---------------------------------------------------------------- the short form, for the video models
// The full sheet (describe) is for the pictures (Nano Banana) and the page. A video model given all of it dropped details:
// Fred's Seedance prompt of 11 Oct was 2,879 characters, against about 1,300 on 8 Oct, and his PS2 look did not come
// through while the second dancer kept his own shirt and watch. The short form keeps what says who he is at a glance:
// the face (his age, his hair and the features his "keep" list does not already say), the whole outfit, the style (PS2
// only), and the first three of his "keep" and "avoid" lists, which the sheet orders by weight. A sheet can write its own
// short form (`video`); otherwise it is made here from the full one, the same way every time.
const STOP = new Set('the and with his her its their one not than much very only that this from into onto over for are was its his'.split(' '));
const wordsOf = s => new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)));
// A clause another line already says: half its words or more are in that line.
const saidBy = (clause, line) => { const w = wordsOf(clause); const by = wordsOf(line); let n = 0; for (const x of w) if (by.has(x)) n += 1; return w.size > 0 && n / w.size >= 0.5; };
// A line cut at its last clause (comma, semicolon or colon) within `max` characters, else at a word.
export function clip(s, max) {
  const t = bare(s);
  if (t.length <= max) return t;
  const head = t.slice(0, max + 1);
  const at = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': '));
  return (at > max * 0.4 ? head.slice(0, at) : head.slice(0, head.lastIndexOf(' '))).replace(/[,;:\s]+$/, '');
}
// Which features say most about a face, for when only some fit. A clause naming none goes on the one before it ("deeper
// magenta at the back and sides" belongs to the hair).
const FEATURES = [[/hair|buzz|\bcut\b|bald|braid|fringe|bangs|curl|ponytail/i, 5], [/mole|scar|tattoo|freckle|birthmark|piercing/i, 4], [/face|chin|jaw|cheek|nose|feature/i, 4],
  [/eye|brow|lash/i, 3], [/stubble|beard|moustache|mustache|shaven/i, 3], [/skin/i, 3], [/mouth|lip|teeth|smile/i, 2]];
// His face in one phrase: who he is (his height and build left out: the pictures show them) with the features that fit in
// `budget` characters, the most telling first, those his keep list says already left out, in the sheet's order.
export function faceOf(who, keep = [], budget = 200) {
  const t = String(who || '').trim().replace(/[.;,]+$/, '').replace(/\s*\([^)]*\)/g, '');
  const colon = t.indexOf(': ');
  const intro = (colon > 0 ? t.slice(0, colon) : t).replace(/,?\s*(about\s+)?\d{3}\s*cm(\s+tall)?/gi, '').replace(/,?\s*\b(with|and)\s+([^,]*?,\s*)?[^,]*?\bbuild\b/gi, '').trim();
  if (colon < 0) return intro;
  const parts = [];
  for (const x of t.slice(colon + 2).split(/,\s+/)) {
    const text = x.replace(/^(and|with)\s+/i, '').trim();
    const hit = FEATURES.find(([re]) => re.test(text));
    if (!text) continue;
    if (!hit && parts.length) parts.at(-1).text += `, ${text}`;
    else parts.push({ text, rank: hit ? hit[1] : 1, i: parts.length });
  }
  const own = parts.filter(p => !keep.some(k => saidBy(p.text, k)));
  const chosen = [];
  let used = 0;
  for (const p of [...own].sort((a, b) => b.rank - a.rank || a.i - b.i)) {
    if (used + p.text.length + 2 > budget) continue;
    chosen.push(p);
    used += p.text.length + 2;
  }
  const list = chosen.sort((a, b) => a.i - b.i).map(p => p.text);
  if (!list.length) return intro;
  return `${intro} with ${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]}`;
}
// The short form's parts. `face` is the budget for his features; the rest are cut at a clause.
export function brief(c, { face = 200, keep = 3, avoid = 3 } = {}) {
  if (!c) return null;
  const own = c.video || {};
  const keeps = (own.keep?.length ? own.keep : c.must_keep).slice(0, keep).map(k => clip(k, 80));
  return {
    pronoun: /\b(woman|girl|lady|she)\b/i.test(c.who) ? 'she' : 'he',
    face: own.face ? bare(own.face) : faceOf(c.who, keeps, face),
    style: c.look === 'ps2' ? clip(own.style || c.style, 170).replace(/:\s+/g, ', ') : '',
    outfit: clip(own.outfit || c.outfit, 300),
    keep: keeps,
    avoid: (own.avoid?.length ? own.avoid : c.never).slice(0, avoid).map(a => clip(a, 64)),
  };
}
const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// `replacing`: he takes someone's place in a video, so the outfit is said from the very first frame, with nothing of theirs.
const sentencesOf = (b, name, replacing) => {
  const he = cap(b.pronoun);
  const his = b.pronoun === 'she' ? 'her' : 'his';
  return [b.face && `${name} is ${lowerFirst(b.face)}.`,
    b.style && `${he} is drawn as ${lowerFirst(b.style)}, as in ${his} reference images; only ${b.pronoun} has this look, the place keeps its own.`,
    b.outfit && (replacing ? `From the very first frame ${b.pronoun} wears ${lowerFirst(b.outfit)}, and nothing of the original person's clothes, watch or jewellery stays.`
      : `${he} wears ${lowerFirst(b.outfit)}.`),
    b.keep.length && `Keep: ${b.keep.join('; ')}.`,
    b.avoid.length && `Avoid: ${b.avoid.join('; ')}.`].filter(Boolean).join(' ');
};
// The short form in plain sentences, within `max` characters when it can: when it is too long, fewer of his features (his
// hair stays longest), then fewer "avoid", then fewer "keep". The outfit and the style always stay whole.
export const SHORT_STEPS = [{}, { face: 150 }, { face: 100 }, { face: 100, avoid: 2 }, { face: 100, avoid: 1 }, { face: 100, avoid: 1, keep: 2 }, { face: 100, avoid: 0, keep: 2 },
  { face: 100, avoid: 0, keep: 1 }, { face: 0, avoid: 0, keep: 1 }];
export function describeShort(c, { name = c?.name, max = 1000, replacing = false } = {}) {
  if (!c) return '';
  let text = '';
  for (const s of SHORT_STEPS) {
    text = sentencesOf(brief(c, s), name, replacing);
    if (text.length <= max) break;
  }
  return text;
}
