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

// ---------------------------------------------------------------- Task 3: statics, carousels, pictures and character thumbs
// A fake Chrome (ENGINE_CHROME) that "draws" by copying one big PNG to its --screenshot path, so no browser runs.
const png = path.join(dir, 'shot.png');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=1080x2200', '-frames:v', '1', png]);
const fakeChrome = path.join(dir, 'fake-chrome.sh');
fs.writeFileSync(fakeChrome, `#!/bin/sh\nfor a in "$@"; do case "$a" in --screenshot=*) cp '${png}' "\${a#--screenshot=}";; esac; done\n`, { mode: 0o755 });
const statics = await import('../lib/statics.js');
const carousel = await import('../lib/carousel.js');
const view = await import('../routes/characters-view.js');
const { brandDir } = await import('../lib/brand-files.js');

test('a static and a carousel slide are written under the brand', async () => {
  process.env.ENGINE_CHROME = fakeChrome;
  try {
    await withTestBrand(async () => {
      const s = await statics.create({ title: 'TB static', headline: 'hello there' });
      await statics.startDraw(s, { anyway: true });
      fs.copyFileSync(png, path.join(uploadDir(T), 'tb-slide.png'));
      const c = carousel.create({ count: 1, title: 'TB carousel' });
      run('UPDATE productions SET slides = ? WHERE id = ?', JSON.stringify([{ ...carousel.slidesOf(production.get(c))[0], file: 'tb-slide.png', w: 1080, h: 2200 }]), c);
      await carousel.startRender(c);
      for (const id of [s, c]) {
        const p = production.get(id);
        assert.equal(p.status, 'done', p.error || '');
        const outs = JSON.parse(p.outputs);
        assert.ok(outs.length > 0);
        for (const o of outs) {
          assert.ok(fs.existsSync(path.join(uploadDir(T), o.file)), `${o.file} is in Test Brand's folder`);
          assert.ok(!fs.existsSync(path.join(uploadDir(1), o.file)), `${o.file} is not in brand 1's folder`);
        }
      }
    });
  } finally { delete process.env.ENGINE_CHROME; }
});

test('statics, carousels and characters file routes give 404 across brands', async () => {
  for (const f of ['b1-static.jpg', 'b1-slide.jpg', 'b1-swap.mp4']) fs.writeFileSync(path.join(uploadDir(1), f), 'feedme');
  const st = Number(run(`INSERT INTO productions (brand_id, kind, title, status, design) VALUES (1, 'static', 'B1 static', 'draft', ?)`,
    JSON.stringify({ pictures: { main: { file: 'b1-static.jpg', w: 10, h: 10 } } })).lastInsertRowid);
  const car = Number(run(`INSERT INTO productions (brand_id, kind, title, status, slides) VALUES (1, 'carousel', 'B1 carousel', 'draft', ?)`,
    JSON.stringify([{ file: 'b1-slide.jpg', w: 10, h: 10 }])).lastInsertRowid);
  const sw = Number(run(`INSERT INTO character_swaps (brand_id, character_id, source_kind, status, result) VALUES (1, 'frank-mey', 'upload', 'done', 'b1-swap.mp4')`).lastInsertRowid);
  for (const u of [`/productions/${st}/static/picture/main`, `/productions/${car}/carousel/picture/0`, `/characters/swaps/${sw}/file/result`]) {
    assert.equal(await getAs('feedme', u), 200, `brand 1 reaches ${u}`);
    assert.equal(await getAs('testbrand', u), 404, u);
  }
  // A Test Brand swap whose stored name points at brand 1's file finds nothing: the name is read in Test Brand's folder.
  const tsw = Number(run(`INSERT INTO character_swaps (brand_id, character_id, source_kind, status, result) VALUES (?, 'x', 'upload', 'done', ?)`, T, `../../1/uploads/b1-swap.mp4`).lastInsertRowid);
  assert.equal(await getAs('testbrand', `/characters/swaps/${tsw}/file/result`), 404);
});

test('a character thumb is per brand', async () => {
  const src = path.join(dir, 'face.png');
  fs.copyFileSync(png, src);
  let sent = null;
  const res = { set() { return this; }, sendFile(f) { sent = f; } };
  await withTestBrand(() => view.sendPicture({ query: { w: '96' } }, res, src));
  assert.ok(sent && sent.startsWith(brandDir('thumbs', T) + path.sep), sent);
});

// ---------------------------------------------------------------- Task 4: radar, footage, board, sprints, characters and look
const { db } = await import('../lib/db.js');
const jobs = await import('../lib/jobs.js');
const { packDir } = await import('../lib/videopack.js');
const characters = await import('../lib/characters.js');
const radarRow = (brand, extra = {}) => Number(run(`INSERT INTO radar_items (brand_id, url, title, analysis_status${Object.keys(extra).map(k => `, ${k}`).join('')}) VALUES (?, ?, 'a save', 'done'${Object.keys(extra).map(() => ', ?').join('')})`,
  brand, `https://www.tiktok.com/@x/video/${Date.now()}${Math.floor(Math.random() * 1e6)}`, ...Object.values(extra)).lastInsertRowid);
