// Vetto effects: the morphing preview of the places, the kinetic headings and the liquid-metal buttons.
// Every page works without this file: it only enhances what the server already rendered.
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// ---------------------------------------------------------------- nav: hover previews in one container that morphs between places (after the Halden nav)
// Mouse only, and only a shortcut: a click on a place still opens its page. Touch never sees it. From the keyboard,
// ArrowDown on a place opens its preview and moves into it; Escape goes back to the place (Enter keeps opening the page).
// The container (#dd, previews() in lib/html.js) sits under the bar as a fixed layer, so the page never moves.
(() => {
  const header = document.getElementById('header'), nav = header?.querySelector('.topnav'), dd = document.getElementById('dd');
  if (!header || !nav || !dd) return;
  const LEAD = 20 - 16; // lines a row's words up with the place's icon: 8 px panel + 12 px row padding, against the link's 16 px
  const links = [...nav.querySelectorAll('.nav-link')];
  const triggers = links.filter(l => l.dataset.menu);
  const panels = Object.fromEntries([...dd.querySelectorAll('.dd-panel')].map(p => [p.dataset.panel, p]));
  const order = id => links.findIndex(l => l.dataset.menu === id);
  const inside = el => !!el && (nav.contains(el) || dd.contains(el));
  let current = null, closeTimer = 0, openTimer = 0;
  // The live glow (fx/glow.js) is fetched on the first approach to the bar, and a panel's tiles only when that panel is
  // about to open (.seen, style.css): never with the page. The glow only with a
  // wide screen and without reduced motion or transparency; otherwise the panels keep their still pictures.
  const still = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (max-width: 1023px)');
  let glow = null, glowing = null;
  const slot = id => (id && !still.matches ? panels[id]?.querySelector('[data-glow]') : null);
  const seedOf = id => { const row = panels[id]?.querySelector('.d-item.is-active'); return order(id) * 2.3 + (row ? Number(row.dataset.img || 0) * 1.6 : 0); };
  const ready = () => {
    dd.classList.add('ready');
    if (glowing || still.matches) return;
    // the shader is compiled when the browser is idle, so the first panel opens on time
    const idle = cb => (window.requestIdleCallback ? requestIdleCallback(cb, { timeout: 400 }) : setTimeout(cb, 120));
    glowing = import(`./fx/glow.js${new URL(import.meta.url).search}`).then(m => idle(() => {
      try { glow = m.createGlow(); } catch { glow = null; }
      if (glow && current) { glow.setSeed(seedOf(current)); glow.mount(slot(current)); }
    })).catch(() => { glow = null; });
  };
  still.addEventListener?.('change', () => { if (still.matches) glow?.mount(null); else if (current) glow?.mount(slot(current)); });

  function place(id) {
    const p = panels[id], w = p.offsetWidth, h = p.offsetHeight;
    const tr = triggers.find(t => t.dataset.menu === id).getBoundingClientRect(), hr = header.getBoundingClientRect();
    const x = Math.round(Math.min(Math.max(tr.left - LEAD, hr.left + 12), hr.right - w - 12)); // whole pixels: no soft seam where the art starts
    dd.style.setProperty('--x', `${x}px`); dd.style.setProperty('--w', `${w}px`); dd.style.setProperty('--h', `${h}px`);
  }

  function open(id) {
    clearTimeout(closeTimer);
    if (id === current) return;
    ready();
    const next = panels[id];
    next.classList.add('seen');
    if (!current) {
      // First open: appear in place (scale .97 → 1, fade, un-blur); position and size do not animate.
      dd.classList.add('instant', 'snap');
      Object.values(panels).forEach(p => { p.classList.add('snap'); delete p.dataset.state; });
      place(id);
      void dd.offsetWidth;
      dd.classList.remove('snap');
      Object.values(panels).forEach(p => p.classList.remove('snap'));
      dd.classList.add('open');
      requestAnimationFrame(() => dd.classList.remove('instant'));
    } else {
      // Switch: the container morphs, the content slides in the direction of travel with a blur crossfade.
      const dir = order(id) > order(current) ? 1 : -1;
      panels[current].dataset.state = dir > 0 ? 'exit-left' : 'exit-right';
      next.classList.add('snap');
      next.dataset.state = dir > 0 ? 'exit-right' : 'exit-left';
      void next.offsetWidth;
      next.classList.remove('snap');
      place(id);
    }
    next.dataset.state = 'active';
    triggers.forEach(t => t.setAttribute('aria-expanded', String(t.dataset.menu === id)));
    current = id;
    glow?.setSeed(seedOf(id));
    glow?.mount(slot(id));
  }

  function close() {
    clearTimeout(openTimer);
    dd.classList.remove('open');
    if (current) delete panels[current].dataset.state;
    triggers.forEach(t => t.setAttribute('aria-expanded', 'false'));
    current = null;
    glow?.mount(null); // nothing runs while the menu is closed
  }
  const scheduleClose = (ms = 140) => { clearTimeout(closeTimer); closeTimer = setTimeout(close, ms); };
  triggers.forEach(t => t.setAttribute('aria-expanded', 'false'));

  triggers.forEach(t => {
    // A short wait before the first open, so a pointer that only crosses the bar does not flash a panel. Switching is instant.
    t.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'mouse') return;
      ready();
      panels[t.dataset.menu]?.classList.add('seen'); // its tiles start loading during the short wait before it opens
      clearTimeout(openTimer);
      openTimer = setTimeout(() => open(t.dataset.menu), current ? 0 : 70);
    });
    t.addEventListener('pointerleave', () => clearTimeout(openTimer));
    // the keyboard: ArrowDown opens the preview and moves to its first page
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown') return;
      e.preventDefault();
      open(t.dataset.menu);
      panels[t.dataset.menu].querySelector('.d-item')?.focus();
    });
  });
  // Places without pages to preview (Now) close the panel, so it never points at the wrong link.
  links.filter(l => !l.dataset.menu).forEach(l => l.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(openTimer); scheduleClose(60); } }));
  [nav, dd].forEach(el => {
    el.addEventListener('pointerenter', () => clearTimeout(closeTimer));
    el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !inside(e.relatedTarget)) scheduleClose(); });
    el.addEventListener('focusout', e => { if (current && !inside(e.relatedTarget)) scheduleClose(0); });
  });
  // inside a preview: up and down move between its pages; Escape goes back to the place
  dd.addEventListener('keydown', e => {
    if (!current) return;
    const items = [...panels[current].querySelectorAll('.d-item')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === 'Escape') {
      const t = triggers.find(x => x.dataset.menu === current);
      close(); t?.focus();
    }
  });
  document.addEventListener('pointerdown', e => { if (current && !dd.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && current) close(); });
  addEventListener('resize', () => { if (current) place(current); });
  addEventListener('pageshow', close); // coming back with the Back button must not find it still open

  // Radar and Ideas rows: hovering a row (or reaching it with the keyboard) crossfades the art to its own piece.
  dd.querySelectorAll('.p-media').forEach(p => {
    const rows = [...p.querySelectorAll('.d-item')], arts = [...p.querySelectorAll('.d-media i')];
    const pick = row => {
      rows.forEach(r => r.classList.toggle('is-active', r === row));
      arts.forEach(a => a.classList.toggle('is-active', a.dataset.img === row.dataset.img));
      if (current && panels[current] === p) glow?.setSeed(seedOf(current)); // the light drifts to this row's own composition
    };
    rows.forEach(r => { r.addEventListener('pointerenter', () => pick(r)); r.addEventListener('focus', () => pick(r)); });
  });
})();

