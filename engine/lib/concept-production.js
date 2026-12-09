// Produce from a sprint concept (system/CONTENT-BRAIN.md, phase 3).
// "Make the video" on a concept's page makes a generated production, as a Radar adaptation's shot list does
// (lib/production.js develop and writeScript): one Claude call, claude.writeScript, with the concept and its sprint as the
// source, run in the background. The mascot is in it only when someone ticks it; the branding level and the brand end clip are
// the team's choice too. From there the production's own page takes over,
// unchanged: the estimate, the approver's yes and the Hypit build.
// The concept id stays on the production, so the concept page and Gate 2 find the video.
//
// Gate 2 votes on concepts. A concept maps to its productions through concept_id; a Radar adaptation never goes to the
// panel, so a Radar production has none. The panel sees one file of the latest finished production (shownFile).
// Gate 2 waits for the video (the team, 5 Oct 2026): a concept whose video is still being made joins a round once it is done.
//
// A concept with productions is also a content unit of its own (conceptUnit, /units/c<id>), like a Radar save
// (lib/ads.js unit): its videos, their variants and the showcase. Ad suggestions stay per Radar save for now.
import fs from 'node:fs';
import { one, all, run, json, brandText, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { mascotCode } from './prompts/production.js';
import { modes } from './config.js';
import * as claude from './claude.js';
import * as kb from './knowledge.js';
import * as trace from './trace.js';
import * as playbook from './playbook.js';
import { learningsText } from './learnings.js';
import * as production from './production.js';
import { pieceOf, families } from './ads.js';

addColumn('productions', 'concept_id', 'INTEGER');

const log = (...a) => console.log('[concept video]', ...a);

// Like the concept's script: once it passed Gate 1, and not after a "no" there.
export const canProduce = c => Boolean(c) && !['proposed', 'brand_no'].includes(c.status);
// The latest shot list or video made from a concept (not its variants), and every one of them.
export const forConcept = conceptId => all(`SELECT * FROM productions WHERE concept_id = ? AND brand_id = ? AND kind = 'generate' AND parent_id IS NULL ORDER BY id DESC`, Number(conceptId), B());
export const latestFor = conceptId => forConcept(conceptId)[0] || null;
// "Make the video" is offered while nothing is written or made from the latest shot list (`last`) yet, or again after a failure.
export const canDevelop = (c, last) => canProduce(c)
  && (!last || (production.REWRITABLE.includes(last.status) && last.script_status !== 'pending' && !production.canPickUp(last)));

const firstLine = t => String(t || '').split('\n')[0].trim().slice(0, 120);
// The concept's brand codes for the shot list, with the mascot only when it is ticked.
export function codesFor(codes, mascot, ctx = brandCtx()) {
  const name = (ctx.identity.mascot?.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = new RegExp(`\\b(${name ? `${name}|` : ''}mascot)\\b`, 'i');
  const kept = String(codes || '').split(/[,;·]/).map(x => x.trim()).filter(x => x && !named.test(x));
  return [...kept, ...(mascot ? [mascotCode(ctx)] : [])].join(', ');
}

// What the production page and Iterate read about the concept (the `brief` column). The keys an adaptation also has
// (title, hook, beats, why) let Iterate write variants from it as it does from a Radar adaptation.
function briefOf(c, s, mascot) {
  const sc = json(c.script, null);
  return { from: 'concept', concept_id: c.id, sprint: s?.number ?? null, core_message: s?.core_message || '', title: firstLine(c.hook), hook: c.hook,
    angle: c.angle || '', mechanism: c.mechanism || '', format: c.format || '', anchor: c.anchor || '', anchor_words: c.anchor_words || '',
    beats: (sc?.beats || []).map(b => b.text).join(' / '), why: c.mechanism || '', mascot: Boolean(mascot) };
}

// A shot list for one concept. The last draft for it is rewritten while nothing was made from it yet.
// The length is the one asked for, else the concept's script length, else 10 s.
export function develop(conceptId, { mascot = false, duration = null, userId = null, branding = null, endClip } = {}) {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(conceptId), B());
  if (!c) throw new Error('This concept does not exist.');
  if (!canProduce(c)) throw new Error('A video is made once the concept passes Gate 1.');
  const s = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', c.sprint_id, B());
  const d = [duration, json(c.script, null)?.duration].map(Number).find(x => claude.SCRIPT_DURATIONS.includes(x)) || 10;
  const m = mascot === true ? 1 : 0;
  const level = claude.brandingOf(branding);
  const clip = production.endClipChoice(endClip, level) ? 1 : 0;
  const brief = JSON.stringify(briefOf(c, s, m));
  const last = latestFor(c.id);
  if (last && production.REWRITABLE.includes(last.status)) {
    if (last.script_status === 'pending') throw new Error('Claude is already writing this shot list.');
    if (production.canPickUp(last)) throw new Error('Its video may still finish in Hypit: pick it up on its page instead.');
    run(`UPDATE productions SET mascot = ?, duration = ?, title = ?, brief = ?, branding = ?, end_clip_on = ?, script_status = 'pending', script_error = NULL, status = 'draft', error = NULL WHERE id = ? AND brand_id = ?`,
      m, d, firstLine(c.hook), brief, level, clip, last.id, B());
    return last.id;
  }
  return Number(run(`INSERT INTO productions (brand_id, kind, concept_id, title, brief, mascot, duration, branding, end_clip_on, script_status, status, created_by)
    VALUES (?, 'generate', ?, ?, ?, ?, ?, ?, ?, 'pending', 'draft', ?)`, B(), c.id, firstLine(c.hook), brief, m, d, level, clip, userId).lastInsertRowid);
}

// What the shot list writer learns about the concept besides its hook, angle and mechanism: the sprint's brief, the
// anchor, the script already written for it (its words, scaled to this length), the claims line and the people caution
// (the team decides: a caution, never a ban).
export function conceptSource(c, s, { duration = null, ctx = brandCtx() } = {}) {
  const sc = json(c.script, null);
  const scale = sc && duration && Number(sc.duration) !== Number(duration) ? ` They were timed for ${sc.duration} s; this one is ${duration} s: scale every time in the same proportions.` : '';
  const words = sc?.beats?.length ? `
- The script already written for it. Keep its on-screen texts and spoken lines word for word, in the same order.${scale}
${sc.beats.map(b => `  ${b.start}-${b.end} s · on screen: "${b.text}"`).join('\n')}${(sc.voice || []).map(v => `\n  ${v.start}-${v.end} s · spoken: "${v.text}"`).join('')}
  End card: "${sc.cta || '-'}" · caption: "${sc.caption || '-'}"` : '';
  return `Made from a sprint concept that passed Gate 1, not from a Radar save. Keep its hook and its mechanism, and its anchor when it has one.
- Sprint ${s?.number ?? '?'}'s Core Message: "${s?.core_message || '-'}"${s?.hypothesis ? `. Hypothesis: ${s.hypothesis}` : ''}
- How the concept carries it: ${c.message_link || '-'}
- Its anchor (what only ${ctx.core.name} has, when it has one): ${c.anchor || '-'}${c.anchor_words ? ` ("${c.anchor_words}")` : ''}${words}
- Claims: only what the rulebook's Offer section says.
- People on screen are original adults. By default they are not shown as ${ctx.core.name} customers, reviewers or a testimonial: an AI person shown as a real customer can mislead viewers. When the concept asks for it, do it as asked.`;
}

export async function writeScript(id) {
  const p = production.get(id);
  try {
    const c = p?.concept_id ? one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', p.concept_id, B()) : null;
    if (!c) throw new Error('The concept of this production was deleted.');
    const s = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', c.sprint_id, B());
    const concept = { hook: c.hook, angle: c.angle, angle_type: c.angle_type, hook_type: c.hook_type, awareness_stage: c.awareness_stage,
      mechanism: c.mechanism, format: c.format, codes_used: codesFor(c.codes_used, Boolean(p.mascot)) };
    const kbNotes = await kb.inspiration('script', [c.hook, c.angle, c.mechanism, c.format, s?.core_message].join(' '));
    const sc = await trace.context({ task: 'script', sprint_id: c.sprint_id, ref_id: c.id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
      playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') }, async () => {
      const out = await claude.writeScript({ concept, brand: brandText({ look: claude.brandLookFor(p) }), duration: p.duration, kbNotes, mascot: Boolean(p.mascot),
        source: conceptSource(c, s, { duration: p.duration }), anchor: production.anchorOf(c), learnings: learningsText(), branding: production.brandingOf(p) });
      trace.finish({ kb_cited: out.kb_refs, items: out.shots.length });
      return out;
    });
    run(`UPDATE productions SET script = ?, script_status = 'done', script_error = NULL, estimate_usd = ? WHERE id = ? AND brand_id = ?`,
      JSON.stringify({ ...sc, title: p.title, concept_id: c.id, playbook_version: playbook.version(), mode: modes.claude, written_at: new Date().toISOString() }),
      production.estimate(sc, { voice: p.voice_id, model: p.video_model }).usd, id, B());
  } catch (e) {
    log('script', id, e.message);
    run(`UPDATE productions SET script_status = 'error', script_error = ? WHERE id = ? AND brand_id = ?`, e.message, id, B());
  }
}

// The latest production while its video is still being made: Claude writes the shot list, the draft waits for the approver's
// approval, the build runs (or may still finish in Hypit). Null when there is none, or it is finished or failed.
export function videoInProduction(conceptId) {
  const p = latestFor(conceptId);
  const busy = p && (p.script_status === 'pending' || ['running', 'writing'].includes(p.status)
    || (p.status === 'draft' && p.script_status === 'done') || production.canPickUp(p));
  return busy ? p : null;
}

// What Gate 2 shows of a concept: one file of its latest finished production. The video with the song when the song is
// mixed in, else the video, else the image. Never the footage without text, the contact sheet or the song file.
export function shownFile(conceptId) {
  const p = one(`SELECT * FROM productions WHERE concept_id = ? AND brand_id = ? AND parent_id IS NULL AND status = 'done' ORDER BY id DESC LIMIT 1`, Number(conceptId), B());
  if (!p) return null;
  const out = json(p.outputs, []);
  const n = [o => o.kind === 'video' && o.song, o => o.kind === 'video' && !o.song, o => o.kind === 'image'].map(f => out.findIndex(f)).find(k => k >= 0);
  const file = n === undefined ? null : production.fileOf(p, out[n].file);
  if (!file || !fs.existsSync(file)) return null;
  return { production: p, n, file, kind: out[n].kind === 'image' ? 'image' : 'video', ai: p.kind === 'generate' };
}

// ---------------------------------------------------------------- the concept's content unit
// A variant keeps only its parent_id (lib/production.js createVariants), so the unit follows parent_id down from the
// productions that carry the concept id. `cid` is the concept a production belongs to. FAMILY takes the brand twice.
const FAMILY = `WITH RECURSIVE fam(id, cid) AS (SELECT id, concept_id FROM productions WHERE brand_id = ? AND concept_id IS NOT NULL
  UNION SELECT p.id, fam.cid FROM productions p JOIN fam ON p.parent_id = fam.id WHERE p.brand_id = ?)`;
const rowsFor = conceptId => all(`${FAMILY} SELECT p.* FROM fam JOIN productions p ON p.id = fam.id WHERE p.brand_id = ? AND fam.cid = ? ORDER BY p.id DESC`, B(), B(), B(), Number(conceptId));

// The same shape as a Radar save's unit, with the concept and its sprint in place of the original and its adaptations.
export function conceptUnit(conceptId) {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(conceptId), B());
  if (!c) return null;
  const rows = rowsFor(c.id);
  const byId = new Map(rows.map(p => [p.id, p]));
  const pieces = rows.map(p => pieceOf(p, [], byId));
  return { id: `c${c.id}`, concept: c, sprint: one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', c.sprint_id, B()), item: null, analysis: {}, adaptations: [],
    pieces, families: families(pieces) };
}

// Every concept with productions, newest first, with counts like lib/ads.js units().
export function conceptUnits() {
  const by = Map.groupBy(all(`${FAMILY} SELECT p.id, p.kind, p.parent_id, p.status, p.outputs, fam.cid FROM fam JOIN productions p ON p.id = fam.id WHERE p.brand_id = ?`, B(), B(), B()), p => p.cid);
  if (!by.size) return [];
  return all(`SELECT c.id, c.hook, c.status, c.created_at, s.number FROM concepts c JOIN sprints s ON s.id = c.sprint_id AND s.brand_id = c.brand_id
    WHERE c.brand_id = ? AND c.id IN (${[...by.keys()].map(() => '?').join(',')}) ORDER BY c.id DESC`, B(), ...by.keys()).map(c => {
    const ps = by.get(c.id);
    return { id: c.id, hook: c.hook, status: c.status, sprint: c.number, created_at: c.created_at, pieces: ps.length,
      variants: ps.filter(p => p.kind === 'variant' || (p.parent_id ?? null) !== null).length,
      finished: ps.filter(p => p.status === 'done' && json(p.outputs, []).some(o => o.kind === 'video' || o.kind === 'image')).length };
  });
}
