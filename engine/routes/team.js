// Team: who is in this brand, and who approves (phase 3, PR C; decision of 7 Dec 2026). Money over the cap, public
// posts and any character or real person are approved by the brand's owner, or by a member the owner names here, for
// this brand only. A Vetto admin who is not a member does not approve in the brand.
//   GET  /team                       the brand's members, their role, who approves
//   POST /team/:id/approver          { on: 1|0 }: the owner names an editor as an approver, or takes it back (own login)
import { Router } from 'express';
import { one, all, run } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { html, page, pageHead, flash } from '../lib/html.js';
import { requireUser, requireOwner, requireOwnLogin } from '../lib/auth.js';

export const teamRouter = Router();
const HERE = '/team';
const back = (res, msg, bad = false) => res.redirect(`${HERE}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
const ROLE = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

const members = () => all(`SELECT m.id, m.role, m.approver, u.name FROM memberships m JOIN users u ON u.id = m.user_id
  WHERE m.brand_id = ? AND m.removed_at IS NULL AND u.disabled_at IS NULL ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, u.name`, B());

teamRouter.get(HERE, requireUser, (req, res) => {
  const owner = req.membership?.role === 'owner';
  const rows = members();
  res.send(page(req, 'Team', html`
    ${flash(req)}
    ${pageHead({ title: 'Team', lead: 'Who is in this brand. The owner, and the people the owner names, approve money over the cap, public posts and any character or real person, for this brand only.' })}
    <section class="card">
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Person</th><th>Role</th><th>Approves</th></tr></thead><tbody>
        ${rows.map(m => html`<tr><th scope="row">${m.name}</th><td>${ROLE[m.role] || m.role}</td><td>${m.role === 'owner' ? 'Yes, as the owner'
          : m.role === 'viewer' ? html`<span class="muted">No: a viewer reads only</span>`
          : owner ? html`<form method="post" action="${HERE}/${m.id}/approver" class="row"><input type="hidden" name="on" value="${m.approver ? 0 : 1}">
              <span>${m.approver ? 'Yes' : 'No'}</span><button class="small">${m.approver ? 'Take it back' : 'Name as approver'}</button></form>`
          : m.approver ? 'Yes' : 'No'}</td></tr>`)}
      </tbody></table></div>
      <p class="small muted">${owner ? 'Only an editor can be named; a viewer reads only. Naming someone needs your own sign-in (email code or your own password).'
        : 'The owner names who approves.'}</p>
    </section>`));
});

teamRouter.post(`${HERE}/:id/approver`, requireUser, requireOwner, requireOwnLogin, (req, res) => {
  const m = one(`SELECT m.id, m.role, u.name FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.id = ? AND m.brand_id = ? AND m.removed_at IS NULL`, Number(req.params.id), B());
  if (!m) return back(res, 'No such member in this brand.', true);
  if (m.role !== 'editor') return back(res, m.role === 'owner' ? 'The owner always approves.' : 'A viewer reads only; make them an editor first.', true);
  const on = String(req.body?.on) === '1' ? 1 : 0;
  run('UPDATE memberships SET approver = ? WHERE id = ? AND brand_id = ?', on, m.id, B());
  back(res, on ? `${m.name} now approves in this brand.` : `${m.name} no longer approves in this brand.`);
});
