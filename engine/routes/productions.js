// Productions (lib/production.js): what the platform made from the Radar or from someone's upload, with the shot list,
// the estimate, the approval click, live progress, the result and its downloads, the checks and the song.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { UPLOAD_DIR } from '../lib/config.js';
import { one, all, json } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime, tabs, UNIT_TABS } from '../lib/html.js';
import { requireUser, requireAdmin, requireOwnLogin } from '../lib/auth.js';
import { SCRIPT_DURATIONS } from '../lib/claude.js';
import * as production from '../lib/production.js';
import * as stock from '../lib/stock.js';
import * as shotlist from '../lib/shots.js';
import { framePrompt, shotPrompt } from '../lib/hypit-source.js';
import * as song from '../lib/song.js';
import * as swaptest from '../lib/swaptest.js';
import { spawn } from '../lib/jobs.js';
import { briefView } from '../lib/adapt.js';
import * as reframe from '../lib/reframe.js';
import { voiceCard, voiceCost } from './voice.js';
import { draftCard } from './posting.js';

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
const STATUS = { draft: ['shot list', 'muted'], writing: ['writing', 'warn'], running: ['in production', 'warn'], done: ['ready', 'ok'], error: ['failed', 'bad'] };
const CAROUSEL = { draft: ['draft', 'muted'], running: ['drawing', 'warn'] };
const STOCK_STATUS = { draft: ['pick the clips', 'warn'], writing: ['finding clips', 'warn'] };
export const statusPill = p => {
  const [label, cls] = ['carousel', 'static'].includes(p.kind) && CAROUSEL[p.status] ? CAROUSEL[p.status] : p.upload_source === 'stock' && STOCK_STATUS[p.status] ? STOCK_STATUS[p.status] : p.status === 'draft' && p.script_status === 'pending' ? ['writing', 'warn'] : p.status === 'draft' && p.script_status === 'error' ? ['failed', 'bad'] : STATUS[p.status] || [p.status, 'muted'];
  return html`<span class="pill ${cls}">${label}</span>`;
};
const axisLabel = p => production.AXES[p.variant_axis]?.label || p.variant_axis || '';
const kindLabel = p => (p.kind === 'variant' ? `Variant · ${axisLabel(p).toLowerCase()}`
  : p.kind === 'carousel' ? `Carousel · ${(json(p.slides, []) || []).length} slides`
  : p.kind === 'static' ? `Static ad · ${json(p.outputs, []).filter(o => o.kind === 'image').length} images`
  : p.kind === 'generate' ? `Generated${p.mascot ? ' · with BLOB' : ' · no mascot'}${p.parent_id ? ' · style variant' : ''}` : production.sourceLabel(p));

// The adaptation forms for one Radar save: write (or rewrite) the shot list with the mascot on or off.
export function developForm(itemId, n, adaptation, last = null) {
  const mascot = last ? Boolean(last.mascot) : false;
  return html`<form method="post" action="/radar/${itemId}/adaptations/${n}/develop" class="row small">
    <label class="check" title="Only when Dumitru or Alina said yes to BLOB in this piece"><input type="checkbox" name="mascot" value="1" ${mascot ? raw('checked') : ''}> with BLOB (only with Dumitru's or Alina's yes)</label>
    <select name="duration">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === (last?.duration || production.defaultDuration(adaptation)) ? raw('selected') : ''}>${d} s</option>`)}</select>
    <button>${last ? 'Write the shot list again' : 'Write the shot list'}</button></form>`;
}

// The same for a sprint concept (lib/concept-production.js), on its page and its production's page. As above, BLOB is
// never ticked for you; the box keeps a person's earlier tick.
export function produceForm(conceptId, last = null, length = 10) {
  return html`<form method="post" action="/concepts/${conceptId}/produce" class="row small">
    <label class="check" title="Only when Dumitru or Alina said yes to BLOB in this piece"><input type="checkbox" name="mascot" value="1" ${last?.mascot ? raw('checked') : ''}> with BLOB (only with Dumitru's or Alina's yes)</label>
    <select name="duration">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === (last?.duration || length) ? raw('selected') : ''}>${d} s</option>`)}</select>
    <button>${last ? 'Write the shot list again' : 'Make the video'}</button></form>`;
}
// What a concept's production, or its variant, was made from: the concept instead of an adaptation.
const conceptBrief = c => html`<section class="card"><h2>The concept</h2><p class="hook small-hook">${c.hook}</p>
  <p class="small">${[c.angle, c.format].filter(Boolean).join(' · ')}</p>${c.mechanism ? html`<p class="small muted">${c.mechanism}</p>` : ''}
  <p class="small"><a href="/concepts/${c.concept_id}">Open the concept</a></p></section>`;

