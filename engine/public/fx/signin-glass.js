// The sign-in background (17 Nov 2026, his reference): five clips that follow each other with a calm cross-fade, seen
// through Paper's Fluted Glass (Apache-2.0, served from node_modules at /static/vendor/shaders), with his settings from
// the shader's playground. "shift" loops slowly back and forth, as he did with the slider; the glass rectangle is half
// darker than in the playground (--si-dim in signin.css), so the white words on it read.
// Paper's ShaderMount takes only still images, so this file draws the shader itself: the two playing clips are mixed
// on a small 2D canvas (the cross-fade), that canvas is the shader's image, and each frame is drawn at most 30 times a
// second. The rectangle's margins come from the page's CSS (--si-mx, --si-my), so the card and the glass always match.
// Without WebGL 2 the page keeps its still poster; with reduced motion the clips stay on their first frame, still.
import { flutedGlassFragmentShader } from '/static/vendor/shaders/shaders/fluted-glass.js';

const CLIPS = [1, 2, 3, 4, 5].map(i => `/static/signin/bg-${i}.mp4`);
const FADE = 2.5;          // seconds of cross-fade between two clips
const SHIFT_LOOP = 14;     // seconds for shift to go 1 → -1 → 1
const DIM = 0.5;           // how much darker the glass is than the playground (0 = the same); the CSS's --si-dim wins
const KEEP = 'vetto-signin-bg'; // sessionStorage: where the glass was when the last sign-in page closed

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

// Two changes to Paper's shader, by text. (1) No holes: where a flute bends the picture past its edge (more so as
// "shift" moves), Paper leaves the pixel see-through, which is white in its playground; here that let the still poster
// behind the canvas (a sunflower) flash through on every other clip. Those pixels now take the clip itself, unbent.
// (2) The darker glass: u_dim. If a later version of Paper changes these lines, the glass keeps the playground's look.
const FRAGMENT = flutedGlassFragmentShader
  .replace('uniform float u_grainOverlay;', 'uniform float u_grainOverlay;\nuniform float u_dim;')
  .replace('fragColor = vec4(color, opacity);',
    'color += texture(u_image, v_imageUV).rgb * (1. - opacity);\n  opacity = 1.;\n  color *= 1. - u_dim * mask;\n  fragColor = vec4(color, opacity);');

const root = document.getElementById('signin');
const canvas = root?.querySelector('.si-bg');
const still = matchMedia('(prefers-reduced-motion: reduce)');

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
  return s;
}

function start() {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return;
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
  Object.entries(GLASS).forEach(([k, v]) => set(k, v));
  set('u_dim', DIM);

  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(loc('u_image'), 0);

  // the image: the clips, cropped to the window's shape, on a small 2D canvas
  const mix = document.createElement('canvas');
  const mx = mix.getContext('2d', { alpha: false });

  const clips = CLIPS.map(src => Object.assign(document.createElement('video'), { src, muted: true, playsInline: true, preload: 'auto' }));
  clips.forEach(v => v.setAttribute('muted', ''));
  let now = 0;                 // the clip on screen
  let next = null;             // the clip fading in, while a fade runs

  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.4e6 / Math.max(1, w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const aspect = w / Math.max(1, h);
    mix.height = 720;
    mix.width = Math.min(1600, Math.round(720 * aspect));
    gl.viewport(0, 0, canvas.width, canvas.height);
    set('u_resolution', [canvas.width, canvas.height]);
    set('u_pixelRatio', 2);
    set('u_imageAspectRatio', mix.width / mix.height);
    const css = getComputedStyle(root);
    const mxv = parseFloat(css.getPropertyValue('--si-mx')) || 0.13;
    const myv = parseFloat(css.getPropertyValue('--si-my')) || 0.13;
    set('u_marginLeft', mxv); set('u_marginRight', mxv); set('u_marginTop', myv); set('u_marginBottom', myv);
    const dim = parseFloat(css.getPropertyValue('--si-dim'));
    set('u_dim', Number.isFinite(dim) ? dim : DIM);
  };

  const cover = (v, alpha) => {
    if (v.readyState < 2) return false;
    const s = Math.max(mix.width / v.videoWidth, mix.height / v.videoHeight);
    const w = v.videoWidth * s, h = v.videoHeight * s;
    mx.globalAlpha = alpha;
    mx.drawImage(v, (mix.width - w) / 2, (mix.height - h) / 2, w, h);
    return true;
  };

  const ease = t => t * t * (3 - 2 * t);
  let last = 0, shown = false;

  // Where the last sign-in page left off (the next step is a new page): the clip, its second, the shift's clock. A
  // minute later it starts over. The frame it showed is the new page's backdrop until this one draws (lib/html.js).
  let clock0 = 0;
  const t0 = performance.now();
  const clock = () => clock0 + (performance.now() - t0) / 1000;
  try {
    const was = JSON.parse(sessionStorage.getItem(KEEP) || 'null');
    const gone = was ? (Date.now() - was.at) / 1000 : Infinity;
    if (was && gone < 60 && !still.matches) {
      clock0 = was.clock + gone;
      now = was.i % clips.length;
      const v = clips[now];
      v.addEventListener('loadedmetadata', () => {
        const at = was.t + gone;
        if (at < v.duration - FADE) v.currentTime = at;
      }, { once: true });
    }
  } catch { /* no storage: start from the first clip */ }

  const draw = () => {
    const cur = clips[now];
    if (!still.matches) {
      const left = cur.duration - cur.currentTime;
      if (next === null && Number.isFinite(left) && left < FADE) {
        next = (now + 1) % clips.length;
        clips[next].currentTime = 0;
        clips[next].play().catch(() => {});
      }
    }
    if (!cover(cur, 1)) return false;
    if (next !== null) {
      const t = Math.min(1, 1 - (cur.duration - cur.currentTime) / FADE);
      cover(clips[next], ease(Math.max(0, t)));
      if (t >= 1 || cur.ended) { cur.pause(); now = next; next = null; }
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mix);
    set('u_shift', still.matches ? 1 : Math.cos(clock() * (2 * Math.PI / SHIFT_LOOP)));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return true;
  };

  const frame = ts => {
    requestAnimationFrame(frame);
    if (ts - last < 33) return;
    last = ts;
    if (draw() && !shown) { shown = true; root.classList.add('si-live'); }
  };

  // Leaving for the next step: keep the place and a small copy of what the glass shows (drawn now, so it is there).
  const keep = () => {
    if (!shown || still.matches) return;
    try {
      const i = next ?? now;
      draw();
      const small = document.createElement('canvas');
      small.width = 960;
      small.height = Math.round(960 * canvas.height / Math.max(1, canvas.width));
      small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
      sessionStorage.setItem(KEEP, JSON.stringify({ i, t: clips[i].currentTime, clock: clock(), at: Date.now(), still: small.toDataURL('image/jpeg', 0.82) }));
    } catch { /* full storage or a lost context: the next page starts over */ }
  };
  addEventListener('pageswap', keep);
  addEventListener('pagehide', keep);

  size();
  addEventListener('resize', size);
  if (still.matches) clips[0].addEventListener('loadeddata', () => (clips[0].currentTime = 0.5), { once: true });
  else clips[now].play().catch(() => {});
  // a tab in the background stops the clips; back in front, the one on screen plays on
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !still.matches) clips[now].play().catch(() => {}); });
  requestAnimationFrame(frame);
}

if (canvas) {
  try { start(); } catch (e) { console.warn('[signin] the glass background did not start:', e.message); }
}
