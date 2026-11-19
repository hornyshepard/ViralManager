// Footage (lib/footage.js): the team's raw clips, sent from a phone, wait here to be edited. Sending is free:
// no Radar save, no Claude. Anyone logged in may send, with the shared password too, since nothing is spent. The
// Shortcut sends from the Photos share sheet with the person's token (POST /api/footage), one clip per request.
// Mounted by the Radar's router (routes/radar.js): the Radar is the way in, for saves and for the team's own footage.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../lib/config.js';
import { brandFileForRead, multerDest } from '../lib/brand-files.js';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { requireUser, bearerUser, ownToken } from '../lib/auth.js';
import { atLeast } from '../lib/brand-request.js';
import { limit } from '../lib/ratelimit.js';
import { spawn } from '../lib/jobs.js';
import * as footage from '../lib/footage.js';
import * as production from '../lib/production.js';
import { brandingSelect, statusPill } from './productions.js';
import { accountFields, pickedAccount, accountLine } from './account-plans.js';
import * as plans from '../lib/account-plans.js';

export const footageRouter = Router();

const upload = multer({
  storage: multer.diskStorage({ destination: multerDest('uploads'), filename: (req, file, cb) => cb(null, footage.fileName(file)) }),
  limits: { fileSize: footage.FILE_MAX_MB * 1024 * 1024, files: footage.FILES_MAX },
  fileFilter: (req, file, cb) => { const ok = Boolean(footage.kindOf(file)); if (!ok) (req.refused ||= []).push(file.originalname); cb(null, ok); },
});
const MULTER_ERRORS = { LIMIT_FILE_SIZE: `A clip is larger than ${footage.FILE_MAX_MB} MB.`, LIMIT_FILE_COUNT: `Send at most ${footage.FILES_MAX} clips at a time.` };
const dropFiles = req => { for (const f of req.files || []) fs.rmSync(f.path, { force: true }); };
// The web form sends `files`; a Shortcut's form field may have any name.
const receive = field => (req, res, next) => (field ? upload.array(field, footage.FILES_MAX) : upload.any())(req, res, err => {
  if (err) { dropFiles(req); req.uploadError = MULTER_ERRORS[err.code] || err.message; }
  next();
});
// The files of a send, checked; throws with a message a person can act on.
async function take(req) {
  if (req.uploadError) throw new Error(req.uploadError);
  if (req.refused?.length) { dropFiles(req); throw new Error(`${req.refused.join(', ')}: send a video (MOV, MP4, WebM) or a photo (JPG, PNG, WebP, HEIC).`); }
  return footage.inspect(req.files || []);
}
const back = (res, msg, bad = false, at = '') => res.redirect(`/footage?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${at ? `#${at}` : ''}`);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------- the page
function clipCard(f, req) {
  const long = f.kind === 'video' && Number(f.meta.duration) > production.UPLOAD_MAX_SECONDS;
  const media = f.kind === 'video'
    ? html`<video class="piece-media" src="/footage/${f.id}/file" ${f.poster ? raw(`poster="/footage/${f.id}/poster"`) : ''} controls playsinline preload="metadata"width="${f.meta.width || 1080}" height="${f.meta.height || 1920}"></video>`
    : html`<img class="piece-media" src="/footage/${f.id}/file" alt="${f.name}" loading="lazy" width="${f.meta.width || 1080}" height="${f.meta.height || 1920}">`;
  const p = f.production_id ? production.get(f.production_id) : null;
  return html`<article class="card piece" id="clip-${f.id}">
    ${media}
    <p class="small"><b>${f.name}</b></p>
    <p class="small muted">${footage.describe(f)}</p>
    ${f.status === 'new' ? html`
      <form method="post" action="/footage/${f.id}/make" class="stack" data-busy="Starting the piece…">
        ${accountFields(req.user.id, { prefer: 'twin' }) || brandingSelect('human')}
        <button class="primary">Make a piece</button>
        <p class="small muted">Claude writes the words (about $0.05), then it renders here.${long ? ` The piece keeps the first ${production.UPLOAD_MAX_SECONDS} s.` : ''}</p>
      </form>
      <div class="row"><a class="button small" href="/footage/${f.id}/file?download=1">Download</a>
        <form method="post" action="/footage/${f.id}/aside"><button class="small" title="Edited elsewhere, or not wanted. It is kept.">Set aside</button></form></div>`
    : f.status === 'used' ? html`<p class="small">${p ? html`<a href="/productions/${p.id}">Piece #${p.id}</a> ${statusPill(p)}` : html`Piece #${f.production_id}, since removed.`}</p>
      ${p?.account_id ? html`<p class="small">${accountLine(p)}</p>` : ''}
      <a class="button small" href="/footage/${f.id}/file?download=1">Download</a>`
    : html`<p class="small muted">Set aside ${localTime(f.done_at)}.</p>
      <form method="post" action="/footage/${f.id}/back"><button class="small">Bring it back</button></form>`}
  </article>`;
}

const sendHead = s => html`<div class="card-head"><h2>${plural(s.clips.length, 'clip')} from ${s.sender}</h2><span class="small muted">${localTime(s.at)}</span></div>
  ${s.note ? html`<p class="small">${s.note}</p>` : ''}`;

function shortcutHelp(req) {
  const endpoint = `${config.baseUrl}/api/footage`;
  return html`<details class="card" id="shortcut"><summary>Send from Photos in two taps (iOS Shortcut, once)</summary>
    <ol class="small">
      <li>New Shortcut → ⓘ → turn on <b>Show in Share Sheet</b>, accepted types: <b>Media</b> and <b>Images</b>. Name it <b>Vetto Footage</b>.</li>
      <li><b>Repeat with Each</b> item in <b>Shortcut Input</b>.</li>
      <li>Inside it, <b>Get Contents of URL</b>: <code>${endpoint}</code> · Method <b>POST</b> · Headers: <code>Authorization</code> = <code>Bearer ${ownToken(req.user)}</code>${config.baseUrl.includes('ngrok') ? html` and <code>ngrok-skip-browser-warning</code> = <code>1</code>` : ''} · Request Body <b>Form</b>: a <b>File</b> field <code>file</code> = Repeated Item.</li>
      <li>After <b>End Repeat</b>: <b>Show Notification</b> "Sent to Vetto".</li>
    </ol>
    <p class="small">Then, in Photos: select the clips → Share → <b>Vetto Footage</b>. Clips sent within ${footage.SEND_GAP_MIN} minutes are one send.</p>
    <p class="small muted">The token is personal (${req.user.name}): whoever has it can send footage and save to the Radar.</p>
  </details>`;
}

footageRouter.get('/footage', requireUser, (req, res) => {
  const waiting = footage.sends({ waiting: true });
  const n = waiting.reduce((t, s) => t + s.clips.length, 0);
  const done = footage.sends({ days: 14 }).map(s => ({ ...s, clips: s.clips.filter(f => f.status !== 'new') })).filter(s => s.clips.length);
  const sendCard = html`<section class="card" id="send">
      <h2>Send footage</h2>
      <form method="post" action="/footage" enctype="multipart/form-data" class="stack" data-busy="Sending… keep this page open.">
        <label>Clips <input type="file" name="files" multiple required accept="${footage.ACCEPT}"></label>
        <label>Note <span class="muted">(optional)</span> <input name="note" maxlength="300" placeholder="e.g. dorm lunch, 3 takes, the 2nd is best"></label>
        <button class="primary">Send</button>
        <p class="small muted">Up to ${footage.FILES_MAX} clips, ${footage.FILE_MAX_MB} MB each. On mobile data, send 2-3 at a time.</p>
      </form>
    </section>`;
  // The owner edits: the clips first, each with its piece. The others send: the form first, then what waits, in short.
  const editor = atLeast(req.membership?.role, 'owner') || req.query.all === '1';
  const toEdit = editor ? html`<section id="waiting">
      <h2>To edit${n ? html` <span class="count">${n}</span>` : ''}</h2>
      ${waiting.length ? waiting.map(s => html`<section class="card unit" id="send-${s.batch}">${sendHead(s)}
        <div class="unit-grid">${s.clips.map(f => clipCard(f, req))}</div></section>`)
      : html`<div class="card empty"><p><b>Nothing to edit.</b></p><p>Clips sent from the phone show up here.</p></div>`}
    </section>`
    : html`<section class="card" id="waiting"><div class="card-head"><h2>Waiting for the owner${n ? html` <span class="count">${n}</span>` : ''}</h2></div>
      ${waiting.length ? html`<ul class="jobs">${waiting.map(s => html`<li id="send-${s.batch}"><a href="/footage?all=1#send-${s.batch}">${plural(s.clips.length, 'clip')} from ${s.sender}</a>
        <span class="meta">${localTime(s.at)}${s.note ? ` · ${s.note}` : ''} · ${s.clips.map(f => footage.describe(f).split(' · ')[0]).join(', ')}</span></li>`)}</ul>`
      : html`<p class="muted">Nothing waits: every clip sent is edited or set aside.</p>`}</section>`;
  res.send(page(req, 'Footage', html`${flash(req)}
    <link rel="stylesheet" href="/static/units.css">
    ${pageHead({ back: ['/radar', 'Radar'], title: 'Footage', lead: 'Raw clips from the phone. The owner edits them and picks the account of each piece. Sending is free: no save, no Claude.' })}
    ${editor ? html`${toEdit}${sendCard}` : html`${sendCard}${toEdit}`}
    ${editor && done.length ? html`<section id="done"><h2>Done in the last 14 days</h2>${done.map(s => html`<section class="card unit">${sendHead(s)}
        <div class="unit-grid">${s.clips.map(f => clipCard(f, req))}</div></section>`)}</section>` : ''}
    ${shortcutHelp(req)}`));
});

// The web form: one send, its clips together.
footageRouter.post('/footage', requireUser, receive('files'), async (req, res) => {
  try {
    const rows = await take(req);
    const ids = footage.add(rows, { userId: req.user.id, note: req.body?.note, via: 'web' });
    back(res, `Sent ${plural(ids.length, 'clip')}. ${atLeast(req.membership?.role, 'owner') ? 'They wait below.' : 'The owner sees them on Home.'}`, false, 'waiting');
  } catch (e) { dropFiles(req); back(res, e.message, true, 'send'); }
});

// The Shortcut: a clip (or a few) with the person's token. Clips sent close together join one send.
footageRouter.post('/api/footage', limit({ name: 'api', max: 60, windowMs: 60 * 1000 }), (req, res, next) => {
  req.apiUser = bearerUser(req);
  if (!req.apiUser) return res.status(401).json({ ok: false, error: 'Invalid token' });
  next();
}, receive(null), async (req, res) => {
  try {
    const rows = await take(req);
    const ids = footage.add(rows, { userId: req.apiUser.id, note: req.body?.note, batch: footage.batchFor(req.apiUser.id), via: 'shortcut' });
    res.json({ ok: true, ids, message: `Sent ${plural(ids.length, 'clip')} to Vetto.` });
  } catch (e) { dropFiles(req); res.status(400).json({ ok: false, error: e.message }); }
});

// The clip itself (with Range, for the player) and its poster; ?download=1 saves it under the name it was sent with.
footageRouter.get('/footage/:id/file', requireUser, (req, res) => {
  const f = /^\d+$/.test(req.params.id) ? footage.get(req.params.id) : null;
  if (!f) return res.status(404).end();
  const full = brandFileForRead('uploads', path.basename(f.file));
  const file = path.basename(full);
  if (req.query.download) return res.download(full, f.name || file, err => { if (err && !res.headersSent) res.status(404).end(); });
  res.type(f.mime || path.extname(file)).sendFile(file, { root: path.dirname(full) }, err => { if (err && !res.headersSent) res.status(404).end(); });
});
footageRouter.get('/footage/:id/poster', requireUser, (req, res) => {
  const f = /^\d+$/.test(req.params.id) ? footage.get(req.params.id) : null;
  if (!f?.poster) return res.status(404).end();
  const poster = brandFileForRead('uploads', path.basename(f.poster));
  res.type('jpg').sendFile(path.basename(poster), { root: path.dirname(poster) }, err => { if (err && !res.headersSent) res.status(404).end(); });
});

// "Make a piece": the upload path of lib/production.js, from the clip. The piece's page follows it.
footageRouter.post('/footage/:id/make', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    // The account first (it may be gone), then the piece, in the account's starting settings unless the form changed them.
    const account = pickedAccount(req.body);
    const start = plans.forNewPiece(account?.id, req.body);
    const pid = await footage.makePiece(id, { userId: req.user.id, branding: start.branding });
    plans.applyTo(pid, account?.id, { look: start.look });
    spawn(production.runUpload(pid));
    res.redirect(`/productions/${pid}?ok=${encodeURIComponent(`${account ? `Making it for ${account.name}. ` : ''}Claude is writing the words, then it renders. The page updates by itself.`)}`);
  } catch (e) { back(res, e.message, true, `clip-${id}`); }
});

footageRouter.post('/footage/:id/aside', requireUser, (req, res) => {
  const id = Number(req.params.id);
  back(res, footage.setAside(id, req.user.id) ? 'Set aside. It is kept under "Done".' : 'It was not waiting.', false, 'waiting');
});
footageRouter.post('/footage/:id/back', requireUser, (req, res) => {
  const id = Number(req.params.id);
  back(res, footage.bringBack(id) ? 'It is back in the list to edit.' : 'It was not set aside.', false, `clip-${id}`);
});