export function uploadForm({ itemId = null, adaptations = [] } = {}) {
  return html`<form method="post" action="/productions/upload" enctype="multipart/form-data" class="grid-form">
    ${itemId ? html`<input type="hidden" name="radar_item_id" value="${itemId}">` : ''}
    <label class="span2">Your video or photo (mp4, mov, webm, jpg, png) <input type="file" name="file" required accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"></label>
    ${adaptations.length ? html`<label class="span2">Adapt it as <select name="adaptation">${adaptations.map((a, n) => html`<option value="${n}">${n + 1}. ${a.title}</option>`)}<option value="">Let Claude find the angle</option></select></label>` : ''}
    <p class="small muted span2">Claude writes the words for it from the Brand brain, the ADC notes and the adaptation; the FeedMe design is put over it and rendered on this laptop, with no charge. A video keeps its own sound and up to ${production.UPLOAD_MAX_SECONDS} s; a photo becomes a ${production.PHOTO_SECONDS} s video and a 9:16 static.</p>
    <div class="span2 form-actions"><button class="primary">Adapt it</button></div>
  </form>`;
}

// ---------------------------------------------------------------- stock clips (lib/stock.js)
const STOCK_COST = 'Two short Claude calls, about $0.05; the clips and the render are free';
const stockMissing = html`<p class="small muted">Needs a free Pixabay key: PIXABAY_API_KEY in engine/.env (pixabay.com/api/docs, once logged in).</p>`;
export function stockForm(itemId, n) {
  if (!stock.configured()) return stockMissing;
  return html`<form method="post" action="/radar/${itemId}/adaptations/${n}/stock" class="stack">
    <button>Find stock clips</button>
    <p class="small muted">Claude splits the plan into moments and finds free Pixabay clips for each, checked for fit, logos and faces; you pick one per moment and the words go over them on this laptop. ${STOCK_COST}.</p></form>`;
}
const FIT = ['wrong subject', 'weak fit', 'good fit', 'exact fit'];
const QUALITY = { portrait: 'vertical', '4k': '4K, cut to vertical', soft: 'HD, cut to vertical, softer' };
const wordsDuring = (st, m) => (st.words?.beats || []).filter(b => b.start < m.end && b.end > m.start).map(b => b.text);
function stockClip(c, i, k, chosen) {
  const ck = c.check;
  return html`<label class="stock-clip">
    <input type="radio" name="pick_${i}" value="${k}" ${chosen ? raw('checked') : ''} required>
    <video src="${stock.previewUrl(c)}" ${stock.thumbUrl(c) ? raw(`poster="${stock.thumbUrl(c)}"`) : ''} muted loop playsinline controls preload="metadata"></video>
    <span class="small">${ck ? FIT[ck.fit] : 'not checked'}${chosen ? ' · Claude\'s pick' : ''}</span>
    <span class="meta">${QUALITY[c.quality] || c.quality} · ${c.duration} s · <a href="${c.page}" target="_blank" rel="noopener">by ${c.by || 'Pixabay'}</a></span>
    ${ck?.brands ? html`<span class="small warn-text">Logo: ${ck.brands}</span>` : ''}
    ${ck?.face ? html`<span class="small muted">A recognisable person: a scene, never a customer</span>` : ''}
    ${ck?.note ? html`<span class="small muted">${ck.note}</span>` : ''}
  </label>`;
}
function stockPick(p) {
  const st = stock.stockOf(p);
  if (!st) return '';
  const busy = ['running', 'writing'].includes(p.status);
  const moments = st.moments || [];
  if (!moments.length) {
    return busy ? '' : html`<section class="card" id="stock"><h2>Stock clips</h2><p>No moments planned yet.</p>
      <form method="post" action="/productions/${p.id}/stock/search"><button class="primary">Plan and search again</button></form></section>`;
  }
  const ready = moments.every(m => m.candidates?.length);
  return html`<section class="card" id="stock">
    <h2>Pick the clips</h2>
    <p class="small muted">One clip per moment. Claude's pick is ticked: it looked at three frames of each clip for fit, logos and faces, and chose the second to start from. Change anything, then make the video.</p>
    <form method="post" action="/productions/${p.id}/stock/make">
      ${moments.map((m, i) => {
        const words = wordsDuring(st, m);
        return html`<fieldset class="stock-moment"><legend><b>${i + 1}. ${m.start}–${m.end} s</b> · ${m.shows}</legend>
          ${words.length ? html`<p class="small">On screen: ${words.map(w => html`<q>${w}</q> `)}</p>` : ''}
          ${m.note ? html`<p class="small warn-text">${m.note}</p>` : ''}
          ${m.candidates?.length ? html`<div class="stock-grid">${m.candidates.map((c, k) => stockClip(c, i, k, k === m.choice))}</div>` : ''}
          <div class="row small stock-tools">
            ${m.candidates?.length ? html`<label>Start the clip at <input type="number" name="start_${i}" min="0" step="0.1" value="${m.start_at || 0}"> s</label>` : ''}
            <input name="term" form="stock-search-${i}" maxlength="40" placeholder="other words, e.g. ${m.terms?.[0] || 'fridge'}" aria-label="Other words for moment ${i + 1}">
            <button form="stock-search-${i}" ${busy ? raw('disabled') : ''}>Search again</button></div>
          <p class="meta">Searched: ${m.term_used || (m.terms || []).join(', ')}</p>
        </fieldset>`;
      })}
      <div class="form-actions"><button class="primary" ${busy || !ready ? raw('disabled') : ''}>Make the video</button>
        <span class="small muted">${ready ? 'Downloads the picked clips, cuts each to its moment and puts the words over them on this laptop. Free.' : 'Every moment needs a clip: search again where none was found.'}</span></div>
    </form>
    ${moments.map((m, i) => html`<form id="stock-search-${i}" method="post" action="/productions/${p.id}/stock/search" hidden><input type="hidden" name="moment" value="${i}"></form>`)}
    <p class="small muted">Clips from <a href="${stock.PROVIDER.url}" target="_blank" rel="noopener">Pixabay</a>: free to use, in ads too, with no credit needed. A person in a clip is a scene, never a customer who recommends FeedMe.</p>
    <form method="post" action="/productions/${p.id}/stock/search" class="row small"><button ${busy ? raw('disabled') : ''}>Plan the moments again</button><span class="muted">New moments and new clips. ${STOCK_COST}.</span></form>
  </section>`;
}
// Where a finished video's clips come from.
const stockCredits = p => {
  const list = stock.credits(p);
  return list.length ? html`<h3>The clips</h3><ul class="plain small">${list.map(x => html`<li>${x.start}–${x.end} s · <a href="${x.clip.page}" target="_blank" rel="noopener">${x.clip.term || 'clip'} by ${x.clip.by || 'Pixabay'}</a> on Pixabay</li>`)}</ul>` : '';
};
// On a production with a shot list: the same words over stock clips instead of AI footage.
function stockInstead(p, sc) {
  if (p.kind !== 'generate' || !sc?.shots?.length) return '';
  const made = all(`SELECT * FROM productions WHERE upload_source = 'stock' AND json_extract(stock, '$.of') = ? ORDER BY id DESC`, p.id);
  return html`<section class="card"><h2>Or make it from stock clips</h2>
    <p class="small muted">The same words over free Pixabay clips instead of AI footage: Claude plans what each moment shows and checks the clips, and you pick them. ${STOCK_COST}. Works best for food, objects, places and phones; a story with one person needs AI or your own footage.</p>
    ${made.map(x => productionLine(x))}
    ${stock.configured() ? html`<form method="post" action="/productions/${p.id}/stock"><button>Find stock clips</button></form>` : stockMissing}</section>`;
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
  const named = list => (list.length ? list.map((x, i) => html`${i ? html`<br>` : ''}<b>${x.name}</b>: ${x.look}`) : '–');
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

function shotListView(sc, mascot) {
  if (!sc?.locked) return html`<p class="muted">No shot list yet.</p>`;
  return html`
    ${lockView(sc.locked)}
    <table class="tbl"><thead><tr><th>Time</th><th>Shot</th><th>On screen</th></tr></thead><tbody>
      ${sc.shots.map((s, i) => html`<tr><td class="time">${s.start}–${s.end} s</td><td class="concept-cell">${s.action}<span class="meta">${[s.camera, s.emotion].filter(Boolean).join(' · ')}</span>${shotDetail(sc, s, i, mascot)}</td>
        <td>${(sc.beats || []).filter(b => b.start < s.end && b.end > s.start).map(b => html`<span class="${b.style === 'coral' ? 'coral-text' : ''}">${b.text}</span> `)}</td></tr>`)}
    </tbody></table>
    <p><b>End card:</b> ${sc.cta || '–'} · <b>Caption:</b> ${sc.caption || '–'}</p>`;
}

function outputsView(p) {
  const out = json(p.outputs, []);
  if (!out.length) return '';
  return html`<section class="card"><h2>Result</h2>${tiktokSound(p)}<div class="cards">${out.map((o, k) => (o.kind === 'sheet' ? '' : html`<div class="card asset">
    ${o.kind === 'video' || o.kind === 'footage' ? html`<video src="/productions/${p.id}/file/${k}" width="1080" height="${reframe.FORMATS[o.ratio]?.[1] || 1920}" controls playsinline preload="metadata"></video>` : html`<img src="/productions/${p.id}/file/${k}" alt="">`}
    <p><a class="button" href="/productions/${p.id}/file/${k}?download=1">Download ${o.label.toLowerCase()}</a></p>
    ${o.kind === 'footage' ? html`<p class="small muted">The same video without the words: Iterate puts new words over it, at no charge.</p>` : ''}</div>`))}</div>
    ${p.song_kind === 'file' && !production.songVideo(p) && p.status === 'done' ? html`<p class="small muted">The song is not in this video yet: <a href="#song">mix it</a>.</p>` : ''}
    ${p.kind === 'generate' ? html`<p class="small muted">Made with AI: realistic generated footage carries the TikTok AI label when it is posted.</p>` : ''}</section>`;
}

// The checks of the finished videos (lib/qa.js), with the contact sheet. They never block anything.
const CHECK = { pass: 'ok', warn: 'warn', fail: 'bad', info: 'muted' };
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
  return html`<section class="card" id="song"><h2>Song</h2>
    ${kind === 'tiktok' ? tiktokSound(p)
    : kind === 'file' ? html`<p><b>Song file:</b> ${p.song_title}, from ${p.song_start || 0} s. ${song.levelOf(p.song_gain).label}.${by ? ` Rights confirmed by ${by}.` : ''}</p>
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
        <label class="check"><input type="checkbox" name="rights" value="1" ${kind === 'file' ? '' : raw('required')}> We have the rights to use this song</label>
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
    <p class="small">Swap test: ${v.swap_test ? swaptest.badge(json(v.swap_test, null)) : 'not checked yet'}</p>
    ${v.kind === 'generate'
    ? html`<p class="small">${v.script_status === 'done' ? html`Shot list ready: about <b>${usd(v.estimate_usd)}</b> to generate, once Dumitru approves.` : v.script_status === 'pending' ? 'Claude is writing it.' : ''}</p>`
    : html`<p class="small">Checks: ${checked ? html`<span class="pill ${CHECK[checked.status]}">${checked.status}</span>` : '–'} · Song: ${songLine(v)}</p>`}
    ${making(v) && v.stage ? html`<p class="small muted">${v.stage}</p>` : ''}
    ${failed ? html`<p class="small bad-text">${v.error || v.script_error}</p>` : ''}
    ${out.some(o => o.kind !== 'sheet') ? html`<p class="row small">${out.map((o, k) => (o.kind === 'sheet' ? '' : html`<a href="/productions/${v.id}/file/${k}?download=1">Download ${o.label.toLowerCase()}</a>`))}</p>` : ''}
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
      <p class="small muted">One Claude call writes the batch (about $0.05-0.10), then the swap test checks their hooks. Caption, offer, pain point and tone are rendered over this video's own footage on this laptop, at no charge. A new style needs new footage: each style variant becomes a shot list with its estimate, and Dumitru approves the spend before anything is generated.</p>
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
    ${p.swap_test ? html`<p class="small">Swap test on its hook: ${swaptest.badge(json(p.swap_test, null))}</p>` : ''}
    ${words?.checks?.length ? html`<ul class="small warn-text">${words.checks.map(c => html`<li>${c}</li>`)}</ul>` : ''}
    <p class="small muted">${style ? 'A new style needs new footage, so this variant is a shot list: it shows its estimate and waits for Dumitru\'s approval before anything is paid.'
    : 'New words over its parent\'s footage, rendered on this laptop at no charge.'}</p>
    ${again ? html`<form method="post" action="/productions/${p.id}/again"><button>${label}</button></form>` : ''}
  </section>`;
}

productions.get('/productions', requireUser, (req, res) => {
  const list = production.list();
  const ready = production.readiness();
  const spent = production.monthSpent();
  res.send(page(req, 'Productions', html`
    ${flash(req)}
    ${pageHead({ title: 'Productions', lead: 'Videos and statics made from the Radar\'s adaptations, or from your own footage and photos.' })}
    ${tabs(UNIT_TABS, req.path)}
    <section class="card"><div class="stats">
      <div class="stat"><b>${usd(spent)}</b><span>generated this month, of the ${usd(production.MONTHLY_CAP_USD)} cap</span></div>
      <div class="stat"><b>${list.filter(p => p.status === 'done').length}</b><span>ready</span></div>
      <div class="stat"><b>${list.filter(p => ['running', 'writing'].includes(p.status)).length}</b><span>in production</span></div></div>
      ${ready.missing.length ? html`<p class="small bad-text">Not set up on this machine yet: ${ready.missing.join(', ')}.</p>` : ''}
    </section>
    <section class="card"><h2>Adapt your own footage or photo</h2>${uploadForm()}</section>
    <section class="card"><h2>Make a carousel</h2>
      <form method="post" action="/productions/carousel" class="grid-form">
        <label>Name <input name="title" maxlength="120" placeholder="e.g. Unsolved group chat mysteries"></label>
        <label>Slides <input name="count" type="number" min="1" max="35" value="6"></label>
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
        <td class="num">${p.status === 'done' ? usd(p.cost_usd) : p.kind === 'generate' && p.estimate_usd !== null ? `~${usd(p.estimate_usd)}` : '–'}</td>
        <td>${json(p.outputs, []).map((o, k) => html`<a href="/productions/${p.id}/file/${k}?download=1">${o.label}</a> `)}</td></tr>`)}
    </tbody></table></div>${list.length ? '' : html`<p class="muted">Nothing made yet. Open a Radar save and write the shot list for one of its adaptations.</p>`}</section>`));
});

