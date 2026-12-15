// A brand's own logo and fonts (PR3 Task 14): an owner or editor uploads them on the brand book, one file per kind, into
// DATA_DIR/brands/<id>/look/ under a fixed name (lib/brandbook.js UPLOAD_NAMES). The kit names the file and says
// look.uploaded, so lib/brandbook.js reads the logo and fonts from there (its address is /brand/files/<file>).
// Only the current brand's folder is served, and a served file runs no script (an SVG can hold one).
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { B } from '../lib/brand-context.js';
import { requireUser } from '../lib/auth.js';
import { getBrandContext, saveKitGroup } from '../lib/brand-kit-store.js';
import { UPLOAD_NAMES } from '../lib/brandbook.js';
import { brandFileForRead, multerDest } from '../lib/brand-files.js';
import { picturePath } from '../lib/brand-pictures.js';

export const brandFilesRouter = Router();

const LOGO = ['.svg', '.png', '.jpg', '.webp'];
const FONT = ['.ttf', '.otf', '.woff', '.woff2'];
const FONT_KEYS = { 'font-display': 'display', 'font-reading': 'reading', 'font-reading-bold': 'reading_bold' };
const typesOf = kind => (FONT_KEYS[kind] ? FONT : LOGO);
const canEdit = m => Boolean(m && ['owner', 'editor'].includes(m.role));

const upload = multer({
  storage: multer.diskStorage({
    destination: multerDest('look'),
    filename: (req, file, cb) => cb(null, `${UPLOAD_NAMES[req.params.kind]}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => { const ok = typesOf(req.params.kind).includes(path.extname(file.originalname).toLowerCase()); if (!ok) req.refusedType = true; cb(null, ok); },
}).single('file');

brandFilesRouter.post('/brand/files/:kind', requireUser, (req, res, next) => {
  const kind = req.params.kind;
  if (!Object.hasOwn(UPLOAD_NAMES, kind)) return next();
  if (!canEdit(req.membership)) return res.status(403).send('Only a brand owner or editor can upload the logo and fonts.');
  const id = B();
  upload(req, res, err => {
    if (err) return res.status(400).send(err.code === 'LIMIT_FILE_SIZE' ? 'That file is over 2 MB.' : 'That upload did not work.');
    if (req.refusedType || !req.file) return res.status(400).send(`Upload a ${typesOf(kind).join(', ')} file.`);
    const look = getBrandContext(id).look;
    const name = req.file.filename;
    const font = FONT_KEYS[kind];
    const family = String(req.body?.family || '').trim();
    const kit = { ...look, uploaded: true };
    if (font) kit.fonts = { ...look.fonts, [font]: { family: family || look.fonts?.[font]?.family || (font === 'display' ? 'Brand display' : 'Brand reading'), file: name } };
    else kit.logo = { ...look.logo, ratio: look.logo?.ratio || 1, [kind === 'logo-face' ? 'face' : 'app_icon']: name };   // a first logo is taken as square until the kit says
    try { saveKitGroup(id, 'look', kit); }
    catch (e) { fs.rmSync(req.file.path, { force: true }); return res.status(400).send(e.message); }
    res.redirect(303, '/brand/book');
  });
});

// A picture the person kept (a piece's file, a reference; lib/brand-pictures.js): the signed-in brand's own, by the names that module made.
brandFilesRouter.get('/brand/pictures/:name', requireUser, (req, res) => {
  res.set({ 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600' });
  const file = picturePath(req.params.name);
  if (!file) return res.status(404).send('Page not found.');
  res.sendFile(path.basename(file), { root: path.dirname(file), dotfiles: 'deny' }, err => { if (err && !res.headersSent) res.status(404).send('Page not found.'); });
});

brandFilesRouter.get('/brand/files/:file', requireUser, (req, res) => {
  res.set({ 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff' });
  const file = brandFileForRead('look', path.basename(req.params.file));
  res.sendFile(path.basename(file), { root: path.dirname(file), dotfiles: 'deny' }, err => { if (err && !res.headersSent) res.status(404).send('Page not found.'); });
});