// ---------------------------------------------------------------- kinetic text reveal: characters, centre wave
// After componentry's KineticTextReveal ("Character Center Wave": splitBy characters, stagger .06 s, staggerFrom centre, distance 16px).
// Letters are graphemes (Intl.Segmenter); spaces are not animated and take no index, so delay = |(N - 1) / 2 - i| × .06 s.
// The text stays readable for screen readers (a hidden copy); the split letters are aria-hidden.
// Statements ([data-kinetic]) play; data-kinetic="once" plays once per session. Page titles never animate.
(() => {
  const STAGGER = 0.06;
  const SPREAD_MAX = 0.6; // long titles: the wave from the centre to the edges stays within .6 s
  const seen = (() => { try { return JSON.parse(sessionStorage.getItem('vetto-kt') || '[]'); } catch { return []; } })();
  const remember = key => { try { sessionStorage.setItem('vetto-kt', JSON.stringify([...new Set([...seen, key])].slice(-60))); } catch {} };
  const graphemes = text => (Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(s => s.segment) : [...text]);

  function split(el) {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    if (!text) return;
    const parts = graphemes(text);
    const total = parts.filter(p => p.trim()).length;
    const centre = (total - 1) / 2;
    const step = Math.min(STAGGER, SPREAD_MAX / Math.max(1, centre));
    const sr = document.createElement('span');
    sr.className = 'sr-only'; sr.textContent = text;
    const vis = document.createElement('span');
    vis.setAttribute('aria-hidden', 'true');
    let i = 0, word = null;
    for (const ch of parts) {
      if (!ch.trim()) { vis.append(ch); word = null; continue; }
      if (!word) { word = document.createElement('span'); word.className = 'kt-w'; vis.append(word); }
      const mask = document.createElement('span'), c = document.createElement('span');
      mask.className = 'kt-m'; c.className = 'kt-c'; c.textContent = ch;
      c.style.setProperty('--d', `${(Math.abs(centre - i) * step).toFixed(3)}s`);
      mask.append(c); word.append(mask);
      i++;
    }
    el.replaceChildren(sr, vis);
  }

  // Only statements move (the login, the landing, the Home line once per session); working pages' titles stay still.
  const titles = [...document.querySelectorAll('[data-kinetic]')].filter(el => {
    if (el.dataset.kinetic !== 'once') return true;
    if (seen.includes('statement:' + location.pathname)) return false;
    remember('statement:' + location.pathname); return true;
  });
  titles.forEach(split);
})();

