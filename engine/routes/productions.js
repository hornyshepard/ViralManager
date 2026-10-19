// Productions (lib/production.js): what the platform made from the Radar or from someone's upload, with the shot list,
// the estimate, the approval click, live progress, the result and its downloads, the checks and the song.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { UPLOAD_DIR } from '../lib/config.js';
import { one, all, json } from '../lib/db.js';
import * as htmlKit from '../lib/html.js';
import { html, raw, page, pageHead, flash, localTime, tabs, UNIT_TABS, castChip, face } from '../lib/html.js';
import { requireUser, requireAdmin, requireOwnLogin } from '../lib/auth.js';
import * as approval from '../lib/approval.js';
import { SCRIPT_DURATIONS, BRANDING, BRANDING_HINT, brandingOf } from '../lib/claude.js';
import * as production from '../lib/production.js';
import * as endClip from '../lib/end-clip.js';
import * as shotlist from '../lib/shots.js';
import { framePrompt, shotPrompt } from '../lib/hypit-source.js';
import * as song from '../lib/song.js';
import * as swaptest from '../lib/swaptest.js';
import * as overrides from '../lib/overrides.js';
import { spawn } from '../lib/jobs.js';
import { swapPanel } from './characters.js';
import { briefView, mediaList } from '../lib/adapt.js';
import * as reframe from '../lib/reframe.js';
import { canFindFaces } from '../lib/layout.js';
import { voiceCard, voiceCost } from './voice.js';
import { draftCard } from './posting.js';
import { accountFields, pickedAccount, accountLine } from './account-plans.js';
import * as plans from '../lib/account-plans.js';
import { readySection, hooksForm } from './batch.js';
import { active as queueActive } from '../lib/batch.js';
import * as lookChoice from '../lib/look-choice.js';
import { LOOKS, GROUPS, BACKGROUNDS, pickerLooks, pieceLook, isLook, look as lookNamed } from '../lib/text-looks.js';
// vetto-production: the "Before you pay" hints. vetto-flow: the content method on this page (recipe, review grid,
// retries line); free, and it blocks nothing.
import { beforePayingView, recipeCard, qaGridCard, retriesLine } from './method.js';

export const productions = Router();
// Back to a page with a message; a #part of the address stays after the message.
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

const MEDIA = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const UPLOAD_LIMIT = 500 * 1024 * 1024;
export const uploadMedia = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, file, cb) => cb(null, `src-${crypto.randomBytes(12).toString('hex')}${MEDIA[file.mimetype] || ''}`) }),
  limits: { fileSize: UPLOAD_LIMIT },
  fileFilter: (req, file, cb) => cb(null, Boolean(MEDIA[file.mimetype])),
});
// A song file: mp3, m4a, wav or aac, by its type or, when the browser sends a generic type, by its extension.
const uploadSong = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, file, cb) => cb(null, `song-${crypto.randomBytes(12).toString('hex')}${song.audioExt(file)}`) }),
  limits: { fileSize: UPLOAD_LIMIT },
  fileFilter: (req, file, cb) => { const ok = Boolean(song.audioExt(file)); if (!ok) req.songRefused = true; cb(null, ok); },
});

const usd = x => (x === null || x === undefined ? '–' : `$${Number(x).toFixed(2)}`);

// ---------------------------------------------------------------- the text look picker (lib/text-looks.js)
// Where the look picker goes: a container named "look-picker" that carries the address, the target and the current look.
// It holds vetto-design's picker (lookBar in lib/html.js, its keys in public/app.js) with the looks of lib/text-looks.js,
// and beside it TikTok's backgrounds for the look in use; without lookBar, a plain select posts the choice (POST
// /productions/:id/look, below). Inside another form (a carousel's slides) a picker cannot be a form of its own, so the
// select is that form's field `name` and is saved with it.
const optionsOf = current => Object.entries(GROUPS).map(([g, label]) => html`<optgroup label="${label}">${Object.values(LOOKS).filter(L => L.group === g)
  .map(L => html`<option value="${L.id}" ${String(current).split('@')[0] === L.id ? raw('selected') : ''}>${L.key} · ${L.label}${L.preset ? ' (preset)' : ''}</option>`)}</optgroup>`);
export function lookPicker(p, { target = 'piece', current = null, fallback = null, name = null, back = null } = {}) {
  const action = `/productions/${p.id}/look`;
  const shown = current || fallback || '';
  const bg = String(current || '').split('@')[1] || '';
  const bgSelect = html`<label class="inline">Background <select name="bg"><option value="">As the look</option>${Object.entries(BACKGROUNDS).map(([k, l]) => html`<option value="${k}" ${bg === k ? raw('selected') : ''}>${l}</option>`)}</select></label>`;
  if (typeof htmlKit.lookBar === 'function' && !name) {
    const base = String(shown).split('@')[0];
    return html`<div class="look-picker" data-look-picker data-action="${action}" data-target="${target}" data-current="${shown}">${raw(String(htmlKit.lookBar({ looks: pickerLooks(), current: base, action, target })))}
      ${base ? html`<form method="post" action="${action}" class="row small look-bg"><input type="hidden" name="target" value="${target}"><input type="hidden" name="look" value="${base}">${back ? html`<input type="hidden" name="back" value="${back}">` : ''}
        ${bgSelect}<button>Use it</button></form>` : ''}</div>`;
  }
  const select = (field, label) => html`<label class="inline">${label} <select name="${field}"><option value="">${target === 'piece' ? `Default (${lookNamed(fallback).label})` : 'As the piece'}</option>${optionsOf(current)}</select></label>`;
  if (name) return html`<div class="look-picker" data-look-picker data-action="${action}" data-target="${target}" data-current="${shown}">${select(name, 'Text look')}</div>`;
  return html`<div class="look-picker" data-look-picker data-action="${action}" data-target="${target}" data-current="${shown}">
    <form method="post" action="${action}" class="row small">
      <input type="hidden" name="target" value="${target}">${back ? html`<input type="hidden" name="back" value="${back}">` : ''}
      ${select('look', target === 'piece' ? 'Text look' : 'Look')}
      ${bgSelect}
      <button>Use it</button></form></div>`;
}
// The look card on a video's page: the piece's look, and each beat's and each text's over the footage.
function lookCard(p) {
  if (!['generate', 'upload', 'variant'].includes(p.kind)) return '';
  const words = json(p.kind === 'generate' ? p.script : p.overlay, null);
  const beats = words?.beats || [];
  const layers = (json(p.layers, []) || []).map((l, i) => ({ ...l, n: i + 1 })).filter(l => l.kind === 'text');
  const picked = json(p.looks, {})?.layer || {};
  const route = production.restyleRoute(p);
  return html`<section class="card stack" id="look"><h2>Text look</h2>${lookPicker(p, { current: isLook(p.look) ? p.look : null, fallback: pieceLook({ ...p, look: null }) })}
    <p class="small muted" id="look-now" data-look-preview>Now: <b>${lookNamed(pieceLook(p)).label}</b>. ${p.status === 'running' ? 'It is being rendered now; the page updates by itself.'
      : route ? `A new look renders again on this laptop, free${route === 'footage' ? ', over the footage without text' : ''}.` : p.kind === 'generate' && p.status !== 'done' ? 'A new look is used when the video is made.' : 'A new look is used the next time it is rendered.'}
      TikTok and Instagram looks by default; the brand look for Branded pieces and campaigns. Keys 1-8 TikTok, letters Instagram, 0 brand.</p>
    ${p.status === 'done' && p.error && /new look/.test(p.error) ? html`<p class="small warn-text">${p.error}</p>` : ''}
    ${beats.length || layers.length ? html`<details><summary class="small">A look for one text (${beats.length + layers.length})</summary><ul class="plain stack">
      ${beats.map((b, i) => html`<li class="stack"><span class="small">Beat ${i + 1} · ${b.text}</span>${lookPicker(p, { target: `beat:${i + 1}`, current: isLook(b.look) ? b.look : null, fallback: pieceLook(p) })}</li>`)}
      ${layers.map(l => html`<li class="stack"><span class="small">Text ${l.n} over the footage · ${l.text}</span>${lookPicker(p, { target: `layer:${l.n}`, current: isLook(picked[l.n]) ? picked[l.n] : null, fallback: pieceLook(p) })}</li>`)}
    </ul></details>` : ''}</section>`;
}
// The team's material from the adaptation chat, as it was placed on this video (lib/material.js layersFor).
const volumeOf = g => (g <= 0.35 ? 'low' : g >= 1 ? 'high' : 'normal');
function layersCard(p) {
  const layers = json(p.layers, []) || [];
  if (!layers.length) return '';
  return html`<section class="card"><h2>Your material on top</h2>
    ${mediaList(layers.map(l => ({ ...l, from_s: l.from, volume: volumeOf(l.gain) })))}
    <p class="small muted">From the adaptation chat, on top of the footage, which stays underneath; the words stay above it.${p.kind === 'generate' ? ' The footage without text keeps it too, so its variants show it.' : ''}</p></section>`;
}
const STATUS = { draft: ['shot list', 'muted'], writing: ['writing', 'warn'], running: ['in production', 'warn'], pictures: ['pictures to check', 'warn'], done: ['ready', 'ok'], error: ['failed', 'bad'] };
const CAROUSEL = { draft: ['draft', 'muted'], running: ['drawing', 'warn'] };
export const statusPill = p => {
  const [label, cls] = ['carousel', 'static'].includes(p.kind) && CAROUSEL[p.status] ? CAROUSEL[p.status] : p.status === 'draft' && p.script_status === 'pending' ? ['writing', 'warn'] : p.status === 'draft' && p.script_status === 'error' ? ['failed', 'bad'] : STATUS[p.status] || [p.status, 'muted'];
  return html`<span class="pill ${cls}">${label}</span>`;
};
const axisLabel = p => production.AXES[p.variant_axis]?.label || p.variant_axis || '';
const kindLabel = p => (p.kind === 'variant' ? `Variant · ${axisLabel(p).toLowerCase()}`
  : p.kind === 'carousel' ? `Carousel · ${(json(p.slides, []) || []).length} slides`
  : p.kind === 'static' ? `Static ad · ${json(p.outputs, []).filter(o => o.kind === 'image').length} images`
  : p.kind === 'generate' ? `Generated${p.mascot ? ' · with BLOB' : ' · no mascot'}${p.parent_id ? ' · style variant' : ''}` : production.sourceLabel(p));

