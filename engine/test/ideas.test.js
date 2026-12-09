// Ideas (lib/ideas.js, routes/ideas.js; Option B, 8 Oct 2026): every save with something on it, with its poster, one
// state chip and where it came from; the older saves folded. Since phase 6 (M9, 9 Dec 2026) the list is Batches and the
// page of one idea is /units/:id: /ideas and /ideas/:id send there. Nothing here is paid: no Claude call, no build.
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

test('one place for ideas (M9): /ideas sends to Batches, and an archived save is not an idea', async () => {
  for (const url of ['/ideas', '/ideas?show=footage']) {
    const r = await fetch(base + url, { redirect: 'manual', headers: { cookie: cookies[1] } });
    assert.deepEqual([r.status, r.headers.get('location')], [301, '/batches'], url);
  }
  assert.ok(ideas.list().some(r => r.id === footage));
  run(`UPDATE radar_items SET status = 'archived' WHERE id = ?`, footage);
  assert.ok(!ideas.list().some(r => r.id === footage), 'an archived save is not an idea');
  run(`UPDATE radar_items SET status = 'analyzed' WHERE id = ?`, footage);
});

test('older saves: a form still open from the old list archives them, and Restore brings them back', async () => {
  assert.match(await post('/ideas/archive-older', {}, 2), /^\/radar\?err=/, 'the archiving is Dumitru\'s');
  const to = await post('/ideas/archive-older');
  // One no for the batch (lib/taste.js): the page asks "Why? (optional)"; Restore takes the no back.
  const why = Number(/&why=(\d+)$/.exec(to)?.[1]);
  assert.match(to, /^\/radar\?archived=1&ok=1%20save%20archived\.%20Nothing%20was%20deleted\.&why=\d+$/);
  assert.equal(one('SELECT kind FROM taste_reasons WHERE id = ?', why).kind, 'older_saves');
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', older).status, 'archived');
  assert.match(await post('/ideas/restore', { ids: String(older) }), /^\/radar\?ok=1%20save%20is%20back/);
  assert.equal(one('SELECT id FROM taste_reasons WHERE id = ?', why), undefined, 'Restore takes the no back');
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', older).status, 'analyzed');
  assert.equal((await next.contentFlow()).saves >= 6, true);
});

// ---------------------------------------------------------------- one idea: /units/:id
const section = (page, cls) => new RegExp(`<[a-z]+ class="[^"]*${cls}[^"]*"[\\s\\S]*?</(?:section|ol|nav)>`).exec(page)?.[0] || '';

