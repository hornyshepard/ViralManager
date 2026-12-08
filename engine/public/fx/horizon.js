// Start as Horizon (24 Nov 2026, his pick from the study vetto-start/horizon.html; styles in public/horizon.css).
// One canvas draws a dark hill at the bottom of the screen with a thin band of colour on its edge. Nothing drifts on its
// own: the colour moves slowly inside the band, and every other motion is a timeline with its own easing (expo out to
// arrive, expo in-out to travel, sine for colour).
// - Dawn until 18:00, Night after (to 06:00), by the device's clock; the head of the page sets html.hz-night before the
//   first paint. While the page is open the clock is read every 20 s, and the change is a slow move (the paper darkens,
//   the halo widens into a sunrise, the words turn white), never a jump. ?light=dawn|night pins one, for a check.
// - Typing: what Vetto understood (GET /flows/api/read, plain words, nothing paid) in one line under the field, the band
//   takes the colours of the spaces the plan goes through, and the edge of the hill swells a little under the caret.
// - The starts: pointing at one shows its ask in the field and its colours on the band.
// - Your plans: the hill rises to hold them (Esc or "Back to start" lowers it).
// - Make it (or a start): the hill comes up over the screen with the plan's name, then the form is sent.
// Colours come from theme.css (the --v-* and --space-* tokens); no colour is typed here. Without WebGL 2 the CSS hill
// stays; with reduced motion every move lands at once and the band stands still.

const root = document.documentElement;
const hz = document.getElementById('hz');
const cv = document.getElementById('hz-ground');
if (hz && cv) start();

