// The four parts of an ad or a piece (Dumitru, 6 Oct 2026). Every original has a style (the art direction), a layout
// (the visual structure), copy (the words) and a strategy (what it is for: the goal, the audience, the pain point, what
// it sells, the output). Each can be adapted on its own: one piece changes only its style, another only its message.
// - Claude reads the four parts from the original: with the analysis (claude.analyzeRadarItem), or on its own for a
//   save analysed before this (claude.readParts). A description only: what is there, never a FeedMe version.
// - The team gives a direction for every part (keep it, Vetto proposes, or their own words) and says what to make.
//   Nothing is adapted before all four have one. The directions go to the adaptation chat as one message
//   (lib/adapt.js sayParts), so the plan and every change after it stay in one place.
// - A part the team keeps is never changed.
// Pure: no database and no Claude here, so claude.js, adapt.js and the routes can all use it.
import { html, raw } from './html.js';
import { brandCtx } from './brand-kit-store.js';
import { money } from './market.js';

export const PARTS = {
  style: { label: 'Style', what: 'the art direction: the look, the colours and light, the mood, the lettering, how it was made',
    fields: { look: 'Look', palette: 'Colours and light', mood: 'Mood', lettering: 'Lettering', production: 'Made with' } },
  layout: { label: 'Layout', what: 'the visual structure: the frame, where things sit, the order of the shots or slides',
    fields: { frame: 'Frame', composition: 'Where things sit', sequence: 'Order' } },
  copy: { label: 'Copy', what: 'the words: the hook, the lines on screen, the end line, the caption, the voice',
    fields: { hook: 'Hook', lines: 'On screen', cta: 'End line', caption: 'Caption', voice: 'Voice' } },
  strategy: { label: 'Strategy', what: 'what it is for: the goal, the audience, the pain point, what it sells, the output',
    fields: { goal: 'Goal', audience: 'Audience', pain: 'Pain point', sells: 'Sells', output: 'Output' } },
};
export const KEYS = Object.keys(PARTS);
export const CHOICES = { keep: 'Keep it', vetto: 'Vetto proposes', mine: 'My direction' };
export const FORMATS = { video: 'A video', photo: 'A picture', carousel: 'A carousel' };
export const USES = { organic: 'organic', ad: 'an ad', both: 'organic and an ad' };
// One click fills all four; the team sees the choices and may change any of them before it sends.
export const PRESETS = [
  { key: 'style', label: 'Only a new style', set: { style: 'vetto', layout: 'keep', copy: 'keep', strategy: 'keep' } },
  { key: 'message', label: 'Only a new message', set: { style: 'keep', layout: 'keep', copy: 'vetto', strategy: 'vetto' } },
  { key: 'words', label: 'Only new words', set: { style: 'keep', layout: 'keep', copy: 'vetto', strategy: 'keep' } },
  { key: 'all', label: 'Vetto proposes everything', set: { style: 'vetto', layout: 'vetto', copy: 'vetto', strategy: 'vetto' } },
];
export const NOTE_MAX = 400;
// One Claude call over the frames, for a save analysed before the parts existed (the generation log, 6 Oct 2026).
export const READ_USD = 0.05;
// One answer of the adaptation chat (adapt_chat in the generation log: $0.068 on average, 22 answers).
export const PLAN_USD = 0.07;

// What Claude returns for the parts, in the analysis and in readParts: the same words in both prompts.
export const SPEC = (ctx = brandCtx()) => `parts (the original read in the four parts the team adapts one by one; describe what is there, never judge it and never write a ${ctx.core.name} version): {
  style {summary (one sentence), look (photo, live video, illustration, 3D, screen recording, text only…), palette (the main colours and the light), mood, lettering (the type on screen: weight, case, colour, where), production (how it was made: one phone, UGC, studio, montage, animation…)},
  layout {summary, frame (the aspect and kind: a 9:16 video, a 1:1 picture, a carousel of N slides…), composition (where the person, the product, the words and the logo sit), sequence (the order of the shots or slides with rough times, in one line)},
  copy {summary, hook (the first words seen or heard, exactly, in their language), lines (array: the other lines on screen, exactly, in order, at most 12), cta (the end line or button, exactly, or ""), caption (the post caption, shortened, or ""), voice (the tone and who speaks, e.g. "lowercase meme, first person")},
  strategy {summary, goal (what it is for: awareness, engagement, installs, sign-ups, orders…), audience (who it speaks to), pain (the pain point or the desire it uses), sells (what it pushes: a product, a feature, an offer; "nothing: a human piece" when nothing), output (organic or an ad, and its funnel stage: TOFU, MOFU or BOFU)}
}`;

