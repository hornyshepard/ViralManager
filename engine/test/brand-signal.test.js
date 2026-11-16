// Signal and Stage per brand (multi-brand plan, PR1e): TikTok logins, accounts, tracked links and their taps, sprints,
// drops and the rest belong to one brand. A second brand never lists FeedMe's, connecting its own TikTok leaves FeedMe's
// login alone, and a public link counts its taps for the brand it belongs to.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-signal-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID: F } = await import('../lib/brand.js');
const tiktok = await import('../lib/tiktok.js');

let server, base, T, cookie;
const fm = {};

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('testbrand', 'Test Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ola', 'admin', 'tok-ola', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-ola')`, uid, T);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
  fm.link = Number(run(`INSERT INTO tracked_links (brand_id, code, label, kind, target) VALUES (?, 'fmonly', 'FeedMe only link', 'other', 'https://example.com/feedme')`, F).lastInsertRowid);
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (?, 'FeedMe Only Account', 'tiktok', 'feedmeonly')`, F);
  run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (?, 1, 'FeedMe only sprint')`, F);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = p => fetch(`${base}/b/testbrand${p}`, { redirect: 'manual', headers: { cookie } });

test("another brand lists none of FeedMe's links, accounts or sprints", async () => {
  assert.doesNotMatch(await (await get('/links')).text(), /fmonly/);
  assert.doesNotMatch(await (await get('/sprints')).text(), /FeedMe only sprint/);
  assert.doesNotMatch(await (await get('/connect')).text(), /FeedMe Only Account/);
});

test("a public tracked link counts its tap for its own brand", async () => {
  const r = await fetch(`${base}/go/fmonly`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://example.com/feedme');
  assert.equal(one('SELECT brand_id FROM link_clicks WHERE link_id = ? ORDER BY id DESC LIMIT 1', fm.link).brand_id, F);
});

test("connecting another brand's TikTok leaves FeedMe's login as it was", () => {
  withBrand(F, () => tiktok.connectDemo());
  const mine = withBrand(F, () => tiktok.account());
  assert.ok(mine, "FeedMe's demo login");
  withBrand(T, () => tiktok.connectDemo());
  assert.equal(withBrand(F, () => tiktok.account())?.id, mine.id, "FeedMe's login is still there");
  assert.notEqual(withBrand(T, () => tiktok.account())?.id, mine.id, 'the test brand has its own');
});