// How branded the piece is (claude.BRANDING), picked by the team per piece: "Light" unless a person picks another.
export const brandingSelect = (value = null) => html`<label class="inline" title="Branding is a choice per piece">Branding <select name="branding">${Object.entries(BRANDING).map(([k, label]) => html`<option value="${k}" title="${BRANDING_HINT[k]}" ${k === brandingOf(value) ? raw('selected') : ''}>${label}</option>`)}</select></label>`;
// "Add the brand end clip": ticked by default only for a branded piece (public/app.js ticks it when Branded is picked).
const endClipBox = (last = null) => {
  const c = endClip.current();
  if (!c) return '';
  const on = last ? production.wantsEndClip(last) : false;
  return html`<label class="check" title="The real app after the shots, at no charge"><input type="checkbox" name="end_clip" value="1" data-follows="branding" ${on ? raw('checked') : ''}> Add the brand end clip (${c.duration} s)</label>
    <input type="hidden" name="end_clip_box" value="1">`;
};
// The box's value from a form: ticked or not when the form had it, else left to the level's default.
export const endClipOf = body => (body.end_clip_box === '1' ? body.end_clip === '1' : undefined);

// The adaptation forms for one Radar save: write (or rewrite) the shot list with the mascot on or off, its branding level
// and the brand end clip. A new shot list is made for an account (routes/account-plans.js accountFields, when there are
// accounts): it starts from that account's branding and look. A shot list written again keeps the account it has.
export function developForm(itemId, n, adaptation, last = null, userId = null) {
  const mascot = last ? Boolean(last.mascot) : false;
  return html`<form method="post" action="/radar/${itemId}/adaptations/${n}/develop" class="row small">
    <label class="check" title="Only when Dumitru or Alina said yes to BLOB in this piece"><input type="checkbox" name="mascot" value="1" ${mascot ? raw('checked') : ''}> with BLOB (only with Dumitru's or Alina's yes)</label>
    ${(!last && accountFields(userId)) || brandingSelect(last?.branding)}${endClipBox(last)}
    <select name="duration">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === (last?.duration || production.defaultDuration(adaptation)) ? raw('selected') : ''}>${d} s</option>`)}</select>
    <button>${last ? 'Write the shot list again' : 'Write the shot list'}</button></form>`;
}

// The same for a sprint concept (lib/concept-production.js), on its page and its production's page. As above, BLOB is
// never ticked for you; the box keeps a person's earlier tick.
export function produceForm(conceptId, last = null, length = 10) {
  return html`<form method="post" action="/concepts/${conceptId}/produce" class="row small">
    <label class="check" title="Only when Dumitru or Alina said yes to BLOB in this piece"><input type="checkbox" name="mascot" value="1" ${last?.mascot ? raw('checked') : ''}> with BLOB (only with Dumitru's or Alina's yes)</label>
    ${brandingSelect(last?.branding)}${endClipBox(last)}
    <select name="duration">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === (last?.duration || length) ? raw('selected') : ''}>${d} s</option>`)}</select>
    <button>${last ? 'Write the shot list again' : 'Make the video'}</button></form>`;
}
// A video ad's shot list (lib/ad-video.js), written again from its ad suggestion.
const adScriptForm = p => html`<form method="post" action="/units/${p.radar_item_id}/ads/${p.ad_set_id}/${p.ad_n}/video" class="row small">
  <label class="check" title="Only when Dumitru or Alina said yes to BLOB in this piece"><input type="checkbox" name="mascot" value="1" ${p.mascot ? raw('checked') : ''}> with BLOB (only with Dumitru's or Alina's yes)</label>
  ${brandingSelect(p.branding)}${endClipBox(p)}
  <select name="duration">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === p.duration ? raw('selected') : ''}>${d} s</option>`)}</select>
  <button>Write the shot list again</button></form>`;
// What a video ad was made from: the ad suggestion, with a link back to its card.
const isAd = p => p.ad_set_id !== null && p.ad_set_id !== undefined;
const adLink = p => `/units/${p.radar_item_id}?set=${p.ad_set_id}#ad-${Number(p.ad_n) + 1}`;
const adBrief = (p, a) => html`<section class="card"><h2>The ad</h2><p class="hook small-hook">${a.hook}</p>
  <p class="small">${a.primary_text}</p><p class="small"><b>${a.headline}</b> · button: ${a.cta_button}${a.voucher ? ` · €${a.voucher} sign-up voucher` : ''}</p>
  <p class="small muted">${[a.funnel, a.angle, a.objection ? `objection: ${a.objection}` : a.pain ? `pain: ${a.pain}` : ''].filter(Boolean).join(' · ')}</p>
  <p class="small"><a href="/units/${p.radar_item_id}?set=${a.set}#ad-${Number(a.n) + 1}">Open the ad</a></p></section>`;
// What a concept's production, or its variant, was made from: the concept instead of an adaptation.
const conceptBrief = c => html`<section class="card"><h2>The concept</h2><p class="hook small-hook">${c.hook}</p>
  <p class="small">${[c.angle, c.format].filter(Boolean).join(' · ')}</p>${c.mechanism ? html`<p class="small muted">${c.mechanism}</p>` : ''}
  <p class="small"><a href="/concepts/${c.concept_id}">Open the concept</a></p></section>`;

// "Adapt it": the team's own video or photo, made for an account when there are accounts (its branding, look and length).
export function uploadForm({ itemId = null, adaptations = [], userId = null } = {}) {
  return html`<form method="post" action="/productions/upload" enctype="multipart/form-data" class="grid-form">
    ${itemId ? html`<input type="hidden" name="radar_item_id" value="${itemId}">` : ''}
    <label class="span2">Your video or photo (mp4, mov, webm, jpg, png) <input type="file" name="file" required accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"></label>
    ${adaptations.length ? html`<label class="span2">Adapt it as <select name="adaptation">${adaptations.map((a, n) => html`<option value="${n}">${n + 1}. ${a.title}</option>`)}<option value="">Let Claude find the angle</option></select></label>` : ''}
    <div class="span2 stack">${accountFields(userId) || brandingSelect()}</div>
    <p class="small muted span2">Claude writes the words for it from the Brand brain, the ADC notes and the adaptation; the FeedMe design is put over it and rendered on this laptop, with no charge. A video keeps its own sound and up to ${production.UPLOAD_MAX_SECONDS} s, or its account's length, up to ${production.UPLOAD_LONGEST_SECONDS} s; a photo becomes a ${production.PHOTO_SECONDS} s video and a 9:16 static.</p>
    <div class="span2 form-actions"><button class="primary">Adapt it</button></div>
  </form>`;
}

// The latest production per adaptation, for the Radar page.
export function productionLine(p) {
  if (!p) return '';
  const out = json(p.outputs, []).map((o, k) => ({ ...o, k })).filter(o => p.kind !== 'carousel' || o.kind === 'zip');
  if (p.kind === 'carousel') {
    return html`<p class="small"><a href="/productions/${p.id}">#${p.id} · ${kindLabel(p)}</a> ${statusPill(p)}
      ${out.map(o => html` · <a href="/productions/${p.id}/file/${o.k}?download=1">Download all slides</a>`)}</p>`;
  }
  return html`<p class="small"><a href="/productions/${p.id}">#${p.id} · ${kindLabel(p)}</a> ${statusPill(p)}
    ${p.status === 'draft' && p.script_status === 'done' ? html` · about ${usd(p.estimate_usd)} to generate` : ''}
    ${out.map((o, k) => (o.kind === 'sheet' ? '' : html` · <a href="/productions/${p.id}/file/${k}?download=1">Download ${o.label.toLowerCase()}</a>`))}</p>`;
}

// The lock as a list, on this page and the concept page. Scripts from before the capture, light and props fields show
// the light they kept in the scene, and the capture the prompts fall back to.
const CAPTURE_LABEL = { handheld: 'a phone in a hand', propped: 'a phone propped on a surface' };
export function lockView(lock) {
  // One of our characters is a cast chip (face, name, look; lib/html.js): its approved pictures go with every first frame that shows it.
  const named = list => (list.length ? list.map((x, i) => html`${i ? html`<br>` : ''}${x.character
    ? html`${castChip(x)} <span class="small muted">our AI character, his approved pictures in every frame that shows him</span>`
    : html`<b>${x.name}</b>: ${x.look}`}`) : '–');
  return html`<dl class="dl">
    <dt>Cast</dt><dd>${named(lock.cast)}</dd>
    <dt>Place</dt><dd>${[lock.scene.place, lock.scene.palette].filter(Boolean).join(' · ') || '–'}</dd>
    <dt>Light</dt><dd>${shotlist.lightOf(lock) || '–'}</dd>
    <dt>Props</dt><dd>${(lock.scene.props || []).join(', ') || '–'}</dd>
    <dt>Filmed on</dt><dd>${CAPTURE_LABEL[shotlist.captureOf(lock.capture)]}${lock.capture ? '' : ' (not set)'}</dd>
    <dt>Food</dt><dd>${named(lock.food)}</dd></dl>`;
}

