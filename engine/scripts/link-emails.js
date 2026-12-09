// Gives each person in `users` their email, so they can sign in with a code (stage S2, PLAN-CONTURI-BRANDURI.md 6 and 7.10).
// The emails are typed once by the platform owner (the same as the Access policy vetto-team); this script never makes one up.
// Run from the engine folder, on the machine (or container) whose database it should change, with the platform owner's yes:
//   node scripts/link-emails.js --dry-run emails.json     shows what it would do; writes nothing
//   node scripts/link-emails.js --apply emails.json       makes a backup of the database, then writes the emails
// The file: JSON { "Ana": "name@company.com", … } or [{ "name": "…", "email": "…", "platform_admin": true }, …],
// or CSV with a header line: name,email[,platform_admin]. Names match the users' names, ignoring case.
// A name that is not a user, an email that is not an email, or an email another person already has, stops --apply.
// Nobody is created or removed; a person not in the file keeps what they had. Free: no network.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const dry = args.includes('--dry-run');
const file = args.find(a => !a.startsWith('--'));
if (apply === dry || !file) {
  console.error('Usage: node scripts/link-emails.js --dry-run|--apply <emails.json|emails.csv>');
  process.exit(1);
}

// JSON (an object or a list) or CSV with a header line.
function parseRows(text, name = '') {
  const t = String(text).trim();
  if (name.endsWith('.json') || t.startsWith('{') || t.startsWith('[')) {
    const j = JSON.parse(t);
    return Array.isArray(j) ? j.map(r => ({ name: r.name, email: r.email, platform_admin: r.platform_admin }))
      : Object.entries(j).map(([n, e]) => ({ name: n, email: e }));
  }
  const lines = t.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const head = lines.shift()?.toLowerCase().split(',').map(s => s.trim()) || [];
  const at = k => head.indexOf(k);
  if (at('name') < 0 || at('email') < 0) throw new Error('The CSV needs a header line: name,email[,platform_admin]');
  return lines.map(l => { const c = l.split(',').map(s => s.trim()); return { name: c[at('name')], email: c[at('email')], platform_admin: at('platform_admin') >= 0 ? c[at('platform_admin')] : undefined }; });
}

const truthy = v => v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? ''));

const { db, one, all } = await import('../lib/db.js');
const { DATA_DIR } = await import('../lib/config.js');
const { normEmail, okEmail } = await import('../lib/auth.js');

const rows = parseRows(fs.readFileSync(file, 'utf8'), file);
const problems = [];
const plan = [];
const seen = new Map();
for (const r of rows) {
  const user = one('SELECT id, name, email, platform_admin FROM users WHERE name = ? COLLATE NOCASE', String(r.name || '').trim());
  const email = normEmail(r.email);
  if (!user) { problems.push(`"${r.name}" is not a user here.`); continue; }
  if (!okEmail(email)) { problems.push(`${user.name}: "${r.email}" is not an email.`); continue; }
  if (seen.has(email)) { problems.push(`${email} is in the file twice (${seen.get(email)} and ${user.name}).`); continue; }
  seen.set(email, user.name);
  const other = one('SELECT name FROM users WHERE email = ? COLLATE NOCASE AND id != ?', email, user.id);
  if (other && !rows.some(x => String(x.name).trim().toLowerCase() === other.name.toLowerCase())) { problems.push(`${email} already belongs to ${other.name}.`); continue; }
  const admin = r.platform_admin === undefined || r.platform_admin === '' ? user.platform_admin : (truthy(r.platform_admin) ? 1 : 0);
  plan.push({ user, email, admin, same: normEmail(user.email) === email && Number(user.platform_admin) === admin });
}

console.log(`${plan.length} ${plan.length === 1 ? 'person' : 'people'} in the file, ${all('SELECT id FROM users').length} in this database.`);
for (const p of plan) console.log(`  ${p.user.name.padEnd(16)} ${p.user.email ? `${p.user.email} → ` : ''}${p.email}${p.admin ? '  (platform admin)' : ''}${p.same ? '  unchanged' : ''}`);
const missing = all('SELECT name FROM users WHERE email IS NULL ORDER BY id').map(u => u.name).filter(n => !plan.some(p => p.user.name === n));
if (missing.length) console.log(`Still without an email after this: ${missing.join(', ')}.`);
if (problems.length) { console.error(`\nNot applied, fix the file first:\n  ${problems.join('\n  ')}`); process.exit(2); }
if (!apply) { console.log('\nDry run: nothing written. Run again with --apply.'); process.exit(0); }

const dir = path.join(DATA_DIR, 'backups');
fs.mkdirSync(dir, { recursive: true });
const backup = path.join(dir, `engine-before-link-emails-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`);
db.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
console.log(`\nBackup: ${backup}`);
db.exec('BEGIN');
try {
  // Clear first, so two people can swap emails in one file without the unique index stopping it.
  for (const p of plan) db.prepare('UPDATE users SET email = NULL WHERE id = ?').run(p.user.id);
  for (const p of plan) db.prepare('UPDATE users SET email = ?, platform_admin = ? WHERE id = ?').run(p.email, p.admin, p.user.id);
  db.exec('COMMIT');
} catch (e) { db.exec('ROLLBACK'); console.error(`Nothing written: ${e.message}`); process.exit(3); }
console.log(`Done: ${plan.filter(p => !p.same).length} changed, ${plan.filter(p => p.same).length} unchanged.`);
