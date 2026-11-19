// Makes an invitation from this machine's terminal, as the Members page does (lib/members.js invite): the email goes
// out when email is set up here; otherwise the link is printed here once, for you to send. Only its SHA-256 is kept.
//   npm run invite -- someone@example.com --brand <slug> --role editor --by <name>
// --brand names the brand by its slug. Required. Roles: owner, editor, viewer. --by is the name shown as the one who
// invited (optional). The terminal of the machine counts as a platform admin: any role can be given.
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const email = args.find(a => a.includes('@'));
const slug = flag('brand');
const role = flag('role') || 'viewer';
const by = flag('by');

const { one } = await import('../lib/db.js');
const { INVITE_DAYS } = await import('../lib/invitations.js');
const members = await import('../lib/members.js');

const brand = slug && one('SELECT id, name FROM brands WHERE slug = ? AND archived_at IS NULL', slug);
const inviter = by ? one('SELECT id, name FROM users WHERE name = ? COLLATE NOCASE', by) : null;
if (!email || !brand || (by && !inviter)) {
  console.log('Usage: npm run invite -- <email> --brand <slug> --role owner|editor|viewer [--by <name>]');
  if (slug && !brand) console.log(`No live brand "${slug}".`);
  if (by && !inviter) console.log(`Nobody called "${by}".`);
  process.exit(1);
}
try {
  const r = await members.invite({ brandId: brand.id, email, role, actor: { id: inviter?.id ?? null, role: 'admin' } });
  if (r.link) console.log(`Invitation to ${brand.name} as ${role}, for ${INVITE_DAYS} days. Email is not set up here; send this link yourself:\n${r.link}`);
  else console.log(r.sent ? `Invitation emailed, for ${INVITE_DAYS} days.` : 'The invitation email did not go out. Run this again to send a new link.');
} catch (e) {
  console.log(e.message);
  process.exit(1);
}
