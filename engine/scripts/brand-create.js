// Makes a brand from the terminal, as staff do on the Brands page (lib/brand-create.js): the brand with a bare kit, and
// its owner, a person who has an account (a membership) or an email (an owner invitation). Also archives and restores.
//
// Run from the engine folder:
//   node scripts/brand-create.js --db <dir>/engine.db --slug <s> --name <n> [--timezone <tz>] [--cap <usd>]
//        (--owner-user <id> | --owner-email <e>) [--dry-run]
//   node scripts/brand-create.js --db <dir>/engine.db --archive <slug>
//   node scripts/brand-create.js --db <dir>/engine.db --restore <slug>
//
// --db        the app's database file. Required, so no database is changed by accident. It must be named engine.db:
//             the app's code opens <its folder>/engine.db (ENGINE_DATA_DIR), and the brand's files go under that folder.
// --dry-run   makes the brand inside a transaction that it rolls back, and says what it would make.
// --cap       USD a month; the default is lib/spend.js DEFAULT_CAP.
// An owner invitation goes out by email where email is set up; otherwise its link (/join/<token>) is printed here once.
// Undo: --archive <slug>. Nothing is ever deleted.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// The app's own database, opened by its own code (lib/db.js) for the file named by --db. Returns lib/db.js, or throws
// with the reason. Shared with scripts/dev-seed-brand2.js.
export async function openAppDb(dbArg) {
  if (!dbArg) throw new Error('Say which database with --db <dir>/engine.db.');
  const file = path.resolve(dbArg);
  if (!fs.existsSync(file)) throw new Error(`No database at ${file}.`);
  if (path.basename(file) !== 'engine.db') throw new Error('--db must be the app\'s engine.db: the app opens <its folder>/engine.db.');
  process.env.ENGINE_DATA_DIR ??= path.dirname(file);
  const dbm = await import('../lib/db.js');
  const { DATA_DIR } = await import('../lib/config.js');
  const opened = fs.realpathSync(path.join(DATA_DIR, 'engine.db'));
  if (opened !== fs.realpathSync(file)) throw new Error(`--db is ${file}, but ENGINE_DATA_DIR opens ${opened}. Unset ENGINE_DATA_DIR or make them agree.`);
  return dbm;
}

function args(argv) {
  const out = { dryRun: false };
  const VALUE = { '--db': 'db', '--slug': 'slug', '--name': 'name', '--timezone': 'timezone', '--cap': 'cap', '--owner-user': 'ownerUser', '--owner-email': 'ownerEmail', '--archive': 'archive', '--restore': 'restore' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (VALUE[a]) { const v = argv[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value.`); out[VALUE[a]] = v; }
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.db) throw new Error('Say which database with --db <dir>/engine.db.');
  if (out.archive && out.restore) throw new Error('Pick one: --archive or --restore.');
  return out;
}

// The exit code: 0 done, 1 refused (the reason is in `out`).
export async function main(argv, { out = console.log } = {}) {
  let o, dbm, bc;
  try {
    o = args(argv);
    dbm = await openAppDb(o.db);
    bc = await import('../lib/brand-create.js');
  } catch (e) { out(e.message); return 1; }
  const { db, one } = dbm;

  if (o.archive || o.restore) {
    const slug = o.archive || o.restore;
    const b = one('SELECT id, name FROM brands WHERE slug = ?', slug);
    if (!b) { out(`No brand "${slug}" in this database.`); return 1; }
    try {
      const changed = o.archive ? bc.archiveBrand(b.id) : bc.restoreBrand(b.id);
      out(changed ? `${o.archive ? 'Archived' : 'Restored'} ${b.name} (${slug}, id ${b.id}).` : `${b.name} (${slug}) was already ${o.archive ? 'archived' : 'live'}.`);
      return 0;
    } catch (e) { if (e instanceof bc.BrandCreateError) { out(e.message); return 1; } throw e; }
  }

  const input = {
    slug: o.slug, name: o.name, timezone: o.timezone ?? 'UTC',
    ...(o.cap !== undefined ? { capUsd: Number(o.cap) } : {}),
    ownerUserId: o.ownerUser ?? null, ownerEmail: o.ownerEmail ?? null,
  };
  try {
    if (o.dryRun) {
      db.exec('BEGIN');
      try {
        const r = bc.createBrand(input);
        const b = one('SELECT slug, name, timezone, monthly_cap_usd AS cap FROM brands WHERE id = ?', r.id);
        out(`Would make ${b.name} (${b.slug}), time zone ${b.timezone}, cap $${b.cap} a month, owner ${r.invitation ? `invited: ${input.ownerEmail}` : `user ${input.ownerUserId}`}. Nothing written.`);
      } finally { db.exec('ROLLBACK'); }
      return 0;
    }
    const r = bc.createBrand(input);
    out(`Made ${input.name.trim()} (${r.slug}), id ${r.id}.`);
    if (r.invitation) {
      const s = await bc.sendOwnerInvitation({ brandId: r.id, email: input.ownerEmail, token: r.invitation.token });
      out(s.link ? `Email is not set up here. Send the owner this link yourself (shown once):\n${s.link}`
        : s.sent ? 'The owner invitation was emailed.' : 'The owner invitation email did not go out. Make a new one on Settings → Members or with npm run invite.');
    }
    return 0;
  } catch (e) {
    if (e instanceof bc.BrandCreateError) { out(e.message); return 1; }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
