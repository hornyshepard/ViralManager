// Ideas (lib/ideas.js, routes/ideas.js; Option B, 8 Oct 2026): every save with something on it, as a card with its
// poster, one state chip and where it came from; a stage filter whose counts are the chips'; the older saves folded,
// archived in one click with Undo. Nothing here is paid: no Claude call, no build.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ideas-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const next = await import('../lib/next.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const ideas = await import('../lib/ideas.js');

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    cookies[uid] = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (url, uid = 1) => (await fetch(base + url, { headers: { cookie: cookies[uid] } })).text();
const post = async (url, form = {}, uid = 1) => (await fetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form),
  headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' } })).headers.get('location');
const DAY = 86400000;
const sql = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const adaptations = (oneLiners = 0, deep = []) => [...Array.from({ length: oneLiners }, (_, k) => ({ title: `Line ${k + 1}`, hook: 'h' })), ...deep];
const save = ({ author = 'creator', format = '', oneLiners = 0, deep = [], signal = 'save', days = 1, pack = null } = {}) => Number(run(
  `INSERT INTO radar_items (brand_id, url, platform, signal, author_name, analysis, analysis_status, status, created_at, pack) VALUES (1, ?, 'tiktok', ?, ?, ?, 'done', 'analyzed', ?, ?)`,
  `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, signal, author,
  JSON.stringify({ format_name: format, adaptations: adaptations(oneLiners, deep) }), sql(Date.now() - days * DAY), pack ? JSON.stringify(pack) : null).lastInsertRowid);
const piece = (fields = {}) => {
  const f = { kind: 'upload', status: 'done', outputs: JSON.stringify([{ kind: 'video', file: 'x.mp4' }]), ...fields };
  return Number(run(`INSERT INTO productions (brand_id, ${Object.keys(f).join(', ')}) VALUES (1, ${Object.keys(f).map(() => '?').join(', ')})`, ...Object.values(f)).lastInsertRowid);
};
const card = (page, id) => new RegExp(`href="/ideas/${id}">[\\s\\S]*?</a></li>`).exec(page)?.[0] || '';

let ready, footage, approve, posted, fix, older, study, empty;
test('each save has one stage: what it waits on, closest to a post first', () => {
  ready = save({ format: 'Bigger-Than-Life Chart', author: 'Zgeginho', pack: { kind: 'video', sheets: { hook: 'sheet.jpg' } } });
  piece({ radar_item_id: ready, adaptation: 0, title: 'one' });
  piece({ radar_item_id: ready, adaptation: 0, title: 'two' });
  footage = save({ format: 'Chat build-up', deep: [{ title: 'Group chat to one swipe', deep: true, route: 'film', set: new Date().toISOString() }] });
  approve = save({ format: 'Hater walk' });
  piece({ radar_item_id: approve, kind: 'generate', status: 'pictures', outputs: '[]', estimate_usd: 1.2 });
  posted = save({ format: 'Posted one' });
  const p = piece({ radar_item_id: posted });
  run(`INSERT INTO manual_posts (brand_id, production_id, platform, url, posted_at) VALUES (1, ?, 'instagram', 'https://www.instagram.com/reel/abc', CURRENT_TIMESTAMP)`, p);
  fix = save({ format: 'Fix me' });
  piece({ radar_item_id: fix, kind: 'generate', status: 'draft', script_status: 'done', script: '{}', outputs: '[]' });
  older = save({ format: 'Old one', oneLiners: 3, days: 20 });
  study = save({ format: 'A study', oneLiners: 2, signal: 'study' });
  empty = save({ format: 'Nothing yet' });

  const rows = new Map(ideas.list().map(r => [r.id, r]));
  assert.deepEqual([ready, footage, approve, posted, fix, older].map(id => [rows.get(id).key, rows.get(id).label]), [
    ['ready', '2 ready'], ['footage', 'Needs footage'], ['approve', 'To approve'], ['posted', 'Posted'], ['fix', 'Needs a fix'], ['new', '3 spins']]);
  assert.ok(!rows.has(study) && !rows.has(empty), 'an account study with no piece and a save with nothing on it stay in the Radar');
  assert.equal(rows.get(older).older, true);
  assert.equal(rows.get(ready).older, false);
  assert.ok(![...rows.values()].some(r => r.label === 'Making'), '"Making" only while something renders (review B #19)');
  assert.deepEqual(rows.get(ready).poster, { src: `/radar/${ready}/media/sheet.jpg`, cell: true });
  assert.equal(rows.get(ready).source.split(' · ').slice(0, 2).join(' · '), 'Zgeginho · TikTok');
});

test('the page: a card per idea, one chip, the filter counts are the chips\' counts, and archived saves are out', async () => {
  const page = await get('/ideas');
  assert.match(page, /<h1>Ideas<\/h1>/);
  assert.match(page, /Every save and what we made from it\./);
  const c = card(page, ready);
  assert.match(c, /class="fb-card-title fb-clip2" title="Bigger-Than-Life Chart">Bigger-Than-Life Chart</);
  assert.equal((c.match(/class="pill/g) || []).length, 1, 'one chip');
  assert.match(c, /<img class="cell" src="\/radar\/\d+\/media\/sheet\.jpg" alt="" loading="lazy"/);
  assert.match(card(page, approve), /class="fb-frame none"/, 'no picture: a quiet tile, no "No frame yet"');
  assert.doesNotMatch(page, /No frame yet/);
  const counts = Object.fromEntries([...page.matchAll(/<a href="\/ideas(?:\?show=(\w+))?"[^>]*>[^<]+<span class="n">(\d+)/g)].map(m => [m[1] || 'active', Number(m[2])]));
  assert.deepEqual(counts, { active: 5, footage: 1, approve: 1, ready: 1, posted: 1 });
  assert.match(page, /<a href="\/ideas" aria-current="page">Active/);
  const only = await get('/ideas?show=footage');
  assert.ok(only.includes(`href="/ideas/${footage}"`) && !only.includes(`href="/ideas/${ready}"`));
  assert.match(await get('/ideas?show=nothing'), /aria-current="page">Active/, 'an unknown filter is Active');
  assert.match(await get('/ideas?show=posted', 2), new RegExp(`href="/ideas/${posted}"`));
  // The page's own content only: the menu around it marks the place by its address.
  const main = html => html.slice(html.indexOf('<div class="fb fb-ideas">'), html.indexOf('<div popover id="tip-ideas"'));
  assert.equal(main(await get('/units')), main(await get('/ideas')), '/units stays, showing the same list');
  run(`UPDATE radar_items SET status = 'archived' WHERE id = ?`, footage);
  assert.ok(!(await get('/ideas')).includes(`href="/ideas/${footage}"`), 'an archived save is not an idea');
  run(`UPDATE radar_items SET status = 'analyzed' WHERE id = ?`, footage);
});

test('older saves fold into one row; Dumitru archives them with one click and Undo brings them back', async () => {
  const page = await get('/ideas');
  assert.ok(!card(page, older), 'not in the active grid');
  assert.match(page, /<b>1 older save<\/b>/);
  assert.match(page, /<form method="post" action="\/ideas\/archive-older"><button>Archive 1<\/button><\/form>/);
  assert.doesNotMatch(await get('/ideas', 2), /archive-older/, 'Alina sees them, the archiving is Dumitru\'s');
  assert.match(await get('/ideas?older=1'), new RegExp(`id="older"[\\s\\S]*>Hide<[\\s\\S]*href="/ideas/${older}"`));
  assert.match(await post('/ideas/archive-older', {}, 2), /err=/);
  const to = await post('/ideas/archive-older');
  // One no for the batch (lib/taste.js): the page asks "Why? (optional)" under the Undo; Undo takes the no back.
  const why = Number(/^\/ideas\?undo=(\d+)&why=(\d+)$/.exec(to)?.[2]);
  assert.equal(to, `/ideas?undo=${older}&why=${why}`);
  assert.equal(one('SELECT kind FROM taste_reasons WHERE id = ?', why).kind, 'older_saves');
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', older).status, 'archived');
  assert.match(await get(to), /1 save archived\. Nothing was deleted\.[\s\S]*action="\/ideas\/restore"/);
  assert.match(await get(to), new RegExp(`class="why-toast toast"[^>]*data-why="${why}"`));
  assert.match(await post('/ideas/restore', { ids: String(older) }), /ok=1%20save%20is%20back/);
  assert.equal(one('SELECT id FROM taste_reasons WHERE id = ?', why), undefined, 'Undo takes the no back');
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', older).status, 'analyzed');
  assert.equal((await next.contentFlow()).saves >= 6, true);
});

test('a filter with nothing in it says so and points somewhere useful', async () => {
  run(`DELETE FROM manual_posts`);
  const page = await get('/ideas?show=posted');
  assert.match(page, /<h3>Nothing posted yet<\/h3>[\s\S]*href="\/to-post">Open the queue/);
  assert.match(page, /<a href="\/ideas\?show=posted" aria-current="page">Posted <span class="n">0/);
});

// ---------------------------------------------------------------- one idea
const section = (page, cls) => new RegExp(`<[a-z]+ class="[^"]*${cls}[^"]*"[\\s\\S]*?</(?:section|ol|nav)>`).exec(page)?.[0] || '';

test('an idea\'s page: the path names the step it is on, and the next step comes from the data', async () => {
  run(`UPDATE productions SET duration = 7 WHERE radar_item_id = ?`, ready);
  const page = await get(`/ideas/${ready}`);
  assert.match(page, /<h1>Bigger-Than-Life Chart<\/h1>/);
  const pathHtml = section(page, 'fb-path');
  assert.deepEqual([...pathHtml.matchAll(/<li class="(\w+)"[^>]*>(?:<span class="sr-only">Done: <\/span>)?([^<]+)</g)].map(m => [m[1], m[2]]),
    [['done', 'Saved'], ['done', 'Planned'], ['done', 'Made'], ['now', 'To post'], ['later', 'Results']], 'never "Posted" before a post (review #8)');
  assert.match(pathHtml, /<li class="now" aria-current="step">To post/);
  const nextHtml = section(page, 'fb-next');
  assert.match(nextHtml, /<h2 id="h-next">Post #\d+ and 1 more<\/h2>/);
  assert.match(nextHtml, /<a class="button primary" href="\/to-post">Open the queue<\/a>/);
  assert.match(page, new RegExp(`<a href="/ideas/${ready}\\?tab=pieces" aria-current="page">Pieces<span class="n">2</span>`), 'it opens on the tab of its step');
  assert.match(page, /TikTok Classic · Light · 7 s/, 'the length is read from the piece (review #12)');
  assert.equal((page.match(/class="fb-piece"/g) || []).length, 2, 'one link per piece');
  for (const tab of ['original', 'plan', 'ads', 'results']) assert.match(await get(`/ideas/${ready}?tab=${tab}`), new RegExp(`tab=${tab}" aria-current="page"`));
  assert.equal((await fetch(`${base}/ideas/99999`, { headers: { cookie: cookies[1] } })).status, 404);
});

