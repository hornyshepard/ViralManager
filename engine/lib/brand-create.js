// Making, archiving and restoring a brand (multi-brand plan: D15 staff create brands, D17 archive is the only end state).
// Staff do it, from the Brands page (routes/staff-brands.js) or from a terminal (scripts/brand-create.js).
//   createBrand  checks the address, the name, the time zone and the cap, then in one transaction makes the brands row
//                and its way in: an owner membership for a person who has an account, or an owner invitation (lib/
//                invitations.js) for an email. The kit is bare: no kit rows at all. The kit store fills every group's
//                defaults, requiredMissing (lib/brand-kit.js, D10) lists what the onboarding asks, and onboarded_at
//                stays empty until the owner finishes it.
//   archiveBrand the brand stops: its pages answer 404, the scheduler skips it, and lib/spend.js guard refuses its paid
//                calls. Nothing is deleted. Brand 1 is the house brand and is never archived from here.
//   restoreBrand brings it back as it was.
import { one, run, tx } from './db.js';
import { config } from './config.js';
import { SLUG, NOT_BRAND_PATHS } from './brand-request.js';
import { FEEDME_BRAND_ID } from './brand.js';
import { normEmail, okEmail } from './auth.js';
import { createInvitation, INVITE_DAYS } from './invitations.js';
import { send, mailConfigured, inviteEmail } from './mail.js';
import { record } from './audit-log.js';
import { DEFAULT_CAP } from './spend.js';

export const NAME_MAX = 60;
export const TAKEN = 'That address is taken.';
export const BAD_SLUG = 'Use lowercase letters, digits and dashes.';

// field: 'slug', 'name', 'timezone', 'cap', 'owner' or 'brand', so a form can show the message next to its field.
export class BrandCreateError extends Error {
  constructor(field, message) { super(message); this.name = 'BrandCreateError'; this.field = field; }
}

const validZone = tz => { try { new Intl.DateTimeFormat(undefined, { timeZone: tz }); return true; } catch { return false; } };

// { id, slug, invitation: { id, token } | null }. Throws BrandCreateError, with nothing written, when a value does not check.
export function createBrand({ slug, name, timezone = 'UTC', capUsd = DEFAULT_CAP, ownerUserId = null, ownerEmail = null, createdBy = null } = {}) {
  const s = String(slug ?? '').trim();
  if (!SLUG.test(s)) throw new BrandCreateError('slug', BAD_SLUG);
  if (NOT_BRAND_PATHS.includes(s)) throw new BrandCreateError('slug', TAKEN);
  const n = String(name ?? '').trim();
  if (!n) throw new BrandCreateError('name', 'The brand needs a name.');
  if (n.length > NAME_MAX) throw new BrandCreateError('name', `A brand name can have at most ${NAME_MAX} characters.`);
  const tz = String(timezone ?? '').trim();
  if (!tz || !validZone(tz)) throw new BrandCreateError('timezone', 'That is not a time zone. Use a name like Europe/Berlin or UTC.');
  const cap = Number(capUsd);
  if (capUsd === null || capUsd === '' || !Number.isFinite(cap) || cap <= 0) throw new BrandCreateError('cap', 'The monthly cap must be above $0.');
  const hasUser = ownerUserId !== null && ownerUserId !== undefined && ownerUserId !== '';
  const hasEmail = Boolean(String(ownerEmail ?? '').trim());
  if (hasUser === hasEmail) throw new BrandCreateError('owner', 'Give the owner: a person who has an account, or an email to invite.');
  const email = hasEmail ? normEmail(ownerEmail) : null;
  if (hasEmail && !okEmail(email)) throw new BrandCreateError('owner', 'That does not look like an email.');

  return tx(() => {
    if (one('SELECT id FROM brands WHERE slug = ?', s)) throw new BrandCreateError('slug', TAKEN);
    const id = Number(run('INSERT INTO brands (slug, name, created_by, timezone, monthly_cap_usd) VALUES (?, ?, ?, ?, ?)',
      s, n, createdBy ?? null, tz, cap).lastInsertRowid);
    let invitation = null;
    if (hasUser) {
      const u = one('SELECT id FROM users WHERE id = ? AND disabled_at IS NULL', Number(ownerUserId));
      if (!u) throw new BrandCreateError('owner', 'No such person, or their account is disabled.');
      run('INSERT INTO memberships (user_id, brand_id, role, invited_by) VALUES (?, ?, ?, ?)', u.id, id, 'owner', createdBy ?? null);
    } else {
      invitation = createInvitation({ email, brandId: id, role: 'owner', invitedBy: createdBy ?? null });
    }
    record({ brandId: id, userId: createdBy, action: 'brand_created', target: `brand:${id}`, detail: hasUser ? `owner user ${Number(ownerUserId)}` : `owner invited: ${email}` });
    return { id, slug: s, invitation };
  });
}

// The owner's invitation of a new brand, out by email when email is set up here. { link, sent }: `link` only when it
// is not, for the page or the terminal to show once to the person who made the brand. Never logged.
export async function sendOwnerInvitation({ brandId, email, token, invitedBy = null }) {
  const link = `${config.baseUrl}/join/${token}`;
  if (!mailConfigured()) return { link, sent: false };
  const brand = one('SELECT name FROM brands WHERE id = ?', Number(brandId));
  const inviter = invitedBy ? one('SELECT name FROM users WHERE id = ?', Number(invitedBy)) : null;
  const r = await send({ to: email, ...inviteEmail({ brandName: brand.name, inviterName: inviter?.name, role: 'owner', link, days: INVITE_DAYS }) });
  return { link: null, sent: r.sent };
}

// true when it archived the brand now; false when it was archived already or does not exist.
export function archiveBrand(id, { by = null } = {}) {
  if (Number(id) === FEEDME_BRAND_ID) throw new BrandCreateError('brand', 'Brand 1 is the house brand: it is not archived from here.');
  const changed = run('UPDATE brands SET archived_at = CURRENT_TIMESTAMP WHERE id = ? AND archived_at IS NULL', Number(id)).changes > 0;
  if (changed) record({ brandId: Number(id), userId: by, action: 'archived', target: `brand:${Number(id)}` });
  return changed;
}

// true when it restored the brand now; false when it was live already or does not exist.
export function restoreBrand(id, { by = null } = {}) {
  const changed = run('UPDATE brands SET archived_at = NULL WHERE id = ? AND archived_at IS NOT NULL', Number(id)).changes > 0;
  if (changed) record({ brandId: Number(id), userId: by, action: 'restored', target: `brand:${Number(id)}` });
  return changed;
}
