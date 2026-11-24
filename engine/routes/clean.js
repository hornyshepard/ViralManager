// Without the watermark (lib/clean.js): a Radar save's video, or a photo post's slides, as files to edit; the Radar's
// Download tab for any TikTok or Instagram link; and POST /api/clean for the iOS Shortcut (share → saved to Photos).
import { Router } from 'express';
import path from 'node:path';
import { config } from '../lib/config.js';
import { one } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { html, raw, page, pageHead, flash, tabs, RADAR_TABS, notFound } from '../lib/html.js';
import { requireUser, bearerUser, ownToken } from '../lib/auth.js';
import { detect, isRadarUrl } from '../lib/platforms.js';
import { limit } from '../lib/ratelimit.js';
import { toolStatus } from '../lib/videopack.js';
import * as clean from '../lib/clean.js';

export const cleanRouter = Router();
// Free, but every click asks TikTok or Instagram: a generous cap stops a runaway loop, not the team.
const cleanLimit = limit({ name: 'clean', max: 60, windowMs: 60 * 60 * 1000, message: 'Too many downloads this hour. Try again later.' });
const fileUrl = (f, dl = false) => `/radar/download/${f.file}${dl ? '?dl=1' : ''}`;

// The link inside whatever was pasted or shared ("Look at this! https://vt.tiktok.com/…"), as the Radar reads it.
function linkIn(text) {
  const found = String(text || '').trim().split(/\s+/).find(isRadarUrl);
  if (!found) throw new Error('That link is not a TikTok video or an Instagram post.');
  return detect(found);
}

// A Radar save already holding this link keeps the copy on its own page too.
function keyFor(where) {
  const saved = one('SELECT id FROM radar_items WHERE url = ? AND brand_id = ?', where.url, B());
  return saved ? { key: clean.radarKey(saved.id), radarId: saved.id } : { key: clean.linkKey(where.url), radarId: null };
}

function facts(m) {
  const size = m.width && m.height ? `${m.width}×${m.height}` : '';
  return m.kind === 'photo'
    ? ['No watermark', `${m.slides} slide${m.slides === 1 ? '' : 's'}${m.slides < m.slides_total ? ` of ${m.slides_total}` : ''}`, size,
      m.files.some(f => f.label === 'Sound only') ? 'the sound is in the ZIP too' : ''].filter(Boolean).join(' · ')
    : ['No watermark', size, m.duration ? `${m.duration} s` : '', 'MP4'].filter(Boolean).join(' · ');
}

// The files of one download: the main one as the primary button, the sound beside it, a photo post's slides as a grid
// (a tap opens the full image: on a phone, a long press saves it to Photos).
export function cleanResult(m, { preview = false } = {}) {
  const [main, ...rest] = m.files;
  const sound = rest.find(f => f.label === 'Sound only');
  const slides = rest.filter(f => f !== sound);
  return html`<div class="clean-result">
    ${preview && m.kind === 'video' ? html`<video class="player" controls playsinline preload="metadata" src="${fileUrl(main)}#t=0.1"
      ${m.width && m.height ? raw(`style="aspect-ratio: ${Number(m.width)} / ${Number(m.height)}"`) : ''}></video>` : ''}
    ${slides.length ? html`<div class="clean-slides">${slides.map(f => html`<a href="${fileUrl(f)}" target="_blank" rel="noopener"><img src="${fileUrl(f)}" alt="${f.label}" loading="lazy"></a>`)}</div>` : ''}
    <div class="form-actions">
      <a class="button primary" href="${fileUrl(main, true)}" download="${main.name}">${m.kind === 'photo' ? `Download ${main.label.toLowerCase()} (ZIP)` : 'Download the video'}</a>
      ${sound ? html`<a class="button" href="${fileUrl(sound, true)}" download="${sound.name}">Sound only</a>` : ''}
    </div>
    <p class="small muted">${facts(m)}</p>
  </div>`;
}

// Under a Radar save's player (and on its Content unit): the button, or the files once they are here.
export function cleanBox(i, { back = 'radar' } = {}) {
  const m = clean.read(clean.radarKey(i.id));
  if (!m && !toolStatus().enabled) return '';
  return html`<div class="clean-box" id="clean">
    ${m ? cleanResult(m) : html`<form method="post" action="/radar/${i.id}/clean" data-busy="Downloading without the watermark. It takes a few seconds.">
      <input type="hidden" name="back" value="${back}">
      <button>Download without watermark</button>
    </form>`}
  </div>`;
}

