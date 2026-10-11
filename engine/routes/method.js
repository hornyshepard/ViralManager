// The content method's notes (../method/notes, lib/method-checks.js), read only: the "why" behind a hint. One note as
// JSON for scripts, or as a small page when a browser opens the link. Only an id of a-z, 0-9 and "-" is looked up, and
// only inside the notes folder; anything else is a 404. Without the folder there is nothing to open, and the hints show
// without their "why".
import { Router } from 'express';
import { html, raw, page, pageHead } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { NOTE_ID, note } from '../lib/method-checks.js';

export const methodRouter = Router();

// What a note's status says about how sure it is (method/README.md "Status is honesty").
export const STATUS_WORDS = {
  converged: 'two or more sources agree', 'single-source': 'one source: a hypothesis', contested: 'sources disagree: a test settles it',
  ours: 'from our own work', 'time-sensitive': 'vendor facts and prices that age', dated: 'vendor facts and prices that age',
};
export const statusWord = s => STATUS_WORDS[s] || s || '';

methodRouter.get('/api/method/note/:id', requireUser, (req, res) => {
  const id = String(req.params.id || '');
  const n = NOTE_ID.test(id) ? note(id) : null;
  const wantsPage = req.accepts(['json', 'html']) === 'html';
  if (!n) return wantsPage ? res.status(404).send('No such note in the content method.') : res.status(404).json({ error: 'No such note.' });
  if (wantsPage) {
    return res.send(page(req, n.title, html`${pageHead({ back: ['/productions', 'Productions'], title: n.title, lead: `Content method · ${n.stage} · ${statusWord(n.status)}` })}
      <section class="card method-note">${raw(n.html)}
        ${n.links.length ? html`<p class="small muted">Read next: ${n.links.map((l, k) => html`${k ? ', ' : ''}<a href="/api/method/note/${l}">${l}</a>`)}</p>` : ''}
        <p class="small muted">A starting point, not a rule: the team decides, and a test can change it (method/notes/${n.stage}/${n.id}.md).</p></section>`));
  }
  res.json({ id: n.id, title: n.title, status: n.status, stage: n.stage, kind: n.kind, links: n.links, body: n.body });
});

// "why": a small button next to a hint that opens its note in a panel (the Popover API, placed by app.js like the "i"
// tips). The note is written into the page, so it opens without a request. `key` is unique on the page. Nothing when
// the note is missing (no method folder, or an id the notes do not have).
export function why(id, key) {
  const n = id ? note(id) : null;
  if (!n) return '';
  return html` <button type="button" class="link small" popovertarget="why-${key}" aria-label="Why: ${n.title}">why</button><div popover id="why-${key}" class="tip method-tip" role="dialog" aria-label="${n.title}">
    <b>${n.title}</b><span class="meta">${statusWord(n.status)}</span>${raw(n.html)}<span class="meta"><a href="/api/method/note/${n.id}">Open the note</a></span></div>`;
}

// The hints before a paid step (lib/production.js beforePaying), out in the open next to the approval: each with its
// "why". A suggestion (a contested note: try it or not) is marked as one. They never block: the tick says "Use anyway".
export function beforePayingView(list, place) {
  if (!list?.length) return '';
  const end = t => (/[.!?]$/.test(t) ? t : `${t}.`);
  return html`<div class="before-pay" id="before-pay-${place}"><p class="small"><span class="pill warn">${list.length} hint${list.length > 1 ? 's' : ''}</span>
      <b>Before you pay:</b> what may make a picture or a clip come back wrong. None of them stops it; you decide.</p>
    <ul class="small">${list.map((h, k) => html`<li>${h.kind === 'suggestion' ? html`<span class="pill tint">suggestion</span> ` : ''}${end(h.text)}${why(h.note, `${place}-${k}`)}</li>`)}</ul></div>`;
}
