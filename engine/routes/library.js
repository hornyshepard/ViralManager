// The Ads library (lib/library.js, lib/winning.js): the team's winning ads from Spyglass, to browse and to use.
// - /library: a gallery of the ads themselves, strongest first, with filters and a search. A click opens the ad in the
//   viewer on this page (public/library.js): the video plays, the picture shows whole, and beside it are its proof,
//   hook, pattern, why it works and what to do with it. Nothing is downloaded. Also the patterns with their examples,
//   and when the library was collected and how old it is;
// - /library?unit=<id>: the same, with one click to pin an example to that content unit (its unit page links here);
// - POST /library/pin and /library/unpin: a unit's pinned examples ground its ad suggestions first (lib/ads.js);
// - POST /library/import: the admin uploads a JSON export, checked and merged as `npm run ads:library -- import` does.
// The team adapts an example part by part (lib/parts.js): what it keeps of the original is the team's choice.
import { Router } from 'express';
import multer from 'multer';
import { brandCtx } from '../lib/brand-kit-store.js';
import { html, raw, page, pageHead, flash, localTime, tabs, RADAR_TABS } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { requireRole, atLeast } from '../lib/brand-request.js';
import * as winning from '../lib/winning.js';
import * as library from '../lib/library.js';
import * as ads from '../lib/ads.js';
import { adaptedMap } from '../lib/library-adapt.js';
import { adaptView } from './ad-video.js';
import { detect, instagramEmbed } from '../lib/platforms.js';
import { LENS_CSS } from './r16-lens.js';

export const adsLibrary = Router();
// The page's own styles (public/library.css), versioned per start like the unit pages'.
const CSS_V = Date.now().toString(36);
const css = raw(`<link rel="stylesheet" href="/static/library.css?v=${CSS_V}">`);
const script = raw(`<script src="/static/library.js?v=${CSS_V}" defer></script>`);
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
// Back only to the library or a unit page, never to another site.
const safeBack = (v, fallback) => (typeof v === 'string' && /^\/(?:library|units\/\d+)(?:[?#]|$)/.test(v) ? v : fallback);
const idOf = v => (/^\d{1,9}$/.test(String(v ?? '')) ? Number(v) : null);

const IMPORT_LIMIT = 5 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMPORT_LIMIT, files: 1 } });
const SHOW = 48;   // cards before "Show all", so a phone gets the page fast
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clip = (t, n) => { const s = String(t ?? ''); return s.length > n ? `${s.slice(0, n).trimEnd()}…` : s; };
const day = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const TYPES = { AD_ANGLE: 'ad angles', HOOK: 'hooks', PERSONA: 'personas' };
const VIDEO = /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i;
const IMAGE = /\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i;

// The proof, as short chips: how long it ran, its reach, its views, whether it still runs.
function proof(x) {
  const pct = winning.percentile(x.impressions);
  return [x.days_run !== null && x.days_run !== undefined && `ran ${plural(x.days_run, 'day')}`,
    pct !== null ? `reach: top ${pct}%` : x.impressions && `impressions ${x.impressions}`,
    x.views, x.active && 'still running', x.start && `since ${day(x.start)}`].filter(Boolean);
}

// Why it works: the mechanism the export wrote, else what its pattern does; plus the collector's note when it says more
// than the proof.
function why(x) {
  const notes = (x.categories || []).map(c => library.PATTERN_NOTES[c]).filter(Boolean);
  return { mechanism: x.mechanism || notes.join(' '), note: x.why_winner && x.why_winner !== winning.proofText(x) ? x.why_winner : '' };
}

// What the viewer shows (public/library.js): a video file plays, a TikTok or Instagram post plays in its own player,
// a picture shows whole. The card keeps it in data attributes, so nothing loads before a click.
function creative(x) {
  const post = detect(x.media_url);
  if (post?.platform === 'tiktok' && post.id) return { kind: 'embed', embed: `https://www.tiktok.com/player/v1/${post.id}`, poster: x.thumbnail_url };
  if (post?.platform === 'instagram') return { kind: 'embed', embed: instagramEmbed(post.shortcode), poster: x.thumbnail_url };
  if (VIDEO.test(x.media_url)) return { kind: 'video', src: x.media_url, poster: x.thumbnail_url };
  if (IMAGE.test(x.media_url) || x.thumbnail_url) return { kind: 'image', src: IMAGE.test(x.media_url) ? x.media_url : x.thumbnail_url, poster: x.thumbnail_url || x.media_url };
  return { kind: 'none' };
}

