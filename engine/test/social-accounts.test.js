// The accounts of the test with 4 TikTok accounts (lib/social-accounts.js, routes/posting.js): an account exists with no
// API connection, "Mark as posted" needs the account and reads it from the link's @handle, /to-post is grouped by
// account with its pace, and the script adds the 4 accounts with --dry-run first. TikTok runs in demo mode: nothing is
// sent or posted, no network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-social-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const social = await import('../lib/social-accounts.js');
const posted = await import('../lib/posted.js');
const tiktok = await import('../lib/tiktok.js');
const production = await import('../lib/production.js');
const { createApp } = await import('../server.js');
const { db, one, all, run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)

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
const where = r => new URL(r.headers.get('location'), base);
const msg = r => { const q = where(r).searchParams; return q.get('err') || q.get('ok') || ''; };

const video = () => {
  const file = `prod-test-${Math.random().toString(16).slice(2)}.mp4`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', path.join(UPLOADS, file)]);
  return [{ kind: 'video', file, label: 'Video 9:16', mime: 'video/mp4' }];
};
const make = cols => {
  const c = { kind: 'upload', upload_kind: 'video', status: 'done', duration: 1, finished_at: '2026-10-05 10:00:00', ...cols, outputs: JSON.stringify(cols.outputs || video()) };
  const keys = Object.keys(c);
  return Number(run(`INSERT INTO productions (brand_id, ${keys.join(', ')}) VALUES (1, ${keys.map(() => '?').join(', ')})`, ...Object.values(c)).lastInsertRowid);
};

test('the tables: social_accounts, and an account on a piece and on a post; nothing removed', () => {
  const cols = t => all(`PRAGMA table_info(${t})`).map(c => c.name);
  assert.ok(['name', 'platform', 'handle', 'tiktok_account_id', 'ct', 'daily_target', 'defaults', 'plan', 'archived_at'].every(c => cols('social_accounts').includes(c)));
  assert.ok(cols('productions').includes('account_id'));
  assert.ok(cols('manual_posts').includes('account_id'));
  assert.ok(['production_id', 'platform', 'post_id', 'url', 'posted_by', 'posted_at'].every(c => cols('manual_posts').includes(c)), 'the old columns stay');
});

test('handles: typed with or without @, read from a post\'s link', () => {
  assert.equal(social.normHandle(' @Meme.Feed '), 'meme.feed');
  assert.equal(social.normHandle(''), null);
  assert.throws(() => social.normHandle('meme feed'), /only letters, digits/);
  assert.equal(social.handleOf('https://www.tiktok.com/@Feedme.nl/video/7412345678901234567?lang=en'), 'feedme.nl');
  assert.equal(social.handleOf('https://www.tiktok.com/@alina_eats/photo/7412345678901234567'), 'alina_eats');
  assert.equal(social.handleOf('https://www.instagram.com/reel/ABC123/'), null);
  assert.equal(social.handleOf('https://www.instagram.com/feedme.nl/reel/ABC123/'), 'feedme.nl');
  assert.equal(social.handleOf('7412345678901234567'), null);
});

test('before any account is added, a post is marked without one, as before', async () => {
  assert.equal(social.list().length, 0);
  const id = make({ title: 'No accounts yet', outputs: [{ kind: 'image', file: 's.jpg', label: 'One', mime: 'image/jpeg' }], kind: 'static' });
  const r = await posted.markPosted(id, 'https://www.tiktok.com/@feedme/photo/7412345678901230001');
  assert.equal(r.account, null);
  assert.equal(one('SELECT account_id FROM hand_posts WHERE production_id = ?', id).account_id, null);
  production.remove(id);
  run('DELETE FROM posts WHERE production_id = ? AND brand_id = 1', id);
});

