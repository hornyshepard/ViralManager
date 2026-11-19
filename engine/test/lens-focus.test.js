// Lens's two alive blocks on /radar (PLAN-ALIVE.md parts 11 and 12; lib/radar-focus.js, public/fx/lens.js): the latest
// saves with a picture as a fan (the server draws the still row), and In focus: the save with the most look-alikes
// among the recent saves, or the latest analysed one, opened big behind reeded glass by Focus. Nothing without saves.
// Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-lens-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const PACK_DIR = (await import('../lib/brand-files.js')).brandDir('radar', 1);   // brand 1's radar packs (lib/brand-files.js)
const focus = await import('../lib/radar-focus.js');
const anatomy = await import('../lib/anatomy.js');

let server, base, cookie;
const get = async u => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const label = value => ({ version: anatomy.VERSION, labels: { hook_type: { value, confidence: 0.9 } } });
const save = ({ author, status = 'done', analysis = null, pack = null }) => Number(run(
  `INSERT INTO radar_items (brand_id, url, platform, author_name, analysis, analysis_status, pack) VALUES (1, ?, 'tiktok', ?, ?, ?, ?)`,
  `https://www.tiktok.com/@${author}/video/${Math.floor(Math.random() * 1e12)}`, author, analysis && JSON.stringify(analysis), status, pack && JSON.stringify(pack)).lastInsertRowid);
const PACK = { kind: 'video', sheets: { hook: 'sheet.jpg', timeline: [], stamps: [] } };
const block = (t, id) => t.match(new RegExp(`<section class="lens-block" aria-labelledby="${id}"[\\s\\S]*?</section>`))?.[0] || '';

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('without saves, neither block is drawn', async () => {
  const t = await get('/radar');
  assert.match(t, /data-space="lens"/);
  assert.doesNotMatch(t, /class="lens-row"|data-alive="fan"|lf-fm/);
  assert.equal(focus.pick([]), null);
});

let quiet;
test('saves with no picture: no fan; In focus still shows the latest analysed one, without a picture or a "Seen"', async () => {
  quiet = save({ author: 'no_picture', analysis: { format_name: 'Quiet POV', hook: { verbal: 'Nobody asked', why: 'it names the moment' } } });
  const t = await get('/radar');
  assert.doesNotMatch(t, /data-alive="fan"/, 'no picture, no fan');
  const f = block(t, 'lf-focus-h');
  assert.match(f, /<h2 id="lf-focus-h">In focus<\/h2>/);
  assert.match(f, /<span class="lf-pic art" aria-hidden="true"><\/span>/);
  assert.match(f, /<b>Quiet POV<\/b>/);
  assert.doesNotMatch(f, /<dt>Seen<\/dt>/, 'no pattern data: nothing is said about look-alikes');
});

