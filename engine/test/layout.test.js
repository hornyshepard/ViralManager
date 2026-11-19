// The layout pre-flight (lib/layout.js, production plan step 0.4) and the re-levelling of old exports (scripts/relevel.js,
// step 0.7). The pre-flight finds the problems of real pieces: #25 (its hook four times in a row and once more as a layer,
// GIFs over its paid shots, a layer in TikTok's header) and #22 (the hook over a face). It only gives hints with a fix:
// the generate form says "Use anyway" and nothing is blocked. Faces come from a stand-in detector here (macOS Vision on
// the laptop). Nothing is paid: Hypit is a fake runner.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-layout-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const layout = await import('../lib/layout.js');
const src = await import('../lib/hypit-source.js');
const production = await import('../lib/production.js');
const { run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { createApp } = await import('../server.js');
const { relevel } = await import('../scripts/relevel.js');
// A fake Hypit: the pages only need to know one is there. Nothing here builds, so nothing can be paid.
const noBuild = async () => { throw new Error('No Hypit build in this test.'); };
production.setRunner({ available: () => true, build: noBuild, get: noBuild, status: noBuild });

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { layout.setFaceDetector(null); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const page = async u => (await fetch(base + u, { headers: { cookie } })).text();

const HOOK = 'haters mad i decided dinner in one swipe';
const checks = found => found.map(f => f.check);

test('#25: the hook four times in a row, once more as a layer, the paid shots under GIFs, a layer in TikTok\'s header', () => {
  const beats = [[0.1, 2.2], [2.2, 4.4], [4.4, 6.6], [6.6, 7.2]].map(([start, end]) => ({ start, end, text: HOOK }));
  const shots = [[0, 2.2], [2.2, 4.4], [4.4, 7.2], [7.2, 10]].map(([start, end]) => ({ start, end, usd: 0.5 }));
  const gif = (start, end) => ({ ref: 'M1', kind: 'video', name: 'walking.mp4', width: 360, height: 480, start, end, position: 'full', style: 'plain' });
  const layers = [gif(0, 2.2), gif(2.2, 4.4), gif(4.4, 6.6), gif(6.6, 7.2), { kind: 'text', text: HOOK, start: 0, end: 7.2, box: { x: 10, y: 4, w: 80, h: 8 } }];
  const plan = layout.planOf({ beats: src.textLayers(beats, '', 10).beats, layers, shots });
  const found = layout.check(plan);
  assert.deepEqual(checks(found), ['zone', 'covered', 'covered', 'covered', 'repeat', 'twice']);
  assert.match(found[0].what, /^TikTok's header \(the top 10% of the screen\) covers the words "haters mad i decided dinner in one swipe" \(layer 5\), 0-7\.2 s\.$/);
  assert.equal(found[0].fix, 'Move it down to start below 10%.');
  assert.equal(found[1].what, 'AI shot 1 (0-2.2 s, about $0.50) is hidden under M1 (walking.mp4) for 2.2 of its 2.2 s.');
  assert.match(found[1].fix, /take shot 1 out of the shot list \(saves about \$0\.50\)/);
  assert.equal(found[4].what, 'Beats 1-4 show the same words, "haters mad i decided dinner in one swipe", one after another (0.1-7.2 s).');
  assert.equal(found[4].fix, 'Make it one beat from 0.1 to 7.2 s, or change the words of the others.');
  assert.match(found[5].what, /^The same words are on screen twice: beat 1 and the words "haters mad/);
  assert.ok(!found.some(f => /shot 4/.test(f.what)), 'shot 4 is not covered');
});

test('words over a face or over the team\'s picture; TikTok\'s buttons and bottom bar; a clean plan has no hints', () => {
  const beats = src.textLayers([{ start: 0.1, end: 3, text: 'when they ask what you want to eat' }], '', 5).beats;
  const plan = layout.planOf({ beats });
  assert.deepEqual(layout.check(plan), [], 'the beat frame is clear of TikTok\'s interface by itself');
  const box = plan.texts[0].box;
  assert.ok(box.left > 8 && box.right < 88 && box.top > 16 && box.bottom < 36, `the words sit inside the beat frame: ${JSON.stringify(box)}`);
  const face = { box: { left: 40, top: 20, right: 60, bottom: 30 }, start: 0, end: 5, where: 'the photo' };
  assert.deepEqual(layout.check(plan, { faces: [face] }).map(f => f.what), ['Beat 1 and a face in the photo overlap, 0.1-3 s.']);
  assert.deepEqual(layout.check(plan, { faces: [{ ...face, box: { left: 40, top: 60, right: 60, bottom: 70 } }] }), [], 'a face lower down is fine');
  assert.deepEqual(layout.check(plan, { faces: [{ ...face, start: 3.2 }] }), [], 'not on screen at the same time');

  const card = { ref: 'M1', kind: 'photo', name: 'reaction.jpg', width: 664, height: 720, start: 1, end: 5, position: 'top-right', size: 'medium', style: 'card' };
  const withCard = layout.check(layout.planOf({ beats, layers: [card] }));
  assert.deepEqual(withCard.map(f => f.what), ['Beat 1 and M1 (reaction.jpg) overlap, 1-3 s: the words cover part of the picture.']);
  assert.equal(withCard[0].fix, 'Move M1 lower or to the other side, or make it smaller.');
  // A face in the team's picture is said once, as a face.
  const inCard = layout.check(layout.planOf({ beats, layers: [card] }), { faces: [{ ...face, where: 'M1 (reaction.jpg)', start: 1 }] });
  assert.deepEqual(checks(inCard), ['face']);

  const low = { kind: 'text', text: 'Stop scrolling. Just eat.', start: 0, end: 5, box: { x: 10, y: 82, w: 70, h: 8 } };
  const right = { kind: 'photo', ref: 'M2', name: 'logo.png', width: 200, height: 200, start: 0, end: 5, box: { x: 80, y: 50, w: 18 }, style: 'plain' };
  assert.deepEqual(layout.check(layout.planOf({ layers: [low, right] })).map(f => f.what.split(' cover')[0]),
    ['TikTok\'s caption and bottom bar (the bottom 22% of the screen)', 'TikTok\'s buttons on the right (the right 14% of the screen)']);
  assert.deepEqual(layout.check(layout.planOf({ layers: [{ ...right, box: { x: 80, y: 12, w: 18 } }] })), [], 'top right, above the buttons, is fine');
});

test('the captions of a voice are checked against faces too (frames put faces in the lower two thirds)', () => {
  const spoken = [{ start: 0.5, end: 3, text: 'Forty minutes in the group chat.' }];
  const plan = layout.planOf({ spoken });
  const cap = plan.texts.find(t => t.kind === 'spoken');
  assert.ok(cap && cap.box.top >= 62 && cap.box.bottom <= 74, `inside the spoken frame: ${JSON.stringify(cap?.box)}`);
  assert.deepEqual(layout.check(plan), [], 'clear of TikTok\'s interface by itself');
  const face = { box: { left: 35, top: 60, right: 65, bottom: 75 }, start: 0, end: 5, where: 'picture 1' };
  const hit = layout.check(plan, { faces: [face] });
  assert.deepEqual(hit.map(f => f.what), ['The captions of voice line 1 and a face in picture 1 overlap, 0.5-3 s.']);
  assert.match(hit[0].fix, /^The spoken captions stay at 62-74% of the height/);
  assert.deepEqual(layout.check(plan, { faces: [{ ...face, box: { left: 35, top: 25, right: 65, bottom: 45 } }] }), [], 'a face higher up is fine');
  assert.deepEqual(layout.planOf({ spoken: [{ start: 1, end: 1, text: 'x' }] }).texts, [], 'a line with no time is left out');
});

test('a face found in a picture lands where the picture is drawn', () => {
  const full = { left: 0, top: 0, right: 100, bottom: 100 };
  assert.deepEqual(layout.placeFace({ x: 0.25, y: 0.25, w: 0.5, h: 0.25 }, { w: 1080, h: 1920 }, full), { left: 25, top: 25, right: 75, bottom: 50 });
  // A square photo covering the 9:16 canvas is cut at the sides: its middle half fills the width.
  const sq = layout.placeFace({ x: 0.4, y: 0.1, w: 0.2, h: 0.2 }, { w: 1000, h: 1000 }, full);
  assert.deepEqual([sq.top, sq.bottom], [10, 30]);
  assert.ok(sq.left < 40 && sq.right > 60, 'wider than on the photo, since the photo is scaled up');
});

test('on the page: the hints with their fix, "Use anyway" on the spend tick, and faces found in the upload', async () => {
  // An upload of a photo, with a face at its top, and a hook over it.
  const photo = path.join(UPLOADS, 'face-photo.jpg');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=1080x1920', '-frames:v', '1', photo]);
  layout.setFaceDetector(async file => (file === photo ? [{ x: 0.3, y: 0.18, w: 0.4, h: 0.12 }] : []));
  const overlay = { title: 'faces', duration: 7, beats: [{ start: 0.1, end: 3, text: 'when they ask what you want to eat' }], cta: '', caption: 'c' };
  const up = Number(run(`INSERT INTO productions (brand_id, kind, title, duration, upload, upload_kind, upload_meta, overlay, status, outputs) VALUES (1, 'upload', 'faces', 7, ?, 'photo', ?, ?, 'done', '[]')`,
    'face-photo.jpg', JSON.stringify({ width: 1080, height: 1920, duration: 0.04, audio: false }), JSON.stringify(overlay)).lastInsertRowid);
  const found = await production.layoutCheck(production.get(up));
  assert.deepEqual(found.map(f => f.what), ['Beat 1 and a face in the picture overlap, 0.1-3 s.']);
  const html = await page(`/productions/${up}`);
  assert.match(html, /<h2>Layout check<\/h2>\s*<span class="pill warn">1 hint<\/span>/);
  assert.match(html, /Beat 1 and a face in the picture overlap, 0\.1-3 s\. <span class="muted">Fix: Move the words lower in the frame, or pick a moment or a picture where the face is elsewhere\.<\/span>/);
  assert.match(html, /These are technical hints: fix them and make it again, or use it as it is\. You decide\./);
  assert.doesNotMatch(html.match(/<section class="card" id="layout">[\s\S]*?<\/section>/)[0], /\b(must|never|rules?)\b/i, 'hints, not rules');

  // A shot list with the same beat twice: the generate form keeps its one tick, which now says "Use anyway".
  const sc = { duration: 8, beats: [{ start: 0.2, end: 3, text: 'same words here' }, { start: 3, end: 6, text: 'Same words here.' }], cta: '', voice: [],
    locked: { capture: 'handheld', light: 'a lamp', cast: [], food: [{ name: 'fries', look: 'a cone of fries' }], scene: { place: 'a kitchen', palette: 'warm', props: [] } },
    shots: [{ start: 0, end: 4, uses: ['fries'], prompt: 'The fries steam', camera: 'close-up, static', opening: 'fries' }, { start: 4, end: 8, uses: ['fries'], prompt: 'The fries steam', camera: 'close-up, static', opening: 'fries' }] };
  const gen = Number(run(`INSERT INTO productions (brand_id, kind, title, duration, mascot, script, script_status, status, outputs) VALUES (1, 'generate', 'twice', 8, 0, ?, 'done', 'draft', '[]')`, JSON.stringify(sc)).lastInsertRowid);
  const genPage = await page(`/productions/${gen}`);
  assert.match(genPage, /Beats 1-2 show the same words, &quot;same words here&quot;, one after another/);
  assert.match(genPage, /checked before anything is paid/);
  assert.match(genPage, /<input type="checkbox" name="confirm" value="1" required> Use anyway, with the 1 layout hint above: I approve spending about \$/);
  run('UPDATE productions SET script = ? WHERE id = ?', JSON.stringify({ ...sc, beats: [sc.beats[0]] }), gen);
  const clean = await page(`/productions/${gen}`);
  assert.match(clean, /<span class="pill ok">clear<\/span>/);
  assert.match(clean, /required> I approve spending about/, 'no hint, the tick as before');
});

test('the re-levelling script says what it would change, changes nothing without --apply, keeps a copy and checks again', async () => {
  const quiet = path.join(UPLOADS, 'old-quiet.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'aevalsrc=0.0316*sin(2*PI*440*t):s=48000',
    '-t', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', quiet]);
  const outputs = [{ kind: 'video', file: 'old-quiet.mp4', label: 'Video 9:16', mime: 'video/mp4' }];
  const qaRec = { videos: { 'old-quiet.mp4': { label: 'Video 9:16', status: 'warn', checks: [{ name: 'Loudness', status: 'warn', note: '-34 LUFS' }] } } };
  const id = Number(run(`INSERT INTO productions (brand_id, kind, title, duration, status, outputs, qa) VALUES (1, 'upload', 'old', 3, 'done', ?, ?)`, JSON.stringify(outputs), JSON.stringify(qaRec)).lastInsertRowid);
  const before = fs.statSync(quiet).mtimeMs;
  const lines = [];
  const dry = await relevel({ ids: [id], log: l => lines.push(l) });
  assert.equal(dry.changed.length, 1);
  assert.ok(dry.changed[0].before < -25, `measured quiet: ${dry.changed[0].before}`);
  assert.match(lines[0], new RegExp(`^#${id} Video 9:16 \\(old-quiet\\.mp4\\): -\\d+(\\.\\d+)? LUFS, true peak .*; would go to -14 LUFS$`));
  assert.equal(fs.statSync(quiet).mtimeMs, before, 'without --apply nothing changes');

  run(`INSERT INTO productions (brand_id, kind, status, outputs) VALUES (1, 'generate', 'running', '[]')`);
  assert.equal((await relevel({ apply: true, ids: [id], log: () => {} })).stopped, true, 'not while something is being made');
  run(`DELETE FROM productions WHERE status = 'running'`);

  const done = await relevel({ apply: true, ids: [id], log: () => {}, today: '2026-10-08' });
  assert.equal(done.changed.length, 1);
  assert.ok(fs.existsSync(path.join(process.env.ENGINE_DATA_DIR, 'backups', 'relevel-2026-10-08', 'old-quiet.mp4')), 'the old file is kept');
  const rec = JSON.parse(production.get(id).qa).videos['old-quiet.mp4'];
  assert.equal(rec.label, 'Video 9:16');
  assert.ok(Math.abs(rec.measured.lufs + 14) <= 1, `checked again at ${rec.measured.lufs} LUFS`);
  assert.equal(rec.checks.find(c => c.name === 'Loudness').status, 'pass');
  assert.match((await relevel({ ids: [id], log: () => {} })).kept[0].why, /^already at -1[345]/, 'a second run keeps it');
  const again = await relevel({ apply: true, ids: [id], log: () => {}, today: '2026-10-09' });
  assert.equal(again.changed.length, 0, 'and changes nothing');
});
