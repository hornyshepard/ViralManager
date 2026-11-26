/* Add a brand, in place (25 Nov 2026, his asks: In focus's moment; "blur, not the reeded glass, too much glass"; "why a
   page the person never sees?"). "+ Add a brand" in the account menu, or "Finish setting up" beside a brand of yours not
   set up yet, opens that brand's onboarding over the page you are on: the page goes soft and a little darker, then the
   sign-up's glass card comes up in the middle (onboarding.css, "in place"), with the seven Vetto colours drifting
   through its flutes on a slate ground (fx/glass.js; his pick K1, 26 Nov). The steps are public/onboarding.js; the brand is made at its name, and the last step
   opens it. Close (×, Esc) and the page is as it was; a brand already named waits in the menu. Without JavaScript the
   form posts and the onboarding is its own page. */
(() => {
  if (window.vettoAddBrand) return;
  const V = new URL(document.currentScript?.src || location.href).search;
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const SPECTRUM = ['--v-red', '--v-orange', '--v-yellow', '--v-green', '--v-cyan', '--v-indigo', '--v-pink'];
  let open = null;

  const once = (tag, attrs) => new Promise((done, fail) => {
    const sel = tag === 'link' ? `link[href^="${attrs.href.split('?')[0]}"]` : `script[src^="${attrs.src.split('?')[0]}"]`;
    if (document.querySelector(sel)) return done();
    const el = Object.assign(document.createElement(tag), attrs);
    el.onload = () => done(); el.onerror = () => fail(new Error(`${attrs.href || attrs.src} did not load`));
    document.head.append(el);
  });

  // a colour token as a canvas colour (drawn on one pixel and read back, so oklch works everywhere)
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = token => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim() || '#000';
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
    return `${r}, ${g}, ${b}`;
  };
  // a colour the page's CSS works out (a mix, a var) as the browser resolves it on the element
  const resolved = (el, value) => {
    const probe = document.createElement('i');
    probe.style.cssText = `position:absolute;visibility:hidden;color:${value}`;
    el.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  };
  // What the card's glass shows: three soft lights of the Vetto colours on a slate ground (--onb-ground), drifting
  // slowly, each moving on to the next colour every ten seconds. Only the card is drawn (u_cut); the page shows around
  // it, blurred and a little darker.
  function colours(root) {
    const spectrum = SPECTRUM.map(rgb), t0 = performance.now();
    const ground = resolved(root, 'var(--onb-ground)');
    const at = p => spectrum[((Math.floor(p) % spectrum.length) + spectrum.length) % spectrum.length];
    return {
      kind: 'add-brand', keep: false, glass: { u_cut: 1 }, save: () => ({}),
      paint(c, mix) {
        const W = mix.width, H = mix.height, s = STILL ? 0 : (performance.now() - t0) / 1000, p = s / 10;
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = ground; c.fillRect(0, 0, W, H);
        c.globalCompositeOperation = 'screen';
        const light = (x, y, r, k) => {
          const g = c.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, `rgba(${at(p + k)}, 1)`); g.addColorStop(1, `rgba(${at(p + k)}, 0)`);
          c.fillStyle = g; c.fillRect(0, 0, W, H);
        };
        light(W * (0.42 + 0.08 * Math.sin(s / 7)), H * (0.45 + 0.1 * Math.cos(s / 9)), H * 0.55, 0);
        light(W * (0.6 + 0.07 * Math.cos(s / 8)), H * (0.55 + 0.08 * Math.sin(s / 6)), H * 0.5, 1);
        light(W * 0.5, H * (0.3 + 0.1 * Math.sin(s / 11)), H * 0.35, 2);
        c.globalCompositeOperation = 'source-over';
        return true;
      },
    };
  }

  async function show(brandId = null, opener = null) {
    if (open) return;
    const ctl = new AbortController(), title = document.title;
    const root = document.createElement('div');
    root.className = 'onb-page onb-inplace';
    root.id = 'onb-glass';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', brandId ? 'Finish setting up the brand' : 'Add a brand');
    root.innerHTML = `<div class="onb-haze" aria-hidden="true"></div><canvas class="si-bg" aria-hidden="true"></canvas>
      <div class="onb-frame" data-glass><header class="onb-top"><span class="onb-lockup">vetto</span></header>
      <button type="button" class="onb-close" aria-label="Close">${X}</button>
      <div class="onb-side"><div class="onb-card" id="onb-card" aria-live="polite"></div></div></div>`;
    open = { root, ctl, title, opener, glass: null };
    try {
      const [data] = await Promise.all([
        fetch(`/onboarding/brand.json${brandId ? `?brand=${encodeURIComponent(brandId)}` : ''}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
          .then(r => r.json().then(j => { if (!r.ok) throw new Error(j.error || 'The brand could not be opened.'); return j; })),
        once('link', { rel: 'stylesheet', href: `/static/onboarding.css${V}` }),
        once('script', { src: `/static/onboarding.js${V}` }),
      ]);
      // the page under the card cannot be reached while it is open
      [...document.body.children].forEach(el => { if (!el.inert) { el.inert = true; el.dataset.onbInert = '1'; } });
      document.body.append(root);
      root.querySelector('.onb-close').onclick = close;
      root.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close(); } }, { signal: ctl.signal });
      window.vettoOnboarding(data, { signal: ctl.signal });
      void root.offsetWidth;
      root.classList.add('is-open');
      // the glass comes alive once the card has landed (measured then, so the glass and the words match)
      const frame = root.querySelector('.onb-frame');
      const live = () => {
        if (open?.root !== root || open.glass) return;
        import(`/static/fx/glass.js${V}`).then(({ startGlass }) => {
          if (open?.root === root) open.glass = startGlass(root, root.querySelector('.si-bg'), colours(root));
        }).catch(e => console.warn('[add-brand] the glass did not start:', e.message));
        open.glass = open.glass || 'starting';
      };
      if (STILL) live(); else { frame.addEventListener('transitionend', e => { if (e.propertyName === 'transform') live(); }, { signal: ctl.signal }); setTimeout(live, 1200); }
    } catch (e) {
      // the card could not open: a new brand goes the way it goes without JavaScript, its onboarding as a page
      open = null;
      console.warn('[add-brand]', e.message);
      if (!brandId) document.querySelector('form[action="/onboarding/new-brand"]')?.submit();
    }
  }

  function close() {
    if (!open) return;
    const { root, ctl, title, opener, glass } = open;
    open = null;
    ctl.abort();
    if (glass && glass.stop) glass.stop();
    document.title = title;
    document.querySelectorAll('[data-onb-inert]').forEach(el => { el.inert = false; delete el.dataset.onbInert; });
    root.classList.remove('is-open');
    root.classList.add('is-closing');
    setTimeout(() => root.remove(), STILL ? 0 : 450);
    opener?.focus?.({ preventScroll: true });
  }

  // a brand named and then left: the menu learns it now, so it is there to finish without a reload
  document.addEventListener('vetto:brand-made', e => {
    const form = document.querySelector('form[action="/onboarding/new-brand"]');
    if (!form || document.querySelector(`[data-onb-brand="${e.detail.id}"]`)) return;
    // the same row as the account menu draws for it (lib/html.js, accountMenu)
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'me-row'; b.dataset.onbBrand = e.detail.id;
    b.dataset.pic = 'brand'; b.dataset.say = 'Not set up yet: its onboarding opens over this page';
    const n = document.createElement('span'); n.className = 'me-n'; n.textContent = e.detail.name;
    const small = document.createElement('small'); small.className = 'me-here'; small.textContent = 'Finish setting up';
    b.append(n, small);
    form.before(b);
  });

  document.addEventListener('submit', e => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || form.getAttribute('action') !== '/onboarding/new-brand') return;
    e.preventDefault();
    const menu = form.closest('details');
    menu?.removeAttribute('open');
    show(null, menu?.querySelector('summary'));
  });
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-onb-brand]');
    if (!b) return;
    const menu = b.closest('details');
    menu?.removeAttribute('open');
    show(b.dataset.onbBrand, menu?.querySelector('summary'));
  });
  window.vettoAddBrand = { show, close };
})();
