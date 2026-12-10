// One checker for a Figma piece (research/figma-plugin/PLAN.md §1.5, decision 3 of 9 Dec 2026): the measurable lines of
// brand-design's Gate 7 and the team's standing rules, ported from creative/studio/figma-artworks/qa/check_piece.py so
// the Vetto plugin for Figma, Claude (vetto_piece_check) and later the platform get the same answer. It reads what
// lib/figma-read-piece.txt returns from Figma (the same reader, run in the plugin or through use_figma) and reports pass / warn /
// fail per check, with the layer to fix. It flags; people decide. It reads layer geometry, not pixels, and does not judge
// the idea, eye order or the AI finish: those stay by eye. Free: no model, no network.
//
// Checks
//   fonts       every text is in a real, loaded font (no missing font, no silent Inter), and in the brand's kit
//   contrast    text on a solid ground: 4.5:1 (3:1 at 24 px or 18.7 px bold and up)
//   on-picture  text over a photo or picture is white and has a dark fade, an outline or a shadow under it
//   paint       one paint per element: no gradient with a stroke or a glow on the same element; no gradient words under 48 px
//   safe-zone   words and buttons inside the format's safe zone (lib/statics.js sizes; 1.91:1 and 300x250 ours)
//   clipping    no text cut by the frame or by a clipping parent; no two texts on top of each other
//   black       no big near-black block (his rule: no black accents; ink words are fine)
//   brand       a colour the brand keeps as an accent (facts.accent_only) is not used as the ground
//   marks       face, logo, app icon or the brand's mascot present: needs a tick from a person
//   guides      safe-zone or first-screen guides still visible (hide before export)
//   copy        lib/copylint.js on every text (generic words, bait, dead openers)
//   facts       amounts other than the brand's own, "up to", features not built without "coming soon"
//   export      file weight at 1x: 150 KB for display banners (300x250 and other IAB sizes)
import fs from 'node:fs';
import { lint } from './copylint.js';
import { SIZES } from './statics.js';

export const CHECKS = ['fonts', 'contrast', 'on-picture', 'paint', 'safe-zone', 'clipping', 'black', 'brand', 'marks', 'guides', 'copy', 'facts', 'export'];
// safe zones [top, right, bottom, left] in px: the first three from lib/statics.js, the last two ours
const SAFE = new Map([
  ...Object.values(SIZES).map(s => [`${s.w}x${s.h}`, { safe: s.safe, src: 'engine', strict: s.w === 1080 && s.h === 1920 }]),
  ['1200x628', { safe: [48, 48, 48, 48], src: 'ours', strict: false }], ['300x250', { safe: [16, 16, 16, 16], src: 'ours', strict: false }],
]);
const DISPLAY = new Set(['300x250', '728x90', '160x600', '300x600', '320x50', '320x100', '970x250', '336x280']);
const GUIDE_NAMES = ['safe zone guide', 'first screen line'];
// Marks that are never on a piece without a person's tick (VETTO.md: no mascot, no logo, no face without a yes). The
// brand's own mascot, by its name in the kit, joins them in factsFor.
export const NEEDS_TICK = ['face', 'logo', 'app icon', 'mascot'];
// An amount of money in a text: any currency sign before or after the number, or an ISO code or the word after it.
const CODES = (Intl.supportedValuesOf?.('currency') || []).join('|');
const AMOUNT = new RegExp(String.raw`\p{Sc}\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?(?:\p{Sc}|${CODES ? `(?:${CODES})\\b|` : ''}euros?\b|dollars?\b)`, 'gu');
export const MAX_NODES = 2000;

// Python's round(): half to even, so the colours mixed here are the ones the Python checker mixed.
const pyRound = v => { const f = Math.floor(v), d = v - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); };
const hexByte = n => n.toString(16).toUpperCase().padStart(2, '0');
const rgbOf = hx => [1, 3, 5].map(i => parseInt(hx.slice(i, i + 2), 16));

