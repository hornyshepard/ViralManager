// The Lens Trends page (/radar/trends): the ranked radar, Save to ideas, the watch terms form and Scan now.
// Nothing leaves the machine: Scan now talks to a local http server through TREG_BASE_URL.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-trends-page-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, TREG_TOKEN: 'tok-secret' });

const { createApp } = await import('../server.js');
const { run, one, all } = await import('../lib/db.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const spend = await import('../lib/spend.js');

let server, base, cookie, treg, tregBody;
const NOW = Math.floor(Date.now() / 1000);
const get = async u => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const post = (u, body = {}) => fetch(base + u, { method: 'POST', redirect: 'manual',
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const seed = (brand, id, { plays, followers = 1000, author = 'maker', desc = 'desk setup', term = 'desk setup', share = null } = {}) => {
  run(`INSERT INTO trend_videos (brand_id, id, author, followers, "desc", hashtags, music, duration, created_at, share_url, region, first_term, first_seen)
       VALUES (?, ?, ?, ?, ?, '[]', 'x', 10, ?, ?, 'NL', ?, ?)`, brand, id, author, followers, desc, NOW - 3600, share, term, NOW);
  run(`INSERT INTO trend_snapshots (brand_id, video_id, plays, likes, comments, shares, saves, followers, taken_at) VALUES (?, ?, ?, 0, 0, 0, 0, ?, ?)`,
    brand, id, plays, followers, NOW);
};
const items = id => all(`SELECT id, url, source, status, analysis_status FROM radar_items WHERE brand_id = 1 AND (source = ? OR url LIKE ?)`, `trend:${id}`, `%/video/${id}%`);
const flashOf = r => decodeURIComponent((r.headers.get('location').match(/[?&](?:ok|err)=([^&]*)/) || [])[1] ?? '');

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  treg = http.createServer((req, res) => {
    res.setHeader('X-Treg-Cost-Micro', '10000');
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(tregBody));
  });
  await new Promise(r => treg.listen(0, '127.0.0.1', r));
  process.env.TREG_BASE_URL = `http://127.0.0.1:${treg.address().port}`;
  // A scan is paid: it needs Dumitru's own password; Alina keeps the shared one.
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  run(`INSERT INTO brands (id, slug, name) VALUES (2, 'other', 'Other')`);
});
after(() => { server.close(); treg.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('trends tab is on Lens', async () => {
  const t = await get('/radar');
  assert.match(t, /href="\/radar\/trends"/);
});

test('page with no terms points at the terms form', async () => {
  const t = await get('/radar/trends');
  assert.match(t, /action="\/radar\/trends\/terms"/);
  assert.match(t, /Add a watch term/);
  assert.match(t, /\$0\.00 of \$25\.00 this month/);
});

test('page lists videos in score order, escaped, with the score as a multiple', async () => {
  seed(1, '1001', { plays: 5000, author: 'lowscore' });
  seed(1, '1002', { plays: 12000, author: 'highscore', desc: '<script>alert(1)</script>' + 'x'.repeat(200) });
  const t = await get('/radar/trends');
  assert.ok(t.indexOf('highscore') > 0 && t.indexOf('highscore') < t.indexOf('lowscore'), 'higher score first');
  assert.doesNotMatch(t, /<script>alert\(1\)/);
  assert.match(t, /&lt;script&gt;/);
  assert.match(t, /\d+\.\d×/);
  assert.doesNotMatch(t, /x{121}/, 'description cut to 120 characters');
});

test('save creates one idea with lineage, and the page then shows Saved', async () => {
  const a = await post('/radar/trends/save', { id: '1001' });
  assert.equal(a.status, 302);
  const b = await post('/radar/trends/save', { id: '1001' });
  assert.match(flashOf(b), /Already/);
  const rows = items('1001');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, 'trend:1001');
  assert.match(await get('/radar/trends'), /Saved/);
  assert.match(one('SELECT why FROM radar_items WHERE id = ? AND brand_id = 1', rows[0].id).why, /desk setup · \d+\.\d× outperformance/);
});

test('save reuses an idea saved under another url form: no second row, no new analysis, archived comes back', async () => {
  seed(1, '2002', { plays: 9000, author: 'someone' });
  const id = Number(run(`INSERT INTO radar_items (brand_id, url, platform, status, analysis_status, saved_by, source)
    VALUES (1, 'https://www.tiktok.com/@someone/video/2002?lang=en', 'tiktok', 'archived', 'done', 1, 'manual')`).lastInsertRowid);
  run(`UPDATE radar_items SET archived_from = 'analyzed' WHERE id = ?`, id);
  const r = await post('/radar/trends/save', { id: '2002' });
  assert.match(flashOf(r), /Already/);
  await new Promise(r2 => setTimeout(r2, 100));
  const rows = items('2002');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, id);
  assert.equal(rows[0].status, 'analyzed', 'restored');
  assert.equal(rows[0].analysis_status, 'done', 'no new analysis job touched it');
});

