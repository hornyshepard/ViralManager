// Video ads from the ad suggestions (lib/ads.js): "Make the video ad" on an ad card, and "Make an ad from this" on a
// finished piece of a unit. One click from the ad to a draft; the team decides from there.
// - The ad's creative is "new": a generated production from the ad. One Claude call writes its shot list
//   (claude.writeScript, as a Radar adaptation's does) from the ad's hook, primary text, headline, button, funnel stage,
//   objection or pain, its brief, the winning ads it is based on (their mechanism only) and the formats. Then the
//   production page's estimate, the owner's approval and the Hypit build take over. Branded for a BOFU ad, light otherwise,
//   unless a person picks another level. The mascot only when a person ticks it.
// - The ad runs on a finished piece: a variant of it with the ad's hook in place of its first words and the ad's button as
//   the end card, over the piece's footage without text, rendered on this laptop at no charge (production.givenVariant).
//   Then its 4:5 and 1:1 (lib/reframe.js), free too, since an ad needs them. No Claude call.
// Both keep the ad on the production (ad_set_id, and ad_n: the ad's index in its set), so the ad card shows its video,
// its statics and their downloads.
// "Make an ad from this" on any finished piece takes the second path without a suggestion: the piece's own words with a
// "Download" end card, its 4:5 and 1:1, and a static draft from a still of it (lib/statics.js). All free.
import { one, run, json, brandText, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { money } from './market.js';
import { mascotCode } from './prompts/production.js';
import { modes } from './config.js';
import * as claude from './claude.js';
import * as kb from './knowledge.js';
import * as trace from './trace.js';
import * as playbook from './playbook.js';
import { learningsText } from './learnings.js';
import * as production from './production.js';
import * as reframe from './reframe.js';
import * as ads from './ads.js';
import * as statics from './statics.js';
import { PATTERN_NOTES } from './library.js';

addColumn('productions', 'ad_set_id', 'INTEGER');
addColumn('productions', 'ad_n', 'INTEGER');
const log = (...a) => console.log('[ad video]', ...a);

// The end card of an ad made from a piece without a suggestion: the downloads button.
export const DEFAULT_CTA = 'Download';

export function adAt(setId, n) {
  const set = ads.get(setId);
  const data = set?.status === 'done' ? json(set.data, {}) : null;
  const ad = data?.ads?.[Number(n)];
  if (!ad) throw new Error('This ad suggestion does not exist.');
  return { set, data, ad };
}
// The piece an ad runs on, by its id, or null for a new creative.
export const pieceOf = ad => (Number.isInteger(ad?.creative?.use) ? ad.creative.use : null);
export const brandingFor = ad => (ad?.funnel === 'BOFU' ? 'branded' : 'light');

// What the production page and Iterate read (the `brief` column). The keys an adaptation also has (title, hook, beats,
// why) let Iterate write variants from it, as it does from a Radar adaptation.
function briefOf(ad, setId, n, mascot) {
  return { from: 'ad', set: setId, n: Number(n), title: ad.headline || ad.hook, hook: ad.hook, beats: ad.creative?.brief || '',
    why: ad.objection ? `Answers the objection: ${ad.objection}` : ad.pain ? `Answers the pain: ${ad.pain}` : '', funnel: ad.funnel, objective: ad.objective || '',
    angle: ad.angle || '', primary_text: ad.primary_text || '', headline: ad.headline || '', cta_button: ad.cta_button || '', voucher: ad.voucher ?? null,
    anchor: ad.anchor || '', anchor_words: ad.anchor_words || '', mascot: Boolean(mascot) };
}

// What the shot list writer learns about the ad. The winning ads it is based on bring their pattern and mechanism only:
// never their words, footage, people, music or brand.
const mechanismOf = w => w.mechanism || (w.categories || []).map(c => PATTERN_NOTES[c]).filter(Boolean).join(' ') || '-';
export function adSource(ad, { examples = [], unit = null, ctx = brandCtx() } = {}) {
  const name = ctx.core.name;
  const vouchers = claude.VOUCHERS(ctx).length > 0;
  const a = unit?.analysis || {};
  const based = (ad.based_on || []).map(id => examples.find(w => w.id === id)).filter(Boolean);
  const formats = claude.AD_FORMATS.filter(f => (ad.creative?.formats || claude.AD_FORMATS.map(x => x.ratio)).includes(f.ratio));
  return `Made from a paid ad suggestion for a ${name} content unit, not from one of its adaptations. The ad's words are the team's: put its hook on screen word for word, and claim nothing more than they do.
- Funnel stage: ${ad.funnel} (${ad.funnel === 'BOFU' ? `they know ${name}: give them the reason to sign up now` : `they know the problem: show ${name}'s answer`}). Objective: ${ad.objective || '-'}. Angle: ${ad.angle || '-'}.
- ${ad.objection ? `The objection it answers: ${ad.objection}` : ad.pain ? `The pain it answers: ${ad.pain}` : 'It answers no named objection or pain.'}
- Hook, the first words on screen: "${ad.hook}"
- Primary text, next to the video in the feed, not on screen: "${ad.primary_text || '-'}"
- Headline: "${ad.headline || '-'}" · Button: "${ad.cta_button || DEFAULT_CTA}"${ad.voucher && vouchers ? ` · Voucher: ${money(ad.voucher, ctx.market)} at sign-up, named only as this value` : vouchers ? ' · No voucher: name no money' : ' · Name no money'}
- The end card leads to the button: "${ad.cta_button || DEFAULT_CTA}".
- The brief for the creative: ${ad.creative?.brief || '-'}
- Its anchor (what only ${name} has, when it has one): ${ad.anchor || '-'}${ad.anchor_words ? ` ("${ad.anchor_words}")` : ''}
- The winning ads it is based on, for their mechanism only (never their words, footage, people, music or brand):
${based.length ? based.map(w => `  ${[w.channel, w.format, (w.categories || []).join(', ')].filter(Boolean).join(' · ') || 'an ad'}: ${mechanismOf(w)}`).join('\n') : '  none'}${based.length && ad.why_based ? `\n  Why these: ${ad.why_based}` : ''}
- Formats: ${formats.map(f => `${f.ratio} (${f.placements})`).join(', ')}. It is made in 9:16; the 4:5 and the 1:1 are cut from it with the whole frame on a blurred fill, so keep the words big, in the middle third, out of the top 14% and the bottom 35%.
- The content unit it belongs to: the format "${a.format_name || '-'}". ${a.mechanics || ''}`.trim();
}

// ---------------------------------------------------------------- a new creative: a shot list from the ad
// The last draft for this ad is rewritten while nothing was made from it yet.
export function develop(setId, n, { mascot = false, duration = null, branding = null, endClip, userId = null } = {}) {
  const { set, ad } = adAt(setId, n);
  const d = claude.SCRIPT_DURATIONS.includes(Number(duration)) ? Number(duration) : 10;
  // The mascot only when a person ticks it, never from the ad's brief.
  const m = mascot === true ? 1 : 0;
  const level = Object.hasOwn(claude.BRANDING, String(branding ?? '')) ? String(branding) : brandingFor(ad);
  const clip = production.endClipChoice(endClip, level) ? 1 : 0;
  const brief = JSON.stringify(briefOf(ad, set.id, n, m));
  const title = String(ad.headline || ad.hook).slice(0, 120);
  const last = one(`SELECT * FROM productions WHERE brand_id = ? AND ad_set_id = ? AND ad_n = ? AND kind = 'generate' AND parent_id IS NULL ORDER BY id DESC LIMIT 1`, B(), set.id, Number(n));
  if (last && production.REWRITABLE.includes(last.status)) {
    if (last.script_status === 'pending') throw new Error('Claude is already writing this shot list.');
    if (production.canPickUp(last)) throw new Error('Its video may still finish in Hypit: pick it up on its page instead.');
    run(`UPDATE productions SET mascot = ?, duration = ?, title = ?, brief = ?, branding = ?, end_clip_on = ?, script_status = 'pending', script_error = NULL, status = 'draft', error = NULL WHERE id = ? AND brand_id = ?`,
      m, d, title, brief, level, clip, last.id, B());
    return last.id;
  }
  return Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, title, brief, mascot, duration, branding, end_clip_on, script_status, status, created_by, ad_set_id, ad_n)
    VALUES (?, 'generate', ?, ?, ?, ?, ?, ?, ?, 'pending', 'draft', ?, ?, ?)`, B(), set.radar_item_id, title, brief, m, d, level, clip, userId, set.id, Number(n)).lastInsertRowid);
}

