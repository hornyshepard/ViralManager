// FeedMe's downloads per day (lib/downloads.js, routes/posting.js): a person types a day's numbers from App Store
// Connect or FeedMe's data, and the summary says where the month stands against 1,500 by 31 Oct: the total, the days
// left, the downloads needed per day and the past days with no numbers yet. Nothing leaves the laptop.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-downloads-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const downloads = await import('../lib/downloads.js');
const downloadsCtx = await import('../lib/brand-kit-store.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => run('DELETE FROM daily_downloads'));

const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };

const oct6 = new Date(2026, 9, 6, 10, 0); // a Tuesday morning, local time
const at = now => ({ now });

test('with no day typed: 1,500 left over 26 days, today included, and 1-5 Oct still to type', () => {
  const s = downloads.summary(at(oct6));
  assert.equal(s.today, '2026-10-06');
  assert.deepEqual([s.total, s.left, s.daysLeft, s.perDay, s.todayIn], [0, 1500, 26, 58, false]);
  assert.deepEqual(s.missing, ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05']);
  assert.equal(s.pace, null);
  assert.equal(s.last, null);
});

test('the days typed add up; once today is typed, the days left start tomorrow', () => {
  downloads.save({ day: '2026-10-01', downloads: '30', store_visits: '410', signups: '12', vouchers: '3', source: 'asc' }, 2, at(oct6));
  downloads.save({ day: '2026-10-05', downloads: '48' }, 2, at(oct6));
  let s = downloads.summary(at(oct6));
  assert.deepEqual([s.total, s.daysLeft, s.perDay, s.days], [78, 26, Math.ceil(1422 / 26), 2]);
  assert.deepEqual(s.missing, ['2026-10-02', '2026-10-03', '2026-10-04']);
  assert.deepEqual([s.signups, s.vouchers, s.store_visits], [12, 3, 410]);
  assert.equal(s.average, 39);
  assert.equal(s.pace, 78 + 39 * 26);

  downloads.save({ day: '2026-10-06', downloads: '52' }, 2, at(oct6));
  s = downloads.summary(at(oct6));
  assert.deepEqual([s.total, s.todayIn, s.daysLeft, s.perDay], [130, true, 25, Math.ceil(1370 / 25)]);
  assert.deepEqual(s.last, { day: '2026-10-06', downloads: 52 });
});

test('a day typed again replaces it; unknown numbers stay empty, not 0', () => {
  assert.equal(downloads.save({ day: '2026-10-05', downloads: '40', store_visits: '' }, 2, at(oct6)).replaced, false);
  const r = downloads.save({ day: '2026-10-05', downloads: '1,204', signups: '1.2K' }, 2, at(oct6));
  assert.equal(r.replaced, true);
  const row = one('SELECT * FROM daily_downloads WHERE day = ?', '2026-10-05');
  assert.deepEqual([row.downloads, row.signups, row.store_visits, row.entered_by], [1204, 1200, null, 2]);
  assert.equal(one('SELECT COUNT(*) n FROM daily_downloads').n, 1);
});

test('what cannot be saved: a day to come, a day that does not exist, no downloads, a count that is not a number', () => {
  assert.throws(() => downloads.save({ day: '2026-10-07', downloads: '5' }, 2, at(oct6)), /has not happened yet/);
  assert.throws(() => downloads.save({ day: '2026-02-30', downloads: '5' }, 2, at(oct6)), /Pick the day/);
  assert.throws(() => downloads.save({ day: '', downloads: '5' }, 2, at(oct6)), /Pick the day/);
  assert.throws(() => downloads.save({ day: '2026-10-05', downloads: '' }, 2, at(oct6)), /Type the downloads/);
  assert.throws(() => downloads.save({ day: '2026-10-05', downloads: 'lots' }, 2, at(oct6)), /Downloads: type a whole number/);
  assert.throws(() => downloads.save({ day: '2026-10-05', downloads: '5', vouchers: '-2' }, 2, at(oct6)), /Vouchers used: type a whole number/);
  assert.equal(one('SELECT COUNT(*) n FROM daily_downloads').n, 0);
});

test('only the month counts, and after 31 Oct no day is left', () => {
  downloads.save({ day: '2026-09-30', downloads: '500' }, 2, at(oct6));
  downloads.save({ day: '2026-10-31', downloads: '100' }, 2, at(new Date(2026, 10, 2)));
  const s = downloads.summary(at(new Date(2026, 10, 2, 9)));
  assert.equal(s.total, 100, 'September is not in the month');
  assert.deepEqual([s.daysLeft, s.perDay, s.left], [0, 1400, 1400]);
  assert.equal(s.missing.length, 30, '1-30 Oct have no numbers');
  downloads.save({ day: '2026-10-30', downloads: '1500' }, 2, at(new Date(2026, 10, 2)));
  const done = downloads.summary(at(new Date(2026, 10, 2, 9)));
  assert.deepEqual([done.left, done.perDay], [0, 0]);
});

test('"today" is the brand\'s day: 03:00 UTC on 2 Oct is still 1 Oct in Los Angeles', () => {
  const { brandCtx } = downloadsCtx;
  const c = brandCtx();
  const ctx = { ...c, market: { ...c.market, timezone: 'America/Los_Angeles' } };
  const s = downloads.summary({ now: new Date('2026-10-02T03:00:00Z'), ctx });
  assert.equal(s.today, '2026-10-01');
  assert.equal(s.daysLeft, 31, 'today, 1 Oct, still counts');
});

test('the goal and the sources come from the kit; no target or no downloads capability: no goal', () => {
  const c = downloadsCtx.brandCtx();
  assert.deepEqual(downloads.goalOf(c), { metric: 'downloads', label: 'FeedMe downloads', room: 'FeedMe app downloads', unit: 'downloads', target: 1500, from: '2026-10-01', until: '2026-10-31', daily: true });
  assert.deepEqual(downloads.sourcesOf(c), { asc: 'App Store Connect', own: 'FeedMe data' });
  assert.deepEqual(downloads.sourcesOf({ ...c, capabilities: { ...c.capabilities, analytics: false } }), { own: 'FeedMe data' });
  assert.equal(downloads.goalOf({ ...c, goal: { ...c.goal, target: {} } }), null);
  const off = { ...c, capabilities: { ...c.capabilities, downloads: false } };
  assert.equal(downloads.goalOf(off), null);
  assert.equal(downloads.summary({ ctx: off }), null);
});

test('FeedMe keeps its own features: Drops, the Vouchers fields, the end clip card', async () => {
  assert.match(await get('/drops'), /Reservation pages for merch/);
  assert.match(await get('/stage'), /href="\/drops"/);
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'FMPT2', 'tiktok', 'fmpt2.vouchers')`);
  assert.match(await get('/to-post/tonight'), /name="acct-\d+-vouchers"/);
  assert.match(await get('/brand?g=look'), /id="end-clip"/);
});

test('the page: the summary, the form, a day saved, changed and removed', async () => {
  const day = '2026-10-05'; // in the month, and already past
  let page = await get('/downloads');
  // FeedMe's page keeps its name, Downloads, and is a Signal tab of its own: the one place to type the day (M11, 9 Dec 2026)
  assert.match(page, /<h1[^>]*>Downloads<\/h1>/, 'its own page, named Downloads');
  assert.match(page, /<a href="\/downloads" aria-current="page">Downloads<\/a>/);
  assert.match(page, /This is the one place to type them/);
  assert.match(page, /Downloads, one number a day\. Goal: 1,500 by 31 Oct\./);
  assert.match(page, /of 1,500, counted from 1 Oct/);
  assert.match(page, /name="downloads"[^>]*required/);
  assert.match(page, /No day typed yet\./);

  assert.match(msg(await post('/downloads', { day, downloads: '' })), /Type the downloads/);
  let r = await post('/downloads', { day, downloads: '52', store_visits: '700', signups: '20', vouchers: '4', source: 'own', note: 'first day with the queue' });
  assert.match(msg(r), /^Saved: .*, 52 downloads\.$/);
  page = await get('/downloads');
  assert.match(page, /first day with the queue/);
  assert.match(page, /<td>FeedMe data<\/td>/);
  assert.match(page, /Last day typed: .*, 52 downloads\./);
  page = await get(`/downloads?day=${day}`);
  assert.match(page, /Change /);
  assert.match(page, /name="downloads"[^>]*value="52"/);

  r = await post('/downloads', { day, downloads: '1' });
  assert.match(msg(r), /^Changed: .*, 1 download\.$/);
  assert.equal(one('SELECT store_visits FROM daily_downloads WHERE day = ?', day).store_visits, null, 'a number left empty is cleared');

  assert.match(msg(await post(`/downloads/${day}/delete`, {})), /^Removed/);
  assert.equal(one('SELECT COUNT(*) n FROM daily_downloads').n, 0);
  assert.match(msg(await post('/downloads/nope/delete', {})), /had no numbers/);

  // no day: the brand's today, the same rule as POST /api/v1/goal/number (lib/downloads.js todayOf)
  r = await post('/downloads', { downloads: '3' });
  assert.match(msg(r), /^Saved: /);
  assert.equal(one('SELECT day FROM daily_downloads').day, downloads.todayOf());
  downloads.remove(downloads.todayOf());
});
