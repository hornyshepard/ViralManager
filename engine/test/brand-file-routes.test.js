// Brand files live in their brand's folder (lib/brand-files.js, PR3 "files in R2"): what a brand's work writes lands in
// brands/<id>/uploads, and every route that serves a file gives 404 for another brand's file or a name with a path in it.
// Each task of the PR3 brand files plan appends its own tests here. Hypit is a fake runner; nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-file-routes-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data'), ENGINE_HYPIT_DIR: hypitDir });

const clip = path.join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '3', '-pix_fmt', 'yuv420p', '-shortest', clip]);

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { BRANDS_DIR, uploadDir } = await import('../lib/brand-files.js');
const production = await import('../lib/production.js');

production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_files'); return 'bld_files'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

let server, base, T;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
// The status of a GET as a member of `brand` ('feedme' or 'testbrand'), through its /b/<slug> prefix.
async function getAs(brand, url) { return (await fetch(`${base}/b/${brand}${url}`, { redirect: 'manual', headers: { cookie: cookies[brand] } })).status; }
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 25)); } };
const ids = {};

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const tess = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'admin', 'tok-files-tess', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', tess, T, 'owner', 'm-files-tess');
  cookies.testbrand = await login(tess);
  cookies.feedme = await login(1);
  // A finished brand 1 production with a final, a song, a source and a picture, all in brand 1's folder.
  for (const f of ['b1-final.mp4', 'b1-song.mp3', 'b1-src.mp4', 'b1-pic.jpg']) fs.writeFileSync(path.join(uploadDir(1), f), 'feedme');
  ids.b1 = Number(run(`INSERT INTO productions (brand_id, kind, title, status, upload, song_kind, song_file, outputs, pictures) VALUES (1, 'upload', 'B1 piece', 'done', 'b1-src.mp4', 'file', 'b1-song.mp3', ?, ?)`,
    JSON.stringify([{ kind: 'video', file: 'b1-final.mp4', label: 'Video 9:16', mime: 'video/mp4' }]), JSON.stringify({ frames: [{ n: 1, file: 'b1-pic.jpg' }] })).lastInsertRowid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// ---------------------------------------------------------------- Task 2: the production pipeline
test('a production final is written under its brand', async () => {
  await withTestBrand(async () => {
    const p = { id: 1, brand_id: T };
    assert.ok(production.writePath(p, 'final.mp4').startsWith(path.join(BRANDS_DIR, String(T), 'uploads') + path.sep));
    assert.throws(() => production.writePath(p, '../1/uploads/final.mp4'), /file name/i);
  });
});

test('a production render started after the response lands under its brand', async () => {
  const fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(clip)], { type: 'video/mp4' }), 'clip.mp4');
  const r = await fetch(`${base}/b/testbrand/productions/upload`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.testbrand }, body: fd });
  assert.equal(r.status, 302);
  const id = Number(r.headers.get('location').split('/').pop());
  const get = () => withBrand(T, () => production.get(id));
  await until(() => ['done', 'error'].includes(get().status));
  const p = get();
  assert.equal(p.status, 'done', p.error || '');
  assert.equal(p.brand_id, T);
  const files = [p.upload, ...JSON.parse(p.outputs).map(o => o.file)];
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(uploadDir(T), f)), `${f} is in Test Brand's folder`);
    assert.ok(!fs.existsSync(path.join(uploadDir(1), f)), `${f} is not in brand 1's folder`);
  }
});

test("productions file routes: Test Brand gets 404 for a FeedMe production's file", async () => {
  for (const u of [`/productions/${ids.b1}/file/0`, `/productions/${ids.b1}/song`, `/productions/${ids.b1}/source`, `/productions/${ids.b1}/pictures/1`]) {
    assert.equal(await getAs('feedme', u), 200, `brand 1 reaches ${u}`);
    assert.equal(await getAs('testbrand', u), 404, u);
  }
});

test('productions file routes refuse a traversal name', async () => {
  fs.writeFileSync(path.join(uploadDir(T), 'x.mp4'), 'testbrand');
  assert.equal(await getAs('feedme', `/productions/${ids.b1}/file/..%2F..%2F${T}%2Fuploads%2Fx.mp4`), 404);
  assert.equal(await getAs('feedme', `/productions/${ids.b1}/pictures/..%2F..%2F${T}%2Fuploads%2Fx.mp4`), 404);
});
