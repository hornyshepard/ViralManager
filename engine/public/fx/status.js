/* Ask Vetto, part A: the status line (PLAN-ALIVE.md part 13, 2 Nov 2026). lib/html.js draws the pill at the bottom right
   with today's line and a still dot; this keeps the line fresh from /status.json (every 60 s while the tab is visible)
   and puts the ReactDrops FluidAgentOrb in the dot's place, in the colours of the page's space (--k-0 … --k-4; indigo
   on the hub and on Atlas, like the prototype). The orb's state follows the data: in progress → thinking, finished in
   the last 10 minutes → speaking, otherwise idle. With reduced motion or no WebGL the dot stays.
   A click on the pill opens the search (it carries data-cmdk, public/fx/cmdk.js). Uses public/fx/alive.js. */
(() => {
  const pill = document.querySelector('.vstatus');
  if (!pill) return;
  // the same line as a dot in the top bar (a phone, a short screen: lib/html.js vettoDot); it keeps a still dot, no orb
  const dot = document.querySelector('.vstatus-bar'), dotLine = dot?.querySelector('.vstatus-line');
  const line = pill.querySelector('.vstatus-line'), host = pill.querySelector('.vstatus-orb');
  const A = window.VettoAlive;
  const gl = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };
  const alive = A && !A.still() && gl();

  // a CSS colour (oklch) as hex, for the shader (the same way as public/fx/kit.js)
  const pen = alive ? document.createElement('canvas').getContext('2d', { willReadFrequently: true }) : null;
  const hex = (v) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = v; pen.fillRect(0, 0, 1, 1);
    return `#${[...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((x) => x.toString(16).padStart(2, '0')).join('')}`; };
  const colours = () => {
    const cs = getComputedStyle(document.body), root = getComputedStyle(document.documentElement);
    const k = (i) => cs.getPropertyValue(`--k-${i}`).trim(), v = (name) => hex(root.getPropertyValue(`--${name}`).trim());
    if (!k(0) || document.body.dataset.space === 'atlas') return { baseColor: v('v-indigo'), colorA: v('v-pink'), colorB: v('white'), colorC: v('v-cyan') };
    return { baseColor: hex(k(2)), colorA: hex(k(4)), colorB: hex(k(0)), colorC: hex(k(1)) };
  };

  let col = null, shown = pill.dataset.state || 'idle', failed = false;
  const orb = (state) => {
    // not while the pill is hidden (a phone, a short screen): the dot in the bar stands for it then
    if (!alive || failed || getComputedStyle(pill).display === 'none') return;
    col ??= colours();
    A.now(host, 'FluidAgentOrb', { size: 40, state, ...col }).catch(() => { failed = true; }); // the dot stays
  };

  const put = (s) => {
    if (!s || typeof s.line !== 'string') return;
    line.textContent = s.line;
    pill.title = (s.lines || [s.line]).join('\n');
    if (dot) { dotLine.textContent = s.line; dot.title = pill.title; if (s.state) dot.dataset.state = s.state; }
    if (s.state && s.state !== shown) { shown = s.state; pill.dataset.state = s.state; orb(s.state); }
  };
  const refresh = () => fetch('/status.json', { headers: { accept: 'application/json' }, credentials: 'same-origin' })
    .then((r) => (r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : null)).then(put).catch(() => {});

  // the orb once the page is drawn, then a fresh line every minute while the tab is seen
  if (alive) requestAnimationFrame(() => orb(shown));
  setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
})();
