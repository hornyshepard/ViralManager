// Vetto ink icons (1 Nov 2026). One set of drawings on a 24 grid, two styles:
// - minimal: one ink line with a slight hand wobble, and one region in the space's colour (like the ink drawings);
// - creative: the same ink line over a colour marker laid off register, like a riso print.
// Each icon: ink = the lines, accent = the one part that takes colour, fill = whether the accent is a closed shape.
window.VETTO_ICONS = (() => {
  const I = {
    decide: { ink: 'M12 20.5V12.5M12 12.5L6 5.5M6 5.5h3M6 5.5v3', accent: 'M12 12.5l6-7M18 5.5h-3M18 5.5v3', label: 'decide' },
    listen: { ink: 'M7.5 9.5a4.5 4.5 0 1 1 9 0c0 3.2-3.2 4-3.2 7.2a2.7 2.7 0 0 1-5.3.6M10 10a2 2 0 1 1 4 0', accent: 'M18.8 5.8c1.2 1.4 1.8 3 1.8 4.8M20.8 3.6c1.7 2 2.6 4.3 2.6 7', label: 'listen' },
    adapt: { ink: 'M5 9.5a7 7 0 0 1 12.2-3.2L19 8M19 4v4h-4', accent: 'M19 14.5a7 7 0 0 1-12.2 3.2L5 16M5 20v-4h4', label: 'adapt' },
    make: { ink: 'M4 10h16v9.5H4zM4 10l1.6-4.6 14.4 0L18.4 10M9.2 5.4L7.8 10M14.4 5.4L13 10', accent: 'M10.4 12.6l4.4 2.4-4.4 2.4z', fill: true, label: 'make' },
    approve: { ink: 'M12 3.5a8.5 8.5 0 1 1-.1 0', accent: 'M8 12.4l2.9 2.9L16.2 9.6', label: 'approve' },
    measure: { ink: 'M4 3.5v16.5h16.5M8.5 16.5v-3.5M12.5 16.5v-6.5', accent: 'M16.5 16.5V6.5', label: 'measure' },
    boost: { ink: 'M12 3c3.2 3 4.2 7 3.2 11H8.8C7.8 10 8.8 6 12 3zM8.8 14l-3 3.2h3.4M15.2 14l3 3.2h-3.4M12 8.6v.1', accent: 'M10.4 18.4L12 22l1.6-3.6z', fill: true, label: 'boost' },
    post: { ink: 'M3.5 11.5L20.5 3.5 14 20.5l-3.2-6.8z', accent: 'M10.8 13.7L20.5 3.5', label: 'post' },
    save: { ink: 'M6.5 3.5h11v17l-5.5-4-5.5 4z', accent: 'M9.5 8h5', label: 'save' },
    wait: { ink: 'M6.5 3.5h11M6.5 20.5h11M8 3.5c0 5 8 5.5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5.5-8 8.5', accent: 'M9.2 20.5c.6-2.2 2-3 2.8-3s2.2.8 2.8 3z', fill: true, label: 'wait' },
    campaign: { ink: 'M3.5 9.5v5h3.5l8.5 4.5v-14L7 9.5zM7 14.5l1.5 5h2.5l-1.4-4.6', accent: 'M18.5 8.5c1.3 1.6 1.3 5.4 0 7M20.8 6.4c2.3 2.9 2.3 8.3 0 11.2', label: 'campaign' },
    chat: { ink: 'M4.5 5.5h15v10h-9l-4.5 3.5v-3.5H4.5z', accent: 'M8.6 10.5h.1M12 10.5h.1M15.4 10.5h.1', label: 'chat' },
    keep: { ink: 'M4.5 12.5l4.8 4.8L19.5 7', accent: '', label: 'keep' },
    veto: { ink: 'M6 6l12 12M18 6L6 18', accent: '', label: 'veto' },
    search: { ink: 'M10.5 4a6.5 6.5 0 1 1-.1 0M15.5 15.5l5 5', accent: 'M8 9a3 3 0 0 1 2.5-2', label: 'search' },
    add: { ink: 'M12 4.5v15M4.5 12h15', accent: '', label: 'add' },
  };
  // a gentle ink wobble (smooth waves, not rough edges); the creative sketch pass gets a looser one. Defined once per page.
  const defs = () => `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <filter id="vi-ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".32" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale=".7"/></filter>
    <filter id="vi-sketch" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="11"/><feDisplacementMap in="SourceGraphic" scale="1.3"/></filter>
    <pattern id="vi-hatch" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V2.4" stroke="#1C1A1B" stroke-width=".55"/></pattern></svg>`;
  // the pen: one line drawn in three passes so its weight swells and thins along the way, as a hand presses
  // and lifts. A thin base, then a middle and a heavy pass that only cover some stretches (dashes on a path
  // of length 100, seeded by the icon's name so each icon keeps its own rhythm). Heaviest is 1.6 times the thinnest.
  const seeded = (str) => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; };
  const rhythm = (key) => { const r = seeded(key), out = []; let t = 0; while (t < 100) { const d = 9 + r() * 14, g = 7 + r() * 12; out.push(d, g); t += d + g; } return out; };
  function pen(d, colour, w, key) {
    const heavy = rhythm(key), soft = heavy.map((v, i) => (i % 2 ? Math.max(1, v - 7) : v + 7)).join(' ');
    const line = (width, extra = '') => `<path d="${d}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
    return `<g filter="url(#vi-ink)">${line(w * 0.8)}${line(w * 1.04, `pathLength="100" stroke-dasharray="${soft}" stroke-dashoffset="3.5"`)}${line(w * 1.28, `pathLength="100" stroke-dasharray="${heavy.join(' ')}"`)}</g>`;
  }
  // c: the accent colour (any CSS colour, e.g. var(--acc)); ink: the line colour
  function svg(name, style = 'minimal', c = 'var(--acc)', ink = '#1C1A1B', cls = '') {
    const g = I[name]; if (!g) return '';
    const a = g.accent;
    if (style === 'creative') {
      // the colour marker laid off register under the ink line; no disc, no hatching, no grey sketch pass (his note, 1 Nov)
      const marker = a ? (g.fill ? `<path d="${a}" fill="${c}" stroke="${c}" stroke-width="2.6" stroke-linejoin="round"/>` : `<path d="${a}" fill="none" stroke="${c}" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"/>`) : '';
      return `<svg class="vi vi-creative ${cls}" viewBox="0 0 24 24" fill="none" overflow="visible" style="overflow:visible" aria-hidden="true">
        <g transform="translate(1.5 1.4)">${marker}</g>
        ${pen(g.ink + (a && !g.fill ? ' ' + a : ''), ink, 1.3, name)}${a && g.fill ? pen(a, ink, 1.2, name + 'a') : ''}</svg>`;
    }
    return `<svg class="vi vi-minimal ${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      ${pen(g.ink, ink, 1, name)}
      ${a ? (g.fill ? `<path d="${a}" fill="${c}" stroke="${c}" stroke-width=".88" stroke-linejoin="round" filter="url(#vi-ink)"/>` : pen(a, c, 1.16, name + 'a')) : ''}</svg>`;
  }
  return { I, defs, svg, names: Object.keys(I) };
})();
