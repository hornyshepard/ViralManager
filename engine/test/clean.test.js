// Without the watermark: keys, file names, keeping and sweeping copies, the Download tab, the button on a Radar save,
// and the iOS Shortcut's endpoint. The live download needs the network, so the files are planted here instead.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-clean-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_INSTAGRAM_DOWNLOAD: 'off', ENGINE_VIDEO_PACK: 'off',
  APP_PASSWORD: 'test-password-only', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', ANTHROPIC_API_KEY: '',
  PUBLIC_BASE_URL: 'http://localhost:0',
});
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const clean = await import('../lib/clean.js');

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const send = async (method, url, { cookie, body, headers = {} } = {}) => {
  const res = await fetch(base + url, { method, body, redirect: 'manual', headers: { ...headers, ...(cookie ? { cookie } : {}) } });
  return { status: res.status, location: res.headers.get('location') || '', text: await res.text(), cookie: res.headers.get('set-cookie')?.split(';')[0],
    disposition: res.headers.get('content-disposition') || '', type: res.headers.get('content-type') || '' };
};
const form = o => ({ body: new URLSearchParams(o).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

// What a finished download leaves behind, without the network.
function plant(key, { kind = 'video', platform = 'tiktok' } = {}) {
  fs.mkdirSync(clean.CLEAN_DIR, { recursive: true });
  const m = { key, kind, platform, url: 'https://www.tiktok.com/@chef/video/123', uploader: 'chef', post_id: '123', title: 'A dinner', width: 1080, height: 1920,
    duration: 12.5, slides: 2, slides_total: 2, created_at: new Date().toISOString(), files: [] };
  if (kind === 'video') {
    m.files.push({ file: `${key}.mp4`, label: 'Video', name: clean.fileName(m, 'mp4'), mime: 'video/mp4' });
    m.files.push({ file: `${key}-sound.m4a`, label: 'Sound only', name: clean.fileName(m, 'm4a', '-sound'), mime: 'audio/mp4' });
  } else {
    m.files.push({ file: `${key}.zip`, label: 'All 2 slides', name: clean.fileName(m, 'zip'), mime: 'application/zip' });
    m.files.push({ file: `${key}-sound.mp3`, label: 'Sound only', name: clean.fileName(m, 'mp3', '-sound'), mime: 'audio/mpeg' });
    for (const n of [1, 2]) m.files.push({ file: `${key}-slide-0${n}.jpg`, label: `Slide ${n}`, name: clean.fileName(m, 'jpg', `-${n}`), mime: 'image/jpeg' });
  }
  for (const f of m.files) fs.writeFileSync(path.join(clean.CLEAN_DIR, f.file), `bytes of ${f.file}`);
  fs.writeFileSync(path.join(clean.CLEAN_DIR, `${key}.json`), JSON.stringify(m));
  return m;
}

test('keys, file names and the files a key may serve', () => {
  assert.equal(clean.radarKey('42'), 'radar-42');
  assert.match(clean.linkKey('https://vt.tiktok.com/ZS1/'), /^link-[0-9a-f]{12}$/);
  assert.equal(clean.linkKey('https://vt.tiktok.com/ZS1/'), clean.linkKey('https://vt.tiktok.com/ZS1/'));
  assert.equal(clean.fileName({ platform: 'instagram', uploader: 'bell.ai', post_id: 'Dd6_x' }, 'mp4'), 'instagram-bell.ai-Dd6_x.mp4');
  assert.equal(clean.fileName({ platform: 'tiktok', uploader: 'Ana María!', post_id: '1' }, 'm4a', '-sound'), 'tiktok-Ana-Mari-a-1-sound.m4a');
  assert.equal(clean.fileName({ platform: 'tiktok', uploader: null, post_id: '9' }, 'zip'), 'tiktok-9.zip');
  for (const ok of ['radar-3.mp4', 'radar-3-sound.m4a', 'link-0123456789ab.zip', 'link-0123456789ab-slide-07.webp']) assert.match(ok, clean.FILE_RE, ok);
  for (const bad of ['radar-3.json', '../radar-3.mp4', 'radar-x.mp4', 'link-xyz.mp4', 'radar-3.mp4.exe', 'other-3.mp4']) assert.doesNotMatch(bad, clean.FILE_RE, bad);
  // yt-dlp found only the watermarked copy
  assert.match(clean.cleanError('ERROR: [TikTok] 1: Requested format is not available. Use --list-formats'), /only with its watermark/);
  assert.match(clean.cleanError('ERROR: [TikTok] 1: Video not available, status code 10204'), /^TikTok would not serve/);
  assert.doesNotMatch(clean.cleanError('ERROR: [Instagram] x: timed out', 'instagram'), /Analyze again/);
});

test('a copy is read only when all its files are there; removing and sweeping', () => {
  plant('radar-500');
  plant('radar-50');
  assert.equal(clean.read('radar-500').files.length, 2);
  assert.equal(clean.read('../radar-500'), null);
  clean.remove('radar-50');
  assert.equal(clean.read('radar-50'), null);
  assert.ok(clean.read('radar-500'), 'radar-50 does not take radar-500 with it');
  fs.rmSync(path.join(clean.CLEAN_DIR, 'radar-500-sound.m4a'));
  assert.equal(clean.read('radar-500'), null, 'a missing file means downloading again');
  // a pasted link stays a day, a Radar save's copy stays
  const link = plant('link-aaaaaaaaaaaa');
  plant('radar-501');
  const old = (Date.now() - 25 * 3600 * 1000) / 1000;
  for (const f of [...link.files.map(x => x.file), 'link-aaaaaaaaaaaa.json', 'radar-501.json']) fs.utimesSync(path.join(clean.CLEAN_DIR, f), old, old);
  clean.sweep();
  assert.equal(clean.read('link-aaaaaaaaaaaa'), null);
  assert.ok(clean.read('radar-501'));
  assert.deepEqual(fs.readdirSync(clean.CLEAN_DIR).filter(f => f.startsWith('link-')), []);
});

test('Download tab, the button on a Radar save, files with readable names, and the Shortcut endpoint', async () => {
  const D = (await send('POST', '/login', form({ uid: '1', password: 'test-password-only' }))).cookie;
  const alina = one('SELECT * FROM users WHERE name = ?', 'Alina');
  assert.equal((await send('GET', '/radar/download')).status, 302, 'logged in only');

  const tab = await send('GET', '/radar/download', { cookie: D });
  assert.equal(tab.status, 200);
  assert.match(tab.text, /href="\/radar\/download" aria-current="page"/);
  assert.match(tab.text, /Bearer /);
  assert.match(tab.text, /\/api\/clean/);

  // a link that is not TikTok or Instagram
  const bad = await send('POST', '/radar/download', { cookie: D, ...form({ url: 'https://example.com/video/1' }) });
  assert.match(decodeURIComponent(bad.location), /not a TikTok video or an Instagram post/);

  // a planted photo post shows its slides, the ZIP and the sound
  plant('link-bbbbbbbbbbbb', { kind: 'photo' });
  const done = await send('GET', '/radar/download?k=link-bbbbbbbbbbbb', { cookie: D });
  assert.match(done.text, /@chef/);
  assert.match(done.text, /Download all 2 slides \(ZIP\)/);
  assert.match(done.text, /src="\/radar\/download\/link-bbbbbbbbbbbb-slide-01\.jpg"/);
  assert.match(done.text, /No watermark · 2 slides/);
  assert.doesNotMatch((await send('GET', '/radar/download?k=../../engine', { cookie: D })).text, /id="result"/);

  // files: inline for the page, as an attachment under a readable name with ?dl=1, nothing outside the copies
  const inline = await send('GET', '/radar/download/link-bbbbbbbbbbbb-slide-01.jpg', { cookie: D });
  assert.equal(inline.status, 200);
  assert.equal(inline.disposition, '');
  const zip = await send('GET', '/radar/download/link-bbbbbbbbbbbb.zip?dl=1', { cookie: D });
  assert.equal(zip.text, 'bytes of link-bbbbbbbbbbbb.zip');
  assert.match(zip.disposition, /attachment; filename="tiktok-chef-123\.zip"/);
  assert.equal((await send('GET', '/radar/download/link-bbbbbbbbbbbb.json', { cookie: D })).status, 404);
  assert.equal((await send('GET', '/radar/download/link-cccccccccccc.zip', { cookie: D })).status, 404);
  assert.equal((await send('GET', '/radar/download/link-bbbbbbbbbbbb.zip')).status, 302);

  // a Radar save: its copy shows under the player and on its Content unit, and goes with the save
  const id = Number(run(`INSERT INTO radar_items (url, platform, video_id, why, analysis_status, saved_by) VALUES (?, 'tiktok', '123', 'why', 'done', 1)`,
    'https://www.tiktok.com/@chef/video/123').lastInsertRowid);
  const item = await send('GET', `/radar/${id}`, { cookie: D });
  assert.doesNotMatch(item.text, /Download the video/);
  plant(clean.radarKey(id));
  for (const url of [`/radar/${id}`, `/units/${id}`]) {
    const page = await send('GET', url, { cookie: D });
    assert.match(page.text, new RegExp(`href="/radar/download/radar-${id}\\.mp4\\?dl=1"`), url);
    assert.match(page.text, /Sound only/, url);
  }
  // the same link pasted on the Download tab is the save's copy, not a second download
  const again = await send('POST', '/radar/download', { cookie: D, ...form({ url: 'Look https://www.tiktok.com/@chef/video/123 !' }) });
  assert.equal(again.location, `/radar/download?k=radar-${id}#result`);
  assert.match((await send('GET', again.location, { cookie: D })).text, new RegExp(`Radar save #${id}`));
  await send('POST', `/radar/${id}/delete`, { cookie: D });
  assert.equal(clean.read(clean.radarKey(id)), null);

  // the iOS Shortcut: a token is needed; the file comes back as an attachment
  const api = (payload, token) => send('POST', '/api/clean', { body: JSON.stringify(payload), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  assert.equal((await api({ url: 'https://www.tiktok.com/@chef/video/1' })).status, 401);
  assert.match(JSON.parse((await api({ url: 'not a link' }, alina.api_token)).text).error, /not a TikTok video/);
  const linkUrl = 'https://www.tiktok.com/@chef/video/777';
  plant(clean.linkKey(linkUrl));
  const file = await api({ url: linkUrl }, alina.api_token);
  assert.equal(file.status, 200);
  assert.match(file.disposition, /attachment; filename="tiktok-chef-123\.mp4"/);
  assert.match(file.type, /video\/mp4/);
});
