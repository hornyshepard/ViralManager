import { Router } from 'express';
import { one, all, run, tx, snapshotBrand, brandVersion } from '../lib/db.js';
import { html, page, pageHead, flash, options } from '../lib/html.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { endClipCard, endClipRoutes } from './end-clip.js';

export const brand = Router();
brand.use(endClipRoutes);
const STATUSES = ['to fill', 'to confirm', 'to create', 'fixed', 'ok'];

brand.get('/brand', requireUser, (req, res) => {
  const rules = all('SELECT * FROM brand_rules ORDER BY position');
  const v = brandVersion();
  const admin = req.user.role === 'admin';
  const empty = rules.filter(r => !String(r.rule || '').trim());
  res.send(page(req, 'Brand brain', html`
    ${flash(req)}
    ${pageHead({ title: 'Brand brain', pill: html`<span class="pill">version ${v}</span>`,
      lead: 'The rulebook Dumitru judges against at Gate 1 and Claude scores against. It comes first in every prompt and wins when a note disagrees. Every save creates a new version.' })}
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
