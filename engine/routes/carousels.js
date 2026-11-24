// Carousels (lib/carousel.js): a TikTok photo post made from the team's pictures and words, slide by slide, drawn on
// this laptop at no charge. One form holds every slide, so a move, a removal or "Draw the slides" never loses typed words.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { multerDest } from '../lib/brand-files.js';
import { one, all, json } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import { requireRole, atLeast } from '../lib/brand-request.js';
import * as production from '../lib/production.js';
import * as carousel from '../lib/carousel.js';
import * as publish from '../lib/publish.js';
import * as song from '../lib/song.js';
import * as pictures from '../lib/pictures.js';
import { generateBox, batchBox, requestOf, confirmed, TICK } from './pictures.js';
import { coversView, checkChip } from './carousel-covers.js';
import * as coverDrafts from '../lib/cover-drafts.js';
import * as finals from '../lib/finals.js';
import { spawn } from '../lib/jobs.js';
import { statusPill, lookPicker, textView } from './productions.js';
import { isLook, pieceLook, look as lookNamed } from '../lib/text-looks.js';
import { pickedAccount, accountLine } from './account-plans.js';
import * as plans from '../lib/account-plans.js';

export const carousels = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

const PICTURES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif' };
const pictureExt = f => PICTURES[f.mimetype] || (/\.(hei[cf])$/i.exec(f.originalname || '')?.[0].toLowerCase() ?? '');
const uploadPictures = multer({
  storage: multer.diskStorage({ destination: multerDest('uploads'), filename: (req, f, cb) => cb(null, `slide-${crypto.randomBytes(12).toString('hex')}${pictureExt(f)}`) }),
  limits: { fileSize: 50 * 1024 * 1024, files: carousel.SLIDES_MAX + 5 },
  fileFilter: (req, f, cb) => { const ok = Boolean(pictureExt(f)); if (!ok) req.refused = (req.refused || 0) + 1; cb(null, ok); },
});

// The slides without a picture and without one on its way: what "Generate pictures for every empty slide" makes.
const emptyToGenerate = p => {
  const busy = new Set(pictures.activeFor(p.id).map(j => j.target));
  return carousel.slidesOf(p).map((s, i) => (!s.file && !(s.key && busy.has(s.key)) ? i : null)).filter(i => i !== null);
};

export const carouselsFor = itemId => all(`SELECT * FROM productions WHERE radar_item_id = ? AND brand_id = ? AND kind = 'carousel' ORDER BY id DESC`, itemId, B());

// On the Radar page: "Remake it as a carousel", for a save, or for one adaptation written as a carousel.
export const startForm = (itemId, { adaptation = null, count = null, label = 'Remake it as a carousel', primary = false } = {}) => html`<form method="post" action="/productions/carousel" class="row">
  <input type="hidden" name="radar_item_id" value="${itemId}">${adaptation !== null ? html`<input type="hidden" name="adaptation" value="${adaptation}">` : ''}
  ${count ? html`<input type="hidden" name="count" value="${count}">` : ''}<button class="${primary ? 'primary' : ''}">${label}</button></form>`;

