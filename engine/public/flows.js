// Vetto light, one space (routes/flows.js, lib/flows.js; 13 Nov 2026 prototype, after Mercury OS). Two views of one flow:
// - Plan (a laptop, the default since 24 Nov 2026): the steps as cards on a canvas, with the motions of the Plan Motion
//   Lab (public/plan.js); a card opens its step in the Flow view, and an answer there brings you back to the Plan.
// - Flow (every screen): the steps as modules in a row, the one in focus clear, the rest in fog; a "+" between two adds
//   a step; the Locus at the bottom takes plain commands (pick 2, yes, add boost, start).
// (The Overview, the steps as cards in three stages, was dropped on 25 Nov 2026: he did not like it.)
// The graph keeps the model of ngx-vflow and React Flow (external/, nothing copied): steps and lines from one step's
// output to the next one's input, never into a start and never in a loop.
// Every change is saved after a short pause to POST /flows/api/:id/save; Start runs the flow on the engine.
// /light has its own script since 24 Nov 2026 (public/fx/horizon.js).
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
  const graph = () => ({ name: D.flow.name, nodes: D.flow.nodes, edges: D.flow.edges, count: D.flow.count });
  function save() {
    clearTimeout(saveTimer);
    // a change the plan's rules refuse (a stop taken away, Start 7a) is said, and the plan as it was saved comes back
    saveTimer = setTimeout(() => call('/save', graph()).then(j => { D = j; status('Saved'); paintUsd(); }).catch(e => {
      status(e.message, true);
      fetch(`/flows/api/${D.flow.id}`, { credentials: 'same-origin', headers: { accept: 'application/json' } }).then(r => r.json())
        .then(j => { if (j.ok !== false && j.flow) { D = j; render(); status(e.message, true); } }).catch(() => {});
    }), 500);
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
          <button type="button" data-view="plan">Plan</button><button type="button" data-view="flow">Flow</button></div>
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

  // ---------------------------------------------------------------- a step's settings (Start 8, PLAN.md 3.5)
  // A step not run yet opens its settings: which file it reads (from its talk), which pages or frames, how many pieces;
  // the plan's cost follows as they change. The engine checks every value (checkPlan) and says what it refuses.
  const PARAM_LABEL = { attachment: 'The file it reads', pages: 'Pages', url: 'The address', frames: 'Frames', why: 'Why this one', save: 'The saved post', person: 'It shows a real person' };
  const usdLine = () => `This plan: about ${Number(D.usd || 0).toFixed(2)} USD${D.over ? `. ${D.over}` : ''}`;
  const paintUsd = () => host.querySelectorAll('[data-plan-usd]').forEach(e => { e.textContent = usdLine(); });
  function paramSheet(n) {
    const k = K(n.kind), p = n.params || {}, rows = [];
    if (n.state !== 'idle') return '';
    for (const [key, rule] of Object.entries(k.params || {})) {
      const id = `p-${n.id}-${key}`, at = `id="${id}" data-param="${n.id}" data-key="${key}"`;
      const field = rule.type === 'attachment'
        ? `<select ${at}><option value="">Pick a file</option>${(D.files || []).filter(f => rule.of.includes(f.kind)).map(f => `<option value="${esc(f.ref)}" ${p[key] === f.ref ? 'selected' : ''}>${esc(f.ref)} · ${esc(f.name)}</option>`).join('')}</select>`
        : rule.type === 'bool' ? `<input type="checkbox" ${at} ${p[key] ? 'checked' : ''}>`
          : `<input type="text" ${at} maxlength="400" value="${esc(Array.isArray(p[key]) ? p[key].join(', ') : p[key] ?? '')}" placeholder="${rule.type === 'pages' ? '1-10, 12' : rule.type === 'list' ? 'Separated by commas' : ''}">`;
      rows.push(`<label for="${id}">${esc(PARAM_LABEL[key] || key)}${rule.required ? '' : ' (optional)'} ${field}</label>`);
    }
    if (k.usd && !k.once) rows.push(`<label for="p-${n.id}-count">How many pieces <input type="number" id="p-${n.id}-count" data-count min="1" max="10" value="${esc(D.flow.count || 3)}"></label>`);
    return rows.length ? `<div class="fl-pick fl-params"><p class="fl-meta">Its settings</p><p class="fl-note" data-plan-usd>${esc(usdLine())}</p>${rows.join('')}</div>` : '';
  }

  // ---------------------------------------------------------------- the chosen step: what it found, and the answer it waits for
  function stepDetail(n, { inList = false } = {}) {
    const k = K(n.kind), o = n.out || {};
    const items = (o.items || []).map(it => `<li class="${o.picked === it.title ? 'picked' : ''}">${esc(it.title)}${it.why ? `<small>${esc(it.why)}</small>` : ''}</li>`).join('');
    let ask = '';
    if (n.state === 'waiting') {
      ask = `<form class="fl-pick" data-node="${n.id}">
        ${(o.items || []).map((it, i) => `<label class="opt"><input type="radio" name="pick" value="${i}" ${i === 0 ? 'checked' : ''}><span>${esc(it.title)}${it.why ? `<small>${esc(it.why)}</small>` : ''}</span></label>`).join('')}
        ${n.kind === 'pick_approve' || n.kind === 'pick_brief' ? '' : o.making ? `<label>Or paste its link or its piece id <input type="text" name="own" maxlength="200" placeholder="https://… or pc_…"></label>` : n.kind === 'pick_understood' ? `<label>Change something <input type="text" name="own" maxlength="200" placeholder="What to change, in your words"></label>` : `<label>Or write your own <input type="text" name="own" maxlength="200" placeholder="Your own words"></label>`}
        <div class="fl-actions"><button class="primary">${n.kind === 'pick_approve' || n.kind === 'pick_brief' ? 'Answer' : 'Pick'}</button></div>
        ${D.emailed ? '<p class="fl-note">Vetto emailed you when this step started waiting.</p>' : ''}</form>`;
    } else if (n.state === 'cost') {
      // a video's cost stop: the model Vetto recommends first, then the cheaper one, each with its own yes (C34)
      const models = o.models || [];
      ask = `<div class="fl-pick"><p class="fl-cost" data-usd="${esc(o.usd)}">≈ ${esc(o.usd)} USD</p><p class="fl-note">${esc(o.text || '')} Nothing is spent without your yes.</p>
        <div class="fl-actions">${models.length ? models.map((m, i) => `<button type="button" ${i === 0 ? 'class="primary" ' : ''}data-yes="${n.id}" data-model="${esc(m.key)}">Yes, ${esc(m.label)}, ${esc(m.usd)} USD</button>`).join('')
          : `<button type="button" class="primary" data-yes="${n.id}">Yes, go on</button>`}<button type="button" data-no="${n.id}">No</button></div></div>`;
    }
    // a make step's state (Figma not connected), what a check found, and the piece made: its files, linked (10 Dec 2026)
    const piece = o.piece ? `<p class="fl-out"><b>${esc(o.piece.code)}</b> ${(o.piece.files || []).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(' · ')}${o.piece.href ? ` · <a href="${esc(o.piece.href)}">its sheet on Batches</a>` : ''}</p>` : '';
    return `${o.figma && n.state === 'waiting' ? `<p class="fl-meta">${esc(o.figma)}</p>` : ''}${o.text && n.state !== 'cost' ? `<p class="fl-out">${esc(o.text)}</p>` : ''}
      ${o.note ? `<p class="fl-note">${esc(o.note)}</p>` : ''}${piece}
      ${o.brief ? `<p class="fl-meta">Its brief: ${esc(o.brief.state_label || o.brief.state)}</p>` : ''}
      ${items && n.state !== 'waiting' ? `<ul class="fl-items">${items}</ul>` : ''}
      ${o.picked ? `<p class="fl-out"><b>Picked:</b> ${esc(o.picked)}</p>` : ''}
      ${paramSheet(n)}
      ${ask}
      ${k.deep && !inList ? `<p class="fl-meta">The same work in the full app: <a href="${esc(k.deep)}">open it in Advanced</a>.</p>` : ''}`;
  }
  function wireAnswers(root) {
    root.querySelectorAll('form.fl-pick').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(f);
      act('/answer', { node: f.dataset.node, pick: fd.get('pick'), own: fd.get('own') || '' });
    }));
    root.querySelectorAll('[data-yes]').forEach(b => b.addEventListener('click', () => act('/answer', { node: b.dataset.yes, yes: true, model: b.dataset.model || null, words: b.textContent.trim() })));
    root.querySelectorAll('[data-no]').forEach(b => b.addEventListener('click', () => act('/answer', { node: b.dataset.no, yes: false })));
    root.querySelectorAll('[data-note]').forEach(t => t.addEventListener('input', () => { node(t.dataset.note).note = t.value; save(); }));
    root.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', removeSelected));
    root.querySelectorAll('[data-param]').forEach(i => i.addEventListener('change', () => {
      const n = node(i.dataset.param), rule = K(n.kind).params?.[i.dataset.key];
      if (!rule) return;
      const v = rule.type === 'bool' ? i.checked : rule.type === 'list' ? i.value.split(',').map(x => x.trim()).filter(Boolean) : i.value.trim();
      n.params = { ...(n.params || {}) };
      if (v === '' || v === false || (Array.isArray(v) && !v.length)) delete n.params[i.dataset.key]; else n.params[i.dataset.key] = v;
      save();
    }));
    root.querySelectorAll('[data-count]').forEach(i => i.addEventListener('change', () => { D.flow.count = Math.min(10, Math.max(1, Math.round(Number(i.value)) || 1)); save(); }));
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
    const list = fitting(afterId), first = !D.flow.nodes.length;
    return `<article class="fl-mod adding" role="listitem" aria-label="${first ? 'The first step' : 'Add a step'}">
      <header class="fl-mod-head"><span class="fl-node-group">${first ? 'An empty plan' : 'Add a step'}</span>${first ? '' : '<button type="button" class="quiet" data-cancel-add>Close</button>'}</header>
      <h2>${first ? 'What is the first step?' : 'What comes next?'}<span>Pick one, or say it in the line below.</span></h2>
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
  // "add boost", "start", "plan", "reset"; anything else on a step that waits is your own pick. ⌘K or / opens it.
  const locus = document.createElement('form');
  locus.className = 'fl-locus fl-locus-bar';
  locus.innerHTML = `<label class="sr-only" for="fl-say">Tell Vetto</label><input id="fl-say" autocomplete="off" spellcheck="false" placeholder="Tell Vetto: pick 1, yes, make it 5 statics, start…">
    <kbd aria-hidden="true">⌘K</kbd><div class="fl-hints" id="fl-hints"></div>`;
  host.appendChild(locus);
  const say = locus.querySelector('#fl-say');
  function hints() {
    const n = node(S.focus), out = [];
    if (n?.state === 'waiting') (n.out?.items || []).slice(0, 4).forEach((it, i) => out.push([`pick ${i + 1}`, it.title]));
    if (n?.state === 'cost') out.push(['yes', `spend about ${n.out.usd} USD`], ['no', 'stop here']);
    if (D.flow.status === 'draft' && D.flow.nodes.length) out.push(['start', 'run the steps']);
    out.push(['add ', 'a step after this one'], [S.view === 'flow' ? 'plan' : 'flow', S.view === 'flow' ? 'the steps on the canvas' : 'the steps in a row']);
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
    if (/^(yes|da|go|ok)\b/.test(l) && n?.state === 'cost') return act('/answer', { node: n.id, yes: true, words: q });
    if (/^(no|nu|stop)\b/.test(l) && n?.state === 'cost') return act('/answer', { node: n.id, yes: false });
    if (/^(start|run|pornește)$/.test(l)) return host.querySelector('#fl-start').click();
    if (/^(plan|canvas|overview)$/.test(l) && window.VettoPlan) return switchView('plan');
    if (/^(flow|row)$/.test(l)) return switchView('flow');
    if (/^reset$/.test(l)) return act('/reset');
    // a change to the plan in words (Start 8, C81): a before/after first, applied only on the person's yes
    if (CHANGE_RE.test(l) && !(n?.state === 'waiting' && n.kind === 'pick_understood')) return askChange(q);
    const add = l.match(/^add\s+(.+)/)?.[1];
    if (add) {
      const hit = Object.entries(D.catalog).find(([, k]) => k.label.toLowerCase() === add) || Object.entries(D.catalog).find(([, k]) => k.label.toLowerCase().includes(add));
      if (hit) { S.view = 'flow'; return insertAfter(S.focus || ordered().at(-1)?.id, hit[0]); }
      return status(`No step called “${add}”. Try: add boost, add brand check.`, true);
    }
    if (n?.state === 'waiting' && n.kind !== 'pick_approve') return act('/answer', { node: n.id, own: q });
    status('Vetto did not get that. Try: pick 1, yes, add boost, start.', true);
  }
  const CHANGE_RE = /\binstead of\b|\brather than\b|^(?:make it|make them|switch to|change to|turn (?:it|them) into|drop|remove|take out|without|no more)\b/;
  function askChange(text) {
    clearTimeout(saveTimer);
    call('/change', { text }).then(j => { D = j; showChange(j.change, text); }).catch(e => status(e.message, true));
  }
  function showChange(c, text) {
    locus.querySelector('.fl-change')?.remove();
    const box = document.createElement('div');
    box.className = 'fl-change';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'The change, before and after');
    box.innerHTML = `<p class="fl-out">${esc(c.line)}</p>${c.over ? `<p class="fl-note">${esc(c.over)}</p>` : ''}
      <div class="fl-actions"><button type="button" class="primary" data-apply>Yes, change it</button><button type="button" data-keep>Keep it as it is</button></div>`;
    box.querySelector('[data-keep]').addEventListener('click', () => box.remove());
    box.querySelector('[data-apply]').addEventListener('click', () => {
      box.remove();
      call('/change', { text, confirm: true, base: c.base }).then(j => { D = j; status(`Changed. ${usdLine()}.`); S.focus = focusDefault(); render(); }).catch(e => status(e.message, true));
    });
    locus.appendChild(box);
    box.querySelector('[data-apply]').focus();
  }
  locus.addEventListener('submit', e => { e.preventDefault(); run(); });
  say.addEventListener('input', locusHints);
  say.addEventListener('focus', () => { locus.classList.add('open'); locusHints(); });
  say.addEventListener('blur', () => locus.classList.remove('open'));
  document.addEventListener('keydown', e => {
    if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !e.target.closest('input, textarea, select'))) { e.preventDefault(); say.focus(); }
    if (e.key === 'Escape' && document.activeElement === say) say.blur();
  });

  // ---------------------------------------------------------------- switching views
  const SPACE_NAME = { hub: 'Hub', core: 'Core', lens: 'Lens', studio: 'Studio', signal: 'Signal', stage: 'Stage', atlas: 'Atlas' };
  function switchView(view, focus = null) {
    const go = () => { S.view = view; if (focus) S.focus = focus; render(); };
    if (!document.startViewTransition || REDUCED() || S.view === view) return go();
    const t = document.startViewTransition(go);
    for (const pr of [t.ready, t.finished, t.updateCallbackDone]) pr.catch(() => {});
  }

  // what the Plan view (public/plan.js) may read and do
  const planCtx = {
    data: () => D, ordered, save, act, status, newId, refresh: () => render(),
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
    if (S.view === 'plan' && window.VettoPlan) { lenis?.destroy(); lenis = null; window.VettoPlan.render(body, planCtx); }
    else { S.view = 'flow'; renderFlow(); }
    drawPath();
    locusHints();
  }
  render();
})();
