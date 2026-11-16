// Per-brand TikTok for Business connections (lib/connections.js, routes/connections.js): no secret ever comes back,
// brands stay apart, a sealed secret cannot move to another brand, the health states, the sign-in state (single-use,
// not another person's), only owners connect, and demo mode makes no call.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-connections-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64'),
  TIKTOK_BIZ_APP_ID: 'app-test', TIKTOK_BIZ_APP_SECRET: 'secret-test',
});

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { modes } = await import('../lib/config.js');
const conns = await import('../lib/connections.js');
const secrets = await import('../lib/secrets.js');
const doctor = await import('../lib/doctor.js');

const realFetch = globalThis.fetch;
let server, base, calls = [], answer;
const login = async uid => {
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const HTML = { Accept: 'text/html' };
const get = (p, who) => realFetch(base + p, { headers: { ...who, ...HTML }, redirect: 'manual' });
const person = (name, brandId, role) => {
  const id = Number(run('INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', name, 'editor', `tok-${name}-${Math.random()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', id, brandId, role);
  return id;
};
const stateOf = location => new URL(location).searchParams.get('state');

let brand2, owner1, owner2, editor1;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  brand2 = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('second', 'Second', CURRENT_TIMESTAMP)`).lastInsertRowid);
  owner1 = 1;                                  // Dumitru owns brand 1
  owner2 = person('Olive', brand2, 'owner');
  editor1 = person('Edgar', 1, 'editor');
  // TikTok is stubbed; the app's own address goes through
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith(base)) return realFetch(url, init);
    calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
    const a = typeof answer === 'function' ? answer(String(url)) : answer;
    return new Response(JSON.stringify(a.body), { status: a.status || 200 });
  };
});
after(() => { globalThis.fetch = realFetch; server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a secret never comes back from getConnection or listConnections, and brands are apart', () => {
  conns.saveConnection(1, 'tiktok_ads', { config: { advertiser_ids: ['111'] }, secret: 'TOKEN-ONE' }, 1);
  conns.saveConnection(brand2, 'tiktok_ads', { config: { advertiser_ids: ['222'] }, secret: 'TOKEN-TWO' }, owner2);
  const all = JSON.stringify([conns.getConnection(1, 'tiktok_ads'), conns.listConnections(1), conns.listConnections(brand2)]);
  assert.doesNotMatch(all, /TOKEN-/);
  assert.equal(conns.getConnection(1, 'tiktok_ads').has_secret, true);
  assert.deepEqual(conns.getConnection(1, 'tiktok_ads').config.advertiser_ids, ['111']);
  assert.equal(conns.secretOf(1, 'tiktok_ads'), 'TOKEN-ONE');
  assert.equal(conns.secretOf(brand2, 'tiktok_ads'), 'TOKEN-TWO');
  assert.equal(conns.getConnection(1, 'tiktok_business'), null);
  assert.match(one('SELECT secret FROM brand_connections WHERE brand_id = 1 AND kind = ?', 'tiktok_ads').secret, /^enc:v1:/, 'sealed at rest');
  conns.saveConnection(brand2, 'tiktok_ads', { config: {}, secret: 'TOKEN-TWO-B' }, owner2);
  assert.equal(conns.secretOf(1, 'tiktok_ads'), 'TOKEN-ONE', 'brand 2 never overwrites brand 1');
});

test('a sealed secret copied to another brand or kind cannot be opened', () => {
  const sealed = one('SELECT secret FROM brand_connections WHERE brand_id = 1 AND kind = ?', 'tiktok_ads').secret;
  run('UPDATE brand_connections SET secret = ? WHERE brand_id = ? AND kind = ?', sealed, brand2, 'tiktok_ads');
  assert.throws(() => conns.secretOf(brand2, 'tiktok_ads'), secrets.SecretError);
  conns.saveConnection(1, 'tiktok_business', { config: {}, secret: 'x' }, 1);
  run('UPDATE brand_connections SET secret = ? WHERE brand_id = 1 AND kind = ?', sealed, 'tiktok_business');
  assert.throws(() => conns.secretOf(1, 'tiktok_business'), secrets.SecretError);
});

