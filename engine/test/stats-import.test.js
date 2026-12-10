// Posts made outside Vetto, brought in with their numbers (lib/stats-import.js, scripts/import-tiktok-stats.js): each row
// of a stats file is a finished piece and its post on its account (posts, kind 'hand'), and its numbers a snapshot read on the
// file's day. The video id is the key: the same file twice adds nothing, a newer one adds numbers, never a second post.
// The files are written here, in the format of creative/accounts/<account>/stats-<day>.csv. Nothing is sent, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-stats-import-'));
const accountsDir = path.join(dir, 'accounts');
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_ACCOUNTS_DIR: accountsDir, CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const stats = await import('../lib/stats-import.js');
const posted = await import('../lib/posted.js');
const social = await import('../lib/social-accounts.js');
const numbers = await import('../lib/account-numbers.js');
const { createApp } = await import('../server.js');
const { db, one, all, run, today } = await import('../lib/db.js');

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

// A TikTok video id made `hours` ago: its first 32 bits are its time, so the posts stay in Posted's last 7 days.
const HOUR = 3600e3;
let n = 0;
const idAt = hours => String((BigInt(Math.floor((Date.now() - hours * HOUR) / 1000)) << 32n) | BigInt(4096 + ++n));
const yesterday = today(new Date(Date.now() - 24 * HOUR));
const noon = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12).toISOString().slice(0, 19).replace('T', ' '); };