// The tile: the ad's own picture, whole, in a frame of one size, so the grid never jumps while pictures load.
function tile(x, c) {
  const verb = c.kind === 'video' || c.kind === 'embed' ? 'Watch' : 'View';
  return html`<a class="ex-open" href="#ex-${x.id}" data-open aria-label="${verb} the ad from ${x.brand || 'an unknown brand'}">
    <span class="ex-frame">${c.poster ? html`<img src="${c.poster}" alt="" width="400" height="500" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : c.kind === 'video' ? html`<video src="${c.src}#t=0.1" preload="metadata" muted playsinline tabindex="-1"></video>`
      : html`<span class="ex-blank">${library.formatName(x.format)}</span>`}${c.kind === 'video' || c.kind === 'embed' ? html`<i class="ex-play" aria-hidden="true"></i>` : ''}</span></a>`;
}

// "Use for a content unit": with a unit chosen (?unit=), one click pins or unpins; otherwise pick the unit here.
function use(x, pinnedTo, ctx) {
  const hidden = html`<input type="hidden" name="example" value="${x.id}"><input type="hidden" name="back" value="${ctx.here}#ex-${x.id}">`;
  if (ctx.unit) {
    const on = pinnedTo.has(ctx.unit.id);
    return html`<form method="post" action="/library/${on ? 'unpin' : 'pin'}" class="ex-pin">${hidden}<input type="hidden" name="unit" value="${ctx.unit.id}">
      <button class="small ${on ? 'on' : ''}">${on ? 'Pinned · Unpin' : 'Pin to this unit'}</button></form>`;
  }
  const names = [...pinnedTo].map(id => ctx.names.get(id) || `#${id}`);
  return html`<details class="ex-use"><summary>Use for a content unit${pinnedTo.size ? html` <span class="count">${pinnedTo.size}</span>` : ''}</summary>
    ${pinnedTo.size ? html`<p class="small">Pinned to ${[...pinnedTo].map((id, k) => html`${k ? ', ' : ''}<a href="/units/${id}#pins">${names[k]}</a>`)}.</p>` : ''}
    ${ctx.units.length ? html`<form method="post" action="/library/pin" class="row">${hidden}
      <select name="unit" required aria-label="Content unit"><option value="">Pick a content unit</option>${ctx.units.map(u => html`<option value="${u.id}" ${pinnedTo.has(u.id) ? raw('disabled') : ''}>${u.name}${pinnedTo.has(u.id) ? ' (pinned)' : ''}</option>`)}</select>
      <button class="small">Pin</button></form>
      <p class="small muted">The unit's next ad suggestions build on it first. Claude takes the mechanism, never the words, footage or people.</p>`
    : html`<p class="small muted">No content unit yet: adapt a Radar save first.</p>`}
  </details>`;
}

// One ad: the tile and a short line under it; everything else is in its detail, which the viewer shows beside the ad
// (and the page shows under it when scripts are off).
function card(x, ctx) {
  const w = why(x);
  const c = creative(x);
  const pinned = ctx.pins.get(x.id) || new Set();
  const adapted = ctx.adapted.get(x.id);
  const chips = proof(x);
  return html`<article class="card ex" id="ex-${x.id}" data-kind="${c.kind}" data-src="${c.src || ''}" data-embed="${c.embed || ''}" data-poster="${c.poster || ''}">
    ${tile(x, c)}
    <div class="ex-sum">
      <div class="ex-top"><b>${x.brand || 'Unknown brand'}</b><span class="pill">${library.channelName(x.channel)}</span></div>
      ${x.hook || x.title ? html`<p class="ex-line">${x.hook || x.title}</p>` : ''}
      ${chips.length ? html`<p class="ex-chips">${chips.slice(0, 2).join(' · ')}</p>` : ''}
      ${adapted || pinned.size ? html`<p class="ex-marks">${adapted ? html`<span class="pill ok">Adapted</span>` : ''}${pinned.size ? html`<span class="pill">Pinned${pinned.size > 1 ? ` · ${pinned.size}` : ''}</span>` : ''}</p>` : ''}
      ${ctx.unit ? use(x, pinned, ctx) : ''}
    </div>
    <div class="ex-detail">
      <div class="ex-top"><b class="ex-brand">${x.brand || 'Unknown brand'}</b>
        <span class="tags"><span class="pill">${library.channelName(x.channel)}</span><span class="pill">${library.formatName(x.format)}</span>${x.funnel ? html`<span class="pill">${x.funnel}</span>` : ''}</span></div>
      ${x.title && x.title !== x.hook ? html`<p class="ex-title">${x.title}</p>` : ''}
      ${x.hook ? html`<p class="ex-hook">"${x.hook}"</p>` : ''}
      <ul class="ex-proof">${chips.map(t => html`<li>${t}</li>`)}</ul>
      ${x.categories.length || w.mechanism || w.note ? html`<dl class="dl small ex-dl">
        ${x.categories.length ? html`<dt>Pattern</dt><dd>${x.categories.map((cat, k) => html`${k ? ', ' : ''}<a href="${ctx.link({ pattern: cat, all: '' })}#examples">${cat}</a>`)}</dd>` : ''}
        ${w.mechanism || w.note ? html`<dt>Why it works</dt><dd>${w.mechanism}${w.note ? html`<span class="meta">${w.note}</span>` : ''}</dd>` : ''}
      </dl>` : ''}
      <div class="ex-actions">
        ${adaptView(x, ctx.adapted, ctx.here)}
        ${ctx.unit ? '' : use(x, pinned, ctx)}
        ${x.media_url ? html`<a class="small ex-file" href="${x.media_url}" target="_blank" rel="noopener noreferrer">Open the original</a>` : ''}
      </div>
    </div>
  </article>`;
}

// The viewer: one for the page, filled by public/library.js with the ad that was clicked.
const viewer = html`<dialog class="adview" id="adview" aria-label="The ad">
  <div class="av-stage" data-stage></div>
  <div class="av-info" data-info></div>
  <button type="button" class="av-close" data-close aria-label="Close">×</button>
  <button type="button" class="av-prev" data-prev aria-label="The ad before">‹</button>
  <button type="button" class="av-next" data-next aria-label="The next ad">›</button>
