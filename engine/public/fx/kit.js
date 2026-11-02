/* The space kit, alive (rebrand stage 4; PLAN-ALIVE.md parts 2, 3, 4 and 6). lib/space-kit.js draws the still parts;
   this adds the motion Dumitru picked in round 15, on the elements marked data-alive:
   - title     the title is drawn by a line of the space's base colour, then inked (version J). Once, on load.
   - fluid     the hero's ground becomes the space's slow fluid (Fluid Glass Gradient), deep end of its ramp.
   - chromatic the big number and the main action get the moving Chromatic material, deep end of the ramp (stops 3
     and 4 only, so the white words read on every part of it).
   The colours come from the element's --k-0 … --k-4 (its space). Atlas's material uses the seven (--v-*).
   Nothing runs with reduced motion: the still version stays. Uses public/fx/alive.js. */
(() => {
  const A = window.VettoAlive;
  if (!A || A.still()) return;
  const pen = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
  const hex = (v) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = v; pen.fillRect(0, 0, 1, 1);
    return `#${[...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((x) => x.toString(16).padStart(2, '0')).join('')}`; };
  const k = (el, i) => hex(getComputedStyle(el).getPropertyValue(`--k-${i}`).trim());
  const v = (name) => hex(getComputedStyle(document.documentElement).getPropertyValue(`--v-${name}`).trim());
  const atlas = (el) => el.closest('[data-kit="atlas"], [data-space="atlas"], [data-kit="hub"]');   // the hub, like Atlas, takes the seven

  // title: the words become one SVG line of text the same size, drawn then inked by CSS (.sk-title text). On a space's
  // own pages the page title is drawn too, but only when you arrive from another space, so moving between tabs stays still.
  const space = document.body.dataset.space || '';
  let from = '';
  try { from = sessionStorage.getItem('vetto-space') || ''; sessionStorage.setItem('vetto-space', space); } catch { /* private window: always still */ from = space; }
  const titles = [...document.querySelectorAll('[data-alive="title"]'), ...(space && from !== space ? document.querySelectorAll('.page-head-row h1') : [])];
  for (const h of titles) {
    const word = h.textContent.trim(), cs = getComputedStyle(h), r = document.createRange();
    r.selectNodeContents(h);
    const w = Math.ceil(r.getBoundingClientRect().width) + 8, ht = Math.ceil(h.getBoundingClientRect().height);
    h.setAttribute('aria-label', word);
    h.innerHTML = `<svg width="${w}" height="${ht}" aria-hidden="true"><text x="0" y="55%" dominant-baseline="central" style="font:${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily.replace(/"/g, "'")};letter-spacing:${cs.letterSpacing}"></text></svg>`;
    h.querySelector('text').textContent = word;
  }

  for (const el of document.querySelectorAll('[data-alive="fluid"]')) {
    const host = el.querySelector('.sk-fluid');
    if (!host) continue;
    const props = atlas(el) ? { baseColor: k(el, 4), colorA: v('indigo'), colorB: v('pink'), colorC: v('cyan') }
      : { baseColor: k(el, 4), colorA: k(el, 3), colorB: k(el, 2), colorC: k(el, 3) };
    A.mount(host, 'FluidGlassGradient', { height: el.offsetHeight, shape: 'background', ...props });
  }

  for (const el of document.querySelectorAll('[data-alive="chromatic"]')) {
    const host = el.querySelector('.sk-mat');
    if (!host) continue;
    const colours = atlas(el) ? { colorMode: 'spectrum', color: v('indigo') } : { colorMode: 'gradient-3', color: k(el, 3), color2: k(el, 4), color3: k(el, 3) };
    A.mount(host, 'ChromaticButton', { ...colours, intensity: 1.2, grain: 0.05, borderRadius: 0, hoverEffect: 'none', entrance: 'none', tabIndex: -1,
      style: { width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, minWidth: 0, minHeight: 0, padding: 0 } }, '');
  }
})();
