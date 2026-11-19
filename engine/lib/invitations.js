// Invitations (stage S6, .claude/board/PLAN-CONTURI-BRANDURI.md 1.1 and 2): sign-up is by invitation only. An invitation
// names one email, one brand and a role there; its link (/join/<token>) is the only place the token lives: the table
// keeps its SHA-256. It works 7 days and once. A new invitation for the same email and brand ends the open one.
// Joining: the page asks the invited person's name (when the email has no account yet) and emails a code with the
// purpose 'join:<id>' (lib/auth.js). The right code makes the account, or uses the one the email already has, adds the
// brand membership, marks the invitation used and signs the person in. One transaction: all of it or none.
// Brand-less invitations (the newcomer who creates a brand) are refused here until "Create your brand" exists.
import crypto from 'node:crypto';
import { one, run, tx } from './db.js';
import { normEmail, okEmail, liveUserByEmail } from './auth.js';
import { ROLES } from './brand.js';
import { record } from './audit-log.js';

export const INVITE_DAYS = 7;
const sha = token => crypto.createHash('sha256').update(String(token)).digest('hex');
const iso = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);   // the same shape as CURRENT_TIMESTAMP

// Makes an invitation and returns { id, token }. The token goes in the link and nowhere else.
export function createInvitation({ email, brandId, role, invitedBy = null, now = Date.now() }) {
  const e = normEmail(email);
  if (!okEmail(e)) throw new Error('That does not look like an email.');
  if (!ROLES.includes(role)) throw new Error(`A role is one of: ${ROLES.join(', ')}.`);
  const brand = one('SELECT id FROM brands WHERE id = ? AND archived_at IS NULL', Number(brandId));
  if (!brand) throw new Error('No such brand.');
  const token = crypto.randomBytes(32).toString('base64url');
  const id = tx(() => {
    run(`UPDATE invitations SET revoked_at = ? WHERE email = ? COLLATE NOCASE AND IFNULL(brand_id, 0) = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
      iso(now), e, brand.id);
    return run(`INSERT INTO invitations (email, brand_id, role, token_hash, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      e, brand.id, role, sha(token), invitedBy, iso(now), iso(now + INVITE_DAYS * 24 * 3600 * 1000)).lastInsertRowid;
  });
  return { id: Number(id), token };
}

// The open invitation behind a link, with its brand and who sent it, or null: unknown, used, ended, out of date, or for a
// brand that is archived. The page says the same thing for all of them.
export function openInvitation(token, { now = Date.now() } = {}) {
  if (!token || String(token).length > 200) return null;
  return one(`SELECT i.id, i.email, i.role, i.brand_id, b.name AS brand_name, b.slug AS brand_slug, u.name AS invited_by_name
    FROM invitations i JOIN brands b ON b.id = i.brand_id LEFT JOIN users u ON u.id = i.invited_by
    WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ? AND b.archived_at IS NULL`,
  sha(token), iso(now)) || null;
}

export const invitationById = (id, { now = Date.now() } = {}) => one(`SELECT i.*, b.slug AS brand_slug FROM invitations i JOIN brands b ON b.id = i.brand_id
  WHERE i.id = ? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ? AND b.archived_at IS NULL`, Number(id), iso(now)) || null;

export const NAME_MAX = 60;
export function nameProblem(name) {
  const n = String(name ?? '').trim();
  if (!n) return 'Type your name: it is how your team sees you in Vetto.';
  if (n.length > NAME_MAX) return `A name can have at most ${NAME_MAX} characters.`;
  return null;
}

// After the right join code: the person (made now, or the email's own account), their place in the brand, the
// invitation used. Returns { user, brandSlug }, or null when the invitation ended in the meantime.
export function acceptInvitation(invitationId, { name = '', now = Date.now() } = {}) {
  return tx(() => {
    const inv = invitationById(invitationId, { now });
    if (!inv) return null;
    let user = liveUserByEmail(inv.email);
    if (!user) {
      if (one('SELECT id FROM users WHERE email = ? COLLATE NOCASE', inv.email)) return null;   // a disabled account
      const id = run(`INSERT INTO users (name, role, api_token, email, email_verified_at, created_at) VALUES (?, 'member', ?, ?, ?, ?)`,
        String(name).trim().slice(0, NAME_MAX), crypto.randomBytes(24).toString('base64url'), inv.email, iso(now), iso(now)).lastInsertRowid;
      user = one('SELECT * FROM users WHERE id = ?', id);
    } else {
      run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?', iso(now), user.id);
    }
    const m = one('SELECT id, removed_at FROM memberships WHERE user_id = ? AND brand_id = ?', user.id, inv.brand_id);
    if (!m) run('INSERT INTO memberships (user_id, brand_id, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?)', user.id, inv.brand_id, inv.role, inv.invited_by, iso(now));
    else if (m.removed_at) run('UPDATE memberships SET role = ?, removed_at = NULL, invited_by = ? WHERE id = ?', inv.role, inv.invited_by, m.id);
    run('UPDATE invitations SET accepted_at = ?, accepted_by = ? WHERE id = ?', iso(now), user.id, inv.id);
    record({ brandId: inv.brand_id, userId: user.id, action: 'joined', target: `invitation:${inv.id}`, detail: `as ${inv.role}`, now });
    return { user, brandSlug: inv.brand_slug };
  });
}