</dialog>`;

// When it was collected, how old it is, and what it is.
function about(lib, last, admin) {
  const fr = library.freshness(lib);
  return html`<section class="lib-about">
    <p class="lib-meta">${plural(lib.items.length, 'example')} from ${lib.source || 'Spyglass'} · collected ${lib.collected_at ? localTime(lib.collected_at) : 'on an unknown date'}${fr ? html` · ${fr.age} <span class="pill ${fr.level}">${fr.label}</span>` : ''}</p>
    ${fr && fr.level !== 'ok' ? html`<p class="small ${fr.level === 'bad' ? 'bad-text' : 'warn-text'}">Older than ${fr.level === 'bad' ? 'a month' : 'a week'}: collect a new export from Spyglass in Claude Code${admin ? html` and <a href="#import">import it below</a>` : ', and ask the owner to import it'}.</p>` : ''}
    ${lib.note || lib.queries.length || last?.report ? html`<details><summary>About this library</summary>
      ${lib.note ? html`<p class="small">${lib.note}</p>` : ''}
      ${lib.queries.length ? html`<p class="small muted">Found with these searches: ${lib.queries.join(' · ')}.</p>` : ''}
      ${last?.report ? html`<p class="small muted">Last import from this page: ${localTime(last.created_at)}${last.name ? ` by ${last.name}` : ''}. ${library.importSummary(last.report)}</p>` : ''}
    </details>` : ''}
  </section>`;
}

function filters(f, fac, unit) {
  const sel = (name, label, every, opts, value, show = v => v) => html`<select name="${name}" aria-label="${label}"><option value="">${every}</option>${opts.map(([v, n]) => html`<option value="${v}" ${v === value ? raw('selected') : ''}>${show(v)} (${n})</option>`)}</select>`;
  return html`<form method="get" action="/library" class="lib-filters" role="search" data-auto>
    ${unit ? html`<input type="hidden" name="unit" value="${unit.id}">` : ''}
    <input type="search" name="q" value="${f.q}" placeholder="Search hooks, brands, patterns" aria-label="Search the library" enterkeyhint="search">
    ${sel('channel', 'Channel', 'All channels', fac.channels, f.channel, library.channelName)}
    ${sel('pattern', 'Pattern', 'All patterns', fac.patterns, f.pattern)}
    ${sel('format', 'Format', 'All formats', fac.formats, f.format, library.formatName)}
    ${fac.funnels.length ? sel('funnel', 'Funnel stage', 'All funnel stages', fac.funnels, f.funnel) : ''}
    <button>Search</button>
  </form>`;
}

// The patterns, each with its strongest examples. A link opens the example's card, filtered to that pattern.
function patternsSection(lib, link, brand) {
  const p = library.patterns(lib);
  const reset = { channel: '', pattern: '', format: '', funnel: '', q: '', all: '' };
  const ex = (x, o) => html`<li><a class="pt-ex" href="${link({ ...reset, ...o })}#ex-${x.id}">
    ${x.thumbnail_url ? html`<img src="${x.thumbnail_url}" alt="" width="45" height="80" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : html`<span class="pt-blank"></span>`}
    <span><b>${x.brand || 'Unknown brand'}</b><span class="meta">${clip(x.hook || x.title, 90)}</span></span></a></li>`;
  return html`<section class="card" id="patterns">
    <div class="card-head"><h2>Patterns</h2><span class="small muted">${plural(p.categories.length, 'pattern')}${p.brands.length ? ` · ${plural(p.brands.length, 'brand')}` : ''}</span></div>
    <p class="small muted">What the winning ads have in common. Take the mechanism; write ${brand}'s own words, from the Brand brain.</p>
    ${p.categories.length ? html`<div class="pt-grid">${p.categories.map(c => html`<article class="pt">
      <div class="row between"><h3>${c.name}</h3><span class="count">${c.n}</span></div>
      ${c.note ? html`<p class="small">${c.note}</p>` : ''}
      <h4>Examples of this pattern</h4>
      <ul class="pt-list">${c.examples.slice(0, 3).map(x => ex(x, { pattern: c.name }))}</ul>
      ${c.n > 3 ? html`<a class="small" href="${link({ ...reset, pattern: c.name })}#examples">See all ${c.n}</a>` : ''}
    </article>`)}</div>` : html`<p class="muted">No example has a pattern yet.</p>`}
    ${p.brands.length ? html`<h3 class="pt-head">What brands repeat</h3>
      <p class="small muted">Spyglass counts these over each brand's ads, not only the ones in this library.</p>
      <div class="pt-grid">${p.brands.map(b => html`<article class="pt">
        <div class="row between"><h3>${b.brand}</h3><span class="small muted">${TYPES[b.type] || b.type.toLowerCase().replace(/_/g, ' ')}${b.window_days ? ` · last ${b.window_days} days` : ''}</span></div>
        <ol class="pt-groups">${b.groups.map(g => html`<li><span>${g.name}</span><span class="count">${g.count}</span></li>`)}</ol>
        <h4>Examples of this pattern</h4>
        ${b.examples.length ? html`<ul class="pt-list">${b.examples.slice(0, 3).map(x => ex(x, { q: b.brand }))}</ul>${b.examples.length > 3 ? html`<a class="small" href="${link({ ...reset, q: b.brand })}#examples">See all ${b.examples.length}</a>` : ''}`
          : html`<p class="small muted">No ad from ${b.brand} in the library yet.</p>`}
      </article>`)}</div>` : ''}
  </section>`;
}