// ---------------------------------------------------------------- primary buttons: a light pill with the brand ring (Spectrum)
// After LiquidMetalButton (React), recoloured for Vetto: a 2px ring of the seven gradient colours (Paper Shaders' meshGradient).
// The ring is still at rest and moves only under the pointer and on press: an idle loop would read as "working".
// At rest the ring is plain CSS, painted with the page, so nothing changes while a page loads.
// The shader mounts on the first hover or focus and fades in over it; without WebGL the CSS ring stays.
// The ring's spans are made here (data-fx: a live update leaves them alone); a button a live update brings in gets them too.
(async () => {
  const SEL = 'button.primary, a.button.primary';
  const HOVER = 1.2, PRESS = 2.4;
  const MAX_LIVE = 8; // browsers cap live WebGL contexts (~16); the rest keep the CSS ring
  const live = new Map();
  let gl = null; // { ShaderMount, mesh, uniforms } once the shader has loaded
  const mount = b => {
    if (!gl || live.has(b)) return;
    // inside a space the main action wears the space's own ring (style.css, "every page of a space"), not the Spectrum
    if (b.closest('body[data-space]:not([data-space="hub"])')) return;
    for (const [k, v] of live) if (!k.isConnected) { try { v.dispose?.(); } catch { /* gone */ } live.delete(k); }
    if (live.size >= MAX_LIVE) return;
    const lm = b.querySelector(':scope > .lm');
    if (!lm) return;
    try { live.set(b, new gl.ShaderMount(lm, gl.mesh, gl.uniforms, undefined, 0, 5000, 2)); } catch { return; }
    requestAnimationFrame(() => requestAnimationFrame(() => lm.classList.add('on'))); // after its first frame is drawn
  };
  const setup = b => {
    if (b.querySelector(':scope > .lm')) return;
    b.insertAdjacentHTML('afterbegin', '<span class="lm" aria-hidden="true" data-fx></span><span class="rp" aria-hidden="true" data-fx></span>');
    b.addEventListener('pointerdown', e => {
      if (reduce.matches) return;
      const r = b.getBoundingClientRect(), s = document.createElement('span');
      s.className = 'ripple'; s.style.left = `${e.clientX - r.left}px`; s.style.top = `${e.clientY - r.top}px`;
      b.querySelector(':scope > .rp')?.append(s); setTimeout(() => s.remove(), 600);
    });
    const set = v => { mount(b); live.get(b)?.setSpeed(reduce.matches ? 0 : v); };
    b.addEventListener('pointerenter', () => set(HOVER));
    b.addEventListener('pointerleave', () => set(0));
    b.addEventListener('focus', () => set(HOVER));
    b.addEventListener('blur', () => set(0));
    b.addEventListener('click', () => { set(PRESS); setTimeout(() => set(b.matches(':hover') ? HOVER : 0), 300); });
  };
  document.querySelectorAll(SEL).forEach(setup);
  window.VettoSwap?.added(roots => window.VettoSwap.each(roots, SEL, setup));
  if (!document.querySelector(SEL) && !window.VettoSwap) return;

  try {
    const [{ ShaderMount }, { meshGradientFragmentShader: mesh }, { getShaderColorFromString: getColor }] = await Promise.all([
      import('/static/vendor/shaders/shader-mount.js'), import('/static/vendor/shaders/shaders/mesh-gradient.js'),
      import('/static/vendor/shaders/get-shader-color-from-string.js'),
    ]);
    const COLORS = ['#FC1D1D', '#FEA048', '#FCDB1D', '#1DFC72', '#3CE2FF', '#421DFC', '#FE48B7'].map(getColor);
    gl = { ShaderMount, mesh, uniforms: { u_fit: 0, u_scale: 1, u_rotation: 0, u_offsetX: 0, u_offsetY: 0, u_originX: 0.5, u_originY: 0.5, u_worldWidth: 0, u_worldHeight: 0,
      u_colors: COLORS, u_colorsCount: COLORS.length, u_distortion: 0.8, u_swirl: 0.35, u_grainMixer: 0, u_grainOverlay: 0 } };
  } catch { /* the CSS ring stays */ }
})();

