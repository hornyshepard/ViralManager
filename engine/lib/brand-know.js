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

function brainOut(n, seen, section) {
  const rows = all(`SELECT section, rule, yes_example, no_example, status FROM brand_rules WHERE brand_id = ? AND TRIM(rule) != '' ORDER BY position, id`, B());
  const sections = [...new Set(rows.map(r => r.section))];
  if (section && !sections.includes(section)) throw bad(`No Brain section "${section}". Sections: ${sections.join(', ') || 'none'}.`);
  const c = x => clipDeep(x, n, seen);
  return { sections, entries: rows.filter(r => !section || r.section === section).map(r => ({ section: r.section, status: r.status, rule: c(r.rule),
    ...(r.yes_example ? { yes_example: c(r.yes_example) } : {}), ...(r.no_example ? { no_example: c(r.no_example) } : {}) })) };
}

function charactersOut(n, seen) {
  return characters.list().map(c => ({ id: c.id, name: c.name, look: c.look, status: c.status, who: clipDeep(c.who, n, seen), outfit: clipDeep(c.outfit, n, seen),
    must_keep: c.must_keep, never: c.never,
    pictures: c.refs.filter(r => r.exists).map(r => ({ role: r.role, approved: r.approved, file: r.file, download: url(`character/${c.id}/${r.file}`) })) }));
}

function filesOut() {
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
    .map(p => ({ kind: 'reference', source: p.source, url: p.url, thumb: p.thumb, why: p.reason || undefined }));
  return { files, references: refs,
    note: 'Download a file with the same key: Authorization: Bearer <key>. A reference is a public link the team picked, not a Vetto file.' };
}

// The whole answer within BUDGET: long text is cut harder until it fits. part opens one part (kit, brain, characters, files).
export function brandKnow({ part = null, section = null } = {}) {
  if (part && !PARTS.includes(part)) throw bad(`part: one of ${PARTS.join(', ')}.`);
  if (section && part !== 'brain') throw bad('section: only with part "brain".');
  const core = brandCtx().core;
  const steps = part ? [4000, 1500, 600, 250] : [400, 200, 100, 50];
  for (const n of steps) {
    const seen = { hit: false };
    const body = { brand: { id: core.id, slug: core.slug, name: core.name } };
    if (!part || part === 'kit') body.kit = kitOut(n, seen);
    if (!part || part === 'brain') body.brain = brainOut(n, seen, section);
    if (!part || part === 'characters') body.characters = charactersOut(n, seen);
    if (!part || part === 'files') body.files = filesOut();
    if (size(body) <= BUDGET) {
      return { ...body, clipped: seen.hit,
        ...(seen.hit ? { how_to_read_more: `Long text is cut. Open one part whole with part (${PARTS.join(', ')}); the Brain by section with part "brain" and section.` } : {}) };
    }
  }
  throw bad(`This is longer than the chat takes even cut short.${part === 'brain' && !section ? ' Pass section.' : ''}`);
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
