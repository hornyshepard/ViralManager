// scripts/brand-create.js: the terminal way to make, archive and restore a brand (lib/brand-create.js). main() is called
// in-process with the test's own database; nothing is spawned.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-create-script-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
delete process.env.EMAIL_API_KEY;

const { db, one, run } = await import('../lib/db.js');
const { main } = await import('../scripts/brand-create.js');
await import('../lib/brand-create.js');   // its modules make the users columns the test person needs
const DB = path.join(dir, 'engine.db');

let u;
const go = async argv => { const lines = []; const code = await main(argv, { out: l => lines.push(l) }); return { code, text: lines.join('\n') }; };
const brands = () => one('SELECT COUNT(*) AS n FROM brands').n;
before(() => {
  u = Number(run(`INSERT INTO users (name, role, api_token, email, created_at) VALUES ('Owner', 'member', 'tok-bcs-owner', 'owner-bcs@example.com', CURRENT_TIMESTAMP)`).lastInsertRowid);
});
after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('--dry-run prints the brand and writes nothing', async () => {
  const n = brands();
  const r = await go(['--db', DB, '--slug', 'dryco', '--name', 'Dry Co', '--owner-user', String(u), '--dry-run']);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /Would make Dry Co \(dryco\), time zone UTC, cap \$200 a month.*Nothing written/);
  assert.equal(brands(), n);
  assert.equal(db.isTransaction, false);
});

test('creates a brand and prints its id', async () => {
  const r = await go(['--db', DB, '--slug', 'wetco', '--name', 'Wet Co', '--timezone', 'America/New_York', '--cap', '75', '--owner-user', String(u)]);
  assert.equal(r.code, 0, r.text);
  const b = one(`SELECT * FROM brands WHERE slug = 'wetco'`);
  assert.match(r.text, new RegExp(`Made Wet Co \\(wetco\\), id ${b.id}\\.`));
  assert.equal(b.monthly_cap_usd, 75);
  assert.equal(b.timezone, 'America/New_York');
  assert.equal(one('SELECT role FROM memberships WHERE brand_id = ? AND user_id = ?', b.id, u).role, 'owner');
});

test('an owner email prints the link once when email is not set up', async () => {
  const r = await go(['--db', DB, '--slug', 'mailco', '--name', 'Mail Co', '--owner-email', 'boss@example.com']);
  assert.equal(r.code, 0, r.text);
  assert.equal((r.text.match(/\/join\/[\w-]{20,}/g) || []).length, 1);
});

test('--archive then --restore by slug', async () => {
  const id = one(`SELECT id FROM brands WHERE slug = 'wetco'`).id;
  assert.equal((await go(['--db', DB, '--archive', 'wetco'])).code, 0);
  assert.ok(one('SELECT archived_at FROM brands WHERE id = ?', id).archived_at);
  assert.match((await go(['--db', DB, '--archive', 'wetco'])).text, /already archived/);
  assert.equal((await go(['--db', DB, '--restore', 'wetco'])).code, 0);
  assert.equal(one('SELECT archived_at FROM brands WHERE id = ?', id).archived_at, null);
  assert.equal((await go(['--db', DB, '--archive', 'feedme'])).code, 1, 'brand 1 is never archived from here');
  assert.equal((await go(['--db', DB, '--archive', 'nobody'])).code, 1);
});

test('refuses without --db', async () => {
  const n = brands();
  const r = await go(['--slug', 'nodb', '--name', 'No Db', '--owner-user', String(u)]);
  assert.equal(r.code, 1);
  assert.match(r.text, /--db/);
  assert.equal(brands(), n);
  assert.equal((await go(['--db', path.join(dir, 'other.db'), '--slug', 'nodb', '--name', 'No Db', '--owner-user', String(u)])).code, 1, 'a file that is not there');
});

test('exits 1 with the slug message on a reserved slug', async () => {
  const n = brands();
  const r = await go(['--db', DB, '--slug', 'login', '--name', 'Login Co', '--owner-user', String(u)]);
  assert.equal(r.code, 1);
  assert.equal(r.text, 'That address is taken.');
  assert.equal(brands(), n);
});
