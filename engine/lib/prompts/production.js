// vetto-production: the shot list, the words over the team's footage and photos, the variants of a finished piece,
// and the headlines of a static.
import { modes } from '../config.js';
import * as playbook from '../playbook.js';
import * as shotlist from '../shots.js';
import * as characters from '../characters.js';
import { ask, ClaudeError } from '../claude/client.js';
import { str, arr, kbBlock, validRefs, teamBlock, BRANDING_DEFAULT, brandingOf, SCRIPT_DURATIONS, VOUCHERS, voucherList } from './shared.js';
import { brandCtx } from '../brand-kit-store.js';
import { money, currencySymbol, currencyName } from '../market.js';
import { RULEBOOK, PLAYBOOK, ANCHOR_SPEC, cleanAnchor, anchorRule } from './brand.js';

// ---------------------------------------------------------------- scripts
// A timed script in the shape of a campaign.json item (make_videos.py): on-screen beats, voice lines,
// shots and a silent footage prompt. Timing and copy are checked in code (copylint.scriptIssues).
// The shot list (lib/shots.js) adds the lock (capture, light, cast, scene with its props, food) and per shot its opening,
// direction and end state, for videos made shot by shot.
// A beat is white or in the brand's pink. 'coral', the accent's name before the brand book, still means pink.
const accent = s => (s === 'pink' || s === 'coral' ? 'pink' : 'white');

// `cast` are our characters that may act (lib/characters.js ready): one named in the cast or a shot becomes a locked person.
function cleanScript(r, d, kbNotes = [], cast = []) {
  const t = v => Math.round(Math.min(d, Math.max(0, Number(v) || 0)) * 10) / 10;
  const locked = shotlist.cleanLock(r.locked, r.shots, { characters: cast });
  const timed = (list, f) => arr(list, 10).map(f).filter(x => x.end > x.start).sort((a, b) => a.start - b.start);
  const beats = timed(r.beats, b => ({ start: t(b.start), end: t(b.end), text: str(b.text, 120), style: accent(b.style) })).filter(b => b.text);
  return {
    framework: playbook.pick(r.framework, playbook.FRAMEWORKS) || 'setup-payoff', duration: d,
    hook: str(r.hook, 160) || beats[0]?.text || '', beats,
    voice: timed(r.voice, v => ({ start: t(v.start), end: t(v.end), text: str(v.text, 200) })).filter(v => v.text),
    locked, shots: timed(r.shots, s => shotlist.cleanShot(s, t, locked)).filter(s => s.action || s.prompt),
    prompt: str(r.prompt, 1600), caption: str(r.caption, 300), cta: str(r.cta, 60),
    kb_refs: kbNotes.length ? validRefs(r.kb_refs ?? (modes.claude === 'demo' ? [kbNotes[0].id] : []), kbNotes) : [],
  };
}

