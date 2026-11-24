// Vetto light, one space (routes/flows.js, lib/flows.js; 13 Nov 2026 prototype, after Mercury OS). Three views of one flow:
// - Plan (a laptop, the default since 24 Nov 2026): the steps as cards on a canvas, with the motions of the Plan Motion
//   Lab (public/plan.js); a card opens its step in the Flow view, and an answer there brings you back to the Plan.
// - Flow (every screen): the steps as modules in a row, the one in focus clear, the rest in fog; a "+" between two adds
//   a step; the Locus at the bottom takes plain commands (pick 2, yes, add boost, start).
// - Overview (a laptop; a pinch out on the row): the whole plan from above, its steps as cards in Vetto's three stages
//   (Analysis, Production, Scaling), with its rules; a card opens its step, dragging one moves it, "+" adds one.
// The graph keeps the model of ngx-vflow and React Flow (external/, nothing copied): steps and lines from one step's
// output to the next one's input, never into a start and never in a loop.
// Every change is saved after a short pause to POST /flows/api/:id/save; Start runs the flow on the engine.
// /light: while the person types in the Locus, what Vetto understood (GET /flows/api/read: plain words, nothing paid)
// shows under it as the steps it would make, in their spaces' colours, with the picks and the cost before any yes.
(() => {
  const form = document.getElementById('fl-locus'), read = document.getElementById('fl-read');
  if (!form || !read) return;
  const input = form.querySelector('input');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let timer = 0, last = '';
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 4) { read.innerHTML = ''; read.classList.remove('in'); return; }
    timer = setTimeout(() => fetch(`/flows/api/read?ask=${encodeURIComponent(q)}`, { credentials: 'same-origin' }).then(r => r.json()).then(j => {
      if (!j.ok || q === last) return;
      last = q;
      read.innerHTML = `<p class="fl-meta">Vetto will make a plan with ${j.steps.length} steps · it stops ${j.picks} times for your pick${j.usd ? ` · about ${j.usd} USD, only after your yes` : ''}</p>
        <ol class="fl-read-steps">${j.steps.map((s, i) => `<li data-space="${esc(s.space)}"><i class="fl-dot" data-space="${esc(s.space)}"></i>${esc(s.label)}</li>`).join('')}</ol>`;
      read.classList.remove('in'); void read.offsetWidth; read.classList.add('in');
    }).catch(() => {}), 250);
  });
  document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.focus(); } });
})();

