// Studio: the cover of a carousel (lib/cover-drafts.js) and the finals (lib/finals.js). A round paints four drafts; the person
// picks one on a bar that stays at the bottom, and only then sees the scores and whether the checker would have picked it.
// Paid, so only an admin with their own login; the spend cap speaks for itself (SpendCapError's message).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { brandFileForRead } from '../lib/brand-files.js';
import { one, json } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { html, raw, page, pageHead, flash } from '../lib/html.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import { requireRole } from '../lib/brand-request.js';
import * as production from '../lib/production.js';
import * as carousel from '../lib/carousel.js';
import * as drafts from '../lib/cover-drafts.js';
import * as finals from '../lib/finals.js';
import { LABEL } from '../lib/hard-rules.js';
import { look as lookNamed, pieceLook, fontFaceCss, paintCss } from '../lib/text-looks.js';

export const carouselCovers = Router();
const NOTE_MAX = 200;
const version = f => { try { return fs.statSync(fileURLToPath(new URL(`../public/${f}`, import.meta.url))).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
const usd = x => `$${Number(x).toFixed(2)}`;
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

// The rules a draft broke, in words; a draft with no check says why it has none.
const brokenOf = d => {
  const check = json(d.check_json, null);
  const labels = (check?.results || []).filter(r => !r.passed).map(r => LABEL[r.rule] || r.rule);
  return labels.length ? labels : [d.note || 'It could not be made'];
};
const scoresOf = d => Object.entries(json(d.scores, {}) || {}).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(' · ');

// One draft: its picture with slide 1's words on it. A draft that broke a rule or failed has its labels and no radio.
function draftCard(p, d, { show, locked, picked, paint }) {
  const usable = d.passed === 1 && d.file;
  const text = carousel.slidesOf(p)[0]?.text || '';
  return html`<li class="cover-draft" ${show ? raw(`data-score="${d.score ?? ''}"`) : ''}>
    <label class="cover-card ${usable ? '' : 'failed'}">
      ${usable ? html`<input type="radio" name="draft" value="${d.id}" ${locked ? raw('disabled') : ''} ${picked === d.id ? raw('checked') : ''} aria-label="Draft ${d.idx + 1}">` : ''}
      <span class="cover-pic">${d.file ? html`<img src="/productions/${p.id}/covers/${d.id}/picture" alt="Draft ${d.idx + 1}" loading="lazy">` : ''}
        ${d.file && text ? html`<span class="cover-text" style="${paint}">${text}</span>` : ''}</span>
      <span class="small"><b>Draft ${d.idx + 1}</b>${d.why ? html` · ${d.why}` : ''}</span>
      ${usable ? '' : html`<span class="small bad-text">${brokenOf(d).join(' · ')}</span>`}
      ${show && usable ? html`<span class="small muted">${d.score === null || d.score === undefined ? 'not scored' : `${d.score} out of 10`}${scoresOf(d) ? html` · ${scoresOf(d)}` : ''}</span>` : ''}
    </label></li>`;
}

// The card on the editor, before the slides: the draft button, the newest round with its pick bar, the earlier rounds,
// the redraft box, and after the pick the checker's line and the finals button.
export function coversView(p) {
  return html`<link rel="stylesheet" href="/static/covers.css?v=${version('covers.css')}">${coversCard(p)}`;
}
function coversCard(p) {
  const r = drafts.roundsOf(p.id);
  const show = drafts.revealed(p);
  const price = usd(drafts.estimate());
  if (!r.newest && !r.running) {
    return html`<section class="card stack" id="covers"><h2>Cover</h2>
      <p class="small muted">Vetto paints four covers in the look of this carousel. You pick one, then the other slides follow its style.</p>
      <form method="post" action="/productions/${p.id}/covers/draft" class="stack">
        <button>Draft 4 covers (about ${price})</button></form></section>`;
  }
  const painted = r.current.length;
  const usable = r.current.filter(d => d.passed === 1 && d.file);
  const locked = show || r.running;
  const missing = r.running ? 'Drafts are being painted' : show ? '' : usable.length ? 'Pick a draft' : 'No draft to pick';
  const chosen = show ? r.current.find(d => d.id === p.cover_draft_id) : null;
  const checker = show ? r.current.find(d => d.id === p.cover_checker_id) : null;
  const left = finals.estimate(p);
  // Slide 1's words in the carousel's look: its face, colour and outline (the same paint the drawn slides use).
  const part = lookNamed(pieceLook(p)).slide;
  const paint = paintCss(part, 16);
  const face = raw(`<style>${fontFaceCss([part.face], f => `/static/fonts/${f.name}`)}</style>`);
  return html`<section class="card stack" id="covers">${face}<div class="card-head"><h2>Cover</h2>
      <span class="small muted">Round ${r.newest || 1}${r.running ? ` · ${painted} of ${drafts.DRAFTS_PER_ROUND} painted` : ''}</span></div>
    ${r.running ? html`<p class="small warn-text" role="status"><b>Painting drafts:</b> the page updates by itself.</p>` : ''}
    <form method="post" action="/productions/${p.id}/covers/pick" class="stack" data-pick>
      <ul class="plain cover-grid">${r.current.map(d => draftCard(p, d, { show, locked, picked: p.cover_draft_id, paint }))}</ul>
      <div class="pickbar" data-pickbar>
        <span class="small" data-chosen>${chosen ? `Chosen: draft ${chosen.idx + 1}` : 'No draft chosen'}</span>
        <input name="why" maxlength="200" placeholder="Why this one? (optional)" aria-label="Why this one? (optional)" value="${p.cover_why || ''}" ${locked ? raw('disabled') : ''}>
        <span class="small muted" data-missing>${missing}</span>
        <button class="primary" data-use ${missing || show ? raw('disabled') : ''}>${show ? 'Cover picked' : 'Use this cover'}</button>
      </div></form>
    ${show ? html`<div class="stack">
      <p class="small" id="cover-checker">${checker ? (checker.id === p.cover_draft_id ? "Vetto's checker picked the same draft" : `Vetto's checker would have picked draft ${checker.idx + 1}`) : "Vetto's checker found no draft that kept every rule"}</p>
      ${finals.running(p.id) ? html`<p class="small warn-text" role="status"><b>Painting the other slides:</b> the page updates by itself.</p>` : ''}
      <form method="post" action="/productions/${p.id}/finals"><button ${finals.running(p.id) ? raw('disabled') : ''}>Paint the other slides in this style (up to about ${usd(left)})</button></form></div>` : ''}
    ${r.redraftsLeft > 0 && !r.running ? html`<form method="post" action="/productions/${p.id}/covers/draft" class="stack">
      <label>Not these? Say what to change <input name="note" maxlength="${NOTE_MAX}" placeholder="e.g. warmer light, fewer objects"></label>
      <div class="form-actions"><button>Ask for new drafts</button> <span class="small muted">about ${price} · ${r.redraftsLeft} left</span></div></form>` : ''}
    ${r.earlier.length ? html`<details><summary class="small">Earlier rounds (${r.earlier.length} drafts)</summary>
      <ul class="plain cover-grid">${r.earlier.map(d => draftCard(p, { ...d, why: `round ${d.round}` }, { show, locked: true, picked: null, paint }))}</ul></details>` : ''}
    <script>
      for (const f of document.querySelectorAll('form[data-pick]')) f.addEventListener('change', e => {
        if (e.target.name !== 'draft') return;
        f.querySelector('[data-chosen]').textContent = 'Chosen: ' + e.target.getAttribute('aria-label').toLowerCase();
        f.querySelector('[data-missing]').textContent = '';
        f.querySelector('[data-use]').disabled = false;
      });
    </script>
  </section>`;
}

// 'Check before posting: …' next to the status pill, or nothing.
export const checkChip = p => {
  const line = finals.flagOf(p);
  return line ? html`<span class="chip bad-text">${line}</span>` : '';
};

// ---------------------------------------------------------------- actions
const carouselOf = id => { const p = production.get(id); return p?.kind === 'carousel' ? p : null; };
const paid = [requireUser, requireRole('owner'), requireOwnLogin];

carouselCovers.post('/productions/:id/covers/draft', ...paid, (req, res) => {
  const id = Number(req.params.id);
  const to = `/productions/${id}#covers`;
  try {
    const started = drafts.startRound(id, { note: String(req.body.note || '').trim().slice(0, NOTE_MAX), userId: req.user.id });
    back(res, to, `Painting round ${started.round}. The page updates by itself.`);
  } catch (e) { back(res, to, e.message, true); }
});

// The pick is free, so any signed-in person. A refusal is a 400 with its own message.
carouselCovers.post('/productions/:id/covers/pick', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    const got = drafts.pick(id, req.body.draft, { userId: req.user.id, why: req.body.why });
    back(res, `/productions/${id}#covers`, `Cover picked: draft ${got.draft.idx + 1}.`);
  } catch (e) {
    res.status(400).send(page(req, 'Cover', html`
      ${pageHead({ back: [`/productions/${id}#covers`, 'The carousel'], title: 'This cover was not picked' })}
      <div class="flash bad" role="alert">${e.message}</div>`));
  }
});

carouselCovers.post('/productions/:id/finals', ...paid, (req, res) => {
  const id = Number(req.params.id);
  const to = `/productions/${id}#covers`;
  try {
    finals.start(id, { userId: req.user.id });
    back(res, to, 'Painting the other slides. The page updates by itself.');
  } catch (e) { back(res, to, e.message, true); }
});

// A draft's picture, for the brand's own people.
carouselCovers.get('/productions/:id/covers/:draft/picture', requireUser, (req, res) => {
  const p = carouselOf(req.params.id);
  const d = p && one('SELECT file FROM cover_drafts WHERE id = ? AND production_id = ? AND brand_id = ?', Number(req.params.draft), p.id, B());
  const file = d?.file && brandFileForRead('uploads', path.basename(d.file), p.brand_id);
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});
