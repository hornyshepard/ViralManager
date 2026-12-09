// The batch board (lib/board.js, routes/board.js, public/board.js): the team's artifact as a tab of Ideas. One tab per
// account (a character's account says so, with his face) and a weekly calendar; a batch is one subject at one level with
// an angle, made as three units, each with a type (why), a format (the form it ships in) and a tactic. The fields save
// one at a time (JSON) or all at once (a form); a level change moves the letter and the tactics that were still the old
// level's, and a tactic brings its type unless one was chosen; new angles and tactics join the shared lists; the tab
// shows the account's type mix; a board made before keeps its values (board-migrate.test.js); a copy keeps the scripts
// and drops the final content; a delete is undone; files are uploaded, served and removed; the calendar
// counts videos, ready units and posted ones, and lists the units planned for each day; Status puts every unit on one
// list by its planned day, and its day and status save from there; "Show" keeps one person's work; a unit Posted with
// its post's link goes into Numbers once, and one that cannot says why. Nothing here is paid or goes to the network.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-board-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_CHARACTERS_DIR: path.join(import.meta.dirname, 'fixtures', 'characters') });

const { one, all, run, today } = await import('../lib/db.js');
const board = await import('../lib/board.js');
const results = await import('../lib/results-log.js');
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
test('the board: one page in Studio for every account; an account’s old address opens it there; it opens where it was left', async () => {
  const r0 = await get(`/batches/${fred}`);
  assert.equal(r0.status, 302);
  assert.equal(where(r0).pathname, '/batches');
  assert.equal(where(r0).searchParams.get('acc'), String(fred));
  const page = await text(`/batches?acc=${fred}`);
  assert.match(page, /<a class="veil-row cur" href="\/batches"[^>]*aria-current="page"><span class="veil-n">Batches<\/span>/, "a tab of Studio");
  assert.match(page, new RegExp(`<div id="vb-board" data-acc="${fred}" data-view="board">`));
  assert.match(page, /<script src="\/static\/r16\/batches-board\.js\?v=[\w]+" defer><\/script>/);
  assert.equal((page.match(/class="primary"/g) || []).length, 0, 'the board draws its one primary, New batch');
  const d = await (await get('/batches/api')).json();
  assert.deepEqual(d.accounts.map(a => [a.name, a.kind, a.handle]), [['Fred May', 'Character account', 'fredmay.eats'], ['Hongry Royalty', 'TikTok · posted by hand', '']]);
  assert.deepEqual(d.batches, []);
  assert.deepEqual([d.levels.TOFU.letter, d.levels.MOFU.letter, d.levels.BOFU.letter], ['P', 'C', 'A']);
  assert.deepEqual(d.levels.TOFU.tactics, ['Meme', 'TikTok trend', 'Meme on a trend sound']);
  assert.deepEqual(d.people.map(p => p.i).length, 2);
  assert.deepEqual([d.unitsNew, d.unitsMax], [6, 12]);
  assert.deepEqual(d.statuses.map(([k]) => k), ['idea', 'scripted', 'made', 'posted']);
  await get(`/batches?acc=${hongry}`);
  assert.match(await text('/batches'), new RegExp(`data-acc="${hongry}"`), 'the last account looked at');
  assert.equal((await get(`/batches/999`)).status, 404);
  assert.match(await text('/batches'), /<nav class="veil-rows" aria-label="Studio tabs"><a class="veil-row" href="\/studio"[\s\S]*?<a class="veil-row cur" href="\/batches"[^>]*aria-current="page"><span class="veil-n">Batches<\/span>/, 'Batches is lit in Studio\'s list in the map, its first tab since Ideas left (M9)');
  assert.doesNotMatch(await text('/batches'), /class="veil-row[^"]*" href="\/ideas"/, 'no Ideas tab');
});

test('a new batch: TOFU, named after the day it was made, the level’s three tactics with their types, as short videos; the artifact’s angles are there', async () => {
  const r = await post('/batches', { account: fred });
  assert.equal(where(r).pathname, `/batches/${fred}`);
  bid = Number(where(r).hash.slice(3));
  const b = board.get(bid);
  assert.equal(b.level, 'TOFU');
  // no subject yet: the batch is named after the day it was made, and its pieces after it (8 Dec 2026)
  const name = board.batchName(b);
  assert.match(name, /^Batch \d{1,2} [A-Z][a-z]{2}$/);
  assert.deepEqual(b.units.map(u => [u.code, u.tactic, u.type, u.format, u.status]), [[`${name} #1`, 'Meme', 'entertainment', 'short_video', 'idea'],
    [`${name} #2`, 'TikTok trend', 'entertainment', 'short_video', 'idea'], [`${name} #3`, 'Meme on a trend sound', 'entertainment', 'short_video', 'idea']]);
  assert.deepEqual(board.angles(), ['Cringe', 'Dark humour', 'Fun', 'PS2 / Y2K nostalgia', 'This vs that']);
  const { batches } = await (await get('/batches/api')).json();
  const cb = batches.find(x => x.id === bid);
  assert.deepEqual([cb.account, cb.name, cb.level, cb.subject], [fred, name, 'TOFU', '']);
  assert.deepEqual(cb.units.map(u => [u.uid, u.n, u.tactic, u.type, u.format, u.status, u.prep.length, u.place]), [
    [bid * 1000 + 1, 1, 'Meme', 'entertainment', 'short_video', 'idea', 0, ''], [bid * 1000 + 2, 2, 'TikTok trend', 'entertainment', 'short_video', 'idea', 0, ''],
    [bid * 1000 + 3, 3, 'Meme on a trend sound', 'entertainment', 'short_video', 'idea', 0, '']]);
});

