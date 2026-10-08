// Ideas (lib/ideas.js, routes/ideas.js; Option B, 8 Oct 2026): every save with something on it, as a card with its
// poster, one state chip and where it came from; a stage filter whose counts are the chips'; the older saves folded,
// archived in one click with Undo. Nothing here is paid: no Claude call, no build.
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
  `INSERT INTO radar_items (url, platform, signal, author_name, analysis, analysis_status, status, created_at, pack) VALUES (?, 'tiktok', ?, ?, ?, 'done', 'analyzed', ?, ?)`,
  `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, signal, author,
  JSON.stringify({ format_name: format, adaptations: adaptations(oneLiners, deep) }), sql(Date.now() - days * DAY), pack ? JSON.stringify(pack) : null).lastInsertRowid);
const piece = (fields = {}) => {
  const f = { kind: 'upload', status: 'done', outputs: JSON.stringify([{ kind: 'video', file: 'x.mp4' }]), ...fields };
  return Number(run(`INSERT INTO productions (${Object.keys(f).join(', ')}) VALUES (${Object.keys(f).map(() => '?').join(', ')})`, ...Object.values(f)).lastInsertRowid);
};
const card = (page, id) => new RegExp(`href="/units/${id}">[\\s\\S]*?</a></li>`).exec(page)?.[0] || '';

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
  run(`INSERT INTO manual_posts (production_id, platform, url, posted_at) VALUES (?, 'instagram', 'https://www.instagram.com/reel/abc', CURRENT_TIMESTAMP)`, p);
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
  assert.ok(only.includes(`href="/units/${footage}"`) && !only.includes(`href="/units/${ready}"`));
  assert.match(await get('/ideas?show=nothing'), /aria-current="page">Active/, 'an unknown filter is Active');
  assert.match(await get('/ideas?show=posted', 2), new RegExp(`href="/units/${posted}"`));
  // The page's own content only: the menu around it marks the place by its address.
  const main = html => html.slice(html.indexOf('<div class="fb fb-ideas">'), html.indexOf('<div popover id="tip-ideas"'));
  assert.equal(main(await get('/units')), main(await get('/ideas')), '/units stays, showing the same list');
  run(`UPDATE radar_items SET status = 'archived' WHERE id = ?`, footage);
  assert.ok(!(await get('/ideas')).includes(`href="/units/${footage}"`), 'an archived save is not an idea');
  run(`UPDATE radar_items SET status = 'analyzed' WHERE id = ?`, footage);
});

test('older saves fold into one row; Dumitru archives them with one click and Undo brings them back', async () => {
  const page = await get('/ideas');
  assert.ok(!card(page, older), 'not in the active grid');
  assert.match(page, /<b>1 older save<\/b>/);
  assert.match(page, /<form method="post" action="\/ideas\/archive-older"><button>Archive 1<\/button><\/form>/);
  assert.doesNotMatch(await get('/ideas', 2), /archive-older/, 'Alina sees them, the archiving is Dumitru\'s');
  assert.match(await get('/ideas?older=1'), new RegExp(`id="older"[\\s\\S]*>Hide<[\\s\\S]*href="/units/${older}"`));
  assert.match(await post('/ideas/archive-older', {}, 2), /err=/);
  const to = await post('/ideas/archive-older');
  assert.equal(to, `/ideas?undo=${older}`);
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', older).status, 'archived');
  assert.match(await get(to), /1 save archived\. Nothing was deleted\.[\s\S]*action="\/ideas\/restore"/);
  assert.match(await post('/ideas/restore', { ids: String(older) }), /ok=1%20save%20is%20back/);
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', older).status, 'analyzed');
  assert.equal((await next.contentFlow()).saves >= 6, true);
});

test('a filter with nothing in it says so and points somewhere useful', async () => {
  run(`DELETE FROM manual_posts`);
  const page = await get('/ideas?show=posted');
  assert.match(page, /<h3>Nothing posted yet<\/h3>[\s\S]*href="\/to-post">Open the queue/);
  assert.match(page, /<a href="\/ideas\?show=posted" aria-current="page">Posted <span class="n">0/);
});

test('the Ideas page needs a login', async () => {
  for (const url of ['/ideas', '/units']) assert.equal((await fetch(base + url, { redirect: 'manual' })).status, 302);
});