test('health: never, ok, stale after 36 h, failing; a new sign-in clears the error', () => {
  const now = Date.parse('2026-11-05T12:00:00Z');
  const h = c => conns.health(c, now);
  assert.equal(h({}), 'never');
  assert.equal(h({ last_sync_at: '2026-11-05T11:00:00Z', last_ok_at: '2026-11-05T11:00:00Z' }), 'ok');
  assert.equal(h({ last_sync_at: '2026-11-05T11:00:00Z', last_ok_at: '2026-11-03T23:59:00Z' }), 'stale');
  assert.equal(h({ last_sync_at: '2026-11-05T11:00:00Z', last_ok_at: '2026-11-04T00:30:00Z' }), 'ok', '35.5 h');
  assert.equal(h({ last_sync_at: '2026-11-05T11:00:00Z', last_ok_at: '2026-11-05T10:00:00Z', last_error: 'revoked' }), 'failing');
  assert.equal(conns.health({ last_sync_at: '2026-11-05T11:00:00Z' }, new Date(now)), 'stale', 'synced but never ok, with a Date');
  conns.saveConnection(1, 'tiktok_ads', { config: {}, secret: 'T' }, 1);
  conns.recordSync(1, 'tiktok_ads', { ok: false, error: 'token revoked' });
  let c = conns.getConnection(1, 'tiktok_ads');
  assert.equal(c.last_error, 'token revoked');
  assert.equal(conns.health(c), 'failing');
  conns.recordSync(1, 'tiktok_ads', { ok: true });
  c = conns.getConnection(1, 'tiktok_ads');
  assert.equal(c.last_error, null);
  assert.equal(conns.health(c), 'ok');
  conns.recordSync(1, 'tiktok_ads', { ok: false, error: 'again' });
  conns.saveConnection(1, 'tiktok_ads', { config: {}, secret: 'T2' }, 1);
  assert.equal(conns.getConnection(1, 'tiktok_ads').last_error, null);
  assert.equal(conns.listConnections(1).find(x => x.kind === 'tiktok_ads').health, 'ok');
});

test('the state is signed, single-use and expires', () => {
  const s = conns.makeState(1, 5, 'tiktok_ads');
  assert.deepEqual(conns.consumeState(s), { brandId: 1, userId: 5, kind: 'tiktok_ads' });
  assert.equal(conns.consumeState(s), null, 'once');
  const t = conns.makeState(1, 5, 'tiktok_ads');
  const [body] = t.split('.');
  assert.equal(conns.consumeState(`${body}.AAAA`), null, 'forged signature');
  assert.equal(conns.consumeState(t.replace(/^./, c => (c === 'a' ? 'b' : 'a'))), null, 'changed body');
  assert.equal(conns.consumeState(t, Date.now() + 16 * 60 * 1000), null, 'expired');
  assert.equal(conns.consumeState(''), null);
  assert.equal(conns.consumeState(`${body}.${'é'.repeat(22)}`), null, 'a multi-byte signature of the right character length does not throw');
  assert.equal(conns.consumeState(`${body}.${'é'.repeat(43)}`), null);
});

test('only a brand owner can start or finish a sign-in', async () => {
  const edgar = await login(editor1);
  for (const p of ['/connections/tiktok-ads/start', '/connections/tiktok-business/start', '/connections/tiktok-ads/callback?auth_code=a&state=b']) {
    assert.equal((await get(p, edgar)).status, 403, p);
  }
  assert.equal((await realFetch(`${base}/connections/tiktok-ads/start`, { redirect: 'manual', headers: HTML })).status, 302, 'not signed in: the login page');
  assert.equal(calls.length, 0);
});

