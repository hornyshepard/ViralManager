// Carousels (lib/carousel.js): a TikTok photo post made from the team's pictures and words, slide by slide, drawn on
// this laptop at no charge. One form holds every slide, so a move, a removal or "Draw the slides" never loses typed words.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { UPLOAD_DIR } from '../lib/config.js';
import { one, all, json } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as production from '../lib/production.js';
import * as carousel from '../lib/carousel.js';
import { spawn } from '../lib/jobs.js';
import { statusPill } from './productions.js';

export const carousels = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

const PICTURES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif' };
const pictureExt = f => PICTURES[f.mimetype] || (/\.(hei[cf])$/i.exec(f.originalname || '')?.[0].toLowerCase() ?? '');
const uploadPictures = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, f, cb) => cb(null, `slide-${crypto.randomBytes(12).toString('hex')}${pictureExt(f)}`) }),
  limits: { fileSize: 50 * 1024 * 1024, files: carousel.SLIDES_MAX + 5 },
  fileFilter: (req, f, cb) => { const ok = Boolean(pictureExt(f)); if (!ok) req.refused = (req.refused || 0) + 1; cb(null, ok); },
});

export const carouselsFor = itemId => all(`SELECT * FROM productions WHERE radar_item_id = ? AND kind = 'carousel' ORDER BY id DESC`, itemId);

// On the Radar page: "Remake it as a carousel", for a save, or for one adaptation written as a carousel.
export const startForm = (itemId, { adaptation = null, count = null, label = 'Remake it as a carousel', primary = false } = {}) => html`<form method="post" action="/productions/carousel" class="row">
  <input type="hidden" name="radar_item_id" value="${itemId}">${adaptation !== null ? html`<input type="hidden" name="adaptation" value="${adaptation}">` : ''}
  ${count ? html`<input type="hidden" name="count" value="${count}">` : ''}<button class="${primary ? 'primary' : ''}">${label}</button></form>`;

