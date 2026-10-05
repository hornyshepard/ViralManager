// The Brand brain: the rulebook as a working draft (5 Oct 2026: the brand is found over time, and people decide).
// Every rule is "Trying" or "Agreed for now", and either can change at any time. Suggestions (lib/proposals.js) wait
// under their rule for a person to use, edit or dismiss them; "What we're learning" (lib/decisions.js) shows what
// the team chose, and one paid click turns it into suggestions.
import { Router } from 'express';
import { one, all, run, tx, snapshotBrand, brandVersion } from '../lib/db.js';
import { modes } from '../lib/config.js';
import { html, raw, page, pageHead, flash, options, tabs } from '../lib/html.js';
import * as book from '../lib/brandbook.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import * as proposals from '../lib/proposals.js';
import * as decisions from '../lib/decisions.js';
import { endClipCard, endClipRoutes } from './end-clip.js';

export const brand = Router();
brand.use(endClipRoutes);
const STATUSES = ['to fill', 'to confirm', 'to create', 'fixed', 'ok'];
// The database keeps its five values; people see two. Nothing on the page asks them to confirm or fill a rule.
export const TRYING = ['to confirm', 'to fill', 'to create'];
export const AGREED = ['ok', 'fixed'];
export const ruleLabel = s => (AGREED.includes(s) ? 'Agreed for now' : 'Trying');
export const LEAD = 'A working draft. Change anything, anytime. Vetto suggests updates from what you choose; nothing changes without you.';
const back = (res, msg, bad = false, at = '') => res.redirect(`/brand?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${at}`);

