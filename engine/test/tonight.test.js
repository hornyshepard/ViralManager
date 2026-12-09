// Tonight's numbers, the Numbers tab of Posting (routes/posting.js /to-post/tonight, lib/account-numbers.js): Views,
// Likes and Shares of the posts typed by hand, Followers, Link clicks and Vouchers of each account for the day, and the
// app's downloads of the day, on one page with one Save. A number that cannot be read saves nothing at all. TikTok runs
// in demo mode: no network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tonight-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const social = await import('../lib/social-accounts.js');
const posted = await import('../lib/posted.js');
const numbers = await import('../lib/account-numbers.js');
const downloads = await import('../lib/downloads.js');
const { dayRanges } = await import('../routes/posting.js');
const tiktok = await import('../lib/tiktok.js');
const { createApp } = await import('../server.js');
const { one, all, run, today } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const make = cols => Number(run(`INSERT INTO productions (brand_id, kind, status, title, outputs, finished_at) VALUES (1, ?, 'done', ?, ?, '2026-10-05 10:00:00')`,
  cols.kind, cols.title, JSON.stringify([{ kind: 'image', file: `${cols.title}.jpg`, label: 'One', mime: 'image/jpeg', ratio: '9:16', slide: 1 }])).lastInsertRowid);

let meme, alina, memePost, igPost;
before(async () => {
  tiktok.connectDemo();
  meme = social.add({ name: 'Meme', daily_target: '3' });
  alina = social.add({ name: 'Alina', platform: 'instagram', handle: 'alina.eats' });
  memePost = make({ kind: 'static', title: 'meme-static' });
  igPost = make({ kind: 'carousel', title: 'ig-carousel' });
  await posted.markPosted(memePost, 'https://www.tiktok.com/@meme.food/photo/7412345678901233001', { accountId: meme });
  await posted.markPosted(igPost, 'https://www.instagram.com/p/TONIGHT1/', { accountId: alina, numbers: { views: '300' } });
});