cleanRouter.post('/radar/:id/clean', requireUser, cleanLimit, async (req, res) => {
  const id = Number(req.params.id);
  const i = one('SELECT id, url, platform FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  if (!i) return res.status(404).send(notFound(req));
  const to = req.body.back === 'unit' ? `/units/${id}` : `/radar/${id}`;
  const where = '#clean';
  try {
    await clean.get(clean.radarKey(id), i.url, i.platform);
    res.redirect(`${to}?ok=${encodeURIComponent('Downloaded without the watermark.')}${where}`);
  } catch (e) { res.redirect(`${to}?err=${encodeURIComponent(e.message)}${where}`); }
});

// ---------------------------------------------------------------- the Download tab
cleanRouter.get('/radar/download', requireUser, (req, res) => {
  const m = req.query.k ? clean.read(req.query.k) : null;
  const radarId = /^radar-(\d+)$/.exec(m?.key || '')?.[1];
  const tools = toolStatus().enabled;
  res.send(page(req, 'Download', html`
    ${flash(req)}
    ${pageHead({ title: 'Download', lead: 'Any TikTok or Instagram video without the watermark, ready to edit. A TikTok photo post comes as its slides and its sound.' })}
    ${tabs(RADAR_TABS, req.path)}
    <section class="card">
      ${tools ? html`<form method="post" action="/radar/download" class="grid-form" data-busy="Downloading without the watermark. It takes a few seconds.">
        <label class="span2">TikTok or Instagram link <input name="url" type="url" required ${m ? '' : raw('autofocus')} placeholder="https://www.tiktok.com/@.../video/... or https://www.instagram.com/reel/..."></label>
        <div class="span2 form-actions"><button class="primary">Download without watermark</button></div>
      </form>` : html`<p class="muted">The video tools are not installed on the laptop (yt-dlp and ffmpeg), so nothing can be downloaded.</p>`}
      <p class="small muted">Every Radar save has the same button under its player, and keeps its copy until the save is deleted. A link pasted here is kept for a day.</p>
    </section>
    ${m ? html`<section class="card" id="result">
      <div class="card-head"><h2>${m.uploader ? `@${m.uploader}` : m.platform === 'instagram' ? 'Instagram post' : 'TikTok post'}</h2>
        ${radarId ? html`<a class="button" href="/radar/${radarId}">Radar save #${radarId}</a>` : ''}</div>
      ${m.title ? html`<p class="small muted clip">${m.title}</p>` : ''}
      ${cleanResult(m, { preview: true })}
    </section>` : ''}
    <section class="card prose">
      <h2>From the phone, in one tap</h2>
      <p>A Shortcut saves the video without the watermark straight to Photos, from TikTok's or Instagram's share sheet.</p>
      <details><summary>Build the "Vetto Download" Shortcut (once)</summary>
        <ol>
          <li>New Shortcut → ⓘ → turn on <b>Show in Share Sheet</b>, accepted types: <b>URLs</b> and <b>Text</b>. Under "If there's no input": <b>Get Clipboard</b>.</li>
          <li><b>Get Contents of URL</b>: <code>${config.baseUrl}/api/clean</code> · Method <b>POST</b> · Headers: <code>Authorization</code> = <code>Bearer ${ownToken(req.user)}</code>${config.baseUrl.includes('ngrok') ? html` and <code>ngrok-skip-browser-warning</code> = <code>1</code>` : ''} · Request Body <b>JSON</b>: <code>url</code> = Shortcut Input.</li>
          <li><b>Save to Photo Album</b> (Recents).</li>
        </ol>
        <p class="small muted">Videos only: a photo post comes as a ZIP, so download it on this page. The token is personal (${req.user.name}); do not share it.</p>
      </details>
      <p class="small muted">Another creator's video is still theirs: use it as a reference, or ask them before posting their footage.</p>
    </section>`));
});

cleanRouter.post('/radar/download', requireUser, cleanLimit, async (req, res) => {
  try {
    const where = linkIn(req.body.url);
    const { key } = keyFor(where);
    await clean.get(key, where.url, where.platform);
    res.redirect(`/radar/download?k=${key}#result`);
  } catch (e) { res.redirect(`/radar/download?err=${encodeURIComponent(e.message)}`); }
});

// A file: shown in the page (the player, the slides), or downloaded under a readable name with ?dl=1.
cleanRouter.get('/radar/download/:file', requireUser, (req, res) => {
  const file = path.basename(req.params.file);
  const key = clean.FILE_RE.exec(file)?.[1];
  const f = key ? clean.read(key)?.files.find(x => x.file === file) : null;
  if (!f) return res.status(404).send(notFound(req));
  // `root` keeps send's dotfile check on the file name only (a checkout under .claude/ would otherwise 404).
  const done = err => { if (err && !res.headersSent) res.status(404).end(); };
  if (req.query.dl) res.download(file, f.name, { root: clean.CLEAN_DIR }, done);
  else res.sendFile(file, { root: clean.CLEAN_DIR }, done);
});

// The iOS Shortcut: a shared link in, the clean file out (the MP4, or a photo post's ZIP).
cleanRouter.post('/api/clean', limit({ name: 'api-clean', max: 60, windowMs: 60 * 60 * 1000 }), async (req, res) => {
  const user = bearerUser(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Invalid token' });
  try {
    const where = linkIn(req.body?.url);
    const m = await clean.get(keyFor(where).key, where.url, where.platform);
    res.download(m.files[0].file, m.files[0].name, { root: clean.CLEAN_DIR });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
