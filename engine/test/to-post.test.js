// The page to post from (routes/posting.js /to-post, lib/posted.js): every finished piece with no post yet, in the
// order to post it, with its caption to copy, the AI label and the sound to add, the TikTok draft for a video and the
// field for the post's link. A post made by hand (Instagram, or a TikTok photo post) is marked with its link, and its
// numbers are typed. TikTok runs in demo mode: nothing is sent or posted, no network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-to-post-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const posted = await import('../lib/posted.js');
const tiktok = await import('../lib/tiktok.js');
const production = await import('../lib/production.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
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
const images = kind => [{ kind: 'image', file: `${kind}-1.jpg`, label: 'One', mime: 'image/jpeg', ratio: '9:16', slide: kind === 'carousel' ? 1 : undefined },
  { kind: 'zip', file: `${kind}.zip`, label: 'All (zip)', mime: 'application/zip' }];
const make = (cols) => {
  const c = { status: 'done', duration: 1, ...cols, outputs: JSON.stringify(cols.outputs || video()) };
  const keys = Object.keys(c);
  return Number(run(`INSERT INTO productions (brand_id, ${keys.join(', ')}) VALUES (1, ${keys.map(() => '?').join(', ')})`, ...Object.values(c)).lastInsertRowid);
};

// What is ready today, as on 6 Oct 2026: our own material, an AI video and its voucher cuts, a static with a voucher,
// a carousel, and pieces built on another creator's video, one of them already in the TikTok drafts.
const own = make({ kind: 'upload', upload_kind: 'video', title: 'group chat relief', overlay: JSON.stringify({ beats: [], caption: 'when the group finally stops arguing about dinner' }),
  song_kind: 'tiktok', song_title: 'Invisible · Julius Dreisig', song_url: 'https://www.tiktok.com/music/invisible-1', finished_at: '2026-10-05 07:48:00' });
const carousel = make({ kind: 'carousel', title: 'Biggest mysteries', outputs: images('carousel'), finished_at: '2026-10-05 12:10:00' });
const ai = make({ kind: 'generate', title: 'Grand Prix', script: JSON.stringify({ caption: 'the real race is getting your order to the door. #feedmeplzthanks' }), finished_at: '2026-10-05 00:25:00' });
const cut = make({ kind: 'variant', parent_id: ai, variant_axis: 'offer', variant_note: '€10 sign-up voucher', title: 'Voucher cut, €10', overlay: JSON.stringify({ beats: [], caption: 'the real win is the doorstep.' }), finished_at: '2026-10-05 00:27:00' });
const statik = make({ kind: 'static', title: 'surprise me, get €10', outputs: images('static'), finished_at: '2026-10-05 00:33:00',
  design: JSON.stringify({ words: { voucher: 10 }, pictures: {}, ad: { primary_text: 'surprise me picks a dish for you. create an account, get your €10 voucher.' } }) });
const original = make({ kind: 'upload', upload_kind: 'video', upload_source: 'original', title: 'the graph does not lie', overlay: JSON.stringify({ beats: [], caption: 'the graph doesn\'t lie' }), finished_at: '2026-10-05 09:26:00' });
const drafted = make({ kind: 'upload', upload_kind: 'video', upload_source: 'original', title: '3am Feed Me', publish_id: 'v_inbox_file~test', publish_status: 'SEND_TO_USER_INBOX', finished_at: '2026-10-05 10:08:00' });
const notDone = make({ kind: 'generate', status: 'draft', title: 'Not made yet' });

test('the queue: own material first, then AI-made, then vouchers, then other creators\' videos, drafts first in a group', () => {
  const q = posted.toPost();
  assert.deepEqual(q.map(x => x.p.id), [own, carousel, ai, cut, statik, drafted, original]);
  assert.ok(!q.some(x => x.p.id === notDone), 'only a finished piece');
  assert.deepEqual(q.map(x => x.route), ['own', 'own', 'ai', 'ai', 'own', 'original', 'original']);
  assert.deepEqual(q.map(x => x.voucher), [false, false, false, true, true, false, false]);
  const variantOfOriginal = make({ kind: 'variant', parent_id: original, title: 'hook variant', finished_at: '2026-10-05 11:00:00' });
  assert.equal(posted.routeOf(production.get(variantOfOriginal)), 'original', 'a variant follows the piece it was made from');
  production.remove(variantOfOriginal);
});

test('the caption to copy: a video\'s words, a variant\'s, a static\'s ad text, or nothing', () => {
  assert.equal(posted.captionOf(production.get(ai)), 'the real race is getting your order to the door. #feedmeplzthanks');
  assert.equal(posted.captionOf(production.get(cut)), 'the real win is the doorstep.');
  assert.match(posted.captionOf(production.get(statik)), /^surprise me picks a dish for you/);
  assert.equal(posted.captionOf(production.get(carousel)), '');
});

test('the page: each piece a row with one action; under it its caption, AI label, sound, draft button and link field', async () => {
  tiktok.connectDemo();
  const page = await get('/to-post');
  assert.match(page, /<h1[^>]*>To post<\/h1>/);
  // To post is Studio's last tab (rebrand stage 3); its count stays
  assert.match(page, /<nav class="tabs" aria-label="Section"><a href="\/batches" >Batches<\/a><a href="\/productions" >Productions<\/a><a href="\/to-post" aria-current="page">To post<span class="n">7<\/span><\/a><a href="\/studio\/judge" >Judges<\/a><a href="\/studio\/hooks" >Hooks<\/a><\/nav>/);
  assert.doesNotMatch(page, /of 1,500, counted from 1 Oct/, 'the downloads are on Numbers now');
  assert.match(page, /posted today, of the 5-10 a day/, 'no account yet: the pace of the whole day');
  const order = [...page.matchAll(/class="q-row" id="piece-(\d+)"/g)].map(m => Number(m[1]));
  assert.deepEqual(order, [own, carousel, ai, cut, statik, drafted, original]);
  const card = id => page.split('<li class="q-row"').find(c => c.startsWith(` id="piece-${id}"`)).split('</ul></section>')[0];
  // One next step, with the only Spectrum button of the page: the first piece, shared.
  assert.match(page, new RegExp(`<h2 id="next-h">Share #${own}</h2>`));
  assert.equal([...page.matchAll(/class="button primary"/g)].length, 1, 'one primary button on the page (the bar\'s "Save a video" aside)');
  // The row: its action, then the rest in its menu.
  assert.match(card(own), new RegExp(`<a class="button " href="#piece-${own}" role="button" aria-controls="kit-${own}" aria-expanded="false" data-act="share"`));
  assert.match(card(own), /<span class="pill" title="Add the sound in the app when posting">Add the sound<\/span>/);
  assert.match(card(ai), /<span class="pill warn"[^>]*>Needs AI label<\/span>/);
  assert.match(card(carousel), /data-act="download"/);
  assert.match(card(drafted), /data-act="paste"[^>]*>Paste link</);
  assert.match(card(drafted), /<span class="pill ok">In TikTok drafts<\/span>/);
  assert.match(card(own), new RegExp(`<div popover id="more-${own}" class="q-menu"`));
  assert.match(card(own), /<b>Send to TikTok drafts<\/b>/, 'a video not sent yet can go to the drafts from its menu');
  assert.doesNotMatch(card(drafted), /<b>Send to TikTok drafts<\/b>/);
  assert.match(card(own), new RegExp(`<textarea class="copy" rows="3" readonly data-caption="${own}">when the group finally stops arguing about dinner</textarea>`));
  assert.match(card(own), /<b>Sound:<\/b> add <a href="https:\/\/www\.tiktok\.com\/music\/invisible-1"[^>]*>"Invisible · Julius Dreisig"<\/a> in the app\./);
  assert.match(card(own), /<b>AI label:<\/b> not needed\./);
  assert.match(card(own), /<input type="hidden" name="back" value="queue">/);
  assert.match(card(own), /To <b>Demo account<\/b>/, 'the account the draft goes to');
  assert.match(card(ai), /<b>AI label:<\/b> turn it on\./);
  assert.match(card(ai), /I will turn on TikTok&#39;s AI label for this post/);
  assert.match(card(cut), /Voucher: keep these to 1-2 posts/);
  assert.match(card(carousel), /No caption written for this piece/);
  assert.match(card(carousel), /Download the slides/);
  assert.doesNotMatch(card(carousel), /Send to TikTok drafts/, 'only a video goes to the drafts');
  assert.match(card(original), /Built on another creator's video: the rule for these is not decided yet/);
  assert.match(card(drafted), /In the TikTok drafts: open the draft in TikTok, post it/);
  assert.doesNotMatch(card(drafted), /Send to TikTok drafts/);
  for (const id of order) assert.match(card(id), new RegExp(`action="/to-post/${id}/posted"`));
  assert.match(page, /<form id="bulk" method="post" action="\/to-post\/bulk"/, 'the bar for several pieces at once');
  assert.match(await get('/to-post/posted'), /Nothing posted in the last 7 days/);
  assert.equal((await fetch(`${base}/posting?account=all`, { headers: { cookie }, redirect: 'manual' })).headers.get('location'), '/to-post?account=all');

  const prod = await get(`/productions/${own}`);
  assert.match(prod, /<a class="small" href="\/to-post">See everything to post today<\/a>/);
});

test('a draft sent from the page comes back to the piece there', async () => {
  const r = await post(`/productions/${own}/tiktok`, { back: 'queue' });
  assert.equal(where(r).pathname, '/to-post');
  assert.equal(where(r).hash, `#piece-${own}`);
  assert.match(msg(r), /^Sent to Demo account\./, 'the account it went to (#58)');
  assert.match(production.get(own).publish_id, /^demo_pub_/);
  const fromPage = await post(`/productions/${ai}/tiktok`, {});
  assert.equal(`${where(fromPage).pathname}${where(fromPage).hash}`, `/productions/${ai}#tiktok`, 'from the production page, back there');
});

test('mark as posted: a TikTok video is linked and measured, an Instagram post and a photo post are kept with typed numbers', async () => {
  posted.simulate(own);
  const link = posted.demoLink(production.get(own));
  let r = await post(`/to-post/${own}/posted`, { url: link });
  assert.match(msg(r), /is posted on TikTok\. The first numbers were pulled\./);
  assert.equal(where(r).pathname, '/to-post/posted', 'a post marked: to Posted, where it is now');
  assert.equal(production.get(own).tiktok_video_id, link.split('/').pop());

  r = await post(`/to-post/${carousel}/posted`, { url: 'instagram.com/p/DEMOcar8/?igsh=abc', views: '1.2K', likes: '80', saves: '' });
  assert.match(msg(r), /is posted on Instagram\. The numbers are saved\./);
  const ig = one('SELECT * FROM manual_posts WHERE production_id = ?', carousel);
  assert.deepEqual([ig.platform, ig.post_id, ig.url, ig.posted_by], ['instagram', 'DEMOcar8', 'https://www.instagram.com/p/DEMOcar8/', 2]);
  const m = posted.latest(carousel, 'instagram');
  assert.deepEqual([m.source, m.views, m.likes, m.saves, m.share_rate], ['typed:instagram', 1200, 80, null, null]);
  assert.equal(posted.latest(carousel), null, 'no TikTok numbers for it');

  r = await post(`/to-post/${statik}/posted`, { url: 'https://www.tiktok.com/@feedme/photo/7412345678901234599' });
  assert.match(msg(r), /is posted on TikTok\. Type its numbers tonight, at 21:00\./);
  assert.equal(one('SELECT platform FROM manual_posts WHERE production_id = ?', statik).platform, 'tiktok');
  assert.equal(production.get(statik).tiktok_video_id, null, 'a photo post is kept by hand, not pulled');

  assert.match(msg(await post(`/to-post/${cut}/posted`, { url: 'https://www.instagram.com/reel/DEMOcar8/' })), /already linked to production #/, 'a reel and a post share the shortcode');
  assert.match(msg(await post(`/to-post/${cut}/posted`, { url: 'https://example.com/post/1' })), /Paste the link of the post, from TikTok or Instagram/);
  assert.match(msg(await post(`/to-post/${cut}/posted`, { url: 'https://www.instagram.com/reel/NEWreel/', views: 'lots' })), /Views: type a number/);
  assert.equal(one('SELECT COUNT(*) n FROM manual_posts WHERE production_id = ?', cut).n, 0, 'nothing kept when a number is wrong');

  const q = posted.toPost().map(x => x.p.id);
  assert.deepEqual(q, [ai, cut, drafted, original], 'the posted pieces leave the queue');
  assert.equal(posted.postedToday(), 3);
});

test('numbers typed later, the posts of the week, and a post marked by mistake', async () => {
  assert.match(msg(await post(`/to-post/${statik}/numbers`, { platform: 'tiktok' })), /Type at least one number/);
  assert.match(msg(await post(`/to-post/${statik}/numbers`, { platform: 'youtube', views: '5' })), /Pick TikTok or Instagram/);
  assert.match(msg(await post(`/to-post/${statik}/numbers`, { platform: 'tiktok', views: '540', shares: '3' })), /Numbers saved/);
  assert.equal(posted.latest(statik).source, 'typed:tiktok');
  assert.equal(posted.latest(statik).share_rate, 3 / 540);

  const week = posted.recent();
  assert.deepEqual(week.map(x => x.production_id).sort(), [own, carousel, statik].sort());
  const page = await get('/to-post/posted');
  assert.match(page, /1,200 views · 80 likes<span class="meta">typed, /);
  assert.match(page, /Its numbers come from TikTok every 6 hours\./, 'a linked TikTok video is pulled, not typed');
  assert.doesNotMatch(page, /no numbers after 48 h/);

  // Not posted after all: the post and its typed numbers go, and the piece is back in the queue.
  run(`UPDATE manual_posts SET posted_at = datetime('now', '-3 days') WHERE production_id = ?`, statik);
  run(`DELETE FROM metric_snapshots WHERE production_id = ?`, statik);
  assert.match(await get('/to-post/posted'), /1 post has no numbers after 48 h/);
  const m = one('SELECT id FROM manual_posts WHERE production_id = ?', carousel);
  const r = await post(`/to-post/posts/${m.id}/remove`, {});
  assert.match(msg(r), new RegExp(`#${carousel} is back in the queue`));
  assert.equal(posted.latest(carousel, 'instagram'), null);
  assert.ok(posted.toPost().some(x => x.p.id === carousel));
  assert.match(msg(await post(`/to-post/posts/${m.id}/remove`, {})), /already removed/);
});

test('a new TikTok post on a video drops only its TikTok numbers, not the Instagram ones', async () => {
  const id = make({ kind: 'upload', upload_kind: 'video', title: 'Two platforms' });
  await posted.markPosted(id, 'https://www.instagram.com/reel/TWOplat/', { numbers: { views: '300' } });
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views) VALUES (1, ?, 'typed:tiktok', 100)`, id);
  run(`UPDATE productions SET tiktok_video_id = '7400000000000000001' WHERE id = ?`, id);
  run('DELETE FROM tiktok_accounts');
  await posted.link(id, 'https://www.tiktok.com/@feedme/video/7400000000000000002');
  assert.deepEqual(all('SELECT source FROM metric_snapshots WHERE production_id = ?', id).map(x => x.source), ['typed:instagram']);
});