// Rows in the stats files' format. The Fred May account's file has no like_rate_pct and a format column, as on 19 Oct.
const HEAD = 'date,file,url,seconds,views,likes,saves,comments,shares,like_rate_pct,caption,sound';
const row = (handle, id, [views, likes, saves, comments, shares], caption = '', sound = 'original sound', file = `${id}.mp4`) =>
  ['2026-10-14 21:03', file, `https://www.tiktok.com/@${handle}/video/${id}`, 11, views, likes, saves, comments, shares, '4.6',
    /[",]/.test(caption) ? `"${caption.replace(/"/g, '""')}"` : caption, /[",]/.test(sound) ? `"${sound.replace(/"/g, '""')}"` : sound].join(',');
const fmpt = [idAt(30), idAt(29), idAt(28)];
const fred = idAt(50);
const fmptFile = (day, views = [845, 832, 4]) => ({ file: `feedmeplzthanks2/stats-${day}.csv`, text: [HEAD,
  row('feedmeplzthanks2', fmpt[0], [views[0], 39, 2, 0, 0]),
  row('feedmeplzthanks2', fmpt[1], [views[1], 89, 2, 0, 0], 'we all need that friend #feedme'),
  row('feedmeplzthanks2', fmpt[2], [views[2], 3, 1, 0, 0], '#fyp #lowcortisollife #feedme', 'original sound', `${fmpt[2]}-photos/`),
].join('\n') });
const fredFile = day => ({ file: `plsfeedmefirst/stats-${day}.csv`, text: ['date,file,url,seconds,views,likes,saves,comments,shares,caption,format,sound',
  `2026-10-08 17:14,x.mp4,https://www.tiktok.com/@plsfeedmefirst/video/${fred}?is_from_webapp=1,17,643,20,2,0,1,I’m so hungry :d #feedme ,h264_540p - 576x1024,"Super Mario Bros. Main Theme (From ""Super Mario Bros."")"`].join('\r\n') });
const comparison = day => ({ file: `accounts/comparison-${day}.csv`, text: ['account,videos,views,followers',
  'plsfeedmefirst,4,890,7', 'feedmeplzthanks2,14,8409,5', 'feedmeplzthanks (all),36,604599,324'].join('\n') });
const NAMES = { plsfeedmefirst: 'Fred May', feedmeplzthanks2: 'FeedMe Please Thanks 2' };

test('a CSV is read as a spreadsheet writes it: quotes, doubled quotes, commas, line breaks, a BOM, Windows line ends', () => {
  const rows = stats.parseCsv('﻿Date,Caption,Sound\r\n2026-10-14,"one, two","say ""hi"""\r\n\r\n2026-10-15,"a\nb",x\n');
  assert.deepEqual(rows.map(r => ({ ...r })), [
    { date: '2026-10-14', caption: 'one, two', sound: 'say "hi"', line: 2 },
    { date: '2026-10-15', caption: 'a\nb', sound: 'x', line: 4 },
  ]);
  assert.deepEqual(stats.parseCsv(''), []);
});

test('when the numbers were read: the day in the file\'s name at noon, or --taken; never a day still to come', () => {
  assert.deepEqual(stats.takenOf('creative/accounts/frank.mey2/stats-2026-10-19.csv', null, { now: new Date(2026, 9, 20) }), { at: noon('2026-10-19'), day: '2026-10-19' });
  const exact = stats.takenOf('stats.csv', '2026-10-19 10:52', { now: new Date(2026, 9, 20) });
  assert.equal(exact.at, new Date(2026, 9, 19, 10, 52).toISOString().slice(0, 19).replace('T', ' '));
  assert.equal(stats.takenOf('stats-2026-10-20.csv', null, { now: new Date(2026, 9, 20, 9, 30) }).at, new Date(2026, 9, 20, 9, 30).toISOString().slice(0, 19).replace('T', ' '),
    'today\'s file before noon: read now');
  assert.throws(() => stats.takenOf('stats.csv'), /has no date in its name/);
  assert.throws(() => stats.takenOf('stats-2026-10-19.csv', '19/10'), /--taken takes a day/);
  assert.throws(() => stats.takenOf('stats-2026-02-30.csv'), /not a day on the calendar/);
  assert.throws(() => stats.takenOf('stats-2026-10-21.csv', null, { now: new Date(2026, 9, 20) }), /has not happened yet/);
});

test('a post\'s time comes from its video id; a piece is named after its caption, without the hashtags', () => {
  assert.equal(stats.postedAtOf('7696601064933428512').toISOString(), '2026-10-14T19:02:59.000Z');
  assert.equal(stats.postedAtOf('123'), null);
  assert.equal(stats.titleOf('pls don’t disturb #feedme #food #fyp', 'feedmeplzthanks2', new Date()), 'pls don’t disturb');
  assert.equal(stats.titleOf('#fyp #food ', 'feedmeplzthanks2', new Date(2026, 9, 16, 9)), '@feedmeplzthanks2, 16 Oct');
});

test('the dry run plans every post on its account and writes nothing', async () => {
  const before = one('SELECT COUNT(*) n FROM productions').n;
  const p = await stats.plan([fmptFile(yesterday), fredFile(yesterday), comparison(yesterday)], { names: NAMES });
  assert.deepEqual(p.problems, []);
  assert.deepEqual(p.files.map(f => [f.name, f.kind, f.rows]), [[`feedmeplzthanks2/stats-${yesterday}.csv`, 'posts', 3],
    [`plsfeedmefirst/stats-${yesterday}.csv`, 'posts', 1], [`accounts/comparison-${yesterday}.csv`, 'followers', 3]]);
  assert.deepEqual(p.accounts.map(a => [a.handle, a.name, a.isNew]), [['feedmeplzthanks2', 'FeedMe Please Thanks 2', true], ['plsfeedmefirst', 'Fred May', true]]);
  assert.deepEqual(p.posts.map(x => [x.id, x.handle, x.action]), [...fmpt.map(id => [id, 'feedmeplzthanks2', 'new']), [fred, 'plsfeedmefirst', 'new']]);
  assert.equal(p.posts[3].url, `https://www.tiktok.com/@plsfeedmefirst/video/${fred}`, 'the link without its query');
  assert.equal(p.posts[3].sound, 'Super Mario Bros. Main Theme (From "Super Mario Bros.")');
  assert.deepEqual(p.posts[3].numbers, { views: 643, likes: 20, comments: 0, shares: 1, saves: 2 });
  assert.equal(p.posts[2].photo, true, 'a photo post: its file is a folder of photos');
  assert.deepEqual(p.followers.map(f => [f.handle, f.followers, f.day, f.action]), [['plsfeedmefirst', 7, yesterday, 'new'], ['feedmeplzthanks2', 5, yesterday, 'new']]);
  assert.match(p.skipped[0], /"feedmeplzthanks \(all\)" is not one of the accounts/);
  assert.equal(one('SELECT COUNT(*) n FROM productions').n, before);
  assert.equal(social.byHandle('tiktok', 'plsfeedmefirst'), null);
});

test('apply: a piece made outside Vetto, its post on its account and its numbers; the same files again add nothing', async () => {
  const files = [fmptFile(yesterday), fredFile(yesterday), comparison(yesterday)];
  const r = stats.apply(await stats.plan(files, { names: NAMES }), { userId: 1 });
  assert.deepEqual(r, { accounts: 2, handles: 0, pieces: 4, snapshots: 4, updated: 0, followers: 2 });
  const a = social.byHandle('tiktok', 'feedmeplzthanks2');
  assert.deepEqual([a.name, a.provisional], ['FeedMe Please Thanks 2', 1]);
  const m = one(`SELECT * FROM hand_posts WHERE post_id = ?`, fmpt[1]);
  assert.deepEqual([m.platform, m.url, m.account_id, m.posted_at], ['tiktok', `https://www.tiktok.com/@feedmeplzthanks2/video/${fmpt[1]}`, a.id,
    stats.postedAtOf(fmpt[1]).toISOString().slice(0, 19).replace('T', ' ')]);
  const piece = one('SELECT * FROM productions WHERE id = ?', m.production_id);
  assert.deepEqual([piece.kind, piece.upload_source, piece.upload_kind, piece.status, piece.title, piece.duration, piece.account_id, piece.song_kind, piece.song_title, piece.finished_at],
    ['upload', 'outside', 'video', 'done', 'we all need that friend', 11, a.id, 'tiktok', 'original sound', m.posted_at]);
  assert.equal(posted.captionOf(piece), 'we all need that friend #feedme', 'the caption as posted');
  assert.equal(one('SELECT upload_kind FROM productions p JOIN hand_posts m ON m.production_id = p.id WHERE m.post_id = ?', fmpt[2]).upload_kind, 'photo');
  const s = posted.latest(m.production_id);
  assert.deepEqual([s.source, s.views, s.likes, s.saves, s.comments, s.shares, s.taken_at], [posted.IMPORTED, 832, 89, 2, 0, 0, noon(yesterday)]);
  assert.equal(numbers.get(social.byHandle('tiktok', 'plsfeedmefirst').id, yesterday).followers, 7);
  assert.ok(!posted.toPost().some(x => x.p.upload_source === 'outside'), 'nothing to post: they are posted');

  const again = await stats.plan(files, { names: NAMES });
  assert.deepEqual(again.posts.map(x => x.action), ['same', 'same', 'same', 'same']);
  assert.deepEqual(again.followers.map(x => x.action), ['same', 'same']);
  assert.deepEqual(stats.apply(again), { accounts: 0, handles: 0, pieces: 0, snapshots: 0, updated: 0, followers: 0 });
  assert.equal(one(`SELECT COUNT(*) n FROM hand_posts WHERE post_id IN (${[...fmpt, fred].map(() => '?').join(', ')})`, ...fmpt, fred).n, 4, 'one post per video id');
  assert.equal(one('SELECT COUNT(*) n FROM metric_snapshots WHERE source = ?', posted.IMPORTED).n, 4);
});

test('a newer file adds numbers to the same posts; the same time with other numbers updates that snapshot', async () => {
  // read a minute ago: always after yesterday's noon read and never a time still to come (today's 00:01 was, just after
  // midnight). The day and the time are local, as --taken is.
  const ago = new Date(Date.now() - 60 * 1000);
  const day = today(ago);
  const taken = `${day} ${String(ago.getHours()).padStart(2, '0')}:${String(ago.getMinutes()).padStart(2, '0')}`;
  const newer = await stats.plan([fmptFile(day, [900, 850, 6])], { taken });
  assert.deepEqual(newer.posts.map(x => x.action), ['numbers', 'numbers', 'numbers']);
  assert.deepEqual(stats.apply(newer), { accounts: 0, handles: 0, pieces: 0, snapshots: 3, updated: 0, followers: 0 });
  const id = one('SELECT production_id FROM hand_posts WHERE post_id = ?', fmpt[0]).production_id;
  assert.equal(posted.latest(id).views, 900);
  assert.equal(all('SELECT * FROM metric_snapshots WHERE production_id = ?', id).length, 2, 'two reads, one post');

  const corrected = await stats.plan([fmptFile(day, [910, 850, 6])], { taken });
  assert.deepEqual(corrected.posts.map(x => x.action), ['update', 'same', 'same']);
  assert.equal(stats.apply(corrected).updated, 1);
  assert.equal(posted.latest(id).views, 910);
  assert.equal(all('SELECT * FROM metric_snapshots WHERE production_id = ?', id).length, 2);
});

test('the Posted page shows each imported post with its account and its numbers; its page opens', async () => {
  const page = await get('/to-post/posted');
  const m = one('SELECT * FROM hand_posts WHERE post_id = ?', fred);
  const item = page.slice(page.indexOf(`id="post-${m.production_id}-tiktok"`)).split('</li>')[0];
  assert.match(item, /Fred May · TikTok · /);
  assert.match(item, /643 views · share rate 0\.16% · 20 likes/);
  assert.match(item, /from TikTok, /);
  assert.match(item, new RegExp(`href="https://www.tiktok.com/@plsfeedmefirst/video/${fred}"`), 'Open post');
  assert.doesNotMatch(await get('/to-post'), new RegExp(`id="piece-${m.production_id}"`), 'not in the queue');
  for (const id of [m.production_id, one('SELECT production_id FROM hand_posts WHERE post_id = ?', fmpt[2]).production_id]) {
    const r = await fetch(`${base}/productions/${id}`, { headers: { cookie } });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /For <b>(Fred May|FeedMe Please Thanks 2)<\/b>/);
  }
  assert.match(await get('/to-post/tonight'), new RegExp(`name="post-${m.production_id}-tiktok-views"[^>]*placeholder="643"`), 'newer numbers can be typed tonight');
});

test('a post already in Vetto gets the numbers, never a second piece; a post marked by mistake loses its imported numbers', async () => {
  const meme = social.add({ name: 'Meme', platform: 'tiktok' });
  const piece = Number(run(`INSERT INTO productions (brand_id, kind, title, status, duration, outputs, account_id) VALUES (1, 'upload', 'made in Vetto', 'done', 8, '[]', ?)`, meme).lastInsertRowid);
  const vid = idAt(5);
  run(`INSERT INTO posts (brand_id, production_id, platform, post_id, url, account_id) VALUES (1, ?, 'tiktok', ?, ?, ?)`, piece, vid, `https://www.tiktok.com/@hongryroyalty/video/${vid}`, meme);
  const file = { file: `hongryroyalty/stats-${yesterday}.csv`, text: [HEAD, row('hongryroyalty', vid, [244, 10, 0, 1, 2])].join('\n') };
  let p = await stats.plan([file], { map: { hongryroyalty: 'meme' } });
  assert.deepEqual(p.problems, []);
  assert.deepEqual([p.accounts[0].account.id, p.accounts[0].learnsHandle], [meme, true], 'Meme by its name, and it learns the handle');
  assert.deepEqual([p.posts[0].action, p.posts[0].productionId, p.posts[0].note], ['numbers', piece, '']);
  const r = stats.apply(p);
  assert.deepEqual([r.pieces, r.snapshots, r.handles], [0, 1, 1]);
  assert.equal(social.get(meme).handle, 'hongryroyalty');
  assert.equal(posted.latest(piece).views, 244);

  // A post linked through the API is found by its video id too, and stays where it is.
  const linked = Number(run(`INSERT INTO productions (brand_id, kind, title, status, duration, outputs, tiktok_video_id) VALUES (1, 'generate', 'linked', 'done', 8, '[]', ?)`, idAt(4)).lastInsertRowid);
  const vid2 = one('SELECT tiktok_video_id v FROM productions WHERE id = ?', linked).v;
  p = await stats.plan([{ file: `hongryroyalty/stats-${yesterday}.csv`, text: [HEAD, row('hongryroyalty', vid2, [10, 1, 0, 0, 0])].join('\n') }]);
  assert.deepEqual([p.posts[0].action, p.posts[0].productionId], ['numbers', linked]);
  assert.match(p.posts[0].note, new RegExp(`already in Vetto as #${linked}, with no account: it stays there`));

  const m = one('SELECT id FROM hand_posts WHERE production_id = ?', piece);
  posted.unmark(m.id);
  assert.equal(all('SELECT * FROM metric_snapshots WHERE production_id = ?', piece).length, 0);
});

test('what cannot be read stops the import, row by row: nothing is written', async () => {
  const bad = { file: `frank.mey2/stats-${yesterday}.csv`, text: [HEAD,
    row('frank.mey2', idAt(3), ['lots', 3, 0, 0, 0]),
    '2026-10-14 22:28,x.mp4,https://vm.tiktok.com/ZMabc/,8,8,2,0,0,0,25.0,hi,Girl on Fire',
    row('frank.mey2', fmpt[0], [1, 1, 1, 1, 1]),
    row('frank.mey2', fmpt[0], [2, 1, 1, 1, 1]),
  ].join('\n') };
  const p = await stats.plan([bad, { file: 'nodate.csv', text: [HEAD, row('frank.mey2', idAt(3), [1, 1, 1, 1, 1])].join('\n') }], { names: { 'frank.mey2': 'Frank Mey' } });
  assert.equal(p.problems.length, 4);
  assert.match(p.problems.join('\n'), /nodate\.csv has no date in its name/);
  assert.match(p.problems.join('\n'), /line 2: views "lots" is not a count/);
  assert.match(p.problems.join('\n'), /line 3: "https:\/\/vm\.tiktok\.com\/ZMabc\/" is not the link of a TikTok or Instagram post/);
  assert.match(p.problems.join('\n'), /line 5: post \d+ is also in .*line 4, read at the same time with other numbers/);
  assert.throws(() => stats.apply(p), /Nothing written: 4 problems/);
  assert.equal(social.byHandle('tiktok', 'frank.mey2'), null);

  const taken = social.add({ name: 'Taken', platform: 'tiktok', handle: 'someone.else' });
  const q = await stats.plan([{ file: `frank.mey2/stats-${yesterday}.csv`, text: [HEAD, row('frank.mey2', idAt(2), [1, 1, 1, 1, 1])].join('\n') }], { map: { 'frank.mey2': String(taken) } });
  assert.match(q.problems[0], /"Taken" is @someone\.else, not @frank\.mey2/);
  social.archive(social.byHandle('tiktok', 'plsfeedmefirst').id);
  const r = await stats.plan([fredFile(yesterday)]);
  assert.match(r.problems[0], /"Fred May" is archived: restore it on Posting → Accounts first/);
  social.restore(social.byHandle('tiktok', 'plsfeedmefirst').id);
});

test('the script: a dry run by default, --apply backs up then writes, again writes nothing', () => {
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-stats-script-'));
  const env = { ...process.env, ENGINE_DATA_DIR: other, ENGINE_HYPIT_DIR: path.join(other, 'hypit') };
  const engine = path.resolve(import.meta.dirname, '..');
  const files = [fmptFile(yesterday), fredFile(yesterday), comparison(yesterday)].map(f => {
    const to = path.join(other, 'in', f.file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, f.text);
    return to;
  });
  const script = (...a) => execFileSync(process.execPath, ['scripts/import-tiktok-stats.js', '--brand', 'feedme', '--accounts', '../creative/accounts/accounts.json', ...files, ...a], { cwd: engine, env, encoding: 'utf8' });
  try {
    // The names of new accounts come from a file: without --accounts it stops and says so.
    assert.throws(() => execFileSync(process.execPath, ['scripts/import-tiktok-stats.js', '--brand', 'feedme', ...files], { cwd: engine, env, encoding: 'utf8', stdio: 'pipe' }),
      e => /--accounts/.test(e.stderr) && e.status === 1);
    let out = script();
    assert.match(out, /Fred Mey \(PS2\) \(@plsfeedmefirst\): new account, provisional · 1 post/);
    assert.match(out, /FMPT2 \(@feedmeplzthanks2\): new account, provisional · 3 posts/);
    assert.match(out, new RegExp(`new post +${fred} .* 643 views +20 likes +2 saves +0 comments +1 shares +"I’m so hungry :d #feedme"`));
    assert.match(out, /Followers: Fred Mey \(PS2\) 7 on .* · FMPT2 5 on /);
    assert.match(out, /4 rows: 4 posts on 2 accounts\. 4 new posts/);
    assert.match(out, /Dry run: nothing changed\. Add --apply/);
    const sqlite = new (db.constructor)(path.join(other, 'engine.db'));
    assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM hand_posts').get().n, 0);
    out = script('--apply');
    assert.match(out, /Backup: .*engine-before-tiktok-stats-/);
    assert.match(out, /Written: 2 new accounts, 0 handles learned, 4 new posts, 4 new snapshots, 0 updated, 2 followers counts\./);
    out = script('--apply');
    assert.match(out, /0 new posts .* 4 already in\.\nNothing to write\./);
    assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM hand_posts').get().n, 4);
    assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM metric_snapshots').get().n, 4);
    sqlite.close();
    assert.throws(() => script('--dry-run', '--apply'), /Pick one/);
    assert.throws(() => execFileSync(process.execPath, ['scripts/import-tiktok-stats.js', '--brand', 'feedme', '--accounts', 'scripts/brand1-accounts.json', path.join(other, 'nothing.csv')], { cwd: engine, env, encoding: 'utf8' }),
      e => /No such file/.test(e.stdout) && e.status === 1);
  } finally { fs.rmSync(other, { recursive: true, force: true }); }
});

// Instagram (2 Nov 2026): the public page of a post gives its likes, its comments and its day; views stay unknown.
const IG_HEAD = 'date,url,views,likes,comments,caption';
const igFile = (handle, day, rows) => ({ file: `instagram/${handle}/stats-${day}.csv`, text: [IG_HEAD, ...rows].join('\n') });
const IG_NAMES = { 'instagram/frank_mey_': 'Frank May (Real) IG' };

test('an Instagram post comes in on its Instagram account, keyed by its shortcode, with likes and comments only', async () => {
  const file = igFile('frank_mey_', yesterday, [`${yesterday},https://www.instagram.com/frank_mey_/reel/DfNE08UxZnt/,,2,0,Voyage voyage 😎`,
    `${yesterday},https://www.instagram.com/frank_mey_/p/DfNE9CDxPUG/?igsh=x,,1,0,"Not even the rain, can stop me."`]);
  const p = await stats.plan([file], { names: IG_NAMES });
  assert.deepEqual(p.problems, []);
  assert.deepEqual(p.accounts.map(a => [a.key, a.platform, a.name, a.isNew]), [['instagram/frank_mey_', 'instagram', 'Frank May (Real) IG', true]]);
  assert.deepEqual(p.posts.map(x => [x.platform, x.id, x.url]), [['instagram', 'DfNE08UxZnt', 'https://www.instagram.com/reel/DfNE08UxZnt/'],
    ['instagram', 'DfNE9CDxPUG', 'https://www.instagram.com/p/DfNE9CDxPUG/']]);
  assert.deepEqual(p.posts[0].numbers, { views: null, likes: 2, comments: 0, shares: null, saves: null });
  const r = stats.apply(p, { userId: 1 });
  assert.deepEqual([r.accounts, r.pieces, r.snapshots], [1, 2, 2]);
  const a = social.byHandle('instagram', 'frank_mey_');
  assert.deepEqual([a.name, a.platform, a.provisional], ['Frank May (Real) IG', 'instagram', 1]);
  const m = one(`SELECT * FROM hand_posts WHERE platform = 'instagram' AND post_id = 'DfNE08UxZnt'`);
  assert.equal(m.account_id, a.id);
  const s = posted.latest(m.production_id, 'instagram');
  assert.deepEqual([s.source, s.views, s.likes, s.comments], [posted.IMPORTED_INSTAGRAM, null, 2, 0]);
  assert.equal(posted.latest(m.production_id, 'tiktok'), null, 'not a TikTok number');
  assert.deepEqual((await stats.plan([file], { names: IG_NAMES })).posts.map(x => x.action), ['same', 'same']);

  // The same handle on TikTok is another account.
  const tt = await stats.plan([{ file: `frank_mey_/stats-${yesterday}.csv`, text: [HEAD, row('frank_mey_', idAt(1), [5, 1, 0, 0, 0])].join('\n') }]);
  assert.deepEqual(tt.accounts.map(x => [x.platform, x.isNew]), [['tiktok', true]]);
});

test('Accounts shows each account\'s posts, views, likes and followers, and imports the account files with one button', async () => {
  const day = today();
  const id = idAt(2);
  for (const f of [{ file: `weareextremelyhongry/stats-${day}.csv`, text: [HEAD, row('weareextremelyhongry', id, [65400, 21, 6, 0, 3], 'Stop scrolling #feedme')].join('\n') },
    { file: `comparison-${day}.csv`, text: 'account,videos,views,followers\nweareextremelyhongry,1,65400,11' },
    igFile('hongry.royalty', day, [`${day},https://www.instagram.com/hongry.royalty/reel/DfK6GOqi1qO/,,3,0,You don’t have to ask us twice`])]) {
    fs.mkdirSync(path.dirname(path.join(accountsDir, f.file)), { recursive: true });
    fs.writeFileSync(path.join(accountsDir, f.file), f.text);
  }
  assert.deepEqual(stats.accountFiles().map(f => path.relative(accountsDir, f.file)).sort(),
    [`comparison-${day}.csv`, `instagram/hongry.royalty/stats-${day}.csv`, `weareextremelyhongry/stats-${day}.csv`]);
  // The folder is the brand's only once its accounts.json says so: until then no card, and nothing to import.
  assert.equal(stats.accountsManifest(), null);
  assert.doesNotMatch(await get('/to-post/accounts'), /id="files"/);
  fs.writeFileSync(path.join(accountsDir, stats.MANIFEST), JSON.stringify({ brand: 'other-brand', names: {} }));
  assert.deepEqual(stats.brandFiles('feedme'), { files: [], names: {} }, 'another brand\'s folder');
  assert.doesNotMatch(await get('/to-post/accounts'), /id="files"/);
  fs.writeFileSync(path.join(accountsDir, stats.MANIFEST), '{ not json');
  assert.throws(() => stats.accountsManifest(), /accounts\.json is not valid JSON/);
  fs.writeFileSync(path.join(accountsDir, stats.MANIFEST), JSON.stringify({ brand: 'feedme',
    names: { weareextremelyhongry: 'We Are Extremely Hongry', 'instagram/hongry.royalty': 'Hongry Royalty IG' } }));
  assert.equal(stats.brandFiles('feedme').files.length, 3);
  let page = await get('/to-post/accounts');
  const card = page.slice(page.indexOf('id="files"')).split('</section>')[0];
  assert.match(card, /<b>We Are Extremely Hongry<\/b> \(@weareextremelyhongry\) <span class="pill">new account<\/span>:\s+1 new posts/);
  assert.match(card, /<b>Hongry Royalty IG<\/b> \(@hongry\.royalty, Instagram\)/);
  assert.match(card, /Followers: We Are Extremely Hongry 11 on /);
  assert.match(card, /action="\/to-post\/accounts\/import"/);

  const r = await fetch(`${base}/to-post/accounts/import`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  assert.equal(r.status, 302);
  const a = social.byHandle('tiktok', 'weareextremelyhongry');
  assert.equal(a.provisional, 1);
  page = await get('/to-post/accounts');
  const tr = page.slice(page.indexOf(`id="account-${a.id}"`)).split('</tr>')[0];
  assert.match(tr, /<td class="num">1<\/td><td class="num">65,400<\/td><td class="num">21<\/td>\s*<td class="num">11<span class="meta">/);
  const ig = page.slice(page.indexOf(`id="account-${social.byHandle('instagram', 'hongry.royalty').id}"`)).split('</tr>')[0];
  assert.match(ig, /<td class="num">1<\/td><td class="num">–<\/td><td class="num">3<\/td>/, 'no views on Instagram: unknown, never 0');
  assert.match(page.slice(page.indexOf('id="files"')).split('</section>')[0], /Everything in the files is in\./);
});
