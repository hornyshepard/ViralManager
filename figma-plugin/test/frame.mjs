// A stand-in for a Figma frame and the parts of the Plugin API the frame reader uses (engine/lib/figma-read-piece.txt,
// built into code.js as readPiece), so Check runs here without Figma. Used by test/check.test.js and the engine's
// test/plugin-check.test.js. hex colours in, Figma's 0-1 colours out.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rgb = hex => { const m = /^#(..)(..)(..)$/.exec(hex); return { r: parseInt(m[1], 16) / 255, g: parseInt(m[2], 16) / 255, b: parseInt(m[3], 16) / 255 }; };
export const solid = hex => ({ type: 'SOLID', color: rgb(hex), opacity: 1, visible: true });

// node(type, name, [x, y, w, h], extra): a layer at x, y inside its frame (the frame sits at 1000, 500 on the page).
export function frame(name, w, h, fill, layers, { pluginData = {} } = {}) {
  const page = { type: 'PAGE', id: '0:1', name: 'Page 1', children: [], parent: null };
  const at = (x, y, w2, h2) => ({ x: 1000 + x, y: 500 + y, width: w2, height: h2 });
  const base = (type, id, nm, b, extra) => ({ type, id, name: nm, visible: true, opacity: 1, fills: [], strokes: [], effects: [], children: [],
    absoluteBoundingBox: at(...b), absoluteRenderBounds: at(...b), ...extra });
  const root = base('FRAME', '10:1', name, [0, 0, w, h], { fills: [solid(fill)], clipsContent: true, data: { ...pluginData },
    getPluginData(k) { return this.data[k] || ''; }, setPluginData(k, v) { this.data[k] = v; },
    exportAsync: async ({ format }) => new Uint8Array(format === 'PNG' ? 300 * 1024 : 120 * 1024) });
  root.parent = page; page.children.push(root);
  layers.forEach((l, i) => {
    const n = l.text != null
      ? base('TEXT', `10:${i + 2}`, l.name, l.box, { fills: [solid(l.fill)], characters: l.text, fontName: { family: l.family || 'Onest', style: 'Regular' },
        fontSize: l.size || 40, hasMissingFont: false, textAutoResize: 'HEIGHT' })
      : base('RECTANGLE', `10:${i + 2}`, l.name, l.box, { fills: [solid(l.fill)] });
    n.parent = root; root.children.push(n);
  });
  return { page, root };
}

// The built code.js in a sandbox with a Figma that holds that one frame, selected; ask(msg) waits for code.js's answer.
export function figmaWith({ page, root }, { fileKey = 'FILE' } = {}) {
  const sent = [];
  page.selection = [root];
  const byId = new Map();
  const index = n => { byId.set(n.id, n); (n.children || []).forEach(index); };
  index(page);
  const figma = { fileKey, mixed: Symbol('mixed'), currentPage: page, root: { children: [page] }, viewport: { scrollAndZoomIntoView() {} },
    clientStorage: { getAsync: async () => [], setAsync: async () => {} }, showUI() {}, notify() {}, closePlugin() {}, ui: { postMessage: m => sent.push(m) },
    getNodeByIdAsync: async id => byId.get(id) || null, setCurrentPageAsync: async p => { figma.currentPage = p; } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'code.js'), 'utf8'), { figma, __html__: '', console });
  const ask = msg => new Promise(res => { const n = sent.length; figma.ui.onmessage(msg); const t = setInterval(() => { if (sent.length > n) { clearInterval(t); res(sent[sent.length - 1]); } }, 2); });
  return { figma, ask };
}