// What a shot opens on and ends with, and the two prompts the models get, exactly as they are sent.
export function shotDetail(sc, s, i, mascot) {
  return html`${s.opening ? html`<span class="meta">Opens on: ${s.opening}</span>` : ''}${s.end_state ? html`<span class="meta">Ends: ${s.end_state}</span>` : ''}
    <details><summary class="small">Prompts for the models</summary>
      <p class="small"><b>First frame (Nano Banana Pro)</b><br>${framePrompt(sc, s, { mascot, index: i }).split('\n').map((l, k) => html`${k ? html`<br>` : ''}${l}`)}</p>
      <p class="small"><b>Clip (Seedance 2.0 Mini)</b><br>${shotPrompt(sc, s) || '–'}</p></details>`;
}

// The TikTok sound to add when posting, said where the video is downloaded.
const tiktokSound = p => (p.song_kind === 'tiktok' ? html`<p class="warn-text"><b>Add this sound in TikTok when posting:</b>
  ${p.song_url ? html`<a href="${p.song_url}" target="_blank" rel="noopener noreferrer">${p.song_title}</a>` : p.song_title}. The export keeps no music, only its own sound.</p>` : '');

// The brand end clip (lib/end-clip.js): the real app after the shots of a generated video, set on the Brand brain page,
// added only when the team ticks it for this video. Before the video is made it says what the next generation will do;
// after, what it was made with.
function endClipLine(p) {
  const c = endClip.current();
  const link = html`<a href="/brand#end-clip">${c ? 'Change it on the Brand brain' : 'Set it on the Brand brain'}</a>`;
  if (production.REWRITABLE.includes(p.status) && !production.canPickUp(p)) {
    if (!c) return html`<p class="small muted"><b>No brand end clip yet.</b> ${link}.</p>`;
    return production.wantsEndClip(p)
      ? html`<p class="small"><b>Brand end clip:</b> ticked. ${c.duration} s of the real app play after the shots, under the end card, at no charge. The video will be ${Math.round((Number(p.duration) + c.duration) * 10) / 10} s. ${link}.</p>`
      : html`<p class="small muted"><b>Brand end clip:</b> not added. The video will be ${p.duration} s. ${link}.</p>`;
  }
  const used = json(p.end_clip, null);
  return used ? html`<p class="small"><b>Brand end clip:</b> included as the last shot, ${used.duration} s of the real app under the end card. The video is ${production.lengthOf(p)} s. ${link}.</p>`
    : html`<p class="small muted">Made without the brand end clip. ${link}.</p>`;
}

function shotListView(sc, mascot) {
  if (!sc?.locked) return html`<p class="muted">No shot list yet.</p>`;
  return html`
    ${lockView(sc.locked)}
    <table class="tbl"><thead><tr><th>Time</th><th>Shot</th><th>On screen</th></tr></thead><tbody>
      ${sc.shots.map((s, i) => html`<tr><td class="time">${s.start}–${s.end} s</td><td class="concept-cell">${sc.locked.cast.filter(x => x.character && (s.uses || []).includes(x.name)).map(x => html`<span class="shot-faces">${face(x.character, { size: 20 })}</span>`)}${s.action}<span class="meta">${[s.camera, s.emotion].filter(Boolean).join(' · ')}</span>${shotDetail(sc, s, i, mascot)}</td>
        <td>${(sc.beats || []).filter(b => b.start < s.end && b.end > s.start).map(b => html`<span class="${['pink', 'coral'].includes(b.style) ? 'coral-text' : ''}">${b.text}</span> `)}</td></tr>`)}
    </tbody></table>
    <p><b>End card:</b> ${sc.cta || '–'} · <b>Caption:</b> ${sc.caption || '–'}</p>`;
}

function outputsView(p) {
  const out = json(p.outputs, []);
  if (!out.length) return '';
  return html`<section class="card" id="result" data-look-preview><h2>Result</h2>${tiktokSound(p)}<div class="cards">${out.map((o, k) => (o.kind === 'sheet' ? '' : html`<div class="card asset">
    ${o.kind === 'video' || o.kind === 'footage' ? html`<video src="/productions/${p.id}/file/${k}" width="1080" height="${reframe.FORMATS[o.ratio]?.[1] || 1920}" controls playsinline preload="metadata"></video>` : html`<img src="/productions/${p.id}/file/${k}" alt="">`}
    <p><a class="button" href="/productions/${p.id}/file/${k}?download=1">Download ${o.label.toLowerCase()}</a></p>
    ${o.kind === 'footage' ? html`<p class="small muted">The same video without the words: Iterate puts new words over it, at no charge.</p>` : ''}</div>`))}</div>
    ${p.song_kind === 'file' && !production.songVideo(p) && p.status === 'done' ? html`<p class="small muted">The song is not in this video yet: <a href="#song">mix it</a>.</p>` : ''}
    ${p.kind === 'generate' ? html`<p class="small muted">Made with AI: realistic generated footage carries the TikTok AI label when it is posted.</p>` : ''}</section>`;
}

// The two answers on the pictures, each with its price on the button: the clips, or new pictures. Who gives the yes is
// lib/approval.js: Dumitru, or Alina while the piece stays within her limit; otherwise "Send to Dumitru".
function picturesYes(req, p, { hints, frames }) {
  const clips = approval.gate(req, 'production', p.id, 'clips');
  const redo = approval.gate(req, 'production', p.id, 'redo');
  if (!clips.price || !redo.price) return '';
  if (!clips.decision.ok && (clips.request || !clips.decision.ask)) return approval.notYours(clips);
  const yes = clips.decision.ok ? html`<form method="post" action="/productions/${p.id}/clips" class="stack">
        <label class="check"><input type="checkbox" name="confirm" value="1" required> ${hints ? html`Use anyway, with the ${hints} hint${hints > 1 ? 's' : ''} above: ` : ''}I approve spending about ${usd(clips.price.usd)} on the clips</label>
        <button class="primary">Make the clips · ${usd(clips.price.usd)}</button>${approval.besideYes(clips)}</form>`
    : approval.notYours(clips, { action: `/productions/${p.id}/clips`, primary: true });
  const again = redo.decision.ok ? html`<form method="post" action="/productions/${p.id}/pictures/redo" class="stack">
        <label class="check"><input type="checkbox" name="confirm" value="1" required> I approve about ${usd(redo.price.usd)} for ${frames} new picture${frames > 1 ? 's' : ''}</label>
        <button>Redo the pictures · ${usd(redo.price.usd)}</button></form>`
    : approval.notYours(redo, { action: `/productions/${p.id}/pictures/redo` });
  return html`<div class="row">${yes}${again}</div>`;
}

// The pictures of a video made in two steps (lib/production.js), waiting for the team's yes before any clip is paid:
// each first frame with its shot, the hints on them, what was paid and what the clips cost, and the two answers.
function picturesCard(req, p, { hints, before = [] }) {
  const rec = json(p.pictures, null);
  if (p.status !== 'pictures' || !rec?.frames?.length) return '';
  const sc = json(p.script, null);
  const clips = production.clipsOf(p);
  const plan = production.stepPlan(p);
  const keptClips = Object.keys(plan.kept).filter(k => k.startsWith('shot-')).length;
  const all = [...(rec.hints || []), ...hints, ...before];
  return html`<section class="card" id="pictures"><div class="card-head"><h2>The pictures</h2>
      <span class="pill ${all.length ? 'warn' : 'ok'}">${all.length ? `${all.length} hint${all.length > 1 ? 's' : ''}` : 'clear'}</span></div>
    <p>Each shot's first frame, before any clip is paid. Paid so far: <b>${usd(p.paid_usd || 0)}</b>. The clips: about <b>${usd(p.estimate_usd)}</b>
      (${clips.seconds} s of Seedance 2.0 Mini${keptClips ? `; ${keptClips} clip${keptClips > 1 ? 's' : ''} from an earlier build ${keptClips > 1 ? 'are' : 'is'} kept, not paid again` : ''}).
      ${approval.historyLine('production', p.id)}</p>
    <ol class="slide-grid">${rec.frames.map(f => { const s = sc?.shots?.[f.n - 1]; return html`<li><figure>
      <img src="/productions/${p.id}/pictures/${f.n}" width="${f.width || 1080}" height="${f.height || 1920}" alt="Picture ${f.n}: the first frame of shot ${f.n}" loading="lazy">
      <figcaption class="small">Shot ${f.n}${s ? ` · ${s.start}–${s.end} s` : ''}${f.faces?.length ? html` · <span class="muted">${f.faces.length} face${f.faces.length > 1 ? 's' : ''}</span>` : ''}</figcaption></figure></li>`; })}</ol>
    ${rec.hints?.length ? html`<ul class="small">${rec.hints.map(h => html`<li>${h.what} <span class="muted">Fix: ${h.fix}</span></li>`)}</ul>` : ''}
    ${beforePayingView(before, 'clips')}
    ${hints.length ? html`<p class="small"><a href="#layout">The layout check below</a> has ${hints.length} hint${hints.length > 1 ? 's' : ''} on where the words land on these pictures.</p>` : ''}
    ${all.length ? html`<p class="small muted">Technical hints: fix them, or make the clips anyway. You decide.</p>` : ''}
    ${retriesLine(p)}
    ${picturesYes(req, p, { hints: all.length, frames: rec.frames.length })}
    <p class="small muted">Nothing more is paid while the pictures wait here. To change a shot first, write the shot list again: the pictures whose prompts stay the same are kept.</p>
  </section>`;
}

