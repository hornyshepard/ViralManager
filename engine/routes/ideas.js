// Ideas (Option B, 8 Oct 2026; lib/ideas.js): one idea is one Radar save and everything made from it.
// Phase 6 (M9, decided 9 Dec 2026, A12): one place for ideas and one page per idea. The list is Batches (/batches);
// /ideas sends there. The page of one idea is /units/:id (routes/units.js): it draws the parts below (the path, the next
// step, the remixes, the plans, the results and the Make it sheet), so /ideas/:id sends there, its tab as an anchor.
// /radar/:id stays the save's own page (the analysis, the parts, the chat), /productions/:id a piece's.
// Mounted by routes/units.js, so server.js is untouched.
import fs from 'node:fs';
import { Router } from 'express';
import { html, raw, chip, info, working } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { limit } from '../lib/ratelimit.js';
import { BRANDING } from '../lib/claude.js';
import * as ideas from '../lib/ideas.js';
import * as conceptProduction from '../lib/concept-production.js';
import * as shelf from '../lib/radar-archive.js';
import * as remix from '../lib/remix.js';
import * as originality from '../lib/originality.js';
import * as adapt from '../lib/adapt.js';
import { PLAN_USD } from '../lib/parts.js';
import { spawn } from '../lib/jobs.js';
import * as taste from '../lib/taste.js';
import { askWhy } from './taste.js';
import { canApprove } from '../lib/brand-request.js';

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

// ---------------------------------------------------------------- the list: Batches
// /ideas was the list of saves as ideas; Batches is the one list now (A12). The old address, query and all, lands there.
ideasRouter.get('/ideas', (req, res) => res.redirect(301, '/batches'));
// /ideas is the one address of the Ideas list (the team, 2 Nov 2026, Q4); the old /units keeps working, query and all.
ideasRouter.get('/units', (req, res) => res.redirect(301, `/ideas${req.url.slice('/units'.length)}`));

