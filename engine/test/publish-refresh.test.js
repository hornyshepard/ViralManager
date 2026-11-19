// The 6-hour refresh of open TikTok inbox sends (lib/publish.js refreshOpen): a published post is linked to its piece,
// a failing status check does not stop the others, stale manifests go, and the scheduler asks before it pulls numbers.
// A demo TikTok account: nothing leaves the machine.
import './as-feedme.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-publish-refresh-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64'),
  PUBLIC_MEDIA_BASE: 'https://media.test', TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test', POSTING_MODE: 'inbox',
});

const { one, run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const tiktok = await import('../lib/tiktok.js');
const pub = await import('../lib/publish.js');
const { pullAllMetrics } = await import('../lib/scheduler.js');

tiktok.connectDemo();
const acc = one(`SELECT id FROM tiktok_accounts WHERE brand_id = 1 AND mode = 'demo'`).id;
const body = { title: 'Three slides', description: 'A caption', privacy_level: 'SELF_ONLY', consent: '1' };
beforeEach(() => { process.env.POSTING_MODE = 'inbox'; run(`UPDATE publications SET status = 'failed' WHERE status != 'failed'`); });

function carousel() {
  fs.mkdirSync(UPLOADS, { recursive: true });
  const outputs = [1, 2].map(n => {
    const file = `refresh-${crypto.randomUUID()}.jpg`;
    fs.writeFileSync(path.join(UPLOADS, file), 'jpeg');
    return { kind: 'image', file, slide: n };
  });
  return Number(run(`INSERT INTO productions (brand_id, kind, title, status, outputs) VALUES (1, 'carousel', 'Carousel', 'done', ?)`, JSON.stringify(outputs)).lastInsertRowid);
}
const send = id => pub.sendCarousel(id, { userId: null, role: 'owner', accountId: acc, body }, { sleep: async () => {} });

test('a send TikTok published: the row is published and the post is linked to the piece, with its first numbers', async () => {
  const id = carousel();
  const row = await send(id);
  const vid = tiktok.simulatePost(row.publish_id);
  const r = await pub.refreshOpen();
  assert.equal(r.checked, 1);
  assert.equal(r.linked, 1);
  assert.equal(one('SELECT status FROM publications WHERE id = ?', row.id).status, 'published');
  assert.equal(one('SELECT tiktok_video_id FROM productions WHERE id = ?', id).tiktok_video_id, String(vid));
  assert.ok(one('SELECT id FROM metric_snapshots WHERE production_id = ?', id), 'link pulled its first numbers');
  assert.equal((await pub.refreshOpen()).checked, 0, 'a published send is not asked again');
});

test('an expired or closed send loses its manifest; a live one keeps it', async () => {
  const mk = (status, expires) => {
    const publicId = `pub_${crypto.randomBytes(8).toString('hex')}`;
    run(`INSERT INTO publications (brand_id, public_id, production_id, tiktok_account_id, mode, status, title, description, is_aigc, declaration, slide_count, media_expires_at)
         VALUES (1, ?, ?, ?, 'real', ?, 't', 'd', 0, 'x', 2, ?)`, publicId, carousel(), acc, status, expires);
    fs.mkdirSync(path.dirname(pub.manifestPath(publicId)), { recursive: true });
    fs.writeFileSync(pub.manifestPath(publicId), '{}');
    return publicId;
  };
  const expired = mk('sending', new Date(Date.now() - 1000).toISOString());
  const closed = mk('failed', new Date(Date.now() + 3600000).toISOString());
  const live = mk('sending', new Date(Date.now() + 3600000).toISOString());
  const r = await pub.refreshOpen();
  assert.ok(r.cleaned >= 2);
  assert.ok(!fs.existsSync(pub.manifestPath(expired)));
  assert.ok(!fs.existsSync(pub.manifestPath(closed)));
  assert.ok(fs.existsSync(pub.manifestPath(live)));
  run(`UPDATE publications SET status = 'failed' WHERE public_id = ?`, live);
});

test('one status check failing does not stop the next', async () => {
  const a = await send(carousel());
  const b = await send(carousel());
  const seen = [];
  const r = await pub.refreshOpen({}, { refresh: async id => { seen.push(id); if (id === a.id) throw new Error('TikTok is down'); return pub.publicationById(id); } });
  assert.deepEqual(seen, [a.id, b.id]);
  assert.equal(r.checked, 1);
});

test('posting off: nothing is checked', async () => {
  await send(carousel());
  delete process.env.POSTING_MODE;
  assert.deepEqual(await pub.refreshOpen(), { checked: 0, linked: 0, cleaned: 0 });
});

test('the 6-hour pull asks about the inbox sends before it pulls the posts', async () => {
  const order = [];
  await pullAllMetrics({ refreshOpen: async () => { order.push('refreshOpen'); return { linked: 0 }; }, pullAll: async () => { order.push('pullAll'); return 0; } });
  assert.deepEqual(order, ['refreshOpen', 'pullAll']);
});
