// The pictures the person keeps (lib/brand-pictures.js): the "yes" picks of a piece and the inspiration pictures are stored
// with the brand and linked on the piece (its files) or as a reference pick; a file that is not a picture is refused by its
// bytes (not its name or its type), a big one too, and a name with a path in it never reaches the disk.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-pictures-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');

let server, base, key, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('pretend pixels')]);
const api = async (p, { method = 'GET', body, form } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: form || (body ? JSON.stringify(body) : undefined) });
  return { status: r.status, ...(await r.json()) };
};
const formOf = (buf, name, type, fields = {}) => {
  const f = new FormData();
  f.append('file', new Blob([buf], { type }), name);
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};

test('a kept picture is stored with the brand, linked on the piece, and the board serves it to the signed-in brand', async () => {
  const made = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'claude', subject: 'Pictures batch', script: 'a flat white' } });
  const id = made.piece.id;
  const up = await api(`/pieces/${id}/pictures`, { method: 'POST', form: formOf(PNG, '../../etc/pass wd.png', 'image/png') });
  assert.equal(up.ok, true, up.error);
  const f = up.piece.files.at(-1);
  assert.match(f.url, /^\/brand\/pictures\/pc-[0-9a-f]{12}\.png$/, 'the file is linked by an address the board can show, never the name the sender gave');
  assert.equal(f.role, 'final');
  const stored = path.join(dir, 'brands', '1', 'uploads', path.basename(f.url));
  assert.ok(fs.readFileSync(stored).equals(PNG), 'the bytes are in the brand\'s files');
  assert.ok((await api(`/pieces/${id}`)).piece.files.some(x => x.url === f.url), 'the piece keeps the link');
  const shown = await fetch(`${base}${f.url}`, { headers: { cookie } });
  assert.equal(shown.status, 200);
  assert.equal((await fetch(`${base}${f.url}`, { redirect: 'manual' })).status === 200, false, 'not served without a session');
  assert.equal((await fetch(`${base}/brand/pictures/..%2Fbrand.db`, { headers: { cookie } })).status, 404, 'a name this module did not make is not served');
  assert.equal((await fetch(`${base}/brand/pictures/pc-000000000000.png`, { headers: { cookie } })).status, 404, 'a picture that is not there is a 404');
});

test('a file that is not a picture, an empty file, or one over 8 MB is refused, and nothing is stored or linked', async () => {
  const mk = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'claude', subject: 'Pictures refused', script: 'x' } });
  assert.equal(mk.ok, true, mk.error);
  const id = mk.piece.id;
  const before = fs.readdirSync(path.join(dir, 'brands', '1', 'uploads')).length;
  const html = await api(`/pieces/${id}/pictures`, { method: 'POST', form: formOf('<html><script>alert(1)</script>', 'cat.png', 'image/png') });
  assert.equal(html.status, 415, 'a name and a type that say picture do not make a picture');
  assert.match(html.error, /only pictures/);
  assert.equal((await api(`/pieces/${id}/pictures`, { method: 'POST', form: formOf('<svg xmlns="http://www.w3.org/2000/svg"/>', 'a.svg', 'image/svg+xml') })).status, 415);
  assert.equal((await api(`/pieces/${id}/pictures`, { method: 'POST', form: formOf(Buffer.alloc(0), 'e.png', 'image/png') })).status, 400);
  const big = await api(`/pieces/${id}/pictures`, { method: 'POST', form: formOf(Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)]), 'big.png', 'image/png') });
  assert.equal(big.status, 413);
  // one bad file among good ones: none is kept
  const mixed = new FormData();
  mixed.append('file', new Blob([PNG], { type: 'image/png' }), 'ok.png');
  mixed.append('file', new Blob(['nope'], { type: 'image/png' }), 'bad.png');
  assert.equal((await api(`/pieces/${id}/pictures`, { method: 'POST', form: mixed })).status, 415);
  assert.equal(fs.readdirSync(path.join(dir, 'brands', '1', 'uploads')).length, before, 'no file left on disk');
  assert.equal((await api(`/pieces/${id}`)).piece.files.length, 0, 'nothing linked on the piece');
  assert.equal((await api('/pieces/pc_nope/pictures', { method: 'POST', form: formOf(PNG, 'a.png', 'image/png') })).status, 404);
});

test('a reference picture is kept as the person\'s yes, with a thumbnail, and only on their word', async () => {
  const refused = await api('/references/upload', { method: 'POST', form: formOf(PNG, 'mood.png', 'image/png', { said_by: 'agent' }) });
  assert.equal(refused.status, 403);
  assert.equal((await api('/references/upload', { method: 'POST', form: formOf('MZ not a picture', 'mood.png', 'image/png', { said_by: 'person' }) })).status, 415);
  assert.equal(one("SELECT COUNT(*) n FROM reference_picks WHERE brand_id = 1 AND source = 'upload'").n, 0, 'nothing kept for a refusal');
  const up = await api('/references/upload', { method: 'POST', form: formOf(PNG, 'mood.png', 'image/png', { said_by: 'person', purpose: 'taste', reason: 'warm light' }) });
  assert.equal(up.ok, true, up.error);
  assert.match(up.pick.url, /^\/brand\/pictures\/rf-[0-9a-f]{12}\.png$/);
  const row = one("SELECT * FROM reference_picks WHERE brand_id = 1 AND source = 'upload'");
  assert.equal(row.verdict, 'yes');
  assert.equal(row.thumb, up.pick.url);
  const picked = (await api('/references?purpose=taste&sources=picked')).cards;
  assert.ok(picked.some(c => c.thumb === up.pick.url), 'it comes back as a card with a thumbnail');
  assert.equal((await fetch(`${base}${up.pick.url}`, { headers: { cookie } })).status, 200);
});

test('an upload that would pass the piece\'s 30 files is refused before anything is stored: no orphan picture', async () => {
  const mk = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'claude', subject: 'Pictures cap', script: 'x' } });
  assert.equal(mk.ok, true, mk.error);
  const id = mk.piece.id;
  const many = n => { const f = new FormData(); for (let i = 0; i < n; i++) f.append('file', new Blob([PNG], { type: 'image/png' }), `p${i}.png`); return f; };
  for (const n of [6, 6, 6, 6, 4]) assert.equal((await api(`/pieces/${id}/pictures`, { method: 'POST', form: many(n) })).ok, true);   // 28 files
  const folder = path.join(dir, 'brands', '1', 'uploads');
  const before = fs.readdirSync(folder).length;
  const over = await api(`/pieces/${id}/pictures`, { method: 'POST', form: many(3) });
  assert.equal(over.status, 409);
  assert.match(over.error, /at most 30 files/);
  assert.equal(fs.readdirSync(folder).length, before, 'nothing stored for the refused upload');
  assert.equal((await api(`/pieces/${id}`)).piece.files.length, 28);
  assert.equal((await api(`/pieces/${id}/pictures`, { method: 'POST', form: many(2) })).piece.files.length, 30, 'exactly up to the cap is fine');
});
