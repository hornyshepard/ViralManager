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
const bundleOf = id => JSON.parse(one('SELECT bundle FROM brand_scans WHERE brand_id = ? AND id = ?', T, id).bundle);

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
  scanView.setFetcher(async u => (/instagram(3|4|5)\.jpg/.test(u) ? { ok: false, status: 403 } : ok()));
  const n = await scans.keepThumbs(s.id, T);
  assert.equal(n.kept + n.failed, 24);
  assert.equal(n.failed, 3);
  assert.match(n.note, /cannot be recovered/);
  assert.equal(bundleOf(s.id).content.filter(c => c.thumb_key).length, n.kept);
  assert.equal((await scans.keepThumbs(s.id, T)).already, n.kept, 'a second run keeps nothing twice');
  await assert.rejects(scans.keepThumbs(s.id, T + 1), /No such scan/);
});

test('a public-looking name that resolves to a private address is never connected to', async () => {
  const net = await import('node:net');
  const dns = (await import('node:dns')).default;
  let connections = 0;
  const srv = net.createServer(sock => { connections++; sock.destroy(); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const realLookup = dns.lookup;
  dns.lookup = (host, opts, cb) => {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    if (host === 'cdn.attacker.example') return opts?.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4);
    return realLookup(host, opts, cb);
  };
  scanView.setFetcher(null);
  try {
    const got = await scanView.fetchPicture(`https://cdn.attacker.example:${srv.address().port}/x.jpg`);
    assert.equal(got.raw, undefined);
    assert.match(got.why, /not allowed/);
    assert.equal(connections, 0, 'no connection was made to the private address');
  } finally { dns.lookup = realLookup; srv.close(); }
});

test('a picture over the cap stops being read while it streams', async () => {
  const http = await import('node:http');
  const sf = await import('../lib/safe-fetch.js');
  let sent = 0;
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'image/jpeg' });
    const chunk = Buffer.alloc(1024 * 1024, 1);
    const pump = () => { while (sent < 200 * 1024 * 1024) { sent += chunk.length; if (!res.write(chunk)) { res.once('drain', pump); return; } } res.end(); };
    pump();
    req.on('close', () => { sent = Infinity; });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  sf.testing.allowLoopback = true;
  try {
    await assert.rejects(sf.fetchBytes(`http://127.0.0.1:${srv.address().port}/big.jpg`, { maxBytes: 8 * 1024 * 1024 }), e => e.tooBig === true);
  } finally { sf.testing.allowLoopback = false; srv.close(); }
});

test('the write-up does not wait for the thumbnails', async () => {
  scanView.setFetcher(() => new Promise(r => setTimeout(() => r({ ok: false, status: 403 }), 200)));
  scans.setRunner(async () => ({ brand: 'Pizza', content: content(), scorecard: [{ channel: 'organic_instagram', status: 'active', strength: 3, signal: 'posts', evidence: [] }], credits: {} }));
  let writerAt = null;
  scans.setWriter(async () => { writerAt = Date.now(); return { lines: {} }; });
  try {
    const t0 = Date.now();
    const s = await scans.start(T, { link: 'pizza.example' });
    await scans.settled(s.id);
    assert.ok(writerAt !== null, 'the writer ran');
    assert.ok(writerAt - t0 < 1500, `the writer started ${writerAt - t0} ms after the scan, behind the thumbnails`);
    assert.equal(scans.scan(s.id, T).writtenStatus, 'done');
  } finally { scans.setWriter(null); }
});