function start() {
  hz.classList.add('js');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pinned = new URLSearchParams(location.search).get('light');
  const nightNow = () => (pinned ? pinned === 'night' : (h => h >= 18 || h < 6)(new Date().getHours()));

  // ------------------------------------------------------------ colours from the tokens, as RGB for the shader
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const tok = name => {
    const v = getComputedStyle(root).getPropertyValue(name).trim();
    probe.clearRect(0, 0, 1, 1); probe.fillStyle = v || 'currentColor'; probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data; return [d[0] / 255, d[1] / 255, d[2] / 255];
  };
  const MOTHER = ['--v-pink', '--v-indigo', '--v-cyan', '--v-orange', '--space-studio-2'].map(tok);
  const NIGHT = tok('--night');
  const LOOK = {
    dawn: { k: 30, rim: .055, light: 1, deep: NIGHT },
    night: { k: 9, rim: .07, light: 1.1, deep: NIGHT.map(v => v * .45) },
  };
  // a plan's band: its main spaces woven together
  const paletteFor = steps => {
    if (!steps?.length) return MOTHER;
    const n = {};
    steps.forEach(s => { if (s.space && s.space !== 'hub') n[s.space] = (n[s.space] || 0) + 1; });
    const [a, b = a, c = b] = Object.entries(n).sort((x, y) => y[1] - x[1]).map(([s]) => s);
    if (!a) return MOTHER;
    return [`--space-${a}-2`, `--space-${b}-2`, `--space-${a}-1`, `--space-${c}-2`, `--space-${b}-1`].map(tok);
  };

  // ------------------------------------------------------------ timelines
  const EASE = {
    expoOut: t => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
    expoInOut: t => (t === 0 || t === 1 ? t : t < .5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2),
    quintOut: t => 1 - (1 - t) ** 5, cubicOut: t => 1 - (1 - t) ** 3, sineInOut: t => -(Math.cos(Math.PI * t) - 1) / 2,
  };
  let tweens = [];
  const to = (obj, props, { dur = 1000, ease = 'expoOut', delay = 0 } = {}) => {
    const keys = Object.keys(props);
    tweens = tweens.filter(t => !(t.obj === obj && keys.some(k => k in t.to)));
    if (still) { Object.assign(obj, props); return Promise.resolve(); }
    return new Promise(res => tweens.push({ obj, to: props, from: Object.fromEntries(keys.map(k => [k, obj[k]])), dur, ease: EASE[ease], start: performance.now() + delay, res }));
  };
  const wait = ms => new Promise(r => setTimeout(r, still ? 0 : ms));

  // ------------------------------------------------------------ the shader
  const FS = `#version 300 es
precision highp float;
uniform vec2 R; uniform float T; uniform vec3 C[5]; uniform vec3 D; uniform vec4 E; uniform vec4 L; uniform vec2 G; uniform vec3 W;
out vec4 o;
float hs(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 field(vec2 p, float a) {
  vec3 s = D * .002; float ws = .002;
  for (int i = 0; i < 5; i++) { float f = float(i);
    vec2 c = vec2((.5 + .5 * sin(T * (.035 + .009 * f) + f * 1.9)) * a, .25 + .5 * cos(T * (.03 + .008 * f) + f * 2.7));
    float d = length(p - c); float w = exp(-d * d / (.16 + .05 * f)); w *= w * w;
    s += C[i] * w; ws += w; }
  return s / ws;
}
void main() {
  float a = R.x / R.y; vec2 uv = gl_FragCoord.xy / R; vec2 p = vec2(uv.x * a, uv.y);
  float sw = W.y * exp(-pow((p.x - W.x) / W.z, 2.));
  float d = length((p - vec2(E.x, E.y + sw)) / E.zw);
  vec3 f = field(p, a);
  float light = L.y * (1. + G.y * (exp(-pow((p.x - G.x) / .45, 2.)) - .35));
  vec3 col; float al;
  if (d < 1.) { col = mix(D, mix(f, D, smoothstep(0., 1., (1. - d) / L.z)), clamp(light, 0., 1.)); al = 1.; }
  else { col = f; al = clamp(exp(-(d - 1.) * L.x) * light, 0., 1.); }
  col += (hs(gl_FragCoord.xy + fract(T * 3.7) * 97.) - .5) * .022;
  o = vec4(col * al, al);
}`;
  const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
  let U = null;
  if (gl) {
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const cache = {}; U = n => cache[n] ?? (cache[n] = gl.getUniformLocation(pr, n));
    }
  }

  // ------------------------------------------------------------ what the frame draws (moved only through to())
  const REST = .30, RX = 1.7, RY = 1.25;
  let look = nightNow() ? 'night' : 'dawn';
  const L0 = LOOK[look];
  const S = { top: still ? REST : -.12, k: L0.k, rim: L0.rim, light: still ? L0.light : .4, gx: .5, gs: 0, swx: .5, swh: 0, mix: 1, time: 0 };
  let palFrom = MOTHER, palTo = MOTHER, deepFrom = L0.deep, deepTo = L0.deep;
  const mixed = () => ({ c: palFrom.map((c, i) => c.map((v, j) => v + (palTo[i][j] - v) * S.mix)), d: deepFrom.map((v, j) => v + (deepTo[j] - v) * S.mix) });
  const paint = (cols, deep, dur = 1400) => { const m = mixed(); palFrom = m.c; deepFrom = m.d; palTo = cols; if (deep) deepTo = deep; S.mix = 0; return to(S, { mix: 1 }, { dur, ease: 'sineInOut' }); };

  let last = performance.now(), drawn = false;
  const frame = now => {
    tweens = tweens.filter(t => {
      if (now < t.start) return true;
      const q = Math.min(1, (now - t.start) / t.dur), e = t.ease(q);
      for (const k in t.to) t.obj[k] = t.from[k] + (t.to[k] - t.from[k]) * e;
      if (q >= 1) { t.res(); return false; }
      return true;
    });
    const dt = Math.min(64, now - last); last = now;
    if (!still) S.time += dt / 1000;
    if (U && !document.hidden) {
      const s = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(cv.clientWidth * s), h = Math.round(cv.clientHeight * s);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const a = w / h, m = mixed();
      gl.viewport(0, 0, w, h);
      gl.uniform2f(U('R'), w, h); gl.uniform1f(U('T'), S.time + 30);
      gl.uniform3fv(U('C'), new Float32Array(m.c.flat())); gl.uniform3fv(U('D'), new Float32Array(m.d));
      gl.uniform4f(U('E'), a * .5, S.top - RY, RX * a / 1.6, RY);
      gl.uniform4f(U('L'), S.k, S.light, S.rim, 1);
      gl.uniform2f(U('G'), S.gx * a, S.gs);
      gl.uniform3f(U('W'), S.swx * a, S.swh, .22);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!drawn) { drawn = true; cv.classList.add('live'); }
    }
    requestAnimationFrame(frame);
  };
  if (U) requestAnimationFrame(frame);

  // ------------------------------------------------------------ the page
  const hero = document.getElementById('hz-hero'), title = document.getElementById('hz-title');
  const form = document.getElementById('fl-locus'), input = document.getElementById('fl-ask'), ghost = document.getElementById('hz-ghost'), read = document.getElementById('fl-read');
  const door = document.getElementById('hz-door'), close = document.getElementById('hz-close');
  const made = document.getElementById('hz-made'), madeH = document.getElementById('hz-made-h'), madeP = document.getElementById('hz-made-p');
  const PLACEHOLDER = input.getAttribute('placeholder');
  let busy = false, open = false, steps = [];
  const words = (el, text) => { el.replaceChildren(...text.split(' ').map((w, i) => Object.assign(document.createElement('span'), { className: 'w', textContent: `${w} ` })));
    [...el.children].forEach((s, i) => s.style.setProperty('--i', i)); };

  // the entrance: the hill rises, the light comes up, then the words
  words(title, title.textContent.trim()); title.classList.add('enter');
  [form, read, hero.querySelector('.hz-starts'), hero.querySelector('.hz-next'), door].filter(Boolean).forEach((el, i) => { el.style.setProperty('--d', `${700 + i * 90}ms`); el.classList.add('hz-rise'); });
  to(S, { top: REST }, { dur: 2200, ease: 'expoOut' });
  to(S, { light: L0.light }, { dur: 1600, ease: 'sineInOut', delay: 300 });

  // the field's words: a ghost that can change softly (the placeholder stays for screen readers and without JS)
  const say = text => {
    if (ghost.textContent === text) return;
    ghost.classList.add('out'); clearTimeout(say.k);
    say.k = setTimeout(() => { ghost.textContent = text; ghost.classList.remove('out'); }, still ? 0 : 160);
  };
  ghost.textContent = PLACEHOLDER;
  // back from Vetto's question (/light?ask=…): the person's words are already in the field
  form.classList.toggle('typed', !!input.value);

  // what Vetto understood: one line, and the band takes the plan's colours
  const money = n => `${Number(n).toFixed(2).replace(/\.00$/, '')} USD`;
  const reads = new Map();
  // format: one the person picked under Vetto's question (data-format), which wins over the words
  const understand = async (ask, format = '') => {
    if (!ask || ask.length < 4) return null;
    const key = `${ask}|${format}`;
    if (reads.has(key)) return reads.get(key);
    try { const j = await (await fetch(`/flows/api/read?ask=${encodeURIComponent(ask)}${format ? `&format=${encodeURIComponent(format)}` : ''}`, { credentials: 'same-origin' })).json(); if (j.ok) { reads.set(key, j); return j; } } catch {}
    return null;
  };
  // Vetto does not know what to make yet (8 Dec 2026, "make me a logo" drew 3 videos): its question, not a plan
  const line = j => {
    if (!j) { read.textContent = ''; return; }
    if (j.known === false) { read.textContent = j.say; return; }
    // the plan is drawn only after the talk (lib/talk.js): here only what it reads as, and that Vetto asks first
    const made = j.steps.find(x => /^make_/.test(x.kind));
    read.innerHTML = `<b>${made ? made.label : `${j.steps.length} steps`}</b> · Vetto checks what it knows, asks what is missing, then proposes a way`;
  };
  const show = async (ask, { line: withLine = true, format = '' } = {}) => {
    const j = await understand(ask, format);
    if (ask !== (input.value.trim() || pointing)) return;
    steps = j?.steps || [];
    if (withLine) line(j);
    paint(paletteFor(steps), null, 1200);
  };

  // where the caret is, as a share of the screen's width: the edge swells under it
  const meas = document.createElement('canvas').getContext('2d');
  const caretX = () => {
    meas.font = getComputedStyle(input).font;
    const r = input.getBoundingClientRect(), w = meas.measureText(input.value.slice(0, input.selectionStart ?? input.value.length)).width;
    return Math.min(r.right, r.left + w) / innerWidth;
  };
  const swell = async () => {
    const x = caretX();
    to(S, { swx: x, gx: x }, { dur: 600, ease: 'quintOut' });
    await to(S, { swh: .018, gs: .9 }, { dur: 260, ease: 'cubicOut' });
    to(S, { swh: 0 }, { dur: 1400, ease: 'expoOut' });
    clearTimeout(swell.k); swell.k = setTimeout(() => to(S, { gs: 0 }, { dur: 1800, ease: 'sineInOut' }), 900);
  };
  let typing = 0, pointing = '';
  input.addEventListener('input', () => {
    form.classList.toggle('typed', !!input.value);
    swell();
    clearTimeout(typing);
    typing = setTimeout(() => { const q = input.value.trim(); if (q.length < 4) { read.innerHTML = ''; paint(MOTHER, null, 1200); } else show(q); }, 220);
  });
  input.addEventListener('focus', () => { if (!busy && !open) to(S, { top: REST + .02 }, { dur: 900, ease: 'expoOut' }); });
  input.addEventListener('blur', () => { if (!busy && !open) to(S, { top: REST }, { dur: 1200, ease: 'expoOut' }); });
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !document.querySelector(':popover-open')) { e.preventDefault(); input.focus(); }
    if (e.key === 'Escape' && open) plans(false);
  });

  // the starts: pointing shows the ask and its colours; a click makes it
  hero.querySelectorAll('.hz-starts button').forEach(b => {
    const ask = b.dataset.ask, format = b.dataset.format || '';
    const on = () => { if (input.value || busy) return; pointing = ask; say(ask || 'An empty plan, your own steps'); if (ask) show(ask, { line: false, format });
      to(S, { gs: .5, gx: (b.getBoundingClientRect().left + b.offsetWidth / 2) / innerWidth }, { dur: 900, ease: 'expoOut' }); };
    const off = () => { if (input.value || busy) return; pointing = ''; say(PLACEHOLDER); paint(MOTHER, null, 1200); to(S, { gs: 0 }, { dur: 1200, ease: 'sineInOut' }); };
    b.addEventListener('pointerenter', on); b.addEventListener('focus', on); b.addEventListener('pointerleave', off); b.addEventListener('blur', off);
    b.form.addEventListener('submit', e => { e.preventDefault(); make(b.form, ask || 'An empty plan', format); });
  });
  form.addEventListener('submit', e => { e.preventDefault(); if (!input.value.trim()) { input.focus(); return; } make(form, input.value.trim()); });

  // Make it: the hill comes up over everything with the ask, and stays while Vetto reads it (8 Dec 2026: a talk first,
  // lib/talk.js; the plan is drawn only after a way is picked). Tips while it thinks (the interview, [15:15]).
  const TIPS = ['Vetto is reading what it already knows', 'Nothing is posted without your yes', 'Every paid step stops for a yes first', 'You can change every step after'];
  async function make(f, name, format = '') {
    if (busy) return; busy = true;
    const j = name ? await understand(name, format) : null;
    input.blur(); hz.classList.add('making'); hero.classList.add('away');
    if (j?.steps?.length) paint(paletteFor(j.steps), null, 900);
    await to(S, { top: 1.32, light: LOOK[look].light * 1.1 }, { dur: 1500, ease: 'expoInOut' });
    root.classList.add('hz-up');
    words(madeH, name);
    const empty = f.action.endsWith('/flows/new');
    let i = 0; const tip = () => { madeP.textContent = empty ? 'Opening an empty plan' : `${TIPS[i++ % TIPS.length]}…`; };
    tip(); if (!empty) setInterval(tip, 2600);
    made.classList.add('on');
    await wait(empty ? 1100 : 500);
    HTMLFormElement.prototype.submit.call(f);
  }
  // back from the plan with the browser's Back: the page comes from the cache still risen, so put it at rest
  addEventListener('pageshow', e => { if (!e.persisted) return;
    busy = false; hz.classList.remove('making'); hero.classList.remove('away'); made.classList.remove('on'); root.classList.remove('hz-up');
    to(S, { top: REST, light: LOOK[look].light }, { dur: 1400, ease: 'expoOut' }); });

  // Your plans: the hill rises to hold them
  function plans(want) {
    if (busy || open === want || !door) return;
    open = want;
    hz.classList.toggle('plans-open', want); hero.classList.toggle('away', want);
    door.setAttribute('aria-expanded', String(want));
    to(S, { top: want ? .68 : REST }, { dur: 1300, ease: 'expoInOut' }).then(() => { if (!want) shift(); });
    if (want) setTimeout(() => close.focus({ preventScroll: true }), 400); else door.focus({ preventScroll: true });
  }
  door?.addEventListener('click', () => plans(true));
  close?.addEventListener('click', () => plans(false));

  // Dawn → Night (and back) while the page is open: a slow move, never a jump
  function shift() {
    const want = nightNow() ? 'night' : 'dawn';
    if (want === look || busy || open) return;
    look = want; const L = LOOK[want];
    root.classList.toggle('hz-night', want === 'night');
    paint(paletteFor(steps), L.deep, 2000);
    to(S, { k: L.k, rim: L.rim }, { dur: 2200, ease: 'sineInOut' });
    if (want === 'night') { S.gx = .5; to(S, { light: L.light, gs: 1.1 }, { dur: 1800, ease: 'sineInOut' }).then(() => to(S, { gs: 0 }, { dur: 2400, ease: 'sineInOut' })); }
    else to(S, { light: L.light, gs: 0 }, { dur: 1800, ease: 'sineInOut' });
  }
  if (!pinned) setInterval(shift, 20000);
}