// ---------------------------------------------------------------- the page
function slideRow(p, s, i, n, locked) {
  return html`<li class="slide-edit" id="slide-${i + 1}">
    <div class="slide-pic">${s.file ? html`<img src="/productions/${p.id}/carousel/picture/${i}" alt="Slide ${i + 1}" loading="lazy">`
      : html`<div class="slide-empty small muted">No picture yet</div>`}</div>
    <div class="stack">
      <div class="row between"><b>Slide ${i + 1}${i === 0 ? ' · the hook' : i === n - 1 ? ' · the last' : ''}</b>
        <span class="row small">
          <button class="link" name="action" value="up:${i}" ${i === 0 || locked ? raw('disabled') : ''} aria-label="Move slide ${i + 1} up">↑</button>
          <button class="link" name="action" value="down:${i}" ${i === n - 1 || locked ? raw('disabled') : ''} aria-label="Move slide ${i + 1} down">↓</button>
          <button class="link danger" name="action" value="remove:${i}" ${n === 1 || locked ? raw('disabled') : ''}>Remove</button></span></div>
      <label>Words on the slide <textarea name="text_${i}" rows="2" maxlength="300" placeholder="Empty line = a second block of words">${s.text}</textarea></label>
      <div class="grid-form slide-opts">
        <label>${s.file ? 'Another picture' : 'Picture'} <input type="file" name="picture_${i}" accept="image/jpeg,image/png,image/webp,image/heic,.heic"></label>
        <label>Picture <select name="fit_${i}">${Object.entries(carousel.FITS).map(([k, l]) => html`<option value="${k}" ${s.fit === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label>Words at <select name="place_${i}">${Object.entries(carousel.PLACES).map(([k, l]) => html`<option value="${k}" ${s.place === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label>Credit (if the license asks) <input name="credit_${i}" maxlength="200" value="${s.credit}" placeholder="e.g. Photo: Jane Doe, CC BY 4.0"></label>
      </div>
      <label class="check small"><input type="checkbox" name="ai_${i}" value="1" ${s.ai ? raw('checked') : ''}> AI-generated picture</label>
    </div></li>`;
}

function resultView(p) {
  const out = json(p.outputs, []).map((o, k) => ({ ...o, k }));
  if (!out.length) return '';
  const zip = out.find(o => o.kind === 'zip');
  const credits = carousel.credits(p);
  const sound = p.song_kind === 'tiktok' ? p.song_title : null;
  return html`<section class="card" id="result"><div class="card-head"><h2>The slides${p.status === 'draft' ? html` <span class="pill warn">changed since: draw them again</span>` : ''}</h2>
      ${zip ? html`<a class="button primary" href="/productions/${p.id}/file/${zip.k}?download=1">Download all slides</a>` : ''}</div>
    <ol class="slide-grid">${out.filter(o => o.slide).map(o => html`<li><a href="/productions/${p.id}/file/${o.k}" target="_blank" rel="noopener"><img src="/productions/${p.id}/file/${o.k}" alt="${o.label}" loading="lazy"></a>
      <a class="small" href="/productions/${p.id}/file/${o.k}?download=1">${o.label}</a></li>`)}</ol>
    <ul class="small plain">
      <li><b>Post it:</b> in TikTok, choose Photo, pick the slides in order${sound ? html`, then add the sound <b>${sound}</b>` : ', then add the sound'}.</li>
      ${carousel.anyAi(p) ? html`<li class="warn-text"><b>Turn on the AI label:</b> some pictures are AI-generated.</li>` : ''}
      ${credits.length ? html`<li><b>Credits for the caption:</b> ${credits.join(' · ')}</li>` : ''}
    </ul></section>`;
}

function soundCard(p) {
  const hint = p.song_kind === 'tiktok' ? null : production.suggestedSound(p);
  const cur = p.song_kind === 'tiktok' ? { title: p.song_title, url: p.song_url } : hint || {};
  return html`<section class="card" id="song"><h2>Sound</h2>
    <form method="post" action="/productions/${p.id}/song" enctype="multipart/form-data" class="grid-form">
      <input type="hidden" name="song_kind" value="tiktok">
      ${hint ? html`<p class="small ok-text span2">Suggested from the Radar save: its own sound.</p>` : ''}
      <label>TikTok sound <input name="song_title" value="${cur.title || ''}" maxlength="200" required></label>
      <label>Link (optional) <input name="song_url" type="url" value="${cur.url || ''}" maxlength="500" placeholder="https://www.tiktok.com/music/…"></label>
      <p class="small muted span2">A photo post plays its sound in TikTok: add it there when posting. A business account can only use TikTok's Commercial Music Library.</p>
      <div class="span2 form-actions"><button>${p.song_kind === 'tiktok' ? 'Save the sound' : 'Use this sound'}</button></div></form></section>`;
}

// The original photo post the carousel remakes, for reference: slide 1 and the others four to an image.
function originalView(item) {
  const pack = json(item?.pack, null);
  if (!pack || pack.kind !== 'photo' || !pack.sheets) return '';
  const dir = `/radar/${pack.from_item || item.id}/media`;
  return html`<details class="card"><summary><b>The original, for reference</b> <span class="small muted">${pack.slides_total} slides</span></summary>
    <div class="slide-grid ref">${[pack.sheets.hook, ...pack.sheets.timeline].map((f, k) => html`<figure><img src="${dir}/${f}" alt="" loading="lazy">
      <figcaption class="small muted">${k === 0 ? 'Slide 1' : `Slides ${2 + (k - 1) * 4}–${Math.min(pack.slides, 5 + (k - 1) * 4)}`}</figcaption></figure>`)}</div>
    <p class="small muted">Keep its words and order if you like; the pictures must be your own or free to use.</p></details>`;
}

carousels.get('/productions/:id', requireUser, (req, res, next) => {
  const p = production.get(req.params.id);
  if (!p || p.kind !== 'carousel') return next();
  const slides = carousel.slidesOf(p);
  const item = p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ?', p.radar_item_id) : null;
  const running = p.status === 'running';
  const empty = slides.filter(s => !s.file).length;
  res.send(page(req, p.title || `Carousel #${p.id}`, html`
    ${flash(req)}
    ${pageHead({ back: item ? [`/radar/${item.id}`, `Radar #${item.id}`] : ['/productions', 'Productions'], title: p.title || `Carousel #${p.id}`, pill: statusPill(p),
      lead: `Carousel · ${slides.length} slides · ${p.frame || '3:4'} · drawn on this laptop, free` })}
    ${running ? html`<section class="card"><p class="warn-text" role="status"><b>Drawing:</b> ${p.stage || 'starting'}…</p></section>` : ''}
    ${p.status === 'error' && p.error ? html`<section class="card"><p class="bad-text">${p.error}</p></section>` : ''}
    ${resultView(p)}
    <form method="post" action="/productions/${p.id}/carousel" enctype="multipart/form-data" class="card stack" id="slides">
      <div class="card-head"><h2>Slides</h2><span class="small muted">${empty ? `${empty} without a picture` : 'every slide has its picture'}</span></div>
      <div class="grid-form">
        <label>Name <input name="title" value="${p.title || ''}" maxlength="120"></label>
        <label>Frame <select name="frame">${Object.keys(carousel.FRAMES).map(f => html`<option value="${f}" ${(p.frame || '3:4') === f ? raw('selected') : ''}>${f === '3:4' ? '3:4 (1080×1440), like most photo posts' : '9:16 (1080×1920), full screen'}</option>`)}</select></label>
        <label class="span2">Add pictures, in order (they fill the empty slides first) <input type="file" name="pictures" multiple accept="image/jpeg,image/png,image/webp,image/heic,.heic"></label>
      </div>
      <ol class="plain slides-edit">${slides.map((s, i) => slideRow(p, s, i, slides.length, running))}</ol>
      <p class="small muted">The words are drawn in TikTok's classic style: white, black outline, centred. An empty line starts a second block; two or more blocks spread from top to bottom. On 9:16, keep words out of the bottom fifth, where TikTok shows the caption. Use only pictures that are yours or free to use, and no real person shown as a customer.</p>
      <div class="form-actions row">
        <button class="primary" name="action" value="render" ${running ? raw('disabled') : ''}>Save and draw the slides</button>
        <button name="action" value="save" ${running ? raw('disabled') : ''}>Save</button>
        <button class="link" name="action" value="add" ${running || slides.length >= carousel.SLIDES_MAX ? raw('disabled') : ''}>Add a slide</button>
        ${carousel.ready() ? '' : html`<span class="small bad-text">Drawing needs Google Chrome on this machine.</span>`}
      </div>
    </form>
    ${soundCard(p)}
    ${originalView(item)}
    <section class="card small muted">Made ${localTime(p.created_at)}${p.finished_at ? ` · last drawn ${localTime(p.finished_at)}` : ''}.
      ${req.user.role === 'admin' && !running ? html`<form method="post" action="/productions/${p.id}/delete"><button class="link danger">Delete this carousel and its files</button></form>` : ''}</section>
  `, { refresh: running ? 2 : 0 }));
});

// ---------------------------------------------------------------- actions
carousels.post('/productions/carousel', requireUser, (req, res) => {
  const from = req.body.radar_item_id ? `/radar/${Number(req.body.radar_item_id)}` : '/productions';
  try {
    const id = carousel.create({ radarItemId: req.body.radar_item_id || null, adaptation: req.body.adaptation ?? null, count: req.body.count,
      title: req.body.title, userId: req.user.id });
    back(res, `/productions/${id}`, 'Add the pictures and the words, then draw the slides.');
  } catch (e) { back(res, from, e.message, true); }
});

// The whole form: words and options, new pictures, then the button's own action (move, remove, add, draw).
carousels.post('/productions/:id/carousel', requireUser, uploadPictures.any(), async (req, res) => {
  const id = Number(req.params.id);
  const files = req.files || [];
  const notes = [];
  try {
    carousel.save(id, req.body);
    for (const f of files.filter(x => /^picture_\d+$/.test(x.fieldname))) await carousel.replacePicture(id, Number(f.fieldname.slice(8)), f);
    const added = files.filter(x => x.fieldname === 'pictures');
    if (added.length) {
      const r = await carousel.addPictures(id, added);
      notes.push(`${r.placed} picture${r.placed === 1 ? '' : 's'} added`, ...r.refused);
    }
    for (const f of files.filter(x => x.fieldname !== 'pictures' && !/^picture_\d+$/.test(x.fieldname))) fs.rmSync(f.path, { force: true });
    if (req.refused) notes.push(`${req.refused} file${req.refused === 1 ? ' was' : 's were'} not a picture (jpg, png, webp or heic)`);
    const [act, n] = String(req.body.action || 'save').split(':');
    if (act === 'up' || act === 'down') carousel.move(id, Number(n), act);
    else if (act === 'remove') carousel.remove(id, Number(n));
    else if (act === 'add') carousel.addSlide(id);
    else if (act === 'render') {
      spawn(carousel.startRender(id));
      return back(res, `/productions/${id}`, [...notes, 'Drawing the slides. The page updates by itself.'].join('. '));
    }
    back(res, `/productions/${id}#slides`, [...notes, 'Saved.'].join('. '));
  } catch (e) {
    for (const f of files) if (fs.existsSync(f.path) && !carousel.slidesOf(production.get(id)).some(s => s.file === path.basename(f.path))) fs.rmSync(f.path, { force: true });
    back(res, `/productions/${id}#slides`, [...notes, e.message].join('. '), true);
  }
});

carousels.get('/productions/:id/carousel/picture/:n', requireUser, (req, res) => {
  const p = production.get(req.params.id);
  const s = p?.kind === 'carousel' ? carousel.slidesOf(p)[Number(req.params.n)] : null;
  const file = s?.file && production.fileOf(p, s.file);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});

