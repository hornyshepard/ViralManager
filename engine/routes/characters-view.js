// What the character pages look like (vetto-design, 11 Oct 2026, after the mockups of the same day): /characters, one
// character's sheet, and "Put a character in" as a short chat (/characters/put, then the swap's own page). The data,
// the money and the guards stay where they are: lib/characters.js, lib/character-swap.js, lib/real-background.js and
// the handlers in routes/characters.js (vetto-production). This file only reads and draws.
// - Fred May and Frank Mey sound alike: a name never stands alone, it comes with the face and the look (PS2 / Real).
// - One Spectrum button per screen: on the sheet "Make something with him", in the flow the step of now (Make it, Use it).
// - The flow reads like a chat: Vetto asks one thing at a time in plain text, your answers are white bubbles; before it
//   spends, it says in three lines what it understood, the route and the real price, on the button.
// - On a phone the flow takes the whole screen (page focus mode); × leaves, the work goes on and its page stays.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { ROOT, DATA_DIR } from '../lib/config.js';
import { all, one, json } from '../lib/db.js';
import { html, raw, page, chip, info, icon, face, lookShort, lookLong, tabs, BRAND_TABS, working, errorText, flash, localTime } from '../lib/html.js';
import { bin } from '../lib/videopack.js';
import * as characters from '../lib/characters.js';
import * as swap from '../lib/character-swap.js';
import * as production from '../lib/production.js';
import * as approval from '../lib/approval.js';

// The page's own styles, versioned by the file's time so an edit is never hidden by the browser's cache.
const CSS_FILE = path.join(ROOT, 'public', 'characters.css');
const cssVersion = () => { try { return Math.round(fs.statSync(CSS_FILE).mtimeMs).toString(36); } catch { return '0'; } };
export const css = () => raw(`<link rel="stylesheet" href="/static/characters.css?v=${cssVersion()}">`);

const usd = x => `$${(Math.round((Number(x) || 0) * 100) / 100).toFixed(2)}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
const pictureUrl = (c, r, w = 0) => `/characters/${c.id}/pictures/${encodeURIComponent(r.file)}${w ? `?w=${w}` : ''}`;
// The picture that stands for a character: its approved face, else any approved picture, else the first one on disk.
export const cover = c => characters.modelRefs(c, { max: 1 })[0] || c.refs.find(r => r.exists);
const approvedOf = c => c.refs.filter(r => r.approved && r.exists).length;
// Approved on the sheet (vetto-brand writes it, Dumitru approves): "To check" until then. A state is a dot and a word.
const stateChip = c => (c.status === 'approved' ? chip('ok', 'Approved') : chip('warn', 'To check'));

// ---------------------------------------------------------------- pictures at the size a page shows them
// A face in a 24 px circle does not need the 700 KB original: ?w= gives a copy that wide, made once with ffmpeg and kept
// under data/thumbs (named by the file and its time, so a new picture gets a new copy). Without ffmpeg, the original.
const WIDTHS = [96, 160, 320, 480, 640, 960];
const making = new Map();
export async function sendPicture(req, res, file) {
  res.set('Cache-Control', 'private, max-age=300');
  const w = Number(req.query.w);
  if (!WIDTHS.includes(w) || !bin('ffmpeg')) return res.sendFile(file, { dotfiles: 'allow' });
  let out;
  try {
    const st = fs.statSync(file);
    const key = crypto.createHash('sha1').update(`${file}:${st.mtimeMs}:${st.size}`).digest('hex').slice(0, 20);
    const dir = path.join(DATA_DIR, 'thumbs');
    out = path.join(dir, `${key}-${w}.jpg`);
    if (!fs.existsSync(out)) {
      fs.mkdirSync(dir, { recursive: true });
      if (!making.has(out)) {
        const tmp = `${out}.${process.pid}.tmp.jpg`;
        making.set(out, new Promise((ok, no) => execFile('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', file, '-vf', `scale='min(${w},iw)':-2`, '-q:v', '4', tmp], { timeout: 30_000 },
          e => { if (e) { fs.rmSync(tmp, { force: true }); return no(e); } fs.renameSync(tmp, out); ok(); })).finally(() => making.delete(out)));
      }
      await making.get(out);
    }
  } catch { return res.sendFile(file, { dotfiles: 'allow' }); }
  res.sendFile(out, { dotfiles: 'allow' });
}

// A picture's width and height from its first bytes (JPEG or PNG), so a tile has its shape before it loads.
const sizes = new Map();
function pictureSize(file) {
  let key;
  try { key = `${file}:${fs.statSync(file).mtimeMs}`; } catch { return null; }
  if (sizes.has(key)) return sizes.get(key);
  let size = null;
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(256 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') size = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    else if (buf[0] === 0xFF && buf[1] === 0xD8) {
      for (let i = 2; i + 9 < n;) {
        if (buf[i] !== 0xFF) { i += 1; continue; }
        const m = buf[i + 1];
        if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7) || m === 0xFF) { i += m === 0xFF ? 1 : 2; continue; }
        if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) { size = { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }; break; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch { size = null; }
  sizes.set(key, size);
  return size;
}
const shapeOf = sz => (!sz ? '' : sz.w / sz.h > 1.3 ? 'wide' : sz.w / sz.h < 0.55 ? 'tall' : '');

// ---------------------------------------------------------------- the outfit in rows, the rules in short
// The sheet says the outfit in one sentence; the page shows it as one row per piece of clothing, with its colour.
// Display only: a sentence it cannot split stays one row.
const GARMENT = /\b(jacket|coat|hoodie|overshirt|shirt|t-shirt|tee|top|sweater|jumper|trousers|jeans|pants|shorts|skirt|sneakers|trainers|shoes|boots)\b/i;
const COLOURS = [[/pale[- ]blue|light blue/i, '#A2B8D7'], [/navy/i, '#2E3A57'], [/\bblue\b/i, '#5B7DB8'], [/dark grey|dark gray|charcoal/i, '#3B3A44'], [/\bgr[ae]y\b/i, '#8D8F96'],
  [/\bblack\b/i, '#2F3035'], [/\bwhite\b/i, '#F4F5F2'], [/\bpink\b/i, '#E36FAE'], [/\bred\b/i, '#C8443A'], [/\bgreen\b/i, '#4C8C5A'], [/beige|cream|sand/i, '#D9CBB0'], [/\bbrown\b/i, '#7A5638']];
export function outfitRows(text) {
  const t = String(text || '').trim().replace(/\.$/, '');
  if (!t) return [];
  const parts = t.split(/,\s*(?:and\s+)?|\s+and\s+|\s+(?:worn\s+)?(?:open\s+)?over\s+/i).map(s => s.trim()).filter(Boolean);
  const rows = [];
  for (const p of parts) {
    const m = GARMENT.exec(p);
    if (!m) continue;
    const words = p.slice(0, m.index + m[0].length).replace(/^((a|an|the|plain)\s+)+/i, '');
    if (rows.some(r => GARMENT.exec(r.text)?.[0].toLowerCase() === m[0].toLowerCase())) continue;
    rows.push({ text: cap(words), colour: COLOURS.find(([re]) => re.test(words))?.[1] || null });
  }
  return rows.length >= 2 ? rows.slice(0, 6) : [{ text: cap(t), colour: null }];
}
// "the short pentagon face with the pointed chin, not much longer than it is wide" reads "Short pentagon face with the
// pointed chin": the part before a colon or semicolon, then commas only as far as three words or more need.
export function shortRule(s) {
  const head = String(s || '').split(/[:;]/)[0].trim();
  const segs = head.split(/,\s*/);
  let out = segs[0];
  for (let i = 1; i < segs.length && out.split(/\s+/).length < 3; i += 1) out += `, ${segs[i]}`;
  return cap(out.replace(/^(the|a|an)\s+/i, '').trim());
}

// ---------------------------------------------------------------- what was made with a character
// Pieces that cast him or came from a swap (routes/characters.js piecesWith), and swaps not made into a piece yet.
function madeWith(c, pieces) {
  const swaps = swap.forCharacter(c.id);
  const fromSwap = new Set(swaps.map(s => s.production_id).filter(Boolean));
  const PIECE = { done: ['ok', 'Ready'], running: ['warn', 'Being made'], writing: ['warn', 'Being written'], pictures: ['warn', 'Pictures to check'], error: ['bad', 'Stopped'], draft: ['', 'Draft'] };
  const videoOf = id => { const out = json(one('SELECT outputs FROM productions WHERE id = ?', id)?.outputs, []) || []; const k = out.findIndex(o => o.kind === 'video'); return k >= 0 ? `/productions/${id}/file/${k}` : null; };
  return [
    ...swaps.filter(s => !s.production_id).map(s => ({ href: `/characters/swaps/${s.id}`, title: s.source_title || 'A video', when: s.created_at, chip: swapChip(s),
      video: s.status === 'done' && s.media === 'video' ? `/characters/swaps/${s.id}/file/result` : null, image: s.status === 'done' && s.media === 'photo' ? `/characters/swaps/${s.id}/file/result` : null,
      source: s.status !== 'done' ? s : null })),
    ...pieces.map(p => ({ href: `/productions/${p.id}`, title: `#${p.id} ${p.title || 'Untitled'}`, when: p.created_at, chip: chip(...(PIECE[p.status] || ['', p.status])), video: videoOf(p.id), swap: fromSwap.has(p.id) })),
  ].sort((a, b) => String(b.when).localeCompare(String(a.when)));
}

