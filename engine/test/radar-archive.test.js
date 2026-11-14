// Archived Radar saves (lib/radar-archive.js, scripts/archive-old-saves.js): Dumitru, 7 Oct 2026, "the 26 old saves,
// not adapted, are archived; they can be brought back at any time". An archived save leaves the saves to adapt, the
// Radar's list, the units and Home's numbers; Restore brings it back with its status. Nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-archive-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const next = await import('../lib/next.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const jobs = await import('../lib/jobs.js');
const batch = await import('../lib/batch.js');
const shelf = await import('../lib/radar-archive.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'uid=2&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async url => (await fetch(base + url, { headers: { cookie } })).text();
const post = async (url, form = {}) => (await fetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form),
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' } })).headers.get('location');
const urlOf = () => `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`;
async function save(day, author) {
  const url = urlOf();
  const id = Number(run(`INSERT INTO radar_items (brand_id, url, platform, territory, why, author_name, created_at) VALUES (1, ?, 'tiktok', '3am hunger', 'late', ?, ?)`,
    url, author, `${day} 10:00:00`).lastInsertRowid);
  await jobs.analyzeRadar(id);
  run('UPDATE radar_items SET author_name = ? WHERE id = ?', author, id);   // the demo analysis names the creator from the link
  return id;
}

let old1, old2, chatted, fresh;
test('the old saves to adapt are listed by day; a save with a chat is adapted already', async () => {
  old1 = await save('2026-09-28', 'old one');
  old2 = await save('2026-10-01', 'old two');
  chatted = await save('2026-09-29', 'with a chat');
  run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text) VALUES (1, ?, 'user', 'make it ours')`, chatted);
  fresh = await save('2026-10-06', 'fresh');
  assert.deepEqual((await shelf.oldToAdapt({ until: '2026-10-01' })).map(i => i.id), [old1, old2]);
  assert.deepEqual(batch.adaptable().map(i => i.id).sort(), [old1, old2, fresh].sort());
});

test('an archived save leaves the work lists and Home\'s numbers; Restore brings it back with its status', async () => {
  const before = await next.contentFlow();
  assert.deepEqual(shelf.archive([old1, old1, 999999]), [old1], 'once, and only a save that exists');
  const f = await next.contentFlow();
  assert.equal(f.saves, before.saves - 1);
  assert.deepEqual(f.toAdapt.map(i => i.id).sort(), [old2, fresh].sort());
  assert.ok(!batch.canAdapt(one('SELECT * FROM radar_items WHERE id = ?', old1)));

  const radar = await get('/radar');
  assert.doesNotMatch(radar, new RegExp(`href="/radar/${old1}"`), 'not on the Radar\'s grid, nor in "Adapt several"');
  assert.match(radar, /<a href="\/radar\?archived=1">Archived · 1<\/a>/);
  const shelved = await get('/radar?archived=1');
  assert.match(shelved, new RegExp(`#${old1} old one`));
  assert.match(shelved, new RegExp(`action="/radar/${old1}/restore"`));
  assert.doesNotMatch(shelved, new RegExp(`#${old2} old two`));
  assert.doesNotMatch(await get('/units'), new RegExp(`href="/units/${old1}"`), 'not a unit while archived');

  const page = await get(`/radar/${old1}`);
  assert.match(page, /id="shelf"[\s\S]*Archived on[\s\S]*Nothing was deleted\.[\s\S]*>Restore<\/button>/);
  assert.doesNotMatch(page, /Archive this save/);
  // Editing the note keeps it archived.
  await post(`/radar/${old1}`, { territory: '3am hunger', why: 'still late', status: 'new' });
  assert.equal(one('SELECT status, why FROM radar_items WHERE id = ?', old1).status, 'archived');

  assert.match(await post(`/radar/${old1}/restore`, { back: 'list' }), new RegExp(`^/radar/${old1}\\?ok=`), 'the last one: back to its page');
  const i = one('SELECT * FROM radar_items WHERE id = ?', old1);
  assert.deepEqual([i.status, i.archived_at, i.archived_from], ['analyzed', null, null]);
  assert.equal(i.why, 'still late', 'nothing was lost');
  assert.ok(batch.adaptable().some(x => x.id === old1));
  assert.doesNotMatch(await get('/radar'), /Archived · /, 'no chip when nothing is archived');
});

test('the Archive button on a save, and saving an archived video again brings it back', async () => {
  assert.match(await get(`/radar/${old2}`), new RegExp(`action="/radar/${old2}/archive"[\\s\\S]*Archive this save`));
  assert.match(await post(`/radar/${old2}/archive`), /^\/radar\?ok=/);
  assert.equal(one('SELECT archived_by FROM radar_items WHERE id = ?', old2).archived_by, 2, 'who archived it');
  assert.match(await post(`/radar/${old2}/archive`), /err=/, 'twice is refused');
  const { url } = one('SELECT url FROM radar_items WHERE id = ?', old2);
  const to = decodeURIComponent(await post('/radar', { url }));
  assert.match(to, /It was archived: it is back in the list\./);
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', old2).status, 'analyzed');
});

test('the script: --dry-run lists and changes nothing; --apply backs up, then archives; --restore-all brings them back', () => {
  const script = (...a) => execFileSync(process.execPath, ['scripts/archive-old-saves.js', '--brand', 'feedme', ...a],
    { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, ENGINE_DATA_DIR: dir }, encoding: 'utf8' });
  const dry = script('--dry-run');
  assert.match(dry, /2 saves to archive: analysed, nothing adapted \(no plan, no chat\), saved on or before 2026-10-01\./);
  assert.match(dry, new RegExp(`#${old1} +2026-09-28 +old one`));
  assert.doesNotMatch(dry, /with a chat|fresh/);
  assert.match(dry, /Dry run: nothing changed\./);
  assert.equal(shelf.archivedCount(), 0);
  assert.match(script('--until', '2026-09-30'), /1 save to archive/);

  const out = script('--apply');
  assert.match(out, /Backup: .*engine-before-archive-.*\.db/);
  assert.match(out, /Archived: 2\./);
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter(f => f.startsWith('engine-before-archive-')).length, 1);
  assert.deepEqual(shelf.archived().map(i => i.id).sort(), [old1, old2].sort());
  assert.equal(shelf.archived()[0].archived_by, null, 'archived by the script, not by a person');

  assert.match(script('--restore-all'), /2 archived saves to bring back:[\s\S]*Dry run: nothing changed\./);
  assert.equal(shelf.archivedCount(), 2);
  assert.match(script('--restore-all', '--apply'), /Restored: 2\./);
  assert.equal(shelf.archivedCount(), 0);
  assert.throws(() => script('--dry-run', '--apply'), /Pick one/);
});