export async function writeScript(id) {
  const p = production.get(id);
  try {
    const { set, data, ad } = adAt(p.ad_set_id, p.ad_n);
    const u = ads.unit(set.radar_item_id);
    const concept = { hook: ad.hook, angle: ad.angle, mechanism: ad.objection || ad.pain || u?.analysis?.mechanics || '', format: `${ad.funnel} video ad, 9:16`,
      codes_used: p.mascot ? mascotCode() : '' };
    const kbNotes = await kb.inspiration('script', [ad.hook, ad.primary_text, ad.headline, ad.creative?.brief, ad.angle].join(' '));
    const sc = await trace.context({ task: 'script', ref_id: set.radar_item_id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
      playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') }, async () => {
      const out = await claude.writeScript({ concept, brand: brandText({ look: claude.brandLookFor(p) }), duration: p.duration, kbNotes, mascot: Boolean(p.mascot),
        source: adSource(ad, { examples: data.winning || [], unit: u }), anchor: production.anchorOf(ad), learnings: learningsText(), branding: production.brandingOf(p) });
      trace.finish({ kb_cited: out.kb_refs, items: out.shots.length });
      return out;
    });
    run(`UPDATE productions SET script = ?, script_status = 'done', script_error = NULL, estimate_usd = ? WHERE id = ? AND brand_id = ?`,
      JSON.stringify({ ...sc, title: p.title, ad: { set: set.id, n: p.ad_n }, playbook_version: playbook.version(), mode: modes.claude, written_at: new Date().toISOString() }),
      production.estimate(sc, { voice: p.voice_id }).usd, id, B());
  } catch (e) {
    log('script', id, e.message);
    run(`UPDATE productions SET script_status = 'error', script_error = ? WHERE id = ? AND brand_id = ?`, e.message, id, B());
  }
}

