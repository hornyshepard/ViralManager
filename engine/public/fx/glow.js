/* The places' preview, alive (vetto-design, 15 Oct 2026; the team: a live shader in the style of Vetto's art).
   The glow of the pitch deck (pitch/index.html, 5 Oct 2026), the one the team praised: the seven brand colours as soft
   spots that drift slowly; each colour weighted by the cube of its weight, so where spots overlap they stay saturated
   and never turn grey; a fine film grain. One WebGL canvas for the whole menu, moved into the open panel's slot
   ([data-glow]); the slot's own CSS (the brand art, or a still gradient) stays under it and is what shows without it.
   - Drawn at half resolution (device pixels capped at 2), only while a panel is open and the page is visible; it stops
     when the panel closes. Not loaded at all with reduced motion or reduced transparency, or under 1024 px.
   - vetto-fx.js imports it on the first approach to the bar, so no page carries it. Without WebGL it does nothing.
   - setSeed(n): a row of the panel moves the spots to its own composition, eased over about a second. */
const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
const FS = `precision mediump float; uniform vec2 r; uniform float t; uniform float s; uniform float z;
  vec3 col(int i){ if(i==0) return vec3(.988,.114,.114); if(i==1) return vec3(.996,.627,.282); if(i==2) return vec3(.988,.859,.114);
    if(i==3) return vec3(.114,.988,.447); if(i==4) return vec3(.235,.886,1.); if(i==5) return vec3(.259,.114,.988); return vec3(.996,.282,.718); }
  void main(){ vec2 uv = gl_FragCoord.xy / r; float asp = r.x / r.y; vec2 q = vec2((uv.x - .5) * asp, uv.y - .5) * z + vec2(.5 * asp, .5);
    vec3 acc = vec3(0.); float ws = 0.; float wp = 0.;
    for (int i = 0; i < 7; i++) { float f = float(i);
      vec2 c = vec2(.5 * asp + .36 * asp * sin(t * .23 * (1. + f * .13) + f * 1.7 + s * (.9 + f * .31)), .5 + .34 * cos(t * .19 * (1. + f * .17) + f * 2.3 + s * (1.3 - f * .11)));
      float d = distance(q, c); float w = exp(-d * d * 7.5); float w3 = w * w * w; acc += col(i) * w3; wp += w3; ws += w; }
    vec3 c = acc / max(wp, 1e-5); float a = clamp(ws * 1.25, 0., 1.);
    c = clamp(mix(vec3(dot(c, vec3(.299, .587, .114))), c, 1.3), 0., 1.); // where two spots meet, keep the colour clear, not dusty
    float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); c += (g - .5) * .06;
    gl_FragColor = vec4(c, a); }`;

export function createGlow() {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  let gl = null;
  try { gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false, alpha: true, powerPreference: 'low-power' }); } catch { gl = null; }
  if (!gl) return null;
  const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(prog, 'r'), uT = gl.getUniformLocation(prog, 't'), uS = gl.getUniformLocation(prog, 's'), uZ = gl.getUniformLocation(prog, 'z');
  const t0 = performance.now();
  const ZOOM = .5; // a close view of the spots: two or three colours at a time over a tile, not the whole rainbow
  const PACE = .8; // slower than the deck: a light that drifts, never one that runs
  let slot = null, raf = 0, seed = 0, target = 0, lost = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; stop(); unmount(); });

  function frame(now) {
    raf = 0;
    if (!slot || lost || document.hidden) return;
    const k = 0.5 * Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(slot.clientWidth * k)), h = Math.max(2, Math.round(slot.clientHeight * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    seed += (target - seed) * 0.04; // a row's composition arrives over about a second, never in a jump
    gl.uniform2f(uR, w, h); gl.uniform1f(uT, (now - t0) / 1000 * PACE + 20); gl.uniform1f(uS, seed); gl.uniform1f(uZ, ZOOM);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!slot.classList.contains('has-gl')) slot.classList.add('has-gl'); // the slot's own picture gives way once a frame is drawn
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && slot && !lost && !document.hidden) raf = requestAnimationFrame(frame); };
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function unmount() { stop(); slot?.classList.remove('has-gl'); slot = null; canvas.remove(); }
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  return {
    canvas,
    get running() { return raf !== 0; },
    // Put the canvas into a slot and run it there; null takes it out and stops it.
    mount(next) {
      if (lost) return;
      if (next === slot) { start(); return; }
      stop();
      slot?.classList.remove('has-gl');
      slot = next || null;
      if (!slot) { canvas.remove(); return; }
      slot.append(canvas);
      start();
    },
    unmount,
    setSeed(n) { target = Number(n) || 0; },
  };
}
