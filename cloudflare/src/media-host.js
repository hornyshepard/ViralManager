// The public media host (media.vetto.world on dev, media-staging.vetto.world on staging): TikTok pulls slide images
// and Instagram pulls video from here, so they come straight from R2 behind a per-send token and never wake the container. The engine writes the manifests
// <PUB_PREFIX><brand_id>/uploads/pub/<public_id>.json = {v: 2, brand_id, token_sha256, expires_at, files: [basename]}
// next to the brand's slides (engine lib/brand-files.js). The brand in the URL picks the folder, and the manifest must
// name the same brand, so a URL never reads another brand's files.
// A send's files are .jpg slides or .mp4 video (Range supported: Instagram and TikTok read video in parts).
// Only /pub/, the TikTok signature and /legal/ (the engine's own pages) are answered; the rest of the host is a 404.

const SLIDE = /^\/pub\/([1-9]\d{0,9})\/(pub_[a-f0-9]{16,40})\/([0-9a-f]{64})\/(\d{1,2})\.(jpg|mp4)$/;
// The file named in the manifest must be of the kind the URL asks for.
const FILE_NAME = { jpg: /^[\w.-]+\.jpe?g$/, mp4: /^[\w.-]+\.mp4$/ };

async function sha256hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const notFound = () => new Response('Not found', { status: 404 });

// One byte range of `size` bytes from a Range header: {start, end} (end included), 'unsatisfiable', or null when there is
// no usable single range (none, malformed, or several: the whole file is then sent, as HTTP allows).
function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start, end;
  if (m[1] === '') { const n = Number(m[2]); if (n === 0) return 'unsatisfiable'; start = Math.max(0, size - n); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) return 'unsatisfiable';
  return { start, end };
}

// Video: the size first (head), then the whole file or just the range asked for.
async function video(env, request, key) {
  const head = await env.PUB_FILES.head(key);
  if (!head) return notFound();
  const size = head.size;
  const headers = { 'content-type': 'video/mp4', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
  const range = byteRange(request.headers.get('range'), size);
  if (range === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  const status = range ? 206 : 200;
  const length = range ? range.end - range.start + 1 : size;
  Object.assign(headers, { 'content-length': String(length) });
  if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`;
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  const object = await env.PUB_FILES.get(key, range ? { range: { offset: range.start, length } } : undefined);
  if (!object) return notFound();
  return new Response(object.body, { status, headers });
}

async function slide(env, request, brandId, id, token, n, ext) {
  const dir = `${env.PUB_PREFIX}${brandId}/uploads/`;
  const manifest = await env.PUB_FILES.get(`${dir}pub/${id}.json`);
  if (!manifest) return notFound();
  let m;
  try { m = JSON.parse(await manifest.text()); } catch { return notFound(); }
  if (!m || m.v !== 2 || m.brand_id !== Number(brandId) || !Array.isArray(m.files)) return notFound();
  if ((await sha256hex(token)) !== m.token_sha256) return notFound();
  if (!(Date.now() < Date.parse(m.expires_at))) return notFound();
  if (n >= m.files.length) return notFound();
  const name = m.files[n];
  if (typeof name !== 'string' || !FILE_NAME[ext].test(name)) return notFound();
  if (ext === 'mp4') return video(env, request, `${dir}${name}`);
  const object = await env.PUB_FILES.get(`${dir}${name}`);
  if (!object) return notFound();
  return new Response(object.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } });
}

export async function mediaHost(request, env, forward) {
  if (!env.PUB_FILES || !env.PUBLIC_MEDIA_HOST) return null;
  const url = new URL(request.url);
  if (url.hostname !== env.PUBLIC_MEDIA_HOST) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return notFound();
  const path = url.pathname;
  if (env.TIKTOK_PREFIX_SIG_PATH && path === env.TIKTOK_PREFIX_SIG_PATH) {
    return new Response(env.TIKTOK_PREFIX_SIG, { headers: { 'content-type': 'text/plain' } });
  }
  if (path.startsWith('/legal/')) {
    // Public pages: no session reaches the engine from this host, and none is set from it.
    const headers = new Headers(request.headers);
    for (const h of ['cookie', 'authorization', 'cf-access-jwt-assertion']) headers.delete(h);
    const r = await forward(new Request(request, { headers }));
    const out = new Response(r.body, r);
    out.headers.delete('set-cookie');
    return out;
  }
  const m = SLIDE.exec(path);
  if (m) {
    try { return await slide(env, request, m[1], m[2], m[3], Number(m[4]), m[5]); } catch { return notFound(); }
  }
  return notFound();
}
