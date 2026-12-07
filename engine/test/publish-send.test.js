// Sending a carousel to the TikTok inbox (lib/publish.js sendCarousel, refresh, abandon): the manifest and its token
// hash, the preflight through the public media host, one init call, the unknown outcome that blocks a resend until
// an approver gives it up. TikTok and the media host are a stubbed fetch: nothing leaves the machine.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-publish-send-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64'),
  PUBLIC_MEDIA_BASE: 'https://media.test', TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test', POSTING_MODE: 'inbox',
});

const { one, all, run } = await import('../lib/db.js');
const { uploadDir, brandDir } = await import('../lib/brand-files.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { B } = await import('../lib/brand-context.js');
const UPLOADS = uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const tiktok = await import('../lib/tiktok.js');
const pub = await import('../lib/publish.js');
const ledgerThere = fs.existsSync(new URL('../lib/ledger.js', import.meta.url));

const ACCESS = 'at-send-secret-value';
const realFetch = globalThis.fetch;
const calls = [];
let media = 200;          // what the media host answers
let init = 'ok';          // 'ok' | 'refuse' | 'network'
let creator = 'ok';       // 'ok' | 'refuse'
before(() => {
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    calls.push({ url: u, body: opts.body ? JSON.parse(opts.body) : null });
    if (u.startsWith('https://media.test/')) return new Response('jpg', { status: media });
    const ok = data => new Response(JSON.stringify({ data, error: { code: 'ok' } }), { status: 200 });
    const no = code => new Response(JSON.stringify({ error: { code, message: 'no' } }), { status: 200 });
    if (u.endsWith('/creator_info/query/')) return creator === 'ok' ? ok({ creator_nickname: 'Creator', privacy_level_options: ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'], comment_disabled: false }) : no('spam_risk_too_many_posts');
    if (u.endsWith('/content/init/')) {
      if (init === 'network') throw new TypeError('fetch failed');
      return init === 'ok' ? ok({ publish_id: `v_pub_${crypto.randomBytes(4).toString('hex')}` }) : no('spam_risk_too_many_pending_share');
    }
    if (u.endsWith('/status/fetch/')) return ok({ status: 'FAILED', fail_reason: 'picture_size_check_failed' });
    throw new Error(`unexpected fetch ${u}`);
  };
});
after(() => { globalThis.fetch = realFetch; });
beforeEach(() => { calls.length = 0; media = 200; init = 'ok'; creator = 'ok'; run('UPDATE productions SET publish_at = NULL'); });

const deps = { sleep: async () => {} };
const owner = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Owner Person', 'admin', ?)`, crypto.randomUUID()).lastInsertRowid);
const body = { title: 'Three slides', description: 'A caption', privacy_level: 'PUBLIC_TO_EVERYONE', consent: '1' };

function realAccount() {
  const now = Math.floor(Date.now() / 1000);
  return Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES (1, 'real', ?, ?, 'rt-send', ?, ?, 'user.info.basic,video.upload,video.publish')`, `oid-${crypto.randomUUID()}`, ACCESS, now + 10000, now + 100000).lastInsertRowid);
}
function carousel(n = 3) {
  fs.mkdirSync(UPLOADS, { recursive: true });
  const outputs = Array.from({ length: n }, (_, i) => {
    const file = `slide-${crypto.randomUUID()}-${i}.jpg`;
    fs.writeFileSync(path.join(UPLOADS, file), 'jpeg');
    return { kind: 'image', file, slide: i + 1 };
  });
  return Number(run(`INSERT INTO productions (brand_id, kind, title, status, outputs) VALUES (1, 'carousel', 'Carousel', 'done', ?)`, JSON.stringify(outputs)).lastInsertRowid);
}
const inits = () => calls.filter(c => c.url.endsWith('/content/init/'));
const status = async fn => { try { await fn(); } catch (e) { return e.status ?? 'error'; } return null; };

test('happy path: three token URLs, manifest with the token hash, row processing, one send in the ledger', async (t) => {
  const acc = realAccount();
  const id = carousel(3);
  const row = await pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps);
  assert.equal(inits().length, 1);
  const urls = inits()[0].body.source_info.photo_images;
  assert.equal(urls.length, 3);
  urls.forEach(u => assert.match(u, /^https:\/\/media\.test\/pub\/1\/pub_[a-f0-9]{16}\/[0-9a-f]{64}\/[0-2]\.jpg$/));
  const token = urls[0].split('/')[6];
  const m = JSON.parse(fs.readFileSync(pub.manifestPath(row.public_id), 'utf8'));
  assert.equal(m.v, 2);
  assert.equal(m.brand_id, 1);
  assert.equal(m.token_sha256, crypto.createHash('sha256').update(token).digest('hex'));
  assert.equal(m.files.length, 3);
  assert.ok(!JSON.stringify(all('SELECT * FROM publications')).includes(token), 'the token is never stored');
  assert.equal(row.status, 'processing');
  assert.ok(one('SELECT publish_id FROM productions WHERE id = ?', id).publish_id);
  const at = pre => calls.findIndex(c => pre(c.url));
  assert.ok(at(u => u.startsWith('https://media.test/')) < at(u => u.endsWith('/content/init/')), 'the preflight runs before the init call');
  if (!ledgerThere) return t.skip('lib/ledger.js is not on this branch');
  const ev = all(`SELECT payload FROM learning_events WHERE action = 'send' AND subject_id = ?`, String(id));
  assert.equal(ev.length, 1);
  assert.equal(JSON.parse(ev[0].payload).media, 'photo');
});

// The media host (cloudflare/src/media-host.js) reads <prefix><brand_id>/uploads/pub/<id>.json and refuses a manifest
// whose brand differs from the URL's.
const SLIDE = /^\/pub\/([1-9]\d{0,9})\/(pub_[a-f0-9]{16,40})\/([0-9a-f]{64})\/(\d{1,2})\.jpg$/;
test("the publish manifest is v2 under the brand's uploads", async () => {
  await withTestBrand(async () => {
    const T = B();
    const now = Math.floor(Date.now() / 1000);
    const acc = Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
      VALUES (?, 'real', ?, ?, 'rt-send', ?, ?, 'user.info.basic,video.upload,video.publish')`, T, `oid-${crypto.randomUUID()}`, ACCESS, now + 10000, now + 100000).lastInsertRowid);
    const outputs = [0, 1].map(i => {
      const file = `tb-slide-${crypto.randomUUID()}-${i}.jpg`;
      fs.writeFileSync(path.join(uploadDir(T), file), 'jpeg');
      return { kind: 'image', file, slide: i + 1 };
    });
    const id = Number(run(`INSERT INTO productions (brand_id, kind, title, status, outputs) VALUES (?, 'carousel', 'Carousel', 'done', ?)`, T, JSON.stringify(outputs)).lastInsertRowid);
    const row = await pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps);
    const file = path.join(brandDir('uploads', T), 'pub', `${row.public_id}.json`);
    assert.equal(pub.manifestPath(row.public_id), file);
    const m = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(m.v, 2);
    assert.equal(m.brand_id, T);
    assert.deepEqual(m.files, outputs.map(o => o.file));
    assert.ok(!fs.existsSync(path.join(UPLOADS, 'pub', `${row.public_id}.json`)), "not in brand 1's folder");
    for (const u of inits()[0].body.source_info.photo_images) {
      const hit = SLIDE.exec(new URL(u).pathname);
      assert.ok(hit, u);
      assert.equal(Number(hit[1]), T);
      assert.equal(hit[2], row.public_id);
    }
  });
});