// Every build of the piece, newest first, with why it failed: kept when a new try clears the error.
function attemptsView(p) {
  const list = production.attemptsOf(p).slice().reverse();
  if (list.length < 2 && !list.some(a => a.outcome === 'failed')) return '';
  return html`<details class="small"><summary>${list.length} build${list.length > 1 ? 's' : ''} of this piece</summary><ul class="plain">${list.map(a => html`<li>${localTime(a.at)}
    · ${a.step === 'pictures' ? 'pictures' : a.step === 'clips' ? 'clips' : 'video'} · <span class="${a.outcome === 'failed' ? 'bad-text' : ''}">${a.outcome}</span>${a.usd ? ` · ${usd(a.usd)}` : ''}${a.build ? html` · <span class="muted">${a.build}</span>` : ''}${a.error ? html`<br><span class="muted">${a.error}</span>` : ''}</li>`)}</ul></details>`;
}

// The checks of the finished videos (lib/qa.js), with the contact sheet. They never block anything.
const CHECK = { pass: 'ok', warn: 'warn', fail: 'bad', info: 'muted' };
// The words on screen (lib/textcheck.js through production.screenTextOf): mistakes with a suggested fix, then what the team
// did so far, as information. Hints only: the team fixes the words or uses the piece as it is. A finished video also says
// how its words were checked when it was rendered.
export function textView(p) {
  const { warnings, hints } = production.screenTextOf(p);
  const atRender = json(p.qa, null)?.text;
  return html`<section class="card" id="text-check"><div class="card-head"><h2>Text check</h2>
    <span class="pill ${warnings.length ? 'warn' : 'ok'}">${warnings.length ? `${warnings.length} hint${warnings.length > 1 ? 's' : ''}` : 'clear'}</span></div>
    ${warnings.length ? html`<ul class="small">${warnings.map(w => html`<li><b>${w.where}:</b> ${w.issues.join('; ')}.${w.fix ? html` <span class="muted">Suggested: “${w.fix}”</span>` : ''}${w.source === 'proofread' ? html` <span class="muted">(proofread)</span>` : ''}</li>`)}</ul>
      <p class="small muted">Technical hints on the words a viewer reads: fix them, or use it anyway. You decide.</p>`
    : html`<p class="small muted">No typo or broken sentence found in the words on screen.</p>`}
    ${hints.length ? html`<details class="small"><summary>${hints.length} precedent${hints.length > 1 ? 's' : ''} (information)</summary><ul class="plain muted">${hints.map(h => html`<li>${h.issues.join('; ')}</li>`)}</ul></details>` : ''}
    ${atRender && !atRender.error ? html`<p class="small muted">When it was rendered: ${atRender.warnings?.length ? `${atRender.warnings.length} hint${atRender.warnings.length > 1 ? 's' : ''} on its words` : 'its words were clear'}.</p>` : ''}
  </section>`;
}

// The layout pre-flight (lib/layout.js): technical hints on where the words and pictures land, each with a fix. They
// never stop anything: the team fixes them or uses the piece as it is.
function layoutView(p, hints) {
  const paid = p.kind === 'generate' && p.status !== 'done';
  return html`<section class="card" id="layout"><div class="card-head"><h2>Layout check</h2>
    <span class="pill ${hints.length ? 'warn' : 'ok'}">${hints.length ? `${hints.length} hint${hints.length > 1 ? 's' : ''}` : 'clear'}</span></div>
    ${hints.length ? html`<p class="small muted">Where the words and pictures land${paid ? ', checked before anything is paid' : ''}. These are technical hints: fix them${paid ? ' in the shot list' : ' and make it again'}, or use it as it is. You decide.</p>
      <ul class="small">${hints.map(h => html`<li>${h.what} <span class="muted">Fix: ${h.fix}</span></li>`)}</ul>`
    : html`<p class="small muted">The words and pictures sit clear of TikTok's header, caption and buttons, of each other${canFindFaces() ? ' and of faces' : ''}.</p>`}
    ${canFindFaces() ? '' : html`<p class="small muted">Faces are looked for on macOS only (Vision); this machine skips that part.</p>`}
  </section>`;
}

function checksView(p) {
  const rec = json(p.qa, null);
  if (!rec) return '';
  const out = json(p.outputs, []);
  const sheet = out.findIndex(o => o.kind === 'sheet');
  const videos = out.filter(o => o.kind === 'video' && rec.videos?.[o.file]).map(o => rec.videos[o.file]);
  return html`<section class="card" id="checks"><h2>Checks</h2>
    ${rec.error ? html`<p class="warn-text small">${rec.error}</p>` : ''}
    <div class="${sheet >= 0 ? 'pack' : ''}">
      ${sheet >= 0 ? html`<figure><img src="/productions/${p.id}/file/${sheet}" width="834" height="978" alt="Contact sheet: frames of the video">
        <figcaption class="small muted">${(rec.sheet?.stamps || []).map(s => `${s.t} s${s.kind === 'frame' ? '' : ` (${s.kind})`}`).join(' · ')}.
          <a href="/productions/${p.id}/file/${sheet}?download=1">Download the contact sheet</a></figcaption></figure>` : ''}
      <div>${videos.map(v => html`<h3>${v.label} <span class="pill ${CHECK[v.status]}">${v.status}</span></h3>
        <ul class="plain small">${v.checks.map(c => html`<li><span class="pill ${CHECK[c.status]}">${c.status === 'info' ? 'note' : c.status}</span> <b>${c.name}:</b> ${c.note}</li>`)}</ul>`)}
        <p class="small muted">Measured on this laptop with ffmpeg after the export, at no charge. A warning never blocks the video.</p></div>
    </div></section>`;
}

// The song a person picks: a TikTok sound added when posting, or a song file mixed in here. Anyone logged in may set it.
function songCard(p) {
  const kind = p.song_kind || 'none';
  const hint = kind === 'none' ? production.suggestedSound(p) : null;
  const tiktok = kind === 'tiktok' ? { title: p.song_title, url: p.song_url } : hint || {};
  const mixed = production.songVideo(p);
  const by = p.song_rights_by ? one('SELECT name FROM users WHERE id = ?', p.song_rights_by)?.name : null;
  const songSkip = !by && kind === 'file' ? overrides.last('song_rights', p.id) : null;
  return html`<section class="card" id="song"><h2>Song</h2>
    ${kind === 'tiktok' ? tiktokSound(p)
    : kind === 'file' ? html`<p><b>Song file:</b> ${p.song_title}, from ${p.song_start || 0} s. ${song.levelOf(p.song_gain).label}.${by ? ` Rights confirmed by ${by}.` : ''}</p>
      ${!by && songSkip ? html`<p class="small warn-text">Rights not ticked: saved by ${overrides.byLine(songSkip)}. Check that you may use it before posting.</p>` : ''}
      <audio controls preload="none" src="/productions/${p.id}/song"></audio>
      ${p.status === 'done' && production.baseVideo(p) ? html`<form method="post" action="/productions/${p.id}/mix" class="row">
          <button class="primary">${mixed ? 'Mix the song again' : 'Mix the song'}</button>
          <span class="small muted">Makes "Video with song" on this laptop, free: the song from ${p.song_start || 0} s with short fades, the clip's own sound under it, about -14 LUFS. The video without the song stays.</span></form>`
      : html`<p class="small muted">Once the video is made, "Mix the song" puts it in.</p>`}`
    : html`<p class="muted">No song yet. A person picks a specific song: a TikTok sound added when posting, or a song file we have the rights to.</p>`}
    <div class="grid2">
      <form method="post" action="/productions/${p.id}/song" enctype="multipart/form-data" class="stack">
        <input type="hidden" name="song_kind" value="tiktok">
        <h3>TikTok sound</h3>
        ${hint ? html`<p class="small ok-text">Suggested from the Radar save: its own sound.</p>` : ''}
        <label>Name of the sound <input name="song_title" value="${tiktok.title || ''}" maxlength="200" required></label>
        <label>Link (optional) <input name="song_url" type="url" value="${tiktok.url || ''}" placeholder="https://www.tiktok.com/music/…" maxlength="500"></label>
        <p class="small muted">The export keeps no music: add this sound in TikTok when posting. A business account can only use TikTok's Commercial Music Library, so check that the sound is there.</p>
        <button>${kind === 'tiktok' ? 'Save the TikTok sound' : 'Use this TikTok sound'}</button>
      </form>
      <form method="post" action="/productions/${p.id}/song" enctype="multipart/form-data" class="stack">
        <input type="hidden" name="song_kind" value="file">
        <h3>Song file</h3>
        <label>${kind === 'file' ? 'Another file (optional)' : 'File'}: mp3, m4a, wav or aac <input type="file" name="song" accept=".mp3,.m4a,.wav,.aac,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/aac" ${kind === 'file' ? '' : raw('required')}></label>
        <label>Name (optional) <input name="song_title" value="${kind === 'file' ? p.song_title : ''}" maxlength="200"></label>
        <label>Start in the song, in seconds <input name="song_start" type="number" min="0" step="0.1" value="${kind === 'file' ? p.song_start || 0 : 0}"></label>
        <label>Level <select name="song_gain">${song.LEVELS.map(l => html`<option value="${l.gain}" ${kind === 'file' && song.levelOf(p.song_gain).gain === l.gain ? raw('selected') : ''}>${l.label}</option>`)}</select></label>
        <label class="check"><input type="checkbox" name="rights" value="1"> We have the rights to use this song</label>
        <p class="small muted">Optional: without the tick the song is saved with a warning, and the page records who saved it.</p>
        <button>${kind === 'file' ? 'Save the song file' : 'Use this song file'}</button>
      </form>
    </div>
    ${kind !== 'none' ? html`<form method="post" action="/productions/${p.id}/song"><input type="hidden" name="song_kind" value="none"><button class="link">No song</button></form>` : ''}
    <p class="small muted">Generated music comes later, only when no song fits.</p>
  </section>`;
}

