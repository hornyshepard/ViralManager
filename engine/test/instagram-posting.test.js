// Instagram posting (lib/instagram.js, routes/instagram.js): the token's renewal window, the sign-in state (single use), the
// token stored sealed, the container -> poll -> publish path, an ERROR container that is not published, and a 5xx after
// media_publish that is "uncertain". Meta is never called: every call goes to a stub fetch.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-instagram-'));
const KEY = crypto.randomBytes(32).toString('base64');
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_SECRET_KEY: KEY,
  INSTAGRAM_APP_ID: 'ig-app-test', INSTAGRAM_APP_SECRET: 'ig-secret-test', PUBLIC_BASE_URL: 'https://engine.example.test',
});
delete process.env.POSTING_MODE;

const { createApp } = await import('../server.js');
const ig = await import('../lib/instagram.js');
const secrets = await import('../lib/secrets.js');
const conns = await import('../lib/connections.js');
const social = await import('../lib/social-accounts.js');
const { one, run } = await import('../lib/db.js');

const DAY = 86400;
const NOW = Date.UTC(2026, 11, 1);
const nowS = Math.floor(NOW / 1000);
const TOKEN = 'IGAA-long-token-0001';
const IGID = '17841400000000001';
const jres = (body, status = 200) => new Response(JSON.stringify(body), { status });

// A stub of graph.instagram.com. `script` answers by the end of the path; every call is kept.
function meta(script) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const params = Object.fromEntries(u.searchParams);
    if (init.body) for (const [k, v] of new URLSearchParams(String(init.body))) params[k] = v;
    const call = { method: init.method || 'GET', host: u.host, path: u.pathname, params };
    calls.push(call);
    const r = await script(call, calls.length);
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetch, calls };
}

function connectRow({ expiresInDays = 60, issuedDaysAgo = 0, username = 'fmpt2' } = {}) {
  const id = ig.saveConnection({ igUserId: IGID, username, accountType: 'BUSINESS', token: TOKEN, expiresAt: nowS + expiresInDays * DAY, scope: ig.SCOPES }, { userId: 1, now: NOW - issuedDaysAgo * DAY * 1000 });
  return ig.accountById(id);
}
const reset = () => { run('DELETE FROM instagram_accounts WHERE brand_id = 1'); run(`DELETE FROM social_accounts WHERE platform = 'instagram' AND brand_id = 1`); };

test('the renewal window: a token is renewed in its last 7 days, once a day old, never after it ran out', () => {
  const row = (daysLeft, ageDays) => ({ expires_at: nowS + daysLeft * DAY, token_issued_at: nowS - ageDays * DAY });
  assert.equal(ig.refreshState(row(59, 1), NOW), 'ok');
  assert.equal(ig.refreshState(row(8, 52), NOW), 'ok');
  assert.equal(ig.refreshState(row(7, 53), NOW), 'due');
  assert.equal(ig.refreshState(row(1, 59), NOW), 'due');
  assert.equal(ig.refreshState(row(3, 0.5), NOW), 'ok', 'under a day old: Instagram refuses a renewal');
  assert.equal(ig.refreshState(row(0, 60), NOW), 'expired');
  assert.equal(ig.refreshState(row(-2, 62), NOW), 'expired');
  assert.equal(ig.refreshState({}, NOW), 'expired');
});

test('a token in its last days is renewed before a call, and the new one is stored sealed', async () => {
  reset();
  const row = connectRow({ expiresInDays: 3, issuedDaysAgo: 57 });
  const m = meta(c => (c.path === '/refresh_access_token' ? jres({ access_token: 'IGAA-renewed', token_type: 'bearer', expires_in: 60 * DAY }) : jres({}, 404)));
  const token = await ig.liveToken(row, { fetch: m.fetch, now: NOW });
  assert.equal(token, 'IGAA-renewed');
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].params.grant_type, 'ig_refresh_token');
  assert.equal(m.calls[0].params.access_token, TOKEN);
  const after = one('SELECT * FROM instagram_accounts WHERE id = ? AND brand_id = 1', row.id);
  assert.equal(after.expires_at, nowS + 60 * DAY);
  assert.ok(after.access_token.startsWith('enc:v2:') && !after.access_token.includes('renewed'));
  assert.equal(secrets.open(after.access_token, 'instagram.access_token', `1:${IGID}`), 'IGAA-renewed');
  // a fresh token is used as it is, with no call at all
  const fresh = meta(() => jres({}, 500));
  assert.equal(await ig.liveToken(ig.accountById(row.id), { fetch: fresh.fetch, now: NOW }), 'IGAA-renewed');
  assert.equal(fresh.calls.length, 0);
});