test('a plan that needs footage asks for it; the pictures\' yes is Dumitru\'s', async () => {
  const f = await get(`/ideas/${footage}`);
  assert.match(section(f, 'fb-path'), /<li class="now" aria-current="step">To make/);
  assert.match(section(f, 'fb-next'), /Film or send for “Group chat to one swipe”/);
  assert.match(f, /tab=plan" aria-current="page"/);
  assert.match(section(await get(`/ideas/${approve}`), 'fb-next'), /Look at the pictures of #\d+/);
  assert.doesNotMatch(section(await get(`/ideas/${approve}`, 2), 'fb-next'), /Look at the pictures/, 'Alina does not get Dumitru\'s yes as her step');
});

let chatSave, mid;
test('"Make it" for a plan on the original: the account first, with today\'s pace; it comes back to the idea', async () => {
  chatSave = save({ format: 'Original repost', oneLiners: 1 });
  mid = Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text, plan) VALUES (1, ?, 'assistant', 'Here is a plan', ?)`, chatSave,
    JSON.stringify({ title: 'Repost with our words', route: 'original', funnel: 'TOFU' })).lastInsertRowid);
  let page = await get(`/ideas/${chatSave}`);
  assert.match(section(page, 'fb-next'), new RegExp(`Make “Repost with our words”[\\s\\S]*href="/ideas/${chatSave}\\?tab=plan&(?:amp;)?make=m${mid}#make" data-open-make="m${mid}">Make it`));
  assert.match(page, new RegExp(`<form method="post" action="/radar/${chatSave}/chat/${mid}/make">\\s*<input type="hidden" name="back" value="/ideas/${chatSave}">`));
  assert.match(page, /No account yet: the piece is made without one/);
  const social = await import('../lib/social-accounts.js');
  const meme = social.add({ name: 'Meme', platform: 'tiktok', daily_target: 3 });
  social.add({ name: 'FeedMe', platform: 'tiktok', daily_target: 1 });
  page = await get(`/ideas/${chatSave}`);
  assert.match(page, new RegExp(`<input type="radio" name="account" value="${meme}" id="mk-${meme}" checked>`), 'the account shortest today is suggested');
  assert.match(page, /<b>Meme<\/b><small class="short">0 of 3 posted today · 3 short<\/small>/);
  assert.match(page, /<span class="pill tint">Suggested<\/span>/);
  assert.match(page, /Plan: Repost with our words/);
  assert.match(await get(`/ideas/${chatSave}?tab=plan`), /1 spin from the analysis, not planned/);
  // The make answers on the idea's page (here a plan that is not on the original is refused, so nothing renders).
  run(`UPDATE adapt_messages SET plan = ? WHERE id = ?`, JSON.stringify({ title: 'Repost with our words', route: 'film' }), mid);
  assert.match(await post(`/radar/${chatSave}/chat/${mid}/make`, { back: `/ideas/${chatSave}` }), new RegExp(`^/ideas/${chatSave}\\?tab=pieces&err=`));
  assert.match(await post(`/radar/${chatSave}/chat/${mid}/make`, { back: '//elsewhere.example' }), new RegExp(`^/radar/${chatSave}\\?err=.*#msg-${mid}$`), 'any other address goes back to the save');
});

test('results: a posted piece with numbers shows them, and "Make another like this" sits next to them', async () => {
  const p = one('SELECT id FROM productions WHERE radar_item_id = ?', posted).id;
  run(`INSERT INTO manual_posts (brand_id, production_id, platform, url, posted_at) VALUES (1, ?, 'instagram', 'https://www.instagram.com/reel/abc', CURRENT_TIMESTAMP)`, p);
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, likes, shares) VALUES (1, ?, 'typed:instagram', 12400, 900, 104)`, p);
  const page = await get(`/ideas/${posted}?tab=results`);
  assert.match(page, /<dt>Views<\/dt><dd>12\.4K<\/dd>/);
  assert.match(page, />Make another like this</);
  assert.match(section(page, 'fb-path'), /<span class="sr-only">Done: <\/span>Results/);
  assert.match(section(page, 'fb-next'), /Make another like this/);
});

test('the Ideas pages need a login', async () => {
  for (const url of ['/ideas', `/ideas/${ready}`]) assert.equal((await fetch(base + url, { redirect: 'manual' })).status, 302);
  // /units is the old address of the list: it sends to /ideas, which asks for the login
  const old = await fetch(`${base}/units?show=ready`, { redirect: 'manual' });
  assert.deepEqual([old.status, old.headers.get('location')], [301, '/ideas?show=ready']);
});