// Two choices; each keeps the row's own value when it already is one of its kind.
function statusSelect(r, admin) {
  const agreed = AGREED.includes(r.status);
  return html`<select name="status_${r.id}" aria-label="Status" ${admin ? '' : raw('disabled')}>
    <option value="${agreed ? 'to confirm' : r.status || 'to confirm'}" ${agreed ? '' : raw('selected')}>Trying</option>
    <option value="${agreed ? r.status : 'ok'}" ${agreed ? raw('selected') : ''}>Agreed for now</option></select>`;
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
// The rulebook steers the work; the brand book is knowledge to look up (lib/brandbook.js).
const BRAND_TABS = [['/brand', 'Rulebook'], ['/brand/book', 'Brand book']];

brand.get('/brand', requireUser, (req, res) => {
  const rules = all('SELECT * FROM brand_rules ORDER BY position');
  const v = brandVersion();
  const admin = req.user.role === 'admin';
  const open = proposals.pendingByRule();
  const editing = admin && req.query.edit ? proposals.get(req.query.edit) : null;
  const edit = editing?.status === 'pending' ? editing : null;
  const field = (r, key, col) => (edit && edit.rule_id === r.id && edit[key] ? edit[key] : r[col]);
  const fresh = open.get(null) || [];
  const loadable = admin && proposals.auditAvailable();
  res.send(page(req, 'Brand brain', html`
    ${flash(req)}
    ${pageHead({ title: 'Brand brain', pill: html`<span class="pill">version ${v}</span>`, lead: LEAD })}
    ${tabs(BRAND_TABS, req.path)}
    <p class="small muted">It comes first in every prompt. An empty section stays out of them. Every save keeps a version.</p>
    ${loadable ? html`<form method="post" action="/brand/proposals/load" class="row"><button>Load the 5 Oct proposals</button>
      <span class="small muted">The audit's suggested text and examples, shown under each rule for you to use, edit or dismiss. Free.</span></form>` : ''}
    <div class="doc-layout">
      <nav class="doc-toc" aria-label="Rules">${rules.map(r => html`<a href="#rule-${r.id}">${r.section}</a>`)}</nav>
      <form method="post" action="/brand" class="stack doc ${edit ? 'dirty' : ''}" data-dirty>
        ${edit ? html`<input type="hidden" name="from_proposal" value="${edit.id}">` : ''}
        ${rules.map(r => html`<fieldset class="card rule" id="rule-${r.id}">
          <div class="row between"><input name="section_${r.id}" value="${r.section}" class="title-input" aria-label="Section" ${admin ? '' : 'readonly'}>
            ${statusSelect(r, admin)}</div>
          <label class="doc-main"><span class="sr-only">What it means for FeedMe</span><textarea name="rule_${r.id}" rows="2" ${admin ? '' : 'readonly'} placeholder="${r.guide || 'What it means for FeedMe'}">${field(r, 'text', 'rule')}</textarea></label>
          <div class="grid2 doc-examples">
            <label><span>Yes</span><textarea name="yes_${r.id}" rows="1" ${admin ? '' : 'readonly'} placeholder="A yes example">${field(r, 'yes_example', 'yes_example')}</textarea></label>
            <label><span>No</span><textarea name="no_${r.id}" rows="1" ${admin ? '' : 'readonly'} placeholder="A no example">${field(r, 'no_example', 'no_example')}</textarea></label>
          </div>
          ${(open.get(r.id) || []).filter(p => p.id !== edit?.id).map(p => suggestion(p, admin, r.id))}
        </fieldset>`)}
        ${fresh.length ? html`<section class="card" id="rule-new"><h2>Suggested new sections</h2>
          ${fresh.map(p => html`<h3>${p.section}</h3>${suggestion(p, admin, null)}`)}</section>` : ''}
        ${admin ? html`<details class="card add" ${edit && edit.rule_id === null ? raw('open') : ''}><summary>Add a rule</summary><div class="stack">
          <input name="new_section" placeholder="Section, e.g. Code: recurring format" aria-label="New section" value="${edit && edit.rule_id === null ? edit.section : ''}">
          <textarea name="new_rule" rows="2" placeholder="What it means" aria-label="What it means">${edit && edit.rule_id === null ? edit.text : ''}</textarea></div></details>
          <div class="save-bar"><span>Unsaved changes</span><button class="primary">Save the rulebook (new version)</button></div>`
        : html`<p class="muted">Only Dumitru edits the rulebook.</p>`}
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

brand.post('/brand/proposals/load', requireUser, requireAdmin, (req, res) => {
  try {
    const r = proposals.loadAudit();
    if (r.already) return back(res, 'The 5 Oct proposals are already loaded.');
    back(res, `Loaded ${r.added} suggestions from the 5 Oct audit. They wait under their rules.`);
  } catch (e) { back(res, e.message, true); }
});

brand.post('/brand/proposals/:id', requireUser, requireAdmin, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const p = proposals.get(req.params.id);
  const at = p ? `#rule-${p.rule_id ?? 'new'}` : '';
  try {
    if (req.body.do === 'use') {
      const r = proposals.use(req.params.id, req.user.id);
      return back(res, `Used. It is in the rulebook as Trying (version ${r.version}).`, false, `#rule-${r.ruleId}`);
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
    back(res, 'Claude is reading your choices. The suggestions appear under their rules.', false, '#learning');
  } catch (e) { back(res, e.message, true, '#learning'); }
});

// ---------------------------------------------------------------- the brand book (knowledge, not rules)
const fontUrl = f => `/static/fonts/${f.name}`;
const SWATCHES = [['cream', 'Cream', 'the ground'], ['ink', 'Ink', 'the structure'], ['pink', 'Pink', 'the impulse: where to go next'], ['paper', 'Paper', 'the lift'],
  ['butter', 'Butter', 'accent'], ['yellow', 'Yellow', 'accent'], ['mint', 'Mint', 'accent'], ['sky', 'Sky', 'accent'], ['orange', 'Orange', 'accent'],
  ['lilac', 'Lilac', 'accent'], ['tagRed', 'Tag red', 'accent']];

brand.get('/brand/book', requireUser, (req, res) => {
  res.send(page(req, 'Brand book', html`
    ${pageHead({ title: 'Brand brain', lead: 'FeedMe\'s brand book as knowledge: its colours, typefaces, the face and what it says. The platform takes from it only what a job needs: the statics and the video words use its colours and fonts, and the adaptation chat looks it up when you ask about colours, fonts, the logo or the mascot. It is not in the rulebook, so it never decides how a save is adapted or produced.' })}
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
