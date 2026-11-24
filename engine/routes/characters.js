// Our characters (lib/characters.js): /characters lists them, /characters/<id> shows one sheet, its pictures (which ones
// reach a model) and the pieces made with it. The sheets are written by vetto-brand, and the owner approves the pictures
// there: nothing here changes them.
// "Put a character in" (lib/character-swap.js): /characters/put starts it (the source, who, one line), and the swap's own
// page, /characters/swaps/<id>, goes on: what Vetto understood, the route and "Make it · $X", the anchor picture to
// approve, then the result next to the original with its checks and its manifest, and the optional "Real background"
// (lib/real-background.js): the original street kept under him, with its cost before the click.
// What the pages look like is in routes/characters-view.js (vetto-design); the handlers, the guards and the money here.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { brandFileForRead, multerDest } from '../lib/brand-files.js';
import { all, json } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import { requireRole } from '../lib/brand-request.js';
import { spawn } from '../lib/jobs.js';
import * as characters from '../lib/characters.js';
import * as swap from '../lib/character-swap.js';
import * as production from '../lib/production.js';
import * as view from './characters-view.js';
import * as taste from '../lib/taste.js';
import { askWhy } from './taste.js';

export { swapPanel } from './characters-view.js';
export const charactersRouter = Router();
// The pieces made with a character: shot lists that cast it, and pieces made from a swap.
export function piecesWith(id) {
  return all(`SELECT id, title, kind, status, created_at FROM productions WHERE brand_id = ? AND (script LIKE ? OR character_id = ?) ORDER BY id DESC LIMIT 50`, B(), `%"character":"${id}"%`, id);
}
charactersRouter.get('/characters', requireUser, (req, res) => {
  res.send(view.listPage(req, characters.list(), piecesWith));
});

// ---------------------------------------------------------------- "Put a character in"
// Upload on the panel: a video or a photo, in the uploads under the swap's own name.
const MEDIA = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const uploadSource = multer({
  storage: multer.diskStorage({ destination: multerDest('uploads'), filename: (req, file, cb) => cb(null, `swap-upload-${crypto.randomBytes(12).toString('hex')}${MEDIA[file.mimetype] || ''}`) }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => { const ok = Boolean(MEDIA[file.mimetype]); if (!ok) req.refusedType = true; cb(null, ok); },
});
const parseSource = v => {
  const m = /^(radar|footage|piece):(\d+)$/.exec(String(v || ''));
  return m ? { kind: m[1], ref: Number(m[2]) } : String(v || '') === 'upload' ? { kind: 'upload' } : null;
};

charactersRouter.get('/characters/put', requireUser, (req, res) => {
  const source = parseSource(req.query.source);
  const info = source && source.kind !== 'upload' ? swap.sourceInfo(source.kind, source.ref) : null;
  res.send(view.putPage(req, { source: info ? source : null, info, from: String(req.query.from || '') }));
});

charactersRouter.post('/characters/put', requireUser, uploadSource.single('file'), (req, res) => {
  const source = parseSource(req.body.source);
  const back = source && source.kind !== 'upload' ? `/characters/put?source=${source.kind}:${source.ref}` : '/characters/put';
  try {
    if (req.refusedType) throw new Error('That file type is not accepted: use mp4, mov, webm, jpg, png or webp.');
    // "Not quite? Say what to change" on a result: a new try from the same source, the earlier line and the change.
    const before = String(req.body.before || '').trim();
    const prompt = before && String(req.body.prompt || '').trim() ? `${before}\nChange from the last try: ${String(req.body.prompt).trim()}` : req.body.prompt;
    const id = swap.create({ characterId: String(req.body.character || ''), source, file: req.file?.path || null, prompt,
      realPerson: req.body.real_person === '1', userId: req.user.id });
    spawn(swap.prepare(id));
    res.redirect(`/characters/swaps/${id}`);
  } catch (e) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    res.redirect(`${back}${back.includes('?') ? '&' : '?'}err=${encodeURIComponent(e.message)}`);
  }
});

// The video or picture a model fetches while its call runs (lib/character-swap.js hosted): a random name, gone after the call.
charactersRouter.get('/swap-tmp/:name', (req, res) => {
  if (!swap.TMP_NAME.test(req.params.name)) return res.status(404).send('Not found.');
  const file = path.join(swap.TMP_DIR, req.params.name);
  if (!fs.existsSync(file)) return res.status(404).send('Not found.');
  res.set('Cache-Control', 'no-store');
  res.sendFile(file, { dotfiles: 'allow' });
});

// A swap's files, by what they are. A video with cuts has an anchor picture for each part (?piece=0, 1, …).
const anchorFor = (s, q) => (q?.piece !== undefined ? swap.anchorsOf(s).find(a => a.k === Number(q.piece)) : json(s.anchor, null)) || {};
const FILES = { source: s => s.file, input: s => s.input, anchor: (s, q) => anchorFor(s, q).file, frame: (s, q) => anchorFor(s, q).frame, result: s => s.result,
  compare: s => s.compare, start: s => s.start_strip, real: s => swap.backgroundOf(s).result, 'real-compare': s => swap.backgroundOf(s).compare, sides: s => swap.backgroundOf(s).sides };