productions.get('/productions/:id', requireUser, (req, res) => {
  const p = production.get(req.params.id);
  if (!p) return res.status(404).send('Not found');
  const admin = req.user.role === 'admin';
  const item = p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ?', p.radar_item_id) : null;
  const ad = json(p.brief, null);
  const sc = json(p.script, null);
  const overlay = json(p.overlay, null);
  const { blocking, warnings } = production.checks(p);
  const est = sc ? production.estimate(sc, { voice: p.voice_id }) : null;
  const ready = production.readiness();
  const spent = production.monthSpent();
  const busy = ['running', 'writing'].includes(p.status) || p.script_status === 'pending';
  const waiting = production.canPickUp(p);
  const parent = p.parent_id ? production.get(p.parent_id) : null;
  // Stock clips not made into a video yet: picking them is the next step, so it comes first and the song waits.
  const picking = p.upload_source === 'stock' && !p.upload;
  res.send(page(req, `Production #${p.id}`, html`
    ${flash(req)}
    ${pageHead({ back: parent ? [`/productions/${parent.id}`, `Production #${parent.id}`] : item ? [`/radar/${item.id}`, `Radar #${item.id}`]
      : p.concept_id ? [`/concepts/${p.concept_id}`, `Concept #${p.concept_id}`] : ['/productions', 'Productions'],
      title: p.title || `Production #${p.id}`, pill: statusPill(p), lead: `${kindLabel(p)} · ${p.duration} s${ad ? ` · "${ad.hook}"` : ''}` })}
    ${variantCard(p, parent, busy)}
    ${p.status === 'error' || p.script_status === 'error' ? html`<section class="card"><p class="bad-text">${p.error || p.script_error}</p>
      ${waiting ? html`<p>The video was already paid for and Hypit keeps making it. Picking it up costs nothing; generating it again would pay again.</p>
        <form method="post" action="/productions/${p.id}/pick-up"><button class="primary">Pick up the video</button></form>` : ''}</section>` : ''}
    ${busy ? html`<section class="card"><p><b>In progress:</b> ${p.script_status === 'pending' ? 'Claude is writing the shot list' : p.stage || 'starting'}.</p>
      ${p.build_id ? html`<p class="small muted">Hypit build ${p.build_id}. ${/^(picking up|Hypit is still making it)/.test(p.stage || '')
        ? 'The engine checks it every few seconds and exports the video once Hypit has finished it. Nothing new is paid.'
        : 'A video takes about 2 minutes per shot: the first frames, then the clips one at a time, then a local render.'}</p>` : ''}</section>` : ''}
    ${picking ? stockPick(p) : ''}
    ${outputsView(p)}
    ${reframe.card(p)}
    ${draftCard(p)}
    ${iterateCard(p)}
    ${checksView(p)}
    ${picking ? '' : songCard(p)}
    ${p.kind === 'generate' ? html`
      <section class="card"><div class="card-head"><h2>Shot list</h2>${!p.parent_id && !busy && !waiting && p.status !== 'running'
        ? (item && ad ? developForm(item.id, p.adaptation, ad, p) : p.concept_id ? produceForm(p.concept_id, p) : '') : ''}</div>
        ${sc ? shotListView(sc, Boolean(p.mascot)) : ''}
        ${blocking.length ? html`<ul class="small bad-text">${blocking.map(x => html`<li>${x}</li>`)}</ul>` : ''}
        ${warnings.length ? html`<details><summary class="small">${warnings.length} copy and realism check${warnings.length > 1 ? 's' : ''} (warnings: read them before generating)</summary><ul class="small muted">${warnings.map(x => html`<li>${x}</li>`)}</ul></details>` : ''}
      </section>
      ${voiceCard(p, sc)}
      ${sc && ['draft', 'error'].includes(p.status) && !waiting && p.script_status === 'done' ? html`<section class="card"><h2>Generate the video</h2>
        <p>About <b>${usd(est.usd)}</b> on Cloudflare: ${est.images} first frame${est.images > 1 ? 's' : ''} (Nano Banana Pro, ${usd(production.RATES.image)} each) and ${est.seconds} s of video with its own sound (Seedance 2.0 Mini at 720p, ${usd(production.RATES.second)}/s; Cloudflare lists no extra charge for the sound; every shot is paid for at least ${shotlist.BILLED_MIN} s)${est.characters ? html`, and a voice of ${est.characters} characters (${p.voice_id}, inworld/tts-2, ${voiceCost(est.voiceUsd)})` : ''}. It renders at 1080×1920.
          This month: ${usd(spent)} of the ${usd(production.MONTHLY_CAP_USD)} cap.</p>
        ${!ready.generate ? html`<p class="small bad-text">Not set up on this machine yet: ${ready.missing.join(', ')}.</p>`
        : !admin ? html`<p class="muted">Dumitru approves the spend and starts it.</p>`
        : req.session.via !== 'own' ? html`<p class="muted">Approving a spend needs your own password: <a href="/account">set it</a>, then log in with it.</p>`
        : blocking.length ? html`<p class="muted">Fix the shot list first.</p>`
        : html`<form method="post" action="/productions/${p.id}/generate" class="stack">
            <label class="check"><input type="checkbox" name="confirm" value="1" required> I approve spending about ${usd(est.usd)} from the Cloudflare credits</label>
            <button class="primary">Generate the video</button></form>`}
        <p class="small muted">No automatic retries: a failed shot is reported, and a new attempt pays again for what ran.</p></section>` : ''}
      ${stockInstead(p, sc)}` : picking ? '' : html`
      <section class="card"><h2>${p.kind === 'variant' ? 'The footage and the new words' : production.sourceLabel(p)}</h2>
        ${p.upload_source === 'original' ? html`<p class="small muted">The Radar save's own video, downloaded again${json(p.upload_meta, {}).watermark ? html`. <span class="warn-text">TikTok gave only the file with its watermark.</span>` : ' without the TikTok watermark'}. The words are the plan's, word for word.</p>` : ''}
        ${!p.upload ? '' : p.upload_kind === 'photo' ? html`<img class="kit" src="/productions/${p.id}/source" alt="">` : html`<video class="kit" src="/productions/${p.id}/source" controls playsinline preload="metadata"></video>`}
        ${overlay ? html`<h3>The words</h3><ul class="plain">${overlay.beats.map(b => html`<li>${b.start}–${b.end} s · <span class="${b.style === 'coral' ? 'coral-text' : ''}">${b.text}</span></li>`)}</ul>
          <p>${overlay.cta ? html`<b>End card:</b> ${overlay.cta} · ` : ''}<b>Caption:</b> ${overlay.caption || '–'}</p>
          ${overlay.fit_note ? html`<p class="small warn-text">${overlay.fit_note}</p>` : ''}` : ''}
        ${p.upload_source === 'stock' ? stockCredits(p) : ''}
      </section>`}
    ${ad?.from === 'concept' ? conceptBrief(ad) : ad ? briefView(ad) : ''}
    <section class="card small muted">Made ${localTime(p.created_at)}${p.auto ? ', written automatically when the save arrived' : ''}${p.approved_at ? ` · approved ${localTime(p.approved_at)}` : ''}${p.finished_at ? ` · finished ${localTime(p.finished_at)}` : ''}${p.status === 'done' && p.kind === 'generate' ? ` · cost about ${usd(p.cost_usd)} at published rates (the real figure is in the Cloudflare dashboard)` : ''}.
      ${admin && !busy ? html`<form method="post" action="/productions/${p.id}/delete"><button class="link danger">Delete this production and its files</button></form>` : ''}</section>
  `, { refresh: busy || production.variantsBusy(p.id) ? 5 : 0 }));
});

productions.post('/radar/:id/adaptations/:n/develop', requireUser, (req, res) => {
  try {
    const id = production.develop(Number(req.params.id), Number(req.params.n), { mascot: req.body.mascot === '1', duration: Number(req.body.duration), userId: req.user.id });
    spawn(production.writeScript(id));
    res.redirect(`/productions/${id}`);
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

// Stock clips (lib/stock.js): from an adaptation or from a shot list, then a search again, then the video. Free but for
// two short Claude calls.
productions.post('/radar/:id/adaptations/:n/stock', requireUser, (req, res) => {
  try {
    const id = stock.fromAdaptation(Number(req.params.id), Number(req.params.n), { userId: req.user.id });
    spawn(stock.runSearch(id));
    res.redirect(`/productions/${id}`);
  } catch (e) { back(res, `/radar/${Number(req.params.id)}`, e.message, true); }
});
productions.post('/productions/:id/stock', requireUser, (req, res) => {
  try {
    const id = stock.fromProduction(Number(req.params.id), { userId: req.user.id });
    spawn(stock.runSearch(id));
    res.redirect(`/productions/${id}`);
  } catch (e) { back(res, `/productions/${Number(req.params.id)}`, e.message, true); }
});
productions.post('/productions/:id/stock/search', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    spawn(stock.startSearch(id, req.body.moment ?? null, String(req.body.term || '')));
    back(res, `/productions/${id}#stock`, 'Searching. The page updates by itself.');
  } catch (e) { back(res, `/productions/${id}`, e.message, true); }
});
productions.post('/productions/:id/stock/make', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const picks = {};
  const starts = {};
  for (const [k, v] of Object.entries(req.body || {})) {
    const m = /^(pick|start)_(\d+)$/.exec(k);
    if (m) (m[1] === 'pick' ? picks : starts)[Number(m[2])] = v;
  }
  try {
    spawn(stock.startMake(id, picks, starts));
    back(res, `/productions/${id}`, 'Making the video. The page updates by itself.');
  } catch (e) { back(res, `/productions/${id}#stock`, e.message, true); }
});
// A clip's preview and thumbnail, downloaded from Pixabay into data/stock (their API asks for no hotlinking).
productions.get('/stock/:file', requireUser, (req, res) => {
  const file = stock.fileOf(req.params.file);
  if (!file) return res.status(404).end();
  res.sendFile(file);
});

