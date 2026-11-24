// Several TikTok accounts at once (lib/tiktok-accounts.js): the FeedMe account and a person's own, side by side. Each
// draft goes to the account picked and remembers who sent it; a post belongs to the account it is on and is read with
// that account's token; one account failing does not stop the others. Real mode against a simulated TikTok API: no
// network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-accounts-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test', PUBLIC_BASE_URL: 'http://localhost:0',
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});

const tiktok = await import('../lib/tiktok.js');
const accounts = await import('../lib/tiktok-accounts.js');
const posted = await import('../lib/posted.js');
const production = await import('../lib/production.js');
const scheduler = await import('../lib/scheduler.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)

// The simulated TikTok: two creators, each with a token and their own posts. `down` makes one token fail.
const people = {
  code_feedme: { open_id: 'oid-feedme', token: 'at-feedme', name: 'FeedMe' },
  code_dumitru: { open_id: 'oid-dumitru', token: 'at-dumitru', name: 'aproapecineva' },
};
const postsOf = { 'at-feedme': ['7400000000000000001', '7400000000000000003'], 'at-dumitru': ['7400000000000000002'] };
const draftsOf = { 'at-feedme': new Set(), 'at-dumitru': new Set() };
const seen = [];
let down = null;
const bearer = h => String(h?.Authorization || '').replace(/^Bearer /, '');
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!u.startsWith('https://open.tiktokapis.com/') && !u.startsWith('https://upload.example.test/')) return realFetch(url, opts);
  const tok = bearer(opts.headers);
  seen.push({ url: u, token: tok });
  const ok = data => new Response(JSON.stringify({ data, error: { code: 'ok', message: '' } }), { headers: { 'content-type': 'application/json' } });
  const bad = (status, code) => new Response(JSON.stringify({ error: { code, message: code, log_id: 'L1' } }), { status, headers: { 'content-type': 'application/json' } });
  if (u.includes('/v2/oauth/token/')) {
    const p = people[new URLSearchParams(String(opts.body)).get('code')];
    return new Response(JSON.stringify({ access_token: p.token, refresh_token: `rt-${p.open_id}`, open_id: p.open_id, scope: 'user.info.basic,video.list,video.upload', expires_in: 86400, refresh_expires_in: 31536000 }));
  }
  if (u.includes('/v2/oauth/revoke/')) return ok({});
  if (tok === down) return bad(401, 'access_token_invalid');
  if (u.includes('/v2/user/info/')) {
    const p = Object.values(people).find(x => x.token === tok);
    return ok({ user: { open_id: p.open_id, display_name: p.name, avatar_url: '' } });
  }
  const video = id => ({ id, share_url: `https://www.tiktok.com/@x/video/${id}`, view_count: Number(id.slice(-1)) * 100, like_count: 1, comment_count: 1, share_count: 2 });
  if (u.includes('/v2/video/query/')) return ok({ videos: JSON.parse(opts.body).filters.video_ids.filter(id => postsOf[tok]?.includes(id)).map(video) });
  if (u.includes('/v2/video/list/')) return ok({ videos: (postsOf[tok] || []).map(video) });
  if (u.includes('/v2/post/publish/inbox/video/init/')) {
    const id = `v_inbox_${tok}_${draftsOf[tok].size + 1}`;
    draftsOf[tok].add(id);
    return ok({ publish_id: id, upload_url: 'https://upload.example.test/u' });
  }
  if (u.startsWith('https://upload.example.test/')) return new Response('', { status: 201 });
  if (u.includes('/v2/post/publish/status/fetch/')) {
    const id = JSON.parse(opts.body).publish_id;
    return draftsOf[tok]?.has(id) ? ok({ status: 'SEND_TO_USER_INBOX' }) : bad(400, 'invalid_publish_id');
  }
  throw new Error(`unexpected TikTok call ${u}`);
};

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); globalThis.fetch = realFetch; fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 2) => (await realFetch(base + u, { headers: { cookie: cookies[uid] } })).text();
const post = (u, body = {}, uid = 2) => realFetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const finished = title => {
  const file = `acct-test-${Math.random().toString(16).slice(2)}.mp4`;
  fs.writeFileSync(path.join(UPLOADS, file), Buffer.alloc(2000, 1));
  return Number(run(`INSERT INTO productions (brand_id, kind, upload_kind, title, status, duration, outputs) VALUES (1, 'upload', 'video', ?, 'done', 1, ?)`,
    title, JSON.stringify([{ kind: 'video', file, label: 'Video 9:16', mime: 'video/mp4' }])).lastInsertRowid);
};