// ---------------------------------------------------------------- spell-ui behaviours, ported (github.com/xxtomm/spell-ui, MIT)
(() => {
  const svg = (cls, inner, box = '0 0 24 24') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${inner}</svg>`;

  // flow-button (shown on the design page only: in the app a moving outline reads as loading). Measured once and on resize.
  const ro = new ResizeObserver(entries => entries.forEach(({ target: b }) => {
    const w = b.offsetWidth, h = b.offsetHeight, r = Math.min(h / 2, parseFloat(getComputedStyle(b).borderTopLeftRadius) || 0);
    const line = b.querySelector(':scope > .flow-line');
    line.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const rect = line.firstElementChild;
    Object.entries({ x: .5, y: .5, width: w - 1, height: h - 1, rx: r, ry: r }).forEach(([k, v]) => rect.setAttribute(k, v));
  }));
  document.querySelectorAll('.flow-demo').forEach(b => {
    if (b.closest('.swipe-buttons, .scores, .auth-card') || b.querySelector(':scope > .flow-line')) return;
    b.classList.add('flow');
    b.insertAdjacentHTML('beforeend', '<svg class="flow-line" preserveAspectRatio="none" aria-hidden="true" data-fx><rect/></svg>');
    ro.observe(b);
  });

  // copy-button: rendered by the server next to every read-only copy field (copyField in lib/html.js). Listened for on
  // the page, so a field a live update brings in (public/fx/swap.js) copies too.
  document.addEventListener('click', async e => {
    const btn = e.target.closest?.('.copy-wrap > .copy-btn');
    const field = btn?.parentElement.querySelector('.copy');
    if (!field) return;
    try { await navigator.clipboard.writeText(field.value); } catch { field.select(); document.execCommand?.('copy'); }
    btn.classList.add('done'); btn.setAttribute('aria-label', 'Copied');
    clearTimeout(btn.copyTimer); btn.copyTimer = setTimeout(() => { btn.classList.remove('done'); btn.setAttribute('aria-label', 'Copy'); }, 1500);
  });

  // The shapes these effects give the server's HTML. A live update (public/fx/swap.js) gives a fetched page the same
  // shapes before it is merged, so nothing flickers: the ticks keep their box, a "…" line keeps its shimmer.
  const shape = root => {
    // animated-checkbox: the tick draws itself.
    root.querySelectorAll('label.check input[type=checkbox], .todo input[type=checkbox], .ck-demo').forEach(input => {
      if (input.parentElement.classList.contains('ck')) return;
      const box = input.ownerDocument.createElement('span');
      box.className = 'ck';
      input.replaceWith(box); box.append(input);
      box.insertAdjacentHTML('beforeend', svg('', '<path pathLength="1" d="M 0 4.5 L 3.182 8 L 10 0" transform="translate(5 6)"/>', '0 0 20 20'));
    });
    // shimmer-text, only where a page asks for it (data-shimmer, the design page). It no longer runs on every "…" line:
    // a page with ten pending rows was ten sweeping lines. The one loop for "working" is the breathing dot (8 Oct 2026).
    root.querySelectorAll('[data-shimmer]').forEach(el => {
      if (el.children.length || !/…\s*$/.test(el.textContent)) return;
      el.classList.add('shimmer');
    });
  };
  if (window.VettoSwap) window.VettoSwap.prepare(shape); else shape(document);

  // The avatar: the initial on a neutral disc (Option B). The account's avatar is rendered by the server (avatar in
  // lib/html.js); this is for the design page's examples.
  document.querySelectorAll('[data-avatar]').forEach(el => {
    const name = el.dataset.avatar || el.textContent.trim();
    const a = document.createElement('span');
    a.className = 'avatar-g'; a.setAttribute('aria-hidden', 'true'); a.setAttribute('data-fx', '');
    a.textContent = [...name.trim()][0]?.toUpperCase() || '?';
    el.before(a);
  });

  // special-text: scramble, then decode (two phases at `speed` ms a step), when it scrolls into view.
  const GLYPHS = '_!X$0-+*#';
  const rand = prev => { let c; do { c = GLYPHS[Math.floor(Math.random() * GLYPHS.length)]; } while (c === prev); return c; };
  const scramble = el => {
    const text = el.dataset.text || el.textContent, speed = Number(el.dataset.scramble) || 20;
    el.dataset.text = text; el.setAttribute('aria-label', text);
    let phase = 1, step = 0;
    const id = setInterval(() => {
      const out = [];
      if (phase === 1) {
        const len = Math.min(step + 1, text.length);
        for (let i = 0; i < len; i++) out.push(rand(out[i - 1]));
        for (let i = len; i < text.length; i++) out.push(' ');
        if (++step >= text.length * 2) { phase = 2; step = 0; }
      } else {
        const shown = Math.floor(step / 2);
        for (let i = 0; i < shown && i < text.length; i++) out.push(text[i]);
        if (shown < text.length) out.push(step % 2 ? rand() : '_');
        for (let i = out.length; i < text.length; i++) out.push(rand());
        if (++step >= text.length * 2) { clearInterval(id); el.textContent = text; return; }
      }
      el.textContent = out.join('');
    }, speed);
  };

  // words-stagger: per word, .1 s apart.
  document.querySelectorAll('[data-words]').forEach(el => {
    const words = el.textContent.trim().split(/\s+/);
    el.setAttribute('aria-label', el.textContent.trim());
    el.innerHTML = words.map((w, i) => `<span class="ws-w" aria-hidden="true" style="--d:${(i * 0.1).toFixed(2)}s">${w.replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'))}</span>`).join(' ');
  });

  // Things that start when they scroll into view: scramble, highlight.
  const io = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    io.unobserve(target);
    if (target.matches('[data-scramble]') && !reduce.matches) scramble(target);
    if (target.matches('.hl')) target.classList.add('in');
  }), { rootMargin: '-60px 0px' });
  document.querySelectorAll('[data-scramble], .hl').forEach(el => io.observe(el));

  // "Play again" on the design page: CSS animations restart on a fresh copy of the element.
  document.querySelectorAll('[data-replay]').forEach(btn => btn.addEventListener('click', () => {
    const scope = btn.closest('.card') || document;
    scope.querySelectorAll('[data-kinetic], [data-words]').forEach(el => el.replaceWith(el.cloneNode(true)));
    scope.querySelectorAll('.hl').forEach(el => { el.classList.remove('in'); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in'))); });
    if (!reduce.matches) scope.querySelectorAll('[data-scramble]').forEach(scramble);
  }));

  // What binds to an element: run on the page, then on what a live update adds (public/fx/swap.js).
  const grow = t => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
  const bind = root => {
    // Clamped paragraphs (a long hypothesis) open on click.
    root.querySelectorAll('.clamp').forEach(el => {
      if (el.clampBound) return;
      el.clampBound = true;
      if (el.scrollHeight <= el.clientHeight + 2) { el.style.cursor = 'auto'; return; }
      el.title = 'Show all'; el.addEventListener('click', () => el.classList.toggle('open'));
    });
    // Document textareas grow with their text. Browsers with field-sizing size them in CSS from the first frame.
    if (!CSS.supports('field-sizing', 'content')) root.querySelectorAll('.doc textarea').forEach(t => { if (t.growBound) return; t.growBound = true; grow(t); t.addEventListener('input', () => grow(t)); });
    // A form with data-dirty shows its save bar once something changes.
    root.querySelectorAll('form[data-dirty]').forEach(f => { if (f.dirtyBound) return; f.dirtyBound = true; f.addEventListener('input', () => f.classList.add('dirty'), { once: true }); });
    // Filters apply as soon as they change (the Apply button stays for a page without JS).
    root.querySelectorAll('form[data-auto]').forEach(f => { if (f.autoBound) return; f.autoBound = true; f.addEventListener('change', () => f.requestSubmit()); });
  };
  bind(document);
  window.VettoSwap?.added(roots => roots.forEach(r => bind(r.parentElement || r)));

  // kbd: a chip shows as pressed while its key is held.
  const keys = [...document.querySelectorAll('kbd[data-key]')];
  if (keys.length) {
    const set = (e, on) => keys.filter(k => k.dataset.key.toLowerCase() === e.key.toLowerCase()).forEach(k => k.classList.toggle('on', on));
    addEventListener('keydown', e => set(e, true));
    addEventListener('keyup', e => set(e, false));
  }
})();

