// Stage → Outreach (lib/outreach.js, 9 Dec 2026): the people a push writes to, one by one, and the key messages the
// coverage will be checked against. Vetto sends nothing: the person writes; this page keeps the record.
//   GET  /outreach                      the open lists, each with its messages and its people
//   POST /outreach                      a new list { name, messages (one per line), goal?, link_code? }
//   POST /outreach/:id                  its name, messages, link code, or archived (1 / 0)
//   POST /outreach/:id/people           someone to write to { name, outlet?, tier?, contact?, note? }
//   POST /outreach/people/:id           where they stand { state, on?, note? }
import { Router } from 'express';
import { html, raw, page, pageHead, flash } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { all } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import * as outreach from '../lib/outreach.js';

export const outreachRouter = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const linkCodes = () => all('SELECT code FROM tracked_links WHERE brand_id = ? AND archived_at IS NULL ORDER BY id DESC', B()).map(r => r.code);
const plural = (n, one1, many) => `${n} ${n === 1 ? one1 : many}`;

function stateForm(p) {
  return html`<form method="post" action="/outreach/people/${p.id}" class="inline-form">
    <label class="sr-only" for="state-${p.id}">Where ${p.name} stands</label>
    <select id="state-${p.id}" name="state">${Object.entries(outreach.STATES).map(([k, l]) => html`<option value="${k}" ${k === p.state ? raw('selected') : ''}>${l}</option>`)}</select>
    <button class="link">Save</button></form>`;
}