function lastImportView(last) {
  const r = last.report;
  const list = (title, xs, links = true) => (xs?.length ? html`<details><summary>${title} (${xs.length})</summary><ul class="small plain">${xs.map(x => html`<li>${links ? html`<a href="#ex-${x.id}">${x.label}</a>` : x.label}</li>`)}</ul></details>` : '');
  return html`<div class="lib-last">
    <h3>Last import</h3>
    <p class="small">${localTime(last.created_at)}${last.name ? ` by ${last.name}` : ''}${last.file ? html` · <code>${last.file}</code>` : ''}${last.replace ? ' · started over' : ''}</p>
    <p class="small">${library.importSummary(r)}</p>
    ${list('Added', r.added)}${list('Updated', r.updated)}${list('Removed', r.removed, false)}
  </div>`;
}

// The admin's upload. Everyone else sees who to ask.
function importSection(req, open, last) {
  return html`<details class="card" id="import" ${open ? raw('open') : ''}><summary>Import an export from Spyglass</summary>
    ${req.query.import === '1' ? flash(req) : ''}
    <p class="small muted">The JSON file Claude Code writes from Spyglass: { "items": [...], "patterns": [...] }, or a list of ads. Every ad is checked, and the same ad is kept once, with its stronger record. It works like <code>npm run ads:library -- import</code> on the server.</p>
    <form method="post" action="/library/import" enctype="multipart/form-data" class="stack" data-busy="Importing the file…">
      <label>Export file (.json, at most 5 MB)<input type="file" name="file" accept=".json,application/json" required></label>
      <label class="check"><input type="checkbox" name="replace" value="1"> Start over: replace the whole library with this file</label>
      <button class="primary">Import</button>
    </form>
    ${last?.report ? lastImportView(last) : ''}
  </details>`;
}