test('the page: each post typed by hand with its last numbers in grey, then each account for the day', async () => {
  const page = await get('/to-post/tonight');
  assert.match(page, /<h1[^>]*>Numbers<\/h1>/);
  assert.match(page, /<a href="\/to-post\/tonight" aria-current="page">Numbers<\/a>/, 'the Numbers tab of Posting');
  assert.match(page, new RegExp(`name="post-${memePost}-tiktok-views"`));
  assert.match(page, new RegExp(`name="post-${igPost}-instagram-views"[^>]*placeholder="300"`), 'the last number in grey');
  assert.match(page, /Meme · TikTok · posted /);
  assert.match(page, new RegExp(`<h2>Tonight · ${new Date(`${today()}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</h2>`));
  assert.match(page, /<span>Followers <small>total<\/small><\/span>/, 'what each number counts');
  assert.match(page, /<span>Link clicks <small>today<\/small><\/span>/);
  // the downloads have one place to type them, Downloads (M11, 9 Dec 2026): Numbers says where they stand and links there
  assert.doesNotMatch(page, /name="app_downloads"|name="app_vouchers"/);
  assert.match(page, /id="goal-number"[\s\S]*?<b>Downloads<\/b>[\s\S]*?<a class="button" href="\/downloads#type">Type the number<\/a>/);
  assert.match(page, /<h2 id="dl-h">Downloads this month<\/h2>/);
  assert.equal([...page.matchAll(/<button class="primary">/g)].length, 1, 'one Spectrum button on Numbers: Save');
  assert.match(page, new RegExp(`name="acct-${meme}-followers"`));
  assert.match(page, new RegExp(`name="acct-${alina}-link_clicks"`));
  assert.match(page, /@alina\.eats · Instagram · nothing typed yet/);
  assert.match(page, new RegExp(`<input type="date" name="day" value="${today()}"`));
  assert.match(await get('/to-post/posted'), /<a href="\/to-post\/tonight" >Numbers<\/a>/, 'one click from Posted, in Signal');
});

test('one Save: the posts\' numbers and the accounts\' day; empty fields save nothing', async () => {
  const r = await post('/to-post/tonight', {
    day: today(), [`post-${memePost}-tiktok-views`]: '1.2K', [`post-${memePost}-tiktok-shares`]: '14', [`post-${igPost}-instagram-views`]: '',
    [`acct-${meme}-followers`]: '87', [`acct-${meme}-link_clicks`]: '5', [`acct-${meme}-vouchers`]: '',
  });
  assert.match(msg(r), /Saved: 1 post and 1 account\./);
  const m = posted.latest(memePost, 'tiktok');
  assert.deepEqual([m.source, m.views, m.likes, m.shares], ['typed:tiktok', 1200, null, 14]);
  assert.equal(posted.latest(igPost, 'instagram').views, 300, 'an empty row adds nothing');
  const d = numbers.get(meme, today());
  assert.deepEqual([d.followers, d.link_clicks, d.vouchers, d.entered_by], [87, 5, null, 2]);
  assert.equal(numbers.get(alina, today()), null, 'an account left empty has no day');

  // The day typed is in the fields when the page opens again, and the post's numbers are the new grey hints.
  const page = await get('/to-post/tonight');
  assert.match(page, new RegExp(`name="acct-${meme}-followers" inputmode="numeric" maxlength="12" value="87"`));
  assert.match(page, new RegExp(`name="post-${memePost}-tiktok-views"[^>]*placeholder="1,200"`));
  assert.match(msg(await post('/to-post/tonight', { day: today() })), /Nothing typed, so nothing saved/);
  assert.equal(numbers.get(meme, today()).followers, 87, 'fields missing from the form change nothing');
  await post('/to-post/tonight', { day: today(), [`acct-${meme}-followers`]: '', [`acct-${meme}-link_clicks`]: '5', [`acct-${meme}-vouchers`]: '' });
  assert.equal(numbers.get(meme, today()).followers, null, 'a number emptied on the form is unknown now');
});

test('a number that cannot be read saves nothing at all, and the page keeps what was typed', async () => {
  const snaps = one('SELECT COUNT(*) n FROM metric_snapshots').n;
  const r = await post('/to-post/tonight', { day: today(), [`post-${igPost}-instagram-views`]: '450', [`acct-${alina}-followers`]: 'lots' });
  assert.equal(r.status, 400);
  const page = await r.text();
  assert.match(page, /Followers: type a whole number.*Nothing was saved/);
  assert.match(page, new RegExp(`name="post-${igPost}-instagram-views" inputmode="numeric" maxlength="12" value="450"`));
  assert.match(page, new RegExp(`name="acct-${alina}-followers" inputmode="numeric" maxlength="12" value="lots"`));
  assert.equal(one('SELECT COUNT(*) n FROM metric_snapshots').n, snaps, 'the post\'s 450 was not saved either');
  assert.equal(posted.latest(igPost, 'instagram').views, 300);

  const later = new Date(Date.now() + 2 * 86400000).toLocaleDateString('sv-SE');
  const f = await post('/to-post/tonight', { day: later, [`acct-${alina}-followers`]: '10' });
  assert.equal(f.status, 400);
  assert.match(await f.text(), /That day has not happened yet/);
});

test('a day typed again replaces that day, and yesterday is the grey hint for today', () => {
  const yesterday = new Date(Date.now() - 86400000).toLocaleDateString('sv-SE');
  numbers.save(alina, yesterday, { followers: 40, link_clicks: 2, vouchers: 1 }, 2);
  assert.equal(numbers.before(alina, today()).followers, 40);
  assert.equal(numbers.save(alina, yesterday, { followers: 41, link_clicks: null, vouchers: 1 }, 2).replaced, true);
  assert.deepEqual(all('SELECT followers, link_clicks FROM account_days WHERE account_id = ? AND day = ?', alina, yesterday).map(r => ({ ...r })), [{ followers: 41, link_clicks: null }]);
  assert.throws(() => numbers.read({ followers: '1,2,3,4x' }), /Followers: type a whole number/);
});

test('the grey hint is each number\'s last known value, even when the last time only some were typed', async () => {
  posted.typeNumbers(memePost, 'tiktok', { likes: '90' });
  assert.deepEqual({ ...posted.lastKnown(memePost, 'tiktok') }, { views: 1200, likes: 90, comments: null, shares: 14, saves: null });
  const page = await get('/to-post/tonight');
  assert.match(page, new RegExp(`name="post-${memePost}-tiktok-views"[^>]*placeholder="1,200"`));
  assert.match(page, new RegExp(`name="post-${memePost}-tiktok-likes"[^>]*placeholder="90"`));
});

test('the downloads are typed on Downloads, not on Numbers; Numbers shows the day and links there', async () => {
  downloads.save({ day: today(), downloads: '10', store_visits: '300', signups: '4', source: 'asc', note: 'from the queue' }, 2);
  // an old form that still sends app_downloads saves the rest and leaves the day as it is
  const r = await post('/to-post/tonight', { day: today(), app_downloads: '52', [`acct-${meme}-vouchers`]: '3' });
  assert.equal(msg(r), 'Saved: 1 account.');
  const d = downloads.get(today());
  assert.deepEqual([d.downloads, d.store_visits, d.signups, d.vouchers, d.source, d.note], [10, 300, 4, null, 'asc', 'from the queue']);
  assert.match(await get('/to-post/tonight'), /<b>Downloads<\/b><span class="n-meta">10 downloads today, typed /);
  downloads.remove(today());
});

test('the days still to type, as ranges', () => {
  assert.equal(dayRanges(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-05']), '1-3 Oct, 5 Oct');
  assert.equal(dayRanges(['2026-10-07', '2026-10-06', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05']), '1-7 Oct');
  assert.equal(dayRanges(['2026-09-30', '2026-10-01']), '30 Sept-1 Oct'.replace('Sept', new Date('2026-09-30T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })));
  assert.equal(dayRanges([]), '');
});

// M4 (9 Dec 2026, lib/followers.js): an account with a tracked link shows the clicks Vetto counted instead of a field,
// says why, and a save keeps the number typed before; a linked TikTok account's pulled followers are said to count.
test('link clicks counted on a tracked link replace the field; the typed number is kept', async () => {
  const day = today();
  numbers.save(alina, day, { followers: 40, link_clicks: 9, vouchers: null });
  const link = Number(run(`INSERT INTO tracked_links (brand_id, code, account_id, kind) VALUES (1, 'ig_alina_bio_m4', ?, 'bio')`, alina).lastInsertRowid);
  run('INSERT INTO link_clicks (brand_id, link_id, day) VALUES (1, ?, ?), (1, ?, ?)', link, day, link, day);
  const page = await get('/to-post/tonight');
  assert.doesNotMatch(page, new RegExp(`name="acct-${alina}-link_clicks"`));
  assert.match(page, /<b>2<\/b> <span class="muted">counted on the tracked link by Vetto, click by click, so this is the number shown\. The 9 typed before is kept, not used\.<\/span>/);
  assert.match(page, new RegExp(`name="acct-${meme}-link_clicks"`), 'an account with no tracked link keeps its field');
  const r = await post('/to-post/tonight', { day, [`acct-${alina}-followers`]: '41' });
  assert.equal(msg(r), 'Saved: 1 account.');
  assert.deepEqual([numbers.get(alina, day).followers, numbers.get(alina, day).link_clicks], [41, 9]);
  run('DELETE FROM link_clicks WHERE link_id = ?', link);
  run('DELETE FROM tracked_links WHERE id = ?', link);
});

test('a linked TikTok account\'s pulled followers are said to count over a typed number', async () => {
  const day = today();
  const real = Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name) VALUES (1, 'display', 'open-m4', 'M4')`).lastInsertRowid);
  run('UPDATE social_accounts SET tiktok_account_id = ? WHERE id = ?', real, meme);
  const { upsertAccountDay } = await import('../lib/tiktok-store.js');
  upsertAccountDay(1, 'open-m4', day, { source: 'display', followers: 1234 });
  assert.match(await get('/to-post/tonight'), /TikTok gave 1,234 followers for this day\. That one counts, since it comes from TikTok itself/);
  run('DELETE FROM tiktok_account_days WHERE account_ref = ?', 'open-m4');
  run('UPDATE social_accounts SET tiktok_account_id = NULL WHERE id = ?', meme);
  run('DELETE FROM tiktok_accounts WHERE id = ?', real);
});