let a, b, c, d, e;
test('the fan: the newest saves with a picture, as a still row of same-origin covers, at most six', async () => {
  a = save({ author: 'alpha', analysis: { format_name: 'Question first', anatomy: label('curiosity') }, pack: PACK });
  b = save({ author: 'bravo', analysis: { format_name: 'Gap opener', format_definition: 'A question the video answers at the end',
    hook: { verbal: 'What is the biggest mystery of dinner?', why: 'it stops the thumb before the face shows' }, anatomy: label('curiosity') }, pack: PACK });
  c = save({ author: 'charlie', analysis: { format_name: 'Me when', anatomy: label('identity') }, pack: PACK });
  d = save({ author: 'delta', analysis: { format_name: 'No frames', anatomy: label('curiosity') } });   // a look-alike with no picture
  e = save({ author: 'echo', status: 'waiting', pack: PACK });   // not analysed yet: in the fan, never the pick
  const t = await get('/radar');
  const f = block(t, 'lf-fan-h');
  assert.match(f, /<h2 id="lf-fan-h">Latest saves<\/h2>/);
  assert.match(f, /<div class="lf-fan" data-alive="fan" data-keep>/);
  const srcs = [...f.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(srcs, [e, c, b, a].map(id => `/radar/${id}/cover`), 'newest first, only the ones with a picture');
  assert.match(f, /<a href="\/radar\/\d+"><img src="\/radar\/\d+\/cover" alt="echo"/);
  for (let n = 0; n < 5; n++) save({ author: `more${n}`, status: 'waiting', pack: PACK });
  assert.equal((block(await get('/radar'), 'lf-fan-h').match(/<li>/g) || []).length, focus.FAN_MAX);
  assert.ok(fs.readFileSync(path.join(import.meta.dirname, '../lib/html.js'), 'utf8').includes('/static/fx/lens.js'), 'the motion is loaded on the app\'s pages');
});

test('the pick: the save with the most look-alikes (same hook type), the newest of them with a picture', async () => {
  const p = focus.pick();
  assert.equal(p.save.id, b, 'curiosity has three saves (alpha, bravo, delta); delta has no picture, bravo is the newest with one');
  assert.deepEqual({ n: p.seen.n, value: p.seen.value }, { n: 3, value: 'curiosity' });
  // without pattern data (no labels), the latest analysed save
  const plain = [{ id: 9, analysis_status: 'done', analysis: '{}' }, { id: 8, analysis_status: 'done', analysis: '{}' }];
  assert.equal(focus.pick(plain).save.id, 9);
  assert.equal(focus.pick(plain).seen, null);
  assert.equal(focus.pick([{ id: 7, analysis_status: 'pending', analysis: null }]), null, 'nothing analysed: no pick');
});

test('Focus: the save clear with a Focus link; the dialog with 36 reeds, the save big, why it matters from its analysis, existing pages only', async () => {
  const t = await get('/radar'), f = block(t, 'lf-focus-h');
  assert.match(f, /<span>Today’s pick from Radar<\/span>/);
  assert.match(f, new RegExp(`<img class="lf-pic" src="/radar/${b}/cover" alt="bravo"`));
  assert.match(f, new RegExp(`<a class="button" href="/radar/${b}" data-focus-open aria-haspopup="dialog" aria-controls="lf-fm">Focus</a>`), 'without JavaScript, Focus opens the save');
  const fm = f.match(/<dialog class="lf-fm" id="lf-fm"[\s\S]*?<\/dialog>/)[0];
  assert.equal((fm.match(/<i style="--i:[\d.]+"><\/i>/g) || []).length, 36);
  assert.match(fm, new RegExp(`<img class="lf-big" src="/radar/${b}/cover"`));
  assert.match(fm, /<h3 id="lf-fm-h">Gap opener<\/h3>/);
  assert.match(fm, /<dt>Format<\/dt><dd>A question the video answers at the end<\/dd>/);
  assert.match(fm, /<dt>Hook<\/dt><dd>“What is the biggest mystery of dinner\?”<\/dd>/);
  assert.match(fm, /<dt>Why<\/dt><dd>it stops the thumb before the face shows<\/dd>/);
  assert.match(fm, /<dt>Seen<\/dt><dd>3 of the last \d+ analysed saves share its hook type: curiosity, a question or a gap the video closes\. <a href="\/radar\/patterns\?d=hook_type">See the pattern<\/a><\/dd>/);
  assert.deepEqual([...fm.matchAll(/<a class="button[^"]*" href="([^"]+)"/g)].map(m => m[1]), [`/radar/${b}#parts`, `/radar/${b}`]);
  assert.match(fm, /<button type="button" class="button quiet lf-close" data-focus-close>Close<\/button>/);
  // the glass and the sheet: CSS only, on the portal's layer, drop in once
  const css = fs.readFileSync(path.join(import.meta.dirname, '../public/style.css'), 'utf8');
  assert.match(css, /\.lf-fm \{[^}]*z-index: var\(--z-portal\)/);
  assert.match(css, /\.lf-reeds i \{[^}]*backdrop-filter: blur\(12px\)[^}]*forwards; \}/);
  assert.equal((t.match(/<dialog class="lf-fm"/g) || []).length, 1, 'one dialog only');
  assert.doesNotMatch(await get('/radar?t=x'), /class="lens-row"/, 'a territory filter shows only its list');
});

test('a cover is served from the app itself: one frame, or 404 with nothing to show', async () => {
  const photo = save({ author: 'slides', status: 'waiting', pack: { kind: 'photo', sheets: { hook: 'sheet.jpg', timeline: [] } } });
  fs.mkdirSync(path.join(PACK_DIR, String(photo)), { recursive: true });
  fs.writeFileSync(path.join(PACK_DIR, String(photo), 'sheet.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const ok = await fetch(`${base}/radar/${photo}/cover`, { headers: { cookie } });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-type'), /image\/jpeg/);
  assert.equal((await fetch(`${base}/radar/${quiet}/cover`, { headers: { cookie } })).status, 404, 'no picture');
  assert.equal((await fetch(`${base}/radar/${a}/cover`, { headers: { cookie } })).status, 404, 'its sheet is not on disk');
});

// Task 7: trend outperformance (lib/trends.js scoresFor) × look-alikes
const tiktokId = i => i.url.match(/\/(video|photo)\/(\d+)/)[2];
const row = id => focus.recent().find(i => i.id === id);

test('radar score lifts a save over a bigger group', () => {
  // curiosity group of 3 (a, b, d) vs c alone (identity)
  const scores = new Map([[tiktokId(row(a)), 1], [tiktokId(row(c)), 5]]);
  const p = focus.pick(focus.recent(), { scores });
  assert.equal(p.save.id, c);
  assert.equal(p.why, 'radar');
});

