// Instagram in the Radar: links, duplicates, and the screen-recording path. The live download (yt-dlp, no login)
// needs the network, so it is off here (ENGINE_INSTAGRAM_DOWNLOAD=off); its error messages are tested below.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ig-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_INSTAGRAM_DOWNLOAD: 'off',
  APP_PASSWORD: 'test-password-only', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', ANTHROPIC_API_KEY: '',
  PUBLIC_BASE_URL: 'http://localhost:0',
});
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { toolStatus, downloadError } = await import('../lib/videopack.js');
const { detect, parseCount } = await import('../lib/platforms.js');

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const send = async (method, url, { cookie, body, headers = {} } = {}) => {
  const res = await fetch(base + url, { method, body, redirect: 'manual', headers: { ...headers, ...(cookie ? { cookie } : {}) } });
  return { status: res.status, location: res.headers.get('location') || '', text: await res.text(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const form = o => ({ body: new URLSearchParams(o).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
async function waitFor(fn, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 50)); }
  throw new Error('timeout');
}

test('links: canonical Instagram URL, TikTok untouched, counts as the apps show them', () => {
  assert.deepEqual(detect('https://www.instagram.com/reel/DAbc_1-x/?igsh=abc'), { platform: 'instagram', url: 'https://www.instagram.com/reel/DAbc_1-x/', id: 'ig:DAbc_1-x', shortcode: 'DAbc_1-x' });
  assert.equal(detect('https://instagram.com/someone/reels/DAbc_1-x').url, 'https://www.instagram.com/reel/DAbc_1-x/');
  assert.equal(detect('https://www.instagram.com/someone/'), null, 'a profile is not a post');
  assert.equal(detect('https://evil.example/instagram.com/reel/x'), null);
  assert.equal(detect('https://vt.tiktok.com/ZS1/').platform, 'tiktok');
  assert.deepEqual(['12.3K', '1,2M', '4 512', '1.234', '87', '', 'lots'].map(parseCount), [12300, 1200000, 4512, 1234, 87, null, null]);
});

test('Instagram download errors read as Instagram, not TikTok', () => {
  const err = l => downloadError(`some output\nERROR: [Instagram] DAbc: ${l}\n`, 'instagram');
  assert.match(err('Requested content is not available, rate-limit reached or login required'), /^Instagram did not give this video without a login/);
  assert.match(err('There is no video in this post'), /has no video/);
  assert.match(err('Unable to download webpage: timed out'), /did not answer in time/);
  assert.doesNotMatch(err('login required'), /TikTok/);
  assert.match(downloadError('ERROR: [TikTok] 1: Video not available, status code 10204'), /^TikTok would not serve/);
});

test('Instagram save → waits for a recording → recording is measured, analyzed and deleted', async () => {
  const D = (await send('POST', '/login', form({ uid: '1', password: 'test-password-only' }))).cookie;
  const alina = one('SELECT * FROM users WHERE name = ?', 'Alina');
  const api = payload => send('POST', '/api/radar?wait=1', { body: JSON.stringify(payload), headers: { 'content-type': 'application/json', authorization: `Bearer ${alina.api_token}` } });

  const r = await api({ url: 'https://www.instagram.com/reel/DAbc_1-x/?igsh=abc', territory: 'Group chat chaos', why: 'The vote that never ends' });
  assert.equal(r.status, 200, r.text);
  assert.match(JSON.parse(r.text).message, /screen recording/);
  const item = one('SELECT * FROM radar_items WHERE id = ?', JSON.parse(r.text).id);
  assert.deepEqual([item.platform, item.url, item.video_id, item.analysis_status], ['instagram', 'https://www.instagram.com/reel/DAbc_1-x/', 'ig:DAbc_1-x', 'waiting']);
  // the same reel shared by someone else (other tracking code) is the same save
  assert.equal(JSON.parse((await api({ url: 'https://www.instagram.com/reel/DAbc_1-x/?igsh=zzz', why: 'x' })).text).duplicate, true);
  // the same post through its /p/ link is kept (its note counts) but marked as a duplicate
  const twin = JSON.parse((await api({ url: 'https://www.instagram.com/p/DAbc_1-x/', why: 'same, other link' })).text).id;
  assert.equal(one('SELECT duplicate_of FROM radar_items WHERE id = ?', twin).duplicate_of, item.id);

  const list = await send('GET', '/radar', { cookie: D });
  assert.match(list.text, /Needs a screen recording/);
  const detail = await send('GET', `/radar/${item.id}`, { cookie: D });
  assert.match(detail.text, /instagram\.com\/p\/DAbc_1-x\/embed/);
  if (!toolStatus().local) return;   // no ffmpeg: the upload part cannot run here
  assert.match(detail.text, /The video was not downloaded/);

  // not a video
  const bad = new FormData(); bad.append('video', new Blob(['hello'], { type: 'text/plain' }), 'a.txt');
  assert.match(decodeURIComponent((await send('POST', `/radar/${item.id}/upload`, { cookie: D, body: bad })).location), /Choose a video file/);

  // a 4 s "recording": 2 s red + 2 s blue with a tone underneath
  const clip = path.join(dir, 'rec.mov');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=360x640:d=2:r=30', '-f', 'lavfi', '-i', 'color=c=blue:s=360x640:d=2:r=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip]);
  const fd = new FormData();
  fd.append('video', new Blob([fs.readFileSync(clip)], { type: 'video/quicktime' }), 'ScreenRecording.mov');
  for (const [k, v] of Object.entries({ views: '1.2M', likes: '48.3K', comments: '', shares: '12K' })) fd.append(k, v);
  const up = await send('POST', `/radar/${item.id}/upload`, { cookie: D, body: fd });
  assert.match(decodeURIComponent(up.location), /Recording received/);
  const done = await waitFor(() => { const x = one('SELECT * FROM radar_items WHERE id = ?', item.id); return x.analysis_status === 'done' && x; });
  const pack = JSON.parse(done.pack);
  assert.equal(pack.source, 'screen recording');
  assert.equal(pack.cuts, 1);
  assert.deepEqual([pack.stats.views, pack.stats.likes, pack.stats.comments, pack.stats.shares, pack.stats.share_rate], [1200000, 48300, null, 12000, 0.01]);
  assert.equal(done.recording, null, 'the recording path is cleared');
  assert.equal(fs.readdirSync(path.join(dir, 'uploads')).length, 0, 'the recording file is deleted');
  assert.ok(!fs.existsSync(path.join(dir, 'radar', String(item.id), 'video.mp4')));
  assert.ok(fs.existsSync(path.join(dir, 'radar', String(item.id), 'sheet.jpg')), 'the frames stay');

  // "Analyze again" keeps the frames from the recording instead of going back to "waiting"
  await send('POST', `/radar/${item.id}/analyze`, { cookie: D });
  const again = await waitFor(() => { const x = one('SELECT * FROM radar_items WHERE id = ?', item.id); return x.analysis_status !== 'pending' && x; });
  assert.equal(again.analysis_status, 'done');
  assert.equal(JSON.parse(again.pack).source, 'screen recording');

  // an upload interrupted by a restart is picked up again
  run(`UPDATE radar_items SET analysis_status = 'pending', recording = ? WHERE id = ?`, (fs.copyFileSync(clip, path.join(dir, 'uploads', 'x.mov')), path.join(dir, 'uploads', 'x.mov')), item.id);
  const { recoverInterrupted } = await import('../lib/jobs.js');
  assert.equal(recoverInterrupted().radar, 1);
  await waitFor(() => one('SELECT analysis_status s FROM radar_items WHERE id = ?', item.id).s === 'done');
  assert.ok(!fs.existsSync(path.join(dir, 'uploads', 'x.mov')));
});
