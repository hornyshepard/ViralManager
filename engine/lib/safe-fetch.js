// One web page a person sends in the talk, read by the server (research/start-chat/PLAN.md §1.2, build step 3,
// 10 Dec 2026): http(s) only, never a private or local address (C74: the engine's own port, the cloud's metadata
// address, the office network), at most 5 MB, 15 s, one page (no crawl), text only (D6: no screenshot), no cookies, no
// login, a plain user agent that names Vetto. Free: no model.
// The address is checked where the connection is made (the lookup of every hop, redirects too), so a name that points
// at a private address, or changes to one after the first look, is refused as well.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns';

export const PAGE_MB = 5;
export const PAGE_MS = 15000;
export const TEXT_MAX = 40000;     // characters of a page's text kept for Claude (~10,000 tokens)
const HOPS = 3;                    // redirects followed
const AGENT = 'Vetto/1.0 (reads one page a person sent; no crawl)';

const blocked = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) blocked.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2001:db8::', 32]]) blocked.addSubnet(a, n, 'ipv6');
// Tests only: they serve a page from this machine. Never set from the environment or a request.
export const testing = { allowLoopback: false };

export class FetchRefused extends Error { constructor(m) { super(m); this.status = 400; this.refused = true; } }
const REFUSED = 'Vetto does not read local or private addresses: send the page\'s public link.';

