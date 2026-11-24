// Brands (staff, D15 and D17): every brand on this machine, with its cap and this month's spend, and the form that makes
// a new one (lib/brand-create.js). Archive and restore are here too; nothing is deleted. Only a platform admin
// (users.platform_admin) with their own login opens it, as /admin/users. An owner's invitation link, when email is not
// set up here, is shown on the answer once and never logged.
import { Router } from 'express';
import { all, one } from '../lib/db.js';
import { html, page, pageHead, flash, localTime, copyField } from '../lib/html.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import { requirePlatformAdmin } from '../lib/brand-request.js';
import { INVITE_DAYS } from '../lib/invitations.js';
import { mailConfigured } from '../lib/mail.js';
import * as spend from '../lib/spend.js';
import { createBrand, archiveBrand, restoreBrand, sendOwnerInvitation, BrandCreateError, NAME_MAX } from '../lib/brand-create.js';

export const staffBrands = Router();
const HERE = '/admin/brands';
const guard = [requireUser, requirePlatformAdmin, requireOwnLogin];
const usd = n => `$${Number(n || 0).toFixed(2)}`;
const back = (res, kind, msg) => res.redirect(`${HERE}?${kind}=${encodeURIComponent(msg)}`);

function brandsPage(req, { bad = null, values = {}, link = null, linkEmail = '' } = {}) {
  const rows = all(`SELECT b.id, b.slug, b.name, b.created_at, b.archived_at, b.monthly_cap_usd AS cap,
      (SELECT COUNT(*) FROM memberships m WHERE m.brand_id = b.id AND m.role = 'owner' AND m.removed_at IS NULL) AS owners
    FROM brands b ORDER BY b.archived_at IS NOT NULL, b.id`);
  const v = { slug: '', name: '', timezone: 'UTC', cap: spend.DEFAULT_CAP, owner_email: '', ...values };
  const err = field => (bad?.field === field ? html`<span class="meta bad-text" id="err-${field}">${bad.message}</span>` : '');
  const invalid = field => (bad?.field === field ? html`aria-invalid="true" aria-describedby="err-${field}"` : '');
  return page(req, 'Brands', html`
    ${bad && !['slug', 'name', 'timezone', 'cap', 'owner'].includes(bad.field) ? html`<div class="flash bad" role="alert">${bad.message}</div>` : flash(req)}
    ${pageHead({ title: 'Brands', lead: 'Every brand on this machine, its monthly cap and what it spent this month. Staff make a brand here; its owner sets it up on first sign-in.' })}
    ${link ? html`<section class="card" role="status"><h2>Send this link to ${linkEmail}</h2>
      <p>Email is not set up here, so no email went out. The link is shown this once: copy it now and send it yourself.
        It works for ${INVITE_DAYS} days and once, and only with a code sent to ${linkEmail}.</p>
      <p>${copyField(html`<input class="copy" readonly value="${link}" aria-label="The owner's invitation link">`)}</p></section>` : ''}
    <section class="card"><h2>All brands</h2><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Brand</th><th>Created</th><th class="num">Spent this month</th><th class="num">Cap</th><th class="num">Owners</th><th>State</th><th></th></tr></thead><tbody>
      ${rows.map(b => html`<tr><td><b>${b.name}</b><br><span class="small muted">/b/${b.slug}</span></td>
        <td class="small muted">${b.created_at ? localTime(b.created_at) : ''}</td>
        <td class="num">${usd(spend.brandMonth(b.id).total)}</td><td class="num">${usd(spend.limits(b.id).cap)}</td>
        <td class="num">${b.owners}</td>
        <td>${b.archived_at ? html`<span class="pill">Archived</span> <span class="small muted">${localTime(b.archived_at)}</span>` : html`<span class="pill ok">Live</span>`}</td>
        <td>${b.id === 1 ? '' : html`<form method="post" action="${HERE}/${b.id}/${b.archived_at ? 'restore' : 'archive'}" class="inline">
          <button class="link">${b.archived_at ? 'Restore' : 'Archive'}</button></form>`}</td></tr>`)}
    </tbody></table></div>
    <p class="small muted">An archived brand keeps everything: its pages close, the scheduler skips it and it spends nothing. Restore brings it back as it was.</p></section>
    <section class="card"><h2>Make a brand</h2>
      <form method="post" action="${HERE}" class="grid-form">
        <label>Address, /b/… <input name="slug" value="${v.slug}" required maxlength="64" autocomplete="off" ${invalid('slug')}>${err('slug')}</label>
        <label>Name <input name="name" value="${v.name}" required maxlength="${NAME_MAX}" ${invalid('name')}>${err('name')}</label>
        <label>Time zone <input name="timezone" value="${v.timezone}" required ${invalid('timezone')}>${err('timezone')}</label>
        <label>Monthly cap, USD <input type="number" name="cap" value="${v.cap}" step="0.01" min="0.01" required ${invalid('cap')}>${err('cap')}</label>
        <label class="span2">Owner's email <input type="email" name="owner_email" value="${v.owner_email}" required maxlength="254" autocomplete="off" ${invalid('owner')}>${err('owner')}</label>
        <p class="small muted span2">Lowercase letters, digits and dashes for the address. The owner gets an invitation as owner${mailConfigured() ? ' by email' : '; email is not set up here, so its link shows on this page once'}. The kit starts bare: the owner's onboarding asks for the rest.</p>
        <div class="form-actions span2"><button class="primary">Make the brand</button></div>
      </form></section>`);
}

staffBrands.get(HERE, ...guard, (req, res) => res.send(brandsPage(req)));

staffBrands.post(HERE, ...guard, async (req, res) => {
  const b = req.body || {};
  const values = { slug: String(b.slug ?? ''), name: String(b.name ?? ''), timezone: String(b.timezone ?? ''), cap: String(b.cap ?? ''), owner_email: String(b.owner_email ?? '') };
  let r;
  try {
    r = createBrand({ slug: values.slug, name: values.name, timezone: values.timezone, capUsd: values.cap.trim() === '' ? NaN : Number(values.cap),
      ownerEmail: values.owner_email, createdBy: req.user.id });
  } catch (e) {
    if (!(e instanceof BrandCreateError)) throw e;
    return res.status(400).send(brandsPage(req, { bad: e, values }));
  }
  const email = one('SELECT email FROM invitations WHERE id = ?', r.invitation.id).email;
  const s = await sendOwnerInvitation({ brandId: r.id, email, token: r.invitation.token, invitedBy: req.user.id });
  if (s.link) return res.send(brandsPage(req, { link: s.link, linkEmail: email }));
  back(res, s.sent ? 'ok' : 'err', s.sent ? `Made ${values.name.trim()}. The owner's invitation is on its way.` : `Made ${values.name.trim()}, but the invitation email did not go out. Send a new one from its Members page.`);
});

for (const [verb, fn, done] of [['archive', archiveBrand, 'Archived.'], ['restore', restoreBrand, 'Restored.']]) {
  staffBrands.post(`${HERE}/:id/${verb}`, ...guard, (req, res) => {
    try {
      fn(Number(req.params.id), { by: req.user.id });
    } catch (e) {
      if (!(e instanceof BrandCreateError)) throw e;
      return back(res, 'err', e.message);
    }
    back(res, 'ok', done);
  });
}
