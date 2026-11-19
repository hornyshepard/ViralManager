// The 2-minute daily results log (lib/results-log.js, Posting → Numbers): a post made outside Vetto is added with its
// link, account, day, hook and format; each post's five numbers are typed once it is about 24 h old (the due ones first);
// the app's downloads and vouchers used go with them. Then the numbers reach what reads them: the prompts' team choices
// and learnings, the Brand brain, and Now's next step. TikTok is not connected: no network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-results-log-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const social = await import('../lib/social-accounts.js');
const posted = await import('../lib/posted.js');
const log = await import('../lib/results-log.js');
const downloads = await import('../lib/downloads.js');
const decisions = await import('../lib/decisions.js');
const learnings = await import('../lib/learnings.js');
const next = await import('../lib/next.js');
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
const HOUR = 3.6e6;
// A TikTok video id made `hours` ago: TikTok keeps the time in the id's first 32 bits (lib/stats-import.js postedAtOf).
let serial = 1000;
const idAgo = hours => String((BigInt(Math.floor((Date.now() - hours * HOUR) / 1000)) << 32n) | BigInt(serial++));
const tiktokLink = (handle, hours) => `https://www.tiktok.com/@${handle}/video/${idAgo(hours)}`;
const sqlTime = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

let hongry, fred, insta, save;
before(() => {
  hongry = social.add({ name: 'Hongry Royalty', handle: 'hongryroyalty', daily_target: '2' });
  fred = social.add({ name: 'Fred May', handle: 'plsfeedmefirst' });
  insta = social.add({ name: 'Alina', platform: 'instagram', handle: 'alina.eats' });
  save = Number(run(`INSERT INTO radar_items (brand_id, url, author_name, analysis_status) VALUES (1, 'https://www.tiktok.com/@someone/video/1', 'someone', 'done')`).lastInsertRowid);
});

