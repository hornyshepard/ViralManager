// scripts/dev-seed-brand2.js: the AI-news dev brand, seeded once with its kit, three daily options, hard rules, a $50
// cap, learning on and its own characters folder; a second run changes nothing; another brand on its address, or the
// production bucket, stops it. main() runs in-process on the test's own database; nothing is spawned.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-dev-seed-brand2-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
delete process.env.EMAIL_API_KEY;
delete process.env.R2_BUCKET;

const { db, one, all, run } = await import('../lib/db.js');
const { main } = await import('../scripts/dev-seed-brand2.js');
const { BRAND2, BRAND2_KIT, BRAND2_VOICE } = await import('../scripts/dev-brand2-kit.js');
await import('../lib/brand-create.js');   // its modules make the users columns the test person needs
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const { requiredMissing } = await import('../lib/brand-kit.js');
const spend = await import('../lib/spend.js');
const { withBrand } = await import('../lib/brand-context.js');
const { learningOn } = await import('../lib/learning/store.js');
const { BRANDS_DIR } = await import('../lib/brand-files.js');
const { findForbidden } = await import('./brand1-words.js');
const DB = path.join(dir, 'engine.db');

let u;
const go = async argv => { const lines = []; const code = await main(argv, { out: l => lines.push(l) }); return { code, text: lines.join('\n') }; };
const dump = () => JSON.stringify(['brands', 'brand_settings', 'memberships', 'brand_rules', 'invitations'].map(t => all(`SELECT * FROM ${t} ORDER BY rowid`)));
const kit1 = () => all(`SELECT key, value FROM brand_settings WHERE brand_id = 1 ORDER BY key`);
const settings = () => JSON.stringify(all('SELECT * FROM brand_settings ORDER BY rowid'));
before(() => {
  u = Number(run(`INSERT INTO users (name, role, api_token, email, created_at) VALUES ('Owner', 'member', 'tok-seed2-owner', 'owner-seed2@example.com', CURRENT_TIMESTAMP)`).lastInsertRowid);
});
after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the kit file holds no brand 1 words', () => {
  assert.deepEqual(findForbidden(JSON.stringify({ BRAND2, BRAND2_KIT, BRAND2_VOICE })), []);
  assert.equal(BRAND2.slug, 'ai-news');
  assert.equal(BRAND2.capUsd, 50);
});

test('refuses on the production bucket before opening the database', async () => {
  const keep = process.env.R2_BUCKET;
  const before = dump();
  try {
    process.env.R2_BUCKET = 'vetto-production';
    const r = await go(['--db', DB, '--owner-user', String(u)]);
    assert.equal(r.code, 1);
    assert.match(r.text, /dev only/);
  } finally { if (keep === undefined) delete process.env.R2_BUCKET; else process.env.R2_BUCKET = keep; }
  assert.equal(dump(), before);
});

test('dry-run writes nothing', async () => {
  const before = dump();
  const r = await go(['--db', DB, '--owner-user', String(u), '--dry-run']);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /Would: make AI News \(ai-news\)[\s\S]*Nothing written/);
  assert.equal(dump(), before);
  assert.equal(db.isTransaction, false);
});

test('stops when the slug belongs to another brand', async () => {
  const id = Number(run(`INSERT INTO brands (slug, name) VALUES ('ai-news', 'Other')`).lastInsertRowid);
  try {
    const before = settings();
    const r = await go(['--db', DB, '--owner-user', String(u)]);
    assert.equal(r.code, 1);
    assert.match(r.text, /belongs to "Other".*Nothing changed/);
    assert.equal(settings(), before);
  } finally { run('UPDATE brands SET slug = ? WHERE id = ?', `other-${id}`, id); }
});

test('seeds brand 2 with kit, cap, learning and a characters folder', async () => {
  const brand1 = kit1();
  const r = await go(['--db', DB, '--owner-user', String(u)]);
  assert.equal(r.code, 0, r.text);
  const b = one(`SELECT * FROM brands WHERE slug = 'ai-news'`);
  assert.match(r.text, new RegExp(`Made AI News \\(ai-news\\), id ${b.id}\\.`));
  const ctx = getBrandContext(b.id);
  assert.equal(ctx.content.daily_options, 3);
  assert.ok(ctx.content.watch_terms.length >= 5 && ctx.content.watch_terms.length <= 10);
  assert.equal(ctx.hard_rules.ai_people, 'when_asked');
  assert.equal(ctx.files.characters, '');
  assert.equal(ctx.market.timezone, BRAND2.timezone);
  assert.equal(spend.limits(b.id).cap, 50);
  assert.equal(withBrand(b, learningOn), true);
  assert.equal(withBrand({ id: 1 }, learningOn), false, 'brand 1 stays as it was');
  assert.ok(fs.existsSync(path.join(BRANDS_DIR, String(b.id), 'characters')));
  assert.deepEqual(requiredMissing(ctx), []);
  assert.ok(b.onboarded_at);
  assert.equal(one('SELECT role FROM memberships WHERE brand_id = ? AND user_id = ?', b.id, u).role, 'owner');
  assert.deepEqual(kit1(), brand1, "brand 1's kit rows are unchanged");
});

test('the seed is idempotent', async () => {
  const before = dump();
  const r = await go(['--db', DB, '--owner-user', String(u)]);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /already seeded/);
  assert.equal(dump(), before);
});