test('preflight 404: the row fails and TikTok is never asked to post', async () => {
  const acc = realAccount();
  media = 404;
  assert.equal(await status(() => pub.sendCarousel(carousel(), { userId: owner, role: 'owner', accountId: acc, body }, deps)), 502);
  assert.equal(inits().length, 0);
  assert.equal(calls.filter(c => c.url.startsWith('https://media.test/')).length, 10);
  const r = one('SELECT * FROM publications ORDER BY id DESC LIMIT 1');
  assert.equal(r.status, 'failed');
  assert.match(r.error, /did not serve the slides \(HTTP 404\)/);
  assert.ok(!fs.existsSync(pub.manifestPath(r.public_id)));
});

test('TikTok refuses: the row fails and the post can be sent again', async () => {
  const acc = realAccount();
  const id = carousel();
  init = 'refuse';
  assert.equal(await status(() => pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps)), 502);
  assert.equal(one('SELECT status FROM publications WHERE production_id = ?', id).status, 'failed');
  init = 'ok';
  const again = await pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps);
  assert.equal(again.status, 'processing');
  assert.equal(one('SELECT COUNT(*) n FROM publications WHERE production_id = ?', id).n, 2);
});

test('network error on init: the row is failed and uncertain, blocks a new send until an owner gives it up', async () => {
  const acc = realAccount();
  const id = carousel();
  init = 'network';
  assert.equal(await status(() => pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps)), 'error');
  const r = one('SELECT * FROM publications WHERE production_id = ?', id);
  assert.equal(r.status, 'failed');
  assert.equal(r.uncertain, 1);
  assert.equal(inits().length, 1, 'never retried');
  init = 'ok';
  assert.equal(await status(() => pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps)), 409);
  assert.equal(await status(() => pub.abandon(r.id, { userId: owner, role: 'viewer' })), 403);
  const given = pub.abandon(r.id, { userId: owner, role: 'owner' });
  assert.equal(given.status, 'failed');
  assert.equal(given.uncertain, 0);
  assert.match(given.error, /given up by Owner Person/);
  const sent = await pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps);
  assert.equal(sent.status, 'processing');
});

