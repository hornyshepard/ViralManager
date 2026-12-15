// A scan in pieces for the API and the MCP (break #10, Dec 2026: a paid scan of 125 posts was one 158 KB answer that
// Claude Code refused, so Claude never saw a post). The default answer is the summary and an outline of parts; one part
// is opened with part and page; the feed's pictures come only when asked, as small JPEGs. The whole bundle stays inside
// the engine (the Core page and the writer read it from lib/brand-scan.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { brandFile } from './brand-files.js';
import { fetchBytes } from './safe-fetch.js';

export const PAGE_SIZE = 20;      // items on one page of a part
export const MAX_IMAGES = 12;     // pictures of the feed in one answer
export const IMAGE_SIDE = 360;    // long side of a picture, in pixels
const cut = (v, n) => { const t = String(v ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// The parts of a bundle, by name. Only parts with something in them.
function partsOf(b) {
  const content = b?.content || [];
  const isAd = c => c.kind === 'ad' || /_ads$/.test(c.platform);
  const parts = {
    channels: b?.scorecard || [],
    website: b?.target || b?.identity || b?.discovered ? [{ target: b.target, identity: { ...b.identity, founders: undefined, logo: undefined }, discovered: b.discovered }] : [],
    founders: b?.identity?.founders || [],
    ads: content.filter(isAd),
  };
  for (const p of [...new Set(content.filter(c => !isAd(c)).map(c => c.platform))].sort()) parts[p] = content.filter(c => c.platform === p && !isAd(c));
  parts.evidence = b?.evidence || [];
  parts.unknowns = b?.unknowns || [];
  return Object.fromEntries(Object.entries(parts).filter(([, rows]) => rows.length));
}
const isContent = rows => rows.length > 0 && rows.every(r => r && r.platform);
const newestFirst = rows => [...rows].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

// One item as Claude reads it: short, with no picture or video address.
function row(r, name) {
  if (isContentRow(r)) {
    return { url: r.url, platform: r.platform, kind: r.kind, status: r.status, author: r.author, date: r.date, title: cut(r.title, 200) || undefined, text: cut(r.text, 300) || undefined,
      metrics: r.metrics, tags: r.tags?.length ? r.tags : undefined };
  }
  if (name === 'evidence') return { id: r.id, source: r.source, kind: r.kind, title: cut(r.title, 200), url: r.url, data: cut(JSON.stringify(r.data ?? null), 700) };
  if (name === 'unknowns') return typeof r === 'string' ? cut(r, 300) : { ...r, detail: cut(r.detail, 300) };
  return r;
}
const isContentRow = r => Boolean(r && r.platform && r.url);

// What a scan is made of: each part with how many items it has, and where the pictures can be asked.
export function outline(b) {
  return Object.fromEntries(Object.entries(partsOf(b)).map(([name, rows]) => [name,
    { items: rows.length, ...(isContent(rows) && rows.some(r => r.thumb || r.thumb_key) ? { pictures: 'part with images: true' } : {}) }]));
}

// One page of one part, newest first for posts. null when the scan has no such part.
export function part(b, name, page = 1) {
  const rows = partsOf(b)[name];
  if (!rows) return null;
  const pages = Math.ceil(rows.length / PAGE_SIZE);
  const n = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages);
  const ordered = isContent(rows) ? newestFirst(rows) : rows;
  return { part: name, page: n, pages, items_total: rows.length, items: ordered.slice((n - 1) * PAGE_SIZE, n * PAGE_SIZE).map(r => row(r, name)),
    ...(n < pages ? { next: `page ${n + 1}` } : {}) };
}

function shrink(file) {
  const scale = `scale='min(${IMAGE_SIDE},iw)':'min(${IMAGE_SIDE},ih)':force_original_aspect_ratio=decrease`;
  return new Promise(resolve => execFile('ffmpeg', ['-v', 'error', '-i', file, '-vf', scale, '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', '-q:v', '5', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: 5 * 1024 * 1024, timeout: 20000 }, (err, out) => resolve(err || !out?.length ? null : out)));
}
// The one guard for an address is lib/safe-fetch.js (a private address is refused where the connection is made); here only https.
const PICTURE_MAX = 8 * 1024 * 1024;
const realGetter = async u => { const r = await fetchBytes(u, { maxBytes: PICTURE_MAX, ms: 8000 }); return { ok: r.ok, status: r.status, arrayBuffer: async () => r.body }; };
let getter = realGetter;
export const setFetcher = fn => { getter = fn || realGetter; };

// The picture at an address as bytes, or why not: https only, never a private address, no redirect, a timeout, a size cap read while it streams.
export async function fetchPicture(url) {
  if (!/^https:\/\//i.test(String(url))) return { why: 'the picture address is not allowed' };
  try {
    const res = await getter(url);
    if (!res.ok) return { why: `the picture address answered ${res.status} (it has probably expired)` };
    const raw = Buffer.from(await res.arrayBuffer());
    if (raw.length > PICTURE_MAX) return { why: 'the picture is too big' };
    return { raw };
  } catch (e) {
    if (e?.refused) return { why: 'the picture address is not allowed' };
    if (e?.tooBig) return { why: 'the picture is too big' };
    return { why: `the picture could not be fetched (${cut(e.message, 80)})` };
  }
}
// The small JPEG of a picture's bytes, or null when it cannot be opened.
export async function smallPicture(raw) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-pic-'));
  try { const file = path.join(tmp, 'in'); fs.writeFileSync(file, raw); return await shrink(file); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
// The copy kept in the brand's files (lib/brand-scan.js), key brands/<id>/thumbs/<name>; null when there is none.
export function storedPicture(key, brandId) {
  const m = /^brands\/(\d+)\/thumbs\/([^/]+)$/.exec(String(key || ''));
  if (!m || Number(m[1]) !== Number(brandId)) return null;
  try { const file = brandFile('thumbs', m[2], Number(brandId)); return fs.existsSync(file) ? fs.readFileSync(file) : null; } catch { return null; }
}

// The newest MAX_IMAGES posts of a part as small pictures with their caption, type, date and likes. The copy kept when the
// scan finished comes first; else the address in the scan. A picture that cannot be had (an Instagram address that expired,
// a refused host) is listed as missing with its reason, never skipped silently.
export async function images(b, name, brandId) {
  const rows = partsOf(b)[name];
  if (!rows || !isContent(rows)) return null;
  const posts = newestFirst(rows).filter(r => r.thumb || r.thumb_key).slice(0, MAX_IMAGES);
  const out = [], missing = [];
  for (const r of posts) {
    const info = { url: r.url, kind: r.kind, date: r.date, likes: r.metrics?.likes ?? null, views: r.metrics?.views ?? null, caption: cut(r.text || r.title, 200) };
    const kept = r.thumb_key ? storedPicture(r.thumb_key, brandId) : null;
    if (kept) { out.push({ ...info, mimeType: 'image/jpeg', data: kept.toString('base64') }); continue; }
    if (!r.thumb) { missing.push({ url: r.url, why: 'the kept copy of the picture is gone and the scan has no address' }); continue; }
    const got = await fetchPicture(r.thumb);
    if (!got.raw) { missing.push({ url: r.url, why: got.why }); continue; }
    const small = await smallPicture(got.raw);
    if (!small) { missing.push({ url: r.url, why: 'the picture could not be opened' }); continue; }
    out.push({ ...info, mimeType: 'image/jpeg', data: small.toString('base64') });
  }
  return { images: out, missing, no_picture_saved: rows.filter(r => !r.thumb && !r.thumb_key).length };
}
