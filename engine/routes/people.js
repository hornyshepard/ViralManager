// People (decision of 24 Nov 2026: an admin adds new people and accepts those who ask): who is in
// Vetto, who asked to come in, and the invitations on their way. For platform admins (users.platform_admin; the old
// brand admin role too), with their own login (email code, Access or own password), like approving a spend.
//   GET  /admin/people                      requests waiting · invite someone · invitations sent · everyone
//   POST /admin/people/invite               email + where: their own new brand (full onboarding) or a brand and a role
//   POST /admin/people/requests/:id/accept  the same invitation, for a request (where is picked on the row)
//   POST /admin/people/requests/:id/decline nothing is sent
//   POST /admin/people/invitations/:id/cancel   the link stops working
//   POST /admin/people/:id/disable|enable   a person's way in, closed (every session ends) or opened again
// An invitation goes by email when email is set up; its link also shows here once, to send another way (WhatsApp).
import { Router } from 'express';
import { one, all, run } from '../lib/db.js';
import { config } from '../lib/config.js';
import { html, raw, page, pageHead, flash, localTime, copyField } from '../lib/html.js';
import { requireUser, requireOwnLogin, revokeAllSessions, readCookies } from '../lib/auth.js';
import { createInvitation, openInvitations, revokeInvitation, unnamedBrand, INVITE_DAYS } from '../lib/invitations.js';
import * as requests from '../lib/access-requests.js';
import { send as sendMail, mailConfigured, inviteEmail } from '../lib/mail.js';

