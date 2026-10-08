// Ideas (Option B, 8 Oct 2026; lib/ideas.js): the saves as ideas, each with a poster, one state chip and a stage
// filter; one page per idea with its path, its next step and the tabs Original · Plan · Pieces · Ads · Results.
// The old pages stay where they were: /units/:id (the whole unit, with the ads), /radar/:id (the analysis, the parts,
// the chat), /productions/:id (a piece). /units shows this list too, so old links and the menu keep working.
// Mounted by routes/units.js, so server.js is untouched.
import fs from 'node:fs';
import { Router } from 'express';
import { html, raw, page, flash } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { BRANDING } from '../lib/claude.js';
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
// A piece's picture: its frame at 1 s (the video, never played here), its first image, or the quiet tile.
export const pieceView = (x, { small = false, id = true } = {}) => html`<span class="fb-frame${x.video === null && x.image === null ? ' none' : ''}${small ? ' sm' : ''}">${
  x.video !== null ? html`<video src="/productions/${x.id}/file/${x.video}#t=1" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>`
  : x.image !== null ? html`<img src="/productions/${x.id}/file/${x.image}" alt="" loading="lazy" decoding="async">` : icon('film')}${id ? html`<span class="fb-id">#${x.id}</span>` : ''}</span>`;
const pill = s => html`<span class="pill ${s.tone || ''}">${s.label}</span>`;

// ---------------------------------------------------------------- Ideas
const card = r => html`<li><a class="fb-card" href="/ideas/${r.id}">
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

// ---------------------------------------------------------------- one idea
const TABS = [['original', 'Original'], ['plan', 'Plan'], ['pieces', 'Pieces'], ['ads', 'Ads'], ['results', 'Results']];
// It opens on the tab of the step it is on.
const TAB_OF = { saved: 'original', planned: 'original', made: 'plan', posted: 'pieces', results: 'results' };
const fmtN = n => (n === null || n === undefined ? '–' : Number(n) >= 10000 ? `${(Number(n) / 1000).toFixed(1)}K` : Number(n).toLocaleString('en-GB'));

function originalTab(d) {
  const a = d.a;
  const pack = d.pack && !d.pack.failed ? d.pack : null;
  const meta = [pack?.duration ? `${Math.round(pack.duration * 10) / 10} s` : '', pack?.cuts !== null && pack?.cuts !== undefined ? (pack.cuts === 1 ? '1 cut' : `${pack.cuts} cuts`) : '',
    pack?.speech ? 'speech' : pack?.music ? 'music' : ''].filter(Boolean);
  const scenes = Array.isArray(a.structure) ? a.structure : [];
  return html`<div class="fb-orig">
    ${posterView(d.poster, { alt: `The original: ${d.title}` })}
    <div>
      ${a.video_summary ? html`<p class="fb-sum">${a.video_summary}</p>` : html`<p class="fb-sec">${d.i.analysis_status === 'pending' ? 'Vetto is reading it.' : 'Not read yet.'}</p>`}
      <p class="fb-meta-row">${meta.length ? `${meta.join(' · ')} · ` : ''}<a href="${d.i.url}" target="_blank" rel="noopener noreferrer">Open the original</a></p>
      ${scenes.length ? html`<h3 style="margin-bottom:var(--g1)">Scenes</h3><ol class="fb-scenes">${scenes.map(s => html`<li><span>${s.t || ''}</span><span>${s.block ? html`<b>${s.block}</b> ` : ''}${s.what || ''}</span></li>`)}</ol>` : ''}
      <p class="fb-sec" style="margin-top:var(--g3)">The whole analysis, its four parts and the chat are on <a href="/radar/${d.i.id}">the save's page</a>.</p>
    </div></div>`;
}

function planTab(d) {
  const goal = g => ({ TOFU: 'views', MOFU: 'shares', BOFU: 'downloads' }[g] || String(g || '').toLowerCase());
  return html`${d.plans.length ? html`<ul class="card fb-plans">${d.plans.map(p => html`<li id="plan-${p.key}">
      <div style="min-width:0"><h3 class="fb-clip2" title="${p.title}">${p.title}</h3>
        <p class="fb-meta">${[p.how && `Made with: ${p.how}`, p.goal && `Goal: ${goal(p.goal)}`, p.material ? `Needs: ${p.what}` : '', p.unsaved ? 'In the chat, not saved yet' : ''].filter(Boolean).join(' · ')}</p></div>
      <div class="acts">${p.made.length ? html`<span class="made" aria-label="Made from it: ${p.made.map(x => `#${x.id}`).join(', ')}">${p.made.slice(0, 4).map(x => {
          const piece = d.pieces.find(y => y.id === x.id);
          return piece ? html`<a href="/productions/${x.id}" title="#${x.id}">${pieceView(piece, { small: true, id: false })}</a>` : '';
        })}</span>` : ''}
        ${p.open && p.mid ? html`<a class="button" href="/ideas/${d.i.id}?tab=plan&make=${p.key}#make" data-open-make="${p.key}">Make it</a>`
        : html`<a class="button quiet" href="${p.href}">${p.open ? (p.material ? 'Upload' : 'Open') : 'Open'}</a>`}</div></li>`)}</ul>`
    : html`<div class="card fb-empty"><h3>No plan yet</h3><p>Give each of its four parts a direction, and Claude writes the plan.</p><a class="button" href="/radar/${d.i.id}#parts">Plan it part by part</a></div>`}
    ${d.oneLiners ? html`<p class="fb-sec" style="margin-top:var(--g2)">${d.oneLiners === 1 ? `1 ${ideas.ONE_LINER.one}` : `${d.oneLiners} ${ideas.ONE_LINER.many}`} from the analysis, not planned. <a href="/radar/${d.i.id}#adaptations">See them</a></p>` : ''}`;
}