// `source` is a Radar save's format and the adaptation chosen from it (lib/production.js); `mascot` true puts BLOB in the
// cast, false keeps it out, null leaves it to the concept. `learnings` is what our own tests say (lib/learnings.js).
export const mascotLine = (m, ctx = brandCtx()) => {
  const name = (shotlist.mascotOf(ctx)?.name || '');
  return !name ? '' : m === true ? `\nThe mascot ${name} is the main character: put it in the cast and in the shots.`
    : m === false ? `\nNo mascot: ${name} does not appear anywhere. Cast original adults, food and places only.` : '';
};
// The brand code a concept lists when a person ticks the mascot.
export const mascotCode = (ctx = brandCtx()) => ((shotlist.mascotOf(ctx)?.name || '') ? `mascot (${(shotlist.mascotOf(ctx)?.name || '')})` : 'mascot');
// `anchor` is { anchor, anchor_words } from the adaptation, the concept or the variant's parent (lib/production.js anchorOf).
// `branding` is the piece's level (BRANDING): it sets anchorRule, and with "human" the end card may be plain or empty.
// Our characters (lib/characters.js): one the concept, the source or the anchor names by its full name ("with Fred May",
// from the plan chat or a remix), or one of `keep` (ids: a style variant keeps its parent's), is told to Claude as a
// locked name with no look, and the lock casts it with its approved pictures. A script that names none is asked as before.
const characterBlock = list => `\nOur characters, the team's own AI characters, approved for this: ${list.map(c => `${c.name} (${c.look === 'ps2' ? 'a PS2-era game character' : 'a realistic person'}${c.who ? `: ${c.who.replace(/[.;]+$/, '')}` : ''})`).join('; ')}. Put ${list.length > 1 ? 'each of them' : list[0].name} in the cast under that exact name, with no look: the look comes from the approved pictures. Name ${list.length > 1 ? 'them' : list[0].name} word for word in the shots that show ${list.length > 1 ? 'them' : 'him'}. ${list.length > 1 ? 'They act' : 'He acts'} as ${list.length > 1 ? 'themselves' : 'himself'}, an AI character, not as a real customer or a reviewer.`;
export async function writeScript({ concept, brand, duration = 10, kbNotes = [], mascot = null, source = '', anchor = null, learnings = '', branding = BRANDING_DEFAULT, keep = [], ctx = brandCtx() }) {
  const level = brandingOf(branding);
  const d = SCRIPT_DURATIONS.includes(Number(duration)) ? Number(duration) : 10;
  const ready = characters.ready();
  const cast = ready.length ? ready.filter(c => keep.includes(c.id) || characters.mentioned([concept?.hook, concept?.angle, concept?.mechanism, concept?.format, concept?.codes_used, source, anchor?.anchor, anchor?.anchor_words].join('\n'), [c]).length) : [];
  if (modes.claude === 'demo') {
    const [first, ...rest] = String(concept.hook).split(/\n|(?<=[.?!:])\s+/);
    return cleanScript({
      framework: 'setup-payoff', hook: first,
      beats: [{ start: 0.1, end: 2.4, text: first }, { start: 2.6, end: d - 2.2, text: rest.join(' ') || '[demo] payoff', style: 'pink' }],
      voice: [{ start: 0.4, end: 2.2, text: '[demo] spoken line' }],
      locked: { capture: 'handheld', light: '[demo] one warm desk lamp from camera-left',
        cast: [...cast.map(c => ({ name: c.name })), { name: 'Sam', look: '[demo] a man in his early twenties with curly dark hair and an oversized grey hoodie' }, ...(mascot === false ? [] : [{ name: 'BLOB' }])],
        scene: { place: '[demo] a student kitchen at night', palette: 'cream walls, a coral mug', props: ['a coral mug', 'a phone charger cable', 'a folded tea towel'] },
        food: [{ name: 'fries', look: '[demo] a paper cone of thick-cut fries' }] },
      shots: [
        { start: 0, end: 4, action: '[demo] Sam stares into a nearly empty fridge', camera: 'medium shot, static', emotion: 'bored, heavy eyelids, mouth flat',
          opening: '[demo] Sam already stands at the open fridge, one hand on the door, seen from the counter at chest height', uses: [...cast.map(c => c.name), 'Sam'],
          prompt: '[demo] Sam stares into an open, nearly empty fridge, shoulders dropping slowly',
          end_state: '[demo] Sam still at the open fridge, shoulders low, bored' },
        { start: 4, end: d, action: '[demo] the fries arrive; Sam grins', camera: 'medium shot, slow push-in', emotion: 'delighted, eyes widen, a wide grin', uses: ['Sam', 'fries', ...(mascot === false ? [] : ['BLOB'])],
          opening: `[demo] Sam turns toward the cone of fries on the counter, lit by the lamp${mascot === false ? '' : ', BLOB sitting on the counter beside the cone'}`,
          prompt: `[demo] Sam leans in toward the cone of fries, grinning${mascot === false ? '' : ', BLOB peeking over the cone'}`,
          end_state: '[demo] Sam close to the cone, grinning, the fridge closed behind him' },
      ],
      prompt: '[demo] Vertical 9:16, one continuous shot, silent action, no text, logos or phone screens.',
      caption: level === 'human' ? first : `${first} ${'#' + ctx.core.name.replace(/[^\p{L}\p{N}]/gu, '')}`, cta: level === 'human' ? '' : '[demo] the end line.',
    }, d, kbNotes, cast);
  }
  const mascotName = (shotlist.mascotOf(ctx)?.name || '');
  const r = await ask(`${RULEBOOK(ctx)}
${brand}

${PLAYBOOK}
${playbook.forTask('script')}

${learnings ? `What our own tests say so far:\n${learnings}\n\n` : ''}${source ? `${source}\n\n` : ''}${source ? 'Adaptation to script' : 'Approved concept'}:
- Hook (on-screen text): ${concept.hook}
- Angle: ${concept.angle || '-'} (${concept.angle_type || '-'}), hook type: ${concept.hook_type || '-'}, awareness: ${concept.awareness_stage || '-'}
- Mechanism: ${concept.mechanism || '-'}
- Format: ${concept.format || '-'}
- Brand codes: ${concept.codes_used || '-'}${mascotLine(mascot, ctx)}${cast.length ? characterBlock(cast) : ''}
${anchorRule(anchor, { mascot: mascot === true, branding: level, ctx })} The shots are AI footage and never show a phone screen or a logo${level === 'human' ? '.' : ': carry any anchor in the words on screen, a spoken line or an action.'}
${kbBlock(kbNotes, 'the script (beats, story turns, the end card)')}
Write the ${d}-second script for this concept as a vertical 9:16 video. Keep the hook as the first on-screen text.
Return a JSON object with keys: framework (one of: ${playbook.FRAMEWORKS.join(', ')}), duration (${d}),
hook (the first on-screen text; \\n for a line break), beats (array of {start, end, text, style: "white" or "pink"}: every on-screen text in order, not overlapping, seconds),
voice (array of {start, end, text}: spoken lines, may be empty),
locked (what looks the same in every shot: {capture ("handheld": a phone in a hand, or "propped": a phone propped on a surface), light (the one light source and its direction, e.g. "the kitchen window on the left, soft daylight"), cast: array of at most ${shotlist.MAX_CAST} {name, look (a noun phrase a model can repeat: age range, build, hair, clothes, one detail)}, scene: {place, palette, props (array of 3-${shotlist.MAX_PROPS} ordinary objects in view, e.g. "a phone charger cable")}, food: array of at most ${shotlist.MAX_FOOD} {name, look}}${mascotName ? `; the mascot is named "${mascotName}" with no look, which comes from its reference sheet` : ''}),
shots (array of {start, end, action (what the camera sees, never text), opening (the first instant only, for the first frame: who, in which pose and framing, where, in which light; faces and food in the lower two thirds, the top third calm for captions), camera (the framing and exactly one move: ${shotlist.CAMERA_MOVES.join(', ')}; with one speed word: ${shotlist.SPEEDS.join(', ')}), emotion (the feeling in a word or two, then one or two small, natural cues, e.g. "bored, eyelids a little heavy": real people react a little, rather than a big, acted or posed expression), uses (array of the locked names in this shot), prompt (the motion only, at most 20 words: who, by locked name, does what, how much and how fast; one action, at most 2 in a shot under ${shotlist.SHORT_SHOT} s, never "then"; say what is there, never "no" plus an object; plain words, no "cinematic" or "stunning"; do not repeat the looks, they are in the first frame), end_state (the last instant: where each person and thing is, and how they feel)}: from 0 to the end in order, no gaps, each ${shotlist.SHOT_MIN}-${shotlist.SHOT_MAX} s),
prompt (one paragraph for a single continuous take of the whole video, used when it is made in one take: vertical 9:16, framing, light; silent; no text, logos or phone screens; original adults, not celebrities),
caption (the post caption, under 150 characters plus at most 3 hashtags), cta (the end-card line, at most 5 words${level === 'human' ? '; may be empty' : ''})${kbNotes.length ? ',\nkb_refs (array of knowledge-base ids the script is built on)' : ''}.`,
  { maxTokens: 8000, task: 'script' });
  return cleanScript(r, d, kbNotes, cast);
}

