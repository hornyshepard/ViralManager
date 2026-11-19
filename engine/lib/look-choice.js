// Picking a text look (lib/text-looks.js) for a piece or for one of its texts: POST /productions/:id/look with
// { look, target }. The choice is saved at once; where the piece's route is local, it is drawn or rendered again here, free.
// - target "piece": the whole piece (a video, a carousel or a static), on the production row (`look`);
// - "beat:<n>": one beat of a video, numbered from 1 in the beats as saved (the shot list's, or the words over an upload),
//   kept on the beat itself, so it stays with its words;
// - "layer:<n>": the team's words over the footage (lib/material.js), numbered from 1 as listed on the page;
// - "slide:<n>": one slide of a carousel, kept on the slide, so it moves with it.
// `look` is a look's id, with a background or not ("tiktok-classic@box"); "" or "default" goes back to the default (the
// branding's for a piece, the piece's for a text).
import { json, run } from './db.js';
import { B } from './brand-context.js';
import * as production from './production.js';
import * as carousel from './carousel.js';
import * as statics from './statics.js';
import { isLook, lookOf, pieceLook, look as lookNamed } from './text-looks.js';

export function targetOf(t = 'piece') {
  const m = /^(piece)$|^(beat|layer|slide):([1-9]\d{0,2})$/.exec(String(t ?? 'piece').trim());
  if (!m) return null;
  return m[1] ? { kind: 'piece', name: 'piece' } : { kind: m[2], n: Number(m[3]), name: `${m[2]}:${m[3]}` };
}
const TARGETS = { generate: ['piece', 'beat', 'layer'], upload: ['piece', 'beat', 'layer'], variant: ['piece', 'beat', 'layer'], carousel: ['piece', 'slide'], static: ['piece'] };
const WHAT = { beat: 'beat', layer: 'text over the footage', slide: 'slide' };

// Saves the choice and says what happens next. `render` is the free drawing or render it started (a promise that does
// not reject), or nothing when the look waits for the next draw or build.
export function setLook(id, { look = '', target = 'piece' } = {}, userId = null) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  const t = targetOf(target);
  if (!t || !(TARGETS[p.kind] || []).includes(t.kind)) throw new Error(`Pick where the look goes: ${(TARGETS[p.kind] || ['piece']).map(k => (k === 'piece' ? 'the piece' : `a ${WHAT[k]}`)).join(', ')}.`);
  const clear = look === null || look === undefined || look === '' || look === 'default';
  if (!clear && !isLook(look)) throw new Error('This look does not exist.');
  if (['running', 'writing'].includes(p.status) || p.script_status === 'pending') throw new Error('It is being made right now: pick the look when it is ready.');
  const value = clear ? null : lookOf(look);

  if (t.kind === 'piece') run('UPDATE productions SET look = ? WHERE id = ? AND brand_id = ?', value, p.id, B());
  else if (t.kind === 'beat') {
    const field = p.kind === 'generate' ? 'script' : 'overlay';
    const words = json(p[field], null);
    const beat = words?.beats?.[t.n - 1];
    if (!beat) throw new Error(`Beat ${t.n} does not exist.`);
    if (value) beat.look = value; else delete beat.look;
    run(`UPDATE productions SET ${field} = ? WHERE id = ? AND brand_id = ?`, JSON.stringify(words), p.id, B());
  } else if (t.kind === 'layer') {
    const layers = json(p.layers, null);
    if (layers && layers[t.n - 1]?.kind !== 'text') throw new Error(`Text ${t.n} over the footage does not exist.`);
    const looks = json(p.looks, {}) || {};
    looks.layer = { ...looks.layer };
    if (value) looks.layer[t.n] = value; else delete looks.layer[t.n];
    run('UPDATE productions SET looks = ? WHERE id = ? AND brand_id = ?', JSON.stringify(looks), p.id, B());
  } else carousel.setSlideLook(p.id, t.n - 1, value, userId);

  const name = value ? lookNamed(value).label : t.kind === 'piece' ? `the default look (${lookNamed(pieceLook({ ...p, look: null })).label})` : 'the piece\'s look';
  const saved = `${t.kind === 'piece' ? 'The piece' : `${WHAT[t.kind][0].toUpperCase()}${WHAT[t.kind].slice(1)} ${t.n}`} is now in ${name}.`;
  const now = production.get(p.id);
  return { look: value, target: t.name, ...next(now, t, saved) };
}

// What follows the saved choice: a free render or drawing when the piece's route is local, else when the look is used.
function next(p, t, saved) {
  if (p.kind === 'carousel') {
    if (!carousel.drawable(p)) return { render: null, message: `${saved} Draw the slides to see it.` };
    return { render: carousel.startRender(p.id), message: `${saved} Drawing the slides again, free.` };
  }
  if (p.kind === 'static') {
    if (p.status === 'draft' && !json(p.outputs, []).length) return { render: null, message: `${saved} Press Draw to see it.` };
    try {
      return { render: statics.startDraw(p.id), message: `${saved} Drawing the statics again, free.` };
    } catch (e) { return { render: null, message: `${saved} Not drawn yet: ${e.message}` }; }
  }
  // The words over a generated video's footage are part of that footage: their new look comes with its next build.
  if (p.kind === 'generate' && t.kind === 'layer') return { render: null, message: `${saved} The words over this video are part of its footage, so the new look comes with its next build.` };
  const route = production.restyleRoute(p);
  if (route) return { render: production.restyle(p.id), message: `${saved} Rendering it again on this laptop, free${route === 'footage' ? ', over its footage without text: nothing is paid again' : ''}. The page updates by itself.` };
  if (p.kind === 'generate' && p.status === 'done' && p.voice_id) return { render: null, message: `${saved} This video has a voice, so the new look comes with its next build.` };
  if (p.kind === 'generate' && p.status !== 'done') return { render: null, message: `${saved} It is used when the video is made.` };
  return { render: null, message: `${saved} It is used the next time it is rendered.` };
}
