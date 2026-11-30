// Where a brand's files live (multi-brand plan, PR3 "files in R2"; D2 one bucket, files under brands/<brand_id>/; 4.8
// "only one helper may build keys"). Every upload, character, render, final, static, carousel, radar pack and kit file
// of a brand is at DATA_DIR/brands/<id>/<kind>/<name>. In the container DATA_DIR/brands is the bucket's brands/ prefix
// (cloudflare/container/start.sh), so that path is the R2 key brands/<id>/<kind>/<name>.
// The brand id comes from the work's context (B()) or from a database row's brand_id, never from what a person typed.
// A name is a bare file name: a slash, a backslash, NUL, "." or ".." is refused, so another brand's folder is never
// reached. Machine files (clean downloads, Hypit build folders, swap-tmp, backups) stay outside this module.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { B } from './brand-context.js';

// The folder that holds one folder per brand.
export const BRANDS_DIR = path.join(DATA_DIR, 'brands');
// The shared uploads folder from before brand folders. Only the migration (scripts/brand-files-migrate.js) and brand 1's
// read fallback during the one-week window use it; nothing makes it or writes to it.
export const LEGACY_UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
// The kinds of file a brand owns, one folder each.
export const KINDS = ['uploads', 'characters', 'look', 'radar', 'thumbs', 'material'];

// A brand file that may not be reached: a bad kind, id or name. Routes answer 404.
export class BrandFileError extends Error {
  constructor(message) { super(message); this.name = 'BrandFileError'; this.status = 404; }
}

const checkId = id => { if (!Number.isInteger(id) || id <= 0) throw new BrandFileError(`Not a brand id: ${id}`); return id; };
const checkKind = kind => { if (!KINDS.includes(kind)) throw new BrandFileError(`Not a brand file kind: ${kind}`); return kind; };
const checkName = name => {
  const n = String(name ?? '');
  if (!n || n === '.' || n === '..' || /[/\\\0]/.test(n) || path.isAbsolute(n)) throw new BrandFileError('Not a file name.');
  return n;
};
const root = id => path.join(BRANDS_DIR, String(id));

// True only when absPath is inside this brand's folder.
export const owns = (absPath, id) => path.resolve(absPath).startsWith(root(id) + path.sep);

// The brand's folder of this kind, made when missing.
export function brandDir(kind, id = B()) {
  const dir = path.join(root(checkId(id)), checkKind(kind));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// The path of one file of the brand, for writing or reading. Throws BrandFileError on a name with a path in it.
export function brandFile(kind, name, id = B()) {
  const n = checkName(name);
  const file = path.join(brandDir(kind, id), n);
  if (!owns(file, id)) throw new BrandFileError('Not a file of this brand.');
  return file;
}

// brandFile for reading. During the one-week window after the migration, brand 1's upload that is not in its folder
// yet is read from the old shared folder (LEGACY_UPLOAD_DIR). Writes never go there.
export function brandFileForRead(kind, name, id = B()) {
  const file = brandFile(kind, name, id);
  if (kind === 'uploads' && id === 1 && !fs.existsSync(file)) {
    const old = path.join(LEGACY_UPLOAD_DIR, path.basename(file));
    if (fs.existsSync(old)) return old;
  }
  return file;
}

// The brand's uploads folder: renders, finals, statics, slides and every file a person uploads.
export const uploadDir = (id = B()) => brandDir('uploads', id);

// One file of the brand's creative material (lib/brand-material.js, 30 Nov 2026): unlike the other kinds it keeps the folders
// the team's skills know (system/characters/frank-mey/face.jpg), so its name is a relative path. Every part of it is
// checked like a name; the result stays inside brands/<id>/material/.
export function materialFile(rel, id = B()) {
  const parts = String(rel ?? '').split('/');
  if (!parts.length || parts.length > 8) throw new BrandFileError('Not a material path.');
  parts.forEach(p => { checkName(p); if (p.startsWith('.')) throw new BrandFileError('Not a material path.'); });
  const base = path.join(root(checkId(id)), 'material');
  const file = path.join(base, ...parts);
  if (!path.resolve(file).startsWith(base + path.sep) || !owns(file, id)) throw new BrandFileError('Not a file of this brand.');
  return file;
}

// The R2 key of a brand file: brands/<id>/<kind>/<name>.
export function keyOf(kind, name, id) {
  return ['brands', String(checkId(id)), checkKind(kind), checkName(name)].join('/');
}

// A multer destination: the signed-in brand's folder of this kind (the brand from the request, never from the form).
export const multerDest = (kind = 'uploads') => (req, file, cb) => {
  try { cb(null, brandDir(kind, req.brand?.id ?? B())); } catch (e) { cb(e); }
};