const str = (v, n) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, n);

// Claude's reading, kept to the fields above. Null when it says nothing about any part.
export function clean(r) {
  if (!r || typeof r !== 'object') return null;
  const out = {};
  for (const k of KEYS) {
    const p = r[k] && typeof r[k] === 'object' ? r[k] : {};
    out[k] = { summary: str(p.summary, 300) };
    for (const f of Object.keys(PARTS[k].fields)) {
      out[k][f] = f === 'lines' ? (Array.isArray(p.lines) ? p.lines : []).map(l => str(l, 160)).filter(Boolean).slice(0, 12) : str(p[f], 300);
    }
  }
  return KEYS.some(k => out[k].summary || Object.keys(PARTS[k].fields).some(f => (f === 'lines' ? out[k].lines.length : out[k][f]))) ? out : null;
}

// One part as a line for a prompt: "summary. Look: …; Mood: …".
const fieldText = (k, p) => Object.entries(PARTS[k].fields)
  .map(([f, label]) => (f === 'lines' ? (p.lines?.length ? `${label}: ${p.lines.map(l => `"${l}"`).join(' | ')}` : '') : p[f] ? `${label}: ${f === 'hook' || f === 'cta' ? `"${p[f]}"` : p[f]}` : ''))
  .filter(Boolean).join('; ');
export const promptBlock = parts => (parts ? KEYS.map(k => `- ${PARTS[k].label}: ${[String(parts[k]?.summary || '').replace(/\.$/, ''), fieldText(k, parts[k] || {})].filter(Boolean).join('. ')}`).join('\n') : '');

// What the save makes by default: the original's own format, an ad for a library save.
export function defaultsOf(item, pack = null) {
  const photo = pack && !pack.failed && pack.kind === 'photo';
  const picture = item?.platform === 'web' && (!pack || pack.failed);
  return { format: photo ? (Number(pack.slides_total) > 1 ? 'carousel' : 'photo') : picture ? 'photo' : 'video', use: item?.signal === 'library' ? 'ad' : 'organic' };
}

// The team's directions from a form: { style: { choice, note }, …, format, use }. Throws, in the team's words, when a
// part has no direction or "My direction" has no words.
export function directionsOf(body = {}) {
  const missing = KEYS.filter(k => !Object.hasOwn(CHOICES, String(body[`p_${k}`] ?? '')));
  if (missing.length) throw new Error(`Choose a direction for every part first: ${missing.map(k => PARTS[k].label).join(', ')}.`);
  const out = {};
  for (const k of KEYS) {
    const choice = String(body[`p_${k}`]);
    const note = choice === 'mine' ? String(body[`n_${k}`] ?? '').trim().slice(0, NOTE_MAX) : '';
    if (choice === 'mine' && !note) throw new Error(`Write your direction for ${PARTS[k].label}.`);
    out[k] = { choice, note };
  }
  out.format = Object.hasOwn(FORMATS, String(body.format ?? '')) ? String(body.format) : 'video';
  out.use = Object.hasOwn(USES, String(body.use ?? '')) ? String(body.use) : 'organic';
  return out;
}

// The chat message the directions become: plain, so it reads well in the chat and Claude reads it as the team's request.
const SAID = {
  keep: () => 'keep it exactly as in the original',
  vetto: (_, ctx) => `Vetto proposes: ${ctx.core.name}'s own version of this part, doing the same job as the original's`,
  mine: d => `my direction: ${d.note}`,
};
export const requestText = (d, ctx = brandCtx()) => ['Adapt it part by part.',
  ...KEYS.map(k => `- ${PARTS[k].label}: ${SAID[d[k].choice](d[k], ctx)}`),
  `Make: ${FORMATS[d.format].toLowerCase()}, as ${USES[d.use]}.`].join('\n');
