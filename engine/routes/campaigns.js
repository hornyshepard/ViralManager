// The campaign room (lib/campaigns.js, 26 Oct 2026): a campaign grows a posted piece the team says worked into several
// channels, in 8 fixed steps, one card each. Vetto proposes a step when a person clicks (its rough cost on the button),
// people edit it, approve it or say no; Gate 1 (the brief) and Gate 2 (the route) are approved by an owner or an editor, and
// the other can veto later (Reopen). Every no asks "Why? (optional)" after it (lib/taste.js, routes/taste.js).
// - /campaigns: the list, under Posting (a campaign is built on posts that worked; the menu keeps its five places);
// - /campaigns/new: pick a post, or paste its link and its numbers (they land in the results log, lib/results-log.js);
// - /campaigns/:id: the 8 cards; the channels' Make it hands the campaign's words to the producers that exist;
// - /campaigns/:id/export: one page, for a deck for the brand.
// "Make a campaign from this" on Posting → Posted opens /campaigns/new?piece=<id>.
import fs from 'node:fs';
import { Router } from 'express';
import { html, raw, page, pageHead, flash, chip, info, stepBar, working, localTime, errorText, tabs, STAGE_TABS } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { config, modes } from '../lib/config.js';
import { all } from '../lib/db.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { faceOf, lookOf } from '../lib/brandbook.js';
import { money } from '../lib/market.js';
import { limit } from '../lib/ratelimit.js';
import { spawn } from '../lib/jobs.js';
import * as campaigns from '../lib/campaigns.js';
import * as audit from '../lib/audit-log.js';
import * as kb from '../lib/knowledge.js';
import * as posted from '../lib/posted.js';
import * as social from '../lib/social-accounts.js';
import * as resultsLog from '../lib/results-log.js';
import * as production from '../lib/production.js';
import * as ideas from '../lib/ideas.js';
import * as reframe from '../lib/reframe.js';
import * as adVideo from '../lib/ad-video.js';
import * as statics from '../lib/statics.js';
import * as remix from '../lib/remix.js';
import * as drops from '../lib/drops.js';
import { askWhy } from './taste.js';
import { pieceView, posterView, ideasCss } from './ideas.js';

export const campaignsRouter = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
// This room's styles (public/campaigns.css), versioned by the file's own time, so a change shows on the next reload.
const CSS_FILE = new URL('../public/campaigns.css', import.meta.url);
const css = () => {
  let v = '0';
  try { v = fs.statSync(CSS_FILE).mtimeMs.toString(36).replace('.', ''); } catch { /* no file: the page still works */ }
  return raw(`<link rel="stylesheet" href="/static/campaigns.css?v=${v}">${ideasCss()}`);
};
// The pages of Posting, with Campaigns last: a campaign is built on what was posted and worked.
export const TABS = [['/to-post', 'To post'], ['/to-post/posted', 'Posted'], ['/to-post/tonight', 'Numbers'], ['/campaigns', 'Campaigns']];
const SHORT = ['Proof', 'Objective', 'Insight', 'Strategy', 'Brief', 'Idea', 'Channels', 'Measure'];
const usd = n => `$${Number(n || 0).toFixed(2)}`;
const costText = step => {
  const e = campaigns.estimate(step);
  return modes.claude === 'demo' ? 'demo, free' : e.low === e.high ? `about ${usd(e.high)}` : `about ${usd(e.low)}–${usd(e.high).slice(1)}`;
};
const names = () => new Map(all('SELECT id, name FROM users').map(u => [u.id, u.name]));
const dayLabel = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '–');
const proposeLimit = limit({ name: 'campaign', max: 40, windowMs: 60 * 60 * 1000, message: 'Too many proposals this hour. Try again later.' });