test('look-alikes still count', () => {
  const scores = new Map([[tiktokId(row(a)), 2], [tiktokId(row(c)), 5]]);
  const p = focus.pick(focus.recent(), { scores });
  assert.equal(p.why, 'radar');
  assert.equal(p.seen.n, 3);
  assert.ok([a, b, d].includes(p.save.id), '2 x 3 beats 5 x 1');
});

test('no radar data keeps the old pick', () => {
  const list = focus.recent();
  const old = focus.pick(list, { scores: new Map() });
  assert.equal(old.why, 'lookalikes');
  assert.equal(old.save.id, b);
  assert.deepEqual(old.seen && { n: old.seen.n, value: old.seen.value }, { n: 3, value: 'curiosity' });
  const zero = focus.pick(list, { scores: new Map([[tiktokId(row(c)), 0]]) });
  assert.deepEqual(zero, old, 'a zero score is no radar data');
});

test('focus card says why', async () => {
  assert.doesNotMatch(block(await get('/radar'), 'lf-focus-h'), /Ranked by trend outperformance/);
  const id = tiktokId(row(c)), now = Math.floor(Date.now() / 1000);
  run(`INSERT INTO trend_videos (brand_id, id, author, followers, "desc", hashtags, music, duration, created_at, share_url, region, first_term, first_seen)
       VALUES (1, ?, 'maker', 1000, 'desk setup', '[]', 'x', 10, ?, NULL, 'NL', 'desk setup', ?)`, id, now - 3600, now);
  run(`INSERT INTO trend_snapshots (brand_id, video_id, plays, likes, comments, shares, saves, followers, taken_at) VALUES (1, ?, 5000000, 0, 0, 0, 0, 1000, ?)`, id, now);
  const f = block(await get('/radar'), 'lf-focus-h');
  assert.match(f, /Ranked by trend outperformance × look-alikes/);
  assert.match(f, new RegExp(`href="/radar/${c}"`));
});

// R16: a pinned save is In focus whatever the ranking, until unpinned (or archived); the pin is the brand's.
const post = (u, body = {}) => fetch(base + u, { method: 'POST', redirect: 'manual',
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });

test('a pinned save beats both rankings; unpinned, the ranking is back as it was', async () => {
  const list = focus.recent(), scores = new Map([[tiktokId(row(c)), 5]]);
  const ranked = focus.pick(list, { scores }), lookalike = focus.pick(list, { scores: new Map() });
  assert.equal(ranked.save.id, c); assert.equal(lookalike.save.id, b);
  assert.equal((await post(`/radar/${quiet}/pin`)).status, 302);
  for (const sc of [scores, new Map()]) {
    const p = focus.pick(list, { scores: sc });
    assert.equal(p.save.id, quiet, 'the pin wins over outperformance and over look-alikes');
    assert.equal(p.why, 'pinned');
  }
  await post(`/radar/${a}/pin`);
  const pa = focus.pick(list, { scores });
  assert.equal(pa.save.id, a, 'one pin at a time: the newest replaces it');
  assert.deepEqual({ n: pa.seen.n, value: pa.seen.value }, { n: 3, value: 'curiosity' }, 'a pinned save keeps its look-alikes');
  const f = block(await get('/radar'), 'lf-focus-h');
  assert.match(f, /Pinned: it stays here until unpinned/);
  assert.match(f, new RegExp(`<form method="post" action="/radar/${a}/unpin">`));
  assert.match(await get(`/radar/${a}`), /Unpin from In focus/);
  assert.match(await get(`/radar/${b}`), /Pin to In focus/);
  await post(`/radar/${b}/unpin`);
  assert.equal(focus.pinned()?.id, a, 'unpinning another save leaves the pin');
  const r = await post(`/radar/${a}/unpin`, { back: 'lens' });
  assert.match(r.headers.get('location'), /^\/radar\?ok=/);
  assert.equal(focus.pinned(), null);
  assert.deepEqual(focus.pick(list, { scores }), ranked);
  assert.deepEqual(focus.pick(list, { scores: new Map() }), lookalike);
});

test('an archived save is never pinned, and a pin is per brand', async () => {
  const { withBrand } = await import('../lib/brand-context.js');
  assert.equal(focus.pin(c), true);
  run(`UPDATE radar_items SET status = 'archived' WHERE id = ?`, c);
  assert.equal(focus.pinned(), null, 'archived: the pin no longer shows');
  assert.equal(focus.pin(c), false);
  run(`UPDATE radar_items SET status = 'analyzed' WHERE id = ?`, c);
  const two = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES ('lens-two', 'Lens two', 'UTC')`).lastInsertRowid);
  withBrand({ id: two, slug: 'lens-two', name: 'Lens two' }, () => {
    assert.equal(focus.pinned(), null, 'brand 1\'s pin is not the other brand\'s');
    assert.equal(focus.pin(b), false, 'a save of another brand cannot be pinned');
  });
  assert.equal(focus.pinned()?.id, c);
  focus.unpin();
});
