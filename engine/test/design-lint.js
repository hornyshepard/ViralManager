// The design detector (U3, 15 Oct 2026). It reads the app's CSS (public/*.css, but not theme.css, where the tokens
// live, nor fonts.css, the video text looks), the scripts in public/, and the HTML the routes write (routes/*.js,
// lib/html.js), and lists every place that leaves the system of DESIGN.md: a hand-typed colour, shadow, layer, corner,
// text size or space; a loop; hover without a mouse; an old phone width; a small control with no touch size; a
// hand-written style attribute; a black fill or a black focus ring. design-system.test.js compares the list with
// design-baseline.json: what is there today may stay, nothing may grow. No browser and no packages: it reads text.
//
// A finding can be excused, with a reason, by a comment on its line or on the line above it (or above its rule):
//   /* ds-ok: the reason, in words */   (CSS and JS)      // ds-ok: the reason   (JS)
// Excused findings are counted apart, under a small cap (DS_OK_MAX). A "ds-ok" with no reason excuses nothing.
import fs from 'node:fs';
import path from 'node:path';

export const DS_OK_MAX = 10;

// What each kind is, and what to use instead (the message of a failing test).
export const KINDS = {
  color: 'a colour typed by hand: use a token of theme.css (--ink, --muted, --line, --line-field, --surface, --surface-2, --sunken, --tint, --ok/--warn/--bad…)',
  shadow: 'a shadow typed by hand: use --shadow-1, --shadow-2, --shadow-pop, --card-ring, --ring-inset, --ring-inset-strong, --ring-tint, --focus or --ring-selected',
  'z-index': 'a layer typed by hand: use one of theme.css (--z-sticky, --z-save, --z-note, --z-groups, --z-bar, --z-preview, --z-dock, --z-menu, --z-menu-top, --z-toast, --z-skip); -1 to 2 are free inside a component',
  radius: 'a corner off the system: --r (16 px), --r-sm (8 px), --r-pill or 50%',
  'font-size': 'a text size off the six: --t-12 / --t-14 / --t-16 / --t-20 / --t-28 / --t-40 (or --fs-*); clamp() only on the statements that have it',
  spacing: 'a space off the 8 px grid: --g1 8 · --g2 16 · --g3 24 · --g4 32… (4 px, --g-half, only inside a control)',
  loop: 'a loop: only "breathe" ("Vetto is working") and the chosen alive parts (animations named alive-*, DESIGN.md "The alive parts") loop, and the places\' glow while its panel is open; stop it, or run it a set number of times',
  hover: 'hover without a mouse check: put it under @media (hover: hover) and (pointer: fine), with an :active twin for a tap',
  'phone-width': 'an old phone width: the one phone limit is max-width: 767px (min-width: 768px)',
  'small-target': 'a control under 44 px with no touch size: add it to a @media (pointer: coarse) block at 44 px, or give it a 44 px tap area (::after with a negative inset)',
  'inline-style': 'a style written into the HTML: give it a class in a CSS file (inline styles only for data: a % width, an image, a CSS variable)',
  'black-fill': 'a black fill in the interface: use --surface, --surface-2, --sunken or --tint; black only behind video (a frame, a player)',
  'black-focus': 'a black focus ring: the focus is indigo, outline: 2px solid var(--focus-ring)',
};

const lineStarts = text => { const s = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1); return s; };
const lineOf = (starts, off) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= off) lo = m; else hi = m - 1; } return lo + 1; };
const norm = v => v.replace(/\s+/g, ' ').replace(/\s*!important$/, '').trim();

// ds-ok comments: line → reason ('' when there is none)
function dsOks(text) {
  const starts = lineStarts(text), out = new Map();
  for (const m of text.matchAll(/(?:\/\*|\/\/)\s*ds-ok\b:?\s*([^*\n]*?)\s*(?:\*\/|$)/gm)) out.set(lineOf(starts, m.index), m[1].trim());
  return out;
}

