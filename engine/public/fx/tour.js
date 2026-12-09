/* The platform tour, on the real pages (after the approved prototype creative/brand-book/round16/tour.js, 3 Nov 2026:
   "turul e actually chiar bun", kept as it is). Each stop lights one real part of the page (the rest goes behind a quiet
   ink veil, no coloured blur or glow), says what it is and what it does, and asks for ONE real thing to try there.
   Trying is never required: Next always works, Back goes back, "Leave the tour" ends it, and the account menu's
   "Take the tour" (/?tour=1) starts it again.
   Where the engine differs from the prototype, the stop follows the engine (the PR lists each one): the corner drawing
   is a <details> (.r16-switch), the account menu too (.r16-me); the Hub has only its Overview tab, so the tabs stop has
   nothing to try and Studio's stop opens a real tab (Batches, its own page); Ask Vetto is the pill at the bottom right,
   which opens the search; the Customize flag is body.r16-arranging.
   State: offered and finished per person and brand on the server (GET /onboarding/tour.json, PUT /onboarding/tour);
   the stop a person is on and what they tried stay in this browser (localStorage), so the tour follows them from page to
   page. Loaded on every framed page (lib/html.js); it does nothing unless the tour runs, is asked for, or is offered. */
(() => {
  const body = document.body, HERE = body.dataset.frameSpace;
  if (!HERE || window.VettoTour) return;
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const Q = new URLSearchParams(location.search);
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const I = { keep: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>' };
  const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const ORDER = ['hub', 'core', 'lens', 'studio', 'signal', 'stage', 'atlas'];
  const NAME = { hub: 'Hub', core: 'Core', lens: 'Lens', studio: 'Studio', signal: 'Signal', stage: 'Stage', atlas: 'Atlas' };
  const ASK = { hub: 'Everything in one place.', core: 'Who are we?', lens: 'What does our audience already see?', studio: 'What are we making?', signal: 'Did it work?', stage: 'How do we make it bigger?', atlas: 'Where does it all sit?' };
  const BASE = (k) => (k === 'hub' ? '/' : `/${k}`);
  const icon = (k) => `/static/brand/spaces/${k === 'hub' ? 'vetto' : k}.svg`;
  const details = (sel) => $(sel);
  const setOpen = (sel, on) => { const d = details(sel); if (d && d.open !== on) d.open = on; };
  const arranging = () => body.classList.contains('r16-arranging');

  // ---------- the stops: the Hub first (the frame), then one stop per space ----------
  // target: what is lit (a list = their union); dash: it lives on the space's dashboard (#r16); try: [words, detector];
  // free(): no veil while the person works (Customize); before()/after(): put the page in the state the stop talks about
  const STOPS = [
    { id: 'hello', space: 'hub', title: 'Welcome to Vetto', text: 'Vetto helps a brand’s team decide what to post, make it, post it, and learn from what worked. This tour shows where each part is and what it does, on the real screens, with one thing to try at each stop. About five minutes.', next: 'Start' },
    { id: 'bar', space: 'hub', target: '.r16-top', title: 'The top bar', text: 'It stays on top of every page. From the left: the drawing of the place you are in, its name, its tabs, then Customize and your account.' },
    { id: 'switch', space: 'hub', target: '.r16-switch > summary', title: 'Seven places', text: 'Vetto is a Hub and six spaces. The drawing in the corner opens them, from any page.', try: ['Open it.', { click: '.r16-switch > summary' }], auto: true },
    { id: 'spaces', space: 'hub', target: ['.r16-switch[open] .r16-sw', '.r16-switch > summary'], before: () => setOpen('.r16-switch', true), after: () => setOpen('.r16-switch', false),
      title: 'One question each', text: 'A thing lives in the space whose question it answers. A click on a space plays the switch and opens it; the tour visits each of them in a moment.', list: true },
    { id: 'base', space: 'hub', dash: true, target: ['#r16 .head', '#r16 .r16-figs'], title: 'The base page', text: 'Every space opens on its base page: its name, its line, and the few numbers that matter. They come from the real data; zero is said as zero.' },
    { id: 'tabs', space: 'hub', target: '.r16-tabs', title: 'Tabs', text: 'The pages of this place. Overview is its base page; each tab opens straight on its own part. The Hub has its Overview for now; in Studio you will open a tab.' },
    { id: 'custom', space: 'hub', dash: true, target: '#r16-arrange', free: arranging, title: 'Make it yours', text: 'Each page can be arranged: move or resize a block, pin one on top, veto one you do not need, add one from another space. Every change has Undo; Reset brings the default back. It is saved for you, page by page.',
      try: ['Press Customize, pin a block, then press Done.', { when: (m) => (m.was ||= arranging()) && !arranging() }] },
    { id: 'ask', space: 'hub', target: '.vstatus', after: () => { const c = $('#cmdk'); if (c && c.open) c.close(); }, title: 'Ask Vetto', text: 'The pill at the bottom right says what Vetto is doing now. A click on it (or ⌘K) opens the search: a page, a save, a piece or a command, in your own words.',
      try: ['Open it and type “batches”. Esc closes it.', { when: () => !!($('#cmdk') && $('#cmdk').open) }] },
    { id: 'me', space: 'hub', target: ['#r16-meb', '.r16-me[open] #r16-me'], after: () => setOpen('.r16-me', false), title: 'You and your account', text: 'Your account, the settings, and Log out. This tour starts again from here, with “Take the tour”.', try: ['Open it.', { click: '#r16-meb' }] },
    { id: 'go', space: 'hub', title: 'Now the six spaces', text: 'One stop in each, with one thing to try. The tour takes you there with the switch, and back to the Hub at the end.', next: 'Go to Core' },
    { id: 'core', space: 'core', dash: true, target: '[data-id="deck"]', title: 'The brand brain', text: 'What the brand is, decided one proposal at a time. What you keep becomes the brand. A veto with a why becomes taste; three of the same why become a proposal, never a rule on their own.',
      try: ['Keep or veto this proposal. The message at the bottom has Undo.', { click: '[data-core-keep], [data-core-veto]' }] },
    { id: 'lens', space: 'lens', dash: true, target: '[data-id="focus"]', title: 'What the audience already sees', text: 'Posts saved from TikTok and Instagram, read for what they share. In focus is today’s pick: one save to decide. What you mark to adapt, Studio picks up.',
      try: ['Mark it “Adapt it”, or veto it. The message at the bottom has Undo.', { click: '[data-lens-adapt], [data-lens-veto]' }] },
    { id: 'studio', space: 'studio', target: '.r16-tabs', title: 'From a save to a post', text: 'Ideas, batches, productions and what to post today. A batch is the videos one account films in one go: one to pull people in, one to convince them, one to make them act.',
      try: ['Open Batches.', { click: '.r16-tabs a[href$="/batches"]' }] },
    { id: 'signal', space: 'signal', dash: true, target: '[data-id="tonight"]', title: 'Only a measured post can say', text: 'Each evening the team types the day’s numbers here: posts, views and the app’s downloads. The next day Vetto reads them against the goal.',
      try: ['Click into the downloads box. You do not have to type.', { focus: '[data-id="tonight"] input' }] },
    { id: 'stage', space: 'stage', dash: true, target: '[data-id="worked"]', title: 'A bigger stage for what worked', text: 'A campaign starts only from a posted piece the team marks by hand. Vetto never picks a winner on its own, and nothing is published or paid without a yes.',
      try: ['Mark a post “It worked”. Unmark takes it back.', { click: '[data-stage-mark]' }] },
    { id: 'atlas', space: 'atlas', dash: true, target: '[data-id="map"]', title: 'The whole map', text: 'Every batch on its account and its level of the funnel, so a gap shows at a glance. The rest of Atlas: the accounts, the flows and the TikTok link.',
      try: ['Pick an account at the top of the map.', { click: '[data-atlas-acc], [data-atlas-b]' }] },
    { id: 'end', space: 'hub', title: 'That is Vetto', text: 'Seven places, one question each. Start is the way in: it says the one thing to do today.', list: true, next: 'Finish' },
  ];
  const idx = (id) => STOPS.findIndex((s) => s.id === id);
  // a dashboard stop needs the space's base page (Overview); elsewhere in the space the tour takes you there
  const path = () => (window.vettoHere ? window.vettoHere() : location.pathname);   // without the brand's /b/<slug> (fx/brand-path.js)
  const onDash = () => !!$('#r16') && path() === BASE(HERE) && !Q.get('tab');

  // ---------- state ----------
  let who = null;   // { uid, bid, me, brand, offer } from the server
  const LKEY = () => `vetto-tour:${who.uid}:${who.bid || 0}`;
  const T = () => { try { return { running: false, step: 0, done: [], ...(JSON.parse(localStorage.getItem(LKEY()) || 'null') || {}) }; } catch (e) { return { running: false, step: 0, done: [] }; } };
  const save = (fn) => { const t = T(); fn(t); try { localStorage.setItem(LKEY(), JSON.stringify(t)); } catch (e) { /* a private window: this page only */ } return t; };
  const tell = (patch) => fetch('/onboarding/tour', { method: 'PUT', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(patch) }).catch(() => {});

  // to another space with the frame's own switch (the switcher's link plays it); the plain address when it is not there
  // the Hub's dashboard is drawn only for the tour (/ alone sends to Start, phase 6 M10): ?tour=on keeps it
  const travel = (k) => { hide(); const to = k === 'hub' ? '/?tour=on' : BASE(k); const a = k === 'hub' ? null : $(`.r16-sw a[data-space="${k}"]`); if (a && k !== HERE) a.click(); else location.href = window.vettoPath ? window.vettoPath(to) : to; };

  // ---------- the overlay: a veil with a hole, a ring on the lit part, the card ----------
  let root, veil, ring, card;
  function build() {
    if (root) return;
    if (!$('link[href^="/static/tour.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `/static/tour.css${(document.querySelector('script[src*="/fx/tour.js"]')?.src.match(/\?v=[\w]+/) || [''])[0]}`; document.head.append(l); }
    root = document.createElement('div'); root.id = 'tour'; root.hidden = true;
    root.innerHTML = `<svg class="tour-veil" aria-hidden="true"><path fill-rule="evenodd"/></svg><div class="tour-ring" aria-hidden="true"></div>
      <section class="tour-card" role="dialog" aria-modal="false" aria-labelledby="tour-h"></section>`;
    body.append(root);
    veil = $('.tour-veil path', root); ring = $('.tour-ring', root); card = $('.tour-card', root);
    card.addEventListener('click', (e) => e.stopPropagation());   // a click on the card never closes the switcher or the menu it talks about
  }

  let cur = -1, mem = {}, raf = 0, listeners = [], doneNow = false, autoT = 0;
  const visible = (e) => e && (e.offsetParent !== null || getComputedStyle(e).position === 'fixed');
  const rectOf = (sel) => { const els = (Array.isArray(sel) ? sel : [sel]).map((s) => $(s)).filter(visible);
    const rs = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height); if (!rs.length) return null;
    return { left: Math.min(...rs.map((r) => r.left)), top: Math.min(...rs.map((r) => r.top)), right: Math.max(...rs.map((r) => r.right)), bottom: Math.max(...rs.map((r) => r.bottom)) }; };
  function frame() {
    const st = STOPS[cur]; if (!st || root.hidden) return;
    const W = innerWidth, H = innerHeight, free = st.free && st.free(), r = st.target ? rectOf(st.target) : null, pad = 8;
    root.classList.toggle('free', !!free);
    let d = `M0 0H${W}V${H}H0Z`;
    if (r && !free) { const x = r.left - pad, y = r.top - pad, w = r.right - r.left + pad * 2, h = r.bottom - r.top + pad * 2, k = Math.min(16, w / 2, h / 2);
      d += `M${x + k} ${y}H${x + w - k}A${k} ${k} 0 0 1 ${x + w} ${y + k}V${y + h - k}A${k} ${k} 0 0 1 ${x + w - k} ${y + h}H${x + k}A${k} ${k} 0 0 1 ${x} ${y + h - k}V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z`;
      Object.assign(ring.style, { display: 'block', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` }); }
    else ring.style.display = 'none';
    veil.setAttribute('d', d); $('.tour-veil', root).setAttribute('viewBox', `0 0 ${W} ${H}`);
    place(r); check();
    raf = requestAnimationFrame(frame);
  }
  // the try detectors that read the page (also on a timer: a frame can be skipped while the page is busy)
  const check = () => { const st = STOPS[cur], tr = st && st.try && st.try[1]; if (root && !root.hidden && !doneNow && tr && tr.when && tr.when(mem)) done(); };
  setInterval(check, 150);
  // the card sits beside the lit part: below, above, then right or left; centred when nothing is lit
  function place(r) {
    const cw = card.offsetWidth, ch = card.offsetHeight, W = innerWidth, H = innerHeight, m = 18; let x, y;
    if (!r) { x = (W - cw) / 2; y = (H - ch) / 2; }
    else if (r.bottom - r.top > H * 0.4 && r.right + m + cw < W - 12) { x = r.right + m; y = Math.max(r.top, 90); }
    else if (r.bottom - r.top > H * 0.4 && r.left - m - cw > 12) { x = r.left - m - cw; y = Math.max(r.top, 90); }
    else if (r.bottom + m + ch < H - 12) { x = r.left; y = r.bottom + m; }
    else if (r.top - m - ch > 12) { x = r.left; y = r.top - m - ch; }
    else if (r.right + m + cw < W - 12) { x = r.right + m; y = r.top; }
    else { x = r.left - m - cw; y = r.top; }
    x = Math.max(16, Math.min(W - cw - 16, x)); y = Math.max(16, Math.min(H - ch - 16, y));
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // ---------- one stop ----------
  function show(i, { scroll = true } = {}) {
    leaveStop();
    cur = i; mem = {}; const st = STOPS[i]; doneNow = T().done.includes(st.id);
    save((t) => { t.running = true; t.step = i; });
    if (st.space !== HERE || (st.dash && !onDash())) return travel(st.space);
    build();
    if (root.hidden) { card.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => (card.style.transition = ''))); }
    root.hidden = false; body.classList.add('tour-on');
    try { st.before && st.before(); } catch (e) { console.error(e); }
    const first = Array.isArray(st.target) ? st.target[0] : st.target;
    // bring the lit part into view, its top under the top bar (again a little later: blocks still rise in and settle)
    const into = () => { const e = first && $(first); if (!e || !scroll || getComputedStyle(e).position === 'fixed' || e.closest('.r16-top')) return; const r = e.getBoundingClientRect();
      if (r.top < 100 || r.top > innerHeight * 0.55) scrollTo({ top: Math.max(0, scrollY + r.top - 130), behavior: STILL ? 'auto' : 'smooth' }); };
    into(); setTimeout(into, 450);
    draw(); wireTry(st);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    setTimeout(() => { const b = $('.tour-next', card); b && b.focus({ preventScroll: true }); }, 60);
  }
  function leaveStop() {
    clearTimeout(autoT); listeners.forEach(([t, f]) => document.removeEventListener(t, f, true)); listeners = [];
    const st = STOPS[cur]; if (st && st.after) { try { st.after(); } catch (e) { /* ok */ } }
  }
  function draw() {
    const st = STOPS[cur], n = STOPS.length, t = T(), nextSt = STOPS[cur + 1], first = cur === 0;
    const label = st.next || (nextSt && nextSt.space !== st.space ? `Next: ${NAME[nextSt.space]}` : 'Next');
    const list = st.list ? `<ol class="tour-list">${ORDER.map((k) => `<li class="${k === HERE ? 'here' : ''}"><img src="${icon(k)}" alt=""><b>${NAME[k]}</b><span>${esc(ASK[k])}</span></li>`).join('')}</ol>` : '';
    const tries = STOPS.filter((x) => x.try), tried = tries.filter((x) => t.done.includes(x.id)).length;
    const score = st.id === 'end' ? `<p class="tour-note">You tried ${tried} of the ${tries.length} things. Every stop is still where it was.</p>` : '';
    card.innerHTML = `<header><span class="tour-n">${first ? `Tour · ${esc(who.brand || 'Vetto')}` : `Tour · ${cur} of ${n - 1}`}</span><button type="button" class="tour-leave" data-leave>${first && !t.started ? 'Not now' : 'Leave the tour'}</button></header>
      <i class="tour-bar" style="--p:${cur / (n - 1)}"></i>
      ${st.space !== 'hub' ? `<span class="tour-eye"><img src="${icon(st.space)}" alt="">${NAME[st.space]} · ${esc(ASK[st.space])}</span>` : ''}
      <h2 id="tour-h">${esc(first && who.me ? `${st.title}, ${String(who.me).split(/\s+/)[0]}` : st.title)}</h2><p>${esc(st.text)}</p>${list}${score}
      ${st.try ? `<div class="tour-try ${doneNow ? 'done' : ''}"><b>${doneNow ? `${svg('keep')}Done` : 'Try it'}</b><span>${esc(st.try[0])}</span></div>` : ''}
      <footer>${cur > 0 ? '<button type="button" class="tour-back">Back</button>' : ''}<button type="button" class="primary tour-next">${esc(label)}${svg('arrow')}</button></footer>`;
    $('.tour-next', card).onclick = next; const bk = $('.tour-back', card); if (bk) bk.onclick = back; $('[data-leave]', card).onclick = () => leave(true);
  }
  function wireTry(st) {
    const tr = st.try && st.try[1]; if (!tr) return;
    const on = (type, f) => { document.addEventListener(type, f, true); listeners.push([type, f]); };
    if (tr.click) on('click', (e) => { if (!card.contains(e.target) && e.target.closest(tr.click)) done(); });
    if (tr.focus) on('focusin', (e) => { if (e.target.closest(tr.focus)) done(); });
  }
  function done() {
    if (doneNow) return; doneNow = true; const st = STOPS[cur]; save((t) => { if (!t.done.includes(st.id)) t.done.push(st.id); });
    const tr = $('.tour-try', card); if (tr) { tr.classList.add('done'); tr.querySelector('b').innerHTML = `${svg('keep')}Done`; }
    if (st.auto) autoT = setTimeout(() => cur === idx(st.id) && next(), STILL ? 300 : 650);
  }
  function next() { save((t) => { t.started = true; }); if (cur >= STOPS.length - 1) return finish(); show(cur + 1); }
  function back() { if (cur > 0) show(cur - 1); }
  function hide() { cancelAnimationFrame(raf); if (root) root.hidden = true; body.classList.remove('tour-on'); }
  function toast(text) {
    if (!window.VettoToast) return;
    const el = document.createElement('div'); el.className = 'flash ok toast'; el.setAttribute('role', 'status');
    el.innerHTML = `<span>${esc(text)}</span> <button type="button" class="link">Back to it</button>`;
    el.querySelector('button').onclick = () => { window.VettoToast.leave(el); show(Math.max(0, cur)); };
    window.VettoToast.put(el); setTimeout(() => el.isConnected && window.VettoToast.leave(el), 6000);
  }
  function leave(say) { leaveStop(); hide(); save((t) => { t.running = false; }); tell({ offered: true });
    if (say) toast('The tour waits in your account menu, top right.'); }
  function finish() { leaveStop(); hide(); save((t) => { t.running = false; t.step = 0; }); tell({ offered: true, finished: true }); }

  // a stop of another space, while you are here: offer the way back to it
  function elsewhere(i) {
    build(); const st = STOPS[i]; root.hidden = false; body.classList.add('tour-on'); cur = i; ring.style.display = 'none'; root.classList.add('free');
    card.innerHTML = `<header><span class="tour-n">Tour · ${i} of ${STOPS.length - 1}</span><button type="button" class="tour-leave" data-leave>Leave the tour</button></header>
      <h2 id="tour-h">The tour is on ${NAME[st.space]}</h2><p>You opened ${NAME[HERE]}. Look around; the tour goes on where you left it.</p>
      <footer><button type="button" class="primary tour-next">Back to the tour${svg('arrow')}</button></footer>`;
    $('.tour-next', card).onclick = () => travel(st.space); $('[data-leave]', card).onclick = () => leave(true);
    veil.setAttribute('d', ''); card.style.transform = `translate(${innerWidth - card.offsetWidth - 24}px, ${innerHeight - card.offsetHeight - 110}px)`;
  }

  // ---------- start: when the page (and the dashboard's blocks, and the opening logo) is ready ----------
  const ready = () => new Promise((go) => { const t0 = Date.now();
    const k = () => ((!$('#r16') || $('#r16 .r16-b')) && !$('.hello')) || Date.now() - t0 > 9000 ? setTimeout(go, 350) : setTimeout(k, 120); k(); });
  const begin = () => { save((x) => { x.running = true; x.step = 0; x.done = []; x.started = true; }); show(0); };
  window.VettoTour = { start: begin, stops: STOPS };
  // "Take the tour" on the Hub itself: no reload needed
  document.addEventListener('click', (e) => { const a = e.target.closest('a[data-tour-start]'); if (!a || !who || HERE !== 'hub' || !onDash()) return; e.preventDefault(); setOpen('.r16-me', false); begin(); });

  fetch('/onboarding/tour.json', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).then(async (w) => {
    if (!w) return; who = w;
    const asked = Q.get('tour') === '1';
    if (asked) { const u = new URL(location.href); u.searchParams.delete('tour'); history.replaceState(history.state, '', u); }
    const t = T();
    if (!asked && !t.running && !(w.offer && HERE === 'hub' && onDash())) return;
    await ready();
    if (asked) return begin();
    if (t.running) { const i = Math.min(STOPS.length - 1, t.step || 0), st = STOPS[i]; if (st.space === HERE) show(i); else elsewhere(i); return; }
    // the first time on the Hub after the onboarding: the tour is offered once, never forced
    tell({ offered: true }); save((x) => { x.started = false; x.done = []; }); show(0);
  }).catch(() => {});
  addEventListener('resize', () => { if (root && !root.hidden && STOPS[cur]) place(null); });
})();