// Iterate (lib/production.js): variants of a finished piece along one axis, and the variants made so far.
const making = v => ['running', 'writing'].includes(v.status) || v.script_status === 'pending';
const songLine = v => (v.song_kind === 'tiktok' ? `TikTok sound: ${v.song_title}` : v.song_kind === 'file'
  ? `${v.song_title}${production.songVideo(v) ? ', mixed in' : ', not mixed yet'}` : 'none yet');

function variantTile(v) {
  const out = json(v.outputs, []);
  const base = out.findIndex(o => o.kind === 'video' && !o.song);
  const mixed = out.findIndex(o => o.kind === 'video' && o.song);
  const play = mixed >= 0 ? mixed : base;
  const checked = base >= 0 ? json(v.qa, null)?.videos?.[out[base].file] : null;
  const failed = v.status === 'error' || v.script_status === 'error';
  return html`<div class="card asset">
    ${play >= 0 ? html`<video src="/productions/${v.id}/file/${play}" width="1080" height="1920" controls playsinline preload="metadata"></video>` : ''}
    <p><a href="/productions/${v.id}"><b>#${v.id}</b> ${v.title || 'Variant'}</a> ${statusPill(v)}</p>
    <p class="small"><span class="pill">${axisLabel(v)}</span>${v.variant_note ? html` ${v.variant_note}` : ''}</p>
    <p class="small">${swaptest.LEAD}: ${v.swap_test ? swaptest.badge(json(v.swap_test, null)) : 'not checked'}${v.swap_rewrite ? html`<br>${swaptest.rewriteNote(v.swap_rewrite)}` : ''}</p>
    ${production.canMoreFeedMe(v) && (v.swap_test || v.swap_rewrite) ? swaptest.moreButton(`/productions/${v.id}/more-feedme`, v.swap_rewrite, v.swap_test) : ''}
    ${v.kind === 'generate'
    ? html`<p class="small">${v.script_status === 'done' ? html`Shot list ready: about <b>${usd(v.estimate_usd)}</b> to generate. Nothing is paid before a yes on its page.` : v.script_status === 'pending' ? 'Claude is writing it.' : ''}</p>`
    : html`<p class="small">Checks: ${checked ? html`<span class="pill ${CHECK[checked.status]}">${checked.status}</span>` : '–'} · Song: ${songLine(v)}</p>`}
    ${making(v) && v.stage ? html`<p class="small muted">${v.stage}</p>` : ''}
    ${failed ? html`<p class="small bad-text">${v.error || v.script_error}</p>` : ''}
    ${out.some(o => o.kind !== 'sheet') ? html`<p class="row small">${out.map((o, k) => (o.kind === 'sheet' ? '' : html`<a href="/productions/${v.id}/file/${k}?download=1">Download ${o.label.toLowerCase()}</a>`))}</p>` : ''}
    ${hooksForm(v, { small: true })}
  </div>`;
}

function iterateCard(p) {
  const kids = production.variantsOf(p.id);
  if (p.status !== 'done' && !kids.length) return '';
  const footage = production.footageOf(p);
  const axes = Object.entries(production.AXES);
  const first = axes.find(([, a]) => !a.free || footage)?.[0];
  return html`<section class="card" id="iterate"><div class="card-head"><h2>Iterate${kids.length ? html` <span class="count">${kids.length}</span>` : ''}</h2></div>
    <p class="small muted">Variants of this video that change one thing and keep what worked. They stay in the same content unit${p.radar_item_id ? html` (<a href="/radar/${p.radar_item_id}">Radar #${p.radar_item_id}</a>)` : ''}.</p>
    ${hooksForm(p)}
    ${p.status !== 'done' ? '' : kids.some(making) ? html`<p class="warn-text small">Variants are being made. The page updates by itself.</p>` : html`<form method="post" action="/productions/${p.id}/iterate" class="stack">
      <fieldset class="rule"><legend>What changes</legend>
        ${axes.map(([k, a]) => html`<label class="check"><input type="radio" name="axis" value="${k}" ${k === first ? raw('checked') : ''} ${a.free && !footage ? raw('disabled') : ''}>
          <span><b>${a.label}</b>: ${a.hint}.<span class="meta">${a.free ? 'free, rendered here' : 'paid: shows an estimate first'}</span></span></label>`)}
      </fieldset>
      ${footage ? '' : production.footageBusy(p.id) ? html`<p class="small warn-text">Its footage without text is being made from its clips.</p>`
        : production.canRebuildFootage(p) ? html`<p class="small warn-text">This video was made before its footage without text was kept.
          <button class="link" formaction="/productions/${p.id}/footage" formmethod="post" formnovalidate>Make the footage without text</button> from its clips, free, then caption, offer, pain point and tone work too.</p>`
        : html`<p class="small warn-text">This video was made before its footage without text was kept, so only a new style can vary it.</p>`}
      <div class="grid-form">
        <label>How many <select name="count">${Array.from({ length: production.VARIANTS_MAX }, (_, i) => html`<option value="${i + 1}" ${i === 2 ? raw('selected') : ''}>${i + 1}</option>`)}</select></label>
        <label>Note (optional) <input name="note" maxlength="300" placeholder="e.g. lean on group ordering"></label>
      </div>
      <div class="form-actions"><button class="primary">Write the variants</button></div>
      <p class="small muted">One Claude call writes the batch (about $0.05-0.10), then the swap test says how branded their hooks are. Variants keep this video's branding level (${BRANDING[production.brandingOf(p)]}) and its end clip choice. Caption, offer, pain point and tone are rendered over this video's own footage on this laptop, at no charge. A new style needs new footage: each style variant becomes a shot list with its estimate, and nothing is generated before a yes (${approval.whoApproves()}).</p>
    </form>`}
    ${kids.length ? html`<div class="cards">${kids.map(variantTile)}</div>` : ''}
  </section>`;
}

// On a variant's page: what it varies, its one change, the swap test on its hook, and "again" when it failed.
function variantCard(p, parent, busy) {
  if (!p.parent_id) return '';
  const style = p.kind === 'generate';
  const words = json(p.overlay, null);
  const again = !busy && !production.canPickUp(p) && (style ? ['draft', 'error'].includes(p.status) : p.status === 'error');
  const label = style ? 'Write the shot list again' : words ? 'Render it again' : 'Write it again';
  return html`<section class="card"><p><b>Variant of ${parent ? html`<a href="/productions/${parent.id}">#${parent.id}</a>` : `#${p.parent_id}`} (${axisLabel(p).toLowerCase()})</b>${parent ? '' : ', a video that was deleted'}${p.variant_note ? html` · ${p.variant_note}` : ''}</p>
    ${p.swap_test || p.swap_rewrite ? html`<p class="small">${swaptest.LEAD}: ${p.swap_test ? swaptest.badge(json(p.swap_test, null)) : 'not checked'}${p.swap_rewrite ? html`<br>${swaptest.rewriteNote(p.swap_rewrite)}` : ''}</p>
      ${production.canMoreFeedMe(p) ? swaptest.moreButton(`/productions/${p.id}/more-feedme`, p.swap_rewrite, p.swap_test) : ''}` : ''}
    ${words?.checks?.length ? html`<ul class="small warn-text">${words.checks.map(c => html`<li>${c}</li>`)}</ul>` : ''}
    <p class="small muted">${style ? 'A new style needs new footage, so this variant is a shot list: it shows its estimate and waits for a yes before anything is paid.'
    : 'New words over its parent\'s footage, rendered on this laptop at no charge.'}</p>
    ${again ? html`<form method="post" action="/productions/${p.id}/again"><button>${label}</button></form>` : ''}
  </section>`;
}

// The month's spend by who approved it (lib/approval.js): the sum for each person, then every step, newest first.
function monthApprovals() {
  const m = approval.month();
  const plural = n => `${n} step${n === 1 ? '' : 's'}`;
  return html`<div id="month" class="stack">
    <p class="small">${m.by.length ? html`Approved this month: ${m.by.map((b, k) => html`${k ? ' · ' : ''}<b>${b.name || 'someone'}</b> ${usd(b.usd)} (${plural(b.steps)})`)}.` : 'Nothing approved this month yet.'}
      ${m.since ? `Listed since ${localTime(m.since)}; before that, only Dumitru approved.` : ''} ${approval.whoApproves()}.</p>
    ${m.rows.length ? html`<details class="small"><summary>This month's approvals · ${m.rows.length}</summary><ul class="plain">${m.rows.map(a => html`<li>${localTime(a.approved_at)} · <a href="${a.title.href}">${a.title.text}</a> · ${a.what} · ${usd(a.usd)} · ${a.approved_name || 'someone'}${a.asked_name && a.asked_by !== a.approved_by ? `, asked by ${a.asked_name}` : ''}</li>`)}</ul></details>` : ''}
  </div>`;
}

productions.get('/productions', requireUser, (req, res) => {
  const list = production.list();
  const ready = production.readiness();
  const spent = production.monthSpent();
  const charged = production.monthCharged();
  res.send(page(req, 'Productions', html`
    ${flash(req)}
    ${pageHead({ title: 'Productions', lead: 'Videos and statics made from the Radar\'s adaptations, or from your own footage and photos.' })}
    ${tabs(UNIT_TABS, req.path)}
    <section class="card"><div class="stats">
      <div class="stat"><b>${usd(spent)}</b><span>generated this month, of the ${usd(production.MONTHLY_CAP_USD)} cap${charged ? `, with ${usd(charged)} that may have been charged for builds that gave no video` : ''}</span></div>
      <div class="stat"><b>${list.filter(p => p.status === 'done').length}</b><span>ready</span></div>
      <div class="stat"><b>${list.filter(p => ['running', 'writing'].includes(p.status)).length}</b><span>in production</span></div></div>
      ${ready.missing.length ? html`<p class="small bad-text">Not set up on this machine yet: ${ready.missing.join(', ')}.</p>` : ''}
      ${monthApprovals()}
    </section>
    ${readySection(req)}
    <section class="card"><h2>Adapt your own footage or photo</h2>${uploadForm({ userId: req.user.id })}</section>
    <section class="card"><h2>Make a carousel</h2>
      <form method="post" action="/productions/carousel" class="grid-form">
        <label>Name <input name="title" maxlength="120" placeholder="e.g. Unsolved group chat mysteries"></label>
        <label>Slides <input name="count" type="number" min="1" max="35" value="6"></label>
        ${accountFields(req.user.id) ? html`<div class="span2 stack">${accountFields(req.user.id)}</div>` : ''}
        <p class="small muted span2">A TikTok photo post: your pictures, your words on each slide in TikTok's text style, drawn on this laptop at no charge. A Radar photo post has its own "Remake it as a carousel" button.</p>
        <div class="span2 form-actions"><button>Start the carousel</button></div></form></section>
    <section class="card"><h2>Make a static ad</h2>
      <form method="post" action="/statics" enctype="multipart/form-data" class="grid-form">
        <label>Name <input name="title" maxlength="120" placeholder="e.g. Group order, €10"></label>
        <label>Voucher <select name="voucher"><option value="">No voucher</option><option value="5">€5 sign-up voucher</option><option value="10">€10 sign-up voucher</option><option value="15">€15 sign-up voucher</option></select></label>
        <label class="span2">Headline <input name="headline" maxlength="120" placeholder="The big words on the image"></label>
        <label>Photo (optional) <input type="file" name="picture" accept="image/jpeg,image/png,image/webp,image/heic,.heic"></label>
        <label class="check"><input type="checkbox" name="ai" value="1"> AI-generated picture</label>
        <p class="small muted span2">Our own layouts in 9:16, 4:5 and 1:1, drawn on this laptop at no charge. Each ad suggestion on a content unit has its own "Make statics" button, and a finished video can give a still.</p>
        <div class="span2 form-actions"><button>Start the static</button></div></form></section>
    <section class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>Production</th><th>From</th><th>Status</th><th class="num">Cost</th><th>Files</th></tr></thead><tbody>
      ${list.map(p => html`<tr><td class="concept-cell"><a href="/productions/${p.id}">#${p.id} ${p.title || 'Untitled'}</a><span class="meta">${kindLabel(p)} · ${localTime(p.created_at)}${p.auto ? ' · written automatically' : ''}</span></td>
        <td>${p.parent_id ? html`<a href="/productions/${p.parent_id}">Variant of #${p.parent_id}</a><span class="meta">${axisLabel(p)}</span>`
    : p.radar_item_id ? html`<a href="/radar/${p.radar_item_id}">Radar #${p.radar_item_id}</a>${p.adaptation !== null ? ` · adaptation ${p.adaptation + 1}` : ''}`
    : p.concept_id ? html`<a href="/concepts/${p.concept_id}">Concept #${p.concept_id}</a>` : 'upload'}</td>
        <td>${statusPill(p)}${p.stage ? html`<span class="meta">${p.stage}</span>` : ''}</td>
        <td class="num">${p.status === 'done' ? usd(p.cost_usd) : production.mayBeCharged(p) ? html`~${usd(p.estimate_usd)}<span class="meta">may have been charged</span>`
    : p.kind === 'generate' && p.estimate_usd !== null ? `~${usd(p.estimate_usd)}` : '–'}</td>
        <td>${json(p.outputs, []).map((o, k) => html`<a href="/productions/${p.id}/file/${k}?download=1">${o.label}</a> `)}</td></tr>`)}
    </tbody></table></div>${list.length ? '' : html`<p class="muted">Nothing made yet. Open a Radar save and write the shot list for one of its adaptations.</p>`}</section>`, { refresh: queueActive() ? 5 : 0 }));
});