function piecesTab(d) {
  if (!d.pieces.length) return html`<div class="card fb-empty"><h3>Nothing made yet</h3><p>A piece shows here from the moment it is made, with its account and its settings.</p></div>`;
  // One link per piece (one Tab stop), the whole card: picture, title, chip, account, settings.
  return html`<ul class="fb-pieces">${d.pieces.map(x => html`<li><a class="fb-piece" href="/productions/${x.id}">
    ${pieceView(x)}
    <span class="fb-piece-title fb-clip2" title="${x.title}">${x.shortTitle || x.title}</span>
    ${x.variantOf ? html`<span class="fb-set fb-clip" title="${x.variantOf}">${x.variantOf}</span>` : ''}
    ${pill(x.state)}
    ${x.account ? html`<span class="fb-acct"><span class="fb-av" aria-hidden="true">${x.account.name.slice(0, 1).toUpperCase()}</span>${x.account.name}</span>` : ''}
    <span class="fb-set">${x.settings}</span></a></li>`)}</ul>`;
}

function adsTab(d) {
  return d.adSets ? html`<div class="card fb-empty"><h3>${d.adSets === 1 ? '1 set of ad suggestions' : `${d.adSets} sets of ad suggestions`}</h3>
      <p>The ads, their test plan and what was made from them stay on the unit page.</p><a class="button" href="/units/${d.i.id}#ads">Open the ads</a></div>`
    : html`<div class="card fb-empty"><h3>No ads yet</h3><p>Any ready piece can become an ad. The suggestions are written on the unit page; the cost shows before you start.</p>
      <a class="button" href="/units/${d.i.id}#ads">Open the ads</a></div>`;
}