let feedme, dublura, meme, alina, insta;
test('accounts: added with a provisional name, no API needed; names and handles stay unique', () => {
  tiktok.connectDemo();
  feedme = social.add({ name: 'FeedMe', platform: 'tiktok', handle: '@feedme', daily_target: '1', ct: 'feedme' }, 2);
  dublura = social.add({ name: 'Dublura', daily_target: '2', ct: 'dublura' });
  meme = social.add({ name: 'Meme', daily_target: '3', ct: 'Meme' });
  alina = social.add({ name: 'Alina', daily_target: '2' });
  insta = social.add({ name: 'FeedMe', platform: 'instagram', handle: 'feedme.nl' });
  assert.deepEqual(social.list().map(a => a.name), ['FeedMe', 'Dublura', 'Meme', 'Alina', 'FeedMe']);
  assert.equal(social.get(meme).ct, 'meme');
  assert.equal(social.get(meme).handle, null, 'a handle can wait for the first post');
  assert.throws(() => social.add({ name: 'meme' }), /already a TikTok account called "Meme"/);
  assert.throws(() => social.add({ name: 'Other', handle: 'FeedMe' }), /@feedme is already the account "FeedMe"/);
  assert.throws(() => social.add({ name: '' }), /Give the account a name/);
  assert.throws(() => social.add({ name: 'X', platform: 'youtube' }), /Pick TikTok or Instagram/);
  assert.throws(() => social.add({ name: 'X', daily_target: 'many' }), /Posts a day/);

  // Not linked: posted by hand. Linked to the (demo) connection: its drafts go there.
  assert.equal(social.isLinked(social.get(meme)), false);
  assert.match(social.howText(social.get(meme)), /posted by hand/);
  social.linkApi(feedme, tiktok.account().id);
  assert.equal(social.isLinked(social.get(feedme)), true);
  assert.throws(() => social.linkApi(meme, tiktok.account().id), /already the account "FeedMe"/);
  assert.throws(() => social.linkApi(insta, tiktok.account().id), /Only a TikTok account/);
  assert.equal(social.howText(social.get(insta)), 'Instagram');
});

test('the account of a post: picked, or read from the link\'s @handle; an account with no handle learns it', () => {
  assert.throws(() => social.forPost({ url: 'https://www.tiktok.com/@someone/video/7412345678901230002' }), /@someone is not one of the accounts/);
  assert.throws(() => social.forPost({ url: '7412345678901230002' }), /Pick the account it is posted on/);
  assert.equal(social.forPost({ url: 'https://www.tiktok.com/@feedme/video/7412345678901230002' }).account.id, feedme, 'the handle alone is enough');
  const swap = social.forPost({ chosen: meme, url: 'https://www.tiktok.com/@feedme/video/7412345678901230002' });
  assert.equal(swap.account.id, feedme, 'the link wins over the pick');
  assert.match(swap.note, /kept on FeedMe, not Meme/);
  assert.throws(() => social.forPost({ chosen: insta, url: 'https://www.tiktok.com/@x/video/7412345678901230002' }), /FeedMe is an Instagram account, and this is a TikTok post/);
  const learnt = social.forPost({ chosen: alina, url: 'https://www.tiktok.com/@alina.eats/video/7412345678901230003' });
  assert.equal(learnt.account.handle, 'alina.eats');
  assert.match(learnt.note, /Alina is @alina\.eats from now on/);
  assert.throws(() => social.forPost({ chosen: alina, url: 'https://www.tiktok.com/@other.one/video/7412345678901230004' }), /on @other\.one, but Alina is @alina\.eats/);
  assert.equal(social.forPost({ chosen: insta, url: 'https://www.instagram.com/reel/ABC/', platform: 'instagram' }).account.id, insta);
});