// CSS → rules: { sel, at: [@media heads], line (of the selector), decls: [{ prop, value, line }] }. Comments become spaces
// (newlines kept), strings and parentheses are respected, so a data: URL never breaks a rule.
export function parseCss(src) {
  const text = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const starts = lineStarts(text), rules = [], stack = [];
  let i = 0, start = 0;
  const skipString = j => { const q = text[j]; j++; while (j < text.length && text[j] !== q) { if (text[j] === '\\') j++; j++; } return j; };
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") { i = skipString(i) + 1; continue; }
    if (c === '{') {
      const head = text.slice(start, i).trim();
      if (head.startsWith('@')) { stack.push(head.replace(/\s+/g, ' ')); i++; start = i; continue; }
      // a rule: its body runs to the matching }, outside strings
      let j = i + 1;
      while (j < text.length && text[j] !== '}') { if (text[j] === '"' || text[j] === "'") j = skipString(j); j++; }
      const selStart = start + (text.slice(start, i).length - text.slice(start, i).trimStart().length);
      rules.push({ sel: head.replace(/\s+/g, ' '), at: [...stack], line: lineOf(starts, selStart), decls: decls(text, i + 1, j, starts) });
      i = j + 1; start = i; continue;
    }
    if (c === '}') { stack.pop(); i++; start = i; continue; }
    if (c === ';' && text.slice(start, i).trim().startsWith('@')) { i++; start = i; continue; }
    i++;
  }
  return rules;
}
function decls(text, from, to, starts) {
  const out = [];
  let depth = 0, s = from;
  const push = e => {
    const raw = text.slice(s, e), k = raw.indexOf(':');
    if (k > 0) {
      const lead = raw.length - raw.trimStart().length;
      out.push({ prop: raw.slice(0, k).trim().toLowerCase(), value: norm(raw.slice(k + 1)), line: lineOf(starts, s + lead) });
    }
  };
  for (let i = from; i < to; i++) {
    const c = text[i];
    if (c === '"' || c === "'") { const q = c; i++; while (i < to && text[i] !== q) { if (text[i] === '\\') i++; i++; } continue; }
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth === 0) { push(i); s = i + 1; }
  }
  push(to);
  return out;
}