// "Make another like this" on the piece that did best: the same plan again (free from the original video), else its
// plan's page, where the ways to make it are.
const again = (d, x) => {
  const plan = d.plans.find(p => p.n !== null && p.n === x.p.adaptation);
  return plan?.mid ? html`<a class="button" href="/ideas/${d.i.id}?tab=results&make=${plan.key}#make" data-open-make="${plan.key}">Make another like this</a>`
    : html`<a class="button" href="${plan?.href || `/radar/${d.i.id}#chat`}">Make another like this</a>`;
};

function resultsTab(d) {
  if (!d.results.length) return html`<div class="card fb-empty"><h3>No results yet</h3><p>Views and shares show here once a piece is posted and has numbers. Account numbers are typed in the evening.</p><a class="button" href="/to-post/tonight">Tonight's numbers</a></div>`;
  const best = d.results.filter(x => x.numbers).sort((x, y) => (y.numbers.views || 0) - (x.numbers.views || 0))[0];
  return html`<ul class="fb-results">${d.results.map(x => html`<li class="card fb-result">
    <a href="/productions/${x.id}">${pieceView(x, { small: true, id: false })}</a>
    <div style="min-width:0"><a class="fb-clip2" href="/productions/${x.id}"><b>#${x.id}</b> ${x.title}</a>
      <p class="fb-meta">${x.account ? x.account.name : 'No account'}</p>
      ${x.numbers ? html`<dl><div><dt>Views</dt><dd>${fmtN(x.numbers.views)}</dd></div><div><dt>Likes</dt><dd>${fmtN(x.numbers.likes)}</dd></div><div><dt>Shares</dt><dd>${fmtN(x.numbers.shares)}</dd></div></dl>`
      : html`<p class="fb-sec">No numbers yet.</p>`}</div>
    ${x === best ? again(d, x) : html`<span></span>`}</li>`)}</ul>`;
}

// "Make it" for a plan built on the original video: the account first (each with today's pace and what it starts
// with), then the branding. It posts to the chat's make (routes/radar.js), which comes back here. Free.
function makeSheet(d, plan, userId, open) {
  const accts = ideas.accountsToday(userId);
  const pick = accts.find(r => r.suggested);
  return html`<dialog class="fb-sheet" id="make" data-plan="${plan.key}" aria-labelledby="h-make" ${open ? raw('open') : ''}>
    <form method="post" action="/radar/${d.i.id}/chat/${plan.mid}/make">
      <input type="hidden" name="back" value="/ideas/${d.i.id}">
      <header><div><h2 id="h-make">Make it</h2><p class="fb-clip2" title="${plan.title}">Plan: ${plan.title}</p></div>
        <button class="fb-x" type="button" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="body">
        ${accts.length ? html`<fieldset class="fb-opts"><legend>For the account</legend>
          ${accts.map(r => html`<input type="radio" name="account" value="${r.account.id}" id="mk-${r.account.id}" ${r === pick ? raw('checked') : ''}><label for="mk-${r.account.id}">
            <span class="fb-av" aria-hidden="true">${r.account.name.slice(0, 1).toUpperCase()}</span>
            <span style="min-width:0"><b>${r.account.name}</b><small class="${r.short ? 'short' : ''}">${r.target ? `${r.today} of ${r.target} posted today` : `${r.today} posted today`}${r.waiting ? ` · ${r.waiting} waiting` : ''}${r.short ? ` · ${r.short} short` : ''}</small>
              <small>Starts with: ${r.starts}</small></span>
            ${r.suggested ? html`<span class="pill tint">Suggested</span>` : html`<span></span>`}</label>`)}
          <input type="radio" name="account" value="" id="mk-none" ${pick ? '' : raw('checked')}><label for="mk-none"><span class="fb-av" aria-hidden="true">–</span><span><b>No account yet</b><small>Pick one later, in To post.</small></span><span></span></label>
        </fieldset>` : html`<p class="fb-sec">No account yet: the piece is made without one. Accounts are added on <a href="/to-post/accounts">To post → Accounts</a>.</p>`}
        <label class="fb-field">Branding <select name="branding"><option value="">${accts.length ? 'As the account' : 'As usual'}</option>
          ${Object.entries(BRANDING).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
      </div>
      <footer><span class="fb-sec">Free · made on the laptop</span><span class="acts"><button class="quiet" type="button" data-close>Cancel</button><button class="primary">Make it</button></span></footer>
    </form></dialog>`;
}

