// A finished brand scan keeps its newest Instagram and TikTok thumbnails in the brand's files (their CDN addresses expire),
// and the scan view prefers that copy. No outside call: the picture fetch is a stub.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-scan-thumbs-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });

const { one } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const scans = await import('../lib/brand-scan.js');
const scanView = await import('../lib/scan-view.js');
const { brandFile } = await import('../lib/brand-files.js');

let T, jpeg;
before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  jpeg = await new Promise((res, rej) => execFile('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=640x640', '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'],
    { encoding: 'buffer' }, (e, out) => (e ? rej(e) : res(out))));
});
after(() => { scanView.setFetcher(null); scans.setRunner(null); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (platform, i) => ({ id: `${platform}:${i}`, platform, kind: 'post', url: `https://www.${platform}.com/p/${i}/`, thumb: `https://scontent.cdninstagram.com/v/${platform}${i}.jpg`,
  date: `2026-10-${String(1 + i).padStart(2, '0')}`, text: `Caption ${i}`, metrics: { likes: i } });
const content = () => [...Array.from({ length: 15 }, (_, i) => post('instagram', i)), ...Array.from({ length: 14 }, (_, i) => post('tiktok', i)),
  { ...post('meta_ads', 1), kind: 'ad' }];
const ok = async () => ({ ok: true, status: 200, arrayBuffer: async () => jpeg });
const bundleOf = id => JSON.parse(one('SELECT bundle FROM brand_scans WHERE id = ?', id).bundle);

test('a finished scan keeps the newest 12 Instagram and 12 TikTok thumbnails, and the view uses the copy when the address has expired', async () => {
  scanView.setFetcher(ok);
  scans.setRunner(async () => ({ brand: 'Pizza', content: content(), credits: {} }));
  const s = await scans.start(T, { link: 'pizza.example' });
  await scans.settled(s.id);
  const b = bundleOf(s.id);
  const kept = p => b.content.filter(c => c.platform === p && c.thumb_key);
  assert.equal(kept('instagram').length, 12);
  assert.equal(kept('tiktok').length, 12);
  assert.ok(!b.content.some(c => c.kind === 'ad' && c.thumb_key), 'ads are not kept');
  assert.deepEqual(kept('instagram').map(c => c.id).sort(), Array.from({ length: 12 }, (_, i) => `instagram:${i + 3}`).sort(), 'the newest ones');
  const first = kept('instagram')[0];
  assert.match(first.thumb_key, new RegExp(`^brands/${T}/thumbs/scan${s.id}-instagram-\\d+\\.jpg$`));
  assert.ok(fs.existsSync(brandFile('thumbs', path.basename(first.thumb_key), T)));
  // the address now expires: the stored copy still shows
  scanView.setFetcher(async () => ({ ok: false, status: 403 }));
  const r = await scanView.images(b, 'instagram', T);
  assert.equal(r.images.length, 12);
  assert.equal(r.missing.length, 0);
  // another brand's id does not read it
  const other = await scanView.images(b, 'instagram', T + 1);
  assert.equal(other.images.length, 0);
});

test('thumbnails that cannot be fetched never fail the scan; the backfill keeps what still works', async () => {
  scanView.setFetcher(async () => ({ ok: false, status: 403 }));
  scans.setRunner(async () => ({ brand: 'Pizza', content: content(), credits: {} }));
  const s = await scans.start(T, { link: 'pizza.example' });
  await scans.settled(s.id);
  assert.equal(scans.scan(s.id, T).status, 'done');
  assert.equal(bundleOf(s.id).content.filter(c => c.thumb_key).length, 0);
  scanView.setFetcher(async u => (/instagram(\d|1[0-4])\.jpg/.test(u) && /instagram(3|4|5)\.jpg/.test(u) ? { ok: false, status: 403 } : ok()));
  const n = await scans.keepThumbs(s.id, T);
  assert.equal(n.kept + n.failed, 24);
  assert.equal(n.failed, 3);
  assert.match(n.note, /cannot be recovered/);
  assert.equal(bundleOf(s.id).content.filter(c => c.thumb_key).length, n.kept);
  assert.equal((await scans.keepThumbs(s.id, T)).already, n.kept, 'a second run keeps nothing twice');
  await assert.rejects(scans.keepThumbs(s.id, T + 1), /No such scan/);
});
