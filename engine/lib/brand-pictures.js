// A picture the person keeps, saved with the brand: the "yes" picks of a piece made in Claude (the files of the piece) and
// the inspiration pictures the person gives (references). One shared place so the checks are the same: the type is read
// from the first bytes (never from the name or the type the sender says), at most 8 MB, and the stored name is made here
// (a prefix, 12 random hex, the extension of the sniffed type), so a name with a path in it never reaches the disk.
// The file is a brand file of kind "uploads" (lib/brand-files.js, R2 key brands/<id>/uploads/<name>); the brand shows it
// through GET /brand/pictures/<name> (routes/brand-files.js), which serves only names this module made.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { brandFile, brandFileForRead } from './brand-files.js';
import { B } from './brand-context.js';

export const PICTURE_MB = 8;
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const PREFIXES = ['pc', 'rf'];   // pc: a picture of a piece, rf: a reference picture
export const NAME = /^(pc|rf)-[0-9a-f]{12}\.(png|jpg|webp)$/;
export const urlOf = name => `/brand/pictures/${name}`;
export const nameOfUrl = url => (/^\/brand\/pictures\/([\w.-]+)$/.exec(String(url || '')) || [])[1] || null;
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

export function sniffPicture(buf) {
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Checks and keeps one picture of the signed-in brand. file: { name, buffer }. Returns { file, url, name, mime, bytes }.
export function savePicture(file, prefix) {
  if (!PREFIXES.includes(prefix)) throw new Error(`savePicture: prefix is one of ${PREFIXES.join(', ')}.`);
  const buf = file?.buffer;
  const shown = String(file?.name || 'picture').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) || 'picture';
  if (!buf || !buf.length) throw bad(`${shown}: the file is empty. Send a picture as file.`);
  if (buf.length > PICTURE_MB * 1024 * 1024) throw bad(`${shown}: a picture may be at most ${PICTURE_MB} MB.`, 413);
  const mime = sniffPicture(buf);
  if (!mime) throw bad(`${shown}: only pictures are kept here (PNG, JPG or WebP).`, 415);
  const name = `${prefix}-${crypto.randomBytes(6).toString('hex')}.${EXT[mime]}`;
  fs.writeFileSync(brandFile('uploads', name, B()), buf);
  return { file: name, url: urlOf(name), name: shown, mime, bytes: buf.length };
}

// The path of a picture of the signed-in brand, or null when the name is not one this module made or the file is gone.
export function picturePath(name) {
  if (!NAME.test(String(name || ''))) return null;
  const p = brandFileForRead('uploads', name, B());
  return fs.existsSync(p) ? p : null;
}
