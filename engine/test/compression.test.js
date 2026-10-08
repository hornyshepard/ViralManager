// Compression and caching of what the server sends (lib/compress.js, server.js): gzip and Brotli by Accept-Encoding,
// nothing for video, pictures, woff2, Range answers, HEAD, 304, small bodies or streams, a correct Content-Length,
// Vary, ETag and 304 that still work, `immutable` only for ?v= files that cannot have changed. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-compress-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });
const { createApp, immutableWhenVersioned } = await import('../server.js');
const { compression, pickEncoding, compressibleType } = await import('../lib/compress.js');
const { config } = await import('../lib/config.js');

// The client does no decoding: what comes back is what crossed the wire.
function wire(base, url, { enc, headers = {}, method = 'GET', send } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...headers };
    if (enc !== undefined) h['accept-encoding'] = enc;
    const req = http.request(base + url, { method, headers: h, agent: false }, res => {
      const bufs = [];
      res.on('data', d => bufs.push(d));
      res.on('end', () => {
        const body = Buffer.concat(bufs), ce = res.headers['content-encoding'];
        const plain = ce === 'br' ? zlib.brotliDecompressSync(body) : ce === 'gzip' ? zlib.gunzipSync(body) : body;
        resolve({ status: res.statusCode, headers: res.headers, body, plain });
      });
    });
    req.on('error', reject);
    req.end(send);
  });
}
const listen = app => new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve({ server: s, base: `http://127.0.0.1:${s.address().port}` })); });

// A small app with the same middleware order as the real one: compression first, then /static.
const files = path.join(dir, 'files');
fs.mkdirSync(files, { recursive: true });
const BIG = 'body { color: #123456; margin: 0 }\n'.repeat(400);   // ~14 KB of CSS
const VIDEO = crypto.randomBytes(300 * 1024);                      // stands in for an mp4
fs.writeFileSync(path.join(files, 'big.css'), BIG);
fs.writeFileSync(path.join(files, 'clip.mp4'), VIDEO);
fs.writeFileSync(path.join(files, 'pic.png'), crypto.randomBytes(5000));
fs.writeFileSync(path.join(files, 'font.woff2'), crypto.randomBytes(5000));
fs.writeFileSync(path.join(files, 'tiny.css'), 'a{b:c}\n');
fs.writeFileSync(path.join(files, 'notes.txt'), 'line of notes\n'.repeat(500));