test('the creator cannot post: no row, no init call', async () => {
  const acc = realAccount();
  const id = carousel();
  creator = 'refuse';
  assert.equal(await status(() => pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps)), 409);
  assert.equal(one('SELECT COUNT(*) n FROM publications WHERE production_id = ?', id).n, 0);
  assert.equal(inits().length, 0);
});

test('a problem in the form is a 400 and makes no row', async () => {
  const acc = realAccount();
  const id = carousel();
  assert.equal(await status(() => pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body: { ...body, consent: undefined } }, deps)), 400);
  assert.equal(one('SELECT COUNT(*) n FROM publications WHERE production_id = ?', id).n, 0);
});

test('no token value leaks into rows, manifests or the ledger', () => {
  const rows = JSON.stringify(all('SELECT * FROM publications'));
  const manifests = fs.existsSync(path.join(UPLOADS, 'pub')) ? fs.readdirSync(path.join(UPLOADS, 'pub')).map(f => fs.readFileSync(path.join(UPLOADS, 'pub', f), 'utf8')).join('') : '';
  const events = ledgerThere ? JSON.stringify(all('SELECT * FROM learning_events')) : '';
  for (const text of [rows, manifests, events]) assert.ok(!text.includes(ACCESS));
});

test('TikTok reports FAILED after the send: the row stays as history and the post can be sent again', async () => {
  const acc = realAccount();
  const id = carousel();
  const first = await pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps);
  const failed = await pub.refresh(first.id);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.fail_reason, 'picture_size_check_failed');
  assert.equal(one('SELECT publish_status FROM productions WHERE id = ?', id).publish_status, 'FAILED');
  assert.equal(pub.liveFor(id), null, 'a failed send blocks nothing');
  const again = await pub.sendCarousel(id, { userId: owner, role: 'owner', accountId: acc, body }, deps);
  assert.equal(again.status, 'processing');
  assert.equal(one('SELECT COUNT(*) n FROM publications WHERE production_id = ?', id).n, 2, 'the failed row is kept');
});

// Last: connectDemo removes the brand's other accounts.
test('demo account: no manifest, no preflight; simulatePost then refresh gives published with the post id', async () => {
  tiktok.connectDemo();
  const acc = one(`SELECT id FROM tiktok_accounts WHERE brand_id = 1 AND mode = 'demo'`).id;
  const before = fs.existsSync(path.join(UPLOADS, 'pub')) ? fs.readdirSync(path.join(UPLOADS, 'pub')).length : 0;
  const row = await pub.sendCarousel(carousel(), { userId: owner, role: 'editor', accountId: acc, body }, deps);
  assert.equal(row.status, 'processing');
  assert.equal(calls.length, 0);
  assert.equal(fs.existsSync(path.join(UPLOADS, 'pub')) ? fs.readdirSync(path.join(UPLOADS, 'pub')).length : 0, before);
  const vid = tiktok.simulatePost(row.publish_id);
  const done = await pub.refresh(row.id);
  assert.equal(done.status, 'published');
  assert.deepEqual(JSON.parse(done.tiktok_post_ids), [String(vid)]);
  assert.equal(one('SELECT publish_status FROM productions WHERE id = ?', row.production_id).publish_status, 'PUBLISH_COMPLETE');
});

test('refresh of a send TikTok never confirmed is a 409', async () => {
  const r = one(`SELECT id FROM publications WHERE publish_id IS NULL LIMIT 1`);
  assert.equal(await status(() => pub.refresh(r.id)), 409);
});