// ---------------------------------------------------------------- /characters
export function listPage(req, list, piecesWith) {
  const n = list.length;
  const card = c => {
    const pic = cover(c);
    const usable = characters.usable(c);
    const made = madeWith(c, piecesWith(c.id)).length;
    const toCheck = c.refs.length - approvedOf(c);
    return html`<li class="card char">
      <span class="char-pic">${pic ? html`<img src="${pictureUrl(c, pic, 480)}" srcset="${pictureUrl(c, pic, 480)} 480w, ${pictureUrl(c, pic, 960)} 960w" sizes="(max-width: 767px) calc(100vw - 32px), 360px" alt="${c.name}: ${lookLong(c.look)}" width="480" height="600" decoding="async">` : ''}</span>
      <div class="char-body">
        <div class="char-name"><h2><a href="/characters/${c.id}">${c.name}</a></h2>${stateChip(c)}</div>
        <p class="char-look">${lookLong(c.look)}</p>
        ${usable ? html`<p class="made">${made ? `${plural(made, 'piece')} made with him` : 'Nothing made with him yet'}</p>` : html`<p class="made">${plural(toCheck, 'picture')} to check first</p>`}
        ${usable ? html`<a class="button block" href="/characters/put?character=${c.id}">${icon('character')}Make something with him</a>`
        : html`<a class="button block" href="/characters/${c.id}#refs">See his pictures</a>`}
      </div></li>`;
  };
  const body = html`${css()}${tabs(BRAND_TABS, req.path)}
  <header class="page-head"><div class="page-head-row"><h1>Characters</h1><div class="page-head-pill">${info('char', 'What is a character?', 'An AI person with fixed pictures. Vetto puts those pictures into every frame he is in, so he looks the same in every piece.')}</div></div>
    <p class="lead">${n ? `Our ${n === 2 ? 'two ' : ''}AI people. Put ${n === 2 ? 'either' : 'one'} into a video or a photo.` : 'Our AI people.'}</p></header>
  ${flash(req)}
  ${n ? html`<ul class="chars">${list.map(card)}</ul>
    <p class="chars-note">Only approved pictures go into pieces. A piece with a character gets the AI label.</p>`
  : html`<div class="empty"><p><b>No characters yet.</b></p><p class="small">A character appears here once its sheet is in system/characters.</p></div>`}`;
  return page(req, 'Characters', body);
}