(() => {
  const host = document.getElementById('fl');
  if (!host) return;
  let D = JSON.parse(document.getElementById('fl-data').textContent);
  const ROW = 120, COL = 280;
  const narrow = matchMedia('(max-width: 767px)');
  const S = { view: narrow.matches ? 'flow' : host.dataset.view || (window.VettoPlan ? 'plan' : 'flow'), back: null, focus: null, adding: null, addLane: null, arrive: null, sel: null };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const K = k => D.catalog[k] || { label: k, sub: '', group: 'control' };
  const GROUP = Object.fromEntries(D.groups);
  const STATE = { idle: ['Not run', ''], done: ['Done', 'ok'], waiting: ['Your pick', 'warn'], cost: ['Needs a yes', 'warn'], skipped: ['Skipped', ''] };
  const chip = s => { const [l, t] = STATE[s] || STATE.idle; return `<span class="fl-chip ${t}">${l}</span>`; };
  const node = id => D.flow.nodes.find(n => n.id === id);

  // ---------------------------------------------------------------- the engine
  const call = (path, body) => fetch(`/flows/api/${D.flow.id}${path}`, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body || {}),
  }).then(async r => {
    const j = await r.json().catch(() => ({ ok: false, error: 'The engine did not answer. Try again.' }));
    if (!r.ok || j.ok === false) throw new Error(j.error || 'Could not save.');
    return j;
  });
  let saveTimer = 0;
  const graph = () => ({ name: D.flow.name, nodes: D.flow.nodes, edges: D.flow.edges });
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => call('/save', graph()).then(j => { D = j; status('Saved'); }).catch(e => status(e.message, true)), 500);
  }
  function act(path, body) {
    clearTimeout(saveTimer);
    const before = Object.fromEntries(D.flow.nodes.map(n => [n.id, n.state]));
    host.classList.add('working');
    return call(path, body).then(j => {
      D = j;
      // an answer given in the Flow view, after a card of the Plan opened it, goes back to the Plan, where it plays
      if (S.back === 'plan' && S.view === 'flow' && path === '/answer') { S.view = 'plan'; S.back = null; }
      // the steps that moved arrive one after another; the focus goes to the one that now waits
      S.arrive = ordered().filter(n => before[n.id] !== n.state).map(n => n.id);
      S.focus = focusDefault();
      render();
    }).catch(e => status(e.message, true)).finally(() => host.classList.remove('working'));
  }

  // ---------------------------------------------------------------- the frame of the page
  host.innerHTML = `<div class="fl-head">
      <label class="sr-only" for="fl-name">Name of the flow</label>
      <input id="fl-name" class="fl-name" maxlength="80" value="${esc(D.flow.name)}">
      <div class="fl-tools">
        <span id="fl-status" class="fl-meta" role="status"></span>
        <div class="fl-seg" role="group" aria-label="View">
          <button type="button" data-view="plan">Plan</button><button type="button" data-view="flow">Flow</button><button type="button" data-view="overview">Overview</button></div>
        <label class="fl-rule" title="The rules of this space: Vetto writes to you only when a step waits for you"><input type="checkbox" id="fl-email" ${D.flow.rules?.email === false ? '' : 'checked'}> Email me</label>
        <button type="button" class="quiet" id="fl-reset">Reset</button>
        <button type="button" class="primary" id="fl-start">Start</button>
        <button type="button" class="fl-where" id="fl-where" hidden></button>
      </div>
    </div>
    <nav class="fl-path" id="fl-path" aria-label="Where this plan stands"><span class="fl-path-line" aria-hidden="true"><i></i></span><span class="fl-path-dots"></span></nav>
    <div class="fl-body" id="fl-body"></div>`;
  const body = host.querySelector('#fl-body');
  const statusEl = host.querySelector('#fl-status');
  let statusTimer = 0;
  function status(text, bad = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle('bad', bad);
    clearTimeout(statusTimer);
    if (!bad) statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 2000);
  }
  host.querySelector('#fl-name').addEventListener('input', e => { D.flow.name = e.target.value; save(); });
  // the name morphs from its row on the Timeline (a cross-page view transition)
  host.querySelector('#fl-name').style.setProperty('--vt', `fl-space-${D.flow.id}`);
  host.querySelector('#fl-where').addEventListener('click', () => { S.view = 'flow'; S.focus = focusDefault(); render(); });
  host.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
  host.querySelector('#fl-start').addEventListener('click', () => act('/start', graph()).then(() => status('Running')));
  host.querySelector('#fl-reset').addEventListener('click', () => act('/reset'));
  host.querySelector('#fl-email').addEventListener('change', e => call('/rules', { email: e.target.checked }).then(j => { D = j; status(e.target.checked ? 'Vetto emails you when a step waits' : 'No email from this plan'); }).catch(err => status(err.message, true)));

  // ---------------------------------------------------------------- order and layout
  // Running order: starts first, then each step after all its parents (ties by their place, y then x).
  function ordered() {
    const ns = [...D.flow.nodes].sort((a, b) => a.y - b.y || a.x - b.x);
    const done = new Set(), out = [];
    while (out.length < ns.length) {
      const next = ns.find(n => !done.has(n.id) && D.flow.edges.filter(e => e.to === n.id).every(e => done.has(e.from)))
        || ns.find(n => !done.has(n.id));
      done.add(next.id); out.push(next);
    }
    return out;
  }
  // Each step one row under its deepest parent; the steps of a row side by side, centred.
  function layout() {
    const depth = {};
    for (const n of ordered()) depth[n.id] = Math.max(0, ...D.flow.edges.filter(e => e.to === n.id).map(e => (depth[e.from] ?? 0) + 1));
    const rows = {};
    for (const n of ordered()) (rows[depth[n.id]] ||= []).push(n);
    for (const [d, list] of Object.entries(rows)) list.forEach((n, i) => { n.x = Math.round((i - (list.length - 1) / 2) * COL); n.y = Number(d) * ROW; });
    save();
  }
  const reaches = (from, to) => {
    const stack = [from], seen = new Set();
    while (stack.length) { const x = stack.pop(); if (x === to) return true; if (seen.has(x)) continue; seen.add(x); D.flow.edges.filter(e => e.from === x).forEach(e => stack.push(e.to)); }
    return false;
  };
  function canJoin(from, to) {
    if (!from || !to || from === to) return false;
    if (K(node(to).kind).start) return false;
    if (D.flow.edges.some(e => e.from === from && e.to === to)) return false;
    return !reaches(to, from);
  }
  const newId = p => { let i = 1; while (D.flow.nodes.some(n => n.id === `${p}${i}`) || D.flow.edges.some(e => e.id === `${p}${i}`)) i++; return `${p}${i}`; };
  function removeSelected() {
    if (S.selEdge) D.flow.edges = D.flow.edges.filter(e => e.id !== S.selEdge);
    else if (S.sel) {
      const id = S.sel;
      // keep the chain whole: the parents of a removed step join its children
      const ins = D.flow.edges.filter(e => e.to === id).map(e => e.from), outs = D.flow.edges.filter(e => e.from === id).map(e => e.to);
      D.flow.nodes = D.flow.nodes.filter(n => n.id !== id);
      D.flow.edges = D.flow.edges.filter(e => e.from !== id && e.to !== id);
      for (const a of ins) for (const b of outs) if (canJoin(a, b)) D.flow.edges.push({ id: newId('e'), from: a, to: b });
    } else return;
    S.sel = null; S.selEdge = null;
    save(); render();
  }

  // ---------------------------------------------------------------- the chosen step: what it found, and the answer it waits for
  function stepDetail(n, { inList = false } = {}) {
    const k = K(n.kind), o = n.out || {};
    const items = (o.items || []).map(it => `<li class="${o.picked === it.title ? 'picked' : ''}">${esc(it.title)}${it.why ? `<small>${esc(it.why)}</small>` : ''}</li>`).join('');
    let ask = '';
    if (n.state === 'waiting') {
      ask = `<form class="fl-pick" data-node="${n.id}">
        ${(o.items || []).map((it, i) => `<label class="opt"><input type="radio" name="pick" value="${i}" ${i === 0 ? 'checked' : ''}><span>${esc(it.title)}${it.why ? `<small>${esc(it.why)}</small>` : ''}</span></label>`).join('')}
        ${n.kind === 'pick_approve' ? '' : `<label>Or write your own <input type="text" name="own" maxlength="200" placeholder="Your own words"></label>`}
        <div class="fl-actions"><button class="primary">${n.kind === 'pick_approve' ? 'Answer' : 'Pick'}</button></div>
        ${D.emailed ? '<p class="fl-note">Vetto emailed you when this step started waiting.</p>' : ''}</form>`;
    } else if (n.state === 'cost') {
      ask = `<div class="fl-pick"><p class="fl-cost" data-usd="${esc(o.usd)}">≈ ${esc(o.usd)} USD</p><p class="fl-note">${esc(o.text || '')} Nothing is spent without your yes.</p>
        <div class="fl-actions"><button type="button" class="primary" data-yes="${n.id}">Yes, go on</button><button type="button" data-no="${n.id}">No</button></div></div>`;
    }
    return `${o.text && n.state !== 'cost' ? `<p class="fl-out">${esc(o.text)}</p>` : ''}
      ${items && n.state !== 'waiting' ? `<ul class="fl-items">${items}</ul>` : ''}
      ${o.picked ? `<p class="fl-out"><b>Picked:</b> ${esc(o.picked)}</p>` : ''}
      ${ask}
      ${k.deep && !inList ? `<p class="fl-meta">The same work in the full app: <a href="${esc(k.deep)}">open it in Advanced</a>.</p>` : ''}`;
  }
  function wireAnswers(root) {
    root.querySelectorAll('form.fl-pick').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(f);
      act('/answer', { node: f.dataset.node, pick: fd.get('pick'), own: fd.get('own') || '' });
    }));
    root.querySelectorAll('[data-yes]').forEach(b => b.addEventListener('click', () => act('/answer', { node: b.dataset.yes, yes: true })));
    root.querySelectorAll('[data-no]').forEach(b => b.addEventListener('click', () => act('/answer', { node: b.dataset.no, yes: false })));
    root.querySelectorAll('[data-note]').forEach(t => t.addEventListener('input', () => { node(t.dataset.note).note = t.value; save(); }));
    root.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', removeSelected));
  }

  // ---------------------------------------------------------------- the flow (Mercury OS: modules in a row)
  // The steps are modules side by side, in running order. The one in focus is clear and takes its space's colour; the
  // others sit in fog (Kiri). A "+" between two modules (or Tab) opens an empty module with the steps that fit there.
  // When the engine answers, the modules that changed arrive one after another and the row glides to the one that waits.
  const SPACE = k => K(k).space || 'hub';
  const focusDefault = () => (ordered().find(n => n.state === 'waiting' || n.state === 'cost') || ordered().find(n => n.state === 'idle') || ordered().at(-1))?.id;
  function insertAfter(afterId, kind) {
    if (D.flow.nodes.length >= D.nodesMax) return status(`A plan holds at most ${D.nodesMax} steps.`, true);
    const at = node(afterId);
    const n = { id: newId('n'), kind, x: at ? at.x : 0, y: at ? at.y + ROW / 2 : 0, state: 'idle', out: null, note: '' };
    D.flow.nodes.push(n);
    if (at) {
      // a step put between two others takes the line between them
      const outs = D.flow.edges.filter(e => e.from === at.id);
      D.flow.edges = D.flow.edges.filter(e => e.from !== at.id);
      D.flow.edges.push({ id: newId('e'), from: at.id, to: n.id });
      for (const e of outs) D.flow.edges.push({ id: newId('e'), from: n.id, to: e.to });
    }
    S.focus = n.id; S.adding = null; S.arrive = [n.id];
    layout(); render();
  }
  // The steps that fit after a step: the next group of the usual order first, then the rest.
  function fitting(afterId) {
    const order = D.groups.map(([g]) => g), at = node(afterId);
    const from = at ? Math.max(0, order.indexOf(K(at.kind).group)) : 0;
    return Object.entries(D.catalog).filter(([, k]) => !k.start || !at)
      .sort(([, a], [, b]) => ((order.indexOf(a.group) - from + order.length) % order.length || order.length) - ((order.indexOf(b.group) - from + order.length) % order.length || order.length));
  }
  function addModule(afterId) {
    const list = fitting(afterId);
    return `<article class="fl-mod adding" role="listitem" aria-label="Add a step">
      <header class="fl-mod-head"><span class="fl-node-group">Add a step</span><button type="button" class="quiet" data-cancel-add>Close</button></header>
      <h2>What comes next?<span>Pick one, or say it in the line below.</span></h2>
      <div class="fl-mod-body" data-lenis-prevent>
        <div class="fl-suggest">${list.slice(0, 6).map(([key, k]) => `<button type="button" class="fl-sug" data-add="${key}" data-space="${k.space}"><i class="fl-dot" data-space="${k.space}"></i>${esc(k.label)}<small>${esc(k.sub)}</small></button>`).join('')}</div>
        <details class="fl-more"><summary>Every step</summary><div class="fl-suggest">${list.slice(6).map(([key, k]) => `<button type="button" class="fl-sug" data-add="${key}"><i class="fl-dot" data-space="${k.space}"></i>${esc(k.label)}<small>${esc(k.sub)}</small></button>`).join('')}</div></details>
      </div>
    </article>`;
  }
  function module(n, i) {
    const k = K(n.kind), arrive = S.arrive?.includes(n.id);
    return `<article class="fl-mod ${n.state}${n.id === S.focus ? ' focus' : ''}${arrive ? ' arrive' : ''}" data-id="${n.id}" data-space="${SPACE(n.kind)}"
        role="listitem" style="--vt: fl-m-${n.id}${arrive ? `; --i: ${S.arrive.indexOf(n.id)}` : ''}" tabindex="${n.id === S.focus ? 0 : -1}" aria-label="Step ${i + 1}: ${esc(k.label)}, ${STATE[n.state]?.[0] || ''}">
      <header class="fl-mod-head"><span class="fl-node-group"><i class="fl-dot" data-space="${SPACE(n.kind)}"></i>${i + 1} · ${esc(GROUP[k.group] || '')}</span>${chip(n.state)}</header>
      <h2>${esc(k.label)}<span>${esc(k.sub)}${k.usd && !/USD/.test(k.sub) ? ` · about ${k.usd.toFixed(2)} USD a piece` : ''}</span></h2>
      <div class="fl-mod-body" data-lenis-prevent-vertical>${stepDetail(n, { inList: true })}</div>
      <footer class="fl-mod-foot">${k.deep ? `<a href="${esc(k.deep)}">Open in Advanced</a>` : '<span></span>'}<button type="button" class="quiet" data-remove-id="${n.id}" aria-label="Remove ${esc(k.label)}">Remove</button></footer>
    </article>`;
  }

  // ---------------------------------------------------------------- the row's motion (Lenis, MIT, public/vendor/lenis)
  // The row scrolls smoothly with inertia, also from an ordinary mouse wheel (vertical turns into horizontal). The fog is
  // continuous: each module's distance from the middle sets how faded and how small it is (--d, transform and opacity
  // only). When the row comes to rest, the module nearest the middle takes the focus and the row settles on it. Glides
  // ease into stillness (expo out), as Mercury's choreography asks. Without Lenis, or with reduced motion, it jumps.
  const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const expoOut = t => (t === 1 ? 1 : 1 - 2 ** (-10 * t));
  let lenis = null, settleTimer = 0, touring = false;
  const trackEl = () => body.querySelector('#fl-track');
  const modEl = id => body.querySelector(`.fl-mod[data-id="${id}"]`);
  const centreOf = el => el.offsetLeft + el.offsetWidth / 2 - trackEl().clientWidth / 2;
  function glide(el, { duration = 1.1 } = {}) {
    const track = trackEl();
    if (!el || !track) return;
    const x = Math.max(0, centreOf(el));
    if (lenis && !REDUCED()) lenis.scrollTo(x, { duration, easing: expoOut });
    else track.scrollLeft = x;
  }
  function fog() {
    const track = trackEl();
    if (!track) return;
    const mid = track.scrollLeft + track.clientWidth / 2;
    for (const m of track.querySelectorAll('.fl-mod')) {
      const d = Math.abs(m.offsetLeft + m.offsetWidth / 2 - mid) / (m.offsetWidth + 16);
      m.style.setProperty('--d', Math.min(1, d).toFixed(3));
    }
  }
  function settle() {
    if (touring || S.view !== 'flow') return;
    const track = trackEl();
    if (!track || track.querySelector('.fl-mod.adding')) return;
    const mid = track.scrollLeft + track.clientWidth / 2;
    let best = null, gap = Infinity;
    for (const m of track.querySelectorAll('.fl-mod[data-id]')) {
      const g = Math.abs(m.offsetLeft + m.offsetWidth / 2 - mid);
      if (g < gap) { gap = g; best = m; }
    }
    if (!best) return;
    if (best.dataset.id !== S.focus) setFocus(best.dataset.id, { move: false });
    if (gap > 2) glide(best, { duration: .6 });
  }
  function mountMotion(track) {
    lenis?.destroy();
    lenis = null;
    if (window.Lenis) {
      lenis = new window.Lenis({ wrapper: track, content: track.firstElementChild, orientation: 'horizontal', gestureOrientation: 'both',
        autoRaf: true, allowNestedScroll: true, lerp: 0.09, wheelMultiplier: 0.9 });
      lenis.on('scroll', () => { fog(); clearTimeout(settleTimer); settleTimer = setTimeout(settle, 160); });
    } else track.addEventListener('scroll', () => { fog(); clearTimeout(settleTimer); settleTimer = setTimeout(settle, 160); }, { passive: true });
    fog();
  }
  // After the engine answers: the camera follows the steps that changed, one after another, then rests on the one that
  // waits (Mercury: motion guides the locus of attention).
  function tour(ids) {
    const stops = ids.filter(id => id !== S.focus).slice(-5).map(modEl).filter(Boolean);
    if (REDUCED() || !lenis || !stops.length) return glide(modEl(S.focus));
    touring = true;
    stops.push(modEl(S.focus));
    stops.forEach((el, i) => setTimeout(() => {
      glide(el, { duration: i === stops.length - 1 ? 1.1 : .55 });
      if (i === stops.length - 1) setTimeout(() => { touring = false; }, 1200);
    }, i * 420));
  }
  // A cost that arrives counts up to its figure (1.1 s, quartic out: the system's count).
  function countUp(el) {
    const to = Number(el.dataset.usd);
    if (!to || REDUCED()) return;
    const t0 = performance.now();
    const step = t => {
      const p = Math.min(1, (t - t0) / 1100), v = to * (1 - (1 - p) ** 4);
      el.textContent = `≈ ${v.toFixed(2)} USD`;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- the path: where the space stands, above the row
  // One line with a dot per step (the rebrand's flow path, section 11): it fills as steps are done, in each step's own
  // ramp; the dot in focus wears the indigo ring; a dot takes you to its step.
  function drawPath() {
    const path = host.querySelector('#fl-path');
    const steps = ordered();
    const done = steps.filter(n => n.state === 'done' || n.state === 'skipped').length;
    path.hidden = S.view !== 'flow' || !steps.length;
    path.style.setProperty('--p', steps.length > 1 ? (Math.max(0, done - 1) / (steps.length - 1)).toFixed(3) : 0);
    const was = path.dataset.n;
    path.dataset.n = steps.length;
    path.querySelector('.fl-path-dots').innerHTML = steps.map((n, i) => `<button type="button" class="fl-pdot ${n.state}${n.id === S.focus ? ' on' : ''}" data-go="${n.id}" data-space="${SPACE(n.kind)}" style="--i:${i}" aria-label="Step ${i + 1}: ${esc(K(n.kind).label)}"></button>`).join('');
    if (was !== String(steps.length)) { path.classList.remove('in'); void path.offsetWidth; path.classList.add('in'); }
    path.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => setFocus(b.dataset.go)));
  }

  function renderFlow() {
    body.className = 'fl-body flow';
    if (!node(S.focus)) S.focus = focusDefault();
    const steps = ordered();
    body.dataset.space = node(S.focus) ? SPACE(node(S.focus).kind) : 'hub';
    const kept = trackEl()?.scrollLeft || 0; // the row glides on from where it was
    const arrived = S.arrive || [];
    const plus = id => `<button type="button" class="fl-plus" data-after="${id}" aria-label="Add a step after ${esc(K(node(id).kind).label)}">+</button>`;
    body.innerHTML = `<div class="fl-track" id="fl-track"><div class="fl-rail" role="list" aria-label="The steps, in order">
        ${steps.map((n, i) => `${module(n, i)}${S.adding === n.id ? addModule(n.id) : plus(n.id)}`).join('')}
        ${steps.length ? '' : addModule(null)}
      </div></div>`;
    S.arrive = null;
    const track = trackEl();
    track.scrollLeft = kept;
    track.querySelectorAll('.fl-mod[data-id]').forEach(m => m.addEventListener('click', e => {
      if (e.target.closest('button, a, input, textarea, label, select, summary')) return;
      setFocus(m.dataset.id);
    }));
    track.querySelectorAll('[data-after]').forEach(b => b.addEventListener('click', () => { S.adding = b.dataset.after; S.focus = b.dataset.after; render(); }));
    track.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => insertAfter(S.adding ?? ordered().at(-1)?.id, b.dataset.add)));
    track.querySelector('[data-cancel-add]')?.addEventListener('click', () => { S.adding = null; render(); });
    track.querySelectorAll('[data-remove-id]').forEach(b => b.addEventListener('click', () => { S.sel = b.dataset.removeId; S.focus = null; removeSelected(); }));
    // a pinch (or ctrl + wheel) out on the row opens the overview, as in Mercury
    track.addEventListener('wheel', e => { if (e.ctrlKey && e.deltaY > 4) { e.preventDefault(); switchView('overview'); } }, { passive: false, capture: true });
    wireAnswers(body);
    mountMotion(track);
    track.querySelectorAll('.fl-mod.arrive .fl-cost[data-usd]').forEach(countUp);
    requestAnimationFrame(() => {
      const adding = track.querySelector('.fl-mod.adding');
      if (adding) return glide(adding, { duration: .8 });
      if (arrived.length > 1) return tour(arrived);
      glide(modEl(S.focus), { duration: kept ? 1.1 : 0.01 });
    });
  }
  function setFocus(id, { move = true, keys = false } = {}) {
    if (!node(id)) return;
    if (S.focus !== id) {
      S.focus = id;
      body.dataset.space = SPACE(node(id).kind);
      body.querySelectorAll('.fl-mod[data-id]').forEach(m => { const on = m.dataset.id === id; m.classList.toggle('focus', on); m.tabIndex = on ? 0 : -1; });
      host.querySelectorAll('.fl-pdot').forEach(d => d.classList.toggle('on', d.dataset.go === id));
      locusHints();
      fog();
    }
    const m = modEl(id);
    if (move) glide(m);
    if (keys) m?.focus({ preventScroll: true }); // the keyboard keeps its place; a wheel or a click does not move it
  }
  document.addEventListener('keydown', e => {
    if (S.view !== 'flow' || e.target.closest('input, textarea, select')) return;
    const steps = ordered(), i = steps.findIndex(n => n.id === S.focus);
    if (e.key === 'ArrowRight' && i < steps.length - 1) { e.preventDefault(); setFocus(steps[i + 1].id, { keys: true }); }
    if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); setFocus(steps[i - 1].id, { keys: true }); }
    if (e.key === 'Tab' && !e.shiftKey && e.target.closest('.fl-mod.focus')) { e.preventDefault(); S.adding = S.focus; render(); }
    if (e.key === 'Escape' && S.adding !== null) { S.adding = null; render(); }
  });

  // ---------------------------------------------------------------- the Locus: one line for every command
  // Mercury's Locus: say what you want instead of finding the button. Plain words, read here: "pick 2", "yes", "no",
  // "add boost", "start", "overview", "reset"; anything else on a step that waits is your own pick. ⌘K or / opens it.
  const locus = document.createElement('form');
  locus.className = 'fl-locus fl-locus-bar';
  locus.innerHTML = `<label class="sr-only" for="fl-say">Tell Vetto</label><input id="fl-say" autocomplete="off" spellcheck="false" placeholder="Tell Vetto: pick 1, yes, add a step, start…">
    <kbd aria-hidden="true">⌘K</kbd><div class="fl-hints" id="fl-hints"></div>`;
  host.appendChild(locus);
  const say = locus.querySelector('#fl-say');
  function hints() {
    const n = node(S.focus), out = [];
    if (n?.state === 'waiting') (n.out?.items || []).slice(0, 4).forEach((it, i) => out.push([`pick ${i + 1}`, it.title]));
    if (n?.state === 'cost') out.push(['yes', `spend about ${n.out.usd} USD`], ['no', 'stop here']);
    if (D.flow.status === 'draft' && D.flow.nodes.length) out.push(['start', 'run the steps']);
    out.push(['add ', 'a step after this one'], [S.view === 'flow' ? 'overview' : 'flow', S.view === 'flow' ? 'the whole plan from above' : 'the steps in a row']);
    if (D.flow.status !== 'draft') out.push(['reset', 'back to the start']);
    return out;
  }
  function locusHints() {
    const q = say.value.trim().toLowerCase();
    const list = hints().filter(([c]) => !q || c.startsWith(q) || q.startsWith(c.trim()));
    const addQ = q.match(/^add\s+(.+)/)?.[1];
    const steps = addQ ? Object.entries(D.catalog).filter(([, k]) => k.label.toLowerCase().includes(addQ)).slice(0, 4).map(([key, k]) => [`add ${k.label.toLowerCase()}`, k.sub, key]) : [];
    locus.querySelector('#fl-hints').innerHTML = [...steps, ...list].slice(0, 6).map(([c, d]) => `<button type="button" class="fl-hint" data-say="${esc(c)}" title="${esc(d)}"><b>${esc(c.trim())}</b> ${esc(d)}</button>`).join('');
    locus.querySelectorAll('[data-say]').forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); say.value = b.dataset.say; if (!b.dataset.say.endsWith(' ')) run(); else locusHints(); }));
  }
  function run() {
    const q = say.value.trim(), l = q.toLowerCase(), n = node(S.focus);
    say.value = '';
    if (!q) return;
    const pick = l.match(/^(?:pick\s*)?(\d)$/);
    if (pick && n?.state === 'waiting') return act('/answer', { node: n.id, pick: Number(pick[1]) - 1 });
    if (/^(yes|da|go|ok)\b/.test(l) && n?.state === 'cost') return act('/answer', { node: n.id, yes: true });
    if (/^(no|nu|stop)\b/.test(l) && n?.state === 'cost') return act('/answer', { node: n.id, yes: false });
    if (/^(start|run|pornește)$/.test(l)) return host.querySelector('#fl-start').click();
    if (/^(overview|canvas)$/.test(l)) return switchView('overview');
    if (/^(flow|row)$/.test(l)) return switchView('flow');
    if (/^reset$/.test(l)) return act('/reset');
    const add = l.match(/^add\s+(.+)/)?.[1];
    if (add) {
      const hit = Object.entries(D.catalog).find(([, k]) => k.label.toLowerCase() === add) || Object.entries(D.catalog).find(([, k]) => k.label.toLowerCase().includes(add));
      if (hit) { S.view = 'flow'; return insertAfter(S.focus || ordered().at(-1)?.id, hit[0]); }
      return status(`No step called “${add}”. Try: add boost, add brand check.`, true);
    }
    if (n?.state === 'waiting' && n.kind !== 'pick_approve') return act('/answer', { node: n.id, own: q });
    status('Vetto did not get that. Try: pick 1, yes, add boost, start.', true);
  }
  locus.addEventListener('submit', e => { e.preventDefault(); run(); });
  say.addEventListener('input', locusHints);
  say.addEventListener('focus', () => { locus.classList.add('open'); locusHints(); });
  say.addEventListener('blur', () => locus.classList.remove('open'));
  document.addEventListener('keydown', e => {
    if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !e.target.closest('input, textarea, select'))) { e.preventDefault(); say.focus(); }
    if (e.key === 'Escape' && document.activeElement === say) say.blur();
  });

  // ---------------------------------------------------------------- the overview (Mercury's pinch: the whole plan from above)
  // Every step as a small card, in the three stages of Vetto (Analysis, Production, Scaling), in running order, next to
  // the space's rules and the spaces that work on it. A card opens its step in the row; dragging a card moves the step
  // (before it runs); "+ Add a step" in a stage adds one there. Between the row and the overview each module morphs into
  // its card (a view transition): the zoom out and in of Mercury.
  const LANES = [
    ['analysis', 'Analysis', 'What do people feel, and what do we say?'],
    ['production', 'Production', 'What do we make, and is it good enough?'],
    ['scaling', 'Scaling', 'Did it work, and what do we grow?'],
  ];
  const LANE_OF_GROUP = { start: 'analysis', research: 'analysis', brand: 'analysis', plan: 'production', make: 'production', post: 'scaling', measure: 'scaling', control: 'scaling' };
  const laneOf = kind => (kind === 'pick_pain' ? 'analysis' : kind === 'pick_idea' || kind === 'pick_approve' ? 'production' : LANE_OF_GROUP[K(kind).group] || 'scaling');
  const SPACE_NAME = { hub: 'Hub', core: 'Core', lens: 'Lens', studio: 'Studio', signal: 'Signal', stage: 'Stage', atlas: 'Atlas' };
  function switchView(view, focus = null) {
    const go = () => { S.view = view; if (focus) S.focus = focus; render(); };
    if (!document.startViewTransition || REDUCED() || S.view === view) return go();
    const t = document.startViewTransition(go);
    for (const pr of [t.ready, t.finished, t.updateCallbackDone]) pr.catch(() => {});
  }
  // A new running order: the chain is rebuilt along it.
  function reorder(ids) {
    const byId = Object.fromEntries(D.flow.nodes.map(n => [n.id, n]));
    D.flow.nodes = ids.map((id, i) => Object.assign(byId[id], { x: 0, y: i * ROW }));
    D.flow.edges = ids.slice(1).map((id, i) => ({ id: `e${i + 1}`, from: ids[i], to: id }));
    save(); render();
  }
  const movable = () => D.flow.status === 'draft';
  function card(n, i) {
    const k = K(n.kind), o = n.out || {};
    const line = o.picked ? `Picked: ${o.picked}` : n.state === 'cost' ? `≈ ${o.usd} USD, needs your yes` : k.sub;
    return `<li class="fl-ov-card ${n.state}" data-id="${n.id}" data-space="${SPACE(n.kind)}" style="--vt: fl-m-${n.id}" ${movable() ? 'draggable="true"' : ''}>
      <button type="button" class="fl-ov-open" data-open="${n.id}" aria-label="Open step ${i + 1}: ${esc(k.label)}">
        <span class="fl-ov-top"><span class="fl-node-group"><i class="fl-dot" data-space="${SPACE(n.kind)}"></i>${i + 1} · ${esc(GROUP[k.group] || '')}</span>${['waiting', 'cost', 'skipped'].includes(n.state) ? chip(n.state) : ''}</span>
        <b>${esc(k.label)}</b><small>${esc(line)}</small>
      </button></li>`;
  }
  function renderOverview() {
    body.className = 'fl-body overview';
    const steps = ordered(), at = Object.fromEntries(steps.map((n, i) => [n.id, i]));
    const used = [...new Set(steps.map(n => SPACE(n.kind)))].filter(x => x !== 'hub');
    const est = steps.reduce((s, n) => s + (n.out?.usd || 0), 0), spent = steps.filter(n => n.out?.approved).reduce((s, n) => s + (n.out?.usd || 0), 0);
    const done = steps.filter(n => n.state === 'done').length;
    body.innerHTML = `<div class="fl-ov" data-lenis-prevent>
      <div class="fl-ov-lanes">${LANES.map(([key, name, q]) => {
        const mine = steps.filter(n => laneOf(n.kind) === key);
        return `<section class="fl-lane" data-lane="${key}" aria-label="${name}">
          <header><h3>${name}</h3><p>${q}</p></header>
          <ol class="fl-lane-cards" data-drop="${key}">${mine.map(n => card(n, at[n.id])).join('')}
            <li class="fl-ov-add">${S.addLane === key ? `<div class="fl-ov-pick">${Object.entries(D.catalog).filter(([kind, k]) => laneOf(kind) === key && !k.start)
              .map(([kind, k]) => `<button type="button" class="fl-sug" data-lane-add="${kind}"><i class="fl-dot" data-space="${k.space}"></i>${esc(k.label)}<small>${esc(k.sub)}</small></button>`).join('')}
              <button type="button" class="quiet" data-lane-close>Close</button></div>`
              : `<button type="button" class="fl-ov-plus" data-lane-open="${key}">+ Add a step</button>`}</li>
          </ol></section>`;
      }).join('')}</div>
      <aside class="fl-ov-side" aria-label="This plan">
        <section><h3>You asked</h3><p>${esc(D.flow.ask || 'Built by hand, step by step.')}</p></section>
        <section><h3>Where it stands</h3><p class="fl-ov-fig">${done}<span> of ${steps.length} steps done</span></p></section>
        <section><h3>Money</h3><p>${est ? `≈ ${est.toFixed(2)} USD asked so far · ${spent.toFixed(2)} USD with a yes` : 'Nothing paid asked yet. Every paid step waits for your yes.'}</p></section>
        <section><h3>Who works on it</h3><p class="fl-ov-who">${used.map(x => `<span data-space="${x}"><i class="fl-dot" data-space="${x}"></i>${SPACE_NAME[x]}</span>`).join('')}</p></section>
        <section><h3>Rules</h3><p>${D.flow.rules?.email === false ? 'No email from this plan.' : 'Vetto emails you when a step waits for you.'} Nothing is posted or paid without a yes.</p></section>
        ${movable() ? '<p class="fl-meta">Drag a card to move its step. Steps move until the plan starts.</p>' : ''}
      </aside></div>`;
    body.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => switchView('flow', b.dataset.open)));
    body.querySelectorAll('[data-lane-open]').forEach(b => b.addEventListener('click', () => { S.addLane = b.dataset.laneOpen; render(); }));
    body.querySelector('[data-lane-close]')?.addEventListener('click', () => { S.addLane = null; render(); });
    body.querySelectorAll('[data-lane-add]').forEach(b => b.addEventListener('click', () => {
      // a new step goes at the end of its stage: after the last step of this stage, or of the stages before it
      const order = LANES.map(l => l[0]), lane = S.addLane;
      const before = steps.filter(n => order.indexOf(laneOf(n.kind)) <= order.indexOf(lane)).at(-1);
      S.addLane = null;
      switchView('overview');
      insertAfter(before?.id ?? null, b.dataset.laneAdd);
      S.view = 'overview'; render();
    }));
    // dragging a card: dropped on a card it goes before it; dropped on a stage's empty end it goes last in that stage
    let dragId = null;
    body.querySelectorAll('.fl-ov-card[draggable]').forEach(c => {
      c.addEventListener('dragstart', e => { dragId = c.dataset.id; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
      c.addEventListener('dragend', () => { c.classList.remove('drag'); body.querySelectorAll('.over').forEach(x => x.classList.remove('over')); });
    });
    body.querySelectorAll('[data-drop]').forEach(list => {
      list.addEventListener('dragover', e => {
        if (!dragId) return;
        e.preventDefault();
        body.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
        (e.target.closest('.fl-ov-card') || list).classList.add('over');
      });
      list.addEventListener('drop', e => {
        if (!dragId) return;
        e.preventDefault();
        const ids = steps.map(n => n.id).filter(id => id !== dragId), target = e.target.closest('.fl-ov-card')?.dataset.id;
        if (target && target !== dragId) ids.splice(ids.indexOf(target), 0, dragId);
        else {
          const order = LANES.map(l => l[0]), lane = list.dataset.drop;
          const last = steps.filter(n => n.id !== dragId && order.indexOf(laneOf(n.kind)) <= order.indexOf(lane)).at(-1);
          ids.splice(last ? ids.indexOf(last.id) + 1 : 0, 0, dragId);
        }
        dragId = null;
        if (document.startViewTransition && !REDUCED()) document.startViewTransition(() => reorder(ids)).finished.catch(() => {});
        else reorder(ids);
      });
    });
  }

  // what the Plan view (public/plan.js) may read and do
  const planCtx = {
    data: () => D, ordered, save, act, status, newId,
    open: id => { S.back = 'plan'; switchView('flow', id); },
    spaceName: sp => SPACE_NAME[sp] || sp,
  };

  // ---------------------------------------------------------------- draw
  function render() {
    host.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === S.view)));
    const running = D.flow.status === 'running' || D.flow.status === 'waiting';
    const start = host.querySelector('#fl-start');
    // one action while it is a draft (Start); after that, where it stands, as a way to get there
    start.hidden = D.flow.status !== 'draft';
    start.disabled = !D.flow.nodes.length;
    const where = host.querySelector('#fl-where'), wait = ordered().find(n => n.state === 'waiting' || n.state === 'cost');
    where.hidden = D.flow.status === 'draft';
    where.className = `fl-where ${wait ? 'warn' : running ? 'tint' : 'ok'}`;
    where.textContent = wait ? `Waits for you at ${ordered().indexOf(wait) + 1} · ${K(wait.kind).label}` : running ? 'Running' : 'Done';
    host.querySelector('#fl-reset').hidden = D.flow.status === 'draft';
    host.dataset.view = S.view;
    if (S.view === 'flow') renderFlow();
    else if (S.view === 'plan' && window.VettoPlan) { lenis?.destroy(); lenis = null; window.VettoPlan.render(body, planCtx); }
    else { lenis?.destroy(); lenis = null; renderOverview(); }
    drawPath();
    locusHints();
  }
  render();
})();
