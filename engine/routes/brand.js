import { Router } from 'express';
import { one, all, run, tx, snapshotBrand, brandVersion } from '../lib/db.js';
import { html, page, pageHead, flash, options, tabs } from '../lib/html.js';
import * as book from '../lib/brandbook.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { endClipCard, endClipRoutes } from './end-clip.js';

export const brand = Router();
brand.use(endClipRoutes);
const STATUSES = ['to fill', 'to confirm', 'to create', 'fixed', 'ok'];
// The rulebook steers the work; the brand book is knowledge to look up (lib/brandbook.js).
const BRAND_TABS = [['/brand', 'Rulebook'], ['/brand/book', 'Brand book']];

brand.get('/brand', requireUser, (req, res) => {
  const rules = all('SELECT * FROM brand_rules ORDER BY position');
  const v = brandVersion();
  const admin = req.user.role === 'admin';
  const empty = rules.filter(r => !String(r.rule || '').trim());
  res.send(page(req, 'Brand brain', html`
    ${flash(req)}
    ${pageHead({ title: 'Brand brain', pill: html`<span class="pill">version ${v}</span>`,
      lead: 'The rulebook Dumitru judges against at Gate 1 and Claude scores against. It comes first in every prompt and wins when a note disagrees. Every save creates a new version.' })}
    ${tabs(BRAND_TABS, req.path)}
    ${empty.length ? html`<div class="verdict warn">Not filled yet: ${empty.map(r => r.section).join(', ')}. <span class="small">Claude does not see an empty section, so nothing can be built on it. Ads claim and offer only what the Offer sections say.</span></div>` : ''}
    <div class="doc-layout">
      <nav class="doc-toc" aria-label="Rules">${rules.map(r => html`<a href="#rule-${r.id}"><i class="st st-${String(r.status).replace(/\s+/g, '-')}" aria-hidden="true"></i>${r.section}</a>`)}</nav>
      <form method="post" action="/brand" class="stack doc" data-dirty>
        ${rules.map(r => html`<fieldset class="card rule" id="rule-${r.id}">
          <div class="row between"><input name="section_${r.id}" value="${r.section}" class="title-input" aria-label="Section" ${admin ? '' : 'readonly'}>
            <select name="status_${r.id}" aria-label="Status" ${admin ? '' : 'disabled'}>${options(STATUSES, r.status)}</select></div>
          <label class="doc-main"><span class="sr-only">What it means for FeedMe</span><textarea name="rule_${r.id}" rows="2" ${admin ? '' : 'readonly'} placeholder="${r.guide || 'What it means for FeedMe'}">${r.rule}</textarea></label>
          <div class="grid2 doc-examples">
            <label><span>Yes</span><textarea name="yes_${r.id}" rows="1" ${admin ? '' : 'readonly'} placeholder="A yes example">${r.yes_example}</textarea></label>
            <label><span>No</span><textarea name="no_${r.id}" rows="1" ${admin ? '' : 'readonly'} placeholder="A no example">${r.no_example}</textarea></label>
          </div>
        </fieldset>`)}
        ${admin ? html`<details class="card add"><summary>Add a rule</summary><div class="stack">
          <input name="new_section" placeholder="Section, e.g. Code: recurring format" aria-label="New section">
          <textarea name="new_rule" rows="2" placeholder="What it means" aria-label="What it means"></textarea></div></details>
          <div class="save-bar"><span>Unsaved changes</span><button class="primary">Save the rulebook (new version)</button></div>`
        : html`<p class="muted">Only Dumitru edits the rulebook.</p>`}
      </form>
    </div>
    ${endClipCard()}`));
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
  });
  const v = snapshotBrand(req.user.id);
  res.redirect(`/brand?ok=${encodeURIComponent(`Saved as version ${v}`)}`);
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
        <p class="muted">The brand book has no mascot. ${book.MASCOT.name} is the team's own and goes into a piece only when a person asks for it or ticks it.</p></section>
      <section class="card"><h2>What the book says</h2><p class="muted small">${book.SOURCE}. Reference for people, by chapter.</p>
        ${book.CHAPTERS.map(c => html`<details><summary><b>${c.title}</b> <span class="muted small">p. ${c.pages}</span></summary><p>${c.text}</p></details>`)}
        <p class="small muted">For other tools: <a href="/brand/book.json">/brand/book.json</a></p></section>
    </div>`));
});

brand.get('/brand/book.json', requireUser, (req, res) => {
  res.json({ source: book.SOURCE, use: 'Knowledge, not rules: take what a job needs (colours, fonts, the face, the name).',
    colours: book.COLOURS, fonts: Object.fromEntries(Object.entries(book.FONTS).map(([k, f]) => [k, { family: f.family, url: fontUrl(f) }])),
    face: { url: book.FACE.url, ink: book.FACE.ink, tongue: book.FACE.tongue }, name: book.NAME,
    mascot: { name: book.MASCOT.name, in_brand_book: book.MASCOT.inBook, rule: 'only when a person asks for it or ticks it' }, chapters: book.CHAPTERS });
});