function emptyState(admin) {
  return html`<div class="empty lib-empty">
    <p><b>No ads library yet.</b></p>
    <p>It holds winning ads from Spyglass, the ad corpus the team reads through Claude Code: ads that ran long or reached many people. The team learns how they work, and Claude builds ad suggestions on them.</p>
    <ol class="lib-steps">
      <li>In Claude Code, ask Spyglass for the winning ads in our market and save them as a JSON export.</li>
      <li>${admin ? 'Import the file below.' : 'Ask the owner to import it on this page.'} On the server, <code>npm run ads:library -- import export.json</code> works too.</li>
      <li>Pin the best examples to a content unit: its ad suggestions build on them first.</li>
    </ol>
  </div>`;
}

// ---------------------------------------------------------------- the page
adsLibrary.get('/library', requireUser, (req, res) => {
  const brand = brandCtx().core.name;
  const lib = winning.load();
  const admin = atLeast(req.membership?.role, 'owner');
  const fac = library.facets(lib);
  const f = library.filtersOf(req.query, fac);
  const unitId = idOf(req.query.unit);
  const unitName = unitId ? library.unitName(unitId) : null;
  const unit = unitName ? { id: unitId, name: unitName } : null;
  const all = req.query.all === '1';
  // The address with these filters, changed by `o`. Empty values are left out.
  const link = (o = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: f.q, channel: f.channel, pattern: f.pattern, format: f.format, funnel: f.funnel, unit: unit?.id ?? '', all: all ? '1' : '', ...o })) {
      if (v !== '' && v !== null && v !== undefined) p.set(k, String(v));
    }
    const s = p.toString();
    return `/library${s ? `?${s}` : ''}`;
  };
  const list = library.browse(lib, f);
  const shown = all ? list : list.slice(0, SHOW);
  const units = ads.units().filter(u => u.adaptations).map(u => ({ id: u.id, name: `#${u.id} ${u.format || u.author || 'Radar save'}` }));
  const pins = library.pinMap();
  const ctx = { link, here: link(), unit, units, names: new Map(units.map(u => [u.id, u.name])), pins, adapted: adaptedMap() };
  const active = Boolean(f.q || f.channel || f.pattern || f.format || f.funnel);
  const clear = link({ q: '', channel: '', pattern: '', format: '', funnel: '', all: '' });
  const last = library.lastImport();
  const pinnedHere = unit ? [...pins.values()].filter(s => s.has(unit.id)).length : 0;
  const empty = !lib.items.length;

  res.send(page(req, 'Ads library', html`${css}${LENS_CSS}
    ${req.query.import === '1' ? '' : flash(req)}
    ${pageHead({ title: 'Ads library', lead: 'Winning ads from Spyglass: ads that ran long or reached many people. Click one to watch it here, then adapt it part by part or use it for a content unit.' })}
    ${tabs(RADAR_TABS, req.path)}
    <div class="r16-lens">
    ${unit ? html`<section class="card lib-unit">
      <div><span class="eyebrow">Pinning examples to</span><a class="lib-unit-name" href="/units/${unit.id}#pins">${unit.name}</a>
        <span class="small muted">${pinnedHere ? `${plural(pinnedHere, 'example')} pinned. Its next ad suggestions build on ${pinnedHere === 1 ? 'it' : 'them'} first.` : 'Nothing pinned yet. Its next ad suggestions build on what you pin first.'}</span></div>
      <div class="row"><a class="button" href="/units/${unit.id}#pins">Back to the unit</a><a class="small" href="${link({ unit: '' })}">Stop pinning</a></div>
    </section>` : ''}
    ${lib.error ? html`<section class="card"><p class="bad-text">${lib.error}.</p><p class="small">${admin ? 'Import a new export below, with "Start over" ticked.' : 'Ask the owner to import a new export.'}</p></section>` : ''}
    ${empty ? (lib.error ? '' : emptyState(admin)) : html`
      <nav class="seg sticky" aria-label="Sections"><a href="#patterns">What wins <span class="n">${fac.patterns.length}</span></a>
        <a href="#examples">The ads <span class="n">${list.length}</span></a>${admin ? html`<a href="#import">Import</a>` : ''}</nav>
      <section class="r16-sec" aria-labelledby="r16-wins-h">
        <header><h2 id="r16-wins-h">What wins</h2><p>The patterns the strongest ads share, and what brands repeat.</p></header>
        ${patternsSection(lib, link, brand)}
      </section>
      <section class="r16-sec" aria-labelledby="r16-lib-h">
        <header><h2 id="r16-lib-h">The library</h2><span class="r16-n">${lib.items.length}</span><p>Where it comes from and how old it is.</p></header>
        <div class="card">${about(lib, last, admin)}</div>
      </section>
      <section class="r16-sec" aria-labelledby="r16-ads-h">
        <header><h2 id="r16-ads-h">The ads</h2><p>Strongest first: the longest run and the widest reach, or the most views.</p></header>
      <section id="examples" class="lib-examples">
        ${filters(f, fac, unit)}
        <p class="small muted lib-count">${list.length === lib.items.length ? `All ${plural(lib.items.length, 'example')}` : `${list.length} of ${plural(lib.items.length, 'example')}`}, strongest first: the longest run and the widest reach, or the most views.${active ? html` <a href="${clear}#examples">Clear the filters</a>` : ''}</p>
        ${shown.length ? html`<div class="ex-grid">${shown.map(x => card(x, ctx))}</div>${viewer}${script}`
          : html`<div class="empty"><p><b>No example matches these filters.</b></p><a class="button" href="${clear}#examples">Clear the filters</a></div>`}
        ${list.length > shown.length ? html`<p class="lib-more"><a class="button" href="${link({ all: '1' })}#examples">Show all ${list.length}</a></p>` : ''}
      </section>
      </section>
      <section class="r16-sec" aria-labelledby="r16-radar-h">
        <header><h2 id="r16-radar-h">To Radar</h2><p>An ad you adapt becomes a Radar save; the cost shows before anything starts.</p></header>
        <nav class="r16-doors" aria-label="From an ad to a piece">
          <a href="/radar"><b>Saves</b><small>Adapted ads land here, next to the team's saves</small></a>
          <a href="/radar#adapt"><b>Adapt several</b><small>A direction for every part, then the total, then a yes</small></a>
          <a href="/radar/patterns"><b>Patterns</b><small>Hook type, angle and shape across the saves</small></a>
          <a href="/units"><b>Ideas</b><small>Pin an example to a content unit from its page</small></a>
        </nav>
      </section>`}
    ${admin ? importSection(req, empty || req.query.import === '1', last) : ''}
    </div>`));
});

