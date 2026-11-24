/* Index, the hidden menu (24 Nov 2026; lib/html.js veilMap and veilSiblings, public/veil.css). The map is a native
   popover and the corner's sibling pages unfold on hover or focus with CSS alone, so both work without this file. It adds:
   - the figures on the rows, the dot where something waits and the line under each verb, from GET /veil.json
     (lib/veil.js), fetched when the mouse reaches the wordmark or the map opens;
   - the verb you point at: it steps forward with its colour dot, the others go pale, its pages glide beside it and slide
     in one after another, a thin line draws from the verb to them, and the word moves its space's way (Understand pulls
     into focus, Make paints, Measure sends a wave, Grow lifts, Start presses);
   - the page you point at: a white highlight slides behind it and a card beside it shows its line and a small picture
     of what is inside, gliding along as you move down the list;
   - keys: ↑ ↓ move, → into the pages, ← back to the verbs, Enter opens, 1–5 jump; typing finds a page;
   - in the corner: a click on the page's name unfolds its siblings, a thin line follows the one under the pointer. */
(() => {
  const pop = document.getElementById('veil');
  if (!pop || typeof pop.showPopover !== 'function') return;
  const root = document.documentElement;
  root.classList.add('veil-js');
  const body = pop.querySelector('.veil-body');
  const side = pop.querySelector('.veil-side');
  const third = pop.querySelector('.veil-third');
  const wire = pop.querySelector('.veil-wire path');
  const verbs = [...pop.querySelectorAll('.veil-verb')];
  const cols = [...pop.querySelectorAll('.veil-col')];
  const here = document.querySelector('.veil-top')?.dataset.verb || verbs[0]?.dataset.verb;
  const opener = document.getElementById('veil-open');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = () => matchMedia('(max-width: 767px)').matches;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const own = u => (typeof window.vettoPath === 'function' ? window.vettoPath(u) : u);
  const rel = (el, to) => { const a = el.getBoundingClientRect(), b = to.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }; };

  // letters, for the wave
  pop.querySelectorAll('.veil-w').forEach(w => {
    const t = w.textContent; w.textContent = '';
    [...t].forEach((c, j) => { const s = document.createElement('span'); s.className = 'ch'; s.style.setProperty('--j', j); s.textContent = c; w.append(s); });
  });
  // a second line, from the page you point at to its card
  const rowWire = wire && document.createElementNS('http://www.w3.org/2000/svg', 'path');
  if (rowWire) { rowWire.setAttribute('class', 'row'); rowWire.setAttribute('pathLength', '1'); wire.after(rowWire); }
  const card = document.createElement('div'); card.className = 'veil-card'; card.setAttribute('aria-hidden', 'true'); third.append(card);
  const found = document.createElement('section'); found.className = 'veil-col veil-found'; found.setAttribute('aria-label', 'Pages found'); side.append(found);
  const typed = document.createElement('div'); typed.className = 'veil-typed'; typed.setAttribute('aria-live', 'polite'); pop.append(typed);

  // ---------------------------------------------------------------- the numbers
  let data = null, loading = null;
  const load = () => loading || (loading = fetch('/veil.json', { headers: { accept: 'application/json' }, credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : null)).then(d => { data = d; fill(); }).catch(() => { data = null; }));
  function fill() {
    if (!data) return;
    pop.querySelectorAll('[data-m]').forEach(el => { el.textContent = data.cards?.[el.dataset.m]?.m || ''; });
    pop.querySelectorAll('.veil-row').forEach(a => a.classList.toggle('flag', Boolean(data.cards?.[a.dataset.href]?.f)));
    pop.querySelectorAll('[data-line]').forEach(el => { const t = data.lines?.[el.dataset.line]; if (t) el.textContent = t; });
    const on = pop.querySelector('.veil-row.on'); if (on) showCard(on, true);
  }

  // ---------------------------------------------------------------- the verb you point at: its pages glide beside it
  let hotK = null, timer = null, q = '', first = null;
  const verbOf = k => verbs.find(v => v.dataset.verb === k);
  const colOf = k => cols.find(c => c.dataset.verb === k);
  function drawWire(v, col) {
    if (!wire || small() || hotK !== v.dataset.verb) return;
    const w = rel(v.querySelector('.veil-w'), body), head = rel(col.querySelector('.veil-rh') || col, body);
    const sx = w.x + w.w + 24, sy = w.y + w.h / 2, ex = head.x - 16, ey = head.y + head.h / 2;
    const mx = (sx + ex) / 2;
    wire.classList.remove('go');
    wire.setAttribute('d', `M${sx},${sy} C${mx},${sy} ${mx},${ey} ${ex},${ey}`);
    void wire.getBoundingClientRect();
    wire.classList.add('go');
  }
  function hot(k, now) {
    clearTimeout(timer);
    const run = () => {
      const v = verbOf(k), col = colOf(k);
      if (!v || !col || hotK === k) return;
      hotK = k;
      verbs.forEach(x => x.classList.toggle('hot', x === v));
      cols.forEach(c => c.classList.toggle('hot', c === col));
      found.classList.remove('hot');
      slide(null); hideCard();
      wire?.classList.remove('go');
      // the place of the pages: level with the verb, kept inside the screen
      const vy = v.offsetTop - side.offsetTop - 24;
      const room = Math.max(0, pop.clientHeight - rel(side, pop).y - col.offsetHeight - 120);
      side.style.setProperty('--y', `${Math.max(0, Math.min(vy, room))}px`);
      setTimeout(() => drawWire(v, col), reduced ? 0 : 560);
      if (!reduced) {
        const w = v.querySelector('.veil-w');
        pop.querySelectorAll('.veil-w.mo').forEach(x => x !== w && x.classList.remove('mo'));
        w.classList.remove('mo'); void w.offsetWidth; w.classList.add('mo');
      }
    };
    now ? run() : (timer = setTimeout(run, 60));   // a short wait, so passing over a verb on the way does not flicker
  }
  verbs.forEach(v => {
    v.addEventListener('mouseenter', () => { if (!q) hot(v.dataset.verb); });
    v.addEventListener('focus', () => { if (!q) hot(v.dataset.verb, true); });
  });

  // ---------------------------------------------------------------- the page you point at: highlight and card
  // the page you point at: it stays, the others go pale (CSS), its arrow shows
  function slide(a) {
    pop.querySelectorAll('.veil-row.on').forEach(x => x !== a && x.classList.remove('on'));
    if (a) a.classList.add('on'); else rowWire?.classList.remove('go');
  }
  // the line from that page to its card: from just after its arrow to the card's title, where the card will stop
  function drawRowWire(a, y) {
    if (!rowWire || small()) return;
    const r = rel(a, body), t = rel(third, body);
    const sx = r.x + r.w + 8, sy = r.y + r.h / 2, ex = t.x - 12, ey = t.y + y + 48;
    const mx = (sx + ex) / 2;
    rowWire.classList.remove('go');
    rowWire.setAttribute('d', `M${sx},${sy} C${mx},${sy} ${mx},${ey} ${ex},${ey}`);
    void rowWire.getBoundingClientRect();
    rowWire.classList.add('go');
  }
  let cardKey = '', cardOff = null;
  function showCard(a, again) {
    const c = data?.cards?.[a.dataset.href];
    if (!c || small()) { hideCard(); return; }
    clearTimeout(cardOff);
    if (again || cardKey !== a.dataset.href) {
      cardKey = a.dataset.href;
      card.style.setProperty('--veil-c', getComputedStyle(a).getPropertyValue('--veil-c'));
      const verb = a.dataset.where || a.closest('.veil-col')?.querySelector('.veil-rh b')?.textContent || '';
      card.innerHTML = `<div class="veil-cbox"><div class="veil-chd"><i class="veil-dot"></i><span>${esc(verb)}</span>${c.m ? `<span>${esc(c.m)}</span>` : ''}</div>
        <div class="veil-ctt">${esc(a.querySelector('.veil-n').textContent)}</div><p class="veil-csm">${esc(c.s || '')}</p>
        <div class="veil-vz">${viz(c.v)}</div><div class="veil-cft"><span>${a.classList.contains('cur') ? 'You are here' : esc(data.asOf ? `As of ${data.asOf}` : '')}</span><span>Open <kbd>Enter</kbd></span></div></div>`;
    }
    const ar = rel(a, third), h = card.offsetHeight || 240;
    const room = pop.clientHeight - (third.getBoundingClientRect().top - pop.getBoundingClientRect().top) - h - 96;
    const y = Math.max(0, Math.min(ar.y - 24, room));
    const fresh = !card.classList.contains('on');
    if (fresh) card.classList.add('jump');
    card.style.transform = `translateY(${y}px)`;
    if (fresh) { void card.offsetWidth; card.classList.remove('jump'); }
    card.classList.add('on');
    if (a.classList.contains('on')) drawRowWire(a, y);
  }
  function hideCard() { clearTimeout(cardOff); cardOff = setTimeout(() => { card.classList.remove('on'); cardKey = ''; rowWire?.classList.remove('go'); }, 140); }
  function bindRows(scope) {
    scope.querySelectorAll('.veil-row').forEach(a => {
      const enter = () => { slide(a); showCard(a, false); };
      a.addEventListener('mouseenter', enter); a.addEventListener('focus', enter);
    });
  }
  bindRows(pop);
  side.addEventListener('mouseleave', () => { slide(null); hideCard(); });

  // the small picture of a page, from lib/veil.js: [kind, ...]
  function viz(v) {
    if (!Array.isArray(v)) return '';
    const [kind, a, b, c] = v;
    const bars = vals => { const max = Math.max(1, ...vals); return `<span class="vz-bars">${vals.map((x, k) => `<i style="--k:${k};height:${Math.round((x / max) * 100)}%"></i>`).join('')}</span>`; };
    switch (kind) {
      case 'kpi': return `<div class="vz-kpi"><div class="big">${esc(a)}<small>${esc(b)}</small></div>${Array.isArray(c) && c.some(Boolean) ? bars(c.slice(-12)) : ''}</div>`;
      case 'bars': return a.some(Boolean) ? bars(a) : '';
      case 'thumbs': return `<div class="vz-thumbs">${a.map((u, k) => `<img src="${esc(own(u))}" alt="" loading="lazy" decoding="async" style="--k:${k}">`).join('')}</div>`;
      case 'chips': return `<div class="vz-chips">${a.map((t, k) => `<span style="--k:${k}">${esc(t)}</span>`).join('')}</div>`;
      case 'list': return `<div class="vz-list">${a.map(([x, y], k) => `<div style="--k:${k}"><span>${esc(x)}</span><span>${esc(y)}</span></div>`).join('')}</div>`;
      case 'prog': return `<div class="vz-prog">${a.map(([x, p], k) => `<div style="--k:${k};--p:${Math.max(0, Math.min(100, Number(p) || 0))}%"><span>${esc(x)}</span><b>${esc(p)}%</b><em></em></div>`).join('')}</div>`;
      case 'people': return `<div class="vz-people">${a.map(([u, n, s], k) => `<div style="--k:${k}"><img src="${esc(own(u))}" alt="" loading="lazy" decoding="async"><span>${esc(n)}<small>${esc(s)}</small></span></div>`).join('')}</div>`;
      case 'text': return `<div class="vz-text">${a.map((t, k) => `<p style="--k:${k}">${esc(t)}</p>`).join('')}</div>`;
      case 'line': {
        const vals = a.map(Number).filter(Number.isFinite); if (vals.length < 2) return '';
        const max = Math.max(1, ...vals), W = 280, H = 84;
        const pts = vals.map((x, i) => [Math.round((i * W) / (vals.length - 1)), Math.round(H - (x / max) * (H - 8))]);
        const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' '), e = pts[pts.length - 1];
        return `<div class="vz-line"><svg viewBox="0 0 280 88" preserveAspectRatio="none" aria-hidden="true"><line class="gd" x1="0" y1="87" x2="280" y2="87"/><path class="ar" d="${d} L280,88 L0,88 Z"/><path class="ln" pathLength="1" d="${d}"/><circle class="ed" cx="${e[0]}" cy="${e[1]}" r="4"/></svg></div>`;
      }
    }
    return '';
  }

  // ---------------------------------------------------------------- typing finds a page: the pages found, in the middle
  function find() {
    body.classList.toggle('typing', Boolean(q));
    slide(null); first = null;
    if (!q) {
      found.classList.remove('hot'); found.textContent = '';
      verbs.forEach(v => v.classList.remove('miss'));
      typed.classList.remove('on'); typed.textContent = '';
      if (pop.matches(':popover-open')) { hotK = null; hot(here, true); }
      return;
    }
    const hits = [];
    cols.forEach(c => c.querySelectorAll('.veil-row').forEach(a => {
      const name = a.querySelector('.veil-n').textContent.toLowerCase(), verb = c.querySelector('.veil-rh b').textContent;
      if (name.includes(q) || verb.toLowerCase().startsWith(q)) hits.push([a, verb]);
    }));
    const ks = new Set(hits.map(([a]) => a.closest('.veil-col').dataset.verb));
    verbs.forEach(v => { v.classList.remove('hot'); v.classList.toggle('miss', !ks.has(v.dataset.verb)); });
    cols.forEach(c => c.classList.remove('hot'));
    hotK = '?'; wire?.classList.remove('go');
    found.innerHTML = `<p class="veil-rh" style="--j:0"><b>${hits.length ? `${hits.length} ${hits.length === 1 ? 'page' : 'pages'}` : 'Nothing yet'}</b></p><nav class="veil-rows" aria-label="Pages found"></nav>`;
    const nav = found.querySelector('nav');
    hits.slice(0, 8).forEach(([a, verb], j) => {
      const b = a.cloneNode(true);
      b.classList.remove('cur', 'on'); b.removeAttribute('aria-current'); b.querySelector('.veil-here')?.remove();
      b.style.setProperty('--j', j + 1);
      b.style.setProperty('--veil-c', getComputedStyle(a).getPropertyValue('--veil-c'));
      b.dataset.where = verb;
      const where = document.createElement('small'); where.className = 'veil-where'; where.textContent = verb;
      b.querySelector('.veil-n').after(where);
      nav.append(b);
    });
    bindRows(found);
    side.style.setProperty('--y', '0px');
    found.classList.remove('hot'); void found.offsetWidth; found.classList.add('hot');
    first = nav.querySelector('.veil-row');
    if (first) { slide(first); showCard(first); } else hideCard();
    typed.classList.add('on');
    typed.innerHTML = `<b>${esc(q)}</b><span>${first ? '<kbd>Enter</kbd> opens' : 'Nothing by that name'} · <kbd>Esc</kbd> closes</span>`;
  }

  // ---------------------------------------------------------------- keys
  pop.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.length === 1 && (/[a-z]/i.test(e.key) || (q && /[0-9 ]/.test(e.key)))) { e.preventDefault(); q = (q + e.key.toLowerCase()).slice(0, 24); find(); return; }
    if (e.key === 'Backspace' && q) { e.preventDefault(); q = q.slice(0, -1); find(); return; }
    if (e.key === 'Enter' && q && first) { e.preventDefault(); first.click(); return; }
    if (!q && /^[1-5]$/.test(e.key)) { verbs[Number(e.key) - 1]?.focus(); return; }
    const inStack = document.activeElement?.classList.contains('veil-verb');
    const col = q ? found : colOf(hotK);
    const list = inStack ? verbs : [...(col?.querySelectorAll('.veil-row') || [])];
    const i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus(); }
    else if (e.key === 'ArrowRight' && inStack) { e.preventDefault(); col?.querySelector('.veil-row')?.focus(); }
    else if (e.key === 'ArrowLeft' && !inStack) { e.preventDefault(); verbOf(hotK)?.focus(); }
  });

  // ---------------------------------------------------------------- open and close
  pop.addEventListener('toggle', e => {
    if (e.newState === 'open') {
      root.classList.add('veil-on'); root.classList.remove('veil-peek');
      q = ''; load();
      hotK = null; hot(here, true);
      setTimeout(() => { const c = colOf(here); (c?.querySelector('.veil-row.cur') || verbOf(here))?.focus({ preventScroll: true }); }, reduced ? 0 : 420);
    } else {
      root.classList.remove('veil-on');
      q = ''; find(); slide(null); card.classList.remove('on'); wire?.classList.remove('go');
      opener?.focus({ preventScroll: true });
    }
  });
  if (opener) {
    opener.addEventListener('mouseenter', () => { if (!pop.matches(':popover-open')) root.classList.add('veil-peek'); load(); });
    opener.addEventListener('mouseleave', () => root.classList.remove('veil-peek'));
    opener.addEventListener('focus', load, { once: true });
  }
  // a page in another space plays the space switch (public/fx/portal.js): the map, in the top layer, closes first so
  // the switch is seen; the same space just opens the page
  pop.addEventListener('click', e => {
    const a = e.target.closest?.('a[data-space]');
    if (a && a.dataset.space !== document.body.dataset.space && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) pop.hidePopover();
  }, true);
  // the search opens over the map: the map closes first
  document.addEventListener('click', e => { if (e.target.closest?.('[data-cmdk]') && pop.matches(':popover-open')) pop.hidePopover(); }, true);
  // once the page scrolls, the corner and the buttons get their own glass
  const scrolled = () => root.classList.toggle('veil-scrolled', scrollY > 8);
  addEventListener('scroll', scrolled, { passive: true }); scrolled();

  // ---------------------------------------------------------------- the corner: the page's siblings
  const sibs = document.getElementById('veil-sibs');
  if (sibs) {
    const btn = sibs.querySelector('.veil-curtab'), line = sibs.querySelector('.veil-sl'), links = [...sibs.querySelectorAll('.veil-s')];
    const set = on => { sibs.classList.toggle('out', on); btn.setAttribute('aria-expanded', on ? 'true' : 'false'); if (!on) line.classList.remove('on'); };
    const under = a => { const r = rel(a, sibs); line.style.width = `${Math.max(0, r.w - 16)}px`; line.style.transform = `translateX(${r.x + 8}px)`; line.classList.add('on'); };
    let t = null;
    sibs.addEventListener('mouseenter', () => { clearTimeout(t); set(true); });
    sibs.addEventListener('mouseleave', () => { t = setTimeout(() => set(false), 300); });
    btn.addEventListener('click', () => set(!sibs.classList.contains('out')));
    links.forEach(a => { a.addEventListener('mouseenter', () => under(a)); a.addEventListener('focus', () => { set(true); under(a); }); });
    sibs.addEventListener('focusout', e => { if (!sibs.contains(e.relatedTarget)) set(false); });
    sibs.addEventListener('keydown', e => {
      if (e.key === 'Escape') { set(false); btn.focus(); return; }
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const all = [btn, ...links], i = all.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault(); set(true);
      all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))].focus();
    });
  }
})();
