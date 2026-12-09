// The TikTok dashboard page (routes/tiktok.js, GET /tiktok) and its Hub card (public/r16/spaces/hub.js, block 'tiktok'):
// owners, editors and viewers see the right forms and buttons; no target asks for one; ok and err are escaped; the window
// switch and the "Vetto's pieces only" filter; Display-only and demo data both render; a brand never sees another's posts.
// No network: the data is written straight into the store, and demo mode (no TIKTOK_BIZ_* credentials) makes no call.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tiktok-page-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64') });
delete process.env.TIKTOK_BIZ_APP_ID; delete process.env.TIKTOK_BIZ_APP_SECRET;

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const store = await import('../lib/tiktok-store.js');
const { pullOrganic } = await import('../lib/tiktok-organic.js');
const { hubCard } = await import('../lib/tiktok-dashboard.js');

const H = 3600e3, D = 24 * H;
const NOW = Date.now();
const iso = t => new Date(t).toISOString();
let server, base, brand2, brand3, owner1, editor1, viewer1, owner2, owner3;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const person = (name, brandId, role) => {
  const id = Number(run('INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', name, 'editor', `tok-${name}-${Math.random()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', id, brandId, role);
  return id;
};
const get = async (who, url) => {
  const r = await fetch(`${base}${url}`, { headers: who, redirect: 'manual' });
  return { status: r.status, location: r.headers.get('location'), text: await r.text() };
};
const brand = (slug) => Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES (?, ?, CURRENT_TIMESTAMP)`, slug, slug).lastInsertRowid);
// A Display video with snapshots at the given offsets from its post time: [[ms after post, views]].
const video = (brandId, id, posted, caption, snaps, extra = {}) => {
  store.upsertVideo(brandId, { video_id: id, account_ref: 'acct-a', created_at: iso(posted), caption, share_url: null, format: 'video', ...extra });
  if (extra.production_id) run('UPDATE tiktok_videos SET production_id = ? WHERE brand_id = ? AND video_id = ?', extra.production_id, brandId, id);
  for (const [after, views] of snaps) store.addSnapshot(brandId, id, { source: 'display', taken_at: iso(posted + after), views, likes: Math.round(views / 10), comments: 1, shares: 2, saves: null });
};

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  brand2 = brand('second'); brand3 = brand('third');
  owner1 = 1;
  editor1 = person('Edgar', 1, 'editor');
  viewer1 = person('Vera', 1, 'viewer');
  owner2 = person('Olive', brand2, 'owner');
  owner3 = person('Otto', brand3, 'owner');
  // brand 1, Display only: an older post (the week before), this week's Vetto piece and a plain post
  video(1, 'v-old', NOW - 10 * D, 'Old post from before', [[H, 50], [D, 400], [10 * D - H, 450]]);
  video(1, 'v-vetto', NOW - 3 * D, 'Vetto piece this week', [[H, 100], [48 * H, 1000], [3 * D - H, 1500]], { production_id: 7 });
  video(1, 'v-plain', NOW - 2 * D, 'Plain post this week', [[H, 20], [48 * H, 200], [2 * D - 2 * H, 300]]);
  // brand 2: its own real post, never shown to brand 1
  video(brand2, 'b2-v', NOW - 2 * D, 'Second brand private caption', [[H, 10], [48 * H, 900]]);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('owner: target form, connect buttons, organic tiles, posts with plain-words score notes', async () => {
  const r = await get(await login(owner1), '/tiktok');
  assert.equal(r.status, 200);
  assert.match(r.text, /No target for /);
  assert.match(r.text, /action="\/tiktok\/target\.json"/);
  assert.match(r.text, /href="\/connections\/tiktok-business\/start">Connect TikTok for Business/);
  assert.match(r.text, /href="\/connections\/tiktok-ads\/start"/);
  assert.match(r.text, /Vetto piece this week/);
  assert.match(r.text, /Plain post this week/);
  assert.doesNotMatch(r.text, /Old post from before/);          // 7 days by default
  assert.match(r.text, /Fewer than 5 earlier posts in this format/);   // the empty score, explained
  assert.doesNotMatch(r.text, /Demo data\./);                  // real Display data: no banner
  assert.match(r.text, /<b class="tt-na">Not available<\/b><span>Reach/);   // Display has no reach: unknown, not 0
  assert.match(r.text, /No paid numbers in this window/);
});

test('editor sees the target form but no connect button; viewer sees no form at all', async () => {
  const e = await get(await login(editor1), '/tiktok');
  assert.match(e.text, /action="\/tiktok\/target\.json"/);
  assert.doesNotMatch(e.text, /\/connections\/tiktok-business\/start/);
  assert.match(e.text, /Only a brand owner can connect/);
  const v = await get(await login(viewer1), '/tiktok');
  assert.equal(v.status, 200);
  assert.doesNotMatch(v.text, /<form[^>]*tiktok/);
  assert.doesNotMatch(v.text, /\/connections\/tiktok-/);
  assert.match(v.text, /Ask a brand owner or editor to set it/);
});

test('the target form posts, redirects back with ok, and the page shows the pace; a viewer post is refused', async () => {
  const month = new Date(NOW).toISOString().slice(0, 7);   // brand 1 has no time zone: UTC
  const who = await login(owner1);
  const r = await fetch(`${base}/tiktok/target.json`, { method: 'POST', redirect: 'manual', headers: { ...who, 'content-type': 'application/x-www-form-urlencoded' }, body: `month=${month}&views=50000` });
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /^\/tiktok\?ok=/);
  assert.equal(store.getTarget(1, 'views', month), 50000);
  const p = await get(who, '/tiktok');
  assert.match(p.text, /Target: 50,000 views in /);
  assert.match(p.text, /Views a day needed/);
  const bad = await fetch(`${base}/tiktok/target.json`, { method: 'POST', redirect: 'manual', headers: { ...who, 'content-type': 'application/x-www-form-urlencoded' }, body: `month=${month}&views=-3` });
  assert.match(bad.headers.get('location'), /^\/tiktok\?err=/);
  const v = await fetch(`${base}/tiktok/target.json`, { method: 'POST', redirect: 'manual', headers: { ...(await login(viewer1)), 'content-type': 'application/x-www-form-urlencoded' }, body: `month=${month}&views=1` });
  assert.match(v.headers.get('location'), /^\/tiktok\?err=/);
  assert.equal(store.getTarget(1, 'views', month), 50000);
});

