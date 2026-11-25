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

// The layout checks (vetto-design, layout audit of 25 Nov 2026): window.__lay() returns breakages a person would see at
// this viewport, which the counts above miss: a sideways scroll; things past the side edges; content cut at the right
// edge by main's overflow-x: clip (style.css), which hides a sideways scroll so a scrollWidth check stays green; words
// one per line and words split in the middle; text over text or over a control (same layer only; line-clamped text is
// clipped first); text cut by overflow hidden; a scroll box with its scrollbar hidden and content out of view; how much
// of the screen fixed and sticky layers take; narrow boxes of 4+ words. scripts/audit-ui.mjs filters the known false
// positives (FALSE_POSITIVES there) before it prints.
window.__lay = (function () {
  const W = innerWidth, H = innerHeight;
  const seeable = el => {
    if (!el || !el.isConnected) return false;
    if (el.closest('[hidden], dialog:not([open]), [popover]:not(:popover-open), details:not([open]) > :not(summary), [inert]')) return false;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) return false;
    const cs = getComputedStyle(el);
    if (/inset\(50%/.test(cs.clipPath) || cs.clip === 'rect(0px, 0px, 0px, 0px)') return false;
    return true;
  };
  const name = el => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const c = [...el.classList].slice(0, 2).join('.');
    if (c) s += '.' + c;
    const t = (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 36);
    return t ? `${s} "${t}"` : s;
  };
  const clipAncestor = el => { // the nearest ancestor that clips or scrolls (so overflow past the viewport is held inside it)
    for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') return n;
    }
    return null;
  };
  const fixedRoot = el => { let root = null; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') root = n; } return root; };
  const fixedAncestor = el => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return n; } return null; };
  // the part of a rect that its clipping ancestors (overflow hidden/clip, line clamps) let show; null when none
  const clipCache = new Map();
  const clipBox = el => {
    if (clipCache.has(el)) return clipCache.get(el);
    let box = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const r = n.getBoundingClientRect();
        if (cs.overflowX !== 'visible') { box.left = Math.max(box.left, r.left); box.right = Math.min(box.right, r.right); }
        if (cs.overflowY !== 'visible') { box.top = Math.max(box.top, r.top); box.bottom = Math.min(box.bottom, r.bottom); }
      }
      if (cs.position === 'fixed') break;
    }
    clipCache.set(el, box); return box;
  };
  const shown = (el, r) => { const b = clipBox(el); const l = Math.max(r.left, b.left), t = Math.max(r.top, b.top), rr = Math.min(r.right, b.right), bb = Math.min(r.bottom, b.bottom);
    return rr - l >= 1 && bb - t >= 1 ? { left: l, top: t, right: rr, bottom: bb, width: rr - l, height: bb - t } : null; };
  const lineCount = rects => { const tops = []; for (const r of rects) { if (r.width < 1) continue; if (!tops.some(t => Math.abs(t - r.top) < 3)) tops.push(r.top); } return tops.length; };

  return () => {
    const out = { path: location.pathname + location.search, title: document.title, W, H };
    const de = document.documentElement;
    out.docW = Math.max(de.scrollWidth, document.body.scrollWidth); out.docH = Math.max(de.scrollHeight, document.body.scrollHeight);
    out.screens = +(out.docH / H).toFixed(1);
    out.hscroll = out.docW > W + 1;
    const all = [...document.body.querySelectorAll('*')].filter(el => !el.closest('svg *, script, style, template, noscript'));
    const visEls = all.filter(seeable);
    // 1. things past the viewport's sides, not held in a scroller
    const past = visEls.filter(el => { const r = el.getBoundingClientRect(); return (r.right > W + 1 || r.left < -1) && !clipAncestor(el); });
    const pastSet = new Set(past);
    out.pastEdge = past.filter(el => !pastSet.has(el.parentElement)).slice(0, 8).map(el => { const r = el.getBoundingClientRect(); return `${name(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`; });
    // 1b. things cut at the right edge by main's overflow-x: clip (style.css), which hides a sideways scroll
    const mainEl = document.querySelector('main');
    const cut = visEls.filter(el => { const r = el.getBoundingClientRect(); return r.right > W + 1 && r.left < W - 1 && clipAncestor(el) === mainEl; });
    const cutSet = new Set(cut);
    out.cutByMain = cut.filter(el => !cutSet.has(el.parentElement)).slice(0, 8).map(el => { const r = el.getBoundingClientRect(); return `${name(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`; });
    out.cutByMainN = cut.filter(el => !cutSet.has(el.parentElement)).length;
    // 2. words one per line, and words broken in the middle
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const wordWrap = [], midWord = [], textRects = [];
    const range = document.createRange();
    let nodes = 0;
    while (walker.nextNode() && nodes < 6000) {
      const tn = walker.currentNode; const txt = tn.textContent; if (!txt.trim()) continue;
      const el = tn.parentElement; if (!el || el.closest('svg, script, style, noscript, template, textarea, select, option') || !seeable(el)) continue;
      nodes++;
      range.selectNodeContents(tn);
      const rects = [...range.getClientRects()].map(r => shown(el, r)).filter(r => r && r.width >= 1 && r.height >= 1);
      if (!rects.length) continue;
      for (const r of rects) textRects.push({ el, r });
      const words = txt.trim().split(/\s+/).filter(w => /\w/.test(w));
      const lines = lineCount(rects);
      const box = el.getBoundingClientRect();
      if (words.length >= 3 && lines >= 3 && lines >= words.length * 0.6) wordWrap.push(`${name(el)} ${words.length} words on ${lines} lines, ${Math.round(box.width)} px wide`);
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if ((fs >= 20 || lines > words.length) && words.length <= 40) {
        let off = 0;
        for (const w of txt.split(/(\s+)/)) {
          if (w.trim().length >= 4) {
            range.setStart(tn, off); range.setEnd(tn, off + w.length);
            const wr = [...range.getClientRects()].filter(r => r.width >= 1);
            if (lineCount(wr) > 1 && !/[-/@._]/.test(w)) { midWord.push(`${name(el)} "${w.slice(0, 24)}" split at ${Math.round(fs)} px, box ${Math.round(box.width)} px`); break; }
          }
          off += w.length;
        }
      }
    }
    out.wordPerLine = wordWrap.slice(0, 8); out.wordPerLineN = wordWrap.length;
    out.midWord = midWord.slice(0, 8); out.midWordN = midWord.length;
    // 3. overlaps: text on text, text on a control, from different elements (fixed/sticky layers are checked apart)
    const ctrls = visEls.filter(el => el.matches('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, button, [role=button]'));
    const items = [...textRects.map(x => ({ el: x.el, r: x.r, kind: 'text' })), ...ctrls.map(el => ({ el, r: shown(el, el.getBoundingClientRect()), kind: 'ctrl' })).filter(x => x.r)]
      .map(x => ({ ...x, root: fixedRoot(x.el) }));
    const overlaps = []; const seenPair = new Set();
    items.sort((a, b) => a.r.top - b.r.top);
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      for (let j = i + 1; j < items.length && items[j].r.top < a.r.bottom; j++) {
        const b = items[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        if (a.kind === 'ctrl' && b.kind === 'ctrl') continue;
        if (a.root !== b.root) continue;
        const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ix <= 2 || iy <= 2) continue;
        const small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
        if (ix * iy < Math.max(30, small * 0.25)) continue;
        // a label over its own field, or text inside a control's box that is the control's (placeholder-like) are fine
        const ctl = a.kind === 'ctrl' ? a.el : b.kind === 'ctrl' ? b.el : null, tx = ctl === a.el ? b.el : a.el;
        if (ctl && (tx.closest('label')?.contains(ctl) || ctl.labels?.length && [...ctl.labels].some(l => l.contains(tx)))) continue;
        const key = name(a.el) + '|' + name(b.el);
        if (seenPair.has(key)) continue; seenPair.add(key);
        overlaps.push(`${name(a.el)}  x  ${name(b.el)} (${Math.round(ix)}x${Math.round(iy)} at y ${Math.round(Math.max(a.r.top, b.r.top))})`);
      }
    }
    out.overlaps = overlaps.slice(0, 10); out.overlapN = overlaps.length;
    // 4. text cut by its box: overflow hidden/clip with more content than room, no ellipsis or line clamp meant;
    //    and content above the top (or left) of a scroll box, which no scrolling can reach
    const clipped = [], unreachable = [];
    for (const el of visEls) {
      const cs = getComputedStyle(el);
      const ox = cs.overflowX, oy = cs.overflowY;
      if (ox === 'visible' && oy === 'visible') continue;
      if (!el.innerText || !el.innerText.trim()) continue;
      if (el.matches('html, body')) continue;
      const meant = cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '' || el.querySelector('*') && [...el.querySelectorAll('*')].some(c => getComputedStyle(c).textOverflow === 'ellipsis');
      const hid = v => v === 'hidden' || v === 'clip';
      if ((hid(ox) && el.scrollWidth > el.clientWidth + 2) || (hid(oy) && el.scrollHeight > el.clientHeight + 2)) {
        if (!meant && el.clientHeight > 8 && el.clientWidth > 48) clipped.push(`${name(el)} ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`);
      }
      if (!hid(ox) || !hid(oy) || ox === 'auto' || oy === 'auto' || ox === 'scroll' || oy === 'scroll') {
        const r = el.getBoundingClientRect();
        if (el.scrollTop === 0 && el.scrollHeight > el.clientHeight + 2) {
          let minTop = Infinity;
          for (const c of el.children) { if (!seeable(c)) continue; minTop = Math.min(minTop, c.getBoundingClientRect().top); }
          if (minTop < r.top + parseFloat(cs.borderTopWidth) - 4) unreachable.push(`${name(el)} content starts ${Math.round(r.top - minTop)} px above its top`);
          if ((oy === 'auto' || oy === 'scroll') && cs.scrollbarWidth === 'none' && el.scrollHeight > el.clientHeight + 8) unreachable.push(`${name(el)} scrolls ${el.scrollHeight - el.clientHeight} px with no scrollbar shown`);
        }
      }
    }
    out.clipped = clipped.slice(0, 8); out.clippedN = clipped.length;
    out.unreachable = unreachable.slice(0, 6);
    // 5. fixed and sticky layers: how much of the screen they take
    const layers = visEls.filter(el => { const p = getComputedStyle(el).position; return (p === 'fixed' || p === 'sticky') && !fixedAncestor(el.parentElement); })
      .map(el => ({ el, r: el.getBoundingClientRect(), cs: getComputedStyle(el) }))
      .filter(x => x.cs.pointerEvents !== 'none' && !x.el.matches('canvas, video') && x.el.innerText.trim() && !x.el.matches('.si-glass, .onb-frame, [data-glass], .skip'));
    let band = 0; const covering = [];
    for (const x of layers) {
      const top = Math.max(0, x.r.top), bot = Math.min(H, x.r.bottom); const h = Math.max(0, bot - top);
      const wide = x.r.width >= W * 0.6;
      if (wide && h < H * 0.9) band += h;
      covering.push(`${name(x.el)} ${x.cs.position} ${Math.round(x.r.width)}x${Math.round(h)} at y ${Math.round(top)}`);
    }
    out.layers = covering.slice(0, 8); out.layerBand = Math.round(band); out.layerShare = +(band / H).toFixed(2);
    // 6. narrow multi-word boxes (a column squeezed under 120 px)
    const narrow = visEls.filter(el => { const r = el.getBoundingClientRect(); if (r.width >= 120 || r.width < 8) return false;
      const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').trim(); return own.split(/\s+/).length >= 4 && r.height > 3 * parseFloat(getComputedStyle(el).lineHeight || 20); })
      .map(el => `${name(el)} ${Math.round(el.getBoundingClientRect().width)} px`);
    out.narrow = narrow.slice(0, 8); out.narrowN = narrow.length;
    // 7. the first screen: is there anything but chrome? (main's first visible text below the fold)
    const main = document.querySelector('main') || document.body;
    const firstText = textRects.find(x => main.contains(x.el) && !fixedAncestor(x.el));
    out.firstContentY = firstText ? Math.round(firstText.r.top) : null;
    return out;
  };
})();