test('a failed renewal keeps the valid token and says why; an expired token asks to connect again', async () => {
  reset();
  const row = connectRow({ expiresInDays: 2, issuedDaysAgo: 58 });
  const down = meta(() => jres({ error: { message: 'Error validating access token', code: 190 } }, 400));
  assert.equal(await ig.liveToken(row, { fetch: down.fetch, now: NOW }), TOKEN);
  assert.match(ig.accountById(row.id).refresh_error, /Connect the account again/);
  await assert.rejects(ig.liveToken(row, { fetch: down.fetch, now: NOW + 5 * DAY * 1000 }), e => e.reconnect === true && /ran out/.test(e.message));
});

test('the token is stored sealed, bound to its brand and Instagram user, and never in clear', async () => {
  reset();
  const row = connectRow();
  const stored = one('SELECT access_token FROM instagram_accounts WHERE id = ? AND brand_id = 1', row.id).access_token;
  assert.ok(stored.startsWith('enc:v2:'));
  assert.ok(!stored.includes(TOKEN));
  assert.equal(secrets.open(stored, 'instagram.access_token', `1:${IGID}`), TOKEN);
  assert.throws(() => secrets.open(stored, 'instagram.access_token', `2:${IGID}`), secrets.SecretError, 'copied into another brand');
  assert.throws(() => secrets.open(stored, 'tiktok.access_token', `1:${IGID}`), secrets.SecretError, 'copied into another field');
  ig.disconnect(row);
  assert.equal(one('SELECT access_token FROM instagram_accounts WHERE id = ? AND brand_id = 1', row.id).access_token, null);
});

test('connecting: code -> short -> long -> user, stored and linked to an Instagram account of Vetto', async () => {
  reset();
  const m = meta(c => {
    if (c.host === 'api.instagram.com') return jres({ access_token: 'IGAA-short', user_id: 1234, permissions: ['instagram_business_basic', 'instagram_business_content_publish'] });
    if (c.path === '/access_token') return jres({ access_token: TOKEN, token_type: 'bearer', expires_in: 5184000 });
    if (c.path.endsWith('/me')) return jres({ user_id: IGID, username: 'FMPT2', account_type: 'BUSINESS' });
    return jres({}, 404);
  });
  const row = await ig.connect('the-code#_', { userId: 1, fetch: m.fetch, now: NOW });
  assert.equal(m.calls[0].params.code, 'the-code', 'the "#_" Instagram appends is cut');
  assert.equal(m.calls[0].params.redirect_uri, 'https://engine.example.test/auth/instagram/callback');
  assert.equal(m.calls[1].params.grant_type, 'ig_exchange_token');
  assert.equal(m.calls[1].params.access_token, 'IGAA-short');
  assert.equal(row.ig_user_id, IGID);
  assert.equal(row.expires_at, nowS + 5184000);
  const linked = social.get(row.link.id);
  assert.equal(linked.platform, 'instagram');
  assert.equal(linked.handle, 'fmpt2');
  assert.equal(ig.forSocialAccount(linked.id).id, row.id);
  // the same user again renews the same row
  const again = await ig.connect('code-2', { userId: 1, fetch: m.fetch, now: NOW });
  assert.equal(again.id, row.id);
  assert.equal(again.link.id, row.link.id);
});

