// Productions (lib/production.js): what the platform made from the Radar or from someone's upload, with the shot list,
// the estimate, the approval click, live progress, the result and its downloads.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { UPLOAD_DIR } from '../lib/config.js';
import { one, all, json } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { SCRIPT_DURATIONS } from '../lib/claude.js';
import * as production from '../lib/production.js';
import * as shotlist from '../lib/shots.js';
import { framePrompt, shotPrompt } from '../lib/hypit-source.js';
import { spawn } from '../lib/jobs.js';

export const productions = Router();
const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);

const MEDIA = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
export const uploadMedia = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, file, cb) => cb(null, `src-${crypto.randomBytes(12).toString('hex')}${MEDIA[file.mimetype] || ''}`) }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(MEDIA[file.mimetype])),
});

const usd = x => (x === null || x === undefined ? '–' : `$${Number(x).toFixed(2)}`);
const STATUS = { draft: ['shot list', 'muted'], writing: ['writing', 'warn'], running: ['in production', 'warn'], done: ['ready', 'ok'], error: ['failed', 'bad'] };
export const statusPill = p => {
  const [label, cls] = p.status === 'draft' && p.script_status === 'pending' ? ['writing', 'warn'] : p.status === 'draft' && p.script_status === 'error' ? ['failed', 'bad'] : STATUS[p.status] || [p.status, 'muted'];
  return html`<span class="pill ${cls}">${label}</span>`;
};
const kindLabel = p => (p.kind === 'generate' ? `Generated${p.mascot ? ' · with BLOB' : ' · no mascot'}` : `Your ${p.upload_kind}`);