// Opens and closes the sheet without leaving the page; without JS, the links render it open (?make=).
const SHEET_JS = raw(`<script>(()=>{const d=document.getElementById('make');if(!d)return;
document.addEventListener('click',e=>{const o=e.target.closest('[data-open-make]');if(o&&d.showModal&&o.dataset.openMake===d.dataset.plan){e.preventDefault();if(d.open)d.close();d.showModal();d.querySelector('input:checked,select')?.focus();}
if(e.target.closest('#make [data-close]')){e.preventDefault();d.close();}});
d.addEventListener('click',e=>{if(e.target===d)d.close();});
if(d.hasAttribute('open')&&d.showModal){d.close();d.showModal();d.querySelector('input:checked,select')?.focus();}})();</script>`);

ideasRouter.get('/ideas/:id', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const d = ideas.idea(req.params.id);
  if (!d) return next();
  const admin = req.user.role === 'admin';
  const step = ideas.nextFor(d, { admin });
  const now = d.path.find(s => s.state === 'now');
  const tab = TABS.some(([k]) => k === req.query.tab) ? req.query.tab : TAB_OF[now?.key || 'results'];
  const counts = { plan: d.plans.length, pieces: d.pieces.length, ads: d.adSets, results: d.results.length };
  // The plan the sheet makes: the one the link asked for, else the next step's.
  const wanted = String(req.query.make || '');
  const plan = d.plans.find(p => p.key === wanted && p.mid) || step.make || d.plans.find(p => p.open && p.mid) || null;
  const body = { original: originalTab, plan: planTab, pieces: piecesTab, ads: adsTab, results: resultsTab }[tab](d);
  res.send(page(req, `${d.title} · Ideas`, html`${ideasCss()}<div class="fb fb-idea">
    ${flash(req)}
    <a class="fb-back" href="/ideas">${icon('back', true)}Ideas</a>
    <div class="fb-hero">
      ${posterView(d.poster, { alt: '', small: true })}
      <div style="min-width:0"><h1>${d.title}</h1>
        <p class="fb-row"><span class="tnum">#${d.i.id}</span><span>${d.source}</span>${pill(d)}</p></div>
    </div>
    <ol class="fb-path" aria-label="Where this idea is">${d.path.map(s => html`<li class="${s.state}" ${s.state === 'now' ? raw('aria-current="step"') : ''}>${s.state === 'done' ? html`<span class="sr-only">Done: </span>` : ''}${s.label}</li>`)}</ol>
    <section class="card fb-next" aria-labelledby="h-next">
      <div><p class="fb-eyebrow">Next</p><h2 id="h-next">${step.label}</h2><p>${step.why}</p></div>
      ${step.make ? html`<a class="button primary" href="/ideas/${d.i.id}?tab=${tab}&make=${step.make.key}#make" data-open-make="${step.make.key}">${step.button}</a>`
      : html`<a class="button ${step.quiet ? '' : 'primary'}" href="${step.href}">${step.button}</a>`}
    </section>
    <nav class="fb-tabs" aria-label="This idea">${TABS.map(([k, label]) => html`<a href="/ideas/${d.i.id}?tab=${k}" ${k === tab ? raw('aria-current="page"') : ''}>${label}${counts[k] !== undefined ? html`<span class="n">${counts[k]}</span>` : ''}</a>`)}</nav>
    <section aria-label="${TABS.find(([k]) => k === tab)[1]}">${body}</section>
    ${plan ? makeSheet(d, plan, req.user.id, Boolean(wanted)) : ''}
  </div>${plan ? SHEET_JS : ''}`));
});

