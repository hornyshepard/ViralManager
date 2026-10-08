// Ideas (Option B, 8 Oct 2026; lib/ideas.js): the saves as ideas, each with a poster, one state chip and a stage
// filter. A card opens the unit page (/units/:id) for now; the idea's own page comes next. /units shows this list
// too, so old links and the menu keep working.
// Mounted by routes/units.js, so server.js is untouched.
import fs from 'node:fs';
import { Router } from 'express';
import { html, raw, page, flash } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as ideas from '../lib/ideas.js';
import * as conceptProduction from '../lib/concept-production.js';
import * as shelf from '../lib/radar-archive.js';

export const ideasRouter = Router();

// This page's styles (public/ideas.css), versioned by the file's own time, so a change shows on the next reload.
const CSS_FILE = new URL('../public/ideas.css', import.meta.url);
export const ideasCss = () => {
  let v = '0';
  try { v = fs.statSync(CSS_FILE).mtimeMs.toString(36).replace('.', ''); } catch { /* no file: the page still works */ }
  return raw(`<link rel="stylesheet" href="/static/ideas.css?v=${v}">`);
};

// One drawn set, 24 px grid, stroke only.
const PATHS = {
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  back: '<path d="M15 18l-6-6 6-6"/>', chev: '<path d="M9 6l6 6-6 6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>', alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.01"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8V20h3.2l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', note: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5V8M12 16v1.5"/>',
};
export const icon = (name, small = false) => raw(`<svg class="fb-ico${small ? ' s16' : ''}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || ''}</svg>`);

// A save's poster (lib/ideas.js posterOf), or a quiet tile with no words when there is none (no grey "No frame yet").
export const posterView = (p, { alt = '', id = null, small = false } = {}) => html`<span class="fb-frame${p ? '' : ' none'}${small ? ' sm' : ''}">${p
  ? html`<img class="${p.cell ? 'cell' : 'full'}" src="${p.src}" alt="${alt}" loading="lazy" decoding="async">` : icon('film')}${id ? html`<span class="fb-id">#${id}</span>` : ''}</span>`;
const pill = s => html`<span class="pill ${s.tone || ''}">${s.label}</span>`;

// ---------------------------------------------------------------- Ideas
const card = r => html`<li><a class="fb-card" href="/units/${r.id}">
  ${posterView(r.poster, { id: r.id })}
  <span class="fb-card-title fb-clip2" title="${r.title}">${r.title}</span>
  ${pill(r)}
  <span class="fb-src fb-clip" title="${r.source}">${r.source}</span></a></li>`;

const EMPTY = {
  active: ['Nothing here yet', 'Save a video to the Radar: every idea starts from a save.', '/radar?add=1', 'Save a video'],
  footage: ['Nothing needs footage', 'When a plan asks the team to film or send something, it shows here.', '/ideas', 'All ideas'],
  approve: ['Nothing to approve', 'A piece that costs money waits here for a yes.', '/ideas', 'All ideas'],
  ready: ['Nothing ready', 'Made pieces show here until they are posted.', '/ideas', 'All ideas'],
  posted: ['Nothing posted yet', 'When a piece is posted, its idea moves here.', '/to-post', 'Open the queue'],
};