charactersRouter.get('/characters/swaps/:id/file/:what', requireUser, (req, res) => {
  const s = swap.get(req.params.id);
  if (!s) return res.status(404).send('Not found.');
  if (['manifest', 'real-manifest'].includes(req.params.what)) {
    const manifest = req.params.what === 'manifest' ? json(s.manifest, null) : swap.backgroundOf(s).manifest;
    if (!manifest) return res.status(404).send('Not found.');
    res.set('Content-Disposition', `attachment; filename="swap-${s.id}-${req.params.what}.json"`);
    return res.type('application/json').send(JSON.stringify(manifest, null, 2));
  }
  const name = FILES[req.params.what]?.(s, req.query);
  const file = name ? brandFileForRead('uploads', path.basename(name)) : null;
  if (!file || !fs.existsSync(file)) return res.status(404).send('Not found.');
  if (req.query.download) res.set('Content-Disposition', `attachment; filename="${characters.get(s.character_id)?.id || 'character'}-${s.id}${path.extname(file)}"`);
  res.sendFile(file, { dotfiles: 'allow' });
});

charactersRouter.get('/characters/swaps/:id', requireUser, (req, res, next) => {
  const s = swap.get(req.params.id);
  if (!s) return next();
  // A video finished before the real background existed: its free camera check, once.
  if (s.status === 'done' && s.media === 'video' && !swap.backgroundOf(s).check && !swap.checkingCamera(s.id)) spawn(swap.checkCamera(s.id));
  res.send(view.swapPage(req, s));
});
const backTo = (res, id, msg, bad = false, hash = '') => res.redirect(`/characters/swaps/${id}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${hash}`);
const act = fn => (req, res) => {
  const id = Number(req.params.id);
  try { const msg = fn(id, req); backTo(res, id, msg); } catch (e) { backTo(res, id, e.message, true); }
};
const confirmed = req => { if (req.body?.confirm !== '1') throw new Error('Tick the box to approve the spend.'); };

charactersRouter.post('/characters/swaps/:id/route', requireUser, act((id, req) => {
  const route = swap.setRoute(id, { realPerson: req.body.real_person === '1', prefer: swap.PRUNA_CHOICES.includes(req.body.prefer) ? req.body.prefer : null });
  return `Route: ${swap.ROUTES[route].label}. The cost is updated.`;
}));
charactersRouter.post('/characters/swaps/:id/rewrite', requireUser, act((id, req) => {
  const s = swap.get(id);
  if (!s || ['preparing', 'running', 'anchor'].includes(s.status)) throw new Error('Wait for it to finish first.');
  spawn(swap.prepare(id, { prompt: req.body.prompt }));
  return 'Claude is writing the instructions again.';
}));
charactersRouter.post('/characters/swaps/:id/make', requireUser, requireRole('owner'), requireOwnLogin, act((id, req) => {
  confirmed(req);
  spawn(swap.make(id, req.user.id));
  return 'Making it. The page updates by itself.';
}));
charactersRouter.post('/characters/swaps/:id/anchor', requireUser, requireRole('owner'), requireOwnLogin, act((id, req) => {
  confirmed(req);
  spawn(swap.approveAnchor(id, req.user.id));
  return 'Making the video from the anchor picture. The page updates by itself.';
}));
// "Not him? A new first frame" is a no to the picture on the page (lib/taste.js): the page asks "Why? (optional)".
charactersRouter.post('/characters/swaps/:id/anchor/redo', requireUser, requireRole('owner'), requireOwnLogin, (req, res) => {
  const id = Number(req.params.id);
  try {
    confirmed(req);
    const piece = req.body.piece ?? null;
    spawn(swap.redoAnchor(id, req.user.id, { piece }));
    const s = swap.get(id);
    const part = piece !== null && piece !== '' ? ` (part ${Number(piece) + 1})` : '';
    const why = taste.record({ kind: 'character_frame', refId: id, userId: req.user.id,
      what: `${characters.get(s.character_id)?.name || 'Our character'}${part}${s.source_title ? `, in "${s.source_title}"` : ''}` });
    res.redirect(askWhy(`/characters/swaps/${id}?ok=${encodeURIComponent('Making a new anchor picture.')}`, why));
  } catch (e) { backTo(res, id, e.message, true); }
});
charactersRouter.post('/characters/swaps/:id/background', requireUser, requireRole('owner'), requireOwnLogin, act((id, req) => {
  confirmed(req);
  spawn(swap.makeBackground(id, req.user.id));
  return 'Keeping the real background. The page updates by itself.';
}));
charactersRouter.post('/characters/swaps/:id/piece', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const pid = await swap.makePiece(id, req.user.id, { version: req.body?.version === 'real' ? 'real' : 'model' });
    spawn(production.runUpload(pid));
    res.redirect(`/productions/${pid}?ok=${encodeURIComponent('A piece from it: Claude is writing the words, then it renders. It is marked AI.')}`);
  } catch (e) { backTo(res, id, e.message, true); }
});

charactersRouter.get('/characters/:id', requireUser, (req, res, next) => {
  const c = characters.get(req.params.id);
  if (!c) return next();
  res.send(view.sheetPage(req, c, piecesWith(c.id)));
});

// A character's face, small, for the round pictures next to his name (lib/html.js face): his approved face picture.
charactersRouter.get('/characters/:id/face', requireUser, (req, res) => {
  const c = characters.get(req.params.id);
  const r = c ? view.cover(c) : null;
  if (!r) return res.status(404).send('Not found.');
  return view.sendPicture(req, res, path.join(c.folder, r.file));
});

// One of a character's pictures, only when its sheet lists it.
charactersRouter.get('/characters/:id/pictures/:file', requireUser, (req, res) => {
  const file = characters.refFile(req.params.id, req.params.file);
  if (!file) return res.status(404).send('Not found.');
  // The checkout may sit under a dot folder (a worktree in .claude/): the file itself was checked against the sheet.
  // ?w= sends a smaller copy (routes/characters-view.js).
  return view.sendPicture(req, res, file);
});
