/* Going from one space to another, and the opening logo (PLAN-ALIVE.md parts 1, 5 and 14; picked by the owner: version
   B of the round 15 space switch, 1 Nov 2026, and the logo only when you come in, 2 Nov 2026).
   - A click on another space in the menu (a link with data-space) plays the switch: a four-point spark opens in the
     middle, turns into an arch filled with the new space's slow fluid (its own colours; the seven for Atlas and the
     hub), its drawing on a glass tile and its name, then the arch opens to the whole screen and the page changes.
   - Right after sign-in (the vetto_hello cookie, set by POST /login for ten minutes), the welcome (/hub, where a
     sign-in lands) plays the opening logo once: the Vetto drawing in liquid glass melts into the word "vetto". A click or 6.5 s ends it.
   With reduced motion, a modifier key, or a library that does not load in time, the link simply opens: nothing waits
   on the motion. Uses public/fx/alive.js (ReactDrops and GSAP, in public/vendor). */
(() => {
  const A = window.VettoAlive;
  if (!A) return;
  const here = document.body.dataset.space || '';
  const NAMES = { hub: 'Hub', core: 'Core', lens: 'Lens', studio: 'Studio', signal: 'Signal', stage: 'Stage', atlas: 'Atlas' };
  const art = (k) => `/static/brand/spaces/${k === 'hub' ? 'vetto' : k}.svg`;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // a colour token as hex, for WebGL: drawn on one pixel and read back (works for oklch too)
  const pen = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
  const hex = (v) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = v; pen.fillRect(0, 0, 1, 1);
    return `#${[...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((x) => x.toString(16).padStart(2, '0')).join('')}`; };
  // the fluid: a space's own ramp (deep, base, light); Atlas and the hub take three of the seven
  const fluidOf = (k) => (k === 'atlas' || k === 'hub'
    ? { baseColor: hex(css('--night')), colorA: hex(css('--v-indigo')), colorB: hex(css('--v-pink')), colorC: hex(css('--v-cyan')) }
    : { baseColor: hex(css(`--space-${k}-4`)), colorA: hex(css(`--space-${k}-2`)), colorB: hex(css(`--space-${k}-1`)), colorC: hex(css(`--space-${k}-3`)) });

  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('too slow')), ms))]);

  async function go(href, k) {
    let gsap;
    try { gsap = await within(A.gsap(), 1200); } catch { location.href = href; return; }
    const W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2;
    const star = (s) => `M${cx},${cy - s} C${cx},${cy - s * 0.18} ${cx + s * 0.18},${cy} ${cx + s},${cy} C${cx + s * 0.18},${cy} ${cx},${cy + s * 0.18} ${cx},${cy + s} C${cx},${cy + s * 0.18} ${cx - s * 0.18},${cy} ${cx - s},${cy} C${cx - s * 0.18},${cy} ${cx},${cy - s * 0.18} ${cx},${cy - s} Z`;
    const arch = (w, h, r) => { const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
      return `M${x0 + r},${y0} L${x1 - r},${y0} A${r},${r} 0 0 0 ${x1},${y0 + r} L${x1},${y1 - r} A${r},${r} 0 0 0 ${x1 - r},${y1} L${x0 + r},${y1} A${r},${r} 0 0 0 ${x0},${y1 - r} L${x0},${y0 + r} A${r},${r} 0 0 0 ${x0 + r},${y0} Z`; };
    const ov = document.createElement('div');
    ov.className = 'portal'; ov.setAttribute('aria-hidden', 'true');
    ov.innerHTML = `<svg width="0" height="0" class="p-defs"><defs><clipPath id="p-clip" clipPathUnits="userSpaceOnUse"><path d="${star(1)}"/></clipPath></defs></svg>
      <div class="p-fill"><div class="p-mat"></div><div class="p-tile"><img src="${art(k)}" alt=""></div><div class="p-name">vetto <em>${NAMES[k]}</em></div></div>`;
    document.body.append(ov);
    const path = ov.querySelector('path'), fill = ov.querySelector('.p-fill'), tile = ov.querySelector('.p-tile'), name = ov.querySelector('.p-name'), fluid = fluidOf(k);
    fill.style.background = fluid.baseColor;   // the deep colour at once, the fluid over it when it is ready
    A.now(ov.querySelector('.p-mat'), 'FluidGlassGradient', { height: H, shape: 'background', ...fluid }).catch(() => {});   // without it, the arch keeps its plain fill
    gsap.fromTo(tile, { rotationX: 22, rotationY: -18 }, { rotationX: -12, rotationY: 16, duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    const big = Math.hypot(W, H) * 1.1;
    gsap.timeline({ defaults: { ease: 'expo.inOut' } })
      .set(fill, { opacity: 1 })
      .fromTo(path, { morphSVG: star(1) }, { morphSVG: star(70), duration: 0.5, ease: 'expo.out' })
      .from(path, { rotation: -90, svgOrigin: `${cx} ${cy}`, duration: 0.5, ease: 'expo.out' }, '<')
      .to(path, { morphSVG: arch(Math.min(260, W * 0.5), Math.min(380, H * 0.6), 52), duration: 0.7 }, '>-0.05')
      .from(tile, { scale: 0.4, opacity: 0, duration: 0.6, ease: 'expo.out' }, '<0.2')
      .from(name, { y: 16, opacity: 0, duration: 0.5, ease: 'expo.out' }, '<0.15')
      .to({}, { duration: 0.3 })
      .to(path, { morphSVG: arch(big * 1.6, big * 1.6, 0), duration: 0.75 })
      .to([tile, name], { opacity: 0, scale: 1.15, duration: 0.35, ease: 'power2.in' }, '<')
      .add(() => { location.href = href; }, '-=0.15');
    // back from the next page with the browser's Back: the old page comes from the cache with the overlay on it
    addEventListener('pageshow', (e) => { if (e.persisted) ov.remove(); }, { once: true });
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-space]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const k = a.dataset.space;
    if (!NAMES[k] || k === here || A.still()) return;
    e.preventDefault();
    go(a.href, k);
  });

  // the opening logo: once, on the welcome (/hub), right after sign-in
  const hello = /(?:^|;\s*)vetto_hello=1/.test(document.cookie);
  if (hello && (window.vettoHere ? window.vettoHere() : location.pathname) === '/hub') {
    document.cookie = 'vetto_hello=; Path=/; Max-Age=0; SameSite=Lax';
    if (A.still()) return;
    const box = document.createElement('div');
    box.className = 'hello'; box.setAttribute('aria-hidden', 'true');
    document.body.append(box);
    let part = null;
    const done = () => { box.classList.add('out'); setTimeout(() => { part?.unmount(); box.remove(); }, 800); };
    box.addEventListener('click', done);
    setTimeout(done, 6500);
    A.now(box, 'LiquidGlassLogo', { logo: art('hub'), text: 'vetto', mark: '', ending: 'wordmark', fontFamily: css('--font-display'), fontWeight: 300,
      theme: 'light', background: hex(css('--paper')), textColor: hex(css('--ink')), tileColor: hex(css('--white')), height: innerHeight })
      .then((h) => { part = h; }).catch(done);
  }
})();
