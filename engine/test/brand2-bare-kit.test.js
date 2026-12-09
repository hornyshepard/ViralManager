// Brand 2 with only its kit (PR3 Task 16): a second brand that has the required minimum and nothing else (every
// capability off; no ads account, goal, tracked links, store page or files) opens every page of the round 16 nav with
// no brand 1 word, the pages it has no capability for are not there, the ad launch says what the kit lacks, and it has
// no characters.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand2-bare-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { db, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { importKit, getBrandContext } = await import('../lib/brand-kit-store.js');
const { requiredMissing } = await import('../lib/brand-kit.js');
const { SPACE_ORDER, spaceTabs, LEARN_TABS } = await import('../lib/html.js');
const characters = await import('../lib/characters.js');
const adLaunch = await import('../lib/ad-launch.js');
const { findForbidden } = await import('./brand1-words.js');
// "Dumitru" and "Alina" are the team's names in the page copy; they leave with the people work (PR4, PR5, see
// leftover-allow.json and test/brand-side-routes.test.js), so they are the only brand 1 words a page may still hold.
const brandWords = text => findForbidden(text).filter(w => w !== 'Dumitru' && w !== 'Alina');

// The AI-news brand: the required minimum, every capability off, the rest empty.
const AINEWS = { slug: 'ai-news', name: 'AI News', timezone: 'America/New_York' };
const KIT = {
  market: { country: 'US', country_name: 'the United States', currency: 'USD', locale: 'en-US', language: 'en' },   // English
  words: { category: 'AI news' },
  offer: { verified_features: [{ text: 'A five-minute read on the week in AI, every Friday.', checked: '2026-11-19' }] },
  capabilities: { vouchers: false, tracked_links: false, downloads: false, drops: false, app_store: false, analytics: false },
  ads: { advertisers: [], geo_ids: [], identities: [], cap: 50 },
  goal: {}, links: {}, store: {}, files: {},
};

let server, base, cookie, A, unit;
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const get = async u => { const r = await fetch(`${base}/b/${AINEWS.slug}${u}`, { redirect: 'manual', headers: { cookie } }); return { status: r.status, text: await r.text() }; };

before(async () => {
  A = Number(run('INSERT INTO brands (slug, name, timezone, onboarded_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', AINEWS.slug, AINEWS.name, AINEWS.timezone).lastInsertRowid);
  importKit(db, A, KIT, { mode: 'missing' });
  run(`INSERT INTO brand_rules (brand_id, position, section, rule) VALUES (?, 0, 'Voice', ?)`, A, 'Short, plain and exact. Say what changed and why it matters.');
  unit = Number(run(`INSERT INTO radar_items (brand_id, url, platform, author_url, why, signal, status) VALUES (?, 'https://www.tiktok.com/@labnotes/video/1', 'tiktok', 'https://www.tiktok.com/@labnotes', 'on topic', 'save', 'new')`, A).lastInsertRowid);
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Nia', 'member', 'tok-nia', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, A, 'owner', 'm-nia');
  cookie = await login(uid);
});
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the kit is the required minimum, with every capability off', () => {
  const ctx = getBrandContext(A);
  assert.deepEqual(requiredMissing(ctx), []);
  assert.ok(Object.values(ctx.capabilities).every(v => v === false), JSON.stringify(ctx.capabilities));
  assert.equal(ctx.market.currency, 'USD');
  assert.equal(ctx.ads.cap, 50);
});

test('every page of the round 16 nav, and the accounts, paid, units and brand pages: 200, no brand 1 word', async () => {
  const pages = withBrand({ id: A, slug: AINEWS.slug, name: AINEWS.name }, () => SPACE_ORDER.flatMap(s => spaceTabs(s).map(([h]) => h)))
    .map(h => (h === '/' ? '/light' : h));   // / sends to Start (M10)
  // the accounts pages (Atlas has /to-post/accounts), the person's account, the paid page, a unit and its ad plan, the brand
  const extra = ['/account', '/paid', `/units/${unit}`, `/units/${unit}/ad-plan`, '/brand', '/brand/book', ...LEARN_TABS.map(([h]) => h)];
  const seen = new Set();
  for (const u of [...pages, ...extra]) {
    if (seen.has(u)) continue;
    seen.add(u);
    const r = await get(u);
    assert.equal(r.status, 200, u);
    assert.deepEqual(brandWords(r.text), [], u);
  }
  assert.ok(!pages.includes('/links') && !pages.includes('/downloads') && !pages.includes('/stage/store'), 'no tab for a page the brand cannot have');
});

test('the pages of a capability the brand does not have are not there', async () => {
  for (const u of ['/links', '/go/x', '/downloads', '/stage/store']) assert.equal((await get(u)).status, 404, u);
});

test('the FeedMe-only features are not there: Drops, the end clip card, the Vouchers fields', async () => {
  for (const u of ['/drops', '/drops/new?concept=0']) assert.equal((await get(u)).status, 404, u);
  const stage = await get('/stage');
  assert.ok(!/href="\/drops"/.test(stage.text), 'no Drops tab');
  const brand = (await get('/brand')).text;
  assert.ok(!/id="end-clip"/.test(brand) && !/swipes on a dish/.test(brand), 'no end clip card');
  const tonight = (await get('/to-post/tonight')).text;
  assert.ok(!/Vouchers used|Vouchers/.test(tonight), 'no Vouchers field on tonight');
});

test('the ad launch says what the kit lacks', async () => {
  await withBrand({ id: A, slug: AINEWS.slug, name: AINEWS.name }, () =>
    assert.rejects(adLaunch.create({}, {}, {}, 1), /ads\.advertisers/));
});

test('no characters', () => withBrand({ id: A, slug: AINEWS.slug, name: AINEWS.name }, () => assert.deepEqual(characters.list(), [])));
