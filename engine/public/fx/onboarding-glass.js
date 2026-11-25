// The onboarding's background (17 Nov 2026, his ask and corrections): Paper's Heatmap, clear, on the left (.onb-stage),
// and on the right the narrow panel of the sign-in's animated glass (fx/glass.js) through which the same picture shows.
// A shape glows in the heat colours (triangle, circle, square, trapezoid, diamond, hexagon), one after the other with a
// slow cross-fade, and the colours drift calmly through the seven Vetto colours. Light or dark as the device is: the
// heat on night or on paper. The shapes are prepared ahead of time (scripts/heatmap-shapes.py →
// public/onboarding/heat-*.png), because Paper's own preparation blurs for seconds in the page. Two Heatmap mounts take
// turns out of sight; the glass paints them. The first frame is the sign-in's last one (fx/glass.js), so coming from
// the code step the clips melt into the heat. With reduced motion: one shape, one set of colours, still.
import { ShaderMount } from '/static/vendor/shaders/shader-mount.js';
import { heatmapFragmentShader } from '/static/vendor/shaders/shaders/heatmap.js';
import { ShaderFitOptions } from '/static/vendor/shaders/shader-sizing.js';
// glass.js with this file's own version (?v=…), so a deploy never pairs a new page with an old glass from the cache
const { startGlass, still } = await import(`/static/fx/glass.js${new URL(import.meta.url).search}`);

const SHAPES = ['triangle', 'circle', 'square', 'trapezoid', 'diamond', 'hexagon'].map(s => `/static/onboarding/heat-${s}.png`);
const HOLD = 12;          // seconds a shape stays
const FADE = 3;           // seconds one shape takes to become the next
const COLOUR_STEP = 10;   // seconds from one Vetto colour to the next
const SPECTRUM = ['--v-red', '--v-orange', '--v-yellow', '--v-green', '--v-cyan', '--v-indigo', '--v-pink'];

// a colour token as [r, g, b] from 0 to 1, for WebGL: drawn on one pixel and read back (works for oklch too)
const pen = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
function rgbOf(token) {
  pen.clearRect(0, 0, 1, 1);
  pen.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim() || 'black';
  pen.fillRect(0, 0, 1, 1);
  return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v / 255);
}
const mixRgb = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const BLACK = [0, 0, 0], WHITE = [1, 1, 1];
// always the dark ground, so the white words on the glass keep their contrast (24 Nov 2026, his rule)
const dark = () => true;

function load(src) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
}