productions.get('/productions/:id', requireUser, async (req, res) => {
  const p = production.get(req.params.id);
  if (!p) return res.status(404).send('Not found');
  const hints = await production.layoutCheck(p).catch(() => []);
  const admin = req.user.role === 'admin';
  const item = p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ?', p.radar_item_id) : null;
  const ad = json(p.brief, null);
  const sc = json(p.script, null);
  const overlay = json(p.overlay, null);
  const { blocking, warnings, beforePaying } = production.checks(p);
  const est = sc ? production.estimate(sc, { voice: p.voice_id }) : null;
  // What the next generation pays, step by step, and what it keeps from earlier builds (lib/production.js stepPlan).
  const next = p.kind === 'generate' && sc ? production.stepPlan(p) : null;
  const kept = next ? Object.keys(next.kept).length : 0;
  const ready = production.readiness();
  const spent = production.monthSpent();
  const busy = ['running', 'writing'].includes(p.status) || p.script_status === 'pending';
  const waiting = production.canPickUp(p);
  const parent = p.parent_id ? production.get(p.parent_id) : null;
  // The first paid step and who may approve it (lib/approval.js); the end clip's box goes with the yes or the request.
  const gen = approval.gate(req, 'production', p.id, 'generate');
  const endClipBox = endClip.current() ? html`<label class="check"><input type="checkbox" name="end_clip" value="1" ${production.wantsEndClip(p) ? raw('checked') : ''}> Add the brand end clip (${endClip.current().duration} s, no extra charge)</label>
              <input type="hidden" name="end_clip_box" value="1">` : '';
  // Who approved its paid steps (lib/approval.js); a piece approved before 15 Oct 2026 has only its last approver.
  const approvedLine = approval.historyLine('production', p.id)
    || (p.approved_at ? `Approved${p.approved_by ? ` by ${one('SELECT name FROM users WHERE id = ?', p.approved_by)?.name || 'someone'}` : ''}, ${localTime(p.approved_at)}.` : '');
  res.send(page(req, `Production #${p.id}`, html`
    ${flash(req)}
    ${pageHead({ back: parent ? [`/productions/${parent.id}`, `Production #${parent.id}`] : isAd(p) ? [adLink(p), `Ad ${Number(p.ad_n) + 1}`] : item ? [`/radar/${item.id}`, `Radar #${item.id}`]
      : p.concept_id ? [`/concepts/${p.concept_id}`, `Concept #${p.concept_id}`] : ['/productions', 'Productions'],
      title: p.title || `Production #${p.id}`, pill: statusPill(p), lead: `${kindLabel(p)} · ${p.duration} s${['generate', 'upload', 'variant'].includes(p.kind) ? ` · branding: ${BRANDING[production.brandingOf(p)].toLowerCase()}` : ''}${ad ? ` · "${ad.hook}"` : ''}` })}
    ${p.account_id ? html`<p class="small piece-account">For ${accountLine(p)}</p>` : ''}
    ${variantCard(p, parent, busy)}
    ${p.status === 'error' || p.script_status === 'error' ? html`<section class="card"><p class="bad-text">${p.error || p.script_error}</p>
      ${production.mayBeCharged(p) ? html`<p class="small">About ${usd(p.estimate_usd)} may have been charged for this build: Cloudflare bills the shots that ran. It counts toward this month's cap.</p>` : ''}
      ${waiting ? html`<p>The video was already paid for and Hypit keeps making it. Picking it up costs nothing; generating it again would pay again.</p>
        <form method="post" action="/productions/${p.id}/pick-up"><button class="primary">Pick up the video</button></form>` : ''}</section>` : ''}
    ${busy ? html`<section class="card"><p><b>In progress:</b> ${p.script_status === 'pending' ? 'Claude is writing the shot list' : p.stage || 'starting'}.</p>
      ${p.build_id ? html`<p class="small muted">Hypit build ${p.build_id}. ${/^(picking up|Hypit is still making it)/.test(p.stage || '')
        ? 'The engine checks it every few seconds and exports the video once Hypit has finished it. Nothing new is paid.'
        : p.step === 'pictures' ? 'The first frames come first, about half a minute each. They show here before any clip is paid.'
        : 'A video takes about 2 minutes per shot: the first frames, then the clips one at a time, then a local render.'}</p>` : ''}</section>` : ''}
    ${p.status !== 'done' ? recipeCard(p) : ''}
    ${picturesCard(req, p, { hints, before: beforePaying })}
    ${outputsView(p)}
    ${lookCard(p)}
    ${layersCard(p)}
    ${reframe.card(p)}
    ${draftCard(p, req.user)}
    ${iterateCard(p)}
    ${checksView(p)}
    ${qaGridCard(p)}
    ${p.status === 'done' ? recipeCard(p) : ''}
    ${songCard(p)}
    ${p.kind === 'generate' ? html`
      <section class="card"><div class="card-head"><h2>Shot list</h2>${!p.parent_id && !busy && !waiting && p.status !== 'running'
        ? (isAd(p) ? adScriptForm(p) : item && ad ? developForm(item.id, p.adaptation, ad, p, req.user.id) : p.concept_id ? produceForm(p.concept_id, p) : '') : ''}</div>
        ${sc ? shotListView(sc, Boolean(p.mascot)) : ''}
        ${endClipLine(p)}
        ${blocking.length ? html`<ul class="small bad-text">${blocking.map(x => html`<li>${x}</li>`)}</ul>` : ''}
        ${warnings.length ? html`<details><summary class="small">${warnings.length} copy and realism check${warnings.length > 1 ? 's' : ''} (warnings: read them before generating)</summary><ul class="small muted">${warnings.map(x => html`<li>${x}</li>`)}</ul></details>` : ''}
      </section>
      ${sc?.locked ? html`${layoutView(p, hints)}${textView(p)}` : ''}
      ${voiceCard(p, sc)}
      ${sc && ['draft', 'error'].includes(p.status) && !waiting && p.script_status === 'done' ? html`<section class="card" id="generate"><h2>Generate the video</h2>
        <p>About <b>${usd(est.usd)}</b> on Cloudflare: ${est.images} first frame${est.images > 1 ? 's' : ''} (Nano Banana Pro, ${usd(production.RATES.image)} each) and ${est.seconds} s of video with its own sound (Seedance 2.0 Mini at 720p, ${usd(production.RATES.second)}/s; Cloudflare lists no extra charge for the sound; every shot is paid for at least ${shotlist.BILLED_MIN} s)${est.characters ? html`, and a voice of ${est.characters} characters (${p.voice_id}, inworld/tts-2, ${voiceCost(est.voiceUsd)})` : ''}. It renders at 1080×1920.
          This month: ${usd(spent)} of the ${usd(production.MONTHLY_CAP_USD)} cap.</p>
        ${beforePayingView(beforePaying, 'pictures')}
        <p>Two steps: the first frames now, <b>${usd(next.usd.pictures)}</b>; you see them here, then the clips, <b>${usd(next.usd.clips)}</b>, only after your yes.${kept ? ` ${kept} picture${kept > 1 ? 's' : ''} or clip${kept > 1 ? 's' : ''} from the last attempt ${kept > 1 ? 'are' : 'is'} kept and not paid again.` : ''}</p>
        ${retriesLine(p, { quiet: true })}
        ${!ready.generate ? html`<p class="small bad-text">Not set up on this machine yet: ${ready.missing.join(', ')}.</p>`
        : blocking.length ? html`<p class="muted">Fix the shot list first.</p>`
        : gen.decision.ok ? html`<form method="post" action="/productions/${p.id}/generate" class="stack">
            ${endClipBox}
            <label class="check"><input type="checkbox" name="confirm" value="1" required> ${beforePaying.length ? html`Use anyway, with the ${beforePaying.length + hints.length} hints above: `
              : hints.length ? html`Use anyway, with the ${hints.length} layout hint${hints.length > 1 ? 's' : ''} above: ` : ''}I approve spending about ${usd(next.usd.pictures)} on the pictures from the Cloudflare credits</label>
            <button class="primary">Make the pictures · ${usd(next.usd.pictures)}</button>${approval.besideYes(gen)}</form>`
        : approval.notYours(gen, { action: `/productions/${p.id}/generate`, extra: endClipBox, primary: true })}
        <p class="small muted">No automatic retries: a failed shot is reported, and a new attempt pays only for what did not come back.</p></section>` : ''}` : html`
      <section class="card"><h2>${p.kind === 'variant' ? 'The footage and the new words' : production.sourceLabel(p)}</h2>
        ${p.upload_source === 'original' ? html`<p class="small muted">The Radar save's own video, downloaded again${json(p.upload_meta, {}).watermark ? html`. <span class="warn-text">TikTok gave only the file with its watermark.</span>` : ' without the TikTok watermark'}. The words are the plan's, word for word.</p>` : ''}
        ${!p.upload ? '' : p.upload_kind === 'photo' ? html`<img class="kit" src="/productions/${p.id}/source" alt="">` : html`<video class="kit" src="/productions/${p.id}/source" controls playsinline preload="metadata"></video>`}
        ${overlay ? html`<h3>The words</h3><ul class="plain">${overlay.beats.map(b => html`<li>${b.start}–${b.end} s · <span class="${['pink', 'coral'].includes(b.style) ? 'coral-text' : ''}">${b.text}</span></li>`)}</ul>
          <p>${overlay.cta ? html`<b>End card:</b> ${overlay.cta} · ` : ''}<b>Caption:</b> ${overlay.caption || '–'}</p>
          ${overlay.fit_note ? html`<p class="small warn-text">${overlay.fit_note}</p>` : ''}` : ''}
      </section>
      ${overlay && ['upload', 'variant'].includes(p.kind) ? html`${layoutView(p, hints)}${textView(p)}` : ''}`}
    ${ad?.from === 'concept' ? conceptBrief(ad) : ad?.from === 'ad' ? adBrief(p, ad) : ad ? briefView(ad) : ''}
    ${(p.upload || json(p.outputs, []).some(o => ['video', 'footage', 'image'].includes(o.kind))) && p.upload_source !== 'character' && !busy ? swapPanel({ kind: 'piece', ref: p.id }, { open: false }) : ''}
    <section class="card small muted">${attemptsView(p)}Made ${localTime(p.created_at)}${p.auto ? ', written automatically when the save arrived' : ''}${p.finished_at ? ` · finished ${localTime(p.finished_at)}` : ''}${p.status === 'done' && p.kind === 'generate' ? ` · cost about ${usd(p.cost_usd)} at published rates (the real figure is in the Cloudflare dashboard)` : ''}.
      ${approvedLine ? html`<br>${approvedLine}` : ''}
      ${admin && !busy ? html`<form method="post" action="/productions/${p.id}/delete"><button class="link danger">Delete this production and its files</button></form>` : ''}</section>
  `, { refresh: busy || production.variantsBusy(p.id) ? 5 : 0 }));
});

