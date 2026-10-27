// The batch board (lib/board.js, routes/board.js, public/board.js): the team's artifact as a tab of Ideas. One tab per
// account (a character's account says so, with his face) and a weekly calendar; a batch is one subject at one level with
// an angle, made as three units. The fields save one at a time (JSON) or all at once (a form); a level change moves the
// letter and the formats that were still the old level's; new angles and formats join the shared lists; a copy keeps
// the scripts and drops the final content; a delete is undone; files are uploaded, served and removed; the calendar
// counts videos, ready units and posted ones; "Show" keeps one person's work. Nothing here is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-board-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_CHARACTERS_DIR: path.join(import.meta.dirname, 'fixtures', 'characters') });

const { one, run, today } = await import('../lib/db.js');
const board = await import('../lib/board.js');
const social = await import('../lib/social-accounts.js');
const { createApp } = await import('../server.js');

let server, base, fred, hongry;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    cookies[uid] = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  }
  fred = social.add({ name: 'Fred May', handle: 'fredmay.eats' });
  hongry = social.add({ name: 'Hongry Royalty' });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const DUMITRU = 1, ALINA = 2;
const get = async (u, uid = ALINA) => fetch(base + u, { headers: { cookie: cookies[uid], accept: 'text/html' }, redirect: 'manual' });
const text = async (u, uid = ALINA) => (await get(u, uid)).text();
const post = (u, body = {}, { uid = ALINA, json = false } = {}) => fetch(base + u, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded', accept: json ? 'application/json' : 'text/html' }, body: new URLSearchParams(body).toString() });
const where = r => new URL(r.headers.get('location'), base);

let bid;
test('a tab per account and the calendar, under Ideas; a character’s account says so; the board opens where it was left', async () => {
  const empty = await text(`/batches/${fred}`);
  assert.match(empty, /<a href="\/batches" aria-current="page">Batches<\/a>/, 'a tab of Ideas');
  assert.match(empty, /<nav class="seg bd-tabs" aria-label="Accounts and the calendar"><a href="\/batches\/\d+" aria-current="page"><span>Fred May<\/span><span class="n">0<\/span><\/a>/);
  assert.match(empty, /href="\/batches\/calendar" class="bd-caltab"/);
  assert.match(empty, /<h2 id="bd-title">Fred May<\/h2><p class="meta">Character account · 0 batches<\/p>/);
  assert.match(empty, /class="face s40"><img src="\/characters\/fred-may\/face/, 'his face next to his account');
  assert.match(empty, /No batches for Fred May yet/);
  assert.equal((empty.match(/class="primary"/g) || []).length, 1, 'one primary: New batch');
  assert.match(empty, /Hongry Royalty<\/span><span class="n">0/);
  assert.match(await text(`/batches/${hongry}`), /<p class="meta">TikTok · posted by hand · 0 batches<\/p>/, 'an account with no character says how it is posted');
  const r = await get('/batches');
  assert.equal(where(r).pathname, `/batches/${hongry}`, 'the last tab looked at');
  assert.equal((await get(`/batches/999`)).status, 404);
  assert.match(await text('/units'), /<nav class="tabs" aria-label="Section"><a href="\/units" aria-current="page">Ideas<\/a><a href="\/batches" >Batches<\/a>/, 'the Ideas page has the tab row, so a phone reaches it');
});

test('a new batch: TOFU, the letter P, the level’s three formats; the angles the team wrote in the artifact are there', async () => {
  const r = await post('/batches', { account: fred });
  assert.equal(where(r).pathname, `/batches/${fred}`);
  bid = Number(where(r).hash.slice(3));
  const b = board.get(bid);
  assert.equal(b.level, 'TOFU');
  assert.equal(b.letter, 'P');
  assert.deepEqual(b.units.map(u => [u.code, u.format, u.status]), [['P1', 'Meme', 'idea'], ['P2', 'TikTok trend', 'idea'], ['P3', 'Meme on a trend sound', 'idea']]);
  assert.deepEqual(board.angles(), ['Cringe', 'Dark humour', 'Fun', 'PS2 / Y2K nostalgia', 'This vs that']);
  const page = await text(`/batches/${fred}`);
  assert.match(page, /<article class="card bd-batch" id="b-\d+"/);
  assert.match(page, /I know · they know you exist\. Reach: views, % watched to the end, shares\./);
  assert.match(page, /<input type="radio" name="level" value="TOFU" checked>/);
  assert.match(page, /<input type="radio" name="u1_status" value="idea" checked>/);
  assert.match(page, /<optgroup label="MOFU"><option value="UGC" >UGC<\/option>/);
  assert.match(page, /<button class="small" formaction="\/batches\/\d+\/copy" data-copy>Copy<\/button>/);
  assert.match(page, /\/static\/board\.js\?v=/);
});

test('one field at a time, as JSON: the batch comes back; a level change moves the letter and the untouched formats', async () => {
  let r = await post(`/batches/${bid}`, { subject: '  Midnight   cravings ' }, { json: true });
  let d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.values.subject, 'Midnight cravings');
  assert.equal(d.values.u2_format, 'TikTok trend', 'the other fields are untouched');
  await post(`/batches/${bid}`, { u2_format: 'Utility' }, { json: true });
  d = await (await post(`/batches/${bid}`, { level: 'MOFU' }, { json: true })).json();
  assert.equal(d.values.letter, 'C');
  assert.deepEqual([d.values.u1_format, d.values.u2_format, d.values.u3_format], ['UGC', 'Utility', 'Lifehack']);
  assert.match(d.feel, /^I like/);
  // a letter typed by hand stays through a level change
  await post(`/batches/${bid}`, { letter: 'mx!' }, { json: true });
  d = await (await post(`/batches/${bid}`, { level: 'BOFU' }, { json: true })).json();
  assert.equal(d.values.letter, 'MX');
  assert.equal(d.values.u1_format, 'Offer');
  // Posted: today unless a day is given; not posted: no day
  d = await (await post(`/batches/${bid}`, { u1_status: 'posted', u1_owner: String(ALINA), u2_status: 'made', u3_owner: String(DUMITRU) }, { json: true })).json();
  assert.equal(d.values.u1_posted_on, today());
  assert.equal(d.values.u1_owner, String(ALINA));
  d = await (await post(`/batches/${bid}`, { u1_status: 'scripted' }, { json: true })).json();
  assert.equal(d.values.u1_posted_on, '');
  d = await (await post(`/batches/${bid}`, { u1_status: 'posted', u1_posted_on: '2026-10-26' }, { json: true })).json();
  assert.equal(d.values.u1_posted_on, '2026-10-26');
  // nonsense is ignored, not stored
  d = await (await post(`/batches/${bid}`, { u2_owner: '99', u3_status: 'viral', level: 'XL' }, { json: true })).json();
  assert.equal(d.values.u2_owner, '');
  assert.equal(d.values.u3_status, 'idea');
  assert.equal(d.values.level, 'BOFU');
  await post(`/batches/${bid}`, { letter: 'P', level: 'TOFU' }, { json: true });
});

test('a new angle and a new format join the shared lists; a format comes off the list and back, the units keep it', async () => {
  let d = await (await post(`/batches/${bid}`, { angle: '__new', angle_new: 'Nostalgia' }, { json: true })).json();
  assert.equal(d.values.angle, 'Nostalgia');
  assert.ok(d.angles.includes('Nostalgia'));
  d = await (await post(`/batches/${bid}`, { u3_format: '__new', u3_format_new: 'Green screen' }, { json: true })).json();
  assert.equal(d.values.u3_format, 'Green screen');
  assert.deepEqual(d.formats.TOFU, ['Meme', 'TikTok trend', 'Meme on a trend sound', 'Green screen']);
  // the level's own format typed again is the level's, not a new one
  assert.equal(board.addFormat('TOFU', 'meme'), 'Meme');
  let page = await text(`/batches/${fred}`);
  assert.match(page, /formaction="\/batches\/\d+\/format\/delete" name="format" value="TOFU\|Green screen">Delete “Green screen” from the list/);
  const r = await post(`/batches/${bid}/format/delete`, { format: 'TOFU|Green screen' });
  assert.equal(where(r).searchParams.get('unformat'), 'TOFU|Green screen');
  assert.ok(!board.formats().TOFU.includes('Green screen'));
  assert.equal(board.get(bid).units[2].format, 'Green screen', 'the unit keeps it');
  page = await text(`/batches/${fred}?unformat=${encodeURIComponent('TOFU|Green screen')}`);
  assert.match(page, /“Green screen” is off the list\. Units that use it keep it\./);
  assert.match(page, /<option value="Green screen" selected>Green screen<\/option>/, 'still shown on the unit');
  await post('/batches/formats/restore', { format: 'TOFU|Green screen', back: `/batches/${fred}` });
  assert.ok(board.formats().TOFU.includes('Green screen'));
});

test('the whole card as a form (no JavaScript), a Radar save as the reference, and Enter never deletes', async () => {
  run(`INSERT INTO radar_items (id, url, video_id, author_name) VALUES (72, 'https://www.tiktok.com/@cook/video/7400000000000000072', '7400000000000000072', '@cook')`);
  const r = await post(`/batches/${bid}`, { letter: 'P', subject: 'Midnight cravings', angle: 'Fun', level: 'TOFU', u1_ref_link: 'https://www.tiktok.com/@cook/video/7400000000000000072?lang=en', u1_script: 'Line one\r\nLine two', u2_ref_link: '#72' });
  assert.equal(where(r).searchParams.get('ok'), 'Saved.');
  const b = board.get(bid);
  assert.equal(b.units[0].script, 'Line one\nLine two');
  assert.deepEqual(board.saveOf(b.units[0].ref_link), { id: 72, title: '@cook' });
  assert.deepEqual(board.saveOf('#72'), { id: 72, title: '@cook' });
  const page = await text(`/batches/${fred}`);
  assert.match(page, /<a class="pill tint bd-saveref" href="\/ideas\/72">From Radar · save #72 · @cook<\/a>/);
  assert.ok(page.indexOf('class="sr-only bd-default"') < page.indexOf('formaction='), 'the first button of a card saves it: Enter in a field sends Save');
});

test('a file: uploaded, served, replaced, removed; a wrong type is refused in words', async () => {
  const send = (name, type, field = 'u1_final_file', bytes = 'x') => {
    const fd = new FormData();
    fd.append(field, new Blob([bytes], { type }), name);
    return fetch(`${base}/batches/${bid}`, { method: 'POST', body: fd, redirect: 'manual', headers: { cookie: cookies[ALINA], accept: 'application/json' } });
  };
  let d = await (await send('final.mp4', 'video/mp4')).json();
  assert.equal(d.ok, true);
  let f = board.get(bid).units[0].final_file;
  assert.match(f.file, /^board-[0-9a-f]{24}\.mp4$/);
  assert.match(d.live.u1_final, /<video src="\/batches\/files\/board-[0-9a-f]+\.mp4#t=0\.1"/);
  const served = await get(`/batches/files/${f.file}`);
  assert.equal(served.status, 200);
  assert.equal(await served.text(), 'x');
  assert.equal((await get('/batches/files/..%2F.session-secret')).status, 404, 'only the board’s own files');
  const first = f.file;
  await send('cover.png', 'image/png');
  f = board.get(bid).units[0].final_file;
  assert.notEqual(f.file, first);
  assert.ok(!fs.existsSync(path.join(dir, 'uploads', first)), 'the replaced file is gone');
  assert.equal((await get(`/batches/files/${first}`)).status, 404);
  d = await (await send('notes.txt', 'text/plain')).json();
  assert.equal(d.ok, false);
  assert.match(d.error, /notes\.txt: upload an image, a video \(MP4, MOV, WebM\) or a PDF, or paste a link\./);
  const r = await post(`/batches/${bid}/file/remove`, { slot: 'u1_final', subject: 'Midnight cravings' });
  assert.equal(where(r).searchParams.get('ok'), 'File removed.');
  assert.equal(board.get(bid).units[0].final_file, null);
  assert.ok(!fs.existsSync(path.join(dir, 'uploads', f.file)));
});

test('a copy for another account: scripts and references go, the final content and the posted day stay; delete, then Undo', async () => {
  const r = await post(`/batches/${bid}/copy`, { copy_to: hongry });
  assert.equal(where(r).pathname, `/batches/${hongry}`);
  const cid = Number(where(r).hash.slice(3));
  const c = board.get(cid);
  assert.equal(c.subject, 'Midnight cravings');
  assert.equal(c.copied_from, bid);
  assert.deepEqual(c.units.map(u => [u.status, u.posted_on ?? null, u.final_link]), [['scripted', null, ''], ['idea', null, ''], ['idea', null, '']]);
  assert.match(await text(`/batches/${hongry}`), /Copied from Fred May\. Adapt each script to this account’s voice\./);
  const del = await post(`/batches/${cid}/delete`);
  assert.equal(where(del).searchParams.get('undo'), String(cid));
  assert.equal(board.get(cid), null);
  const page = await text(`/batches/${hongry}?undo=${cid}`);
  assert.match(page, /Deleted batch P · Midnight cravings\./);
  assert.match(page, new RegExp(`action="/batches/${cid}/restore"`));
  await post(`/batches/${cid}/restore`);
  assert.equal(board.get(cid).subject, 'Midnight cravings');
  // a saved field of a deleted batch says so
  await post(`/batches/${cid}/delete`);
  const d = await (await post(`/batches/${cid}`, { subject: 'x' }, { json: true })).json();
  assert.deepEqual(d, { ok: false, error: 'This batch was deleted.' });
});

test('the calendar: a line per account and day, its videos and batch, how many are ready and how many were posted', async () => {
  const monday = board.mondayOf('2026-10-28');
  assert.equal(monday, '2026-10-26');
  let r = await post('/batches/calendar', { day: '2026-10-26', week: monday });
  const e1 = Number(where(r).hash.slice(3));
  assert.equal(board.entry(e1).account_id, fred, 'the first account not on the day yet');
  r = await post('/batches/calendar', { day: '2026-10-26', week: monday });
  const e2 = Number(where(r).hash.slice(3));
  assert.equal(board.entry(e2).account_id, hongry);
  await post(`/batches/calendar/${e1}`, { account: fred, videos: '3', batch: String(bid), week: monday });
  await post(`/batches/calendar/${e2}`, { videos: '99', batch: String(bid), week: monday });
  assert.equal(board.entry(e2).videos, 20, 'at most 20');
  assert.equal(board.entry(e2).batch_id, null, 'a batch of another account is not taken');
  const page = await text(`/batches/calendar?week=2026-10-28`);
  assert.match(page, /<p class="meta">26 Oct – 1 Nov 2026/);
  assert.match(page, /<span class="pill bd-sum-all"><b>23<\/b> videos this week<\/span><span class="pill">Fred May · <b>3<\/b><\/span><span class="pill">Hongry Royalty · <b>20<\/b><\/span>/);
  // P1 posted on the 26th, P2 made: 2 of 3 ready; the day says 1 of 23 posted
  assert.match(page, /<span class="pill warn">2 of 3 ready<\/span>/, 'fewer ready than planned is a warning');
  assert.match(page, /<span class="pill warn">Pick a batch<\/span>/);
  assert.match(page, /<span class="pill warn">1 of 23 posted<\/span>/);
  assert.match(page, /<b>Fred May · P1<\/b><\/a> Midnight cravings · Alina/);
  assert.match(page, /<a class="button small" href="\/batches\/calendar\?week=2026-10-19" aria-label="Previous week">/);
  // a new account empties the batch; Remove takes the line off
  await post(`/batches/calendar/${e1}`, { account: hongry, week: monday });
  assert.equal(board.entry(e1).batch_id, null);
  r = await post(`/batches/calendar/${e1}/remove`, { week: monday });
  assert.match(where(r).searchParams.get('ok'), /Hongry Royalty is off Mon\./);
  assert.equal(board.entry(e1), null);
});

test('"Show": one person’s work; the others’ units grey; the choice is remembered and the address comes back clean', async () => {
  let r = await get(`/batches/${fred}?who=${DUMITRU}`);
  assert.equal(r.status, 302);
  assert.equal(where(r).href, `${base}/batches/${fred}`);
  let page = await text(`/batches/${fred}`);
  assert.match(page, /showing Dumitru’s units/);
  assert.match(page, new RegExp(`<a href="/batches/${fred}\\?who=1" class="on" aria-current="true">Dumitru</a>`));
  assert.equal((page.match(/class="bd-unit dim"/g) || []).length, 2, 'P1 is Alina’s, P2 nobody’s: grey; P3 is Dumitru’s');
  board.create(hongry, ALINA);
  page = await text(`/batches/${hongry}`);
  assert.match(page, /Nothing for Dumitru on Hongry Royalty/);
  page = await text('/batches/calendar?week=2026-10-26');
  assert.doesNotMatch(page, /<span class="pill (ok|warn)">\d+ of \d+ posted<\/span>/, 'a day says how many were posted only for everyone');
  assert.doesNotMatch(page, /Fred May · P1<\/b>/, 'P1 was posted by Alina, not Dumitru');
  await get(`/batches/${fred}?who=`);
  assert.doesNotMatch(await text(`/batches/${fred}`), /showing/);
  assert.equal(board.pick(ALINA).who, '');
  assert.equal(board.pick(DUMITRU).who || '', '', 'each person has their own');
});

test('the glossary and search know the board', async () => {
  const help = await text('/help');
  assert.match(help, /<h2>Batch board<\/h2>/);
  const page = await text(`/batches/${fred}`);
  assert.match(page, /href="\/batches\/calendar" data-text="plan the week/);
  assert.match(page, /<a class="d-item" href="\/batches" data-img="1"><b>Batches<\/b>/, 'a row of the Ideas preview');
});