// pieces of a value outside url(…) and, when asked, outside var(…)
const withoutUrls = v => v.replace(/url\((?:[^()]|\([^()]*\))*\)/g, ' ');
const withoutVars = v => { let p; do { p = v; v = v.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, ' '); } while (v !== p); return v; };
const balanced = (v, at) => { let d = 0; for (let i = at; i < v.length; i++) { if (v[i] === '(') d++; else if (v[i] === ')' && --d === 0) return v.slice(at, i + 1); } return v.slice(at); };
function colours(value) {
  const v = withoutUrls(value), found = [];
  for (const m of v.matchAll(/#[0-9a-f]{3,8}\b/gi)) found.push(m[0].toLowerCase());
  for (const m of v.matchAll(/\b(rgba?|hsla?|oklch|oklab|lab|lch|color)\(/gi)) found.push(norm(balanced(v, m.index + m[1].length)).replace(/^\(/, `${m[1].toLowerCase()}(`));
  for (const m of v.matchAll(/(?<![-\w])(black|white)(?![-\w])/gi)) found.push(m[1].toLowerCase());
  return found;
}
const SHADOW_TOKENS = /^var\(--(shadow-1|shadow-2|shadow-pop|card-ring|ring-inset|ring-inset-strong|ring-tint|focus|ring-selected)\)$/;
const splitTop = (v, sep = ',') => { const out = []; let d = 0, s = 0; for (let i = 0; i < v.length; i++) { if (v[i] === '(') d++; else if (v[i] === ')') d--; else if (v[i] === sep && !d) { out.push(v.slice(s, i).trim()); s = i + 1; } } out.push(v.slice(s).trim()); return out; };
const RADIUS_OK = /^(0|inherit|16px|8px|999px|50%|var\(--r(-sm|-pill|-lg|-xl|-card)?\))$/;
const SIZES = new Set([12, 14, 16, 20, 28, 40]);
const SIZE_OK = /^(inherit|initial|unset|1em|100%|var\(--fs-[\w-]+\))$/;
const SPACING = /^(margin|padding|gap|row-gap|column-gap)(-(top|right|bottom|left|block|inline|block-start|block-end|inline-start|inline-end))?$/;
// the part of a selector a rule styles: its last compound, after the last combinator outside :not(…) / :is(…)
const subject = sel => { let d = 0, cut = 0; for (let i = 0; i < sel.length; i++) { const c = sel[i]; if (c === '(') d++; else if (c === ')') d--; else if (!d && /[\s>+~]/.test(c)) cut = i + 1; } return sel.slice(cut); };
const CONTROL = /^(button|a|summary|select|input|textarea|label)(?=$|[.:#[])|\.button\b|\[role=button\]|\.[\w-]*(btn|chip|tab|link|close|more|info|toggle|menu-item|nav|cta)\b/;
const isControl = sel => splitTop(sel).some(s => { const last = subject(s.trim()); return !last.includes('::') && CONTROL.test(last); });
const VIDEO_SCENE = /(video|player|slideview|adview|\.av-|frame|night|\.auth|::backdrop)/;
const DARK = v => /var\(--(ink|night|coral|coral-hover|coral-text)\)/.test(v) || /(?<![-\w])black(?![-\w])|#000\b|#000000\b|#0b0b0b\b|#111\b|#111111\b/i.test(v)
  || [...v.matchAll(/oklch\(\s*([\d.]+)%[^/)]*(?:\/\s*([\d.]+%?))?\)/g)].some(m => Number(m[1]) <= 25 && (m[2] === undefined || parseFloat(m[2]) / (m[2].endsWith('%') ? 100 : 1) >= 0.5))
  || [...v.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\)/g)].some(m => Math.max(+m[1], +m[2], +m[3]) <= 40 && (m[4] === undefined || +m[4] >= 0.5));

// One CSS file → findings { kind, file, line, value, sel }
export function lintCss(src, file) {
  const out = [], add = (kind, line, value, sel) => out.push({ kind, file, line, value, sel });
  const rules = parseCss(src);
  // selectors that get a touch size somewhere in this file (a coarse block) or a tap area (::before/::after with a
  // negative inset): they are not small on a phone
  const touched = new Set(rules.filter(r => r.at.some(a => /pointer:\s*coarse/.test(a))).flatMap(r => splitTop(r.sel)));
  for (const r of rules) if (r.decls.some(d => /^(inset|top|left)$/.test(d.prop) && /^-\d/.test(d.value))) for (const s of splitTop(r.sel)) if (/::(after|before)$/.test(s)) touched.add(s.replace(/::(after|before)$/, ''));
  for (const a of new Set(rules.flatMap(r => r.at))) {
    if (/(max|min)-width:\s*(720|721|640)px/.test(a)) add('phone-width', rules.find(r => r.at.includes(a))?.line || 1, a, '');
  }
  for (const r of rules) {
    const inKeyframes = r.at.some(a => /^@keyframes/.test(a));
    const coarse = r.at.some(a => /pointer:\s*coarse/.test(a)), mouse = r.at.some(a => /hover:\s*hover/.test(a));
    if (!inKeyframes && /:hover/.test(r.sel) && !mouse) add('hover', r.line, r.sel, r.sel);
    for (const d of r.decls) {
      const { prop, value, line } = d;
      if (prop.startsWith('--') && !colours(value).length) continue;
      // black and white in a mask are alpha, not colour (mask-image, and the --fade-* stops a mask reads)
      if (!/^(mask-image|-webkit-mask-image|mask|-webkit-mask)$|^--[\w-]*(fade|mask)/.test(prop)) for (const c of colours(value)) add('color', line, c, r.sel);
      if (prop === 'box-shadow' && value !== 'none' && !splitTop(value).every(p => SHADOW_TOKENS.test(p))) add('shadow', line, value, r.sel);
      if (prop === 'z-index' && !/^(auto|-1|0|1|2|var\(--z-[a-z-]+\))$/.test(value)) add('z-index', line, value, r.sel);
      if (/^border(-(top|bottom)-(left|right))?-radius$/.test(prop) && !value.split(/[\s/]+/).every(p => RADIUS_OK.test(p))) add('radius', line, value, r.sel);
      if (prop === 'font-size' && !SIZE_OK.test(value) && !(/^\d+px$/.test(value) && SIZES.has(parseInt(value, 10)))) add('font-size', line, value, r.sel);
      if (prop === 'font' && !/^(var\(--t-\d+\)|inherit|initial)$/.test(value)) {
        const size = /(?:^|\s)(clamp\([^)]*\)|var\(--fs-[\w-]+\)|-?\d*\.?\d+(?:px|r?em|%|vw|vh|pt))(?=\/|\s|$)/.exec(value)?.[1];
        if (size && !SIZE_OK.test(size) && !(/^\d+px$/.test(size) && SIZES.has(parseInt(size, 10)))) add('font-size', line, size, r.sel);
      }
      if (SPACING.test(prop)) {
        for (const m of withoutVars(withoutUrls(value)).matchAll(/-?\d*\.?\d+(px|r?em)\b/g)) {
          const n = Math.abs(parseFloat(m[0]));
          if (m[1] !== 'px' ? n !== 0 : !(n === 0 || n === 4 || n % 8 === 0)) add('spacing', line, m[0].replace(/^-/, ''), r.sel);
        }
      }
      if (/^(animation|animation-iteration-count)$/.test(prop) && /\binfinite\b/.test(value) && !/\bbreathe\b|(?<![-\w])alive-[\w-]+/.test(value)) add('loop', line, value.split(' ')[0], r.sel);
      if (!coarse && /^(min-height|height)$/.test(prop) && /^\d+(\.\d+)?px$/.test(value) && parseFloat(value) > 0 && parseFloat(value) < 44
        && isControl(r.sel) && !splitTop(r.sel).every(s => touched.has(s.trim()))) add('small-target', line, `${prop}: ${value}`, r.sel);
      if (/^(background|background-color)$/.test(prop) && !VIDEO_SCENE.test(r.sel) && DARK(withoutUrls(value))) add('black-fill', line, value, r.sel);
      if (/^(outline|outline-color)$/.test(prop) && /var\(--ink\)|(?<![-\w])black(?![-\w])|#000\b/.test(value)) add('black-focus', line, value, r.sel);
    }
  }
  return out;
}

// A script: an old phone width in matchMedia, a Web Animation that never ends.
export function lintScript(src, file) {
  const starts = lineStarts(src), out = [];
  for (const m of src.matchAll(/matchMedia\(\s*['"`][^'"`]*\((max|min)-width:\s*(720|721|640)px/g)) out.push({ kind: 'phone-width', file, line: lineOf(starts, m.index), value: m[0], sel: '' });
  for (const m of src.matchAll(/iterations:\s*Infinity/g)) out.push({ kind: 'loop', file, line: lineOf(starts, m.index), value: m[0], sel: '' });
  return out;
}

// The HTML a route writes: style="…" by hand. Data is free: anything computed (${…}), a CSS variable, an image, a % size.
export function lintHtml(src, file) {
  const starts = lineStarts(src), out = [];
  for (const m of src.matchAll(/style="([^"]*)"/g)) {
    for (const part of splitTop(m[1], ';').filter(Boolean)) {
      const k = part.indexOf(':'), prop = part.slice(0, k).trim(), value = part.slice(k + 1).trim();
      const data = /\$\{/.test(part) || prop.startsWith('--') || /url\(/.test(value) || /^-?[\d.]+%$/.test(value) || k < 0;
      if (!data) out.push({ kind: 'inline-style', file, line: lineOf(starts, m.index), value: norm(part), sel: '' });
    }
  }
  return out;
}

// Excuses: a ds-ok with a reason on the finding's line or the line above it, or above its rule.
function excuse(findings, src) {
  const oks = dsOks(src), excused = [], kept = [], bare = [];
  for (const [line, reason] of oks) if (!reason || reason.split(/\s+/).length < 2) bare.push(line);
  for (const f of findings) {
    const near = [f.line, f.line - 1, f.ruleLine, (f.ruleLine || 0) - 1].map(l => oks.get(l)).find(r => r && r.split(/\s+/).length >= 2);
    (near ? excused : kept).push(near ? { ...f, reason: near } : f);
  }
  return { kept, excused, bare };
}

// One file of a kind ('css', 'js' or 'html'): its findings, the excused ones, and the lines of ds-ok with no reason.
export function lintSource(src, file, type) {
  let found;
  if (type === 'css') {
    const rules = parseCss(src);
    found = lintCss(src, file).map(f => ({ ...f, ruleLine: rules.find(r => r.decls.some(d => d.line === f.line) || r.line === f.line)?.line }));
  } else found = type === 'js' ? lintScript(src, file) : [...lintHtml(src, file), ...lintScript(src, file)];
  return excuse(found, src);
}

// The whole app: findings, excused findings, and ds-ok comments with no reason (each { file, line }).
export function lintApp(root) {
  const pub = path.join(root, 'public'), files = [];
  for (const f of fs.readdirSync(pub).filter(f => f.endsWith('.css') && !['theme.css', 'fonts.css'].includes(f)).sort()) files.push(['css', `public/${f}`]);
  for (const d of ['', 'fx']) for (const f of fs.readdirSync(path.join(pub, d)).filter(f => f.endsWith('.js')).sort()) files.push(['js', `public/${d ? `${d}/` : ''}${f}`]);
  for (const f of fs.readdirSync(path.join(root, 'routes')).filter(f => f.endsWith('.js')).sort()) files.push(['html', `routes/${f}`]);
  files.push(['html', 'lib/html.js']);
  const all = { findings: [], excused: [], bare: [] };
  for (const [type, rel] of files) {
    const { kept, excused, bare } = lintSource(fs.readFileSync(path.join(root, rel), 'utf8'), rel, type);
    all.findings.push(...kept); all.excused.push(...excused); all.bare.push(...bare.map(line => ({ file: rel, line })));
  }
  return all;
}

// counts: kind → file → value → n (sorted, so the baseline diffs cleanly)
export function countOf(findings) {
  const out = {};
  for (const k of Object.keys(KINDS)) out[k] = {};
  for (const f of findings) { const byFile = (out[f.kind][f.file] ||= {}); byFile[f.value] = (byFile[f.value] || 0) + 1; }
  const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, typeof o[k] === 'object' ? sorted(o[k]) : o[k]]));
  return sorted(out);
}

// What grew (each finding with its line) and what shrank, against a baseline's counts.
export function compare(base, findings) {
  const now = countOf(findings), grew = [], shrank = [];
  for (const kind of Object.keys(KINDS)) {
    const files = new Set([...Object.keys(now[kind] || {}), ...Object.keys(base[kind] || {})]);
    for (const file of files) {
      const a = base[kind]?.[file] || {}, b = now[kind]?.[file] || {};
      for (const value of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const was = a[value] || 0, is = b[value] || 0;
        if (is > was) grew.push({ kind, file, value, was, is, lines: findings.filter(f => f.kind === kind && f.file === file && f.value === value) });
        else if (is < was) shrank.push({ kind, file, value, was, is });
      }
    }
  }
  return { grew, shrank };
}

export const totals = counts => Object.fromEntries(Object.entries(counts).map(([k, files]) => [k, Object.values(files).reduce((n, vals) => n + Object.values(vals).reduce((a, b) => a + b, 0), 0)]));
