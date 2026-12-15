// What Vetto knows about a brand, in one answer for the chat (GET /api/v1/brand/kit, MCP vetto_brand, Dec 2026, "break #4"):
// the kit (with its hard rules), the Brain (what /brand shows), the characters and the brand's files as download links, so
// a local skill makes a picture that follows the brand. The answer is kept under 15,000 characters (the chat takes 20,000):
// long text is clipped (clipped: true) and a part is opened whole with ?part= (and ?section= for one Brain section).
// A download is a path under /api/v1/brand/files/ that needs the same key; a file is only ever one of THIS brand's.
import fs from 'node:fs';
import path from 'node:path';
import { all } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { faceOf, fontsOf } from './brandbook.js';
import * as characters from './characters.js';
import * as references from './references.js';
import { config } from './config.js';

export const BUDGET = 15000;
export const PARTS = ['kit', 'brain', 'characters', 'files'];
// Kit groups left out: money, links, accounts and switches are not what a picture follows (and never secrets).
const HIDDEN = new Set(['core', 'store', 'ads', 'links', 'capabilities', 'people', 'files', 'brain']);
const size = x => JSON.stringify(x ?? null).length;
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

// Strings longer than n are cut (seen.hit = true); the hard rules always come whole.
function clipDeep(v, n, seen) {
  if (typeof v === 'string') { if (v.length <= n) return v; seen.hit = true; return `${v.slice(0, n)}…`; }
  if (Array.isArray(v)) return v.map(x => clipDeep(x, n, seen));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clipDeep(x, n, seen)]));
  return v;
}
const url = p => `${config.baseUrl}/api/v1/brand/files/${p}`;

function kitOut(n, seen) {
  const out = {};
  for (const [g, v] of Object.entries(brandCtx())) {
    if (HIDDEN.has(g)) continue;
    out[g] = g === 'hard_rules' ? v : clipDeep(v, n, seen);
  }
  return out;
}

const clipStr = (v, n) => { const t = String(v ?? ''); return t.length <= n ? t : `${t.slice(0, n)}…`; };

// Every non-empty Brain entry, in the page's order, each cut to n characters.
function brainRows(n, seen, section) {
  const rows = all(`SELECT section, rule, yes_example, no_example, status FROM brand_rules WHERE brand_id = ? AND TRIM(rule) != '' ORDER BY position, id`, B());
  const names = [...new Set(rows.map(r => r.section))];
  if (section && !names.includes(section)) throw bad(`No Brain section "${section}". Sections: ${names.join(', ') || 'none'}.`);
  const c = x => clipDeep(x, n, seen);
  const sections = names.map(x => ({ section: x, entries: rows.filter(r => r.section === x).length }));
  return { sections, entries: rows.filter(r => !section || r.section === section).map(r => ({ section: r.section, status: r.status, rule: c(r.rule),
    ...(r.yes_example ? { yes_example: c(r.yes_example) } : {}), ...(r.no_example ? { no_example: c(r.no_example) } : {}) })) };
}

const characterRows = (n, seen) => characters.list().map(c => ({ id: c.id, name: c.name, look: c.look, status: c.status, who: clipDeep(c.who, n, seen), outfit: clipDeep(c.outfit, n, seen),
  must_keep: clipDeep(c.must_keep, n, seen), never: clipDeep(c.never, n, seen),
  pictures: c.refs.filter(r => r.exists).map(r => ({ role: r.role, approved: r.approved, file: r.file, download: url(`character/${c.id}/${r.file}`) })) }));

// The brand's own files (few: the logo, the icon, the fonts) and the references the team picked (links, up to 30).
function fileRows() {
  const ctx = brandCtx();
  const files = [];
  const face = faceOf(ctx);
  if (face && fs.existsSync(face.file)) files.push({ kind: 'logo', name: path.basename(face.file), download: url('logo') });
  const icon = ctx.look?.logo?.app_icon;
  if (face && icon && fs.existsSync(path.join(path.dirname(face.file), path.basename(icon)))) files.push({ kind: 'app_icon', name: icon, download: url('app-icon') });
  let fonts = {};
  try { fonts = fontsOf(ctx); } catch { fonts = {}; }
  for (const [k, key] of [['display', 'display'], ['reading', 'reading'], ['reading_bold', 'readingBold']]) {
    const f = fonts[key];
    if (f?.file && fs.existsSync(f.file)) files.push({ kind: `font_${k}`, family: f.family, name: f.name, download: url(`font/${k}`) });
  }
  const refs = references.picks({ limit: 200 }).filter(p => p.verdict === 'yes' && (p.url || p.thumb)).slice(0, 30)
    .map(p => ({ kind: 'reference', source: p.source, url: p.url, thumb: p.thumb, why: p.reason ? clipStr(p.reason, 300) : undefined }));
  return { files, refs };
}
const FILES_NOTE = 'Download a file with the same key: Authorization: Bearer <key>. A reference is a public link the team picked, not a Vetto file.';