let real, mini;
before(async () => {
  real = await listen(createApp());
  const app = express();
  app.set('env', 'test');   // no stack in the output for the 416
  app.use(compression());
  app.use('/static', express.static(files, { maxAge: '1h' }));
  app.get('/page', (req, res) => res.send(`<!doctype html><title>x</title>${'<p>hello world</p>'.repeat(300)}`));
  app.get('/small', (req, res) => res.send('<p>short</p>'));
  app.get('/json', (req, res) => res.json({ rows: Array.from({ length: 200 }, (_, i) => ({ id: i, name: `row ${i}`, ok: true })) }));
  app.post('/json', express.json(), (req, res) => res.json({ echo: 'x'.repeat(3000) }));
  app.get('/svg', (req, res) => res.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg">${'<path d="M0 0L10 10"/>'.repeat(200)}</svg>`));
  app.get('/random-json', (req, res) => res.type('json').send(crypto.randomBytes(4000)));      // does not compress
  app.get('/no-transform', (req, res) => res.set('Cache-Control', 'no-transform').send('x'.repeat(5000)));
  app.get('/already', (req, res) => { res.set('Content-Encoding', 'gzip'); res.send(zlib.gzipSync('y'.repeat(5000))); });
  app.get('/strong-etag', (req, res) => res.set('ETag', '"strong-1"').type('css').send(BIG));
  app.get('/vary', (req, res) => res.set('Vary', 'Cookie').send('z'.repeat(5000)));
  app.get('/sse', (req, res) => res.type('text/event-stream').send('data: x\n\n'.repeat(500)));
  app.get('/stream', async (req, res) => {          // written in pieces, no length: never buffered
    res.type('text/plain');
    res.write('a'.repeat(3000));
    app.locals.firstSent = Date.now();
    await new Promise(r => setTimeout(r, 300));
    res.write('b'.repeat(3000));
    res.end();
  });
  app.get('/redirect', (req, res) => res.redirect('/page'));
  app.get('/nothing', (req, res) => res.status(204).end());
  mini = await listen(app);
});
after(() => { real.server.close(); mini.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Accept-Encoding: Brotli when asked, gzip otherwise, by the browser\'s own preference', () => {
  assert.equal(pickEncoding('gzip, deflate, br, zstd'), 'br');
  assert.equal(pickEncoding('gzip, deflate'), 'gzip');
  assert.equal(pickEncoding('br'), 'br');
  assert.equal(pickEncoding('br;q=0.2, gzip;q=0.9'), 'gzip');
  assert.equal(pickEncoding('br;q=0.9, gzip;q=0.9'), 'br');
  assert.equal(pickEncoding('gzip;q=0'), null);
  assert.equal(pickEncoding('identity'), null);
  assert.equal(pickEncoding('*'), 'br');
  assert.equal(pickEncoding('br;q=0, *;q=0.5'), 'gzip');
  assert.equal(pickEncoding('GZIP'), 'gzip');
  assert.equal(pickEncoding(''), null);
  assert.equal(pickEncoding(undefined), null);
});

test('what is compressed: text, JSON, JS, SVG, TTF; not video, audio, pictures, woff2, zip, pdf or an event stream', () => {
  for (const t of ['text/html; charset=utf-8', 'text/css', 'text/javascript', 'text/plain', 'application/json; charset=utf-8', 'application/javascript',
    'image/svg+xml', 'font/ttf', 'font/otf', 'application/manifest+json', 'application/ld+json', 'application/atom+xml']) assert.equal(compressibleType(t), true, t);
  for (const t of ['video/mp4', 'audio/mpeg', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'font/woff2', 'font/woff', 'application/zip',
    'application/pdf', 'application/octet-stream', 'text/event-stream', '', undefined]) assert.equal(compressibleType(t), false, String(t));
});

test('a page: gzip and Brotli carry the same bytes, smaller, with Content-Length, Content-Encoding and Vary', async () => {
  const id = await wire(mini.base, '/page', { enc: 'identity' });
  assert.equal(id.status, 200);
  assert.equal(id.headers['content-encoding'], undefined);
  assert.equal(Number(id.headers['content-length']), id.body.length);
  assert.match(id.headers.vary, /Accept-Encoding/);
  for (const enc of ['gzip', 'br']) {
    const r = await wire(mini.base, '/page', { enc });
    assert.equal(r.headers['content-encoding'], enc);
    assert.equal(Number(r.headers['content-length']), r.body.length, 'Content-Length is the compressed size');
    assert.ok(r.body.length < id.body.length / 5, `${enc}: ${r.body.length} of ${id.body.length}`);
    assert.deepEqual(r.plain, id.plain);
    assert.match(r.headers.vary, /Accept-Encoding/);
    assert.match(r.headers['content-type'], /^text\/html/);
  }
  // No header at all, "identity" and a refused gzip: the page as it always was.
  for (const enc of [undefined, 'identity', 'gzip;q=0']) {
    const r = await wire(mini.base, '/page', { enc });
    assert.equal(r.headers['content-encoding'], undefined);
    assert.deepEqual(r.body, id.body);
  }
});

test('JSON, SVG and POST answers are compressed too', async () => {
  for (const [url, method] of [['/json', 'GET'], ['/svg', 'GET'], ['/json', 'POST']]) {
    const r = await wire(mini.base, url, { enc: 'br', method, send: method === 'POST' ? '{}' : undefined, headers: method === 'POST' ? { 'content-type': 'application/json', 'content-length': '2' } : {} });
    // A POST with a body is the case in swap.js: the answer is decoded by the browser like any other.
    assert.equal(r.headers['content-encoding'], 'br', `${method} ${url}`);
    assert.ok(r.plain.length > r.body.length);
  }
  assert.ok(Array.isArray(JSON.parse((await wire(mini.base, '/json', { enc: 'gzip' })).plain).rows));
});

test('under 1 KB is left alone (but the answer still says it varies); a 204, a redirect and a HEAD have no compressed body', async () => {
  const small = await wire(mini.base, '/small', { enc: 'br' });
  assert.equal(small.headers['content-encoding'], undefined);
  assert.equal(small.plain.toString(), '<p>short</p>');
  assert.match(small.headers.vary, /Accept-Encoding/);
  assert.equal((await wire(mini.base, '/nothing', { enc: 'br' })).status, 204);
  const redirect = await wire(mini.base, '/redirect', { enc: 'br' });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers['content-encoding'], undefined);
  assert.equal(redirect.headers.location, '/page');
  const head = await wire(mini.base, '/page', { enc: 'br', method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  assert.equal(head.headers['content-encoding'], undefined);
  assert.ok(Number(head.headers['content-length']) > 1000, 'same headers a GET without compression gets');
  assert.match(head.headers.vary, /Accept-Encoding/);
});

test('video is never compressed, and a Range request answers 206 with the right Content-Range, exactly as before', async () => {
  const whole = await wire(mini.base, '/static/clip.mp4', { enc: 'gzip, br' });
  assert.equal(whole.status, 200);
  assert.equal(whole.headers['content-encoding'], undefined);
  assert.equal(whole.headers.vary, undefined, 'not even a Vary: it is not a type we touch');
  assert.equal(whole.headers['accept-ranges'], 'bytes');
  assert.equal(Number(whole.headers['content-length']), VIDEO.length);
  assert.deepEqual(whole.body, VIDEO);
  const part = await wire(mini.base, '/static/clip.mp4', { enc: 'gzip, br', headers: { range: 'bytes=1000-1999' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers['content-range'], `bytes 1000-1999/${VIDEO.length}`);
  assert.equal(part.headers['content-length'], '1000');
  assert.equal(part.headers['content-encoding'], undefined);
  assert.deepEqual(part.body, VIDEO.subarray(1000, 2000));
  const tail = await wire(mini.base, '/static/clip.mp4', { enc: 'br', headers: { range: 'bytes=-500' } });
  assert.equal(tail.status, 206);
  assert.deepEqual(tail.body, VIDEO.subarray(VIDEO.length - 500));
  assert.equal((await wire(mini.base, '/static/clip.mp4', { enc: 'br', headers: { range: `bytes=${VIDEO.length + 5}-` } })).status, 416);
});

test('a Range request on a compressible file is answered from the file itself, as bytes of the file', async () => {
  const plain = fs.readFileSync(path.join(files, 'notes.txt'));
  const r = await wire(mini.base, '/static/notes.txt', { enc: 'gzip, br', headers: { range: 'bytes=0-99' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers['content-range'], `bytes 0-99/${plain.length}`);
  assert.equal(r.headers['content-encoding'], undefined);
  assert.deepEqual(r.body, plain.subarray(0, 100));
  // A route that ignores Range (a page) or a failed If-Range answers the whole body, not compressed: the client asked for bytes of the file.
  const page = await wire(mini.base, '/page', { enc: 'gzip, br', headers: { range: 'bytes=0-99' } });
  assert.equal(page.status, 200);
  assert.equal(page.headers['content-encoding'], undefined);
  assert.equal(Number(page.headers['content-length']), page.body.length);
  const stale = await wire(mini.base, '/static/notes.txt', { enc: 'br', headers: { range: 'bytes=0-99', 'if-range': '"not-the-etag"' } });
  assert.equal(stale.status, 200);
  assert.equal(stale.headers['content-encoding'], undefined);
  assert.deepEqual(stale.body, plain);
});

test('pictures and woff2 are not recompressed; a body that does not shrink is sent as it is, with its own length', async () => {
  for (const f of ['pic.png', 'font.woff2']) {
    const r = await wire(mini.base, `/static/${f}`, { enc: 'gzip, br' });
    assert.equal(r.headers['content-encoding'], undefined, f);
    assert.equal(Number(r.headers['content-length']), r.body.length);
  }
  const r = await wire(mini.base, '/random-json', { enc: 'br' });
  assert.equal(r.headers['content-encoding'], undefined);
  assert.equal(r.body.length, 4000);
  assert.equal(Number(r.headers['content-length']), 4000);
});

test('an answer written piece by piece with no length is not buffered, an event stream is not touched, an already encoded or no-transform body stays', async () => {
  // The first piece must be on the wire before the second is written (300 ms later).
  const seen = await new Promise((resolve, reject) => {
    const req = http.request(`${mini.base}/stream`, { headers: { 'accept-encoding': 'br' }, agent: false }, res => {
      const out = { headers: res.headers, pieces: [] };
      res.on('data', d => out.pieces.push({ at: Date.now(), n: d.length }));
      res.on('end', () => resolve(out));
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(seen.headers['content-encoding'], undefined);
  assert.equal(seen.headers['transfer-encoding'], 'chunked');
  assert.equal(seen.pieces.reduce((a, p) => a + p.n, 0), 6000);
  assert.ok(seen.pieces.length >= 2 && seen.pieces.at(-1).at - seen.pieces[0].at >= 200, 'two separate pieces, 300 ms apart: it streamed');

  const sse = await wire(mini.base, '/sse', { enc: 'br' });
  assert.equal(sse.headers['content-encoding'], undefined);
  assert.equal(sse.plain.length, 'data: x\n\n'.length * 500);
  const nt = await wire(mini.base, '/no-transform', { enc: 'br' });
  assert.equal(nt.headers['content-encoding'], undefined);
  const already = await wire(mini.base, '/already', { enc: 'br' });
  assert.equal(already.headers['content-encoding'], 'gzip', 'the route\'s own encoding is not wrapped in another');
  assert.equal(zlib.gunzipSync(already.body).toString(), 'y'.repeat(5000));
});

test('ETag and 304 still work: a weak ETag is the same for every encoding, a strong one turns weak, Vary is added to the route\'s own', async () => {
  const a = await wire(mini.base, '/page', { enc: 'gzip' });
  assert.match(a.headers.etag, /^W\//);
  for (const enc of ['gzip', 'br', 'identity', undefined]) {
    const r = await wire(mini.base, '/page', { enc, headers: { 'if-none-match': a.headers.etag } });
    assert.equal(r.status, 304, String(enc));
    assert.equal(r.body.length, 0);
  }
  const f = await wire(mini.base, '/static/big.css', { enc: 'br' });
  assert.equal(f.headers['content-encoding'], 'br');
  assert.match(f.headers.etag, /^W\/"/);
  const f304 = await wire(mini.base, '/static/big.css', { enc: 'gzip', headers: { 'if-none-match': f.headers.etag } });
  assert.equal(f304.status, 304);
  assert.equal(f304.body.length, 0);
  const last = await wire(mini.base, '/static/big.css', { enc: 'br', headers: { 'if-modified-since': f.headers['last-modified'] } });
  assert.equal(last.status, 304);
  assert.equal((await wire(mini.base, '/static/big.css', { enc: 'br', headers: { 'if-none-match': 'W/"something-else"' } })).status, 200);

  const strong = await wire(mini.base, '/strong-etag', { enc: 'gzip' });
  assert.equal(strong.headers.etag, 'W/"strong-1"');
  assert.equal((await wire(mini.base, '/strong-etag', { enc: 'identity' })).headers.etag, '"strong-1"', 'untouched when not compressed');

  assert.equal((await wire(mini.base, '/vary', { enc: 'gzip' })).headers.vary, 'Cookie, Accept-Encoding');
});

test('a changed file is never served from an old compressed copy', async () => {
  const file = path.join(files, 'live.css');
  fs.writeFileSync(file, 'a { color: red }\n'.repeat(200));
  const one = await wire(mini.base, '/static/live.css', { enc: 'br' });
  assert.equal(one.plain.toString(), 'a { color: red }\n'.repeat(200));
  assert.equal((await wire(mini.base, '/static/live.css', { enc: 'br' })).body.length, one.body.length, 'the second time, the same copy');
  fs.writeFileSync(file, 'b { color: blue; margin: 1px }\n'.repeat(300));
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(file, later, later);
  const two = await wire(mini.base, '/static/live.css', { enc: 'br' });
  assert.equal(two.plain.toString(), 'b { color: blue; margin: 1px }\n'.repeat(300));
  assert.notEqual(two.headers.etag, one.headers.etag);
});

test('several requests at once for one file all get the whole, right file', async () => {
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => wire(mini.base, '/static/big.css', { enc: i % 2 ? 'gzip' : 'br' })));
  for (const r of all) assert.equal(r.plain.toString(), BIG);
});

// The real app.
test('the real app: style.css, the scripts and the pages leave compressed, the same bytes, with a right Content-Length', async () => {
  const style = fs.readFileSync(new URL('../public/style.css', import.meta.url));
  const id = await wire(real.base, '/static/style.css', { enc: 'identity' });
  assert.deepEqual(id.body, style);
  assert.equal(Number(id.headers['content-length']), style.length);
  for (const enc of ['gzip', 'br']) {
    const r = await wire(real.base, '/static/style.css', { enc });
    assert.equal(r.headers['content-encoding'], enc);
    assert.equal(Number(r.headers['content-length']), r.body.length);
    assert.ok(r.body.length < style.length / 3.5, `${enc}: ${r.body.length} of ${style.length}`);
    assert.deepEqual(r.plain, style);
  }
  for (const f of ['app.js', 'vetto-fx.js', 'theme.css', 'fonts.css']) {
    const r = await wire(real.base, `/static/${f}`, { enc: 'br' });
    assert.equal(r.headers['content-encoding'], 'br', f);
    assert.deepEqual(r.plain, fs.readFileSync(new URL(`../public/${f}`, import.meta.url)));
  }
  // TTF is compressed; woff2 and PNG are not.
  assert.equal((await wire(real.base, '/static/fonts/TikTokSans-Bold.ttf', { enc: 'br' })).headers['content-encoding'], 'br');
  assert.equal((await wire(real.base, '/static/fonts/NotoColorEmoji-COLRv1.woff2', { enc: 'br' })).headers['content-encoding'], undefined);
  assert.equal((await wire(real.base, '/static/feedme/app-icon.png', { enc: 'br' })).headers['content-encoding'], undefined);
  // A page (the login page is one), and the app's own 404 page.
  const page = await wire(real.base, '/login', { enc: 'identity' });
  const pageBr = await wire(real.base, '/login', { enc: 'gzip, br' });
  assert.equal(pageBr.headers['content-encoding'], 'br');
  assert.deepEqual(pageBr.plain, page.body);
  assert.match(pageBr.headers['content-type'], /^text\/html/);
  const missing = await wire(real.base, '/no-such-page', { enc: 'br' });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers['content-encoding'], 'br');
  assert.match(missing.plain.toString(), /<html|<!doctype/i);
});

test('the real app: a fetch() like the browser\'s (pages, JSON, CSS) gets the decoded text', async () => {
  const style = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.equal(await (await fetch(`${real.base}/static/style.css`)).text(), style);
  assert.equal(await (await fetch(`${real.base}/static/style.css`, { headers: { 'accept-encoding': 'gzip' } })).text(), style);
  assert.equal(await (await fetch(`${real.base}/static/style.css`, { headers: { 'accept-encoding': 'br' } })).text(), style);
  const login = await fetch(`${real.base}/login`, { headers: { 'accept-encoding': 'br' } });
  assert.equal(login.headers.get('content-encoding'), 'br');
  assert.match(await login.text(), /<form/);
  // A 304 for a page or file the browser already holds (a fetch() adds no-cache when it sends If-None-Match, so this one is by hand).
  const first = await wire(real.base, '/static/style.css?v=1', { enc: 'br' });
  assert.equal((await wire(real.base, '/static/style.css?v=1', { enc: 'br', headers: { 'if-none-match': first.headers.etag } })).status, 304);
});

test('ENGINE_COMPRESSION=off is the way back: nothing is compressed, the rest works as before', async () => {
  config.compression = false;
  const off = await listen(createApp());
  config.compression = true;
  try {
    const css = await wire(off.base, '/static/style.css?v=1', { enc: 'gzip, br' });
    assert.equal(css.headers['content-encoding'], undefined);
    assert.equal(css.headers.vary, undefined);
    assert.deepEqual(css.body, fs.readFileSync(new URL('../public/style.css', import.meta.url)));
    assert.equal((await wire(off.base, '/login', { enc: 'br' })).headers['content-encoding'], undefined);
  } finally { off.server.close(); }
});

test('cache: immutable for a file with ?v=, the old hour for one without, nothing longer than before for the rest', async () => {
  const withV = await wire(real.base, '/static/style.css?v=abc123', { enc: 'br' });
  assert.equal(withV.headers['cache-control'], 'public, max-age=31536000, immutable');
  assert.equal((await wire(real.base, '/static/app.js?v=abc123', { enc: 'gzip' })).headers['cache-control'], 'public, max-age=31536000, immutable');
  assert.equal((await wire(real.base, '/static/style.css', { enc: 'br' })).headers['cache-control'], 'public, max-age=3600');
  assert.equal((await wire(real.base, '/static/style.css?v=', { enc: 'br' })).headers['cache-control'], 'public, max-age=3600', 'an empty ?v= is no version');
  assert.equal((await wire(real.base, '/static/vendor/shaders/index.js', { enc: 'br' })).headers['cache-control'], 'public, max-age=86400');
  assert.equal((await wire(real.base, '/static/style.css?v=abc123', { enc: 'identity' })).headers['cache-control'], 'public, max-age=31536000, immutable', 'the same without compression');
  // The page itself is never cached longer than before.
  assert.equal((await wire(real.base, '/login', { enc: 'br' })).headers['cache-control'], undefined);
});

test('cache: a file edited after the server started keeps the short cache even with ?v= (the start time as version)', async () => {
  const app = express();
  app.use('/s', express.static(files, { maxAge: '1h', setHeaders: immutableWhenVersioned }));
  const s = await listen(app);
  try {
    fs.writeFileSync(path.join(files, 'old.css'), 'a{b:c}\n');
    const past = new Date(Date.now() - 3600 * 1000 * 24);
    fs.utimesSync(path.join(files, 'old.css'), past, past);
    fs.writeFileSync(path.join(files, 'edited.css'), 'a{b:c}\n');
    const future = new Date(Date.now() + 3600 * 1000);
    fs.utimesSync(path.join(files, 'edited.css'), future, future);
    assert.equal((await wire(s.base, '/s/old.css?v=1')).headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal((await wire(s.base, '/s/edited.css?v=1')).headers['cache-control'], 'public, max-age=3600');
    assert.equal((await wire(s.base, '/s/old.css')).headers['cache-control'], 'public, max-age=3600');
    assert.equal((await wire(s.base, '/s/old.css?v=1', { headers: { 'if-none-match': (await wire(s.base, '/s/old.css?v=1')).headers.etag } })).status, 304);
  } finally { s.server.close(); }
});