function ideasPage(req, res) {
  const rows = ideas.list();
  const filter = ideas.FILTERS.some(([k]) => k === req.query.show) ? req.query.show : 'active';
  const counts = ideas.filterCounts(rows);
  const list = ideas.shown(rows, filter);
  const older = filter === 'active' ? rows.filter(r => r.older) : [];
  const showOld = req.query.older === '1';
  const admin = req.user.role === 'admin';
  const undo = String(req.query.undo || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
  const concepts = filter === 'active' ? conceptProduction.conceptUnits() : [];
  const e = EMPTY[filter];
  const href = k => (k === 'active' ? '/ideas' : `/ideas?show=${k}`);
  res.send(page(req, 'Ideas', html`${ideasCss()}<div class="fb fb-ideas">
    ${flash(req)}
    ${undo.length ? html`<div class="card fb-undo" role="status"><span>${undo.length === 1 ? '1 save' : `${undo.length} saves`} archived. Nothing was deleted.</span>
      <form method="post" action="/ideas/restore"><input type="hidden" name="ids" value="${undo.join(',')}"><button>Undo</button></form></div>` : ''}
    <header class="fb-head"><div class="fb-title"><h1>Ideas</h1>
      <button class="fb-i" type="button" popovertarget="tip-ideas" aria-label="What is an idea here?">i</button></div>
      <p class="fb-lede">Every save and what we made from it.</p></header>
    <nav class="fb-seg" aria-label="Show">${ideas.FILTERS.map(([k, label]) => html`<a href="${href(k)}" ${k === filter ? raw('aria-current="page"') : ''}>${label} <span class="n">${counts[k]}</span></a>`)}</nav>
    ${list.length ? html`<ul class="fb-grid" id="ideas">${list.map(card)}</ul>`
    : html`<div class="card fb-empty" role="status"><h3>${e[0]}</h3><p>${e[1]}</p><a class="button" href="${e[2]}">${e[3]}</a></div>`}
    ${older.length && !showOld ? html`<section class="card fb-older" aria-label="Older saves">
      <div class="fb-stack" aria-hidden="true">${older.slice(0, 3).map(r => posterView(r.poster, { small: true }))}</div>
      <div><b>${older.length === 1 ? '1 older save' : `${older.length} older saves`}</b><span class="fb-sec">Never planned, saved over ${ideas.OLDER_DAYS} days ago. Archived saves come back any time.</span></div>
      <div class="acts"><a class="button quiet" href="/ideas?older=1#older">Show</a>
        ${admin ? html`<form method="post" action="/ideas/archive-older"><button>Archive ${older.length}</button></form>` : ''}</div></section>` : ''}
    ${older.length && showOld ? html`<section id="older" aria-labelledby="h-older"><div class="fb-group-head"><h2 id="h-older">Older saves <span class="fb-count">${older.length}</span></h2>
      <a class="button quiet" href="/ideas">Hide</a></div><ul class="fb-grid">${older.map(card)}</ul>
      ${admin ? html`<form method="post" action="/ideas/archive-older" style="margin-top:var(--g3)"><button>Archive these ${older.length}</button></form>` : ''}</section>` : ''}
    ${concepts.length ? html`<details class="fb-tests"><summary>From the tests · ${concepts.length}</summary>
      <ul>${concepts.map(c => html`<li><a href="/units/c${c.id}">${String(c.hook || '').split('\n')[0] || `Concept #${c.id}`}</a> <span class="fb-meta">sprint ${c.sprint} · ${c.pieces === 1 ? '1 piece' : `${c.pieces} pieces`}</span></li>`)}</ul></details>` : ''}
  </div>
  <div popover id="tip-ideas" class="fb-tip">One idea is one saved video and everything made from it: the plan, the pieces, the ads, the results. The last worked on first.</div>`));
}
ideasRouter.get(['/ideas', '/units'], requireUser, ideasPage);

// The older saves in one click, with Undo on the next page (lib/radar-archive.js: nothing is deleted).
ideasRouter.post('/ideas/archive-older', requireUser, (req, res) => {
  if (req.user.role !== 'admin') return res.redirect('/ideas?err=Only Dumitru archives saves from here.');
  const ids = ideas.list().filter(r => r.older).map(r => r.id);
  const done = shelf.archive(ids, req.user.id);
  res.redirect(done.length ? `/ideas?undo=${done.join(',')}` : '/ideas?ok=Nothing to archive.');
});
ideasRouter.post('/ideas/restore', requireUser, (req, res) => {
  const ids = String(req.body?.ids || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
  const done = shelf.restore(ids);
  res.redirect(`/ideas?ok=${encodeURIComponent(done.length === 1 ? '1 save is back.' : `${done.length} saves are back.`)}`);
});
