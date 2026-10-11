// Our characters (lib/characters.js): /characters lists them, /characters/<id> shows one sheet, its pictures (which ones
// reach a model) and the pieces made with it. A first, plain version in the Option B system; vetto-design draws the final one.
// Reads only: the sheets are written by vetto-brand, and Dumitru approves the pictures there.
import { Router } from 'express';
import { all } from '../lib/db.js';
import { html, page, pageHead, chip, localTime, raw } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as characters from '../lib/characters.js';

export const charactersRouter = Router();
const css = raw('<link rel="stylesheet" href="/static/characters.css">');
const pictureUrl = (c, r) => `/characters/${c.id}/pictures/${encodeURIComponent(r.file)}`;
const statusChip = c => (c.status === 'approved' ? chip('ok', 'Approved') : chip('warn', 'Draft'));
const lookChip = c => chip('', characters.LOOKS[c.look]);
// The picture that stands for the character on a card: its approved face, else any approved picture, else the first.
const cover = c => characters.modelRefs(c, { max: 1 })[0] || c.refs.find(r => r.exists);

// The pieces made with a character: shot lists that cast it.
export function piecesWith(id) {
  return all(`SELECT id, title, kind, status, created_at FROM productions WHERE script LIKE ? ORDER BY id DESC LIMIT 50`, `%"character":"${id}"%`);
}
const PIECE_STATUS = { done: ['ok', 'Ready'], running: ['warn', 'Being made'], pictures: ['warn', 'Pictures to check'], error: ['bad', 'Stopped'], draft: ['', 'Draft'] };

charactersRouter.get('/characters', requireUser, (req, res) => {
  const list = characters.list();
  const body = html`${css}${pageHead({ title: 'Characters', lead: 'Our AI characters. Only the pictures Dumitru approved reach a model, and every piece made with them is marked AI.' })}
  ${list.length ? html`<div class="cards chars">${list.map(c => {
    const pic = cover(c);
    const approved = characters.modelRefs(c).length;
    const pieces = piecesWith(c.id).length;
    return html`<a class="card char-card" href="/characters/${c.id}">
      ${pic ? html`<img class="char-cover" src="${pictureUrl(c, pic)}" alt="${c.name}" loading="lazy">` : html`<div class="char-cover none" aria-hidden="true"></div>`}
      <div class="char-body"><h2>${c.name}</h2>
        <p class="chips-row">${lookChip(c)} ${statusChip(c)}</p>
        <p class="small muted">${approved} of ${c.refs.length} picture${c.refs.length === 1 ? '' : 's'} approved · ${pieces} piece${pieces === 1 ? '' : 's'}</p>
        ${c.who ? html`<p class="small clip">${c.who}</p>` : ''}</div></a>`;
  })}</div>`
  : html`<div class="empty"><p><b>No characters yet.</b></p><p class="small">A character appears here once its sheet is in system/characters.</p></div>`}`;
  res.send(page(req, 'Characters', body));
});

charactersRouter.get('/characters/:id', requireUser, (req, res, next) => {
  const c = characters.get(req.params.id);
  if (!c) return next();
  const pieces = piecesWith(c.id);
  const sent = new Set(characters.modelRefs(c).map(r => r.file));
  const body = html`${css}${pageHead({ back: ['/characters', 'Characters'], title: c.name, pill: html`${lookChip(c)} ${statusChip(c)}`, lead: c.who })}
  ${c.problems.length ? html`<section class="card warn-card"><h2>Check the sheet</h2><ul class="small">${c.problems.map(p => html`<li>${p}</li>`)}</ul>
    <p class="small muted">A picture with a problem is not sent to a model.</p></section>` : ''}
  <div class="grid2 char-grid">
    <section class="card"><h2>The sheet</h2>
      <dl class="dl">
        <dt>Look</dt><dd>${characters.LOOKS[c.look]}</dd>
        ${c.outfit ? html`<dt>Outfit</dt><dd>${c.outfit}</dd>` : ''}
        ${c.style ? html`<dt>Style</dt><dd>${c.style}</dd>` : ''}
        ${c.must_keep.length ? html`<dt>Always</dt><dd><ul class="plain">${c.must_keep.map(x => html`<li>${x}</li>`)}</ul></dd>` : ''}
        ${c.never.length ? html`<dt>Avoid</dt><dd><ul class="plain">${c.never.map(x => html`<li>${x}</li>`)}</ul></dd>` : ''}
        <dt>Status</dt><dd>${c.status === 'approved' ? `Approved${c.approved_by ? ` by ${c.approved_by}` : ''}${c.approved_at ? `, ${c.approved_at}` : ''}` : 'Draft: not approved yet'}</dd>
        <dt>AI</dt><dd>Yes. Every piece made with ${c.name} carries the AI label.</dd>
      </dl>
      ${c.precedents.length ? html`<h3>What worked in frame</h3><ul class="small plain">${c.precedents.map(x => html`<li>${x}</li>`)}</ul>` : ''}
      <p class="small muted">In a plan: write "with ${c.name}" in the plan chat or a remix. ${c.name} joins the fixed cast, with the approved pictures in every frame.</p>
    </section>
    <section class="card"><h2>Pictures</h2>
      <p class="small muted">${sent.size ? `${sent.size} approved: only these reach a model.` : 'None approved yet, so nothing is generated with this character.'}</p>
      <ul class="char-refs">${c.refs.map(r => html`<li>
        ${r.exists ? html`<a href="${pictureUrl(c, r)}" target="_blank" rel="noopener"><img src="${pictureUrl(c, r)}" alt="${c.name}, ${characters.ROLE_LABEL[r.role]}" loading="lazy"></a>` : html`<div class="missing">missing</div>`}
        <span class="small">${characters.ROLE_LABEL[r.role]}</span>
        ${sent.has(r.file) ? chip('ok', 'Approved') : chip('', 'Not approved')}</li>`)}</ul>
    </section>
  </div>
  <section class="card"><h2>Pieces made with ${c.name}</h2>
    ${pieces.length ? html`<ul class="char-pieces">${pieces.map(p => html`<li><a href="/productions/${p.id}">#${p.id} ${p.title || 'Untitled'}</a>
      ${chip(...(PIECE_STATUS[p.status] || ['', p.status]))}<span class="small muted">${localTime(p.created_at)}</span></li>`)}</ul>`
    : html`<p class="muted small">None yet.</p>`}
  </section>`;
  res.send(page(req, c.name, body));
});

// One of a character's pictures, only when its sheet lists it.
charactersRouter.get('/characters/:id/pictures/:file', requireUser, (req, res) => {
  const file = characters.refFile(req.params.id, req.params.file);
  if (!file) return res.status(404).send('Not found.');
  res.set('Cache-Control', 'private, max-age=300');
  // The checkout may sit under a dot folder (a worktree in .claude/): the file itself was checked against the sheet.
  res.sendFile(file, { dotfiles: 'allow' });
});
