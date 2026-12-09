// The "Generate the picture" box of a static's picture slot and of a carousel slide (lib/pictures.js), and what its
// buttons send. It sits inside the piece's own form, so typed words are saved with the click; its buttons post the form
// to the piece's generate route, which only the approver can use, logged in with their own password.
import { html, raw } from '../lib/html.js';
import { BRANDING, BRANDING_HINT, brandingOf } from '../lib/claude.js';
import * as production from '../lib/production.js';
import * as pictures from '../lib/pictures.js';
import { mascotOf } from '../lib/shots.js';
import { label } from '../lib/brandbook.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { canApprove } from '../lib/brand-request.js';

const usd = x => `$${Number(x).toFixed(2)}`;
const brandingSelect = (name, value) => html`<label>Branding <select name="${name}">${Object.entries(BRANDING).map(([k, label]) => html`<option value="${k}" title="${BRANDING_HINT()[k]}" ${k === brandingOf(value) ? raw('selected') : ''}>${label}</option>`)}</select></label>`;
const month = () => `This month: ${usd(production.monthSpent())} of the ${usd(production.MONTHLY_CAP_USD)} cap.`;
// Where the brand's colours start (lib/pictures.js BRAND_LOOK): the 90/10 starting point, said where the level is picked.
// A brand without a palette keeps the place's own colours at every level.
const coloursNote = (p, ctx = brandCtx()) => {
  const colours = ctx.look?.colours || [];
  if (!colours.length) return 'Every picture keeps the place\'s own colours.';
  const impulse = colours.find(c => c.role === 'impulse');
  const touch = impulse ? `one touch of ${label(impulse.name)}` : 'one quiet touch of the brand\'s colour';
  return pictures.isCampaign(p)
    ? `This is a campaign ad, so its picture starts from ${ctx.core.name}'s colours: ${touch} at Light, the palette at Branded; Human keeps the place's own colours.`
    : `Human and Light pictures keep the place's own colours; Branded starts from ${ctx.core.name}'s colours.`;
};

// Who may approve the spend, and whether this machine can make it: null when the buttons can show.
function blocker(req) {
  const ready = pictures.readiness();
  if (!ready.ok) return html`<p class="small bad-text">${ready.reason}</p>`;
  if (!canApprove(req)) return html`<p class="small muted">The owner or an approver approves the spend and starts it.</p>`;
  if (req.session?.via !== 'own') return html`<p class="small muted">Approving a spend needs your own password: <a href="/account">set it</a>, then log in with it.</p>`;
  return null;
}

// One slot or slide. `key` names its fields; `current` is its picture, if any; `last` its last picture job.
export function generateBox(req, p, { key, current = null, choices = [], last = null, action }) {
  const ready = pictures.readiness();
  const mascot = mascotOf(brandCtx());
  const status = pictures.statusLine(last);
  const stop = blocker(req);
  const busy = Boolean(status?.busy);
  return html`<details class="gen" ${busy || status?.bad ? raw('open') : ''}><summary class="small">${current ? 'Generate it again or change it with AI' : 'Generate the picture with AI'} · ${pictures.COST}</summary>
    <div class="stack">
      ${status ? html`<p class="small ${status.bad ? 'bad-text' : 'warn-text'}" role="status">${status.text}</p>` : ''}
      <div class="grid-form">
        <label class="span2">What it shows (optional) <input name="gen_note_${key}" maxlength="${pictures.NOTE_MAX}" placeholder="e.g. three friends sharing fries on a sofa"></label>
        <label>Reference (optional) <select name="gen_ref_${key}"><option value="">None</option>${choices.map(c => html`<option value="${c.value}">${c.label}</option>`)}</select></label>
        ${brandingSelect(`gen_branding_${key}`, p.branding)}
        ${mascot ? html`<label class="check span2"><input type="checkbox" name="gen_blob_${key}" value="1" ${ready.sheet ? '' : raw('disabled')}>
          <span>${mascot.name} in the picture${ready.sheet ? ' (its reference sheet goes with it)' : html` <span class="small muted">(its reference sheet is not on this machine)</span>`}</span></label>` : ''}
        ${current ? html`<label class="span2">Change this picture: what to change <input name="gen_change_${key}" maxlength="${pictures.NOTE_MAX}" placeholder="e.g. make it evening, with one lamp on"></label>` : ''}
      </div>
      ${stop || html`<label class="check"><input type="checkbox" name="gen_confirm_${key}" value="1"> I approve spending about ${usd(pictures.rate())} from the Cloudflare credits</label>
        <div class="form-actions row">
          <button formaction="${action}" name="action" value="generate:${key}" ${busy ? raw('disabled') : ''}>${current ? 'Generate it again' : 'Generate the picture'}</button>
          ${current ? html`<button formaction="${action}" name="action" value="edit:${key}" ${busy ? raw('disabled') : ''}>Change this picture</button>` : ''}
        </div>`}
      <p class="small muted">${pictures.COST}, at 2K, made through Hypit and Cloudflare. ${current ? 'Generating again or changing it replaces this picture and pays again. ' : ''}It comes back marked AI, with no text in it: the words are drawn on top. ${coloursNote(p)} ${month()}</p>
    </div></details>`;
}

// "Generate pictures for every empty slide", with the total before the click.
export function batchBox(req, p, { empty, action }) {
  if (!empty) return '';
  const b = pictures.batch(empty);
  const stop = blocker(req);
  return html`<div class="stack gen" id="generate-all"><h3>Generate pictures for every empty slide</h3>
    <div class="grid-form">
      <label class="span2">What they show (optional, for each slide without its own) <input name="gen_note_all" maxlength="${pictures.NOTE_MAX}" placeholder="e.g. a group of friends at home, laughing at a phone"></label>
      ${brandingSelect('gen_branding_all', p.branding)}
    </div>
    ${stop || html`<label class="check"><input type="checkbox" name="gen_confirm_all" value="1"> I approve spending ${b.text} from the Cloudflare credits</label>
      <div class="form-actions"><button formaction="${action}" name="action" value="all">Generate pictures for every empty slide (${b.text})</button></div>`}
    <p class="small muted">${b.text}, ${pictures.MODEL} at 2K, one after another. Each slide's own words decide where its picture stays calm. ${coloursNote(p)} ${month()}</p></div>`;
}

// What the form asked for one slot or slide: `edit` sends what to change, and the current picture goes as reference 1.
export function requestOf(body, key, { edit = false, fallback = {} } = {}) {
  const f = name => String(body[`gen_${name}_${key}`] ?? '').trim();
  return { target: key, note: f('note') || fallback.note || '', ref: f('ref'), blob: f('blob') === '1',
    branding: f('branding') || fallback.branding || null, change: edit ? f('change') || ' ' : '' };
}
export const confirmed = (body, key) => body[`gen_confirm_${key}`] === '1';
export const TICK = 'Tick the box to approve the spend.';
