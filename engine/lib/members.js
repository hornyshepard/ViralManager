// The people of a brand (stage S6, the Members page in Settings): who works on it in which role, the open invitations,
// and the owner's changes to both. People and money stay with the owner (decision of 3 Nov 2026): a platform admin gives
// any role, an owner gives owner, editor or viewer, nobody else gives one. A brand always keeps at least one owner.
// An invitation link is a secret: it goes into the email, or, where email is not set up (dev), back to the page of the
// person who made it, once. It is never logged and never put in a URL query string.
import { one, all, run, tx } from './db.js';
import { config } from './config.js';
import { normEmail, liveUserByEmail } from './auth.js';
import { ROLES } from './brand.js';
import { createInvitation, INVITE_DAYS } from './invitations.js';
import { send, mailConfigured, inviteEmail } from './mail.js';
import { record } from './audit-log.js';

export const LAST_OWNER = 'A brand needs at least one owner.';
export const NOT_YOURS = 'That role is not yours to give.';
export const ALREADY = 'That person already works on this brand.';

const GIVES = { admin: ROLES, owner: ['owner', 'editor', 'viewer'] };
export const canInvite = (actorRole, role) => Boolean(GIVES[actorRole]?.includes(role));
// What an actor may do to people at all: an owner or a platform admin.
const mayManage = actor => Boolean(GIVES[actor?.role]);
const iso = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

export const list = brandId => all(`SELECT m.user_id AS userId, u.name, u.email, m.role, i.name AS invitedBy, m.created_at AS since
  FROM memberships m JOIN users u ON u.id = m.user_id LEFT JOIN users i ON i.id = m.invited_by
  WHERE m.brand_id = ? AND m.removed_at IS NULL AND u.disabled_at IS NULL
  ORDER BY CASE m.role WHEN 'owner' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, u.name COLLATE NOCASE`, Number(brandId));

export const openInvites = (brandId, { now = Date.now() } = {}) => all(`SELECT id, email, role, expires_at AS expiresAt FROM invitations
  WHERE brand_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ? ORDER BY id DESC`, Number(brandId), iso(now));

const live = (brandId, userId) => one(`SELECT m.id, m.role FROM memberships m JOIN users u ON u.id = m.user_id
  WHERE m.brand_id = ? AND m.user_id = ? AND m.removed_at IS NULL AND u.disabled_at IS NULL`, Number(brandId), Number(userId));
const owners = brandId => one(`SELECT COUNT(*) AS n FROM memberships m JOIN users u ON u.id = m.user_id
  WHERE m.brand_id = ? AND m.role = 'owner' AND m.removed_at IS NULL AND u.disabled_at IS NULL`, Number(brandId)).n;

// Makes the invitation and emails it. { id, link, sent }: `link` only when email is not set up here, for the page to show
// once to the person who made it.
export async function invite({ brandId, email, role, actor, now = Date.now() }) {
  if (!canInvite(actor?.role, role)) throw new Error(NOT_YOURS);
  const e = normEmail(email);
  const u = liveUserByEmail(e);
  if (u && live(brandId, u.id)) throw new Error(ALREADY);
  const { id, token } = createInvitation({ email: e, brandId, role, invitedBy: actor.id ?? null, now });
  record({ brandId, userId: actor.id, action: 'invite', target: `invitation:${id}`, detail: `${e} as ${role}`, now });
  const link = `${config.baseUrl}/join/${token}`;
  if (!mailConfigured()) return { id, link, sent: false };
  const brand = one('SELECT name FROM brands WHERE id = ?', Number(brandId));
  const inviter = actor.id ? one('SELECT name FROM users WHERE id = ?', actor.id) : null;
  const r = await send({ to: e, ...inviteEmail({ brandName: brand.name, inviterName: inviter?.name, role, link, days: INVITE_DAYS }) });
  return { id, link: null, sent: r.sent };
}

// A new link for an open invitation: the old one ends (createInvitation ends the open one for that email and brand).
export async function resend({ brandId, invitationId, actor, now = Date.now() }) {
  const i = one(`SELECT email, role FROM invitations WHERE id = ? AND brand_id = ? AND accepted_at IS NULL AND revoked_at IS NULL`, Number(invitationId), Number(brandId));
  if (!i) throw new Error('That invitation is no longer open.');
  return invite({ brandId, email: i.email, role: i.role, actor, now });
}

export function revoke({ brandId, invitationId, actor, now = Date.now() }) {
  if (!mayManage(actor)) throw new Error('Managing people is not yours to do.');
  const i = one('SELECT role FROM invitations WHERE id = ? AND brand_id = ? AND accepted_at IS NULL AND revoked_at IS NULL', Number(invitationId), Number(brandId));
  if (!i) throw new Error('That invitation is no longer open.');
  if (!canInvite(actor.role, i.role)) throw new Error(NOT_YOURS);
  run('UPDATE invitations SET revoked_at = ? WHERE id = ?', iso(now), Number(invitationId));
  record({ brandId, userId: actor.id, action: 'invite_revoked', target: `invitation:${Number(invitationId)}`, now });
}

export function changeRole({ brandId, userId, role, actor }) {
  if (!canInvite(actor?.role, role)) throw new Error(NOT_YOURS);
  return tx(() => {
    const m = live(brandId, userId);
    if (!m) throw new Error('That person does not work on this brand.');
    if (!canInvite(actor.role, m.role)) throw new Error(NOT_YOURS);
    if (m.role === role) return m.role;
    if (m.role === 'owner' && owners(brandId) <= 1) throw new Error(LAST_OWNER);
    run('UPDATE memberships SET role = ? WHERE id = ?', role, m.id);
    record({ brandId, userId: actor.id, action: 'role_changed', target: `user:${Number(userId)}`, detail: `${m.role} → ${role}` });
    return m.role;
  });
}

export function remove({ brandId, userId, actor, now = Date.now() }) {
  if (!mayManage(actor)) throw new Error('Managing people is not yours to do.');
  return tx(() => {
    const m = live(brandId, userId);
    if (!m) throw new Error('That person does not work on this brand.');
    if (!canInvite(actor.role, m.role)) throw new Error(NOT_YOURS);
    if (m.role === 'owner' && owners(brandId) <= 1) throw new Error(LAST_OWNER);
    run('UPDATE memberships SET removed_at = ? WHERE id = ?', iso(now), m.id);
    record({ brandId, userId: actor.id, action: 'member_removed', target: `user:${Number(userId)}`, detail: `was ${m.role}`, now });
    return m.role;
  });
}