test('one field at a time, as JSON: the batch comes back; a level change moves the letter, the untouched tactics and their types', async () => {
  let r = await post(`/batches/${bid}`, { subject: '  Midnight   cravings ' }, { json: true });
  let d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.values.subject, 'Midnight cravings');
  assert.equal(d.values.u2_tactic, 'TikTok trend', 'the other fields are untouched');
  d = await (await post(`/batches/${bid}`, { u2_tactic: 'Utility' }, { json: true })).json();
  assert.equal(d.values.u2_type, 'educational', 'a tactic brings its type');
  d = await (await post(`/batches/${bid}`, { u3_type: 'inspirational', u3_format: 'carousel' }, { json: true })).json();
  assert.deepEqual([d.values.u3_type, d.values.u3_format], ['inspirational', 'carousel']);
  d = await (await post(`/batches/${bid}`, { level: 'MOFU' }, { json: true })).json();
  assert.equal(d.values.letter, 'C');
  assert.deepEqual([d.values.u1_tactic, d.values.u2_tactic, d.values.u3_tactic], ['UGC', 'Utility', 'Lifehack']);
  assert.deepEqual([d.values.u1_type, d.values.u2_type, d.values.u3_type], ['community', 'educational', 'inspirational'], 'a type chosen by hand stays');
  assert.deepEqual([d.values.u1_format, d.values.u3_format], ['short_video', 'carousel'], 'the format is never moved');
  assert.match(d.feel, /^I like/);
  assert.match(d.mix, /data-mix="educational:1,inspirational:1,community:1,0"/, 'the mix comes back with the batch');
  // a letter typed by hand stays through a level change
  await post(`/batches/${bid}`, { letter: 'mx!' }, { json: true });
  d = await (await post(`/batches/${bid}`, { level: 'BOFU' }, { json: true })).json();
  assert.equal(d.values.letter, 'MX');
  assert.equal(d.values.u1_tactic, 'Offer');
  assert.equal(d.values.u1_type, 'promotional');
  // Posted: today unless a day is given; not posted: no day
  d = await (await post(`/batches/${bid}`, { u1_status: 'posted', u1_owner: String(ALINA), u2_status: 'made', u3_owner: String(DUMITRU) }, { json: true })).json();
  assert.equal(d.values.u1_posted_on, today());
  assert.equal(d.values.u1_owner, String(ALINA));
  d = await (await post(`/batches/${bid}`, { u1_status: 'scripted' }, { json: true })).json();
  assert.equal(d.values.u1_posted_on, '');
  d = await (await post(`/batches/${bid}`, { u1_status: 'posted', u1_posted_on: '2026-10-26' }, { json: true })).json();
  assert.equal(d.values.u1_posted_on, '2026-10-26');
  // nonsense is ignored, not stored
  d = await (await post(`/batches/${bid}`, { u2_owner: '99', u3_status: 'viral', level: 'XL', u1_type: 'viral', u1_format: 'hologram' }, { json: true })).json();
  assert.equal(d.values.u2_owner, '');
  assert.equal(d.values.u3_status, 'idea');
  assert.equal(d.values.level, 'BOFU');
  assert.deepEqual([d.values.u1_type, d.values.u1_format], ['promotional', 'short_video']);
  // no type and no format are choices too
  d = await (await post(`/batches/${bid}`, { u2_type: '', u2_format: '' }, { json: true })).json();
  assert.deepEqual([d.values.u2_type, d.values.u2_format], ['', '']);
  await post(`/batches/${bid}`, { letter: 'P', level: 'TOFU', u2_type: 'entertainment', u2_format: 'short_video' }, { json: true });
});

test('a new angle and a new tactic join the shared lists; a tactic comes off the list and back, the units keep it', async () => {
  let d = await (await post(`/batches/${bid}`, { angle: '__new', angle_new: 'Nostalgia' }, { json: true })).json();
  assert.equal(d.values.angle, 'Nostalgia');
  assert.ok(d.angles.includes('Nostalgia'));
  d = await (await post(`/batches/${bid}`, { u3_tactic: '__new', u3_tactic_new: 'Green screen' }, { json: true })).json();
  assert.equal(d.values.u3_tactic, 'Green screen');
  assert.equal(d.values.u3_type, 'inspirational', 'a tactic of the team’s own brings no type: the one there stays');
  assert.deepEqual(d.tactics.TOFU, ['Meme', 'TikTok trend', 'Meme on a trend sound', 'Green screen']);
  // the level's own tactic typed again is the level's, not a new one
  assert.equal(board.addTactic('TOFU', 'meme'), 'Meme');
  const r = await post(`/batches/${bid}/tactic/delete`, { tactic: 'TOFU|Green screen' });
  assert.equal(where(r).searchParams.get('untactic'), 'TOFU|Green screen');
  assert.ok(!board.tactics().TOFU.includes('Green screen'));
  assert.equal(board.get(bid).units[2].tactic, 'Green screen', 'the unit keeps it');
  await post('/batches/tactics/restore', { tactic: 'TOFU|Green screen', back: `/batches/${fred}` });
  assert.ok(board.tactics().TOFU.includes('Green screen'));
});

test('a batch’s fields as one form (no JavaScript), and a Radar save as the reference', async () => {
  run(`INSERT INTO radar_items (brand_id, id, url, video_id, author_name) VALUES (1, 72, 'https://www.tiktok.com/@cook/video/7400000000000000072', '7400000000000000072', '@cook')`);
  const r = await post(`/batches/${bid}`, { letter: 'P', subject: 'Midnight cravings', angle: 'Fun', level: 'TOFU', u1_ref_link: 'https://www.tiktok.com/@cook/video/7400000000000000072?lang=en', u1_script: 'Line one\r\nLine two', u2_ref_link: '#72' });
  assert.equal(where(r).searchParams.get('ok'), 'Saved.');
  const b = board.get(bid);
  assert.equal(b.units[0].script, 'Line one\nLine two');
  assert.deepEqual(board.saveOf(b.units[0].ref_link), { id: 72, title: '@cook' });
  assert.deepEqual(board.saveOf('#72'), { id: 72, title: '@cook' });
});

