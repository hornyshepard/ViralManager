// Seeds brand 2, the AI-news dev brand (scripts/dev-brand2-kit.js), so a dev database has a second brand to work in.
// FOR DEV ONLY. Never run it on production: it refuses when R2_BUCKET is vetto-production, before it opens anything.
//
// Run from the engine folder:
//   node scripts/dev-seed-brand2.js --db <dir>/engine.db (--owner-email <e> | --owner-user <id>) [--dry-run]
//
// It makes the brand (lib/brand-create.js) when it is not there, then adds what is missing: the kit (insert-missing:
// a kit group already there is never changed), the Voice rule, the $50 monthly cap, learning mode on, its own
// characters folder, and onboarded_at once the required minimum is in, so the owner skips the onboarding. Run twice, it
// says "already seeded" and changes nothing. A brand of another name on the same address stops it, with no change.
// An owner email gets an owner invitation, by email where email is set up; otherwise its link is printed here once.
// Undo: node scripts/brand-create.js --db <file> --archive ai-news. Nothing is ever deleted.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openAppDb } from './brand-create.js';
import { BRAND2, BRAND2_KIT, BRAND2_VOICE } from './dev-brand2-kit.js';

const PRODUCTION_BUCKET = 'vetto-production';

function args(argv) {
  const out = { dryRun: false };
  const VALUE = { '--db': 'db', '--owner-user': 'ownerUser', '--owner-email': 'ownerEmail' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (VALUE[a]) { const v = argv[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value.`); out[VALUE[a]] = v; }
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.db) throw new Error('Say which database with --db <dir>/engine.db.');
  return out;
}

// The exit code: 0 done (or already seeded), 1 refused (the reason is in `out`).
export async function main(argv, { out = console.log } = {}) {
  if (process.env.R2_BUCKET === PRODUCTION_BUCKET) { out(`R2_BUCKET is ${PRODUCTION_BUCKET}: this seed is for dev only. Nothing opened.`); return 1; }
  let o, dbm;
  try {
    o = args(argv);
    dbm = await openAppDb(o.db);
  } catch (e) { out(e.message); return 1; }
  const { db, one, run } = dbm;
  const bc = await import('../lib/brand-create.js');
  const { importKit, getBrandContext } = await import('../lib/brand-kit-store.js');
  const { requiredMissing } = await import('../lib/brand-kit.js');
  const spend = await import('../lib/spend.js');
  const { withBrand } = await import('../lib/brand-context.js');
  const { setLearning, learningOn } = await import('../lib/learning/store.js');
  const { BRANDS_DIR, brandDir } = await import('../lib/brand-files.js');

  const held = one('SELECT id, name FROM brands WHERE slug = ?', BRAND2.slug);
  if (held && held.name !== BRAND2.name) { out(`The address ${BRAND2.slug} belongs to "${held.name}" (id ${held.id}). Nothing changed.`); return 1; }
  const say = o.dryRun ? s => out(`Would: ${s}`) : out;
  let changed = 0;
  const did = s => { changed++; say(s); };

  let id = held?.id ?? null;
  if (!id) {
    if (o.dryRun) {
      did(`make ${BRAND2.name} (${BRAND2.slug}), time zone ${BRAND2.timezone}, with its kit, the Voice rule, a $${BRAND2.capUsd} cap, learning on, its characters folder, onboarded.`);
      out('Nothing written.');
      return 0;
    }
    let r;
    try {
      r = bc.createBrand({ slug: BRAND2.slug, name: BRAND2.name, timezone: BRAND2.timezone, capUsd: BRAND2.capUsd,
        ownerUserId: o.ownerUser ?? null, ownerEmail: o.ownerEmail ?? null });
    } catch (e) { if (e instanceof bc.BrandCreateError) { out(e.message); return 1; } throw e; }
    id = r.id;
    did(`Made ${BRAND2.name} (${BRAND2.slug}), id ${id}.`);
    if (r.invitation) {
      const s = await bc.sendOwnerInvitation({ brandId: id, email: o.ownerEmail, token: r.invitation.token });
      out(s.link ? `Email is not set up here. Send the owner this link yourself (shown once):\n${s.link}`
        : s.sent ? 'The owner invitation was emailed.' : 'The owner invitation email did not go out. Make a new one on Settings → Members.');
    }
  }

  const kit = importKit(db, id, BRAND2_KIT, { mode: 'missing', dryRun: o.dryRun });
  if (kit.written.length) did(`kit groups ${kit.written.join(', ')}.`);
  if (!one(`SELECT 1 AS x FROM brand_rules WHERE brand_id = ? AND section = 'Voice'`, id)) {
    if (!o.dryRun) run(`INSERT INTO brand_rules (brand_id, position, section, rule) VALUES (?, 0, 'Voice', ?)`, id, BRAND2_VOICE);
    did('the Voice rule.');
  }
  if (one('SELECT monthly_cap_usd AS c FROM brands WHERE id = ?', id).c !== BRAND2.capUsd) {
    if (!o.dryRun) spend.setLimits(id, { cap: BRAND2.capUsd });
    did(`a $${BRAND2.capUsd} monthly cap.`);
  }
  withBrand({ id, slug: BRAND2.slug, name: BRAND2.name }, () => {
    if (learningOn()) return;
    if (!o.dryRun) setLearning(true);
    did('learning mode on.');
  });
  if (!fs.existsSync(path.join(BRANDS_DIR, String(id), 'characters'))) {
    if (!o.dryRun) brandDir('characters', id);
    did('its own characters folder.');
  }
  if (!one('SELECT onboarded_at FROM brands WHERE id = ?', id).onboarded_at) {
    const missing = o.dryRun ? [] : requiredMissing(getBrandContext(id));
    if (missing.length) out(`Still missing for onboarding: ${missing.join(', ')}. Left not onboarded.`);
    else {
      if (!o.dryRun) run('UPDATE brands SET onboarded_at = CURRENT_TIMESTAMP WHERE id = ? AND onboarded_at IS NULL', id);
      did('onboarded.');
    }
  }
  if (!changed) out(`${BRAND2.name} (${BRAND2.slug}, id ${id}) is already seeded.`);
  else if (o.dryRun) out('Nothing written.');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