test('a TikTok post made outside Vetto: the account and the time come from its link; the hook, format and save stay with it', async () => {
  const link = tiktokLink('hongryroyalty', 30);
  const r = await log.addPost({ url: link, hook: 'bro said he wants to hit his protein goals', format: 'POV', save: String(save), day: '2026-01-01' }, { userId: 2 });
  assert.equal(r.outside, true);
  assert.equal(r.account.id, hongry, 'the @handle in the link names the account');
  const p = one('SELECT * FROM productions WHERE id = ?', r.productionId);
  assert.deepEqual([p.kind, p.status, p.upload_source, p.upload_kind, p.account_id, p.radar_item_id, p.title],
    ['upload', 'done', 'outside', 'video', hongry, save, 'bro said he wants to hit his protein goals']);
  assert.equal(JSON.parse(p.overlay).beats[0].text, 'bro said he wants to hit his protein goals', 'the hook is the piece\'s first words');
  const m = one('SELECT * FROM manual_posts WHERE production_id = ?', p.id);
  assert.deepEqual([m.platform, m.url, m.account_id, m.posted_by], ['tiktok', link, hongry, 2]);
  assert.ok(Math.abs(Date.parse(`${m.posted_at.replace(' ', 'T')}Z`) - (Date.now() - 30 * HOUR)) < 5000, 'the time is the video id\'s, not the day picked');
  assert.deepEqual(all(`SELECT p.value FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.kind = 'content_format' AND e.production_id = ?`, p.id).map(x => x.value), ['POV']);
  assert.equal(posted.toPost().some(x => x.p.id === p.id), false, 'an outside piece never waits in the queue');

  await assert.rejects(log.addPost({ url: link }), new RegExp(`already in Vetto, as #${p.id}`), 'the same post is never counted twice');
  const again = await log.addPost({ url: tiktokLink('plsfeedmefirst', 2), format: 'pov' });
  assert.equal(one(`SELECT p.value FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.kind = 'content_format' AND e.production_id = ?`, again.productionId).value, 'POV', 'a format is written the way it was before');
  assert.equal(one('SELECT title FROM productions WHERE id = ?', again.productionId).title, `Fred May, ${new Date(Date.now() - 2 * HOUR).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, 'no hook: the account and the day the video was posted');
  assert.deepEqual(log.formats(), ['POV']);
});

test('an Instagram post: the account and the day are picked; what cannot be right is refused with a plain sentence', async () => {
  const before = new Date(Date.now() - 2 * 86400000).toLocaleDateString('sv-SE');
  const r = await log.addPost({ url: 'https://www.instagram.com/reel/LOG1/?igsh=abc', account: String(insta), day: before, hook: 'who picks lunch?' });
  assert.equal(r.platform, 'instagram');
  const m = one('SELECT * FROM manual_posts WHERE production_id = ?', r.productionId);
  assert.deepEqual([m.post_id, m.url, m.account_id], ['LOG1', 'https://www.instagram.com/reel/LOG1/', insta]);
  assert.equal(new Date(Date.parse(`${m.posted_at.replace(' ', 'T')}Z`)).getHours(), 12, 'an earlier day is its noon');
  await assert.rejects(log.addPost({ url: 'https://www.instagram.com/reel/LOG2/' }), /Pick the account it is posted on/);
  await assert.rejects(log.addPost({ url: 'https://www.instagram.com/reel/LOG2/', account: String(hongry) }), /Hongry Royalty is a TikTok account, and this is an Instagram post/);
  const later = new Date(Date.now() + 2 * 86400000).toLocaleDateString('sv-SE');
  await assert.rejects(log.addPost({ url: 'https://www.instagram.com/reel/LOG2/', account: String(insta), day: later }), /That day has not happened yet/);
  await assert.rejects(log.addPost({ url: 'https://example.com/x' }), /Paste the link of the post, from TikTok or Instagram/);
  await assert.rejects(log.addPost({ url: '' }), /Paste the link of the post/);
  assert.equal(one(`SELECT COUNT(*) n FROM manual_posts WHERE post_id = 'LOG2'`).n, 0, 'nothing half-written');
});

test('a post of a Vetto piece is marked as posted the usual way, with its format and its time', async () => {
  const piece = Number(run(`INSERT INTO productions (brand_id, kind, status, title, outputs) VALUES (1, 'static', 'done', 'lunch static', ?)`,
    JSON.stringify([{ kind: 'image', file: 'x.jpg', mime: 'image/jpeg', ratio: '9:16' }])).lastInsertRowid);
  assert.ok(log.pieces().some(p => p.id === piece), 'the finished pieces with no post are offered');
  const r = await log.addPost({ url: tiktokLink('plsfeedmefirst', 20).replace('/video/', '/photo/'), piece: String(piece), format: 'static meme' });
  assert.deepEqual([r.productionId, r.outside, r.account.id], [piece, false, fred]);
  const m = one('SELECT * FROM manual_posts WHERE production_id = ?', piece);
  assert.ok(Math.abs(Date.parse(`${m.posted_at.replace(' ', 'T')}Z`) - (Date.now() - 20 * HOUR)) < 5000);
  assert.equal(one(`SELECT p.value FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.kind = 'content_format' AND e.production_id = ?`, piece).value, 'static meme');
  assert.equal(posted.toPost().some(x => x.p.id === piece), false, 'it left the queue');
});

test('a post is due once it is about 24 h old, and done once numbers were typed after that', () => {
  const now = Date.now();
  const x = (hours, takenHours = null) => ({ posted_at: sqlTime(now - hours * HOUR), numbers: takenHours === null ? null : { taken_at: sqlTime(now - takenHours * HOUR) } });
  assert.equal(log.stateOf(x(3), now), 'early');
  assert.equal(log.stateOf(x(17, 1), now), 'early', 'numbers at 16 h still leave it early');
  assert.equal(log.stateOf(x(19), now), 'due');
  assert.equal(log.stateOf(x(30, 20), now), 'due', 'numbers typed at 10 h are not the 24 h ones');
  assert.equal(log.stateOf(x(30, 5), now), 'done');
  assert.equal(log.stateOf({ posted_at: null, numbers: null }, now), 'due');
});

test('the page: the add card on top, the due posts open with their five numbers, the others folded', async () => {
  const page = await get('/to-post/tonight');
  assert.match(page, /<details class="card add n-add" id="add" >\s*<summary>Add a post made outside Vetto/);
  assert.match(page, /<form method="post" action="\/to-post\/tonight\/post"/);
  assert.match(page, /<datalist id="n-formats"><option value="POV"><\/option>/);
  assert.match(page, new RegExp(`<option value="${save}" >#${save} someone</option>`));
  assert.match(page, /<h3 class="n-sub">Due: about 24 h old · 3<\/h3>/, 'the Hongry Royalty post (30 h), the Instagram one (2 days), the static (20 h)');
  const hr = one(`SELECT production_id FROM manual_posts WHERE account_id = ? ORDER BY id LIMIT 1`, hongry).production_id;
  for (const k of ['views', 'likes', 'comments', 'shares', 'saves']) assert.match(page, new RegExp(`name="post-${hr}-tiktok-${k}"`));
  assert.match(page, /Hongry Royalty · TikTok · posted 30 h ago · no numbers yet/);
  assert.match(page, /<details class="n-more" ><summary class="n-sub">Posted in the last 18 h · 1 <small>due tomorrow, at about 24 h<\/small>/, 'Fred May\'s, 2 h old');
  assert.match(page, /<span>Vouchers used <small>today<\/small><\/span><input name="app_vouchers"/);
  assert.equal([...page.matchAll(/<button class="primary">/g)].length, 1, 'one Spectrum button: Save');
  assert.match(await get('/to-post/tonight?add=1'), /<details class="card add n-add" id="add" open>/);
});

test('adding from the page: back on the post\'s card; a failure keeps what was typed and opens the card', async () => {
  const link = tiktokLink('hongryroyalty', 26);
  let r = await post('/to-post/tonight/post', { url: link, hook: 'pls don\'t disturb', format: 'POV' });
  assert.equal(r.status, 302);
  const id = one('SELECT production_id FROM manual_posts WHERE url = ?', link).production_id;
  assert.equal(r.headers.get('location').split('?')[0], '/to-post/tonight');
  assert.match(r.headers.get('location'), new RegExp(`open=${id}-tiktok.*#post-${id}-tiktok$`));
  assert.match(msg(r), new RegExp(`^#${id} is in, on Hongry Royalty \\(TikTok\\), posted .*\\. Type its numbers below\\.$`), '26 h old: due now');
  r = await post('/to-post/tonight/post', { url: tiktokLink('plsfeedmefirst', 1) });
  assert.match(msg(r), / Its numbers are due at about 24 h\.$/, 'an hour old: due tomorrow');
  r = await post('/to-post/tonight/post', { url: link, hook: 'again', format: 'skit' });
  assert.equal(r.status, 400);
  const page = await r.text();
  assert.match(page, /<details class="card add n-add" id="add" open>/);
  assert.match(page, new RegExp(`already in Vetto, as #${id}: type its numbers below\\. Nothing was added\\.`));
  assert.match(page, /name="hook" maxlength="150" value="again"/);
  assert.match(page, /name="format" maxlength="60" list="n-formats" value="skit"/);
});

test('the numbers: five per post, and the app\'s downloads and vouchers used, in one Save', async () => {
  const hr = all(`SELECT production_id FROM manual_posts WHERE account_id = ? ORDER BY id`, hongry).map(x => x.production_id);
  let r = await post('/to-post/tonight', {
    day: today(), [`post-${hr[0]}-tiktok-views`]: '1.2K', [`post-${hr[0]}-tiktok-likes`]: '90', [`post-${hr[0]}-tiktok-comments`]: '4',
    [`post-${hr[0]}-tiktok-shares`]: '30', [`post-${hr[0]}-tiktok-saves`]: '12',
    [`post-${hr[1]}-tiktok-views`]: '800', [`post-${hr[1]}-tiktok-shares`]: '4',
    app_downloads: '41', app_vouchers: '6',
  });
  assert.equal(msg(r), 'Saved: 2 posts, the downloads and the vouchers used.');
  const m = posted.latest(hr[0], 'tiktok');
  assert.deepEqual([m.source, m.views, m.likes, m.comments, m.shares, m.saves], ['typed:tiktok', 1200, 90, 4, 30, 12]);
  assert.deepEqual([downloads.get(today()).downloads, downloads.get(today()).vouchers], [41, 6]);
  r = await post('/to-post/tonight', { day: today(), app_vouchers: '7' });
  assert.equal(msg(r), 'Saved: the vouchers used.');
  assert.deepEqual([downloads.get(today()).downloads, downloads.get(today()).vouchers], [41, 7], 'the downloads stay');
  const yesterday = new Date(Date.now() - 86400000).toLocaleDateString('sv-SE');
  r = await post('/to-post/tonight', { day: yesterday, app_vouchers: '3' });
  assert.equal(r.status, 400);
  assert.match(await r.text(), /Type the downloads of that day \(0 if there were none\)\. Nothing was saved/);
  const page = await get('/to-post/tonight');
  assert.match(page, /<h3 class="n-sub">Due: about 24 h old · 2<\/h3>/, 'the two typed ones left the due group');
  assert.match(page, new RegExp(`<details class="n-more" ><summary class="n-sub">Typed at about 24 h · 2`));
  assert.match(await get(`/to-post/tonight?open=${hr[0]}-tiktok`), /<details class="n-more" open><summary class="n-sub">Typed at about 24 h/, 'a link to a post opens its group');
});

test('the numbers reach the prompts and the Brand brain: the results by share rate, the account and the format', async () => {
  const pov = all(`SELECT production_id FROM manual_posts WHERE account_id = ? ORDER BY id`, hongry).map(x => x.production_id);
  const fredPost = one(`SELECT m.production_id FROM manual_posts m JOIN productions p ON p.id = m.production_id WHERE m.account_id = ? AND p.upload_source = 'outside'`, fred).production_id;
  posted.typeNumbers(fredPost, 'tiktok', { views: '640', shares: '1' });
  const t = decisions.teamChoices();
  assert.match(t, /^- Their results, best share rate first: "bro said he wants to hit his protein goals" on Hongry Royalty, format "POV": 2\.50% shared, 1,200 views; "pls don't disturb" on Hongry Royalty, format "POV": 0\.50% shared, 800 views; "Fred May, [^"]+" on Fred May, format "POV": 0\.16% shared, 640 views\./,
    'first, so a long chat never pushes it out');
  assert.match(t, /They posted: [^\n]*"pls don't disturb" on Hongry Royalty, format "POV" \(800 views, share rate 0\.50%\)/);
  assert.match(t, /They posted: [^\n]*"lunch static" on Fred May, format "static meme";/, 'a post with no numbers yet is said too');
  assert.match(t, /They developed: "bro said he wants to hit his protein goals" as a post made outside Vetto/, 'made from a save');
  assert.ok(t.length <= decisions.MAX_CHARS);

  posted.typeNumbers(one(`SELECT production_id FROM manual_posts WHERE post_id = 'LOG1'`).production_id, 'instagram', { views: '50', shares: '5' });
  assert.doesNotMatch(decisions.teamChoices(), /who picks lunch\?"[^;]*shared/, 'under 100 views is no rate');

  const piece = one(`SELECT id FROM productions WHERE title = 'lunch static'`).id;
  posted.typeNumbers(piece, 'tiktok', { views: '300', shares: '9' });
  assert.match(learnings.learningsText([]), /- post format = static meme: share rate 3\.00% over 1 post \(300 views\)\n- post format = POV: share rate 1\.33% over 3 posts \(2,640 views\)\nThis is organic signal, not proof/);
  const brand = await get('/brand');
  assert.match(brand, /By format: &quot;static meme&quot; 3\.00% shared over 1 post; &quot;POV&quot; 1\.33% shared over 3 posts\./);
  assert.match(brand, /Best share rate so far: &quot;lunch static&quot; \(300 views, share rate 3\.00%\)\./);
});

test('Now: the posts due at about 24 h are the next step, and the evening row does not repeat it', async () => {
  const link = tiktokLink('plsfeedmefirst', 40);
  const r = await log.addPost({ url: link, hook: 'Do you like egssz?' });
  const f = await next.contentFlow();
  assert.deepEqual(f.numbersDue.map(x => x.id), [r.productionId]);
  assert.deepEqual(next.flowNext(f), { label: 'Type the numbers of 1 post', why: 'They are about 24 h old. Views, likes, comments, shares and saves, from each app: about 2 minutes.', href: '/to-post/tonight', button: 'Add numbers' });
  const home = await get('/now');
  assert.match(home, /<h2 id="h-next">Type the numbers of 1 post<\/h2>/);
  assert.match(home, /<a class="button primary" href="\/to-post\/tonight">Add numbers<\/a>/);
  assert.doesNotMatch(home, /<b class="fb-clip" title="Tonight's numbers">/, 'one way to the same page');
  posted.typeNumbers(r.productionId, 'tiktok', { views: '79' });
  assert.equal((await next.contentFlow()).numbersDue.length, 0);
  assert.notEqual(next.flowNext(await next.contentFlow()).href, '/to-post/tonight');
  assert.match(await get('/to-post/tonight'), /<p class="small muted n-none">No post is due now/, 'every post has its 24 h numbers, or is not a day old');
});

test('a post\'s day is set again: a TikTok link keeps its own time, a moved link brings its time, Instagram takes the day picked', async () => {
  const r = await log.addPost({ url: tiktokLink('hongryroyalty', 2) });
  const m = one('SELECT * FROM manual_posts WHERE production_id = ?', r.productionId);
  const old = idAgo(21 * 24);
  await posted.addLink(m.id, `https://www.tiktok.com/@hongryroyalty/video/${old}`);
  const at = ms => Date.parse(`${one('SELECT posted_at FROM manual_posts WHERE id = ?', m.id).posted_at.replace(' ', 'T')}Z`) - ms;
  assert.ok(Math.abs(at(Date.now() - 2 * HOUR)) < 5000, 'a moved link keeps the old time until it is set again');
  log.retime(m.id);
  assert.ok(Math.abs(at(Date.now() - 21 * 24 * HOUR)) < 5000, 'the new link\'s time');
  const linkDay = today(new Date(Date.now() - 21 * 24 * HOUR));
  assert.throws(() => log.setDay(m.id, today()), new RegExp(`link says it went up on ${linkDay}`));
  assert.equal(log.setDay(m.id, linkDay).id, m.id, 'the link\'s own day is fine');

  const ig = await log.addPost({ url: 'https://www.instagram.com/reel/DAYIG/', account: String(insta), day: today() });
  const im = one('SELECT * FROM manual_posts WHERE production_id = ?', ig.productionId);
  const day = new Date(Date.now() - 5 * 86400000).toLocaleDateString('sv-SE');
  const res = await post(`/to-post/posts/${im.id}/day`, { day });
  assert.match(msg(res), new RegExp(`#${ig.productionId} is posted`));
  assert.equal(today(new Date(`${one('SELECT posted_at FROM manual_posts WHERE id = ?', im.id).posted_at.replace(' ', 'T')}Z`)), day);
  assert.match(msg(await post(`/to-post/posts/${im.id}/day`, { day: '' })), /Pick the day it was posted/);
  assert.match(msg(await post('/to-post/posts/999999/day', { day })), /That post was removed/);
  assert.match(await get('/to-post/posted'), new RegExp(`action="/to-post/posts/${im.id}/day"`), 'the form sits on the post\'s row');
});