// True when Claude writes at least one part itself, so it gets the playbook and Learnings for it.
export const proposes = d => Boolean(d) && KEYS.some(k => d[k]?.choice === 'vetto');
export const SHORT = { keep: 'kept', vetto: 'Vetto proposes', mine: 'your direction' };
export const summaryLine = d => `${KEYS.map(k => `${PARTS[k].label}: ${SHORT[d[k]?.choice] || '–'}`).join(' · ')} · ${FORMATS[d.format] || ''}, ${USES[d.use] || ''}`;

// ---------------------------------------------------------------- views
// The original's reading, one card per part.
export const readingView = parts => html`<div class="parts-grid">${KEYS.map(k => html`<div class="part">
  <h4>${PARTS[k].label}</h4>
  ${parts?.[k]?.summary ? html`<p class="small">${parts[k].summary}</p>` : ''}
  <dl class="dl small">${Object.entries(PARTS[k].fields).map(([f, label]) => {
    const v = f === 'lines' ? (parts?.[k]?.lines || []).join(' | ') : parts?.[k]?.[f];
    return v ? html`<dt>${label}</dt><dd>${v}</dd>` : '';
  })}</dl></div>`)}</div>`;

// The directions: three choices per part (none ticked), the note for "My direction", the presets, what to make.
// public/app.js shows a note only when its part says "My direction" and keeps the button off until every part has one;
// the server checks the same (directionsOf).
export function directionsFields({ defaults = { format: 'video', use: 'organic' }, prefix = 'parts', ctx = brandCtx() } = {}) {
  const placeholders = PLACEHOLDER(ctx);
  return html`<div class="parts-presets row small" role="group" aria-label="Quick choices"><span class="muted">Quick:</span>
    ${PRESETS.map(p => html`<button type="button" class="small" data-preset="${JSON.stringify(p.set)}">${p.label}</button>`)}</div>
  <div class="parts-choices">${KEYS.map(k => html`<fieldset class="part-choice" data-part="${k}">
    <legend><b>${PARTS[k].label}</b> <span class="small muted">${PARTS[k].what}</span></legend>
    <div class="row">${Object.entries(CHOICES).map(([c, label]) => html`<label class="check"><input type="radio" name="p_${k}" value="${c}" required> ${label}</label>`)}</div>
    <label class="part-note" data-note="${k}" hidden>Your direction for ${PARTS[k].label.toLowerCase()}
      <textarea name="n_${k}" rows="2" maxlength="${NOTE_MAX}" data-draft="${prefix}-${k}" placeholder="${placeholders[k]}"></textarea></label>
  </fieldset>`)}</div>
  <div class="row parts-output">
    <label>Make <select name="format">${Object.entries(FORMATS).map(([v, l]) => html`<option value="${v}" ${v === defaults.format ? raw('selected') : ''}>${l}</option>`)}</select></label>
    <label>For <select name="use">${Object.entries(USES).map(([v, l]) => html`<option value="${v}" ${v === defaults.use ? raw('selected') : ''}>${l}</option>`)}</select></label>
  </div>`;
}
// The examples under each direction box: the brand's own voucher when it has one, otherwise plain wording.
const PLACEHOLDER = ctx => {
  const amounts = ctx.capabilities.vouchers ? ctx.offer.vouchers.amounts || [] : [];
  return {
    style: 'e.g. warm real photo, our colours, shot on a phone at night',
    layout: 'e.g. the phone in the middle, the words on top, three shots',
    copy: amounts.length ? `e.g. say the ${money(amounts[Math.floor(amounts.length / 2)], ctx.market)} voucher; or our words exactly` : 'e.g. our words exactly, in quotes',
    strategy: `e.g. ${ctx.audience.primary || 'one audience'} who cannot decide, one feature to sell, BOFU`,
  };
};