test('the whole card sends every type back: an unchanged one still follows a new tactic or level; a tactic named like a built-in saves', async () => {
  const id = board.create(fred, ALINA);
  const whole = extra => post(`/batches/${id}`, { ...board.values(board.get(id)), ...extra });
  await whole({ level: 'MOFU' });
  assert.deepEqual(board.get(id).units.map(u => [u.tactic, u.type]), [['UGC', 'community'], ['Utility', 'educational'], ['Lifehack', 'educational']]);
  await whole({ u1_tactic: 'Offer' });
  assert.equal(board.get(id).units[0].type, 'promotional');
  await whole({ u2_tactic: 'Buy now', u2_type: 'newsworthy' });
  assert.equal(board.get(id).units[1].type, 'newsworthy', 'a type changed in the same Save is a choice');
  for (const name of ['constructor', 'toString', '__proto__']) {
    const d = await (await post(`/batches/${id}`, { u3_tactic: '__new', u3_tactic_new: name }, { json: true })).json();
    assert.equal(d.ok, true, name);
    assert.deepEqual([d.values.u3_tactic, d.values.u3_type], [name, 'educational']);
    board.removeTactic('MOFU', name);
  }
  board.remove(id);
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
  assert.deepEqual(c.units.map(u => [u.type, u.format, u.tactic]), board.get(bid).units.map(u => [u.type, u.format, u.tactic]), 'types, formats and tactics go');
  assert.equal((await (await get('/batches/api')).json()).batches.find(x => x.id === cid).copiedFrom, fred, 'the board says where it came from');
  const del = await post(`/batches/${cid}/delete`);
  assert.equal(where(del).searchParams.get('undo'), String(cid));
  assert.equal(board.get(cid), null);
  await post(`/batches/${cid}/restore`);
  assert.equal(board.get(cid).subject, 'Midnight cravings');
  // a saved field of a deleted batch says so
  await post(`/batches/${cid}/delete`);
  const d = await (await post(`/batches/${cid}`, { subject: 'x' }, { json: true })).json();
  assert.deepEqual(d, { ok: false, error: 'This batch was deleted.' });
});

test('the type mix of an account: the share of each type, units with no type, the guide as a reference', async () => {
  const m = board.mix(fred);
  assert.equal(m.total, 3);
  assert.deepEqual(m.types.map(t => [t.key, t.n, t.pct]), [['inspirational', 1, 33], ['entertainment', 2, 67]]);
  const { mix } = await (await post(`/batches/${bid}`, { u3_type: '' }, { json: true })).json();
  assert.match(mix, /<div class="bd-mix" data-mix="entertainment:2,1" role="group" aria-label="Type mix">/);
  assert.match(mix, /<span class="pill">Entertainment <b>100%<\/b> · 2 units<\/span>\s*<span class="pill warn">1 unit with no type<\/span>/);
  assert.match(mix, /A rough guide for social media: about 35–40% educational, 20–25% entertainment, 10–15% promotional\. A reference to compare with, not a rule\./);
  assert.equal(board.mix(hongry).total, 0, 'an account with no batch has no mix');
  await post(`/batches/${bid}`, { u3_type: 'inspirational' }, { json: true });
});

test('the old calendar and Status open the board: the week (on an account, if it was asked) or the stages', async () => {
  let r = await get('/batches/calendar?week=2026-10-28');
  assert.equal(where(r).href, `${base}/batches?view=week`);
  r = await get(`/batches/calendar?acc=${fred}`);
  assert.equal(where(r).href, `${base}/batches?view=week&acc=${fred}`);
  r = await get('/batches/calendar?acc=999');
  assert.equal(where(r).href, `${base}/batches?view=week`, 'an unknown account is left out');
  assert.equal(where(await get('/batches/status?stage=made')).href, `${base}/batches`);
  assert.match(await text('/batches?view=week'), /<div id="vb-board" data-acc="\d+" data-view="week">/);
  assert.match(await text('/batches?view=nope'), /data-view="board"/);
  assert.doesNotMatch(await text('/batches'), /batches\/calendar/, 'nothing links to the old calendar');
});

test('"Show": one person’s work; the others’ units grey; the choice is remembered and the address comes back clean', async () => {
  let r = await get(`/batches/${fred}?who=${DUMITRU}`);
  assert.equal(r.status, 302);
  assert.equal(where(r).href, `${base}/batches/${fred}`);
  assert.equal((await (await get('/batches/api')).json()).pick.who, String(DUMITRU), 'the board opens on Dumitru’s work');
  board.create(hongry, ALINA);
  await get(`/batches/${fred}?who=`);
  assert.equal(board.pick(ALINA).who, '');
  assert.equal(board.pick(DUMITRU).who || '', '', 'each person has their own');
  // the board says whose work it shows, and on which account, from its own buttons
  assert.equal((await (await post('/batches/api/pick', { who: String(ALINA), tab: String(hongry) }, { json: true })).json()).ok, true);
  assert.deepEqual({ ...board.pick(ALINA) }, { tab: String(hongry), who: String(ALINA) });
  await post('/batches/api/pick', { who: '99' }, { json: true });
  assert.equal(board.pick(ALINA).who, '', 'nobody unknown');
});

