// Figma piece reader for the QA check (fix 5 of the 26 Nov 2026 Figma audit).
// Runs inside the official Figma MCP's use_figma (Plugin API). Read-only: it changes nothing in the file.
// Get it with the id filled in:  python3 creative/studio/figma-artworks/qa/check_piece.py --reader <node id>
// Paste the printed code into use_figma, save the returned JSON to a file, then run check_piece.py on that file.
const ROOT_ID = '__ROOT_ID__';
const root = await figma.getNodeByIdAsync(ROOT_ID);
if (!root) throw new Error('No node ' + ROOT_ID);
let page = root; while (page && page.type !== 'PAGE') page = page.parent;
await figma.setCurrentPageAsync(page);
const rb = root.absoluteBoundingBox;
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const paint = p => {
  if (p.visible === false) return null;
  const o = { t: p.type, o: p.opacity == null ? 1 : +p.opacity.toFixed(3) };
  if (p.type === 'SOLID') o.c = hex(p.color);
  else if (p.type.startsWith('GRADIENT')) o.s = p.gradientStops.map(s => [hex(s.color), +s.color.a.toFixed(2), +s.position.toFixed(2)]);
  else if (p.type === 'IMAGE') o.img = 1;
  return o;
};
const box = n => { const b = n.absoluteRenderBounds || n.absoluteBoundingBox; return b ? [Math.round(b.x - rb.x), Math.round(b.y - rb.y), Math.round(b.width), Math.round(b.height)] : null; };
const nodes = [];
let order = 0;
async function walk(n, parentIdx, visibleChain, clipIdx) {
  const vis = visibleChain && n.visible !== false;
  const rec = { i: order++, id: n.id, n: n.name.slice(0, 80), k: n.type, p: parentIdx, v: vis ? 1 : 0, b: box(n), op: 'opacity' in n ? +n.opacity.toFixed(3) : 1 };
  if (clipIdx != null) rec.clip = clipIdx;
  if ('fills' in n && Array.isArray(n.fills)) { const f = n.fills.map(paint).filter(Boolean); if (f.length) rec.f = f; }
  if ('strokes' in n && Array.isArray(n.strokes) && n.strokes.length && n.strokeWeight !== figma.mixed && n.strokeWeight > 0) { const s = n.strokes.map(paint).filter(Boolean); if (s.length) { rec.st = s; rec.sw = n.strokeWeight; } }
  if ('effects' in n && n.effects.length) { const e = n.effects.filter(x => x.visible !== false).map(x => ({ t: x.type, c: x.color ? hex(x.color) : null, a: x.color ? +x.color.a.toFixed(2) : null, r: x.radius, ox: x.offset ? x.offset.x : 0, oy: x.offset ? x.offset.y : 0 })); if (e.length) rec.fx = e; }
  if (n.type === 'TEXT') {
    const fn = n.fontName === figma.mixed ? n.getRangeFontName(0, 1) : n.fontName;
    const fs = n.fontSize === figma.mixed ? n.getRangeFontSize(0, 1) : n.fontSize;
    rec.tx = { c: n.characters.slice(0, 400), fam: fn.family, sty: fn.style, sz: fs, miss: n.hasMissingFont ? 1 : 0, mixed: (n.fontName === figma.mixed || n.fontSize === figma.mixed) ? 1 : 0, auto: n.textAutoResize };
  }
  if (n.type === 'INSTANCE') { const mc = await n.getMainComponentAsync(); if (mc) rec.mc = (mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent.name + ' / ' : '') + mc.name; }
  if ('clipsContent' in n && n.clipsContent) rec.clips = 1;
  nodes.push(rec);
  const myIdx = rec.i;
  const childClip = rec.clips ? myIdx : clipIdx;
  if ('children' in n) for (const c of n.children) { if (nodes.length > 600) break; await walk(c, myIdx, vis, childClip); }
}
await walk(root, null, true, null);
const out = { root: { id: root.id, name: root.name, w: Math.round(rb.width), h: Math.round(rb.height), type: root.type }, nodes, truncated: nodes.length > 600 ? 1 : 0 };
// file sizes as they would export now (1x)
try { out.export = { png: (await root.exportAsync({ format: 'PNG' })).length, jpg: (await root.exportAsync({ format: 'JPG' })).length }; } catch (e) { out.export = { error: String(e.message || e) }; }
return out;
