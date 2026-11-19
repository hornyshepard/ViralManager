// Makes an invitation from this machine's terminal and prints its link, until the Members page (stage S6) does it in
// the app. The link is shown once: only its SHA-256 is kept.
//   npm run invite -- alina@example.com --brand <slug> --role editor --by <name>
// --brand names the brand by its slug. Required. Roles: owner, editor, viewer. --by is the name shown as the one who invited (optional).
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const email = args.find(a => a.includes('@'));
const slug = flag('brand');
const role = flag('role') || 'viewer';
const by = flag('by');

const { one } = await import('../lib/db.js');
const { config } = await import('../lib/config.js');
const { createInvitation, INVITE_DAYS } = await import('../lib/invitations.js');

const brand = slug && one('SELECT id, name FROM brands WHERE slug = ? AND archived_at IS NULL', slug);
const inviter = by ? one('SELECT id, name FROM users WHERE name = ? COLLATE NOCASE', by) : null;
if (!email || !brand || (by && !inviter)) {
  console.log('Usage: npm run invite -- <email> --brand <slug> --role owner|editor|viewer [--by <name>]');
  if (slug && !brand) console.log(`No live brand "${slug}".`);
  if (by && !inviter) console.log(`Nobody called "${by}".`);
  process.exit(1);
}
try {
  const { token } = createInvitation({ email, brandId: brand.id, role, invitedBy: inviter?.id ?? null });
  console.log(`Invitation for ${email} to ${brand.name} as ${role}, for ${INVITE_DAYS} days:\n${config.baseUrl}/join/${token}`);
} catch (e) {
  console.log(e.message);
  process.exit(1);
}