// A piece as the room shows it: its picture (or its save's), its words, where it was posted and its numbers.
function pieceBlock(x, { compact = false } = {}) {
  const pic = ideas.mediaOf(x.p);
  const hasPic = pic.video !== null || pic.image !== null;
  const save = x.save ? ideas.posterOf(x.save) : null;
  return html`<div class="cg-piece${compact ? ' compact' : ''}">
    <a class="cg-pic" href="/productions/${x.p.id}" aria-label="Open #${x.p.id}">${hasPic || !save ? pieceView(pic, { small: compact }) : posterView(save, { id: x.p.id, small: compact })}</a>
    <div class="cg-piece-main">
      <p class="cg-hook">“${x.hook}”</p>
      ${x.posts.map(t => html`<p class="meta">${[t.account?.name, posted.PLATFORMS[t.platform], t.posted_at ? localTime(t.posted_at) : ''].filter(Boolean).join(' · ')}${t.url ? html` · <a href="${t.url}" target="_blank" rel="noopener noreferrer">Open post</a>` : ''}</p>
        <p class="cg-numbers tnum">${campaigns.numbersText(t.numbers)}</p>`)}
      ${compact ? '' : html`${x.format ? html`<p class="meta">Format: ${x.format}${x.save ? html` · from <a href="/ideas/${x.save.id}">save #${x.save.id}</a>` : ''}</p>` : x.save ? html`<p class="meta">From <a href="/ideas/${x.save.id}">save #${x.save.id}</a></p>` : ''}
      ${x.worked ? html`<p class="cg-worked">${chip('ok', 'It worked')}${x.worked.parts.map(p => html`<span class="pill">${p}</span>`)}<span class="meta">${names().get(x.worked.user_id) || ''}${x.worked.created_at ? `, ${localTime(x.worked.created_at)}` : ''}</span></p>
        ${x.worked.note ? html`<p class="cg-quote">${x.worked.note}</p>` : ''}${x.worked.comments ? html`<details class="cg-more"><summary>Comments people left</summary><p class="cg-quote">${x.worked.comments}</p></details>` : ''}` : ''}`}
    </div></div>`;
}

// ---------------------------------------------------------------- the list
campaignsRouter.get('/campaigns', requireUser, (req, res) => {
  const archived = req.query.archived === '1';
  const rows = campaigns.list({ archived });
  const shelved = archived ? 0 : campaigns.list({ archived: true }).length;
  const posts = rows.length || archived ? [] : campaigns.candidates({ limit: 4 });
  const card = c => html`<li><a class="card cg-card" href="/campaigns/${c.id}">
    <span class="cg-card-head"><b>${c.name}</b>${chip(c.phase.tone, c.phase.label)}</span>
    ${c.lead ? html`<span class="meta">From #${c.lead.p.id} “${c.lead.hook}”${c.lead.posts[0] ? ` · ${campaigns.numbersText(c.lead.posts[0].numbers)}` : ''}</span>` : ''}
    ${stepBar(SHORT, c.current, `Steps of ${c.name}`)}
    <span class="meta">${campaigns.spent(c.id) > 0 ? `${usd(campaigns.spent(c.id))} spent · ` : ''}updated ${localTime(c.updated_at)}</span></a></li>`;
  res.send(page(req, 'Campaigns', html`${flash(req)}${css()}
    ${pageHead({ title: archived ? 'Archived campaigns' : 'Campaigns', back: archived ? ['/campaigns', 'Campaigns'] : null,
    actions: archived ? '' : html`<a class="button primary" href="/campaigns/new">New campaign</a>`,
    lead: html`A campaign grows a post that worked into several channels, in 8 fixed steps. ${info('campaigns', 'What is a campaign here?', 'Content is many fast posts. A campaign is rarer: it starts from a post you mark as working, and Vetto proposes each step for you to edit, approve or turn down.')}` })}
    ${archived ? '' : tabs(STAGE_TABS, req.path)}
    ${rows.length ? html`<ul class="cg-list">${rows.map(card)}</ul>`
    : html`<div class="empty"><p><b>${archived ? 'Nothing archived.' : 'No campaign yet.'}</b></p>${archived ? '' : html`<p>A campaign starts from a posted piece that worked: pick it, or paste its link and its numbers.</p>
      <a class="button" href="/campaigns/new">Start from a post</a>`}</div>`}
    ${posts.length ? html`<section class="card cg-section"><h2>Posted lately, the best share rate first</h2><p class="meta">The numbers are what was typed or pulled. Only you say what worked.</p>
      <ul class="cg-cands">${posts.map(x => html`<li><span><b>#${x.production_id}</b> ${x.title || 'Untitled'}<span class="meta"> · ${posted.metricsText(x.numbers)}</span></span>
        <a class="button small" href="/campaigns/new?piece=${x.production_id}">Start from this</a></li>`)}</ul></section>` : ''}
    ${shelved ? html`<p class="meta"><a href="/campaigns?archived=1">Archived · ${shelved}</a></p>` : ''}`));
});

// ---------------------------------------------------------------- a new campaign
function newPage(req, { values = {}, error = '' } = {}) {
  const v = k => (values[k] === undefined || values[k] === null ? '' : String(values[k]));
  const cands = campaigns.candidates();
  const chosen = v('piece') || (req.query.piece ? String(Number(req.query.piece)) : '');
  const extra = chosen && chosen !== 'link' && !cands.some(x => String(x.production_id) === chosen) && campaigns.isPosted(chosen) ? production.get(chosen) : null;
  const pasting = chosen === 'link' || (!cands.length && !extra) || Boolean(v('url'));
  const accs = social.list();
  const parts = [].concat(values.parts || []);
  const option = (id, title, sub, numbers, w) => html`<label class="cg-option"><input type="radio" name="piece" value="${id}" ${String(id) === chosen ? raw('checked') : ''}>
    <span><b>#${id} ${title || 'Untitled'}</b><span class="meta">${sub}</span><span class="cg-numbers tnum">${numbers}</span>${w ? chip('ok', 'Marked as working') : ''}</span></label>`;
  return page(req, 'New campaign', html`${css()}
    ${pageHead({ back: ['/campaigns', 'Campaigns'], title: 'New campaign', lead: 'A campaign starts from a post that worked. Pick it, or paste its link and its numbers. Vetto never picks the winner: you do.' })}
    ${error ? html`<div class="flash bad" role="alert">${errorText(error)} Nothing was started.</div>` : ''}
    <form method="post" action="/campaigns" class="card cg-new">
      <fieldset><legend><span class="cg-n">1</span> The post that worked</legend>
        ${cands.length || extra ? html`<div class="cg-options" role="radiogroup" aria-label="The post">
          ${extra ? option(extra.id, extra.title, 'posted', campaigns.numbersText(campaigns.postsOf(extra.id)[0]?.numbers), campaigns.worked(extra.id)) : ''}
          ${cands.map(x => option(x.production_id, x.title, [social.get(x.account_id)?.name, posted.PLATFORMS[x.platform], localTime(x.posted_at)].filter(Boolean).join(' · '), campaigns.numbersText(x.known), x.worked))}
          <label class="cg-option"><input type="radio" name="piece" value="link" ${pasting ? raw('checked') : ''}><span><b>Another post</b><span class="meta">Paste its link below</span></span></label></div>` : html`<input type="hidden" name="piece" value="link">`}
        <details class="cg-paste" ${pasting ? raw('open') : ''}><summary>${cands.length ? 'Paste another post' : 'Paste the post'} <span class="muted">its link and its numbers</span></summary>
          <div class="grid-form">
            <label class="span2">Link <input name="url" inputmode="url" maxlength="500" value="${v('url')}" placeholder="https://www.tiktok.com/@…/video/… or instagram.com/reel/…"></label>
            ${accs.length ? html`<label>Account <select name="account"><option value="">From the link</option>${accs.map(a => html`<option value="${a.id}" ${String(a.id) === v('account') ? raw('selected') : ''}>${a.name}</option>`)}</select></label>` : ''}
            <label>Posted on <input type="date" name="day" value="${v('day')}"></label>
            <label class="span2">Hook <input name="hook" maxlength="150" value="${v('hook')}" placeholder="The first words, on screen or said"></label>
            <label>Format <input name="format" maxlength="60" list="cg-formats" value="${v('format')}" placeholder="e.g. POV, skit, meme"><datalist id="cg-formats">${resultsLog.formats().map(f => html`<option value="${f}"></option>`)}</datalist></label>
            <label>From a save <select name="save"><option value="">–</option>${resultsLog.saves().map(s => html`<option value="${s.id}" ${String(s.id) === v('save') ? raw('selected') : ''}>#${s.id} ${s.author_name || s.title || 'Radar save'}</option>`)}</select></label>
          </div>
          <div class="grid-form metrics">${Object.entries(posted.NUMBERS).map(([k, label]) => html`<label>${label}<input name="${k}" inputmode="numeric" maxlength="12" value="${v(k)}"></label>`)}</div>
          <p class="meta">The post goes to the results log, like one added on Numbers. Empty is not 0.</p>
        </details>
      </fieldset>
      <fieldset><legend><span class="cg-n">2</span> Why it worked</legend>
        <label class="check"><input type="checkbox" name="worked" value="1" required ${values.worked ? raw('checked') : ''}> <span><b>It worked.</b> We say so, by hand: Vetto does not pick winners.</span></label>
        <p class="cg-label">What worked <span class="muted">(tick what you think; Vetto reads the evidence)</span></p>
        <div class="chips cg-parts">${campaigns.PARTS.map(p => html`<label class="chip"><input type="checkbox" name="parts" value="${p}" ${parts.includes(p) ? raw('checked') : ''}> ${p}</label>`)}</div>
        <label><span>In your words <span class="muted">(optional)</span></span><textarea name="note" rows="2" maxlength="400" placeholder="e.g. people tagged their flatmates; the line got repeated in the comments">${v('note')}</textarea></label>
        <label><span>Comments people left <span class="muted">(optional, paste the best few)</span></span><textarea name="said" rows="3" maxlength="1500">${v('said')}</textarea></label>
      </fieldset>
      <fieldset><legend><span class="cg-n">3</span> Its name</legend>
        <label><span>Name <span class="muted">(optional)</span></span><input name="name" maxlength="80" value="${v('name')}" placeholder="e.g. Dinner, decided"></label>
      </fieldset>
      <div class="form-actions"><button class="primary">Start the campaign</button></div>
    </form>`);
}
campaignsRouter.get('/campaigns/new', requireUser, (req, res) => res.send(newPage(req)));

campaignsRouter.post('/campaigns', requireUser, async (req, res) => {
  const b = req.body || {};
  try {
    const id = await campaigns.start(b, { userId: req.user.id });
    back(res, `/campaigns/${id}#step-proof`, 'Next: propose step 1, the proof.');
  } catch (e) { res.status(400).send(newPage(req, { values: b, error: e.message })); }
});

// ---------------------------------------------------------------- one campaign
const valueView = (f, v, market) => (f.type === 'lines' ? (v?.length ? html`<ul class="cg-lines">${v.map(x => html`<li>${x}</li>`)}</ul>` : '–')
  : f.type === 'number' ? (v === null || v === undefined || v === '' ? '–' : money(Number(v), market))
    : f.type === 'date' ? dayLabel(v) : (v === null || v === undefined || v === '' ? '–' : String(v)));
const dl = (fields, data, market) => html`<dl class="dl cg-dl">${fields.map(f => html`<dt>${f.label}</dt><dd>${valueView(f, campaigns.getPath(data, f.path), market)}</dd>`)}</dl>`;

function fieldInput(f, v) {
  if (f.type === 'long') return html`<label class="span2">${f.label}<textarea name="${f.path}" rows="3" maxlength="800">${v ?? ''}</textarea></label>`;
  if (f.type === 'lines') return html`<label class="span2"><span>${f.label} <span class="muted">(one per line)</span></span><textarea name="${f.path}" rows="4">${(v || []).join('\n')}</textarea></label>`;
  if (f.type === 'number') return html`<label>${f.label}<input name="${f.path}" inputmode="numeric" maxlength="8" value="${v ?? ''}"></label>`;
  if (f.type === 'date') return html`<label>${f.label}<input type="date" name="${f.path}" value="${v || ''}"></label>`;
  if (f.type === 'select') return html`<label>${f.label}<select name="${f.path}">${f.options.map(o => html`<option value="${o}" ${o === v ? raw('selected') : ''}>${o || '–'}</option>`)}</select></label>`;
  return html`<label class="span2">${f.label}<input name="${f.path}" maxlength="200" value="${v ?? ''}"></label>`;
}
// The edit form, grouped by slot or by route where the step has them.
const groupOf = path => /^(?:slots|per_slot|budget|routes)\.(\w+)/.exec(path)?.[1] ?? '';
const groupName = (step, g) => (step === 'idea' ? `Route ${campaigns.ROUTE_NAMES[Number(g)] || g}` : campaigns.slotOf(g)?.label || 'The plan');
function editForm(c, key, s) {
  const fields = campaigns.fieldsOf(key, s.data);
  const groups = Map.groupBy(fields, f => groupOf(f.path));
  return html`<details class="cg-more cg-edit"><summary>Edit</summary>
    <form method="post" action="/campaigns/${c.id}/steps/${key}/edit">
      ${[...groups].map(([g, fs]) => html`${groups.size > 1 ? html`<p class="cg-label">${g === '' ? 'The plan' : groupName(key, g)}</p>` : ''}
        <div class="grid-form">${fs.map(f => fieldInput(f, campaigns.getPath(s.data, f.path)))}</div>`)}
      <div class="form-actions"><button>Save the changes</button></div></form></details>`;
}
const proposeForm = (c, key, brand, { primary = false, again = false } = {}) => html`<form method="post" action="/campaigns/${c.id}/steps/${key}/propose" class="cg-propose">
  <label><span>${again ? 'What should change?' : 'Anything Vetto should know?'} <span class="muted">(optional)</span></span>
    <textarea name="note" rows="2" maxlength="${campaigns.NOTE_MAX}" placeholder="${again ? 'e.g. shorter; for people over 30; leave the voucher out' : `e.g. ${money(100, brand.market)} at most; ${brand.market.place} only; it must be ready by Friday`}"></textarea></label>
  <button class="${primary ? 'primary' : ''}">${again ? 'Propose again' : 'Propose'} · ${costText(key)}</button></form>`;
const tiny = (action, label, { cls = 'quiet small', confirm = '' } = {}) => html`<form method="post" action="${action}" class="cg-inline"${confirm ? raw(` onsubmit="return confirm('${confirm}')"`) : ''}><button class="${cls}">${label}</button></form>`;

function notesView(s) {
  const cited = s.kb_refs || [];
  const offered = (s.kb_offered || []).filter(id => !cited.includes(id));
  if (!cited.length && !offered.length) return '';
  const row = id => { const n = kb.note(id); return html`<li><b>${id}</b> ${n?.title || ''}</li>`; };
  return html`<details class="cg-more cg-notes"><summary>ADC notes · ${cited.length} used${offered.length ? `, ${offered.length} more offered` : ''}</summary>
    ${cited.length ? html`<ul class="cg-note-list">${cited.map(row)}</ul>` : html`<p class="meta">None cited for this card.</p>`}
    ${offered.length ? html`<p class="cg-label">Also offered</p><ul class="cg-note-list muted">${offered.map(row)}</ul>` : ''}</details>`;
}

// ---------------------------------------------------------------- the idea: the routes and every idea with its scores
function ideaView(c, s, ctx) {
  const d = s.data;
  const approved = campaigns.isApproved(s);
  const score = x => (x ? html`<td class="tnum">${x.strategy}</td><td class="tnum">${x.stands_out}</td><td class="tnum">${x.brand}</td><td>${x.group_chat ? 'yes' : 'no'}</td><td class="tnum">${x.feasible}</td><td>${x.note}</td>` : html`<td colspan="6" class="muted">not scored</td>`);
  return html`<ol class="cg-routes">${(d.routes || []).map((r, k) => html`<li class="cg-route${d.chosen === k ? ' on' : ''}${r.killed ? ' killed' : ''}" id="route-${k}">
      <p class="cg-route-name">Route ${campaigns.ROUTE_NAMES[k]} ${d.chosen === k ? chip('ok', 'Chosen') : r.killed ? chip('', 'Killed') : ''}</p>
      <h3>${r.title}</h3>
      ${r.line ? html`<p class="cg-line">“${r.line}”</p>` : ''}
      <p>${r.idea}</p>
      <dl class="dl cg-dl"><dt>Extends the winner</dt><dd>${r.extends || '–'}</dd><dt>Why it should work</dt><dd>${r.why || '–'}</dd><dt>Risk</dt><dd>${r.risk || '–'}</dd>
        ${r.from?.length ? html`<dt>Built on</dt><dd>${r.from.map(n => `idea ${n}`).join(', ')}</dd>` : ''}</dl>
      ${approved ? '' : r.killed ? tiny(`/campaigns/${c.id}/routes/${k}/revive`, 'Bring it back')
    : html`<div class="cg-acts"><form method="post" action="/campaigns/${c.id}/steps/idea/approve" class="cg-inline"><input type="hidden" name="route" value="${k}"><button>Pick this route</button></form>
        ${tiny(`/campaigns/${c.id}/routes/${k}/kill`, 'Kill it')}</div>`}
    </li>`)}</ol>
    ${d.ideas?.length ? html`<details class="cg-more"><summary>All ${d.ideas.length} ideas, with the critic's scores</summary>
      <p class="meta">Scores from 1 to 5: serves the strategy, stands out, tied to the brand (the grids of IDE-023); the group chat test; feasible for the two of you.</p>
      <div class="table-wrap"><table class="tbl cg-scores"><thead><tr><th>#</th><th>Lens</th><th>Idea</th><th>Strategy</th><th>Stands out</th><th>Brand</th><th>Group chat</th><th>Feasible</th><th>Note</th></tr></thead>
      <tbody>${d.ideas.map((x, i) => html`<tr><td class="tnum">${i + 1}</td><td>${x.lens}</td><td><b>${x.title}</b> ${x.idea}</td>${score(x.score)}</tr>`)}</tbody></table></div></details>` : ''}`;
}

// ---------------------------------------------------------------- the channels: the slots and their Make it
function makeView(c, st, slot, lead, brand) {
  const w = campaigns.wordsFor(st, slot.key);
  const p = lead?.p;
  if (slot.key === 'ads') {
    return html`<div class="cg-make">${p && reframe.can(p) ? html`<form method="post" action="/campaigns/${c.id}/make/ads" class="cg-inline"><button>Make the video ad · free</button></form>` : ''}
      ${p?.radar_item_id ? html`<a class="button" href="/units/${p.radar_item_id}#ads">Suggest paid ads for its save</a>` : ''}
      ${p && !reframe.can(p) && !p.radar_item_id ? html`<p class="meta">The winner has no video in Vetto. <a href="/footage">Drop its footage</a> to make the ad from it.</p>` : ''}
      <p class="meta">Its words: “${w.message}” Nothing is published or paid here.</p></div>`;
  }
  if (slot.key === 'organic') {
    const url = lead?.posts.find(t => t.url)?.url;
    return html`<div class="cg-make">${lead?.save ? html`<form method="post" action="/campaigns/${c.id}/make/organic" class="cg-inline"><button>Remix its save for the series · about ${usd(remix.REMIX_USD)}</button></form>`
      : html`<a class="button" href="/radar?add=1${url ? `&url=${encodeURIComponent(url)}` : ''}">Save the post on the Radar</a><p class="meta">Then its remixes start the series.</p>`}
      <p class="meta">The series keeps: “${w.message}”.</p></div>`;
  }
  if (slot.key === 'statics') {
    return html`<div class="cg-make"><form method="post" action="/campaigns/${c.id}/make/statics" class="cg-inline"><button>Make the static · free</button></form>
      <p class="meta">A still of the winner with “${w.line || w.message}”; you pick the layouts and sizes, then draw.</p></div>`;
  }
  if (slot.key === 'merch') {
    const list = campaigns.dropsOf(c.id);
    return html`<div class="cg-make">${list.map(d => html`<p class="cg-drop">${chip(d.status === 'live' ? 'ok' : '', d.status === 'live' ? 'Live' : 'Stopped')}<span><b>${d.product}: “${d.headline}”</b> · ${d.n} ${d.n === 1 ? 'reservation' : 'reservations'}</span>
        <span class="meta">${config.baseUrl}/d/${d.slug}?utm=c${c.id} · code ${d.unlock_code || 'none'}</span></p>`)}
      <details class="cg-more" ${list.length ? '' : raw('open')}><summary>${list.length ? 'Another drop' : 'Make the drop page'}</summary>
      <form method="post" action="/campaigns/${c.id}/make/merch" class="grid-form">
        <label>Product <select name="product">${drops.PRODUCTS.map(x => html`<option ${x === w.product ? raw('selected') : ''}>${x}</option>`)}</select></label>
        <label>Sizes <input name="sizes" value="S,M,L,XL" maxlength="40"></label>
        <label class="span2">The line on it <input name="headline" required maxlength="140" value="${w.line}"></label>
        <label class="span2">The code from the ${brand.core.name} app <input name="code" required maxlength="24" autocomplete="off" autocapitalize="characters" placeholder="e.g. PLZDROP"></label>
        ${faceOf(brand) ? html`<label class="check span2"><input type="checkbox" name="logo" value="1"> <span>Show the ${brand.core.name} logo (the ${lookOf(brand).logo?.noun || 'logo'}) on the page</span></label>` : ''}
        <div class="form-actions span2"><button>Publish the drop page</button></div></form>
      <p class="meta">People reserve with the code the ${brand.core.name} app shows, so the drop needs the app. No money is taken.</p></details></div>`;
  }
  return html`<p class="meta">Making this channel is not built yet.</p>`;
}
function channelsView(c, st, s, ctx) {
  const d = s.data || {};
  const live = campaigns.isApproved(s);
  return html`<ul class="cg-slots">${campaigns.SLOTS.map(slot => {
    const x = d.slots?.[slot.key] || {};
    const skipped = c.skipped[slot.key];
    const fields = campaigns.fieldsOf('channels', d).filter(f => f.path.startsWith(`slots.${slot.key}.`)).map(f => ({ ...f, label: f.label.replace(/^.*: /, '') }));
    return html`<li class="cg-slot${skipped ? ' skipped' : ''}" id="slot-${slot.key}">
      <div class="cg-slot-head"><h3>${slot.label}</h3>${skipped ? chip('', 'Skipped') : x.owner ? chip('', x.owner) : ''}<span class="meta">${slot.sub}</span></div>
      ${skipped ? html`<div class="cg-acts"><span class="meta">Skipped by ${ctx.names.get(skipped.by) || 'the team'}.</span>${tiny(`/campaigns/${c.id}/slots/${slot.key}/unskip`, 'Bring it back')}</div>`
      : html`${s.data ? dl(fields, d, ctx.brand.market) : ''}
        ${live ? makeView(c, st, slot, ctx.lead, ctx.brand) : ''}
        ${c.archived_at ? '' : tiny(`/campaigns/${c.id}/slots/${slot.key}/skip`, 'Skip this channel')}`}
    </li>`;
  })}</ul>`;
}

// ---------------------------------------------------------------- measurement: per slot, the timeline, the links
function measurementView(c, s, market) {
  const d = s.data;
  const live = campaigns.SLOTS.filter(x => !c.skipped[x.key]);
  const list = campaigns.dropsOf(c.id);
  const cts = social.list().filter(a => a.ct);
  return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Channel</th><th>KPI</th><th>Target</th><th>How it is tracked</th><th>Budget</th></tr></thead>
    <tbody>${live.map(x => { const r = d.per_slot?.[x.key] || {}; const b = d.budget?.[x.key]; return html`<tr><td>${x.label}</td><td>${r.kpi || '–'}</td><td>${r.target || '–'}</td><td>${r.tracking || '–'}</td><td class="tnum">${b === null || b === undefined ? '–' : money(b, market, { grouping: false })}</td></tr>`; })}</tbody></table></div>
    <dl class="dl cg-dl"><dt>Timeline</dt><dd>${d.timeline?.length ? html`<ul class="cg-lines">${d.timeline.map(t => html`<li>${t}</li>`)}</ul>` : '–'}</dd><dt>Debrief</dt><dd>${dayLabel(d.debrief)}</dd></dl>
    <p class="cg-label">Tracked links</p>
    <ul class="cg-lines">${list.map(x => html`<li>Drop “${x.headline}”: <code>${config.baseUrl}/d/${x.slug}?utm=c${c.id}</code> (${x.n} reserved)</li>`)}
      ${cts.map(a => html`<li>${a.name}: App Store code <code>ct=${a.ct}</code></li>`)}
      ${list.length || cts.length ? '' : html`<li class="muted">None yet: the drop page and the accounts' App Store codes show here.</li>`}</ul>`;
}

// ---------------------------------------------------------------- one step's card
function stepCard(c, st, key, ctx) {
  const meta = campaigns.stepOf(key);
  const i = campaigns.STEP_KEYS.indexOf(key);
  const s = st[key];
  const approved = campaigns.isApproved(s);
  const blocked = campaigns.cannotPropose(c, key, st);
  const isCurrent = i === ctx.current;
  const prev = i > 0 ? campaigns.stepOf(campaigns.STEP_KEYS[i - 1]) : null;
  const state = s.status === 'pending' ? chip('tint', 'Vetto is writing') : approved ? chip('ok', meta.gate ? `Gate ${meta.gate} passed` : 'Approved')
    : s.status === 'rejected' ? chip('bad', 'Turned down') : s.status === 'error' ? chip('bad', 'Stopped') : s.data ? chip(meta.gate ? 'warn' : '', meta.gate ? `Gate ${meta.gate} waits` : 'To approve') : '';
  const has = Boolean(s.data);
  const special = key === 'idea' && has ? ideaView(c, s, ctx) : key === 'channels' ? channelsView(c, st, s, ctx) : key === 'measurement' && has ? measurementView(c, s, ctx.brand.market) : has ? dl(campaigns.fieldsOf(key, s.data), s.data, ctx.brand.market) : '';
  const approver = ctx.names.get(s.approved_by);
  const editable = has && !approved && s.status !== 'pending' && !c.archived_at;
  return html`<li class="card cg-step${isCurrent ? ' now' : ''}${approved ? ' done' : ''}" id="step-${key}">
    <div class="cg-step-head"><span class="cg-n" aria-hidden="true">${i + 1}</span><h2>${meta.label}</h2>${state}</div>
    <p class="meta cg-lead">${meta.lead}</p>
    ${key === 'proof' ? html`<div class="cg-proof">${ctx.pieces.map(x => pieceBlock(x))}</div>` : ''}
    ${s.status === 'error' ? html`<div class="flash bad" role="alert">${errorText(s.error || 'It stopped.')}</div>` : ''}
    ${s.status === 'pending' ? working({ step: `writing the ${meta.label.toLowerCase()}`, since: s.updated_at, cost: campaigns.estimate(key).high }) : ''}
    ${has && key === 'proof' ? html`<p class="cg-label">What Vetto reads in it</p>` : ''}
    ${special}
    ${has && s.risk ? html`<p class="cg-risk">${chip('warn', 'Risk')} ${s.risk}</p>` : ''}
    ${has ? notesView(s) : ''}
    ${has ? html`<p class="meta">${[s.mode === 'demo' && 'Demo answer', s.edited_by && `edited by ${ctx.names.get(s.edited_by) || 'the team'}`, s.cost_usd > 0 && `cost ${usd(s.cost_usd)}`, s.note && `your note: “${s.note}”`].filter(Boolean).join(' · ')}</p>` : ''}
    <div class="cg-foot">
      ${approved ? html`<p class="meta">${meta.gate ? `Gate ${meta.gate} approved` : 'Approved'} by ${approver || 'the team'}, ${localTime(s.approved_at)}.</p>
        ${c.archived_at ? '' : tiny(`/campaigns/${c.id}/steps/${key}/reopen`, meta.gate && s.approved_by !== ctx.user.id ? 'Veto: reopen' : 'Reopen')}`
      : s.status === 'pending' ? ''
      : !has && blocked ? html`<p class="meta">${prev && !campaigns.isApproved(st[prev.key]) ? `After step ${i}, ${prev.label}.` : blocked}</p>`
      : !has ? proposeForm(c, key, ctx.brand, { primary: isCurrent })
      : html`<div class="cg-acts">${key === 'idea' ? '' : html`<form method="post" action="/campaigns/${c.id}/steps/${key}/approve" class="cg-inline"><button class="${isCurrent && s.status !== 'rejected' ? 'primary' : ''}" ${s.status === 'rejected' ? raw('disabled') : ''}>${meta.gate ? `Approve the brief (Gate ${meta.gate})` : 'Approve'}</button></form>`}
          ${key === 'brief' && s.status !== 'rejected' ? tiny(`/campaigns/${c.id}/brief/reject`, 'Not this brief') : ''}</div>
        ${key === 'idea' ? html`<p class="meta">Gate 2: pick one route; an owner or an editor. Kill the ones you would not run.</p>` : ''}
        ${editable ? editForm(c, key, s) : ''}
        ${blocked ? '' : html`<details class="cg-more"><summary>Propose again</summary>${proposeForm(c, key, ctx.brand, { again: true })}</details>`}`}
    </div>
  </li>`;
}

function madeView(c) {
  const list = campaigns.madeOf(c);
  if (!list.length) return '';
  const row = m => (m.drop ? html`<li>${campaigns.slotOf(m.slot)?.label}: drop <b>${m.drop.product}: “${m.drop.headline}”</b> · ${m.drop.n} reserved</li>`
    : m.remix ? html`<li>${campaigns.slotOf(m.slot)?.label}: <a href="/ideas/${m.remix.radar_item_id}?tab=plan#remix">remixes of save #${m.remix.radar_item_id}</a> · ${m.remix.status === 'pending' ? 'being written' : m.remix.status}</li>`
      : html`<li>${campaigns.slotOf(m.slot)?.label}: <a href="/productions/${m.piece.id}">#${m.piece.id} ${m.piece.title || 'Untitled'}</a>
        ${m.posted ? html` · posted · <a href="/campaigns/new?piece=${m.piece.id}">Worked? Start the next campaign from it</a>` : ` · ${m.piece.status === 'done' ? 'ready to post' : m.piece.status}`}</li>`);
  return html`<section class="card cg-section" id="made"><h2>Made from this campaign</h2><ul class="cg-lines">${list.map(row)}</ul>
    <p class="meta">Its results become the proof of the next campaign: once a piece is posted and you say it worked, start from it.</p></section>`;
}

