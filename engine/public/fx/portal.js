/* Going from one space to another, and the opening logo (PLAN-ALIVE.md parts 1, 5 and 14).
   - The space switch, "Hill" (picked by Dumitru on 24 Nov 2026 from the vetto-horizon demo, after annnimate's Gradient
     Reveal): a click on another space (a link with data-space) raises a soft dark hill with a halo in the new space's
     colours; it swells until its core fills the screen. On the dark, the space's drawing paints itself in watercolour
     (public/fx/watercolour.js: the ink first, then the wash flooding to the centre; light ink, no paper behind it), and
     "vetto" + the space's name come in letter by letter. Then the page changes; on the new page the dark sinks back to
     the top. No description of the space, no colour on the name.
     The hill is drawn by hazeglow (public/vendor/hazeglow, MIT) straight onto one canvas: its "blob" shape, colours
     ramped in Oklab, an organic warp, grain and a slow drift; GSAP only moves the shape's centre and size. Around the
     shape hazeglow paints the page's paper, faded out by a CSS mask so the page shows there.
     Across the page change: the old page leaves a note in sessionStorage; the head of the new page (lib/html.js) covers
     it at once in the same dark (html.portal-in), and this script lifts that cover.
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
  const me = document.currentScript, ver = me ? new URL(me.src, location.href).searchParams.get('v') : null;
  const at = (file) => `/static/${file}${ver ? `?v=${ver}` : ''}`;
  const NOTE = 'vetto-switch';

  // a colour token as hex (hazeglow and WebGL want plain colours): drawn on one pixel and read back (works for oklch)
  const pen = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
  const rgb = (v) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = css('--night'); pen.fillStyle = v; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
  const hex = (c) => `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
  const lerp = (a, b, t) => a + (b - a) * t;

  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('too slow')), ms))]);
  const loads = {};
  const script = (file) => loads[file] ??= new Promise((done, fail) => {
    const s = document.createElement('script'); s.src = at(file); s.async = true;
    s.onload = done; s.onerror = () => { delete loads[file]; fail(new Error(`could not load ${file}`)); };
    document.head.append(s);
  });
  let hg = null;
  const hazeglow = () => (hg ??= import(at('vendor/hazeglow/core.js')).catch((e) => { hg = null; throw e; }));
  const ink = () => script('fx/watercolour.js').then(() => window.VettoInk.load()).then(() => window.VettoInk);

  // ---------------------------------------------------------------- the hill
  // Its ramp, from the middle out: a near-black core tinted with the space, then a halo in its deep shade, then its
  // base. Atlas takes orange and pink from the seven, the hub indigo and cyan.
  function palette(k) {
    const dark = rgb(css('--night'));
    let core, halo, edge;
    if (k === 'atlas' || k === 'hub') {
      const deep = rgb(css(k === 'atlas' ? '--space-atlas-4' : '--night'));
      core = mix(deep, dark, 0.3);
      halo = rgb(css(k === 'atlas' ? '--v-orange' : '--v-indigo'));
      edge = rgb(css(k === 'atlas' ? '--v-pink' : '--v-cyan'));
    } else {
      const k2 = rgb(css(`--space-${k}-2`)), k3 = rgb(css(`--space-${k}-3`)), k4 = rgb(css(`--space-${k}-4`));
      core = mix(k4, dark, 0.5);
      halo = mix(k3, k4, 0.3);
      edge = k3;
    }
    return { ramp: [core, core, core, core, mix(core, halo, 0.5), halo, edge].map(hex), paper: hex(rgb(css('--paper'))) };
  }
  // dir 'up': coming over the old page; 'down': leaving the new one. p: 0…1. cy in screen heights, sx / sy the size.
  const geometry = (dir, p) => {
    const f = (e) => 1 - Math.pow(1 - e, 1.6);
    return dir === 'up'
      ? { cy: lerp(1.62, 0.5, p), sx: lerp(0.5, 3.8, Math.pow(p, 1.7)), sy: lerp(1.05, 3.6, Math.pow(p, 1.7)) }
      : { cy: lerp(0.5, -1.25, p), sx: lerp(3.8, 2.4, f(p)), sy: lerp(3.6, 1.7, f(p)) };
  };
  const LOOK = { version: 1, seed: 7, shape: 'blob', rotation: 0, angle: 90, roundness: 0.85, softness: 0.55, rampDirection: 0, warp: 0.3, warpScale: 1.1,
    grain: 0.4, motion: 'drift', speed: 0.8, mesh: [], loop: 0, hover: 0, hoverMode: 'pull', effect: 'none', effectSize: 8, effectAmount: 0 };

  // one full-screen hill on its own canvas; draw(dir, p) puts it where the switch is
  function hill(core, ov, k) {
    const cv = document.createElement('canvas');
    cv.className = 'pt-hill';
    ov.prepend(cv);
    const r = core.createRenderer(cv);
    if (!r) return null;
    const pal = palette(k), t0 = performance.now();
    const size = () => { const d = Math.min(devicePixelRatio || 1, 2); r.resize(Math.round(innerWidth * d), Math.round(innerHeight * d)); };
    size();
    addEventListener('resize', size);
    return (dir, p) => {
      const g = geometry(dir, p), W = innerWidth, H = innerHeight;
      r.render({ ...core.DEFAULT_CONFIG, ...LOOK, center: [0.5, g.cy], size: [g.sx, g.sy], palette: pal.ramp, background: pal.paper }, (performance.now() - t0) / 1000);
      // outside the hill hazeglow paints the paper: fade that part out, so the page itself shows there (a mask reads
      // only alpha, so any opaque colour will do: currentColor)
      const rx = (g.sx * W) / 2, ry = (g.sy * H) / 2, pad = Math.max(W, H) * 0.3;
      const m = `radial-gradient(${Math.round(rx + pad)}px ${Math.round(ry + pad)}px at ${Math.round(W / 2)}px ${Math.round(g.cy * H)}px, currentColor ${Math.round((Math.min(rx, ry) / (Math.min(rx, ry) + pad)) * 100)}%, transparent 100%)`;
      cv.style.webkitMaskImage = m; cv.style.maskImage = m;
    };
  }
  const overlay = () => {
    const ov = document.createElement('div');
    ov.className = 'portal'; ov.setAttribute('aria-hidden', 'true');
    document.body.append(ov);
    return ov;
  };

  // ---------------------------------------------------------------- leaving: the hill comes up, the drawing paints itself
  async function go(href, k) {
    let gsap, core;
    try { [gsap, core] = await within(Promise.all([A.gsap(), hazeglow()]), 1200); } catch { location.href = href; return; }
    const ov = overlay();
    const draw = hill(core, ov, k);
    if (!draw) { ov.remove(); location.href = href; return; }
    const letters = (t) => [...t].map((c) => `<i class="pt-ch">${c}</i>`).join('');
    ov.insertAdjacentHTML('beforeend', `<div class="pt-card"><div class="pt-art"><canvas class="pt-paint"></canvas><img class="pt-plain" alt="" hidden></div>
      <p class="pt-name"><span>${letters('vetto')}</span><em>${letters(NAMES[k])}</em></p></div>`);
    const card = ov.querySelector('.pt-card'), paintCv = ov.querySelector('.pt-paint'), plain = ov.querySelector('.pt-plain'), chars = [...ov.querySelectorAll('.pt-ch')];
    let painter = null;
    if (k === 'hub') { paintCv.hidden = true; plain.hidden = false; plain.src = art('hub'); }   // the hub has no watercolour yet
    else ink().then((I) => { painter = I.painter(paintCv, { ink: '--paper' }); painter?.size(); }).catch(() => {});

    const st = { p: 0, reveal: 0 };
    const tl = gsap.timeline({ onComplete: () => { try { sessionStorage.setItem(NOTE, JSON.stringify({ k, at: Date.now() })); } catch {} location.href = href; } });
    const paint = () => painter?.draw(k, st.reveal, Math.floor(tl.time() / 0.4) % 3);   // the line boils: three frames, 400 ms apart
    tl.eventCallback('onUpdate', () => { draw('up', st.p); paint(); });
    tl.to(st, { p: 1, duration: 1.4, ease: 'sine.inOut' }, 0)
      .set(card, { autoAlpha: 1 }, 1.0)
      .fromTo(chars, { autoAlpha: 0, y: 30, filter: 'blur(12px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 0.9, stagger: 0.045, ease: 'expo.out' }, 1.45)
      .to(st, { reveal: 1, duration: 1.3, ease: 'power1.inOut' }, 1.1)
      .to([ov.querySelector('.pt-art'), ...chars], { y: -26, autoAlpha: 0, filter: 'blur(10px)', duration: 0.45, stagger: 0.015, ease: 'power2.in' }, 2.75);
    // back from the next page with the browser's Back: the old page comes from the cache with the overlay on it
    addEventListener('pageshow', (e) => { if (e.persisted) ov.remove(); }, { once: true });
  }

  // ---------------------------------------------------------------- arriving: the dark sinks back to the top
  async function arrive(k) {
    const root = document.documentElement, done = () => root.classList.remove('portal-in');
    if (A.still()) return done();
    let gsap, core;
    try { [gsap, core] = await within(Promise.all([A.gsap(), hazeglow()]), 1500); } catch { return done(); }
    const ov = overlay();
    const draw = hill(core, ov, k);
    if (!draw) { ov.remove(); return done(); }
    draw('down', 0);                       // covered, as the head left it
    requestAnimationFrame(done);           // then the cover from the head goes, under the hill
    const st = { p: 0 };
    gsap.to(st, { p: 1, duration: 1.4, ease: 'sine.inOut', onUpdate: () => draw('down', st.p), onComplete: () => ov.remove() });
  }
  if (document.documentElement.classList.contains('portal-in')) {
    let note = null;
    try { note = JSON.parse(sessionStorage.getItem(NOTE) || 'null'); sessionStorage.removeItem(NOTE); } catch {}
    arrive(note && NAMES[note.k] ? note.k : here || 'hub');
  }

  // Where a link goes to another space: the space menu and the phone's bottom bar (data-space), the verbs of the menu
  // on a laptop (Understand opens Lens, Make Studio, Measure Signal, Grow Stage; Start is the command line, not a
  // space) and Understand's two halves (Audience = Lens, Brand = Core). lib/html.js VERBS, clarRow.
  const VERB = { understand: 'lens', make: 'studio', measure: 'signal', grow: 'stage' };
  const spaceOf = (a) => a.dataset.space || VERB[a.dataset.verb] || (a.closest('.clar-half') ? (/\/core$/.test(a.pathname) ? 'core' : /\/lens$/.test(a.pathname) ? 'lens' : '') : '');
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-space], a[data-verb], .clar-half a');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const k = spaceOf(a);
    if (!NAMES[k] || k === here || A.still()) return;
    e.preventDefault();
    go(a.href, k);
  });
  // opening the space menu warms everything the switch needs, so the first frame is not kept waiting
  const warm = () => { if (A.still()) return; A.gsap().catch(() => {}); hazeglow().catch(() => {}); ink().catch(() => {}); };
  document.querySelector('.r16-switch')?.addEventListener('toggle', (e) => { if (e.target.open) warm(); });
  // the pointer on its way to a space in the menu does the same, once
  document.addEventListener('pointerover', (e) => { if (e.target.closest?.('.clar-verbs, .clar-half, .r16-sw, .veil-cols')) warm(); }, { once: false, passive: true });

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
      theme: 'light', background: hex(rgb(css('--paper'))), textColor: hex(rgb(css('--ink'))), tileColor: hex(rgb(css('--white'))), height: innerHeight })
      .then((h) => { part = h; }).catch(done);
  }
})();
