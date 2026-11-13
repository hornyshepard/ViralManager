// Vetto light, one space (routes/flows.js, lib/flows.js; 13 Nov 2026 prototype, after Mercury OS). Two views of one flow:
// - Flow (every screen): the steps as modules in a row, the one in focus clear, the rest in fog; a "+" between two adds
//   a step; the Locus at the bottom takes plain commands (pick 2, yes, add boost, start).
// - Overview (a laptop; a pinch out on the row): the canvas: the steps on a board that pans and zooms. Drag a step from the palette onto the board (or tap it
//   to add it under the chosen one), drag from a step's bottom dot to another step's top dot to join them, drag a step to
//   move it. Delete removes the chosen step or line. A small map in the corner shows the whole flow; a click moves there.
// Ideas from ngx-vflow and React Flow (external/, nothing copied): a node has an input and an output handle, a line goes
// output → input only, never into a start and never in a loop; the layout puts each step one row under its parents.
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
      read.innerHTML = `<p class="fl-meta">Vetto will make a space with ${j.steps.length} steps · it stops ${j.picks} times for your pick${j.usd ? ` · about ${j.usd} USD, only after your yes` : ''}</p>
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
  const W = 240, H = 80, ROW = 120, COL = 280;
  const narrow = matchMedia('(max-width: 767px)');
  const S = { view: narrow.matches ? 'flow' : host.dataset.view || 'flow', focus: null, adding: null, arrive: null, sel: null, selEdge: null, pan: { x: 0, y: 0 }, z: 1, fitted: false };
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
          <button type="button" data-view="flow">Flow</button><button type="button" data-view="canvas">Overview</button></div>
        <label class="fl-rule" title="The rules of this space: Vetto writes to you only when a step waits for you"><input type="checkbox" id="fl-email" ${D.flow.rules?.email === false ? '' : 'checked'}> Email me</label>
        <button type="button" class="quiet" id="fl-reset">Reset</button>
        <button type="button" class="primary" id="fl-start">Start</button>
        <button type="button" class="fl-where" id="fl-where" hidden></button>
      </div>
    </div>
    <nav class="fl-path" id="fl-path" aria-label="Where this space stands"><span class="fl-path-line" aria-hidden="true"><i></i></span><span class="fl-path-dots"></span></nav>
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
  host.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { S.view = b.dataset.view; render(); }));
  host.querySelector('#fl-start').addEventListener('click', () => act('/start', graph()).then(() => status('Running')));
  host.querySelector('#fl-reset').addEventListener('click', () => act('/reset'));
  host.querySelector('#fl-email').addEventListener('change', e => call('/rules', { email: e.target.checked }).then(j => { D = j; status(e.target.checked ? 'Vetto emails you when a step waits' : 'No email from this space'); }).catch(err => status(err.message, true)));

  // ---------------------------------------------------------------- order and layout
  // Running order: starts first, then each step after all its parents (ties by height on the canvas).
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
  function addNode(kind, x, y, after = null) {
    if (D.flow.nodes.length >= D.nodesMax) return status(`A flow holds at most ${D.nodesMax} steps.`, true);
    const n = { id: newId('n'), kind, x: Math.round(x), y: Math.round(y), state: 'idle', out: null, note: '' };
    D.flow.nodes.push(n);
    if (after && canJoin(after, n.id)) D.flow.edges.push({ id: newId('e'), from: after, to: n.id });
    S.sel = n.id; S.selEdge = null;
    save(); render();
  }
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
  function panel() {
    const n = node(S.sel);
    if (!n) return '';
    const k = K(n.kind);
    return `<aside class="fl-panel" aria-label="The chosen step">
      <div class="fl-node-top"><span class="fl-node-group">${esc(GROUP[k.group] || '')}</span>${chip(n.state)}</div>
      <h2>${esc(k.label)}</h2><p class="fl-meta">${esc(k.sub)}${k.usd ? ` · about ${k.usd.toFixed(2)} USD a piece` : ''}</p>
      ${stepDetail(n)}
      <label class="fl-meta">Note for this step <textarea data-note="${n.id}" rows="2" maxlength="400" placeholder="What Vetto should keep in mind">${esc(n.note)}</textarea></label>
      <div class="fl-actions"><button type="button" class="quiet" data-remove>Remove the step</button></div>
    </aside>`;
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
    if (D.flow.nodes.length >= D.nodesMax) return status(`A space holds at most ${D.nodesMax} steps.`, true);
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
        role="listitem" tabindex="${n.id === S.focus ? 0 : -1}" aria-label="Step ${i + 1}: ${esc(k.label)}, ${STATE[n.state]?.[0] || ''}"${arrive ? ` style="--i:${S.arrive.indexOf(n.id)}"` : ''}>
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
    track.addEventListener('wheel', e => { if (e.ctrlKey && e.deltaY > 4) { e.preventDefault(); S.view = 'canvas'; render(); } }, { passive: false, capture: true });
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
    out.push(['add ', 'a step after this one'], [S.view === 'flow' ? 'overview' : 'flow', S.view === 'flow' ? 'every step on a canvas' : 'the steps in a row']);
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
    if (/^(overview|canvas)$/.test(l)) { S.view = 'canvas'; return render(); }
    if (/^(flow|row)$/.test(l)) { S.view = 'flow'; return render(); }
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

  // ---------------------------------------------------------------- the canvas
  let canvas, world, edgesSvg, mini;
  const setView = () => {
    world.style.setProperty('--px', `${S.pan.x}px`); world.style.setProperty('--py', `${S.pan.y}px`); world.style.setProperty('--z', S.z);
    canvas.style.setProperty('--gx', `${S.pan.x}px`); canvas.style.setProperty('--gy', `${S.pan.y}px`); canvas.style.setProperty('--grid', `${24 * S.z}px`);
    drawMini();
  };
  const toWorld = (cx, cy) => { const r = canvas.getBoundingClientRect(); return { x: (cx - r.left - S.pan.x) / S.z, y: (cy - r.top - S.pan.y) / S.z }; };
  // The whole flow in view; on opening, never smaller than `least`, from the top (a long chain then scrolls).
  function fit({ least = 0.3 } = {}) {
    const ns = D.flow.nodes;
    if (!ns.length) { S.pan = { x: canvas.clientWidth / 2 - W / 2, y: 48 }; S.z = 1; return setView(); }
    const x0 = Math.min(...ns.map(n => n.x)), x1 = Math.max(...ns.map(n => n.x)) + W, y0 = Math.min(...ns.map(n => n.y)), y1 = Math.max(...ns.map(n => n.y)) + H;
    S.z = Math.min(1, Math.max(least, Math.min((canvas.clientWidth - 64) / (x1 - x0), (canvas.clientHeight - 64) / (y1 - y0))));
    S.pan = { x: (canvas.clientWidth - (x1 - x0) * S.z) / 2 - x0 * S.z, y: 32 - y0 * S.z };
    setView();
  }
  // A step to the middle of the board, a third from the top: the step that waits comes into view.
  function center(n) {
    S.pan = { x: canvas.clientWidth / 2 - (n.x + W / 2) * S.z, y: canvas.clientHeight / 3 - n.y * S.z };
    setView();
  }
  function zoomAt(f, cx, cy) {
    const r = canvas.getBoundingClientRect(), px = cx - r.left, py = cy - r.top, z = Math.min(1.5, Math.max(0.3, S.z * f));
    S.pan = { x: px - (px - S.pan.x) * (z / S.z), y: py - (py - S.pan.y) * (z / S.z) };
    S.z = z; setView();
  }
  const curve = (a, b) => {
    const dy = Math.max(40, Math.abs(b.y - a.y) / 2);
    return `M${a.x},${a.y} C${a.x},${a.y + dy} ${b.x},${b.y - dy} ${b.x},${b.y}`;
  };
  const outPt = n => ({ x: n.x + W / 2, y: n.y + H });
  const inPt = n => ({ x: n.x + W / 2, y: n.y });
  function drawEdges(live = null) {
    edgesSvg.innerHTML = D.flow.edges.map(e => {
      const a = node(e.from), b = node(e.to);
      if (!a || !b) return '';
      const d = curve(outPt(a), inPt(b));
      return `<path class="hit" data-edge="${e.id}" d="${d}"></path><path class="${e.id === S.selEdge ? 'sel' : a.state === 'done' && b.state !== 'idle' ? 'done' : ''}" d="${d}"></path>`;
    }).join('') + (live ? `<path class="live" d="${curve(live.a, live.b)}"></path>` : '');
  }
  function drawNodes() {
    world.querySelectorAll('.fl-node').forEach(el => el.remove());
    for (const n of D.flow.nodes) {
      const k = K(n.kind), el = document.createElement('div');
      el.className = `fl-node ${n.state}${n.id === S.sel ? ' sel' : ''}`;
      el.dataset.id = n.id;
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', `${k.label}, ${STATE[n.state]?.[0] || ''}`);
      el.style.setProperty('--x', `${n.x}px`); el.style.setProperty('--y', `${n.y}px`);
      el.innerHTML = `${k.start ? '' : '<span class="fl-handle in" data-in></span>'}
        <div class="fl-node-top"><span class="fl-node-group">${esc(GROUP[k.group] || '')}</span>${chip(n.state)}</div>
        <b>${esc(k.label)}</b><p>${esc(n.out?.picked ? `Picked: ${n.out.picked}` : k.sub)}</p><span class="fl-handle out" data-out></span>`;
      world.appendChild(el);
    }
  }
  function drawMini() {
    if (!mini) return;
    const ns = D.flow.nodes;
    const r = canvas.getBoundingClientRect();
    const vw = { x: -S.pan.x / S.z, y: -S.pan.y / S.z, w: r.width / S.z, h: r.height / S.z };
    const xs = [...ns.map(n => n.x), ...ns.map(n => n.x + W), vw.x, vw.x + vw.w], ys = [...ns.map(n => n.y), ...ns.map(n => n.y + H), vw.y, vw.y + vw.h];
    const x0 = Math.min(...xs) - 40, y0 = Math.min(...ys) - 40, w = Math.max(...xs) - x0 + 40, h = Math.max(...ys) - y0 + 40;
    mini.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`);
    mini.dataset.box = JSON.stringify({ x0, y0, w, h });
    mini.innerHTML = ns.map(n => `<rect class="n ${n.state}" x="${n.x}" y="${n.y}" width="${W}" height="${H}" rx="16"></rect>`).join('')
      + `<rect class="v" x="${vw.x}" y="${vw.y}" width="${vw.w}" height="${vw.h}" rx="8" vector-effect="non-scaling-stroke"></rect>`;
  }

  function renderCanvas() {
    body.className = `fl-body${node(S.sel) ? '' : ' no-panel'}`;
    const palette = D.groups.map(([g, l]) => {
      const items = Object.entries(D.catalog).filter(([, k]) => k.group === g);
      return items.length ? `<h3>${esc(l)}</h3>${items.map(([key, k]) => `<button type="button" class="fl-tile" draggable="true" data-kind="${key}" title="Drag onto the canvas, or tap to add under the chosen step">${esc(k.label)}<small>${esc(k.sub)}</small></button>`).join('')}` : '';
    }).join('');
    body.innerHTML = `<nav class="fl-palette" aria-label="Steps you can add">${palette}</nav>
      <div class="fl-canvas" id="fl-canvas" aria-label="The flow, as a canvas"><div class="fl-world"><svg class="fl-edges" aria-hidden="true"></svg></div>
        ${D.flow.nodes.length ? '' : '<p class="fl-empty">Drag a step here from the left.</p>'}
        <div class="fl-zoom"><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="fit">Fit</button>
          <button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="tidy" title="Put the steps in rows">Tidy</button></div>
        <svg class="fl-mini" aria-label="Map of the flow: click to move there" role="img"></svg></div>
      ${panel()}`;
    canvas = body.querySelector('#fl-canvas'); world = canvas.querySelector('.fl-world'); edgesSvg = canvas.querySelector('.fl-edges'); mini = canvas.querySelector('.fl-mini');
    drawNodes(); drawEdges();
    if (!S.fitted) { fit({ least: 0.75 }); S.fitted = true; } else setView();
    wireCanvas();
    wireAnswers(body);
  }

  function select(id, edge = null) {
    S.sel = id; S.selEdge = edge;
    if (S.view === 'canvas') {
      const hadPanel = Boolean(body.querySelector('.fl-panel')), w0 = canvas.clientWidth;
      body.querySelector('.fl-panel')?.remove();
      if (node(id)) body.insertAdjacentHTML('beforeend', panel());
      body.className = `fl-body${node(id) ? '' : ' no-panel'}`;
      world.querySelectorAll('.fl-node').forEach(el => el.classList.toggle('sel', el.dataset.id === id));
      drawEdges();
      wireAnswers(body.querySelector('.fl-panel') || document.createElement('div'));
      // the panel opening or closing narrows the board: what was in the middle stays there
      if (hadPanel !== Boolean(node(id))) { S.pan.x += (canvas.clientWidth - w0) / 2; setView(); }
    }
  }

  function wireCanvas() {
    // the palette: drag onto the board, or tap to add under the chosen step
    body.querySelectorAll('.fl-tile').forEach(t => {
      t.addEventListener('dragstart', e => { e.dataTransfer.setData('text/vetto-step', t.dataset.kind); e.dataTransfer.effectAllowed = 'copy'; });
      t.addEventListener('click', () => {
        const at = node(S.sel) || ordered().at(-1);
        addNode(t.dataset.kind, at ? at.x : 0, at ? at.y + ROW : 0, at?.id);
      });
    });
    canvas.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/vetto-step')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    canvas.addEventListener('drop', e => {
      const kind = e.dataTransfer.getData('text/vetto-step');
      if (!kind) return;
      e.preventDefault();
      const p = toWorld(e.clientX, e.clientY);
      // dropped just under a step: joined to it
      const above = D.flow.nodes.find(n => p.x > n.x - 40 && p.x < n.x + W + 40 && p.y > n.y + H && p.y < n.y + H + ROW);
      addNode(kind, p.x - W / 2, p.y - H / 2, above?.id || null);
    });

    // pointer: move a step, draw a line from a step's output, or pan the board
    let drag = null;
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('.fl-zoom, .fl-mini')) return;
      const el = e.target.closest('.fl-node'), out = e.target.closest('[data-out]'), edge = e.target.closest('[data-edge]');
      if (out && el) {
        const n = node(el.dataset.id);
        drag = { kind: 'join', from: n.id, a: outPt(n) };
      } else if (el) {
        const n = node(el.dataset.id), p = toWorld(e.clientX, e.clientY);
        drag = { kind: 'move', n, el, dx: p.x - n.x, dy: p.y - n.y, moved: false };
        if (S.sel !== n.id) select(n.id);
      } else if (edge) {
        select(null, edge.dataset.edge);
        return;
      } else {
        drag = { kind: 'pan', x: e.clientX - S.pan.x, y: e.clientY - S.pan.y, moved: false };
        canvas.classList.add('panning');
      }
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      if (drag.kind === 'pan') { S.pan = { x: e.clientX - drag.x, y: e.clientY - drag.y }; drag.moved = true; setView(); return; }
      const p = toWorld(e.clientX, e.clientY);
      if (drag.kind === 'move') {
        drag.n.x = Math.round((p.x - drag.dx) / 8) * 8; drag.n.y = Math.round((p.y - drag.dy) / 8) * 8; drag.moved = true;
        drag.el.style.setProperty('--x', `${drag.n.x}px`); drag.el.style.setProperty('--y', `${drag.n.y}px`); drag.el.classList.add('drag');
        drawEdges();
      } else if (drag.kind === 'join') {
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.fl-node');
        world.querySelectorAll('.fl-handle.target').forEach(h => h.classList.remove('target'));
        if (over && canJoin(drag.from, over.dataset.id)) over.querySelector('[data-in]')?.classList.add('target');
        drawEdges({ a: drag.a, b: p });
      }
    });
    const end = e => {
      if (!drag) return;
      canvas.classList.remove('panning');
      if (drag.kind === 'move') { drag.el.classList.remove('drag'); if (drag.moved) { save(); drawMini(); } }
      if (drag.kind === 'pan' && !drag.moved) select(null);
      if (drag.kind === 'join') {
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.fl-node');
        if (over && canJoin(drag.from, over.dataset.id)) { D.flow.edges.push({ id: newId('e'), from: drag.from, to: over.dataset.id }); save(); }
        else if (over && over.dataset.id !== drag.from) status('That join would make a loop, or goes into a start.', true);
        world.querySelectorAll('.fl-handle.target').forEach(h => h.classList.remove('target'));
        drawEdges();
      }
      drag = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY / 200), e.clientX, e.clientY);
      else { S.pan = { x: S.pan.x - e.deltaX, y: S.pan.y - e.deltaY }; setView(); }
    }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const el = e.target.closest('.fl-node');
      if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(el.dataset.id); }
    });
    body.querySelector('.fl-zoom').addEventListener('click', e => {
      const b = e.target.closest('[data-zoom]');
      if (!b) return;
      const r = canvas.getBoundingClientRect();
      if (b.dataset.zoom === 'in') zoomAt(1.2, r.left + r.width / 2, r.top + r.height / 2);
      if (b.dataset.zoom === 'out') zoomAt(1 / 1.2, r.left + r.width / 2, r.top + r.height / 2);
      if (b.dataset.zoom === 'fit') fit();
      if (b.dataset.zoom === 'tidy') { layout(); drawNodes(); drawEdges(); fit(); }
    });
    mini.addEventListener('click', e => {
      const box = JSON.parse(mini.dataset.box || 'null'), r = mini.getBoundingClientRect();
      if (!box) return;
      const s = Math.max(box.w / r.width, box.h / r.height);
      const wx = box.x0 + (e.clientX - r.left) * s - (r.width * s - box.w) / 2, wy = box.y0 + (e.clientY - r.top) * s - (r.height * s - box.h) / 2;
      S.pan = { x: canvas.clientWidth / 2 - wx * S.z, y: canvas.clientHeight / 2 - wy * S.z };
      setView();
    });
  }
  document.addEventListener('keydown', e => {
    if (S.view !== 'canvas' || !['Delete', 'Backspace'].includes(e.key) || e.target.closest('input, textarea, select')) return;
    if (S.sel || S.selEdge) { e.preventDefault(); removeSelected(); }
  });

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
    if (S.view === 'flow') renderFlow(); else { lenis?.destroy(); lenis = null; renderCanvas(); }
    drawPath();
    locusHints();
    // the first step that waits for a person comes into view, and is the chosen one on the canvas
    const waiting = ordered().find(n => n.state === 'waiting' || n.state === 'cost');
    if (waiting && S.view === 'canvas' && S.sel !== waiting.id) { select(waiting.id); center(waiting); }
  }
  render();
  addEventListener('resize', () => { if (S.view === 'canvas' && canvas) drawMini(); });
})();