export const people = Router();
const HERE = '/admin/people';
const back = (res, msg, bad = false) => res.redirect(`${HERE}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);

export const isStaff = user => Boolean(user?.platform_admin) || user?.role === 'admin';
export function requireStaff(req, res, next) {
  if (isStaff(req.user)) return next();
  res.status(403).send('Only a Vetto admin can manage people.');
}
const guard = [requireUser, requireStaff, requireOwnLogin];

// Where an invitation can lead: their own new brand, or a named brand with a role.
const ROLE_LABEL = { editor: 'editor', viewer: 'viewer', owner: 'owner' };
const brands = () => all('SELECT id, slug, name FROM brands WHERE archived_at IS NULL ORDER BY id').filter(b => !unnamedBrand(b.slug));
const whereOf = v => {
  const s = String(v || 'own');
  if (s === 'own') return { brandId: null, role: null };
  const [id, role] = s.split(':');
  return { brandId: Number(id), role };
};
const whereText = (brandName, role) => (brandName ? `${brandName} · ${ROLE_LABEL[role] || role}` : 'Their own new brand');
const whereSelect = (name = 'where') => html`<select name="${name}" aria-label="Where they start">
  <option value="own">Their own new brand (full onboarding)</option>
  ${brands().map(b => html`<optgroup label="${b.name}">${['editor', 'viewer', 'owner'].map(r => html`<option value="${b.id}:${r}">${b.name} as ${r}</option>`)}</optgroup>`)}
</select>`;

// The link of the invitation just made: in a short cookie, shown once on the next page, never in the address.
const LINK_COOKIE = 'vetto_invite_link';
const keepLink = (req, res, link) => res.cookie(LINK_COOKIE, link, { path: '/', httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 10 * 60 * 1000 });

// Makes the invitation, emails it when email is set up, and keeps its link to show. Returns the words for the page.
async function invite(req, res, { email, where }) {
  const { brandId, role } = whereOf(where);
  const { id, token } = createInvitation({ email, brandId, role, invitedBy: req.user.id });
  const link = `${config.baseUrl}/join/${token}`;
  const brand = brandId ? one('SELECT name FROM brands WHERE id = ?', brandId) : null;
  let mailed = false;
  if (mailConfigured()) {
    const r = await sendMail({ to: one('SELECT email FROM invitations WHERE id = ?', id).email, ...inviteEmail({ inviter: req.user.name, brandName: brand?.name, role, link, days: INVITE_DAYS }) });
    mailed = r.sent;
    if (!r.sent) console.error(`[people] the invitation email did not go out: ${r.reason}`);
  }
  keepLink(req, res, link);
  return { id, mailed };
}

people.get(HERE, ...guard, (req, res) => {
  const link = readCookies(req)[LINK_COOKIE];
  if (link) res.cookie(LINK_COOKIE, '', { path: '/', maxAge: 0 });
  const waiting = requests.waitingRequests();
  const open = openInvitations();
  const everyone = all(`SELECT u.id, u.name, u.email, u.platform_admin, u.last_login_at, u.onboarded_at, u.disabled_at, u.created_at FROM users u
    ORDER BY u.disabled_at IS NOT NULL, u.id`);
  const placesOf = id => all(`SELECT b.name, b.slug, b.onboarded_at, m.role FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.user_id = ? AND m.removed_at IS NULL AND b.archived_at IS NULL ORDER BY b.id`, id);
  const mail = mailConfigured();
  res.send(page(req, 'People', html`
    ${flash(req)}
    ${pageHead({ title: 'People', lead: 'Who is in Vetto, who asked to come in, and the invitations on their way. An invitation works once, for ' + INVITE_DAYS + ' days.' })}
    ${link ? html`<section class="card stack"><h2>Invitation link</h2>
      <p class="small">${mail ? 'It went by email too. ' : 'Email is not set up here, so nothing was sent: '}send this link yourself (WhatsApp, Slack). It shows only now.</p>
      ${copyField(html`<input class="copy" readonly value="${link}">`)}</section>` : ''}

    <section class="card stack" aria-labelledby="h-waiting"><div class="card-head"><h2 id="h-waiting">Asked for access</h2>
      <span class="pill ${waiting.length ? 'warn' : ''}">${waiting.length} waiting</span></div>
      ${waiting.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Who</th><th>Their brand</th><th>Asked</th><th>Start them in</th><th></th></tr></thead><tbody>
      ${waiting.map(r => html`<tr><td><b>${r.name}</b><br><span class="small muted">${r.email}</span></td>
        <td class="small">${r.note || html`<span class="muted">nothing written</span>`}</td><td class="small">${localTime(r.created_at)}</td>
        <td colspan="2"><form method="post" action="${HERE}/requests/${r.id}/accept" class="row">${whereSelect()}<button class="primary">Accept</button></form>
          <form method="post" action="${HERE}/requests/${r.id}/decline" onsubmit="return confirm('Decline ${r.name}? Nothing is sent to them.')"><button class="link danger">Decline</button></form></td></tr>`)}
      </tbody></table></div>` : html`<p class="small muted">Nobody is waiting. People ask from the sign-in page: “New to Vetto? … ask for access”.</p>`}
    </section>

    <section class="card stack" aria-labelledby="h-invite"><h2 id="h-invite">Invite someone</h2>
      <form method="post" action="${HERE}/invite" class="grid-form">
        <label>Their email <input type="email" name="email" required maxlength="254" autocomplete="off" placeholder="name@company.com"></label>
        <label>Start them in ${whereSelect()}</label>
        <button class="primary">Send the invitation</button>
      </form>
      <p class="small muted">Their own new brand: they name it, answer the ten questions and see what Vetto would start with. In a brand: they join it with that role.
        ${mail ? '' : raw(' Email is not set up here: you get the link to send yourself.')}</p>
    </section>

    ${open.length ? html`<section class="card stack" aria-labelledby="h-open"><h2 id="h-open">Invitations on their way</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Email</th><th>Where</th><th>Sent</th><th>Works until</th><th></th></tr></thead><tbody>
      ${open.map(i => html`<tr><td>${i.email}</td><td class="small">${whereText(i.brand_name, i.role)}</td>
        <td class="small">${localTime(i.created_at)}${i.invited_by_name ? html` · ${i.invited_by_name}` : ''}</td><td class="small">${localTime(i.expires_at)}</td>
        <td><form method="post" action="${HERE}/invite" class="row"><input type="hidden" name="email" value="${i.email}"><input type="hidden" name="where" value="${i.brand_id ? `${i.brand_id}:${i.role}` : 'own'}"><button class="small">New link</button></form>
          <form method="post" action="${HERE}/invitations/${i.id}/cancel"><button class="link danger">Cancel</button></form></td></tr>`)}
      </tbody></table></div></section>` : ''}

    <section class="card stack" aria-labelledby="h-all"><h2 id="h-all">Everyone in Vetto</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Who</th><th>Brands</th><th>Onboarding</th><th>Last sign-in</th><th></th></tr></thead><tbody>
      ${everyone.map(u => { const places = placesOf(u.id); const self = u.id === req.user.id; return html`<tr>
        <td><b>${u.name || '—'}</b>${u.platform_admin ? html` <span class="pill">admin</span>` : ''}${u.disabled_at ? html` <span class="pill bad">no access</span>` : ''}<br><span class="small muted">${u.email || 'no email yet'}</span></td>
        <td class="small">${places.length ? places.map((p, n) => html`${n ? ', ' : ''}${unnamedBrand(p.slug) ? 'a new brand, not named yet' : p.name} <span class="muted">(${p.role})</span>`) : html`<span class="muted">none</span>`}</td>
        <td class="small">${!u.onboarded_at ? 'not started' : places.some(p => p.role === 'owner' && !p.onboarded_at) ? 'brand not set up yet' : 'done'}</td>
        <td class="small">${u.last_login_at ? localTime(u.last_login_at) : html`<span class="muted">never</span>`}</td>
        <td>${self ? '' : u.disabled_at
          ? html`<form method="post" action="${HERE}/${u.id}/enable"><button class="small">Give access back</button></form>`
          : html`<form method="post" action="${HERE}/${u.id}/disable" onsubmit="return confirm('Close ${u.name || 'this person'}\\'s access? They are signed out everywhere. Their work stays.')"><button class="link danger">Close access</button></form>`}</td></tr>`; })}
      </tbody></table></div></section>`));
});

