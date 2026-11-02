/* The round 5 bento, moving (lib/bento.js draws it still; round15/cards5.js motion() and cards5-alive.js, the parts
   Dumitru kept on 1-2 Nov, DECISIONS-ALIVE.md):
   - blocks rise in as they reach the screen, numbers count up, charts draw and grow (CSS, on .in);
   - the title is drawn by a line, then inked (version J); a click draws it again;
   - the hero's ground: Atlas's contour map, flowing (TopographicFlow); in a space, its slow fluid (FluidGlassGradient);
   - the big number and the solid actions on the Chromatic material (Atlas: the seven; a space: the deep end of its ramp,
     so the white words read on every part of it).
   With reduced motion nothing moves: the still page is the page. The live parts mount near the screen only
   (public/fx/alive.js). */
// it runs after every deferred script (public/fx/alive.js loads at the end of the page)
document.addEventListener('DOMContentLoaded', () => {
  const root = document.querySelector('.bento');
  if (!root) return;
  const A = window.VettoAlive, still = !A || A.still();
  const blocks = [...root.querySelectorAll('.b-card, .r5-kpis, .r5-pulses, .r5-cal')];
  blocks.forEach((b) => b.style.setProperty('--d', `${([...b.parentElement.children].indexOf(b) % 6) * 70}ms`));
  const count = (el) => { const to = Number(el.dataset.count); if (!el.dataset.count || still) return; const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - k, 4); el.textContent = Math.round(to * e).toLocaleString('en'); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step); };
  // reveal what is on screen now and whatever scrolls in later
  const reveal = () => blocks.forEach((b) => { if (b.classList.contains('in')) return; const r = b.getBoundingClientRect();
    if (still || (r.top < innerHeight * 0.92 && r.bottom > 0)) { b.classList.add('in'); b.querySelectorAll('[data-count]').forEach(count); } });
  addEventListener('scroll', reveal, { passive: true }); reveal(); setTimeout(reveal, 60);
  root.querySelectorAll('.r5-line, .r5-pb').forEach((tr) => tr.style.setProperty('--b5-track', `${tr.getBoundingClientRect().width}px`));
  if (still) return;

  root.classList.add('alive');
  const atlas = root.classList.contains('space-atlas');
  const pen = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
  const hex = (v) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = v; pen.fillRect(0, 0, 1, 1);
    return `#${[...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((x) => x.toString(16).padStart(2, '0')).join('')}`; };
  const css = (name) => hex(getComputedStyle(root).getPropertyValue(name).trim());
  const R = [0, 1, 2, 3, 4].map((i) => css(`--k-${i}`)), S = [0, 1, 2, 3, 4, 5, 6].map((i) => css(`--atlas-${i}`));
  const chrome = atlas ? { colorMode: 'spectrum', color: S[5] } : { colorMode: 'gradient-3', color: R[3], color2: R[4], color3: R[3] };

  // the title, drawn then inked: one SVG line of text the same size; the ink is the title's own colour
  const h1 = root.querySelector('.head h1[data-b5="title"]');
  if (h1) {
    const cs = getComputedStyle(h1), word = h1.textContent.trim(), fam = cs.fontFamily.replace(/"/g, "'"), rg = document.createRange();
    rg.selectNodeContents(h1); h1.classList.add('al-title'); h1.style.height = `${h1.offsetHeight}px`; h1.style.width = `${Math.ceil(rg.getBoundingClientRect().width + 30)}px`;
    h1.setAttribute('aria-label', word);
    const draw = () => { h1.innerHTML = `<svg class="al-drawn" width="100%" height="100%" aria-hidden="true"><text x="0" y="55%" dominant-baseline="central" style="font:${cs.fontWeight} ${cs.fontSize} ${fam};letter-spacing:${cs.letterSpacing}" fill="${hex(cs.color)}" stroke="${atlas ? S[5] : R[2]}"></text></svg>`;
      h1.querySelector('text').textContent = word; };
    draw(); h1.onclick = draw;
  }

  // a live part behind an element: its own layer, mounted near the screen only
  const layer = (el) => { const bg = document.createElement('div'); bg.className = 'al-bg'; bg.setAttribute('aria-hidden', 'true'); el.prepend(bg); return bg; };
  const top = root.querySelector('.r5-hero-top');
  if (top) A.mount(layer(top), atlas ? 'TopographicFlow' : 'FluidGlassGradient', atlas
    ? { height: top.offsetHeight, backgroundColor: css('--space-atlas-0'), backgroundImage: 'none', lineColor: css('--ink'), accentColor: S[5], gradientColors: [], gradientDiffusion: 0, lineStyle: 'mixed', density: 6, speed: 1.2, hoverEffect: 'rings', grain: 0.06 }
    : { height: top.offsetHeight, baseColor: R[4], colorA: R[3], colorB: R[2], colorC: R[3], shape: 'background' });
  const big = root.querySelector('.r5-kc.big');
  if (big) { big.classList.add('al-chrome');
    A.mount(layer(big), 'ChromaticButton', { ...chrome, intensity: 1.15, grain: 0.05, borderRadius: 0, hoverEffect: 'none', entrance: 'none', tabIndex: -1, style: { width: `${big.offsetWidth}px`, height: `${big.offsetHeight}px`, minWidth: 0, padding: 0 } }, ''); }
  // the solid actions keep their link or button; the material sits under their words
  for (const p of root.querySelectorAll('.b-pill.solid')) {
    const mat = document.createElement('span'); mat.className = 'b5-mat'; mat.setAttribute('aria-hidden', 'true'); p.prepend(mat); p.classList.add('b5-chrome');
    A.mount(mat, 'ChromaticButton', { ...chrome, intensity: 1.35, grain: 0.06, borderRadius: 0, hoverEffect: 'none', entrance: 'none', tabIndex: -1, style: { width: `${p.offsetWidth}px`, height: `${p.offsetHeight}px`, minWidth: 0, minHeight: 0, padding: 0 } }, '');
  }
});