// The adaptation forms for one Radar save: write (or rewrite) the shot list with the mascot on or off.
export function developForm(itemId, n, adaptation, last = null) {
  const mascot = last ? Boolean(last.mascot) : adaptation.mascot === true;
  return html`<form method="post" action="/radar/${itemId}/adaptations/${n}/develop" class="row small">
    <label class="check"><input type="checkbox" name="mascot" value="1" ${mascot ? raw('checked') : ''}> with BLOB</label>
    <select name="duration">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === (last?.duration || 10) ? raw('selected') : ''}>${d} s</option>`)}</select>
    <button>${last ? 'Write the shot list again' : 'Write the shot list'}</button></form>`;
}

export function uploadForm({ itemId = null, adaptations = [] } = {}) {
  return html`<form method="post" action="/productions/upload" enctype="multipart/form-data" class="grid-form">
    ${itemId ? html`<input type="hidden" name="radar_item_id" value="${itemId}">` : ''}
    <label class="span2">Your video or photo (mp4, mov, webm, jpg, png) <input type="file" name="file" required accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"></label>
    ${adaptations.length ? html`<label class="span2">Adapt it as <select name="adaptation">${adaptations.map((a, n) => html`<option value="${n}">${n + 1}. ${a.title}</option>`)}<option value="">Let Claude find the angle</option></select></label>` : ''}
    <p class="small muted span2">Claude writes the words for it from the Brand brain, the ADC notes and the adaptation; the FeedMe design is put over it and rendered on this laptop, with no charge. A video keeps its own sound and up to ${production.UPLOAD_MAX_SECONDS} s; a photo becomes a ${production.PHOTO_SECONDS} s video and a 9:16 static.</p>
    <div class="span2 form-actions"><button class="primary">Adapt it</button></div>
  </form>`;
}

// The latest production per adaptation, for the Radar page.
export function productionLine(p) {
  if (!p) return '';
  const out = json(p.outputs, []);
  return html`<p class="small"><a href="/productions/${p.id}">#${p.id} · ${kindLabel(p)}</a> ${statusPill(p)}
    ${p.status === 'draft' && p.script_status === 'done' ? html` · about ${usd(p.estimate_usd)} to generate` : ''}
    ${out.map((o, k) => html` · <a href="/productions/${p.id}/file/${k}?download=1">Download ${o.label.toLowerCase()}</a>`)}</p>`;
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
  return html`<section class="card"><h2>Result</h2><div class="cards">${out.map((o, k) => html`<div class="card asset">
    ${o.kind === 'video' ? html`<video src="/productions/${p.id}/file/${k}" controls playsinline preload="metadata"></video>` : html`<img src="/productions/${p.id}/file/${k}" alt="">`}
    <p><a class="button" href="/productions/${p.id}/file/${k}?download=1">Download ${o.label.toLowerCase()}</a></p></div>`)}</div>
    ${p.kind === 'generate' ? html`<p class="small muted">Made with AI: realistic generated footage carries the TikTok AI label when it is posted.</p>` : ''}</section>`;
}

productions.get('/productions', requireUser, (req, res) => {
  const list = production.list();
  const ready = production.readiness();
  const spent = production.monthSpent();
  res.send(page(req, 'Productions', html`
    ${flash(req)}
    ${pageHead({ title: 'Productions', lead: 'Videos and statics made from the Radar\'s adaptations, or from your own footage and photos.' })}
    <section class="card"><div class="stats">
      <div class="stat"><b>${usd(spent)}</b><span>generated this month, of the ${usd(production.MONTHLY_CAP_USD)} cap</span></div>
      <div class="stat"><b>${list.filter(p => p.status === 'done').length}</b><span>ready</span></div>
      <div class="stat"><b>${list.filter(p => ['running', 'writing'].includes(p.status)).length}</b><span>in production</span></div></div>
      ${ready.missing.length ? html`<p class="small bad-text">Not set up on this machine yet: ${ready.missing.join(', ')}.</p>` : ''}
    </section>
    <section class="card"><h2>Adapt your own footage or photo</h2>${uploadForm()}</section>
    <section class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>Production</th><th>From</th><th>Status</th><th class="num">Cost</th><th>Files</th></tr></thead><tbody>
      ${list.map(p => html`<tr><td class="concept-cell"><a href="/productions/${p.id}">#${p.id} ${p.title || 'Untitled'}</a><span class="meta">${kindLabel(p)} · ${localTime(p.created_at)}${p.auto ? ' · written automatically' : ''}</span></td>
        <td>${p.radar_item_id ? html`<a href="/radar/${p.radar_item_id}">Radar #${p.radar_item_id}</a>${p.adaptation !== null ? ` · adaptation ${p.adaptation + 1}` : ''}` : 'upload'}</td>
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
  const est = sc ? production.estimate(sc) : null;
  const ready = production.readiness();
  const spent = production.monthSpent();
  const busy = ['running', 'writing'].includes(p.status) || p.script_status === 'pending';
  res.send(page(req, `Production #${p.id}`, html`
    ${flash(req)}
    ${pageHead({ back: item ? [`/radar/${item.id}`, `Radar #${item.id}`] : ['/productions', 'Productions'], title: p.title || `Production #${p.id}`, pill: statusPill(p),
      lead: `${kindLabel(p)} · ${p.duration} s${ad ? ` · "${ad.hook}"` : ''}` })}
    ${p.status === 'error' || p.script_status === 'error' ? html`<section class="card"><p class="bad-text">${p.error || p.script_error}</p></section>` : ''}
    ${busy ? html`<section class="card"><p><b>In progress:</b> ${p.script_status === 'pending' ? 'Claude is writing the shot list' : p.stage || 'starting'}.</p>
      ${p.build_id ? html`<p class="small muted">Hypit build ${p.build_id}. A video takes about 2 minutes per shot: the first frames, then the clips one at a time, then a local render.</p>` : ''}</section>` : ''}
    ${outputsView(p)}
    ${p.kind === 'generate' ? html`
      <section class="card"><div class="card-head"><h2>Shot list</h2>${item && ad && !busy && p.status !== 'running' ? developForm(item.id, p.adaptation, ad, p) : ''}</div>
        ${sc ? shotListView(sc, Boolean(p.mascot)) : ''}
        ${blocking.length ? html`<ul class="small bad-text">${blocking.map(x => html`<li>${x}</li>`)}</ul>` : ''}
        ${warnings.length ? html`<details><summary class="small">${warnings.length} copy and realism check${warnings.length > 1 ? 's' : ''} (warnings: read them before generating)</summary><ul class="small muted">${warnings.map(x => html`<li>${x}</li>`)}</ul></details>` : ''}
      </section>
      ${sc && ['draft', 'error'].includes(p.status) && p.script_status === 'done' ? html`<section class="card"><h2>Generate the video</h2>
        <p>About <b>${usd(est.usd)}</b> on Cloudflare: ${est.images} first frame${est.images > 1 ? 's' : ''} (Nano Banana Pro, ${usd(production.RATES.image)} each) and ${est.seconds} s of video (Seedance 2.0 Mini at 720p, ${usd(production.RATES.second)}/s; every shot is paid for at least ${shotlist.BILLED_MIN} s).
          This month: ${usd(spent)} of the ${usd(production.MONTHLY_CAP_USD)} cap.</p>
        ${!ready.generate ? html`<p class="small bad-text">Not set up on this machine yet: ${ready.missing.join(', ')}.</p>`
        : !admin ? html`<p class="muted">Dumitru approves the spend and starts it.</p>`
        : blocking.length ? html`<p class="muted">Fix the shot list first.</p>`
        : html`<form method="post" action="/productions/${p.id}/generate" class="stack">
            <label class="check"><input type="checkbox" name="confirm" value="1" required> I approve spending about ${usd(est.usd)} from the Cloudflare credits</label>
            <button class="primary">Generate the video</button></form>`}
        <p class="small muted">No automatic retries: a failed shot is reported, and a new attempt pays again for what ran.</p></section>` : ''}` : html`
      <section class="card"><h2>Your ${p.upload_kind}</h2>
        ${p.upload_kind === 'photo' ? html`<img class="kit" src="/productions/${p.id}/source" alt="">` : html`<video class="kit" src="/productions/${p.id}/source" controls playsinline preload="metadata"></video>`}
        ${overlay ? html`<h3>The words</h3><ul class="plain">${overlay.beats.map(b => html`<li>${b.start}–${b.end} s · <span class="${b.style === 'coral' ? 'coral-text' : ''}">${b.text}</span></li>`)}</ul>
          <p><b>End card:</b> ${overlay.cta} · <b>Caption:</b> ${overlay.caption}</p>
          ${overlay.fit_note ? html`<p class="small warn-text">${overlay.fit_note}</p>` : ''}` : ''}
      </section>`}
    ${ad ? html`<section class="card"><h2>The adaptation</h2><p><b>${ad.title}</b></p><p class="hook small-hook">${ad.hook}</p><p class="small">${ad.beats}</p><p class="small muted">${ad.why}</p></section>` : ''}
    <section class="card small muted">Made ${localTime(p.created_at)}${p.auto ? ', written automatically when the save arrived' : ''}${p.approved_at ? ` · approved ${localTime(p.approved_at)}` : ''}${p.finished_at ? ` · finished ${localTime(p.finished_at)}` : ''}${p.status === 'done' && p.kind === 'generate' ? ` · cost about ${usd(p.cost_usd)} at published rates (the real figure is in the Cloudflare dashboard)` : ''}.
      ${admin && !busy ? html`<form method="post" action="/productions/${p.id}/delete"><button class="link danger">Delete this production and its files</button></form>` : ''}</section>
  `, { refresh: busy ? 5 : 0 }));
});

productions.post('/radar/:id/adaptations/:n/develop', requireUser, (req, res) => {
  try {
    const id = production.develop(Number(req.params.id), Number(req.params.n), { mascot: req.body.mascot === '1', duration: Number(req.body.duration), userId: req.user.id });
    spawn(production.writeScript(id));
    res.redirect(`/productions/${id}`);
  } catch (e) { back(res, `/radar/${Number(req.params.id)}`, e.message, true); }
});

productions.post('/productions/:id/generate', requireUser, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (req.body.confirm !== '1') return back(res, `/productions/${id}`, 'Tick the box to approve the spend.', true);
  try {
    spawn(production.startGenerate(id, req.user.id));
    back(res, `/productions/${id}`, 'Started. The page updates by itself.');
  } catch (e) { back(res, `/productions/${id}`, e.message, true); }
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
    return res.download(file, `FeedMe-${p.id}-${slug}${o.kind === 'image' ? '-static' : ''}${path.extname(o.file)}`);
  }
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
  for (const p of all(`SELECT * FROM productions WHERE radar_item_id = ? AND kind = 'generate' ORDER BY id DESC`, itemId)) byN[p.adaptation] ??= p;
  return byN;
};
export const uploadsFor = itemId => all(`SELECT * FROM productions WHERE radar_item_id = ? AND kind = 'upload' ORDER BY id DESC`, itemId);