// A list in pages of whole items, each page within PAGE characters.
const PAGE = 12000;
function pageOf(list, page) {
  const pages = [[]];
  let n = 0;
  for (const x of list) {
    const w = size(x) + 1;
    if (n + w > PAGE && pages.at(-1).length) { pages.push([]); n = 0; }
    pages.at(-1).push(x); n += w;
  }
  const at = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages.length);
  return { total: list.length, page: at, pages: pages.length, items: pages[at - 1], ...(at < pages.length ? { next: `page ${at + 1}` } : {}) };
}

const OPEN = { kit: 'part "kit"', brain: 'part "brain" (and section, page)', characters: 'part "characters" (page): their pictures with download links', files: 'part "files" (page)' };

// The kit within the room it has: long text cut harder, then only the hard rules and the names of the other groups.
function kitFit(room, steps, seen) {
  for (const n of steps) { const k = kitOut(n, seen); if (size(k) <= room) return k; }
  const k = kitOut(1e9, { hit: false });
  seen.hit = true;
  return { hard_rules: k.hard_rules, groups: Object.keys(k).filter(g => g !== 'hard_rules'), note: 'The kit is too long to show here: open it with part "kit".' };
}

// The answer, always within BUDGET. With no part: a summary of each part (counts, names, the first few entries, no picture
// links) and how to open each one. With a part: that part whole, its lists in pages (page).
export function brandKnow({ part = null, section = null, page = null } = {}) {
  if (part && !PARTS.includes(part)) throw bad(`part: one of ${PARTS.join(', ')}.`);
  if (section && part !== 'brain') throw bad('section: only with part "brain".');
  const core = brandCtx().core;
  const brand = { id: core.id, slug: core.slug, name: core.name };
  const seen = { hit: false };
  const done = body => ({ brand, ...body, clipped: seen.hit,
    ...(seen.hit ? { how_to_read_more: `Long text is cut. Open one part whole with ${PARTS.map(p => OPEN[p]).join('; ')}.` } : {}) });

  if (part === 'kit') return done({ kit: kitFit(BUDGET - 500, [4000, 1500, 600, 250, 100], seen) });
  if (part === 'brain') {
    const { sections, entries } = brainRows(600, seen, section);
    const { items, ...paging } = pageOf(entries, page);
    return done({ brain: { sections, ...paging, entries: items } });
  }
  if (part === 'characters') return done({ characters: pageOf(characterRows(600, seen), page) });
  if (part === 'files') { const { files, refs } = fileRows(); return done({ files: { ...pageOf([...files, ...refs], page), note: FILES_NOTE } }); }

  const brain = brainRows(150, seen);
  const { files, refs } = fileRows();
  const people = characterRows(150, seen);
  const rest = {
    brain: { sections: brain.sections, total: brain.entries.length, first: [] },
    characters: { total: people.length, items: [] },
    files: { files, references: refs.length, note: FILES_NOTE },
    open: Object.fromEntries(PARTS.map(p => [p, `vetto_brand with ${OPEN[p]}`])),
  };
  // the kit takes what the rest leaves; the rest is cut shorter when even a small kit does not fit
  for (const [shown, who] of [[5, 150], [2, 60], [0, 0]]) {
    rest.brain.first = brain.entries.slice(0, shown);
    rest.characters.items = people.slice(0, shown ? 20 : 5).map(c => ({ id: c.id, name: c.name, look: c.look, status: c.status,
      ...(who ? { who: clipStr(c.who, who), outfit: clipStr(c.outfit, who) } : {}), must_keep: c.must_keep.length, never: c.never.length, pictures: c.pictures.length }));
    const k = kitFit(BUDGET - size({ brand, ...rest }) - 300, [400, 200, 100, 50], seen);
    if (size({ brand, kit: k, ...rest }) <= BUDGET) return done({ kit: k, ...rest });
  }
  throw bad('This brand\'s answer does not fit the chat: open one part with part.');
}

// The file behind a download path, or null. Only this brand's: the logo and icon of its look, its fonts, and a picture its
// character sheet lists (characters.refFile). Nothing is built from a name a person typed.
export function fileFor(kind, a, b) {
  const ctx = brandCtx();
  const there = f => (typeof f === 'string' && fs.existsSync(f) ? f : null);
  if (kind === 'character') return there(characters.refFile(a, b));
  if (kind === 'font') return there(fontsOf(ctx)[{ display: 'display', reading: 'reading', reading_bold: 'readingBold' }[a]]?.file);
  const face = faceOf(ctx);
  if (!face) return null;
  if (kind === 'logo') return there(face.file);
  const icon = ctx.look?.logo?.app_icon;
  return icon ? there(path.join(path.dirname(face.file), path.basename(icon))) : null;
}