// The account first (it may be gone), then the shot list, in the account's starting settings unless the form changed them.
productions.post('/radar/:id/adaptations/:n/develop', requireUser, (req, res) => {
  try {
    const account = pickedAccount(req.body);
    const start = plans.forNewPiece(account?.id, req.body);
    const id = production.develop(Number(req.params.id), Number(req.params.n), { mascot: req.body.mascot === '1', duration: Number(req.body.duration), userId: req.user.id,
      branding: start.branding, endClip: endClipOf(req.body) });
    if (account) plans.applyTo(id, account.id, { look: start.look });
    spawn(production.writeScript(id));
    res.redirect(`/productions/${id}${account ? `?ok=${encodeURIComponent(`Writing the shot list for ${account.name}.`)}` : ''}`);
  } catch (e) { back(res, `/radar/${Number(req.params.id)}`, e.message, true); }
});

// The original route: the save's own video with the plan's words over it (lib/production.js fromOriginal). Free.
export const originalForm = (itemId, n) => html`<form method="post" action="/radar/${itemId}/adaptations/${n}/original" class="stack">
  <button class="primary">Make it from the original video</button>
  <p class="small muted">Downloads the saved video again, without the TikTok watermark, and puts this plan's on-screen words over it, word for word, at their times. Rendered on this laptop, free.</p></form>`;
productions.post('/radar/:id/adaptations/:n/original', requireUser, (req, res) => {
  try {
    const id = production.fromOriginal(Number(req.params.id), Number(req.params.n), { userId: req.user.id });
    spawn(production.runUpload(id));
    res.redirect(`/productions/${id}`);
  } catch (e) { back(res, `/radar/${Number(req.params.id)}`, e.message, true); }
});

// The paid steps go through lib/approval.js: who may approve (Dumitru, or Alina within her limit), the record of who did,
// and "Send to Dumitru" (ask=1, no tick: asking pays nothing).
const sent = r => `Sent to Dumitru: ${r.price.what}, about ${usd(r.price.shown)}. He approves it from his Now.`;
productions.post('/productions/:id/generate', requireUser, approval.requireApprover, requireOwnLogin, async (req, res) => {
  const id = Number(req.params.id);
  const asking = req.body.ask === '1';
  if (!asking && req.body.confirm !== '1') return back(res, `/productions/${id}`, 'Tick the box to approve the spend.', true);
  try {
    const r = await approval.act(req, 'production', id, 'generate', { endClip: endClipOf(req.body) }, { ask: asking });
    if (r.asked) return back(res, `/productions/${id}#generate`, sent(r));
    spawn(r.done);
    back(res, `/productions/${id}`, 'Started. The page updates by itself.');
  } catch (e) { back(res, `/productions/${id}`, e.message, true); }
});

// The yes between the two steps of a generated video (lib/production.js): "Looks good, make the clips" pays for the clips
// on the pictures that were seen; "Redo these pictures" pays for new pictures, which wait for a yes again. JSON for a
// fetch (as POST /productions/:id/look), else back to the page.
const wantsJson = req => req.xhr || /application\/json/.test(req.get('accept') || '') || req.is('application/json');
const stepRoute = (step, done) => async (req, res) => {
  const id = Number(req.params.id);
  const asJson = wantsJson(req);
  const asking = String(req.body.ask) === '1';
  const no = message => (asJson ? res.status(400).json({ ok: false, error: message }) : back(res, `/productions/${id}#pictures`, message, true));
  if (!asking && String(req.body.confirm) !== '1') return no('Tick the box to approve the spend.');
  try {
    const r = await approval.act(req, 'production', id, step, {}, { ask: asking });
    if (r.asked) return asJson ? res.json({ ok: true, asked: r.asked.id, message: sent(r) }) : back(res, `/productions/${id}#pictures`, sent(r));
    spawn(r.done);
    const p = production.get(id);
    if (asJson) return res.json({ ok: true, status: p.status, step: p.step, estimate_usd: p.estimate_usd, paid_usd: p.paid_usd || 0, message: done });
    back(res, `/productions/${id}`, done);
  } catch (e) { no(e.message); }
};
productions.post('/productions/:id/clips', requireUser, approval.requireApprover, requireOwnLogin, stepRoute('clips', 'Making the clips. The page updates by itself.'));
productions.post('/productions/:id/pictures/redo', requireUser, approval.requireApprover, requireOwnLogin, stepRoute('redo', 'Making new pictures. The page updates by itself.'));