// ---------------------------------------------------------------- on a finished piece: new words over its footage
const LONG = t => String(t).split(/\s+/).filter(Boolean).length > 7 || String(t).length > 40;
// The piece's own words with the ad's: the hook in place of its first words (on screen for at least 2.5 s, up to its next
// words), the button as the end card, the primary text as the caption. A piece with no words gets the hook for 3 s.
export function adWords(parent, { hook = '', cta = '', caption = '', anchor = '', anchor_words = '', title = '' } = {}) {
  const w = production.wordsOf(parent);
  const length = production.lengthOf(parent) || Number(parent.duration) || 10;
  let beats = (w.beats || []).map(b => ({ ...b }));
  if (hook && beats.length) {
    const b = beats[0];
    const start = Number(b.start) || 0;
    beats[0] = { ...b, text: hook, end: Math.min(Number(beats[1]?.start) || length, Math.max(Number(b.end) || 0, start + 2.5)), ...(LONG(hook) ? { style: 'caption' } : {}) };
  } else if (hook) beats = [{ start: 0.1, end: Math.min(length, 3), text: hook, style: LONG(hook) ? 'caption' : 'white' }];
  return { title: title || w.title, beats, cta: cta || w.cta, caption: caption || w.caption, fit_note: '', kb_refs: [],
    anchor: anchor || '', anchor_words: anchor_words || '', checks: [] };
}

const making = p => ['running', 'writing'].includes(p?.status);
export async function fromPiece(setId, n, { userId = null } = {}) {
  const { set, ad } = adAt(setId, n);
  const parent = pieceOf(ad) !== null ? production.get(pieceOf(ad)) : null;
  if (!parent) throw new Error('The piece this ad runs on is gone.');
  if (parent.status !== 'done') throw new Error(`Piece #${parent.id} is not finished yet: make the video ad once it is.`);
  if (making(one('SELECT status FROM productions WHERE brand_id = ? AND ad_set_id = ? AND ad_n = ? AND kind = \'variant\' ORDER BY id DESC LIMIT 1', B(), set.id, Number(n)))) {
    throw new Error('This video ad is already being made.');
  }
  const words = adWords(parent, { hook: ad.hook, cta: ad.cta_button, caption: ad.primary_text, anchor: ad.anchor, anchor_words: ad.anchor_words,
    title: ad.headline || ad.hook });
  const id = await production.givenVariant(parent.id, words, { note: `Ad ${Number(n) + 1} (${ad.funnel}): its hook and button`, userId });
  run('UPDATE productions SET ad_set_id = ?, ad_n = ? WHERE id = ? AND brand_id = ?', set.id, Number(n), id, B());
  return id;
}

// The render, then the 4:5 and 1:1. A failed reframe leaves the 9:16; its card offers "Make 4:5 and 1:1".
export async function render(id) {
  await production.renderVariant(id);
  const p = production.get(id);
  if (!reframe.can(p)) return;
  try { await reframe.make(id); } catch (e) { log(id, '4:5 and 1:1:', e.message); }
}

// "Make an ad from this" on a finished piece: a video ad with its own words and a "Download" end card, and a static draft
// from a still of it with its hook as the headline. Returns both ids; the static is null when no still could start it.
export async function fromAnyPiece(pieceId, { userId = null } = {}) {
  const parent = production.get(pieceId);
  if (!reframe.can(parent)) throw new Error('An ad is made from a finished video.');
  const words = adWords(parent, { cta: DEFAULT_CTA });
  const video = await production.givenVariant(parent.id, words, { note: `An ad of #${parent.id}: its words and a "${DEFAULT_CTA}" end card`, userId });
  let image = null;
  try { image = await statics.create({ fromProduction: parent.id, headline: words.beats[0]?.text || '', userId }); } catch (e) { log(pieceId, 'static', e.message); }
  return { video, image };
}
