// The ink icons of round 5 (creative/brand-book/round15/icons.js, 1 Nov 2026), Minimal style only (decided 1 Nov): one ink
// line with a slight hand wobble and one part in the space's colour. Strings, for lib/bento.js. The line's weight swells
// and thins along the way (three passes, dashes seeded by the icon's name), the heaviest 1.6 times the thinnest.
const I = {
  decide: { ink: 'M12 20.5V12.5M12 12.5L6 5.5M6 5.5h3M6 5.5v3', accent: 'M12 12.5l6-7M18 5.5h-3M18 5.5v3' },
  listen: { ink: 'M7.5 9.5a4.5 4.5 0 1 1 9 0c0 3.2-3.2 4-3.2 7.2a2.7 2.7 0 0 1-5.3.6M10 10a2 2 0 1 1 4 0', accent: 'M18.8 5.8c1.2 1.4 1.8 3 1.8 4.8M20.8 3.6c1.7 2 2.6 4.3 2.6 7' },
  adapt: { ink: 'M5 9.5a7 7 0 0 1 12.2-3.2L19 8M19 4v4h-4', accent: 'M19 14.5a7 7 0 0 1-12.2 3.2L5 16M5 20v-4h4' },
  make: { ink: 'M4 10h16v9.5H4zM4 10l1.6-4.6 14.4 0L18.4 10M9.2 5.4L7.8 10M14.4 5.4L13 10', accent: 'M10.4 12.6l4.4 2.4-4.4 2.4z', fill: true },
  approve: { ink: 'M12 3.5a8.5 8.5 0 1 1-.1 0', accent: 'M8 12.4l2.9 2.9L16.2 9.6' },
  measure: { ink: 'M4 3.5v16.5h16.5M8.5 16.5v-3.5M12.5 16.5v-6.5', accent: 'M16.5 16.5V6.5' },
  boost: { ink: 'M12 3c3.2 3 4.2 7 3.2 11H8.8C7.8 10 8.8 6 12 3zM8.8 14l-3 3.2h3.4M15.2 14l3 3.2h-3.4M12 8.6v.1', accent: 'M10.4 18.4L12 22l1.6-3.6z', fill: true },
  post: { ink: 'M3.5 11.5L20.5 3.5 14 20.5l-3.2-6.8z', accent: 'M10.8 13.7L20.5 3.5' },
  save: { ink: 'M6.5 3.5h11v17l-5.5-4-5.5 4z', accent: 'M9.5 8h5' },
  wait: { ink: 'M6.5 3.5h11M6.5 20.5h11M8 3.5c0 5 8 5.5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5.5-8 8.5', accent: 'M9.2 20.5c.6-2.2 2-3 2.8-3s2.2.8 2.8 3z', fill: true },
};
// the wobble, once per page
export const iconDefs = () => `<svg width="0" height="0" class="b5-defs" aria-hidden="true"><filter id="vi-ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".32" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale=".7"/></filter></svg>`;
const seeded = (str) => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; };
const rhythm = (key) => { const r = seeded(key), out = []; let t = 0; while (t < 100) { const d = 9 + r() * 14, g = 7 + r() * 12; out.push(d, g); t += d + g; } return out; };
function pen(d, colour, w, key) {
  const heavy = rhythm(key), soft = heavy.map((v, i) => (i % 2 ? Math.max(1, v - 7) : v + 7)).join(' ');
  const line = (width, extra = '') => `<path d="${d}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  return `<g filter="url(#vi-ink)">${line(w * 0.8)}${line(w * 1.04, `pathLength="100" stroke-dasharray="${soft}" stroke-dashoffset="3.5"`)}${line(w * 1.28, `pathLength="100" stroke-dasharray="${heavy.join(' ')}"`)}</g>`;
}
// c: the accent (a CSS colour); the line is ink
export function glyph(name, cls = 'b-gl', c = 'var(--b5-acc)') {
  const g = I[name]; if (!g) return '';
  const a = g.accent;
  return `<svg class="vi vi-minimal ${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${pen(g.ink, 'var(--ink)', 1, name)}${a ? (g.fill ? `<path d="${a}" fill="${c}" stroke="${c}" stroke-width=".88" stroke-linejoin="round" filter="url(#vi-ink)"/>` : pen(a, c, 1.16, `${name}a`)) : ''}</svg>`;
}
