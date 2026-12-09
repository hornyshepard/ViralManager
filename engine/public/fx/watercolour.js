/* The space drawings in watercolour, painted as they are drawn (the space switch, public/fx/portal.js).
   After the team's artifact "Spațiile în tușe" (claude.ai/artifact/EYYUy6EhzcriTA9jX6W8os), watercolour only (24 Nov 2026):
   every ink line is a ribbon cut into cells with one to three short strokes each; the colour shape is a web of rings
   closing toward its centre, cut by 16 spokes; each stroke is pigment with its own coverage, laid on a transparent
   canvas (no paper, no square behind the drawing), so it sits straight on the dark of the switch with light ink.
   Every stroke has a key (0…1): reveal paints the drawing in, the ink first (many lines at once, each from its start),
   then the wash floods ring by ring to the centre. The line "boils": three wobbled frames of the same sketch.
   The drawings (lines, dots, shapes) are public/brand/spaces/ink/drawings.json, fetched on the first switch; every
   colour comes from the tokens (the space's base, the seven for Atlas, the ink given by the caller).
   VettoInk.load() → Promise · VettoInk.painter(canvas, { ink: '--token' }) → { draw(name, reveal, frame), size() } | null */
window.VettoInk = (() => {
  'use strict';
  let DATA = {};
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const pen = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
  const rgb01 = (v) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = css('--ink'); pen.fillStyle = v; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((x) => x / 255); };
  let SPEC = null;   // the seven, read from the tokens on first use
  const spec = () => (SPEC ??= ['red', 'orange', 'yellow', 'green', 'cyan', 'indigo', 'pink'].map((n) => rgb01(css(`--v-${n}`))));
  const Q = 0.84, SPOKES = 16, THICK = 1.9, SEED = 7;
  function prng(s) { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function specAt(t) { const S = spec(), x = clamp(t, 0, 1) * 6, i = Math.min(5, Math.floor(x)), f = x - i, a = S[i], b = S[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  const NO = [0, 0, 0];   // the ink's own colour is the painter's (uInk); strokes only carry the wash's

  // ---------------------------------------------------------------- the strokes of one drawing, each with its key
  function ribbon(out, pts, ws, rnd, k0, k1) {
    const n = pts.length / 2; if (n < 2) return;
    const S = [0];
    for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]));
    const T = S[n - 1]; if (T < 3) return;
    let idx = 0;
    const at = (s) => {
      s = clamp(s, 0, T);
      while (idx > 0 && S[idx] > s) idx--;
      while (idx < n - 2 && S[idx + 1] < s) idx++;
      const i = idx, seg = Math.max(1e-6, S[i + 1] - S[i]), f = (s - S[i]) / seg;
      const x0 = pts[2 * i], y0 = pts[2 * i + 1], x1 = pts[2 * i + 2], y1 = pts[2 * i + 3];
      const dx = (x1 - x0) / seg, dy = (y1 - y0) / seg;
      return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, nx: -dy, ny: dx, w: ws[i] + (ws[i + 1] - ws[i]) * f, ux: dx, uy: dy };
    };
    let s = rnd() * 6;
    const ink = NO;
    while (s < T - 2) {
      const here = at(s);
      const W = clamp(here.w * THICK, 3.2, 15);
      const k = W >= 11 ? 3 : W >= 7 ? 2 : 1;
      let Lc = Math.max(6, W * 2.6 * (0.75 + 0.5 * rnd()));
      for (let t = 0; t < 2; t++) { const e = at(s + Lc); if (here.ux * e.ux + here.uy * e.uy < 0.85) Lc *= 0.5; }
      const s1 = Math.min(s + Lc, T);
      if (s1 - s < 2.5) break;
      const span = W / k;
      for (let j = 0; j < k; j++) {
        const off = -W / 2 + span * (j + 0.5) + (rnd() - 0.5) * 0.18 * span;
        const hw = span / 2 * (0.72 + 0.22 * rnd());
        const sl = (rnd() - 0.5) * 0.4 * span;
        const r4 = rnd(), r5 = rnd();
        const a = at(s + (0.02 + 0.11 * r4 * r4) * (s1 - s)), b = at(s + (0.98 - 0.11 * r5 * r5) * (s1 - s));
        out.push({ p0: [a.x + a.nx * (off - sl / 2), a.y + a.ny * (off - sl / 2)], p1: [b.x + b.nx * (off + sl / 2), b.y + b.ny * (off + sl / 2)],
          hw, r: rnd(), te: 0.55 + 0.3 * rnd(), kind: 0, col: ink, key: k0 + (k1 - k0) * (s / T) });
      }
      s = s1;
    }
  }
  let probe = null;
  function outlineOf(d, N) {
    if (!probe) { probe = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); probe.setAttribute('width', '0'); probe.setAttribute('height', '0'); probe.style.position = 'absolute'; document.body.append(probe); }
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d); probe.appendChild(p);
    const L = p.getTotalLength(), pts = [];
    for (let i = 0; i < N; i++) { const q = p.getPointAtLength(L * i / N); pts.push([q.x, q.y]); }
    probe.removeChild(p);
    return pts;
  }
  function web(out, shape, rnd, k0, k1, colour) {
    const N = 320, O = outlineOf(shape.d, N);
    let A = 0, cx = 0, cy = 0;
    for (let i = 0; i < N; i++) { const [x0, y0] = O[i], [x1, y1] = O[(i + 1) % N], c = x0 * y1 - x1 * y0; A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; }
    cx /= 3 * A; cy /= 3 * A;
    const pr = O.map(([x, y]) => x + y), lo = Math.min(...pr), hi = Math.max(...pr), pmin = lo + 0.12 * (hi - lo), pmax = hi - 0.12 * (hi - lo);
    const spectrum = shape.fill === 'spectrum', base = colour;
    const paint = (x, y) => (spectrum ? specAt((x + y - pmin) / (pmax - pmin)) : base);
    const step = N / SPOKES, start = Math.floor(rnd() * step);
    const V = []; for (let k = 0; k <= SPOKES; k++) V.push(O[(start + Math.round(k * step)) % N]);
    const rings = [];
    for (let j = 0; j < 40; j++) {
      const ro = Math.pow(Q, j), ri = ro * Q;
      let any = false;
      for (let k = 0; k < SPOKES; k++) {
        const A0 = V[k], A1 = V[k + 1];
        const ex = A1[0] - A0[0], ey = A1[1] - A0[1], el = Math.hypot(ex, ey) || 1;
        const dist = Math.abs((A0[0] - cx) * ey - (A0[1] - cy) * ex) / el;
        const bandD = (ro - ri) * dist;
        if (bandD < 1.3) continue;
        any = true;
        const g = clamp(1.3 / bandD, 0.03, 0.2), n = clamp(Math.floor(bandD / 5.5), 1, 5), span = (1 - 2 * g) / n;
        for (let i = 0; i < n; i++) {
          const bc = g + span * (i + 0.5) + (rnd() - 0.5) * 0.18 * span;
          const hw = 0.5 * span * (0.72 + 0.22 * rnd()) * bandD;
          const sl = (rnd() - 0.5) * 0.4 * span;
          const r4 = rnd(), r5 = rnd();
          const a0 = 0.02 + 0.11 * r4 * r4, a1 = 0.98 - 0.11 * r5 * r5;
          const pt = (a) => { const rho = ro - (bc + sl * (a - 0.5)) * (ro - ri); return [cx + rho * (A0[0] + ex * a - cx), cy + rho * (A0[1] + ey * a - cy)]; };
          const p0 = pt(a0), p1 = pt(a1);
          rings.push({ p0, p1, hw, r: rnd(), te: 0.55 + 0.3 * rnd(), kind: 1, col: paint((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2), j, k });
        }
      }
      if (!any) break;
    }
    // the wash floods in from the outer ring to the centre, the spokes a little out of step, like water finding its way
    const J = Math.max(1, ...rings.map((s) => s.j));
    for (const s of rings) { s.key = k0 + (k1 - k0) * clamp(s.j / J * 0.85 + 0.15 * (((s.k * 7) % SPOKES) / SPOKES), 0, 1); out.push(s); }
  }
  const cache = new Map();
  function strokes(name) {
    if (cache.has(name)) return cache.get(name);
    const D = DATA[name], rnd = prng(SEED * 1009 + name.length * 31 + name.charCodeAt(0)), out = [];
    // ink first (0 … 0.55): every line starts within the first fifth, so the drawing grows from many places at once
    D.lines.forEach((l, i) => { const k0 = (i / D.lines.length) * 0.2; ribbon(out, l.p, l.w, rnd, k0, k0 + 0.35); });
    const ink = NO;
    for (const [x, y, r] of D.dots) {
      const a = rnd() * Math.PI, L = Math.max(0.6, r * 0.9), hw = Math.max(0.9, r * 0.75);
      out.push({ p0: [x - Math.cos(a) * L / 2, y - Math.sin(a) * L / 2], p1: [x + Math.cos(a) * L / 2, y + Math.sin(a) * L / 2], hw, r: rnd(), te: 1, kind: 2, col: ink, key: 0.5 + 0.08 * rnd() });
    }
    // then the wash (0.42 … 1)
    const base = rgb01(css(`--space-${name}-2`));   // the space's base colour
    for (const sh of D.shapes) web(out, sh, rnd, 0.42, 1, base);
    cache.set(name, out);
    return out;
  }
  const FLOATS = 12;
  function pack(list, boilSeed) {
    const j = boilSeed === null ? null : prng(boilSeed), amp = 0.55, f = new Float32Array(list.length * FLOATS);
    list.forEach((s, i) => {
      const o = i * FLOATS, w = () => (j ? (j() * 2 - 1) * amp : 0);
      f[o] = s.p0[0] + w(); f[o + 1] = s.p0[1] + w(); f[o + 2] = s.p1[0] + w(); f[o + 3] = s.p1[1] + w();
      f[o + 4] = s.hw; f[o + 5] = s.r; f[o + 6] = s.kind;
      f[o + 7] = s.col[0]; f[o + 8] = s.col[1]; f[o + 9] = s.col[2]; f[o + 10] = s.te; f[o + 11] = s.key;
    });
    return f;
  }

  // ---------------------------------------------------------------- shaders (watercolour only)
  const NOISE = `
uint hsh(uint x, uint y, uint z){ uint h = (x*0x8da6b343u) ^ (y*0xd8163841u) ^ (z*0xcb1ab31fu);
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u; return h; }
float h01(int x, int y, int z){ return float(hsh(uint(x), uint(y), uint(z)))*(1.0/4294967296.0); }
float vn(vec2 p, int s){ p += 2048.0; vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f); int x = int(i.x), y = int(i.y);
  return mix(mix(h01(x,y,s), h01(x+1,y,s), f.x), mix(h01(x,y+1,s), h01(x+1,y+1,s), f.x), f.y); }`;
  const VS = `#version 300 es
in vec2 corner; in vec4 aP; in vec3 aM; in vec3 aCol; in vec2 aTK;
uniform vec4 uVB; uniform float uMargin, uReveal, uSoft;
out vec2 vLocal, vWorld; out float vLen, vHw, vR, vKind, vTe, vShow; out vec3 vCol;
void main(){
  vec2 p0 = aP.xy, p1 = aP.zw; vec2 d = p1 - p0; float L = length(d);
  vec2 u = L > 1e-4 ? d/L : vec2(1.0, 0.0); vec2 n = vec2(-u.y, u.x);
  float m = aM.x + uMargin;
  float x = mix(-m, L + m, corner.x*0.5 + 0.5), y = corner.y*m;
  vec2 w = p0 + u*x + n*y;
  vLocal = vec2(x, y); vWorld = w; vLen = L; vHw = aM.x; vR = aM.y; vKind = aM.z; vCol = aCol; vTe = aTK.x;
  vShow = clamp((uReveal - aTK.y)/uSoft, 0.0, 1.0);
  vec2 c = (w - uVB.xy)/uVB.zw*2.0 - 1.0;
  gl_Position = vShow <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(c.x, -c.y, 0.0, 1.0);
}`;
  const FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vLocal, vWorld; in float vLen, vHw, vR, vKind, vTe, vShow; in vec3 vCol;
uniform float uEdge; uniform vec3 uInk;
out vec4 o;
${NOISE}
float taper(vec2 p, float r1, float r2, float h){
  if (h <= abs(r1 - r2) + 0.01) return length(p - vec2(0.0, 0.5*h)) - max(r1, r2);
  p.x = abs(p.x);
  float b = (r1 - r2)/h, a = sqrt(1.0 - b*b), k = dot(p, vec2(-b, a));
  if (k < 0.0) return length(p) - r1;
  if (k > a*h) return length(p - vec2(0.0, h)) - r2;
  return dot(p, vec2(a, b)) - r1;
}
void main(){
  float x = vLocal.x, y = vLocal.y, L = vLen, hw = vHw;
  /* a stroke being laid down: it grows from where the brush lands, and its edge is still wet (wider, paler) */
  float grow = smoothstep(0.0, 1.0, vShow);
  float dd = taper(vec2(y, x), hw*mix(1.0, 1.06, 0.35), hw*mix(1.0, vTe, 0.35), L*grow);
  float d = dd + uEdge*((vn(vWorld*0.35 + vR*97.0, 11) - 0.5)*1.4 + (vn(vWorld*1.2, 13) - 0.5)*0.6) - (1.0 - grow)*1.2;
  bool wash = vKind > 0.5 && vKind < 1.5;
  vec3 pigment = wash ? mix(vCol, vec3(1.0), 0.12) : uInk;   /* the wash keeps the space's colour, the ink is uInk */
  float gran = vn(vWorld*1.3, 411)*0.6 + vn(vWorld*3.1, 413)*0.4;
  float dens = (0.55 + 0.3*vR)*(1.0 + 0.6*smoothstep(-2.0, 0.0, d))*(0.82 + 0.3*(1.0 - smoothstep(0.0, L + 0.01, x)))*(0.72 + 0.56*gran)*(0.8 + 0.4*vn(vWorld*0.04, 415));
  float al = 1.0 - smoothstep(-1.0, 1.0, d);
  float a = clamp(dens*al*mix(0.55, 1.0, grow)*(wash ? 0.95 : 1.15), 0.0, 1.0);   /* pigment as coverage, premultiplied */
  o = vec4(pigment*a, a);
}`;
  function compile(gl, vs, fs) {
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  // ---------------------------------------------------------------- a painter on one canvas
  function painter(cv, { ink = '--ink' } = {}) {
    if (!cv) return null;
    const inkRgb = rgb01(css(ink));
    const gl = cv.getContext('webgl2', { antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
    if (!gl) return null;
    let prog;
    try { prog = compile(gl, VS, FS); } catch { return null; }
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const U = {}; for (const n of ['uVB', 'uMargin', 'uEdge', 'uReveal', 'uSoft', 'uInk']) U[n] = gl.getUniformLocation(prog, n);
    const made = new Map();   // name → { n, vaos: [3] }
    const vaoFor = (buf) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); const c = gl.getAttribLocation(prog, 'corner'); gl.enableVertexAttribArray(c); gl.vertexAttribPointer(c, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const att = (n, size, off) => { const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, FLOATS * 4, off * 4); gl.vertexAttribDivisor(l, 1); };
      att('aP', 4, 0); att('aM', 3, 4); att('aCol', 3, 7); att('aTK', 2, 10);
      gl.bindVertexArray(null); return vao;
    };
    const prepare = (name) => {
      if (made.has(name)) return made.get(name);
      const list = strokes(name);
      const vaos = [0, 1, 2].map((v) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, pack(list, v === 0 ? null : SEED + (v + 1) * 7919), gl.STATIC_DRAW); return vaoFor(b); });
      const m = { n: list.length, vaos }; made.set(name, m); return m;
    };
    function size() { const d = Math.min(2, devicePixelRatio || 1), w = Math.max(64, Math.round(cv.clientWidth * d)); if (cv.width !== w) { cv.width = w; cv.height = w; } }
    // reveal: 0 = clean paper, 1 = the finished drawing; frame: 0–2, the boil
    function draw(name, reveal = 1, frame = 0) {
      if (!DATA[name]) return false;
      const m = prepare(name), vb = DATA[name].vb, W = cv.width;
      gl.viewport(0, 0, W, W);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);   // no paper: transparent around the drawing
      gl.useProgram(prog); gl.bindVertexArray(m.vaos[frame % 3]);
      gl.uniform4f(U.uVB, vb[0], vb[1], vb[2], vb[3]); gl.uniform1f(U.uMargin, 3.0); gl.uniform1f(U.uEdge, 0.9); gl.uniform3f(U.uInk, inkRgb[0], inkRgb[1], inkRgb[2]);
      gl.uniform1f(U.uReveal, reveal * 1.08); gl.uniform1f(U.uSoft, 0.08);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);   // layers of pigment, one over the other
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.n);
      return true;
    }
    return { draw, size, has: (name) => !!DATA[name] };
  }

  // the drawings, once per page, on the first switch (or when the space menu opens)
  let loading = null;
  function load() {
    const me = document.querySelector('script[src*="/fx/watercolour.js"]'), v = me ? new URL(me.src, location.href).searchParams.get('v') : null;
    return (loading ??= fetch(`/static/brand/spaces/ink/drawings.json${v ? `?v=${v}` : ''}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { DATA = d; return d; }).catch((e) => { loading = null; throw e; }));
  }
  return { load, painter, has: (name) => !!DATA[name] };
})();
