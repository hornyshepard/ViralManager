// Radar → Patterns as Option B draws it (routes/patterns-view.js): one "Group by" with vetto-brand's names, the
// filters folded with a chip per filter that is on, one solid bar per group on one scale with the number at its tip,
// groups on fewer than 5 saves with numbers at the end under "Too few saves to tell", the Table twin with n, one number
// format (1.0M, <0.01%), the four Radar tabs. Built on a scratch database with planted numbers. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-patterns-view-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const anatomy = await import('../lib/anatomy.js');
const { times, percent, count } = await import('../routes/patterns-view.js');

let server, base, cookie;
const get = async u => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const labels = hook => Object.fromEntries(Object.keys(anatomy.DIMENSIONS).map(k => [k, { value: k === 'hook_type' ? hook : 'unclear', confidence: 0.9 }]));
const save = (n, hook, outlier, share, views) => run(`INSERT INTO radar_items (brand_id, url, author_name, analysis, analysis_status, pack) VALUES (1, ?, ?, ?, 'done', ?)`,
  `https://www.tiktok.com/@c/video/${n}`, `creator${n}`, JSON.stringify({ format_name: `Format ${n}`, anatomy: { version: anatomy.VERSION, labels: labels(hook) } }),
  JSON.stringify({ creator: { outlier }, stats: { share_rate: share, views, likes: 10, upload_date: '20260101' } }));

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  // 6 curiosity saves (enough for a bar), 5 identity, 2 specificity with a huge outlier (too few to tell)
  for (let n = 1; n <= 6; n++) save(n, 'curiosity', 2.1, 0.0031, 1033700);
  for (let n = 7; n <= 11; n++) save(n, 'identity', 3.4, 0.00004, 16800);
  save(12, 'specificity', 172.7, 0.0034, 587400); save(13, 'specificity', 150, 0.0034, 587400);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('one number format: 2.1× · <0.1× · 0.31% · <0.01% · 2,985 · 16.8K · 1.0M · a dash for unknown', () => {
  assert.deepEqual([times(2.13), times(0.01), times(null)], ['2.1×', '<0.1×', '–']);
  assert.deepEqual([percent(0.0031), percent(0.00005), percent(0.0123), percent(null)], ['0.31%', '<0.01%', '1.2%', '–']);
  assert.deepEqual([count(2985), count(16800), count(587400), count(1033700), count(null)], ['2,985', '16.8K', '587K', '1.0M', '–']);
});

test('the page: Lens tabs, one Group by in three groups, the filters folded, a chip per filter that is on', async () => {
  const t = await get('/radar/patterns?age=0&p=tiktok');
  assert.deepEqual([...t.match(/<nav class="veil-rows" aria-label="Lens tabs">[\s\S]*?<\/nav>/)[0].matchAll(/<span class="veil-n">([^<]+)<\/span>/g)].map(m => m[1]), ['Overview', 'Saves', 'Trends', 'Patterns', 'Feelings', 'Accounts', 'Ads library']);
  assert.match(t, /<label class="groupby">Group by <select name="d"[^>]*><optgroup label="The video">/);
  assert.match(t, /<option value="hook_type" selected>Hook<\/option>/);
  assert.match(t, /<optgroup label="The viewer">[\s\S]*<option value="angle_type" >Way in<\/option>/);
  const chips = [...t.matchAll(/<a class="chip on"[^>]*>([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(chips, ['TikTok only'], 'age 0 is "any age": no chip');
  assert.match(t, /Filters <span class="muted tnum">1<\/span>/);
  assert.match(t, /<b>13<\/b> saves · usually <b>[\d.]+×<\/b> the creator’s views · <b>0\.\d\d%<\/b> shared/);
  assert.doesNotMatch(t, /n=\d/, 'n stays out of the chart (it is in the Table)');
});

test('the chart: solid bars on one scale, ranked, the number at the tip; few saves at the end without a bar', async () => {
  const t = await get('/radar/patterns?age=0');
  const ranked = [...t.matchAll(/<details class="pt-row">\s*<summary aria-label="([A-Z][a-z]+): /g)].map(m => m[1]);
  assert.deepEqual(ranked, ['Identity', 'Curiosity'], 'by vs. usual, highest first; specificity is not ranked');
  assert.match(t, /<span class="val" style="left:[\d.]+%">3\.4×<\/span>/);
  assert.match(t, /<i class="ref" style="left:[\d.]+%"><\/i>/, 'the 1× line');
  const few = t.slice(t.indexOf('Too few saves to tell'));
  assert.match(few, /<b>Specificity<\/b> · 2 saves/);
  assert.match(few, /161\.3× usual · 0\.34% shared/);
  assert.doesNotMatch(few, /class="bar"/);
  // ranking by Shared changes the order and the scale; <0.01% is written, not 0.00%
  const s = await get('/radar/patterns?age=0&r=share');
  assert.deepEqual([...s.matchAll(/<details class="pt-row">\s*<summary aria-label="([A-Z][a-z]+): /g)].map(m => m[1]), ['Curiosity', 'Identity']);
  assert.match(s, /&lt;0\.01%/);
});

test('the Table twin has every group with its n; an empty filter says which filters, and clears them', async () => {
  const t = await get('/radar/patterns?age=0&r=table');
  assert.match(t, /<table class="tbl">/);
  assert.match(t, /<td class="num" data-h="Views">1\.0M<span class="n">n=6<\/span><\/td>/);
  assert.match(t, /<tr class="thin"><th scope="row"><b>Specificity<\/b><span class="n">too few to tell<\/span>/);
  const e = await get('/radar/patterns?age=0&p=instagram&s=study');
  assert.match(e, /No saves match these filters/);
  assert.match(e, /Instagram only, Account studies only: 0 saves\./);
  assert.match(e, /<a class="button" href="\/radar\/patterns\?d=hook_type&amp;p=all&amp;s=all&amp;age=0&amp;conf=all&amp;r=med">Clear filters<\/a>/);
});