let memeVid, feedVid, carousel, plain;
test('mark as posted: a video on an account posted by hand is kept with typed numbers; on a linked account it is pulled', async () => {
  memeVid = make({ title: 'Meme of the day', account_id: meme });
  feedVid = make({ title: 'FeedMe own clip', account_id: feedme });
  carousel = make({ kind: 'carousel', title: 'Slides', outputs: [{ kind: 'image', file: 'c-1.jpg', label: 'One', mime: 'image/jpeg', ratio: '9:16', slide: 1 }] });
  plain = make({ title: 'Nobody picked an account' });

  // Meme has no API connection: the video is a post made by hand, its numbers typed, not pulled.
  let r = await posted.markPosted(memeVid, 'https://www.tiktok.com/@meme.food/video/7412345678901231001', { userId: 2, accountId: meme, numbers: { views: '1.5K' } });
  assert.equal(r.account.id, meme);
  assert.equal(r.measured, false);
  const m = one('SELECT * FROM hand_posts WHERE production_id = ?', memeVid);
  assert.deepEqual([m.platform, m.post_id, m.account_id], ['tiktok', '7412345678901231001', meme]);
  assert.equal(production.get(memeVid).tiktok_video_id, null, 'not linked for the 6-hourly pull');
  assert.equal(posted.latest(memeVid).views, 1500);
  assert.equal(social.get(meme).handle, 'meme.food', 'Meme learnt its handle from the link');

  // FeedMe is linked to the demo connection: the draft is posted there and its numbers pulled.
  const { pid } = await (await import('../lib/ailabel.js')).sendProduction(feedVid, { userId: 2 });
  assert.ok(pid);
  posted.simulate(feedVid);
  // The demo post's link is on @demo; on TikTok it would be FeedMe's own handle.
  r = await posted.markPosted(feedVid, posted.demoLink(production.get(feedVid)).replace('@demo', '@feedme'), { userId: 2, accountId: feedme });
  assert.equal(r.measured, true);
  assert.equal(production.get(feedVid).account_id, feedme);

  // Instagram: the link has no handle, so the pick decides.
  await assert.rejects(posted.markPosted(carousel, 'https://www.instagram.com/p/CAR001/', {}), /Pick the account it is posted on/);
  r = await posted.markPosted(carousel, 'https://www.instagram.com/p/CAR001/', { accountId: insta });
  assert.equal(r.account.id, insta);
  assert.equal(production.get(carousel).account_id, insta, 'a piece with no account takes its first post\'s');
  await assert.rejects(posted.markPosted(plain, 'https://www.instagram.com/reel/PLAIN01/', { accountId: meme }), /Meme is a TikTok account, and this is an Instagram post/);
});

test('the queue knows each piece\'s account; a draft sent before picks up the account of its connection', () => {
  const drafted = make({ title: 'Draft from before', publish_id: 'demo_pub_old', tiktok_account_id: tiktok.account().id });
  const q = posted.toPost();
  assert.equal(q.find(x => x.p.id === drafted).account.id, feedme, 'through the connection FeedMe is linked to');
  assert.equal(q.find(x => x.p.id === plain).account, null);
  const by = posted.postedTodayBy();
  assert.equal(by.get(meme), 1);
  assert.equal(by.get(feedme), 1);
  assert.equal(by.get(insta), 1);
  production.remove(drafted);
});

// Posting (Option B, 8 Oct 2026): the accounts on top with today's pace, one queue per account, one row per piece.
const tileOf = (page, key, base = '/to-post') => page.split('<a class="at" ').find(t => t.startsWith(`href="${base}?account=${key}"`))?.split('</a>')[0] || '';
const groupOf = (page, id) => page.split('<section class="q-group"').find(g => g.startsWith(` id="account-${id}"`)) || '';
const rowOf = (page, id) => (page.split('<li class="q-row"').find(c => c.startsWith(` id="piece-${id}"`)) || '').split('</ul></section>')[0];