let feedme, mine;
test('two accounts connect side by side; a real one replaces the demo; the same account again only renews its row', async () => {
  tiktok.connectDemo();
  feedme = await tiktok.exchangeCode('code_feedme', { userId: 2 });
  assert.equal(feedme.display_name, 'FeedMe');
  assert.equal(feedme.added_by, 2, 'who connected it');
  assert.equal(all(`SELECT id FROM tiktok_accounts WHERE mode = 'demo'`).length, 0, 'the demo account is gone');
  mine = await tiktok.exchangeCode('code_dumitru', { userId: 1 });
  assert.deepEqual(tiktok.accounts().map(a => a.display_name), ['FeedMe', 'aproapecineva']);
  assert.equal(tiktok.account().id, feedme.id, 'the first connected is the default');
  const again = await tiktok.exchangeCode('code_feedme', { userId: 1 });
  assert.equal(again.id, feedme.id, 'no second row for the same TikTok user');
  assert.equal(tiktok.accounts().length, 2);
  assert.equal(again.added_by, 1);

  const page = await get('/connect');
  assert.match(page, /<b>FeedMe<\/b>/);
  assert.match(page, /<b>aproapecineva<\/b>/);
  assert.match(page, /Connect another account/);
  assert.doesNotMatch(page, /Connect a demo account/);
});

test('a draft goes to the account picked, with who sent it; the next form picks that account again', async () => {
  const id = finished('Group chat');
  let page = await get(`/productions/${id}`, 1);
  assert.match(page, /<select name="account"><option value="\d+" selected>FeedMe<\/option><option value="\d+" >aproapecineva<\/option><\/select>/, 'first connected by default');
  seen.length = 0;
  assert.equal(msg(await post(`/productions/${id}/tiktok`, { account: mine.id }, 1)), 'Sent to aproapecineva. Check the notification in TikTok (inbox).');
  assert.equal(seen.find(c => c.url.includes('/inbox/video/init/')).token, 'at-dumitru', 'uploaded with that account\'s token');
  const p = production.get(id);
  assert.equal(p.tiktok_account_id, mine.id);
  assert.equal(p.publish_by, 1);
  assert.ok(p.publish_at);
  page = await get(`/productions/${id}`, 1);
  assert.match(page, /status: <b>PROCESSING_UPLOAD<\/b> · to aproapecineva · sent by Dumitru, /);
  assert.match(msg(await post(`/productions/${id}/tiktok/status`, {}, 1)), /SEND_TO_USER_INBOX/);
  assert.equal(seen.at(-1).token, 'at-dumitru', 'the status is asked of the account the draft went to');

  const next = finished('Next one');
  assert.match(await get(`/productions/${next}`, 1), /<option value="\d+" selected>aproapecineva<\/option>/, 'Dumitru\'s last account');
  assert.match(await get(`/productions/${next}`, 2), /<option value="\d+" selected>FeedMe<\/option>/, 'Alina has not sent one: the first');
  assert.match(msg(await post(`/productions/${next}/tiktok`, { account: 9999 }, 2)), /no longer connected/);
});

test('a draft from before accounts were kept finds its account by its status', async () => {
  const id = finished('Old draft');
  draftsOf['at-feedme'].add('v_inbox_old');
  run(`UPDATE productions SET publish_id = 'v_inbox_old', publish_status = 'SEND_TO_USER_INBOX' WHERE id = ?`, id);
  assert.match(await get('/connect'), /Sent before accounts were kept[\s\S]*Old draft · draft · SEND_TO_USER_INBOX/);
  assert.match(msg(await post(`/productions/${id}/tiktok/status`)), /SEND_TO_USER_INBOX/);
  assert.equal(production.get(id).tiktok_account_id, feedme.id);

  const lost = finished('Lost draft');
  run(`UPDATE productions SET publish_id = 'v_inbox_elsewhere' WHERE id = ?`, lost);
  assert.match(msg(await post(`/productions/${lost}/tiktok/status`)), /None of the connected TikTok accounts knows this draft/);
});