test('an idea\'s page is /units/:id: the path names the step it is on, and the next step comes from the data', async () => {
  run(`UPDATE productions SET duration = 7 WHERE radar_item_id = ?`, ready);
  const page = await get(`/units/${ready}`);
  assert.match(page, /<h1[^>]*>Bigger-Than-Life Chart<\/h1>/);
  const pathHtml = section(page, 'fb-path');
  assert.deepEqual([...pathHtml.matchAll(/<li class="(\w+)"[^>]*>(?:<span class="sr-only">Done: <\/span>)?([^<]+)</g)].map(m => [m[1], m[2]]),
    [['done', 'Saved'], ['done', 'Planned'], ['done', 'Made'], ['now', 'To post'], ['later', 'Results']], 'never "Posted" before a post (review #8)');
  assert.match(pathHtml, /<li class="now" aria-current="step">To post/);
  const nextHtml = section(page, 'fb-next');
  assert.match(nextHtml, /<h2 id="h-next">Post #\d+ and 1 more<\/h2>/);
  assert.match(nextHtml, /<a class="button primary" href="\/to-post">Open the queue<\/a>/);
  assert.match(page, /<a href="#plans">Plans <span class="n">\d+<\/span><\/a>[\s\S]*<a href="#results">Results <span class="n">0<\/span><\/a>/);
  assert.match(page, /<dt>Looks<\/dt><dd>TikTok Classic · Light · 7 s<\/dd>/, 'the length is read from the piece (review #12)');
  assert.equal((page.match(/<article class="card piece /g) || []).length, 2, 'one card per piece');
  assert.equal((await fetch(`${base}/units/99999`, { headers: { cookie: cookies[1] } })).status, 404);
  // The old page of one idea sends here, its tab as the section, its sheet and flash with it.
  for (const [from, to] of [[`/ideas/${ready}`, `/units/${ready}`], [`/ideas/${ready}?tab=pieces`, `/units/${ready}#pieces`],
    [`/ideas/${ready}?tab=plan&ok=Done`, `/units/${ready}?ok=Done#plans`], [`/ideas/${ready}?tab=plan&make=m3`, `/units/${ready}?make=m3#make`]]) {
    const r = await fetch(base + from, { redirect: 'manual', headers: { cookie: cookies[1] } });
    assert.deepEqual([r.status, r.headers.get('location')], [301, to], from);
  }
});

test('a plan that needs footage asks for it; the pictures\' yes is Dumitru\'s', async () => {
  const f = await get(`/units/${footage}`);
  assert.match(section(f, 'fb-path'), /<li class="now" aria-current="step">To make/);
  assert.match(section(f, 'fb-next'), /Film or send for “Group chat to one swipe”/);
  assert.match(section(await get(`/units/${approve}`), 'fb-next'), /Look at the pictures of #\d+/);
  assert.doesNotMatch(section(await get(`/units/${approve}`, 2), 'fb-next'), /Look at the pictures/, 'Alina does not get Dumitru\'s yes as her step');
});

let chatSave, mid;
test('"Make it" for a plan on the original: the account first, with today\'s pace; it comes back to the idea', async () => {
  chatSave = save({ format: 'Original repost', oneLiners: 1 });
  mid = Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text, plan) VALUES (1, ?, 'assistant', 'Here is a plan', ?)`, chatSave,
    JSON.stringify({ title: 'Repost with our words', route: 'original', funnel: 'TOFU' })).lastInsertRowid);
  let page = await get(`/units/${chatSave}`);
  assert.match(section(page, 'fb-next'), new RegExp(`Make “Repost with our words”[\\s\\S]*href="/units/${chatSave}\\?make=m${mid}#make" data-open-make="m${mid}">Make it`));
  assert.match(page, new RegExp(`<form method="post" action="/radar/${chatSave}/chat/${mid}/make">\\s*<input type="hidden" name="back" value="/units/${chatSave}">`));
  assert.match(page, /No account yet: the piece is made without one/);
  const social = await import('../lib/social-accounts.js');
  const meme = social.add({ name: 'Meme', platform: 'tiktok', daily_target: 3 });
  social.add({ name: 'FeedMe', platform: 'tiktok', daily_target: 1 });
  page = await get(`/units/${chatSave}`);
  assert.match(page, new RegExp(`<input type="radio" name="account" value="${meme}" id="mk-${meme}" checked>`), 'the account shortest today is suggested');
  assert.match(page, /<b>Meme<\/b><small class="short">0 of 3 posted today · 3 short<\/small>/);
  assert.match(page, /<span class="pill tint">Suggested<\/span>/);
  assert.match(page, /Plan: Repost with our words/);
  assert.match(page, /1 spin from the analysis, not planned/);
  // The make answers on the idea's page (here a plan that is not on the original is refused, so nothing renders).
  run(`UPDATE adapt_messages SET plan = ? WHERE id = ?`, JSON.stringify({ title: 'Repost with our words', route: 'film' }), mid);
  assert.match(await post(`/radar/${chatSave}/chat/${mid}/make`, { back: `/units/${chatSave}` }), new RegExp(`^/units/${chatSave}\\?err=.*#pieces$`));
  assert.match(await post(`/radar/${chatSave}/chat/${mid}/make`, { back: `/ideas/${chatSave}` }), new RegExp(`^/units/${chatSave}\\?err=.*#pieces$`), 'a sheet open from before M9');
  assert.match(await post(`/radar/${chatSave}/chat/${mid}/make`, { back: '//elsewhere.example' }), new RegExp(`^/radar/${chatSave}\\?err=.*#msg-${mid}$`), 'any other address goes back to the save');
});

test('results: a posted piece with numbers shows them, and "Make another like this" sits next to them', async () => {
  const p = one('SELECT id FROM productions WHERE radar_item_id = ?', posted).id;
  run(`INSERT INTO manual_posts (brand_id, production_id, platform, url, posted_at) VALUES (1, ?, 'instagram', 'https://www.instagram.com/reel/abc', CURRENT_TIMESTAMP)`, p);
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, likes, shares) VALUES (1, ?, 'typed:instagram', 12400, 900, 104)`, p);
  const page = await get(`/units/${posted}`);
  assert.match(section(page, 'fb-results'), /<dt>Views<\/dt><dd>12\.4K<\/dd>/);
  assert.match(page, /<section class="fb fb-idea" id="results"/);
  assert.match(page, />Make another like this</);
  assert.match(section(page, 'fb-path'), /<span class="sr-only">Done: <\/span>Results/);
  assert.match(section(page, 'fb-next'), /Make another like this/);
});

test('an archived save keeps its unit page, without the idea\'s parts', async () => {
  run(`UPDATE radar_items SET status = 'archived' WHERE id = ?`, footage);
  const page = await get(`/units/${footage}`);
  assert.doesNotMatch(page, /class="card fb-next"/);
  assert.match(page, /id="original"/);
  run(`UPDATE radar_items SET status = 'analyzed' WHERE id = ?`, footage);
});

test('the idea pages need a login', async () => {
  assert.equal((await fetch(`${base}/units/${ready}`, { redirect: 'manual' })).status, 302);
  // /units is the old address of the list: it sends to /ideas, which sends to Batches, which asks for the login
  const old = await fetch(`${base}/units?show=ready`, { redirect: 'manual' });
  assert.deepEqual([old.status, old.headers.get('location')], [301, '/ideas?show=ready']);
  assert.equal((await fetch(`${base}/batches`, { redirect: 'manual' })).status, 302);
});