test('the page: the accounts on top with their pace, the queue per account; a piece for an account posted by hand has no draft button', async () => {
  const forAlina = make({ title: 'Alina at the gym', account_id: alina });
  social.update(dublura, { provisional: ['0', '1'] });
  let page = await get('/to-post?account=all');
  assert.match(page, /<a class="button" href="\/to-post\/accounts">Accounts<\/a>/);
  assert.match(tileOf(page, 'all'), /aria-current="page"/);
  assert.match(tileOf(page, meme), /<b>1<\/b> of 3 posted today/, 'the pace says what it counts');
  assert.match(tileOf(page, alina), /<b>0<\/b> of 2 posted today[\s\S]*1 waiting · 1 short/, 'short: what waits cannot reach today\'s aim');
  assert.match(tileOf(page, dublura), /<b>Dublura<\/b><span class="at-sub"><span class="pill prov">provisional<\/span><\/span>/, "a name not chosen yet says so; a handle, once known, takes its place");
  assert.doesNotMatch(tileOf(page, meme), /provisional/);
  assert.match(groupOf(page, alina), /TikTok · posted by hand/);
  assert.match(groupOf(page, alina), new RegExp(`id="piece-${forAlina}"`));
  const card = rowOf(page, forAlina);
  assert.doesNotMatch(card, /Send to TikTok drafts/);
  assert.match(card, /Alina is posted by hand: download the video and post it in TikTok/);
  assert.match(card, new RegExp(`<option value="${alina}" selected>Alina \\(@alina\\.eats\\) · TikTok, by hand</option>`));
  assert.match(card, new RegExp(`<form method="post" action="/to-post/${forAlina}/account">`), 'Move to…, in a pop-up');
  assert.match(groupOf(page, 'none'), new RegExp(`id="piece-${plain}"`));
  assert.match(rowOf(page, plain), new RegExp(`<button type="button" class="button " popovertarget="move-${plain}">Move to…</button>`), 'no account yet: its one action is to pick one');
  assert.match(page, new RegExp(`<h2 id="next-h">Share #${forAlina} on Alina</h2>`), 'the next step: the first account still short of its aim');

  // One account picked: only its queue, and the page opens there next time, for this person.
  page = await get(`/to-post?account=${alina}`);
  assert.equal(social.lastPick(2), String(alina));
  page = await get('/to-post');
  assert.match(tileOf(page, alina), /aria-current="page"/);
  assert.equal(groupOf(page, meme), '', 'the other accounts\' pieces are not shown');
  assert.match(page, /1 piece has no account yet. <a class="button small" href="\/to-post\?account=all#account-none">Show them<\/a>/);
  assert.equal(social.lastPick(1), 'all', 'another person keeps their own');
  await get('/to-post?account=all');

  // The posts of the week, with their account, on Posted.
  assert.match(await get('/to-post/posted?account=all'), /<p class="q-cap">Meme · TikTok · /);

  // Only set the account: the piece moves to that group.
  let r = await post(`/to-post/${plain}/account`, { account: String(dublura) });
  assert.match(msg(r), new RegExp(`#${plain} is for Dublura`));
  assert.equal(production.get(plain).account_id, dublura);
  r = await post(`/to-post/${plain}/account`, { account: '' });
  assert.match(msg(r), /has no account now/);

  // Mark as posted from the page: the account is required, and named in the message.
  r = await post(`/to-post/${forAlina}/posted`, { url: 'https://www.tiktok.com/@nobody/video/7412345678901232001' });
  assert.match(msg(r), /@nobody is not one of the accounts/);
  r = await post(`/to-post/${forAlina}/posted`, { url: 'https://www.tiktok.com/@alina.eats/video/7412345678901232001', account: String(alina) });
  assert.match(msg(r), new RegExp(`#${forAlina} is posted on Alina \\(TikTok\\)\\. Type its numbers tonight, at 21:00\\.`));
});

