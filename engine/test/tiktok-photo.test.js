// TikTok photo post calls (lib/tiktok.js): creator_info, photo init via PULL_FROM_URL (inbox only), status passthrough.
// Real mode against a stubbed fetch: nothing leaves the machine.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-photo-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test',
  PUBLIC_BASE_URL: 'http://localhost:0',
});
delete process.env.POSTING_MODE;

const tiktok = await import('../lib/tiktok.js');
const { one, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');

const realFetch = globalThis.fetch;
const calls = [];
let answer = {};
before(() => {
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), headers: opts.headers, body: opts.body ? JSON.parse(opts.body) : null });
    return new Response(JSON.stringify(answer), { status: 200 });
  };
});
after(() => { globalThis.fetch = realFetch; });

function realAccount(scope = 'user.info.basic,video.publish') {
  const now = Math.floor(Date.now() / 1000);
  run(`DELETE FROM tiktok_accounts WHERE brand_id = 1`);
  return Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES (1, 'real', 'oid-photo', 'at-photo', 'rt-photo', ?, ?, ?)`, now + 10000, now + 100000, scope).lastInsertRowid);
}

const URLS = ['https://x.test/1.jpg', 'https://x.test/2.jpg', 'https://x.test/3.jpg'];

test('photoInitBody is the inbox body, exactly', () => {
  assert.deepEqual(tiktok.photoInitBody({ title: 'T', description: 'D', imageUrls: URLS, isAigc: true }), {
    media_type: 'PHOTO', post_mode: 'MEDIA_UPLOAD', is_aigc: true,
    post_info: { title: 'T', description: 'D' },
    source_info: { source: 'PULL_FROM_URL', photo_images: URLS, photo_cover_index: 0 },
  });
});

test('initPhotoPost posts once with the Bearer token and returns the publish_id', () => withBrand(1, async () => {
  const id = realAccount();
  calls.length = 0; answer = { data: { publish_id: 'v_pub_1' }, error: { code: 'ok' } };
  const p = { title: 'T', description: 'D', imageUrls: URLS, isAigc: false };
  assert.equal(await tiktok.initPhotoPost(id, p), 'v_pub_1');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/v2/post/publish/content/init/'));
  assert.equal(calls[0].headers.Authorization, 'Bearer at-photo');
  assert.deepEqual(calls[0].body, tiktok.photoInitBody(p));
}));

test('initPhotoPost: an error answer throws TikTokError after one call; no publish_id throws', () => withBrand(1, async () => {
  const id = realAccount();
  const p = { title: 'T', description: 'D', imageUrls: URLS, isAigc: false };
  calls.length = 0; answer = { error: { code: 'spam_risk_too_many_posts', message: 'slow down' } };
  await assert.rejects(tiktok.initPhotoPost(id, p), tiktok.TikTokError);
  assert.equal(calls.length, 1);
  answer = { data: {}, error: { code: 'ok' } };
  await assert.rejects(tiktok.initPhotoPost(id, p), /no publish_id/);
}));

test('creatorInfo: privacy_level_options is an array even when TikTok omits it', () => withBrand(1, async () => {
  const id = realAccount();
  calls.length = 0; answer = { data: { creator_nickname: 'N', creator_username: 'u' }, error: { code: 'ok' } };
  const c = await tiktok.creatorInfo(id);
  assert.deepEqual(c.privacy_level_options, []);
  assert.equal(c.creator_nickname, 'N');
  assert.ok(calls[0].url.endsWith('/v2/post/publish/creator_info/query/'));
  assert.deepEqual(calls[0].body, {});
}));

test('publishStatus passes publicaly_available_post_id through; hasScope splits on commas and spaces', () => withBrand(1, async () => {
  const id = realAccount('user.info.basic video.publish,video.list');
  answer = { data: { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: ['123'] }, error: { code: 'ok' } };
  assert.deepEqual((await tiktok.publishStatus('v_pub_1', id)).publicaly_available_post_id, ['123']);
  assert.equal(tiktok.hasScope(id, 'video.publish'), true);
  assert.equal(tiktok.hasScope(id, 'video.list'), true);
  assert.equal(tiktok.hasScope(id, 'video.upload'), false);
}));

test('demo: initPhotoPost then simulatePost gives PUBLISH_COMPLETE with an id', () => withBrand(1, async () => {
  tiktok.connectDemo();
  const pub = await tiktok.initPhotoPost(null, { title: 'T', description: 'D', imageUrls: URLS, isAigc: false });
  assert.match(pub, /^demo_pub_[0-9a-f]+$/);
  assert.equal((await tiktok.publishStatus(pub)).status, 'SEND_TO_USER_INBOX');
  const vid = tiktok.simulatePost(pub);
  const s = await tiktok.publishStatus(pub);
  assert.equal(s.status, 'PUBLISH_COMPLETE');
  assert.deepEqual(s.publicaly_available_post_id, [vid]);
  assert.deepEqual(await tiktok.creatorInfo(), { creator_nickname: 'Demo account', privacy_level_options: ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'], comment_disabled: false });
  assert.ok(one('SELECT id FROM demo_videos WHERE publish_id = ?', pub));
}));