function campaignPage(req, c) {
  const st = campaigns.steps(c.id);
  const ctx = { user: req.user, brand: brandCtx(), names: names(), current: campaigns.currentIndex(st), pieces: campaigns.proofPieces(c) };
  ctx.lead = ctx.pieces[0] || null;
  const phase = campaigns.phaseOf(st);
  const pending = Object.values(st).some(s => s.status === 'pending') || campaigns.madeOf(c).some(m => m.remix?.status === 'pending');
  const spent = campaigns.spent(c.id);
  return page(req, c.name, html`${flash(req)}${css()}
    ${pageHead({ back: ['/campaigns', 'Campaigns'], title: c.name, pill: chip(phase.tone, c.archived_at ? 'Archived' : phase.label),
    actions: html`<a class="button" href="/campaigns/${c.id}/export">One-pager</a>`,
    lead: html`Built on ${ctx.lead ? html`#${ctx.lead.p.id} “${ctx.lead.hook}”` : 'a post that worked'}. Vetto proposes each step; you edit, approve or say no.${spent > 0 ? ` Spent so far: ${usd(spent)}.` : ''}` })}
    ${stepBar(SHORT, ctx.current, 'The 8 steps')}
    <ol class="cg-steps">${campaigns.STEP_KEYS.map(k => stepCard(c, st, k, ctx))}</ol>
    ${madeView(c)}
    <details class="cg-more cg-settings"><summary>Name and archive</summary>
      <form method="post" action="/campaigns/${c.id}/name" class="grid-form"><label class="span2">Name <input name="name" required maxlength="80" value="${c.name}"></label><div class="form-actions span2"><button>Rename</button></div></form>
      ${c.archived_at ? tiny(`/campaigns/${c.id}/restore`, 'Bring it back', { cls: 'small' }) : tiny(`/campaigns/${c.id}/archive`, 'Archive the campaign', { cls: 'small danger', confirm: 'Archive this campaign? It can be brought back.' })}</details>`,
  { refresh: pending ? 4 : 0 });
}