test('several pieces at once: moved, sent to the drafts, marked as posted; the link comes later, on Posted', async () => {
  const a = make({ title: 'Bulk one' }), b = make({ title: 'Bulk two' }), c = make({ title: 'Bulk three', account_id: meme });
  const bulk = (body, ids) => post('/to-post/bulk', [...ids.map(id => ['ids', String(id)]), ...Object.entries(body)]);
  assert.match(msg(await bulk({ do: 'posted' }, [])), /Tick one piece or more first/);

  // Moved: both to FeedMe, whose drafts go through the API.
  let r = await bulk({ do: `move:${feedme}` }, [a, b]);
  assert.equal(msg(r), `Moved to FeedMe: #${a}, #${b}.`);
  assert.deepEqual([production.get(a).account_id, production.get(b).account_id], [feedme, feedme]);
  assert.match(msg(await bulk({ do: 'move:99999' }, [a])), /Pick one of the accounts/);

  // Sent to the drafts: FeedMe's go; Meme is posted by hand, so its piece stays, and says why.
  r = await bulk({ do: 'drafts', ai_label: '1' }, [a, c]);
  assert.equal(msg(r), `Sent to the TikTok drafts: #${a}. Check the notifications in TikTok. Not done: #${c}: Meme is posted by hand.`);
  assert.match(production.get(a).publish_id, /^demo_pub_/);
  assert.equal(production.get(c).publish_id, null);

  // Marked as posted, with no link yet: kept on each piece's account; one with no account is refused.
  const none = make({ title: 'Bulk, no account' });
  r = await bulk({ do: 'posted' }, [b, c, none]);
  assert.equal(msg(r), `Marked as posted: #${b}, #${c}. Paste their links on Posted once they are up. Not done: #${none}: it has no account yet: move it to one first.`);
  const kept = id => one('SELECT * FROM hand_posts WHERE production_id = ?', id);
  assert.deepEqual([kept(b).platform, kept(b).url, kept(b).account_id], ['tiktok', null, feedme]);
  assert.equal(kept(c).account_id, meme);
  assert.ok(!posted.toPost().some(x => [b, c].includes(x.p.id)), 'they leave the queue');
  assert.throws(() => posted.markWithoutLink(b), /it is posted already/);

  // On Posted: no link yet, so its action is to add it.
  const page = await get('/to-post/posted?account=all');
  assert.match(page, /2 posts have no link yet/);
  assert.match(page, new RegExp(`<form method="post" action="/to-post/posts/${kept(c).id}/link"`));

  // The link of a post made by hand is kept on its row; on FeedMe (the API) the video is linked and pulled instead.
  r = await post(`/to-post/posts/${kept(c).id}/link`, { url: 'https://www.instagram.com/reel/NOTTIKTOK/' });
  assert.match(msg(r), /This post is marked on TikTok: paste its TikTok link/);
  r = await post(`/to-post/posts/${kept(c).id}/link`, { url: 'https://www.tiktok.com/@meme.food/video/7412345678901239001' });
  assert.equal(msg(r), `#${c} has its link on Meme.`);
  assert.deepEqual([kept(c).post_id, kept(c).url], ['7412345678901239001', 'https://www.tiktok.com/@meme.food/video/7412345678901239001']);
  assert.match(msg(await post(`/to-post/posts/${kept(b).id}/link`, { url: 'https://www.tiktok.com/@meme.food/video/7412345678901239001' })), /@meme\.food is Meme|already linked/);
  posted.simulate(a);
  const bPost = kept(b).id;
  run('UPDATE productions SET publish_id = ? WHERE id = ?', production.get(a).publish_id, b);
  r = await post(`/to-post/posts/${bPost}/link`, { url: posted.demoLink(production.get(b)).replace('@demo', '@feedme') });
  assert.match(msg(r), new RegExp(`#${b} has its link on FeedMe\\. The first numbers were pulled\\.`));
  assert.ok(!kept(b), 'linked through the API: no longer a post kept by hand');
  assert.ok(production.get(b).tiktok_video_id);
  for (const id of [a, b, c, none]) { run('DELETE FROM posts WHERE production_id = ? AND brand_id = 1', id); production.remove(id); }
});