// ---------------------------------------------------------------- the page
function slideRow(req, p, s, i, n, locked) {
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
      ${s.generated ? html`<p class="small"><span class="warn-text">AI-made</span> with ${s.generated.model}${s.generated.mode === 'edit' ? ', changed' : ''}${s.generated.note ? `: ${s.generated.note}` : ''}.</p>`
      : html`<label class="check small"><input type="checkbox" name="ai_${i}" value="1" ${s.ai ? raw('checked') : ''}> AI-generated picture</label>`}
      ${generateBox(req, p, { key: i, current: s.file || null, choices: pictures.referenceChoices(p, i), last: s.key ? pictures.lastFor(p.id, s.key) : null,
        action: `/productions/${p.id}/carousel/generate#slide-${i + 1}` })}
    </div></li>`;
}

// The drawn slides in a pop-up, one at a time: swipe on a phone, arrows or the keyboard elsewhere (public/app.js).
// `opener` gives the button or picture that opens it; data-start picks the slide it opens on.
export function slideViewer(p) {
  const out = json(p.outputs, []).map((o, k) => ({ ...o, k }));
  const slides = out.filter(o => o.slide);
  if (!slides.length) return '';
  const zip = out.find(o => o.kind === 'zip');
  return html`<dialog class="slideview" id="slides-${p.id}" aria-label="${p.title || 'Carousel'}: the slides">
    <div class="sv-bar"><b class="sv-count" aria-live="polite">1 / ${slides.length}</b>
      <span class="row">${zip ? html`<a class="button small" href="/productions/${p.id}/file/${zip.k}?download=1">Download all</a>` : ''}
        <a class="button small sv-dl" href="/productions/${p.id}/file/${slides[0].k}?download=1">Download this one</a>
        <button type="button" class="sv-close" aria-label="Close">×</button></span></div>
    <div class="sv-track" tabindex="0">${slides.map((o, i) => html`<figure data-dl="/productions/${p.id}/file/${o.k}?download=1"><img src="/productions/${p.id}/file/${o.k}" alt="Slide ${i + 1}" loading="lazy"></figure>`)}</div>
    <button type="button" class="sv-prev" aria-label="Previous slide">‹</button><button type="button" class="sv-next" aria-label="Next slide">›</button>
  </dialog>`;
}
export const slideCount = p => json(p.outputs, []).filter(o => o.slide).length;

function resultView(p) {
  const out = json(p.outputs, []).map((o, k) => ({ ...o, k }));
  if (!out.length) return '';
  const zip = out.find(o => o.kind === 'zip');
  const credits = carousel.credits(p);
  const own = p.song_kind === 'file' ? p.song_title : null;
  const tiktok = p.song_kind === 'tiktok' ? p.song_title : null;
  return html`<section class="card" id="result" data-look-preview><div class="card-head"><h2>The slides${p.status === 'draft' ? html` <span class="pill warn">changed since: draw them again</span>` : ''}</h2>
      <span class="row"><button type="button" class="button" data-slides="slides-${p.id}">Preview</button>
      ${zip ? html`<a class="button primary" href="/productions/${p.id}/file/${zip.k}?download=1">Download all slides</a>` : ''}</span></div>
    <ol class="slide-grid">${out.filter(o => o.slide).map((o, i) => html`<li><button type="button" class="slide-open" data-slides="slides-${p.id}" data-start="${i}" aria-label="Open slide ${i + 1}"><img src="/productions/${p.id}/file/${o.k}" alt="${o.label}" loading="lazy"></button>
      <a class="small" href="/productions/${p.id}/file/${o.k}?download=1">${o.label}</a></li>`)}</ol>
    ${slideViewer(p)}
    <ul class="small plain">
      <li><b>Post it:</b> ${own ? html`with your own sound, post the <a href="#video">video version</a>; a TikTok photo post cannot take a sound file.`
        : html`in TikTok, choose Photo, pick the slides in order${tiktok ? html`, then add the sound <b>${tiktok}</b>` : ', then add the sound'}.`}</li>
      ${publish.postingMode() === 'inbox' ? html`<li><a href="/productions/${p.id}/send">Send to the TikTok inbox</a></li>` : ''}
      ${carousel.anyAi(p) ? html`<li class="warn-text"><b>Turn on the AI label:</b> some pictures are AI-generated.</li>` : ''}
      ${credits.length ? html`<li><b>Credits for the caption:</b> ${credits.join(' · ')}</li>` : ''}
    </ul></section>`;
}

// The video version: the slides one after another, with the song file mixed in. For posting with the team's own sound.
function videoCard(p) {
  if (p.status !== 'done') return '';
  const out = json(p.outputs, []).map((o, k) => ({ ...o, k }));
  const videos = out.filter(o => o.kind === 'video');
  const plain = videos.find(o => !o.song);
  const busy = carousel.videoBusy(p.id);
  return html`<section class="card" id="video"><h2>Video version</h2>
    <p class="small muted">The slides one after another at 1080×1920${p.song_kind === 'file' ? html`, with your song <b>${p.song_title}</b> mixed in` : ', silent until you add your song below'}. Post it as a video when you use your own sound. Made here, free.</p>
    ${videos.length ? html`<div class="cards">${videos.map(o => html`<div class="card asset"><video src="/productions/${p.id}/file/${o.k}#t=0.1" width="1080" height="1920" controls playsinline preload="metadata"></video>
      <p><a class="button" href="/productions/${p.id}/file/${o.k}?download=1">Download ${o.label.toLowerCase()}</a></p></div>`)}</div>` : ''}
    <form method="post" action="/productions/${p.id}/carousel/video" class="row">
      <label class="inline">Each slide <select name="seconds">${carousel.SECONDS.map(x => html`<option value="${x}" ${x === (plain?.seconds || 2.5) ? raw('selected') : ''}>${x} s</option>`)}</select></label>
      <button class="${videos.length ? '' : 'primary'}" ${busy ? raw('disabled') : ''}>${videos.length ? 'Make it again' : 'Make the video'}</button></form>
  </section>`;
}

// The sound: the team's own song file (what it posts with), or a TikTok sound added when posting the photo post.
function soundCard(p) {
  const kind = p.song_kind || 'none';
  const hint = kind === 'tiktok' ? null : production.suggestedSound(p);
  const tiktok = kind === 'tiktok' ? { title: p.song_title, url: p.song_url } : hint || {};
  return html`<section class="card" id="song"><h2>Sound</h2>
    ${kind === 'file' ? html`<p><b>Your song:</b> ${p.song_title}, from ${p.song_start || 0} s. ${song.levelOf(p.song_gain).label}.</p><audio controls preload="none" src="/productions/${p.id}/song"></audio>`
    : kind === 'tiktok' ? html`<p><b>TikTok sound:</b> ${p.song_title}. Add it in TikTok when posting the photo post.</p>` : html`<p class="muted">No sound yet.</p>`}
    <form method="post" action="/productions/${p.id}/song" enctype="multipart/form-data" class="grid-form">
      <input type="hidden" name="song_kind" value="file">
      <h3 class="span2">Your own song</h3>
      <label>${kind === 'file' ? 'Another file (optional)' : 'File'}: mp3, m4a, wav or aac <input type="file" name="song" accept=".mp3,.m4a,.wav,.aac,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/aac" ${kind === 'file' ? '' : raw('required')}></label>
      <label>Name (optional) <input name="song_title" value="${kind === 'file' ? p.song_title : ''}" maxlength="200"></label>
      <label>Start in the song, in seconds <input name="song_start" type="number" min="0" step="0.1" value="${kind === 'file' ? p.song_start || 0 : 0}"></label>
      <label>Level <select name="song_gain">${song.LEVELS.map(l => html`<option value="${l.gain}" ${kind === 'file' && song.levelOf(p.song_gain).gain === l.gain ? raw('selected') : ''}>${l.label}</option>`)}</select></label>
      <label class="check span2"><input type="checkbox" name="rights" value="1"> We have the rights to use this song (ours, or free of copyright). Optional: without it, a warning.</label>
      <div class="span2 form-actions"><button class="primary">${kind === 'file' ? 'Save the song' : 'Use this song'}</button>
        <span class="small muted">It goes into the video version when you make it.</span></div></form>
    <details><summary class="small">Or a TikTok sound for the photo post</summary>
      <form method="post" action="/productions/${p.id}/song" enctype="multipart/form-data" class="grid-form">
        <input type="hidden" name="song_kind" value="tiktok">
        ${hint ? html`<p class="small ok-text span2">Suggested from the Radar save: its own sound.</p>` : ''}
        <label>TikTok sound <input name="song_title" value="${tiktok.title || ''}" maxlength="200" required></label>
        <label>Link (optional) <input name="song_url" type="url" value="${tiktok.url || ''}" maxlength="500" placeholder="https://www.tiktok.com/music/…"></label>
        <p class="small muted span2">Added in TikTok when posting. A business account can only use TikTok's Commercial Music Library.</p>
        <div class="span2 form-actions"><button>${kind === 'tiktok' ? 'Save the sound' : 'Use this sound'}</button></div></form></details>
  </section>`;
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
  const item = p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B()) : null;
  const running = p.status === 'running';
  const empty = slides.filter(s => !s.file).length;
  res.send(page(req, p.title || `Carousel #${p.id}`, html`
    ${flash(req)}
    ${pageHead({ back: item ? [`/radar/${item.id}`, `Radar #${item.id}`] : ['/productions', 'Productions'], title: p.title || `Carousel #${p.id}`, pill: html`${statusPill(p)}${checkChip(p)}`,
      lead: `Carousel · ${slides.length} slides · ${p.frame || '3:4'} · drawn on this laptop, free` })}
    ${p.account_id ? html`<p class="small piece-account">For ${accountLine(p)}</p>` : ''}
    ${running ? html`<section class="card"><p class="warn-text" role="status"><b>Drawing:</b> ${p.stage || 'starting'}…</p></section>` : ''}
    ${p.status === 'error' && p.error ? html`<section class="card"><p class="bad-text">${p.error}</p></section>` : ''}
    ${resultView(p)}
    <section class="card stack" id="look"><h2>Text look</h2>${lookPicker(p, { current: isLook(p.look) ? p.look : null, fallback: pieceLook({ ...p, look: null }), back: `/productions/${p.id}#look` })}
      <p class="small muted" id="look-now" data-look-preview>Now: <b>${lookNamed(pieceLook(p)).label}</b>, on every slide without a look of its own. A new look draws the slides again, free, once each has its picture.</p>
      <details><summary class="small">A look for one slide (${slides.length})</summary><ul class="plain stack">
        ${slides.map((s, i) => html`<li class="stack"><span class="small">Slide ${i + 1}${s.text ? html` · ${s.text.slice(0, 80)}` : ''}</span>${lookPicker(p, { target: `slide:${i + 1}`, current: isLook(s.look) ? s.look : null, fallback: pieceLook(p), back: `/productions/${p.id}#look` })}</li>`)}
      </ul></details></section>
    ${coversView(p)}
    <form method="post" action="/productions/${p.id}/carousel" enctype="multipart/form-data" class="card stack" id="slides">
      <div class="card-head"><h2>Slides</h2><span class="small muted">${empty ? `${empty} without a picture` : 'every slide has its picture'}</span></div>
      <div class="grid-form">
        <label>Name <input name="title" value="${p.title || ''}" maxlength="120"></label>
        <label>Frame <select name="frame">${Object.keys(carousel.FRAMES).map(f => html`<option value="${f}" ${(p.frame || '3:4') === f ? raw('selected') : ''}>${f === '3:4' ? '3:4 (1080×1440), like most photo posts' : '9:16 (1080×1920), full screen'}</option>`)}</select></label>
        <label class="span2">Add pictures, in order (they fill the empty slides first) <input type="file" name="pictures" multiple accept="image/jpeg,image/png,image/webp,image/heic,.heic"></label>
      </div>
      <ol class="plain slides-edit">${slides.map((s, i) => slideRow(req, p, s, i, slides.length, running))}</ol>
      ${batchBox(req, p, { empty: emptyToGenerate(p).length, action: `/productions/${p.id}/carousel/generate#generate-all` })}
      <p class="small muted">The words are drawn in the text look above (TikTok Classic unless you pick another), centred; a slide can take a look of its own (above). An empty line starts a second block; two or more blocks spread from top to bottom. On 9:16, keep words out of the bottom fifth, where TikTok shows the caption. Use only pictures that are yours or free to use, and no real person shown as a customer.</p>
      <div class="form-actions row">
        <button class="primary" name="action" value="render" ${running ? raw('disabled') : ''}>Save and draw the slides</button>
        <button name="action" value="save" ${running ? raw('disabled') : ''}>Save</button>
        <button class="link" name="action" value="add" ${running || slides.length >= carousel.SLIDES_MAX ? raw('disabled') : ''}>Add a slide</button>
        ${carousel.ready() ? '' : html`<span class="small bad-text">Drawing needs Google Chrome on this machine.</span>`}
      </div>
    </form>
    ${textView(p)}
    ${videoCard(p)}
    ${soundCard(p)}
    ${originalView(item)}
    <section class="card small muted">Made ${localTime(p.created_at)}${p.finished_at ? ` · last drawn ${localTime(p.finished_at)}` : ''}.
      ${atLeast(req.membership?.role, 'owner') && !running ? html`<form method="post" action="/productions/${p.id}/delete"><button class="link danger">Delete this carousel and its files</button></form>` : ''}</section>
  `, { refresh: running ? 2 : pictures.busy(p.id) || coverDrafts.roundsOf(p.id).running || finals.running(p.id) ? 3 : 0 }));
});

// ---------------------------------------------------------------- actions
carousels.post('/productions/carousel', requireUser, (req, res) => {
  const from = req.body.radar_item_id ? `/radar/${Number(req.body.radar_item_id)}` : '/productions';
  try {
    // Made for an account when the form names one: it keeps the account and starts in its look and branding.
    const account = pickedAccount(req.body);
    const start = plans.forNewPiece(account?.id, req.body);
    const id = carousel.create({ radarItemId: req.body.radar_item_id || null, adaptation: req.body.adaptation ?? null, count: req.body.count,
      title: req.body.title, userId: req.user.id });
    if (account) plans.applyTo(id, account.id, { look: start.look, branding: start.branding });
    back(res, `/productions/${id}`, `${account ? `For ${account.name}. ` : ''}Add the pictures and the words, then draw the slides.`);
  } catch (e) { back(res, from, e.message, true); }
});

// The words and options of the form, and its new pictures. `notes` gets what happened.
async function saveForm(id, req, notes) {
  const files = req.files || [];
  carousel.save(id, req.body, req.user.id);
  for (const f of files.filter(x => /^picture_\d+$/.test(x.fieldname))) await carousel.replacePicture(id, Number(f.fieldname.slice(8)), f);
  const added = files.filter(x => x.fieldname === 'pictures');
  if (added.length) {
    const r = await carousel.addPictures(id, added);
    notes.push(`${r.placed} picture${r.placed === 1 ? '' : 's'} added`, ...r.refused);
  }
  for (const f of files.filter(x => x.fieldname !== 'pictures' && !/^picture_\d+$/.test(x.fieldname))) fs.rmSync(f.path, { force: true });
  if (req.refused) notes.push(`${req.refused} file${req.refused === 1 ? ' was' : 's were'} not a picture (jpg, png, webp or heic)`);
}
const dropUnkept = (id, files) => {
  for (const f of files) if (fs.existsSync(f.path) && !carousel.slidesOf(production.get(id)).some(s => s.file === path.basename(f.path))) fs.rmSync(f.path, { force: true });
};

// The whole form: words and options, new pictures, then the button's own action (move, remove, add, draw).
carousels.post('/productions/:id/carousel', requireUser, uploadPictures.any(), async (req, res) => {
  const id = Number(req.params.id);
  const files = req.files || [];
  const notes = [];
  try {
    await saveForm(id, req, notes);
    const [act, n] = String(req.body.action || 'save').split(':');
    if (act === 'up' || act === 'down') carousel.move(id, Number(n), act, req.user.id);
    else if (act === 'remove') carousel.remove(id, Number(n), req.user.id);
    else if (act === 'add') carousel.addSlide(id, req.user.id);
    else if (act === 'render') {
      spawn(carousel.startRender(id));
      return back(res, `/productions/${id}`, [...notes, 'Drawing the slides. The page updates by itself.'].join('. '));
    }
    back(res, `/productions/${id}#slides`, [...notes, 'Saved.'].join('. '));
  } catch (e) {
    dropUnkept(id, files);
    back(res, `/productions/${id}#slides`, [...notes, e.message].join('. '), true);
  }
});

