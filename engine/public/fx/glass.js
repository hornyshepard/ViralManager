// The animated glass (17 Nov 2026, his reference): Paper's Fluted Glass (Apache-2.0, served from node_modules at
// /static/vendor/shaders) with his settings from the shader's playground, "shift" looping slowly back and forth as he
// did with the slider. What it shows comes from a source: the sign-in's five clips (fx/signin-glass.js) or the
// onboarding's heatmap (fx/onboarding-glass.js). The source paints each frame on a small 2D canvas; that canvas is the
// shader's image; a frame is drawn at most 30 times a second.
// Paper's ShaderMount takes only still images, so this file draws the shader itself. Two changes to Paper's shader, by
// text: (1) no holes: where a flute bends the picture past its edge, Paper leaves the pixel see-through (white in its
// playground); here those pixels take the picture itself, unbent, so nothing behind the canvas flashes through.
// (2) The darker glass: u_dim (--si-dim in the page's CSS). If a later Paper changes these lines, the glass keeps the
// playground's look.
// The rectangle is the page's element marked data-glass; its darkness (--si-dim) and, in light mode, its milkiness
// (--si-wash) come from the page's CSS. Between two pages (a sign-in step, the
// onboarding) the glass goes on: leaving keeps the shift's clock, the source's place and a small frame of the glass in
// sessionStorage for a minute; the next page shows that frame (lib/html.js) until it draws. With reduced motion, still.
import { flutedGlassFragmentShader } from '/static/vendor/shaders/shaders/fluted-glass.js';

export const KEEP = 'vetto-signin-bg';
const SHIFT_LOOP = 14;     // seconds for shift to go 1 → -1 → 1
const DIM = 0.5;           // how much darker the glass is than the playground, when the CSS says nothing

// His settings (Paper's playground, 17 Nov 2026). Colours as [r, g, b, a] from 0 to 1.
const GLASS = {
  u_colorBack: [0, 0, 0, 0],
  u_colorShadow: [0, 0, 0, 1],
  u_colorHighlight: [1, 1, 1, 1],
  u_size: 0.93, u_shadows: 0.28, u_highlights: 1, u_angle: 30,
  u_shape: 3,             // wave
  u_distortionShape: 5,   // flat
  u_distortion: 1, u_stretch: 0.76, u_blur: 0.72, u_edges: 0.54,
  u_grainMixer: 0.34, u_grainOverlay: 0.3,
};

const VERTEX = `#version 300 es
in vec2 a_position;
out vec2 v_imageUV;
void main() {
  gl_Position = vec4(a_position, 0., 1.);
  v_imageUV = vec2(a_position.x * .5 + .5, .5 - a_position.y * .5);
}`;

const FRAGMENT = flutedGlassFragmentShader
  .replace('uniform float u_grainOverlay;', 'uniform float u_grainOverlay;\nuniform float u_dim;\nuniform float u_wash;\nuniform float u_cut;')
  .replace('fragColor = vec4(color, opacity);',
    'color += texture(u_image, v_imageUV).rgb * (1. - opacity);\n  opacity = 1.;\n  color *= 1. - u_dim * mask;\n  color = mix(color, vec3(1.), u_wash * mask);\n  float keep = mix(1., maskOuter, u_cut);\n  fragColor = vec4(color * keep, keep);');

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
  return s;
}

// The place the last page left, if it is under a minute old: { clock, at, gone (seconds since), kind, …source's own }.
export function lastPlace() {
  try {
    const was = JSON.parse(sessionStorage.getItem(KEEP) || 'null');
    const gone = was ? (Date.now() - was.at) / 1000 : Infinity;
    return was && gone < 60 && !still() ? { ...was, gone } : null;
  } catch { return null; }
}