function heatSource(stage) {
  const spectrum = SPECTRUM.map(rgbOf);
  const paper = rgbOf('--paper');
  const ground = () => (dark() ? BLACK : paper);
  // the heat's own background: what its blend leaves untouched (black for screen, white for multiply), so no edge shows
  const neutral = () => (dark() ? BLACK : WHITE);
  const at = p => { const k = Math.floor(p), t = p - k, n = spectrum.length; return mixRgb(spectrum[((k % n) + n) % n], spectrum[(((k + 1) % n) + n) % n], t); };
  // the heat ramp from one place in the spectrum: from the ground (night or paper) through the colour and the next two
  const palette = p => {
    const a = at(p), b = at(p + 1), c = at(p + 2);
    const ramp = dark()
      ? [mixRgb(a, BLACK, 0.6), mixRgb(a, BLACK, 0.25), a, mixRgb(a, b, 0.5), b, mixRgb(b, WHITE, 0.35), c]
      : [mixRgb(a, paper, 0.7), mixRgb(a, paper, 0.4), a, mixRgb(a, b, 0.5), b, mixRgb(b, BLACK, 0.2), mixRgb(c, BLACK, 0.3)];
    return ramp.map(rgb => [...rgb, 1]);
  };

  const base = {
    u_contour: 0.5, u_angle: 0, u_noise: 0, u_innerGlow: 0.55, u_outerGlow: 0.8, u_colorBack: [...neutral(), 1],
    u_fit: ShaderFitOptions.contain, u_scale: 0.62, u_rotation: 0, u_offsetX: 0, u_offsetY: 0, u_originX: 0.5, u_originY: 0.5,
    u_worldWidth: 0, u_worldHeight: 0,
  };
  const mounts = [];
  let images = [], shown = -1;
  const t0 = performance.now();

  const ready = (async () => {
    const first = await load(SHAPES[0]);
    images[0] = first;
    for (let k = 0; k < 2; k++) {
      const box = document.createElement('div');
      box.className = 'onb-heat';
      stage.append(box);
      const colours = palette(0);
      mounts.push(new ShaderMount(box, heatmapFragmentShader, { ...base, u_image: first, u_colors: colours, u_colorsCount: colours.length },
        { preserveDrawingBuffer: true }, still() ? 0 : 1, 0, 1, 1.4e6, ['u_image']));
    }
    if (!still()) images = await Promise.all(SHAPES.map((s, i) => (i ? load(s) : first)));
  })().catch(e => console.warn('[onboarding] the heatmap did not start:', e.message));

  const ease = t => t * t * (3 - 2 * t);
  // The heat is laid on the ground with "screen" in dark mode and "multiply" in light: its own ground (night or paper)
  // then adds nothing, so the sharp stage and the wide halo blend with no edge between them.
  const blend = () => (dark() ? 'screen' : 'multiply');

  // the stage's place in the window, on the picture the glass reads (the whole window, smaller)
  const stageBox = mix => {
    const r = stage.getBoundingClientRect(), sx = mix.width / innerWidth, sy = mix.height / innerHeight;
    return { x: r.left * sx, y: r.top * sy, w: r.width * sx, h: r.height * sy };
  };
  const ready2 = c => c && c.width && c.height;

  // The halo (his ask: the colours diffuse, reaching under the glass, so it has something to bend): the heat, made tiny
  // in two steps (a soft blur for free), then laid back 2.1 times larger around the shape, faint, so it reaches under the glass.
  const mid = Object.assign(document.createElement('canvas'), { width: 192, height: 120 });
  const tiny = Object.assign(document.createElement('canvas'), { width: 40, height: 25 });
  const mc = mid.getContext('2d'), tc = tiny.getContext('2d');
  const HALO = 2.2, HALO_STRENGTH = 0.75;
  const halo = (mx, mix, layers) => {
    mc.globalCompositeOperation = 'source-over';
    mc.globalAlpha = 1;
    mc.fillStyle = `rgb(${neutral().map(v => Math.round(v * 255)).join(' ')})`;
    mc.fillRect(0, 0, mid.width, mid.height);
    mc.globalCompositeOperation = blend();
    for (const [c, a] of layers) { mc.globalAlpha = a; mc.drawImage(c, 0, 0, mid.width, mid.height); }
    tc.globalCompositeOperation = 'copy';
    tc.drawImage(mid, 0, 0, tiny.width, tiny.height);
    const b = stageBox(mix), w = b.w * HALO, h = b.h * HALO;
    mx.imageSmoothingQuality = 'high';
    mx.globalCompositeOperation = blend();
    mx.globalAlpha = HALO_STRENGTH;
    // leaning towards the glass (right on a laptop, down on a phone), so more colour runs under it
    const wide = b.w >= b.h, cx = b.x + b.w * (wide ? 0.95 : 0.5), cy = b.y + b.h * (wide ? 0.5 : 0.95);
    mx.drawImage(tiny, cx - w / 2, cy - h / 2, w, h);
  };
  const sharp = (mx, mix, layers) => {
    const b = stageBox(mix);
    mx.globalCompositeOperation = blend();
    for (const [c, a] of layers) { mx.globalAlpha = a; mx.drawImage(c, b.x, b.y, b.w, b.h); }
  };
  const fill = (mx, mix) => {
    mx.globalCompositeOperation = 'source-over';
    mx.globalAlpha = 1;
    mx.fillStyle = `rgb(${ground().map(v => Math.round(v * 255)).join(' ')})`;
    mx.fillRect(0, 0, mix.width, mix.height);
  };

  return {
    kind: 'heat',
    ready,
    // the same glass with fainter flute lines (his ask): the words on it read better
    glass: { u_highlights: 0.35, u_shadows: 0.2 },
    // the stripes sway slowly (his ask: they should move as on the sign-in, where the clips show the shift): their
    // angle leans 6 degrees either way of his 30, once every 20 s
    motion: (secs) => ({ u_angle: 30 + 6 * Math.sin(secs * (2 * Math.PI / 20)) }),
    onTheme() { mounts.forEach(m => m.setUniforms({ u_colorBack: [...neutral(), 1] })); },
    paint(mx, mix) {
      if (mounts.length < 2) return false;
      const secs = (performance.now() - t0) / 1000;
      const colours = palette(still() ? 0 : secs / COLOUR_STEP);
      mounts.forEach(m => m.setUniforms({ u_colors: colours }));
      // which shape, and how far into the fade to the next one (one shape, still, with reduced motion)
      let layers;
      if (still() || images.length < SHAPES.length) layers = [[mounts[0].canvasElement, 1]];
      else {
        const k = Math.floor(secs / HOLD), into = secs - k * HOLD - (HOLD - FADE);
        const cur = mounts[k % 2], nxt = mounts[(k + 1) % 2];
        if (shown !== k) { shown = k; cur.setUniforms({ u_image: images[k % images.length] }); nxt.setUniforms({ u_image: images[(k + 1) % images.length] }); }
        const t = into > 0 ? ease(Math.min(1, into / FADE)) : 0;
        layers = t ? [[cur.canvasElement, 1 - t], [nxt.canvasElement, t]] : [[cur.canvasElement, 1]];
      }
      if (!layers.every(([c]) => ready2(c))) return false;
      fill(mx, mix);
      halo(mx, mix, layers);
      sharp(mx, mix, layers);
      mx.globalCompositeOperation = 'source-over';
      return true;
    },
    save() { return {}; },
  };
}

const root = document.getElementById('onb-glass');
const canvas = root?.querySelector('.si-bg');
if (canvas) {
  try { startGlass(root, canvas, heatSource(root.querySelector('.onb-stage'))); } catch (e) { console.warn('[onboarding] the glass background did not start:', e.message); }
}
