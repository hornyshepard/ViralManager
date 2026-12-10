import { Router } from 'express';
import { config, modes } from '../lib/config.js';
import { one, all, run, tx, json, MECHANISMS } from '../lib/db.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { B } from '../lib/brand-context.js';
import { mascotOf } from '../lib/shots.js';
import { money } from '../lib/market.js';
import { html, raw, page, pageHead, flash, options, statusPill, localTime, tabs, RADAR_TABS, notFound } from '../lib/html.js';
import { requireUser, bearerUser } from '../lib/auth.js';
import { detect, isRadarUrl, instagramEmbed, parseCount } from '../lib/platforms.js';
import { upload } from './sprints.js';
import * as jobs from '../lib/jobs.js';
import path from 'node:path';
import fs from 'node:fs';
import { packDir, PICTURE_FILE, toolStatus, pictureFile } from '../lib/videopack.js';
import * as parts from '../lib/parts.js';
import * as clean from '../lib/clean.js';
import { cleanBox } from './clean.js';
import { limit } from '../lib/ratelimit.js';
import * as anatomy from '../lib/anatomy.js';
import * as patterns from '../lib/patterns.js';
import { patternsPage } from './patterns-view.js';
import { developForm, productionLine, uploadForm, latestByAdaptation, uploadsFor, originalForm, brandingSelect } from './productions.js';
import { carouselsFor, startForm as carouselForm } from './carousels.js';
import * as adapt from '../lib/adapt.js';
import { adaptSection } from './batch.js';
import * as material from '../lib/material.js';
import { UPLOAD_MAX_SECONDS } from '../lib/production.js';
import * as production from '../lib/production.js';
import * as shelf from '../lib/radar-archive.js';
import { brandFileForRead, multerDest } from '../lib/brand-files.js';
import multer from 'multer';
import { footageRouter } from './footage.js';
import { accountFields, pickedAccount } from './account-plans.js';
import * as plans from '../lib/account-plans.js';
import * as remix from '../lib/remix.js';
import * as taste from '../lib/taste.js';
import { askWhy } from './taste.js';
import { onSave, onAnalyse } from '../lib/attachments.js';
import { titleOf } from '../lib/ideas.js';
import * as focus from '../lib/radar-focus.js';
import { analysisUsd } from '../lib/analysis-cost.js';
import { LENS_CSS } from './r16-lens.js';
import { canApprove } from '../lib/brand-request.js';
import * as standing from '../lib/standing.js';

export const radar = Router();
// The team's own raw clips come in here too, without a save (routes/footage.js).
radar.use(footageRouter);
// The statuses a person picks in "Edit the save". Archived has its own button and its Restore (lib/radar-archive.js).
const RADAR_STATUSES = ['new', 'analyzed', 'used'];
// Public Instagram reels download like TikToks; this is off only without the video tools or with ENGINE_INSTAGRAM_DOWNLOAD=off.
const igAuto = () => toolStatus().enabled && process.env.ENGINE_INSTAGRAM_DOWNLOAD !== 'off';
export const savedMessage = r => (r.restored ? 'Already in the Radar. It was archived: it is back in the list.' : r.duplicate ? 'Already in the Radar'
  : r.held === 'ask' ? `Saved. Reading it costs about $${r.asks.toFixed(2)}: open it and tap Analyze when you want it read.`
  : r.held ? 'Saved. Not analysed by itself: the brand has no daily sum left for automatic work. Open it and tap Analyze.'
  : r.platform === 'instagram' && !igAuto() ? 'Saved. For the video analysis, add a screen recording on its page.'
  : remix.autoOn() ? 'Saved. 3 remixes are on the way.' : 'Saved to the Radar');
// On the Radar page, with the cost: the 3 remixes come by themselves once the analysis is done (lib/remix.js auto).
export const startedMessage = () => (remix.autoOn() ? `Saved. Vetto reads it, then writes 3 remixes (about $${remix.REMIX_USD.toFixed(2)}). The plan comes when you Use one.`
  : 'Saved. The analysis is starting.');
const platformName = i => (i.platform === 'instagram' ? 'Instagram' : i.platform === 'web' ? 'the web' : 'TikTok');

// The brand's territory labels, in the kit's order. A save stores the label.
export const territories = (ctx = brandCtx()) => ctx.content.territories.map(t => t.label);

// The one save path. A repeat (same url) returns the existing save and
// keeps its source; it never adds a row or a second analysis. Returns {id, duplicate, job?, restored?, platform, asks?}.
// Saving spends nothing (10 Dec 2026, the team's decision): the analysis is paid, so it starts only on a yes to its
// estimate. analyse: true is that yes (the Radar form's button says the cost before the press); the Shortcut's saves
// start only inside the brand's standing yes (lib/standing.js); every other save waits as 'ask', with its estimate, for
// "Analyze" on its page or in the talk (POST /radar/:id/analyze, /api/v1/talks/:id/attachments/:ref/analyze).
export const ASK_TEXT = usd => `Not read yet: reading it costs about $${usd.toFixed(2)} and starts only after your yes. Tap Analyze.`;
export function addItem({ url, territory, mechanism, why, signal, source }, userId, { analyse = false } = {}) {
  const found = String(url || '').trim().split(/\s+/).find(isRadarUrl);
  if (!found) throw new Error('That link is not a TikTok video or an Instagram post.');
  const where = detect(found);
  const dup = one('SELECT id, status FROM radar_items WHERE url = ? AND brand_id = ?', where.url, B());
  // Saved again after it was archived: the team wants it, so it comes back.
  if (dup) return { id: dup.id, duplicate: true, restored: shelf.restore(dup.id).length > 0, platform: where.platform };
  // auto_remix: once the analysis is done, the save gets its 3 remixes by itself (lib/remix.js auto, with its guards).
  const r = run(`INSERT INTO radar_items (brand_id, url, platform, video_id, territory, mechanism, why, signal, saved_by, auto_remix, source, analysis_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'ask')`,
    B(), where.url, where.platform, where.platform === 'instagram' ? where.id : null,
    territories().includes(territory) ? territory : null, MECHANISMS.includes(mechanism) ? mechanism : null,
    String(why || '').slice(0, 500), signal === 'like' ? 'like' : 'save', userId, String(source || 'manual').slice(0, 100));
  const id = Number(r.lastInsertRowid);
  // sent from the Shortcut, with nobody at the page: its analysis is paid work that starts by itself, so it runs only
  // inside the brand's standing yes (lib/standing.js, phase 3 PR D); held back, "Analyze again" on its page starts it
  const usd = analysisUsd();
  const held = source === 'api' ? standing.take('save', usd, { refId: id }) : analyse ? null : 'ask';
  if (held) {
    run(`UPDATE radar_items SET analysis_error = ? WHERE id = ? AND brand_id = ?`,
      held === 'ask' ? ASK_TEXT(usd) : `Not analysed by itself: ${held}. "Analyze" starts it now (about $${usd.toFixed(2)}).`, id, B());
    return { id, duplicate: false, job: null, held, asks: usd, platform: where.platform };
  }
  return { id, duplicate: false, job: analyse_(id), platform: where.platform };
}
// The yes to a save's estimate: its analysis starts now (once: a running one is not started twice).
export function analyse_(id) {
  const changed = run(`UPDATE radar_items SET analysis_status = 'pending', analysis_stage = 'queued', analysis_error = NULL WHERE id = ? AND brand_id = ? AND analysis_status != 'pending'`, Number(id), B()).changes;
  return changed ? jobs.spawn(jobs.analyzeRadar(Number(id))) : null;
}
// A TikTok or Instagram link sent in the talk is this same save (lib/attachments.js addLink, source 'talk'); its
// reading starts on the person's yes there (lib/attachments.js readPost).
onSave(addItem);
onAnalyse(analyse_);