test('the Accounts page: add, change, link, archive and restore', async () => {
  let page = await get('/to-post/accounts');
  assert.match(page, /<h1[^>]*>Accounts<\/h1>/);
  assert.match(page, /<code>meme<\/code>/);
  assert.match(page, new RegExp(`<a class="small" href="#how-${meme}">How it posts</a>`), 'each account\'s plan, one click away, on the same page');
  // Alina's plan, written on the plan page, folded under the tiles when her account is picked on Posting.
  const plans = await import('../lib/account-plans.js');
  plans.save(alina, { audience: 'Students like Alina', testing: 'Does a real person bring more trust?', per_day: '2' }, 2);
  const solo = await get(`/to-post?account=${alina}`);
  assert.match(solo, /<details class="card q-plan"><summary><b>Alina: the plan<\/b><\/summary><dl>\s*<dt>For whom<\/dt><dd>Students like Alina<\/dd><dt>What we test<\/dt><dd>Does a real person bring more trust\?<\/dd><dt>How often<\/dt><dd>2 a day<\/dd><\/dl>/);
  assert.match(solo, new RegExp(`<a href="/to-post/accounts#how-${alina}">Change how it posts</a>`));
  await get('/to-post?account=all');
  let r = await post('/to-post/accounts', { name: 'Test UGC', platform: 'tiktok', handle: '@ugc.test', daily_target: '1' });
  assert.match(msg(r), /Test UGC is added/);
  const id = Number(where(r).hash.replace('#account-', ''));
  r = await post(`/to-post/accounts/${id}`, { name: 'UGC', handle: 'ugc.two', daily_target: '', ct: 'ugc', tiktok_account_id: '' });
  assert.match(msg(r), /UGC is saved/);
  assert.deepEqual([social.get(id).name, social.get(id).handle, social.get(id).daily_target, social.get(id).ct], ['UGC', 'ugc.two', null, 'ugc']);
  r = await post(`/to-post/accounts/${id}`, { name: 'UGC', handle: 'feedme' });
  assert.match(msg(r), /@feedme is already the account "FeedMe"/);
  r = await post(`/to-post/accounts/${id}/archive`, {});
  assert.match(msg(r), /UGC is archived/);
  assert.ok(!social.list().some(a => a.id === id));
  assert.match(await get('/to-post/accounts'), /archived/);
  r = await post(`/to-post/accounts/${id}/restore`, {});
  assert.match(msg(r), /UGC is back/);
  assert.ok(social.list().some(a => a.id === id));
  page = await get('/to-post?account=all');
  assert.match(tileOf(page, id), /<b>0<\/b> posted today/, 'no posts a day set: just the count');
  r = await post(`/to-post/accounts/${id}`, [['name', 'UGC'], ['provisional', '0'], ['provisional', '1']]);
  assert.equal(social.get(id).provisional, 1, 'the tick: the name is provisional');
  r = await post(`/to-post/accounts/${id}`, [['name', 'UGC'], ['provisional', '0']]);
  assert.equal(social.get(id).provisional, 0);
});