test('a post belongs to the account it is on; each account is read with its own token; one failing does not stop the other', async () => {
  const a = finished('On FeedMe'), b = finished('On my account');
  run('UPDATE productions SET tiktok_account_id = ? WHERE id = ?', mine.id, a);   // its draft went to the other account
  assert.match(msg(await post(`/productions/${a}/tiktok/link`, { url: 'https://www.tiktok.com/@feedmeplzthanks/video/7400000000000000001' })), /Linked\. The first numbers were pulled/);
  assert.equal(production.get(a).tiktok_account_id, feedme.id, 'the post is on FeedMe');
  assert.match(msg(await post(`/productions/${b}/tiktok/link`, { url: 'https://www.tiktok.com/@aproapecineva/video/7400000000000000002' })), /Linked/);
  assert.equal(production.get(b).tiktok_account_id, mine.id);
  const nowhere = finished('Nowhere');
  assert.match(msg(await post(`/productions/${nowhere}/tiktok/link`, { url: 'https://www.tiktok.com/@x/video/7499999999999999999' })), /not on a connected TikTok account/);

  seen.length = 0;
  assert.equal(await posted.pullAll(), 2);
  const queries = seen.filter(c => c.url.includes('/v2/video/query/'));
  assert.deepEqual(queries.map(c => c.token).sort(), ['at-dumitru', 'at-feedme']);
  assert.equal(posted.latest(a).views, 100);
  assert.equal(posted.latest(b).views, 200);

  down = 'at-feedme';
  const before = all('SELECT id FROM metric_snapshots WHERE production_id = ?', b).length;
  await assert.rejects(posted.pullAll(), e => /^FeedMe: TikTok: access_token_invalid/.test(e.message) && e.saved === 1);
  assert.equal(all('SELECT id FROM metric_snapshots WHERE production_id = ?', b).length, before + 1, 'the other account was still read');
  run(`DELETE FROM settings WHERE key IN ('last_metrics_pull', 'last_metrics_error')`);
  run(`DELETE FROM brand_settings WHERE brand_id = 1 AND key IN ('last_metrics_pull', 'last_metrics_error')`);
  await scheduler.tick(new Date());
  // the brand's own record of its last pull (lib/scheduler.js, brand_settings)
  assert.match(one(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = 'last_metrics_error'`).value, /FeedMe: TikTok: access_token_invalid/);
  down = null;

  const page = await get('/connect');
  const card = name => page.match(new RegExp(`<b>${name}</b>[\\s\\S]*?</section>`))[0];
  assert.match(card('FeedMe'), new RegExp(`Production #${a}</a> On FeedMe · <a href="https://www.tiktok.com/@x/video/7400000000000000001"[^>]*>posted</a> · 100 views`));
  assert.doesNotMatch(card('FeedMe'), /On my account/);
  assert.match(card('aproapecineva'), /On my account · <a [^>]*>posted<\/a> · 200 views/);
  assert.match(card('aproapecineva'), /Group chat · draft · SEND_TO_USER_INBOX · sent by Dumitru, /);
  assert.match(await get(`/productions/${a}`), /Posted: <a [^>]*>7400000000000000001<\/a>\s+on FeedMe · 100 views/);
});

test('disconnecting one account keeps the other; its pieces name it; connecting it again picks them up', async () => {
  const onMine = one('SELECT id FROM productions WHERE tiktok_account_id = ? AND tiktok_video_id IS NOT NULL', mine.id).id;
  assert.match(msg(await post('/connect/disconnect', { account: mine.id }, 1)), /aproapecineva disconnected/);
  assert.deepEqual(tiktok.accounts().map(a => a.display_name), ['FeedMe']);
  const row = tiktok.knownAccount(mine.id);
  assert.equal(row.access_token, null);
  assert.ok(row.disconnected_at);
  assert.match(await get(`/productions/${onMine}`), /on aproapecineva \(disconnected\)/);
  assert.match(msg(await post(`/productions/${onMine}/tiktok/pull`)), /Connect that account again/);
  assert.equal(await posted.pullAll(), 1, 'only the connected account is read');
  assert.match(await get(`/productions/${finished('One more')}`), /<input type="hidden" name="account" value="\d+"><span class="small">To <b>FeedMe<\/b><\/span>/, 'one account: no choice');

  const back = await tiktok.exchangeCode('code_dumitru', { userId: 1 });
  assert.equal(back.id, mine.id, 'the same row again');
  assert.match(msg(await post(`/productions/${onMine}/tiktok/pull`)), /Numbers updated/);
  assert.equal(seen.at(-1).token, 'at-dumitru');
});