test("save of another brand's video is 404", async () => {
  seed(2, '3003', { plays: 9000 });
  assert.equal((await post('/radar/trends/save', { id: '3003' })).status, 404);
  assert.equal((await post('/radar/trends/save', { id: 'nope' })).status, 404);
  assert.equal(items('3003').length, 0);
});

test('terms form writes the kit and rejects junk', async () => {
  const before = getBrandContext(1).content;
  const r = await post('/radar/trends/terms', { terms: 'desk setup\nx\ndesk setup' });
  assert.equal(r.status, 302);
  const { watch_terms: _w, ...others } = getBrandContext(1).content;
  const { watch_terms: _b, ...othersBefore } = before;
  assert.ok(Object.keys(othersBefore).length >= 2, 'territories and native_share are there to keep');
  assert.deepEqual(others, othersBefore, 'the other content fields are unchanged');
  assert.deepEqual(getBrandContext(1).content.watch_terms, ['desk setup']);
  assert.match(await get('/radar/trends'), /desk setup<\/textarea>/);
});

test('an archived save shows Save again, and Save brings it back', async () => {
  seed(1, '5005', { plays: 8000 });
  await post('/radar/trends/save', { id: '5005' });
  assert.match(await get('/radar/trends'), /<span class="pill ok">Saved<\/span>/);
  run(`UPDATE radar_items SET status = 'archived', archived_from = 'new' WHERE brand_id = 1 AND source = 'trend:5005'`);
  assert.match(await get('/radar/trends'), /name="id" value="5005"/);
  const r = await post('/radar/trends/save', { id: '5005' });
  assert.match(flashOf(r), /back in the list/);
  assert.equal(items('5005').length, 1);
  assert.notEqual(items('5005')[0].status, 'archived');
});

test('scan now runs the terms and flashes videos and cost', async () => {
  tregBody = { data: { search_item_list: [{ aweme_info: { aweme_id: '4004', create_time: NOW - 100, desc: 'd', author: { unique_id: 'newone', follower_count: 2000 },
    statistics: { play_count: 50000 }, video: { duration: 9000 } } }] } };
  const r = await post('/radar/trends/scan');
  assert.equal(r.status, 302);
  assert.match(flashOf(r), /1 video.*\$0\.01/);
  assert.match(await get('/radar/trends'), /newone/);
});

test('scan shows the cap message', async () => {
  spend.setLimits(1, { subcaps: { trend: 0 } });
  const r = await post('/radar/trends/scan');
  const loc = r.headers.get('location');
  assert.match(loc, /err=/, 'a stop is an error flash');
  const t = await get(loc);
  assert.match(t, /Trend data cap reached/);
  spend.setLimits(1, { subcaps: { trend: 25 } });
});

test('only the approver can scan: an editor gets no button and a 403', async () => {
  const r0 = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  const editor = r0.headers.get('set-cookie').split(';')[0];
  const before = one('SELECT COUNT(*) n FROM trend_scans').n;
  const t = await (await fetch(base + '/radar/trends', { headers: { cookie: editor, accept: 'text/html' } })).text();
  assert.doesNotMatch(t, /action="\/radar\/trends\/scan"/);
  const r = await fetch(base + '/radar/trends/scan', { method: 'POST', redirect: 'manual', headers: { cookie: editor } });
  assert.equal(r.status, 403);
  assert.equal(one('SELECT COUNT(*) n FROM trend_scans').n, before, 'nothing was searched');
  assert.match(await get('/radar/trends'), /action="\/radar\/trends\/scan"/, 'the approver still has the button');
});

test('page without token says so and has no scan button', async () => {
  const keep = process.env.TREG_TOKEN;
  delete process.env.TREG_TOKEN;
  try {
    const t = await get('/radar/trends');
    assert.match(t, /TREG_TOKEN is not set/);
    assert.doesNotMatch(t, /action="\/radar\/trends\/scan"/);
  } finally { process.env.TREG_TOKEN = keep; }
});

test('the routes need a login', async () => {
  for (const [m, u] of [['GET', '/radar/trends'], ['POST', '/radar/trends/scan'], ['POST', '/radar/trends/save'], ['POST', '/radar/trends/terms']]) {
    const r = await fetch(base + u, { method: m, redirect: 'manual', headers: { accept: 'text/html' } });
    assert.ok([302, 401].includes(r.status), `${m} ${u}: ${r.status}`);
  }
});