// ---------------------------------------------------------------- /characters/:id
const ROLE_TIP = 'These go into every frame he is in, so he looks the same everywhere. Only approved pictures are used.';
export function sheetPage(req, c, pieces) {
  const sent = new Set(characters.modelRefs(c).map(r => r.file));
  const approved = approvedOf(c);
  const usable = characters.usable(c);
  const pictures = c.refs.filter(r => characters.PICTURE_ROLES.includes(r.role));
  const sheets = c.refs.filter(r => !characters.PICTURE_ROLES.includes(r.role));
  const pic = cover(c);
  const label = (r, list) => {
    const same = list.filter(x => x.role === r.role);
    return `${characters.ROLE_LABEL[r.role] || r.role}${same.length > 1 ? ` ${same.indexOf(r) + 1}` : ''}`;
  };
  const tile = list => r => {
    const sz = r.exists ? pictureSize(path.join(c.folder, r.file)) : null;
    const shape = shapeOf(sz);
    const what = label(r, list);
    return html`<li class="ref ${shape} ${r.approved ? '' : 'off'}">
      ${r.exists ? html`<a class="pic" href="${pictureUrl(c, r)}" target="_blank" rel="noopener" style="${raw(sz ? `--ar:${sz.w}/${sz.h}` : '')}"><img src="${pictureUrl(c, r, 480)}" srcset="${pictureUrl(c, r, 480)} 480w, ${pictureUrl(c, r, 960)} 960w" sizes="(max-width: 767px) 50vw, 400px" alt="${c.name}, ${what}" loading="lazy" decoding="async" ${sz ? raw(`width="${sz.w}" height="${sz.h}"`) : ''}></a>`
      : html`<span class="pic missing">missing</span>`}
      <span class="what">${what}</span>
      <span class="row">${sent.has(r.file) ? chip('ok', 'In every frame') : r.approved && r.exists ? chip('tint', 'Approved') : chip('', 'Not approved')}</span></li>`;
  };
  const outfit = outfitRows(c.outfit);
  const keep = c.must_keep.map(shortRule).filter(Boolean);
  const made = madeWith(c, pieces);
  const madeTile = m => html`<li><a class="piece" href="${m.href}">
      ${m.source ? sourceFrame({ kind: m.source.source_kind, ref: m.source.source_ref, s: m.source, cls: 'src-poster' })
      : html`<span class="frame">${m.video ? html`<video src="${m.video}#t=0.6" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>` : m.image ? html`<img src="${m.image}" alt="" loading="lazy">` : html`<span class="frame-ico">${icon('film')}</span>`}</span>`}
      <h3>${m.title}</h3><span class="meta">${localTime(m.when)}</span>${m.chip}</a></li>`;
  const toCheck = c.refs.length - approved;
  const body = html`${css()}${tabs(BRAND_TABS, req.path)}
  <a class="crumb back" href="/characters">${icon('back', 's16')}Characters</a>
  ${flash(req)}
  <section class="char-hero" aria-labelledby="h-name">
    <span class="pic">${pic ? html`<img src="${pictureUrl(c, pic, 480)}" srcset="${pictureUrl(c, pic, 480)} 480w, ${pictureUrl(c, pic, 960)} 960w" sizes="(max-width: 767px) 112px, 200px" alt="${c.name}: ${lookLong(c.look)}" width="480" height="600">` : ''}</span>
    <div class="text"><h1 id="h-name">${c.name}</h1><p class="look">${lookLong(c.look)}</p>
      <p class="state">${stateChip(c)}<span>${approved === c.refs.length ? `All ${c.refs.length} pictures approved` : `${approved} of ${c.refs.length} pictures approved`}${sent.size ? ` · ${sent.size} in every frame` : ''}</span></p></div>
    <div class="acts">${usable ? html`<a class="button primary" href="/characters/put?character=${c.id}">${icon('character')}Make something with him</a>${toCheck ? html`<a class="button quiet" href="#refs">${toCheck} not approved</a>` : ''}`
      : html`<a class="button" href="#refs">See his pictures</a><span class="sec">No picture is approved yet, so nothing is made with him. Dumitru approves them on his sheet.</span>`}</div>
  </section>
  ${c.problems.length ? html`<section class="card warn-card"><h2>Check the sheet</h2><ul class="small">${c.problems.map(p => html`<li>${p}</li>`)}</ul>
    <p class="small muted">A picture with a problem is not sent to a model.</p></section>` : ''}
  <section class="section" id="refs" aria-labelledby="h-refs">
    <div class="sec-head"><h2 id="h-refs">His pictures <span class="count">${pictures.length}</span></h2>${info('refs', 'About his pictures', ROLE_TIP)}</div>
    ${pictures.length ? html`<ul class="refs">${pictures.map(tile(pictures))}</ul>` : html`<p class="sec">No picture of him yet.</p>`}
    ${sheets.length ? html`<div class="sec-head sub"><h3>Reference sheets <span class="count">${sheets.length}</span></h3>${info('sheets', 'About the reference sheets', 'His sides, height, hands and faces. The ones marked In every frame go with him; the rest only when a frame asks for one.')}</div>
      <ul class="refs sheets">${sheets.map(tile(sheets))}</ul>` : ''}
  </section>
  <div class="section two">
    <section aria-labelledby="h-outfit"><div class="sec-head"><h2 id="h-outfit">Outfit</h2></div><p class="sub">Can change for one piece if you ask.</p>
      ${outfit.length ? html`<ul class="list">${outfit.map(o => html`<li>${o.colour ? html`<span class="sw" style="${raw(`background:${o.colour}`)}" aria-hidden="true"></span>` : html`<span class="sw none" aria-hidden="true"></span>`}<span>${o.text}</span></li>`)}</ul>` : html`<p class="sec">Not written yet.</p>`}</section>
    <section aria-labelledby="h-never"><div class="sec-head"><h2 id="h-never">Never changes</h2>${info('never', 'About what never changes', 'What every model is told to keep on him, in every piece. The full words are in the description below.')}</div><p class="sub">Kept in every piece.</p>
      ${keep.length ? html`<ul class="list never">${keep.map(k => html`<li>${k}</li>`)}</ul>` : html`<p class="sec">Not written yet.</p>`}</section>
  </div>
  <section class="section" id="made" aria-labelledby="h-made">
    <div class="sec-head"><h2 id="h-made">Made with him <span class="count">${made.length}</span></h2></div>
    ${made.length ? html`<ul class="pieces">${made.map(madeTile)}</ul>`
    : html`<div class="card empty-s"><h3>Nothing made with him yet</h3><p>Put him into a saved video, one of Alina’s drops, or any photo.</p>${usable ? html`<a class="button" href="/characters/put?character=${c.id}">Make something with him</a>` : ''}</div>`}
    <p class="meta in-plan">In a plan: write "with ${c.name}" in the plan chat or a remix. He joins the cast, with his pictures in every frame that shows him.</p>
  </section>
  <section class="section full"><details class="more"><summary>The full description, as Vetto reads it ${icon('chev', 's16')}</summary>
    <dl class="dl">
      ${c.who ? html`<dt>Who</dt><dd>${c.who}</dd>` : ''}
      ${c.outfit ? html`<dt>Outfit</dt><dd>${c.outfit}</dd>` : ''}
      ${c.style ? html`<dt>Style</dt><dd>${c.style}</dd>` : ''}
      ${c.must_keep.length ? html`<dt>Always</dt><dd><ul class="plain">${c.must_keep.map(x => html`<li>${x}</li>`)}</ul></dd>` : ''}
      ${c.never.length ? html`<dt>Avoid</dt><dd><ul class="plain">${c.never.map(x => html`<li>${x}</li>`)}</ul></dd>` : ''}
      ${c.precedents.length ? html`<dt>What worked in frame</dt><dd><ul class="plain">${c.precedents.map(x => html`<li>${x}</li>`)}</ul></dd>` : ''}
      <dt>Status</dt><dd>${c.status === 'approved' ? `Approved${c.approved_by ? ` by ${c.approved_by}` : ''}${c.approved_at ? `, ${c.approved_at}` : ''}` : 'Not approved yet'}</dd>
      <dt>AI</dt><dd>Yes. Every piece made with ${c.name} carries the AI label.</dd>
    </dl></details></section>`;
  return page(req, c.name, body);
}

// ---------------------------------------------------------------- "Put a character in": the pieces of the chat
const SWAP_STATUS = { preparing: ['warn', 'Reading it'], ready: ['tint', 'Ready to make'], running: ['warn', 'Being made'], anchor: ['warn', 'First frame to check'],
  done: ['ok', 'Made'], refused: ['bad', 'Refused'], error: ['bad', 'Stopped'] };
export const swapChip = s => chip(...(SWAP_STATUS[s.status] || ['', s.status]));
const you = (body, cls = '') => html`<li class="turn you"><div class="bubble ${cls}">${body}</div></li>`;
const vetto = (body, cls = '', attrs = '') => html`<li class="turn v ${cls}" ${attrs}>${body}</li>`;
const dur = s => { const n = Math.round(Number(s) || 0); return n ? `0:${String(n).padStart(2, '0')}` : ''; };

// A Radar save's poster: the second picture of its contact sheet, as the Radar list shows it.
function radarThumb(item) {
  const p = json(item?.pack, null);
  return p && !p.failed && p.sheets?.hook ? `/radar/${p.from_item || item.id}/media/${p.sheets.hook}` : null;
}
const isPhotoPost = item => json(item?.pack, null)?.kind === 'photo' || swap.sourceInfo('radar', item.id)?.photoPost;
// The poster of a source, in a small 9:16 frame.
function sourceFrame({ kind, ref, s = null, cls = 'sm' }) {
  if (kind === 'radar') {
    const item = one('SELECT id, pack FROM radar_items WHERE id = ?', Number(ref));
    const t = radarThumb(item);
    return html`<span class="frame ${cls} ${t ? 'sheet-cell' : ''}" style="${raw(t ? `background-image:url(${t})` : '')}" aria-hidden="true"></span>`;
  }
  if (kind === 'footage') return html`<span class="frame ${cls}"><img src="/footage/${Number(ref)}/poster" alt="" loading="lazy" onerror="this.remove()"></span>`;
  if (s && (s.file || s.input)) {
    const what = s.input ? 'input' : 'source';
    return s.media === 'photo' || /\.(jpe?g|png|webp)$/i.test(s.file || '') ? html`<span class="frame ${cls}"><img src="/characters/swaps/${s.id}/file/${what}" alt="" loading="lazy"></span>`
      : html`<span class="frame ${cls}"><video src="/characters/swaps/${s.id}/file/${what}#t=0.5" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video></span>`;
  }
  return html`<span class="frame ${cls} frame-ico" aria-hidden="true">${icon(kind === 'piece' ? 'film' : 'upload')}</span>`;
}
const FROM = { radar: 'Radar', footage: 'Drop', piece: 'Piece', upload: 'Upload' };
const sourceLine = (kind, ref, seconds) => [kind === 'radar' ? `Radar #${ref}` : kind === 'piece' ? `Piece #${ref}` : FROM[kind] || 'Upload', dur(seconds)].filter(Boolean).join(' · ');
const OTHER_TIP = 'Another creator’s video. Putting him into it is fine to try. To post it, get their OK or make a remake: same moves and sound, our own place. The rule for using it is still open (decision #2).';
const otherLine = id => html`<div class="line"><span class="pill warn">Someone else’s video</span><span class="txt">Fine to try. To post it: their OK, or a remake.</span>${info(id, 'About other creators’ videos', OTHER_TIP)}</div>`;
const whoBubble = c => you(html`${face(c.id, { size: 28 })}<span class="src"><b>${c.name}</b><span>${lookShort(c.look)} look</span></span>`);