function lum(hx) {
  const f = c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = rgbOf(hx).map(x => x / 255);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const mix = (top, a, bottom) => { const t = rgbOf(top), b = rgbOf(bottom); return `#${t.map((x, i) => hexByte(pyRound(x * a + b[i] * (1 - a)))).join('')}`; };
const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
function overlap(a, b) {
  if (!a || !b) return 0;
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
}
const covers = (back, front, share = 0.6) => { const area = front ? front[2] * front[3] : 0; return Boolean(area) && overlap(back, front) >= share * area; };
// The node's top visible solid colour and its alpha (fill opacity x layer opacity), or null.
function solid(n) {
  const f = n.f || [];
  for (let i = f.length - 1; i >= 0; i--) if (f[i].t === 'SOLID') return [f[i].c, f[i].o * (n.op ?? 1)];
  return null;
}
// An open path (a rule, an underline, a strike-through) paints only its stroke: Figma ignores its fill. Readings since
// 1 Dec 2026 carry "open"; older ones fall back to a thin stroked vector.
function isLine(n) {
  if (n.k !== 'VECTOR') return false;
  if ('open' in n) return n.open === 1;
  return Boolean(n.st && n.st.length) && Boolean(n.b) && Math.min(n.b[2], n.b[3]) <= 30;
}
const near = (a, b, tol = 12) => { const x = rgbOf(a), y = rgbOf(b); return x.every((v, i) => Math.abs(v - y[i]) <= tol); };
const has = (n, kind) => (n.f || []).some(p => String(p.t).startsWith(kind));
const fixed = (v, d) => Number(v).toFixed(d);
const lc = s => String(s ?? '').toLowerCase();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A reading as lib/figma-read-piece.txt returns it ({ root: { id, name, w, h }, nodes, export? }), checked for shape and size first:
// it comes from outside (a plugin, an agent), so a wrong one is refused with why, never half-read.
export function cleanSpec(spec) {
  const s = spec && typeof spec === 'object' && spec.result && !spec.root ? spec.result : spec;
  const bad = m => Object.assign(new Error(`spec: ${m} (the JSON lib/figma-read-piece.txt returns: { root: { id, name, w, h }, nodes }).`), { status: 400 });
  if (!s || typeof s !== 'object' || !s.root || !Array.isArray(s.nodes)) throw bad('root and nodes are needed');
  if (!(s.root.w > 0 && s.root.h > 0)) throw bad('root.w and root.h are the frame\'s size');
  if (s.nodes.length > MAX_NODES) throw bad(`at most ${MAX_NODES} layers`);
  s.nodes.forEach((n, k) => {
    if (!n || typeof n !== 'object' || n.i !== k) throw bad(`nodes[${k}].i must be ${k}: the layers in the reader's order`);
    if (n.p != null && !(Number.isInteger(n.p) && n.p >= 0 && n.p < k)) throw bad(`nodes[${k}].p must be an earlier layer`);
    if (n.clip != null && n.clip !== 0 && !(Number.isInteger(n.clip) && n.clip >= 0 && n.clip < k)) throw bad(`nodes[${k}].clip must be an earlier layer`);
    if (n.b != null && !(Array.isArray(n.b) && n.b.length === 4 && n.b.every(Number.isFinite))) throw bad(`nodes[${k}].b is [x, y, w, h]`);
    for (const key of ['f', 'st']) for (const p of n[key] || []) {
      if (p.t === 'SOLID' && !/^#[0-9A-F]{6}$/i.test(String(p.c))) throw bad(`nodes[${k}].${key}: a solid paint needs c as #RRGGBB`);
      if (String(p.t).startsWith('GRADIENT') && !(p.s || []).every(x => Array.isArray(x) && /^#[0-9A-F]{6}$/i.test(String(x[0])))) throw bad(`nodes[${k}].${key}: gradient stops are [#RRGGBB, alpha, position]`);
    }
    if (n.k === 'TEXT' && n.tx && typeof n.tx.c !== 'string') throw bad(`nodes[${k}].tx.c is the text`);
  });
  return s;
}

function ancestors(n, by) {
  const out = [];
  let p = n.p;
  while (p !== null && p !== undefined) { out.push(p); p = by.get(p)?.p; }
  return out;
}

// The findings for one reading: [{ check, level: 'fail'|'warn', msg, node, id }], in the order the Python checker gives.
// facts: { fonts: [], needs_tick: [], amounts_allowed: [], not_built: [] }, the brand's (factsFor below, or a file).
export function check(spec, facts = {}) {
  const s = cleanSpec(spec);
  const W = s.root.w, H = s.root.h;
  // a line's fill never shows: left out, so it is not read as a ground or a block (a false fail, 1 Dec 2026)
  const nodes = s.nodes.map(n => { if (!isLine(n)) return n; const { f, ...rest } = n; return rest; });
  const by = new Map(nodes.map(n => [n.i, n]));
  const vis = nodes.filter(n => n.v && n.b);
  const texts = vis.filter(n => n.k === 'TEXT' && n.tx && n.tx.c.trim());
  const inGuide = n => ancestors(n, by).some(a => GUIDE_NAMES.some(g => lc(by.get(a).n).includes(g))) || GUIDE_NAMES.some(g => lc(n.n).includes(g));
  const R = [];
  const add = (chk, level, msg, node = null) => R.push({ check: chk, level, msg, node: node ? node.n : '', id: node ? node.id : '' });
  const fonts = facts.fonts || [];

  // fonts
  for (const t of texts) {
    const tx = t.tx;
    if (tx.miss) add('fonts', 'fail', `missing font ${tx.fam} ${tx.sty}: it shows in a fallback`, t);
    else if (tx.fam === 'Inter' && !fonts.includes('Inter')) add('fonts', 'fail', 'text landed in Inter (the importer\'s fallback), not the intended font', t);
    else if (fonts.length && !fonts.includes(tx.fam)) add('fonts', 'warn', `${tx.fam} is not in the brand kit: chosen on purpose?`, t);
  }

  // what sits under each text: earlier (painted below), visible, overlapping, not a guide
  for (const t of texts) {
    if (inGuide(t)) continue;
    const tb = t.b, size = t.tx.sz, bold = ['Bold', 'Black', 'Heavy', 'SemiBold'].some(w => String(t.tx.sty).includes(w));
    let below = vis.filter(n => n.i < t.i && n.k !== 'TEXT' && n.f && n.f.length && !inGuide(n) && covers(n.b, tb, 0.3)).sort((a, b) => a.i - b.i);
    const fill = solid(t);
    if (!fill) {
      if ((t.f || []).some(p => String(p.t).startsWith('GRADIENT')) && size < 48) add('paint', 'fail', `gradient on words at ${fixed(size, 0)} px: words stay one colour (his rule)`, t);
      continue;
    }
    let fg = fill[0];
    // only what lies above the last fully opaque solid ground counts (a button over a photo is a solid ground)
    const opaque = below.map((n, k) => (solid(n) && solid(n)[1] >= 0.95 && !has(n, 'IMAGE') && covers(n.b, tb, 0.95)
      && !(lc(n.n).includes('picture') || lc(n.n).includes('photo')) ? k : -1)).filter(k => k >= 0);
    if (opaque.length) below = below.slice(opaque[opaque.length - 1]);
    const picture = below.some(n => has(n, 'IMAGE'));
    const placeholder = below.some(n => lc(n.n).includes('picture') || lc(n.n).includes('photo'));
    if (picture || placeholder) {
      const fade = below.some(n => has(n, 'GRADIENT') && covers(n.b, tb, 0.6));
      const outline = Boolean(t.st && t.st.length) || (t.fx || []).some(e => e.t === 'DROP_SHADOW');
      if (lum(fg) < 0.8) add('on-picture', 'fail', `text over a picture is ${fg}, not white (his rule: white words over photo, video, glass)`, t);
      else if (!(fade || outline)) add('on-picture', 'warn', 'white text over a picture with no dark fade, outline or shadow under it: check on the real photo', t);
      continue;
    }
    // solid ground: composite the stack from the bottom up
    let ground = '#FFFFFF';
    for (const n of below) {
      const sd = solid(n);
      if (sd) ground = sd[1] < 1 ? mix(sd[0], sd[1], ground) : sd[0];
      else if (has(n, 'GRADIENT')) {
        const stops = n.f.filter(p => String(p.t).startsWith('GRADIENT')).flatMap(p => p.s || []);
        if (stops.length) {   // the worst stop for this text
          const g0 = ground;
          ground = stops.map(([c, a]) => mix(c, a, g0)).reduce((w, g) => (ratio(fg, g) < ratio(fg, w) ? g : w));
        }
      }
    }
    if ((t.op ?? 1) < 1) fg = mix(fg, t.op, ground);
    const need = size >= 24 || (bold && size >= 18.66) ? 3.0 : 4.5;
    const r = ratio(fg, ground);
    if (r < need) add('contrast', 'fail', `${fixed(r, 1)}:1 (${fg} on ${ground}), needs ${fixed(need, 1)}:1 at ${fixed(size, 0)} px`, t);
  }

  // one paint per element (shapes and frames; native text outlines are allowed)
  for (const n of vis) {
    if (n.k === 'TEXT' || inGuide(n)) continue;
    const grad = has(n, 'GRADIENT');
    const glow = (n.fx || []).some(e => ['DROP_SHADOW', 'INNER_SHADOW'].includes(e.t) && e.ox === 0 && e.oy === 0 && (e.r || 0) >= 8);
    const stroke = Boolean(n.st && n.st.length) && n.st.some(p => p.t === 'SOLID');
    const base = solid(n);
    const otherStroke = stroke && (!base || n.st.some(p => p.t === 'SOLID' && p.c !== base[0]));
    if ((grad && (stroke || glow)) || (otherStroke && glow)) add('paint', 'fail', 'more than one paint on one element (gradient / stroke of another colour / glow): pick one', n);
  }

  // safe zone
  const key = `${W}x${H}`;
  const zone = SAFE.get(key);
  if (zone) {
    const [t_, r_, b_, l_] = zone.safe;
    const x0 = l_, y0 = t_, x1 = W - r_, y1 = H - b_;
    for (const n of vis) {
      const isBtn = n.k !== 'TEXT' && /\b(button|cta)\b/i.test(n.n);
      if ((n.k === 'TEXT' && n.tx && n.tx.c.trim() && !inGuide(n)) || isBtn) {
        if (isBtn || !ancestors(n, by).some(a => /\b(button|cta)\b/i.test(by.get(a).n))) {
          const [x, y, w, h] = n.b;
          if (x < x0 - 1 || y < y0 - 1 || x + w > x1 + 1 || y + h > y1 + 1)
            add('safe-zone', zone.strict ? 'fail' : 'warn', `outside the ${W}x${H} safe zone (${zone.src}): platform UI or the edge can cover it`, n);
        }
      }
    }
  } else if (W === 390) {
    for (const t of texts) {
      const [x, , w] = t.b;
      if (!inGuide(t) && (x < 19 || x + w > W - 19)) add('safe-zone', 'warn', 'closer than 20 px to the phone\'s edge', t);
    }
  }

  // clipping and text on text
  for (const t of texts) {
    const [x, y, w, h] = t.b;
    if (x < -1 || y < -1 || x + w > W + 1 || y + h > H + 1) add('clipping', 'fail', 'text runs past the frame\'s edge and is cut', t);
    const c = t.clip;
    if (c !== null && c !== undefined && c !== 0 && by.get(c)?.b) {
      const [cx, cy, cw, ch] = by.get(c).b;
      if (x < cx - 1 || y < cy - 1 || x + w > cx + cw + 1 || y + h > cy + ch + 1) add('clipping', 'fail', `text is cut by "${by.get(c).n}"`, t);
    }
  }
  texts.forEach((a, i) => {
    for (const b of texts.slice(i + 1))
      if (!inGuide(a) && !inGuide(b) && overlap(a.b, b.b) > 0.15 * Math.min(a.b[2] * a.b[3], b.b[2] * b.b[3])) add('clipping', 'warn', `sits on top of "${b.n}"`, a);
  });

  // big near-black blocks
  for (const n of vis) {
    const sd = solid(n);
    if (n.k !== 'TEXT' && sd && lum(sd[0]) < 0.012 && sd[1] * (n.op ?? 1) > 0.5 && n.b[2] * n.b[3] > 0.02 * W * H && !inGuide(n))
      add('black', 'warn', `near-black block (${sd[0]}) over ${fixed(100 * n.b[2] * n.b[3] / (W * H), 0)}% of the piece: his rule is no black accents`, n);
  }

  // a brand colour that is an accent only, used as a ground (facts.accent_only: { colours, max_share?, note? })
  const acc = facts.accent_only;
  if (acc && Array.isArray(acc.colours)) {
    for (const c of acc.colours) {
      if (!/^#[0-9A-F]{6}$/i.test(String(c))) continue;
      const hits = vis.filter(n => n.k !== 'TEXT' && solid(n) && near(solid(n)[0], c.toUpperCase()) && solid(n)[1] > 0.5 && !inGuide(n));
      const share = hits.reduce((sum, n) => sum + n.b[2] * n.b[3], 0) / (W * H);
      if (share > (acc.max_share ?? 0.25)) {
        const big = hits.reduce((m, n) => (n.b[2] * n.b[3] > m.b[2] * m.b[3] ? n : m));
        add('brand', 'fail', `${c} covers about ${fixed(100 * Math.min(share, 1), 0)}% of the piece: ${acc.note || 'an accent colour, not a ground'}`, big);
      }
    }
  }

  // marks that need a tick
  for (const n of vis) {
    const label = lc(`${n.mc || ''} ${n.n}`);
    for (const m of facts.needs_tick || []) {
      if (new RegExp(`\\b${escRe(lc(m))}\\b`).test(label) && n.k !== 'TEXT') { add('marks', 'warn', `"${m}" is on the piece: only with a person's tick`, n); break; }
    }
  }

  // guides
  for (const n of nodes) {
    if (n.v && GUIDE_NAMES.some(g => lc(n.n).includes(g)) && !ancestors(n, by).some(a => GUIDE_NAMES.some(g => lc(by.get(a).n).includes(g))))
      add('guides', 'warn', 'guide is visible: hide it before export', n);
  }

  // copy and facts
  const allText = new Map(texts.filter(t => !inGuide(t)).map(t => [t.id, t.tx.c]));
  for (const [id, c] of allText) {
    const t = texts.find(x => x.id === id);
    for (const issue of lint(c, { onScreen: true })) add('copy', 'warn', issue, t);
  }
  const joined = lc([...allText.values()].join(' '));
  const allowed = facts.amounts_allowed || [];
  for (const t of texts) {
    if (inGuide(t)) continue;
    const c = t.tx.c;
    for (const amt of c.match(AMOUNT) || [])
      if (allowed.length && !allowed.includes(amt.replace(/ /g, ''))) add('facts', 'warn', `amount "${amt}" is not the brand's (${allowed.join(', ')}): check it is real`, t);
    if (/\bup to\b/i.test(c)) add('facts', 'warn', '"up to": one value per offer', t);
    for (const f of facts.not_built || [])
      if (lc(c).includes(f) && !joined.includes('coming soon') && !joined.includes('soon')) add('facts', 'fail', `"${f}" is not built yet and the piece does not say "coming soon"`, t);
  }

  // export weight
  const ex = s.export || {};
  if (Number.isFinite(ex.jpg)) {
    const best = Math.min(ex.jpg, Number.isFinite(ex.png) ? ex.png : ex.jpg);
    if (DISPLAY.has(key) && best > 150 * 1024) add('export', 'fail', `${Math.floor(best / 1024)} KB at 1x: display banners must be under 150 KB`, null);
  }
  return R;
}

// The answer as the plugin and Claude show it: each check's result, the findings (fails first) and what stays by eye.
export function summary(spec, R) {
  const s = cleanSpec(spec);
  const checks = CHECKS.map(c => {
    const rs = R.filter(r => r.check === c);
    return { check: c, result: rs.some(r => r.level === 'fail') ? 'fail' : rs.length ? 'warn' : 'pass', findings: rs.length };
  });
  const fails = R.filter(r => r.level === 'fail').length, warns = R.length - fails;
  return {
    frame: { id: String(s.root.id ?? ''), name: String(s.root.name ?? ''), w: s.root.w, h: s.root.h },
    result: fails ? 'fail' : warns ? 'warn' : 'pass', fails, warns, checks,
    findings: [...R].sort((a, b) => (a.level === 'fail' ? 0 : 1) - (b.level === 'fail' ? 0 : 1) || a.check.localeCompare(b.check)),
    note: 'A fail is fixed before the team sees the piece; a warn is looked at. It flags; people decide.',
    by_eye: 'Still by eye (brand-design checklist.md): one job, eye order, small size, the AI finish, options different in kind.',
    truncated: Boolean(s.truncated),
  };
}

// The brand's facts for the check, from what Vetto knows: the fonts of the kit and of the approved look, the look's colours
// kept as an accent only (their role says so: "accent only"), the marks that always need a person's tick, and the piece's
// own approved brief: the amounts it may say and what is "coming soon".
export function factsFor({ kitFonts = [], lookFonts = [], lookColours = [], brief = null, mascot = null } = {}) {
  const fonts = [...new Set([...kitFonts, ...lookFonts].map(f => String(f || '').trim()).filter(Boolean))];
  const said = brief?.fields?.facts ? String(brief.fields.facts) : '';
  const amounts = [...new Set((said.match(AMOUNT) || []).map(a => a.replace(/ /g, '')))];
  const notBuilt = [...said.matchAll(/([^,.;:\n()]+?)\s*[(:,–-]?\s*coming soon/gi)].map(m => lc(m[1]).trim()).filter(x => x && x.length <= 60);
  const accents = (lookColours || []).filter(c => /accent[ -]only|only (as )?(an )?accent/i.test(String(c?.role || '')) && /^#[0-9A-F]{6}$/i.test(String(c?.hex || '').trim()))
    .map(c => String(c.hex).trim().toUpperCase());
  const marks = [...new Set([...NEEDS_TICK, ...(String(mascot || '').trim() ? [String(mascot).trim()] : [])])];
  return { fonts, needs_tick: marks, amounts_allowed: amounts, not_built: [...new Set(notBuilt)],
    ...(accents.length ? { accent_only: { colours: accents, max_share: 0.25, note: 'the brand keeps this colour as an accent, not a ground' } } : {}) };
}

// The reader (lib/figma-read-piece.txt, Plugin API code, read-only) with the frame's id filled in. An id is Figma's
// "12:34", or an instance's "I12:34;56:78".
export function reader(node) {
  const id = String(node ?? '').trim();
  if (!/^I?\d+:\d+(;\d+:\d+)*$/.test(id)) throw Object.assign(new Error('node: the frame\'s id in Figma, like 12:34 (from the frame\'s link, node-id=12-34).'), { status: 400 });
  return fs.readFileSync(new URL('./figma-read-piece.txt', import.meta.url), 'utf8').replace('__ROOT_ID__', id);
}
