// Making a brand (lib/brand-create.js, D15, D17): one transaction makes the brand with a bare kit and its owner, a
// membership or an invitation; a reserved address, a taken one or a bad value writes nothing; archive and restore move
// the brand out of and back into the scheduler's list; brand 1 is never archived from here.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-create-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { db, one, all, run } = await import('../lib/db.js');
const bc = await import('../lib/brand-create.js');
const { NOT_BRAND_PATHS, SLUG } = await import('../lib/brand-request.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const { requiredMissing } = await import('../lib/brand-kit.js');
const { DEFAULT_CAP } = await import('../lib/spend.js');

let u;
const brands = () => one('SELECT COUNT(*) AS n FROM brands').n;
before(() => {
  u = Number(run(`INSERT INTO users (name, role, api_token, email, created_at) VALUES ('Owner', 'member', 'tok-bc-owner', 'owner-bc@example.com', CURRENT_TIMESTAMP)`).lastInsertRowid);
});
after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const refuses = (args, field) => assert.throws(() => bc.createBrand(args), e => e instanceof bc.BrandCreateError && e.field === field, JSON.stringify(args));

test('createBrand makes a brand, a bare kit and an owner membership', () => {
  const r = bc.createBrand({ slug: 'kitchenco', name: 'Kitchen Co', timezone: 'Europe/Berlin', ownerUserId: u });
  const b = one('SELECT * FROM brands WHERE id = ?', r.id);
  assert.equal(b.slug, 'kitchenco');
  assert.equal(b.monthly_cap_usd, DEFAULT_CAP);
  assert.equal(DEFAULT_CAP, 200, 'a new brand starts at $200 a month (product ruling)');
  assert.equal(b.onboarded_at, null);
  assert.equal(b.timezone, 'Europe/Berlin');
  assert.equal(one(`SELECT COUNT(*) AS n FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`, r.id).n, 0);
  assert.equal(one('SELECT role FROM memberships WHERE user_id = ? AND brand_id = ?', u, r.id)?.role, 'owner');
  assert.ok(requiredMissing(getBrandContext(r.id)).length > 0, 'the onboarding still has the required minimum to ask');
  assert.equal(r.invitation, null);
});

test('createBrand by email makes an owner invitation', () => {
  const r = bc.createBrand({ slug: 'emailco', name: 'Email Co', ownerEmail: 'New.Owner@Example.com', capUsd: 40 });
  assert.ok(r.invitation?.token);
  const i = one('SELECT * FROM invitations WHERE id = ?', r.invitation.id);
  assert.equal(i.role, 'owner');
  assert.equal(i.brand_id, r.id);
  assert.equal(i.email, 'new.owner@example.com');
  assert.notEqual(i.token_hash, r.invitation.token, 'only the hash is kept');
  assert.equal(one('SELECT monthly_cap_usd AS c FROM brands WHERE id = ?', r.id).c, 40);
  assert.equal(one('SELECT COUNT(*) AS n FROM memberships WHERE brand_id = ?', r.id).n, 0);
});

test('createBrand refuses every reserved first segment', () => {
  const n = brands();
  const reserved = NOT_BRAND_PATHS.filter(p => SLUG.test(p));
  assert.ok(reserved.length >= 10 && reserved.includes('login') && reserved.includes('d') && reserved.includes('static') && reserved.includes('b'));
  for (const p of reserved) {
    assert.throws(() => bc.createBrand({ slug: p, name: 'Taken', ownerUserId: u }),
      e => e instanceof bc.BrandCreateError && e.field === 'slug' && e.message === bc.TAKEN, p);
  }
  assert.equal(brands(), n);
});

test('createBrand refuses a taken slug, a bad slug, an empty name, a bad time zone, a cap of 0 and no owner', () => {
  const n = brands();
  refuses({ slug: 'kitchenco', name: 'Again', ownerUserId: u }, 'slug');
  assert.throws(() => bc.createBrand({ slug: 'Bad Slug', name: 'X', ownerUserId: u }), { message: bc.BAD_SLUG });
  refuses({ slug: 'okslug', name: '   ', ownerUserId: u }, 'name');
  refuses({ slug: 'okslug', name: 'x'.repeat(61), ownerUserId: u }, 'name');
  refuses({ slug: 'okslug', name: 'Ok', timezone: 'Mars/Olympus', ownerUserId: u }, 'timezone');
  refuses({ slug: 'okslug', name: 'Ok', capUsd: 0, ownerUserId: u }, 'cap');
  refuses({ slug: 'okslug', name: 'Ok', capUsd: -1, ownerUserId: u }, 'cap');
  refuses({ slug: 'okslug', name: 'Ok', capUsd: NaN, ownerUserId: u }, 'cap');
  refuses({ slug: 'okslug', name: 'Ok' }, 'owner');
  refuses({ slug: 'okslug', name: 'Ok', ownerUserId: u, ownerEmail: 'a@example.com' }, 'owner');
  refuses({ slug: 'okslug', name: 'Ok', ownerEmail: 'not-an-email' }, 'owner');
  assert.equal(brands(), n);
});

test('createBrand writes nothing when the owner step fails', () => {
  const n = brands();
  const events = one('SELECT COUNT(*) AS n FROM audit_events').n;
  refuses({ slug: 'ghostco', name: 'Ghost Co', ownerUserId: 99999 }, 'owner');
  assert.equal(brands(), n);
  assert.equal(one(`SELECT id FROM brands WHERE slug = 'ghostco'`), undefined);
  assert.equal(one('SELECT COUNT(*) AS n FROM audit_events').n, events);
  assert.equal(db.isTransaction, false);
});

test('archiveBrand hides the brand from the scheduler query and restoreBrand brings it back', () => {
  const live = () => all('SELECT id FROM brands WHERE archived_at IS NULL').map(r => r.id);
  const { id } = bc.createBrand({ slug: 'archco', name: 'Arch Co', ownerUserId: u });
  assert.ok(live().includes(id));
  assert.equal(bc.archiveBrand(id), true);
  assert.ok(!live().includes(id));
  assert.equal(bc.archiveBrand(id), false, 'twice is a no-op');
  assert.equal(bc.restoreBrand(id), true);
  assert.ok(live().includes(id));
  assert.equal(bc.restoreBrand(id), false);
});

test('archiveBrand refuses brand 1', () => {
  assert.throws(() => bc.archiveBrand(1), e => e instanceof bc.BrandCreateError && e.field === 'brand');
  assert.equal(one('SELECT archived_at FROM brands WHERE id = 1').archived_at, null);
});

test('a nested tx rolls back its own part only', async () => {
  const { tx } = await import('../lib/db.js');
  tx(() => {
    run(`INSERT INTO settings (key, value) VALUES ('bc-outer', '1')`);
    assert.throws(() => tx(() => { run(`INSERT INTO settings (key, value) VALUES ('bc-inner', '1')`); throw new Error('inner'); }), /inner/);
  });
  assert.ok(one(`SELECT 1 AS x FROM settings WHERE key = 'bc-outer'`));
  assert.equal(one(`SELECT 1 AS x FROM settings WHERE key = 'bc-inner'`), undefined);
});
