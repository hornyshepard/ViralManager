// The eighteen chart structures of charts.html, as a module for the round 5 bento (1 Nov 2026).
// Only the structure comes from the gallery; the colour is the page's: ink hatching for the whole, and the value that
// matters painted with one gradient only, url(#cA), defined once by the page in user space (top to bottom), so a stem and
// its dot share one continuous colour and no element mixes a fill, a stroke and a glow of different colours (1 Nov).
window.VETTO_CHARTS = (D) => {
  const U = D.units;
  const INK = '#1C1A1B', H1 = 'rgba(28,26,27,.34)', H2 = 'rgba(28,26,27,.14)', MUTE = '#77726D', A = 'url(#cA)', AD = 'url(#cA)';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // words are never painted with colour or a gradient (1 Nov, "nu e lizibil"): a highlighted label stays ink and turns bold
  const t = (x, y, s, o = {}) => { const hi = typeof o.fill === 'string' && o.fill.startsWith('url('); return `<text x="${x}" y="${y}" font-size="${o.size || 11}" fill="${hi ? INK : o.fill || MUTE}" font-weight="${hi ? 700 : o.w || 500}" text-anchor="${o.a || 'start'}">${esc(s)}</text>`; };
  const L = (x1, y1, x2, y2, c = INK, w = 1, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
  const svg = (w, h, body) => `<svg class="ch" viewBox="0 0 ${w} ${h}" fill="none">${body}</svg>`;
  const dl = (i, step = .05, base = .1) => `style="--dl:${(base + i * step).toFixed(2)}s"`;
  const drawn = (d, c = INK, w = 1.4, i = 0, len = 900) => `<path class="draw" d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" filter="url(#inkf)" style="--len:${len};--dl:${(.1 + i * .1).toFixed(2)}s"/>`;

  // ---------- data ----------
  const days = D.savesByDay.filter((d) => d[0] >= '2026-10-04');
  const lab = (d) => new Date(d + 'T12:00:00').getDate() + '';
  const sel = days.findIndex((d) => d[0] === '2026-10-12');
  let acc = 0; const cum = days.map(([d, n]) => [d, (acc += n)]);
  const SHORTS = Object.fromEntries(((D.brand && D.brand.territories) || []).filter((t) => t.short).map((t) => [t.label, t.short]));
  const topics = D.radar.topics.map(([n, c]) => [SHORTS[n] || n.split(/[:/]/)[0].trim(), c]);
  const accts = D.accounts.map((a, i) => ({ name: a.name, done: i === 0 ? 3 : 0, goal: a.daily_target * 7 }));
  const kinds = (() => { const m = {}; D.proposals.forEach((p) => { const s = p.section.split(':')[0].replace(' context', '').replace(/Trait \d/, 'Trait'); m[s] = (m[s] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 7); })();
  const funnel = [['Ideas', U.idea], ['Scripted', U.scripted], ['Made', U.made], ['Posted', U.posted]];

  // ---------- the charts ----------
  const C = {};
  // 1 hairline bars: each column is vertical hatching with an ink cap; the chosen day in colour
  C.hatch = () => { const W = 360, H = 190, b = 160, cw = 34, gap = 10, max = 6; return svg(W, H, days.map(([d, n], i) => { const x = 8 + i * (cw + gap), h = (n / max) * 130, on = i === sel, c = on ? AD : H1;
    return `<g class="grow" ${dl(i)} filter="url(#inkf)">${Array.from({ length: 8 }, (_, j) => L(x + 2 + j * 4.3, b, x + 2 + j * 4.3, b - h, c, on ? 1.3 : 1)).join('')}${L(x, b - h, x + cw, b - h, on ? AD : INK, 1.5)}</g>${t(x + cw / 2, H - 6, lab(d), { a: 'middle', fill: on ? AD : MUTE })}`; }).join('')); };
  // 2 lollipops: a stem and a dot; only the chosen dot is filled
  C.lolli = () => { const W = 360, H = 190, b = 160, max = 6; return svg(W, H, L(0, b, W, b, H2) + days.map(([d, n], i) => { const x = 24 + i * 44, y = b - (n / max) * 125, on = i === sel;
    return `<g class="grow" ${dl(i)}>${L(x, b, x, y, on ? AD : INK, on ? 1.6 : 1.1)}</g><circle class="pop" ${dl(i, .05, .5)} cx="${x}" cy="${y}" r="${on ? 6 : 4.5}" fill="${on ? A : '#fff'}" stroke="${on ? AD : INK}" stroke-width="1.4"/>${t(x, H - 6, lab(d), { a: 'middle', fill: on ? AD : MUTE })}`; }).join('')); };
  // 3 one ink line with a hatched floor; the last point carries the number
  C.line = () => { const W = 360, H = 190, b = 160, max = cum[cum.length - 1][1], pts = cum.map(([, v], i) => [10 + i * 46, b - (v / max) * 128]);
    let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], m = (x0 + x1) / 2; d += ` C${m},${y0} ${m},${y1} ${x1},${y1}`; }
    const [ex, ey] = pts[pts.length - 1];
    return svg(W, H, `<defs><pattern id="vh" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0V4" stroke="${H2}" stroke-width="1"/></pattern><clipPath id="under"><path d="${d} L${ex},${b} L${pts[0][0]},${b} Z"/></clipPath></defs>
      <rect x="0" y="0" width="${W}" height="${b}" fill="url(#vh)" clip-path="url(#under)"/>${L(0, b, W, b, H1)}${drawn(d, INK, 1.6)}<circle class="pop" style="--dl:1.2s" cx="${ex}" cy="${ey}" r="5" fill="${A}" stroke="${AD}" stroke-width="1.4"/>${t(ex - 10, ey - 12, max + ' saves', { a: 'end', fill: INK, w: 600, size: 12 })}${cum.map(([d], i) => i % 2 ? '' : t(10 + i * 46, H - 6, lab(d), { a: 'middle' })).join('')}`); };
  // 4 step line: the total climbs in steps; the last step in colour
  C.step = () => { const W = 360, H = 190, b = 160, max = cum[cum.length - 1][1]; let d = `M6,${b}`; const n = cum.length;
    cum.forEach(([, v], i) => { const x = 6 + (i / n) * 340, y = b - (v / max) * 128; d += ` V${y} H${6 + ((i + 1) / n) * 340}`; });
    const lx = 6 + ((n - 1) / n) * 340, ly = b - 128;
    return svg(W, H, `${L(6, b, 350, b, H1)}${drawn(d, INK, 1.4, 0, 1200)}${L(lx, ly, 346, ly, AD, 2.6, 'class="draw" style="--len:60;--dl:1.3s"')}${t(346, ly - 10, max, { a: 'end', fill: INK, w: 600, size: 13 })}${cum.map(([d], i) => t(6 + (i / n) * 340 + 20, H - 6, lab(d), { a: 'middle' })).join('')}`); };
  // 5 one dot per save, stacked by day
  C.units = () => { const W = 360, H = 190, b = 158; return svg(W, H, days.map(([d, n], i) => { const x = 22 + i * 45, on = i === sel;
    return Array.from({ length: n }, (_, j) => `<circle class="pop" ${dl(i * 3 + j, .03)} cx="${x}" cy="${b - j * 19}" r="7" fill="${on ? A : 'none'}" stroke="${on ? AD : INK}" stroke-width="1.3"/>`).join('') + t(x, H - 6, lab(d), { a: 'middle', fill: on ? AD : MUTE }); }).join('')); };
  // 6 rug: every save one tick on the October line
  C.rug = () => { const W = 360, H = 150, y = 70, x = (day) => 10 + ((day - 4) / 16) * 340; let ticks = '', j = 0;
    days.forEach(([d, n]) => { const dd = new Date(d + 'T12:00:00').getDate(); for (let i = 0; i < n; i++) { const xx = x(dd) + (i - (n - 1) / 2) * 3.2, last = d === days[days.length - 1][0]; ticks += L(xx, y - 26, xx, y + 26, last ? AD : INK, last ? 1.8 : 1, `class="grow" ${dl(j++, .03)}`); } });
    return svg(W, H, `${L(10, y, 350, y, H2)}${ticks}${[4, 8, 12, 16, 20].map((dd) => t(x(dd), H - 10, dd + ' Oct', { a: 'middle' })).join('')}`); };
  // 7 the number first, a sparkline under it
  C.spark = () => { const W = 360, H = 70, max = Math.max(...days.map((d) => d[1])), pts = days.map(([, n], i) => [6 + i * 48, 60 - (n / max) * 52]);
    const d = 'M' + pts.map((p) => p.join(',')).join(' L'); const [ex, ey] = pts[pts.length - 1];
    return `<div class="big">${cum[cum.length - 1][1]}</div><p class="q" style="margin:6px 0 18px">saves since 4 Oct · last one on 20 Oct</p>` + svg(W, H, `${drawn(d, INK, 1.3)}<circle class="pop" style="--dl:1.1s" cx="${ex}" cy="${ey}" r="4.5" fill="${A}" stroke="${AD}" stroke-width="1.3"/>`); };
  // 8 October as a calendar of ink circles; size = saves
  C.cal = () => { const W = 360, H = 230, cs = 46, m = Object.fromEntries(D.savesByDay.filter((d) => d[0].startsWith('2026-10')).map(([d, n]) => [+d.slice(8), n])); let out = 'MTWTFSS'.split('').map((c, i) => t(18 + i * cs + 8, 12, c, { a: 'middle' })).join('');
    for (let day = 1; day <= 31; day++) { const idx = day + 2, col = idx % 7, row = Math.floor(idx / 7), cx = 26 + col * cs, cy = 34 + row * 40, n = m[day] || 0, r = n ? Math.min(17, 4 + Math.sqrt(n) * 3.4) : 1.6, on = day === 12;
      out += `<circle class="pop" ${dl(day, .02)} cx="${cx}" cy="${cy}" r="${r}" fill="${on ? A : n ? 'none' : H1}" stroke="${on ? AD : n ? INK : 'none'}" stroke-width="1.3"/>${n > 9 ? t(cx, cy + 4, n, { a: 'middle', fill: INK, size: 10, w: 600 }) : ''}`; }
    return svg(W, H, out); };
  // 9 one line cut in parts; the biggest part in colour
  C.split = () => { const W = 360, H = 120, tot = topics.reduce((a, x) => a + x[1], 0); let x = 0, out = `<defs><pattern id="dh" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V4" stroke="${H1}" stroke-width="1"/></pattern></defs>`;
    topics.forEach(([n, c], i) => { const w = Math.max(2, (c / tot) * 356 - 4), on = i === 0; out += `<rect class="growx" ${dl(i, .08)} x="${x}" y="22" width="${w}" height="26" rx="3" fill="${on ? A : 'url(#dh)'}" stroke="${on ? AD : INK}" stroke-width="1.2" filter="url(#inkf)"/>${t(x, 70, c, { fill: on ? AD : INK, w: 600, size: 13 })}${w > 40 ? t(x, 86, n.split(' ')[0], {}) : ''}`; x += w + 4; });
    return svg(W, H, out); };
  // 10 waffle: a hundred dots, the read share filled
  C.waffle = () => { const tot = D.savesByDay.reduce((a, d) => a + d[1], 0), on = Math.round((D.radar.saves / tot) * 100), W = 360, H = 200; let out = '';
    for (let i = 0; i < 100; i++) { const c = i % 20, r = Math.floor(i / 20), f = i < on; out += `<circle class="pop" ${dl(i, .008)} cx="${12 + c * 17.4}" cy="${16 + r * 26}" r="6" fill="${f ? A : 'none'}" stroke="${f ? AD : H1}" stroke-width="1.2"/>`; }
    return svg(W, H, out + t(0, 160, `${on} in 100 saves are read`, { fill: INK, w: 600, size: 13 }) + t(0, 178, `${D.radar.saves} read of ${tot} saved`, {})); };
  // 11 ring of ticks, the share in colour, the count in the middle
  C.ticks = () => { const W = 360, H = 210, cx = 180, cy = 104, n = 60, share = 0.4; let out = '';
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2, on = i < n * share, r1 = 72, r2 = on ? 92 : 86; out += L(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2, on ? AD : H1, on ? 2 : 1.2, `class="pop" ${dl(i, .012)}`); }
    return svg(W, H, out + `<text x="${cx}" y="${cy + 14}" text-anchor="middle" font-family="Koh Santepheap, serif" font-size="44" font-weight="300" fill="${INK}">2/5</text>${t(cx, cy + 34, 'steps done', { a: 'middle' })}`); };
  // 12 circles by size, one per topic
  C.bubbles = () => { const W = 360, H = 170; let x = 10, out = '';
    topics.forEach(([n, c], i) => { const r = 9 + Math.sqrt(c) * 13, on = i === 0; x += r; out += `<circle class="pop" ${dl(i, .08)} cx="${x}" cy="${78 - r + 30}" r="${r}" fill="${on ? A : 'none'}" stroke="${on ? AD : INK}" stroke-width="1.3" filter="url(#inkf)"/>${t(x, 140, c, { a: 'middle', fill: on ? AD : INK, w: 600, size: 13 })}${t(x, 156, n.split(' ')[0], { a: 'middle', size: 10 })}`; x += r + 8; });
    return svg(W, H, out); };
  // 13 bullet: the target as an ink tick, what is done as a coloured stroke
  C.bullet = () => { const W = 360, H = 200, max = 21, x0 = 118, wd = 236; return svg(W, H, accts.map((a, i) => { const y = 26 + i * 46;
    return `${t(0, y + 4, a.name.replace(/ \(.*\)/, ''), { fill: INK, size: 12, w: 500 })}${L(x0, y, x0 + wd, y, H2, 1)}${Array.from({ length: 8 }, (_, j) => L(x0 + j * (wd / 7), y - 3, x0 + j * (wd / 7), y + 3, H2, 1)).join('')}
      ${L(x0 + (a.goal / max) * wd, y - 10, x0 + (a.goal / max) * wd, y + 10, INK, 1.6, `class="grow" ${dl(i, .1, .4)}`)}${a.done ? L(x0, y, x0 + (a.done / max) * wd, y, AD, 5, `class="growx" ${dl(i, .1, .6)}`) : `<circle cx="${x0}" cy="${y}" r="2.5" fill="${INK}"/>`}${t(W, y + 16, `${a.done} / ${a.goal}`, { a: 'end', size: 10 })}`; }).join('')); };
  // 14 dumbbell: done (dot) and target (ring) joined by a hairline
  C.dumb = () => { const W = 360, H = 200, max = 21, x0 = 118, wd = 230; return svg(W, H, accts.map((a, i) => { const y = 26 + i * 46, xd = x0 + (a.done / max) * wd, xg = x0 + (a.goal / max) * wd;
    return `${t(0, y + 4, a.name.replace(/ \(.*\)/, ''), { fill: INK, size: 12 })}${L(xd, y, xg, y, H1, 1.2, `class="growx" ${dl(i, .1)}`)}<circle class="pop" ${dl(i, .1, .5)} cx="${xg}" cy="${y}" r="6" fill="#fff" stroke="${INK}" stroke-width="1.3"/><circle class="pop" ${dl(i, .1, .7)} cx="${xd}" cy="${y}" r="6" fill="${a.done ? A : INK}" stroke="${a.done ? AD : INK}" stroke-width="1.3"/>${t(xg + 12, y + 4, a.goal, { size: 10 })}`; }).join('') + t(x0, H - 4, '● posted   ○ target this week', { size: 10 })); };
  // 15 dot plot: a ranking on hairlines, the first in colour
  C.dots = () => { const W = 360, H = 230, max = kinds[0][1], x0 = 104, wd = 240; return svg(W, H, kinds.map(([n, c], i) => { const y = 16 + i * 30, on = i === 0, x = x0 + (c / max) * wd;
    return `${t(0, y + 4, n, { fill: INK, size: 12 })}${L(x0, y, x0 + wd, y, H2, 1, 'stroke-dasharray="1 4"')}<circle class="pop" ${dl(i, .07)} cx="${x}" cy="${y}" r="5.5" fill="${on ? A : INK}" stroke="${on ? AD : INK}" stroke-width="1.2"/>${t(x + 12, y + 4, c, { size: 11, fill: on ? AD : MUTE, w: 600 })}`; }).join('')); };
  // 16 funnel: hatched stages narrowing, the narrowest one (the bottleneck) in colour
  C.funnel = () => { const W = 360, H = 220, max = funnel[0][1], cx = 220; const low = funnel.reduce((m, f, i) => (f[1] < funnel[m][1] ? i : m), 0); let out = `<defs><pattern id="fh" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0V4" stroke="${H1}" stroke-width="1"/></pattern></defs>`;
    funnel.forEach(([n, v], i) => { const w = Math.max(6, (v / max) * 270), y = 10 + i * 52, on = i === low; out += `<rect class="growx" ${dl(i, .1)} x="${cx - w / 2}" y="${y}" width="${w}" height="34" rx="4" fill="${on ? A : 'url(#fh)'}" stroke="${on ? AD : INK}" stroke-width="1.2" filter="url(#inkf)" style="transform-origin:center;--dl:${(.1 + i * .1).toFixed(2)}s"/>${t(0, y + 15, n, { fill: INK, size: 12, w: 500 })}${t(0, y + 30, v, { size: 11, fill: on ? AD : MUTE, w: 600 })}`; });
    return svg(W, H, out); };
  // 17 gauge: half a ring of ticks from 0 to the goal, the needle where we are
  C.gauge = () => { const W = 360, H = 200, cx = 180, cy = 160, n = 31; let out = '';
    for (let i = 0; i < n; i++) { const a = Math.PI + (i / (n - 1)) * Math.PI, big = i % 5 === 0; out += L(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112, cx + Math.cos(a) * (big ? 132 : 124), cy + Math.sin(a) * (big ? 132 : 124), big ? INK : H1, big ? 1.5 : 1, `class="pop" ${dl(i, .015)}`); }
    out += L(cx, cy, cx - 100, cy, AD, 2.4, 'class="draw" style="--len:120;--dl:.6s"') + `<circle cx="${cx}" cy="${cy}" r="6" fill="${A}" stroke="${AD}" stroke-width="1.4"/>`;
    return svg(W, H, out + `<text x="${cx}" y="${cy - 30}" text-anchor="middle" font-family="Koh Santepheap, serif" font-size="48" font-weight="300" fill="${INK}">0</text>${t(cx, cy - 10, 'of 1,500 downloads', { a: 'middle' })}${t(40, cy + 22, '0', {})}${t(320, cy + 22, '1,500', { a: 'end' })}`); };
  // 18 the steps of one piece: done in ink, now in colour, the rest a dotted hairline
  C.steps = () => { const W = 360, H = 120, S = ['Pick', 'Parts', 'Make', 'Approve', 'Measure'], sw = 64; return svg(W, H, S.map((s, i) => { const x = 6 + i * (sw + 8), done = i < 2, now = i === 2;
    return `${done ? L(x, 40, x + sw, 40, INK, 3, `class="growx" ${dl(i, .1)}`) : now ? L(x, 40, x + sw * .45, 40, AD, 3, `class="growx" ${dl(i, .1)}`) + L(x, 40, x + sw, 40, H1, 1.2, 'stroke-dasharray="1 4"') : L(x, 40, x + sw, 40, H1, 1.2, 'stroke-dasharray="1 4"')}
      ${t(x, 66, s, { fill: now ? AD : done ? INK : MUTE, w: now ? 700 : 500, size: 12 })}${t(x, 82, done ? 'done' : now ? 'now' : '', { size: 10 })}`; }).join('')); };

  return C;
};