function listCard(l, codes) {
  const c = l.counts;
  return html`<section class="card" id="list-${l.id}">
    <div class="card-head"><h2>${l.name}</h2>
      <form method="post" action="/outreach/${l.id}" onsubmit="return confirm('Archive this list? Its people and messages stay.')"><input type="hidden" name="archived" value="1"><button class="link">Archive</button></form></div>
    <div class="stats">
      <div class="stat"><b>${c.people}</b><span>on the list</span></div>
      <div class="stat"><b>${c.written + c.answered + c.covered + c.declined}</b><span>written to</span></div>
      <div class="stat"><b>${c.covered}</b><span>covered it</span></div>
    </div>
    <h3>Key messages</h3>
    ${l.messages.length ? html`<ol class="small">${l.messages.map(m => html`<li>${m.main ? html`<b>Main:</b> ` : ''}${m.text}</li>`)}</ol>`
      : html`<p class="small">No key message yet. Write them before anyone is written to: the coverage that comes back is checked against them.</p>`}
    <details><summary class="small">Change the name, the messages or the link</summary>
      <form method="post" action="/outreach/${l.id}" class="grid-form">
        <label>Name <input name="name" maxlength="80" value="${l.name}" required></label>
        <label>Tracked link in the pitch <select name="link_code"><option value="">none</option>${codes.map(code => html`<option value="${code}" ${code === l.link_code ? raw('selected') : ''}>${code}</option>`)}</select></label>
        <label class="span2">Key messages, one per line, the main one first (at most ${outreach.MAX_MESSAGES})
          <textarea name="messages" rows="4" required>${l.messages.map(m => m.text).join('\n')}</textarea></label>
        <div class="form-actions"><button class="primary">Save the list</button></div>
      </form></details>
    ${l.link_code ? html`<p class="small muted">The pitch carries the tracked link <code>${l.link_code}</code>: its taps are on Signal → Links.</p>` : ''}
    <h3>People</h3>
    ${l.people.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Who</th><th>Tier</th><th>Where it stands</th><th>Written on</th></tr></thead><tbody>
      ${l.people.map(p => html`<tr><td><b>${p.name}</b>${p.outlet ? html`<span class="meta">${p.outlet}</span>` : ''}${p.contact ? html`<span class="meta">${p.contact}</span>` : ''}${p.note ? html`<span class="meta">${p.note}</span>` : ''}</td>
        <td>${p.tier}</td><td>${stateForm(p)}</td><td>${p.written_on || '–'}</td></tr>`)}
    </tbody></table></div>` : html`<p class="small muted">Nobody on the list yet.</p>`}
    <form method="post" action="/outreach/${l.id}/people" class="grid-form">
      <label>Name <input name="name" maxlength="80" required placeholder="e.g. the tech editor"></label>
      <label>Outlet <input name="outlet" maxlength="80" placeholder="e.g. a trade magazine"></label>
      <label>Tier <select name="tier">${Object.entries(outreach.TIERS).map(([k, t]) => html`<option value="${k}">${t}</option>`)}</select></label>
      <label>How to reach them <input name="contact" maxlength="120" placeholder="optional"></label>
      <div class="form-actions"><button class="primary">Add to the list</button></div>
    </form>
  </section>`;
}

outreachRouter.get('/outreach', requireUser, (req, res) => {
  const lists = outreach.lists();
  const codes = linkCodes();
  const people = lists.reduce((s, l) => s + l.counts.people, 0);
  res.send(page(req, 'Outreach', html`
    ${flash(req)}
    ${pageHead({ title: 'Outreach', lead: `The people a push writes to, one by one, and the key messages the coverage is checked against. Vetto sends nothing: you write, Vetto keeps the record.${lists.length ? ` ${plural(lists.length, 'list', 'lists')}, ${plural(people, 'person', 'people')}.` : ''}` })}
    ${lists.map(l => listCard(l, codes))}
    <section class="card" id="new"><h2>A new list</h2>
      <form method="post" action="/outreach" class="grid-form">
        <label>Name <input name="name" maxlength="80" required placeholder="e.g. Launch week, tech press"></label>
        <label>Tracked link in the pitch <select name="link_code"><option value="">none</option>${codes.map(code => html`<option value="${code}">${code}</option>`)}</select></label>
        <label class="span2">Key messages, one per line, the main one first (at most ${outreach.MAX_MESSAGES})
          <textarea name="messages" rows="4" required placeholder="Opens 7 March in Lisbon, free for the first month&#10;Every plan under 12 euros"></textarea></label>
        <div class="form-actions"><button class="primary">Make the list</button></div>
      </form>
      <p class="small muted">A key message is a claim a journalist could repeat, not one word: "every plan under 12 euros", not "affordable".</p>
    </section>`));
});

outreachRouter.post('/outreach', requireUser, (req, res) => {
  try {
    const l = outreach.create(req.body || {}, req.user.id);
    back(res, `/outreach#list-${l.id}`, `Made the list ${l.name}. Add the people you will write to.`);
  } catch (e) { back(res, '/outreach#new', e.message, true); }
});

outreachRouter.post('/outreach/people/:id', requireUser, (req, res) => {
  try {
    const p = outreach.setState(req.params.id, req.body || {});
    back(res, `/outreach#list-${p.list_id}`, `${p.name}: ${p.state_label}.`);
  } catch (e) { back(res, '/outreach', e.message, true); }
});

outreachRouter.post('/outreach/:id/people', requireUser, (req, res) => {
  try {
    const p = outreach.addPerson(req.params.id, req.body || {}, req.user.id);
    back(res, `/outreach#list-${p.list_id}`, `Added ${p.name}.`);
  } catch (e) { back(res, `/outreach#list-${Number(req.params.id) || ''}`, e.message, true); }
});

outreachRouter.post('/outreach/:id', requireUser, (req, res) => {
  try {
    const b = { ...(req.body || {}) };
    if (b.link_code === '') b.link_code = null;
    const l = outreach.update(req.params.id, b);
    back(res, l.archived ? '/outreach' : `/outreach#list-${l.id}`, l.archived ? `Archived ${l.name}.` : `Saved ${l.name}.`);
  } catch (e) { back(res, `/outreach#list-${Number(req.params.id) || ''}`, e.message, true); }
});

