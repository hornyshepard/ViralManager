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
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;

function load(src) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
}

function heatSource(stage) {
  const spectrum = SPECTRUM.map(rgbOf);
  const paper = rgbOf('--paper');
  const ground = () => (dark() ? BLACK : paper);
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
    u_contour: 0.5, u_angle: 0, u_noise: 0, u_innerGlow: 0.55, u_outerGlow: 0.8, u_colorBack: [...ground(), 1],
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
  // the stage's place in the window, on the picture the glass reads (the whole window, smaller)
  const draw = (mx, mix, m, alpha) => {
    const c = m.canvasElement;
    if (!c.width || !c.height) return false;
    const r = stage.getBoundingClientRect(), sx = mix.width / innerWidth, sy = mix.height / innerHeight;
    mx.globalAlpha = alpha;
    mx.drawImage(c, r.left * sx, r.top * sy, r.width * sx, r.height * sy);
    return true;
  };
  const fill = (mx, mix) => {
    mx.globalAlpha = 1;
    mx.fillStyle = `rgb(${ground().map(v => Math.round(v * 255)).join(' ')})`;
    mx.fillRect(0, 0, mix.width, mix.height);
  };

  return {
    kind: 'heat',
    ready,
    onTheme() { mounts.forEach(m => m.setUniforms({ u_colorBack: [...ground(), 1] })); },
    paint(mx, mix) {
      if (mounts.length < 2) return false;
      fill(mx, mix);
      const secs = (performance.now() - t0) / 1000;
      const colours = palette(still() ? 0 : secs / COLOUR_STEP);
      mounts.forEach(m => m.setUniforms({ u_colors: colours }));
      if (still() || images.length < SHAPES.length) return draw(mx, mix, mounts[0], 1);
      // which shape, and how far into the fade to the next one
      const k = Math.floor(secs / HOLD), into = secs - k * HOLD - (HOLD - FADE);
      const cur = mounts[k % 2], nxt = mounts[(k + 1) % 2];
      if (shown !== k) { shown = k; cur.setUniforms({ u_image: images[k % images.length] }); nxt.setUniforms({ u_image: images[(k + 1) % images.length] }); }
      if (!draw(mx, mix, cur, 1)) return false;
      if (into > 0) draw(mx, mix, nxt, ease(Math.min(1, into / FADE)));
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