// "Generate the picture" or "Change this picture" for one slide, or a picture for every empty slide (lib/pictures.js):
// paid, so only the owner, with their own password, and with the box ticked. The form is saved first, so typed words are
// kept and each prompt reads its slide's words.
carousels.post('/productions/:id/carousel/generate', requireUser, requireRole('owner'), requireOwnLogin, uploadPictures.any(), async (req, res) => {
  const id = Number(req.params.id);
  const files = req.files || [];
  const notes = [];
  const [act, n] = String(req.body.action || '').split(':');
  const to = act === 'all' ? `/productions/${id}#generate-all` : `/productions/${id}#slide-${Number(n) + 1}`;
  try {
    if (production.get(id)?.kind !== 'carousel') throw new Error('This carousel does not exist.');
    await saveForm(id, req, notes);
    if (!confirmed(req.body, act === 'all' ? 'all' : n)) throw new Error(TICK);
    const fallback = { note: String(req.body.gen_note_all || '').trim() };
    const asked = act === 'all'
      ? emptyToGenerate(production.get(id)).map(i => ({ ...requestOf(req.body, i, { fallback }), branding: req.body.gen_branding_all || null }))
      : [requestOf(req.body, Number(n), { edit: act === 'edit' })];
    if (!asked.length) throw new Error('Every slide has its picture already.');
    const started = await pictures.start(id, asked, { userId: req.user.id });
    spawn(started.done);
    const what = act === 'all' ? `Generating ${pictures.batch(asked.length).text}` : `${act === 'edit' ? 'Changing' : 'Generating'} the picture (${pictures.COST})`;
    back(res, to, [...notes, `${what}. The page updates by itself`, ...new Set(asked.flatMap(r => pictures.notes(r.change || r.note)))].join('. '));
  } catch (e) {
    if (production.get(id)) dropUnkept(id, files);
    back(res, to, [...notes, e.message].join('. '), true);
  }
});

// Free, ffmpeg here: a few seconds, so the page waits for it.
carousels.post('/productions/:id/carousel/video', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    await carousel.makeVideo(id, { seconds: Number(req.body?.seconds) });
    const p = production.get(id);
    back(res, `/productions/${id}#video`, p.song_kind === 'file' ? 'The video version is ready, with your song.' : 'The video version is ready. Add your song to mix it in.');
  } catch (e) { back(res, `/productions/${id}#video`, e.message, true); }
});

carousels.get('/productions/:id/carousel/picture/:n', requireUser, (req, res) => {
  const p = production.get(req.params.id);
  const s = p?.kind === 'carousel' ? carousel.slidesOf(p)[Number(req.params.n)] : null;
  const file = s?.file && production.fileOf(p, s.file);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});

