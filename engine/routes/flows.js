// Vetto light (lib/flows.js, 13 Nov 2026, prototype): the light way in, next to the deep app.
// - /light: three ways in: Chat (say what you want), From scratch (an empty canvas), Advanced (the app as it is);
//   below them, the flows made so far.
// - /flows/:id: one flow, drawn by public/flows.js as a canvas (drag steps, join them) or as a list (the phone); it
//   saves through /flows/api/:id…, runs step by step and stops where a person picks or money would be spent.
// The light pages wear no menu and no top bar of the deep app (page(…, { start: true })): their own thin bar instead.
import fs from 'node:fs';
import { Router } from 'express';
import { html, raw, page, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as flows from '../lib/flows.js';

export const flowsRouter = Router();

const version = f => { try { return fs.statSync(new URL(`../public/${f}`, import.meta.url)).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
const assets = (script = false) => raw(`<link rel="stylesheet" href="/static/flows.css?v=${version('flows.css')}">${script ? `<script src="/static/flows.js?v=${version('flows.js')}" defer></script>` : ''}`);
const numeric = (req, res, next) => (/^\d+$/.test(req.params.id) ? next() : next('route'));
const STATUS = { draft: ['Draft', ''], running: ['Running', 'tint'], waiting: ['Waits for you', 'warn'], done: ['Done', 'ok'] };

// The thin bar of the light pages: the wordmark, the flows, and the door to Advanced.
const bar = here => html`<header class="fl-bar">
  <a class="fl-mark" href="/light" aria-label="Vetto light, home"><span class="lockup">vetto</span><span class="fl-mode">light</span></a>
  <nav class="fl-bar-links" aria-label="Vetto light">
    <a href="/light" ${here === 'home' ? raw('aria-current="page"') : ''}>Flows</a>
    <a class="button quiet" href="/" title="The full Vetto, as it is today">Advanced</a>
  </nav></header>`;
const lightPage = (req, title, body, { script = false } = {}) => page(req, title, html`${assets(script)}<div class="fl-shell">${bar(req.path === '/light' ? 'home' : '')}<main id="main" tabindex="-1">${body}</main></div>`, { start: true });

const statusChip = s => { const [label, tone] = STATUS[s] || STATUS.draft; return html`<span class="fl-chip ${tone}">${label}</span>`; };
const msg = req => (req.query.err ? html`<p class="fl-flash bad" role="alert">${String(req.query.err)}</p>` : '');

// ---------------------------------------------------------------- /light
flowsRouter.get('/light', requireUser, (req, res) => {
  const list = flows.list();
  res.send(lightPage(req, 'Vetto light', html`
    <section class="fl-hero">
      <h1>What do you want to make?</h1>
      <p class="fl-lead">Say it in a sentence. Vetto draws the steps, runs them one by one, and emails you when a step needs your pick.</p>
      <form method="post" action="/flows/chat" class="fl-ask">
        <label class="sr-only" for="fl-ask">What you want</label>
        <textarea id="fl-ask" name="ask" rows="3" maxlength="${flows.ASK_MAX}" required
          placeholder="3 TikToks about ordering food with friends, for the FeedMe account"></textarea>
        <button class="primary">Draw the flow</button>
      </form>
      ${msg(req)}
    </section>
    <section class="fl-doors" aria-label="Other ways in">
      <form method="post" action="/flows/new" class="fl-door">
        <button><b>Start from scratch</b><span>An empty canvas. Drag the steps you want and join them.</span></button>
      </form>
      <a class="fl-door" href="/"><b>Advanced</b><span>The full Vetto, as it is today: every space, every setting.</span></a>
    </section>
    <section class="fl-list" aria-labelledby="fl-list-h">
      <h2 id="fl-list-h">Your flows</h2>
      ${list.length ? html`<ul>${list.map(f => html`<li><a href="/flows/${f.id}"><b>${f.name}</b>
          <span class="fl-meta">${f.origin === 'chat' ? 'From chat' : 'From scratch'} · ${f.nodes.length} steps · ${localTime(f.updated_at)}</span>
          ${statusChip(f.status)}</a></li>`)}</ul>`
      : html`<p class="fl-meta">None yet. Ask above, or start from scratch.</p>`}
    </section>`));
});

flowsRouter.get('/flows', requireUser, (req, res) => res.redirect('/light'));

flowsRouter.post('/flows/chat', requireUser, (req, res) => {
  const ask = String(req.body?.ask || '').trim();
  if (!ask) return res.redirect(`/light?err=${encodeURIComponent('Write what you want first.')}`);
  const f = flows.create({ ask, origin: 'chat', userId: req.user.id });
  res.redirect(`/flows/${f.id}`);
});

flowsRouter.post('/flows/new', requireUser, (req, res) => {
  const f = flows.create({ origin: 'scratch', userId: req.user.id });
  res.redirect(`/flows/${f.id}?view=canvas`);
});

flowsRouter.post('/flows/:id/delete', requireUser, numeric, (req, res) => {
  flows.remove(req.params.id);
  res.redirect('/light');
});

// ---------------------------------------------------------------- /flows/:id
// What the page's script reads: the flow, the steps it may add, and who was emailed.
const clientData = f => ({
  flow: { id: f.id, name: f.name, ask: f.ask, origin: f.origin, status: f.status, nodes: f.nodes, edges: f.edges },
  catalog: flows.CATALOG, groups: flows.GROUPS, nodesMax: flows.NODES_MAX,
  emailed: flows.sent.filter(m => m.flow === f.id).slice(0, 1).map(m => ({ to: m.to ? 'you' : null, at: m.at }))[0] || null,
});

flowsRouter.get('/flows/:id', requireUser, numeric, (req, res, next) => {
  const f = flows.get(req.params.id);
  if (!f) return next();
  const data = JSON.stringify(clientData(f)).replace(/</g, '\\u003c');
  res.send(lightPage(req, f.name, html`
    <div id="fl" data-view="${['canvas', 'list'].includes(req.query.view) ? req.query.view : ''}">
      <noscript><p>This page needs JavaScript. Turn it on in the browser and reload.</p>
        <ol>${f.nodes.map(n => html`<li>${flows.kindOf(n.kind).label} · ${n.state}</li>`)}</ol></noscript>
    </div>
    <script type="application/json" id="fl-data">${raw(data)}</script>`, { script: true }));
});

// ---------------------------------------------------------------- the API the page saves through
const api = fn => (req, res) => {
  try {
    const f = fn(req);
    if (!f) return res.status(404).json({ ok: false, error: 'That flow is gone.' });
    res.json({ ok: true, ...clientData(f) });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
};
flowsRouter.get('/flows/api/:id', requireUser, numeric, api(req => flows.get(req.params.id)));
flowsRouter.post('/flows/api/:id/save', requireUser, numeric, api(req => flows.save(req.params.id, req.body || {})));
flowsRouter.post('/flows/api/:id/start', requireUser, numeric, api(req => {
  if (req.body?.nodes) flows.save(req.params.id, req.body);
  flows.advance(req.params.id, { userId: req.user.id });
  return flows.get(req.params.id);
}));
flowsRouter.post('/flows/api/:id/answer', requireUser, numeric, api(req => {
  const b = req.body || {};
  return flows.answer(req.params.id, b.node, { pick: b.pick ?? null, own: b.own || '', yes: b.yes ?? null }, { userId: req.user.id });
}));
flowsRouter.post('/flows/api/:id/reset', requireUser, numeric, api(req => flows.reset(req.params.id)));