// The older saves in one click (lib/radar-archive.js: nothing is deleted). The list that drew the button left with
// /ideas (M9); a form still open in a tab keeps working and lands on Radar's archived saves, each with Restore.
// Archiving them is one no for the batch (lib/taste.js), named by the first ones; Restore takes it back.
ideasRouter.post('/ideas/archive-older', requireUser, (req, res) => {
  if (!canApprove(req)) return res.redirect('/radar?err=Only the brand\'s owner or an approver archives saves from here.');
  const rows = ideas.list().filter(r => r.older);
  const done = shelf.archive(rows.map(r => r.id), req.user.id);
  const names = rows.filter(r => done.includes(r.id)).map(r => r.title).filter(Boolean);
  const why = done.length ? taste.record({ kind: 'older_saves', refId: done[0], userId: req.user.id,
    what: `${done.length === 1 ? '1 older save' : `${done.length} older saves`}${names.length ? `: ${names.slice(0, 3).join(' / ')}${names.length > 3 ? ' …' : ''}` : ''}` }) : null;
  res.redirect(done.length ? askWhy(`/radar?archived=1&ok=${encodeURIComponent(done.length === 1 ? '1 save archived. Nothing was deleted.' : `${done.length} saves archived. Nothing was deleted.`)}`, why) : '/radar?ok=Nothing to archive.');
});
ideasRouter.post('/ideas/restore', requireUser, (req, res) => {
  const ids = String(req.body?.ids || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
  const done = shelf.restore(ids);
  if (done.length) taste.withdraw('older_saves', ids[0]);
  res.redirect(`/radar?ok=${encodeURIComponent(done.length === 1 ? '1 save is back.' : `${done.length} saves are back.`)}`);
});

// ---------------------------------------------------------------- one idea (drawn on /units/:id)
const fmtN = n => (n === null || n === undefined ? '–' : Number(n) >= 10000 ? `${(Number(n) / 1000).toFixed(1)}K` : Number(n).toLocaleString('en-GB'));

// ---------------------------------------------------------------- remixes (lib/remix.js)
// Three remixes on three axes, each with what it keeps from the trend, what is new, for whom and why now. "Use" writes
// its plan in the chat (it saves itself and shows under Plans); "Try again" writes three new ones from a note.
const usd = n => `about $${Number(n).toFixed(2)}`;

// How original it is (lib/originality.js, free): a chip, and the proof under it. A precedent to read, never a block.
const MORE = 6;
const freshChip = c => (c ? chip(originality.TONES[c.key], c.label) : '');
const proofList = c => html`${c.saves?.length ? html`<p class="fb-proof"><b>In the Radar:</b> ${c.saves.slice(0, MORE).map((s, k) => html`${k ? ', ' : ''}<a href="/radar/${s.id}">#${s.id}${s.author ? ` ${s.author}` : ''} · ${s.format}</a>`)}${c.saves.length > MORE ? ` and ${c.saves.length - MORE} more` : ''}.</p>` : ''}
  ${c.ads?.length ? html`<p class="fb-proof"><b>In the Ads library:</b> ${c.ads.slice(0, MORE).map(x => `${x.brand}, “${x.title}”`).join(' · ')}${c.ads.length > MORE ? ` and ${c.ads.length - MORE} more` : ''}.</p>` : ''}`;
const formatLine = f => html`<div class="fb-format">
  <p><span class="fb-sec">The trend's format</span> ${freshChip(f)} <span class="fb-sec">${f.brands.length ? `${f.brands.length === 1 ? '1 brand already uses it' : `${f.brands.length} brands already use it`}` : 'No brand in the Radar or the Ads library uses it yet'}.</span></p>
  ${f.brands.length ? html`<details class="fb-remix-why"><summary>Who uses it</summary><p class="fb-proof">${f.brands.slice(0, 12).join(', ')}${f.brands.length > 12 ? ', …' : ''}${f.categories.length ? html` <span class="fb-sec">(Ads library: ${f.categories.join(', ')})</span>` : ''}</p>${proofList(f)}</details>` : ''}</div>`;

function remixCard(d, s, x, k, { busy, plan }) {
  const used = s.used.some(u => u.k === k);
  const axis = remix.REMIX_AXES[x.axis]?.label || x.axis;
  const c = d.fresh?.remix.get(`${s.id}-${k}`) || null;
  return html`<li class="card fb-remix" id="remix-${s.id}-${k}">
    <p class="fb-chips">${chip(used ? 'ok' : '', used ? `${axis} · used` : axis)}${freshChip(c)}</p>
    <h3>${x.title}</h3>
    ${x.hook ? html`<p class="fb-remix-hook">“${x.hook}”</p>` : ''}
    <dl>
      <div><dt>Keeps</dt><dd>${x.keeps}</dd></div>
      <div><dt>New</dt><dd>${x.twist}</dd></div>
      ${x.for_whom ? html`<div><dt>For</dt><dd>${x.for_whom}</dd></div>` : ''}
      ${x.why_now ? html`<div><dt>Why now</dt><dd>${x.why_now}</dd></div>` : ''}
    </dl>
    ${x.avoids || x.from || c?.why.length ? html`<details class="fb-remix-why"><summary>How original it is</summary>
      ${(c?.why || []).map(w => html`<p>${w}</p>`)}${c ? proofList(c) : ''}
      ${x.avoids ? html`<p><b>Not:</b> ${x.avoids}</p>` : ''}${x.from ? html`<p><b>Built on:</b> ${x.from}</p>` : ''}</details>` : ''}
    <div class="fb-remix-act">${used ? (plan?.n !== null && plan?.n !== undefined ? html`<a class="button quiet" href="/units/${d.i.id}#plan-a${plan.n}">See its plan</a>`
      : html`<span class="fb-sec">${busy ? 'Vetto is writing its plan.' : html`Its plan is in <a href="/radar/${d.i.id}#chat">the chat</a>.`}</span>`)
      : html`<form method="post" action="/units/${d.i.id}/remix/${s.id}/use"><input type="hidden" name="k" value="${k}"><button type="submit" ${busy ? raw('disabled') : ''}>${c?.key === 'everyone' ? 'Use anyway' : 'Use'}</button></form>`}</div>
  </li>`;
}

const tryForm = d => html`<form method="post" action="/units/${d.i.id}/remix" class="fb-try">
  <label for="remix-note">Not quite? Say what to change</label>
  <textarea id="remix-note" name="note" rows="2" maxlength="${remix.NOTE_MAX}" placeholder="e.g. stranger; for people over 30; keep the second, change its hook"></textarea>
  <button type="submit">Try again · ${usd(remix.REMIX_USD)}</button></form>`;

const setView = (d, s, busy) => {
  const plans = remix.plansOf(s);
  return html`${s.note ? html`<p class="fb-sec fb-note">After your note: “${s.note}”</p>` : ''}
    <ol class="fb-remix-grid">${s.remixes.map((x, k) => remixCard(d, s, x, k, { busy, plan: plans.get(k) }))}</ol>`;
};

// `nextStarts`: the Next card above already holds the button that starts them, so this section does not repeat it.
function remixSection(d, { nextStarts = false } = {}) {
  const s = d.remix;
  const busy = d.i.chat_status === 'pending';
  const earlier = d.remixSets.slice(1).filter(x => x.status === 'done' && x.remixes.length);
  return html`<section class="fb-remixes" id="remix" aria-labelledby="h-remix">
    <div class="fb-sec-head"><h2 id="h-remix">Remixes ${info('remix', 'What is a remix?', "Each one keeps the trend's format, sound and layout, and changes one thing: the brand's story, an odd mix, or the audience. You pick one.")}</h2></div>
    ${d.fresh ? formatLine(d.fresh.format) : ''}
    ${!s && ideas.remixesComing(d.i) ? html`<div class="card fb-empty"><p>Three ways to make this trend ours, never a copy: the brand, an odd mix, the audience. They come by themselves once Vetto has read it.</p></div>`
    : !s ? html`<div class="card fb-empty"><p>Three ways to make this trend ours, never a copy: the brand, an odd mix, the audience.</p>
        ${nextStarts ? '' : html`<form method="post" action="/units/${d.i.id}/remix"><button type="submit">Remix it · ${usd(remix.REMIX_USD)}</button></form>`}</div>`
    : s.status === 'pending' ? html`<div class="card fb-wait">${working({ step: s.note ? 'writing 3 new remixes from your note' : 'writing 3 remixes', since: s.created_at, cost: remix.REMIX_USD })}</div>`
    : s.status === 'error' ? html`<div class="card fb-empty"><p>${s.error}</p>${nextStarts ? '' : tryForm(d)}</div>`
    : html`${setView(d, s, busy)}
      <p class="fb-sec">Use writes its plan (${usd(PLAN_USD)}); it saves itself and shows under Plans.${busy ? ' One plan at a time: Vetto is writing one now.' : ''}</p>
      ${tryForm(d)}`}
    ${earlier.length ? html`<details class="fb-earlier"><summary>Earlier remixes · ${earlier.length === 1 ? '1 set' : `${earlier.length} sets`}</summary>
      ${earlier.map(e => setView(d, e, busy))}</details>` : ''}
  </section>`;
}

function planTab(d, step = {}) {
  const goal = g => ({ TOFU: 'views', MOFU: 'shares', BOFU: 'downloads' }[g] || String(g || '').toLowerCase());
  const remixes = d.i.signal === 'study' ? '' : remixSection(d, { nextStarts: Boolean(step.post) });
  const head = remixes ? html`<div class="fb-sec-head"><h2>Plans</h2></div>` : '';
  const list = d.plans.length ? html`${head}<ul class="card fb-plans">${d.plans.map(p => html`<li id="plan-${p.key}">
      <div style="min-width:0"><h3 class="fb-clip2" title="${p.title}">${p.title}</h3>
        <p class="fb-meta">${[p.how && `Made with: ${p.how}`, p.goal && `Goal: ${goal(p.goal)}`, p.material ? `Needs: ${p.what}` : '', p.unsaved ? 'In the chat, not saved yet' : ''].filter(Boolean).join(' · ')}</p>
        ${p.fresh ? html`<p class="fb-plan-fresh">${freshChip(p.fresh)}${p.fresh.why.length ? html` <span class="fb-meta">${p.fresh.why.join(' ')}</span>` : ''}</p>` : ''}</div>
      <div class="acts">${p.made.length ? html`<span class="made" aria-label="Made from it: ${p.made.map(x => `#${x.id}`).join(', ')}">${p.made.slice(0, 4).map(x => {
          const piece = d.pieces.find(y => y.id === x.id);
          return piece ? html`<a href="/productions/${x.id}" title="#${x.id}">${pieceView(piece, { small: true, id: false })}</a>` : '';
        })}</span>` : ''}
        ${p.open && p.mid ? html`<a class="button" href="/units/${d.i.id}?make=${p.key}#make" data-open-make="${p.key}">Make it</a>`
        : html`<a class="button quiet" href="${p.href}">${p.open ? (p.material ? 'Upload' : 'Open') : 'Open'}</a>`}</div></li>`)}</ul>`
    : remixes ? html`${head}<p class="fb-sec">No plan yet. Use a remix, or <a href="/radar/${d.i.id}#parts">plan it part by part</a> yourself.</p>`
    : html`<div class="card fb-empty"><h3>No plan yet</h3><p>Give each of its four parts a direction, and Claude writes the plan.</p><a class="button" href="/radar/${d.i.id}#parts">Plan it part by part</a></div>`;
  const spins = d.oneLiners ? html`<p class="fb-sec" style="margin-top:var(--g2)">${d.oneLiners === 1 ? `1 ${ideas.ONE_LINER.one}` : `${d.oneLiners} ${ideas.ONE_LINER.many}`} from the analysis, not planned. <a href="/radar/${d.i.id}#adaptations">See them</a></p>` : '';
  // The plans come first once there are some: they are closer to a post than the remixes.
  const plans = html`<div>${list}${spins}</div>`;
  return html`<div class="fb-plan-tab">${d.plans.length ? html`${plans}${remixes}` : html`${remixes}${plans}`}</div>`;
}

// "Make another like this" on the piece that did best: the same plan again (free from the original video), else its
// plan's page, where the ways to make it are.
const again = (d, x) => {
  const plan = d.plans.find(p => p.n !== null && p.n === x.p.adaptation);
  return plan?.mid ? html`<a class="button" href="/units/${d.i.id}?make=${plan.key}#make" data-open-make="${plan.key}">Make another like this</a>`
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
      <input type="hidden" name="back" value="/units/${d.i.id}">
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

// The parts of one idea that /units/:id draws (M9): the save's poster and state, where it is, the one next step, the
// remixes and the plans, the results, and the Make it sheet. Null for a save that is not an idea (archived, or none).
export function ideaParts(req, id) {
  const d = ideas.idea(id);
  if (!d) return null;
  const step = ideas.nextFor(d, { admin: canApprove(req) });
  // The plan the sheet makes: the one the link asked for, else the next step's.
  const wanted = String(req.query.make || '');
  const plan = d.plans.find(p => p.key === wanted && p.mid) || step.make || d.plans.find(p => p.open && p.mid) || null;
  return {
    d,
    counts: { plans: d.plans.length, results: d.results.length },
    head: html`<div class="fb fb-idea">
    <div class="fb-hero">
      ${posterView(d.poster, { alt: '', small: true })}
      <p class="fb-row"><span class="tnum">#${d.i.id}</span><span>${d.source}</span>${pill(d)}</p>
    </div>
    <ol class="fb-path" aria-label="Where this idea is">${d.path.map(s => html`<li class="${s.state}" ${s.state === 'now' ? raw('aria-current="step"') : ''}>${s.state === 'done' ? html`<span class="sr-only">Done: </span>` : ''}${s.label}</li>`)}</ol>
    <section class="card fb-next" aria-labelledby="h-next">
      <div><p class="fb-eyebrow">Next</p><h2 id="h-next">${step.label}</h2><p>${step.why}</p></div>
      ${step.make ? html`<a class="button primary" href="/units/${d.i.id}?make=${step.make.key}#make" data-open-make="${step.make.key}">${step.button}</a>`
      : step.post ? html`<form method="post" action="${step.post}"><button class="primary" type="submit">${step.button}</button></form>`
      : html`<a class="button ${step.quiet ? '' : 'primary'}" href="${step.href}">${step.button}</a>`}
    </section></div>`,
    plans: html`<section class="fb fb-idea" id="plans" aria-label="Remixes and plans">${planTab(d, step)}</section>`,
    results: html`<section class="fb fb-idea" id="results" aria-labelledby="h-results"><div class="fb-sec-head"><h2 id="h-results">Results</h2></div>${resultsTab(d)}</section>`,
    sheet: plan ? html`${makeSheet(d, plan, req.user.id, Boolean(wanted))}${SHEET_JS}` : '',
    refresh: d.remix?.status === 'pending' || d.i.chat_status === 'pending' || (d.i.analysis_status === 'pending' && ideas.remixesComing(d.i)) ? 4 : 0,
  };
}

// The old page of one idea: its tab becomes the section of /units/:id (A12). The sheet, the flash and the "Why?" travel.
const SECTION_OF = { original: 'original', plan: 'plans', pieces: 'pieces', ads: 'ads', results: 'results' };
ideasRouter.get('/ideas/:id', (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const q = new URLSearchParams();
  for (const k of ['make', 'ok', 'err', 'why']) if (req.query[k]) q.set(k, String(req.query[k]));
  const part = req.query.make ? 'make' : SECTION_OF[req.query.tab] || '';
  res.redirect(301, `/units/${req.params.id}${q.size ? `?${q}` : ''}${part ? `#${part}` : ''}`);
});

// "Remix it" and "Try again" (lib/remix.js): one Claude call each, in the background; the page refreshes until the
// set is written. The account Make it would suggest goes with it, for the audience remix. The old /ideas/:id/remix
// addresses take the same posts, for a page still open from before M9.
const remixLimit = limit({ name: 'remix', max: 30, windowMs: 60 * 60 * 1000, message: 'Too many remixes this hour. Try again later.' });
const backToRemix = (res, id, msg, bad = false) => res.redirect(`/units/${id}${msg ? `?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}` : ''}#remix`);
// "Try again" after a set is a no to that set (lib/taste.js): its note ("Not quite? Say what to change") is the why;
// without one, the page asks "Why? (optional)".
ideasRouter.post(['/units/:id/remix', '/ideas/:id/remix'], requireUser, remixLimit, (req, res) => {
  const id = Number(req.params.id);
  try {
    const account = ideas.accountsToday(req.user.id).find(r => r.suggested)?.account || null;
    const before = remix.latest(id);
    spawn(remix.write(remix.start(id, req.user.id, { note: req.body?.note, accountId: account?.id })));
    const titles = before?.status === 'done' ? before.remixes.map(x => x.title).filter(Boolean) : [];
    const note = String(req.body?.note ?? '').trim();
    const why = titles.length ? taste.record({ kind: 'remix', refId: id, userId: req.user.id, what: titles.join(' / '), reason: note }) : null;
    if (why && !note) return res.redirect(askWhy(`/units/${id}#remix`, why));
    backToRemix(res, id);
  } catch (e) { backToRemix(res, id, e.message, true); }
});

// "Use": the remix becomes the team's message in the chat, and Claude writes its plan (it saves itself).
ideasRouter.post(['/units/:id/remix/:set/use', '/ideas/:id/remix/:set/use'], requireUser, remixLimit, (req, res) => {
  const id = Number(req.params.id);
  try {
    remix.use(id, Number(req.params.set), req.body?.k, req.user.id);
    spawn(adapt.answer(id));
    backToRemix(res, id, 'Vetto is writing its plan. It shows under Plans and saves itself.');
  } catch (e) { backToRemix(res, id, e.message, true); }
});

