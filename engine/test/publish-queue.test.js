// The TikTok post queue (lib/publish.js): scheduled posts, several accounts, direct posts. Each test fails if its rule breaks:
// one claim wins, nothing is retried by itself, the sweep gives up stuck and late rows, an unaudited app posts only private,
// a group retry resends only what failed, the media token is made when the post is sent, the time zone is read right.
// TikTok and the media host are a stubbed fetch: nothing leaves the machine.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-publish-queue-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64'),
  PUBLIC_MEDIA_BASE: 'https://media.test', TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test', POSTING_MODE: 'direct',
});
delete process.env.TIKTOK_AUDITED;

const { one, all, run } = await import('../lib/db.js');
const { uploadDir } = await import('../lib/brand-files.js');
const UPLOADS = uploadDir(1);
const pub = await import('../lib/publish.js');

const ACCESS = 'at-queue-secret-value';
const realFetch = globalThis.fetch;
const calls = [];
let initFail = () => null;   // (nth init call) -> null for ok, 'refuse' or 'network'
before(() => {
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    calls.push({ url: u, body: opts.body ? JSON.parse(opts.body) : null });
    if (u.startsWith('https://media.test/')) return new Response('jpg', { status: 200 });
    const ok = data => new Response(JSON.stringify({ data, error: { code: 'ok' } }), { status: 200 });
    if (u.endsWith('/creator_info/query/')) return ok({ creator_nickname: 'Creator', privacy_level_options: ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'], comment_disabled: false });
    if (u.endsWith('/content/init/')) {
      const how = initFail(calls.filter(c => c.url.endsWith('/content/init/')).length);
      if (how === 'network') throw new TypeError('fetch failed');
      if (how === 'refuse') return new Response(JSON.stringify({ error: { code: 'spam_risk_too_many_pending_share', message: 'no' } }), { status: 200 });
      return ok({ publish_id: `v_pub_${crypto.randomBytes(4).toString('hex')}` });
    }
    throw new Error(`unexpected fetch ${u}`);
  };
});
after(() => { globalThis.fetch = realFetch; });
beforeEach(() => { calls.length = 0; initFail = () => null; process.env.POSTING_MODE = 'direct'; delete process.env.TIKTOK_AUDITED; run('UPDATE productions SET publish_at = NULL');
  run(`UPDATE publications /* every brand */ SET status = 'cancelled' WHERE status = 'scheduled'`); });

const owner = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Queue Owner', 'admin', ?)`, crypto.randomUUID()).lastInsertRowid);
const body = { title: 'Three slides', description: 'A caption', privacy_level: 'PUBLIC_TO_EVERYONE', consent: '1' };
const T0 = Date.parse('2026-12-10T10:00:00Z');
const inits = () => calls.filter(c => c.url.endsWith('/content/init/'));
const mints = () => all('SELECT media_token_sha256, media_expires_at FROM publications WHERE media_token_sha256 IS NOT NULL');

function account() {
  const now = Math.floor(Date.now() / 1000);
  return Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES (1, 'real', ?, ?, 'rt-q', ?, ?, 'user.info.basic,video.upload,video.publish')`, `oid-${crypto.randomUUID()}`, ACCESS, now + 10000, now + 100000).lastInsertRowid);
}
function carousel() {
  fs.mkdirSync(UPLOADS, { recursive: true });
  const outputs = [0, 1].map(i => {
    const file = `q-slide-${crypto.randomUUID()}-${i}.jpg`;
    fs.writeFileSync(path.join(UPLOADS, file), 'jpeg');
    return { kind: 'image', file, slide: i + 1 };
  });
  return Number(run(`INSERT INTO productions (brand_id, kind, title, status, outputs) VALUES (1, 'carousel', 'Carousel', 'done', ?)`, JSON.stringify(outputs)).lastInsertRowid);
}
// Schedules a post `min` minutes after T0, with the clock at T0.
const later = (id, accountIds, min = 10, b = body) => pub.schedule(id, { userId: owner, role: 'owner', accountIds, body: b, at: T0 + min * 60000 }, { now: () => T0 });
const rowOf = id => one('SELECT * FROM publications WHERE id = ?', id);

test('atomic claim: two due-post runs at once send a post once', async () => {
  const [row] = await later(carousel(), [account()]);
  const t = T0 + 11 * 60000;
  const [a, b] = await Promise.all([pub.sendDue({ now: () => t }), pub.sendDue({ now: () => t })]);
  assert.equal(inits().length, 1, 'TikTok was asked once');
  assert.equal(a.sent + b.sent, 1);
  assert.equal(rowOf(row.id).status, 'processing');
  assert.equal(pub.claim(row.id, t), false, 'a claimed row cannot be claimed again');
});

test('a TikTok refusal or a network error is never retried by itself; only the network error is uncertain', async () => {
  const [r1] = await later(carousel(), [account()]);
  initFail = () => 'refuse';
  const t = T0 + 11 * 60000;
  await pub.sendDue({ now: () => t });
  await pub.sendDue({ now: () => t + 60000 });
  assert.equal(inits().length, 1, 'one call, no retry on the next run');
  assert.equal(rowOf(r1.id).status, 'failed');
  assert.equal(rowOf(r1.id).uncertain, 0);
  const [r2] = await later(carousel(), [account()]);
  calls.length = 0;
  initFail = () => 'network';
  await pub.sendDue({ now: () => t });
  await pub.sendDue({ now: () => t + 60000 });
  assert.equal(inits().length, 1);
  assert.equal(rowOf(r2.id).status, 'failed');
  assert.equal(rowOf(r2.id).uncertain, 1);
  await assert.rejects(() => pub.retry(r2.id, { role: 'owner' }), /may have reached TikTok/, 'an uncertain row needs a confirm');
  initFail = () => null;
  const again = await pub.retry(r2.id, { role: 'owner', confirm: true });
  assert.equal(again.row.status, 'processing');
});

test('the sweep gives up rows stuck sending (uncertain) and rows scheduled 30 minutes late, and leaves the rest', async () => {
  const acc = account();
  const [stuck] = await later(carousel(), [acc]);
  const [late] = await later(carousel(), [acc], 10);
  const [fresh] = await later(carousel(), [acc], 10);
  const [ontime] = await later(carousel(), [acc], 100);
  run(`UPDATE publications SET status = 'sending', claim_token = 'x', claimed_at = ? WHERE id = ?`, pub.sqlTime(T0 - 46 * 60000), stuck.id);
  run(`UPDATE publications SET scheduled_for = ? WHERE id = ?`, pub.sqlTime(T0 - 31 * 60000), late.id);
  run(`UPDATE publications SET scheduled_for = ? WHERE id = ?`, pub.sqlTime(T0 - 5 * 60000), fresh.id);
  const r = pub.sweep(T0);
  assert.deepEqual(r, { stuck: 1, late: 1 });
  assert.equal(rowOf(stuck.id).status, 'failed');
  assert.equal(rowOf(stuck.id).uncertain, 1);
  assert.equal(rowOf(late.id).status, 'failed');
  assert.equal(rowOf(late.id).uncertain, 0);
  assert.equal(rowOf(fresh.id).status, 'scheduled', '5 minutes late is still sent');
  assert.equal(rowOf(ontime.id).status, 'scheduled');
});

test('until the app is audited a direct post is forced to SELF_ONLY, whatever the form says; audited, the choice stands', async () => {
  const [row] = await later(carousel(), [account()]);
  assert.equal(row.privacy_level, 'SELF_ONLY');
  await pub.sendDue({ now: () => T0 + 11 * 60000 });
  assert.equal(inits()[0].body.post_info.privacy_level, 'SELF_ONLY');
  process.env.TIKTOK_AUDITED = 'on';
  const [open] = await later(carousel(), [account()]);
  assert.equal(open.privacy_level, 'PUBLIC_TO_EVERYONE');
  delete process.env.TIKTOK_AUDITED;
});

test('a group retry sends only the rows that failed', async () => {
  const [a, b, c] = [account(), account(), account()];
  const id = carousel();
  const rows = await later(id, [a, b, c]);
  assert.equal(new Set(rows.map(r => r.group_id)).size, 1, 'one group id');
  initFail = n => (n === 2 ? 'refuse' : null);
  await pub.sendDue({ now: () => T0 + 11 * 60000 });
  const status = () => rows.map(r => rowOf(r.id).status).sort();
  assert.deepEqual(status(), ['failed', 'processing', 'processing']);
  calls.length = 0;
  initFail = () => null;
  const g = await pub.retryGroup(rows[0].group_id, { role: 'owner' });
  assert.equal(inits().length, 1, 'one call, for the failed row');
  assert.equal(g.rows.filter(r => r.status === 'processing').length, 1);
  assert.deepEqual(status(), ['processing', 'processing', 'processing']);
});

test('the public media token is made when the post is sent, not when it is scheduled', async () => {
  const before = mints().length;
  const [row] = await later(carousel(), [account()]);
  assert.equal(rowOf(row.id).media_token_sha256, null);
  assert.equal(mints().length, before, 'nothing minted at schedule time');
  assert.equal(fs.existsSync(pub.manifestPath(row.public_id)), false, 'no manifest at schedule time');
  const t = T0 + 11 * 60000;
  await pub.sendDue({ now: () => t });
  const sent = rowOf(row.id);
  assert.match(sent.media_token_sha256, /^[0-9a-f]{64}$/);
  assert.equal(fs.existsSync(pub.manifestPath(row.public_id)), true);
  assert.equal(Date.parse(sent.media_expires_at), t + pub.MEDIA_TTL_MS, 'the 2 hours start at the send');
});

test('a scheduled time is read in the brand time zone, daylight saving included', () => {
  assert.equal(pub.zonedToUtc('2026-12-10T10:00', 'Europe/Bucharest'), Date.parse('2026-12-10T08:00:00Z'));
  assert.equal(pub.zonedToUtc('2026-07-10T10:00', 'Europe/Bucharest'), Date.parse('2026-07-10T07:00:00Z'));
  assert.equal(pub.zonedToUtc('2026-12-10T10:00', 'UTC'), Date.parse('2026-12-10T10:00:00Z'));
  assert.ok(Number.isNaN(pub.zonedToUtc('tomorrow', 'UTC')));
});

test('cancel and reschedule work only while scheduled; a cancelled post is never sent', async () => {
  const [row] = await later(carousel(), [account()]);
  assert.equal(pub.reschedule(row.id, T0 + 50 * 60000, { role: 'owner' }, { now: () => T0 }).scheduled_for, pub.sqlTime(T0 + 50 * 60000));
  assert.throws(() => pub.reschedule(row.id, T0 + 5000, { role: 'owner' }, { now: () => T0 }), /at least a minute/);
  assert.throws(() => pub.cancel(row.id, { role: 'viewer' }), /owner or an editor/);
  assert.equal(pub.cancel(row.id, { role: 'editor' }).status, 'cancelled');
  await pub.sendDue({ now: () => T0 + 60 * 60000 });
  assert.equal(inits().length, 0);
  assert.throws(() => pub.cancel(row.id, { role: 'owner' }), /not waiting/);
});
