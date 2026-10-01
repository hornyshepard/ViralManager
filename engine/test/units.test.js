import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.ENGINE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-unit-'));
process.env.ENGINE_ENV_FILE = path.join(process.env.ENGINE_DATA_DIR, 'none.env');
process.env.ENGINE_KB_SYNC = 'off';    // the scheduler tick would otherwise pull the knowledge base from GitHub
const { twoProportionP } = await import('../lib/evaluate.js');
const { chunkPlan, parseUrl, isTikTokUrl } = await import('../lib/tiktok.js');
const { parseJson } = await import('../lib/claude.js');
const { html, raw } = await import('../lib/html.js');
const vp = await import('../lib/videopack.js');

test('video pack parsers', () => {
  assert.deepEqual(vp.parseCuts('[Parsed_showinfo_1] n:0 pts:1 pts_time:1.2 x\n[Parsed_showinfo_1] n:1 pts_time:3.45 y'), [1.2, 3.45]);
  assert.equal(vp.parseLufs('  Integrated loudness:\n    I:         -14.2 LUFS\n'), -14.2);
  assert.deepEqual(vp.parseRms('lavfi.astats.Overall.RMS_level=-20.5\nlavfi.astats.Overall.RMS_level=-inf'), [-20.5, -Infinity]);
  const music = vp.musicVerdict(Array(60).fill(-25));
  assert.match(music.verdict, /music under the voice/);
  assert.match(vp.musicVerdict([...Array(30).fill(-70), ...Array(30).fill(-20)]).verdict, /no music/);
  assert.equal(vp.musicVerdict([-20, -30]), null);
  const st = vp.timelineStamps(12);
  assert.equal(st.length, 12);
  assert.deepEqual(st.slice(0, 4), [0.3, 1, 2, 3]);
  assert.ok(st.every(t => t >= 0 && t < 12));
  assert.ok(vp.timelineStamps(2).every(t => t < 2));
  assert.match(vp.downloadError('WARNING: x\nERROR: [TikTok] 123: Your IP address is blocked from accessing this post'), /removed, private/);
  assert.match(vp.downloadError('ERROR: Unsupported URL: https://www.tiktok.com/@a'), /not a TikTok video/);
  assert.equal(vp.downloadError(''), 'The video could not be downloaded.');
});

test('two-proportion test matches known values', () => {
  // 5% vs 2% on 5000 each is overwhelming; 2.0% vs 2.2% on 1000 each is noise
  assert.ok(twoProportionP(250, 5000, 100, 5000) < 1e-6);
  assert.ok(twoProportionP(20, 1000, 22, 1000) > 0.5);
  // z = 1.96 boundary: p close to 0.05
  const p = twoProportionP(300, 1000, 258, 1000);
  assert.ok(p > 0.03 && p < 0.06, `p=${p}`);
});

test('TikTok chunk plan follows the 5-64 MB rule', () => {
  const MB = 1024 * 1024;
  assert.deepEqual(chunkPlan(3 * MB), { chunkSize: 3 * MB, count: 1 });
  assert.deepEqual(chunkPlan(64 * MB), { chunkSize: 64 * MB, count: 1 });
  const big = chunkPlan(95 * MB);
  assert.equal(big.count, 9);
  assert.ok(95 * MB - (big.count - 1) * big.chunkSize <= 128 * MB);
});

test('TikTok URL parsing', () => {
  assert.equal(isTikTokUrl('https://www.tiktok.com/@a/video/1'), true);
  assert.equal(isTikTokUrl('https://vm.tiktok.com/ZMabc/'), true);
  assert.equal(isTikTokUrl('https://tiktok.com.evil.io/x'), false);
  assert.deepEqual(parseUrl('https://www.tiktok.com/@chef.x/video/7667296313700044054?lang=en').video_id, '7667296313700044054');
});

test('Claude JSON parsing tolerates fences and chatter', () => {
  assert.deepEqual(parseJson('```json\n[{"a":1}]\n```'), [{ a: 1 }]);
  assert.deepEqual(parseJson('Here it is: {"x": 2} hope it helps'), { x: 2 });
  assert.throws(() => parseJson('nothing here'));
});

test('html escapes by default', () => {
  assert.equal(String(html`<p>${'<b>x</b>'}</p>`), '<p>&lt;b&gt;x&lt;/b&gt;</p>');
  assert.equal(String(html`<p>${raw('<b>x</b>')}</p>`), '<p><b>x</b></p>');
});

test('scheduler: weekly tensions once, daily backup, no metrics without an account', async () => {
  const { db, one, run } = await import('../lib/db.js');
  const sch = await import('../lib/scheduler.js');
  for (const n of [1, 2, 3]) run(`INSERT INTO radar_items (url, why, territory) VALUES (?, 'x', 'Group chat chaos')`, `https://www.tiktok.com/@a/video/${n}`);
  const monday = new Date(2026, 9, 5, 9, 0, 0);            // Monday 5 Oct 2026, 09:00 local
  await sch.tick(monday);
  assert.equal(one('SELECT COUNT(*) n FROM tension_runs').n, 1);
  await sch.tick(new Date(2026, 9, 7, 12, 0, 0));           // same week: no second run
  assert.equal(one('SELECT COUNT(*) n FROM tension_runs').n, 1);
  const fs = await import('node:fs');
  const files = fs.readdirSync(path.join(process.env.ENGINE_DATA_DIR, 'backups'));
  assert.ok(files.some(f => /^engine-2026-10-0[57]\.db$/.test(f)), files.join(','));
  assert.equal(sch.status().lastPull, null);
  db.exec('DELETE FROM radar_items');
});
