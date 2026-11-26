// Invitations (stage S6, .claude/board/PLAN-CONTURI-BRANDURI.md 1.1 and 2): sign-up is by invitation only. An invitation
// names one email and either one brand and a role there, or no brand: the newcomer makes their own (24 Nov 2026: the
// admin picks one or the other for each invitation). Its link (/join/<token>) is the only place the token lives: the table keeps its
// SHA-256. It works 7 days and once. A new invitation for the same email and brand (or the same email, brand-less) ends
// the open one.
// Joining: the page asks the invited person's name (when the email has no account yet) and emails a code with the
// purpose 'join:<id>' (lib/auth.js), or, behind Cloudflare Access, takes Access's word for the email. The right code
// makes the account, or uses the one the email already has, adds the brand membership (for a brand-less invitation: a
// new brand, the person its owner, named in the brand onboarding), marks the invitation used and signs the person in.
// One transaction: all of it or none.
import crypto from 'node:crypto';
import { one, all, run, tx } from './db.js';
import { normEmail, okEmail, liveUserByEmail } from './auth.js';
import { ROLES } from './brand.js';

export const INVITE_DAYS = 7;
const sha = token => crypto.createHash('sha256').update(String(token)).digest('hex');
const iso = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);   // the same shape as CURRENT_TIMESTAMP

// A brand made by a brand-less invitation has this slug prefix until its owner names it (lib/onboarding.js saveBrand).
export const NEW_BRAND_PREFIX = 'new-';
export const unnamedBrand = slug => String(slug || '').startsWith(NEW_BRAND_PREFIX);

// Makes an invitation and returns { id, token }. The token goes in the link and nowhere else. brandId null: an
// invitation to Vetto itself, the person makes their own brand (role must be null then).
export function createInvitation({ email, brandId = null, role = null, invitedBy = null, now = Date.now() }) {
  const e = normEmail(email);
  if (!okEmail(e)) throw new Error('That does not look like an email.');
  let brand = null;
  if (brandId != null) {
    if (!ROLES.includes(role)) throw new Error(`A role is one of: ${ROLES.join(', ')}.`);
    brand = one('SELECT id FROM brands WHERE id = ? AND archived_at IS NULL', Number(brandId));
    if (!brand) throw new Error('No such brand.');
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const id = tx(() => {
    run(`UPDATE invitations SET revoked_at = ? WHERE email = ? COLLATE NOCASE AND IFNULL(brand_id, 0) = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
      iso(now), e, brand ? brand.id : 0);
    return run(`INSERT INTO invitations (email, brand_id, role, token_hash, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      e, brand ? brand.id : null, brand ? role : null, sha(token), invitedBy, iso(now), iso(now + INVITE_DAYS * 24 * 3600 * 1000)).lastInsertRowid;
  });
  return { id: Number(id), token };
}

const OPEN = `i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ? AND (i.brand_id IS NULL OR b.archived_at IS NULL)`;

// The open invitation behind a link, with its brand (null for a brand-less one) and who sent it, or null: unknown,
// used, ended, out of date, or for a brand that is archived. The page says the same thing for all of them.
export function openInvitation(token, { now = Date.now() } = {}) {
  if (!token || String(token).length > 200) return null;
  return one(`SELECT i.id, i.email, i.role, i.brand_id, b.name AS brand_name, b.slug AS brand_slug, u.name AS invited_by_name
    FROM invitations i LEFT JOIN brands b ON b.id = i.brand_id LEFT JOIN users u ON u.id = i.invited_by
    WHERE i.token_hash = ? AND ${OPEN}`, sha(token), iso(now)) || null;
}

export const invitationById = (id, { now = Date.now() } = {}) => one(`SELECT i.*, b.slug AS brand_slug FROM invitations i LEFT JOIN brands b ON b.id = i.brand_id
  WHERE i.id = ? AND ${OPEN}`, Number(id), iso(now)) || null;

export const NAME_MAX = 60;
export function nameProblem(name) {
  const n = String(name ?? '').trim();
  if (!n) return 'Type your name: it is how your team sees you in Vetto.';
  if (n.length > NAME_MAX) return `A name can have at most ${NAME_MAX} characters.`;
  return null;
}

// A brand for a brand-less invitation: a slug nobody has, a working name the brand onboarding replaces.
function newBrand(user, now, named = null) {
  let slug = named?.slug;
  if (!slug) do slug = `${NEW_BRAND_PREFIX}${crypto.randomBytes(4).toString('hex')}`; while (one('SELECT id FROM brands WHERE slug = ?', slug));
  const name = named?.name || `${String(user.name || '').trim() || 'New'}'s brand`.slice(0, 60);
  const id = run('INSERT INTO brands (slug, name, created_by, created_at) VALUES (?, ?, ?, ?)', slug, name, user.id, iso(now)).lastInsertRowid;
  return { id: Number(id), slug, name };
}

// A brand of their own for a person already in Vetto (25 Nov 2026: each test is its own brand): they own it and set it
// up through the whole brand onboarding (name, logo, the ten questions, what we understood, what Vetto starts with).
// named { name, slug }: made from the card's first step, with the name given (routes/onboarding.js); without it, a
// working name. open: it becomes the brand they last used (the page's own onboarding); the card opens it only at the end.
// Returns { id, slug, name }.
export function addOwnBrand(user, { now = Date.now(), named = null, open = true } = {}) {
  return tx(() => {
    const b = newBrand(user, now, named);
    run('INSERT INTO memberships (user_id, brand_id, role, created_at) VALUES (?, ?, ?, ?)', user.id, b.id, 'owner', iso(now));
    if (open) run('UPDATE users SET last_brand_id = ? WHERE id = ?', b.id, user.id);
    return b;
  });
}

// After the right join code: the person (made now, or the email's own account), their place in the brand (or their
// new brand), the invitation used. Returns { user, brandSlug }, or null when the invitation ended in the meantime.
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
    let brandId = inv.brand_id, role = inv.role, brandSlug = inv.brand_slug;
    if (brandId == null) { const b = newBrand(user, now); brandId = b.id; brandSlug = b.slug; role = 'owner'; }
    const m = one('SELECT id, removed_at FROM memberships WHERE user_id = ? AND brand_id = ?', user.id, brandId);
    if (!m) run('INSERT INTO memberships (user_id, brand_id, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?)', user.id, brandId, role, inv.invited_by, iso(now));
    else if (m.removed_at) run('UPDATE memberships SET role = ?, removed_at = NULL, invited_by = ? WHERE id = ?', role, inv.invited_by, m.id);
    run('UPDATE invitations SET accepted_at = ?, accepted_by = ? WHERE id = ?', iso(now), user.id, inv.id);
    run('UPDATE users SET last_brand_id = ? WHERE id = ?', brandId, user.id);
    return { user, brandSlug };
  });
}

// ---------------------------------------------------------------- for the People page
// Invitations still open (newest first), with where they lead and who sent them.
export const openInvitations = ({ now = Date.now() } = {}) => all(`SELECT i.id, i.email, i.role, i.brand_id, b.name AS brand_name, i.created_at, i.expires_at,
  u.name AS invited_by_name FROM invitations i LEFT JOIN brands b ON b.id = i.brand_id LEFT JOIN users u ON u.id = i.invited_by
  WHERE ${OPEN} ORDER BY i.id DESC`, iso(now));

export const revokeInvitation = (id, { now = Date.now() } = {}) =>
  run('UPDATE invitations SET revoked_at = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL', iso(now), Number(id)).changes;
