// Round 16 frame (2 Nov 2026): one dashboard per space, in the round 5 look (cards5.js), desktop only.
// His corrections of 2 Nov beat round 5: (1) desktop only; (2) the top bar holds THIS space's tabs, the corner drawing
// opens the switcher; (3) every space has its own dashboard with its own blocks and data, animated; (4) each dashboard is
// customisable on its own (Arrange, Pin, Veto, + Add, Reset, tabs), saved per space; (5) no coloured blur or glow.
// A space is one file, spaces/<key>.js, that calls R16.space('<key>', {...}); README.md has the API.
// In the engine (rebrand stage 0b, 2 Nov 2026): the dashboard draws inside #r16 on a space's base page (/, /core, /lens…);
// the engine's frame (stage 0a) draws the top bar, the switcher and Ask Vetto, so those parts of the prototype are gone.
// The data is live (GET /r16/data.json, lib/r16-data.js); never sample numbers (FULL is always false here).
(() => {
  const ROOT = document.getElementById('r16'); if (!ROOT) return;
  const BASE = '/static/r16/';
  const D = window.VETTO_DATA, FULL = false;
  const Q = new URLSearchParams(location.search);
  const ORDER = ['hub', 'core', 'lens', 'studio', 'signal', 'stage', 'atlas'];
  const SPACES = {
    hub: { name: 'Hub', c: '#6B57F5', ink: 'vetto', line: 'Taste is a veto.', fact: 'Everything, in one place' },
    core: { name: 'Core', c: '#5B4BFF', ink: 'core', line: 'Know who you are before you post.', fact: 'Who we are' },
    lens: { name: 'Lens', c: '#1FC8E8', ink: 'lens', line: 'See what your audience already sees.', fact: 'What we save and read' },
    studio: { name: 'Studio', c: '#F0559F', ink: 'studio', line: 'From a saved post to a posted piece.', fact: 'What we make' },
    signal: { name: 'Signal', c: '#22B51F', ink: 'signal', line: 'Stop counting posts. Start counting ideas.', fact: 'What we measure' },
    stage: { name: 'Stage', c: '#F58A1F', ink: 'stage', line: 'Your best idea deserves a bigger stage.', fact: 'What we scale' },
    atlas: { name: 'Atlas', c: '#421DFC', ink: 'atlas', line: 'Your whole brand, on one map.', fact: 'The whole map', spectrum: true },
  };
  const HERE = ORDER.includes(ROOT.dataset.space) ? ROOT.dataset.space : 'hub';
  // an adjacent page of the space (dash.html?space=studio&page=calendar): pages/<space>-<page>.js, R16.page(); under the
  // space's top bar, with no dashboard head (the head is the base page's only, the team 2 Nov)
  const PAGE = null;   // the adjacent pages stay the engine's own pages for now (R16.pageHref maps them)
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  // ' too: blocks put JSON in single-quoted attributes (T.focus), and a why with an apostrophe broke Focus
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (n) => (typeof n === 'number' && isFinite(n) ? n.toLocaleString('en') : String(n ?? '—'));
  // a number that counts up when its block rises in (1,100 ms, quartic); a text value is shown as it is
  const count = (n, tag = 'b') => (typeof n === 'number' && isFinite(n) ? `<${tag} data-count="${n}">${num(n)}</${tag}>` : `<${tag}>${esc(n)}</${tag}>`);
  const store = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? fallback; } catch (e) { return fallback; } };
  const keep = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private window: this view only */ } };

  // ---------- colour (cards5.js paint and gradients, decided 1 Nov on gradients2.html) ----------
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16));
  const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v * (1 - t) + hex(b)[i] * t).toString(16).padStart(2, '0')).join('');
  const lum = (h) => hex(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // Atlas's seven colours (his slide, 1 Nov), in hue order; they live only inside gradients
  const SPEC = ['#FF2A2A', '#FF9F45', '#FFD81F', '#1FEA6E', '#3DDCFF', '#3D1CFF', '#FF4CB5'];
  const specAt = (t) => { const x = Math.max(0, Math.min(1, t)) * (SPEC.length - 1), i = Math.min(SPEC.length - 2, Math.floor(x)), f = x - i, [a, b] = [hex(SPEC[i]), hex(SPEC[i + 1])];
    return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * f).toString(16).padStart(2, '0')).join(''); };
  const DRIFT = { core: 1, lens: 1, studio: -1, signal: 1, stage: -1, atlas: 1 };
  const toHsl = (h) => { const [r, g, b] = hex(h).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; const hh = !d ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(hh * 60 + 360) % 360, s * 100, l * 100]; };
  // the twelve fields (gradients2.html): our own blends from the base hue only; [lightness, saturation shift, position]
  const FIELDS = { mist: [180, [[96, -10, 0], [88, 0, 100]]], blush: [135, [[90, 0, 0], [78, 5, 100]]], rise: [0, [[78, 5, 0], ['b', 0, 100]]], base: [45, [['b', 0, 0], ['b-8', 3, 100]]],
    lift: [0, [['b-24', 5, 0], ['b', 0, 100]]], deep: [160, [['b', 0, 0], ['b-24', 5, 100]]], dusk: [180, [['b-22', 5, 0], [12, 0, 100]]], velvet: [135, [[30, 0, 0], [16, 0, 100]]],
    sweep: [120, [[92, -5, 0], ['b', 0, 55], ['b-20', 5, 100]]], band: [90, [[84, 0, 0], ['b', 0, 50], [84, 0, 100]]], paper: [180, [['paper', 0, 0], [90, -5, 100]]], night: [200, [[14, 0, 0], ['b-10', 5, 70], ['b', 0, 100]]] };
  function paint(key) {
    const c = SPACES[key].c, r = ROOT.style;   // on #r16, never on :root: the engine's --g1… are its spacing
    const fill = mix(c, '#FFFFFF', 0.82); let t = 0.2, deep = mix(c, '#1C1A1B', t);
    while ((contrast(deep, fill) < 4.6 || contrast(deep, '#FFFFFF') < 4.6) && t < 0.9) deep = mix(c, '#1C1A1B', (t += 0.05));
    [['--acc', c], ['--acc-fill', fill], ['--acc-deep', deep], ['--acc-edge', mix(c, '#FFFFFF', 0.45)], ['--acc-top', mix(c, '#FFFFFF', 0.9)], ['--acc-bottom', mix(c, '#FFFFFF', 0.74)],
      ['--acc-soft', mix(c, '#E9E7E3', 0.45)], ['--acc-pale', mix(c, '#FFFFFF', 0.93)]].forEach(([k, v]) => r.setProperty(k, v));
    if (key === 'atlas' || key === 'hub') {
      // Atlas, and the hub outside any space: a neutral UI ramp (paper to ink); the seven colours only as thin lines and
      // shaders (the old Vetto ramp of round 5's hub was retired with the old spectrum, 1 Nov 18:53)
      ['#F4F3F1', '#E4E2DE', '#8A8580', '#3A3735', '#1C1A1B'].forEach((v, i) => r.setProperty(`--g${i}`, v));
      [['--acc', '#1C1A1B'], ['--acc-deep', '#1C1A1B'], ['--acc-fill', '#EFEEEB'], ['--acc-edge', '#CFCCC6'], ['--acc-pale', '#F4F3F1']].forEach(([k, v]) => r.setProperty(k, v));
      const N = { mist: '#F4F3F1', blush: '#EFEEEB', rise: 'linear-gradient(0deg, #E4E2DE, #F4F3F1)', base: '#F2F2F2', lift: 'linear-gradient(0deg, #3A3735, #8A8580)', deep: '#2A2826', dusk: '#1C1A1B',
        velvet: 'linear-gradient(135deg, #3A3735, #1C1A1B)', sweep: `linear-gradient(120deg, ${SPEC.join(', ')})`, band: 'linear-gradient(90deg, #E4E2DE, #F4F3F1 50%, #E4E2DE)', paper: 'linear-gradient(180deg, #F4F3F1, #EDECE9)', night: '#121111' };
      Object.entries(N).forEach(([k, v]) => r.setProperty(`--f-${k}`, v));
      SPEC.forEach((v, i) => { r.setProperty(`--s${i}`, v); r.setProperty(`--a${i}`, v); r.setProperty(`--d${i}`, v); });
      r.setProperty('--spec', SPEC.join(', '));
    } else if (key === 'hub') {
      // the hub, outside any space: the Vetto ramp
      ['#EDEAF7', '#73DFFC', '#6B57F5', '#EA5BB3', '#2A1460'].forEach((v, i) => r.setProperty(`--g${i}`, v));
      const N = { mist: 'linear-gradient(180deg, #F4F1EC, #ECE8F6)', blush: 'linear-gradient(135deg, #F8DE52, #F2A65E 50%, #EA5BB3)', rise: 'linear-gradient(0deg, #ECE8F6, #73DFFC)', base: 'linear-gradient(135deg, #73DFFC, #6B57F5)',
        lift: 'linear-gradient(0deg, #2A1460, #6B57F5)', deep: 'linear-gradient(160deg, #6B57F5, #2A1460)', dusk: 'linear-gradient(180deg, #3D2BA0, #1A0E3A)', velvet: 'linear-gradient(135deg, #2A1460, #1A0E3A)',
        sweep: 'linear-gradient(120deg, #ECE8F6, #6B57F5 55%, #2A1460)', band: 'linear-gradient(90deg, #ECE8F6, #73DFFC 50%, #ECE8F6)', paper: 'linear-gradient(180deg, #F4F1EC, #EDEAF7)', night: 'linear-gradient(200deg, #1A0E3A, #3D21F2 70%, #73DFFC)' };
      Object.entries(N).forEach(([k, v]) => r.setProperty(`--f-${k}`, v));
    } else {
      const [H, S, L] = toHsl(c), k = DRIFT[key] || 1, w = (x) => ((x % 360) + 360) % 360, s = Math.round(S), l = Math.round(L);
      [`hsl(${w(H)} ${Math.min(70, s)}% 95%)`, `hsl(${w(H + k * 3)} ${Math.min(95, s + 5)}% ${Math.round((l + 95) / 2)}%)`, c, `hsl(${w(H + k * 7)} ${Math.min(95, s + 8)}% ${Math.max(18, l - 20)}%)`, `hsl(${w(H + k * 11)} ${Math.min(80, s)}% 11%)`]
        .forEach((v, i) => r.setProperty(`--g${i}`, v));
      const Lv = (v) => (v === 'b' ? L : typeof v === 'string' && v.startsWith('b-') ? Math.max(8, L - +v.slice(2)) : v);
      Object.entries(FIELDS).forEach(([name, [deg, stops]]) => r.setProperty(`--f-${name}`, `linear-gradient(${deg}deg, ${stops.map(([lv, ds, pos]) => {
        if (lv === 'paper') return `#F4F1EC ${pos}%`; if (lv === 'b' && !ds) return `${c} ${pos}%`;
        const lt = Lv(lv), drift = ((L - lt) / 90) * 4 * k; return `hsl(${w(H + drift)} ${Math.round(Math.min(100, Math.max(20, S + ds)))}% ${Math.round(lt)}%) ${pos}%`; }).join(', ')})`));
    }
    if (key !== 'atlas') { ['--g1', '--g1', '--g2', '--g2', '--g2', '--g3', '--g3'].forEach((v, i) => r.setProperty(`--a${i}`, `var(${v})`)); ['--g2', '--g2', '--g3', '--g3', '--g3', '--g4', '--g4'].forEach((v, i) => r.setProperty(`--d${i}`, `var(${v})`)); }
    // the recipes, light to dark: Full, Light, Dark, Airy duo, Deep duo, Middle trio
    [['--full', '0,1,2,3,4'], ['--light', '0,1,2'], ['--dark', '2,3,4'], ['--airy', '1,2'], ['--deepduo', '3,4'], ['--trio', '1,2,3']].forEach(([k, idx]) => r.setProperty(k, idx.split(',').map((i) => `var(--g${i})`).join(', ')));
    // words over colour are white or ink, chosen by the worst stop they sit on (the hero drawing too, never its own colour)
    const st = getComputedStyle(ROOT), worst = [1, 2].map((i) => toHexAny(st.getPropertyValue(`--g${i}`).trim())).filter(Boolean);
    const onLight = worst.length && worst.every((h) => contrast(h, '#1C1A1B') > contrast(h, '#FFFFFF'));
    r.setProperty('--hero-ink', onLight ? 'brightness(0)' : 'brightness(0) invert(1)');
  }
  const probe = document.createElement('canvas').getContext('2d');
  function toHexAny(v) { if (!v) return null; probe.fillStyle = '#000'; probe.fillStyle = v; const o = probe.fillStyle; return o.startsWith('#') ? o : null; }
  const ramp = () => [0, 1, 2, 3, 4].map((i) => toHexAny(getComputedStyle(ROOT).getPropertyValue(`--g${i}`).trim()) || '#888888');

  // ---------- marks: line icons for controls, ink drawings for spaces, the minimal ink icons for steps ----------
  const I = {
    right: '<path d="M9.5 6l6 6-6 6"/>', keep: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', veto: '<path d="M6 6l12 12M18 6L6 18"/>', chat: '<path d="M5 6h14v9H9l-4 3z"/>',
    mic: '<rect x="9" y="4" width="6" height="10" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    out: '<path d="M7 17L17 7M9 7h8v8"/>', plus: '<path d="M12 5v14M5 12h14"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>', flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>', arrange: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="4" rx="1.5"/><rect x="13" y="10" width="7" height="10" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/>',
    reset: '<path d="M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4"/>', user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 19.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6"/>', leave: '<path d="M14 5H6v14h8M10 12h10M17 9l3 3-3 3"/>', search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>', undo: '<path d="M9 7L5 11l4 4M5 11h9a5 5 0 0 1 0 10h-2"/>',
  };
  const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k] || ''}</svg>`;
  const icon = (k) => `${BASE}icons/${(SPACES[k] && SPACES[k].ink) || k}-ink.svg`;
  const glyph = (k) => (window.VETTO_ICONS ? VETTO_ICONS.svg(k, 'minimal', 'var(--acc)', '#1C1A1B', 'b-gl') : '');
  const av = (name, c, cls = '') => `<span class="b-av ${cls}" style="background:${c}">${esc(String(name)[0] || '?')}</span>`;
  const shades = (c) => [c, mix(c, '#1C1A1B', 0.3), mix(c, '#FFFFFF', 0.35), mix(c, '#1C1A1B', 0.5)];
  const soft = (s) => esc(s).replace(/\[([^\]]*)\]/g, '<span>$1</span>');

  // ---------- charts: the gallery structures of r5charts.js, with each space's own data ----------
  // ink hatching for the whole; the one value that matters in the space's gradient url(#cA); words stay ink (bold for
  // emphasis), never coloured. Each returns a block body.
  const CH = (() => {
    const INK = '#1C1A1B', H1 = 'rgba(28,26,27,.34)', H2 = 'rgba(28,26,27,.14)', MUTE = '#77726D', A = 'url(#cA)';
    const t = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 11}" fill="${o.hi ? INK : o.fill || MUTE}" font-weight="${o.hi ? 700 : o.w || 400}" text-anchor="${o.a || 'start'}">${esc(s)}</text>`;
    const L = (x1, y1, x2, y2, c = INK, w = 1, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
    const box = (w, h, body, note = '') => `<div class="r5ch">${note}<svg class="ch" viewBox="0 0 ${w} ${h}" fill="none">${body}</svg></div>`;
    const dl = (i, step = 0.05, base = 0.1) => `style="--dl:${(base + i * step).toFixed(2)}s"`;
    const drawn = (d, c = INK, w = 1.4, len = 900) => `<path class="draw" d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" filter="url(#inkf)" style="--len:${len};--dl:.1s"/>`;
    const big = (v, line) => `<div class="big">${typeof v === 'number' ? `<span data-count="${v}">${num(v)}</span>` : esc(v)}</div>${line ? `<p class="q" style="margin:6px 0 14px">${esc(line)}</p>` : ''}`;
    const sum = (rows) => rows.reduce((a, r) => a + (+r[1] || 0), 0);
    return {
      // vertical hatching per amount, an ink cap; the chosen one in colour. rows [[label, n]], sel index (default: the biggest)
      hatch(rows, { sel } = {}) { const n = Math.max(1, rows.length), W = 360, H = 190, b = 160, gap = 8, cw = Math.min(40, (W - gap * (n - 1)) / n), max = Math.max(1, ...rows.map((r) => +r[1] || 0));
        const s = sel ?? rows.reduce((m, r, i) => ((+r[1] || 0) > (+rows[m][1] || 0) ? i : m), 0);
        return box(W, H, rows.map(([l, v], i) => { const x = i * (cw + gap), h = ((+v || 0) / max) * 130, on = i === s && v > 0, c = on ? A : H1, k = Math.max(2, Math.floor(cw / 4.3));
          return `<g class="grow" ${dl(i)} filter="url(#inkf)">${h ? Array.from({ length: k }, (_, j) => L(x + 2 + j * 4.3, b, x + 2 + j * 4.3, b - h, c, on ? 1.3 : 1)).join('') : ''}${L(x, b - h, x + cw, b - h, on ? A : INK, 1.5)}</g>${t(x + cw / 2, H - 6, l, { a: 'middle', hi: on })}`; }).join('')); },
      // a stem and a dot each; the chosen dot filled
      lolli(rows, { sel } = {}) { const n = Math.max(1, rows.length), W = 360, H = 190, b = 160, step = (W - 30) / Math.max(1, n - 1), max = Math.max(1, ...rows.map((r) => +r[1] || 0));
        const s = sel ?? rows.length - 1;
        return box(W, H, L(0, b, W, b, H2) + rows.map(([l, v], i) => { const x = 15 + i * step, y = b - ((+v || 0) / max) * 125, on = i === s;
          return `<g class="grow" ${dl(i)}>${L(x, b, x, y, on ? A : INK, on ? 1.6 : 1.1)}</g><circle class="pop" ${dl(i, 0.05, 0.5)} cx="${x}" cy="${y}" r="${on ? 6 : 4.5}" fill="${on ? A : '#fff'}" stroke="${on ? A : INK}" stroke-width="1.4"/>${n <= 12 || i % 2 === 0 ? t(x, H - 6, l, { a: 'middle', hi: on }) : ''}`; }).join('')); },
      // one ink line over a hatched floor; the last point carries the number. rows [[label, value]] (already summed if cumulative)
      line(rows, { unit = '' } = {}) { const W = 360, H = 190, b = 160, n = Math.max(2, rows.length), max = Math.max(1, ...rows.map((r) => +r[1] || 0)), pts = rows.map(([, v], i) => [10 + (i / (n - 1)) * 340, b - ((+v || 0) / max) * 128]);
        if (pts.length < 2) pts.push([350, pts[0] ? pts[0][1] : b]);
        let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], m = (x0 + x1) / 2; d += ` C${m},${y0} ${m},${y1} ${x1},${y1}`; }
        const [ex, ey] = pts[pts.length - 1], last = rows.length ? rows[rows.length - 1][1] : 0, id = 'u' + Math.random().toString(36).slice(2, 7);
        return box(W, H, `<defs><pattern id="vh${id}" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0V4" stroke="${H2}" stroke-width="1"/></pattern><clipPath id="cl${id}"><path d="${d} L${ex},${b} L${pts[0][0]},${b} Z"/></clipPath></defs>
          <rect x="0" y="0" width="${W}" height="${b}" fill="url(#vh${id})" clip-path="url(#cl${id})"/>${L(0, b, W, b, H1)}${drawn(d, INK, 1.6)}<circle class="pop" style="--dl:1.2s" cx="${ex}" cy="${ey}" r="5" fill="${A}" stroke="${A}" stroke-width="1.4"/>${t(ex - 10, ey - 12, `${num(last)}${unit ? ' ' + unit : ''}`, { a: 'end', hi: true, size: 12 })}${rows.map(([l], i) => (i % Math.ceil(rows.length / 6) ? '' : t(10 + (i / (n - 1)) * 340, H - 6, l, { a: 'middle' }))).join('')}`); },
      // one line cut in parts; the biggest part in colour. rows [[label, n]]
      split(rows) { const W = 360, H = 120, tot = Math.max(1, sum(rows)); let x = 0, out = `<defs><pattern id="dh" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V4" stroke="${H1}" stroke-width="1"/></pattern></defs>`;
        const top = rows.reduce((m, r, i) => (r[1] > rows[m][1] ? i : m), 0);
        rows.forEach(([l, c], i) => { const w = Math.max(2, (c / tot) * (356 - rows.length * 4)), on = i === top && c > 0; out += `<rect class="growx" ${dl(i, 0.08)} x="${x}" y="22" width="${w}" height="26" rx="3" fill="${on ? A : 'url(#dh)'}" stroke="${on ? A : INK}" stroke-width="1.2" filter="url(#inkf)"/>${t(x, 70, num(c), { hi: on, fill: INK, w: 500, size: 13 })}${w > 30 ? t(x, 86, String(l).length > w / 6 ? String(l).slice(0, Math.max(3, Math.floor(w / 6) - 1)) + '…' : l, {}) : ''}`; x += w + 4; });
        return box(W, H, out); },
      // a ranking on dotted hairlines: every dot in the space's colour, the first full and the rest light (25 Nov 2026:
      // they were ink, a black accent). rows [[label, n]]
      dots(rows) { const W = 360, H = Math.max(60, 16 + rows.length * 30), max = Math.max(1, ...rows.map((r) => r[1])), x0 = 120, wd = 210;
        return box(W, H, rows.map(([l, c], i) => { const y = 16 + i * 30, on = i === 0 && c > 0, x = x0 + (c / max) * wd;
          return `${t(0, y + 4, l, { fill: INK, size: 12 })}${L(x0, y, x0 + wd, y, H2, 1, 'stroke-dasharray="1 4"')}<circle class="pop" ${dl(i, 0.07)} cx="${x}" cy="${y}" r="5.5" fill="${A}" stroke="${A}" stroke-width="1.2"${on ? '' : ' fill-opacity=".3" stroke-opacity=".7"'}/>${t(x + 12, y + 4, num(c), { hi: on, w: 500 })}`; }).join('')); },
      // hatched stages narrowing; the narrowest (the bottleneck) in colour. rows [[label, n]]
      funnel(rows) { const W = 360, H = 10 + rows.length * 52, max = Math.max(1, ...rows.map((r) => r[1])), cx = 220, low = rows.reduce((m, f, i) => (f[1] < rows[m][1] ? i : m), 0);
        let out = `<defs><pattern id="fh" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0V4" stroke="${H1}" stroke-width="1"/></pattern></defs>`;
        rows.forEach(([l, v], i) => { const w = Math.max(6, (v / max) * 270), y = 10 + i * 52, on = i === low; out += `<rect class="growx" x="${cx - w / 2}" y="${y}" width="${w}" height="34" rx="4" fill="${on ? A : 'url(#fh)'}" stroke="${on ? A : INK}" stroke-width="1.2" filter="url(#inkf)" style="transform-origin:center;--dl:${(0.1 + i * 0.1).toFixed(2)}s"/>${t(0, y + 15, l, { fill: INK, size: 12, w: 500 })}${t(0, y + 30, num(v), { hi: on })}`; });
        return box(W, H, out); },
      // the target as an ink tick, what is done as a coloured stroke. rows [[name, done, goal]]
      bullet(rows) { const W = 360, H = 20 + rows.length * 46, max = Math.max(1, ...rows.map((r) => Math.max(r[1], r[2]))), x0 = 118, wd = 236;
        return box(W, H, rows.map(([n, done, goal], i) => { const y = 26 + i * 46;
          return `${t(0, y + 4, n, { fill: INK, size: 12, w: 500 })}${L(x0, y, x0 + wd, y, H2, 1)}${L(x0 + (goal / max) * wd, y - 10, x0 + (goal / max) * wd, y + 10, INK, 1.6, `class="grow" ${dl(i, 0.1, 0.4)}`)}${done ? L(x0, y, x0 + (done / max) * wd, y, A, 5, `class="growx" ${dl(i, 0.1, 0.6)}`) : `<circle cx="${x0}" cy="${y}" r="2.5" fill="${INK}"/>`}${t(W, y + 16, `${num(done)} / ${num(goal)}`, { a: 'end', size: 10 })}`; }).join('')); },
      // half a ring of ticks from 0 to the goal, the needle where we are; zero is said as zero
      gauge(value, goal, { label = '' } = {}) { const W = 360, H = 200, cx = 180, cy = 160, n = 31, v = Math.max(0, +value || 0), share = goal ? Math.min(1, v / goal) : 0; let out = '';
        for (let i = 0; i < n; i++) { const a = Math.PI + (i / (n - 1)) * Math.PI, bg = i % 5 === 0; out += L(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112, cx + Math.cos(a) * (bg ? 132 : 124), cy + Math.sin(a) * (bg ? 132 : 124), bg ? INK : H1, bg ? 1.5 : 1, `class="pop" ${dl(i, 0.015)}`); }
        const a = Math.PI + share * Math.PI; out += L(cx, cy, cx + Math.cos(a) * 100, cy + Math.sin(a) * 100, A, 2.4, 'class="draw" style="--len:120;--dl:.6s"') + `<circle cx="${cx}" cy="${cy}" r="6" fill="${A}"/>`;
        return box(W, H, out + `<text x="${cx}" y="${cy - 30}" text-anchor="middle" font-family="Koh Santepheap, serif" font-size="48" font-weight="300" fill="${INK}">${esc(num(value ?? 0))}</text>${t(cx, cy - 10, label || `of ${num(goal)}`, { a: 'middle' })}${t(40, cy + 22, '0', {})}${t(320, cy + 22, num(goal), { a: 'end' })}`); },
      // a hundred dots, the share filled
      waffle(on, total, { label = '' } = {}) { const W = 360, H = 200, k = total ? Math.round((on / total) * 100) : 0; let out = '';
        for (let i = 0; i < 100; i++) { const c = i % 20, r = Math.floor(i / 20), f = i < k; out += `<circle class="pop" ${dl(i, 0.008)} cx="${12 + c * 17.4}" cy="${16 + r * 26}" r="6" fill="${f ? A : 'none'}" stroke="${f ? A : H1}" stroke-width="1.2"/>`; }
        return box(W, H, out + t(0, 160, `${k} in 100`, { fill: INK, w: 500, size: 13 }) + t(0, 178, label || `${num(on)} of ${num(total)}`, {})); },
      // a ring of sixty ticks, the share in colour, the words in the middle
      ticks(share, { big: bv = '', label = '' } = {}) { const W = 360, H = 210, cx = 180, cy = 104, n = 60; let out = '';
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2, on = i < n * share, r2 = on ? 92 : 86; out += L(cx + Math.cos(a) * 72, cy + Math.sin(a) * 72, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2, on ? A : H1, on ? 2 : 1.2, `class="pop" ${dl(i, 0.012)}`); }
        return box(W, H, out + `<text x="${cx}" y="${cy + 14}" text-anchor="middle" font-family="Koh Santepheap, serif" font-size="44" font-weight="300" fill="${INK}">${esc(bv)}</text>${t(cx, cy + 34, label, { a: 'middle' })}`); },
      // the steps of one thing: done in ink, now in colour, the rest a dotted hairline
      steps(labels, done, now = done) { const W = 360, H = 100, sw = (W - (labels.length - 1) * 8) / labels.length;
        return box(W, H, labels.map((s, i) => { const x = i * (sw + 8), d = i < done, n = i === now;
          return `${d ? L(x, 40, x + sw, 40, INK, 3, `class="growx" ${dl(i, 0.1)}`) : n ? L(x, 40, x + sw * 0.45, 40, A, 3, `class="growx" ${dl(i, 0.1)}`) + L(x, 40, x + sw, 40, H1, 1.2, 'stroke-dasharray="1 4"') : L(x, 40, x + sw, 40, H1, 1.2, 'stroke-dasharray="1 4"')}
            ${t(x, 66, s, { hi: n, fill: d ? INK : MUTE, w: 500, size: 12 })}${t(x, 82, d ? 'done' : n ? 'now' : '', { size: 10 })}`; }).join('')); },
      // the number first, a sparkline under it. rows [[label, n]]
      spark(rows, { value, line = '' } = {}) { const W = 360, H = 70, n = Math.max(2, rows.length), max = Math.max(1, ...rows.map((r) => +r[1] || 0)), pts = rows.map(([, v], i) => [6 + (i / (n - 1)) * 348, 60 - ((+v || 0) / max) * 52]);
        const d = pts.length ? 'M' + pts.map((p) => p.join(',')).join(' L') : ''; const e = pts[pts.length - 1] || [354, 60];
        return box(W, H, `${d ? drawn(d, INK, 1.3) : ''}<circle class="pop" style="--dl:1.1s" cx="${e[0]}" cy="${e[1]}" r="4.5" fill="${A}"/>`, big(value ?? sum(rows), line)); },
      big,
    };
  })();

  // ---------- block templates (cards5.js T, made to take data): each returns a block BODY; the frame draws the card ----------
  const pill = (label, { solid = false, ic = '', attrs = '' } = {}) => `<button class="b-pill ${solid ? 'solid' : ''}" ${attrs}>${ic ? svg(ic) : ''}${esc(label)}</button>`;
  const T = {
    pill,
    // Hero (delivery cards): Full gradient head with big white words; moving fluid when alive. No drawing on it, still or alive (ARHITECTURA-REBRAND.md: "Hero: the space's slow fluid, no drawing on it").
    // o: { big, status, p (0..1), toLabel, tag, line, steps (5 by default) }. Block shell: 'flush', cls 'r5-hero'
    hero(o) { const n = o.steps || 5, p = Math.max(0, Math.min(1, o.p || 0));
      return `<div class="r5-hero-top r16-hero-top"><div class="al-bg r16-fluid" aria-hidden="true"></div>${HERE === 'atlas' ? atlasMap() : ''}<p>${esc(o.big)}</p></div>
        <div class="r5-hero-body"><small>status</small><b>${esc(o.status)}</b><div class="r5-dots" style="--p:${p};--bs:${p > 0 ? 100 / p : 100}%;--seg:linear-gradient(90deg, ${Array.from({ length: n }, (_, i) => `${specAt(i / (n - 1))} ${(i / (n - 1)) * 100}%`).join(', ')})">${Array.from({ length: n }, (_, i) => `<i class="${p > 0 && i / (n - 1) <= p + 1e-9 ? 'on' : ''}" style="--c:${specAt(i / (n - 1))}"></i>`).join('')}<span></span></div>
        ${o.toLabel ? `<small>${esc(o.toLabel)}</small>` : ''}<div class="r5-to">${o.tag ? `<span class="r5-tag">${esc(o.tag)}</span>` : ''}<span>${esc(o.line || '')}</span></div></div>`; },
    // KPI group (Homa): one big cell and four small; cell = [label, value, progress 0..1, delta (optional), line (big only)].
    // Block shell: 'bare'. No delta without history: leave it out rather than invent one.
    kpis(cells) { const [h, ...small] = cells;
      const cell = ([l, n, p, d, line], bigc) => `<div class="r5-kc ${bigc ? 'big r16-chrome' : ''}"><div class="r5-kh"><span>${esc(l)}</span>${d ? `<em>${svg(String(d).startsWith('-') ? 'down' : 'arrow', 'r5-up')}${esc(d)}</em>` : ''}</div><div class="r5-line"><i style="--w:${Math.max(p > 0 ? 3 : 0, Math.min(1, p || 0) * 100)}%"></i></div>${count(n)}${bigc && line ? `<p>${esc(line)}</p>` : ''}</div>`;
      return `<div class="r5-kpis">${cell(h, true)}${small.slice(0, 4).map((c) => cell(c)).join('')}</div>`; },
    // Flow: steps on a dotted canvas. steps [[glyph, title, sub, 'done'|'now'|'sleep'|'']]
    flow(steps) { const st = ([g, t, s, state]) => `<div class="b-step ${state || ''}"><span class="b-glb">${glyph(g)}</span><span class="b-grow"><b>${esc(t)}</b><small>${esc(s)}</small></span>${state === 'done' ? `<span class="b-ok">${svg('keep')}</span>` : state === 'now' ? '<span class="b-now">Now</span>' : state === 'sleep' ? `<span class="b-zz">${svg('clock')}</span>` : ''}</div>`;
      const nd = '<span class="b-link"><i></i><span class="b-nd"><i></i><i></i><i></i><i></i></span><i></i></span>';
      return `<div class="b-canvas"><div class="b-lane">${steps.map(st).join(nd)}</div></div>`; },
    // Checklist: the whole card is the tint. o: { title, line, items [[label, done]] }. Block shell: 'flush'
    checklist(o) { const now = o.items.findIndex((x) => !x[1]);
      return `<div class="b-check"><h4>${esc(o.title)}</h4><p>${esc(o.line || '')}</p><ol>${o.items.map(([l, d], i) => `<li class="${d ? 'done' : i === now ? 'now' : ''}"><span class="b-cb">${d ? svg('keep') : ''}</span><span class="b-grow">${esc(l)}</span>${svg('right', 'b-chev')}</li>`).join('')}</ol></div>`; },
    // Decide: a stack of cards, the top one readable. o: { small, text, actions html }
    deck(o) { return `<div class="b-deck"><i></i><i></i><div class="b-dcard"><small>${esc(o.small || '')}</small><p>${esc(o.text || '')}</p></div></div>${o.actions ? `<div class="b-deck-act">${o.actions}</div>` : ''}`; },
    // People: rows [[name, role, action label]]
    people(rows) { return `<div class="b-mates">${rows.map(([n, r, a], i) => `<div class="b-mate">${av(n, shades(SPACES[HERE].c)[i % 4], 'lg')}<span class="b-grow"><b>${esc(n)}</b><small>${esc(r || '')}</small></span>${a ? `<span class="b-pill sm">${svg('chat')}${esc(a)}</span>` : ''}</div>`).join('')}</div>`; },
    // Empty state: honest about zero. o: { bold, line, action, attrs }
    empty(o) { return `<p class="b-empty"><b>${esc(o.bold)}</b> <span>${esc(o.line || '')}</span></p>${o.action ? `<div class="b-empty-act">${pill(o.action, { solid: true, attrs: o.attrs || '' })}</div>` : ''}`; },
    // Insight: what Vetto noticed. o: { title, text, split [[label, value]] } (say only what the data shows)
    insight(o) { return `<div class="r5-ih">${glyph(o.glyph || 'listen')}<b>${esc(o.title || 'Vetto noticed')}</b></div><div class="r5-panel"><small>${esc(o.small || 'From the data')}</small><p>${esc(o.text)}</p></div>
      ${o.split ? `<div class="r5-split">${o.split.map(([l, v]) => `<div><small>${esc(l)}</small>${count(v)}</div>`).join('')}</div>` : ''}`; },
    // Chips: rows [[label, n]], the first one on
    chips(rows, on = 0) { return `<div class="b-chips">${rows.map(([t, n], i) => `<span class="${i === on ? 'on' : ''}">${esc(t)}<em>${num(n)}</em></span>`).join('')}</div>`; },
    // Table: o: { cols [..], rows [[cells..]], status: column index holding a status key, labels {key: word} }
    table(o) { return `<table class="b-tbl"><thead><tr>${o.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${o.rows.map((r) => `<tr>${r.map((c, j) => `<td>${j === o.status ? `<span class="b-st ${esc(c)}">${esc((o.labels || {})[c] || c)}</span>` : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`; },
    // List: rows [[name, second line]] with a rank and an initial
    list(rows) { return `<ol class="b-list">${rows.map(([n, s], i) => `<li><span class="b-rank">${i + 1}</span>${av(n, shades(SPACES[HERE].c)[i % 4])}<span class="b-grow"><b>${esc(n)}</b><small>${esc(s || '')}</small></span>${svg('right', 'b-chev')}</li>`).join('')}</ol>`; },
    // Progress rows: rows [[name, done, goal]]
    progress(rows, { title, glyph: g = 'measure' } = {}) { return `${title ? `<div class="r5-ih">${glyph(g)}<b>${esc(title)}</b></div>` : ''}<ol class="r5-prows">${rows.map(([n, done, goal], i) => `<li>${av(n, shades(SPACES[HERE].c)[i % 4])}<span class="b-grow"><span class="r5-pn"><b>${esc(n)}</b><em>${num(done)} / ${num(goal)}</em></span><span class="r5-pb"><i style="--w:${goal ? Math.max(done ? 1.5 : 0, (done / goal) * 100) : 0}%"></i></span></span>${svg('right', 'b-chev')}</li>`).join('')}</ol>`; },
    // Ring: one share around its number, a sentence beside it
    ring(share, { title = '', line = '', center = '', centerSmall = '' } = {}) { const r = 46, Lc = 2 * Math.PI * r, p = Math.max(0, Math.min(1, share || 0));
      return `${title ? `<div class="r5-ih">${glyph('approve')}<b>${esc(title)}</b></div>` : ''}<div class="r5-panel row"><p>${esc(line)}</p><span class="r5-ring"><svg viewBox="0 0 110 110"><circle cx="55" cy="55" r="${r}" fill="none" stroke="rgba(28,26,27,.08)" stroke-width="5"/><circle class="arc" cx="55" cy="55" r="${r}" fill="none" stroke="var(--acc)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${p * Lc} ${Lc}" style="--L:${Lc}" transform="rotate(-90 55 55)"/></svg><b>${Math.round(p * 100)}%</b></span></div>
        ${center !== '' ? `<div class="r5-center">${count(center)}<small>${esc(centerSmall)}</small></div>` : ''}`; },
    // Line fields (the voice cards): items [[name, state, 'cream'|'solid'|'deep', 'wave'|'blob'|'bar', foot]]. Block shell: 'bare'
    pulse(items) { return `<div class="r5-pulses">${items.map(([n, s, tone, shape, foot]) => `<div class="r5-pulse ${tone}"><div class="r5-ph"><b>${esc(n)}</b><small>${esc(s)}</small></div>
      <div class="r5-lf ${shape}">${shape === 'wave' ? Array.from({ length: 46 }, (_, j) => `<i style="--j:${j};--sc:${SPEC[Math.floor((j / 46) * SPEC.length)]}"></i>`).join('') : ''}</div><div class="r5-pf"><span>${esc(foot || '')}</span><span class="r5-play">${svg('arrow')}</span></div></div>`).join('')}</div>`; },
    // Calendar: photo cards with a glass date badge. items [{ img, day: 'YYYY-MM-DD' }]
    calendar(items) { return `<div class="r5-calrow">${items.map((x) => { const d = new Date(x.day + 'T12:00:00');
      return `<figure><img src="${esc(x.img)}" alt="${esc(x.alt || 'A saved post')}"><span class="r5-date"><b>${d.getDate()}</b>${d.toLocaleDateString('en-GB', { weekday: 'short' })}</span></figure>`; }).join('')}</div>`; },
    // Thumbs: a row of saved posts
    thumbs(imgs) { return `<div class="b-thumbs">${imgs.map((t) => `<figure><img src="${esc(t)}" alt="A saved post"></figure>`).join('')}</div>`; },
    // Fan (alive): the saves fanned out (ReactDrops FanGallery); still: a row of thumbs
    fan(imgs) { return `<div class="r16-fan" data-fan='${esc(JSON.stringify(imgs))}'><div class="now-thumbs">${imgs.slice(0, 5).map((t) => `<img src="${esc(t)}" alt="">`).join('')}</div></div>`; },
    // In focus (C of cards13): one item clear; Focus opens it big behind reeded glass. o: { img, small, title, rows [[k, v]], actions [labels] }
    focus(o) { return `<div class="al-stage"><div class="al-focus-pic"><img src="${esc(o.img)}" alt="${esc(o.title)}"><button class="b-pill al-focus-go" data-focus='${esc(JSON.stringify(o))}'>Focus</button></div></div>`; },
    // Doors: Hub and the six spaces, links to their dashboards
    doors() { return `<div class="b-doors" style="grid-template-columns:repeat(7, 1fr)">${ORDER.map((k) => `<a class="b-door ${k === HERE ? 'here' : ''}" href="${spaceHref(k)}" data-portal="${k}"><img src="${icon(k)}" alt=""><b>${SPACES[k].name}</b>${k === HERE ? '<small>You are here</small>' : ''}</a>`).join('')}</div>`; },
    // Stairs: how something built up. rows [[label, n]], read share 0..1
    stairs(rows, read = 0) { let t = 0; const c = rows.map(([d, n]) => [d, (t += n)]), tot = Math.max(1, t);
      return `<div class="r5-stairs">${c.map(([, v], i) => `<div class="r5-st" style="--i:${i};--a:${(v / tot) * 100}%;--b:${(v / tot) * read * 100}%"><i class="pale"></i><i class="full"></i></div>`).join('')}</div>`; },
  };
  // Atlas's contour map (cards5.js shader): closed rings, each one colour, stepping through the spectrum
  function atlasMap() { const n = 18, W = 600, H = 300, cx = 420, cy = 170;
    const ring = (r, ph) => { let d = ''; for (let a = 0; a <= 64; a++) { const t = (a / 64) * Math.PI * 2, k = 1 + 0.16 * Math.sin(3 * t + ph) + 0.08 * Math.cos(5 * t - ph * 1.7); d += `${a ? 'L' : 'M'}${(cx + Math.cos(t) * r * k * 1.35).toFixed(1)},${(cy + Math.sin(t) * r * k).toFixed(1)} `; } return d + 'Z'; };
    return `<svg class="r5-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g filter="url(#inkf)">${Array.from({ length: n }, (_, i) => `<path class="r5-ring" style="--i:${i}" d="${ring(210 * (1 - i / n) + 8, i * 0.35)}" fill="none" stroke="${specAt(i / (n - 1))}" stroke-width="1.8"/>`).join('')}</g></svg>`; }

  // ---------- the registry: one file per space ----------
  const REG = {}, LOADING = {}, PAGES = {};
  const spaceHref = (k) => (k === 'hub' ? '/' : `/${k}`);
  const tabHref = (l) => `${spaceHref(HERE)}${/^overview$/i.test(l) ? '' : `?tab=${encodeURIComponent(l)}`}`;
  function load(k) {
    if (REG[k]) return Promise.resolve(REG[k]);
    return (LOADING[k] ??= new Promise((done) => { const s = document.createElement('script'); s.src = `${BASE}spaces/${k}.js?v=${ROOT.dataset.v || ''}`;
      s.onload = () => done(REG[k] || null); s.onerror = () => done(null); document.head.append(s); }));
  }
  function normalise(key, def) {
    const blocks = def.blocks || {}, sections = (def.sections || []).map((s) => ({ ...s, blocks: (s.blocks || []).filter((id) => blocks[id]) }));
    let tabs = (def.tabs || []).map(([l, ids]) => [l, ids]);
    if (!tabs.length || !/^(overview|all)$/i.test(tabs[0][0])) tabs = [['Overview', null], ...tabs];
    return { ...def, key, blocks, sections, tabs };
  }
  // a block is referred to by its id on its own page, and as "space:id" when it was added from another space
  const refOf = (space, id) => (space === HERE ? id : `${space}:${id}`);
  const parse = (ref) => (ref.includes(':') ? { space: ref.split(':')[0], id: ref.split(':')[1] } : { space: HERE, id: ref });
  const blk = (ref) => { const { space, id } = parse(ref); const def = REG[space] && REG[space].blocks[id]; return def ? { def, space, id } : null; };

  // ---------- layout, per space: order, section, size, pinned, vetoed, added, tab ----------
  const LKEY = `vetto-r16-layout-${HERE}${PAGE ? '-' + PAGE : ''}`;
  let L = null;
  function layout() {
    const def = REG[HERE], base = def.sections.flatMap((s) => s.blocks.map((id) => [id, s.id]));
    const saved = store(LKEY, null);
    L = { order: [], sec: {}, size: {}, pinned: [], vetoed: [], added: [], tab: 'Overview', ...(saved || {}) };
    // a block new to the page takes its default place, so an old saved layout never pushes it to the bottom
    base.forEach(([id, s], i) => { if (!L.order.includes(id)) L.order.splice(Math.min(i, L.order.length), 0, id); if (!L.sec[id] || !def.sections.some((x) => x.id === L.sec[id])) L.sec[id] = s; });
    L.order = L.order.filter((r) => (r.includes(':') ? L.added.includes(r) : !!def.blocks[r]));
    L.added.forEach((r) => { if (!L.order.includes(r)) L.order.unshift(r); if (!L.sec[r]) L.sec[r] = def.sections[0] && def.sections[0].id; });
    if (!def.tabs.some((t) => t[0] === L.tab)) L.tab = 'Overview';
    return L;
  }
  // kept on the server per person and space (settings layout:<user>:<space>), localStorage as the fallback
  let saveT = null;
  const saveL = () => { keep(LKEY, L); clearTimeout(saveT);
    saveT = setTimeout(() => fetch(`/r16/layout/${HERE}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ layout: L }) }).catch(() => {}), 300); };

  // every section is packed into full rows of 12 columns: in a row all blocks share one height and the last one
  // stretches to close the row, so there are no holes and the edges line up
  function pack(ids) {
    const out = {}; let row = [], used = 0;
    const close = () => { if (!row.length) return; const h = Math.max(...row.map((r) => r.h)); row[row.length - 1].w += 12 - used; row.forEach((r) => (out[r.id] = [r.w, h])); row = []; used = 0; };
    ids.forEach((id) => { const b = blk(id), [w, h] = L.size[id] || [b.def.w || 6, b.def.h || 4], ww = Math.max(2, Math.min(12, w)); if (used + ww > 12) close(); row.push({ id, w: ww, h }); used += ww; });
    close(); return out;
  }
  const ROW = 80, GAP = 12, hpx = (h) => h * ROW + (h - 1) * GAP;
  // the tablet (768-1023 px) has two columns: a block wider than half the laptop row takes the whole width, the others
  // take half, and a half left alone at the end of its run takes the whole width too, so the grid never shows a hole.
  // dash.css reads this as --wt; the laptop width (--w) and height (--h) apply from 1024 px, the phone stacks.
  function tabletSpans(ids, P) {
    const out = {}; let open = null;
    ids.forEach((id) => { if (P[id][0] >= 7) { if (open) out[open] = 12; open = null; out[id] = 12; } else if (open) { out[open] = out[id] = 6; open = null; } else open = id; });
    if (open) out[open] = 12; return out;
  }

  // ---------- per-space state for the blocks (verdicts, choices): saved per space, read with ctx.state ----------
  const STATES = {};
  const stateOf = (space) => (STATES[space] ??= store(`vetto-r16-state-${space}`, {}) || {});
  const saveState = (space) => keep(`vetto-r16-state-${space}`, STATES[space]);
  function ctxFor(space, ref) {
    return { D, FULL, key: space, here: HERE, ref, space: SPACES[space], spaces: SPACES, T, chart: CH, CH, esc, num, count, svg, icon, glyph, av, soft, mix, specAt, SPEC, ramp,
      state: stateOf(space), save: () => saveState(space), rerender, toast, go, flash: go };
  }

  // ---------- rendering ----------
  const seen = new Set(); let arranging = false, first = true;
  function blockHtml(ref, w, h, wt = 12) {
    const b = blk(ref); if (!b) return '';
    const { def, space } = b, ctx = ctxFor(space, ref), foreign = space !== HERE;
    let body; try { body = def.render(ctx); } catch (e) { console.error(ref, e); body = `<p class="r16-err">This block could not be drawn: ${esc(e.message)}</p>`; }
    const shell = def.shell || 'card', title = typeof def.title === 'function' ? def.title(ctx) : def.title, sub = typeof def.sub === 'function' ? def.sub(ctx) : def.sub;
    const pinned = L.pinned.includes(ref);
    const from = foreign ? `<span class="r16-from"><img src="${icon(space)}" alt="">From ${SPACES[space].name} · <a href="${spaceHref(space)}" data-portal="${space}">open it</a></span>` : '';
    const head = shell === 'card' && title && def.head !== false ?`<header class="b-h"><h3>${esc(title)}${sub ? `<span>${esc(sub)}</span>` : ''}${from}</h3>${def.extra ? def.extra(ctx) : ''}</header>` : from ? `<div style="padding:14px 18px 0">${from}</div>` : '';
    const cls = shell === 'bare' ? 'r16-bare' : `b-card ${shell === 'flush' ? 'flush' : ''}`;
    return `<section class="r16-b ${cls} ${def.cls || ''} ${pinned ? 'pinned' : ''}" data-id="${esc(ref)}" style="--w:${w};--wt:${wt};--h:${hpx(h)}px" ${arranging ? 'draggable="true"' : ''} aria-label="${esc(title || ref)}">
      <div class="r16-ctl"><button data-pin="${esc(ref)}" class="${pinned ? 'on' : ''}" title="${pinned ? 'Unpin' : 'Pin: it comes first'}" aria-label="${pinned ? 'Unpin' : 'Pin'} ${esc(title || '')}">${svg('pin')}</button><button data-hide="${esc(ref)}" title="Veto this block on this page" aria-label="Veto ${esc(title || '')}">${svg('veto')}</button></div>
      ${head}${body}${arranging ? `<span class="r16-size">${w} × ${h}</span><span class="r16-rs" data-resize="${esc(ref)}" title="Drag to resize"></span>` : ''}</section>`;
  }
  function render() {
    const def = REG[HERE], sp = SPACES[HERE];
    drop(); paint(HERE);
    ROOT.className = `r16-root surf-glass sans-helvetica marks-ink space-${HERE} ${STILL ? 'still' : 'alive'} ${arranging ? 'arranging' : ''}`;
    document.body.classList.toggle('r16-arranging', arranging);
    const tab = def.page ? [def.pageTab, null] : def.tabs.find((t) => t[0] === L.tab) || def.tabs[0], inTab = tab[1];
    const shown = (ref) => !L.vetoed.includes(ref) && blk(ref) && (!inTab || inTab.includes(ref));
    const ids = L.order.filter(shown);
    const pins = ids.filter((r) => L.pinned.includes(r));
    const groups = [...(pins.length ? [{ id: '_pinned', title: 'Pinned', line: 'What you keep on top.', ids: pins }] : []),
      ...def.sections.map((s) => ({ ...s, ids: ids.filter((r) => L.sec[r] === s.id && !L.pinned.includes(r)) }))].filter((g) => g.ids.length);
    const figs = def.figures ? safe(() => def.figures(ctxFor(HERE, '_figures')), []) : [];
    const fact = def.fact ? safe(() => def.fact(ctxFor(HERE, '_fact')), '') : '';
    $('#r16-app').innerHTML = `<div class="field"></div><div class="b-shell">
      ${FRAME ? (arranging ? `<div class="r16-top r16-top-edit glass"><span class="r16-acts">${editActs()}</span></div>` : '')
        : `<header class="r16-top glass"><nav class="r16-tabs" aria-label="${sp.name} tabs">${def.tabs.map(([l]) => `<a href="${tabHref(l)}" data-tab="${esc(l)}" class="${l === tab[0] ? 'on' : ''}">${esc(l)}</a>`).join('')}</nav>
        <span class="r16-acts">${arranging ? editActs() : ''}<button class="r16-tb ${arranging ? 'on' : ''}" id="r16-arrange" data-customize>${svg(arranging ? 'keep' : 'arrange')}${arranging ? 'Done' : 'Customize'}</button></span></header>`}
      ${def.page ? `<section class="r16-phead"><nav class="r16-crumbs" aria-label="Where you are"><a href="${spaceHref(HERE)}">${sp.name}</a>${def.pageTab && def.pageTab !== 'Overview' ? `<span>›</span><a href="${spaceHref(HERE)}&tab=${encodeURIComponent(def.pageTab)}">${esc(def.pageTab)}</a>` : ''}<span>›</span><b>${esc(def.title)}</b></nav><h1>${esc(def.title)}</h1>${def.line ? `<p>${esc(def.line)}</p>` : ''}</section>`
        : tab[1] ? '' /* a tab page opens straight on its blocks; the head and the figures belong to the space's base page only (the team, 2 Nov) */
        : `<section class="head"><div class="ht-l"><span class="mlabel">vetto · ${sp.name}</span><h1 id="r16-title">${sp.name}</h1></div><div class="line"><b>${esc(def.line || sp.line)}</b>${fact ? `<br>${esc(fact)}` : ''}</div></section>
      ${figs.length ? `<div class="r16-figs">${figs.map(([l, v, s]) => `<div class="r16-fig glass"><small>${esc(l)}</small>${count(v)}${s ? `<em>${esc(s)}</em>` : ''}</div>`).join('')}</div>` : ''}`}
      ${arranging ? '<p class="r16-hint">Drag a block onto another to move it, or onto a section title to send it there. Drag the corner to resize, two to twelve columns.</p>' : ''}
      ${groups.length ? groups.map((g, gi) => { const P = pack(g.ids), PT = tabletSpans(g.ids, P); return `<section class="r5-sec ${gi ? '' : 'first'}" data-sec="${esc(g.id)}"><header class="r5-sh" data-drop="${esc(g.id)}"><h2>${esc(g.title)}</h2><p>${esc(g.line || '')}</p></header>
        <div class="r16-grid">${g.ids.map((r) => blockHtml(r, ...P[r], PT[r])).join('')}</div></section>`; }).join('')
        : `<section class="r5-sec first"><div class="r16-grid"><section class="r16-b b-card in" style="--w:12">${T.empty({ bold: 'Nothing on this tab.', line: L.vetoed.length ? 'Every block here was vetoed; bring one back below.' : 'Pick another tab, or add a block.' })}</section></div></section>`}
      ${L.vetoed.length ? `<div class="r16-tray glass"><span>Vetoed on this page</span>${L.vetoed.filter((r) => blk(r)).map((r) => { const b = blk(r); return `<button data-restore="${esc(r)}">${esc(titleOf(b))} <em>· bring back</em></button>`; }).join('')}</div>` : ''}
    </div>`;
    // each block's own behaviour, after it is in the page
    $$('.r16-b[data-id]').forEach((el) => { const b = blk(el.dataset.id); if (b && b.def.mount) { try { b.def.mount(el, ctxFor(b.space, el.dataset.id)); } catch (e) { console.error(el.dataset.id, e); } } });
    alive(); motion(); bind(); syncButton();
    first = false;
  }
  const safe = (f, d) => { try { return f(); } catch (e) { console.error(e); return d; } };
  const titleOf = (b) => { const t = b.def.title; return (typeof t === 'function' ? safe(() => t(ctxFor(b.space, b.id)), b.id) : t) || b.id; };
  function rerender() { const y = scrollY; render(); scrollTo(0, y); }
  function go(ref) { const el = document.querySelector(`.r16-b[data-id="${CSS.escape(ref)}"]`); if (!el) return false;
    el.scrollIntoView({ behavior: STILL ? 'auto' : 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); return true; }

  // ---------- motion (cards5.js): blocks rise in as they enter, numbers count up, charts draw. Still when asked. ----------
  function motion() {
    const blocks = $$('.r16-b');
    blocks.forEach((b) => b.style.setProperty('--d', `${([...b.parentElement.children].indexOf(b) % 6) * 70}ms`));
    const up = (el) => { const to = +el.dataset.count; if (STILL || !isFinite(to) || to === 0) return; const t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - k, 4); el.textContent = Math.round(to * e).toLocaleString('en'); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step); };
    const inner = (b) => [b, ...b.querySelectorAll('.b-card, .r5-kpis, .r5-pulses, .r5-cal')].forEach((x) => x.classList.add('in'));
    // blocks seen before a re-render stay where they are, without rising or counting again
    blocks.forEach((b) => { if (seen.has(b.dataset.id)) { b.style.transition = 'none'; inner(b); requestAnimationFrame(() => (b.style.transition = '')); } });
    $$('.r16-figs [data-count]').forEach((el) => first && up(el));
    // reveal a block when it comes into view (an observer, so a resize or a jump also reveals it)
    const show = (b) => { if (b.classList.contains('in')) return; inner(b); seen.add(b.dataset.id); b.querySelectorAll('[data-count]').forEach(up); };
    window.__r16io && window.__r16io.disconnect();
    if (STILL || !window.IntersectionObserver) blocks.forEach(show);
    else { window.__r16io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { show(e.target); window.__r16io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
      blocks.forEach((b) => !b.classList.contains('in') && window.__r16io.observe(b)); }
    $$('.space-atlas .r5-line, .space-atlas .r5-pb').forEach((tr) => tr.style.setProperty('--track', tr.getBoundingClientRect().width + 'px'));
  }

  // ---------- the alive parts kept (DECISIONS-ALIVE.md): title J, fluid hero, chromatic big number and main action, fan, Focus ----------
  const later = []; let io = null;
  function live(host, start) { later.push({ host, start, h: null }); }
  // unmount a live part and hand its WebGL context back at once: a re-render (every pin, tick or edit) would otherwise
  // leave the old contexts to the garbage collector, and Chrome drops the oldest live one past its limit
  function release(it) {
    if (!it.h) return; const cs = [...it.host.querySelectorAll('canvas')]; safe(() => it.h.unmount()); it.h = null;
    cs.forEach((c) => safe(() => { const g = c.getContext('webgl2') || c.getContext('webgl'), x = g && g.getExtension('WEBGL_lose_context'); x && x.loseContext(); })); }
  // before the page is redrawn, while the old hosts are still in it
  function drop() { io && io.disconnect(); io = null; later.forEach(release); later.length = 0; }
  function alive() {
    drop();
    // the page title, drawn then inked (J): a line of the space's colour draws the name, then the ink fills it; a click draws it again
    const h1 = $('#r16-title'), play = first && !STILL; if (h1) (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => h1.isConnected && titleJ(h1, play));
    $$('.al-focus-go').forEach((b) => (b.onclick = () => focusOpen(JSON.parse(b.dataset.focus))));
    if (STILL || !window.RD) return;
    const R = ramp(), A = HERE === 'atlas';
    const chrome = A ? { colorMode: 'spectrum', color: SPEC[5] } : { colorMode: 'gradient-3', color: R[1], color2: R[2], color3: R[3] };
    $$('.r16-fluid').forEach((bg) => { const h = bg.parentElement.offsetHeight || 260;
      live(bg, () => RD.mount(bg, A ? 'TopographicFlow' : 'FluidGlassGradient', A ? { height: h, backgroundColor: '#F2F2F2', backgroundImage: 'none', lineColor: '#1C1A1B', accentColor: SPEC[5], gradientColors: [], gradientDiffusion: 0, lineStyle: 'mixed', density: 6, speed: 1.2, hoverEffect: 'rings', grain: 0.06 }
        : { height: h, baseColor: R[4], colorA: R[3], colorB: R[2], colorC: R[3], shape: 'background' })); });
    // the chromatic material behind the big number and behind the main action of each block (its first solid pill)
    const chromeOn = (el, intensity) => { const bg = document.createElement('div'); bg.className = 'al-bg'; el.classList.add('r16-chromed'); el.prepend(bg); const w = el.offsetWidth, h = el.offsetHeight;
      live(bg, () => RD.mount(bg, 'ChromaticButton', { ...chrome, intensity, grain: 0.05, borderRadius: 0, hoverEffect: 'none', entrance: 'none', tabIndex: -1, style: { width: `${w}px`, height: `${h}px`, minWidth: 0, padding: 0 } }, '')); };
    $$('.r16-chrome').forEach((el) => chromeOn(el, 1.15));
    $$('.r16-b').forEach((b) => { const p = b.querySelector('.b-pill.solid:not(.r16-plain)'); if (p) chromeOn(p, 1.35); });
    $$('.r16-fan').forEach((f) => { const items = JSON.parse(f.dataset.fan || '[]'); live(f, () => { f.innerHTML = ''; return RD.mount(f, 'FanGallery', { items: items.map((src, i) => ({ src, alt: `Save ${i + 1}` })), radius: 18, trigger: 'auto', entrance: 'stack', showTitle: false }); }); });
    io = new IntersectionObserver((es) => es.forEach((e) => { const it = later.find((x) => x.host === e.target); if (!it) return;
      if (e.isIntersecting && !it.h) it.h = safe(() => it.start(), null); else if (!e.isIntersecting && it.h) release(it); }), { rootMargin: '200px 0px' });
    later.forEach((it) => io.observe(it.host));
  }
  function titleJ(h1, play) {
    const cs = getComputedStyle(h1), word = h1.textContent.trim(), R = ramp(), A = HERE === 'atlas';
    const stops = A ? '<stop offset="0" stop-color="#1C1A1B"/>' : `<stop offset="0" stop-color="${R[4]}"/><stop offset=".55" stop-color="${R[3]}"/><stop offset="1" stop-color="${R[2]}"/>`;
    const rg = document.createRange(); rg.selectNodeContents(h1); const w = Math.ceil(rg.getBoundingClientRect().width + 30), h = h1.offsetHeight;
    const fam = cs.fontFamily.replace(/"/g, "'");
    h1.style.width = w + 'px'; h1.style.height = h + 'px'; h1.style.cursor = 'pointer';
    const draw = (anim) => { h1.innerHTML = `<svg class="al-drawn ${anim ? '' : 'r16-inked'}" width="100%" height="100%" role="img" aria-label="${esc(word)}"><defs><linearGradient id="r16-ink">${stops}</linearGradient></defs><text x="0" y="55%" dominant-baseline="central" style="font:${cs.fontWeight} ${cs.fontSize} ${fam};letter-spacing:${cs.letterSpacing}" fill="url(#r16-ink)" stroke="${A ? SPEC[5] : R[2]}">${esc(word)}</text></svg>`;
      if (!anim) { const t = h1.querySelector('text'); t.style.animation = 'none'; t.style.fillOpacity = 1; t.style.strokeOpacity = 0; } };
    draw(play); h1.onclick = () => !STILL && draw(true);
  }
  // In focus (C of cards13): the page goes behind reeded glass and the item opens big, with why it matters and what to do
  function focusOpen(o) {
    const fm = document.createElement('div'); fm.className = 'al-fm';
    fm.innerHTML = `<div class="al-reeds">${Array.from({ length: 36 }, (_, i) => `<i style="animation-delay:${(Math.abs(i - 17.5) * 0.012).toFixed(3)}s"></i>`).join('')}</div>
      <div class="al-sheet"><img src="${esc(o.img)}" alt="${esc(o.title)}"><div class="al-side"><small>${esc(o.small || 'IN FOCUS')}</small><h3>${esc(o.title)}</h3>
      <ul>${(o.rows || []).map(([k, v]) => `<li><b>${esc(k)}</b>${esc(v)}</li>`).join('')}</ul><div class="al-acts">${(o.actions || []).map((a, i) => `<button class="b-pill ${i ? '' : 'solid r16-plain'}">${esc(a)}</button>`).join('')}</div></div></div><button class="al-fm-x">Close</button>`;
    document.body.append(fm); const close = () => { fm.remove(); removeEventListener('keydown', onKey); }, onKey = (e) => e.key === 'Escape' && close();
    fm.querySelector('.al-fm-x').onclick = close; fm.querySelector('.al-reeds').onclick = close; addEventListener('keydown', onKey);
  }

  // ---------- toast, with Undo ----------
  // the engine's own tray (public/fx/toast.js): one place at the bottom for every message and Undo
  let toastT;
  function toast(text, actions = []) {
    if (window.VettoToast) {
      $$('.r16-etoast').forEach((x) => window.VettoToast.leave(x));
      const el = document.createElement('div'); el.className = 'toast undo-toast r16-etoast'; el.setAttribute('role', 'status');
      el.innerHTML = `<span class="t">${esc(text)}</span>${actions.map((a, i) => `<button type="button" class="quiet" data-i="${i}">${esc(a.label)}</button>`).join('')}`;
      el.querySelectorAll('button').forEach((b) => (b.onclick = () => { actions[+b.dataset.i].run(); window.VettoToast.leave(el); }));
      window.VettoToast.put(el); setTimeout(() => el.isConnected && window.VettoToast.leave(el), 6000); return;
    }
    const t = $('#r16-toast'); t.innerHTML = `<span>${esc(text)}</span>${actions.map((a, i) => `<button data-i="${i}">${esc(a.label)}</button>`).join('')}`;
    t.classList.add('on'); t.querySelectorAll('button').forEach((b) => (b.onclick = () => { actions[+b.dataset.i].run(); t.classList.remove('on'); }));
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 6000);
  }

  // ---------- interactions: tabs, Customize (move, resize), Pin, Veto + tray, + Add, Reset, the switcher ----------
  // every change to the layout has Undo in the engine's toast
  const snap = () => JSON.parse(JSON.stringify(L));
  const changed = (text, before) => { saveL(); rerender(); toast(text, [{ label: 'Undo', run: () => { L = before; saveL(); rerender(); } }]); };
  function bind() {
    // a tab is an address (/<space>?tab=<Tab>, the team 2 Nov); in the page it switches at once and the address follows
    $$('#r16 [data-tab]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); L.tab = b.dataset.tab; saveL(); history.replaceState(null, '', tabHref(L.tab)); render(); scrollTo(0, 0); }));
    const cb = customizeButton(); if (cb) cb.onclick = (e) => { e.preventDefault(); arranging = !arranging; rerender(); };
    if ($('#r16-reset')) $('#r16-reset').onclick = () => { const old = store(LKEY, null); keep(LKEY, null); layout(); saveL(); rerender();
      toast(`${SPACES[HERE].name} is back to its default layout.`, [{ label: 'Undo', run: () => { keep(LKEY, old); layout(); saveL(); rerender(); } }]); };
    $$('[data-pin]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const r = b.dataset.pin, before = snap(), was = L.pinned.includes(r); L.pinned = was ? L.pinned.filter((x) => x !== r) : [...L.pinned, r]; changed(`${was ? 'Unpinned' : 'Pinned'} “${titleOf(blk(r))}”.`, before); }));
    $$('[data-hide]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const r = b.dataset.hide, x = blk(r); L.vetoed.push(r); L.pinned = L.pinned.filter((p) => p !== r); saveL(); rerender();
      toast(`Vetoed “${titleOf(x)}” on this page.`, [{ label: 'Undo', run: () => { L.vetoed = L.vetoed.filter((v) => v !== r); saveL(); rerender(); } }]); }));
    $$('[data-restore]').forEach((b) => (b.onclick = () => { const r = b.dataset.restore; L.vetoed = L.vetoed.filter((v) => v !== r); L.tab = 'Overview'; saveL(); rerender(); setTimeout(() => go(r), 80); }));
    if ($('#r16-addb')) $('#r16-addb').onclick = (e) => { e.stopPropagation(); openAdd(); };
    if (!arranging) return;
    // move: drag a block onto another (it goes before it, in that block's section) or onto a section title (it goes last)
    let drag = null;
    $$('.r16-b[data-id]').forEach((el) => {
      el.addEventListener('dragstart', (e) => { drag = el.dataset.id; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag); });
      el.addEventListener('dragend', () => el.classList.remove('dragging'));
      el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
      el.addEventListener('dragleave', () => el.classList.remove('over'));
      el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('over'); const to = el.dataset.id; if (!drag || drag === to) return; const before = snap();
        const o = L.order.filter((x) => x !== drag); o.splice(o.indexOf(to), 0, drag); L.order = o; if (L.sec[to]) L.sec[drag] = L.sec[to]; changed(`Moved “${titleOf(blk(drag))}”.`, before); });
    });
    $$('[data-drop]').forEach((h) => { h.addEventListener('dragover', (e) => { e.preventDefault(); h.classList.add('over'); }); h.addEventListener('dragleave', () => h.classList.remove('over'));
      h.addEventListener('drop', (e) => { e.preventDefault(); h.classList.remove('over'); const s = h.dataset.drop; if (!drag) return; const before = snap();
        if (s === '_pinned') { if (!L.pinned.includes(drag)) L.pinned.push(drag); } else { L.sec[drag] = s; L.pinned = L.pinned.filter((p) => p !== drag); L.order = [...L.order.filter((x) => x !== drag), drag]; }
        changed(`Moved “${titleOf(blk(drag))}”.`, before); }); });
    // resize: drag the corner; snaps to 2-12 columns and 2-10 rows of 80 px
    $$('[data-resize]').forEach((hd) => hd.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const el = hd.closest('.r16-b'), id = hd.dataset.resize, gr = el.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect(), colW = (gr.width - GAP * 11) / 12;
      el.setAttribute('draggable', 'false'); const before = snap();
      const move = (ev) => { const w = Math.max(2, Math.min(12, Math.round((ev.clientX - r.left + GAP) / (colW + GAP)))), h = Math.max(2, Math.min(10, Math.round((ev.clientY - r.top + GAP) / (ROW + GAP))));
        el.style.setProperty('--w', w); el.style.setProperty('--h', `${hpx(h)}px`); el.querySelector('.r16-size').textContent = `${w} × ${h}`; L.size[id] = [w, h]; };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); changed(`Resized “${titleOf(blk(id))}” to ${L.size[id] ? L.size[id].join(' × ') : 'its size'}.`, before); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }));
  }

  // + Add: blocks from every space (their files load the first time the card opens); a block already here is shown, not added twice
  async function openAdd() {
    const card = $('#r16-add'), btn = $('#r16-addb');
    if (card.classList.contains('open')) return closeAll();
    closeAll(); const r = btn.getBoundingClientRect(); card.style.left = `${Math.max(16, r.right - 440)}px`; card.style.top = `${r.bottom + 12}px`;
    card.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
    const list = card.querySelector('.r16-list'), input = card.querySelector('input');
    list.innerHTML = '<div class="r16-wait">Reading the spaces…</div>';
    await Promise.all(ORDER.map(load));
    const draw = () => { const q = input.value.trim().toLowerCase();
      list.innerHTML = [HERE, ...ORDER.filter((k) => k !== HERE)].map((k) => { const d = REG[k]; if (!d) return `<h5><img src="${icon(k)}" alt="">${SPACES[k].name}</h5><div class="r16-wait">Not written yet.</div>`;
        const rows = Object.keys(d.blocks).map((id) => { const ref = refOf(k, id), t = titleOf({ def: d.blocks[id], space: k, id }), s = d.blocks[id].sub, sub = typeof s === 'function' ? '' : s || '';
          if (q && !`${t} ${sub} ${SPACES[k].name}`.toLowerCase().includes(q)) return '';
          const here = L.order.includes(ref) && !L.vetoed.includes(ref);
          return `<button data-add="${esc(ref)}" class="${here ? 'here' : ''}"><span><b>${esc(t)}</b>${sub ? ` <span>${esc(sub)}</span>` : ''}</span><small>${here ? 'on this page' : L.vetoed.includes(ref) ? 'vetoed here · bring back' : 'add'}</small></button>`; }).join('');
        return rows ? `<h5><img src="${icon(k)}" alt="">${SPACES[k].name}${k === HERE ? ' · this space' : ''}</h5>${rows}` : ''; }).join('') || '<div class="r16-wait">No block matches.</div>';
      list.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => add(b.dataset.add))); };
    input.oninput = draw; input.onkeydown = (e) => e.key === 'Escape' && closeAll(); draw(); setTimeout(() => input.focus({ preventScroll: true }), 200);
  }
  function add(ref) {
    closeAll();
    const shown = L.order.includes(ref) && !L.vetoed.includes(ref);
    if (!shown) {
      const wasVetoed = L.vetoed.includes(ref); L.vetoed = L.vetoed.filter((v) => v !== ref);
      if (ref.includes(':') && !L.added.includes(ref)) { L.added.push(ref); L.sec[ref] = REG[HERE].sections[0].id; L.order = [ref, ...L.order.filter((x) => x !== ref)]; }
      L.tab = 'Overview'; saveL(); rerender();
      toast(`Added “${titleOf(blk(ref))}”.`, [{ label: 'Undo', run: () => { if (wasVetoed) L.vetoed.push(ref); else { L.added = L.added.filter((x) => x !== ref); L.order = L.order.filter((x) => x !== ref); } saveL(); rerender(); } }]);
    } else if (!document.querySelector(`.r16-b[data-id="${CSS.escape(ref)}"]`)) { L.tab = 'Overview'; saveL(); rerender(); }
    setTimeout(() => go(ref), 80);
  }
  function closeAll() { $('#r16-add').classList.remove('open'); $$('#r16 [aria-expanded="true"]').forEach((x) => x.setAttribute('aria-expanded', 'false')); }

  // ---------- Customize: one button. The engine's frame (stage 0a) draws it ([data-customize] or #r16-arrange) in its top
  // bar; until that lands, the dashboard draws its own in its head bar, so the page works alone. ----------
  const FRAME = (() => { const b = document.querySelector('[data-customize], #r16-arrange'); return !!(b && !ROOT.contains(b)); })();
  function customizeButton() { return [...document.querySelectorAll('[data-customize], #r16-arrange')].find((b) => FRAME ? !ROOT.contains(b) : ROOT.contains(b)) || null; }
  // Add, Reset and Done: only while customizing (the team, 2 Nov)
  function editActs() {
    return `<button class="r16-tb" id="r16-addb" aria-haspopup="dialog" aria-expanded="false">${svg('plus')}Add</button><button class="r16-tb icon" id="r16-reset" title="Reset this page" aria-label="Reset this page">${svg('reset')}</button>${FRAME ? `<button class="r16-tb on" id="r16-done">${svg('keep')}Done</button>` : ''}`;
  }
  function syncButton() {
    const b = customizeButton(); if (!b) return;
    b.setAttribute('aria-pressed', arranging ? 'true' : 'false'); b.classList.toggle('on', arranging);
    if (FRAME) { const lab = [...b.childNodes].reverse().find((n) => n.nodeType === 3 && n.textContent.trim()); if (lab) lab.textContent = arranging ? 'Done' : 'Customize';
      const d = $('#r16-done'); if (d) d.onclick = () => { arranging = false; rerender(); }; }
  }

  // ---------- the parts that live outside the re-rendered page: defs, Add card, toast (all inside #r16) ----------
  function chrome() {
    ROOT.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" class="r16-defs" aria-hidden="true">
      <linearGradient id="cA" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="230">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<stop offset="${(i / 6).toFixed(3)}" style="stop-color:var(--a${i})"/>`).join('')}</linearGradient>
      <linearGradient id="cD" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="360" y2="0">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<stop offset="${(i / 6).toFixed(3)}" style="stop-color:var(--d${i})"/>`).join('')}</linearGradient>
      <linearGradient id="gDark" x1="1" y1="0" x2="0" y2="1">${[6, 5, 4, 3, 2, 1, 0].map((v, i) => `<stop offset="${(i / 6).toFixed(3)}" style="stop-color:var(--d${v})"/>`).join('')}</linearGradient>
      <filter id="inkf" x="-4%" y="-4%" width="108%" height="108%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.8"/></filter></svg>${window.VETTO_ICONS ? VETTO_ICONS.defs() : ''}
      <div class="r16-add" id="r16-add" role="dialog" aria-label="Add a block"><header><b>Add a block</b><small>from any space</small></header><input placeholder="Find a block" aria-label="Find a block"><div class="r16-list"></div></div>
      <div id="r16-app"></div><div class="r16-toast" id="r16-toast" role="status" aria-live="polite"></div>`);
    $('#r16-add').onclick = (e) => e.stopPropagation();
    document.addEventListener('click', closeAll);
    addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeAll(); if (arranging) { arranging = false; rerender(); } } });
  }

  // ---------- the API ----------
  // the prototype's adjacent pages are the engine's own pages until each is ported
  const PAGE_HREF = { 'lens-library': '/library', 'lens-radar': '/radar', 'studio-batch': '/batches', 'studio-calendar': '/batches?view=week', 'atlas-account': '/to-post/accounts' };
  const R16 = window.R16 = {
    space(key, def) { REG[key] = normalise(key, def); },
    page(key, id, def) { PAGES[`${key}-${id}`] = def; },
    pageHref: (k, id) => PAGE_HREF[`${k}-${id}`] || spaceHref(k),
    // a space's own styles, once per page (prefix its classes with its key, e.g. .core-…); "body." in them means #r16
    css(id, text) { if (document.getElementById(`r16-css-${id}`)) return; const s = document.createElement('style'); s.id = `r16-css-${id}`; s.textContent = String(text).replace(/\bbody\./g, '#r16.'); document.head.append(s); },
    me: D.me || (D.people && D.people[0]) || 'You',
    T, CH, chart: CH, esc, num, count, svg, icon, glyph, av, soft, mix, specAt, SPEC, ramp, D, FULL, SPACES, ORDER, here: HERE,
    get legacyCharts() { return window.VETTO_CHARTS ? window.VETTO_CHARTS(D) : {}; },
  };
  // a page whose space file is not written yet still opens, and says so
  const missing = (k) => normalise(k, { sections: [{ id: 'wait', title: 'Not built yet', line: `spaces/${k}.js is not written yet.`, blocks: ['wait'] }],
    blocks: { wait: { title: `${SPACES[k].name} has no dashboard yet`, sub: 'Waiting for its file', w: 12, h: 3, render: () => T.empty({ bold: 'Nothing here yet.', line: `Its blocks arrive with spaces/${k}.js.` }) } } });
  async function boot() {
    chrome();
    const def = await load(HERE); if (!def) REG[HERE] = missing(HERE);
    // the server's copy of this person's layout wins over this browser's (it follows them from machine to machine)
    if (window.VETTO_LAYOUT && typeof window.VETTO_LAYOUT === 'object') keep(LKEY, window.VETTO_LAYOUT);
    // blocks added from other spaces live in their own files: load those first, or a saved Add would vanish on reload
    const saved = store(LKEY, null) || {}, other = [...new Set([...(saved.added || []), ...(saved.vetoed || []), ...(saved.pinned || [])].filter((r) => typeof r === 'string' && r.includes(':')).map((r) => r.split(':')[0]))].filter((k) => ORDER.includes(k) && k !== HERE);
    await Promise.all(other.map(load));
    paint(HERE); layout();
    // the address names the tab (/<space>?tab=<Tab>); no tab in the address = Overview
    const askTab = Q.get('tab'); L.tab = askTab && REG[HERE].tabs.some((t) => t[0] === askTab) ? askTab : 'Overview';
    ROOT.querySelector('.r16-still')?.remove();
    render();
  }
  boot();
})();