test('a unit’s day: Late or Today comes back with it; a copy plans its own days; a deleted or archived batch leaves the plan', async () => {
  const now = today();
  // when a unit is, from its planned day and its status
  const at = (plan_on, status = 'idea') => board.timing({ plan_on, status }, '2026-10-27');
  assert.deepEqual([at('2026-10-25'), at('2026-10-27'), at('2026-11-01'), at('2026-11-02'), at(null), at('2026-10-20', 'posted')],
    ['late', 'today', 'week', 'later', 'none', 'posted'], 'this week ends on Sunday');
  assert.equal(board.daysLate({ plan_on: '2026-10-25' }, '2026-10-27'), 2);

  const meme = social.add({ name: 'Meme Lab' });
  const id = board.create(meme, ALINA);
  // a day saves on its own and Late or Today comes back with it; a wrong day clears it
  let d = await (await post(`/batches/${id}`, { u1_plan_on: board.plusDays(now, -2), u1_owner: String(DUMITRU) }, { json: true })).json();
  assert.equal(d.values.u1_plan_on, board.plusDays(now, -2));
  assert.equal(d.live.u1_when, '<span class="pill warn">Late · 2 days</span>');
  d = await (await post(`/batches/${id}`, { u2_plan_on: now }, { json: true })).json();
  assert.equal(d.live.u2_when, '<span class="pill tint">Today</span>');
  d = await (await post(`/batches/${id}`, { u3_plan_on: 'soon' }, { json: true })).json();
  assert.equal(d.values.u3_plan_on, '');
  assert.equal(d.live.u3_when, '');

  // a form sent without JavaScript does not follow a link elsewhere
  const r = await post(`/batches/${id}`, { u2_script: 'Hook first', back: 'https://example.com/' });
  assert.equal(where(r).pathname, `/batches/${meme}`);
  await post(`/batches/${id}`, { u3_status: 'posted' }, { json: true });

  // a copy plans its own days; a deleted batch leaves Status
  const c = board.get(board.copy(id, hongry, ALINA));
  assert.deepEqual(c.units.map(u => u.plan_on ?? null), [null, null, null]);
  board.remove(id);
  assert.ok(!board.units().some(u => u.batch_id === id));
  board.restore(id);
  // an archived account's units leave Status and the calendar together
  assert.equal(board.plannedOn(now).filter(p => p.batch_id === id).length, 1);
  social.archive(meme);
  assert.ok(!board.units().some(u => u.batch_id === id));
  assert.equal(board.plannedOn(now).filter(p => p.batch_id === id).length, 0);
});

// A TikTok video id made `hours` ago: TikTok keeps the time in the id's first 32 bits (lib/stats-import.js postedAtOf).
let serial = 500;
const tiktokLink = (handle, hours) => `https://www.tiktok.com/@${handle}/video/${(BigInt(Math.floor((Date.now() - hours * 3.6e6) / 1000)) << 32n) | BigInt(serial++)}`;

test('Posted, with the post’s link: the post comes into Numbers once, on the batch’s account, from its Radar save, tied to the unit', async () => {
  const acct = social.add({ name: 'Numbers Lab', handle: 'numbers.lab' });
  const save = Number(run(`INSERT INTO radar_items (brand_id, url, author_name, analysis_status) VALUES (1, 'https://www.tiktok.com/@someone/video/7', 'someone', 'done')`).lastInsertRowid);
  const id = board.create(acct, ALINA), L = 'Ordering with Friends #';   // a piece is named after its batch (8 Dec 2026)
  await post(`/batches/${id}`, { subject: 'Ordering with Friends', u1_ref_link: `#${save}` }, { json: true });
  const link = tiktokLink('numbers.lab', 30);
  // the link alone counts nothing: the unit is not Posted
  let d = await (await post(`/batches/${id}`, { u1_final_link: link }, { json: true })).json();
  assert.equal(board.get(id).units[0].production_id, null);
  assert.doesNotMatch(d.live.u1_final, /Numbers/);
  d = await (await post(`/batches/${id}`, { u1_status: 'posted' }, { json: true })).json();
  const u = board.get(id).units[0];
  assert.ok(u.production_id, 'Posted with the link: in Numbers, with no step more');
  assert.equal(d.live.u1_final, '<a class="pill ok" href="/to-post/posted">In Numbers</a>');
  const p = one('SELECT * FROM productions WHERE id = ?', u.production_id);
  assert.deepEqual([p.title, p.account_id, p.radar_item_id, p.upload_source, p.status], [`${L}1`, acct, save, 'outside', 'done']);
  const m = one('SELECT * FROM manual_posts WHERE production_id = ?', p.id);
  assert.deepEqual([m.platform, m.url, m.account_id], ['tiktok', link, acct]);
  assert.ok(Date.now() - Date.parse(`${m.posted_at.replace(' ', 'T')}Z`) > 29 * 3.6e6, 'posted when its link says, not when it was marked');
  assert.match(await text('/to-post/posted'), new RegExp(`${L}1`), 'on Posted, where its numbers are typed');
  // saving the card again adds nothing
  await post(`/batches/${id}`, { u1_script: 'new words' }, { json: true });
  assert.equal(one('SELECT COUNT(*) n FROM manual_posts WHERE url = ?', link).n, 1);
  // a link changed after: the same post, on the new link
  const link2 = tiktokLink('numbers.lab', 20);
  d = await (await post(`/batches/${id}`, { u1_final_link: link2 }, { json: true })).json();
  assert.equal(board.get(id).units[0].production_id, p.id);
  assert.deepEqual(all('SELECT url FROM manual_posts WHERE production_id = ?', p.id).map(r => r.url), [link2]);
  assert.match(d.live.u1_final, /In Numbers/);
  // back from Posted: the post was posted, so it stays
  await post(`/batches/${id}`, { u1_status: 'made' }, { json: true });
  assert.ok(one('SELECT id FROM manual_posts WHERE production_id = ?', p.id));
  assert.equal(board.uncounted().filter(x => x.batch_id === id).length, 0);
});

