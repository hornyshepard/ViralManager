/* The alive parts (PLAN-ALIVE.md, 2 Nov 2026). One loader for the moving parts the owner chose in the round 15
   prototype: the ReactDrops components (public/vendor/reactdrops, see engine/vendor-src/reactdrops/README.md) and GSAP
   for the space switch (public/vendor/gsap). Nothing uses it yet; each rebrand stage adds its parts.
   - A page asks with VettoAlive.mount(el, name, props, html). The bundle (724 KB) loads only then, after the page is
     drawn, once per page.
   - A part runs only while it is near the screen and stops when it leaves, so a page never holds many WebGL contexts.
   - With reduced motion nothing mounts: the element keeps what the server drew, which is always the still version.
   - VettoAlive.now() mounts at once, for an overlay already on screen; VettoAlive.gsap() loads GSAP and MorphSVG for
     the space switch. */
(() => {
  const me = document.currentScript, v = me ? new URL(me.src, location.href).searchParams.get('v') : null;
  const at = (file) => `/static/vendor/${file}${v ? `?v=${v}` : ''}`;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const loads = {};
  const script = (file) => loads[file] ??= new Promise((done, fail) => {
    const s = document.createElement('script'); s.src = at(file); s.async = true;
    s.onload = done; s.onerror = () => { delete loads[file]; fail(new Error(`could not load ${file}`)); };
    document.head.append(s);
  });
  const style = (file) => { if (document.querySelector(`link[data-alive="${file}"]`)) return;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = at(file); l.dataset.alive = file; document.head.append(l); };
  const drops = () => { style('reactdrops/reactdrops.css'); return script('reactdrops/reactdrops.js').then(() => window.RD); };

  // near the screen: start; far from it: stop
  const parts = new Map();
  let seen = null;
  const watch = () => seen ??= new IntersectionObserver((entries) => entries.forEach((e) => {
    const p = parts.get(e.target); if (!p) return;
    if (e.isIntersecting && !p.handle && !p.starting) {
      p.starting = true;
      drops().then((RD) => { p.starting = false; if (parts.get(e.target) === p && !p.handle) p.handle = RD.mount(e.target, p.name, p.props, p.html); })
        .catch(() => { p.starting = false; });   // the still version stays
    } else if (!e.isIntersecting && p.handle) { p.handle.unmount(); p.handle = null; }
  }), { rootMargin: '200px 0px' });

  const mount = (el, name, props = {}, html) => {
    if (!el || still()) return { unmount() {} };
    const p = { name, props, html, handle: null, starting: false };
    parts.set(el, p); watch().observe(el);
    return { unmount() { seen?.unobserve(el); p.handle?.unmount(); parts.delete(el); } };
  };
  // now: an overlay that is on screen from its first frame (the space switch, the opening logo): no waiting for
  // the observer. Resolves with the part's handle, or rejects when the library does not load.
  const now = (el, name, props = {}, html) => drops().then((RD) => RD.mount(el, name, props, html));
  const gsap = () => script('gsap/gsap.min.js').then(() => script('gsap/MorphSVGPlugin.min.js'))
    .then(() => { window.gsap.registerPlugin(window.MorphSVGPlugin); return window.gsap; });

  window.VettoAlive = { mount, now, gsap, still };
})();