// ---------------------------------------------------------------- API for the iOS Shortcut / Telegram bot
radar.post('/api/radar', limit({ name: 'api', max: 60, windowMs: 60 * 1000 }), async (req, res) => {
  const user = bearerUser(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Invalid token' });
  try {
    const r = addItem({ ...(req.body || {}), source: 'api' }, user.id);
    if (req.query.wait === '1' && r.job) await r.job;
    res.json({ ok: true, id: r.id, duplicate: r.duplicate, message: savedMessage(r) });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

// ---------------------------------------------------------------- list
// The archived saves, each with Restore. Put away, never deleted (lib/radar-archive.js).
function archivedView(req) {
  const list = shelf.archived();
  return html`${flash(req)}
    ${pageHead({ back: ['/radar', 'Radar'], title: 'Archived saves', lead: 'Put away, not deleted: they are out of the saves to adapt, the Radar\'s list and Home\'s numbers. Restore one to bring it back.' })}
    ${tabs(RADAR_TABS, '/radar')}
    <section class="card" id="archived">${list.length ? html`<div class="table-wrap"><table class="tbl"><tbody>${list.map(i => {
      const a = json(i.analysis, {});
      return html`<tr><td class="concept-cell"><a href="/radar/${i.id}">#${i.id} ${i.author_name || platformName(i)}</a>
          <span class="meta">${[a.format_name, i.territory, `saved ${localTime(i.created_at)}`, `archived ${localTime(i.archived_at)}`].filter(Boolean).join(' · ')}</span></td>
        <td class="num"><form method="post" action="/radar/${i.id}/restore"><input type="hidden" name="back" value="list"><button class="small">Restore</button></form></td></tr>`;
    })}</tbody></table></div>` : html`<p class="muted">Nothing is archived.</p>`}</section>`;
}

// Lens's alive blocks (PLAN-ALIVE.md parts 11 and 12; lib/radar-focus.js chooses). The server draws the still
// version; public/fx/lens.js fans the pictures out and opens Focus. Nothing shows without saves.
const saveName = i => i.author_name || `${platformName(i)} save #${i.id}`;
function fanBlock(list) {
  return html`<section class="lens-block" aria-labelledby="lf-fan-h">
    <header><h2 id="lf-fan-h">Latest saves</h2><span>The newest ${list.length === 1 ? 'save' : `${list.length} saves`} with a picture</span></header>
    <div class="lf-fan" data-alive="fan" data-keep>
      <ul class="lf-still">${list.map(i => html`<li><a href="/radar/${i.id}"><img src="${focus.coverUrl(i)}" alt="${saveName(i)}" width="240" height="426" loading="lazy"></a></li>`)}</ul>
    </div>
  </section>`;
}
function focusBlock({ save: i, seen, why: ranked }) {
  const w = focus.why(i), pic = focus.hasPicture(i), name = saveName(i), title = w.title || name;
  const picture = cls => (pic ? html`<img class="${cls}" src="${focus.coverUrl(i)}" alt="${name}" width="240" height="426">` : html`<span class="${cls} art" aria-hidden="true"></span>`);
  const rows = [
    ['Format', w.format],
    ['Hook', w.hook ? `“${w.hook}”` : ''],
    ['Why', w.why],
    ['Seen', seen ? html`${seen.n} of the last ${seen.of} analysed saves share its hook type: ${seen.value}${seen.meaning ? `, ${seen.meaning}` : ''}. <a href="/radar/patterns?d=${seen.dimension}">See the pattern</a>` : ''],
  ].filter(([, v]) => v);
  return html`<section class="lens-block" aria-labelledby="lf-focus-h">
    <header><h2 id="lf-focus-h">In focus</h2><span>Today’s pick from Radar</span></header>
    <div class="lf-pick">${picture('lf-pic')}
      <div class="lf-pick-in"><b>${title}</b>${w.title ? html`<span>${name}</span>` : ''}
        ${ranked === 'radar' ? html`<span class="lf-why">Ranked by trend outperformance × look-alikes</span>` : ''}
        <a class="button" href="/radar/${i.id}" data-focus-open aria-haspopup="dialog" aria-controls="lf-fm">Focus</a></div>
    </div>
    <dialog class="lf-fm" id="lf-fm" aria-labelledby="lf-fm-h">
      <div class="lf-reeds" aria-hidden="true">${Array.from({ length: 36 }, (_, n) => html`<i style="--i:${Math.abs(n - 17.5).toFixed(1)}"></i>`)}</div>
      <div class="lf-sheet">${picture('lf-big')}
        <div class="lf-side"><p class="lf-label">In focus · from Radar</p><h3 id="lf-fm-h">${title}</h3>
          ${rows.length ? html`<dl>${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>` : ''}
          <div class="lf-acts"><a class="button" href="/radar/${i.id}#parts">Adapt it</a><a class="button quiet" href="/radar/${i.id}">Open the save</a></div>
        </div>
      </div>
      <button type="button" class="button quiet lf-close" data-focus-close>Close</button>
    </dialog>
  </section>`;
}
function lensBlocks() {
  const list = focus.recent(), fanned = focus.fan(list), picked = focus.pick(list);
  if (!fanned.length && !picked) return '';
  return html`<div class="lens-row">${fanned.length ? fanBlock(fanned) : ''}${picked ? focusBlock(picked) : ''}</div>`;
}

// Round 16 (2 Nov 2026): what saving costs, said before the press. "Save and read it" is the yes to the reading's
// estimate; "Save only" spends nothing (10 Dec 2026). The 3 remixes after it come only inside the standing yes.
function saveCostLine() {
  if (modes.claude === 'demo') return 'Claude is in demo mode: reading it costs nothing.';
  return `Save only spends nothing. Save and read it: about $${analysisUsd().toFixed(2)} for the format${remix.autoOn() ? `, then 3 remixes about $${remix.REMIX_USD.toFixed(2)} inside the brand's daily sum for automatic work` : ''}.`;
}

radar.get('/radar', requireUser, (req, res) => {
  const t = req.query.t;
  // The archived saves (lib/radar-archive.js) wait under their own chip, with Restore; the other lists leave them out.
  const shelved = req.query.archived === '1';
  if (shelved) return res.send(page(req, 'Archived saves', archivedView(req)));
  const items = t
    ? all(`SELECT r.*, u.name AS saver FROM radar_items r LEFT JOIN users u ON u.id = r.saved_by WHERE r.brand_id = ? AND territory = ? AND r.signal != 'study' AND r.${shelf.NOT_ARCHIVED} ORDER BY r.id DESC`, B(), t)
    : all(`SELECT r.*, u.name AS saver FROM radar_items r LEFT JOIN users u ON u.id = r.saved_by WHERE r.brand_id = ? AND r.signal != 'study' AND r.${shelf.NOT_ARCHIVED} ORDER BY r.id DESC LIMIT 200`, B());
  const pending = items.some(i => i.analysis_status === 'pending');
  const counts = all(`SELECT territory, COUNT(*) n FROM radar_items WHERE brand_id = ? AND territory IS NOT NULL AND ${shelf.NOT_ARCHIVED} GROUP BY territory ORDER BY n DESC`, B());
  const nArchived = shelf.archivedCount();
  res.send(page(req, 'Radar', html`
    ${flash(req)}
    ${pageHead({ title: 'Lens', lead: (() => { const t = toolStatus(); return t.enabled
      ? `What the team saved. Each video is measured: hook frames, cuts, music${t.transcribe ? ', transcript' : ''}, creator baseline.`
      : 'What the team saved. Video analysis is off: install ffmpeg and yt-dlp to measure the videos themselves.'; })(),
      actions: html`<a class="button" href="/footage">Send footage</a>` })}
    ${tabs(RADAR_TABS, req.path)}
    ${LENS_CSS}
    <div class="r16-lens">
    <section class="r16-sec" id="look" aria-labelledby="r16-look-h">
      <header><h2 id="r16-look-h">Look first</h2><p>Bring a video in, then the save Vetto picked and the newest that landed.</p></header>
      <div class="r16-lead">
        <a class="button primary" href="#save">Save a video</a>
        <a class="button" href="/radar/download">Download a video</a>
        <span class="r16-cost">${saveCostLine()} <span>Downloading is free.</span></span>
      </div>
      ${t ? '' : lensBlocks()}
    </section>
    <section class="r16-sec" id="saves" aria-labelledby="r16-saves-h">
      <header><h2 id="r16-saves-h">The saves</h2><span class="r16-n">${items.length}</span><p>All of them, newest first. Pick a territory, or open Archived; open one to read it.</p></header>
    <div class="chips">
      <a href="/radar" class="${!t ? 'on' : ''}">All</a>
      ${counts.map(c => html`<a href="/radar?t=${encodeURIComponent(c.territory)}" class="${t === c.territory ? 'on' : ''}">${c.territory} · ${c.n}</a>`)}
      ${nArchived ? html`<a href="/radar?archived=1">Archived · ${nArchived}</a>` : ''}
    </div>
    <div class="r-grid">${items.map((i, n) => {
      const a = json(i.analysis, {});
      const p = json(i.pack, null);
      const thumb = p && !p.failed && p.sheets?.hook ? `/radar/${p.from_item || i.id}/media/${p.sheets.hook}` : null;
      return html`<a class="r-card" href="/radar/${i.id}">
        <span class="r-thumb ${thumb ? '' : 'art'}" style="${raw(thumb ? `background-image:url(${thumb})` : `background-position:${(n % 3) * 50}% ${Math.floor(n / 3) % 3 * 50}%`)}" aria-hidden="true">
          ${i.platform === 'instagram' ? html`<span class="pill media">IG</span>` : ''}</span>
        <span class="r-body">
          <span class="r-who"><b>${i.author_name || platformName(i)}</b>${i.status !== 'analyzed' || i.analysis_status === 'pending' ? statusPill(i.analysis_status === 'pending' ? 'new' : i.status) : ''}</span>
          ${i.why ? html`<span class="r-why">“${i.why}”</span>` : ''}
          ${i.analysis_status === 'done' ? html`<span class="r-format">${a.format_name || a.comic_mechanism || '–'}</span>` : ''}
          <span class="r-meta">${[p?.kind === 'photo' ? `photo post · ${p.slides_total} slide${p.slides_total === 1 ? '' : 's'}` : '', p?.creator ? `${p.creator.outlier}× creator` : '', p?.stats?.share_rate !== null && p?.stats?.share_rate !== undefined ? `${(p.stats.share_rate * 100).toFixed(2)}% shares` : '', i.territory || ''].filter(Boolean).join(' · ')}</span>
          ${i.duplicate_of ? html`<span class="r-meta">Same video as #${i.duplicate_of}: counted once in tensions.</span>` : ''}
        ${i.analysis_status === 'pending' ? html`<span class="r-meta shimmer">${i.analysis_stage || 'Queued'}…</span>` : ''}
        ${i.analysis_status === 'error' ? html`<span class="r-meta bad-text">Analysis failed: ${i.analysis_error}</span>` : ''}
        ${i.analysis_status === 'ask' ? html`<span class="r-meta warn-text">${i.analysis_error || 'Not read yet: tap Analyze on its page.'}</span>` : ''}
        ${i.analysis_status === 'waiting' ? html`<span class="r-meta warn-text">${i.analysis_error
          ? 'Video not downloaded. Try "Analyze again" later or add a screen recording.' : 'Needs a screen recording for the video analysis.'}</span>` : ''}
        </span>
      </a>`;
    })}</div>
    ${items.length ? '' : html`<p class="muted">The Radar is empty. Save the first video with the form above or with the iOS Shortcut.</p>`}
    </section>
    ${(() => { const a = adaptSection(items); return a ? html`<section class="r16-sec" aria-labelledby="r16-adapt-h">
      <header><h2 id="r16-adapt-h">Adapt</h2><p>A direction for every part, then the total, then a yes.</p></header>${a}</section>` : ''; })()}
    <section class="r16-sec" id="in" aria-labelledby="r16-in-h">
      <header><h2 id="r16-in-h">Bring more in</h2><p>A link here, or the share sheet on the phone.</p></header>
      <div class="r16-pair">
      <div class="card add" id="save"><h3>Save a video</h3><p class="small muted">Paste a TikTok or Instagram link.</p>
      <form method="post" action="/radar" class="grid-form">
        <label class="span2">TikTok or Instagram link <input name="url" type="url" value="${/^https:\/\/\S+$/.test(String(req.query.url || '')) ? String(req.query.url).slice(0, 500) : ''}" ${req.query.add ? raw('autofocus') : ''} placeholder="https://www.tiktok.com/@.../video/... or https://www.instagram.com/reel/..." required></label>
        <label>Territory <span class="meta">The everyday moment it is about, such as 3am hunger.</span><select name="territory"><option value="">–</option>${options(territories())}</select></label>
        <label>Mechanism <span class="meta">What makes it work, such as a POV or a before / after.</span><select name="mechanism"><option value="">–</option>${options(MECHANISMS)}</select></label>
        <label class="span2">Why it is "about us" (optional) <span class="meta">One sentence. Leave it empty when the video says it.</span><input name="why" maxlength="500"></label>
        <div class="span2 form-actions row"><button name="read" value="0">Save only</button><button class="primary" name="read" value="1">${modes.claude === 'demo' ? 'Save and read it' : `Save and read it, about $${analysisUsd().toFixed(2)}`}</button><span class="small muted">${saveCostLine()}</span></div>
      </form>
      </div>
      <div class="card"><h3>iOS Shortcut</h3><p class="small muted">From the share sheet, in two taps.</p>
        <ol><li>From TikTok or Instagram: Share, then the ${brandCtx().core.name} Radar Shortcut.</li><li>It asks for the territory, then why it is about us.</li><li>It sends the link here, and a notification says it is saved.</li></ol>
        <a class="button" href="/radar/shortcut">Set up the Shortcut</a></div>
      </div>
    </section>
    <section class="r16-sec" aria-labelledby="r16-next-h">
      <header><h2 id="r16-next-h">Next door in Lens</h2><p>What the saves become in the rest of Lens.</p></header>
      <nav class="r16-doors" aria-label="Next door in Lens">
        <a href="/radar/patterns"><b>Patterns</b><small>Saves and account studies, read for their hook type, angle and shape</small></a>
        <a href="/radar/tensions"><b>Feelings</b><small>Lived problems found in the saves</small></a>
        <a href="/radar/brands"><b>Accounts</b><small>Account studies, kept out of this list</small></a>
        <a href="/library"><b>Ads library</b><small>Winning ads; an ad you adapt lands here as a save</small></a>
        <a href="/footage"><b>Send footage</b><small>Your own raw clips, without a save</small></a>
      </nav>
    </section>
    </div>
  `, { refresh: pending ? 4 : 0 }));
});

radar.post('/radar', requireUser, (req, res) => {
  try {
    // "Save and read it" (its estimate on the button) is the yes to the reading; "Save only" spends nothing
    const r = addItem({ ...req.body, source: 'manual' }, req.user.id, { analyse: String(req.body?.read) === '1' });
    res.redirect(r.duplicate || r.platform !== 'instagram' || igAuto()
      ? `/radar?ok=${encodeURIComponent(r.duplicate || r.held ? savedMessage(r) : startedMessage())}`
      : `/radar/${r.id}?ok=${encodeURIComponent(savedMessage(r))}`);
  } catch (e) { res.redirect(`/radar?err=${encodeURIComponent(e.message)}`); }
});

// ---------------------------------------------------------------- shortcut setup
radar.get('/radar/shortcut', requireUser, (req, res) => {
  const ctx = brandCtx();
  const endpoint = `${config.baseUrl}/api/radar`;
  res.send(page(req, 'iOS Shortcut', html`
    ${pageHead({ title: 'iOS Shortcut', lead: 'Save to the Radar from the share sheet, in two taps.' })}
    ${tabs(RADAR_TABS, req.path)}
    <section class="card prose">
      <h2>The "${ctx.core.name} Radar" Shortcut</h2>
      <p>From TikTok: <b>Share → More (…) → ${ctx.core.name} Radar</b>. From Instagram: <b>Share (paper plane) → Share to… → ${ctx.core.name} Radar</b>. If the Shortcut does not show up in the list: <b>Copy link</b>, then run the Shortcut (it reads the clipboard).</p>
      <p>Instagram reels are downloaded and analyzed like TikToks: public posts, no login. Now and then Instagram refuses anonymous downloads; the save then waits, and "Analyze again" later, or a screen recording on its page, finishes it.</p>
      <p>The phone has to reach the app: on the same Wi-Fi the laptop's address works; from anywhere else, the public https address (see the README).</p>
      <h2>Build it in the Shortcuts app (once)</h2>
      <ol>
        <li>New Shortcut → ⓘ → turn on <b>Show in Share Sheet</b>, accepted types: <b>URLs</b> and <b>Text</b>. Under "If there's no input": <b>Get Clipboard</b>.</li>
        <li><b>List</b> with these items, written exactly like this: ${territories().join(' · ')}. Then <b>Choose from List</b> (prompt "Territory") → <b>Set Variable</b> "Territory".</li>
        <li><b>Ask for Input</b> (Text): "Why is this about us?" → <b>Set Variable</b> "Why".</li>
        <li><b>Get Contents of URL</b>: <code>${endpoint}</code> · Method <b>POST</b> · Headers: <code>Authorization</code> = <code>Bearer ${req.user.api_token}</code>${config.baseUrl.includes('ngrok') ? html` and <code>ngrok-skip-browser-warning</code> = <code>1</code>` : ''} · Request Body <b>JSON</b>: <code>url</code> = Shortcut Input, <code>territory</code> = Territory, <code>why</code> = Why.</li>
        <li><b>Get Dictionary Value</b> "message" → <b>Show Notification</b>.</li>
      </ol>
      <p class="muted">The token above is personal (${req.user.name}). Do not share it: whoever has it can add to the Radar.</p>
      <p>Your own clips, from Photos: the <a href="/footage#shortcut">"Vetto Footage" Shortcut</a>.</p>
      <h2>Quick test from the terminal</h2>
      <pre>curl -X POST ${endpoint} -H "Authorization: Bearer ${req.user.api_token}" -H "Content-Type: application/json" -d '{"url":"https://www.tiktok.com/@creator/video/123","territory":"Group chat chaos","why":"test"}'</pre>
    </section>`));
});

// ---------------------------------------------------------------- tensions (before /radar/:id)
radar.get('/radar/tensions', requireUser, (req, res) => {
  const last = one('SELECT * FROM tension_runs WHERE brand_id = ? ORDER BY id DESC LIMIT 1', B());
  // While a new grouping runs (or if it failed), the last finished one stays on screen.
  const shown = last?.status === 'done' ? last : one(`SELECT * FROM tension_runs WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1`, B());
  const list = shown ? all('SELECT * FROM tensions WHERE run_id = ? AND brand_id = ? ORDER BY strength DESC', shown.id, B()) : [];
  const admin = canApprove(req);
  res.send(page(req, 'Tensions', html`
    ${flash(req)}
    ${pageHead({ title: 'Tensions', lead: "Claude groups the saves into lived problems that keep coming back. The sprint's Core Message starts from one of them.",
      actions: html`<form method="post" action="/radar/tensions"><button class="primary">Group the saves (last 30 days)</button></form>` })}
    ${tabs(RADAR_TABS, req.path)}
    ${last?.status === 'pending' ? html`<p class="muted">Grouping the saves…</p>` : ''}
    ${!list.length && last?.status !== 'pending' ? html`<div class="empty"><p><b>No tensions yet.</b></p><p>Group the saves: Claude finds the problems that keep coming back. It needs at least 3 saves.</p></div>` : ''}
    ${last?.status === 'error' ? html`<p class="bad-text">${last.error}</p>` : ''}
    <div class="cards">${list.map(t => html`<section class="card">
      <div class="card-head"><h2>${t.label}</h2><span class="pill warn">${t.strength} saves</span></div>
      <p>${t.summary}</p>
      <p class="small muted">${json(t.item_ids, []).map(id => html`<a href="/radar/${id}">#${id}</a> `)}</p>
      ${admin ? html`<a class="button" href="/sprints/new?tension=${t.id}">Start a sprint from this</a>` : ''}
    </section>`)}</div>
  `, { refresh: last?.status === 'pending' ? 4 : 0 }));
});

radar.post('/radar/tensions', requireUser, (req, res) => {
  const r = run('INSERT INTO tension_runs (brand_id, status) VALUES (?, ?)', B(), 'pending');
  jobs.spawn(jobs.tensions(Number(r.lastInsertRowid)));
  res.redirect('/radar/tensions');
});

// ---------------------------------------------------------------- patterns (before /radar/:id)

radar.get('/radar/patterns', requireUser, (req, res) => {
  const dims = Object.keys(anatomy.DIMENSIONS);
  const d = dims.includes(req.query.d) ? req.query.d : 'hook_type';
  const platform = ['all', 'tiktok', 'instagram'].includes(req.query.p) ? req.query.p : 'all';
  const age = [0, 7, 30].includes(Number(req.query.age ?? 7)) ? Number(req.query.age ?? 7) : 7;
  const conf = req.query.conf === 'sure' ? 'sure' : 'all';
  const source = ['all', 'save', 'study'].includes(req.query.s) ? req.query.s : 'all';
  const list = patterns.rows();
  const g = patterns.group(list, d, { platform, source, minAgeDays: age, minConfidence: conf === 'sure' ? anatomy.REVIEW_BELOW : 0 });
  const outdated = patterns.outdated(list);
  const older = patterns.older(list);
  // The page itself (Option B): routes/patterns-view.js (vetto-design).
  res.send(page(req, 'Patterns', patternsPage(req, { d, platform, source, age, conf, g, outdated, older })));
});

radar.post('/radar/patterns/relabel', requireUser, (req, res) => {
  const list = patterns.rows();
  const ids = req.query.scope === 'older' ? patterns.older(list) : patterns.outdated(list);
  for (const id of ids) jobs.spawn(jobs.relabelRadar(id));
  res.redirect(`/radar/patterns?ok=${encodeURIComponent(`Labelling ${ids.length} save${ids.length === 1 ? '' : 's'}, one at a time. Refresh in a minute.`)}`);
});

// ---------------------------------------------------------------- detail
// The anatomy labels as links into Patterns. A label Claude was unsure of is muted and marked "?".
function labelsView(an) {
  if (!anatomy.current(an)) return html`<p class="small muted">No labels from the current schema yet: Radar → Patterns → "Label them".</p>`;
  return html`<div class="tags">${Object.entries(anatomy.DIMENSIONS).map(([k, def]) => {
    const l = an.labels[k];
    if (!l) return '';
    const unsure = l.value === 'unclear' || l.confidence < anatomy.REVIEW_BELOW;
    return html`<a class="pill ${unsure ? 'muted' : ''}" href="/radar/patterns?d=${k}" title="${def.values[l.value] || 'not enough to tell'} · confidence ${Math.round(l.confidence * 100)}%">${def.label}: ${anatomy.label(l.value)}${unsure ? ' ?' : ''}</a>`;
  })}</div>`;
}

// The adaptations from the analysis, each with its shot list and video (routes/productions.js). The ones written in
// detail or saved from the chat have their own section (deepView); the upload form for your own footage is below them.
function adaptationsView(a, i) {
  const ctx = brandCtx();
  const mascot = mascotOf(ctx);
  const base = (a.adaptations || []).map((x, n) => ({ x, n })).filter(e => !e.x?.deep);
  if (!base.length) return '';
  const latest = latestByAdaptation(i.id);
  return html`<h3 id="adaptations">${ctx.core.name} adaptations</h3>
    <p class="small muted">Written by an earlier analysis. Write the shot list for one${mascot ? `, with or without ${mascot.name},` : ','} then generate its video; or adapt your own footage or photo with it. New ones come part by part, below.</p>
    <div class="cards">${base.map(({ x, n }) => html`<div class="card adaptation-card">
      <b>${n + 1}. ${x.title}</b> ${x.mascot && mascot ? html`<span class="pill">${mascot.name} fits</span>` : ''}<p class="hook small-hook">${x.hook}</p><p class="small">${x.beats}</p><p class="small muted">${x.why}</p>
      ${productionLine(latest[n])}
      ${!latest[n] || ['draft', 'error'].includes(latest[n].status) ? developForm(i.id, n, x, latest[n]) : html`<p class="small"><a href="/productions/${latest[n].id}">Open the production</a></p>`}
    </div>`)}</div>`;
}

// Your own footage or photo for one adaptation: what the team shot from its film list.
const ownUploadForm = (itemId, n, x) => html`<form method="post" action="/productions/upload" enctype="multipart/form-data" class="stack">
  <input type="hidden" name="radar_item_id" value="${itemId}"><input type="hidden" name="adaptation" value="${n}">
  <label>Your ${x.format === 'photo' || x.format === 'carousel' ? 'photo' : 'video or photo'} <input type="file" name="file" required accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"></label>
  ${brandingSelect()}
  <button class="primary">Adapt it</button>
  <p class="small muted">Claude writes the words on it from this adaptation's beats and timing; the ${brandCtx().core.name} design goes over it and it renders on this laptop, at no charge. A video keeps up to ${UPLOAD_MAX_SECONDS} s.</p></form>`;

// One adaptation written in detail. A version the team shoots puts the upload first; a generated one the shot list.
function deepCard(i, x, n, latest, uploads) {
  const prod = latest[n];
  const generate = html`${productionLine(prod)}${!prod || ['draft', 'error'].includes(prod.status) ? developForm(i.id, n, x, prod) : html`<p class="small"><a href="/productions/${prod.id}">Open the production</a></p>`}`;
  const own = html`${uploads.filter(p => p.adaptation === n && p.upload_source !== 'original').map(p => productionLine(p))}${ownUploadForm(i.id, n, x)}`;
  const shoot = x.route === 'film' || x.route === 'photo';
  // The team asked for the save's own video (the chat's route "original"): that comes first.
  const original = x.route === 'original'
    ? html`<h4>Make it from the original video</h4>${uploads.filter(p => p.adaptation === n && p.upload_source === 'original').map(p => productionLine(p))}${originalForm(i.id, n)}` : '';
  const slides = x.format === 'carousel'
    ? html`<h4>Make it as a carousel</h4>${carouselsFor(i.id).filter(p => p.adaptation === n).map(p => productionLine(p))}
      ${carouselForm(i.id, { adaptation: n, label: 'Make the carousel', primary: true })}
      <p class="small muted">One slide per beat, with its words already in; you add the pictures. Drawn on this laptop, free.</p>` : '';
  return html`<article class="card adaptation-card deep" id="adaptation-${n + 1}">
    <h3>${n + 1}. ${x.title}</h3>
    <div class="tags">${adapt.tags(x)}</div>
    ${adapt.detailView(x, { more: `/radar/${i.id}/adaptations/${n}/more-brand` })}
    <div class="deep-actions">${original ? html`${original}<details><summary class="small">Or adapt your own footage or photo</summary>${own}</details><details><summary class="small">Or make it with AI footage</summary>${generate}</details>`
    : slides ? html`${slides}<details><summary class="small">Or adapt a single photo or video</summary>${own}</details>` : shoot
    ? html`<h4>Shot it? Adapt your footage or photo</h4>${own}<details><summary class="small">Or make it with AI footage</summary>${generate}</details>`
    : html`<h4>Make it with AI footage</h4>${generate}<details><summary class="small">Or adapt your own footage or photo</summary>${own}</details>`}</div>
  </article>`;
}

// The plans saved from the chat, and the adaptations the older "Adapt in detail" wrote, each with what makes it.
function deepView(a, i) {
  const deep = adapt.deepOf(a);
  if (!deep.length) return '';
  const latest = latestByAdaptation(i.id);
  const uploads = uploadsFor(i.id);
  return html`<section class="card" id="deep">
    <h2>Adaptations</h2>
    <p class="small muted">The plans you saved from the chat, timed to the original. The swap test says how branded each hook is; it never rewrites. Make each one below.</p>
    <div class="deep-list">${deep.map(({ x, n }) => deepCard(i, x, n, latest, uploads))}</div>
  </section>`;
}

// Adapt it part by part (lib/parts.js): the original's four parts, then a direction for each. Nothing is adapted before
// all four have one (the team, 6 Oct 2026). The directions go to the chat below as one message; Claude answers with a plan.
const costOf = usd => (modes.claude === 'demo' ? 'Claude is in demo mode: no cost.' : `One Claude call, about $${usd.toFixed(2)}.`);
function partsView(a, i) {
  if (i.signal === 'study') return '';
  const reading = a.parts;
  // The remixes (lib/remix.js) are the other way in: Vetto writes three, the team picks one. A new save gets them by
  // itself (remix.auto), so the line says where they are.
  const rx = remix.latest(i.id);
  const remixLine = rx?.status === 'done' && rx.remixes.length ? html`<p class="small"><a href="/units/${i.id}#remix">Its ${rx.remixes.length} remixes</a> are written: pick one, and the plan comes when you Use it.</p>`
    : rx?.status === 'pending' || (!rx && remix.autoOn() && Number(i.auto_remix) === 1) ? html`<p class="small"><a href="/units/${i.id}#remix">Its 3 remixes</a> are on the way: pick one, and the plan comes when you Use it.</p>`
    : html`<p class="small"><a href="/units/${i.id}#remix">Or let Vetto remix it</a>: 3 ways to make it ours (the brand, an odd mix, the audience), and you pick one.</p>`;
  const readingNow = i.parts_status === 'pending';
  const readForm = (label, primary) => html`<form method="post" action="/radar/${i.id}/parts/read" class="row" data-busy="Reading the parts…">
    <button class="${primary ? 'primary' : 'small'}" ${readingNow ? raw('disabled') : ''}>${label}</button><span class="small muted">${costOf(parts.READ_USD)}</span></form>`;
  const status = html`${readingNow ? html`<p class="warn-text small" role="status">Claude is reading the 4 parts…</p>` : ''}
    ${i.parts_status === 'error' ? html`<p class="bad-text small">${i.parts_error}</p>` : ''}`;
  if (!reading) return html`<section class="card" id="parts"><h2>Adapt it part by part</h2>
    <p class="small muted">Every piece has four parts: style, layout, copy and strategy. Read them from the original first; then you choose, for each part, what to keep and what to change.</p>
    ${remixLine}
    ${status}${readingNow ? '' : readForm('Read the 4 parts', true)}</section>`;
  const busy = i.chat_status === 'pending';
  return html`<section class="card" id="parts"><h2>Adapt it part by part</h2>
    <p class="small muted">The original, in its four parts. Choose a direction for every part: keep it, let Vetto propose ${brandCtx().core.name}'s version, or write your own. Nothing is adapted before all four have one. The plan comes in the chat below, where you can still change anything.</p>
    ${remixLine}
    ${parts.readingView(reading)}
    <form method="post" action="/radar/${i.id}/parts" class="stack parts-form" data-parts>
      ${parts.directionsFields({ defaults: parts.defaultsOf(i, json(i.pack, null)), prefix: `parts-${i.id}` })}
      <div class="row"><button class="primary" data-parts-go ${busy ? raw('disabled') : ''}>Write the plan</button>
        <span class="small muted" data-parts-line>${busy ? 'Claude is still answering the last message in the chat.' : costOf(parts.PLAN_USD)}</span></div>
    </form>
    ${status}<details class="small"><summary>Read the parts again</summary>${readForm('Read them again', false)}</details>
  </section>`;
}

// The adaptation chat: the team asks for exactly what it wants; Claude answers with a plan and what it needs.
// The files sent with a message (lib/material.js), shown with their number, so the team can name them in the chat.
const fileUrl = (i, f) => `/radar/${i.id}/material/${encodeURIComponent(f.file)}`;
const fileView = (i, f) => html`<figure class="mat">
  ${f.kind === 'photo' ? html`<a href="${fileUrl(i, f)}" target="_blank" rel="noopener"><img src="${fileUrl(i, f)}" alt="${f.ref}: ${f.name}" loading="lazy"></a>`
  : f.kind === 'video' ? html`<video src="${fileUrl(i, f)}" controls preload="metadata" playsinline></video>` : html`<audio src="${fileUrl(i, f)}" controls preload="none"></audio>`}
  <figcaption class="small"><span class="pill">${f.ref}</span> <span class="muted">${f.kind}${f.meta?.duration ? ` · ${f.meta.duration} s` : ''} · ${f.name}</span></figcaption></figure>`;
// What was made from a plan in the chat ("Make it now"), newest first, with the result to look at right here.
function madeFrom(i, m) {
  if (m.saved_as === null) return '';
  const list = uploadsFor(i.id).filter(p => p.adaptation === m.saved_as && p.upload_source === 'original').slice(0, 2);
  return list.map(p => {
    const out = JSON.parse(p.outputs || '[]');
    const video = out.findIndex(o => o.kind === 'video' && !o.song);
    const image = out.findIndex(o => o.kind === 'image');
    return html`<div class="made">${productionLine(p)}${p.status === 'done' ? html`<div class="made-preview">
      ${video >= 0 ? html`<video src="/productions/${p.id}/file/${video}" controls playsinline preload="metadata"></video>` : ''}
      ${image >= 0 ? html`<a href="/productions/${p.id}/file/${image}" target="_blank" rel="noopener"><img src="/productions/${p.id}/file/${image}" alt="The picture" loading="lazy"></a>` : ''}</div>` : ''}</div>`;
  });
}
// A message written part by part: each part's direction, then what to make.
const partsMessage = d => html`<p><b>Part by part</b></p><ul class="plain small parts-said">${parts.KEYS.map(k => html`<li><b>${parts.PARTS[k].label}:</b> ${parts.SHORT[d[k]?.choice] || '–'}${d[k]?.note ? html`: “${d[k].note}”` : ''}</li>`)}</ul>
  <p class="small">Make: ${(parts.FORMATS[d.format] || '').toLowerCase()}, as ${parts.USES[d.use] || ''}.</p>`;
function messageView(i, m, open, userId = null) {
  if (m.role === 'user') return html`<li class="msg user"><span class="meta">${m.user_name || 'Someone'} · ${localTime(m.created_at)}</span>${m.parts ? partsMessage(m.parts) : html`<p>${m.text}</p>`}
    ${m.files?.length ? html`<div class="mat-list">${m.files.map(f => fileView(i, f))}</div>` : ''}</li>`;
  return html`<li class="msg assistant" id="msg-${m.id}"><span class="meta">Claude${m.mode === 'demo' ? ' (demo mode)' : ''} · ${localTime(m.created_at)}</span><p>${m.text}</p>
    ${m.needs.length ? html`<h4>What I need from you</h4>${adapt.needsList(m.needs)}` : ''}
    ${m.plan ? html`<details class="plan" ${open ? raw('open') : ''}><summary><b>The plan: ${m.plan.title}</b></summary><div class="tags">${adapt.tags(m.plan)}</div>${adapt.detailView(m.plan)}</details>
      <div class="row msg-actions">${m.plan.route === 'original' ? html`<form method="post" action="/radar/${i.id}/chat/${m.id}/make">${accountFields(userId)}<button class="primary">${m.saved_as !== null && madeFrom(i, m).length ? 'Make it again' : 'Make it now'}</button></form>` : ''}
      ${m.saved_as !== null ? html`<span class="small ok-text">Saved as <a href="#adaptation-${m.saved_as + 1}">adaptation ${m.saved_as + 1}</a>.</span>`
      : html`<form method="post" action="/radar/${i.id}/chat/${m.id}/save"><button>Save as adaptation</button></form>`}</div>
      ${madeFrom(i, m)}` : ''}
  </li>`;
}

function chatView(i, userId = null) {
  const ctx = brandCtx();
  const amounts = ctx.capabilities.vouchers ? ctx.offer.vouchers.amounts : [];
  const voucher = amounts.length ? money(amounts[1] ?? amounts[0], ctx.market) : '';
  const list = adapt.messages(i.id);
  const busy = i.chat_status === 'pending';
  const lastPlan = [...list].reverse().find(m => m.plan)?.id;
  return html`<section class="card chat" id="chat">
    <h2>Adaptation chat</h2>
    <p class="small muted">Say what you want: what, how, and from which material. For example: "our office footage, BOFU${voucher ? `, the ${voucher} voucher` : ''}, deadpan". Claude answers with a plan timed to the original and what it needs from you. You decide: it does what you ask, even against the rulebook's red lines and cautions, and names any risk in one line. Save a plan as an adaptation to write its shot list or adapt your footage. One Claude call per message.</p>
    <p class="small muted">Add your own photos, videos or sound (up to ${material.FILES_MAX} files a message). Claude sees them and puts them on top of the footage where you say, for example "M1 in the bottom right from 2 s to 5 s, the sound low": the footage stays underneath and the words stay on top. Rendered on this laptop, free.</p>
    ${list.length ? html`<ol class="chat-log">${list.map(m => messageView(i, m, m.id === lastPlan, userId))}</ol>` : ''}
    ${busy ? html`<p class="warn-text small" role="status">Claude is writing the answer…</p>` : ''}
    ${i.chat_status === 'error' ? html`<div class="small"><p class="bad-text">${i.chat_error}</p><form method="post" action="/radar/${i.id}/chat/retry"><button>Ask for the answer again</button></form></div>` : ''}
    <form method="post" action="/radar/${i.id}/chat" class="stack chat-form" enctype="multipart/form-data">
      <label>Your message <textarea name="text" rows="3" maxlength="${adapt.MESSAGE_MAX}" required data-draft="adapt-chat-${i.id}" placeholder="What should we make from this, how, and from which material?" ${busy ? raw('disabled') : ''}></textarea></label>
      <label class="small">Your files (optional): photos, videos or sound, up to ${material.FILES_MAX}, ${material.FILE_MAX_MB} MB each
        <input type="file" name="files" multiple accept="${material.ACCEPT}" ${busy ? raw('disabled') : ''}></label>
      <button class="primary" ${busy ? raw('disabled') : ''}>Send</button></form>
  </section>`;
}

// Everything made from your own footage for this save, and the form for footage that follows no adaptation in particular.
function uploadsView(a, i) {
  const uploads = uploadsFor(i.id);
  const cars = carouselsFor(i.id);
  const pack = json(i.pack, null);
  const photo = pack?.kind === 'photo';
  return html`<section class="card">
    ${photo || cars.length ? html`<h2>Carousels</h2>${cars.map(p => productionLine(p))}
      ${photo ? html`${carouselForm(i.id, { count: pack.slides_total, primary: !cars.length })}
        <p class="small muted">The same ${pack.slides_total} slides, with your own or free-to-use pictures and the words you choose (the original's, or new ones). Drawn on this laptop, free.</p>` : ''}` : ''}
    ${uploads.length ? html`<h2>Your footage, adapted</h2>${uploads.map(p => productionLine(p))}` : ''}
    <details class="add"><summary><b>Adapt your own footage or photo</b></summary>${uploadForm({ itemId: i.id, adaptations: a.adaptations || [] })}</details>
  </section>`;
}

const productionsBusy = id => Boolean(one(`SELECT id FROM productions WHERE radar_item_id = ? AND brand_id = ? AND (script_status = 'pending' OR status IN ('running', 'writing')) LIMIT 1`, id, B()));
const current = a => Boolean(a && a.format_name !== undefined);

function analysisView(a, mode, i) {
  if (a.format_name === undefined) {
    // Items analyzed before the format schema existed.
    return html`<dl class="dl"><dt>Setup</dt><dd>${a.setup}</dd><dt>Payoff</dt><dd>${a.payoff}</dd>
      <dt>Mechanism</dt><dd>${a.comic_mechanism}</dd><dt>Keep</dt><dd>${a.keep}</dd><dt>Avoid</dt><dd>${a.avoid}</dd>
      <dt>${brandCtx().core.name} fit</dt><dd>${a.brand_fit} · ${a.fit_score}/5</dd></dl>`;
  }
  const nc = a.note_check;
  return html`
    ${a.video_summary ? html`<p class="lead">${a.video_summary}</p>` : ''}
    ${nc ? html`<div class="verdict ${nc.verdict === 'matches' ? 'ok' : nc.verdict === 'does not match' ? 'bad' : 'warn'}">Curator's note vs the video: ${nc.verdict}. <span class="small">${nc.comment}</span></div>` : ''}
    <h3 class="a-format">${a.format_name} <span class="pill">${a.fit_score}/5 fit</span></h3>
    <p class="a-def">${a.format_definition}</p>
    <div class="a-keep">
      <div><h4>Keep</h4><p>${a.keep}</p></div>
      <div><h4>Avoid</h4><p>${a.avoid}</p></div>
    </div>
    ${adaptationsView(a, i)}
    <details class="a-more"><summary>How it works: mechanics, hook${a.performance ? ', numbers' : ''}${a.weak_points?.length ? ', weak points' : ''}</summary>
      <dl class="dl">
        <dt>Mechanics</dt><dd>${a.mechanics}</dd>
        <dt>Hook</dt><dd>${[a.hook?.visual && `Visual: ${a.hook.visual}`, a.hook?.verbal && `Verbal: ${a.hook.verbal}`,
          a.hook?.on_screen_text && `On screen: ${a.hook.on_screen_text}`].filter(Boolean).join(' · ') || '–'}${a.hook?.why ? html`<br><span class="muted">${a.hook.why}</span>` : ''}</dd>
        ${a.performance ? html`<dt>Performance</dt><dd>${a.performance}</dd>` : ''}
        ${a.weak_points?.length ? html`<dt>Weak points</dt><dd>${a.weak_points.join(' · ')}</dd>` : ''}
      </dl></details>
    ${a.structure?.length ? html`<details class="a-more"><summary>Structure, beat by beat (${a.structure.length})</summary><div class="table-wrap"><table class="tbl"><thead><tr><th>Time</th><th>Block</th><th>What happens</th><th>Job</th></tr></thead>
      <tbody>${a.structure.map(b => html`<tr><td>${b.t}</td><td>${b.block}</td><td>${b.what}</td><td>${b.job}</td></tr>`)}</tbody></table></div></details>` : ''}
    ${a.anatomy ? html`<details class="a-more"><summary>Labels</summary>${labelsView(a.anatomy)}</details>` : ''}
    <p class="small muted">Basis: ${a.basis || 'caption + curator note'} (${mode === 'demo' ? 'demo mode' : 'Claude'}).</p>`;
}

const fmt = n => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en-GB'));

function packView(i, p) {
  if (!p && i.platform === 'instagram') return '';
  if (!p) return toolStatus().enabled ? '' : html`<p class="small muted">Video tools are not installed, so this analysis uses only the caption and the note.</p>`;
  if (p.failed) return html`<p class="bad-text small">The video could not be processed: ${p.error}</p>`;
  const s = p.stats || {};
  const stamps = (p.sheets?.stamps || []).map(t => `${t}s`);
  const kpi = (v, label) => html`<div><b>${v}</b><span>${label}</span></div>`;
  return html`
    <div class="p-kpis">
      ${kpi(fmt(s.views), 'views')}
      ${kpi(s.share_rate !== null && s.share_rate !== undefined ? `${(s.share_rate * 100).toFixed(2)}%` : '–', 'share rate')}
      ${kpi(p.creator ? `${p.creator.outlier}×` : '–', 'vs the creator')}
      ${p.kind === 'photo' ? html`${kpi(p.slides_total, `slide${p.slides_total === 1 ? '' : 's'} · photo post`)}${kpi(fmt(s.saves), 'saves')}`
      : html`${kpi(`${p.avg_shot_s}s`, `per shot · ${p.cuts} cut${p.cuts === 1 ? '' : 's'}`)}${kpi(`${p.duration}s`, 'long')}`}
    </div>
    <details class="a-more"><summary>Frames, sound and the full numbers</summary>
    <div class="pack">
      <figure><img src="/radar/${p.from_item || i.id}/media/${p.sheets.hook}" alt="${p.kind === 'photo' ? 'Slide 1' : 'Hook and overview frames'}" loading="lazy">
        <figcaption class="small muted">${p.kind === 'photo' ? 'Slide 1: the hook, before any swipe.' : `Row 1 (hook): ${stamps.slice(0, 4).join(' · ')}. Rows 2–3: ${stamps.slice(4).join(' · ')}.`}</figcaption></figure>
      <div>
        <table class="tbl"><tbody>
          ${p.kind === 'photo' ? html`<tr><th>Format</th><td colspan="3">Photo post: ${p.slides_total} slide${p.slides_total === 1 ? '' : 's'} over a sound${p.slides < p.slides_total ? `, the first ${p.slides} read` : ''}</td></tr>`
          : html`<tr><th>Duration</th><td>${p.duration}s</td><th>Cuts</th><td>${p.cuts} · ${p.avg_shot_s}s per shot</td></tr>`}
          <tr><th>Audio</th><td colspan="3">${p.music?.verdict || 'no audio'}${p.lufs !== null && p.lufs !== undefined ? ` · ${p.lufs} LUFS` : ''}</td></tr>
          <tr><th>Sound</th><td colspan="3">${s.music || '–'}</td></tr>
          <tr><th>Views</th><td>${fmt(s.views)}</td><th>Likes</th><td>${fmt(s.likes)}</td></tr>
          <tr><th>Shares</th><td>${fmt(s.shares)}${s.share_rate !== null && s.share_rate !== undefined ? ` · ${(s.share_rate * 100).toFixed(2)}%` : ''}</td><th>Comments</th><td>${fmt(s.comments)}</td></tr>
          ${p.kind === 'photo' && s.saves !== null && s.saves !== undefined ? html`<tr><th>Saves</th><td colspan="3">${fmt(s.saves)}</td></tr>` : ''}
          <tr><th>Vs creator</th><td colspan="3">${p.creator ? `${p.creator.outlier}× their median (${fmt(p.creator.median_views)} views, last ${p.creator.sample} videos)` : '–'}</td></tr>
          <tr><th>Speech</th><td colspan="3">${p.speech ? `${p.speech.words} words · ${p.speech.language || '?'}` : 'not transcribed'}</td></tr>
        </tbody></table>
        ${p.speech?.segments?.length ? html`<details><summary>Transcript</summary>
          <p class="small">${p.speech.segments.map(x => html`<span class="muted">${x.from}s</span> ${x.text}<br>`)}</p></details>` : ''}
        ${s.description ? html`<details><summary>Full caption</summary><p class="small">${s.description}</p></details>` : ''}
        ${p.sheets.timeline?.length ? (p.kind === 'photo' ? html`<details><summary>The other slides, four per image</summary>
          ${p.sheets.timeline.map((f, k) => html`<p class="small muted">Slides ${2 + k * 4}–${Math.min(p.slides, 5 + k * 4)}</p><img class="timeline" src="/radar/${p.from_item || i.id}/media/${f}" alt="" loading="lazy">`)}</details>`
          : html`<details><summary>Timeline (1 frame per second)</summary>
          ${p.sheets.timeline.map((f, k) => html`<p class="small muted">${k * 20}–${k * 20 + 19}s</p><img class="timeline" src="/radar/${p.from_item || i.id}/media/${f}" alt="" loading="lazy">`)}</details>`) : ''}
        ${p.errors?.length ? html`<p class="small muted">${p.errors.join(' · ')}</p>` : ''}
      </div>
    </div></details>`;
}

// The fallback when a download did not work (an Instagram save waiting, a failed TikTok), or to replace a recording.
function recordingForm(i, p) {
  const waiting = i.platform === 'instagram' && i.analysis_status === 'waiting';
  const replace = p && !p.failed && p.source === 'screen recording';
  if (!waiting && !p?.failed && !replace) return '';
  if (!toolStatus().local) return html`<p class="small muted">Install ffmpeg on the laptop to analyze screen recordings.</p>`;
  const form = html`
    <form method="post" action="/radar/${i.id}/upload" enctype="multipart/form-data" class="grid-form">
      <label class="span2">Screen recording <input type="file" name="video" accept="video/*" required></label>
      <label>Views <input name="views" inputmode="numeric" placeholder="e.g. 1.2M"></label>
      <label>Likes <input name="likes" inputmode="numeric" placeholder="e.g. 48.3K"></label>
      <label>Comments <input name="comments" inputmode="numeric"></label>
      <label>Shares <input name="shares" inputmode="numeric"></label>
      <button class="primary" ${i.analysis_status === 'pending' ? 'disabled' : ''}>Upload and analyze</button>
    </form>
    <p class="small muted">On the phone: sound on, start Screen Recording, play the post once from the start, stop. The numbers are optional: copy them from the post if it shows them. The recording is deleted after measuring; only the frames and the numbers stay.</p>`;
  if (!waiting) return html`<details><summary>${replace ? 'Replace the recording' : 'Analyze from a screen recording instead'}</summary>${form}</details>`;
  return html`<h3>The video was not downloaded</h3>
    <p class="small">${i.analysis_error || 'Instagram downloads are off on this laptop.'} A screen recording gives the same analysis: frames, cuts, music, transcript.</p>${form}`;
}

// A screen recording of the post: Instagram (no downloads without a login) or a TikTok that would not download.
radar.post('/radar/:id/upload', requireUser, upload.single('video'), (req, res) => {
  const id = Number(req.params.id);
  const drop = () => { if (req.file) fs.rmSync(req.file.path, { force: true }); };
  const back = msg => { drop(); res.redirect(`/radar/${id}?err=${encodeURIComponent(msg)}`); };
  const i = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  if (!i) { drop(); return res.status(404).send(notFound(req)); }
  if (!req.file?.mimetype?.startsWith('video/')) return back('Choose a video file: a screen recording of the post (MP4 or MOV).');
  if (i.analysis_status === 'pending') return back('An analysis is already running. Try again when it is done.');
  if (!toolStatus().local) return back('ffmpeg is not installed on the laptop, so recordings cannot be measured.');
  // An old row holds an absolute path; a new one the file's name in the brand's uploads.
  if (i.recording) fs.rmSync(path.isAbsolute(i.recording) ? i.recording : brandFileForRead('uploads', path.basename(i.recording)), { force: true });
  const stats = Object.fromEntries(['views', 'likes', 'comments', 'shares'].map(k => [k, parseCount(req.body[k])]));
  run(`UPDATE radar_items SET recording = ?, manual_stats = ?, analysis_status = 'pending', analysis_stage = 'queued', analysis_error = NULL WHERE id = ? AND brand_id = ?`,
    path.basename(req.file.path), JSON.stringify(stats), id, B());
  jobs.spawn(jobs.analyzeRadar(id));
  res.redirect(`/radar/${id}?ok=${encodeURIComponent('Recording received. Measuring it now.')}`);
});

// One frame of a save, for Lens's blocks (lib/radar-focus.js): same origin, so the fan can draw it.
radar.get('/radar/:id/cover', requireUser, async (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const i = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  const file = i && await focus.coverFile(i);
  if (!file) return res.status(404).end();
  res.sendFile(path.basename(file), { root: path.dirname(file), maxAge: '1d' }, err => { if (err && !res.headersSent) res.status(404).end(); });
});

radar.get('/radar/:id/media/:file', requireUser, (req, res) => {
  const file = path.basename(req.params.file);
  if (!/^\d+$/.test(req.params.id) || !(/^(sheet|s_\d{2})\.jpg$/.test(file) || PICTURE_FILE.test(file))) return res.status(404).end();
  // `root` keeps send's dotfile check on the file name only (a checkout under a dot-folder, like .claude/, would otherwise 404).
  res.sendFile(file, { root: packDir(req.params.id) }, err => { if (err) res.status(404).end(); });
});

radar.get('/radar/:id', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const i = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!i) return res.status(404).send(notFound(req));
  const a = json(i.analysis, null);
  res.send(page(req, 'Radar', html`
    ${flash(req)}
    ${pageHead({ back: ['/radar', 'Radar'], title: i.author_name || `${platformName(i)} ${i.platform === 'instagram' ? 'post' : 'video'}`, pill: statusPill(i.status),
      actions: html`<a class="button" href="/units/${i.id}">Content unit</a>`,
      lead: html`${i.territory || 'No territory'}${i.mechanism ? ` · ${i.mechanism}` : ''} · <a href="${i.url}" target="_blank" rel="noopener">Open on ${platformName(i)} ↗</a>` })}
    ${i.analysis_status === 'pending' ? html`<div class="flash ok">Working on it: ${i.analysis_stage || 'queued'}…</div>` : ''}
    ${shelf.isArchived(i) ? html`<section class="card" id="shelf"><div class="card-head"><p>Archived${i.archived_at ? ` on ${localTime(i.archived_at)}` : ''}: it is out of the saves to adapt, the Radar's list and Home's numbers. Nothing was deleted.</p>
      <form method="post" action="/radar/${i.id}/restore"><button class="primary">Restore</button></form></div></section>` : ''}
    <div class="r-detail">
      <aside class="r-side">
        ${i.platform === 'instagram'
          ? html`<iframe class="player" src="${instagramEmbed(String(i.video_id).replace(/^ig:/, ''))}" allow="fullscreen" title="Instagram post"></iframe>`
          : i.video_id ? html`<iframe class="player" src="https://www.tiktok.com/player/v1/${i.video_id}" allow="fullscreen" title="TikTok video"></iframe>`
          : i.platform === 'web' && /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(i.url) ? html`<video class="player" src="${i.url}" controls playsinline preload="metadata"></video>`
          : pictureFile(i.id) ? html`<img class="player-pic" src="/radar/${i.id}/media/${pictureFile(i.id)}" alt="The ad's picture">` : ''}
        ${cleanBox(i)}
        ${i.why ? html`<blockquote class="r-note">“${i.why}”</blockquote>` : ''}
        ${i.duplicate_of ? html`<p class="small">This is the same video as <a href="/radar/${i.duplicate_of}">#${i.duplicate_of}</a>. Its note is kept; it counts once in tensions.</p>` : ''}
        ${i.title ? html`<p class="small muted clip">${i.title}</p>` : ''}
        <details class="r-edit"><summary>Edit the save</summary>
          <form method="post" action="/radar/${i.id}" class="stack">
            <label>Territory <select name="territory"><option value="">–</option>${options(territories(), i.territory)}</select></label>
            <label>Mechanism <select name="mechanism"><option value="">–</option>${options(MECHANISMS, i.mechanism)}</select></label>
            <label>Why it is "about us" (optional) <input name="why" value="${i.why || ''}" maxlength="500"></label>
            <label>Status <select name="status">${options(RADAR_STATUSES, i.status)}</select></label>
            <button>Save</button>
          </form>
          ${shelf.isArchived(i) ? '' : html`<form method="post" action="/radar/${i.id}/archive"><button class="link small">Archive this save</button>
            <span class="meta">Out of the lists and Home's numbers, kept, and restored in one click.</span></form>`}
          <form method="post" action="/radar/${i.id}/delete" onsubmit="return confirm('Delete this save and its frames?')"><button class="link danger small">Delete this save</button></form>
        </details>
      </aside>
      <div class="r-main">
        <section class="card">
          <div class="card-head"><h2>Format analysis</h2>
            <form method="post" action="/radar/${i.id}/analyze"><button class="small${i.analysis_status === 'ask' ? ' primary' : ''}">${i.analysis_status === 'ask' ? `Analyze, about $${analysisUsd().toFixed(2)}` : 'Analyze again'}</button></form></div>
          ${a ? analysisView(a, i.analysis_mode, i)
          : i.analysis_status === 'error' ? html`<p class="bad-text">${i.analysis_error}</p>`
          : i.analysis_status === 'ask' ? html`<p class="muted">${ASK_TEXT(analysisUsd())}</p>`
          : i.analysis_status === 'waiting' ? html`<p class="muted">Waiting for the video (below).</p>` : html`<p class="muted">Analyzing…</p>`}
        </section>
        ${current(a) ? html`${partsView(a, i)}${deepView(a, i)}${chatView(i, req.user.id)}${uploadsView(a, i)}` : ''}
        <section class="card">
          <h2>What's inside the video</h2>
          ${packView(i, json(i.pack, null))}
          ${recordingForm(i, json(i.pack, null))}
        </section>
      </div>
    </div>`,
  { refresh: i.analysis_status === 'pending' || i.parts_status === 'pending' || i.chat_status === 'pending' || productionsBusy(i.id) ? 4 : 0 }));
});

radar.post('/radar/:id', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const { territory, mechanism, why, status } = req.body;
  // An archived save stays archived when its note is edited: Restore brings it back.
  const was = one('SELECT status FROM radar_items WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  run('UPDATE radar_items SET territory = ?, mechanism = ?, why = ?, status = ? WHERE id = ? AND brand_id = ?',
    territories().includes(territory) ? territory : null, MECHANISMS.includes(mechanism) ? mechanism : null,
    String(why || '').slice(0, 500), shelf.isArchived(was) ? shelf.ARCHIVED : RADAR_STATUSES.includes(status) ? status : 'new', Number(req.params.id), B());
  res.redirect(`/radar/${req.params.id}?ok=Saved`);
});

// Archive a save, or bring it back (lib/radar-archive.js). Nothing is deleted. Archiving is a no (lib/taste.js): the
// Radar asks "Why? (optional)" after it; Restore takes the no back.
radar.post('/radar/:id/archive', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const done = shelf.archive(id, req.user.id).length > 0;
  const i = done ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B()) : null;
  const why = i ? taste.record({ kind: 'radar_save', refId: id, userId: req.user.id, what: titleOf(i) }) : null;
  res.redirect(done ? askWhy(`/radar?ok=${encodeURIComponent(`#${id} is archived. It waits under Archived, where Restore brings it back.`)}`, why)
    : `/radar/${id}?err=${encodeURIComponent('That save is archived already, or it does not exist.')}`);
});
radar.post('/radar/:id/restore', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const done = shelf.restore(id).length > 0;
  if (done) taste.withdraw('radar_save', id);
  const msg = done ? `#${id} is back in the Radar.` : 'That save is not archived.';
  res.redirect(req.body?.back === 'list' && shelf.archivedCount()
    ? `/radar?archived=1&${done ? 'ok' : 'err'}=${encodeURIComponent(msg)}`
    : `/radar/${id}?${done ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
});

// Delete a save (test data, a wrong link). If another save is the same video, it inherits the frames.
radar.post('/radar/:id/delete', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const i = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  if (!i) return res.redirect('/radar');
  if (!canApprove(req) && i.saved_by !== req.user.id) return res.status(403).send('Only the brand\'s owner, an approver or the person who saved it can delete it.');
  const dups = all('SELECT id, pack FROM radar_items WHERE duplicate_of = ? AND brand_id = ? ORDER BY id', id, B());
  const dir = packDir(id);
  tx(() => {
    if (dups.length) {
      const heir = dups[0];
      if (fs.existsSync(dir)) fs.renameSync(dir, packDir(heir.id));
      for (const d of dups) {
        const p = json(d.pack, null);
        if (p) p.from_item = d.id === heir.id ? undefined : heir.id;
        run('UPDATE radar_items SET duplicate_of = ?, pack = ? WHERE id = ? AND brand_id = ?', d.id === heir.id ? null : heir.id, p ? JSON.stringify(p) : null, d.id, B());
      }
    } else fs.rmSync(dir, { recursive: true, force: true });
    run('DELETE FROM adapt_messages WHERE radar_item_id = ? AND brand_id = ?', id, B());
    material.removeFor(id);
    run('DELETE FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  });
  clean.remove(clean.radarKey(id));
  res.redirect('/radar?ok=Deleted');
});

// ---------------------------------------------------------------- part by part and the adaptation chat (lib/adapt.js)
const backTo = (res, id, part, msg, bad = false) => res.redirect(`/radar/${id}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}#${part}`);
// Every click is a paid Claude call: a generous cap per hour stops a runaway loop, not the team.
const adaptLimit = limit({ name: 'adapt', max: 60, windowMs: 60 * 60 * 1000, message: 'Too many adaptation requests this hour. Try again later.' });

// "Read the 4 parts": for a save analysed before the analysis read them. One Claude call.
radar.post('/radar/:id/parts/read', requireUser, adaptLimit, (req, res) => {
  const id = Number(req.params.id);
  try {
    adapt.startRead(id);
    jobs.spawn(adapt.readParts(id));
    backTo(res, id, 'parts', 'Claude is reading the 4 parts. The page updates by itself.');
  } catch (e) { backTo(res, id, 'parts', e.message, true); }
});

// The directions for every part: one chat message, answered with a plan in the chat.
radar.post('/radar/:id/parts', requireUser, adaptLimit, (req, res) => {
  const id = Number(req.params.id);
  try {
    adapt.sayParts(id, req.user.id, req.body);
    jobs.spawn(adapt.answer(id));
    res.redirect(`/radar/${id}?ok=${encodeURIComponent('Claude is writing the plan from your directions. It comes in the chat.')}#chat`);
  } catch (e) { backTo(res, id, 'parts', e.message, true); }
});

// The files of a chat message (lib/material.js): kept under a random name, checked before the message is stored.
const chatFiles = multer({
  storage: multer.diskStorage({ destination: multerDest('uploads'), filename: (req, file, cb) => cb(null, material.fileName(file)) }),
  limits: { fileSize: material.FILE_MAX_MB * 1024 * 1024, files: material.FILES_MAX },
  fileFilter: (req, file, cb) => { if (!material.kindOf(file)) (req.refused ||= []).push(file.originalname); cb(null, Boolean(material.kindOf(file))); },
});
const MULTER_ERRORS = { LIMIT_FILE_SIZE: `A file is larger than ${material.FILE_MAX_MB} MB.`, LIMIT_FILE_COUNT: `Send at most ${material.FILES_MAX} files with one message.` };
const dropFiles = req => { for (const f of req.files || []) fs.rmSync(f.path, { force: true }); };

radar.post('/radar/:id/chat', requireUser, adaptLimit, (req, res, next) => chatFiles.array('files', material.FILES_MAX)(req, res, err => {
  if (!err) return next();
  dropFiles(req);
  backTo(res, Number(req.params.id), 'chat', MULTER_ERRORS[err.code] || err.message, true);
}), async (req, res) => {
  const id = Number(req.params.id);
  try {
    if (req.refused?.length) throw new Error(`${req.refused.join(', ')}: send a photo (JPG, PNG, WebP), a video (MP4, MOV, WebM) or a sound (MP3, M4A, WAV, AAC).`);
    const files = await material.inspect(req.files || []);
    adapt.say(id, req.user.id, req.body.text, files);
    jobs.spawn(adapt.answer(id));
    res.redirect(`/radar/${id}#chat`);
  } catch (e) { dropFiles(req); backTo(res, id, 'chat', e.message, true); }
});

radar.get('/radar/:id/material/:file', requireUser, (req, res) => {
  const f = /^\d+$/.test(req.params.id) ? material.fileOf(Number(req.params.id), req.params.file) : null;
  if (!f) return res.status(404).end();
  const file = brandFileForRead('uploads', path.basename(f.file));
  res.type(f.mime || path.extname(f.file)).sendFile(path.basename(file), { root: path.dirname(file) }, err => { if (err && !res.headersSent) res.status(404).end(); });
});

radar.post('/radar/:id/chat/retry', requireUser, adaptLimit, (req, res) => {
  const id = Number(req.params.id);
  try {
    adapt.retry(id, req.user.id);
    jobs.spawn(adapt.answer(id));
    res.redirect(`/radar/${id}#chat`);
  } catch (e) { backTo(res, id, 'chat', e.message, true); }
});

// "Make it now": the plan is saved as an adaptation (once) and made from the original video at once, free. The result
// shows under the message, so the team can ask for a change and make it again.
radar.post('/radar/:id/chat/:mid/make', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const mid = Number(req.params.mid);
  // From an idea's page (/units/:id, routes/ideas.js makeSheet) the answer goes back there; only that page's own address
  // is taken (and /ideas/:id, its address before M9, for a page still open from before).
  const idea = [`/units/${id}`, `/ideas/${id}`].includes(String(req.body?.back || ''));
  const done = (msg, bad = false) => res.redirect(idea ? `/units/${id}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}#pieces`
    : `/radar/${id}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}#msg-${mid}`);
  try {
    const m = adapt.messages(id).find(x => x.id === mid);
    if (m?.plan?.route !== 'original') throw new Error('Only a plan on the original video is made from here. Save it as an adaptation and make it from its card.');
    let n = m.saved_as;
    if (n === null) {
      const saved = adapt.savePlan(id, mid, req.user.id);
      n = saved.n;
      jobs.spawn(adapt.brandCheck(id, saved.set, { rewrite: false }));
    }
    // The account is chosen here and stays on the piece (lib/account-plans.js): its look and branding, unless changed.
    const account = pickedAccount(req.body);
    const start = plans.forNewPiece(account?.id, req.body);
    const pid = production.fromOriginal(id, n, { userId: req.user.id });
    if (account || req.body?.branding) plans.applyTo(pid, account?.id, { look: start.look, branding: start.branding });
    jobs.spawn(production.runUpload(pid));
    done(`Making it now${account ? ` for ${account.name}` : ''}: it shows ${idea ? 'here' : 'under the message'} in a minute.`);
  } catch (e) { done(e.message, true); }
});

radar.post('/radar/:id/chat/:mid/save', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    const { n, set } = adapt.savePlan(id, Number(req.params.mid), req.user.id);
    jobs.spawn(adapt.brandCheck(id, set));
    backTo(res, id, `adaptation-${n + 1}`, `Saved as adaptation ${n + 1}. Write its shot list or adapt your footage with it.`);
  } catch (e) { backTo(res, id, 'chat', e.message, true); }
});

// "Make it more <brand>" on one adaptation's hook: one Claude call, on request. It takes a few seconds, so the page waits.
radar.post('/radar/:id/adaptations/:n/more-brand', requireUser, adaptLimit, async (req, res) => {
  const id = Number(req.params.id);
  const n = Number(req.params.n);
  try {
    await adapt.moreBrand(id, n, req.user.id);
    backTo(res, id, `adaptation-${n + 1}`, `A more ${brandCtx().core.name} hook is in. Undo brings the original back.`);
  } catch (e) { backTo(res, id, `adaptation-${n + 1}`, e.message, true); }
});
// Undo is a no to Claude's rewrite (lib/taste.js): the page asks "Why? (optional)".
radar.post('/radar/:id/adaptations/:n/more-brand/undo', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const n = Number(req.params.n);
  try {
    const r = adapt.undoBrand(id, n, req.user.id);
    const why = taste.record({ kind: 'brand_rewrite', refId: id, userId: req.user.id, what: r.to });
    res.redirect(askWhy(`/radar/${id}?ok=${encodeURIComponent('The original hook is back.')}#adaptation-${n + 1}`, why));
  } catch (e) { backTo(res, id, `adaptation-${n + 1}`, e.message, true); }
});

// The person's press on Analyze, its estimate on the button: the yes to that cost.
radar.post('/radar/:id/analyze', requireUser, (req, res) => {
  analyse_(req.params.id);
  res.redirect(`/radar/${req.params.id}`);
});
