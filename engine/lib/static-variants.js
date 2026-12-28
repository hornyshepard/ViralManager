// "5 headlines" on a finished static (lib/statics.js): one Claude call writes new headlines from the static's ad words and
// the brand (claude.writeHeadlines), and each is drawn as a new static with the same picture, layouts, sizes and ticks,
// on this laptop, free. Each new static is a variant of the one it came from (parent_id, variant_axis 'headline'), so
// they group together, and each has its own link to the pictures, so deleting one never takes another's files.
// A new headline can bring a caution the original did not have (an amount, "up to", a review): that one is not drawn by
// itself and waits on its page for "Draw anyway", as any static does. The cautions the original was drawn past stay
// the team's choice for its variants.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { brandFile, brandFileForRead } from './brand-files.js';
import { all, run, brandText } from './db.js';
import { B } from './brand-context.js';
import * as claude from './claude.js';
import * as trace from './trace.js';
import * as production from './production.js';
import * as statics from './statics.js';
// A brand upload (lib/brand-files.js): upFile to read (brand 1 falls back to the old folder during the one-week window), newFile to write.
const upFile = name => brandFileForRead('uploads', path.basename(String(name)));
const newFile = name => brandFile('uploads', name);

const log = (...a) => console.log('[static variants]', ...a);
export const HEADLINES = 5;
export const COST = 'about $0.05';

export const variantsOf = id => all(`SELECT * FROM productions WHERE parent_id = ? AND brand_id = ? AND kind = 'static' AND variant_axis = 'headline' ORDER BY id`, Number(id), B());
const writing = new Set();
export const busy = id => writing.has(Number(id)) || variantsOf(id).some(v => v.status === 'running' || v.stage === 'waiting to be drawn');

// A new name in the uploads folder for the same picture: a hard link, or a copy where a link does not work.
function linkPicture(file) {
  const from = upFile(file);
  const name = `stat-pic-${crypto.randomBytes(12).toString('hex')}${path.extname(file)}`;
  try { fs.linkSync(from, newFile(name)); } catch { fs.copyFileSync(from, newFile(name)); }
  return name;
}

// Writes the headlines (the Claude call, awaited) and makes the rows. Returns their ids and the promise of the drawing.
export async function makeHeadlines(id, { userId = null } = {}) {
  const p = production.get(id);
  if (!p || p.kind !== 'static') throw new Error('This static does not exist.');
  if (p.status !== 'done') throw new Error('Draw the static first: new headlines vary a finished static.');
  if (busy(p.id)) throw new Error('Its headlines are still being made. Wait for them to finish.');
  writing.add(p.id);
  try {
    const d = statics.designOf(p);
    const list = await trace.context({ task: 'headlines', ref_id: p.id }, async () => {
      const out = await claude.writeHeadlines({ brand: brandText(), words: d.words, ad: d.ad, count: HEADLINES });
      trace.finish({ items: out.length });
      return out;
    });
    if (!list.length) throw new Error('Claude wrote no new headline. Try again.');
    const ids = list.map((h, i) => {
      const pictures = Object.fromEntries(Object.entries(d.pictures).map(([slot, x]) => [slot,
        x && fs.existsSync(upFile(x.file)) ? { ...x, file: linkPicture(x.file) } : x]));
      const design = { ...d, words: { ...d.words, headline: h.headline }, pictures };
      return Number(run(`INSERT INTO productions (brand_id, kind, parent_id, variant_axis, variant_note, radar_item_id, title, design, status, stage, created_by)
        VALUES (?, 'static', ?, 'headline', ?, ?, ?, ?, 'draft', 'waiting to be drawn', ?)`, B(), p.id, h.angle || null, p.radar_item_id,
      `${p.title || 'Static ad'} · headline ${i + 1}`, JSON.stringify(design), userId).lastInsertRowid);
    });
    return { ids, draw: drawAll(p, ids, userId) };
  } finally { writing.delete(p.id); }
}

// One after another (one Chrome at a time), each with the checks a static has.
async function drawAll(parent, ids, userId) {
  const accepted = new Set(statics.checks(statics.designOf(parent), parent.look).cautions);
  for (const id of ids) {
    const v = production.get(id);
    if (!v) continue;
    const { blocking, cautions } = statics.checks(statics.designOf(v), v.look);
    const fresh = cautions.filter(c => !accepted.has(c));
    if (blocking.length || fresh.length) {
      run(`UPDATE productions SET stage = NULL, error = ? WHERE id = ? AND brand_id = ?`, `Not drawn yet: ${[...blocking, ...fresh].join(' ')} Open it to draw it.`, id, B());
      continue;
    }
    try {
      run('UPDATE productions SET stage = NULL WHERE id = ? AND brand_id = ?', id, B());
      await statics.startDraw(id, { anyway: cautions.length > 0, userId });
    } catch (e) {
      log(id, e.message);
      run(`UPDATE productions SET stage = NULL, error = ? WHERE id = ? AND brand_id = ? AND status != 'running'`, String(e.message).slice(0, 600), id, B());
    }
  }
}
