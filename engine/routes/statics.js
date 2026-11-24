// Ad formats: the 4:5 and 1:1 versions of a finished video (lib/reframe.js) and static ads (lib/statics.js), both made
// on this laptop at no charge. A static has one form for its words, pictures, layouts and sizes, so taking a still,
// adding a picture or "Draw" never loses typed words.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { multerDest } from '../lib/brand-files.js';
import { json } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import { requireRole, atLeast } from '../lib/brand-request.js';
import { VOUCHERS } from '../lib/prompts/shared.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { money } from '../lib/market.js';
import { faceOf, nameOf } from '../lib/brandbook.js';
import { mascotOf } from '../lib/shots.js';
import * as production from '../lib/production.js';
import * as statics from '../lib/statics.js';
import * as reframe from '../lib/reframe.js';
import * as carousel from '../lib/carousel.js';
import * as overrides from '../lib/overrides.js';
import * as pictures from '../lib/pictures.js';
import { generateBox, requestOf, confirmed, TICK } from './pictures.js';
import { spawn } from '../lib/jobs.js';
import { statusPill, lookPicker } from './productions.js';
import { isLook, look as lookNamed } from '../lib/text-looks.js';
import { headlinesCard } from './batch.js';
import { busy as headlinesBusy } from '../lib/static-variants.js';

