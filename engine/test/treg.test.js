// Every post of our accounts and its numbers through treg (lib/treg.js): a profile and a page of posts per account, written
// the way the account files are (lib/stats-import.js). treg is faked here: the answers have the shape of its catalogue's
// examples (tikhub.tiktok.user.profile, .user.videos, tikhub.instagram.user.profile, .user.posts). Nothing is sent, nothing paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-treg-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_ACCOUNTS_DIR: path.join(dir, 'accounts'),
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', TREG_TOKEN: '', TREG_BASE_URL: 'https://treg.test', TREG_MONTHLY_USD: '1',
});

const treg = await import('../lib/treg.js');
const social = await import('../lib/social-accounts.js');
const numbers = await import('../lib/account-numbers.js');
const { createApp } = await import('../server.js');
const { one, all, run, today } = await import('../lib/db.js');

// The fake treg: what each endpoint answers, and every call it got.
const HOUR = 3600e3;
let n = 0;
const idAt = hours => String((BigInt(Math.floor((Date.now() - hours * HOUR) / 1000)) << 32n) | BigInt(8192 + ++n));
const secs = hours => Math.floor((Date.now() - hours * HOUR) / 1000);
const tt = { followers: 120, videos: [] };
const ig = { followers: 45, items: [] };
const calls = [];
const answer = (body, { status = 200, cost = 1000 } = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-treg-cost-micro': String(cost) } });
async function fakeTreg(url, init = {}) {
  const u = new URL(url);
  calls.push({ endpoint: u.pathname.replace('/call/', ''), query: Object.fromEntries(u.searchParams), headers: init.headers });
  switch (u.pathname) {
    case '/call/tikhub.tiktok.user.profile':
      return answer({ code: 200, data: { userInfo: { user: { uniqueId: u.searchParams.get('uniqueId'), secUid: 'SEC-1' }, stats: { followerCount: tt.followers } } } });
    case '/call/tikhub.tiktok.user.videos':
      return answer({ code: 200, data: { itemList: tt.videos, hasMore: false, cursor: '0' } });
    case '/call/tikhub.instagram.user.profile':
      return answer({ code: 200, data: { data: { user: { id: '777', username: u.searchParams.get('username'), edge_followed_by: { count: ig.followers } } }, status: 'ok' } });
    case '/call/tikhub.instagram.user.posts':
      return answer({ code: 200, data: { items: ig.items, more_available: false } });
    case '/call/tikhub.broke':
      return answer({ detail: { error: 'insufficient_balance', topup_url: 'https://treg.to/topup' } }, { status: 402, cost: 0 });
    default: return answer({ detail: 'unknown' }, { status: 404, cost: 0 });
  }
}
const video = (id, views, { likes = 1, hours = 2 } = {}) => ({ id, desc: `post ${id.slice(-3)} #feedme`, createTime: secs(hours), video: { duration: 9 },
  music: { title: 'original sound' }, stats: { playCount: views, diggCount: likes, commentCount: 0, shareCount: 1, collectCount: 2 } });
const reel = (code, views, likes) => ({ code, taken_at: secs(3), product_type: 'clips', media_type: 2, video_duration: 7.5, play_count: views, like_count: likes,
  comment_count: 1, caption: { text: `reel ${code}` } });

let server, base, cookie, realFetch;
before(async () => {
  realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => (String(url).startsWith('https://treg.test/') ? fakeTreg(url, init) : realFetch(url, init));
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { globalThis.fetch = realFetch; server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
const post = async u => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie } });

let tiktokId, igId;
test('without a token nothing is called, and the Accounts page says how to set it up', async () => {
  tiktokId = social.add({ name: 'FMPT2', platform: 'tiktok', handle: 'feedmeplzthanks2' });
  igId = social.add({ name: 'FeedMe IG', platform: 'instagram', handle: 'feedmeplzthanks_' });
  social.add({ name: 'No handle yet', platform: 'tiktok' });
  assert.equal(treg.configured(), false);
  await assert.rejects(treg.syncAll(), /TREG_TOKEN is missing/);
  const page = await get('/to-post/accounts');
  assert.match(page, /Live from TikTok and Instagram/);
  assert.match(page, /Not set up yet/);
  assert.match(page, /wrangler secret put TREG_TOKEN/);
  assert.equal(calls.length, 0);
});

test('a call sends the token, keeps what treg charged, and says what to do when the balance is empty', async () => {
  process.env.TREG_TOKEN = 'team-token';
  const body = await treg.call('tikhub.tiktok.user.profile', { uniqueId: 'tiktok', cursor: null });
  assert.equal(body.data.userInfo.user.secUid, 'SEC-1');
  const c = calls.at(-1);
  assert.equal(c.headers['X-Treg-Token'], 'team-token');
  assert.deepEqual(c.query, { uniqueId: 'tiktok' });
  assert.equal(one('SELECT cost_micro FROM treg_calls ORDER BY id DESC LIMIT 1').cost_micro, 1000);
  await assert.rejects(treg.call('tikhub.broke'), /balance is empty: top up at https:\/\/treg\.to\/topup/);
  assert.match(one('SELECT error FROM treg_calls ORDER BY id DESC LIMIT 1').error, /balance is empty/);
  run('DELETE FROM treg_calls');
});

test('a TikTok and an Instagram account come in: their posts as pieces made outside Vetto, their numbers, their followers', async () => {
  const [a, b] = [idAt(5), idAt(2)];
  tt.videos = [video(b, 900, { likes: 40 }), video(a, 300, { hours: 5 })];
  ig.items = [reel('DfK4vvGxbJT', 1200, 33), { code: 'DfPhoto01', taken_at: secs(30), media_type: 1, like_count: 8, comment_count: 0, caption: null }];
  calls.length = 0;
  // each read is a moment: the two reads here are made two minutes and one minute ago
  const r = await treg.syncAll({ now: new Date(Date.now() - 120_000) });
  assert.deepEqual(r.errors, []);
  assert.equal(r.accounts, 2);
  assert.equal(r.pieces, 4);
  assert.equal(r.moved, 0);
  assert.equal(r.usd, 0.004);
  // 2 calls per account; the account with no handle is not read
  assert.deepEqual(calls.map(c => c.endpoint), ['tikhub.tiktok.user.profile', 'tikhub.tiktok.user.videos', 'tikhub.instagram.user.profile', 'tikhub.instagram.user.posts']);
  assert.equal(calls[1].query.secUid, 'SEC-1');
  assert.equal(calls[3].query.user_id, '777');

  const p = one(`SELECT p.*, m.url, m.platform, m.account_id AS posted_on FROM productions p JOIN manual_posts m ON m.production_id = p.id WHERE m.post_id = ?`, b);
  assert.equal(p.upload_source, 'outside');
  assert.equal(p.account_id, tiktokId);
  assert.equal(p.posted_on, tiktokId);
  assert.equal(p.url, `https://www.tiktok.com/@feedmeplzthanks2/video/${b}`);
  const s = one('SELECT * FROM metric_snapshots WHERE production_id = ?', p.id);
  assert.deepEqual([s.source, s.views, s.likes, s.comments, s.shares, s.saves], ['import:tiktok', 900, 40, 0, 1, 2]);

  const r1 = one(`SELECT m.url, s.views, s.likes, s.source FROM manual_posts m JOIN metric_snapshots s ON s.production_id = m.production_id WHERE m.post_id = 'DfK4vvGxbJT'`);
  assert.deepEqual({ ...r1 }, { url: 'https://www.instagram.com/reel/DfK4vvGxbJT/', views: 1200, likes: 33, source: 'import:instagram' });
  const photo = one(`SELECT m.url, s.views FROM manual_posts m JOIN metric_snapshots s ON s.production_id = m.production_id WHERE m.post_id = 'DfPhoto01'`);
  assert.deepEqual({ ...photo }, { url: 'https://www.instagram.com/p/DfPhoto01/', views: null });

  assert.equal(numbers.get(tiktokId, today()).followers, 120);
  assert.equal(numbers.get(igId, today()).followers, 45);
  assert.ok(one('SELECT treg_synced_at FROM social_accounts WHERE id = ?', tiktokId).treg_synced_at);
});

test('the next read adds numbers only for the posts that moved, and a post that went up since', async () => {
  const before = all('SELECT COUNT(*) AS c FROM metric_snapshots')[0].c;
  const pieces = one('SELECT COUNT(*) AS c FROM manual_posts').c;
  tt.videos[0].stats.playCount = 1500;
  tt.videos.unshift(video(idAt(0.2), 50));
  tt.followers = 130;
  const later = new Date(Date.now() - 60_000);
  calls.length = 0;
  const r = await treg.syncAll({ now: later });
  assert.deepEqual(r.errors, []);
  assert.equal(r.pieces, 1);
  assert.equal(r.moved, 1, 'the one that moved; the rest are the same');
  assert.equal(one('SELECT COUNT(*) AS c FROM metric_snapshots').c, before + 2);
  assert.equal(one('SELECT COUNT(*) AS c FROM manual_posts').c, pieces + 1);
  // after the first read, one page only
  assert.equal(calls.filter(c => c.endpoint.endsWith('.videos')).length, 1);
  assert.equal(numbers.get(tiktokId, today(later)).followers, 130);

  const latest = treg.latestPosts();
  assert.equal(latest.length, 5);
  const moved = latest.find(x => x.views === 1500);
  assert.equal(moved.viewsBefore, 900);
  assert.equal(moved.account, 'FMPT2');
});

test('the Accounts page shows the live card, and Read now reads every account', async () => {
  const page = await get('/to-post/accounts');
  assert.match(page, /Latest posts/);
  assert.match(page, /\+600/);
  assert.match(page, /This month 0\.0\d of 1 USD/);
  const r = await post('/to-post/accounts/treg');
  assert.equal(r.status, 302);
  assert.match(decodeURIComponent(r.headers.get('location')), /ok=Read 2 accounts: 0 new posts, 0 with newer numbers/);
});

test('an account treg cannot read is said on its row, and the others are still read', async () => {
  const bad = social.add({ name: 'Gone', platform: 'tiktok', handle: 'gone.account' });
  const realProfile = fakeTreg;
  globalThis.fetch = (url, init) => (String(url).includes('uniqueId=gone.account') ? Promise.resolve(answer({ data: {} }))
    : String(url).startsWith('https://treg.test/') ? realProfile(url, init) : realFetch(url, init));
  const r = await treg.syncAll();
  assert.equal(r.accounts, 2);
  assert.match(r.errors.join(), /Gone: @gone.account was not found on TikTok/);
  assert.match(one('SELECT treg_error FROM social_accounts WHERE id = ?', bad).treg_error, /not found/);
  social.archive(bad);
});

test('the month cap stops a read before any call', async () => {
  run(`INSERT INTO treg_calls (endpoint, cost_micro) VALUES ('tikhub.tiktok.user.profile', 1000000)`);
  calls.length = 0;
  await assert.rejects(treg.syncAll(), /cap is reached/);
  assert.equal(calls.length, 0);
});

test('the rows read from treg: dates in local time, photo posts, missing counts left empty', () => {
  const row = treg.tiktokRow({ id: '7696623578602573089', createTime: 1791155592, imagePost: { images: [] }, stats: { playCount: 10 } }, 'hongryroyalty');
  assert.equal(row.url, 'https://www.tiktok.com/@hongryroyalty/photo/7696623578602573089');
  assert.equal(row.likes, '');
  assert.equal(row.views, '10');
  assert.match(row.date, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(treg.tiktokProfile({ data: {} }), null);
  assert.deepEqual(treg.instagramProfile({ data: { data: { user: { id: '9', edge_followed_by: { count: 3 } } } } }), { followers: 3, listId: '9' });
});
