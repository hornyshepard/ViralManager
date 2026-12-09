// The brand end clip on the Brand brain page (lib/end-clip.js): the team uploads its real clip of the app once, and a
// generated video plays it after its shots when its box is ticked. Anyone logged in may set it; a refused file is deleted at once.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { multerDest } from '../lib/brand-files.js';
import { one } from '../lib/db.js';
import { html, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as endClip from '../lib/end-clip.js';
import { probe } from '../lib/production.js';
import { brandCtx } from '../lib/brand-kit-store.js';

export const endClipRoutes = Router();
const uploadClip = multer({
  storage: multer.diskStorage({ destination: multerDest('uploads'), filename: (req, file, cb) => cb(null, `endclip-${crypto.randomBytes(12).toString('hex')}${endClip.extOf(file)}`) }),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => { const ok = Boolean(endClip.extOf(file)); if (!ok) req.clipRefused = true; cb(null, ok); },
});
const back = (res, msg, bad = false) => res.redirect(`/brand?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}#end-clip`);

// The card is for a brand with an app (capabilities.downloads or app_store), or one that already holds a clip.
export const endClipOn = () => { const cap = brandCtx().capabilities || {}; return Boolean(cap.downloads || cap.app_store || endClip.current()); };

export function endClipCard() {
  if (!endClipOn()) return '';
  const c = endClip.current();
  const by = c?.by ? one('SELECT name FROM users WHERE id = ?', c.by)?.name : null;
  return html`<section class="card" id="end-clip"><h2>Brand end clip</h2>
    <p class="small muted">2 to 4 seconds of the real ${brandCtx().core.name} app on a phone: a thumb moves through one key screen. Film it upright. A generated video plays it after its shots, under the end card, at no charge, when its box "Add the brand end clip" is ticked: by default for a branded piece. It is real footage, so the app can be seen; the AI shots never show a phone screen.</p>
    ${c ? html`<video class="kit" src="/brand/end-clip" width="${c.width}" height="${c.height}" controls playsinline preload="metadata"></video>
      <p class="small">${c.duration} s · ${c.width}×${c.height} · ${c.audio ? 'with its own sound' : 'no sound'}${by ? ` · uploaded by ${by}` : ''}${c.at ? ` · ${localTime(c.at)}` : ''}</p>`
    : html`<p class="muted">Not set yet.</p>`}
    <form method="post" action="/brand/end-clip" enctype="multipart/form-data" class="row">
      <label>${c ? 'Another clip' : 'The clip'}: mp4 or mov, vertical, ${endClip.LIMITS.min} to ${endClip.LIMITS.max} s <input type="file" name="clip" accept="video/mp4,video/quicktime,.mp4,.mov" required></label>
      <button class="primary">${c ? 'Replace the clip' : 'Use this clip'}</button></form>
    ${c ? html`<form method="post" action="/brand/end-clip/remove"><button class="link danger">Remove the clip</button></form>` : ''}
  </section>`;
}

endClipRoutes.get('/brand/end-clip', requireUser, (req, res) => {
  const c = endClip.current();
  if (!c) return res.status(404).end();
  res.sendFile(endClip.fileOf(c));
});

endClipRoutes.post('/brand/end-clip', requireUser, uploadClip.single('clip'), async (req, res) => {
  try {
    if (req.clipRefused) throw new Error('That file type is not accepted: use mp4 or mov.');
    if (!req.file) throw new Error('Choose the clip first.');
    const meta = await probe(req.file.path);
    const bad = endClip.issues(meta);
    if (bad.length) throw new Error(bad.join(' '));
    endClip.save(req.file.filename, meta, req.user.id);
    back(res, 'The brand end clip is saved. A generated video ends with it when its box is ticked.');
  } catch (e) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    back(res, e.message, true);
  }
});

endClipRoutes.post('/brand/end-clip/remove', requireUser, (req, res) => {
  endClip.remove();
  back(res, 'The brand end clip is removed.');
});
