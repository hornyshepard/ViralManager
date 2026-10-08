// Compression for everything the server sends in one piece (pages, JSON, CSS, JS, SVG, TTF), with Node's own zlib: no package.
// Brotli when the browser asks for it, else gzip. Never touched: video, audio, pictures and woff2 (already compressed),
// answers to a Range request or with a Content-Range (video seeking stays exactly as it was), HEAD, 304 and other bodiless
// answers, bodies under 1 KB, anything already encoded or marked no-transform, and any answer that is written piece by
// piece without a known length (a stream is never buffered, so SSE or a download in flight is unchanged).
//
// How: the first write/end of a response decides. If it qualifies, the whole body (known size, at most MAX_BYTES) is
// collected, compressed off the main thread and sent with a correct Content-Length, Content-Encoding and Vary. Otherwise
// the response goes through untouched. ETag, Last-Modified and 304 are left as the route or `send` made them: the ETag is
// weak (W/"..."), which is valid for every encoding of the same file, so a 304 works whichever encoding asked.
//
// Files under /static are compressed once per version (path + ETag + encoding), at the best quality, and kept in memory
// (at most CACHE_BYTES): a CSS file costs 136 ms of CPU once, then nothing. Pages are different on every request and
// are compressed fast, each time.
import zlib from 'node:zlib';
import { promisify } from 'node:util';

export const THRESHOLD = 1024;           // below this the headers cost more than the bytes saved
const MAX_BYTES = 8 * 1024 * 1024;       // a larger body is streamed as it is
const CACHE_BYTES = 48 * 1024 * 1024;
const CACHE_PREFIX = '/static/';

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);
const C = zlib.constants;

// Types worth compressing. woff2, woff, png, jpeg, webp, gif, avif, mp4, mp3, zip and pdf are not on the list.
const TYPES = new Set([
  'application/json', 'application/javascript', 'application/ecmascript', 'application/xml', 'application/manifest+json',
  'application/wasm', 'application/x-ndjson', 'application/xhtml+xml', 'application/rss+xml', 'application/atom+xml',
  'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/bmp',
  'font/ttf', 'font/otf', 'application/x-font-ttf', 'application/x-font-opentype', 'application/vnd.ms-fontobject',
]);
export function compressibleType(contentType) {
  const type = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!type) return false;
  if (type === 'text/event-stream') return false;
  return type.startsWith('text/') || TYPES.has(type) || /^application\/[\w.-]+\+(?:json|xml)$/.test(type);
}
const isFont = contentType => /^(?:font\/|application\/(?:x-font|vnd\.ms-fontobject))/i.test(String(contentType || ''));

// The encoding to use from an Accept-Encoding header: 'br', 'gzip' or null. The browser's own preference (q) wins; a tie goes to br.
export function pickEncoding(header) {
  if (!header) return null;
  const q = {};
  for (const part of String(header).split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    if (!name.trim()) continue;
    let weight = 1;
    for (const p of params) { const m = /^\s*q\s*=\s*([\d.]+)\s*$/.exec(p); if (m) weight = Number(m[1]); }
    q[name.trim()] = Number.isFinite(weight) ? weight : 0;
  }
  const weight = enc => (enc in q ? q[enc] : '*' in q ? q['*'] : 0);
  const br = weight('br'), gz = Math.max(weight('gzip'), weight('x-gzip'));
  if (br > 0 && br >= gz) return 'br';
  if (gz > 0) return 'gzip';
  return null;
}

const addVary = (res, field) => {
  const now = String(res.getHeader('Vary') || '');
  if (now.trim() === '*' || now.toLowerCase().split(',').some(v => v.trim() === field.toLowerCase())) return;
  res.setHeader('Vary', now ? `${now}, ${field}` : field);
};

// A pages answer is compressed fast (brotli 5 is smaller than gzip 6 and about as quick); a file kept in the cache gets the best.
function compress(buf, enc, contentType, best) {
  if (enc === 'br') {
    return brotliAsync(buf, { params: {
      [C.BROTLI_PARAM_QUALITY]: best ? (buf.length > 128 * 1024 ? 9 : 11) : 5,
      [C.BROTLI_PARAM_MODE]: isFont(contentType) ? C.BROTLI_MODE_FONT : C.BROTLI_MODE_TEXT,
      [C.BROTLI_PARAM_SIZE_HINT]: buf.length,
    } });
  }
  return gzipAsync(buf, { level: best ? 9 : 6 });
}