const campaignOr404 = (req, res) => {
  const c = /^\d+$/.test(req.params.id) ? campaigns.get(req.params.id) : null;
  if (!c) res.status(404).send('This campaign does not exist.');
  return c;
};
campaignsRouter.get('/campaigns/:id', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const c = campaignOr404(req, res);
  if (c) res.send(campaignPage(req, c));
});

// ---------------------------------------------------------------- what people do on it
const to = (c, key) => `/campaigns/${c.id}#${key ? `step-${key}` : 'made'}`;
const act = fn => (req, res) => {
  const c = campaignOr404(req, res);
  if (!c) return;
  try { fn(c, req, res); } catch (e) { back(res, to(c, req.params.step || null), e.message, true); }
};
const validStep = (req, res, next) => (campaigns.stepOf(req.params.step) ? next() : res.status(404).send('There is no such step.'));

campaignsRouter.post('/campaigns/:id/steps/:step/propose', requireUser, validStep, proposeLimit, act((c, req, res) => {
  const id = campaigns.propose(c.id, req.params.step, { note: req.body?.note, userId: req.user.id });
  spawn(campaigns.write(id));
  back(res, to(c, req.params.step), modes.claude === 'demo' ? 'Writing it (demo answer, free).' : 'Vetto is writing it. The page updates by itself.');
}));
campaignsRouter.post('/campaigns/:id/steps/:step/edit', requireUser, validStep, act((c, req, res) => {
  campaigns.edit(c.id, req.params.step, req.body || {}, req.user.id);
  back(res, to(c, req.params.step), 'Saved.');
}));
campaignsRouter.post('/campaigns/:id/steps/:step/approve', requireUser, validStep, act((c, req, res) => {
  const key = req.params.step;
  campaigns.approve(c.id, key, { userId: req.user.id, route: req.body?.route });
  const meta = campaigns.stepOf(key);
  const next = campaigns.STEP_KEYS[campaigns.STEP_KEYS.indexOf(key) + 1];
  back(res, to(c, next || key), `${meta.gate ? `Gate ${meta.gate} passed` : `${meta.label} approved`}.${next ? ` Next: ${campaigns.stepOf(next).label.toLowerCase()}.` : ' The plan is complete.'}`);
}));
campaignsRouter.post('/campaigns/:id/steps/:step/reopen', requireUser, validStep, act((c, req, res) => {
  const why = campaigns.reopen(c.id, req.params.step, { userId: req.user.id });
  back(res, askWhy(to(c, req.params.step), why), 'Reopened. The steps after it wait for a new approval.');
}));
campaignsRouter.post('/campaigns/:id/brief/reject', requireUser, act((c, req, res) => {
  const why = campaigns.rejectBrief(c.id, { userId: req.user.id });
  back(res, askWhy(to(c, 'brief'), why), 'Turned down. Edit it, or propose it again with what should change.');
}));
campaignsRouter.post('/campaigns/:id/routes/:k/kill', requireUser, act((c, req, res) => {
  const why = campaigns.killRoute(c.id, req.params.k, { userId: req.user.id });
  back(res, askWhy(`/campaigns/${c.id}#route-${Number(req.params.k)}`, why), 'Killed.');
}));
campaignsRouter.post('/campaigns/:id/routes/:k/revive', requireUser, act((c, req, res) => {
  campaigns.reviveRoute(c.id, req.params.k);
  back(res, `/campaigns/${c.id}#route-${Number(req.params.k)}`, 'It is back.');
}));
campaignsRouter.post('/campaigns/:id/slots/:slot/skip', requireUser, act((c, req, res) => {
  const why = campaigns.skipSlot(c.id, req.params.slot, { userId: req.user.id });
  back(res, askWhy(`/campaigns/${c.id}#slot-${req.params.slot}`, why), 'Skipped.');
}));
campaignsRouter.post('/campaigns/:id/slots/:slot/unskip', requireUser, act((c, req, res) => {
  campaigns.unskipSlot(c.id, req.params.slot);
  back(res, `/campaigns/${c.id}#slot-${req.params.slot}`, 'It is back in the plan.');
}));
campaignsRouter.post('/campaigns/:id/name', requireUser, act((c, req, res) => { campaigns.rename(c.id, req.body?.name); back(res, `/campaigns/${c.id}`, 'Renamed.'); }));
campaignsRouter.post('/campaigns/:id/archive', requireUser, act((c, req, res) => {
  if (campaigns.archive(c.id)) audit.record({ brandId: req.brand.id, userId: req.user.id, action: 'archived', target: `campaign:${c.id}`, detail: c.name });
  back(res, '/campaigns', `“${c.name}” is archived.`);
}));
campaignsRouter.post('/campaigns/:id/restore', requireUser, act((c, req, res) => { campaigns.restore(c.id); back(res, `/campaigns/${c.id}`, 'It is back.'); }));

