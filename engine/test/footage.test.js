// Footage from the phone (lib/footage.js, routes/footage.js): Alina films, Dumitru edits the clips
// (PLAN-CONTURI, 8 Oct 2026). Sending is free and needs no save: no Claude call, no production, the shared password is
// enough. The clips wait on /footage and on Home until a piece is made from one or it is set aside; nothing is cut or
// deleted. The Shortcut sends one clip per request with the person's token; clips sent close together are one send.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-footage-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const ff = args => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const take1 = path.join(dir, 'take1.mov');
ff(['-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=500', '-t', '4', '-pix_fmt', 'yuv420p', '-shortest', take1]);
const take2 = path.join(dir, 'take2.mp4');
ff(['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30', '-t', '20', '-pix_fmt', 'yuv420p', take2]);
const photo = path.join(dir, 'plate.jpg');
ff(['-f', 'lavfi', '-i', 'testsrc=size=600x800', '-frames:v', '1', photo]);
const note = path.join(dir, 'note.txt');
fs.writeFileSync(note, 'not a clip');

// Every call to Claude is counted: sending footage must make none.
const claudeCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (String(url).startsWith('https://api.anthropic.com/')) claudeCalls.push(url);
  return realFetch(url, opts);
};

const { one, all, run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const footage = await import('../lib/footage.js');
const next = await import('../lib/next.js');
const production = await import('../lib/production.js');
const { createApp } = await import('../server.js');

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    cookies[uid] = (await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const ALINA = 2, DUMITRU = 1;
const get = async (url, uid = DUMITRU, headers = {}) => realFetch(base + url, { headers: { cookie: cookies[uid], ...headers } });
const post = async (url, form = {}, uid = DUMITRU) => (await realFetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form),
  headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' } })).headers.get('location');
const blob = (file, type) => new Blob([fs.readFileSync(file)], { type });
async function send(files, { uid = ALINA, note: text = '' } = {}) {
  const form = new FormData();
  for (const [file, type] of files) form.append('files', blob(file, type), path.basename(file));
  if (text) form.append('note', text);
  const r = await realFetch(`${base}/footage`, { method: 'POST', redirect: 'manual', body: form, headers: { cookie: cookies[uid] } });
  return decodeURIComponent(r.headers.get('location') || '');
}
const uploads = () => fs.readdirSync(UPLOADS);

let first;
test('Alina sends two clips and a photo with the shared password: kept whole, with posters, no Claude, no piece', async () => {
  const before = uploads().length;
  const to = await send([[take1, 'video/quicktime'], [take2, 'video/mp4'], [photo, 'image/jpeg']], { note: 'dorm lunch, 3 takes' });
  assert.match(to, /^\/footage\?ok=Sent 3 clips\. The owner sees them on Home\.#waiting$/);
  const rows = all('SELECT * FROM footage ORDER BY id');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(r => [r.kind, r.name, r.sent_by, r.status, r.via]),
    [['video', 'take1.mov', ALINA, 'new', 'web'], ['video', 'take2.mp4', ALINA, 'new', 'web'], ['photo', 'plate.jpg', ALINA, 'new', 'web']]);
  assert.equal(new Set(rows.map(r => r.batch)).size, 1, 'one send');
  assert.equal(JSON.parse(rows[1].meta).duration, 20, 'not cut: the 20 s take keeps its 20 s');
  assert.equal(JSON.parse(rows[0].meta).audio, true);
  for (const r of rows) {
    assert.ok(fs.existsSync(path.join(UPLOADS, r.file)), 'the clip is kept');
    assert.ok(r.poster && fs.existsSync(path.join(UPLOADS, r.poster)), 'with a poster');
  }
  assert.equal(uploads().length, before + 6);
  assert.equal(claudeCalls.length, 0, 'sending calls no Claude');
  assert.equal(one('SELECT COUNT(*) n FROM productions').n, 0, 'and makes no piece');
  first = rows[0];
});

test('a file that is not a clip refuses the whole send and leaves nothing behind', async () => {
  const before = uploads().length;
  const rows = one('SELECT COUNT(*) n FROM footage').n;
  const to = await send([[take1, 'video/quicktime'], [note, 'text/plain']]);
  assert.match(to, /err=note\.txt: send a video/);
  const disguised = path.join(dir, 'fake.mov');
  fs.copyFileSync(note, disguised);
  assert.match(await send([[take1, 'video/quicktime'], [disguised, 'video/quicktime']]), /err=fake\.mov: no picture found in it\./);
  assert.equal(uploads().length, before, 'no file is left');
  assert.equal(one('SELECT COUNT(*) n FROM footage').n, rows);
});

test('Home: Dumitru\'s next step is to edit them, for no account named in advance; for Alina it is not a thing to fix', async () => {
  const f = await next.contentFlow();
  assert.equal(f.footage.clips, 3);
  const line = f.attention.find(x => x.kind === 'footage');
  assert.equal(line.label, 'Edit the footage: 3 clips from Alina');
  assert.equal(line.why, '“dorm lunch, 3 takes”');
  assert.match(line.href, /^\/footage#send-[0-9a-f]+$/);
  assert.equal(next.attentionKind('footage'), 'Footage');
  assert.deepEqual(next.pieceStep(f), { label: 'Edit the footage · 3 clips', why: 'From Alina. Make a piece from each, or download them.', href: '/footage#waiting', button: 'Edit', tool: null });
  // Now shows the brand's one next step: with the test file's stages done, it is this piece to make.
  const stages = await import('../lib/stages.js');
  for (const k of stages.ORDER) stages.decide(k, { verdict: 'skipped', reason: 'test: the content flow only', role: 'owner' }, 1);
  const home = await (await get('/now')).text();
  assert.match(home, /Edit the footage · 3 clips/);
  assert.match(home, /<b class="fb-clip" title="Edit the footage">Edit the footage<\/b>[\s\S]*?3 clips from Alina\.[\s\S]*?<a class="button" href="\/footage#send-[0-9a-f]+">Edit<\/a>/, 'a row on Now, with its one action');
});

test('the page: each clip plays, downloads under its own name and offers a piece; the long one says what a piece keeps', async () => {
  const page = await (await get('/footage')).text();
  assert.match(page, /To edit <span class="count">3<\/span>/);
  assert.doesNotMatch(page, /Dublura/, 'no account is the one for footage');
  assert.match(page, /3 clips from Alina/);
  assert.match(page, /dorm lunch, 3 takes/);
  assert.equal((page.match(/action="\/footage\/\d+\/make"/g) || []).length, 3);
  assert.match(page, /0:20 · 360×640 · silent · \d+ MB/);
  assert.match(page, new RegExp(`The piece keeps the first ${production.UPLOAD_MAX_SECONDS} s\\.`));
  assert.equal((page.match(/The piece keeps the first/g) || []).length, 1, 'only on the clip longer than that');
  assert.match(page, /<option value="human"[^>]*selected/);
  assert.match(page, /Bearer [\w-]+/, 'the Shortcut help carries the person\'s token');
  const part = await get(`/footage/${first.id}/file`, ALINA, { range: 'bytes=0-99' });
  assert.equal(part.status, 206);
  const dl = await get(`/footage/${first.id}/file?download=1`);
  assert.match(dl.headers.get('content-disposition'), /take1\.mov/);
  assert.equal((await get(`/footage/${first.id}/poster`)).headers.get('content-type'), 'image/jpeg');
  assert.equal((await get('/footage/999999/file')).status, 404);
  assert.match(await (await get('/radar')).text(), /href="\/footage">Send footage<\/a>/);
  // Alina sends: the form first, then what waits for Dumitru, in short; "all" shows her the clips too.
  const hers = await (await get('/footage', ALINA)).text();
  assert.ok(hers.indexOf('id="send"') < hers.indexOf('id="waiting"'));
  assert.match(hers, /Waiting for the editor <span class="count">3<\/span>/);
  assert.match(hers, /3 clips from Alina<\/a>\s*<span class="meta">[^<]*dorm lunch, 3 takes · 0:04, 0:20, photo<\/span>/);
  assert.doesNotMatch(hers, /\/make"/);
  assert.equal(((await (await get('/footage?all=1', ALINA)).text()).match(/\/make"/g) || []).length, 3);
  assert.ok(page.indexOf('id="waiting"') < page.indexOf('id="send"'), 'Dumitru sees the clips first');
});

test('the Shortcut sends one clip at a time with the token; clips close together are one send', async () => {
  const token = one('SELECT api_token FROM users WHERE id = ?', ALINA).api_token;
  const shortcut = async (file, type, auth = `Bearer ${token}`) => {
    const form = new FormData();
    form.append('file', blob(file, type), path.basename(file));
    return realFetch(`${base}/api/footage`, { method: 'POST', body: form, headers: { authorization: auth } });
  };
  assert.equal((await shortcut(take1, 'video/quicktime', 'Bearer nope')).status, 401);
  const a = await (await shortcut(take1, 'application/octet-stream')).json();
  const b = await (await shortcut(take2, 'video/mp4')).json();
  assert.deepEqual([a.ok, b.ok, a.message], [true, true, 'Sent 1 clip to Vetto.']);
  const [ra, rb] = [footage.get(a.ids[0]), footage.get(b.ids[0])];
  assert.equal(ra.kind, 'video', 'a generic type is read from the name');
  assert.equal(ra.batch, rb.batch, 'one send');
  assert.notEqual(ra.batch, first.batch);
  // An hour later, a new send.
  run(`UPDATE footage SET created_at = datetime('now', '-1 hour') WHERE id IN (?, ?)`, ra.id, rb.id);
  assert.notEqual(footage.batchFor(ALINA), ra.batch);
  assert.equal(claudeCalls.length, 0);
  const f = await next.contentFlow();
  assert.equal(f.footage.clips, 5);
  assert.equal(f.footage.sends.length, 2);
  assert.deepEqual(f.attention.filter(x => x.kind === 'footage').map(x => [x.label, x.why]), [['Edit the footage: 5 clips from Alina', '“dorm lunch, 3 takes”']],
    'one line per person, with the newest note');
});

test('set aside leaves the list, is kept, and comes back with one click', async () => {
  const id = all(`SELECT id FROM footage WHERE status = 'new' ORDER BY id DESC`)[0].id;
  assert.match(decodeURIComponent(await post(`/footage/${id}/aside`)), /Set aside/);
  assert.equal(footage.get(id).status, 'aside');
  assert.ok(fs.existsSync(path.join(UPLOADS, footage.get(id).file)), 'kept');
  assert.equal((await next.contentFlow()).footage.clips, 4);
  const page = await (await get('/footage')).text();
  assert.match(page, /Done in the last 14 days/);
  assert.match(page, new RegExp(`action="/footage/${id}/back"`));
  await post(`/footage/${id}/back`);
  assert.equal(footage.get(id).status, 'new');
});

test('Make a piece: the upload path from a copy of the clip, branding as picked; the clip stays and is marked used', async () => {
  const to = await post(`/footage/${first.id}/make`, { branding: 'human' });
  const pid = Number(/^\/productions\/(\d+)\?ok=/.exec(to)?.[1]);
  assert.ok(pid, to);
  const p = production.get(pid);
  assert.deepEqual([p.kind, p.upload_kind, p.branding, p.created_by], ['upload', 'video', 'human', DUMITRU]);
  assert.notEqual(p.upload, first.file, 'the piece has a file of its own');
  const f = footage.get(first.id);
  assert.deepEqual([f.status, f.production_id, f.done_by], ['used', pid, DUMITRU]);
  // Removing the piece's file leaves the clip.
  fs.rmSync(path.join(UPLOADS, p.upload), { force: true });
  assert.ok(fs.existsSync(path.join(UPLOADS, f.file)));
  assert.match(decodeURIComponent(await post(`/footage/${first.id}/make`)), new RegExp(`A piece was made from it already: #${pid}\\.`));
  const page = await (await get('/footage')).text();
  assert.match(page, new RegExp(`<a href="/productions/${pid}">Piece #${pid}</a>`));
  // The piece runs in the background (demo Claude, no Hypit): wait for it to stop before the folder goes.
  for (let i = 0; i < 100 && ['writing', 'running'].includes(production.get(pid).status); i++) await new Promise(r => setTimeout(r, 50));
});
