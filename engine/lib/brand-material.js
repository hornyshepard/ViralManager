// A brand's creative material (30 Nov 2026): what the team's creative skills read (the Vetto plugin and MCP,
// github.com/hornyshepard/vetto-creative): character sheets, the approved references, props, the brand book, phone
// scenes, the design library. Not lib/material.js, which is the files sent in the adaptation chat. It lived only on
// one laptop; now each brand keeps its own in R2, under brands/<id>/material/<path> (lib/brand-files.js
// materialFile), with the paths the skills already use, so the MCP can
// mirror it into a folder on anyone's machine and the skills run there unchanged.
//   list(id)            → [{ path, size, updated }], the whole material of the brand, sorted by path
//   fileFor(rel, id)    → the file on disk (BrandFileError for a path outside the brand or the allowed folders)
//   save(rel, bytes)    → { path, size }; a new file or a new version of one (written aside, then moved in)
//   remove(rel)         → true when a file went
// Only these folders are kept (ROOTS), only media, data and text files (EXT), at most MAX_FILE each and MAX_TOTAL a brand.
import fs from 'node:fs';
import path from 'node:path';
import { B } from './brand-context.js';
import { brandDir, materialFile, BrandFileError } from './brand-files.js';

export const ROOTS = ['system/characters/', 'creative/persona/', 'creative/props/', 'creative/brand-book/', 'creative/phone-library/',
  'creative/studio/', 'research/design-feed/'];
export const EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'svg', 'mp4', 'mov', 'webm', 'mp3', 'wav', 'm4a',
  'json', 'jsonl', 'md', 'txt', 'csv', 'pdf', 'html', 'css', 'js', 'mjs', 'py', 'ttf', 'otf', 'woff', 'woff2', 'zip']);
export const MAX_FILE = 95 * 1024 * 1024;        // under Cloudflare's 100 MB request body
export const MAX_TOTAL = 3 * 1024 * 1024 * 1024; // 3 GB a brand

const allowed = rel => ROOTS.some(r => rel.startsWith(r)) && EXT.has(path.extname(rel).slice(1).toLowerCase());
const norm = rel => String(rel ?? '').trim().replace(/^\/+/, '');

export function fileFor(rel, id = B()) {
  const r = norm(rel);
  if (!allowed(r)) throw new BrandFileError(`Not a material path: it starts with one of ${ROOTS.join(', ')} and is a media, data or text file.`);
  return materialFile(r, id);
}

export function list(id = B()) {
  const base = brandDir('material', id);
  const out = [];
  const walk = dir => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.name.startsWith('.')) continue;
      const abs = path.join(dir, d.name);
      if (d.isDirectory()) walk(abs);
      else if (d.isFile()) {
        const rel = path.relative(base, abs).split(path.sep).join('/');
        if (!allowed(rel)) continue;
        const st = fs.statSync(abs);
        out.push({ path: rel, size: st.size, updated: st.mtime.toISOString() });
      }
    }
  };
  walk(base);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export function save(rel, bytes, id = B()) {
  const file = fileFor(rel, id);
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes ?? []);
  if (!buf.length) throw Object.assign(new Error('The file is empty.'), { status: 400 });
  if (buf.length > MAX_FILE) throw Object.assign(new Error(`A file is at most ${MAX_FILE / 1024 / 1024} MB.`), { status: 413 });
  const old = fs.existsSync(file) ? fs.statSync(file).size : 0;
  const total = list(id).reduce((n, f) => n + f.size, 0) - old + buf.length;
  if (total > MAX_TOTAL) throw Object.assign(new Error('The brand\'s material is full (3 GB).'), { status: 413 });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.part-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
  return { path: norm(rel), size: buf.length };
}

export function remove(rel, id = B()) {
  const file = fileFor(rel, id);
  if (!fs.existsSync(file)) return false;
  fs.unlinkSync(file);
  return true;
}
