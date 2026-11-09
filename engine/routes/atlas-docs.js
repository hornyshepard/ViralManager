// The brand's documents, a tab of Atlas (lib/brand-docs.js; Dumitru, 9 Nov 2026). /atlas/docs lists the seven, each with
// how many sections the client wrote; /atlas/docs/:kind is one document, section by section, each with its question,
// the client's text, who wrote it and when, and its earlier versions. Vetto writes nothing here: the page only saves
// what a person typed. The help (how others thought, a draft on request) comes in later stages.
import { Router } from 'express';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as docs from '../lib/brand-docs.js';

export const atlasDocs = Router();

const back = (res, to, msg, bad = false) => {
  const [path, part] = to.split('#');
  res.redirect(`${path}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const anchor = key => `s-${String(key).replace(/[^a-z0-9_-]/gi, '-')}`;
const written = (n, of) => (n ? `${n} of ${of} sections written by you` : 'Nothing written yet');

atlasDocs.get('/atlas/docs', requireUser, (req, res) => {
  const rows = docs.list(docs.brandOf(req));
  res.send(page(req, 'Documents', html`${flash(req)}
    ${pageHead({ title: 'Documents', lead: 'Your brand’s strategy and plans, written by you. Start with any of them, skip any section, add your own. Each one asks a few plain questions; nothing is filled in for you.' })}
    <nav class="r16-doors" aria-label="The documents">${rows.map(d => html`<a class="r16-door" href="/atlas/docs/${d.kind}" id="doc-${d.kind}">
      <b>${d.name}</b><span>${d.line}</span>
      <span>${written(d.written, d.sections)}${d.last ? ` · last change ${localTime(d.last)}` : ''}</span></a>`)}</nav>`));
});

function section(kind, x, brandId) {
  const id = anchor(x.key);
  const earlier = x.versions ? docs.history(kind, x.key, brandId) : [];
  return html`<section class="card stack" id="${id}">
    <div class="card-head"><h2>${x.q}</h2>${x.own ? html`<span class="pill">your section</span>` : ''}</div>
    ${x.hint ? html`<p class="small muted">${x.hint}</p>` : ''}
    ${x.text ? html`<p class="doc-text">${x.text}</p>
      <p class="small muted">Written by ${x.by_name || 'you'}, ${localTime(x.at)}.</p>` : ''}
    <details ${x.text ? '' : raw('open')}><summary class="small">${x.text ? 'Change it' : 'Write it'}</summary>
      <form method="post" action="/atlas/docs/${kind}/${encodeURIComponent(x.key)}" class="stack">
        <label class="sr-only" for="t-${id}">${x.q}</label>
        <textarea id="t-${id}" name="text" rows="4" maxlength="${docs.TEXT_MAX}" placeholder="${x.placeholder || ''}">${x.text}</textarea>
        <div class="form-actions"><button class="primary">Save</button></div>
      </form></details>
    ${earlier.length ? html`<details><summary class="small">Earlier versions (${earlier.length})</summary>
      <ul class="stack small">${earlier.map(v => html`<li><span class="muted">${v.by_name || 'Someone'}, ${localTime(v.at)}:</span>
        ${v.text ? v.text : html`<i>empty</i>`}
        <form method="post" action="/atlas/docs/${kind}/${encodeURIComponent(x.key)}/restore/${v.id}"><button class="link small">Bring this one back</button></form></li>`)}</ul>
    </details>` : ''}
    ${x.own ? html`<form method="post" action="/atlas/docs/${kind}/${encodeURIComponent(x.key)}/remove" onsubmit="return confirm('Take this section out? Its text stays in the history.')"><button class="link small">Take this section out</button></form>` : ''}
  </section>`;
}

atlasDocs.get('/atlas/docs/:kind', requireUser, (req, res, next) => {
  const brandId = docs.brandOf(req);
  const d = docs.read(req.params.kind, brandId);
  if (!d) return next();
  res.send(page(req, d.name, html`${flash(req)}
    ${pageHead({ back: ['/atlas/docs', 'Documents'], title: d.name, lead: d.line,
      pill: html`<span class="pill">${written(d.written, d.sections.length)}</span>` })}
    ${d.sections.map(x => section(d.kind, x, brandId))}
    <section class="card stack" id="add"><h2>A section of your own</h2>
      <p class="small muted">Anything this document should hold that the questions above don’t ask.</p>
      <form method="post" action="/atlas/docs/${d.kind}/own" class="stack">
        <label>Title or question <input name="title" required maxlength="${docs.TITLE_MAX}"></label>
        <label>Text <span class="meta">Optional: you can write it later.</span><textarea name="text" rows="3" maxlength="${docs.TEXT_MAX}"></textarea></label>
        <div class="form-actions"><button class="primary">Add the section</button></div>
      </form></section>`));
});

const to = (kind, key) => `/atlas/docs/${kind}#${anchor(key)}`;

atlasDocs.post('/atlas/docs/:kind/own', requireUser, (req, res) => {
  const { kind } = req.params;
  try {
    const key = docs.addOwn(kind, req.body?.title, req.body?.text, req.user.id, docs.brandOf(req));
    back(res, to(kind, key), 'Your section is added.');
  } catch (e) { back(res, `/atlas/docs/${docs.doc(kind) ? kind : ''}#add`, e.message, true); }
});

atlasDocs.post('/atlas/docs/:kind/:section', requireUser, (req, res) => {
  const { kind, section: key } = req.params;
  try {
    const r = docs.save(kind, key, req.body?.text, req.user.id, docs.brandOf(req));
    back(res, to(kind, key), r.changed ? 'Saved.' : 'Nothing changed.');
  } catch (e) { back(res, docs.doc(kind) ? `/atlas/docs/${kind}` : '/atlas/docs', e.message, true); }
});

atlasDocs.post('/atlas/docs/:kind/:section/restore/:version', requireUser, (req, res) => {
  const { kind, section: key, version } = req.params;
  try {
    const r = docs.restore(kind, key, version, req.user.id, docs.brandOf(req));
    back(res, to(kind, key), r.changed ? 'That version is back. The one before it is in the history.' : 'That is already the text shown.');
  } catch (e) { back(res, docs.doc(kind) ? `/atlas/docs/${kind}` : '/atlas/docs', e.message, true); }
});

atlasDocs.post('/atlas/docs/:kind/:section/remove', requireUser, (req, res) => {
  const { kind, section: key } = req.params;
  try {
    docs.removeOwn(kind, key, docs.brandOf(req));
    back(res, `/atlas/docs/${kind}#add`, 'The section is out. Its text stays in the history.');
  } catch (e) { back(res, docs.doc(kind) ? `/atlas/docs/${kind}` : '/atlas/docs', e.message, true); }
});