export const adFormats = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
// Where a form may send the person back to: a page of this app, never another site.
const local = (v, fallback) => (/^\/(units\/c?\d+|productions\/\d+)(#[\w-]+)?$/.test(String(v || '')) ? String(v) : fallback);

const PICTURES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif' };
const pictureExt = f => PICTURES[f.mimetype] || (/\.(hei[cf])$/i.exec(f.originalname || '')?.[0].toLowerCase() ?? '');
const uploadPictures = multer({
  storage: multer.diskStorage({ destination: multerDest('uploads'), filename: (req, f, cb) => cb(null, `stat-pic-${crypto.randomBytes(12).toString('hex')}${pictureExt(f)}`) }),
  limits: { fileSize: 50 * 1024 * 1024, files: 4 },
  fileFilter: (req, f, cb) => { const ok = Boolean(pictureExt(f)); if (!ok) req.refused = (req.refused || 0) + 1; cb(null, ok); },
});
const voucherOptions = (v, ctx) => html`<option value="">No voucher</option>${VOUCHERS(ctx).map(x => html`<option value="${x}" ${v === x ? raw('selected') : ''}>${money(x, ctx.market)} sign-up voucher</option>`)}`;

// ---------------------------------------------------------------- on other pages
// On each ad card of a unit's ad suggestions.
export const staticsButton = (setId, n) => html`<form method="post" action="/statics" class="row small">
  <input type="hidden" name="set" value="${setId}"><input type="hidden" name="n" value="${n}"><button>Make statics</button></form>`;

// ---------------------------------------------------------------- the static's page
const thumb = (p, slot) => `/productions/${p.id}/static/picture/${slot}`;
function pictureRow(req, p, d, slot, choices, locked) {
  const pic = d.pictures[slot];
  const from = pic?.from ? choices.find(c => c.id === pic.from.production) || production.get(pic.from.production) : null;
  return html`<li class="slide-edit" id="picture-${slot}">
    <div class="slide-pic">${pic ? html`<img src="${thumb(p, slot)}" alt="${statics.SLOTS[slot]}" loading="lazy">` : html`<div class="slide-empty small muted">No picture yet</div>`}</div>
    <div class="stack">
      <div class="row between"><b>${statics.SLOTS[slot]}</b>${pic ? html`<button class="link danger small" name="action" value="remove:${slot}" ${locked ? raw('disabled') : ''}>Remove</button>` : ''}</div>
      ${pic?.from ? html`<p class="small">A still from <a href="/productions/${pic.from.production}">#${pic.from.production}${from?.title ? ` ${from.title}` : ''}</a> at ${pic.from.at} s${pic.ai ? html` · <span class="warn-text">AI-made footage</span>` : ''}${pic.original ? html` · <span class="warn-text">another creator's video</span>` : ''}.</p>`
      : pic?.generated ? html`<p class="small"><span class="warn-text">AI-made</span> with ${pic.generated.model}${pic.generated.mode === 'edit' ? ', changed' : ''}${pic.generated.note ? `: ${pic.generated.note}` : ''}.</p>`
      : pic ? html`<label class="check small"><input type="checkbox" name="ai_${slot}" value="1" ${pic.ai ? raw('checked') : ''}> AI-generated picture</label>` : ''}
      <div class="grid-form slide-opts">
        <label>${pic ? 'Another picture' : 'Upload a picture'} <input type="file" name="picture_${slot}" accept="image/jpeg,image/png,image/webp,image/heic,.heic"></label>
        ${slot === 'screen' ? html`<p class="small muted">A screenshot of the app as it is today. Without one, the phone shows the photo.</p>` : choices.length ? html`<div class="stack">
          <label>Or a still from a video <select name="still_from_${slot}">${choices.map(c => html`<option value="${c.id}" ${pic?.from?.production === c.id ? raw('selected') : ''}>#${c.id} ${c.title || 'Untitled'}${c.radar_item_id === p.radar_item_id && p.radar_item_id ? ' (this unit)' : ''}</option>`)}</select></label>
          <label>At, in seconds <input name="still_at_${slot}" type="number" min="0" step="0.1" value="${pic?.from?.at ?? 1}"></label>
          <div class="form-actions"><button name="action" value="still:${slot}" ${locked ? raw('disabled') : ''}>Take the still</button></div></div>`
        : html`<p class="small muted">No finished video to take a still from yet.</p>`}
      </div>
      ${pictures.canStatic(slot) ? generateBox(req, p, { key: slot, current: pic?.file || null, choices: pictures.referenceChoices(p, slot),
        last: pictures.lastFor(p.id, slot), action: `/productions/${p.id}/static/generate#picture-${slot}` })
      : html`<p class="small muted">An app screenshot is never generated: it must show the real app.</p>`}
    </div></li>`;
}

function resultView(p, d) {
  const out = json(p.outputs, []).map((o, k) => ({ ...o, k }));
  if (!out.length) return '';
  const zip = out.find(o => o.kind === 'zip');
  const layouts = Object.keys(statics.LAYOUTS).filter(l => out.some(o => o.layout === l));
  return html`<section class="card" id="result" data-look-preview><div class="card-head"><h2>The statics${p.status === 'draft' ? html` <span class="pill warn">changed since: draw them again</span>` : ''}</h2>
      ${zip ? html`<a class="button primary" href="/productions/${p.id}/file/${zip.k}?download=1">Download all (zip)</a>` : ''}</div>
    ${layouts.map(l => html`<h3>${statics.LAYOUTS[l].name}</h3><ol class="slide-grid">${out.filter(o => o.layout === l).map(o => html`<li>
      <a href="/productions/${p.id}/file/${o.k}" target="_blank" rel="noopener"><img src="/productions/${p.id}/file/${o.k}" alt="${o.label}" loading="lazy"></a>
      <a class="small" href="/productions/${p.id}/file/${o.k}?download=1">Download ${o.ratio}</a></li>`)}</ol>`)}
    <ul class="small plain">
      <li><b>Where each size goes:</b> ${Object.entries(statics.SIZES).map(([k, s], i) => html`${i ? ' · ' : ''}${k} for ${s.use}`)}.</li>
      ${statics.anyAi(d) ? html`<li class="warn-text"><b>Turn on the AI label:</b> a picture is AI-made.</li>` : ''}
      <li>Nothing is published: upload the images in TikTok Ads or Meta, created paused, and read them back before they run.</li>
    </ul></section>`;
}

// The ad's own copy, when the static comes from an ad suggestion: what goes next to the image in Ads Manager.
const adCopy = (p, d) => (d.ad ? html`<section class="card"><h2>The ad's copy</h2>
  <p class="small muted">From ${p.radar_item_id ? html`<a href="/units/${p.radar_item_id}?set=${d.ad.set}#ad-${d.ad.n + 1}">ad ${d.ad.n + 1}</a>` : `ad ${d.ad.n + 1}`}${d.ad.funnel ? ` (${d.ad.funnel})` : ''}. Paste it next to the image.</p>
  <textarea class="copy" readonly rows="4">${d.ad.primary_text || ''}\n\nHeadline: ${d.ad.headline || ''}\nButton: ${d.ad.cta_button || ''}</textarea></section>` : '');

function designForm(req, p, d) {
  const w = d.words;
  const ctx = brandCtx();
  const mascot = mascotOf(ctx);
  const face = faceOf(ctx);
  const name = nameOf(ctx).everyday;
  const locked = p.status === 'running';
  const { blocking, cautions, warnings, notes } = statics.checks(d);
  const anyway = cautions.length > 0;
  const past = overrides.last('static_draw', p.id);
  const choices = statics.stillChoices(p.radar_item_id);
  const ai = statics.anyAi(d);
  return html`<form method="post" action="/productions/${p.id}/static" enctype="multipart/form-data" class="card stack" id="design">
    <input type="hidden" name="layouts_sent" value="1">
    <div class="card-head"><h2>Words</h2><span class="small muted">Only claims from the Brand brain's Offer section.</span></div>
    <div class="grid-form">
      <label class="span2">Name <input name="title" value="${p.title || ''}" maxlength="120"></label>
      <label class="span2">Headline: the big words <textarea name="headline" rows="2" maxlength="120">${w.headline}</textarea></label>
      <label>Line under it (optional) <input name="sub" value="${w.sub}" maxlength="120"></label>
      <label>Button <input name="cta" value="${w.cta}" maxlength="24" placeholder="e.g. Download"></label>
      ${ctx.capabilities.vouchers ? html`<label>Voucher <select name="voucher">${voucherOptions(w.voucher, ctx)}</select></label>` : ''}
      <label>Big number or statement (One big number) <input name="big" value="${w.big}" maxlength="16" placeholder="e.g. 1 swipe"></label>
      ${[0, 1, 2].map(i => html`<label>Reason ${i + 1} (Three reasons) <input name="point_${i}" value="${w.points[i]}" maxlength="70"></label>`)}
      <label>Label on the first photo (Before and after) <input name="before" value="${w.before}" maxlength="24"></label>
      <label>Label on the second photo <input name="after" value="${w.after}" maxlength="24"></label>
    </div>
    <p class="small muted">${w.voucher && ctx.capabilities.vouchers ? `With a voucher, every image says: "${statics.voucherLine(w.voucher, ctx)}" ` : ''}The checks warn when the words name another amount or "up to". You decide.</p>

    <h2>Comment reply</h2>
    <div class="grid-form">
      <label>Their handle <input name="comment_handle" value="${d.comment.handle}" maxlength="30" placeholder="e.g. jip.eats"></label>
      <label class="span2">The comment, pasted as it was written <textarea name="comment_text" rows="2" maxlength="220">${d.comment.text}</textarea></label>
      <label class="check span2"><input type="checkbox" name="comment_real" value="1" ${d.comment.real ? raw('checked') : ''}> This is a real comment someone left on our post, pasted as it was written.</label>
    </div>

    <h2>Pictures</h2>
    <ol class="plain slides-edit">${Object.keys(statics.SLOTS).map(slot => pictureRow(req, p, d, slot, choices, locked))}</ol>
    <p class="small muted">Check that a picture is ours or free to use. An AI person shown as a customer can mislead viewers: the team decides. A still comes from the video's footage without words when there is one.</p>

    <h2>Layouts and sizes</h2>
    <div class="grid-form">${Object.entries(statics.LAYOUTS).filter(([k]) => k !== 'voucher' || ctx.capabilities.vouchers).map(([k, l]) => html`<label class="check"><input type="checkbox" name="layout" value="${k}" ${d.layouts.includes(k) ? raw('checked') : ''}>
      <span><b>${l.name}</b>: ${l.hint}.</span></label>`)}</div>
    <div class="grid-form">${Object.entries(statics.SIZES).map(([k, s]) => html`<label class="check"><input type="checkbox" name="size" value="${k}" ${d.sizes.includes(k) ? raw('checked') : ''}>
      <span><b>${s.label}</b>: ${s.use}.</span></label>`)}</div>
    <div class="grid-form">
      <label>Colour of the Minimal layout <select name="colour">${Object.entries(statics.COLOURS).map(([k, l]) => html`<option value="${k}" ${d.colour === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
      ${mascot ? html`<label class="check"><input type="checkbox" name="mascot" value="1" ${d.mascot ? raw('checked') : ''} ${statics.mascotReady(ctx) ? '' : raw('disabled')}>
        <span>Add ${mascot.name}${statics.mascotReady(ctx) ? '' : html` <span class="small muted">(its reference sheet is not on this machine)</span>`}</span></label>` : ''}
      <label class="check"><input type="checkbox" name="wordmark" value="1" ${d.wordmark ? raw('checked') : ''}>
        <span>Show the name "${name}"</span></label>
      ${face ? html`<label class="check"><input type="checkbox" name="face" value="1" ${d.face ? raw('checked') : ''}>
        <span>Sign with the face <span class="small muted">(the brand book's wink, beside "${name}")</span></span></label>` : ''}
      ${ai ? html`<label class="check span2"><input type="checkbox" name="no_ai_customer" value="1" ${d.no_ai_customer ? raw('checked') : ''}> The AI-made picture shows no AI person as a customer.</label>` : ''}
    </div>
    <p class="small muted">In 9:16 the words stay out of the top 14% and the bottom 35%, and clear of the buttons on the right. 4:5 and 1:1 keep a margin.</p>

    ${blocking.length ? html`<ul class="small bad-text">${blocking.map(x => html`<li>${x}</li>`)}</ul>` : ''}
    ${cautions.length || warnings.length ? html`<ul class="small warn-text" id="warnings">${[...cautions, ...warnings].map(x => html`<li>${x}</li>`)}</ul>` : ''}
    ${notes.length ? html`<ul class="small muted" id="precedents">${notes.map(x => html`<li>${x}</li>`)}</ul>` : ''}
    ${anyway ? html`<p class="small">These are warnings, not rules: the team decides. "Draw anyway" draws it as it is and records who chose it.</p>` : ''}
    ${past ? html`<p class="small muted">Last drawn past its warnings by ${overrides.byLine(past)}.</p>` : ''}
    <div class="form-actions row">
      <button class="primary" name="action" value="${anyway ? 'draw_anyway' : 'draw'}" ${locked ? raw('disabled') : ''}>${anyway ? 'Draw anyway' : 'Draw'}</button>
      <button name="action" value="save" ${locked ? raw('disabled') : ''}>Save</button>
      ${carousel.ready() ? html`<span class="small muted">${d.layouts.length * d.sizes.length} image${d.layouts.length * d.sizes.length === 1 ? '' : 's'}, about a second or two each, free.</span>`
      : html`<span class="small bad-text">Drawing needs Google Chrome on this machine.</span>`}
    </div>
  </form>`;
}

adFormats.get('/productions/:id', requireUser, (req, res, next) => {
  const p = production.get(req.params.id);
  if (!p || p.kind !== 'static') return next();
  const d = statics.designOf(p);
  const running = p.status === 'running';
  res.send(page(req, p.title || `Static #${p.id}`, html`
    ${flash(req)}
    ${pageHead({ back: p.radar_item_id ? [`/units/${p.radar_item_id}#ads`, 'Content unit'] : ['/productions', 'Productions'], title: p.title || `Static #${p.id}`, pill: statusPill(p),
      lead: `Static ad · ${d.layouts.length} layout${d.layouts.length === 1 ? '' : 's'} × ${d.sizes.length} size${d.sizes.length === 1 ? '' : 's'} · drawn on this laptop, free` })}
    ${running ? html`<section class="card"><p class="warn-text" role="status"><b>Drawing:</b> ${p.stage || 'starting'}…</p></section>` : ''}
    ${p.status === 'error' && p.error ? html`<section class="card"><p class="bad-text">${p.error}</p></section>` : ''}
    ${resultView(p, d)}
    ${headlinesCard(p)}
    ${adCopy(p, d)}
    <section class="card stack" id="look"><h2>Text look</h2>${lookPicker(p, { current: isLook(p.look) ? p.look : null, fallback: 'brand' })}
      <p class="small muted" id="look-now" data-look-preview>Now: <b>${isLook(p.look) ? lookNamed(p.look).label : 'the layouts\' brand type'}</b>. A TikTok or Instagram look draws the headline, the big number and the line under it like native text, for example over your photo. Drawn statics are drawn again, free.</p></section>
    ${designForm(req, p, d)}
    <section class="card small muted">Made ${localTime(p.created_at)}${p.finished_at ? ` · last drawn ${localTime(p.finished_at)}` : ''}.
      ${atLeast(req.membership?.role, 'owner') && !running ? html`<form method="post" action="/productions/${p.id}/delete"><button class="link danger">Delete this static and its files</button></form>` : ''}</section>
  `, { refresh: running || headlinesBusy(p.id) ? 2 : pictures.busy(p.id) ? 3 : 0 }));
});

// ---------------------------------------------------------------- actions
// A new static: from an ad suggestion (set, n), from a finished production (a still of its video), or typed words with
// an optional picture.
adFormats.post('/statics', requireUser, uploadPictures.single('picture'), async (req, res) => {
  const from = req.body.from_production ? `/productions/${Number(req.body.from_production)}` : req.body.set ? '/ideas' : '/productions';
  try {
    const id = await statics.create({ setId: req.body.set ?? null, n: req.body.n, fromProduction: Number(req.body.from_production) || null,
      title: req.body.title, headline: req.body.headline, voucher: req.body.voucher, file: req.file || null, ai: req.body.ai === '1', userId: req.user.id });
    back(res, `/productions/${id}#design`, 'Check the words and pictures, pick the layouts and sizes, then draw.');
  } catch (e) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    if (req.refused) return back(res, from, 'That file is not a picture: use jpg, png, webp or heic.', true);
    back(res, from, e.message, true);
  }
});

// The words and choices of the form, and its new pictures. `notes` gets what happened.
async function saveForm(id, req, notes) {
  statics.save(id, req.body, req.user.id);
  for (const f of req.files || []) {
    const slot = /^picture_(\w+)$/.exec(f.fieldname)?.[1];
    if (!slot || !Object.hasOwn(statics.SLOTS, slot)) { fs.rmSync(f.path, { force: true }); continue; }
    await statics.setPicture(id, slot, f, { ai: req.body[`ai_${slot}`] === '1' });
    notes.push(`${statics.SLOTS[slot]} added`);
  }
  if (req.refused) notes.push(`${req.refused} file${req.refused === 1 ? ' was' : 's were'} not a picture (jpg, png, webp or heic)`);
}
const dropUnkept = (id, files) => {
  const kept = Object.values(statics.designOf(production.get(id)).pictures).map(x => x?.file);
  for (const f of files) if (fs.existsSync(f.path) && !kept.includes(path.basename(f.path))) fs.rmSync(f.path, { force: true });
};

// The whole form: words and choices, new pictures, then the button's own action (remove, still, draw).
adFormats.post('/productions/:id/static', requireUser, uploadPictures.any(), async (req, res) => {
  const id = Number(req.params.id);
  const files = req.files || [];
  const notes = [];
  try {
    await saveForm(id, req, notes);
    const [act, slot] = String(req.body.action || 'save').split(':');
    if (act === 'remove') statics.removePicture(id, slot);
    else if (act === 'still') {
      await statics.takeStill(id, slot, { from: Number(req.body[`still_from_${slot}`]), at: req.body[`still_at_${slot}`] });
      notes.push('The still is taken');
    } else if (act === 'draw' || act === 'draw_anyway') {
      spawn(statics.startDraw(id, { anyway: act === 'draw_anyway', userId: req.user.id }));
      return back(res, `/productions/${id}`, [...notes, 'Drawing the statics. The page updates by itself.'].join('. '));
    }
    back(res, `/productions/${id}#design`, [...notes, 'Saved.'].join('. '));
  } catch (e) {
    dropUnkept(id, files);
    back(res, `/productions/${id}#design`, [...notes, e.message].join('. '), true);
  }
});

// "Generate the picture" or "Change this picture" for one slot (lib/pictures.js): paid, so only the owner, with their own
// password, and with the box ticked. The form is saved first, so typed words are kept and the prompt reads them.
adFormats.post('/productions/:id/static/generate', requireUser, requireRole('owner'), requireOwnLogin, uploadPictures.any(), async (req, res) => {
  const id = Number(req.params.id);
  const files = req.files || [];
  const notes = [];
  const [act, slot] = String(req.body.action || '').split(':');
  const to = `/productions/${id}#picture-${Object.hasOwn(statics.SLOTS, slot) ? slot : 'main'}`;
  try {
    if (production.get(id)?.kind !== 'static') throw new Error('This static does not exist.');
    await saveForm(id, req, notes);
    if (!confirmed(req.body, slot)) throw new Error(TICK);
    const r = requestOf(req.body, slot, { edit: act === 'edit' });
    const started = await pictures.start(id, [r], { userId: req.user.id });
    spawn(started.done);
    back(res, to, [...notes, `${act === 'edit' ? 'Changing' : 'Generating'} the picture (${pictures.COST}). The page updates by itself`, ...pictures.notes(r.change || r.note)].join('. '));
  } catch (e) {
    if (production.get(id)) dropUnkept(id, files);
    back(res, to, [...notes, e.message].join('. '), true);
  }
});

adFormats.get('/productions/:id/static/picture/:slot', requireUser, (req, res) => {
  const p = production.get(req.params.id);
  const pic = p?.kind === 'static' ? statics.designOf(p).pictures[req.params.slot] : null;
  const file = pic?.file && production.fileOf(p, pic.file);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});

// Free: ffmpeg on this laptop, a few seconds for both, so the page waits for it (like mixing a song).
adFormats.post('/productions/:id/reframe', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  const to = local(req.body.back, `/productions/${id}#formats`);
  try {
    const made = await reframe.make(id, { mode: String(req.body.mode || 'blur') });
    back(res, to, `${made.map(o => o.label).join(' and ')} are ready, and checked.`);
  } catch (e) { back(res, to, e.message, true); }
});
