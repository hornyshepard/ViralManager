// Core → Rules: the brand's own rules (lib/rules.js, Dec 2026). What Claude and the generators must never, always or prefer to do,
// and the switches for the logo, the wordmark, the mascot and AI-made people.
//   GET  /core/rules          the rules and the switches; an owner or an editor sees the forms, a viewer reads
//   POST /core/rules          { text, kind, applies_to } adds a rule; { id, remove: 1 } removes it; { id, text, kind, applies_to } changes it
//   POST /core/rules/switch   { name, value }
// The same as POST /api/v1/rules and /api/v1/rules/switch (lib/step-words.js TWINS): an owner or an editor writes.
import { Router } from 'express';
import { requireUser, requireEditor } from '../lib/auth.js';
import { canEdit } from '../lib/brand-request.js';
import { html, raw, page, pageHead, tabs, BRAND_TABS, flash, chip, localTime } from '../lib/html.js';
import * as rules from '../lib/rules.js';

export const rulesRouter = Router();

const KIND_WORD = { never: 'Never', always: 'Always', prefer: 'Prefer' };
const APPLIES_WORD = { all: 'Everything', image: 'Pictures', video: 'Clips', copy: 'Words' };
const SWITCH_WORD = {
  logo: ['The logo', 'Pictures and clips may show the logo. Off or not set: they never draw it; the logo is put on afterwards.'],
  wordmark: ['The brand name as a wordmark', 'Off: pictures and clips are told to show no brand name.'],
  mascot: ['The mascot', 'Off: the mascot is left out of the clips and the statics.'],
  ai_people: ['AI-made people', 'On: pictures may show people Vetto made. Off: never. Not set: only when the piece asks for them.'],
};
const VALUE_WORD = { default: 'Not set', on: 'On', off: 'Off' };
const back = (res, kind, msg) => res.redirect(`/core/rules?${kind}=${encodeURIComponent(msg)}`);
const options = (words, current) => Object.entries(words).map(([k, w]) => html`<option value="${k}" ${k === current ? raw('selected') : ''}>${w}</option>`);

function ruleRow(r, edit) {
  const who = r.set_by ? `${r.set_by}${r.set_at ? `, ${localTime(r.set_at)}` : ''}` : 'an older safety line';
  return html`<li class="card" id="rule-${r.id}">
    <p><b>${KIND_WORD[r.kind]}:</b> ${r.text} ${chip('tint', APPLIES_WORD[r.applies_to])}</p>
    <p class="small muted">Set by ${who}</p>
    ${edit ? html`<details><summary class="small">Change</summary>
      <form method="post" action="/core/rules" class="grid-form">
        <input type="hidden" name="id" value="${r.id}">
        <label class="span2">The rule <input name="text" maxlength="${rules.TEXT_MAX}" value="${r.text}" required></label>
        <label>Kind <select name="kind">${options(KIND_WORD, r.kind)}</select></label>
        <label>Applies to <select name="applies_to">${options(APPLIES_WORD, r.applies_to)}</select></label>
        <div class="form-actions"><button class="primary">Save</button></div>
      </form>
      <form method="post" action="/core/rules" onsubmit="return confirm('Remove this rule?')"><input type="hidden" name="id" value="${r.id}"><input type="hidden" name="remove" value="1"><button class="link">Remove</button></form>
    </details>` : ''}
  </li>`;
}

function switchRow(name, current, edit) {
  const [label, note] = SWITCH_WORD[name];
  return html`<li class="card"><p><b>${label}</b> ${chip(current === 'default' ? '' : current === 'on' ? 'ok' : 'warn', VALUE_WORD[current])}</p>
    <p class="small muted">${note}</p>
    ${edit ? html`<form method="post" action="/core/rules/switch" class="inline-form"><input type="hidden" name="name" value="${name}">
      <label class="sr-only" for="sw-${name}">${label}</label>
      <select id="sw-${name}" name="value">${options(VALUE_WORD, current)}</select><button class="link">Save</button></form>` : ''}
  </li>`;
}

rulesRouter.get('/core/rules', requireUser, (req, res) => {
  const edit = canEdit(req);
  const { rules: list, switches } = rules.readRules();
  const body = html`${tabs(BRAND_TABS, req.path)}
    ${pageHead({ title: 'Rules', lead: 'What this brand never, always or prefers to do. Vetto and Claude read these before they make a picture, a clip or words. The owner and the editors set them; a viewer reads.' })}
    ${flash(req)}
    <h2>Rules</h2>
    ${list.length ? html`<ul class="plain">${list.map(r => ruleRow(r, edit))}</ul>` : html`<div class="empty">No rule yet. Add the first one: for example "Never show the logo".</div>`}
    ${edit ? html`<details class="card" ${list.length ? '' : raw('open')}><summary>Add a rule</summary>
      <form method="post" action="/core/rules" class="grid-form">
        <label class="span2">The rule <input name="text" maxlength="${rules.TEXT_MAX}" placeholder="e.g. Never show the logo" required></label>
        <label>Kind <select name="kind">${options(KIND_WORD, 'never')}</select></label>
        <label>Applies to <select name="applies_to">${options(APPLIES_WORD, 'all')}</select></label>
        <div class="form-actions"><button class="primary">Add the rule</button></div>
      </form></details>` : html`<p class="small muted">The owner or an editor changes the rules.</p>`}
    <h2>Switches</h2>
    <ul class="plain">${rules.SWITCHES.map(n => switchRow(n, switches[n], edit))}</ul>`;
  res.send(page(req, 'Rules', body));
});

rulesRouter.post('/core/rules', requireUser, requireEditor, (req, res) => {
  const b = req.body || {};
  try {
    if (b.id) {
      const r = b.remove ? rules.setRule({ id: b.id, remove: true }, req.user.name) : rules.setRule({ id: b.id, text: b.text, kind: b.kind, applies_to: b.applies_to }, req.user.name);
      return back(res, 'ok', r.removed ? 'Rule removed.' : 'Rule saved.');
    }
    const r = rules.setRule({ text: b.text, kind: b.kind, applies_to: b.applies_to }, req.user.name);
    back(res, 'ok', r.unchanged ? 'That rule is already there.' : 'Rule added.');
  } catch (e) { back(res, 'err', e.message); }
});

rulesRouter.post('/core/rules/switch', requireUser, requireEditor, (req, res) => {
  try { rules.setSwitch(req.body?.name, req.body?.value); back(res, 'ok', 'Saved.'); } catch (e) { back(res, 'err', e.message); }
});
