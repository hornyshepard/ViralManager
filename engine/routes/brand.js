// The Brand brain: the brand's precedents (Dumitru, 7 Oct 2026: for content there are no rules, only precedents; 5 Oct:
// the brand is found over time, and people decide). Every entry has a strength (Strong precedent, Experiment, Open,
// Didn't work), the words the prompts use too, and any of them can change at any time. Under each entry: when it came in
// and last changed, how the team took the suggestions made for it, and, where the pieces add to it, what they show
// (lib/precedents.js); then the suggestions waiting to be used, edited or dismissed (lib/proposals.js). "What the pieces
// show" is what was tried on the finished and posted pieces, each with its pieces and a strength the team sets;
// "What we're learning" (lib/decisions.js) shows what the team chose, and one paid click turns it into suggestions.
// One name (proposed 7 Oct 2026; Dumitru can change it): the page is the Brand brain, and its two tabs are Precedents
// (which was "Rulebook") and Brand book (FeedMe's own book, as knowledge).
import { Router } from 'express';
import { one, all, run, tx, snapshotBrand, brandVersion, strengthOf } from '../lib/db.js';
import { modes } from '../lib/config.js';
import { html, raw, page, pageHead, flash, tabs } from '../lib/html.js';
import * as book from '../lib/brandbook.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import * as proposals from '../lib/proposals.js';
import * as decisions from '../lib/decisions.js';
import * as precedents from '../lib/precedents.js';
import { endClipCard, endClipRoutes } from './end-clip.js';

