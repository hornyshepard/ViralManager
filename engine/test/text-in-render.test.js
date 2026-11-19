// The on-screen text check (lib/textcheck.js, vetto-brand's #72) wired into rendering (lib/production.js checkVideos)
// and shown on the production and carousel pages: mistakes with a suggested fix, hints only, never a block.
// Claude runs in demo mode, so only the local checks run; Hypit is a fake that hands back a small MP4.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-text-render-'));
const hypitDir = path.join(dir, 'hypit');
fs.mkdirSync(hypitDir, { recursive: true });
fs.writeFileSync(path.join(hypitDir, 'hypit.runtime.json'), 'x');
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir });

const clip = path.join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);

const production = await import('../lib/production.js');
const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)

const builds = [];
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => { builds.push(runFile); onBuild('bld_text'); return 'bld_text'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };

test('a render checks the words it draws and keeps the answer; the page shows the fix as a hint, and nothing is blocked', async () => {
  fs.copyFileSync(clip, path.join(UPLOADS, 'own.mp4'));
  const overlay = { title: 'Own', duration: 2, beats: [{ start: 0.2, end: 1.8, text: 'the the fridge is empty again' }], cta: '', caption: '' };
  const id = Number(run(`INSERT INTO productions (brand_id, kind, status, upload, upload_kind, upload_meta, overlay, duration, outputs)
    VALUES (1, 'upload', 'done', 'own.mp4', 'video', ?, ?, 2, '[]')`, JSON.stringify({ width: 360, height: 640, duration: 2, audio: false }), JSON.stringify(overlay)).lastInsertRowid);
  await production.restyle(id);
  const p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  const text = JSON.parse(p.qa).text;
  assert.equal(text.warnings.length, 1);
  assert.equal(text.warnings[0].fix, 'the fridge is empty again');
  assert.equal(text.warnings[0].where, 'First words');

  const page = await get(`/productions/${id}`);
  assert.match(page, /<h2>Text check<\/h2>/);
  assert.match(page, /<b>First words:<\/b> [^<]+\. <span class="muted">Suggested: “the fridge is empty again”<\/span>/);
  assert.match(page, /fix them, or use it anyway\. You decide\./);
  assert.match(page, /When it was rendered: 1 hint on its words\./);

  // Clean words: clear.
  run('UPDATE productions SET overlay = ? WHERE id = ?', JSON.stringify({ ...overlay, beats: [{ start: 0.2, end: 1.8, text: 'the fridge is empty again' }] }), id);
  await production.restyle(id);
  assert.deepEqual(JSON.parse(production.get(id).qa).text.warnings, []);
  assert.match(await get(`/productions/${id}`), /No typo or broken sentence found in the words on screen\./);
});

test('a carousel shows the check of its slides', async () => {
  const slides = [{ text: 'could of ordered sooner' }, { text: 'one swipe' }];
  const id = Number(run(`INSERT INTO productions (brand_id, kind, status, title, slides, outputs) VALUES (1, 'carousel', 'draft', 'Slides', ?, '[]')`, JSON.stringify(slides)).lastInsertRowid);
  const page = await get(`/productions/${id}`);
  assert.match(page, /<h2>Text check<\/h2>/);
  assert.match(page, /<b>Slide 1:<\/b> [^<]+\. <span class="muted">Suggested: “could have ordered sooner”<\/span>/);
});