// Compressed copies of files, by path + ETag + encoding. A changed file has a new ETag, so a stale copy is never sent. Oldest out first.
class Cache {
  constructor(max) { this.max = max; this.bytes = 0; this.map = new Map(); }
  get(key) { const e = this.map.get(key); if (e) { this.map.delete(key); this.map.set(key, e); } return e?.promise; }
  set(key, promise) {
    const entry = { promise, size: 0 };
    this.map.set(key, entry);
    promise.then(buf => {
      if (this.map.get(key) !== entry) return;
      entry.size = buf.length; this.bytes += buf.length;
      for (const [k, e] of this.map) { if (this.bytes <= this.max) break; if (k === key) continue; this.map.delete(k); this.bytes -= e.size; }
    }, () => { if (this.map.get(key) === entry) this.map.delete(key); });
    return promise;
  }
}

export function compression({ threshold = THRESHOLD, maxBytes = MAX_BYTES, cacheBytes = CACHE_BYTES } = {}) {
  const cache = new Cache(cacheBytes);
  return function compressResponses(req, res, next) {
    const wanted = pickEncoding(req.headers['accept-encoding']);
    const origWrite = res.write, origEnd = res.end;
    let mode = null;            // null = not decided yet; 'pass' = untouched; 'buffer' = collect, then compress
    const chunks = [];

    const toBuffer = (chunk, enc) => (Buffer.isBuffer(chunk) ? chunk : typeof chunk === 'string' ? Buffer.from(chunk, enc && enc !== 'buffer' ? enc : 'utf8') : Buffer.from(chunk));

    // Called on the first write or end, before any header has gone out. `ending` is the body when end() comes first.
    function decide(ending) {
      if (res.headersSent) return 'pass';
      const contentType = res.getHeader('Content-Type');
      if (!compressibleType(contentType)) return 'pass';
      addVary(res, 'Accept-Encoding');  // even when this answer is sent as it is, a cache must know the other one exists
      const status = res.statusCode;
      if (!wanted || req.method === 'HEAD') return 'pass';
      if (status < 200 || status === 204 || status === 205 || status === 206 || status === 304) return 'pass';
      if (res.getHeader('Content-Encoding') || res.getHeader('Content-Range') || req.headers.range) return 'pass';
      if (/no-transform/i.test(String(res.getHeader('Cache-Control') || ''))) return 'pass';
      let length = Number(res.getHeader('Content-Length'));
      if (!Number.isFinite(length)) {
        if (ending === undefined) return 'pass';  // written piece by piece with no length: a stream
        length = ending ? toBuffer(ending).length : 0;
      }
      return length >= threshold && length <= maxBytes ? 'buffer' : 'pass';
    }

    res.write = function write(chunk, encoding, cb) {
      if (mode === null) mode = decide(undefined);
      if (mode === 'pass') return origWrite.apply(this, arguments);
      if (typeof encoding === 'function') { cb = encoding; encoding = undefined; }
      if (chunk != null && chunk.length !== 0) chunks.push(toBuffer(chunk, encoding));
      if (typeof cb === 'function') process.nextTick(cb);
      return true;
    };

    res.end = function end(chunk, encoding, cb) {
      if (typeof chunk === 'function') { cb = chunk; chunk = undefined; encoding = undefined; }
      else if (typeof encoding === 'function') { cb = encoding; encoding = undefined; }
      if (mode === 'sending') return this;  // a second end() while the first is still being compressed
      if (mode === null) mode = decide(chunk == null ? '' : chunk);
      if (mode === 'pass') return origEnd.apply(this, arguments);
      if (chunk != null && chunk.length !== 0) chunks.push(toBuffer(chunk, encoding));
      mode = 'sending';
      send(cb);
      return this;
    };

    async function send(cb) {
      const body = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
      const contentType = res.getHeader('Content-Type');
      let out = null;
      try {
        const etag = String(res.getHeader('ETag') || '');
        // originalUrl, not path: inside app.use('/static', ...) Express has cut the mount off req.url.
        const where = (req.originalUrl || req.url).split('?')[0];
        if (where.startsWith(CACHE_PREFIX) && res.statusCode === 200 && etag) {
          const key = `${wanted}|${where}|${etag}`;
          out = await (cache.get(key) || cache.set(key, compress(body, wanted, contentType, true)));
        } else {
          out = await compress(body, wanted, contentType, false);
        }
      } catch { out = null; }
      if (res.destroyed || res.writableEnded) return;
      if (out && out.length < body.length) {
        res.setHeader('Content-Encoding', wanted);
        res.setHeader('Content-Length', out.length);
        res.removeHeader('Accept-Ranges');  // a byte range of the compressed form is not served
        const etag = res.getHeader('ETag');
        if (etag && !String(etag).startsWith('W/')) res.setHeader('ETag', `W/${etag}`);  // the bytes differ, so it can only be a weak validator
        origEnd.call(res, out, cb);
      } else {
        res.setHeader('Content-Length', body.length);
        origEnd.call(res, body, cb);
      }
    }
    next();
  };
}
