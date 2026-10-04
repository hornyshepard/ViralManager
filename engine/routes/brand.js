import { Router } from 'express';
import { one, all, run, tx, snapshotBrand, brandVersion } from '../lib/db.js';
import { html, page, flash, options } from '../lib/html.js';
import { requireUser, requireAdmin } from '../lib/auth.js';

export const brand = Router();
const STATUSES = ['to fill', 'to confirm', 'to create', 'fixed', 'ok'];

brand.get('/brand', requireUser, (req, res) => {
  const rules = all('SELECT * FROM brand_rules ORDER BY position');
  const v = brandVersion();
  const admin = req.user.role === 'admin';
  const empty = rules.filter(r => !String(r.rule || '').trim());
  res.send(page(req, 'Brand brain', html`
    ${flash(req)}
    <div class="row between head"><h1>Brand brain</h1><span class="muted">version ${v}</span></div>
    <p class="muted">The rulebook is the standard Dumitru judges against at Gate 1 and the one Claude scores against. Every save creates a new version; every Claude score records the version it used.</p>
    <p class="muted">It comes first in every prompt and wins when a slip-box note disagrees. Every concept and line names what only FeedMe has that it is built on, taken from here.</p>
    ${empty.length ? html`<section class="card"><p><b>Not filled yet:</b> ${empty.map(r => r.section).join(', ')}.</p>
      <p class="small muted">Claude does not see an empty section, so nothing can be built on it. Ads claim and offer only what the Offer sections say.</p></section>` : ''}
    <form method="post" action="/brand" class="stack">
      ${rules.map(r => html`<fieldset class="card rule">
        <div class="row between"><input name="section_${r.id}" value="${r.section}" class="title-input" ${admin ? '' : 'readonly'}>
          <select name="status_${r.id}" ${admin ? '' : 'disabled'}>${options(STATUSES, r.status)}</select></div>
        <label>What it means for FeedMe <textarea name="rule_${r.id}" rows="2" placeholder="${r.guide || ''}" ${admin ? '' : 'readonly'}>${r.rule}</textarea></label>
        <div class="grid2">
          <label>YES, example <textarea name="yes_${r.id}" rows="2" ${admin ? '' : 'readonly'}>${r.yes_example}</textarea></label>
          <label>NO, example <textarea name="no_${r.id}" rows="2" ${admin ? '' : 'readonly'}>${r.no_example}</textarea></label>
        </div>
      </fieldset>`)}
      ${admin ? html`<fieldset class="card rule"><legend>New rule</legend>
        <input name="new_section" placeholder="Section, e.g. Code: recurring format">
        <textarea name="new_rule" rows="2" placeholder="What it means"></textarea></fieldset>
        <button class="primary sticky">Save the rulebook (new version)</button>`
      : html`<p class="muted">Only Dumitru edits the rulebook.</p>`}
    </form>`));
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