productions.post('/productions/:id/generate', requireUser, requireAdmin, requireOwnLogin, (req, res) => {
  const id = Number(req.params.id);
  if (req.body.confirm !== '1') return back(res, `/productions/${id}`, 'Tick the box to approve the spend.', true);
  try {
    spawn(production.startGenerate(id, req.user.id));
    back(res, `/productions/${id}`, 'Started. The page updates by itself.');
  } catch (e) { back(res, `/productions/${id}`, e.message, true); }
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
    const id = await production.createUpload(req.file, { radarItemId: req.body.radar_item_id || null, adaptation: req.body.adaptation ?? null, userId: req.user.id });
    spawn(production.runUpload(id));
    res.redirect(`/productions/${id}`);
  } catch (e) {
    fs.rmSync(req.file.path, { force: true });
    back(res, from, e.message, true);
  }
});

// The song: anyone logged in may set it. A file needs the rights tick; a refused or failed file is deleted at once.
productions.post('/productions/:id/song', requireUser, uploadSong.single('song'), async (req, res) => {
  const id = Number(req.params.id);
  try {
    if (req.songRefused) throw new Error('That file type is not accepted: use mp3, m4a, wav or aac.');
    await production.setSong(id, { kind: req.body.song_kind, title: req.body.song_title, url: req.body.song_url, start: req.body.song_start,
      gain: req.body.song_gain, rights: req.body.rights === '1' }, req.file || null, req.user.id);
    back(res, `/productions/${id}#song`, req.body.song_kind === 'none' ? 'The song is removed.' : 'The song is saved.');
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
      : `Claude is writing ${n} in new styles. Each becomes a shot list with its estimate, for Dumitru to approve.`);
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