// A request to Dumitru (lib/approval.js): his yes on the card on Now starts the same step, with his own password and the
// tick; "Not now" (his) or "Withdraw the request" (whoever asked) closes it. Nothing is paid by either.
productions.post('/approvals/:id/approve', requireUser, requireAdmin, requireOwnLogin, async (req, res) => {
  if (String(req.body.confirm) !== '1') return back(res, '/#attention', 'Tick the box to approve the spend.', true);
  try {
    const r = await approval.approveRequest(Number(req.params.id), req);
    spawn(r.done);
    back(res, '/#attention', `Approved: ${r.price.title}, ${r.price.what}, about ${usd(r.price.shown)}. It is being made.`);
  } catch (e) { back(res, '/#attention', e.message, true); }
});
productions.post('/approvals/:id/close', requireUser, approval.requireApprover, (req, res) => {
  try {
    const r = approval.closeRequest(Number(req.params.id), req.user);
    const declined = r.asked_by !== req.user.id;
    back(res, declined ? '/#attention' : approval.hrefOf(r), declined ? 'Not now: the request is closed. Nothing was paid.' : 'The request is withdrawn. Nothing was paid.');
  } catch (e) { back(res, '/', e.message, true); }
});
productions.get('/productions/:id/pictures/:n', requireUser, (req, res) => {
  const file = production.pictureOf(production.get(req.params.id), req.params.n);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});

// Free: it reads Hypit's status and exports what the build made. pickUp marks it running at once, so a second click is refused.
productions.post('/productions/:id/pick-up', requireUser, (req, res) => {
  const id = Number(req.params.id);
  if (!production.canPickUp(production.get(id))) return back(res, `/productions/${id}`, 'There is no build to pick up.', true);
  spawn(production.pickUp(id));
  back(res, `/productions/${id}`, 'Picking it up. The page updates by itself.');
});

productions.post('/productions/upload', requireUser, uploadMedia.single('file'), async (req, res) => {
  const from = req.body.radar_item_id ? `/radar/${Number(req.body.radar_item_id)}` : '/productions';
  if (!req.file) return back(res, from, 'File missing or type not accepted.', true);
  try {
    // The account first (it may be gone): the piece starts from its branding, look and length, unless the form changed them.
    const account = pickedAccount(req.body);
    const start = plans.forNewPiece(account?.id, req.body);
    const id = await production.createUpload(req.file, { radarItemId: req.body.radar_item_id || null, adaptation: req.body.adaptation ?? null, userId: req.user.id,
      branding: start.branding, maxSeconds: account ? start.seconds : null });
    if (account) plans.applyTo(id, account.id, { look: start.look });
    spawn(production.runUpload(id));
    res.redirect(`/productions/${id}${account ? `?ok=${encodeURIComponent(`Making it for ${account.name}. Claude is writing the words, then it renders.`)}` : ''}`);
  } catch (e) {
    fs.rmSync(req.file.path, { force: true });
    back(res, from, e.message, true);
  }
});

// The song: anyone logged in may set it. The rights tick is optional (a warning without it); a refused or failed file is
// deleted at once.
productions.post('/productions/:id/song', requireUser, uploadSong.single('song'), async (req, res) => {
  const id = Number(req.params.id);
  try {
    if (req.songRefused) throw new Error('That file type is not accepted: use mp3, m4a, wav or aac.');
    const warning = await production.setSong(id, { kind: req.body.song_kind, title: req.body.song_title, url: req.body.song_url, start: req.body.song_start,
      gain: req.body.song_gain, rights: req.body.rights === '1' }, req.file || null, req.user.id);
    back(res, `/productions/${id}#song`, req.body.song_kind === 'none' ? 'The song is removed.' : `The song is saved.${warning ? ` ${warning}` : ''}`);
  } catch (e) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    back(res, `/productions/${id}#song`, e.message, true);
  }
});

// Free: ffmpeg on this laptop. It takes a few seconds, so the page waits for it.
productions.post('/productions/:id/mix', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    await production.mixSong(id);
    back(res, `/productions/${id}#checks`, 'The video with the song is ready.');
  } catch (e) { back(res, `/productions/${id}#song`, e.message, true); }
});

// Iterate: anyone logged in. One Claude call per batch; the free axes render here, style only writes shot lists.
// Free: the clips come out of the video's own Hypit build and are cut together here.
productions.post('/productions/:id/footage', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    await production.rebuildFootage(id);
    back(res, `/productions/${id}#iterate`, 'The footage without text is ready: caption, offer, pain point and tone can vary it now.');
  } catch (e) { back(res, `/productions/${id}#iterate`, e.message, true); }
});

productions.post('/productions/:id/iterate', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const axis = String(req.body.axis || '');
    const ids = await production.createVariants(id, { axis, count: Number(req.body.count) || 3, userId: req.user.id });
    spawn(production.runVariants(id, ids, { note: req.body.note }));
    const n = ids.length === 1 ? 'one variant' : `${ids.length} variants`;
    back(res, `/productions/${id}#iterate`, production.AXES[axis].free ? `Claude is writing ${n}. They render here at no charge; the page updates by itself.`
      : `Claude is writing ${n} in new styles. Each becomes a shot list with its estimate, approved on its own page.`);
  } catch (e) { back(res, `/productions/${id}#iterate`, e.message, true); }
});

// A failed variant: rendered again (free) or written again on its own; a style variant writes its shot list again.
productions.post('/productions/:id/again', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    spawn(production.retryVariant(id));
    back(res, `/productions/${id}`, 'Started again. The page updates by itself.');
  } catch (e) { back(res, `/productions/${id}`, e.message, true); }
});

// "Make it more FeedMe" on a variant's hook (lib/production.js moreFeedMe): one Claude call, on request. A rendered variant
// is rendered again with it, here and free; "Undo" brings the original back the same way.
productions.post('/productions/:id/more-feedme', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const { render } = await production.moreFeedMe(id);
    if (render) spawn(render);
    back(res, `/productions/${id}`, `A more FeedMe hook is in.${render ? ' It renders again, free.' : ''} Undo brings the original back.`);
  } catch (e) { back(res, `/productions/${id}`, e.message, true); }
});
productions.post('/productions/:id/more-feedme/undo', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    const { render } = production.undoFeedMe(id);
    if (render) spawn(render);
    back(res, `/productions/${id}`, `The original hook is back.${render ? ' It renders again, free.' : ''}`);
  } catch (e) { back(res, `/productions/${id}`, e.message, true); }
});

// A text look for the piece or one of its texts (lib/look-choice.js): { look, target, bg }. Saved at once, and drawn or
// rendered again here, free, where the piece's route is local. JSON for the picker's fetch, else back to the page.
const lookBack = (v, id) => (/^\/productions\/\d+(#[\w-]+)?$/.test(String(v || '')) ? String(v) : `/productions/${id}#look`);
productions.post('/productions/:id/look', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const asJson = req.xhr || /application\/json/.test(req.get('accept') || '') || req.is('application/json');
  const base = String(req.body.look ?? '');
  const look = base && req.body.bg && Object.hasOwn(BACKGROUNDS, String(req.body.bg)) ? `${base.split('@')[0]}@${req.body.bg}` : base;
  try {
    const r = lookChoice.setLook(id, { look, target: req.body.target || 'piece' });
    if (r.render) spawn(r.render);
    if (asJson) return res.json({ ok: true, look: r.look, target: r.target, rendering: Boolean(r.render), message: r.message });
    back(res, lookBack(req.body.back, id), r.message);
  } catch (e) {
    if (asJson) return res.status(400).json({ ok: false, error: e.message });
    back(res, lookBack(req.body.back, id), e.message, true);
  }
});

productions.post('/productions/:id/delete', requireUser, requireAdmin, (req, res) => {
  try { production.remove(Number(req.params.id)); back(res, '/productions', 'Deleted.'); } catch (e) { back(res, `/productions/${Number(req.params.id)}`, e.message, true); }
});

// Files: shown in the page, or downloaded with a readable name.
productions.get('/productions/:id/file/:n', requireUser, (req, res) => {
  const p = production.get(req.params.id);
  const o = p && json(p.outputs, [])[Number(req.params.n)];
  const file = o && production.fileOf(p, o.file);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  if (req.query.download) {
    const slug = String(p.title || 'production').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'production';
    const suffix = o.suffix ? `-${o.suffix}` : o.slide ? `-slide-${String(o.slide).padStart(2, '0')}` : o.kind === 'zip' ? '-slides' : o.kind === 'image' ? '-static' : o.kind === 'sheet' ? '-contact-sheet' : o.kind === 'footage' ? '-footage' : o.song ? '-with-song' : '';
    return res.download(file, `FeedMe-${p.id}-${slug}${suffix}${path.extname(o.file)}`);
  }
  res.sendFile(file);
});
productions.get('/productions/:id/song', requireUser, (req, res) => {
  const p = production.get(req.params.id);
  const file = p?.song_file && production.fileOf(p, p.song_file);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});
productions.get('/productions/:id/source', requireUser, (req, res) => {
  const p = production.get(req.params.id);
  const file = p?.upload && production.fileOf(p, p.upload);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});

// For the Radar page: the latest production for each adaptation of one save.
export const latestByAdaptation = itemId => {
  const byN = {};
  for (const p of all(`SELECT * FROM productions WHERE radar_item_id = ? AND kind = 'generate' AND parent_id IS NULL ORDER BY id DESC`, itemId)) byN[p.adaptation] ??= p;
  return byN;
};
export const uploadsFor = itemId => all(`SELECT * FROM productions WHERE radar_item_id = ? AND kind = 'upload' ORDER BY id DESC`, itemId);
