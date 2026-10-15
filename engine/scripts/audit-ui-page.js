// The page audit (vetto-design; U2 15 Oct 2026, v2 for U4): injected into a page as a classic script by
// scripts/audit-ui.mjs; window.__aud() returns what a person meets there: screens, controls, targets under 44 px (tap
// areas drawn by ::before/::after measured by their own box), contrast of the words, fields under 16 px or with no
// label, images with no alt, black fills, gradients, loops running, field and button edges under 3:1 (WCAG 1.4.11).
(function () {
  const vis = el => {
    if (!el.isConnected) return false;
    if (el.closest('details:not([open]) > :not(summary)')) return false;
    if (el.closest('[hidden], dialog:not([open]), [popover]:not(:popover-open)')) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const name = el => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const c = [...el.classList].slice(0, 2).join('.');
    if (c) s += '.' + c;
    const t = (el.getAttribute('aria-label') || el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 28);
    return t ? `${s} "${t}"` : s;
  };
  // colours
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  ctx.canvas.width = ctx.canvas.height = 1;
  const rgba = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const parse = c => { // computed colours come as rgb()/rgba()/oklch()/color(); paint them to read sRGB
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    const a = /\/\s*([\d.]+%?)\s*\)$/.exec(c); const alpha = a ? (a[1].endsWith('%') ? parseFloat(a[1]) / 100 : +a[1]) : 1;
    const p = rgba(c); return [p[0], p[1], p[2], alpha];
  };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const mix = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3]));
  const bgOf = el => { // effective background: the ancestors' colours painted bottom-up; null when an image or gradient is under the text
    const chain = []; let n = el;
    while (n && n.nodeType === 1) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none' && !n.matches('html, body')) return null;
      const c = parse(cs.backgroundColor); const op = Number(cs.opacity);
      if (c[3] > 0) chain.push([c[0], c[1], c[2], c[3] * op]);
      if (c[3] * op >= 1) break;
      n = n.parentElement;
    }
    let base = [255, 255, 255];
    for (const c of chain.reverse()) base = mix(c, base);
    return base;
  };
  const coarse = matchMedia('(pointer: coarse)').matches;
  // the box a finger can hit: the element, or a larger ::before / ::after laid over it (absolutely placed, not pointer-events: none)
  // Chrome reports a pseudo's width as "auto" when insets size it, so the box is worked out from its containing block
  // (the element itself when it is positioned, else the nearest positioned ancestor) and its four insets.
  const holder = el => { for (let n = el; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.position !== 'static' || cs.transform !== 'none') return n; } return document.body; };
  const tapBox = el => {
    const r = el.getBoundingClientRect(); let w = r.width, h = r.height;
    for (const which of ['::before', '::after']) {
      const p = getComputedStyle(el, which);
      if (p.content === 'none' || p.content === 'normal' || p.display === 'none' || p.pointerEvents === 'none' || !/absolute|fixed/.test(p.position)) continue;
      let pw = parseFloat(p.width), ph = parseFloat(p.height);
      const [t, ri, b, l] = [p.top, p.right, p.bottom, p.left].map(parseFloat);
      const hr = holder(el).getBoundingClientRect();
      if (!Number.isNaN(l) && !Number.isNaN(ri)) pw = Math.max(pw || 0, hr.width - l - ri);
      if (!Number.isNaN(t) && !Number.isNaN(b)) ph = Math.max(ph || 0, hr.height - t - b);
      if (pw > 0 && ph > 0) { w = Math.max(w, pw); h = Math.max(h, ph); }
    }
    return [w, h];
  };
  window.__tap = tapBox;
  window.__aud = function (opts = {}) {
    const vw = innerWidth, vh = innerHeight;
    const docH = document.documentElement.scrollHeight;
    const main = document.querySelector('main') || document.body;
    const out = { path: location.pathname + location.search, vw, vh, screens: +(docH / vh).toFixed(1), overflowX: document.documentElement.scrollWidth > vw };
    // targets
    const ctrls = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex]:not([tabindex="-1"])')].filter(vis);
    const inlineLink = el => el.tagName === 'A' && el.closest('p, li, dd, td, .lead') && el.parentElement && el.parentElement.innerText.trim().length > el.innerText.trim().length + 8;
    const small = [];
    for (const el of ctrls) {
      if (el.matches('input[type=checkbox], input[type=radio]')) { const l = el.closest('label') || (el.id && document.querySelector(`label[for="${el.id}"]`)); if (l && vis(l)) { const [lw, lh] = tapBox(l); if (Math.min(lw, lh) >= 43.5) continue; } }
      if (el.matches('input[type=checkbox], input[type=radio]') && getComputedStyle(el).opacity === '0') continue;
      if (inlineLink(el)) continue;
      const r = el.getBoundingClientRect();
      const [w, h] = tapBox(el);
      if (Math.min(w, h) < 43.5) small.push(`${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    out.controls = ctrls.length; out.mainControls = ctrls.filter(e => main.contains(e)).length;
    out.under44 = small.length; out.under44List = small.slice(0, opts.n || 10);
    // primaries, next step
    const prim = [...document.querySelectorAll('.primary')].filter(vis);
    out.primaries = prim.length; out.primaryList = prim.map(p => `${name(p)} @y${Math.round(p.getBoundingClientRect().top + scrollY)}`).slice(0, 6);
    out.nextStep = [...document.querySelectorAll('.fb-next, .fb-now-next, .next-bar, .hero-next, .dock-bar:not([hidden])')].filter(vis).map(name).slice(0, 3);
    out.busyForms = document.querySelectorAll('form[data-busy]').length; out.forms = document.querySelectorAll('main form').length;
    // words
    out.words = (main.innerText || '').split(/\s+/).filter(Boolean).length;
    out.h1 = [...document.querySelectorAll('h1')].filter(vis).map(h => h.innerText.trim().slice(0, 40));
    // text contrast
    const fails = []; let checked = 0, unknown = 0;
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT, { acceptNode: t => t.nodeValue.trim() ? 1 : 2 });
    const seen = new Set();
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement; if (!el || seen.has(el) || !vis(el)) continue; seen.add(el);
      const cs = getComputedStyle(el); const fg = parse(cs.color); const bg = bgOf(el);
      if (!bg) { unknown++; continue; }
      checked++;
      const col = mix([fg[0], fg[1], fg[2], fg[3] * Number(cs.opacity)], bg);
      const px = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
      const need = px >= 24 || (bold && px >= 18.66) ? 3 : 4.5;
      const r = ratio(col, bg);
      if (r < need) fails.push(`${name(el)} ${r.toFixed(2)}`);
    }
    out.textChecked = checked; out.textOnImage = unknown; out.contrastFails = fails.length; out.contrastList = fails.slice(0, 8);
    // fields
    const fields = [...main.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=checkbox]):not([type=radio]), select, textarea')].filter(vis);
    out.fieldsUnder16 = fields.filter(f => parseFloat(getComputedStyle(f).fontSize) < 16).map(name).slice(0, 6);
    const labelled = f => f.getAttribute('aria-label') || f.getAttribute('aria-labelledby') || f.closest('label') || (f.id && document.querySelector(`label[for="${CSS.escape(f.id)}"]`)) || f.title;
    out.fieldsNoLabel = fields.filter(f => !labelled(f)).map(name).slice(0, 6);
    out.imgNoAlt = [...document.querySelectorAll('img:not([alt])')].length;
    out.btnNoName = ctrls.filter(e => e.matches('button, a') && !(e.innerText.trim() || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.title || e.querySelector('img[alt]:not([alt=""])'))).map(name).slice(0, 6);
    // dark fills and gradients
    const dark = [], grad = [];
    for (const el of main.querySelectorAll('*')) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect(); if (r.width < 16 || r.height < 16) continue;
      const cs = getComputedStyle(el);
      const c = parse(cs.backgroundColor);
      if (c[3] > 0.5 && lum(c) < 0.06 && !el.matches('video, img, canvas, iframe, .frame, .fb-frame, .player, .r-thumb, [class*=frame], .look-chip, .face, .fb-strip *')) dark.push(name(el));
      if (/gradient/.test(cs.backgroundImage) && !el.matches('.primary, .look-chip, .r-thumb, .fb-frame *, .frame *')) grad.push(name(el));
    }
    out.darkFills = dark.slice(0, 6); out.gradients = grad.slice(0, 6);
    // motion: infinite animations running now
    out.loops = document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity).map(a => `${a.animationName || a.constructor.name} on ${a.effect.target ? name(a.effect.target) : '?'}`).slice(0, 6);
    // edges of fields and secondary buttons against what is behind them (WCAG 1.4.11 asks 3:1)
    const edges = [];
    for (const el of [...main.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), select, textarea, button:not(.primary):not(.quiet):not(.link):not(.info):not(.fb-i):not(.q-info), .button:not(.primary):not(.quiet)')].filter(vis)) {
      if (el.disabled) continue;
      const cs = getComputedStyle(el); const bw = parseFloat(cs.borderTopWidth);
      const bc = parse(cs.borderTopColor); if (!(bw > 0) || bc[3] === 0) continue;
      const under = el.parentElement ? bgOf(el.parentElement) : [255, 255, 255]; if (!under) continue;
      const edge = mix(bc, under); const inside = parse(cs.backgroundColor); const face = inside[3] > 0 ? mix(inside, under) : under;
      const best = Math.max(ratio(edge, under), ratio(edge, face));
      if (best < 3) edges.push(`${name(el)} ${best.toFixed(2)}`);
    }
    out.edgeFails = edges.length; out.edgeList = edges.slice(0, 6);
    out.fontsKoh = document.fonts.check('300 28px "Koh Santepheap"');
    out.coarse = coarse;
    return out;
  };
})();