// ---------------------------------------------------------------- landing (after open-design.ai): reveals, the glass bar, the statement that fills as you scroll
(() => {
  const land = document.body.classList.contains('landing');
  if (!land) return;
  const bar = document.querySelector('.l-nav');
  const onScroll = () => bar?.classList.toggle('condensed', scrollY > 24);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const io = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    if (isIntersecting) { target.dataset.revealed = 'true'; io.unobserve(target); }
  }), { rootMargin: '0px 0px -12% 0px' });
  document.querySelectorAll('[data-reveal]').forEach(el => io.observe(el));

  // The statement: each character goes from faint to ink as it passes the middle of the screen, with a brand colour in between.
  const fill = document.querySelector('[data-fill]');
  if (fill && !reduce.matches) {
    const text = fill.textContent.trim();
    fill.setAttribute('aria-label', text);
    const SPECTRUM = ['--v-red', '--v-orange', '--v-yellow', '--v-green', '--v-cyan', '--v-indigo', '--v-pink'];
    fill.innerHTML = text.split(/(\s+)/).map(w => (/^\s+$/.test(w) ? w : `<span class="f-w" aria-hidden="true">${[...w].map(c => `<span class="f-c">${c.replace(/[<&]/g, x => (x === '<' ? '&lt;' : '&amp;'))}</span>`).join('')}</span>`)).join('');
    const chars = [...fill.querySelectorAll('.f-c')];
    chars.forEach((c, i) => c.style.setProperty('--hi', `var(${SPECTRUM[i % 7]})`));
    let raf = 0;
    const paint = () => {
      raf = 0;
      const r = fill.getBoundingClientRect(), vh = innerHeight;
      const p = Math.min(1, Math.max(0, (vh * 0.78 - r.top) / (r.height + vh * 0.35)));
      const lit = p * chars.length;
      chars.forEach((c, i) => { c.dataset.s = i < lit - 6 ? 'on' : i < lit ? 'hi' : ''; });
    };
    addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
    paint();
  }
})();