const waitAnalysed = id => until(() => db.prepare('SELECT analysis_status FROM radar_items WHERE id = ?').get(id).analysis_status !== 'pending', 60000);

test('a radar recording upload stores a basename under the brand', async t => {
  process.env.ENGINE_VIDEO_PACK = 'on';   // setup.js turns it off; ffmpeg alone measures a recording
  t.after(() => { process.env.ENGINE_VIDEO_PACK = 'off'; });
  const id = radarRow(T);
  // A temp trigger sees the value the route stores before the job deletes the recording.
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS rec_seen (v TEXT); DELETE FROM rec_seen;
    CREATE TEMP TRIGGER IF NOT EXISTS rec_seen_t AFTER UPDATE OF recording ON radar_items WHEN NEW.recording IS NOT NULL
    BEGIN INSERT INTO rec_seen VALUES (NEW.recording); END;`);
  const fd = new FormData();
  fd.append('video', new Blob([fs.readFileSync(clip)], { type: 'video/mp4' }), 'rec.mp4');
  const r = await fetch(`${base}/b/testbrand/radar/${id}/upload`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.testbrand }, body: fd });
  assert.equal(r.status, 302);
  const [seen] = db.prepare('SELECT v FROM rec_seen').all();
  assert.ok(seen && !seen.v.includes('/'), `stored: ${seen?.v}`);
  await waitAnalysed(id);
  const row = db.prepare('SELECT recording, pack FROM radar_items WHERE id = ?').get(id);
  assert.equal(JSON.parse(row.pack)?.source, 'screen recording', 'the job found the recording in the brand folder');
  assert.equal(row.recording, null);
  assert.ok(fs.existsSync(path.join(packDir(id, T), 'pack.json')), "the pack is in Test Brand's radar folder");
  db.exec('DROP TRIGGER IF EXISTS temp.rec_seen_t');
});

test('a radar row with an old absolute recording path still analyses', async t => {
  process.env.ENGINE_VIDEO_PACK = 'on';   // setup.js turns it off; ffmpeg alone measures a recording
  t.after(() => { process.env.ENGINE_VIDEO_PACK = 'off'; });
  const old = path.join(dir, 'old-recording.mp4');
  fs.copyFileSync(clip, old);
  const id = radarRow(T, { recording: old, analysis_status: 'pending' });
  await withBrand(T, () => jobs.analyzeRadar(id));
  const row = db.prepare('SELECT recording, pack FROM radar_items WHERE id = ?').get(id);
  assert.equal(JSON.parse(row.pack)?.source, 'screen recording');
  assert.equal(row.recording, null);
  assert.ok(!fs.existsSync(old), 'the recording is deleted after measuring');
});

test('a radar pack is per brand', async () => {
  assert.ok(packDir(5, T).startsWith(path.join(BRANDS_DIR, String(T), 'radar') + path.sep));
  assert.notEqual(packDir(5, T), packDir(5, 1));
  // Deleting a save hands its frames to its duplicate, inside the same brand's radar folder.
  const a = radarRow(T);
  const b = radarRow(T, { duplicate_of: a });
  fs.mkdirSync(packDir(a, T), { recursive: true });
  fs.writeFileSync(path.join(packDir(a, T), 'sheet.jpg'), 'x');
  const r = await fetch(`${base}/b/testbrand/radar/${a}/delete`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.testbrand } });
  assert.equal(r.status, 302);
  assert.ok(fs.existsSync(path.join(packDir(b, T), 'sheet.jpg')));
  assert.ok(!fs.existsSync(packDir(a, T)));
});

test('footage, radar, board and sprints file routes give 404 across brands', async () => {
  for (const f of ['b1-foot.mp4', 'b1-foot-poster.jpg', 'b1-chat.jpg', 'board-b1ref.jpg', 'b1-drop.jpg']) fs.writeFileSync(path.join(uploadDir(1), f), 'feedme');
  const foot = Number(run(`INSERT INTO footage (brand_id, batch, file, poster, name, mime, kind) VALUES (1, 'b1', 'b1-foot.mp4', 'b1-foot-poster.jpg', 'clip', 'video/mp4', 'video')`).lastInsertRowid);
  const item = radarRow(1);
  fs.mkdirSync(packDir(item, 1), { recursive: true });
  fs.writeFileSync(path.join(packDir(item, 1), 'sheet.jpg'), 'feedme');
  run(`INSERT INTO adapt_files (brand_id, radar_item_id, n, kind, file, mime) VALUES (1, ?, 1, 'photo', 'b1-chat.jpg', 'image/jpeg')`, item);
  const batch = Number(run(`INSERT INTO board_batches (brand_id, account_id) VALUES (1, 1)`).lastInsertRowid);
  run(`INSERT INTO board_units (brand_id, batch_id, n, ref_file) VALUES (1, ?, 1, ?)`, batch, JSON.stringify({ file: 'board-b1ref.jpg', name: 'ref.jpg' }));
  // A drop's picture is served by /files/:name; its concept does not matter here.
  db.exec('PRAGMA foreign_keys = OFF');
  try { run(`INSERT INTO drops (brand_id, concept_id, slug, product, headline, image) VALUES (1, 999999, ?, 'tee', 'h', 'b1-drop.jpg')`, `b1-files-${Date.now()}`); } finally { db.exec('PRAGMA foreign_keys = ON'); }
  for (const u of [`/footage/${foot}/file`, `/footage/${foot}/poster`, `/radar/${item}/media/sheet.jpg`, `/radar/${item}/material/b1-chat.jpg`,
    '/batches/files/board-b1ref.jpg', '/files/b1-drop.jpg']) {
    assert.equal(await getAs('feedme', u), 200, `brand 1 reaches ${u}`);
    assert.equal(await getAs('testbrand', u), 404, u);
  }
});

test('characters dir and look uploads use the brand folder', async () => {
  const keep = process.env.ENGINE_CHARACTERS_DIR;
  delete process.env.ENGINE_CHARACTERS_DIR;
  try { await withTestBrand(() => assert.equal(characters.dir(), brandDir('characters', T))); } finally { process.env.ENGINE_CHARACTERS_DIR = keep; }
  const fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(png)], { type: 'image/png' }), 'logo.png');
  const r = await fetch(`${base}/b/testbrand/brand/files/logo-face`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.testbrand }, body: fd });
  assert.equal(r.status, 303);
  assert.ok(fs.existsSync(path.join(brandDir('look', T), 'face.png')));
  assert.equal(await getAs('testbrand', '/brand/files/face.png'), 200);
  assert.equal(await getAs('feedme', '/brand/files/face.png'), 404, "brand 1 does not see Test Brand's logo");
});

// ---------------------------------------------------------------- Task 5: public pages read from the row's brand
// A public page has no signed-in brand: the brand comes from its row (lib/brand-request.js PUBLIC_ROUTES).
const pubGet = async url => (await fetch(`${base}${url}`, { redirect: 'manual' })).status;
const noFk = fn => { db.exec('PRAGMA foreign_keys = OFF'); try { return fn(); } finally { db.exec('PRAGMA foreign_keys = ON'); } };

test("a drop page serves its picture from the drop's brand", async () => {
  fs.writeFileSync(path.join(uploadDir(T), 'tb-drop-pic.jpg'), 'testbrand');
  fs.writeFileSync(path.join(uploadDir(1), 'b1-only-drop-pic.jpg'), 'feedme');
  const slug = `tb-pic-${Date.now()}`;
  noFk(() => {
    run(`INSERT INTO drops (brand_id, concept_id, slug, product, headline, image) VALUES (?, 999999, ?, 'tee', 'h', 'tb-drop-pic.jpg')`, T, slug);
    run(`INSERT INTO drops (brand_id, concept_id, slug, product, headline, image) VALUES (?, 999999, ?, 'tee', 'h', 'b1-only-drop-pic.jpg')`, T, `${slug}-b1`);
  });
  const r = await fetch(`${base}/d/${slug}/image`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'testbrand');
  assert.equal(await pubGet(`/d/${slug}-b1/image`), 404, "a name that exists only under brand 1 is not served for brand 2's drop");
});

test("a panel member's media comes from the panel's brand", async () => {
  fs.writeFileSync(path.join(uploadDir(T), 'tb-panel-pic.jpg'), 'testbrand');
  fs.writeFileSync(path.join(uploadDir(1), 'b1-only-panel-pic.jpg'), 'feedme');
  const token = `tb-media-${Date.now()}`;
  const concepts = noFk(() => {
    run(`INSERT INTO panel_members (brand_id, first_name, consent_at, token) VALUES (?, 'Pat', datetime('now'), ?)`, T, token);
    const round = Number(run(`INSERT INTO panel_rounds (brand_id, sprint_id, status, closes_at, pass_share) VALUES (?, 999999, 'open', datetime('now', '+1 day'), 0.5)`, T).lastInsertRowid);
    return ['tb-panel-pic.jpg', 'b1-only-panel-pic.jpg'].map(file => {
      const c = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status, round_id) VALUES (?, 999999, 'h', 'demo', 'panel', ?)`, T, round).lastInsertRowid);
      run(`INSERT INTO productions (brand_id, concept_id, kind, title, status, outputs) VALUES (?, ?, 'generate', 'p', 'done', ?)`, T, c,
        JSON.stringify([{ kind: 'image', file, label: 'Picture', mime: 'image/jpeg' }]));
      return c;
    });
  });
  const r = await fetch(`${base}/p/${token}/concepts/${concepts[0]}/media`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'testbrand');
  assert.equal(await pubGet(`/p/${token}/concepts/${concepts[1]}/media`), 404, 'a name that exists only under brand 1 is not served');
});