export function privateAddress(ip) {
  let addr = String(ip || '').replace(/^\[|\]$/g, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  if (mapped) addr = mapped[1];
  const type = net.isIP(addr);
  if (!type) return true;
  if (testing.allowLoopback && (addr === '127.0.0.1' || addr === '::1')) return false;
  return blocked.check(addr, type === 6 ? 'ipv6' : 'ipv4');
}
// The link a person typed, checked before anything is fetched: http(s), a host, no user:password, no private address
// written out. Returns the URL, or throws FetchRefused with the reason in plain words.
export function checkUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new FetchRefused('That is not a link Vetto can read: send a link that starts with https://.'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new FetchRefused('Vetto reads only http and https links.');
  if (u.username || u.password) throw new FetchRefused('Send the link without a name and password in it.');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new FetchRefused(REFUSED);
  if (net.isIP(host) && privateAddress(host)) throw new FetchRefused(REFUSED);
  return u;
}
// The lookup each connection uses: every address the name gives must be public.
function safeLookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    const bad = list.find(x => privateAddress(x.address));
    if (bad) return cb(new FetchRefused(REFUSED));
    if (opts?.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

function once(u, signal) {
  return new Promise((resolve, reject) => {
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && privateAddress(host)) return reject(new FetchRefused(REFUSED));
    const req = (u.protocol === 'https:' ? https : http).request(u, { method: 'GET', lookup: safeLookup, signal,
      headers: { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,text/plain;q=0.5', 'accept-encoding': 'identity' } }, res => {
      const type = String(res.headers['content-type'] || '');
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve({ redirect: new URL(res.headers.location, u) }); }
      if (res.statusCode >= 400) { res.resume(); return reject(new Error(`the site answered ${res.statusCode}`)); }
      if (type && !/text\/html|application\/xhtml|text\/plain/i.test(type)) { res.resume(); return reject(new Error(`it is not a web page (${type.split(';')[0]})`)); }
      if (Number(res.headers['content-length']) > PAGE_MB * 1048576) { res.resume(); return reject(new Error(`the page is over ${PAGE_MB} MB`)); }
      const chunks = [];
      let size = 0;
      res.on('data', c => { size += c.length; if (size > PAGE_MB * 1048576) { req.destroy(new Error(`the page is over ${PAGE_MB} MB`)); return; } chunks.push(c); });
      res.on('end', () => resolve({ body: Buffer.concat(chunks).toString('utf8'), type, status: res.statusCode }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

// One file as bytes (a picture), for lib/scan-view.js: the same address rules as a page (checkUrl, and the lookup of the
// connection refuses private addresses), no redirect followed (a 3xx is answered as is), and reading stops at maxBytes
// while it streams. Answers { status, ok, body }; throws FetchRefused, or an Error with tooBig when the file is over maxBytes.
export function fetchBytes(raw, { maxBytes, ms = 8000 } = {}) {
  const u = checkUrl(raw);
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).request(u, { method: 'GET', lookup: safeLookup, signal: AbortSignal.timeout(ms),
      headers: { 'user-agent': AGENT, accept: 'image/*', 'accept-encoding': 'identity' } }, res => {
      const tooBig = () => Object.assign(new Error('the file is too big'), { tooBig: true });
      if (res.statusCode !== 200) { res.resume(); return resolve({ status: res.statusCode, ok: false, body: null }); }
      if (Number(res.headers['content-length']) > maxBytes) { res.resume(); return reject(tooBig()); }
      const chunks = [];
      let size = 0;
      res.on('data', c => { size += c.length; if (size > maxBytes) { req.destroy(tooBig()); return; } chunks.push(c); });
      res.on('end', () => resolve({ status: 200, ok: true, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', e => reject(e?.cause instanceof FetchRefused ? e.cause : e));
    req.end();
  });
}

// Fetch one page: { url (where it ended), body }. Throws FetchRefused for an address Vetto never reads, an Error with
// the reason for the rest (no answer, too big, not a page).
export async function fetchPage(raw) {
  let u = checkUrl(raw);
  const signal = AbortSignal.timeout(PAGE_MS);
  try {
    for (let hop = 0; hop <= HOPS; hop++) {
      const r = await once(u, signal);
      if (!r.redirect) return { url: u.href, body: r.body };
      u = checkUrl(r.redirect.href);
    }
  } catch (e) {
    if (e instanceof FetchRefused || e?.cause instanceof FetchRefused) throw e instanceof FetchRefused ? e : e.cause;
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error(`the site did not answer in ${PAGE_MS / 1000} s`);
    if (e?.code === 'ENOTFOUND') throw new Error('no site answers at that address');
    throw e;
  }
  throw new Error('the page sends Vetto on too many times');
}

// ---------------------------------------------------------------- what a page says, free
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unhtml = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));
const squeeze = s => String(s || '').replace(/\s+/g, ' ').trim();
const attr = (tag, name) => unhtml(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find(x => x !== undefined) || '');
function meta(html, key) {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const t = m[0];
    if ([attr(t, 'name'), attr(t, 'property')].some(v => v.toLowerCase() === key)) return squeeze(attr(t, 'content')) || null;
  }
  return null;
}
// The page's title, its descriptions, its Open Graph picture, its words (scripts and styles left out), and the colours and
// fonts its own CSS names (in the page; no other file is fetched).
export function readPage(html, url) {
  const s = String(html || '');
  const css = [...s.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n') + '\n' + [...s.matchAll(/\bstyle\s*=\s*"([^"]*)"/gi)].map(m => m[1]).join(';');
  const count = list => [...list.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([x]) => x);
  const hex = h => (h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h).toLowerCase();
  const colours = count([...css.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map(m => hex(m[0]))).slice(0, 8);
  const fonts = count([...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)].map(m => squeeze(m[1].split(',')[0]).replace(/^["']|["']$/g, ''))
    .concat([...s.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"'&:]+)/gi)].map(m => decodeURIComponent(m[1]).replace(/\+/g, ' ')))
    .filter(f => f && !/^(inherit|initial|sans-serif|serif|monospace|system-ui|var\()/i.test(f))).slice(0, 5);
  const body = s.replace(/<(script|style|noscript|svg|template|iframe|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|section|article|header|footer|tr|br)\s*>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  const text = unhtml(body).split('\n').map(squeeze).filter(Boolean).join('\n');
  const image = meta(s, 'og:image');
  let imageUrl = null;
  try { imageUrl = image ? new URL(image, url).href : null; } catch { imageUrl = null; }
  return { title: squeeze(unhtml(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(s)?.[1] || '')) || meta(s, 'og:title'), description: meta(s, 'description') || meta(s, 'og:description'),
    image: imageUrl, colours, fonts, text: text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX)}\n[cut here: the rest of the page was not sent]` : text, chars: text.length };
}