export const brand = Router();
brand.use(endClipRoutes);
const STATUSES = ['to fill', 'to confirm', 'to create', 'fixed', 'ok', 'did not work'];
// The database keeps its status values; people see the four strengths, the same words the prompts use. Nothing on the
// page asks them to confirm or fill an entry.
const STRONG = ['ok', 'fixed'];
const OPEN = ['to fill', 'to create'];
export const strengthLabel = status => precedents.STRENGTH_LABELS[strengthOf(status)];
export const LEAD = 'Precedents, not rules: what we tried, on which pieces, and how it went. Follow one, adapt it, or break it to try something new. Vetto suggests updates from your choices and results; nothing changes without you.';
const back = (res, msg, bad = false, at = '') => res.redirect(`/brand?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${at}`);
const day = s => (s ? new Date(`${String(s).replace(' ', 'T')}${String(s).includes('Z') ? '' : 'Z'}`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const fmt = n => Number(n).toLocaleString('en');

// The four strengths; each keeps the row's own status when it already is one of its kind.
function strengthSelect(r, admin) {
  const now = strengthOf(r.status);
  const value = { strong: STRONG.includes(r.status) ? r.status : 'ok', experiment: 'to confirm', open: OPEN.includes(r.status) ? r.status : 'to fill', didnt_work: 'did not work' };
  return html`<select name="status_${r.id}" aria-label="Strength" ${admin ? '' : raw('disabled')}>${precedents.STRENGTH_ORDER.map(k =>
    html`<option value="${value[k]}" ${k === now ? raw('selected') : ''}>${precedents.STRENGTH_LABELS[k]}</option>`)}</select>`;
}

function suggestion(p, admin, ruleId) {
  return html`<div class="suggestion stack" id="proposal-${p.id}-view">
    <p class="small"><span class="pill">Suggested</span> <span class="muted">${p.source}</span></p>
    ${p.text ? html`<p>${p.text}</p>` : html`<p class="small muted">Keeps the text. Adds examples.</p>`}
    ${p.yes_example || p.no_example ? html`<dl class="dl small">${p.yes_example ? html`<dt>Yes</dt><dd>${p.yes_example}</dd>` : ''}${p.no_example ? html`<dt>No</dt><dd>${p.no_example}</dd>` : ''}</dl>` : ''}
    ${p.why ? html`<p class="small muted">${p.why}</p>` : ''}
    ${p.evidence ? html`<p class="small muted">Based on: ${p.evidence}</p>` : ''}
    ${admin ? html`<div class="row">
      <button type="submit" form="proposal-${p.id}" name="do" value="use">Use</button>
      <a class="button" href="/brand?edit=${p.id}#rule-${ruleId ?? 'new'}">Edit</a>
      <button type="submit" form="proposal-${p.id}" name="do" value="dismiss" class="link">Dismiss</button>
    </div>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- the evidence
// The pieces a precedent was tried on, as links; then their posts.
const MAX_LINKS = 12;
const pieceLinks = list => html`<span class="prec-pieces">${list.slice(0, MAX_LINKS).map(x => html` <a href="${x.href}" title="${x.title}">#${x.id}</a>`)}${list.length > MAX_LINKS ? ` +${list.length - MAX_LINKS}` : ''}</span>`;
function postLinks(list) {
  const posts = [...new Set(list.flatMap(x => x.posts))];
  return posts.length ? html`<span class="prec-pieces">${posts.slice(0, 6).map((u, i) => html` <a href="${u}" target="_blank" rel="noopener">post ${i + 1} ↗</a>`)}</span>` : '';
}
// "tried on 10 finished pieces, best 1,200 views, and 2 more not posted yet"
function triedOn(v, basis) {
  const more = v.others ? `, and ${v.others} more not ${basis} yet` : '';
  return `${v.count ? `tried on ${v.count} ${basis} piece${v.count === 1 ? '' : 's'}` : 'not on a piece yet'}${v.bestViews !== null ? `, best ${fmt(v.bestViews)} views` : ''}${more}`;
}

// Under an entry: since when it is in the brand brain, its last change, and how the team took the suggestions for it.
function entryMeta(e) {
  const took = Object.entries(e.reactions).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`);
  const bits = [e.since && `Since ${day(e.since)}`, e.changed && e.changedVersion !== e.sinceVersion && `last changed ${day(e.changed)} (version ${e.changedVersion})`,
    took.length && `suggestions: ${took.join(', ')}`].filter(Boolean);
  return bits.length ? html`<p class="small muted prec-meta">${bits.join(' · ')}</p>` : '';
}
// Under an entry the pieces add to (Voice: how the lines start, the name, the hook): what they show, with a link down.
const entryEvidence = list => (list.length ? html`<div class="prec-evidence small">${list.map(ev =>
  html`<p><b>${ev.label}.</b> ${ev.summary} <a href="#pieces-${ev.kind}">The pieces</a></p>`)}</div>` : '');

function valueStrength(v, admin) {
  if (!admin) return html`<span class="pill">${v.strengthLabel}</span>`;
  return html`<select name="pstrength_${v.id}" aria-label="Strength of ${v.label}">${precedents.STRENGTH_ORDER.map(k =>
    html`<option value="${k}" ${k === v.strength ? raw('selected') : ''}>${precedents.STRENGTH_LABELS[k]}</option>`)}</select>`;
}

function piecesCard(o, admin) {
  return html`<section class="card" id="from-pieces"><h2>What the pieces show</h2>
    <p class="small muted">Vetto reads every finished piece: how its lines start, how it writes the name, how long its hook is. Production adds the look, the font, the branding level and the recipe; posting adds the links and the numbers. Each one starts as an experiment, and you set how strong it is.</p>
    ${o.kinds.length ? o.kinds.map(ev => html`<div class="prec-kind" id="pieces-${ev.kind}"><h3>${ev.label}</h3><p class="small">${ev.summary}</p>
      <ul class="prec-values">${ev.values.map(v => html`<li>
        <span><b>${v.label}</b> <span class="small muted">${triedOn(v, ev.basis)}</span>${pieceLinks(v.pieces)}${postLinks(v.pieces)}
          ${v.notes.map(n => html`<span class="small muted prec-note">“${n.note || n.reaction}” (${n.source}, ${day(n.at)})</span>`)}</span>
        ${valueStrength(v, admin)}</li>`)}</ul></div>`)
      : html`<p class="muted">Nothing yet. It fills in as pieces are finished and posted.</p>`}
  </section>`;
}

function learningCard(admin) {
  const lines = decisions.learning();
  const { running, last } = proposals.suggestState();
  return html`<section class="card" id="learning">
    <h2>What we're learning</h2>
    ${lines.length ? html`<ul class="plain small">${lines.map(l => html`<li>${l.href ? html`<a href="${l.href}">${l.text}</a>` : l.text}</li>`)}</ul>`
    : html`<p class="muted">Nothing yet. It fills in as you develop, judge and post pieces.</p>`}
    ${admin ? html`<form method="post" action="/brand/suggest" class="row">
      <button ${running ? raw('disabled') : ''}>Suggest updates from our choices</button>
      <span class="small muted">${modes.claude === 'demo' ? 'Claude is in demo mode: a placeholder, at no cost.' : `One Claude call, ${proposals.SUGGEST_COST}.`} Up to ${proposals.SUGGEST_MAX} suggestions, each with what it is based on. Nothing changes until you use one.</span></form>` : ''}
    ${running ? html`<p class="warn-text" role="status">Claude is reading your choices. The page updates by itself.</p>` : ''}
    ${!running && last?.status === 'error' ? html`<p class="bad-text small">The last try failed: ${last.error}</p>` : ''}
    ${!running && last?.status === 'done' ? html`<p class="small muted">The last try added ${last.added} suggestion${last.added === 1 ? '' : 's'}.</p>` : ''}
  </section>`;
}
// The precedents steer the work; the brand book is knowledge to look up (lib/brandbook.js).
const BRAND_TABS = [['/brand', 'Precedents'], ['/brand/book', 'Brand book']];
// The evidence's own look. The last line lets an entry's name shrink: at its default width it pushed the page wider than
// a phone (found on 7 Oct 2026 at 375 px).
const STYLE = raw(`<style>.prec-meta{margin:0}.prec-evidence{display:flex;flex-direction:column;gap:4px;padding:8px 12px;border-radius:var(--r-sm);background:var(--surface-2)}
.prec-evidence p{margin:0}.prec-kind h3{margin:var(--s4) 0 2px;font-size:var(--fs-md)}.prec-kind>p{margin:0}
.prec-values{list-style:none;padding:0;margin:var(--s2) 0 0;display:flex;flex-direction:column;gap:6px}
.prec-values li{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:6px var(--s3);padding:8px 12px;border-radius:var(--r-sm);background:var(--surface-2)}
.prec-values li>span:first-child{flex:1 1 220px;min-width:0;overflow-wrap:anywhere}.prec-pieces a{white-space:nowrap}.prec-note{display:block}
.prec-values select{width:auto;flex:0 0 auto;margin-left:auto;padding:4px 8px;font-size:var(--fs-sm);border-color:transparent;background:var(--surface)}
.doc fieldset.rule>.row.between>.title-input{min-width:0;flex:1 1 0;width:0}</style>`);

brand.get('/brand', requireUser, (req, res) => {
  const rules = all('SELECT * FROM brand_rules ORDER BY position');
  const v = brandVersion();
  const admin = req.user.role === 'admin';
  const open = proposals.pendingByRule();
  const editing = admin && req.query.edit ? proposals.get(req.query.edit) : null;
  const edit = editing?.status === 'pending' ? editing : null;
  const field = (r, key, col) => (edit && edit.rule_id === r.id && edit[key] ? edit[key] : r[col]);
  const fresh = open.get(null) || [];
  const o = precedents.overview();
  const byRule = new Map(o.entries.map(e => [e.ruleId, e]));
  res.send(page(req, 'Brand brain', html`
    ${STYLE}
    ${flash(req)}
    ${pageHead({ title: 'Brand brain', pill: html`<span class="pill">version ${v}</span>`, lead: LEAD })}
    ${tabs(BRAND_TABS, req.path)}
    <p class="small muted">Each entry reaches the prompts with its strength; an empty one stays out. Every save keeps a version.</p>
    <div class="doc-layout">
      <nav class="doc-toc" aria-label="Precedents"><a href="#from-pieces">What the pieces show</a>${rules.map(r => html`<a href="#rule-${r.id}">${r.section}</a>`)}</nav>
      <form method="post" action="/brand" class="stack doc ${edit ? 'dirty' : ''}" data-dirty>
        ${edit ? html`<input type="hidden" name="from_proposal" value="${edit.id}">` : ''}
        ${piecesCard(o, admin)}
        ${rules.map(r => html`<fieldset class="card rule" id="rule-${r.id}">
          <div class="row between"><input name="section_${r.id}" value="${r.section}" class="title-input" aria-label="Name" ${admin ? '' : 'readonly'}>
            ${strengthSelect(r, admin)}</div>
          <label class="doc-main"><span class="sr-only">What it means for FeedMe</span><textarea name="rule_${r.id}" rows="2" ${admin ? '' : 'readonly'} placeholder="${r.guide || 'What it means for FeedMe'}">${field(r, 'text', 'rule')}</textarea></label>
          <div class="grid2 doc-examples">
            <label><span>Yes</span><textarea name="yes_${r.id}" rows="1" ${admin ? '' : 'readonly'} placeholder="A yes example">${field(r, 'yes_example', 'yes_example')}</textarea></label>
            <label><span>No</span><textarea name="no_${r.id}" rows="1" ${admin ? '' : 'readonly'} placeholder="A no example">${field(r, 'no_example', 'no_example')}</textarea></label>
          </div>
          ${byRule.has(r.id) ? html`${entryEvidence(byRule.get(r.id).evidence)}${entryMeta(byRule.get(r.id))}` : ''}
          ${(open.get(r.id) || []).filter(p => p.id !== edit?.id).map(p => suggestion(p, admin, r.id))}
        </fieldset>`)}
        ${fresh.length ? html`<section class="card" id="rule-new"><h2>Suggested new precedents</h2>
          ${fresh.map(p => html`<h3>${p.section}</h3>${suggestion(p, admin, null)}`)}</section>` : ''}
        ${admin ? html`<details class="card add" ${edit && edit.rule_id === null ? raw('open') : ''}><summary>Add a precedent</summary><div class="stack">
          <input name="new_section" placeholder="Name, e.g. Code: recurring format" aria-label="New precedent's name" value="${edit && edit.rule_id === null ? edit.section : ''}">
          <textarea name="new_rule" rows="2" placeholder="What it means" aria-label="What it means">${edit && edit.rule_id === null ? edit.text : ''}</textarea></div></details>
          <div class="save-bar"><span>Unsaved changes</span><button class="primary">Save a new version</button></div>`
        : html`<p class="muted">Only Dumitru edits the brand brain.</p>`}
      </form>
      ${admin ? proposals.pending().map(p => html`<form id="proposal-${p.id}" method="post" action="/brand/proposals/${p.id}" hidden></form>`) : ''}
    </div>
    ${learningCard(admin)}
    ${endClipCard()}`, { refresh: proposals.suggestState().running ? 5 : 0 }));
});

brand.post('/brand', requireUser, requireAdmin, (req, res) => {
  const b = req.body;
  tx(() => {
    for (const r of all('SELECT id FROM brand_rules')) {
      if (b[`section_${r.id}`] === undefined) continue;
      run('UPDATE brand_rules SET section = ?, rule = ?, yes_example = ?, no_example = ?, status = ? WHERE id = ?',
        String(b[`section_${r.id}`]).slice(0, 120), String(b[`rule_${r.id}`] || '').slice(0, 2000),
        String(b[`yes_${r.id}`] || '').slice(0, 2000), String(b[`no_${r.id}`] || '').slice(0, 2000),
        STATUSES.includes(b[`status_${r.id}`]) ? b[`status_${r.id}`] : 'to fill', r.id);
    }
    // The strengths of the pieces' precedents, set by this person.
    for (const [k, s] of Object.entries(b)) {
      const m = /^pstrength_(\d+)$/.exec(k);
      if (m && precedents.STRENGTH_LABELS[s] && one('SELECT id FROM precedents WHERE id = ?', Number(m[1]))) precedents.setStrength(m[1], s, req.user.id);
    }
    if (b.new_section?.trim()) {
      const pos = one('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM brand_rules').p;
      run('INSERT INTO brand_rules (position, section, rule, status) VALUES (?, ?, ?, ?)', pos,
        b.new_section.trim().slice(0, 120), String(b.new_rule || '').slice(0, 2000), 'to fill');
    }
    // Saved after "Edit": the suggestion is used, through this person's own edit.
    if (b.from_proposal) proposals.editedIn(b.from_proposal, req.user.id);
  });
  const v = snapshotBrand(req.user.id);
  res.redirect(`/brand?ok=${encodeURIComponent(`Saved as version ${v}`)}`);
});

brand.post('/brand/proposals/:id', requireUser, requireAdmin, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const p = proposals.get(req.params.id);
  const at = p ? `#rule-${p.rule_id ?? 'new'}` : '';
  try {
    if (req.body.do === 'use') {
      const r = proposals.use(req.params.id, req.user.id);
      return back(res, `Used. It is in the brand brain as an experiment (version ${r.version}).`, false, `#rule-${r.ruleId}`);
    }
    if (req.body.do === 'dismiss') {
      proposals.dismiss(req.params.id, req.user.id);
      return back(res, 'Dismissed.', false, at);
    }
    back(res, 'Choose Use, Edit or Dismiss.', true, at);
  } catch (e) { back(res, e.message, true, at); }
});

brand.post('/brand/suggest', requireUser, requireAdmin, (req, res) => {
  try {
    proposals.startSuggest(req.user.id);
    back(res, 'Claude is reading your choices. The suggestions appear under their precedents.', false, '#learning');
  } catch (e) { back(res, e.message, true, '#learning'); }
});

// ---------------------------------------------------------------- the brand book (knowledge, not rules)
const fontUrl = f => `/static/fonts/${f.name}`;
const SWATCHES = [['cream', 'Cream', 'the ground'], ['ink', 'Ink', 'the structure'], ['pink', 'Pink', 'the impulse: where to go next'], ['paper', 'Paper', 'the lift'],
  ['butter', 'Butter', 'accent'], ['yellow', 'Yellow', 'accent'], ['mint', 'Mint', 'accent'], ['sky', 'Sky', 'accent'], ['orange', 'Orange', 'accent'],
  ['lilac', 'Lilac', 'accent'], ['tagRed', 'Tag red', 'accent']];

brand.get('/brand/book', requireUser, (req, res) => {
  res.send(page(req, 'Brand book', html`
    ${pageHead({ title: 'Brand brain', lead: 'FeedMe\'s brand book as knowledge: its colours, typefaces, the face and what it says. The platform takes from it only what a job needs: branded pieces and campaign ads take its colours and fonts, and the adaptation chat looks it up when you ask about colours, fonts, the logo or the mascot. It is not a precedent, so it never decides how a save is adapted or produced.' })}
    ${tabs(BRAND_TABS, req.path)}
    <style>@font-face{font-family:'Lilita One';src:url('${fontUrl(book.FONTS.display)}') format('truetype');font-weight:400}
@font-face{font-family:'Onest';src:url('${fontUrl(book.FONTS.reading)}') format('truetype');font-weight:100 900}
.kit-swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:var(--s3)}
.kit-swatches figure{margin:0}.kit-swatches i{display:block;height:64px;border-radius:12px;border:1px solid rgba(0,0,0,.08)}
.kit-swatches figcaption{font-size:var(--fs-sm);margin-top:6px;line-height:1.35}
.kit-type b{display:block;font-family:'Lilita One',sans-serif;font-weight:400;font-size:44px;line-height:1}
.kit-type p{font-family:'Onest',sans-serif;font-weight:500;font-size:20px;margin:8px 0 0}
.kit-face{display:flex;gap:var(--s5);align-items:center;flex-wrap:wrap}
.kit-face span{display:grid;place-items:center;background:${book.COLOURS.cream};border-radius:16px;padding:18px 22px}
.kit-face .icon{width:88px;height:88px;padding:0 16px;border-radius:22px}.kit-face img{display:block;width:100%;max-width:120px}</style>
    <div class="stack">
      <section class="card"><h2>Colours</h2><p class="muted small">Brand book p. 8-9. A colour does not stand for a cuisine or a craving.</p>
        <div class="kit-swatches">${SWATCHES.map(([k, label, role]) => html`<figure><i style="background:${book.COLOURS[k]}"></i><figcaption><b>${label}</b> ${book.COLOURS[k]}<br><span class="muted">${role}</span></figcaption></figure>`)}</div></section>
      <section class="card kit-type"><h2>Typefaces</h2><p class="muted small" style="font-family:inherit;font-size:var(--fs-sm)">Brand book p. 10-11. Both are in the platform (public/fonts, SIL Open Font License).</p>
        <div class="grid2"><div><b>Big appetite.</b><p>${book.TYPE.display}: headlines, the name, totals.</p></div>
          <div><b style="font-family:'Onest',sans-serif;font-weight:700;font-size:30px">Small talk.</b><p>${book.TYPE.reading}: text, prices, labels.</p></div></div></section>
      <section class="card"><h2>The face</h2><p class="muted small">Brand book p. 5. The brand's mark and monogram: the free-standing face signs, and as the app icon it sits on a cream square. Use the file; never redraw or generate it.</p>
        <div class="kit-face"><span><img src="${book.FACE.url}" alt="The Feed Me face"></span><span class="icon"><img src="${book.FACE.url}" alt="The Feed Me app icon"></span>
          <a class="button" href="${book.FACE.url}" download="feedme-face.svg">Download the SVG</a></div></section>
      <section class="card"><h2>The name and the mascot</h2>
        <p>${book.NAME.everyday} every day; <b>${book.NAME.full}</b> in full; ${book.NAME.site}. The tagline: "${book.NAME.tagline}"</p>
        <p class="muted">The brand book has no mascot. ${book.MASCOT.name} is the team's own, separate from the face. The face and ${book.MASCOT.name} are always optional: each goes into a piece only when a person asks for it or ticks it.</p></section>
      <section class="card"><h2>What the book says</h2><p class="muted small">${book.SOURCE}. Reference for people, by chapter.</p>
        ${book.CHAPTERS.map(c => html`<details><summary><b>${c.title}</b> <span class="muted small">p. ${c.pages}</span></summary><p>${c.text}</p></details>`)}
        <p class="small muted">For other tools: <a href="/brand/book.json">/brand/book.json</a></p></section>
    </div>`));
});

brand.get('/brand/book.json', requireUser, (req, res) => {
  res.json({ source: book.SOURCE, use: 'Knowledge, not rules: take what a job needs (colours, fonts, the face, the name).',
    colours: book.COLOURS, fonts: Object.fromEntries(Object.entries(book.FONTS).map(([k, f]) => [k, { family: f.family, url: fontUrl(f) }])),
    face: { url: book.FACE.url, app_icon: book.FACE.appIcon, ink: book.FACE.ink, tongue: book.FACE.tongue, rule: 'optional: only when a person asks for it or ticks it' }, name: book.NAME,
    mascot: { name: book.MASCOT.name, in_brand_book: book.MASCOT.inBook, separate_from_face: true, rule: 'optional: only when a person asks for it or ticks it' }, chapters: book.CHAPTERS });
});

// The precedents as data, for other tools (and agents): the brand brain's entries and what the pieces show, each with
// its strength and evidence. Read-only.
brand.get('/brand/precedents.json', requireUser, (req, res) => {
  const o = precedents.overview();
  res.json({ use: 'Precedents, not rules: follow one, adapt it, or break it to try something new. Breaking one is an experiment.',
    strengths: precedents.STRENGTH_LABELS, basis: o.basis, kinds: o.kinds,
    entries: o.entries.map(({ evidence, ...e }) => ({ ...e, evidence: evidence.map(ev => ev.kind) })) });
});