test('a post already in Vetto is tied, not added twice; no link, a link that is not a post’s or a wrong account is not counted, and says why', async () => {
  const acct = social.add({ name: 'Numbers Two', handle: 'numbers.two' });
  const id = board.create(acct, ALINA), L = 'Hard decisions #';
  await post(`/batches/${id}`, { subject: 'Hard decisions' }, { json: true });
  // added on Numbers first, then marked Posted on the board with the same link
  const link = tiktokLink('numbers.two', 26);
  const before = await results.addPost({ url: link, account: String(acct) }, { userId: ALINA });
  let d = await (await post(`/batches/${id}`, { u1_final_link: link, u1_status: 'posted' }, { json: true })).json();
  assert.equal(board.get(id).units[0].production_id, before.productionId, 'tied to the post that was there');
  assert.equal(board.get(id).units[0].post_made, 0);
  assert.equal(one('SELECT COUNT(*) n FROM manual_posts WHERE url = ?', link).n, 1);
  assert.match(d.live.u1_final, /In Numbers/);
  // Posted with no link: the card asks for it
  d = await (await post(`/batches/${id}`, { u2_status: 'posted' }, { json: true })).json();
  assert.equal(d.live.u2_final, '<p class="bd-count"><span class="pill tint">No post link</span><span>Paste the link of the TikTok or Instagram post, and its numbers come into Numbers.</span></p>');
  // a link that is not a post's
  d = await (await post(`/batches/${id}`, { u2_final_link: 'https://drive.google.com/file/d/abc' }, { json: true })).json();
  assert.match(d.live.u2_final, /<span class="pill warn">Not in Numbers<\/span><span>Only a post’s link is counted/);
  assert.equal(board.get(id).units[1].production_id, null);
  // a post on another account's @handle: the save stands, the card says why, and the next save tries again
  d = await (await post(`/batches/${id}`, { u3_final_link: tiktokLink('someone.else', 10), u3_status: 'posted' }, { json: true })).json();
  assert.equal(d.ok, true, 'the save itself stands');
  assert.equal(board.get(id).units[2].status, 'posted');
  assert.match(d.live.u3_final, /Not in Numbers<\/span><span>This post is on @someone\.else, but Numbers Two is @numbers\.two\./);
  assert.match(d.live.u3_when, /<span class="pill warn" title="This post is on @someone\.else, but Numbers Two is @numbers\.two[^"]*">Not in Numbers<\/span>/);
  assert.deepEqual(board.uncounted().filter(x => x.batch_id === id).map(x => x.code), [`${L}3`], 'the script counts it once it can be');
  // without JavaScript the page says which unit is in Numbers and which is not
  const r = await post(`/batches/${id}`, { u3_script: 'again' });
  assert.ok(where(r).searchParams.get('err').startsWith(`Saved. ${L}3 is not in Numbers: This post is on @someone.else, but Numbers Two is @numbers.two.`));
});