// source: { kind, paint(mx, mix) → true once there is a picture, save() → its place, onSize?(mix), glass?: uniforms }.
// glass.u_cut = 1: only the glass rectangle is drawn, the rest of the canvas is see-through (the Add a brand card over a
// page, fx/add-brand.js). Returns { was, stop() } (stop: no more frames, no more listeners), or null without WebGL 2.
export function startGlass(root, canvas, source) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'link');
  gl.useProgram(program);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const pos = gl.getAttribLocation(program, 'a_position');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

  const loc = name => gl.getUniformLocation(program, name);
  const set = (name, v) => {
    const l = loc(name);
    if (!l) return;
    if (Array.isArray(v)) gl[`uniform${v.length}fv`](l, v); else gl.uniform1f(l, v);
  };
  Object.entries({ ...GLASS, ...source.glass }).forEach(([k, v]) => set(k, v));   // a source may soften the glass a little
  set('u_dim', DIM);

  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(loc('u_image'), 0);

  // the picture, cropped to the window's shape, on a small 2D canvas the source paints
  const mix = document.createElement('canvas');
  const mx = mix.getContext('2d', { alpha: false });

  // The glass rectangle is the element marked data-glass (the sign-in's middle, the onboarding's panel), measured, so
  // the words and the glass always match. The shader's top margin is the one at the bottom of the screen (GL counts up).
  const pane = root.querySelector('[data-glass]');
  const place = () => {
    const W = canvas.clientWidth || 1, H = canvas.clientHeight || 1;
    const r = pane ? pane.getBoundingClientRect() : { left: 0.13 * W, right: 0.87 * W, top: 0.13 * H, bottom: 0.87 * H };
    set('u_marginLeft', r.left / W); set('u_marginRight', 1 - r.right / W);
    set('u_marginBottom', r.top / H); set('u_marginTop', 1 - r.bottom / H);
  };
  if (pane && window.ResizeObserver) new ResizeObserver(place).observe(pane);

  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.4e6 / Math.max(1, w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    mix.height = 720;
    mix.width = Math.min(1600, Math.round(720 * (w / Math.max(1, h))));
    gl.viewport(0, 0, canvas.width, canvas.height);
    set('u_resolution', [canvas.width, canvas.height]);
    set('u_pixelRatio', 2);
    set('u_imageAspectRatio', mix.width / mix.height);
    place();
    const css = getComputedStyle(root);
    const dim = parseFloat(css.getPropertyValue('--si-dim'));
    set('u_dim', Number.isFinite(dim) ? dim : DIM);
    set('u_wash', parseFloat(css.getPropertyValue('--si-wash')) || 0);
    source.onSize?.(mix);
  };

  // the shift's clock goes on from the last page
  const was = lastPlace();
  const clock0 = was?.clock != null ? was.clock + was.gone : 0;
  const t0 = performance.now();
  const clock = () => clock0 + (performance.now() - t0) / 1000;

  const draw = () => {
    if (!source.paint(mx, mix)) return false;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mix);
    set('u_shift', still() ? 1 : Math.cos(clock() * (2 * Math.PI / SHIFT_LOOP)));
    // a source may move the glass itself a little more (the onboarding: its picture is too smooth to show the shift)
    if (!still()) Object.entries(source.motion?.(clock()) || {}).forEach(([k, v]) => set(k, v));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return true;
  };

  let last = 0, shown = false, stopped = false;
  const frame = ts => {
    if (stopped) return;
    requestAnimationFrame(frame);
    if (ts - last < 33) return;
    last = ts;
    if (draw() && !shown) { shown = true; root.classList.add('si-live'); }
  };

  // leaving: the place, and a small copy of what the glass shows (drawn now, so it is there to copy)
  const keep = () => {
    if (!shown || still() || source.keep === false) return;   // a card over a page leaves nothing for the next one
    try {
      draw();
      const small = document.createElement('canvas');
      small.width = 960;
      small.height = Math.round(960 * canvas.height / Math.max(1, canvas.width));
      small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
      sessionStorage.setItem(KEEP, JSON.stringify({ kind: source.kind, ...source.save(), clock: clock(), at: Date.now(), still: small.toDataURL('image/jpeg', 0.82) }));
    } catch { /* full storage or a lost context: the next page starts over */ }
  };
  addEventListener('pageswap', keep);
  addEventListener('pagehide', keep);

  size();
  addEventListener('resize', size);
  // light or dark changes with the device: the page's CSS changes the glass's numbers and the source its colours
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { size(); source.onTheme?.(); });
  requestAnimationFrame(frame);
  const stop = () => {
    stopped = true;
    removeEventListener('pageswap', keep); removeEventListener('pagehide', keep); removeEventListener('resize', size);
  };
  return { was, stop };
}