// ---------------------------------------------------------------- uploaded footage and photos (lib/production.js)
// The words to put over a video or photo someone uploaded: 1-3 timed beats before the end card, the end card line and
// the post caption. Claude sees the picture (a photo, or a sheet of frames from the video) and what it is adapting.
// Timing and copy are checked in code like a script's (copylint.scriptIssues); the end card takes the last 1.6 s.
export const OVERLAY_END = 1.6;
export function cleanOverlay(r, duration, kbNotes = []) {
  const until = Math.max(0.6, duration - OVERLAY_END);
  const t = v => Math.round(Math.min(until, Math.max(0, Number(v) || 0)) * 10) / 10;
  const beats = arr(r.beats, 3).map(b => ({ start: t(b.start), end: t(b.end), text: str(b.text, 120), style: accent(b.style) }))
    .filter(b => b.text && b.end - b.start >= 0.5).sort((a, b) => a.start - b.start);
  return {
    title: str(r.title, 120), duration, beats, cta: str(r.cta, 60), caption: str(r.caption, 300), fit_note: str(r.fit_note, 300),
    kb_refs: kbNotes.length ? validRefs(r.kb_refs ?? (modes.claude === 'demo' ? [kbNotes[0].id] : []), kbNotes) : [],
  };
}

export async function writeOverlay({ brand, kind, duration, images = [], adaptation = null, source = '', transcript = '', anchor = null, kbNotes = [], learnings = '', branding = BRANDING_DEFAULT, ctx = brandCtx() }) {
  const level = brandingOf(branding);
  if (modes.claude === 'demo') {
    return cleanOverlay({ title: `[demo] ${adaptation?.title || `Your ${kind}`}`,
      beats: [{ start: 0.2, end: Math.min(3, duration - 2), text: adaptation?.hook || '[demo] The fridge won\'t decide.' },
        { start: Math.min(3.2, duration - 1.8), end: duration - 1.7, text: level === 'human' ? '[demo] same every night.' : '[demo] SWIPE. EAT.', style: 'pink' }],
      cta: level === 'human' ? '' : '[demo] the end line.', caption: level === 'human' ? '[demo] the fridge decides.' : `[demo] the thumb decides. ${'#' + ctx.core.name.replace(/[^\p{L}\p{N}]/gu, '')}` }, duration, kbNotes);
  }
  const r = await ask(`${RULEBOOK(ctx)}
${brand}

${PLAYBOOK}
${playbook.forTask('script')}

${learnings ? `What our own tests say so far:\n${learnings}\n\n` : ''}${source ? `${source}\n\n` : ''}${adaptation ? `The adaptation to make with this ${kind}; carry its idea and keep its hook's words where they fit the picture:\n- ${adaptation.title}: "${adaptation.hook}"\n- Beats: ${adaptation.beats}\n- Why: ${adaptation.why}\nIf the picture cannot carry it, say so in fit_note and write the closest version it can carry.\n` : `No adaptation was chosen: find the ${level === 'human' ? 'relatable, human' : ctx.core.name} angle this ${kind} can carry.\n`}
${kbBlock(kbNotes, 'the words on screen')}
The team uploaded its own ${kind === 'photo' ? 'photo' : `video (${duration} s)`}; you see it ${kind === 'photo' ? 'above' : 'as a sheet of frames above, in time order'}.${transcript ? `\nWhat is said in it: ${transcript.slice(0, 600)}` : ''}
The words are typeset over it in the ${ctx.core.name} codes; the last ${OVERLAY_END} s are the end card. Describe only what you can see; do not promise anything the picture does not show.
${anchorRule(anchor, { branding: level, ctx })}
Return a JSON object with keys: title (a short name for this post), beats (array of 1-3 {start, end, text, style: "white" or "pink"}: on-screen text in order, between 0 and ${Math.max(0.6, duration - OVERLAY_END)} s, the first starting by 1.0 s, at most 7 words each, never covering the end card),
cta (the end-card line, at most 5 words${level === 'human' ? '; may be empty' : ''}), caption (the post caption, under 150 characters plus at most 3 hashtags), fit_note (one sentence when the picture could not carry the adaptation, or one short line naming the risk when what was asked reuses another creator's footage or sound or shows an AI person as a real customer; else empty)${kbNotes.length ? ',\nkb_refs (array of knowledge-base ids the words are built on)' : ''}.`, { maxTokens: 4000, images, task: 'overlay' });
  return cleanOverlay(r, duration, kbNotes);
}

// ---------------------------------------------------------------- variants of a finished piece (lib/production.js, iterate)
// One thing changes and the rest stays (creative/5-refine/refine-iterate.md; system/CONTENT-BRAIN.md, phase 4: one
// material build, many variants). The footage and the timing stay for every axis but style: a new style needs new
// footage, so its variants become generated drafts with a shot list and an estimate. A variant is cleaned like an overlay:
// its words within the footage, at most `maxBeats` beats, the end card in the last 1.6 s.
// The offer axis is there only for a brand with vouchers; the style brief names the mascot only when the brand has one.
const hasVouchers = ctx => ctx.capabilities.vouchers && VOUCHERS(ctx).length > 0;
export const VARIANT_AXES = (ctx = brandCtx()) => ({
  caption: { label: 'Caption', free: true, hint: 'a new hook and new beats, same picture and timing',
    brief: 'the words: a new hook and new beat texts. Keep the picture, the timing of every beat and the idea.' },
  hook: { label: 'Hook', free: true, hint: 'a new opening line on the first beat; every other beat, the end card and the caption stay word for word',
    brief: 'the hook: only the first beat\'s words, the opening line. Each variant tries a different kind of hook (a question, a confession, a POV, a number, a bold claim).' },
  ...(hasVouchers(ctx) ? { offer: { label: 'Offer', free: true, hint: `the ${voucherList(ctx)} sign-up voucher on the end card and one beat; the hook and the other beats stay word for word`,
    brief: `the offer: the end card and one beat carry the sign-up voucher given for that variant, with its call to action. Name exactly that value in ${currencyName(ctx.market)} and no other amount, never "up to". Claim only what the rulebook's Offer section says.` } } : {}),
  pain: { label: 'Pain point', free: true, hint: 'each leads with another pain point or false belief',
    brief: 'the pain point: each variant leads with a different pain point or false belief from the rulebook\'s ICP and Audience sections, in the people\'s own words. variant_note names it.' },
  tov: { label: 'Tone of voice', free: true, hint: 'each in another tone that still fits the Voice',
    brief: 'the tone of voice: each variant says the same thing in a different tone that still fits the rulebook\'s Voice (for example lowercase meme, deadpan, hype, wholesome). variant_note names the tone.' },
  style: { label: 'Style', free: false, hint: 'a new look needs new footage',
    brief: `the visual style of new footage: how it is filmed or drawn (for example a phone POV at night with the flash on, stop-motion on a table, a doodle drawn over a real place). ${(shotlist.mascotOf(ctx)?.name || '') ? `${(shotlist.mascotOf(ctx)?.name || '')}, the mascot, only when the team's note asks for it. ` : ''}variant_note describes the style in one plain sentence a shot list can follow; the words fit that style.` },
});
export const VARIANTS_MAX = 5;

// An amount in the brand's money, also "up to $15", "10 USD" or "$7,50": an offer variant names only its own voucher.
// For a euro brand this is the pattern it always was: the symbol before the number, the symbol, code or name after it.
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function amountPattern(ctx = brandCtx()) {
  const m = ctx.market;
  const named = n => new Intl.NumberFormat('en', { style: 'currency', currency: m.currency, currencyDisplay: 'name', minimumFractionDigits: 0, maximumFractionDigits: 0 }).formatToParts(n).find(x => x.type === 'currency').value;
  const after = [...new Set([m.currency, named(1), named(2)].map(w => `${esc(w).replace(/ /g, '\\s+')}\\b`))];
  return new RegExp(`(?:up\\s+to\\s+)?(?:${esc(currencySymbol(m))}\\s?\\d+(?:[.,]\\d{1,2})?|\\b\\d+(?:[.,]\\d{1,2})?\\s?(?:${esc(currencySymbol(m))}|${after.join('|')}))`, 'gi');
}
export const fixVoucher = (text, value, ctx = brandCtx()) => String(text ?? '').replace(amountPattern(ctx), () => money(value, ctx.market));
const names = (text, value, ctx) => new RegExp(`${esc(money(value, ctx.market))}(?!\\d|[.,]\\d)`).test(String(text ?? ''));
// What an offer variant misses: the voucher on the end card and on one beat. Shown on the variant; it never blocks.
export function voucherIssues(v, value, ctx = brandCtx()) {
  const w = money(value, ctx.market);
  return [!names(v.cta, value, ctx) && `the end card does not name the ${w} voucher`,
    !v.beats.some(b => names(b.text, value, ctx)) && `no beat names the ${w} voucher`].filter(Boolean);
}

export function cleanVariant(r, { duration, maxBeats = 3, axis, voucher = null, kbNotes = [], ctx = brandCtx() }) {
  const until = Math.max(0.6, duration - OVERLAY_END);
  const t = v => Math.round(Math.min(until, Math.max(0, Number(v) || 0)) * 10) / 10;
  const fix = s => (voucher ? fixVoucher(s, voucher, ctx) : String(s ?? ''));
  const beats = arr(r?.beats, maxBeats).map(b => ({ start: t(b?.start), end: t(b?.end), text: str(fix(b?.text), 120).trim(), style: accent(b?.style) }))
    .filter(b => b.text && b.end - b.start >= 0.5).sort((a, b) => a.start - b.start);
  const v = { title: str(r?.title, 120).trim(), duration, beats, cta: str(fix(r?.cta), 60).trim(), caption: str(fix(r?.caption), 300).trim(),
    variant_note: voucher ? `${money(voucher, ctx.market)} sign-up voucher` : str(r?.variant_note, 300).trim(), ...cleanAnchor(r), axis, voucher,
    kb_refs: kbNotes.length ? validRefs(r?.kb_refs ?? (modes.claude === 'demo' ? [kbNotes[0].id] : []), kbNotes) : [] };
  return { ...v, checks: voucher ? voucherIssues(v, voucher, ctx) : [] };
}

// An offer variant changes only the voucher. Found on 5 Oct 2026: the offer variants of "pov: your order just entered a
// street race" opened on "10 pm, your order's at the door". So its beats are the parent's, copied here word for word,
// and Claude writes only the offer line, the end card and the caption's offer line. The offer line takes the place of the
// beat after the hook that names an amount, else of the last beat; the hook never changes. A parent with only its hook
// gets the offer line as a new beat after it, when a second is left before the end card. Amounts already in the
// parent's words become this variant's voucher (fixVoucher), so it names only its own.
const hasAmount = (t, ctx) => String(t ?? '').search(amountPattern(ctx)) >= 0;
export function offerSlot(beats, until, ctx = brandCtx()) {
  if (!beats.length) return until - 0.2 >= 0.5 ? { at: 0, add: true, start: 0.2, end: until, style: 'pink' } : null;
  const named = beats.findIndex((b, k) => k > 0 && hasAmount(b.text, ctx));
  if (named > 0) return { at: named, add: false };
  if (hasAmount(beats[0].text, ctx)) return null;
  if (beats.length > 1) return { at: beats.length - 1, add: false };
  const start = Math.round((beats[0].end + 0.2) * 10) / 10;
  return until - start >= 1 ? { at: 1, add: true, start, end: until, style: 'pink' } : null;
}
function offerPlan(parent, duration, ctx) {
  const until = Math.max(0.6, duration - OVERLAY_END);
  const t = v => Math.round(Math.min(until, Math.max(0, Number(v) || 0)) * 10) / 10;
  const beats = arr(parent?.beats, 10).map(b => ({ start: t(b?.start), end: t(b?.end), text: str(b?.text, 120).trim(), style: accent(b?.style) }))
    .filter(b => b.text && b.end > b.start).sort((a, b) => a.start - b.start);
  return { beats, slot: offerSlot(beats, until, ctx) };
}
// The parent's caption with its offer line: it replaces the sentence that names an amount, else it goes before the hashtags.
export function offerCaption(caption, line, ctx = brandCtx()) {
  const c = String(caption ?? '').trim();
  const l = String(line ?? '').trim();
  if (!l) return c.slice(0, 300);
  const [, body, tags] = /^([\s\S]*?)((?:\s*#[\p{L}\p{N}_]+)*)$/u.exec(c);
  const parts = body.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
  const k = parts.findIndex(x => hasAmount(x, ctx));
  if (k >= 0) parts[k] = l; else parts.push(l);
  return `${parts.join(' ')}${tags}`.trim().slice(0, 300);
}
export function cleanOffer(r, { parent, duration, voucher, kbNotes = [], ctx = brandCtx() }) {
  const fix = s => fixVoucher(s, voucher, ctx);
  const { beats: own, slot } = offerPlan(parent, duration, ctx);
  const beats = own.map(b => ({ ...b, text: str(fix(b.text), 120).trim() }));
  const line = str(fix(r?.offer_line), 120).trim();
  if (slot && line) beats.splice(slot.at, slot.add ? 0 : 1, slot.add ? { start: slot.start, end: slot.end, text: line, style: slot.style } : { ...beats[slot.at], text: line });
  const v = { title: str(r?.title, 120).trim(), duration, beats, cta: str(fix(r?.cta), 60).trim(), caption: offerCaption(fix(parent?.caption), fix(r?.caption_line), ctx),
    variant_note: `${money(voucher, ctx.market)} sign-up voucher`, ...cleanAnchor(r), axis: 'offer', voucher, offer_beat: slot && line ? slot.at + 1 : null,
    kb_refs: kbNotes.length ? validRefs(r?.kb_refs ?? (modes.claude === 'demo' ? [kbNotes[0].id] : []), kbNotes) : [] };
  return { ...v, checks: voucherIssues(v, voucher, ctx) };
}

// A hook variant changes only the opening line ("Try 5 hooks", 6 Oct 2026). Like an offer variant, its beats are the
// parent's, copied here word for word, and Claude writes only the new first beat; the end card and the caption stay too.
// A parent with no words on screen gets the line as a new first beat, when there is room before the end card.
const wordsIn = t => String(t ?? '').trim().split(/\s+/).filter(Boolean);
export function cleanHook(r, { parent, duration, kbNotes = [], ctx = brandCtx() }) {
  const until = Math.max(0.6, duration - OVERLAY_END);
  const { beats: own } = offerPlan(parent, duration, ctx);
  const was = own[0]?.text || '';
  const line = wordsIn(str(r?.hook, 120)).slice(0, Math.max(7, wordsIn(was).length)).join(' ');
  const beats = own.length ? own.map((b, k) => (k ? b : { ...b, text: line }))
    : line && until - 0.2 >= 0.5 ? [{ start: 0.2, end: Math.round(Math.min(until, 3) * 10) / 10, text: line, style: 'white' }] : [];
  return { title: str(r?.title, 120).trim(), duration, beats: line ? beats : [], cta: str(parent?.cta, 60).trim(), caption: str(parent?.caption, 300).trim(),
    variant_note: str(r?.variant_note, 300).trim(), ...cleanAnchor(r), axis: 'hook', voucher: null, checks: [],
    changed: Boolean(line) && line.toLowerCase() !== was.toLowerCase(),
    kb_refs: kbNotes.length ? validRefs(r?.kb_refs ?? (modes.claude === 'demo' ? [kbNotes[0].id] : []), kbNotes) : [] };
}

// `parent` is the finished piece's words { title, beats, cta, caption }; `vouchers` the value of each offer variant, in
// order; `taken` what its other variants already use (a pain point, a tone or a style), when one variant is written again.
// Returns one variant per position, in order; a variant with no words is null, so each keeps its place and its voucher.
// An offer variant without an offer line or an end card is null too: it would be its parent again.
const DEMO_NOTES = {
  pain: ['[demo] "choosing is part of the fun"', '[demo] the group chat never decides', '[demo] all delivery apps are the same', '[demo] endless menus', '[demo] the same three orders'],
  tov: ['lowercase meme', 'deadpan', 'hype', 'wholesome', 'chaotic group chat'],
  style: ['[demo] a phone POV at night with the flash on', '[demo] stop-motion on a kitchen table', '[demo] a doodle drawn over a real student kitchen', '[demo] a flash-lit photo dump', '[demo] one top-down shot of the table'],
};
// `branding` is the parent's level (a variant inherits it), and `anchor` the parent's, when it has one.
export async function writeVariants({ brand, axis, count = 3, note = '', parent, kind = 'video', duration, images = [], adaptation = null, source = '', vouchers = [], taken = [], kbNotes = [], learnings = '', teamChoices = '',
  branding = BRANDING_DEFAULT, anchor = null, ctx = brandCtx() }) {
  const axes = VARIANT_AXES(ctx);
  const spec = Object.hasOwn(axes, axis) ? axes[axis] : null;
  if (!spec) throw new ClaudeError(`Unknown variant axis: ${axis}`);
  const n = Math.min(VARIANTS_MAX, Math.max(1, Number(count) || 3));
  const own = parent?.beats || [];
  const maxBeats = Math.min(6, Math.max(3, own.length));
  const until = Math.max(0.6, duration - OVERLAY_END);
  const voucherAt = i => vouchers[i] ?? VOUCHERS(ctx)[i % VOUCHERS(ctx).length];
  const clean = list => (Array.isArray(list) ? list : list?.variants || []).slice(0, n)
    .map((r, i) => (axis === 'offer' ? cleanOffer(r, { parent, duration, voucher: voucherAt(i), kbNotes, ctx }) : axis === 'hook' ? cleanHook(r, { parent, duration, kbNotes, ctx })
      : cleanVariant(r, { duration, maxBeats, axis, voucher: null, kbNotes, ctx })))
    .map(v => ((axis === 'offer' ? v.offer_beat || v.cta : axis === 'hook' ? v.changed : v.beats.length || v.cta) ? v : null));
  if (modes.claude === 'demo') {
    const timing = own.length ? own : [{ start: 0.2, end: Math.min(3, until), style: 'white' }, { start: Math.min(3.2, until - 0.6), end: until, style: 'pink' }];
    const notes = (DEMO_NOTES[axis] || []).filter(x => !taken.includes(x));
    const name = i => `[demo] ${parent?.title?.replace(/^\[demo\]\s*/, '') || 'Variant'} · ${spec.label.toLowerCase()} ${i + 1}`;
    return clean(Array.from({ length: n }, (_, i) => (axis === 'hook'
      ? { title: name(i), hook: `[demo] hook ${i + 1}: ${['who decides tonight?', 'i lied about dinner', 'pov: nobody picks', '3 people, 0 answers', 'the fridge is lying'][i % 5]}`,
        variant_note: ['a question', 'a confession', 'a POV', 'a number', 'a bold claim'][i % 5], anchor: '[demo] the swipe', anchor_words: '[demo] swipe' }
      : axis === 'offer'
      ? { title: name(i), offer_line: `[demo] €${voucherAt(i)} when you sign up`, cta: `sign up, get €${voucherAt(i)}`, caption_line: `[demo] €${voucherAt(i)} off when you sign up.`,
        anchor: '[demo] the sign-up voucher', anchor_words: `€${voucherAt(i)}` }
      : { title: name(i), beats: timing.map((b, k) => ({ start: b.start, end: b.end, style: b.style,
        text: `[demo] ${spec.label.toLowerCase()} ${i + 1}: ${(own[k]?.text || 'swipe. eat.').replace(/^\[demo\]\s*/, '')}` })),
      cta: parent?.cta || '[demo] the end line.', caption: `[demo] variant ${i + 1}. ${'#' + ctx.core.name.replace(/[^\p{L}\p{N}]/gu, '')}`, variant_note: notes[i % Math.max(1, notes.length)] || '',
      anchor: '[demo] the swipe', anchor_words: '[demo] swipe' })));
  }
  const timed = own.map(b => `  ${b.start}-${b.end} s (${accent(b.style)}): "${b.text}"`).join('\n') || '  -';
  const plan = axis === 'offer' ? offerPlan(parent, duration, ctx) : null;
  const slot = plan?.slot;
  const offer = plan ? `\nThe voucher of each variant, in order: ${Array.from({ length: n }, (_, i) => `variant ${i + 1}: ${money(voucherAt(i), ctx.market)}`).join(', ')}. Each names only its own value.
Only the voucher changes. The platform copies the words on screen above word for word, so do not write them: the hook and every other beat stay. ${!slot ? 'No beat is free for an offer line, so leave offer_line empty: the end card and the caption carry the voucher.'
    : slot.add ? `Your offer line becomes one new beat after the hook, at ${slot.start}-${slot.end} s.` : `Your offer line replaces beat ${slot.at + 1} only ("${plan.beats[slot.at].text}"), at ${plan.beats[slot.at].start}-${plan.beats[slot.at].end} s, and follows the beats before it.`}
The caption stays too, except its offer line: write that one sentence, and it replaces the caption's sentence that names an amount, or goes before the hashtags.` : '';
  const hookMax = Math.max(7, wordsIn(own[0]?.text).length);
  const hook = axis === 'hook' ? `\nOnly the opening line changes. The platform copies every other beat, the end card and the caption word for word, so do not write them. ${own[0]
    ? `The first beat now says "${own[0].text}" at ${own[0].start}-${own[0].end} s: each new line fits that time and leads into the next words ("${own[1]?.text || parent?.cta || '-'}").`
    : 'The piece has no words on screen yet: each line becomes its first beat, from 0.2 s.'}` : '';
  const r = await ask(`${RULEBOOK(ctx)}
${brand}

${PLAYBOOK}
${playbook.forTask('iterate')}

${learnings ? `What our own tests say so far:\n${learnings}\n\n` : ''}${teamChoices ? `${teamBlock(teamChoices).trim()}\n\n` : ''}${source ? `${source}\n\n` : ''}${adaptation ? `The adaptation it was made from: ${adaptation.title}: "${adaptation.hook}". Beats: ${adaptation.beats || '-'}. Why: ${adaptation.why || '-'}\n\n` : ''}A finished ${ctx.core.name} ${kind} (${duration} s): "${parent?.title || '-'}". You see its footage above as ${kind === 'photo' ? 'a photo' : 'a sheet of frames, in time order'}, without its words.
- Its words on screen, timed:
${timed}
- End card: "${parent?.cta || '-'}"
- Caption: "${parent?.caption || '-'}"
${kbBlock(kbNotes, 'the variants')}
Write ${n} variant${n > 1 ? 's' : ''} of it. Each changes one thing, ${spec.brief}
Everything else stays: ${axis === 'style' ? 'the idea and what made it work' : 'the footage, the idea and what made it work'}. The variants differ from each other, so each one tests something.${offer}${hook}${taken.length ? `\nIts other variants already use: ${taken.join('; ')}. Do not repeat them.` : ''}${note ? `\nA note from the team: ${note}` : ''}
${anchorRule(anchor, { branding, ctx })}
The words are typeset over the footage in the ${ctx.core.name} codes; the last ${OVERLAY_END} s are the end card. Describe only what the footage shows.
Return a JSON array of ${n} objects with keys: title (a short name for this variant), ${axis === 'hook'
    ? `hook (the new opening line: at most ${hookMax} words), variant_note (one short phrase: what kind of hook it tries)`
    : plan
    ? 'offer_line (the words of that one beat: at most 7 words, naming its voucher, with the call to action; empty when no beat is free), cta (the end-card line, at most 5 words, naming its voucher), caption_line (the caption\'s one offer sentence, naming its voucher)'
    : `beats (array of 1-${maxBeats} {start, end, text, style: "white" or "pink"}: on-screen text in order, between 0 and ${until} s, the first starting by 1.0 s, at most 7 words each${axis === 'caption' || axis === 'style' ? '' : '; keep the timings above where they fit'}), cta (the end-card line, at most 5 words), caption (the post caption, under 150 characters plus at most 3 hashtags), variant_note (${axis === 'caption' ? 'one short phrase: what the new hook tries' : 'see above'})`}, ${ANCHOR_SPEC(ctx)}${kbNotes.length ? ',\nkb_refs (array of knowledge-base ids the variant is built on)' : ''}.`, { maxTokens: 24000, effort: 'medium', timeoutMs: 600000, images, task: 'iterate' });
  return clean(r);
}

// ---------------------------------------------------------------- headlines for a static (lib/static-variants.js)
// "5 headlines" on a finished static: one call writes new headlines from its ad words and the brand. Each is drawn as a
// new static with the same picture, layouts and sizes, so only the headline changes.
export const HEADLINE_WORDS = 8;
export async function writeHeadlines({ brand, words = {}, ad = null, count = 5, ctx = brandCtx() }) {
  const n = Math.min(VARIANTS_MAX, Math.max(1, Number(count) || 5));
  const clean = list => (Array.isArray(list) ? list : list?.headlines || []).slice(0, n)
    .map(h => ({ headline: str(typeof h === 'string' ? h : h?.headline, 120).replace(/\s+/g, ' ').trim(), angle: str(h?.angle, 120).trim() }))
    .filter(h => h.headline && h.headline.toLowerCase() !== String(words.headline || '').trim().toLowerCase());
  if (modes.claude === 'demo') {
    return clean(Array.from({ length: n }, (_, i) => ({ headline: `[demo] ${['Dinner, decided.', 'One swipe. Done.', 'Nobody picks? You do.', 'The group chat gave up.', 'Hungry? Swipe.'][i % 5]}`,
      angle: ['short', 'the swipe', 'a question', 'the group chat', 'the impulse'][i % 5] })));
  }
  const v = hasVouchers(ctx) ? Number(words.voucher) || null : null;
  const w = v && money(v, ctx.market);
  const r = await ask(`${RULEBOOK(ctx)}
${brand}

A finished ${ctx.core.name} static ad. Its words now:
- Headline (the big words): "${words.headline || '-'}"
- Line under it: "${words.sub || '-'}"
- Button: "${words.cta || '-'}"${hasVouchers(ctx) ? `\n- Voucher: ${v ? `the ${w} sign-up voucher` : 'none'}` : ''}${ad?.primary_text ? `\n- The ad's text next to it: "${str(ad.primary_text, 600)}"` : ''}
Write ${n} new headlines for the same picture and layouts. Only the headline changes; each tries a different angle, so each one tests something.
Each is at most ${HEADLINE_WORDS} words, reads at a glance on a phone, and fits the line under it and the button. ${v ? `Name no amount but ${w}, and never "up to".` : 'Name no amount.'} Claim only what the rulebook's Offer section says. No made-up reviews or customers.
${anchorRule(null, { branding: BRANDING_DEFAULT, ctx })}
Return a JSON array of ${n} objects with keys: headline, angle (one short phrase: what it tries).`, { maxTokens: 4000, task: 'headlines' });
  return clean(r);
}

// ---------------------------------------------------------------- "Put our character in" (lib/character-swap.js)
// Claude reads the source (the photo, or six frames of the video) and the team's request, and writes what the swap models
// need in plain sentences: whom the character replaces, the scene, the pose of his first frame, the framing and the light.
// The model prompts themselves are composed in code (lib/character-swap.js) with the lessons of the character-swap skill
// (8-9 Oct 2026), so none is left out: "from the very first frame", the exact outfit, the face described, the camera
// distance and the whole body down to the sneakers, no camera position in the scene. Claude also says whether the person
// looks like a real, filmed human; the team's own tick decides the route, and Claude's reading is shown next to it.
export const SWAP_FRAMINGS = ['full', 'waist', 'close'];
export function cleanSwap(r) {
  const framing = SWAP_FRAMINGS.includes(r?.framing) ? r.framing : 'waist';
  return {
    who_replaced: str(r?.who_replaced, 80).trim() || 'person', real_person: r?.real_person === false ? false : r?.real_person === true ? true : null,
    // Every person becomes him unless Claude says only that one does: at a cut the dancer can be someone else (11 Oct).
    people: Math.max(1, Math.min(9, Math.round(Number(r?.people) || 1))), others: r?.others === 'keep' ? 'keep' : 'all',
    scene: str(r?.scene, 500).trim(), pose: str(r?.pose, 500).trim(), framing, light: str(r?.light, 240).trim(),
    notes: str(r?.notes, 240).trim(), fit: str(r?.fit, 240).trim(),
  };
}
export async function writeSwap({ character, media = 'video', duration = 0, prompt = '', images = [], cuts = [] }) {
  if (modes.claude === 'demo') {
    return cleanSwap({ who_replaced: 'the person in the middle', real_person: true, people: 1, others: 'all',
      scene: '[demo] a person stands in a small room and moves to the music.', pose: '[demo] He stands in the middle of the frame, seen from the knees up, arms loose, looking at the camera with a calm face.',
      framing: 'waist', light: '[demo] soft daylight from a window on the left', notes: '', fit: '' });
  }
  const r = await ask(`You direct a character swap. Our AI character ${character.name} takes the place of one person in ${media === 'photo' ? 'a photo' : `a ${duration} s video`}, and everything else stays exactly as it was: the place, the objects, the light, the camera and the moves.
You see ${media === 'photo' ? 'the photo' : 'six frames of the video in time order, left to right, top to bottom'} above.${cuts.length ? `\nThe video cuts at ${cuts.join(', ')} s: after a cut the person can be someone else, and each part is made on its own.` : ''}
${character.name}: ${String(character.who || '').replace(/[.;]+$/, '')}.${character.style ? ` He is drawn as ${String(character.style).replace(/[.;]+$/, '')}.` : ''}
What the team asked: "${String(prompt || `put ${character.name} in place of the person`).slice(0, 600)}"
Describe only what you can see. Plain sentences, no "Label: value" lines.
Return a JSON object with keys:
who_replaced (whom he replaces, in two to six words a model can find in the picture, e.g. "the young woman in the white top"),
real_person (true when that person is a real, filmed human; false for a game character, an animation or a drawing),
people (how many people are in the frame at most),
others ("all", the default: every person becomes him, e.g. different dancers one after another; "keep": only that person becomes him and everyone else stays as they are, e.g. a friend next to him or people passing behind),
scene (the place and what the person does, one or two sentences; never where the camera is: "seen from inside the fridge" makes a model draw a fridge door),
pose (his first frame, as the person is at the start: where he is and how big in the frame, where the frame cuts his body, his arms, head, gaze and expression),
framing ("full" when the whole body is in view at the start, "waist" for about waist up, "close" for the face or the shoulders),
light (how bright and from where, e.g. "soft, weak, cool light from the front, the picture dark and underexposed"),
notes (one short line on a risk a person should know, e.g. two people in the frame, the face hidden, fast motion; else empty),
fit (one sentence when this source cannot carry the swap, e.g. no person in it; else empty).`, { maxTokens: 1500, images, task: 'swap' });
  return cleanSwap(r);
}
