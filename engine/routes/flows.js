// Vetto light (lib/flows.js, 13 Nov 2026, prototype): the light way in, next to the deep app.
// - /light: after Mercury OS: one line to say what you want (the Locus), ready starts (blueprints, From scratch,
//   Advanced = the app as it is), and the spaces made so far on a Timeline.
// - /flows/:id: one space, drawn by public/flows.js as a Flow (its steps as modules in a row, the one in focus clear,
//   the rest in fog) or as the Plan (the canvas: drag steps, add them; the Overview was dropped on 25 Nov 2026); it
//   saves through /flows/api/:id…, runs step by step and stops where a person picks or money would be spent.
// The light pages wear no menu and no top bar of the deep app (page(…, { start: true })): their own thin bar instead.
import fs from 'node:fs';
import { Router } from 'express';
import { html, raw, page, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as flows from '../lib/flows.js';
import * as talk from '../lib/talk.js';
import { brandNext } from '../lib/next.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import multer from 'multer';
import * as att from '../lib/attachments.js';
import * as spend from '../lib/spend.js';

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
const lightPage = (req, title, body, { script = false, horizon = false } = {}) => page(req, title, html`${assets(script)}${horizon ? raw(`<link rel="stylesheet" href="/static/horizon.css?v=${version('horizon.css')}">`) : ''}<div class="fl-shell fl-in-app">${body}</div>`);

const statusChip = s => { const [label, tone] = STATUS[s] || STATUS.draft; return html`<span class="fl-chip ${tone}">${label}</span>`; };
const msg = req => (req.query.err ? html`<p class="fl-flash bad" role="alert">${String(req.query.err)}</p>` : '');

// ---------------------------------------------------------------- what a person sends (lib/attachments.js)
// Pictures, PDFs and Office files, at most 6 with one message (a picture 10 MB, an Office file 20, a PDF 32); kept in memory
// until they are checked, then in the brand's own folder (R2). A file too big or too many say so in words, on the page.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: att.FILE_MB * 1024 * 1024, files: att.TURN_MAX } });
const FILE_ERRORS = { LIMIT_FILE_SIZE: `A file may be at most ${att.FILE_MB} MB (a picture ${att.IMAGE_MB}, an Office file ${att.OFFICE_MB}).`, LIMIT_FILE_COUNT: `Send at most ${att.TURN_MAX} files with one message.`, LIMIT_UNEXPECTED_FILE: `Send at most ${att.TURN_MAX} files with one message.` };
const takeFiles = (req, res, next) => upload.array('files', att.TURN_MAX)(req, res, e => {
  if (e) req.fileErr = new Error(FILE_ERRORS[e.code] || 'The files could not be read. Try again.');
  next();
});
const sent = req => (req.files || []).map(f => ({ name: f.originalname, mime: f.mimetype, buffer: f.buffer }));
// The attach control: a quiet button around the file field; the line under it says who reads what is sent.
const attachControl = cls => html`<label class="button quiet ${cls}" title="${att.READ_BY}">Attach<input type="file" name="files" class="sr-only" multiple accept="${att.ACCEPT}" data-picks></label>`;
// The pictures picked, as chips before they are sent (the page works without it: the form sends them the same).
const pickScript = raw(`<script>(() => { document.querySelectorAll('input[data-picks]').forEach(i => i.addEventListener('change', () => {
  const box = document.querySelector('[data-picked-for="' + i.form.id + '"]'); if (!box) return;
  box.replaceChildren(...[...i.files].map(f => { const li = document.createElement('li'); li.className = 'fl-chip tint'; li.textContent = f.name + ' · sent with your message'; return li; }));
  const note = document.createElement('li'); note.className = 'tk-files-note'; note.textContent = ${JSON.stringify(att.READ_BY)};
  if (i.files.length) box.append(note);
  box.hidden = !i.files.length; })); })();</script>`);
const usdOf = n => (n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);
// Before a turn reads what was sent: what it will cost and what is left of the cap. A line, never a stop (D8).
function readingLine(rows) {
  const waiting = rows.filter(a => ['uploaded', 'held'].includes(att.stateOf(a).state));   // a long document waiting for its pages costs nothing yet
  if (!waiting.length) return '';
  let left = '';
  try { const st = spend.status(); left = st.limits.cap === null ? ', no content cap set' : `, under the content cap ($${Math.max(0, st.limits.cap - st.month.total).toFixed(2)} of $${st.limits.cap.toFixed(2)} left)`; } catch { /* no brand */ }
  return `Reading ${waiting.map(a => a.ref).join(', ')} with your next message costs about ${usdOf(att.estimate(waiting, talk.TALK_USD))}${left}.`;
}
// Keep (step 4, PLAN.md §1.3): what was read stays in the talk until the person ticks what is right. A tick per fact, then
// one of three buttons: the ticked facts (they go to the almanac with their source), the file as a reference, or the look
// a site or brand book shows (a proposed version of the look stage, never approved here).
const keptLine = a => (!a?.kept_as && !a?.look_version ? ''
  : html`<p class="tk-meta">${[a.kept_as === 'fact' ? `Kept: ${(a.kept || []).length} ${(a.kept || []).length === 1 ? 'fact' : 'facts'}, in what Vetto knows.` : a.kept_as === 'reference' ? 'Kept as a reference.' : '',
    a.look_version ? `Look proposed as version ${a.look_version}: it counts after your yes on the look stage.` : ''].filter(Boolean).join(' ')}</p>`);
function keepForm(t, x, files) {
  const a = files.find(f => f.ref === x.ref && !f.removed_at);
  if (!a || a.status !== 'read') return '';
  const ticked = new Set(a.kept_as === 'fact' ? (a.kept || []).map(f => f.n) : []);
  const facts = x.role === 'reference' || x.radar || !Array.isArray(x.facts) ? [] : x.facts;
  const look = x.role !== 'reference' && (x.look?.colours?.length || x.look?.fonts?.length);
  return html`<form method="post" action="/flows/talk/${t.id}/attachments/${a.ref}/keep" aria-label="Keep from ${a.ref}">
    ${facts.length ? html`<ul class="tk-have">${facts.map((f, i) => html`<li><label class="check"><input type="checkbox" name="fact" value="${i + 1}"${ticked.has(i + 1) ? raw(' checked') : ''}>
      <span>${f.text}${f.quote ? html` <q>${f.quote}</q>` : ''} <small>${[x.source, f.where].filter(Boolean).join(', ')}</small></span></label></li>`)}</ul>` : ''}
    <p>${facts.length ? html`<button type="submit" name="as" value="fact" class="primary small">Keep the ticked facts</button> ` : ''}<button type="submit" name="as" value="reference" class="quiet small">Keep as a reference</button>${look ? html` <button type="submit" name="as" value="look" class="quiet small">Propose this look</button>` : ''}</p>
    ${keptLine(a)}
  </form>`;
}
const fileChips = (t, rows, me) => (rows.length ? html`<ul class="tk-files" aria-label="What you sent">${rows.map(a => {
  const s = att.stateOf(a);
  return html`<li class="fl-chip ${s.tone}">${a.url && !a.removed_at ? html`<a href="${a.url}" rel="noopener noreferrer" target="_blank"><b>${a.ref}</b> ${a.name}</a>`
    : a.removed_at || a.file_gone_at ? html`<b>${a.ref}</b> ${a.name}` : html`<a href="/flows/talk/${t.id}/attachments/${a.ref}"><b>${a.ref}</b> ${a.name}</a>`} · ${s.words}${!a.removed_at && Number(a.created_by) === Number(me)
    ? html`<form method="post" action="/flows/talk/${t.id}/attachments/${a.ref}/remove"><button type="submit" class="quiet small" aria-label="Remove ${a.ref}, ${a.name}">Remove</button></form>` : ''}${s.state === 'ask' && !a.removed_at
    ? html`<form method="post" action="/flows/talk/${t.id}/attachments/${a.ref}/read"><button type="submit" class="small" aria-label="Read ${a.ref} in Radar, about ${usdOf(att.view(a).read_usd || 0)}">Read it, about ${usdOf(att.view(a).read_usd || 0)}</button></form>` : ''}</li>`;
})}</ul>` : '');
// ---------------------------------------------------------------- /light
// Mercury OS (Jason Yuan, 2019) as the model (13 Nov 2026): one line to say what you want (the Locus), and the
// spaces made so far on a Timeline. Saying it makes a space named after it; inside, the steps are modules in a row.
// Blueprints: ready asks, for a first try.
const BLUEPRINTS = [
  ['3 TikToks from what our audience feels', 'From a feeling'],
  ['A campaign from the post that worked, with ads', 'Campaign'],
  ['Every week, 3 carousels from the trends we saved', 'Every week'],
];
// A space on the Timeline: its name, and its steps as a strip of dots in their spaces' colours (done ones filled).
const strip = f => html`<span class="fl-strip" aria-hidden="true">${f.nodes.slice(0, 16).map(n => html`<i class="fl-dot ${n.state}" data-space="${flows.kindOf(n.kind)?.space || 'hub'}"></i>`)}</span>`;

// "12 steps · at 8, Make videos · 16:30": how far a space is, and when it last moved.
const whereLine = f => {
  const order = f.nodes, wait = order.findIndex(n => n.state === 'waiting' || n.state === 'cost');
  const at = String(localTime(f.updated_at)).split(/,\s*/).pop();
  return [`${order.length} steps`, wait >= 0 ? `at ${wait + 1}, ${flows.kindOf(order[wait].kind).label}` : null, at].filter(Boolean).join(' · ');
};

// Horizon (24 Nov 2026, his pick from the Start study, vetto-start/horizon.html): a dark hill at the bottom of the screen,
// a thin band of colour on its edge (the colours of the spaces the typed plan goes through), the ask in the middle, four
// starts as words. Dawn on paper until 18:00, Night on the dark after it, by the device's clock (public/fx/horizon.js
// moves from one to the other while the page is open). Your plans wait on the hill behind one line; Make it raises the
// hill over the screen with the plan's name, then the plan opens. Without JavaScript it is the same form and the same
// list, standing still.
// The line's example (round 1 of the phase-6 test set: the first brand's food example showed on a bike shop and a café): from the
// brand's own kit when it names its category, else one that fits any brand.
const placeholderOf = () => { try { const c = String(brandCtx()?.words?.category || '').trim(); return c && c.length <= 40 ? `3 short videos about our ${c.toLowerCase()}` : '3 short videos for this week'; } catch { return '3 short videos for this week'; } };
const START_WORDS = [['From a feeling', BLUEPRINTS[0][0]], ['Campaign', BLUEPRINTS[1][0]], ['Every week', BLUEPRINTS[2][0]]];
flowsRouter.get('/light', requireUser, async (req, res) => {
  const list = flows.list();
  // The brand's one next step (lib/next.js): the same as Now's, the test file's and the MCP's. Where the onboarding ends.
  const step = await brandNext();
  const waiting = list.filter(f => f.status === 'waiting').length;
  res.send(lightPage(req, 'Start', html`
    <script>(() => { const q = new URLSearchParams(location.search).get('light'), h = new Date().getHours();
      document.documentElement.classList.toggle('hz-night', q ? q === 'night' : h >= 18 || h < 6); })();</script>
    <section class="hz" id="hz">
      <canvas class="hz-ground" id="hz-ground" aria-hidden="true"></canvas>
      <div class="hz-hero" id="hz-hero">
        <h1 id="hz-title">What do you want to make?</h1>
        <form method="post" action="/flows/chat" class="hz-locus" id="fl-locus" role="search" enctype="multipart/form-data">
          <label class="sr-only" for="fl-ask">What you want</label>
          <span class="hz-ghost" id="hz-ghost" aria-hidden="true"></span>
          <input id="fl-ask" name="ask" maxlength="${flows.ASK_MAX}" required autocomplete="off" spellcheck="false" value="${String(req.query.ask || '').slice(0, flows.ASK_MAX)}"
            placeholder="${placeholderOf()}" aria-describedby="fl-read">
          ${attachControl('hz-attach')}
          <button class="primary">Make it</button>
        </form>
        <p class="hz-read" id="fl-read" aria-live="polite"></p>
        <ul class="tk-files hz-files" data-picked-for="fl-locus" aria-label="Pictures to send" hidden></ul>
        ${msg(req)}
        <ul class="hz-starts" aria-label="Start from">
          ${START_WORDS.map(([label, ask]) => html`<li><form method="post" action="/flows/chat"><input type="hidden" name="ask" value="${ask}"><button type="submit" data-ask="${ask}" title="${ask}">${label}</button></form></li>`)}
          <li><form method="post" action="/flows/new"><button type="submit" data-ask="" title="An empty plan, your own steps">From scratch</button></form></li>
        </ul>
        <p class="hz-next" id="hz-next">Next: <a href="${step.href}">${step.label}</a>. ${step.why}</p>
      </div>
      ${list.length ? html`<button type="button" class="hz-door" id="hz-door" aria-expanded="false" aria-controls="hz-plans">${waiting ? html`<i class="hz-wait"></i>` : ''}<span>Your plans · ${list.length}${waiting ? ` · ${waiting === 1 ? 'one waits' : `${waiting} wait`} for you` : ''}</span>
        <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 7.5 6 4.5 9 7.5"/></svg></button>` : ''}
      <section class="hz-plans" id="hz-plans" aria-labelledby="fl-tl-h">
        <header><h2 id="fl-tl-h">Your plans</h2><button type="button" class="hz-close" id="hz-close">Back to start <kbd>Esc</kbd></button></header>
        ${list.length ? html`<ul>${list.map((f, i) => html`<li style="--i:${i}"><a href="/flows/${f.id}" class="hz-plan">
            <span class="hz-pn"><b>${f.name}</b><small>${whereLine(f)}</small></span>${strip(f)}${statusChip(f.status)}</a></li>`)}</ul>`
        : html`<p class="hz-empty">Nothing yet. Say what you want, or pick a start.</p>`}
      </section>
      <div class="hz-made" id="hz-made" aria-live="polite"><h2 id="hz-made-h"></h2><p id="hz-made-p"></p></div>
    </section>
    <script type="module" src="/static/fx/horizon.js?v=${version('fx/horizon.js')}"></script>${pickScript}`, { horizon: true }));
});

// What Vetto understood, while the person types (no paid call: plain words, lib/flows.js preview).
flowsRouter.get('/flows/api/read', requireUser, (req, res) => res.json({ ok: true, ...flows.preview(String(req.query.ask || '').slice(0, flows.ASK_MAX), String(req.query.format || '') || null) }));

flowsRouter.get('/flows', requireUser, (req, res) => res.redirect('/light'));

// Saying what you want starts a talk (lib/talk.js, 8 Dec 2026): Vetto reads it, looks in what it knows, asks what is
// missing and recommends 1 or 2 ways; the plan is drawn only after the person picks one. A format button (older pages)
// is said as words.
// Pictures sent with the ask (lib/attachments.js, PLAN.md §1): checked first, then a talk is opened for them, kept as A1,
// A2… and read in its first turn.
flowsRouter.post('/flows/chat', requireUser, takeFiles, async (req, res) => {
  const format = flows.FORMAT_LABELS[req.body?.format] || '';
  const ask = [String(req.body?.ask || '').trim(), format].filter(Boolean).join(' · ');
  const back = e => res.redirect(`/light?ask=${encodeURIComponent(ask.slice(0, flows.ASK_MAX))}&err=${encodeURIComponent(e.message)}`);
  if (!ask) return res.redirect(`/light?err=${encodeURIComponent('Write what you want first.')}`);
  try {
    if (req.fileErr) throw req.fileErr;
    let id = null;
    if (att.check(sent(req)).length) { id = talk.open(req.user.id).id; await att.add(id, sent(req), { userId: req.user.id }); }
    const t = await talk.say(id, ask, { userId: req.user.id });
    res.redirect(`/flows/talk/${t.id}`);
  } catch (e) { back(e); }
});

// ---------------------------------------------------------------- /flows/talk/:id
// The talk: what was said, then Vetto's last turn: what it understood, what it already knows (with where from), what is
// missing, its one question with answers to tap, or the ways it recommends, each with why, its steps, its stops for the
// person and its cost. While Vetto thinks, the page shows what it is doing and a tip (the interview, [15:15]).
const TIPS = [
  'Vetto looks in what it already knows before it asks you anything.',
  'Nothing is posted without your yes.',
  'Every step that costs money stops for a yes first.',
  'A plan is a starting point: you can change every step after.',
  'Your no is kept with its reason, so Vetto does not propose it again.',
];
const money = n => `${Number(n).toFixed(2).replace(/\.00$/, '')} USD`;
const wayMeta = w => [`${w.count} ${w.count === 1 ? 'piece' : 'pieces'}`, `stops for you ${w.picks} ${w.picks === 1 ? 'time' : 'times'}`,
  w.usd ? `about ${money(w.usd)}, only after your yes` : 'nothing to pay'].join(' · ');
const sayForm = (t, text, label, cls = '') => html`<form method="post" action="/flows/talk/${t.id}/say" class="tk-say-one"><input type="hidden" name="text" value="${text}"><button type="submit" class="${cls}">${label}</button></form>`;
const talkBody = (req, t) => {
  const r = t.reply || {}, open = t.status !== 'made', files = att.list(t.id, { removed: true });
  return html`<main class="tk" id="tk">
    <h1 class="tk-h">Before Vetto draws anything</h1>
    <ol class="tk-msgs">${t.messages.map(m => html`<li class="tk-msg ${m.who}"><span class="sr-only">${m.who === 'person' ? 'You' : 'Vetto'}: </span>${m.text}${m.attachments?.length ? html` <small>with ${m.attachments.join(', ')}</small>` : ''}</li>`)}</ol>
    ${msg(req)}
    ${open ? html`<section class="tk-reply" aria-label="Vetto's turn">
      ${r.understood ? html`<p class="tk-line"><b>What I understood</b> ${r.understood}</p>` : ''}
      ${r.have?.length ? html`<div class="tk-line"><b>What I already know</b><ul class="tk-have">${r.have.map(h => html`<li>${h.text} <small>${h.source}</small></li>`)}</ul></div>`
        : html`<p class="tk-line"><b>What I already know</b> Nothing about this yet.</p>`}
      ${r.sent?.length ? html`<div class="tk-line"><b>From what you sent</b><ul class="tk-have">${r.sent.map(x => (x.role === 'reference' ? html`<li>${x.about || 'Read.'} A reference: what it does is noted, never kept as facts about your brand. <small>${x.source}</small>${x.takeaways?.length ? html`<ul>${x.takeaways.map(n => html`<li>${n}</li>`)}</ul>` : ''}${keepForm(t, x, files)}</li>`
    : x.radar ? html`<li>${x.about || 'Read from its Radar analysis.'}${x.why ? ` Why you picked it: ${x.why}.` : ''} <small>${x.source}</small>${keepForm(t, x, files)}</li>`
    : Array.isArray(x.facts) ? html`<li>${x.about || 'Read.'}${x.pages ? ` (pages ${x.pages})` : ''} <small>${x.source}</small>${keepForm(t, x, files) || (x.facts.length ? html`<ul>${x.facts.map(f => html`<li>${f.text}${f.quote ? html` <q>${f.quote}</q>` : ''} <small>${[x.source, f.where].filter(Boolean).join(', ')}</small></li>`)}</ul>` : '')}</li>` : html`<li>${[x.shows || 'Seen.', x.colours?.length ? `Colours: ${x.colours.join(', ')}.` : '', x.text ? `Words on it: “${x.text}”.` : '', x.person ? 'A real person is in it: Vetto asks for their consent before changing or reusing them.' : ''].filter(Boolean).join(' ')} <small>${x.source}</small>${keepForm(t, x, files)}</li>`))}</ul></div>` : ''}
      ${r.missing?.length ? html`<p class="tk-line"><b>Still missing</b> ${r.missing.join(', ')}</p>` : ''}
      ${r.note ? html`<p class="tk-note">${r.note}${r.kit?.href ? html` <a href="${r.kit.href}">Fill in the brand kit</a>` : ''}</p>` : ''}
      ${r.link?.href ? html`<p><a class="button primary" href="${r.link.href}">${r.link.label}</a></p>` : ''}
      ${r.research ? html`<section class="tk-way" aria-label="The research stage">
        <h2>The research stage</h2>
        <ul class="tk-have">${r.research.directions.map(d => html`<li><b>${d.label}</b>: ${d.looks}</li>`)}</ul>
        <p>${r.research.next}</p>
        <p><a class="button primary" href="${r.research.href}">Open the research stage</a></p>
      </section>` : ''}
      ${r.options?.length ? html`<ul class="tk-options" aria-label="Answers">${r.options.map(o => html`<li>${sayForm(t, o, o)}</li>`)}</ul>` : ''}
      ${r.ways?.length ? html`<ul class="tk-ways" aria-label="Ways of working">${r.ways.map((w, i) => html`<li class="tk-way">
        <h2>${w.name}${i === 0 ? html` <span class="fl-chip tint">Recommended</span>` : ''}</h2>
        <p>${w.why}</p>
        <ol class="tk-steps">${w.labels.map(l => html`<li>${l}</li>`)}</ol>
        <p class="tk-meta">${wayMeta(w)}</p>
        ${w.price ? html`<p class="tk-meta">${w.price}</p>` : ''}
        <form method="post" action="/flows/talk/${t.id}/pick"><input type="hidden" name="way" value="${w.key}"><button type="submit" class="${i === 0 ? 'primary' : ''}">Use this way</button></form>
      </li>`)}</ul>` : ''}
    </section>
    ${fileChips(t, files, req.user.id)}
    <form method="post" action="/flows/talk/${t.id}/say" class="tk-answer" id="tk-answer" enctype="multipart/form-data">
      <label class="sr-only" for="tk-text">Your answer</label>
      <input id="tk-text" name="text" maxlength="${flows.ASK_MAX}" required autocomplete="off" placeholder="${r.ways?.length ? 'Or say what to change' : 'Your answer, in your words'}">
      ${files.filter(a => !a.removed_at).length < att.TALK_MAX ? attachControl('tk-attach') : ''}
      <button type="submit">Send</button>
    </form>
    <ul class="tk-files" data-picked-for="tk-answer" aria-label="Pictures to send" hidden></ul>
    ${readingLine(files) ? html`<p class="tk-note">${readingLine(files)}</p>` : ''}
    ${r.cost?.line ? html`<p class="tk-note">${r.cost.line}</p>` : ''}
    <p class="tk-wait" id="tk-wait" role="status" aria-live="polite" hidden></p>`
    : html`<p class="tk-line">The plan is drawn. <a class="button primary" href="/flows/${t.flow_id}">Open the plan</a></p>`}
    <p class="tk-foot"><a href="/light">Back to Start</a></p>
  </main>
  <script>(() => { const tips = ${raw(JSON.stringify(TIPS))}, w = document.getElementById('tk-wait'); if (!w) return;
    document.querySelectorAll('#tk form').forEach(f => f.addEventListener('submit', () => {
      document.querySelectorAll('#tk button').forEach(b => { b.disabled = true; });
      let i = Math.floor(Math.random() * tips.length); w.hidden = false;
      const say = () => { w.textContent = (f.action.endsWith('/pick') ? 'Drawing the steps of the way you picked… ' : 'Vetto is reading what it already knows… ') + tips[i++ % tips.length]; };
      say(); setInterval(say, 3500); })); })();</script>${pickScript}`;
};
flowsRouter.get('/flows/talk/:id', requireUser, numeric, (req, res, next) => {
  const t = talk.get(req.params.id);
  if (!t) return next();
  res.send(lightPage(req, 'Talk it through', talkBody(req, t)));
});
flowsRouter.post('/flows/talk/:id/say', requireUser, numeric, takeFiles, async (req, res) => {
  try {
    if (req.fileErr) throw req.fileErr;
    if (sent(req).length) {
      const t = talk.get(req.params.id);
      if (!t) throw new Error('That talk is gone.');
      if (t.status === 'made') throw new Error('This talk already has its plan. Start a new one on Start.');
      if (!String(req.body?.text || '').trim()) throw new Error('Write what you want first.');
      await att.add(t.id, sent(req), { userId: req.user.id });
    }
    await talk.say(req.params.id, String(req.body?.text || ''), { userId: req.user.id }); res.redirect(`/flows/talk/${req.params.id}`);
  } catch (e) { res.redirect(`/flows/talk/${req.params.id}?err=${encodeURIComponent(e.message)}`); }
});
// One file a person sent, for its chip's link: only inside its brand and talk, and only while it is kept.
flowsRouter.get('/flows/talk/:id/attachments/:ref', requireUser, numeric, (req, res, next) => {
  if (!talk.get(req.params.id)) return next();
  const f = att.fileOf(req.params.id, req.params.ref);
  if (!f) return next();
  res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${f.name.replace(/[^\w.-]+/g, '-')}"` }).sendFile(f.file);
});
// The yes to reading a post's Radar save: its estimate is on the button (lib/attachments.js readPost).
flowsRouter.post('/flows/talk/:id/attachments/:ref/read', requireUser, numeric, (req, res) => {
  try {
    if (!talk.get(req.params.id)) throw new Error('That talk is gone.');
    att.readPost(req.params.id, req.params.ref, { userId: req.user.id, saidIn: 'page' });
    res.redirect(`/flows/talk/${req.params.id}`);
  } catch (e) { res.redirect(`/flows/talk/${req.params.id}?err=${encodeURIComponent(e.message)}`); }
});
// Keep what was read (step 4): the ticked facts, the file as a reference, or the look it shows as a proposal.
flowsRouter.post('/flows/talk/:id/attachments/:ref/keep', requireUser, numeric, (req, res) => {
  try {
    if (!talk.get(req.params.id)) throw new Error('That talk is gone.');
    const ticked = [].concat(req.body?.fact ?? []).map(Number);
    att.keep(req.params.id, req.params.ref, { facts: ticked, as: String(req.body?.as || 'fact'), userId: req.user.id });
    res.redirect(`/flows/talk/${req.params.id}`);
  } catch (e) { res.redirect(`/flows/talk/${req.params.id}?err=${encodeURIComponent(e.message)}`); }
});
// The person who sent a file removes it (D7): the file goes, its number stays.
flowsRouter.post('/flows/talk/:id/attachments/:ref/remove', requireUser, numeric, (req, res) => {
  try {
    if (!talk.get(req.params.id)) throw new Error('That talk is gone.');
    att.remove(req.params.id, req.params.ref, { userId: req.user.id });
    res.redirect(`/flows/talk/${req.params.id}`);
  } catch (e) { res.redirect(`/flows/talk/${req.params.id}?err=${encodeURIComponent(e.message)}`); }
});
flowsRouter.post('/flows/talk/:id/pick', requireUser, numeric, (req, res) => {
  try { const { flow } = talk.pick(req.params.id, String(req.body?.way || ''), { userId: req.user.id, tapped: 'Use this way' }); res.redirect(`/flows/${flow.id}`); }
  catch (e) { res.redirect(`/flows/talk/${req.params.id}?err=${encodeURIComponent(e.message)}`); }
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
  flow: { id: f.id, name: f.name, ask: f.ask, origin: f.origin, status: f.status, nodes: f.nodes, edges: f.edges, rules: f.rules,
    count: f.count || flows.readAsk(f.ask || '').count, base: f.updated_at },
  catalog: flows.CATALOG, groups: flows.GROUPS, nodesMax: flows.NODES_MAX,
  // the param sheet (Start 8): what the plan costs as drawn, and the files of its talk a reading step may name
  usd: flows.planUsd(f), over: flows.overCap(flows.planUsd(f)),
  files: f.talk_id ? att.list(f.talk_id).map(a => ({ ref: a.ref, kind: a.kind, name: a.name || a.url || a.ref })) : [],
  emailed: flows.sent.filter(m => m.flow === f.id).slice(0, 1).map(m => ({ to: m.to ? 'you' : null, at: m.at }))[0] || null,
});

flowsRouter.get('/flows/:id', requireUser, numeric, (req, res, next) => {
  const f = flows.get(req.params.id);
  if (!f) return next();
  const data = JSON.stringify(clientData(f)).replace(/</g, '\\u003c');
  res.send(lightPage(req, f.name, html`
    <div id="fl" data-view="${['plan', 'flow'].includes(req.query.view) ? req.query.view : ''}">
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
  return flows.answer(req.params.id, b.node, { pick: b.pick ?? null, own: b.own || '', yes: b.yes ?? null, model: b.model || null, words: b.words || '' }, { userId: req.user.id });
}));
// a change in words on a drawn plan (Start 8, C81): a before/after first; applied only with confirm (the person's yes)
flowsRouter.post('/flows/api/:id/change', requireUser, numeric, (req, res) => {
  try {
    const b = req.body || {};
    const c = flows.changeInWords(req.params.id, b.text, { confirm: b.confirm === true, base: b.base ?? null });
    if (!c) return res.status(404).json({ ok: false, error: 'That flow is gone.' });
    res.json({ ok: true, change: c, ...clientData(flows.get(req.params.id)) });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
flowsRouter.post('/flows/api/:id/reset', requireUser, numeric, api(req => flows.reset(req.params.id)));
flowsRouter.post('/flows/api/:id/rules', requireUser, numeric, api(req => flows.setRules(req.params.id, req.body || {})));
