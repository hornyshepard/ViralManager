// Settings → Members (lib/members.js): the owner's page for the people of this brand. Who works on it in which role, the
// open invitations (ended or sent again from here), and one invite form. Owner-only, with the person's own login.
// Where email is not set up (dev), the invitation link is shown once, on the answer to the invite: not in a redirect, a
// URL or a log. The owner copies it to the invited person.
import { Router } from 'express';
import { html, raw, page, flash, pageHead, copyField, localTime } from '../lib/html.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import { requireRole } from '../lib/brand-request.js';
import { mailConfigured } from '../lib/mail.js';
import { INVITE_DAYS } from '../lib/invitations.js';
import * as members from '../lib/members.js';
import * as audit from '../lib/audit-log.js';

export const membersRouter = Router();
const HERE = '/settings/members';
const guard = [requireUser, requireRole('owner'), requireOwnLogin];
const ROLE_LABEL = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };
const ROLE_LINE = { owner: 'decides money, people and the brand', editor: 'makes and approves the work', viewer: 'reads only' };
const EVENT_WORDS = { invite: 'invited', invite_revoked: 'ended an invitation', role_changed: 'changed a role', member_removed: 'removed someone',
  joined: 'joined', settings_changed: 'changed the settings', approved: 'approved', archived: 'archived', restored: 'restored', brand_created: 'created the brand' };
const actorOf = req => ({ id: req.user.id, role: req.membership?.role });
const back = (res, kind, msg) => res.redirect(`${HERE}?${kind}=${encodeURIComponent(msg)}`);
const roleSelect = (gives, chosen, label) => html`<select name="role" aria-label="${label}">${gives.map(r =>
  html`<option value="${r}" ${r === chosen ? raw('selected') : ''}>${ROLE_LABEL[r]}</option>`)}</select>`;

function membersPage(req, { link = null, linkEmail = '' } = {}) {
  const brandId = req.brand.id;
  const actor = actorOf(req);
  const gives = ['owner', 'editor', 'viewer'].filter(r => members.canInvite(actor.role, r));
  const people = members.list(brandId);
  const invites = members.openInvites(brandId);
  const events = audit.recent(brandId, { limit: audit.LIMIT });
  return page(req, 'Members', html`
    ${flash(req)}
    ${pageHead({ title: 'Members', lead: `The people who work on ${req.brand.name}. An owner ${ROLE_LINE.owner}; an editor ${ROLE_LINE.editor}; a viewer ${ROLE_LINE.viewer}.` })}
    ${link ? html`<section class="card" id="link" role="status"><h2>Send this link to ${linkEmail}</h2>
      <p>Email is not set up here, so no email went out. The link is shown this once: copy it now and send it yourself.
        It works for ${INVITE_DAYS} days and once, and only with a code sent to ${linkEmail}.</p>
      <p>${copyField(html`<input class="copy" readonly value="${link}" aria-label="The invitation link">`)}</p></section>` : ''}
    <section class="card"><h2>People</h2><div class="table-wrap"><table class="tbl"><tbody>
      ${people.map(p => html`<tr><td><b>${p.name || p.email}</b><br><span class="small muted">${p.email || ''}</span></td>
        <td>${members.canInvite(actor.role, p.role) ? html`<form method="post" action="${HERE}/${p.userId}/role" class="row">
            ${roleSelect(gives, p.role, `Role of ${p.name || p.email}`)}<button>Change</button></form>` : ROLE_LABEL[p.role]}</td>
        <td class="small muted">${p.since ? `since ${localTime(p.since)}` : ''}${p.invitedBy ? ` · invited by ${p.invitedBy}` : ''}</td>
        <td>${members.canInvite(actor.role, p.role) ? html`<form method="post" action="${HERE}/${p.userId}/remove"><button class="link">Remove</button></form>` : ''}</td></tr>`)}
    </tbody></table></div></section>
    ${invites.length ? html`<section class="card"><h2>Open invitations</h2><div class="table-wrap"><table class="tbl"><tbody>
      ${invites.map(i => html`<tr><td>${i.email}</td><td>${ROLE_LABEL[i.role]}</td><td class="small muted">until ${localTime(i.expiresAt)}</td>
        <td>${members.canInvite(actor.role, i.role) ? html`<form method="post" action="${HERE}/invites/${i.id}/resend" class="inline"><button class="link">Send again</button></form>
          <form method="post" action="${HERE}/invites/${i.id}/revoke" class="inline"><button class="link">End it</button></form>` : ''}</td></tr>`)}
    </tbody></table></div></section>` : ''}
    <section class="card"><h2>Invite someone</h2>
      <form method="post" action="${HERE}/invite" class="row">
        <label>Email <input type="email" name="email" required maxlength="254" autocomplete="off"></label>
        <label>Role ${roleSelect(gives, 'editor', 'Role')}</label>
        <button class="primary">Invite</button></form>
      <p class="small muted">${mailConfigured() ? `They get an email with a link that works ${INVITE_DAYS} days and once.`
        : `Email is not set up here: after you invite, the link shows on this page once, for you to send.`}</p></section>
    ${events.length ? html`<section class="card"><h2>Recent changes</h2><div class="table-wrap"><table class="tbl"><tbody>
      ${events.map(e => html`<tr><td class="small muted">${localTime(e.at)}</td><td>${e.user_name || 'Someone'}</td>
        <td>${EVENT_WORDS[e.action] || e.action}${e.detail ? html` <span class="muted">· ${e.detail}</span>` : ''}</td></tr>`)}
    </tbody></table></div><p class="small muted">The last ${audit.LIMIT} changes to people, settings, approvals and the archive.</p></section>` : ''}`);
}

// The answer to an invite or a resend: the page itself when there is a link to show, else back with a short line.
function answer(req, res, r, email) {
  if (r.link) return res.send(membersPage(req, { link: r.link, linkEmail: email }));
  return back(res, r.sent ? 'ok' : 'err', r.sent ? 'Invitation sent.' : 'The invitation email did not go out. Send it again from the list.');
}
const tryIt = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) { back(res, 'err', e.message); }
};

membersRouter.get(HERE, ...guard, (req, res) => res.send(membersPage(req)));

membersRouter.post(`${HERE}/invite`, ...guard, tryIt(async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const r = await members.invite({ brandId: req.brand.id, email, role: String(req.body?.role ?? ''), actor: actorOf(req) });
  answer(req, res, r, email);
}));

membersRouter.post(`${HERE}/invites/:id/resend`, ...guard, tryIt(async (req, res) => {
  const i = members.openInvites(req.brand.id).find(x => x.id === Number(req.params.id));
  const r = await members.resend({ brandId: req.brand.id, invitationId: req.params.id, actor: actorOf(req) });
  answer(req, res, r, i?.email || '');
}));

membersRouter.post(`${HERE}/invites/:id/revoke`, ...guard, tryIt((req, res) => {
  members.revoke({ brandId: req.brand.id, invitationId: req.params.id, actor: actorOf(req) });
  back(res, 'ok', 'Invitation ended.');
}));

membersRouter.post(`${HERE}/:userId/role`, ...guard, tryIt((req, res) => {
  members.changeRole({ brandId: req.brand.id, userId: req.params.userId, role: String(req.body?.role ?? ''), actor: actorOf(req) });
  back(res, 'ok', 'Role changed.');
}));

membersRouter.post(`${HERE}/:userId/remove`, ...guard, tryIt((req, res) => {
  members.remove({ brandId: req.brand.id, userId: req.params.userId, actor: actorOf(req) });
  back(res, 'ok', 'Removed from this brand.');
}));