test('the glossary and search know the board', async () => {
  const help = await text('/help');
  assert.match(help, /<h2>Batch board<\/h2>/);
  for (const term of ['Type', 'Format', 'Tactic', 'Type mix', 'In Numbers']) assert.match(help, new RegExp(`<dt[^>]*>${term}</dt>`), `the glossary explains ${term}`);
  assert.match(help, /Planned for/);
  const page = await text(`/batches?acc=${fred}`);
  assert.match(page, /href="\/batches\?view=week" data-text="plan the week/);
  assert.match(page, /<nav class="veil-rows" aria-label="Studio tabs">[\s\S]*<a class="veil-row cur" href="\/batches"[^>]*aria-current="page"><span class="veil-n">Batches<\/span>/, 'Batches lit in Studio\'s tabs');
});

// Alina's content plan in the board (round 16, 2 Nov 2026): the filming session, the shoot and the caption per video,
// more than three videos, and a batch moved to another day on the calendar, each undone with Undo.
test('filming per batch; on camera, to prepare, post time and caption per video; the caption hint follows the level', async () => {
  const acct = social.add({ name: 'Shoot Lab' });
  const id = board.create(acct, ALINA);
  const api = await (await get('/batches/api')).json();
  const cb = api.batches.find(x => x.id === id);
  assert.deepEqual(cb.film, { on: '', at: '', place: '', by: '' }, 'the filming of the batch, on the board');
  assert.deepEqual(Object.keys(cb.units[0]).filter(k => ['onCamera', 'prep', 'postAt', 'caption', 'place'].includes(k)).sort(), ['caption', 'onCamera', 'place', 'postAt', 'prep']);
  assert.equal(api.captionHint.TOFU, 'TOF: a short hook, no link.');
  const d = await (await post(`/batches/${id}`, { film_on: '2026-11-04', film_at: '10:30', film_place: ' Alina’s kitchen ', film_by: 'Dumitru',
    u1_on_camera: 'Alina', u1_prep: 'Phone stand, pizza box', u1_post_at: '18:00', u1_caption: 'POV: 2 am and the fridge is empty', level: 'BOFU' }, { json: true })).json();
  assert.deepEqual([d.values.film_on, d.values.film_at, d.values.film_place, d.values.film_by], ['2026-11-04', '10:30', 'Alina’s kitchen', 'Dumitru']);
  assert.deepEqual([d.values.u1_on_camera, d.values.u1_prep, d.values.u1_post_at, d.values.u1_caption], ['Alina', 'Phone stand, pizza box', '18:00', 'POV: 2 am and the fridge is empty']);
  assert.equal(d.captionHint, 'BOF: the download link, and €15 off the first order.');
  const bad = await (await post(`/batches/${id}`, { film_on: 'tomorrow', film_at: '25:99', u1_post_at: 'noon' }, { json: true })).json();
  assert.deepEqual([bad.values.film_on, bad.values.film_at, bad.values.u1_post_at], ['', '', ''], 'a wrong day or time clears it');
  // a copy keeps the shoot and the caption, not the filming day
  board.update(id, { film_on: '2026-11-04' });
  const c = board.get(board.copy(id, fred, ALINA));
  assert.equal(c.film_on, null);
  assert.deepEqual([c.units[0].on_camera, c.units[0].caption], ['Alina', 'POV: 2 am and the fridge is empty']);
});

test('more videos: P4 is added, removed, and comes back with Undo; codes never shift', async () => {
  const acct = social.add({ name: 'Four Lab' });
  const id = board.create(acct, ALINA), L = 'Four videos #';
  let r = await post(`/batches/${id}/unit/add`, { subject: 'Four videos' });
  assert.equal(where(r).searchParams.get('ok'), `${L}4 added.`);
  const b = board.get(id);
  assert.equal(b.subject, 'Four videos', 'the card is saved with it');
  assert.deepEqual(b.units.map(u => [u.code, u.tactic, u.type, u.format]), [[`${L}1`, 'Meme', 'entertainment', 'short_video'], [`${L}2`, 'TikTok trend', 'entertainment', 'short_video'],
    [`${L}3`, 'Meme on a trend sound', 'entertainment', 'short_video'], [`${L}4`, 'Meme', 'entertainment', 'short_video']]);
  const d = await (await post(`/batches/${id}`, { u4_script: 'The fourth', u4_plan_on: '2026-11-05', level: 'MOFU' }, { json: true })).json();
  assert.equal(d.values.u4_script, 'The fourth');
  assert.equal(d.values.u4_tactic, 'Meme', 'a level change moves only the first three tactics');
  const C = L;   // a level change keeps the batch's name: the level is a label of its own
  assert.equal(board.get(id).level, 'MOFU');
  r = await post(`/batches/${id}/unit/remove`, { n: '2' });
  assert.equal(where(r).searchParams.get('unit'), `${id}-2`);
  assert.deepEqual(board.get(id).units.map(u => u.code), [`${C}1`, `${C}3`, `${C}4`], 'the others keep their codes');
  assert.equal(board.units().filter(u => u.batch_id === id).length, 3, 'a removed video leaves Status');
  r = await post(`/batches/${id}/unit/restore`, { n: '2' });
  assert.equal(where(r).searchParams.get('ok'), `${C}2 is back.`);
  assert.deepEqual(board.get(id).units.map(u => u.code), [`${C}1`, `${C}2`, `${C}3`, `${C}4`]);
  // the next one is the highest + 1, even after a removal
  board.removeUnit(id, 4);
  assert.equal(board.addUnit(id), 5);
  for (const n of [1, 2, 3]) board.removeUnit(id, n);
  assert.throws(() => board.removeUnit(id, 5), /at least one video/);
  for (let i = 0; i < 20 && board.get(id).units.length < board.UNITS_MAX; i++) board.addUnit(id);
  assert.throws(() => board.addUnit(id), /at most 12 videos/);
});

test('the week: each batch carries its filming to the board; filming and videos move to another day and back', async () => {
  const acct = social.add({ name: 'Move Lab' });
  const id = board.create(acct, ALINA);
  board.update(id, { subject: 'Moving day', film_on: '2026-11-03', film_at: '09:00', film_place: 'Studio', film_by: 'Alina',
    u1_plan_on: '2026-11-05', u1_post_at: '18:00', u2_plan_on: '2026-11-05', u2_status: 'posted', u2_posted_on: '2026-11-05' });
  const b = (await (await get('/batches/api')).json()).batches.find(x => x.id === id);
  assert.deepEqual(b.film, { on: '2026-11-03', at: '09:00', place: 'Studio', by: 'Alina' });
  // the board moves the filming by saving its day
  let d = await (await post(`/batches/api/${id}`, { film_on: '2026-11-04' }, { json: true })).json();
  assert.equal(d.batch.film.on, '2026-11-04');
  board.update(id, { film_on: '2026-11-03' });
  // a batch's unposted videos of a day move; the posted one stays; back again
  let m = board.moveBatch(id, 'post', '2026-11-05', '2026-11-06');
  assert.deepEqual(m, { kind: 'post', batch: id, from: '2026-11-05', to: '2026-11-06', units: [1] });
  assert.deepEqual(board.get(id).units.map(u => u.plan_on), ['2026-11-06', '2026-11-05', null]);
  board.moveBack(m);
  assert.deepEqual(board.get(id).units.map(u => u.plan_on), ['2026-11-05', '2026-11-05', null]);
  m = board.moveBatch(id, 'film', '2026-11-03', '2026-11-04');
  assert.equal(board.get(id).film_on, '2026-11-04');
  board.moveBack(m);
  assert.equal(board.get(id).film_on, '2026-11-03');
  assert.throws(() => board.moveBatch(id, 'film', '', 'friday'), /Pick the day/);
});

// The board (9 Nov 2026): Dumitru's redesign of Batches. A new batch in two steps, each change sent as JSON and the batch
// sent back as the board holds it; per video, where it is filmed and a checklist of what to prepare.
test('the board’s API: a new batch in two steps, place and a prep checklist per video, own angles, files, Undo for videos and batches', async () => {
  const acct = social.add({ name: 'Board Lab', handle: 'board.lab' });
  const json = (u, body) => fetch(base + u, { method: 'POST', headers: { cookie: cookies[ALINA], 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  // step 1: subject, level, how many; step 2: the angle (a new one joins the list) and each video's tactic (a new one too)
  let d = await json('/batches/api/new', { account: acct, level: 'MOFU', subject: '  Hard   decisions ', angle: 'Overthinking', tactics: ['UGC', 'Lifehack', 'Duet reply', 'UGC'] });
  assert.equal(d.ok, true);
  const b = d.batch;
  assert.deepEqual([b.account, b.name, b.level, b.subject, b.angle], [acct, 'Hard decisions', 'MOFU', 'Hard decisions', 'Overthinking'], 'named after its subject; the level is its label');
  assert.deepEqual(b.units.map(u => [u.n, u.tactic, u.type, u.owner]), [[1, 'UGC', 'community', ALINA], [2, 'Lifehack', 'educational', ALINA], [3, 'Duet reply', '', ALINA], [4, 'UGC', 'community', ALINA]]);
  assert.ok(d.tactics.MOFU.includes('Duet reply'), 'a new tactic joins its level');
  assert.ok(d.ownAngles.includes('Overthinking'));
  assert.equal((await json('/batches/api/new', { account: acct, subject: ' ' })).error, 'Type the subject first.');
  assert.equal((await json('/batches/api/new', { account: 999, subject: 'x' })).error, 'Pick an account first.');
  assert.equal((await json('/batches/api/new', { account: acct, subject: 'Many', tactics: Array(9).fill('Meme') })).batch.units.length, board.UNITS_NEW, 'at most six to start');
  // an angle the team typed can go and come back; the five it started with stay
  d = await json('/batches/api/angle/delete', { name: 'Overthinking' });
  assert.ok(!d.angles.includes('Overthinking'));
  assert.equal(board.get(b.id).angle, 'Overthinking', 'the batch keeps it');
  assert.equal((await json('/batches/api/angle/delete', { name: 'Fun' })).error, 'Only an angle the team added can be deleted.');
  assert.equal((await json('/batches/api/angle', { name: 'Overthinking' })).name, 'Overthinking');
  // per video: a place, a checklist of what to prepare (its line stays for the calendar), a posted link with its time
  d = await json(`/batches/api/${b.id}`, { u1_place: ' Kitchen  at home ', u1_prep_items: JSON.stringify([{ t: 'Pizza box', done: true }, { t: ' ' }, { t: 'Phone stand' }]), u2_status: 'scripted' });
  assert.equal(d.batch.units[0].place, 'Kitchen at home');
  assert.deepEqual(d.batch.units[0].prep, [{ t: 'Pizza box', done: true }, { t: 'Phone stand', done: false }]);
  assert.equal(board.get(b.id).units[0].prep, 'Pizza box, Phone stand');
  assert.equal(d.batch.units[1].status, 'scripted');
  board.update(b.id, { u3_prep: 'Ring light, wig' });
  assert.deepEqual(board.prepItems(board.get(b.id).units[2]), [{ t: 'Ring light', done: false }, { t: 'wig', done: false }], 'a line typed before is a checklist');
  d = await json(`/batches/api/${b.id}`, { u2_final_link: 'https://www.tiktok.com/@board.lab/video/7701723429858217248', u2_status: 'posted', u2_posted_on: '2026-10-28', u2_post_at: '15:20' });
  assert.deepEqual([d.batch.units[1].status, d.batch.units[1].postedOn, d.batch.units[1].postAt], ['posted', '2026-10-28', '15:20']);
  // the filming of the batch
  d = await json(`/batches/api/${b.id}`, { film_on: '2026-11-12', film_at: '10:00', film_place: 'Alina’s kitchen', film_by: 'Dumitru' });
  assert.deepEqual(d.batch.film, { on: '2026-11-12', at: '10:00', place: 'Alina’s kitchen', by: 'Dumitru' });
  // a file for a video, then off again
  const fd = new FormData();
  fd.append('u1_ref_file', new Blob(['x'], { type: 'video/mp4' }), 'trend.mp4');
  d = await (await fetch(`${base}/batches/api/${b.id}/file`, { method: 'POST', body: fd, headers: { cookie: cookies[ALINA], accept: 'application/json' } })).json();
  assert.match(d.batch.units[0].refFile.url, /^\/batches\/files\/board-[0-9a-f]+\.mp4$/);
  assert.equal(d.batch.units[0].refFile.name, 'trend.mp4');
  d = await json(`/batches/api/${b.id}/file/remove`, { slot: 'u1_ref' });
  assert.equal(d.batch.units[0].refFile, null);
  // a video off and back; one more; the batch off and back
  d = await json(`/batches/api/${b.id}/unit/remove`, { n: 3 });
  assert.deepEqual(d.batch.units.map(u => u.n), [1, 2, 4]);
  d = await json(`/batches/api/${b.id}/unit/restore`, { n: 3 });
  assert.deepEqual(d.batch.units.map(u => u.n), [1, 2, 3, 4]);
  d = await json(`/batches/api/${b.id}/unit/add`, {});
  assert.equal(d.n, 5);
  assert.equal(d.batch.units[4].uid, b.id * 1000 + 5);
  // a copy carries the place and the checklist, not the filming day
  d = await json(`/batches/api/${b.id}/copy`, { to: hongry });
  assert.deepEqual([d.batch.account, d.batch.copiedFrom, d.batch.film.on, d.batch.units[0].place, d.batch.units[0].prep.length], [hongry, acct, '', 'Kitchen at home', 2]);
  assert.equal((await json(`/batches/api/${b.id}/delete`, {})).ok, true);
  assert.equal((await json(`/batches/api/${b.id}`, { subject: 'x' })).error, 'This batch was deleted. Reload the page.');
  assert.equal((await json(`/batches/api/${b.id}/restore`, {})).batch.subject, 'Hard decisions');
  // a link from elsewhere to one batch still lands on the board
  const r = await get(`/batches/${acct}#b-${b.id}`);
  assert.equal(where(r).pathname, '/batches');
});

// Dumitru's ask (12 Nov 2026): a card dropped on a card of another batch joins that batch, and Undo puts it back.
test('a video joins another batch of its account: next number there, all it had; an emptied batch goes; Undo; not across accounts', async () => {
  const acct = social.add({ name: 'Join Lab' });
  const other = social.add({ name: 'Join Elsewhere' });
  const json = (u, body) => fetch(base + u, { method: 'POST', headers: { cookie: cookies[ALINA], 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  const a = (await json('/batches/api/new', { account: acct, level: 'TOFU', subject: 'Keeper', tactics: ['Meme', 'Meme'] })).batch;
  const b = (await json('/batches/api/new', { account: acct, level: 'MOFU', subject: 'Single', tactics: ['UGC'] })).batch;
  const c = (await json('/batches/api/new', { account: other, level: 'TOFU', subject: 'Far', tactics: ['Meme'] })).batch;
  await json(`/batches/api/${b.id}`, { u1_script: 'Moving script', u1_plan_on: '2026-11-20', u1_caption: 'Hi' });
  // C1 of Single joins Keeper as P3, with its script, day and caption; Single had nothing else, so it is gone
  let d = await json(`/batches/api/${b.id}/unit/join`, { n: 1, to: a.id });
  assert.deepEqual(d.moved, { from: b.id, n: 1, to: a.id, at: 3, emptied: true });
  assert.equal(d.from, null);
  const p3 = d.to.units.find(u => u.n === 3);
  assert.deepEqual([d.to.units.length, p3.script, p3.plan, p3.caption, p3.tactic], [3, 'Moving script', '2026-11-20', 'Hi', 'UGC']);
  assert.equal(board.get(b.id), null, 'the emptied batch is deleted');
  // Undo: back as C1 of Single, which comes back
  d = await json('/batches/api/unit/unjoin', { moved: d.moved });
  assert.equal(d.from.units[0].script, 'Moving script');
  assert.equal(board.get(a.id).units.length, 2);
  // a batch with more videos stays; another account is refused; a batch never joins itself
  d = await json(`/batches/api/${a.id}/unit/join`, { n: 2, to: b.id });
  assert.equal(d.moved.emptied, false);
  assert.deepEqual(board.get(b.id).units.map(u => u.n), [1, 2]);
  assert.match((await json(`/batches/api/${a.id}/unit/join`, { n: 1, to: c.id })).error, /same account/);
  assert.match((await json(`/batches/api/${a.id}/unit/join`, { n: 1, to: a.id })).error, /already in that batch/);
});

// Dumitru, 8 Dec 2026: batch letters (P1, then PB1 to keep them apart) were too complicated. A piece is named after its
// batch: the batch's name and its number. The level (TOFU, MOFU, BOFU) stays a label; an old batch keeps its code as name.
test('a piece is named after its batch: its subject, an old code, or "Batch <day>"; the level is a label; no letters', async () => {
  const acct = social.add({ name: 'Names Lab' });
  const one1 = board.create(acct, ALINA), one2 = board.create(acct, ALINA);
  await post(`/batches/${one1}`, { subject: 'Ce mâncăm?' }, { json: true });
  assert.deepEqual(board.get(one1).units.map(u => u.code), ['Ce mâncăm? #1', 'Ce mâncăm? #2', 'Ce mâncăm? #3']);
  assert.match(board.get(one2).units[0].code, /^Batch \d{1,2} [A-Z][a-z]{2} #1$/, 'no subject: the day it was made');
  // two batches with the same level are told apart by their names, never by letters
  const copied = board.copy(one1, fred, ALINA);
  assert.equal(board.get(copied).units[0].code, 'Ce mâncăm? #1');
  await post(`/batches/${one1}`, { level: 'BOFU' }, { json: true });
  assert.equal(board.get(one1).units[0].code, 'Ce mâncăm? #1', 'a level change keeps the name');
  assert.equal(board.get(one1).level, 'BOFU');
  // an old batch with a code and no subject keeps the code as its name (P4 on FeedMe): its history reads the same
  run(`UPDATE board_batches SET code = 'P4', subject = '' WHERE id = ?`, one2);
  assert.equal(board.get(one2).units[1].code, 'P4 #2');
  assert.equal(board.batchName({ subject: '', code: null, created_at: '2026-12-09 10:00:00' }), 'Batch 9 Dec');
  // the board's data names each batch; the level stays on it
  const d = await (await get('/batches/api')).json();
  const mine = d.batches.find(x => x.id === one1);
  assert.deepEqual([mine.name, mine.level, 'letter' in mine], ['Ce mâncăm?', 'BOFU', false]);
});

test('the person filter lists the brand\'s members only, each once', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('other-team', 'Other Team')`).lastInsertRowid);
  const outsider = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Outsider', 'member', 'tok-outsider')`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, 'editor')`, outsider, other);
  const twin = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Dumitru', 'member', 'tok-dumitru-2')`).lastInsertRowid);   // a second account, in no brand
  const gone = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Left', 'member', 'tok-left')`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, removed_at) VALUES (?, 1, 'editor', CURRENT_TIMESTAMP)`, gone);
  const d = await (await get('/batches/api')).json();
  const ids = d.people.map(p => p.id);
  const members = all('SELECT user_id FROM memberships WHERE brand_id = 1 AND removed_at IS NULL').map(r => r.user_id);
  assert.deepEqual([...ids].sort((x, y) => x - y), [...new Set(members)].sort((x, y) => x - y));
  assert.equal(new Set(ids).size, ids.length, 'each once');
  for (const x of [outsider, twin, gone]) assert.ok(!ids.includes(x));
  assert.ok(ids.includes(ALINA) && ids.includes(DUMITRU));
  // a unit cannot be given to someone outside the brand
  const id = board.create(fred, ALINA);
  await post(`/batches/${id}`, { u1_owner: String(outsider) }, { json: true });
  assert.equal(board.get(id).units[0].owner_id, null);
});
