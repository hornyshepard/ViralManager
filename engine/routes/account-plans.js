// The account plans (lib/account-plans.js): one card per account, written by the editor (8 Oct 2026), with what a new piece
// for that account starts from. The accounts are lib/social-accounts.js's (vetto-publish, /to-post/accounts): this page
// lists them and never adds one. Also the "For the account" choice of the "Make it" forms.
import { Router } from 'express';
import { one } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { html, raw, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { BRANDING } from '../lib/claude.js';
import * as social from '../lib/social-accounts.js';
import * as posted from '../lib/posted.js';
import * as plans from '../lib/account-plans.js';
import { LOOKS, GROUPS } from '../lib/text-looks.js';

export const accountPlans = Router();

const back = (res, to, msg, bad = false) => {
  const [path, part] = to.split('#');
  res.redirect(`${path}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

// ---------------------------------------------------------------- "For the account", in a "Make it" form
// The account a person makes a piece for unless they pick another: the one whose card starts as `prefer` ("twin" for
// the footage), else the account of their last piece, else none.
export function defaultAccount(userId, { prefer = null } = {}) {
  const list = social.list();
  if (prefer) {
    const hit = list.find(a => plans.get(a.id)?.plan.starter === prefer);
    if (hit) return hit;
  }
  const last = userId ? one(`SELECT account_id id FROM productions WHERE brand_id = ? AND created_by = ? AND account_id IS NOT NULL ORDER BY id DESC LIMIT 1`, B(), userId) : null;
  return list.find(a => a.id === last?.id) || null;
}

// The select, each account with what it starts from, and the branding "as the account" unless the person picks one.
// Empty when there is no account yet: the forms stay as they were.
export function accountFields(userId, { prefer = null } = {}) {
  const list = social.list();
  if (!list.length) return '';
  const pick = defaultAccount(userId, { prefer });
  return html`<label>For the account <select name="account">
      <option value="">No account yet</option>
      ${list.map(a => html`<option value="${a.id}" ${a.id === pick?.id ? raw('selected') : ''}>${a.name} · ${plans.settingsLine(plans.startsFrom(a.id))}</option>`)}
    </select></label>
    <label class="inline" title="Branding is a choice per piece">Branding <select name="branding"><option value="">As the account</option>
      ${Object.entries(BRANDING).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>`;
}

// The account a form picked, checked: one of the accounts in use, or null for "No account yet".
export function pickedAccount(form) {
  const id = Number(form?.account) || null;
  if (!id) return null;
  const a = social.get(id);
  if (!a || a.archived_at) throw new Error('That account is not in use any more. Pick another one.');
  return a;
}

// "Hongry Royalty · Branding: Light (Hongry Royalty starts at Human, no brand)": a piece's account and what it changed, or ''.
export function accountLine(p) {
  const a = p?.account_id ? social.get(p.account_id) : null;
  if (!a) return '';
  return html`<b>${a.name}</b>${plans.changes(p).map(c => html` · ${c.what}: ${c.piece} <span class="muted">(${a.name} starts at ${c.start})</span>`)}`;
}

// ---------------------------------------------------------------- the page
const lookOptions = current => Object.entries(GROUPS).map(([g, l]) => html`<optgroup label="${l}">${Object.values(LOOKS).filter(L => L.group === g)
  .map(L => html`<option value="${L.id}" ${current === L.id ? raw('selected') : ''}>${L.label}</option>`)}</optgroup>`);

function card(c, today) {
  const { account: a, plan, defaults } = c;
  const s = plans.startsFrom(a.id);
  const n = plans.filled(c);
  const by = plan.by ? one('SELECT name FROM users WHERE id = ?', plan.by)?.name : null;
  const value = k => (k === 'per_day' ? a.daily_target ?? '' : plan[k] ?? '');
  return html`<section class="card" id="how-${a.id}">
    <div class="card-head"><h3>${social.label(a)}</h3><span class="pill ${n === plans.FIELDS.length ? 'ok' : n ? 'warn' : 'muted'}">${n} of ${plans.FIELDS.length} written</span></div>
    ${n ? html`<dl class="dl small">${plans.FIELDS.filter(f => value(f.key) !== '').map(f => html`<dt>${f.label}</dt><dd>${f.number ? `${value(f.key)} a day · ${today.get(a.id) || 0} posted today` : value(f.key)}</dd>`)}</dl>` : ''}
    <p class="small"><b>A new piece starts from:</b> ${plans.settingsLine(s)}. <span class="muted">A starting point: any piece can change it.</span></p>
    ${plan.at ? html`<p class="small muted">Written${by ? ` by ${by}` : ''}, ${localTime(plan.at)}.</p>` : ''}
    <details ${plans.written(c) ? '' : raw('open')}><summary class="small">${plans.written(c) ? 'Edit the plan' : 'Write the plan'}</summary>
      <form method="post" action="/account-plans/${a.id}" class="stack">
        <label>This account is <select name="starter"><option value="">Something else</option>
          ${Object.entries(plans.STARTERS).map(([k, x]) => html`<option value="${k}" ${plan.starter === k ? raw('selected') : ''}>${x.label}</option>`)}</select>
          <span class="meta">It fills the starting settings you leave on "As the starter", and the posts a day.</span></label>
        ${plans.FIELDS.map(f => html`<label>${f.label} <span class="meta">${f.hint}</span>
          ${f.number ? html`<input name="${f.key}" type="number" inputmode="numeric" min="0" max="99" value="${value(f.key)}">`
          : html`<textarea name="${f.key}" rows="2" maxlength="400" placeholder="${f.placeholder}">${value(f.key)}</textarea>`}</label>`)}
        <fieldset class="stack"><legend class="small">A new piece starts from</legend>
          <label class="inline">Branding <select name="branding"><option value="">As the starter</option>
            ${Object.entries(BRANDING).map(([k, l]) => html`<option value="${k}" ${defaults.branding === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
          <label class="inline">Look <select name="look"><option value="">As the starter</option>${lookOptions(defaults.look)}</select></label>
          <label class="inline">Length <select name="seconds"><option value="">As the starter</option>
            ${plans.LENGTHS.map(x => html`<option value="${x}" ${Number(defaults.seconds) === x ? raw('selected') : ''}>${x} s</option>`)}</select></label>
        </fieldset>
        <button class="primary">Save the plan</button>
      </form></details>
  </section>`;
}

// "How it posts": the plan cards, a section of the accounts page in Atlas (the owner, 2 Nov 2026, Q5). Their defaults
// are still read when a piece starts (lib/account-plans.js startsFrom).
export function howItPosts() {
  const list = social.list();
  if (!list.length) return '';
  const today = posted.postedTodayBy();
  return html`<section id="how-it-posts" class="stack"><h2>How it posts</h2>
    <p class="muted small">Per account: for whom, what it tests, how often. A new piece starts from its account's settings; each piece can change them.</p>
    ${list.map(a => card(plans.get(a.id), today))}</section>`;
}

// The old page is now the section above: its address and its cards' anchors keep working.
accountPlans.get('/account-plans', (req, res) => res.redirect(301, '/to-post/accounts#how-it-posts'));

accountPlans.post('/account-plans/:id', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    const c = plans.save(id, req.body || {}, req.user.id);
    back(res, `/to-post/accounts#how-${id}`, `The plan for ${c.account.name} is saved.`);
  } catch (e) { back(res, `/to-post/accounts#how-${id}`, e.message, true); }
});