test('the ads sign-in: owner starts, TikTok answers, the token is saved for that brand only', async () => {
  const dumitru = await login(owner1);
  const start = await get('/connections/tiktok-ads/start', dumitru);
  assert.equal(start.status, 302);
  const loc = start.headers.get('location');
  assert.match(loc, /^https:\/\/business-api\.tiktok\.com\//);
  assert.match(loc, /app_id=app-test/);
  const state = stateOf(loc);
  answer = { body: { code: 0, message: 'OK', data: { access_token: 'AD-TOKEN-1', advertiser_ids: ['9', '8'] } } };
  const cb = await get(`/connections/tiktok-ads/callback?auth_code=abc&state=${encodeURIComponent(state)}`, dumitru);
  assert.match(cb.headers.get('location'), /ok=/);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/open_api\/v1\.3\/oauth2\/access_token\/$/);
  assert.deepEqual(calls[0].body, { app_id: 'app-test', secret: 'secret-test', auth_code: 'abc' });
  assert.equal(conns.secretOf(1, 'tiktok_ads'), 'AD-TOKEN-1');
  assert.deepEqual(conns.getConnection(1, 'tiktok_ads').config.advertiser_ids, ['9', '8']);
  assert.equal(conns.getConnection(brand2, 'tiktok_ads').config.advertiser_ids, undefined, 'brand 2 is untouched');
  // the same state again is refused, and makes no call
  const again = await get(`/connections/tiktok-ads/callback?auth_code=abc&state=${encodeURIComponent(state)}`, dumitru);
  assert.match(decodeURIComponent(again.headers.get('location')), /err=.*not valid/);
  assert.equal(calls.length, 1);
});

test('a state made for another person, brand or kind is refused, with no call', async () => {
  calls = [];
  const dumitru = await login(owner1), olive = await login(owner2);
  const forOlive = conns.makeState(brand2, owner2, 'tiktok_ads');
  const r1 = await get(`/connections/tiktok-ads/callback?auth_code=a&state=${encodeURIComponent(forOlive)}`, dumitru);
  assert.match(decodeURIComponent(r1.headers.get('location')), /err=.*not valid/);
  const forBrand1 = conns.makeState(1, owner1, 'tiktok_ads');
  const r2 = await get(`/connections/tiktok-ads/callback?auth_code=a&state=${encodeURIComponent(forBrand1)}`, olive);
  assert.match(decodeURIComponent(r2.headers.get('location')), /err=.*not valid/);
  const wrongKind = conns.makeState(1, owner1, 'tiktok_business');
  const r3 = await get(`/connections/tiktok-ads/callback?auth_code=a&state=${encodeURIComponent(wrongKind)}`, dumitru);
  assert.match(decodeURIComponent(r3.headers.get('location')), /err=.*not valid/);
  const r4 = await get('/connections/tiktok-ads/callback?auth_code=a', dumitru);
  assert.match(decodeURIComponent(r4.headers.get('location')), /err=.*not valid/);
  const long = 'x'.repeat(500);
  const r5 = await get(`/connections/tiktok-ads/callback?error=denied&error_description=${long}&state=${encodeURIComponent(conns.makeState(1, owner1, 'tiktok_ads'))}`, dumitru);
  const loc = decodeURIComponent(r5.headers.get('location'));
  assert.match(loc, /err=TikTok: x+$/);
  assert.ok(loc.split('err=TikTok: ')[1].length <= 200, 'the reflected description is capped');
  assert.equal(calls.length, 0);
});

test('TikTok answering an error inside a 200 saves nothing and shows a readable reason without the code or secret', async () => {
  calls = [];
  const dumitru = await login(owner1);
  const before = conns.secretOf(1, 'tiktok_ads');
  const state = stateOf((await get('/connections/tiktok-ads/start', dumitru)).headers.get('location'));
  answer = { body: { code: 40002, message: 'Invalid auth_code', data: null } };
  const r = await get(`/connections/tiktok-ads/callback?auth_code=SECRETCODE&state=${encodeURIComponent(state)}`, dumitru);
  const loc = decodeURIComponent(r.headers.get('location'));
  assert.match(loc, /err=TikTok: Invalid auth_code/);
  assert.doesNotMatch(loc, /SECRETCODE|secret-test/);
  assert.equal(conns.secretOf(1, 'tiktok_ads'), before);
});