test('ok and err are shown escaped, never as HTML', async () => {
  const who = await login(owner1);
  const payload = encodeURIComponent('<script>alert(1)</script>');
  for (const k of ['ok', 'err']) {
    const r = await get(who, `/tiktok?${k}=${payload}`);
    assert.doesNotMatch(r.text, /<script>alert\(1\)<\/script>/);
    assert.match(r.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  }
});

test('the window switch: 28 days adds the older post; the links keep the filter', async () => {
  const who = await login(owner1);
  const r = await get(who, '/tiktok?window=28d');
  assert.match(r.text, /Old post from before/);
  assert.match(r.text, /<a href="\/tiktok\?window=28d" aria-current="true">Last 28 days/);
  const f = await get(who, '/tiktok?window=all&vetto=1');
  assert.match(f.text, /href="\/tiktok\?window=28d&amp;vetto=1"/);
  const odd = await get(who, '/tiktok?window=<b>');           // unknown window: the default, nothing echoed
  assert.match(odd.text, /<a href="\/tiktok" aria-current="true">Last 7 days/);
});

test('"Vetto\'s pieces only" keeps only posts made with Vetto', async () => {
  const r = await get(await login(owner1), '/tiktok?vetto=1');
  assert.match(r.text, /Vetto piece this week/);
  assert.doesNotMatch(r.text, /Plain post this week/);
  assert.match(r.text, /aria-current="true">Vetto’s pieces only/);
});

test('brand isolation: brand 2 sees its post, never brand 1\'s, and brand 1 never sees brand 2\'s', async () => {
  const one = await get(await login(owner1), '/tiktok?window=all');
  assert.doesNotMatch(one.text, /Second brand private caption/);
  const two = await get(await login(owner2), '/tiktok?window=all');
  assert.match(two.text, /Second brand private caption/);
  assert.doesNotMatch(two.text, /Vetto piece this week|Plain post this week|Old post from before/);
  assert.match(two.text, /No target for /);                    // brand 1's target is not brand 2's
});

test('demo mode: connecting with no credentials lands on /tiktok, and the page shows demo data with the banner', async () => {
  const who = await login(owner3);
  const c = await get(who, '/connections/tiktok-business/start');
  assert.equal(c.status, 302);
  assert.match(c.location, /^\/tiktok\?ok=/);
  await pullOrganic(brand3, { now: NOW, fetch: async () => { throw new Error('no network in tests'); } });
  const r = await get(who, '/tiktok?window=28d');
  assert.match(r.text, /Demo data\./);
  assert.match(r.text, /Demo video/);
  assert.match(r.text, /<span class="pill tint">Demo<\/span>/);
  const one = await get(await login(owner1), '/tiktok?window=all');
  assert.doesNotMatch(one.text, /Demo video/);                 // brand 3's demo stays with brand 3
});

test('Hub card: this week\'s views against last week, the top post, a link to /tiktok, for the person\'s brand only', async () => {
  const r = await fetch(`${base}/r16/data.json`, { headers: await login(owner1) });
  const { data } = await r.json();
  const card = hubCard(1);
  assert.deepEqual(data.tiktok, JSON.parse(JSON.stringify(card)));
  assert.ok(card.views.value > 0 && card.views.previous > 0, 'views this week and last week are known');
  assert.equal(data.tiktok.top.caption, 'Vetto piece this week');   // most views posted this week
  assert.equal(data.tiktok.href, '/tiktok');
  const two = await (await fetch(`${base}/r16/data.json`, { headers: await login(owner2) })).json();
  assert.equal(two.data.tiktok.top.caption, 'Second brand private caption');

  // render the block with the real data and stand-in templates
  let space;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const num = n => Number(n).toLocaleString('en');
  const T = { insight: o => `<p>${esc(o.text)}</p>${(o.split || []).map(([l, v]) => `<i>${esc(l)}: ${typeof v === 'number' ? num(v) : esc(v)}</i>`).join('')}`, empty: o => `<p>${esc(o.bold)}</p>` };
  const R16 = { D: data, T, CH: {}, esc, num, count: num, svg: () => '', icon: () => '', SPACES: {}, css: () => {}, space: (k, cfg) => { space = cfg; } };
  const hubFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/r16/spaces/hub.js');
  vm.runInNewContext(fs.readFileSync(hubFile, 'utf8'), { R16, window: {}, document: {}, localStorage: { getItem: () => null, setItem() {} } });
  const block = space.blocks.tiktok;
  assert.ok(space.sections.find(s => s.id === 'measure').blocks.includes('tiktok'));
  const out = block.render();
  assert.match(out, new RegExp(`${num(card.views.value)} views this week`));
  assert.match(out, new RegExp(`Last week: ${num(card.views.previous)}`));
  assert.match(out, /Top post: “Vetto piece this week”/);
  assert.match(out, /href="\/tiktok"/);
  R16.D = { ...data, tiktok: null };
  vm.runInNewContext(fs.readFileSync(hubFile, 'utf8'), { R16, window: {}, document: {}, localStorage: { getItem: () => null, setItem() {} } });
  assert.match(space.blocks.tiktok.render(), /No TikTok numbers yet[\s\S]*href="\/tiktok"/);
});

test('a post links only to an https TikTok URL; a caption and a source error with <script> render escaped', async () => {
  const conns = await import('../lib/connections.js');
  store.upsertVideo(1, { video_id: 'v-js', account_ref: 'acct-a', created_at: iso(NOW - D), caption: '<script>alert("cap")</script>', share_url: 'javascript:alert(1)', format: 'video' });
  store.addSnapshot(1, 'v-js', { source: 'display', taken_at: iso(NOW - H), views: 5 });
  store.upsertVideo(1, { video_id: 'v-http', account_ref: 'acct-a', created_at: iso(NOW - D), caption: 'Plain http link', share_url: 'http://www.tiktok.com/@x/video/1', format: 'video' });
  store.addSnapshot(1, 'v-http', { source: 'display', taken_at: iso(NOW - H), views: 4 });
  store.upsertVideo(1, { video_id: 'v-ok', account_ref: 'acct-a', created_at: iso(NOW - D), caption: 'Good link', share_url: 'https://www.tiktok.com/@x/video/2', format: 'video' });
  store.addSnapshot(1, 'v-ok', { source: 'display', taken_at: iso(NOW - H), views: 3 });
  conns.saveConnection(1, 'tiktok_business', { config: {} }, owner1);
  conns.recordSync(1, 'tiktok_business', { ok: false, error: '<script>alert("err")</script>' });
  const r = await get(await login(owner1), '/tiktok');
  assert.doesNotMatch(r.text, /href="javascript:/i);
  assert.doesNotMatch(r.text, /href="http:\/\/www\.tiktok\.com/);
  assert.match(r.text, /href="https:\/\/www\.tiktok\.com\/@x\/video\/2"[^>]*>Good link/);
  assert.doesNotMatch(r.text, /<script>alert\("(cap|err)"\)<\/script>/);
  assert.match(r.text, /&lt;script&gt;alert\(&quot;cap&quot;\)&lt;\/script&gt;/);
  assert.match(r.text, /class="tt-error">&lt;script&gt;alert\(&quot;err&quot;\)&lt;\/script&gt;/);
});

test('Signal tabs (A13, 9 Dec 2026): TikTok is a tab only while the brand has TikTok connected; /tiktok opens either way', async () => {
  const b = brand('fourth');
  const who = await login(person('Fenna', b, 'owner'));
  const sectionTabs = t => [...(/<nav class="tabs" aria-label="Section">([\s\S]*?)<\/nav>/.exec(t)?.[1] || '').matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  const before = await get(who, '/to-post/posted');
  assert.equal(before.status, 200);
  assert.ok(!sectionTabs(before.text).includes('/tiktok'), 'no TikTok tab before a connection');
  assert.doesNotMatch(before.text, /class="veil-s" href="\/tiktok"/, 'nor in the bar\'s sibling pages');
  const bare = await get(who, '/tiktok');
  assert.equal(bare.status, 200, 'the page still opens by its address');
  assert.match(bare.text, /No source connected yet/);
  run(`INSERT INTO brand_connections (brand_id, kind, config) VALUES (?, 'tiktok_business', '{}')`, b);
  const after = await get(who, '/to-post/posted');
  assert.deepEqual(sectionTabs(after.text).slice(0, 2), ['/to-post/posted', '/tiktok'], 'TikTok sits right after Posted');
  const page = await get(who, '/tiktok');
  assert.match(page.text, /data-space="signal" data-frame="tab"/, 'the TikTok page is a Signal tab now');
  assert.match(page.text, /<button type="button" class="veil-curtab"[^>]*>TikTok</);
  assert.match(page.text, /class="veil-s" href="\/to-post\/posted"/, 'its sibling tabs are Signal\'s');
});