// Make it: the campaign's words go to the producer that already exists, and what it made is kept with the campaign.
campaignsRouter.post('/campaigns/:id/make/:slot', requireUser, async (req, res) => {
  const c = campaignOr404(req, res);
  if (!c) return;
  const brand = brandCtx();
  const key = req.params.slot;
  const here = `/campaigns/${c.id}#slot-${key}`;
  try {
    const st = campaigns.steps(c.id);
    const why = campaigns.cannotMake(c, key, st);
    if (why) throw new Error(why);
    const lead = campaigns.proofPieces(c)[0];
    if (!lead) throw new Error('The winning piece is gone.');
    const w = campaigns.wordsFor(st, key);
    if (key === 'ads') {
      if (!reframe.can(lead.p)) throw new Error('A video ad is made from a finished video in Vetto.');
      const words = adVideo.adWords(lead.p, { hook: w.message, cta: adVideo.DEFAULT_CTA, title: `${c.name}: ad` });
      const id = await production.givenVariant(lead.p.id, words, { note: `Campaign “${c.name}”: the ad's words and a "${adVideo.DEFAULT_CTA}" end card`, userId: req.user.id });
      spawn(adVideo.render(id));
      campaigns.recordMade(c.id, key, 'production', id);
      return back(res, `/productions/${id}`, `Making the video ad #${id} with its 4:5 and 1:1, free. It is kept with “${c.name}”.`);
    }
    if (key === 'organic') {
      if (!lead.save) throw new Error('The winner has no Radar save: save the post on the Radar first.');
      const route = campaigns.chosenRoute(st);
      const note = `A series for the campaign "${c.name}": ${w.message}${route?.line ? ` The campaign line: "${route.line}".` : ''}`.slice(0, remix.NOTE_MAX);
      const setId = remix.start(lead.save.id, req.user.id, { note });
      spawn(remix.write(setId));
      campaigns.recordMade(c.id, key, 'remix', setId);
      return res.redirect(`/ideas/${lead.save.id}?tab=plan&ok=${encodeURIComponent('Vetto is writing 3 remixes for the series. Use one to plan its first post.')}#remix`);
    }
    if (key === 'statics') {
      const id = await statics.create({ fromProduction: lead.p.id, title: `${c.name}: static`, headline: w.line || w.message, userId: req.user.id });
      campaigns.recordMade(c.id, key, 'production', id);
      return back(res, `/productions/${id}#design`, 'Check the words and pictures, pick the layouts and sizes, then draw.');
    }
    if (key === 'merch') {
      const b = req.body || {};
      const d = drops.fromCampaign(c.id, { product: b.product, headline: b.headline, sizes: b.sizes, code: b.code, logo: b.logo === '1' });
      campaigns.recordMade(c.id, key, 'drop', d.id);
      return back(res, here, `The drop page is live: ${config.baseUrl}/d/${d.slug}?utm=c${c.id}. Put the code ${d.unlock_code} in the ${brand.core.name} app.`);
    }
    throw new Error('Making this channel is not built yet.');
  } catch (e) { back(res, here, e.message, true); }
});