// ---------------------------------------------------------------- /characters/put
// The start of the chat: what goes in (Radar, Drops or an upload), who goes in, one line. Posting it makes the swap
// (routes/characters.js), and the chat goes on on the swap's own page.
export function putPage(req, { source, info: srcInfo, from = '' }) {
  const list = characters.list();
  const ready = list.filter(characters.usable);
  const pre = ready.find(c => c.id === String(req.query.character || '')) || null;
  const keepWho = pre ? `character=${pre.id}` : '';
  const q = (...parts) => { const s = parts.filter(Boolean).join('&'); return s ? `?${s}` : ''; };
  const chosen = source && source.kind !== 'upload' && srcInfo;
  const photoPost = chosen && srcInfo.photoPost;
  const tab = chosen ? '' : ['radar', 'drops', 'upload'].includes(from) ? from : 'radar';
  const asks = Boolean(chosen && !photoPost) || tab === 'upload';
  let picker = '';
  if (!chosen) {
    const saves = tab === 'radar' ? all(`SELECT id, author_name, title, platform, url, pack, created_at FROM radar_items WHERE archived_at IS NULL AND duplicate_of IS NULL AND pack IS NOT NULL ORDER BY id DESC LIMIT 24`)
      .filter(i => !isPhotoPost(i)).slice(0, 8) : [];
    const drops = tab === 'drops' ? all(`SELECT id, kind, note, poster, created_at FROM footage WHERE status != 'aside' ORDER BY id DESC LIMIT 8`) : [];
    const poster = (href, frame, title, sub, label) => html`<li><a class="pbtn" href="${href}" aria-label="${label}">${frame}<span class="cap"><b>${title}</b><span>${sub}</span></span></a></li>`;
    picker = html`<div class="card picker">
      <nav class="seg" aria-label="Where from">${[['radar', 'Radar', 'radar'], ['drops', 'Drops', 'film'], ['upload', 'Upload', 'upload']].map(([k, w, ico]) =>
        html`<a href="/characters/put${q(keepWho, `from=${k}`)}" ${tab === k ? raw('aria-current="page"') : ''}>${icon(ico, 's16')}${w}</a>`)}</nav>
      ${tab === 'radar' ? html`${saves.length ? html`<p class="meta">Saved lately</p><ul class="posters">${saves.map(i => {
          const p = json(i.pack, {}) || {};
          return poster(`/characters/put${q(`source=radar:${i.id}`, keepWho)}`, html`<span class="frame ${radarThumb(i) ? 'sheet-cell' : ''}" style="${raw(radarThumb(i) ? `background-image:url(${radarThumb(i)})` : '')}">${p.duration ? html`<span class="dur">${dur(p.duration)}</span>` : ''}</span>`,
            `#${i.id}`, i.author_name || 'Radar', `Radar save ${i.id}, ${i.author_name || ''}, ${dur(p.duration)}`);
        })}<li><a class="pbtn all" href="/radar"><span class="frame"><span>All saves</span></span><span class="cap"><b>Radar</b><span>Open it</span></span></a></li></ul>`
        : html`<div class="empty-s"><b>Nothing saved yet</b><span>Save a TikTok or Instagram video first, then put him into it.</span></div>`}
        <p class="sec"><a href="/radar?add=1">Save a new video</a> · it lands here once Vetto has it.</p>` : ''}
      ${tab === 'drops' ? (drops.length ? html`<ul class="posters">${drops.map(f => poster(`/characters/put${q(`source=footage:${f.id}`, keepWho)}`,
          html`<span class="frame">${f.poster ? html`<img src="/footage/${f.id}/poster" alt="" loading="lazy">` : ''}</span>`, f.kind === 'photo' ? 'A photo' : 'A clip', localTime(f.created_at), `Drop ${f.id}, ${f.note || f.kind}`))}</ul>`
        : html`<div class="empty-s"><b>No drops yet</b><span>Alina’s own clips land here when she drops them from her phone.</span><a class="button" href="/footage">Drop footage</a></div>`) : ''}
      ${tab === 'upload' ? html`<label class="drop">${icon('upload')}<span>A video or a photo with a person in it</span><span class="meta">MP4, MOV, WebM, JPG, PNG or WebP · the first ${swap.MAX_SECONDS} s of a video</span>
        <input type="file" name="file" accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp" required></label><input type="hidden" name="source" value="upload">` : ''}
    </div>`;
  }
  // One thing at a time (public/app.js): with an upload, "Who" waits for the file; the line waits for "Who". Without
  // JavaScript everything shows at once and the form still works.
  const waitFile = tab === 'upload' ? 'file' : '';
  const wait = (...w) => { const v = w.filter(Boolean).join(' '); return v ? raw(`data-wait="${v}"`) : ''; };
  const who = pre || !asks ? '' : html`${vetto(html`<p class="say">Who goes in?</p>
    <fieldset class="opts who" aria-label="Who goes in">${list.map(c => {
      const ok = characters.usable(c);
      return ok ? html`<input type="radio" name="character" id="w-${c.id}" value="${c.id}" required><label for="w-${c.id}">${face(c.id)}<span><b>${c.name}</b><small>${lookLong(c.look)}</small></span><span></span></label>`
        : html`<input type="radio" id="w-${c.id}" disabled><label for="w-${c.id}">${face(c.id)}<span><b>${c.name}</b><small>${lookLong(c.look)}</small></span><a class="link" href="/characters/${c.id}#refs">No approved picture yet</a></label>`;
    })}</fieldset>`, '', wait(waitFile))}`;
  const quick = ['Just him, change nothing else', 'Same moves, our own place', 'Same, but smiling'];
  const askWait = wait(waitFile, pre ? '' : 'who');
  const ask = !asks ? '' : html`${vetto(html`<p class="say">What should he do? One line is enough, in any language.</p>`, '', askWait)}
    <li class="turn composer-turn" ${askWait}><div class="composer">
      <div class="quick" role="group" aria-label="Ideas to start from">${quick.map(t => html`<button type="button" class="small" data-fill="say">${t}</button>`)}</div>
      <div class="box"><label class="sr-only" for="say">What should he do?</label>
        <textarea id="say" name="prompt" rows="1" maxlength="600" placeholder="e.g. the same dance, in his own jacket"></textarea>
        <button class="icon" aria-label="Send. Vetto reads it and shows what it will do, before it spends">${icon('send')}</button></div>
      <div class="check-row"><label class="check"><input type="checkbox" name="real_person" value="1" checked> A real person is in it</label>${info('real', 'About “A real person is in it”', 'Untick it for a game or an animation: Seedance remakes those. It does not take real people, so with a real person Vetto uses Pruna.')}</div>
      <p class="meta">Vetto reads it and shows you what it will do and the price (Claude, about $0.02). Nothing is made before your yes.</p>
    </div></li>`;
  const earlier = chosen ? swap.forSource(source.kind, source.ref) : [];
  const thread = html`<ol class="thread">
    ${vetto(html`<p class="say">${pre ? `${pre.name} it is. What does he go into? A video or a photo.` : 'What goes in? A video or a photo.'}</p>${picker}`)}
    ${chosen ? html`${you(html`${sourceFrame(source)}<span class="src"><b>${srcInfo.title}</b><span>${sourceLine(source.kind, source.ref)}</span></span>
        <a class="button quiet small chg" href="/characters/put${q(keepWho)}">Change</a>`)}<input type="hidden" name="source" value="${source.kind}:${source.ref}">
      ${srcInfo.otherCreator ? vetto(otherLine('other')) : ''}
      ${photoPost ? vetto(html`<p class="say">This save is a photo post. Save one of its pictures and upload it here: <a href="/characters/put${q(keepWho, 'from=upload')}">Upload</a>.</p>`) : ''}` : ''}
    ${pre && asks ? html`${whoBubble(pre)}<input type="hidden" name="character" value="${pre.id}">` : ''}
    ${who}${ask}
  </ol>`;
  const body = html`${css()}<div class="put">
    <div class="put-head"><a class="crumb back" href="${pre ? `/characters/${pre.id}` : '/characters'}">${icon('back', 's16')}${pre ? pre.name : 'Characters'}</a>
      <h1>Put a character in</h1><p>A video or a photo, one of our characters, one line. Vetto shows what it will do and the price before it spends.</p></div>
    ${flash(req)}
    ${!ready.length ? html`<div class="empty"><p><b>No character with an approved picture yet.</b></p><p class="small">Once Dumitru approves a picture, he can go into a video. <a href="/characters">Characters</a></p></div>`
    : html`<form method="post" action="/characters/put" enctype="multipart/form-data" class="put-form">${thread}</form>`}
    ${earlier.length ? html`<section class="earlier"><h2>Made from this before</h2><ul>${earlier.map(s => html`<li><a href="/characters/swaps/${s.id}">${face(s.character_id, { size: 24 })}${characters.get(s.character_id)?.name || s.character_id}, ${localTime(s.created_at)}</a> ${swapChip(s)}</li>`)}</ul></section>` : ''}
  </div>`;
  return page(req, 'Put a character in', body, { focus: { close: pre ? `/characters/${pre.id}` : '/characters', title: 'Put a character in', label: 'Close. Nothing is made until you say yes' } });
}

// The small card on a piece's page (routes/productions.js) and wherever a source can take a character: the faces, each
// a way into the flow with this source and him already chosen. `source` is { kind, ref }.
export function swapPanel(source, { open = true } = {}) {
  const ready = characters.ready();
  const src = source.kind === 'upload' ? '' : `source=${source.kind}:${source.ref}`;
  const earlier = source.kind === 'upload' ? [] : swap.forSource(source.kind, source.ref);
  const inner = html`<p class="small muted">One of our AI characters takes the place of the person in it. Vetto shows the price before it spends.</p>
    ${ready.length ? html`<div class="panel-who">${ready.map(c => html`<a class="cast" href="/characters/put?${src}${src ? '&' : ''}character=${c.id}">${face(c.id, { size: 24 })}<span class="nm">${c.name}</span><span class="look">${lookShort(c.look)}</span></a>`)}</div>`
    : html`<p class="small muted">No character with an approved picture yet. <a href="/characters">Characters</a></p>`}
    ${earlier.length ? html`<ul class="char-pieces small">${earlier.map(s => html`<li><a href="/characters/swaps/${s.id}">${characters.get(s.character_id)?.name || s.character_id}, ${localTime(s.created_at)}</a> ${swapChip(s)}</li>`)}</ul>` : ''}`;
  return open ? html`${css()}<section class="card swap-panel" id="put-character"><h2>Put a character in</h2>${inner}</section>`
    : html`${css()}<details class="card swap-panel" id="put-character"><summary><h2>Put a character in</h2></summary>${inner}</details>`;
}

// ---------------------------------------------------------------- /characters/swaps/:id
// The rest of the chat, by the swap's status: reading it → what Vetto understood, the route and the price → making it
// (with the first frame to check on the anchor route) → the result next to the original, or a refusal with another way;
// then the optional "Keep the real background" (lib/real-background.js).
const OUTCOME = { done: 'came back', running: 'running', refused: 'refused (not billed)', rejected: 'rejected at the start (likely not billed)', unknown: 'no answer: may have been charged' };
const FRAMING = { full: 'the whole body, down to the sneakers', waist: 'about waist up', close: 'the face or the shoulders' };
const checkChip = x => chip(x.status === 'pass' ? 'ok' : x.status === 'fail' ? 'bad' : x.status === 'warn' ? 'warn' : '', x.name);
// How long the instructions for the video model are (lib/character-swap.js promptSize: prompt_chars, prompt_for and,
// past about 2,000 characters, prompt_warning). Without the field: nothing. `long` is true when it needs saying out loud.
const PROMPT_LONG = 2000;
export function promptLine(est) {
  const n = Number(est?.prompt_chars) || 0;
  if (!n) return { html: '', long: false };
  const warning = est.prompt_warning !== undefined ? est.prompt_warning : n > PROMPT_LONG ? 'Long: a video model follows a shorter one better.' : null;
  const why = warning ? String(warning).replace(/^The prompt for [^.]*? is [\d,]+ characters\.\s*/, '') : '';
  return { long: Boolean(warning), html: html`<p class="${warning ? 'warn-text small' : 'meta'}" data-prompt-chars="${n}">Instructions for the model${est.prompt_for ? ` (${est.prompt_for})` : ''}: ${n.toLocaleString('en-US')} characters.${why ? ` ${why}` : ''}</p>` };
}
// The cost "i": a line per paid call (with cuts, the parts), the total, what the estimate notes (the cuts, a part joined
// to its neighbour, Seedance's 4 s), how long the instructions are, and that a refusal is not charged.
function costTip(id, est) {
  return info(id, 'What it costs, line by line', html`<b>What it costs</b><dl class="cost-lines">${est.lines.map(l => html`<dt>${l.what}</dt><dd>${usd(l.usd)}</dd>`)}<dt class="total">Total</dt><dd class="total">${usd(est.usd)}</dd></dl>
    ${est.notes?.length ? html`<ul class="tip-notes">${est.notes.map(n => html`<li>${n}</li>`)}</ul>` : ''}
    ${promptLine(est).html}
    <p class="meta">If the service says no, nothing is charged.</p>`);
}
const r1 = x => Math.round(Number(x) * 10) / 10;
const span = p => `${r1(p.start)}-${r1(p.end)} s`;
function media(s, what, alt, { voice = false, q = '' } = {}) {
  const src = `/characters/swaps/${s.id}/file/${what}${q ? `?${q}` : ''}`;
  return s.media === 'photo' || ['anchor', 'frame', 'compare', 'start', 'real-compare'].includes(what)
    ? html`<span class="frame photo"><img src="${src}" alt="${alt}" loading="lazy"></span>`
    : html`<span class="frame"><video src="${src}" controls muted playsinline preload="metadata" aria-label="${alt}" ${voice ? raw('data-voice') : ''}></video></span>`;
}
const playbar = () => html`<div class="playbar" hidden><button type="button" class="small" data-play aria-label="Play both">${icon('play', 's16')}<span>Play both</span></button>
  <button type="button" class="small" data-sound aria-pressed="false">${icon('mute', 's16')}<span>Sound off</span></button><span class="t" data-time></span></div>`;

export function swapPage(req, s) {
  const c = characters.get(s.character_id);
  const name = c?.name || s.character_id;
  const plan = json(s.plan, null);
  const meta = json(s.meta, {}) || {};
  const route = swap.ROUTES[s.route];
  const est = s.route ? swap.estimateOf(s) : null;
  const ready = swap.readiness(s.route ? s : null);
  const admin = req.user?.role === 'admin';
  const spent = production.monthSpent();
  const anchor = json(s.anchor, null);
  // a video with cuts is made in parts, one call each, and on the anchor route with a first frame for each part
  const parts = est?.pieces || [];
  const many = parts.length > 1;
  const anchors = s.route === 'animate' ? swap.anchorsOf(s) : [];
  const prompt = est ? promptLine(est) : { html: '', long: false };
  const checks = json(s.qa, null);
  const calls = json(s.calls, []) || [];
  const video = s.media !== 'photo';
  const others = characters.ready().filter(x => x.id !== s.character_id);
  const again = s.source_kind !== 'upload';
  const srcQ = again ? `source=${s.source_kind}:${s.source_ref}` : '';
  // The yes before money: Dumitru, or Alina while the swap stays within her limit in all (lib/approval.js), with her own
  // password, the box ticked, the price on the button; above it, "Send to Dumitru · $X" (routes/characters.js and
  // lib/character-swap.js check all of it again).
  const yes = ({ action, label, cost, step, setUp = ready, primary = true, id = '', extra = '', after = '', params = {} }) => {
    const g = approval.gate(req, 'swap', s.id, step, params);
    return !setUp.ok ? html`<p class="warn-text small">${setUp.reason}</p>`
      : !g.decision.ok ? approval.notYours(g, { action, fields: params, primary, cls: 'go' })
      : html`<form method="post" action="${action}" class="go" ${id ? raw(`id="${id}"`) : ''}>${extra}
        <label class="check"><input type="checkbox" name="confirm" value="1" required> I approve about ${usd(cost)} from the Cloudflare credits</label>
        <div class="go-row"><button class="${primary ? 'primary' : ''}">${label} · ${usd(cost)}</button>${after}</div>${approval.besideYes(g)}</form>`;
  };
  const month = html`<span class="month">This month: ${usd(spent)} of ${usd(production.MONTHLY_CAP_USD)}</span>${info('month', 'About the monthly limit', 'What production may spend this month, characters included. A cap of its own for the characters is not decided yet.')}`;

  // what Vetto understood, in three lines, then the route, the AI label and the price
  const said = plan ? [
    ['character', `${name} takes the place of ${plan.who_replaced || 'the person'}.${plan.people > 1 ? (plan.others === 'all' ? ' Every person in it becomes him.' : ' Everyone else stays.') : ''}`],
    [video ? 'place' : 'image', plan.scene ? cap(plan.scene) : 'The place, the light and the camera stay.'],
    [video ? 'speaker' : 'check', video ? `The original sound stays. ${meta.duration_kept ? `${meta.duration_kept} s${meta.duration > meta.duration_kept + 0.1 ? ` of ${Math.round(meta.duration * 10) / 10} s` : ''}.` : ''}` : 'One photo. Everything else stays as it is.'],
    ...(many ? [['film', `In ${parts.length} parts (${parts.map(span).join(', ')}): it cuts at ${(est.cuts || []).map(r1).join(', ')} s, so each part is made on its own and he wears his whole outfit right after every cut.`]] : []),
  ] : [];
  const rewrite = (summary = 'Say it differently') => html`<details class="more rewrite"><summary>${summary} ${icon('chev', 's16')}</summary>
    <form method="post" action="/characters/swaps/${s.id}/rewrite" class="again"><label class="sr-only" for="rw">What should he do?</label>
      <div class="row"><textarea id="rw" class="ta" name="prompt" rows="1" maxlength="600">${s.prompt || ''}</textarea><button>Write again</button></div>
      <p class="meta">Claude reads it again, about $0.02. Nothing is made before your yes.</p></form></details>`;
  const routeForm = !plan || !video || !['ready', 'refused', 'error'].includes(s.status) ? '' : html`<details class="more"><summary>Change how ${icon('chev', 's16')}</summary>
    <form method="post" action="/characters/swaps/${s.id}/route" class="stack small">
      <label class="check"><input type="checkbox" name="real_person" value="1" ${s.real_person ? raw('checked') : ''}> A real person is in it</label>
      ${s.real_person ? html`<label class="check"><input type="checkbox" name="prefer" value="replace" ${s.prefer === 'replace' ? raw('checked') : ''}> Without a first frame to check: Pruna replace, from his pictures (tighter moves, the face can drift)</label>` : ''}
      <button class="small">Change the route</button></form></details>`;
  const mismatch = !plan || !video ? '' : plan.real_person === false && s.real_person ? html`<p class="warn-text small">Claude reads no real person in it (a game or an animation?). If so, untick “A real person is in it” under Change how: Seedance then remakes it.</p>`
    : plan.real_person === true && !s.real_person ? html`<p class="warn-text small">Claude reads a real person in it: Seedance refuses those. Tick “A real person is in it” under Change how to use Pruna.</p>` : '';
  const planCard = (live) => html`<div class="card plan" id="plan">
    <ul class="said">${said.map(([ico, t]) => html`<li>${icon(ico)}<span>${t}</span></li>`)}</ul>
    ${plan.notes ? html`<p class="warn-text small">${plan.notes}</p>` : ''}${plan.fit ? html`<p class="warn-text small">${plan.fit}</p>` : ''}${mismatch}${live && prompt.long ? prompt.html : ''}
    <div class="facts"><span class="fact">${icon('route', 's16')}${route?.short || s.route}</span>${info('route', 'How Vetto makes it', route?.why || '')}
      <span class="fact"><span class="pill">AI label on</span></span>${info('ai', 'About the AI label', 'TikTok and Instagram will show “AI-generated” on the post. It is written into the file too, so it travels with it.')}</div>
    ${plan.pose || plan.light || plan.framing ? html`<details class="more"><summary>More of what it read ${icon('chev', 's16')}</summary><dl class="dl small">
      ${plan.pose ? html`<dt>His first frame</dt><dd>${plan.pose}</dd>` : ''}${plan.framing ? html`<dt>Framing</dt><dd>${FRAMING[plan.framing] || plan.framing}</dd>` : ''}${plan.light ? html`<dt>Light</dt><dd>${plan.light}</dd>` : ''}</dl></details>` : ''}
    ${live ? html`${s.route === 'animate' && !anchor?.file ? html`<p class="sec">${many ? `First a frame with ${name} in it for each part (${parts.length}), for you to check` : `First a frame with ${name} in it, for you to check`}; the video is paid only after a second yes.</p>` : ''}
      ${yes({ action: `/characters/swaps/${s.id}/make`, step: 'make', label: s.status === 'error' ? 'Try again' : 'Make it', cost: est.usd, id: 'make-go' })}
      <div class="go-meta"><span>If the service says no, nothing is charged.</span>${costTip('cost', est)}<span class="grow"></span>${month}</div>
      <div class="more-row">${rewrite()}${routeForm}</div>` : html`<p class="meta">${s.status === 'refused' ? 'Sent · the service said no, nothing was charged' : `Started · about ${usd(s.estimate_usd || est?.usd)}`}</p>`}
  </div>`;

  // the turns: what you gave, then Vetto's answer by status
  const turns = [];
  turns.push(you(html`${sourceFrame({ kind: s.source_kind, ref: s.source_ref, s })}<span class="src"><b>${s.source_title || (video ? 'A video' : 'A photo')}</b><span>${sourceLine(s.source_kind, s.source_ref, meta.duration_kept)}</span></span>`));
  if (s.other_creator) turns.push(vetto(otherLine('other')));
  if (c) turns.push(whoBubble(c));
  if (s.prompt) turns.push(you(s.prompt, 'text'));

  if (s.status === 'preparing') {
    turns.push(vetto(html`<div class="card work">${working({ step: s.stage || '', since: s.created_at, label: 'Reading it' })}
      <p class="sec">Vetto looks at it and writes what it will do: whom he replaces, what stays, the price. Claude, about $0.02. Nothing is made yet.</p></div>`));
  } else if (!plan && ['error', 'refused'].includes(s.status)) {
    turns.push(vetto(html`<div class="card refused" role="alert"><h3>${icon('alert')}It stopped</h3><div>${errorText(s.error)}</div>
      <div class="go-row">${rewrite('Try again')}<a class="button" href="/characters/put?character=${s.character_id}">Pick another video</a></div></div>`));
  } else if (plan) {
    const live = ['ready', 'error'].includes(s.status);
    turns.push(vetto(html`<p class="say">Here is what I understood.</p>${planCard(live)}`));
    if (s.status === 'refused') {
      const alt = s.suggest === 'animate' ? swap.estimate('animate', { duration: Number(meta.duration_kept) || 0 }) : null;
      turns.push(vetto(html`<div class="card refused" role="alert"><h3>${icon('alert')}The service said no</h3><div>${errorText(s.error)}</div><p>Nothing was charged.</p>
        ${alt ? html`<div class="way"><b>Another way: Pruna, made for real people</b><span>The same video, with ${name} put in by Pruna instead. About ${usd(alt.usd)}, shown again before you make it.</span></div>
          <div class="go-row"><form method="post" action="/characters/swaps/${s.id}/route"><input type="hidden" name="real_person" value="1"><button class="primary">Use Pruna instead</button></form>
          <a class="button" href="/characters/put?character=${s.character_id}">Pick another video</a></div>`
        : html`<div class="go-row">${rewrite('Ask for something else')}<a class="button" href="/characters/put?character=${s.character_id}">Pick another video</a></div>`}</div>`));
    } else if (s.status === 'error') {
      turns.splice(turns.length - 1, 0, vetto(html`<div class="card refused" role="alert"><h3>${icon('alert')}It stopped</h3><div>${errorText(s.error)}</div>
        <p class="sec">What came back before is kept and not paid again. Try again below.</p></div>`));
    } else if (s.status === 'running') {
      const theVideo = many ? `The video, in ${parts.length} parts` : 'The video';
      const steps = s.route === 'animate' ? ['Instructions for the model', many ? `First frames with ${name}, one for each part` : `First frame with ${name}`, theVideo, 'Check: black bars, the first frames, the sound']
        : s.route === 'photo' ? ['Instructions for the model', 'The photo', 'Check'] : ['Instructions for the model', theVideo, 'Check: black bars, the first frames, the sound'];
      const at = s.route === 'animate' ? (anchors.length >= Math.max(1, parts.length) ? 2 : 1) : 1;
      turns.push(vetto(html`<div class="card work">${working({ step: s.stage || '', since: s.approved_at, cost: s.estimate_usd, label: 'Making it' })}
        <ol class="steps-v">${steps.map((t, i) => html`<li class="${i < at ? 'done' : i === at ? 'now' : ''}" ${i === at ? raw('aria-current="step"') : ''}><span class="mk">${i < at ? icon('check', 's16') : html`<span class="pend"></span>`}</span><span>${t}</span>
          ${i === 1 && anchors.length ? html`<span class="thumbs">${anchors.slice(0, 4).map(a => html`<span class="frame sm"><img src="/characters/swaps/${s.id}/file/anchor${many ? `?piece=${a.k}` : ''}" alt="The first frame with ${name}${many ? `, part ${a.k + 1}` : ''}" loading="lazy"></span>`)}</span>` : html`<span></span>`}</li>`)}</ol>
        <p class="sec">You can leave this page. It keeps going, and waits for you here and on ${name}’s page.</p></div>`));
    } else if (s.status === 'anchor' && anchor) {
      // one first frame, or one for each part after each cut (?piece=k), each with its own "redo" (one picture, the others kept)
      const list = anchors.length > 1 ? anchors : [{ k: null, at: anchor.at }];
      // its yes as the others' (lib/approval.js): a request waiting, or a reason, shows once, under "Looks good"
      const redo = a => {
        const g = approval.gate(req, 'swap', s.id, 'anchor-redo', a.k !== null ? { piece: a.k } : {});
        const ok = g.decision.ok && ready.ok;
        if (!ok && (g.request || !g.decision.ask || !ready.ok)) return '';
        return html`<details class="more"><summary>Not him? A new first frame${a.k !== null ? ` for part ${a.k + 1}` : ''} ${icon('chev', 's16')}</summary>
          ${ok ? html`<form method="post" action="/characters/swaps/${s.id}/anchor/redo" class="go">${a.k !== null ? html`<input type="hidden" name="piece" value="${a.k}">` : ''}<label class="check"><input type="checkbox" name="confirm" value="1" required> I approve about ${usd(swap.RATES.image)} for a new picture</label>
            <div class="go-row"><button>Redo the anchor picture${a.k !== null ? ` of part ${a.k + 1}` : ''} · ${usd(swap.RATES.image)}</button></div></form>`
          : approval.notYours(g, { action: `/characters/swaps/${s.id}/anchor/redo`, fields: a.k !== null ? { piece: a.k } : {}, cls: 'go' })}</details>`;
      };
      turns.push(vetto(html`<p class="say">${list.length > 1 ? `Here is ${name} in the first frame of each part, after each cut. Each part moves from its own picture, so check his face, his outfit, his size and the light.`
        : `Here is ${name} in the first frame. The video moves from this picture, so check his face, his outfit, his size and the light.`}</p>
        <div class="result">${list.map(a => { const q = a.k !== null ? `piece=${a.k}` : ''; return html`<div class="part">
          ${a.k !== null ? html`<h3 class="part-h">Part ${a.k + 1}, ${r1(a.start)}-${r1(a.end)} s</h3>` : ''}
          <div class="compare"><figure><figcaption><b>Original</b> · ${a.at} s</figcaption>${media(s, 'frame', `The original frame${a.k !== null ? `, part ${a.k + 1}` : ''}`, { q })}</figure>
            <figure><figcaption>${face(s.character_id, { size: 20 })}<b>${name}</b></figcaption>${media(s, 'anchor', `The first frame with ${name}${a.k !== null ? `, part ${a.k + 1}` : ''}`, { q })}</figure></div>
          ${redo(a)}</div>`; })}
        ${yes({ action: `/characters/swaps/${s.id}/anchor`, step: 'anchor', label: 'Looks good, make the video', cost: est?.usd || 0 })}</div>`));
    } else if (s.status === 'done') {
      const qa = (checks?.checks || []);
      turns.push(vetto(html`<p class="say">${video ? 'Here he is, with the original sound.' : 'Here he is.'}</p>
        <div class="result" id="result">
          <div class="compare" ${video ? raw('data-compare') : ''}><figure><figcaption><b>Original</b></figcaption>${media(s, 'input', 'The original')}</figure>
            <figure><figcaption>${face(s.character_id, { size: 20 })}<b>${name}</b></figcaption><span class="with-ai">${media(s, 'result', `With ${name}`, { voice: true })}<span class="ai-pill">AI-generated</span></span></figure>
            ${video ? playbar() : ''}</div>
          ${qa.length ? html`<div class="qa"><span>Checked:</span>${qa.map(checkChip)}${info('qa', 'What Vetto checked', 'Vetto looked at the result: black bars at the edges, the first frames still in the old clothes, the sound lined up with the picture, and the usual video checks.')}</div>` : ''}
          ${checks?.hints?.length ? html`<ul class="hints small">${checks.hints.map(h => html`<li><b>${h.what}</b> ${h.fix}</li>`)}</ul>` : ''}
          <div class="acts">${s.production_id ? html`<a class="button primary" href="/productions/${s.production_id}">Open the piece #${s.production_id}</a>`
            : html`<form method="post" action="/characters/swaps/${s.id}/piece"><button class="primary">Use it</button></form>`}
            <a class="button quiet" href="/characters/swaps/${s.id}/file/result?download=1">${icon('download', 's16')}Download</a>
            ${again ? others.map(o => html`<a class="button quiet" href="/characters/put?${srcQ}&character=${o.id}">Make it with ${o.name}</a>`) : ''}</div>
          <p class="meta">${s.production_id ? 'The piece is marked AI and its AI label starts ticked.' : 'Use it makes a piece from it: Claude writes the words, it renders here for free, and it is marked AI with the AI label ticked.'}</p>
          ${again ? html`<form method="post" action="/characters/put" enctype="multipart/form-data" class="again">
            <input type="hidden" name="source" value="${s.source_kind}:${s.source_ref}"><input type="hidden" name="character" value="${s.character_id}">
            ${s.real_person ? html`<input type="hidden" name="real_person" value="1">` : ''}<input type="hidden" name="before" value="${s.prompt || ''}">
            <label for="again">Not quite? Say what to change</label>
            <div class="row"><textarea class="ta" id="again" name="prompt" rows="1" maxlength="600" required placeholder="${video ? 'e.g. his jacket is too bright; slower at the start' : 'e.g. less annoyed, a small smile'}"></textarea><button>Try again</button></div>
            <p class="meta">A new try from the same ${video ? 'video' : 'photo'}: Vetto reads it again and shows the price first. This one stays.</p></form>` : ''}
          <details class="more"><summary>Frame by frame ${icon('chev', 's16')}</summary>
            <figure class="swap-wide">${media(s, 'compare', 'The original over the result, at the same moments')}<figcaption class="meta">Top: the original. Bottom: with ${name}. Same moments.</figcaption></figure>
            ${s.start_strip ? html`<figure class="swap-wide">${media(s, 'start', 'The first second')}<figcaption class="meta">The first second, where the old clothes can stay.</figcaption></figure>` : ''}
          </details>
          <p class="meta">AI: yes · human review: pending · <a href="/characters/swaps/${s.id}/file/manifest">the manifest</a></p>
        </div>`));
      const bg = realBackground(s, { name, yes, month, admin });
      if (bg) turns.push(bg);
    }
  }
  const paid = calls.length ? html`<details class="more paid"><summary>Paid calls · about ${usd(s.paid_usd)} ${icon('chev', 's16')}</summary><ul class="plain small">${calls.map(x => html`<li>${x.step}: ${x.model}, about ${usd(x.usd)}, ${OUTCOME[x.outcome] || x.outcome}</li>`)}</ul>
    <p class="meta">At published rates. The real figure is in the Cloudflare dashboard.</p></details>` : '';
  const body = html`${css()}<div class="put">
    <div class="put-head"><a class="crumb back" href="/characters/${s.character_id}">${icon('back', 's16')}${name}</a>
      <div class="put-title"><h1>Put a character in</h1>${swapChip(s)}</div><p>${name} in ${s.source_title || (video ? 'a video' : 'a photo')} · ${localTime(s.created_at)}</p></div>
    ${flash(req)}
    <ol class="thread">${turns}</ol>
    ${paid}${calls.length && approval.historyOf('swap', s.id).length ? html`<p class="meta">${approval.historyLine('swap', s.id)}</p>` : ''}
  </div>`;
  const bgNow = swap.backgroundOf(s);
  const waiting = ['preparing', 'running'].includes(s.status) || bgNow.status === 'running' || (s.status === 'done' && video && !bgNow.check);
  return page(req, `${name} in a ${s.media || 'video'}`, body, { refresh: waiting ? 4 : 0, focus: { close: `/characters/${s.character_id}`, title: 'Put a character in', label: `Close. It keeps going; find it again on ${name}’s page` } });
}

// "Keep the real background": offered on a finished video when the camera stands still. The price before the click,
// Dumitru's yes, then the three side by side (the original, without, with), the checks, and both versions kept.
function realBackground(s, { name, yes, month }) {
  if (s.status !== 'done' || s.media !== 'video') return '';
  const bg = swap.backgroundOf(s);
  const offer = swap.backgroundOffer(s);
  const WHAT = `The model redraws the whole background, which is what shows as AI. This keeps the original street, frame by frame, with only ${name} over it.`;
  let inner;
  if (bg.status === 'running') {
    inner = html`<div class="card work">${working({ step: bg.stage || '', since: bg.approved_at, cost: bg.estimate_usd, label: 'Keeping the real background' })}</div>`;
  } else if (bg.status === 'done') {
    const checks = bg.qa || {};
    inner = html`<p class="say">Here it is on the original street. Both versions are kept.</p>
      <div class="result">
        <div class="compare trio" data-compare><figure><figcaption><b>Original</b></figcaption>${media(s, 'input', 'The original')}</figure>
          <figure><figcaption>Without: the model's background</figcaption>${media(s, 'result', `${name}, the background redrawn`)}</figure>
          <figure><figcaption><b>With: the original street</b></figcaption><span class="with-ai">${media(s, 'real', `${name} on the original street`, { voice: true })}<span class="ai-pill">AI-generated</span></span></figure>
          ${playbar()}</div>
        ${(checks.checks || []).length ? html`<div class="qa"><span>Checked:</span>${checks.checks.map(checkChip)}</div>` : ''}
        ${checks.hints?.length ? html`<ul class="hints small">${checks.hints.map(h => html`<li><b>${h.what}</b> ${h.fix}</li>`)}</ul>` : ''}
        <div class="acts">${bg.production_id ? html`<a class="button" href="/productions/${bg.production_id}">Open the piece #${bg.production_id}</a>`
          : html`<form method="post" action="/characters/swaps/${s.id}/piece"><input type="hidden" name="version" value="real"><button>Make a piece from this version</button></form>`}
          <a class="button quiet" href="/characters/swaps/${s.id}/file/real?download=1">${icon('download', 's16')}Download this version</a></div>
        <details class="more"><summary>Frame by frame ${icon('chev', 's16')}</summary>
          <figure class="swap-wide">${media(s, 'real-compare', 'The original, without and with the real background, at the same moments')}<figcaption class="meta">Top: the original. Middle: without. Bottom: with the original street. Same moments.</figcaption></figure>
          ${bg.sides ? html`<figure class="swap-wide"><span class="frame wide-v"><video src="/characters/swaps/${s.id}/file/sides" controls playsinline preload="metadata"></video></span><figcaption class="meta">The three playing together, with the sound.</figcaption></figure>` : ''}
        </details>
        <p class="meta">AI: yes · human review: pending · <a href="/characters/swaps/${s.id}/file/real-manifest">its manifest</a></p></div>`;
  } else if (offer.checking) {
    inner = html`<p class="sec">${working({ step: '', label: 'Checking whether the camera stands still (free)' })}</p>`;
  } else if (!offer.offered) {
    inner = offer.reason ? html`<p class="sec">Real background: ${offer.reason}</p>` : '';
  } else {
    const est = offer.estimate;
    inner = html`<p class="say">Want the real street back under him?</p>
      <div class="card plan" id="real-background-card">
        <ul class="said"><li>${icon('place')}<span>The original place stays, frame by frame; only ${name} is laid over it.</span></li>
          <li>${icon('check')}<span>You keep both versions and choose.</span></li></ul>
        ${bg.error ? html`<p class="warn-text small">${bg.status === 'refused' ? '' : 'It stopped: '}${errorText(bg.error)}</p>` : ''}
        ${est.kept.original ? html`<p class="sec">The cut-out of the original is paid already and kept.</p>` : ''}
        ${!est.lines.length ? html`<p class="sec">Both cut-outs are kept: putting it together again is free.</p>` : ''}
        ${yes({ action: `/characters/swaps/${s.id}/background`, step: 'background', label: 'Keep the real background', cost: est.usd, setUp: offer.ready, primary: false })}
        <div class="go-meta"><span>Still AI: his face and body.</span>${info('bg-cost', 'What it does and what it costs', html`<p>${WHAT}</p>${est.lines.length ? html`<dl class="cost-lines">${est.lines.map(l => html`<dt>${l.what}</dt><dd>${usd(l.usd)}</dd>`)}<dt class="total">Total</dt><dd class="total">${usd(est.usd)}</dd></dl>` : ''}
          <p class="meta">Then, free on this machine: the clean street, ${name} over it, the original sound, the checks. His colours are not relit to the street.</p>`)}<span class="grow"></span>${month}</div>
      </div>`;
  }
  if (!inner) return '';
  return html`<li class="turn v" id="real-background"><h2 class="sr-only">Real background</h2>${inner}</li>`;
}