// ---------------------------------------------------------------- pins
adsLibrary.post('/library/pin', requireUser, (req, res) => {
  const to = safeBack(req.body.back, '/library');
  const unitId = idOf(req.body.unit);
  if (!unitId) return back(res, to, 'Pick a content unit first.', true);
  try {
    const added = library.pin(unitId, String(req.body.example ?? ''), { userId: req.user.id });
    const name = library.unitName(unitId);
    back(res, to, added ? `Pinned to ${name}. Its next ad suggestions build on it first.` : `Already pinned to ${name}.`);
  } catch (e) { back(res, to, e.message, true); }
});

adsLibrary.post('/library/unpin', requireUser, (req, res) => {
  const unitId = idOf(req.body.unit);
  const to = safeBack(req.body.back, unitId ? `/units/${unitId}#pins` : '/library');
  if (!unitId) return back(res, to, 'Pick a content unit first.', true);
  const name = library.unitName(unitId) || `#${unitId}`;
  back(res, to, library.unpin(unitId, String(req.body.example ?? '')) ? `Unpinned from ${name}.` : `It was not pinned to ${name}.`);
});

// ---------------------------------------------------------------- import (admin)
adsLibrary.post('/library/import', requireUser, requireRole('owner'), (req, res) => {
  const to = '/library?import=1#import';
  upload.single('file')(req, res, err => {
    if (err) return back(res, to, err.code === 'LIMIT_FILE_SIZE' ? 'The file is too large: an export is at most 5 MB.' : `The upload failed: ${err.message}`, true);
    if (!req.file?.size) return back(res, to, 'Choose the JSON export first.', true);
    try {
      const r = library.importUpload(req.file.buffer, { name: req.file.originalname, replace: req.body?.replace === '1', userId: req.user.id });
      back(res, to, library.importSummary(r));
    } catch (e) {
      back(res, to, e.code === 'BROKEN' ? `${e.message}. Tick "Start over" to replace it with this file.` : e.message, true);
    }
  });
});