test('the sign-in state works once, and only for the person and kind it was made for', () => {
  const state = conns.makeState(1, 7, 'instagram');
  assert.deepEqual(conns.consumeState(state), { brandId: 1, userId: 7, kind: 'instagram' });
  assert.equal(conns.consumeState(state), null, 'the second use is refused');
  assert.equal(conns.consumeState(`${state}x`), null);
  assert.equal(conns.consumeState('a.b'), null);
});

// The callback route, with the engine really running and Meta stubbed.
let server, base;
const realFetch = globalThis.fetch;
let metaCalls = [];
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith(base)) return realFetch(url, init);
    metaCalls.push(String(url));
    const u = new URL(String(url));
    if (u.host === 'api.instagram.com') return jres({ access_token: 'IGAA-short', user_id: 1 });
    if (u.pathname === '/access_token') return jres({ access_token: TOKEN, expires_in: 5184000 });
    return jres({ user_id: IGID, username: 'fmpt2', account_type: 'BUSINESS' });
  };
});
after(() => { globalThis.fetch = realFetch; server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('callback: a used or forged state is refused with no call to Instagram; a good one connects once', async () => {
  reset();
  const login = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const get = p => realFetch(base + p, { headers: { cookie, Accept: 'text/html' }, redirect: 'manual' });
  metaCalls = [];
  const slug = one('SELECT slug FROM brands WHERE id = 1').slug;

  const start = await get('/auth/instagram/start');
  assert.equal(start.status, 302);
  const to = new URL(start.headers.get('location'));
  assert.equal(to.host, 'www.instagram.com');
  assert.equal(to.searchParams.get('scope'), 'instagram_business_basic,instagram_business_content_publish');
  assert.equal(to.searchParams.get('redirect_uri'), 'https://engine.example.test/auth/instagram/callback');
  const state = to.searchParams.get('state');

  const forged = await get(`/auth/instagram/callback?code=c&state=${state}x`);
  assert.match(forged.headers.get('location'), /not%20valid%20any%20more/);
  assert.equal(metaCalls.length, 0);

  const ok = await get(`/auth/instagram/callback?code=c&state=${encodeURIComponent(state)}`);
  assert.match(ok.headers.get('location'), new RegExp(`^/b/${slug}/connect\\?ok=`));
  assert.equal(metaCalls.length, 3);
  assert.equal(one('SELECT COUNT(*) n FROM instagram_accounts WHERE brand_id = 1 AND disconnected_at IS NULL').n, 1);

  const reuse = await get(`/auth/instagram/callback?code=c&state=${encodeURIComponent(state)}`);
  assert.match(reuse.headers.get('location'), /not%20valid%20any%20more/);
  assert.equal(metaCalls.length, 3, 'a reused state spends no code');

  const page = await (await get(`/b/${slug}/connect`)).text();
  assert.match(page, /@fmpt2/);
  assert.ok(!page.includes(TOKEN));
});

// ---------------------------------------------------------------- publishing
const REEL = 'https://media-staging.vetto.world/pub/1/pub_0123456789abcdef0123/' + 'a'.repeat(64) + '/0.mp4';
const fast = { sleep: async () => {}, now: NOW };

test('a reel: limit read, container made, polled until FINISHED, published, permalink read', async () => {
  reset();
  const row = connectRow();
  let polls = 0;
  const m = meta(c => {
    if (c.path.endsWith('/content_publishing_limit')) return jres({ data: [{ quota_usage: 3, config: { quota_total: 100 } }] });
    if (c.path === `/v23.0/${IGID}/media`) return jres({ id: 'C1' });
    if (c.path === '/v23.0/C1') return jres({ status_code: ++polls < 3 ? 'IN_PROGRESS' : 'FINISHED' });
    if (c.path === `/v23.0/${IGID}/media_publish`) return jres({ id: 'M9' });
    if (c.path === '/v23.0/M9') return jres({ permalink: 'https://www.instagram.com/reel/abc/' });
    return jres({}, 404);
  });
  const out = await ig.sendInstagram({ accountId: row.id, kind: 'reel', mediaUrls: [REEL], caption: 'hello #fmpt2' }, { ...fast, fetch: m.fetch });
  assert.deepEqual(out, { externalId: 'M9', permalink: 'https://www.instagram.com/reel/abc/' });
  const create = m.calls.find(c => c.path === `/v23.0/${IGID}/media`);
  assert.equal(create.method, 'POST');
  assert.deepEqual({ t: create.params.media_type, v: create.params.video_url, c: create.params.caption, a: create.params.access_token }, { t: 'REELS', v: REEL, c: 'hello #fmpt2', a: TOKEN });
  const order = m.calls.map(c => c.path.replace(`/v23.0/${IGID}/`, '').replace('/v23.0/', ''));
  assert.deepEqual(order, ['content_publishing_limit', 'media', 'C1', 'C1', 'C1', 'media_publish', 'M9']);
  assert.equal(m.calls.find(c => c.path.endsWith('media_publish')).params.creation_id, 'C1');
});

test('a container that ends in ERROR is a failure and is never published', async () => {
  reset();
  const row = connectRow();
  const m = meta(c => {
    if (c.path.endsWith('/content_publishing_limit')) return jres({ data: [] });
    if (c.path === `/v23.0/${IGID}/media`) return jres({ id: 'C2' });
    if (c.path === '/v23.0/C2') return jres({ status_code: 'ERROR', status: 'Error: Media upload has failed with error code 2207026' });
    return jres({}, 404);
  });
  await assert.rejects(ig.sendInstagram({ accountId: row.id, kind: 'reel', mediaUrls: [REEL] }, { ...fast, fetch: m.fetch }),
    e => e.name === 'InstagramError' && e.uncertain === false && /could not process the media/.test(e.message));
  assert.ok(!m.calls.some(c => c.path.endsWith('media_publish')));
});

test('a container that never finishes stops after the polls allowed', async () => {
  reset();
  const row = connectRow();
  const m = meta(c => (c.path === `/v23.0/${IGID}/media` ? jres({ id: 'C3' }) : c.path === '/v23.0/C3' ? jres({ status_code: 'IN_PROGRESS' }) : jres({ data: [] })));
  await assert.rejects(ig.sendInstagram({ accountId: row.id, kind: 'reel', mediaUrls: [REEL] }, { ...fast, fetch: m.fetch, maxPolls: 4 }), e => e.uncertain === false && /still processing/.test(e.message));
  assert.equal(m.calls.filter(c => c.path === '/v23.0/C3').length, 4);
  assert.ok(!m.calls.some(c => c.path.endsWith('media_publish')));
});

test('a 5xx or no answer after media_publish is uncertain; a refusal, or a 5xx before it, is not', async () => {
  reset();
  const row = connectRow();
  const script = publish => c => {
    if (c.path.endsWith('/content_publishing_limit')) return jres({ data: [] });
    if (c.path === `/v23.0/${IGID}/media`) return jres({ id: 'C4' });
    if (c.path === '/v23.0/C4') return jres({ status_code: 'FINISHED' });
    if (c.path.endsWith('media_publish')) return publish();
    return jres({}, 404);
  };
  const send = publish => ig.sendInstagram({ accountId: row.id, kind: 'reel', mediaUrls: [REEL] }, { ...fast, fetch: meta(script(publish)).fetch });
  await assert.rejects(send(() => jres({ error: { message: 'oops' } }, 503)), e => e.uncertain === true && e.transient === true);
  await assert.rejects(send(() => new Error('socket hang up')), e => e.uncertain === true);
  await assert.rejects(send(() => jres({})), e => e.uncertain === true, 'a 200 with no id');
  await assert.rejects(send(() => jres({ error: { message: 'Media ID is not available', code: 9007, error_subcode: 2207027 } }, 400)), e => e.uncertain === false && /not done preparing/.test(e.message));
  // a 5xx while making the container: nothing can have been posted
  const early = meta(c => (c.path.endsWith('/content_publishing_limit') ? jres({ data: [] }) : jres({}, 500)));
  await assert.rejects(ig.sendInstagram({ accountId: row.id, kind: 'reel', mediaUrls: [REEL] }, { ...fast, fetch: early.fetch }), e => e.uncertain === false && e.transient === true);
});

test('a carousel makes its children, waits for each, then the parent', async () => {
  reset();
  const row = connectRow();
  let n = 0;
  const m = meta(c => {
    if (c.path.endsWith('/content_publishing_limit')) return jres({ data: [] });
    if (c.path === `/v23.0/${IGID}/media`) return jres({ id: `K${++n}` });
    if (/^\/v23\.0\/K\d$/.test(c.path)) return jres({ status_code: 'FINISHED' });
    if (c.path.endsWith('media_publish')) return jres({ id: 'M7' });
    return jres({ permalink: 'https://www.instagram.com/p/xyz/' });
  });
  const urls = ['https://m.test/0.jpg', 'https://m.test/1.jpg', 'https://m.test/2.mp4'];
  const out = await ig.sendInstagram({ accountId: row.id, kind: 'carousel', mediaUrls: urls, caption: 'c' }, { ...fast, fetch: m.fetch });
  assert.equal(out.externalId, 'M7');
  const made = m.calls.filter(c => c.path === `/v23.0/${IGID}/media`).map(c => c.params);
  assert.equal(made.length, 4);
  assert.deepEqual(made.slice(0, 2).map(p => [p.image_url, p.is_carousel_item, p.caption]), [[urls[0], 'true', undefined], [urls[1], 'true', undefined]]);
  assert.deepEqual([made[2].media_type, made[2].video_url, made[2].is_carousel_item], ['VIDEO', urls[2], 'true']);
  assert.deepEqual([made[3].media_type, made[3].children, made[3].caption], ['CAROUSEL', 'K1,K2,K3', 'c']);
});

test('what cannot be sent is refused before any call, and errors read plainly with no token in them', async () => {
  reset();
  const row = connectRow();
  const never = meta(() => { throw new Error('no call expected'); });
  const bad = args => assert.rejects(ig.sendInstagram({ accountId: row.id, ...args }, { ...fast, fetch: never.fetch }), e => e.name === 'InstagramError');
  await bad({ kind: 'story', mediaUrls: [REEL] });
  await bad({ kind: 'reel', mediaUrls: ['https://m.test/a.jpg'] });
  await bad({ kind: 'reel', mediaUrls: ['http://m.test/a.mp4'] });
  await bad({ kind: 'carousel', mediaUrls: ['https://m.test/a.jpg'] });
  await bad({ kind: 'image', mediaUrls: ['https://m.test/a.jpg'], caption: 'x'.repeat(2201) });
  assert.equal(never.calls.length, 0);
  await assert.rejects(ig.sendInstagram({ accountId: 999999, kind: 'image', mediaUrls: ['https://m.test/a.jpg'] }, { ...fast, fetch: never.fetch }), e => e.reconnect === true);
  const revoked = meta(() => jres({ error: { message: `Invalid OAuth access token ${TOKEN}`, type: 'OAuthException', code: 190 } }, 400));
  await assert.rejects(ig.sendInstagram({ accountId: row.id, kind: 'image', mediaUrls: ['https://m.test/a.jpg'] }, { ...fast, fetch: revoked.fetch }),
    e => e.reconnect === true && !e.message.includes(TOKEN) && /Connect the account again/.test(e.message));
  // the daily limit stops a send before it makes a container
  const full = meta(c => (c.path.endsWith('/content_publishing_limit') ? jres({ data: [{ quota_usage: 100, config: { quota_total: 100 } }] }) : jres({}, 500)));
  await assert.rejects(ig.sendInstagram({ accountId: row.id, kind: 'image', mediaUrls: ['https://m.test/a.jpg'] }, { ...fast, fetch: full.fetch }), /limit of posts/);
  assert.equal(full.calls.length, 1);
});
