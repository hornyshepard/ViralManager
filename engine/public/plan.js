// Vetto light, the Plan view of a space (24 Nov 2026): the steps as cards on a canvas, after BoardUI (white steps, the
// space's colour on the edge only, no violet fill) and the 11 motions kept in the Plan Motion Lab:
//   the plan writes itself · the result travels · each space works its own way · waiting lifts the step · the money
//   shows before it moves · a new step makes room · a finished space folds · replay the run · the finish line ·
//   zoom changes what you see · a ghost shows where a new step goes.
// And by hand: drag a step anywhere (it snaps to the dot grid; Alt + arrows move a focused one), Tidy puts them back.
// The engine runs a plan at once (lib/flows.js advance); this view plays what changed, one step after another.
// public/flows.js owns the page and the data; it calls VettoPlan.render(body, ctx) when the Plan view is on.
// Canvas places live on each step as cx, cy (lib/flows.js clean keeps them); the Flow row keeps its own x, y.
// An empty plan (From scratch, 25 Nov 2026) opens on its first step to pick; a "+" after the last step adds the next one.
window.VettoPlan = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SOFT = 'cubic-bezier(.22,1,.36,1)', SPRING = 'cubic-bezier(.34,1.3,.5,1)';
  const STEP_X = 260, STEP_Y = 192, MID = 200, GRID = 20;
  const ease = t => 1 - Math.pow(1 - t, 3);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const $ = (s, el) => el.querySelector(s), $$ = (s, el) => [...el.querySelectorAll(s)];
  const h = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
  const sleep = ms => new Promise(r => setTimeout(r, reduce() ? Math.min(ms, 30) : ms));
  const grid = v => Math.round(v / GRID) * GRID;
  // an animation ends on time even in a tab that draws no frames
  const fin = (an, ms) => Promise.race([an.finished.catch(() => {}), new Promise(r => setTimeout(r, (ms ?? an.effect?.getTiming().duration ?? 400) + 150))]);
  const ICON = {
    start: 'M4 6h16v10H9l-4 3v-3H4z', read: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', research: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z', pick: 'M5 12l4 4 10-10',
    brand: 'M12 3l2.4 5.6 5.6 2.4-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z', plan: 'M12 4a5 5 0 0 0-3 9v3h6v-3a5 5 0 0 0-3-9zM10 20h4',
    make: 'M4 6h12v12H4zM16 10l4-2v8l-4-2', post: 'M12 4v12M7 9l5-5 5 5M5 20h14', measure: 'M5 19V11M10 19V6M15 19v-6M20 19V9', control: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  };
  const UNIT = { research_feelings: 'feelings', research_saves: 'saves', research_ads: 'ads', plan_ideas: 'ideas', make_video: 'videos', make_carousel: 'carousels', make_static: 'statics', make_character: 'clips' };
  const svg = g => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[g] || ICON.control}"/></svg>`;
  const pair = (b, s) => `<span class="pl-pr"><b>${esc(b)}</b>${s ? `<span>${esc(s)}</span>` : ''}</span>`;
  const money = v => `$${Number(v || 0).toFixed(2)}`;

  let M = null; // what is on screen: one plan at a time

  // ---------------------------------------------------------------- reading the plan
  const D = () => M.ctx.data();
  const K = kind => D().catalog[kind] || { label: kind, sub: '', group: 'control', space: 'hub' };
  const spaceOf = id => K(node(id).kind).space || 'hub';
  const node = id => D().flow.nodes.find(n => n.id === id);
  const ordered = () => M.ctx.ordered();
  const shownState = n => M.shown[n.id] || n.state;
  // what a finished step says in its footer and on its wire
  function said(n) {
    const o = n.out || {};
    if (n.state === 'skipped') return 'Skipped';
    if (o.picked) return o.picked;
    if (o.approved) return `${money(o.usd)} approved`;
    if (Array.isArray(o.items) && o.items.length) return `${o.items.length} ${UNIT[n.kind] || 'found'}`;
    return K(n.kind).start ? 'Your ask' : 'Done';
  }
  function wireText(n) {
    const o = n.out || {};
    if (o.picked) return '1 pick';
    if (o.approved) return money(o.usd);
    if (Array.isArray(o.items) && o.items.length && n.kind !== 'pick_approve') return `${o.items.length} ${UNIT[n.kind] || 'found'}`;
    return '';
  }
  const colourOf = sp => { const p = M.probe; p.dataset.space = sp; return getComputedStyle(p).getPropertyValue('--k-2').trim() || 'currentColor'; };

  // ---------------------------------------------------------------- folded spaces: a finished space shows as one line
  function groupOf(sp) { const ids = ordered().filter(n => (K(n.kind).space || 'hub') === sp).map(n => n.id); return ids; }
  const shown = id => { const sp = spaceOf(id); if (!M.folded.has(sp)) return id; const g = groupOf(sp); return g.at(-1); };
  const hiddenNode = id => shown(id) !== id;
  function canFold(sp) {
    if (sp === 'hub' || M.unfolded.has(sp)) return false;
    const g = groupOf(sp); if (g.length < 2) return false;
    if (!g.every(id => shownState(node(id)) === 'done')) return false;
    const order = ordered().map(n => n.id), last = Math.max(...g.map(id => order.indexOf(id)));
    // the plan has moved on by two steps at least: what comes next is in view, the folded space stays out of the way
    return order.slice(last + 1).filter(id => !g.includes(id) && shownState(node(id)) !== 'idle').length >= 2;
  }

  // ---------------------------------------------------------------- drawing
  function nodeHTML(n) {
    const k = K(n.kind), st = shownState(n), o = n.out || {};
    const sp = k.space || 'hub', folded = M.folded.has(sp) && groupOf(sp).at(-1) === n.id;
    if (folded) {
      const g = groupOf(sp);
      return `<span class="pl-top">${`<span class="pl-ico">${svg(D().catalog[node(g[0]).kind]?.group)}</span>`}${pair(`${esc(M.spaceName(sp))} · ${g.length} steps`, said(n))}<span class="pl-unf">Unfold</span></span><i class="pl-port in fed"></i><i class="pl-port out"></i>`;
    }
    const foot = { idle: 'Not started', running: `${k.label}…`, waiting: 'Needs your pick', cost: 'Needs your yes', done: said(n), skipped: 'Skipped' }[st] || '';
    const go = st === 'waiting' ? `<button type="button" class="pl-go" data-go="${n.id}">Pick</button>`
      : st === 'cost' ? `<button type="button" class="pl-go" data-yes="${n.id}"${o.models?.length ? ` data-model="${esc(o.models[0].key)}"` : ''}>Yes, ${o.models?.length ? `${esc(o.models[0].label)}, ` : ''}${money(o.usd)}</button>` : '';
    const cost = k.usd ? `<span class="pl-cost">${o.usd ? money(o.usd) : `≈ ${money(k.usd)}`}</span>` : '';
    let more = '';
    if (st === 'done' && Array.isArray(o.items) && o.items.length) more = o.items.slice(0, 3).map(it => `<span class="pl-mr${o.picked === it.title ? ' picked' : ''}">${esc(it.title)}</span>`).join('');
    else if (st === 'done' && o.text) more = `<span class="pl-mr wrap">${esc(o.text)}</span>`;
    return `<span class="pl-top"><span class="pl-ico">${svg(k.group)}</span>${pair(k.label, k.sub)}${cost}</span>
      ${more ? `<span class="pl-more">${more}</span>` : ''}
      <span class="pl-foot"><span class="pl-sd"></span><span class="pl-st">${esc(foot)}</span>${go}</span>
      <i class="pl-port in"></i><i class="pl-port out"></i>`;
  }
  function paint(id, o = {}) {
    const n = node(id), el = M.nodes[id]; if (!n || !el) return;
    const st = shownState(n), sp = K(n.kind).space || 'hub';
    const folded = M.folded.has(sp) && groupOf(sp).at(-1) === id;
    el.className = `pl-n ${st}${folded ? ' folded' : ''}${hiddenNode(id) ? ' gone' : ''}`;
    el.dataset.space = sp; el.innerHTML = nodeHTML(n);
    el.setAttribute('aria-label', folded ? `${M.spaceName(sp)}, ${groupOf(sp).length} steps folded. Unfold` : `${K(n.kind).label}, ${st}`);
    if (D().flow.edges.some(e => e.to === id && shownState(node(e.from)) === 'done')) $('.pl-port.in', el)?.classList.add('fed');
    if ((st === 'waiting' || st === 'cost') && !folded) { if (o.instant || reduce()) el.classList.add('lift'); else requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('lift'))); }
    if (st === 'running' && !reduce()) working(el, sp, o.ms || 700);
    if (st === 'done' && n.kind === 'brand_check' && !folded) seal(el, o.instant);
  }
  // each space works its own way while it runs: Lens looks, Studio paints its edge, Signal counts
  function working(el, sp, ms) {
    if (sp === 'lens') { const c = h('<span class="pl-scanclip"><i class="pl-scan"></i></span>'); el.append(c); $('.pl-scan', c).animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(260%)' }], { duration: Math.max(500, ms * .8), iterations: 2, easing: 'cubic-bezier(.4,0,.2,1)' }); }
    if (sp === 'studio' || sp === 'stage') {
      const tr = document.createElementNS(NS, 'svg'); tr.setAttribute('class', 'pl-trace');
      tr.innerHTML = `<rect x="1" y="1" rx="16" ry="16" pathLength="1" width="${el.offsetWidth - 2}" height="${el.offsetHeight - 2}"/>`; el.append(tr);
      $('rect', tr).animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: ms, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
    }
    if (sp === 'signal') {
      const f = $('.pl-st', el); f.insertAdjacentHTML('afterbegin', '<span class="pl-bars"><i></i><i></i><i></i><i></i></span>');
      $$('.pl-bars i', f).forEach((x, j) => x.animate([{ transform: 'scaleY(.4)' }, { transform: `scaleY(${1 + j * .3})` }, { transform: 'scaleY(.6)' }, { transform: `scaleY(${1.2 + j * .2})` }], { duration: ms, delay: j * 70, easing: SOFT, fill: 'forwards' }));
    }
  }
  // Core seals what it checked
  function seal(el, instant) {
    const s = h('<span class="pl-seal" data-space="core" role="img" aria-label="Checked by Core">✓</span>'); el.append(s);
    if (!instant && !reduce()) s.animate([{ transform: 'scale(1.9)', opacity: 0 }, { transform: 'scale(.9)', opacity: 1, offset: .7 }, { transform: 'scale(1)' }], { duration: 460, delay: 120, easing: SOFT, fill: 'backwards' });
  }
  const pop = (el, s = 1.035) => { if (el && !reduce()) el.animate([{ transform: 'scale(1)' }, { transform: `scale(${s})` }, { transform: 'scale(1)' }], { duration: 380, easing: SOFT }); };

  // wires: drawn from the data's edges between what is shown (a folded space shows as its last step)
  const outPt = el => [el.offsetLeft + el.offsetWidth, el.offsetTop + el.offsetHeight / 2];
  const inPt = el => [el.offsetLeft, el.offsetTop + el.offsetHeight / 2];
  const curve = ([x1, y1], [x2, y2]) => { const dx = Math.max(40, Math.abs(x2 - x1) / 2); return `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`; };
  function shownEdges() {
    const seen = new Set(), out = [];
    for (const e of D().flow.edges) {
      const a = shown(e.from), b = shown(e.to), key = `${a}>${b}`;
      if (a === b || seen.has(key) || !M.nodes[a] || !M.nodes[b]) continue;
      seen.add(key); out.push({ key, a, b });
    }
    return out;
  }
  function wires() {
    const want = shownEdges(), keep = new Set(want.map(w => w.key));
    for (const [key, w] of Object.entries(M.wires)) if (!keep.has(key)) { w.p.remove(); w.g.remove(); w.lab.remove(); delete M.wires[key]; }
    for (const { key, a, b } of want) {
      let w = M.wires[key];
      if (!w) {
        const p = document.createElementNS(NS, 'path'), g = document.createElementNS(NS, 'linearGradient'), id = `plg${++M.uid}`;
        g.setAttribute('id', id); g.setAttribute('gradientUnits', 'userSpaceOnUse'); M.defs.append(g); M.svg.append(p);
        const lab = h('<span class="pl-wb"></span>'); M.labs.append(lab);
        w = M.wires[key] = { a, b, p, g, id, lab };
      }
      const A = M.nodes[a], B = M.nodes[b], [x1, y1] = outPt(A), [x2, y2] = inPt(B), d = curve([x1, y1], [x2, y2]);
      w.p.setAttribute('d', d);
      w.g.setAttribute('x1', x1); w.g.setAttribute('y1', y1); w.g.setAttribute('x2', x2); w.g.setAttribute('y2', y2 + .01);
      w.g.innerHTML = `<stop offset="0" stop-color="${colourOf(spaceOf(a))}"/><stop offset="1" stop-color="${colourOf(spaceOf(b))}"/>`;
      const fed = shownState(node(a)) === 'done' && !M.riding.has(key);
      w.p.setAttribute('class', `pl-w${fed ? ' done' : ''}`); w.p.style.stroke = fed ? `url(#${w.id})` : '';
      const t = fed ? wireText(node(a)) : '';
      w.lab.innerHTML = t ? esc(t).replace(/^(\S+) (.+)$/, '$1 <em>$2</em>') : ''; w.lab.classList.toggle('on', !!t);
      const L = w.p.getTotalLength(), m = L ? w.p.getPointAtLength(L / 2) : { x: x1, y: y1 };
      w.lab.style.left = `${m.x}px`; w.lab.style.top = `${m.y}px`;
    }
    plusses(want);
  }
  function relayout() { if (!M) return; wires(); tail(); drawMap(); }
  // a "+" after the last step: the plan grows at its end too, not only between two steps
  function tail() {
    const last = ordered().filter(n => !D().flow.edges.some(e => e.from === n.id)).at(-1);
    const el = last && M.nodes[last.id];
    if (!el || M.folded.has(spaceOf(last.id)) || D().flow.nodes.length >= D().nodesMax) { if (M.tail) M.tail.hidden = true; return; }
    if (!M.tail) {
      M.tail = h(`<button type="button" class="pl-plus pl-tail">+</button>`);
      M.tail.addEventListener('click', e => { e.stopPropagation(); openPicker(M.tail.dataset.after, null, M.tail); });
      M.board.append(M.tail);
    }
    M.tail.hidden = false;
    M.tail.dataset.after = last.id;
    M.tail.setAttribute('aria-label', `Add a step after ${K(last.kind).label}`);
    M.tail.style.left = `${el.offsetLeft + el.offsetWidth + 40}px`; M.tail.style.top = `${el.offsetTop + 40}px`;
  }
  function tween(ms) { const t0 = performance.now(); const f = t => { relayout(); if (t - t0 < ms) requestAnimationFrame(f); }; requestAnimationFrame(f); }

  // ---------------------------------------------------------------- places on the canvas
  // Tidy: each step one column after its deepest parent; the steps of a column one under the other, centred on the line.
  function tidyPlaces() {
    const depth = {};
    for (const n of ordered()) depth[n.id] = Math.max(0, ...D().flow.edges.filter(e => e.to === n.id).map(e => (depth[e.from] ?? 0) + 1));
    const cols = {};
    for (const n of ordered()) (cols[depth[n.id]] ||= []).push(n);
    for (const [d, list] of Object.entries(cols)) list.forEach((n, j) => { n.cx = 40 + Number(d) * STEP_X; n.cy = grid(MID + (j - (list.length - 1) / 2) * STEP_Y); });
  }
  function bounds() {
    const ns = Object.values(M.nodes);
    M.W = Math.max(900, ...ns.map(n => n.offsetLeft + n.offsetWidth + 80));
    M.H = Math.max(480, ...ns.map(n => n.offsetTop + n.offsetHeight + 80));
    M.board.style.width = `${M.W}px`; M.board.style.height = `${M.H}px`;
    M.svg.setAttribute('width', M.W); M.svg.setAttribute('height', M.H);
  }
  // a space's frame follows its steps, shown while you hover or drag one of them
  function bands() {
    const by = {};
    for (const n of D().flow.nodes) { if (hiddenNode(n.id)) continue; (by[K(n.kind).space || 'hub'] ||= []).push(M.nodes[n.id]); }
    $$('.pl-band', M.board).forEach(b => { if (!by[b.dataset.space]) b.remove(); });
    for (const [sp, els] of Object.entries(by)) {
      let b = $(`.pl-band[data-space="${sp}"]`, M.board);
      if (!b) { b = h(`<div class="pl-band" data-space="${sp}"><span>${esc(M.spaceName(sp))}</span></div>`); M.board.prepend(b); }
      const x0 = Math.min(...els.map(e => e.offsetLeft)) - 24, x1 = Math.max(...els.map(e => e.offsetLeft + e.offsetWidth)) + 24;
      const y0 = Math.max(0, Math.min(...els.map(e => e.offsetTop)) - 48), y1 = Math.max(...els.map(e => e.offsetTop + e.offsetHeight)) + 24;
      Object.assign(b.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
    }
  }
  const showBand = sp => $$('.pl-band', M.board).forEach(b => b.classList.toggle('on', b.dataset.space === sp));

  // ---------------------------------------------------------------- the camera: drag the empty canvas, zoom at the cursor
  function Camera(vp) {
    let x = 0, y = 0, k = 1;
    // the plan fits between what floats over the canvas: the bar and the plan's rows on top, the toolbar below
    const room = () => { const r = vp.getBoundingClientRect(), head = $('.pl-head', M.root)?.getBoundingClientRect(), tb = $('.pl-tb', M.root)?.getBoundingClientRect();
      const top = head && head.height ? Math.max(0, head.bottom - r.top) + 24 : 24, bottom = tb && tb.height ? Math.max(0, r.bottom - tb.top) + 24 : 96;
      return { top, h: Math.max(160, r.height - top - bottom) }; };
    const apply = anim => { M.board.style.transition = anim && !reduce() ? `transform .6s ${SOFT}` : 'none'; M.board.style.transform = `translate(${x}px,${y}px) scale(${k})`; onCam(k); };
    const clamp = v => Math.max(.16, Math.min(2, v));
    const api = {
      fit(anim) { const w = vp.clientWidth; if (!w) return; const r = room(); k = clamp(Math.min(1, (w - 48) / M.W, r.h / M.H)); x = (w - M.W * k) / 2; y = r.top + (r.h - M.H * k) / 2; apply(anim); },
      zoomAt(f, cx, cy, anim) { const nk = clamp(k * f); x = cx - ((cx - x) * nk) / k; y = cy - ((cy - y) * nk) / k; k = nk; apply(anim); },
      zoomBy(f) { api.zoomAt(f, vp.clientWidth / 2, vp.clientHeight / 2, true); },
      centerOn(px, py, nk, anim = true) { k = clamp(nk ?? k); const r = room(); x = vp.clientWidth / 2 - px * k; y = r.top + r.h / 2 - py * k; apply(anim); },
      get: () => ({ x, y, k, w: vp.clientWidth, h: vp.clientHeight }),
    };
    let drag = null;
    vp.addEventListener('pointerdown', e => { if (e.target.closest('.pl-n,button')) return; drag = { sx: e.clientX, sy: e.clientY, x, y, t: performance.now(), vx: 0, vy: 0, lx: e.clientX, ly: e.clientY }; vp.classList.add('panning'); vp.setPointerCapture(e.pointerId); });
    vp.addEventListener('pointermove', e => { if (!drag) return; const t = performance.now(), dt = Math.max(1, t - drag.t); drag.vx = (e.clientX - drag.lx) / dt; drag.vy = (e.clientY - drag.ly) / dt; drag.lx = e.clientX; drag.ly = e.clientY; drag.t = t; x = drag.x + e.clientX - drag.sx; y = drag.y + e.clientY - drag.sy; apply(false); });
    const up = () => { if (!drag) return; const { vx, vy } = drag; drag = null; vp.classList.remove('panning'); const cap = v => Math.max(-1.6, Math.min(1.6, v)); if (Math.hypot(vx, vy) > .15) { x += cap(vx) * 160; y += cap(vy) * 160; apply(true); } };
    vp.addEventListener('pointerup', up); vp.addEventListener('pointercancel', up);
    vp.addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); const r = vp.getBoundingClientRect(); api.zoomAt(Math.exp(-e.deltaY * .01), e.clientX - r.left, e.clientY - r.top, false); }, { passive: false });
    vp.addEventListener('dblclick', e => { if (e.target.closest('.pl-n,button')) return; const r = vp.getBoundingClientRect(); api.zoomAt(1.6, e.clientX - r.left, e.clientY - r.top, true); });
    return api;
  }
  // zoom changes what you see: far, only names; close, what each step found
  const MODES = { far: 'Whole plan', mid: 'Steps', near: 'Details' };
  function onCam(k) {
    const m = k < .5 ? 'far' : k >= 1.05 ? 'near' : 'mid';
    $('.pl-zv', M.root).textContent = `${Math.round(k * 100)}% · ${MODES[m]}`;
    if (m !== M.mode) {
      M.mode = m; hideGhost();
      M.root.classList.toggle('far', m === 'far'); M.root.classList.toggle('near', m === 'near');
      if (!reduce()) Object.values(M.nodes).forEach(n => n.animate([{ opacity: .4, filter: 'blur(3px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 360, easing: SOFT }));
      requestAnimationFrame(relayout);
    }
    drawMap();
  }
  function drawMap() {
    const s = $('.pl-map svg', M.root), v = M.cam.get();
    s.setAttribute('height', Math.round((150 * M.H) / M.W)); s.setAttribute('viewBox', `0 0 ${M.W} ${M.H}`);
    s.innerHTML = Object.entries(M.nodes).filter(([id, n]) => !hiddenNode(id) && !n.classList.contains('unborn')).map(([id, n]) => {
      const st = shownState(node(id));
      return `<rect x="${n.offsetLeft}" y="${n.offsetTop}" width="${n.offsetWidth}" height="${n.offsetHeight}" rx="16" class="${st}" data-space="${esc(spaceOf(id))}"/>`;
    }).join('') + `<rect class="view" x="${-v.x / v.k}" y="${-v.y / v.k}" width="${v.w / v.k}" height="${v.h / v.k}" rx="10" vector-effect="non-scaling-stroke"/>`;
  }
  const follow = (id, k = 1) => { if (!$('.pl-follow input', M.root).checked || !M.nodes[id]) return; const n = M.nodes[shown(id)]; M.cam.centerOn(n.offsetLeft + n.offsetWidth / 2, n.offsetTop + n.offsetHeight / 2, k); };
  const say = t => { const el = $('.pl-toast', M.root); el.textContent = t; el.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => el.classList.remove('on'), 2800); };

  // ---------------------------------------------------------------- the money shows before it moves
  function meter() {
    const ns = D().flow.nodes, cat = D().catalog;
    const pend = ns.filter(n => shownState(n) === 'cost').reduce((s, n) => s + (n.out?.usd || 0), 0);
    const yes = ns.filter(n => n.out?.approved && shownState(n) === 'done').reduce((s, n) => s + (n.out?.usd || 0), 0);
    // the plan's cost as the engine counts it (every paid step for the plan's pieces, Start 8); per step only without it
    const est = typeof D().usd === 'number' ? Math.max(D().usd, pend + yes) : ns.reduce((s, n) => s + (n.out?.usd || cat[n.kind]?.usd || 0), 0);
    const el = $('.pl-meter', M.root), full = Math.max(est, pend + yes, .01);
    el.hidden = !est;
    $('.pend', el).style.width = `${(100 * (pend + yes)) / full}%`; $('.spent', el).style.width = `${(100 * yes) / full}%`;
    el.classList.toggle('booked', pend > 0);
    const b = $('b', el), to = pend + yes, from = parseFloat(b.textContent.slice(1)) || 0;
    if (reduce() || from === to) b.textContent = money(to);
    else { const t0 = performance.now(); const f = t => { const q = Math.min(1, (t - t0) / 700); b.textContent = money(from + (to - from) * ease(q)); if (q < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => (b.textContent = money(to)), 800); }
    $('.mt', el).textContent = pend ? 'waits for your yes' : yes ? 'approved' : `≈ ${money(est)} after your yes`;
  }
  function pill() {
    const ns = ordered(), wait = ns.find(n => ['waiting', 'cost'].includes(shownState(n))), run = ns.find(n => shownState(n) === 'running');
    const p = $('.pl-pill', M.root), done = ns.filter(n => ['done', 'skipped'].includes(shownState(n))).length;
    const [cls, text] = wait ? ['warn', `Waits for you at ${ns.indexOf(wait) + 1} · ${K(wait.kind).label}`]
      : run ? ['tint', `Running · ${K(run.kind).label}`]
      : done === ns.length && ns.length ? ['ok', `Done · ${ns.length} steps`]
      : done ? ['tint', `${done} of ${ns.length} steps done`] : ['', `Not started · ${ns.length} steps · stops ${ns.filter(n => K(n.kind).pick || K(n.kind).usd).length} times`];
    p.className = `pl-pill ${cls}`; $('.tx', p).textContent = text; p.dataset.at = wait?.id || run?.id || '';
  }

  // ---------------------------------------------------------------- the result travels: it leaves the step, rides the wire, lands in the next port
  // (a hidden tab draws no frames: the ride still ends on time, so the plan never stalls)
  const ride = (el, path, ms) => new Promise(r => { const L = path.getTotalLength(), t0 = performance.now(); let end = false;
    const done = () => { if (end) return; end = true; const p = path.getPointAtLength(L); el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; r(); };
    const f = t => { if (end) return; const q = Math.min(1, (t - t0) / ms), p = path.getPointAtLength(L * ease(q)); el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; if (q < 1 && el.isConnected) requestAnimationFrame(f); else done(); };
    requestAnimationFrame(f); setTimeout(done, ms + 120); });
  async function handoff(w, tk) {
    if (reduce()) return;
    const n = node(w.a), chip = h(`<span class="pl-chip" data-space="${esc(spaceOf(w.a))}">${esc(wireText(n) || said(n))}</span>`), [x, y] = outPt(M.nodes[w.a]);
    chip.style.left = `${x}px`; chip.style.top = `${y}px`; M.board.append(chip);
    M.riding.add(w.key); wires();
    await fin(chip.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.8)' }, { opacity: 1, transform: 'translate(-50%,-90%) scale(1.06)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], { duration: 300, easing: SOFT }));
    if (tk !== M.token) return chip.remove();
    w.p.setAttribute('class', 'pl-w done'); w.p.style.stroke = `url(#${w.id})`;
    const L = w.p.getTotalLength(); w.p.animate([{ strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, { strokeDasharray: `${L} ${L}`, strokeDashoffset: 0 }], { duration: 620, easing: SOFT });
    await ride(chip, w.p, 620);
    await fin(chip.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.3)' }], { duration: 180, fill: 'forwards' }));
    chip.remove(); M.riding.delete(w.key); if (tk === M.token) { wires(); pop(M.nodes[w.b], 1.02); }
  }

  // ---------------------------------------------------------------- playing what changed
  const snap = () => M.snaps.push({ shown: { ...M.shown }, folded: [...M.folded], t: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) });
  function setShown(id, st, o) { M.shown[id] = st; paint(id, o); }
  async function play(before, beforeStatus) {
    const tk = ++M.token, f = D().flow, order = ordered();
    M.root.classList.add('busy'); hideGhost();
    // start from what was on screen
    for (const n of order) M.shown[n.id] = before[n.id] ?? n.state;
    order.forEach(n => paint(n.id, { instant: true })); relayout();
    const changed = order.filter(n => (before[n.id] ?? 'idle') !== n.state);
    if (changed.some(n => n.state === 'idle')) { // back to the start
      for (const n of order) M.shown[n.id] = n.state;
      M.folded.clear(); M.unfolded.clear(); M.snaps = []; $('.pl-scrub', M.root).hidden = true; $('.pl-res', M.root)?.remove();
      order.forEach(n => paint(n.id, { instant: true })); return settle(tk);
    }
    if (!M.snaps.length) snap();
    try {
      for (const n of changed) {
        if (tk !== M.token) return;
        const from = M.shown[n.id], to = n.state, k = K(n.kind);
        if (to === 'done' && from === 'idle' && !k.pick && !k.start) {
          setShown(n.id, 'running', { ms: 700 }); pill(); follow(n.id); snap(); relayout();
          await sleep(750);
        }
        if (tk !== M.token) return;
        setShown(n.id, to); pill(); meter(); snap(); relayout();
        if (to === 'done') pop(M.nodes[shown(n.id)]);
        if (to === 'waiting' || to === 'cost') {
          follow(n.id, 1.1);
          say(to === 'cost' ? `${k.label}: about ${money(n.out?.usd)}. Nothing is spent before your yes.` : `${k.label} waits for you. Press Pick on the step.`);
        }
        if (to === 'done' || to === 'skipped') {
          const outs = shownEdges().filter(w => w.a === shown(n.id) && changed.some(c => shown(c.id) === w.b));
          await Promise.all(outs.map(w => handoff(M.wires[w.key], tk)));
          if (n.kind === 'brand_check') say('Core checked it against the Brand brain.');
        }
        // a finished space folds into one line once the plan has moved past it
        for (const sp of new Set(order.map(x => K(x.kind).space || 'hub'))) if (!M.folded.has(sp) && canFold(sp)) { await fold(sp); snap(); }
      }
      if (tk !== M.token) return;
      if (f.status === 'done' && beforeStatus !== 'done') await finish(tk);
    } finally { if (tk === M.token) settle(tk); }
  }
  function settle(tk) {
    if (tk !== M.token) return;
    for (const n of D().flow.nodes) M.shown[n.id] = n.state;
    D().flow.nodes.forEach(n => paint(n.id, { instant: true }));
    M.root.classList.remove('busy'); bands(); bounds(); relayout(); pill(); meter();
  }

  async function fold(sp) {
    const g = groupOf(sp), rep = M.nodes[g.at(-1)];
    const [px, py] = [rep.offsetLeft + rep.offsetWidth / 2, rep.offsetTop + rep.offsetHeight / 2];
    if (!reduce()) await Promise.all(g.slice(0, -1).map(id => { const el = M.nodes[id]; const [x, y] = [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2];
      return fin(el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${px - x}px, ${py - y}px) scale(.45)`, opacity: 0 }], { duration: 480, easing: SOFT })); }));
    M.folded.add(sp); g.forEach(id => paint(id, { instant: true }));
    if (!reduce()) rep.animate([{ transform: 'scale(.92)' }, { transform: 'none' }], { duration: 420, easing: SPRING });
    relayout(); bands();
  }
  function unfold(sp) {
    M.folded.delete(sp); M.unfolded.add(sp);
    const g = groupOf(sp), rep = M.nodes[g.at(-1)];
    g.forEach(id => paint(id, { instant: true })); relayout(); bands();
    if (reduce()) return;
    const [px, py] = [rep.offsetLeft + rep.offsetWidth / 2, rep.offsetTop + rep.offsetHeight / 2];
    g.slice(0, -1).forEach((id, j) => { const el = M.nodes[id]; const [x, y] = [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2];
      el.animate([{ transform: `translate(${px - x}px, ${py - y}px) scale(.45)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: j * 60, easing: SOFT, fill: 'backwards' }); });
  }

  // ---------------------------------------------------------------- the finish line: one light along the route, then what came out
  async function finish(tk) {
    if ($('.pl-follow input', M.root).checked) M.cam.fit(true);
    await sleep(650); if (tk !== M.token) return;
    const line = []; const seen = new Set();
    for (const n of ordered()) { const id = shown(n.id); if (seen.has(id) || M.shown[id] === 'skipped') continue; seen.add(id); line.push(id); }
    line.sort((a, b) => M.nodes[a].offsetLeft - M.nodes[b].offsetLeft);
    let d = '', prev = null;
    for (const id of line) { const el = M.nodes[id]; if (!prev) d = `M${outPt(el)[0]} ${outPt(el)[1]}`; else { const c = curve(outPt(prev), inPt(el)); d += ` ${c.slice(c.indexOf('C'))} L${outPt(el)[0]} ${outPt(el)[1]}`; } prev = el; }
    let g = $('#pl-light-g', M.svg); if (!g) { g = document.createElementNS(NS, 'linearGradient'); g.setAttribute('id', 'pl-light-g'); g.setAttribute('gradientUnits', 'userSpaceOnUse'); M.defs.append(g); }
    g.setAttribute('x1', 0); g.setAttribute('x2', M.W); g.setAttribute('y1', 0); g.setAttribute('y2', 0);
    g.innerHTML = line.map(id => { const el = M.nodes[id]; return `<stop offset="${((el.offsetLeft + el.offsetWidth / 2) / M.W).toFixed(3)}" stop-color="${colourOf(spaceOf(id))}"/>`; }).join('');
    const lp = document.createElementNS(NS, 'path'); lp.setAttribute('d', d); lp.setAttribute('class', 'pl-light'); lp.style.stroke = 'url(#pl-light-g)'; M.svg.append(lp);
    if (!reduce() && line.length > 1) {
      const L = lp.getTotalLength(), seg = 280, T = 2300, x0 = M.nodes[line[0]].offsetLeft, span = Math.max(1, M.nodes[line.at(-1)].offsetLeft - x0);
      line.forEach(id => setTimeout(() => tk === M.token && pop(M.nodes[id], 1.04), 150 + ((M.nodes[id].offsetLeft - x0) / span) * (T - 400)));
      await fin(lp.animate([{ strokeDasharray: `${seg} ${L + seg}`, strokeDashoffset: seg }, { strokeDasharray: `${seg} ${L + seg}`, strokeDashoffset: -L }], { duration: T, easing: 'cubic-bezier(.45,0,.25,1)' }));
    }
    lp.remove(); if (tk !== M.token) return;
    const ns = D().flow.nodes, done = ns.filter(n => n.state === 'done').length, picks = ns.filter(n => n.out?.picked).length;
    const yes = ns.filter(n => n.out?.approved).reduce((s, n) => s + (n.out?.usd || 0), 0), queued = ns.find(n => n.kind === 'post_queue' && n.state === 'done' && n.out?.piece)?.out.piece;   // never "in To post" without a piece (staging, flow 22)
    $('.pl-res', M.root)?.remove();
    const res = h(`<div class="pl-res" role="status"><div><b data-to="${done}">0</b><span>steps done</span></div><div><b data-to="${picks}">0</b><span>your picks</span></div>
      <div><b data-to="${yes}" data-money>$0.00</b><span>approved</span></div>${queued ? `<div><b>Ready for To post</b><span>${queued.link ? `<a href="${esc(queued.link)}" target="_blank" rel="noopener">${esc(queued.code)}</a>` : esc(queued.code)}</span></div>` : ''}
      <button type="button" class="pl-x" aria-label="Close">✕</button></div>`);
    M.root.append(res); $('.pl-x', res).onclick = () => res.remove();
    if (!reduce()) res.animate([{ opacity: 0, transform: 'translate(-50%, 16px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 520, easing: SOFT });
    $$('b[data-to]', res).forEach((el, j) => { const to = +el.dataset.to, isM = 'money' in el.dataset, fmt = v => (isM ? money(v) : Math.round(v));
      if (reduce()) return void (el.textContent = fmt(to)); const t0 = performance.now() + 200 + j * 120; const f = t => { const q = Math.max(0, Math.min(1, (t - t0) / 900)); el.textContent = fmt(to * ease(q)); if (q < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
      setTimeout(() => (el.textContent = fmt(to)), 1400 + j * 120); });
    if (M.snaps.length > 2) { const sc = $('.pl-scrub', M.root), r = $('input', sc); r.max = M.snaps.length - 1; r.value = r.max; $('.tm', sc).textContent = M.snaps.at(-1).t; sc.hidden = false; }
  }
  // replay the run: any moment of what this page played
  function scrubTo(i) {
    const s = M.snaps[i]; if (!s) return;
    M.token++; M.folded = new Set(s.folded); M.shown = { ...s.shown };
    D().flow.nodes.forEach(n => paint(n.id, { instant: true })); $('.pl-res', M.root)?.remove();
    relayout(); bands(); pill(); meter(); $('.tm', $('.pl-scrub', M.root)).textContent = s.t;
  }

  // ---------------------------------------------------------------- a ghost shows where a new step goes; adding it makes room
  function plusses(want) {
    const ok = want.filter(w => !M.folded.has(spaceOf(w.a)) && !M.folded.has(spaceOf(w.b)));
    const keep = new Set(ok.map(w => w.key));
    for (const [key, el] of Object.entries(M.plus)) if (!keep.has(key)) { el.remove(); delete M.plus[key]; }
    for (const w of ok) {
      let el = M.plus[w.key];
      if (!el) {
        el = M.plus[w.key] = h(`<button type="button" class="pl-plus" aria-label="Add a step between ${esc(K(node(w.a).kind).label)} and ${esc(K(node(w.b).kind).label)}">+</button>`);
        el.addEventListener('pointerenter', () => showGhost(w.a, w.b)); el.addEventListener('focus', () => showGhost(w.a, w.b));
        el.addEventListener('pointerleave', () => { if (!M.picker) hideGhost(); }); el.addEventListener('blur', () => { if (!M.picker) hideGhost(); });
        el.addEventListener('click', e => { e.stopPropagation(); openPicker(w.a, w.b, el); });
        M.board.append(el);
      }
      const p = M.wires[w.key]?.p, L = p?.getTotalLength() || 0, m = L ? p.getPointAtLength(L / 2) : { x: 0, y: 0 };
      el.style.left = `${m.x}px`; el.style.top = `${m.y - 34}px`;
    }
  }
  const ghostAt = (a, b) => { const A = M.nodes[a], B = M.nodes[b]; return [grid((A.offsetLeft + A.offsetWidth + B.offsetLeft) / 2 - 104), Math.max(0, A.offsetTop - 160)]; };
  function showGhost(a, b) {
    if (M.root.classList.contains('busy') || M.mode === 'far') return; hideGhost();
    const [gx, gy] = ghostAt(a, b), w = M.wires[`${a}>${b}`];
    const g = h(`<div class="pl-n ghost" aria-hidden="true"><span class="pl-top"><span class="pl-ico">+</span>${pair('New step', 'It goes here')}</span></div>`);
    g.style.left = `${gx}px`; g.style.top = `${gy}px`; M.board.append(g);
    const t1 = document.createElementNS(NS, 'path'), t2 = document.createElementNS(NS, 'path'); [t1, t2].forEach(t => { t.setAttribute('class', 'pl-tmp'); M.svg.append(t); });
    t1.setAttribute('d', curve(outPt(M.nodes[a]), inPt(g))); t2.setAttribute('d', curve(outPt(g), inPt(M.nodes[b])));
    if (w) { w.p.classList.add('faint'); w.lab.classList.add('faint'); }
    if (!reduce()) g.animate([{ opacity: 0, transform: 'translateY(8px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: SOFT });
    M.ghost = { g, t1, t2, w };
  }
  function hideGhost() { const G = M?.ghost; if (!G) return; G.g.remove(); G.t1.remove(); G.t2.remove(); if (G.w) { G.w.p.classList.remove('faint'); G.w.lab.classList.remove('faint'); } M.ghost = null; }
  function openPicker(a, b, btn) {
    closePicker();
    const cat = D().catalog, groups = D().groups.filter(([g]) => g !== 'start');
    const box = h(`<div class="pl-picker" role="dialog" aria-label="Add a step"><p class="pl-picker-h">Add a step here</p>${groups.map(([g, name]) => {
      const ks = Object.entries(cat).filter(([, k]) => k.group === g && !k.start); if (!ks.length) return '';
      return `<p class="pl-picker-g">${esc(name)}</p>${ks.map(([kind, k]) => `<button type="button" data-kind="${kind}" data-space="${esc(k.space)}"><i class="pl-dot"></i>${pair(k.label, k.sub)}</button>`).join('')}`;
    }).join('')}<button type="button" class="pl-picker-x" data-close>Cancel</button></div>`);
    const G = M.ghost; box.style.left = `${G ? G.g.offsetLeft + 216 : btn.offsetLeft + (b ? 216 : 32)}px`; box.style.top = `${G ? G.g.offsetTop : btn.offsetTop - 20}px`;
    M.board.append(box); M.picker = box;
    box.addEventListener('click', e => { e.stopPropagation(); const k = e.target.closest('[data-kind]'); if (k) { closePicker(); insert(a, b, k.dataset.kind); } else if (e.target.closest('[data-close]')) { closePicker(); hideGhost(); } });
    $('[data-kind]', box)?.focus({ preventScroll: true });
  }
  function closePicker() { M.picker?.remove(); M.picker = null; }
  async function insert(a, b, kind) {
    const f = D().flow;
    if (f.nodes.length >= D().nodesMax) return M.ctx.status(`A plan holds at most ${D().nodesMax} steps.`, true);
    const [gx, gy] = M.ghost ? [M.ghost.g.offsetLeft, M.ghost.g.offsetTop] : b ? ghostAt(a, b) : [node(a).cx + STEP_X, node(a).cy]; hideGhost();
    const A = node(a), ax = A.cx, id = M.ctx.newId('n');
    const from = {}; f.nodes.forEach(n => (from[n.id] = n.cx));
    f.nodes.forEach(n => { if (n.cx > ax) n.cx += STEP_X; });
    const n = { id, kind, x: A.x, y: A.y + 60, cx: ax + STEP_X, cy: A.cy, state: 'idle', out: null, note: '' };
    f.nodes.push(n);
    f.edges = f.edges.filter(e => !(e.from === a && e.to === b));
    f.edges.push({ id: M.ctx.newId('e'), from: a, to: id });
    if (b) f.edges.push({ id: M.ctx.newId('e'), from: id, to: b });
    const el = makeNode(n); el.style.left = `${n.cx}px`; el.style.top = `${n.cy}px`;
    const ms = reduce() ? 0 : 620;
    f.nodes.forEach(x => { const e = M.nodes[x.id]; if (x.id === id || from[x.id] === x.cx) return; if (ms) e.animate([{ left: `${from[x.id]}px` }, { left: `${x.cx}px` }], { duration: ms, easing: SPRING }); e.style.left = `${x.cx}px`; });
    if (ms) el.animate([{ transform: `translate(${gx - n.cx}px, ${gy - n.cy}px)`, opacity: .6 }, { transform: 'none', opacity: 1 }], { duration: ms, easing: SPRING });
    M.shown[id] = 'idle'; bounds(); tween(ms + 60); await sleep(ms + 80);
    relayout(); bands(); pill(); meter();
    const w1 = M.wires[`${a}>${id}`], w2 = M.wires[`${id}>${b}`];
    [w1, w2].forEach((w, j) => { if (!w || reduce()) return; const L = w.p.getTotalLength(); w.p.animate([{ strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, { strokeDasharray: `${L} ${L}`, strokeDashoffset: 0 }], { duration: 380, delay: j * 140, easing: SOFT, fill: 'backwards' }); });
    M.ctx.save(); say(`${K(kind).label} added.`);
  }

  // ---------------------------------------------------------------- moving steps by hand
  function place(id, x, y, anim) {
    const n = node(id), el = M.nodes[id], fx = el.offsetLeft, fy = el.offsetTop;
    x = Math.max(0, grid(x)); y = Math.max(0, grid(y)); n.cx = x; n.cy = y;
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    if (anim && !reduce()) { el.animate([{ left: `${fx}px`, top: `${fy}px` }, { left: `${x}px`, top: `${y}px` }], { duration: 260, easing: SPRING }); tween(280); }
    bounds(); bands(); relayout(); M.ctx.save();
  }
  function tidy() {
    if (M.drag) return;
    const from = {}; D().flow.nodes.forEach(n => (from[n.id] = [n.cx, n.cy]));
    tidyPlaces();
    D().flow.nodes.forEach((n, j) => { const el = M.nodes[n.id]; el.style.left = `${n.cx}px`; el.style.top = `${n.cy}px`;
      if (!reduce()) el.animate([{ left: `${from[n.id][0]}px`, top: `${from[n.id][1]}px` }, { left: `${n.cx}px`, top: `${n.cy}px` }], { duration: 560, delay: Math.min(j, 12) * 25, easing: SPRING, fill: 'backwards' }); });
    bounds(); bands(); tween(900); setTimeout(() => M.cam.fit(true), 120); M.ctx.save();
  }
  function wireDrag() {
    M.board.addEventListener('pointerdown', e => {
      const nd = e.target.closest('.pl-n:not(.ghost)'); if (!nd || e.button !== 0 || e.target.closest('button')) return;
      M.drag = { nd, id: nd.dataset.id, sx: e.clientX, sy: e.clientY, x: nd.offsetLeft, y: nd.offsetTop, k: M.cam.get().k, on: false };
    });
    M.onMove = e => {
      const d = M?.drag; if (!d) return;
      if (!d.on) { if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return; d.on = true; d.nd.classList.add('dragging'); hideGhost(); closePicker(); M.root.classList.add('moving'); }
      d.nd.style.left = `${Math.max(0, d.x + (e.clientX - d.sx) / d.k)}px`; d.nd.style.top = `${Math.max(0, d.y + (e.clientY - d.sy) / d.k)}px`;
      showBand(spaceOf(d.id)); bands(); relayout();
    };
    M.onUp = () => {
      const d = M?.drag; if (!d) return; M.drag = null; if (!d.on) return;
      M.justDragged = true; setTimeout(() => { if (M) M.justDragged = false; }, 60);
      d.nd.classList.remove('dragging'); M.root.classList.remove('moving');
      const fx = d.nd.offsetLeft, fy = d.nd.offsetTop;
      place(d.id, fx, fy, false);
      if (!reduce()) { d.nd.animate([{ left: `${fx}px`, top: `${fy}px` }, { left: d.nd.style.left, top: d.nd.style.top }], { duration: 260, easing: SPRING }); tween(280); }
      setTimeout(() => M && showBand(null), 700);
    };
    window.addEventListener('pointermove', M.onMove); window.addEventListener('pointerup', M.onUp); window.addEventListener('pointercancel', M.onUp);
  }

  // ---------------------------------------------------------------- the plan writes itself (the first time a new plan is opened here)
  async function write(tk) {
    const order = ordered(), cols = {};
    order.forEach(n => (cols[n.cx] ||= []).push(n.id));
    const steps = Object.keys(cols).map(Number).sort((a, b) => a - b).map(x => cols[x]);
    Object.values(M.nodes).forEach(n => n.classList.add('unborn')); Object.values(M.wires).forEach(w => { w.p.style.visibility = 'hidden'; w.lab.style.visibility = 'hidden'; });
    Object.values(M.plus).forEach(p => (p.style.visibility = 'hidden'));
    const tx = $('.pl-ask', M.root), ask = String(D().flow.ask || '').split('\n')[0].trim() || D().flow.name, wasHidden = tx.hidden;
    tx.hidden = false; tx.innerHTML = '<span></span><i class="pl-caret"></i>';
    for (let i = 0; i <= ask.length; i += 2) { $('span', tx).textContent = ask.slice(0, i); await sleep(24); if (tk !== M.token) return; }
    $('span', tx).textContent = ask;
    for (const col of steps) {
      col.forEach((id, j) => {
        const n = M.nodes[id]; n.classList.remove('unborn');
        if (!reduce()) n.animate([{ opacity: 0, transform: 'translateY(-16px) scale(.96)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 520, delay: j * 90, easing: SOFT, fill: 'backwards' });
        Object.values(M.wires).filter(w => w.b === id).forEach(w => { w.p.style.visibility = ''; w.lab.style.visibility = ''; if (!reduce()) { const L = w.p.getTotalLength(); w.p.animate([{ strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, { strokeDasharray: `${L} ${L}`, strokeDashoffset: 0 }], { duration: 380, easing: SOFT, fill: 'backwards' }); } });
      });
      drawMap(); await sleep(steps.length > 8 ? 140 : 220); if (tk !== M.token) return;
    }
    $('.pl-caret', tx)?.remove();
    if (wasHidden) setTimeout(() => { tx.hidden = true; M.cam && relayout(); }, 900);
    Object.values(M.plus).forEach((p, j) => { p.style.visibility = ''; if (!reduce()) p.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: j * 50, easing: SPRING, fill: 'backwards' }); });
    pop($('.pl-pill', M.root), 1.05);
  }

  // ---------------------------------------------------------------- mount, update
  function makeNode(n) {
    const el = document.createElement('div'); el.tabIndex = 0; el.setAttribute('role', 'button'); el.dataset.id = n.id;
    M.nodes[n.id] = el; M.board.append(el); paint(n.id, { instant: true }); return el;
  }
  function onClick(e) {
    if (M.justDragged) return;
    const yes = e.target.closest('[data-yes]'); if (yes) { e.stopPropagation(); return M.ctx.act('/answer', { node: yes.dataset.yes, yes: true, model: yes.dataset.model || null, words: yes.textContent.trim() }); }
    const go = e.target.closest('[data-go]'); if (go) { e.stopPropagation(); return M.ctx.open(go.dataset.go); }
    const nd = e.target.closest('.pl-n:not(.ghost)'); if (!nd) { closePicker(); return; }
    if (nd.classList.contains('folded')) return unfold(spaceOf(nd.dataset.id));
    M.ctx.open(nd.dataset.id);
  }
  function onKey(e) {
    const nd = e.target.closest('.pl-n'); if (!nd) return;
    if (e.altKey && e.key.startsWith('Arrow')) {
      e.preventDefault(); const d = { ArrowLeft: [-GRID, 0], ArrowRight: [GRID, 0], ArrowUp: [0, -GRID], ArrowDown: [0, GRID] }[e.key];
      return place(nd.dataset.id, nd.offsetLeft + d[0], nd.offsetTop + d[1], true);
    }
    if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('button')) { e.preventDefault(); onClick({ target: nd, stopPropagation() {} }); }
  }
  function mount(body, ctx) {
    if (M) { window.removeEventListener('pointermove', M.onMove); window.removeEventListener('pointerup', M.onUp); window.removeEventListener('pointercancel', M.onUp); M.ro?.disconnect(); M.ro2?.disconnect(); }
    // the same plan again (back from the Flow view): keep what it played, what is folded, and the moments to replay
    const prevShown = M && M.id === ctx.data().flow.id ? M.last : null, prevStatus = prevShown ? M.lastStatus : null;
    const kept = prevShown ? { folded: M.folded, unfolded: M.unfolded, snaps: M.snaps } : null;
    M = { ctx, id: ctx.data().flow.id, nodes: {}, wires: {}, plus: {}, shown: {}, folded: new Set(), unfolded: new Set(), riding: new Set(), snaps: [], token: 0, uid: 0, mode: 'mid', W: 900, H: 480 };
    body.className = 'fl-body plan';
    body.innerHTML = `<div class="pl" data-lenis-prevent>
      <div class="pl-vp"><div class="pl-board"><svg class="pl-wires"><defs></defs></svg><div class="pl-labs"></div></div></div>
      <div class="pl-head"><span class="pl-ask"></span><button type="button" class="pl-pill"><i class="pl-sd"></i><span class="tx"></span></button>
        <span class="pl-meter" hidden><span>Credits</span><b>$0.00</b><span class="pl-track"><i class="pend"></i><i class="spent"></i></span><span class="mt"></span></span></div>
      <button type="button" class="pl-map" aria-label="The whole plan: click to jump"><svg width="150"></svg></button>
      <div class="pl-toast" role="status"></div>
      <div class="pl-scrub" hidden><span>Replay the run</span><input type="range" min="0" value="0" step="1" aria-label="Moment of the run"><span class="tm"></span></div>
      <div class="pl-tb" role="toolbar" aria-label="Canvas"><button type="button" data-z="0.8" aria-label="Zoom out">−</button><span class="pl-zv">100%</span><button type="button" data-z="1.25" aria-label="Zoom in">+</button>
        <span class="pl-sep"></span><button type="button" data-fit>Fit</button><button type="button" data-tidy title="Put the steps back in line">Tidy</button>
        <span class="pl-sep"></span><label class="pl-follow"><input type="checkbox" checked> Follow the run</label></div>
      <i class="pl-probe" hidden></i></div>`;
    M.root = $('.pl', body); M.vp = $('.pl-vp', body); M.board = $('.pl-board', body); M.svg = $('.pl-wires', body); M.defs = $('defs', M.svg); M.labs = $('.pl-labs', body); M.probe = $('.pl-probe', body);
    M.spaceName = sp => ctx.spaceName(sp);
    if (kept) Object.assign(M, kept);
    const f = ctx.data().flow;
    if (f.nodes.some(n => n.cx == null)) { tidyPlaces(); ctx.save(); }
    for (const n of f.nodes) { M.shown[n.id] = n.state; const el = makeNode(n); el.style.left = `${n.cx}px`; el.style.top = `${n.cy}px`; }
    M.cam = Camera(M.vp);
    // the ask's first line only: the talk's tapped answers after it are not the plan's words (staging, flow 22)
    const ask0 = String(f.ask || '').split('\n')[0].trim();
    $('.pl-ask', body).textContent = ask0 || f.name;
    // the plan's name already sits on the row above: the ask shows here only when it says something else
    $('.pl-ask', body).hidden = !ask0 || ask0.toLowerCase() === String(f.name).trim().toLowerCase();
    bounds(); bands(); relayout(); pill(); meter();
    M.board.addEventListener('click', onClick); M.board.addEventListener('keydown', onKey);
    M.board.addEventListener('pointerover', e => { if (!M.drag) showBand(e.target.closest('.pl-n:not(.ghost)') ? spaceOf(e.target.closest('.pl-n').dataset.id) : null); });
    M.board.addEventListener('pointerleave', () => !M.drag && showBand(null));
    wireDrag();
    $$('[data-z]', body).forEach(b => (b.onclick = () => M.cam.zoomBy(+b.dataset.z)));
    $('[data-fit]', body).onclick = () => M.cam.fit(true);
    $('[data-tidy]', body).onclick = tidy;
    $('.pl-pill', body).onclick = () => { const id = $('.pl-pill', body).dataset.at; if (id) follow(id, 1.1); };
    $('.pl-map', body).onclick = e => { const r = $('.pl-map svg', body).getBoundingClientRect(); M.cam.centerOn(((e.clientX - r.left) / r.width) * M.W, ((e.clientY - r.top) / r.height) * M.H); };
    $('.pl-scrub input', body).addEventListener('input', e => scrubTo(+e.target.value));
    // where the glass bar and the plan's row end: the canvas starts at the top of the screen, its rows float under them
    const flHost = body.closest('#fl'), bar = document.getElementById('header');
    const measure = () => {
      if (!flHost || !bar) return;
      const top = Math.max(0, bar.getBoundingClientRect().bottom);
      flHost.style.setProperty('--pl-top', `${top}px`);
      const head = flHost.querySelector('.fl-head');
      M.root.style.setProperty('--pl-head-top', `${head ? head.getBoundingClientRect().bottom - flHost.getBoundingClientRect().top + 8 : top + 8}px`);
    };
    measure(); M.measure = measure;
    if (bar) { M.ro2 = new ResizeObserver(() => { measure(); M.cam.fit(false); }); M.ro2.observe(bar); }
    M.ro = new ResizeObserver(() => { if (M.vp.clientWidth !== M.vw) { M.vw = M.vp.clientWidth; home(); } }); M.ro.observe(M.vp);
    // a long plan opens on its beginning, readable; Fit shows all of it
    const home = () => { M.cam.fit(false); if (M.cam.get().k >= .55) return; const first = M.nodes[ordered()[0]?.id]; if (!first) return; const v = M.cam.get();
      M.cam.centerOn(first.offsetLeft + (v.w / .85) / 2 - 64, first.offsetTop + first.offsetHeight / 2, .85, false); };
    const lay = () => { relayout(); bands(); home(); }; lay(); document.fonts?.ready.then(lay);
    // the plan writes itself the first time a new plan opens in this browser
    let fresh = false; try { fresh = f.status === 'draft' && !sessionStorage.getItem(`vetto-plan-written-${f.id}`); sessionStorage.setItem(`vetto-plan-written-${f.id}`, '1'); } catch { fresh = false; }
    if (fresh) write(++M.token).then(() => relayout());
    M.last = Object.fromEntries(f.nodes.map(n => [n.id, n.state])); M.lastStatus = f.status;
    if (prevShown && Object.keys(prevShown).some(id => prevShown[id] !== M.last[id])) { M.last = prevShown; M.lastStatus = prevStatus; update(); }
  }
  function update() {
    const f = D().flow, before = M.last, beforeStatus = M.lastStatus;
    // steps added or removed elsewhere: draw them (no motion)
    for (const n of f.nodes) if (!M.nodes[n.id]) { if (n.cx == null) { const p = D().flow.edges.find(e => e.to === n.id); const pn = p && node(p.from); n.cx = (pn?.cx ?? 0) + STEP_X; n.cy = pn?.cy ?? MID; } const el = makeNode(n); el.style.left = `${n.cx}px`; el.style.top = `${n.cy}px`; }
    for (const id of Object.keys(M.nodes)) if (!node(id)) { M.nodes[id].remove(); delete M.nodes[id]; delete M.shown[id]; }
    M.last = Object.fromEntries(f.nodes.map(n => [n.id, n.state])); M.lastStatus = f.status;
    bounds();
    if (f.nodes.some(n => (before[n.id] ?? n.state) !== n.state)) play(before, beforeStatus);
    else { f.nodes.forEach(n => { M.shown[n.id] = n.state; paint(n.id, { instant: true }); }); bands(); relayout(); pill(); meter(); }
  }
  // An empty plan: no canvas yet, only the first step to pick (every step may start a plan made by hand).
  function empty(body, ctx) {
    if (M) { window.removeEventListener('pointermove', M.onMove); window.removeEventListener('pointerup', M.onUp); window.removeEventListener('pointercancel', M.onUp); M.ro?.disconnect(); M.ro2?.disconnect(); }
    M = null;
    const cat = ctx.data().catalog, flHost = body.closest('#fl'), bar = document.getElementById('header');
    if (flHost && bar) flHost.style.setProperty('--pl-top', `${Math.max(0, bar.getBoundingClientRect().bottom)}px`);
    body.className = 'fl-body plan';
    body.innerHTML = `<div class="pl pl-empty" data-lenis-prevent><div class="pl-empty-in">
      <h2>An empty plan</h2><p>Pick the first step. After it, the + adds the next one.</p>
      <div class="pl-picker" role="group" aria-label="The first step">${ctx.data().groups.map(([g, name]) => {
        const ks = Object.entries(cat).filter(([, k]) => k.group === g); if (!ks.length) return '';
        return `<p class="pl-picker-g">${esc(name)}</p>${ks.map(([kind, k]) => `<button type="button" data-kind="${kind}" data-space="${esc(k.space)}"><i class="pl-dot"></i>${pair(k.label, k.sub)}</button>`).join('')}`;
      }).join('')}</div></div></div>`;
    $$('[data-kind]', body).forEach(b => b.addEventListener('click', () => {
      ctx.data().flow.nodes.push({ id: ctx.newId('n'), kind: b.dataset.kind, x: 0, y: 0, state: 'idle', out: null, note: '' });
      ctx.save(); ctx.refresh();
    }));
  }
  function render(body, ctx) {
    if (!ctx.data().flow.nodes.length) return empty(body, ctx);
    if (!M || M.id !== ctx.data().flow.id || !body.contains(M.root)) return mount(body, ctx);
    M.ctx = ctx; update();
  }
  return { render };
})();