// ---------------------------------------------------------------- on the unit page (routes/units.js)
// The examples pinned to a unit, next to its ad suggestions, each with Unpin.
export function pinnedBlock(u) {
  const list = library.pins(u.id);
  return html`${css}<div class="pins" id="pins">
    <div class="row between"><h3>Pinned examples${list.length ? html` <span class="count">${list.length}</span>` : ''}</h3>
      <a class="button small" href="/library?unit=${u.id}">${list.length ? 'Pin more from the Ads library' : 'Pick examples in the Ads library'}</a></div>
    ${list.length ? html`<p class="small muted">Claude builds the next ad suggestions on these first, then on the library's best fits. It takes their mechanism, never their words, footage or people.</p>
      <ul class="examples">${list.map(p => pinView(p, u.id))}</ul>`
    : html`<p class="small muted">None yet. Pin a winning ad from the Ads library, and Claude builds this unit's next ad suggestions on it first.</p>`}
  </div>`;
}

function pinView(p, unitId) {
  const w = p.example;
  const text = w.hook || w.title || '';
  return html`<li class="example">
    ${w.thumbnail_url ? html`<img src="${w.thumbnail_url}" alt="" width="54" height="96" loading="lazy" referrerpolicy="no-referrer">` : html`<span class="example-blank"></span>`}
    <div><b>${w.brand || 'Unknown brand'}</b> <span class="small muted">${library.channelName(w.channel)} · ${library.formatName(w.format).toLowerCase()}${w.categories?.length ? ` · ${w.categories.join(', ')}` : ''}</span>
      <span class="meta">${winning.proofText(w) || w.why_winner}</span>
      ${text ? html`<span class="meta">"${clip(text, 160)}"</span>` : ''}
      ${p.inLibrary ? '' : html`<span class="meta">No longer in the library: the copy kept with the pin is used.</span>`}
      <span class="pin-actions">${p.inLibrary ? html`<a class="small" href="/library?all=1#ex-${w.id}">Watch it</a>` : w.media_url ? html`<a class="small" href="${w.media_url}" target="_blank" rel="noopener noreferrer">Open the original</a>` : ''}
        <form method="post" action="/library/unpin"><input type="hidden" name="unit" value="${unitId}"><input type="hidden" name="example" value="${w.id}"><input type="hidden" name="back" value="/units/${unitId}#pins"><button class="small">Unpin</button></form></span>
    </div></li>`;
}