test('the TikTok account sign-in keeps one entry per account and each account\'s tokens (and recovers from an unreadable old secret)', async () => {
  calls = [];
  // the row still holds the foreign sealed secret planted above: connecting again must replace it, not fail
  const dumitru = await login(owner1);
  for (const [open, name, tok] of [['oid-1', 'First', 'A1'], ['oid-2', 'Second', 'A2'], ['oid-1', 'First', 'A1b']]) {
    const state = stateOf((await get('/connections/tiktok-business/start', dumitru)).headers.get('location'));
    answer = { body: { code: 0, data: { access_token: tok, refresh_token: `R-${tok}`, open_id: open, display_name: name, expires_in: 86400 } } };
    assert.match((await get(`/connections/tiktok-business/callback?auth_code=c&state=${encodeURIComponent(state)}`, dumitru)).headers.get('location'), /ok=/);
  }
  const c = conns.getConnection(1, 'tiktok_business');
  assert.deepEqual(c.config.accounts.map(a => a.open_id).sort(), ['oid-1', 'oid-2']);
  assert.ok(c.config.accounts.every(a => a.expires_at));
  const t = JSON.parse(conns.secretOf(1, 'tiktok_business'));
  assert.deepEqual(t['oid-1'], { access_token: 'A1b', refresh_token: 'R-A1b' });
  assert.deepEqual(t['oid-2'], { access_token: 'A2', refresh_token: 'R-A2' });
  assert.doesNotMatch(JSON.stringify(c), /A1b|R-A/);
  assert.match(calls[0].url, /\/tt_user\/oauth2\/token\/$/);
});

test('demo mode: the start routes save a demo connection and make no call', async () => {
  calls = [];
  modes.tiktokBiz = 'demo';
  try {
    const olive = await login(owner2);
    for (const slug of ['tiktok-ads', 'tiktok-business']) {
      const r = await get(`/connections/${slug}/start`, olive);
      assert.equal(r.status, 302);
      assert.doesNotMatch(r.headers.get('location'), /tiktok\.com/);
    }
    assert.equal(calls.length, 0);
    assert.equal(conns.getConnection(brand2, 'tiktok_ads').config.demo, true);
    assert.equal(conns.getConnection(brand2, 'tiktok_business').config.demo, true);
    assert.equal(conns.secretOf(brand2, 'tiktok_business'), null);
  } finally { modes.tiktokBiz = 'real'; }
});

test('doctor: one line per connection (kind, mode, last sync, health), never a secret, config, account id or handle', async () => {
  conns.saveConnection(1, 'tiktok_ads', { config: { advertiser_ids: ['ADV-ID-9'] }, secret: 'DOCTOR-SECRET-TOKEN' }, 1);
  conns.saveConnection(brand2, 'tiktok_business', { config: { accounts: [{ open_id: 'OPEN-ID-7', display_name: '@some_handle', demo: true }], demo: true } }, owner2);
  conns.recordSync(1, 'tiktok_ads', { ok: false, error: 'TikTok said no' });
  const r = await doctor.report();
  const items = r.sections.find(s => s.title === 'TikTok connections').items;
  const ads = items.find(i => i.name === 'Brand 1: tiktok_ads');
  assert.match(ads.detail, /^real · last sync \d{4}-.* · failing$/);
  assert.match(items.find(i => i.name === `Brand ${brand2}: tiktok_business`).detail, /^demo · last sync never · never$/);
  const out = JSON.stringify(r) + doctor.text(r);
  for (const v of ['DOCTOR-SECRET-TOKEN', 'ADV-ID-9', 'OPEN-ID-7', '@some_handle', one('SELECT secret FROM brand_connections WHERE brand_id = 1 AND kind = ?', 'tiktok_ads').secret]) assert.ok(!out.includes(v), 'never printed');
});
