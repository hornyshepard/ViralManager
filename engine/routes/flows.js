// Vetto light (lib/flows.js, 13 Nov 2026, prototype): the light way in, next to the deep app.
// - /light: after Mercury OS: one line to say what you want (the Locus), ready starts (blueprints, From scratch,
//   Advanced = the app as it is), and the spaces made so far on a Timeline.
// - /flows/:id: one space, drawn by public/flows.js as a Flow (its steps as modules in a row, the one in focus clear,
//   the rest in fog) or as an Overview (the canvas: drag steps, join them); it
//   saves through /flows/api/:id…, runs step by step and stops where a person picks or money would be spent.
// The light pages wear no menu and no top bar of the deep app (page(…, { start: true })): their own thin bar instead.
import fs from 'node:fs';
import { Router } from 'express';
import { html, raw, page, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as flows from '../lib/flows.js';

export const flowsRouter = Router();

const version = f => { try { return fs.statSync(new URL(`../public/${f}`, import.meta.url)).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
// Lenis (MIT, public/vendor/lenis) smooths the row of a space; it loads before flows.js, which finds it on window.
// plan.js (the Plan view, 24 Nov 2026) loads before flows.js, which finds it on window.
const assets = (script = false) => raw(`<link rel="stylesheet" href="/static/flows.css?v=${version('flows.css')}">${script ? `<link rel="stylesheet" href="/static/plan.css?v=${version('plan.css')}"><script src="/static/vendor/lenis/lenis.min.js?v=1.3.27" defer></script><script src="/static/plan.js?v=${version('plan.js')}" defer></script><script src="/static/flows.js?v=${version('flows.js')}" defer></script>` : ''}`);
const numeric = (req, res, next) => (/^\d+$/.test(req.params.id) ? next() : next('route'));
const STATUS = { draft: ['Draft', ''], running: ['Running', 'tint'], waiting: ['Waits for you', 'warn'], done: ['Done', 'ok'] };

// The thin bar of the light pages: the wordmark, the flows, and the door to Advanced.
const bar = here => html`<header class="fl-bar">
  <a class="fl-mark" href="/light" aria-label="Vetto light, home"><span class="lockup">vetto</span><span class="fl-mode">light</span></a>
  <nav class="fl-bar-links" aria-label="Vetto light">
    <a href="/light#fl-tl-h" ${here === 'home' ? raw('aria-current="page"') : ''}>Spaces</a>
    <a class="button quiet" href="/" title="The full Vetto, as it is today">Advanced</a>
  </nav></header>`;
const lightPage = (req, title, body, { script = false } = {}) => page(req, title, html`${assets(script)}<div class="fl-shell fl-in-app">${body}</div>`);

const statusChip = s => { const [label, tone] = STATUS[s] || STATUS.draft; return html`<span class="fl-chip ${tone}">${label}</span>`; };
const msg = req => (req.query.err ? html`<p class="fl-flash bad" role="alert">${String(req.query.err)}</p>` : '');

// ---------------------------------------------------------------- /light
// Mercury OS (Jason Yuan, 2019) as the model (Dumitru, 13 Nov 2026): one line to say what you want (the Locus), and the
// spaces made so far on a Timeline. Saying it makes a space named after it; inside, the steps are modules in a row.
// Blueprints: ready asks, for a first try.
const BLUEPRINTS = [
  ['3 TikToks from what our audience feels', 'From a feeling'],
  ['A campaign from the post that worked, with ads', 'Campaign'],
  ['Every week, 3 carousels from the trends we saved', 'Every week'],
];
const dayOf = at => {
  const d = new Date(`${String(at).replace(' ', 'T')}Z`), today = new Date();
  const days = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 864e5);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
};
// A space on the Timeline: its name, and its steps as a strip of dots in their spaces' colours (done ones filled).
const strip = f => html`<span class="fl-strip" aria-hidden="true">${f.nodes.slice(0, 16).map(n => html`<i class="fl-dot ${n.state}" data-space="${flows.kindOf(n.kind)?.space || 'hub'}"></i>`)}</span>`;

// "12 steps · at 8, Make videos · 16:30": how far a space is, and when it last moved.
const whereLine = f => {
  const order = f.nodes, wait = order.findIndex(n => n.state === 'waiting' || n.state === 'cost');
  const at = String(localTime(f.updated_at)).split(/,\s*/).pop();
  return [`${order.length} steps`, wait >= 0 ? `at ${wait + 1}, ${flows.kindOf(order[wait].kind).label}` : null, at].filter(Boolean).join(' · ');
};

flowsRouter.get('/light', requireUser, (req, res) => {
  const list = flows.list();
  const days = [];
  for (const f of list) { const d = dayOf(f.updated_at); (days.at(-1)?.[0] === d ? days.at(-1)[1] : days[days.push([d, []]) - 1][1]).push(f); }
  res.send(lightPage(req, 'Start', html`
    <section class="fl-home">
      <h1>What do you want to make?</h1>
      <form method="post" action="/flows/chat" class="fl-locus" id="fl-locus" role="search">
        <label class="sr-only" for="fl-ask">What you want</label>
        <input id="fl-ask" name="ask" maxlength="${flows.ASK_MAX}" required autocomplete="off" spellcheck="false"
          placeholder="3 TikToks about ordering food with friends" aria-describedby="fl-read">
        <kbd aria-hidden="true">⌘K</kbd>
        <button class="primary">Make it</button>
      </form>
      <div class="fl-read" id="fl-read" aria-live="polite"></div>
      ${msg(req)}
      <nav class="fl-blueprints" aria-label="Start from">
        ${BLUEPRINTS.map(([ask, label]) => html`<form method="post" action="/flows/chat"><input type="hidden" name="ask" value="${ask}"><button class="fl-bp"><small>${label}</small>${ask}</button></form>`)}
      </nav>
      <form method="post" action="/flows/new" class="fl-scratch"><button class="quiet">Or start from scratch: an empty plan, your own steps</button></form>
    </section>
    <section class="fl-timeline" aria-labelledby="fl-tl-h">
      <h2 id="fl-tl-h">Your plans</h2>
      ${days.length ? days.map(([d, fs]) => html`<h3>${d}</h3><ul>${fs.map(f => html`<li><a href="/flows/${f.id}" class="fl-space-row">
          <b style="--vt: fl-space-${f.id}">${f.name}</b>${strip(f)}<span class="fl-meta">${whereLine(f)}</span>${statusChip(f.status)}</a></li>`)}</ul>`)
      : html`<p class="fl-meta">Nothing yet. Say what you want above, or pick a start.</p>`}
    </section>
    <script src="/static/flows.js?v=${version('flows.js')}" defer></script>`));
});

// What Vetto understood, while the person types (no paid call: plain words, lib/flows.js preview).
flowsRouter.get('/flows/api/read', requireUser, (req, res) => res.json({ ok: true, ...flows.preview(String(req.query.ask || '').slice(0, flows.ASK_MAX)) }));

flowsRouter.get('/flows', requireUser, (req, res) => res.redirect('/light'));

flowsRouter.post('/flows/chat', requireUser, (req, res) => {
  const ask = String(req.body?.ask || '').trim();
  if (!ask) return res.redirect(`/light?err=${encodeURIComponent('Write what you want first.')}`);
  const f = flows.create({ ask, origin: 'chat', userId: req.user.id });
  res.redirect(`/flows/${f.id}`);
});

flowsRouter.post('/flows/new', requireUser, (req, res) => {
  const f = flows.create({ origin: 'scratch', userId: req.user.id });
  res.redirect(`/flows/${f.id}`);
});

flowsRouter.post('/flows/:id/delete', requireUser, numeric, (req, res) => {
  flows.remove(req.params.id);
  res.redirect('/light');
});

// ---------------------------------------------------------------- /flows/:id
// What the page's script reads: the flow, the steps it may add, and who was emailed.
const clientData = f => ({
  flow: { id: f.id, name: f.name, ask: f.ask, origin: f.origin, status: f.status, nodes: f.nodes, edges: f.edges, rules: f.rules },
  catalog: flows.CATALOG, groups: flows.GROUPS, nodesMax: flows.NODES_MAX,
  emailed: flows.sent.filter(m => m.flow === f.id).slice(0, 1).map(m => ({ to: m.to ? 'you' : null, at: m.at }))[0] || null,
});

flowsRouter.get('/flows/:id', requireUser, numeric, (req, res, next) => {
  const f = flows.get(req.params.id);
  if (!f) return next();
  const data = JSON.stringify(clientData(f)).replace(/</g, '\\u003c');
  res.send(lightPage(req, f.name, html`
    <div id="fl" data-view="${['plan', 'overview', 'flow'].includes(req.query.view) ? req.query.view : ''}">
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
flowsRouter.post('/flows/api/:id/rules', requireUser, numeric, api(req => flows.setRules(req.params.id, req.body || {})));