// ---------------------------------------------------------------- the one-pager
campaignsRouter.get('/campaigns/:id/export', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const c = campaignOr404(req, res);
  if (!c) return;
  const brand = brandCtx();
  const st = campaigns.steps(c.id);
  const d = k => st[k].data || {};
  const draft = k => (st[k].data && !campaigns.isApproved(st[k]) ? html` <span class="pill">draft</span>` : '');
  const lead = campaigns.proofPieces(c)[0];
  const route = campaigns.chosenRoute(st);
  const o = d('objective'), ch = d('channels'), m = d('measurement');
  const live = campaigns.SLOTS.filter(x => !c.skipped[x.key]);
  const cited = [...new Set(campaigns.STEP_KEYS.flatMap(k => st[k].kb_refs || []))];
  res.send(page(req, `${c.name}: one-pager`, html`${css()}
    <article class="cg-export">
      <p class="cg-actions-bar no-print"><a class="button quiet" href="/campaigns/${c.id}">← Back to the campaign</a><button type="button" class="button" onclick="print()">Print or save as PDF</button></p>
      <header><p class="meta">${brand.core.name} · campaign one-pager · ${dayLabel(new Date().toLocaleDateString('sv-SE'))}</p><h1>${c.name}</h1>
        ${d('brief').message ? html`<p class="cg-ex-lead">${d('brief').message}${draft('brief')}</p>` : ''}</header>
      <section><h2>Proof: the post that worked</h2>${lead ? html`<p><b>“${lead.hook}”</b>${lead.posts[0] ? html` · ${campaigns.numbersText(lead.posts[0].numbers)}` : ''}</p>` : ''}
        ${d('proof').worked?.length ? html`<ul>${d('proof').worked.map(x => html`<li>${x}</li>`)}</ul>${draft('proof')}` : ''}</section>
      <section class="cg-ex-two"><div><h2>Objective${draft('objective')}</h2><p>${o.problem || '–'}</p>
        <p class="meta">KPI: ${o.kpi || '–'} · target ${o.target || '–'} · budget ${o.budget_eur === null || o.budget_eur === undefined ? '–' : money(o.budget_eur, brand.market, { grouping: false })} · ${o.start ? `${dayLabel(o.start)} to ${dayLabel(o.end)}` : 'dates to set'}</p></div>
        <div><h2>Insight${draft('insight')}</h2><p>${d('insight').truth || '–'}</p><p class="meta">${d('insight').tension || ''}</p></div></section>
      <section><h2>Strategy${draft('strategy')}</h2>${dl(campaigns.fieldsOf('strategy'), d('strategy'), brand.market)}</section>
      <section><h2>The idea${route ? '' : html` <span class="pill">not chosen yet</span>`}</h2>${route ? html`<p class="cg-line">“${route.line}”</p><p><b>${route.title}.</b> ${route.idea}</p>` : ''}</section>
      <section><h2>Channels${draft('channels')}</h2><div class="table-wrap"><table class="tbl"><thead><tr><th>Channel</th><th>Role</th><th>Message</th><th>KPI</th><th>Cost</th><th>Owner</th></tr></thead>
        <tbody>${live.map(x => { const r = ch.slots?.[x.key] || {}; return html`<tr><td>${x.label}</td><td>${r.role || '–'}</td><td>${r.message || '–'}</td><td>${r.kpi || '–'}</td><td class="tnum">${r.cost_eur === null || r.cost_eur === undefined ? '–' : money(r.cost_eur, brand.market, { grouping: false })}</td><td>${r.owner || '–'}</td></tr>`; })}</tbody></table></div></section>
      <section><h2>Measurement and calendar${draft('measurement')}</h2>${m.timeline?.length ? html`<ul>${m.timeline.map(t => html`<li>${t}</li>`)}</ul>` : html`<p class="meta">Not planned yet.</p>`}
        <p class="meta">Debrief: ${dayLabel(m.debrief)}${m.budget ? ` · budget split: ${live.map(x => `${x.label} ${money(m.budget[x.key] ?? 0, brand.market, { grouping: false })}`).join(', ')}` : ''}</p></section>
      <footer class="meta">Built on a post the team marked as working. ADC notes used: ${cited.join(', ') || 'none'}. Made with Vetto.</footer>
    </article>`, { bare: true }));
});