test('the script adds the 4 test accounts by their names: --dry-run changes nothing, --apply adds them once, FMPT2 linked', () => {
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-social-script-'));
  const env = { ...process.env, ENGINE_DATA_DIR: other, ENGINE_HYPIT_DIR: path.join(other, 'hypit') };
  const engine = path.resolve(import.meta.dirname, '..');
  const runScript = (...a) => execFileSync(process.execPath, ['scripts/add-test-accounts.js', '--brand', 'feedme', '--accounts', 'scripts/brand1-accounts.json', ...a], { cwd: engine, env, encoding: 'utf8' });
  try {
    // The brand's accounts come from a file: without --accounts it stops and says so.
    assert.throws(() => execFileSync(process.execPath, ['scripts/add-test-accounts.js', '--brand', 'feedme', '--dry-run'], { cwd: engine, env, encoding: 'utf8', stdio: 'pipe' }),
      e => /--accounts/.test(e.stderr) && e.status === 1);
    // A connected FeedMe account, as on the live database (fake tokens; nothing calls TikTok).
    runScript('--dry-run');
    const sqlite = new (db.constructor)(path.join(other, 'engine.db'));
    sqlite.prepare(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name, access_token, refresh_token, expires_at, refresh_expires_at, scope)
      VALUES (1, 'real', 'oid-feedme', 'FeedMe', 'fake', 'fake', 9999999999, 9999999999, 'video.upload')`).run();
    let out = runScript('--dry-run');
    assert.match(out, /FMPT2\s+to add · ct fmpt2 · 1 a day · linked to the connected TikTok account "FeedMe"/);
    assert.match(out, /Frank May \(Real\)\s+to add · ct frank · 3 a day · posted by hand/);
    assert.match(out, /Dry run: nothing changed/);
    assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM social_accounts').get().n, 0);
    out = runScript('--apply');
    assert.match(out, /Backup: .*engine-before-test-accounts-/);
    const rows = () => sqlite.prepare('SELECT id, name, ct, daily_target, tiktok_account_id, provisional FROM social_accounts ORDER BY position').all();
    assert.deepEqual(rows().map(x => [x.name, x.ct, x.daily_target, Boolean(x.tiktok_account_id), x.provisional]),
      [['FMPT2', 'fmpt2', 1, true, 0], ['Fred Mey (PS2)', 'fred', 2, false, 0], ['Frank May (Real)', 'frank', 3, false, 0], ['Hongry Royalty', 'hongry', 2, false, 0]]);
    out = runScript('--apply');
    assert.match(out, /Nothing to do/);
    assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM social_accounts').get().n, 4);
    // As on live (8-27 Oct): the 4 accounts under their first names, the 3 new ones provisional, FeedMe linked. Meme's
    // code was changed by hand. Each is renamed in place: same id, its piece stays on it.
    const api = sqlite.prepare('SELECT id FROM tiktok_accounts').get().id;
    sqlite.prepare('DELETE FROM social_accounts').run();
    const put = sqlite.prepare('INSERT INTO social_accounts (brand_id, name, platform, ct, daily_target, provisional, position, tiktok_account_id) VALUES (1, ?, \'tiktok\', ?, ?, ?, ?, ?)');
    [['FeedMe', 'feedme', 1, null, 1, api], ['Dublura', 'dublura', 2, 1, 2, null], ['Meme', 'memes', 3, 1, 3, null], ['Alina', 'alina', 2, 1, 4, null]]
      .forEach(r => put.run(...r));
    const before = rows();
    sqlite.prepare('INSERT INTO productions (brand_id, kind, title, account_id) VALUES (1, \'upload\', ?, ?)').run('Dorm lunch', before[1].id);
    out = runScript('--dry-run');
    assert.match(out, /FMPT2\s+to rename from FeedMe \(#\d+\) · ct feedme → fmpt2\n/, 'already linked: the link stays');
    assert.match(out, /Fred Mey \(PS2\)\s+to rename from Dublura \(#\d+\) · ct dublura → fred/);
    assert.match(out, /Frank May \(Real\)\s+to rename from Meme \(#\d+\)\n/, 'a code changed by hand stays');
    assert.equal(rows()[1].name, 'Dublura', 'a dry run changes nothing');
    out = runScript('--apply');
    assert.match(out, /Renamed Dublura to Fred Mey \(PS2\)/);
    assert.deepEqual(rows().map(x => [x.id, x.name, x.ct, x.daily_target, x.tiktok_account_id, x.provisional]),
      [[before[0].id, 'FMPT2', 'fmpt2', 1, api, 0], [before[1].id, 'Fred Mey (PS2)', 'fred', 2, null, 0],
        [before[2].id, 'Frank May (Real)', 'memes', 3, null, 0], [before[3].id, 'Hongry Royalty', 'hongry', 2, null, 0]]);
    assert.equal(sqlite.prepare('SELECT account_id FROM productions WHERE title = ?').get('Dorm lunch').account_id, before[1].id);
    assert.match(runScript('--apply'), /Nothing to do/);
    sqlite.close();
  } finally { fs.rmSync(other, { recursive: true, force: true }); }
});

test('neutral copy: the handle example names no brand; a demo cover is the kit app icon, or none', async () => {
  assert.throws(() => social.normHandle('meme feed'), /such as @yourbrand\./);
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  const covers = await withTestBrand(async () => { tiktok.connectDemo(); return (await tiktok.listVideos()).map(v => v.cover_image_url); });
  assert.equal(covers.length, 3);
  assert.deepEqual(covers, [undefined, undefined, undefined], 'Test Brand has no app icon in its kit');
  assert.equal((await tiktok.listVideos())[0].cover_image_url, '/static/feedme/app-icon.png', 'brand 1 keeps its cover: the kit app icon');
});