people.post(`${HERE}/invite`, ...guard, async (req, res) => {
  try {
    const { mailed } = await invite(req, res, { email: req.body.email, where: req.body.where });
    back(res, mailed ? `Invitation sent to ${String(req.body.email).trim()}.` : 'Invitation made. Send the link below.');
  } catch (e) { back(res, e.message, true); }
});

people.post(`${HERE}/requests/:id/accept`, ...guard, async (req, res) => {
  const r = requests.requestById(req.params.id);
  if (!r) return back(res, 'Someone already answered this request.', true);
  try {
    const { id, mailed } = await invite(req, res, { email: r.email, where: req.body.where });
    requests.decide(r.id, { decision: 'accepted', by: req.user.id, invitationId: id });
    back(res, mailed ? `${r.name} is accepted: the invitation is in their inbox.` : `${r.name} is accepted. Send them the link below.`);
  } catch (e) { back(res, e.message, true); }
});

people.post(`${HERE}/requests/:id/decline`, ...guard, (req, res) => {
  const r = requests.requestById(req.params.id);
  if (!r || !requests.decide(r.id, { decision: 'declined', by: req.user.id })) return back(res, 'Someone already answered this request.', true);
  back(res, `${r.name}'s request is declined. Nothing was sent.`);
});

people.post(`${HERE}/invitations/:id/cancel`, ...guard, (req, res) => {
  back(res, revokeInvitation(req.params.id) ? 'The invitation is cancelled: its link no longer works.' : 'That invitation was already used or cancelled.');
});

people.post(`${HERE}/:id/disable`, ...guard, (req, res) => {
  const u = one('SELECT id, name FROM users WHERE id = ? AND disabled_at IS NULL', Number(req.params.id));
  if (!u) return back(res, 'This person has no access already.', true);
  if (u.id === req.user.id) return back(res, 'You cannot close your own access.', true);
  run('UPDATE users SET disabled_at = CURRENT_TIMESTAMP WHERE id = ?', u.id);
  revokeAllSessions(u.id);
  back(res, `${u.name || 'The person'} has no access now and is signed out everywhere. Their work stays.`);
});

people.post(`${HERE}/:id/enable`, ...guard, (req, res) => {
  const u = one('SELECT id, name FROM users WHERE id = ? AND disabled_at IS NOT NULL', Number(req.params.id));
  if (!u) return back(res, 'This person has access already.', true);
  run('UPDATE users SET disabled_at = NULL WHERE id = ?', u.id);
  back(res, `${u.name || 'The person'} can sign in again.`);
});
