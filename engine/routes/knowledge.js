import { Router } from 'express';
import { all, json } from '../lib/db.js';
import { html, raw, page, flash, localTime } from '../lib/html.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import * as kb from '../lib/knowledge.js';

export const knowledge = Router();

const TYPE_LABEL = { zettel: 'note', source: 'book', map: 'map', skill: 'skill' };
const pills = n => html`<span class="pill">${TYPE_LABEL[n.type] || n.type}</span>${n.kind ? html`<span class="pill">${n.kind}</span>` : ''}${
  n.level ? html`<span class="pill">level ${n.level}</span>` : ''}${n.status ? html`<span class="pill ${n.status === 'evergreen' ? 'ok' : ''}">${n.status}</span>` : ''}`;
const row = n => html`<a class="card item" href="/knowledge/${n.id}">
  <div class="row between"><b>${n.id}</b><span class="row">${pills(n)}</span></div>
  <p>${n.title}</p>${n.idea ? html`<p class="small muted clip">${n.idea}</p>` : ''}</a>`;

// Chips under a concept or an analysis: which notes it is built on.
export const kbChips = refs => (refs?.length ? html`<span class="row small">${refs.map(id => html`<a class="pill" href="/knowledge/${id}" title="${kb.note(id)?.title || ''}">${id}</a>`)}</span>` : '');

knowledge.get('/knowledge', requireUser, (req, res) => {
  const st = kb.status();
  const q = String(req.query.q || '').trim();
  const names = Object.fromEntries(kb.skills().map(s => [s.slug, `${s.code} · ${s.name}`]));
  const notes = q ? kb.search(q) : all(`SELECT * FROM kb_notes WHERE type = 'zettel' ORDER BY skill, id`);
  const bySkill = {};
  if (!q) for (const n of notes) (bySkill[n.skill || 'other'] ||= []).push(n);
  const books = q ? [] : all(`SELECT * FROM kb_notes WHERE type = 'source' ORDER BY id`);
  res.send(page(req, 'Knowledge', html`
    ${flash(req)}
    <div class="row between head"><h1>Knowledge base</h1>
      ${req.user.role === 'admin' ? html`<form method="post" action="/knowledge/sync"><button>Sync now</button></form>` : ''}</div>
    <p class="muted">The ADC knowledge base: principles, methods and cases from advertising and marketing books, one idea per note.
      Claude reads the notes that fit when it writes sprint concepts and Radar adaptations, and cites them by id.</p>
    <p class="small">${raw(st.cloned ? '' : '<b>Not downloaded yet.</b> ')}<a href="https://github.com/${st.repo}" target="_blank" rel="noopener">${st.repo}</a>
      · ${st.counts.zettel || 0} notes, ${st.counts.source || 0} books${st.counts.map ? `, ${st.counts.map} maps` : ''}
      · last sync ${st.lastSync ? localTime(st.lastSync) : 'never'}${st.commit ? ` · commit ${st.commit}` : ''}
      ${st.error ? html` · <span class="bad-text">${st.error}</span>` : ''}</p>
    <form method="get" action="/knowledge" class="row"><input name="q" value="${q}" placeholder="Search: insight, hook, poziționare, BRD-0201…"><button>Search</button>${q ? html`<a href="/knowledge">Clear</a>` : ''}</form>
    ${q ? html`<h2>${notes.length} result${notes.length === 1 ? '' : 's'}</h2><div class="cards">${notes.map(row)}</div>`
      : Object.entries(bySkill).map(([skill, list]) => html`<h2>${names[skill] || skill} <span class="small muted">${list.length}</span></h2><div class="cards">${list.map(row)}</div>`)}
    ${books.length ? html`<h2>Books</h2><div class="cards">${books.map(row)}</div>` : ''}
    ${!q && !notes.length ? html`<p class="muted">No notes yet. ${st.cloned ? 'The base is still being written; new notes arrive with the next sync (every 6 hours).' : 'Press "Sync now" to download the base.'}</p>` : ''}
  `));
});

knowledge.post('/knowledge/sync', requireUser, requireAdmin, async (req, res) => {
  try {
    const r = await kb.sync();
    res.redirect(`/knowledge?ok=${encodeURIComponent(`Synced: ${r.notes} notes indexed (commit ${r.commit}).`)}`);
  } catch (e) { res.redirect(`/knowledge?err=${encodeURIComponent(e.message)}`); }
});

knowledge.get('/knowledge/:id', requireUser, (req, res) => {
  const n = kb.note(req.params.id);
  if (!n) return res.status(404).send(page(req, 'Knowledge', html`<a class="crumb" href="/knowledge">← Knowledge</a><p>Note ${req.params.id} is not in the base (yet).</p>`));
  const like = `%"${n.id}"%`;
  const concepts = all(`SELECT c.id, c.hook, s.number FROM concepts c JOIN sprints s ON s.id = c.sprint_id WHERE c.kb_refs LIKE ? ORDER BY c.id DESC LIMIT 30`, like);
  const saves = all(`SELECT id, author_name, url, analysis FROM radar_items WHERE analysis LIKE ? ORDER BY id DESC LIMIT 30`, like)
    .filter(r => (json(r.analysis, {}).kb_refs || []).includes(n.id));
  res.send(page(req, 'Knowledge', html`
    <a class="crumb" href="/knowledge">← Knowledge</a>
    <section class="card prose">
      <div class="row between"><span class="small muted">${n.id}${n.skill ? ` · ${n.skill}` : ''}</span><span class="row">${pills(n)}</span></div>
      ${raw(kb.render(n.body))}
      <p class="small muted"><a href="https://github.com/${kb.KB_REPO}/blob/main/${n.path}" target="_blank" rel="noopener">${n.path}</a></p>
    </section>
    <section class="card"><h2>Used by the Engine</h2>
      ${concepts.length || saves.length ? html`<ul class="plain small">
        ${concepts.map(c => html`<li>Sprint ${c.number} concept: <a href="/concepts/${c.id}">${c.hook}</a></li>`)}
        ${saves.map(r => html`<li>Radar adaptations: <a href="/radar/${r.id}">#${r.id} ${r.author_name || r.url}</a></li>`)}</ul>`
      : html`<p class="muted small">Not used yet.</p>`}
    </section>`));
});
