// P3: placing a piece from its approved brief, the kit as styles, and Send (research/figma-plugin/PLAN.md §1.2, C89-C97).
// lib/core.js is tested as it is; the built code.js runs here against a small stand-in for Figma's API, so what lands in
// the file (frames, layers, fonts, styles, the mark Send reads) is checked without Figma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = vm.runInNewContext(`${fs.readFileSync(path.join(ROOT, 'lib/core.js'), 'utf8')}; VettoCore`, {});
const plain = x => JSON.parse(JSON.stringify(x));

const LOOK = C.lookOf({ approved: { version: 1, body: {
  colours: [{ hex: '#F4EBDD', role: 'background' }, { hex: '#1A1A1A', role: 'text' }, { hex: '#D9480F', role: 'CTA' }],
  fonts: [{ name: 'Lilita One', use: 'display' }, { name: 'Onest', use: 'reading' }] } } });
const brief = (fields, state = 'approved', kind = 'static') => ({ state, kind, fields: { format: '1080x1350', blocks: ['headline', 'picture', 'body', 'cta', 'logo'],
  marks: { logo: false, face: false, mascot: false, character: false }, copy: 'Headline: Monday is on us. Body: The first bica is free. CTA: Come by.', ...fields } });

test('C89, C96: only an approved brief is placed; a logo layer only when the brief ticked it yes', () => {
  assert.match(C.layoutOf(brief({}, 'written'), LOOK, { code: 'M #1' }).error, /not approved/);
  assert.match(C.layoutOf(brief({}), C.lookOf(null), { code: 'M #1' }).error, /no approved visual language/);
  assert.match(C.layoutOf(brief({ format: null }), LOOK, {}).error, /no size/);
  const no = C.layoutOf(brief({}), LOOK, { code: 'M #1', kind: 'static' });
  assert.deepEqual(plain(no.frames[0].layers.map(l => l.name)), ['headline', 'picture', 'body', 'cta'], 'no logo layer');
  assert.equal(no.logo, false);
  const yes = C.layoutOf(brief({ marks: { logo: true, face: false, mascot: false, character: false } }), LOOK, { code: 'M #1', kind: 'static' });
  assert.deepEqual(plain(yes.frames[0].layers.map(l => l.name)), ['headline', 'picture', 'body', 'cta', 'logo']);
  const f = no.frames[0];
  assert.deepEqual([f.name, f.w, f.h, f.fill], ['M #1', 1080, 1350, '#F4EBDD']);
  const [h, , b, cta] = f.layers;
  assert.deepEqual(plain([h.text, h.family, b.text, b.family, cta.text, cta.fill, h.fill]),
    ['Monday is on us.', 'Lilita One', 'The first bica is free.', 'Onest', 'Come by.', '#D9480F', '#1A1A1A']);
  assert.deepEqual(plain(no.fonts), ['Lilita One', 'Onest']);
});

test('C93: a carousel of 5 slides is 5 frames at the brief\'s size, the copy by slide, empty blocks said', () => {
  const l = C.layoutOf(brief({ slides: 5, blocks: ['headline', 'body'], copy: 'headline: One\nheadline: Two\nheadline: Three\nheadline: Four\nheadline: Five\nbody: Only the first' }, 'approved', 'carousel'),
    LOOK, { code: 'Mon #2', kind: 'carousel' });
  assert.deepEqual(plain(l.frames.map(f => [f.name, f.w, f.h, f.layers[0].text])), [1, 2, 3, 4, 5].map((n, i) => [`Mon #2 · slide ${n}/5`, 1080, 1350, ['One', 'Two', 'Three', 'Four', 'Five'][i]]));
  assert.equal(l.frames[0].layers[1].text, 'Only the first');
  assert.equal(l.frames[1].layers[1].empty, true);
  assert.match(l.notes.join(' '), /left empty/);
});

test('the kit: one colour style per colour and one text style per font, named by the brand', () => {
  const k = C.kitOf(LOOK, 'Café Bica');
  assert.deepEqual(plain(k.paints.map(p => [p.name, p.hex])), [['Vetto/Café Bica/background', '#F4EBDD'], ['Vetto/Café Bica/text', '#1A1A1A'], ['Vetto/Café Bica/CTA', '#D9480F']]);
  assert.deepEqual(plain(k.texts.map(t => [t.name, t.family, t.display])), [['Vetto/Café Bica/display', 'Lilita One', true], ['Vetto/Café Bica/reading', 'Onest', false]]);
});

test('C91, C92: Send refuses a viewer, a frame of another brand, a frame not placed from Vetto; a link per frame', () => {
  const A = { env: 'staging', slug: 'bica', name: 'Café Bica', role: 'owner' }, B = { env: 'staging', slug: 'prog', name: 'Programo', role: 'editor' };
  const frames = [{ id: '12:34', name: 'Prog #1', vetto: { env: 'staging', slug: 'prog', piece: 'pc_b1' } },
    { id: '12:35', name: 'Bica #1', vetto: { env: 'staging', slug: 'bica', brand: 'Café Bica', piece: 'pc_a1' } }, { id: '9:9', name: 'Loose', vetto: null }];
  assert.match(C.sendPlan(frames, { ...B, role: 'viewer' }, 'FILE').error, /reads only/);
  const p = C.sendPlan(frames, B, 'FILE');
  assert.deepEqual(plain(p.send), [{ piece: 'pc_b1', name: 'Prog #1', url: 'https://www.figma.com/design/FILE/?node-id=12-34' }]);
  assert.deepEqual(plain(p.refused.map(r => r.why)), ['placed for Café Bica: pick that brand to send it', 'not placed from a Vetto piece']);
  assert.match(C.sendPlan(frames, A, null).refused.find(r => r.name === 'Bica #1').why, /no link yet/);
  assert.match(C.sendPlan([], A, 'FILE').error, /Select/);
  assert.deepEqual(['script_written', 'sent_to_generation', 'generated', 'approved', 'posted', 'nonsense'].map(C.movesToGenerated), [true, true, false, false, false, false]);
});

// ---------------------------------------------------------------- code.js against a stand-in for Figma
function fakeFigma({ fonts = [], fileKey = 'FILE' } = {}) {
  let id = 0;
  const node = type => ({ type, id: `1:${++id}`, name: '', children: [], data: {}, x: 0, y: 0, width: 100, height: 100,
    appendChild(c) { this.children.push(c); }, resize(w, h) { this.width = w; this.height = h; },
    setPluginData(k, v) { this.data[k] = v; }, getPluginData(k) { return this.data[k] || ''; } });
  const sent = [], loaded = [], page = node('PAGE'), styles = { paint: [], text: [] };
  page.selection = [];
  const figma = { fileKey, currentPage: page, viewport: { scrollAndZoomIntoView() {} }, clientStorage: { getAsync: async () => [], setAsync: async () => {} },
    showUI() {}, notify() {}, closePlugin() {}, ui: { postMessage: m => sent.push(m) },
    createFrame: () => node('FRAME'), createText: () => Object.assign(node('TEXT'), { fontName: { family: 'Inter', style: 'Regular' }, characters: '' }),
    listAvailableFontsAsync: async () => fonts.flatMap(([family, ...st]) => st.map(style => ({ fontName: { family, style } }))),
    loadFontAsync: async f => { loaded.push(`${f.family} ${f.style}`); },
    getLocalPaintStylesAsync: async () => styles.paint, getLocalTextStylesAsync: async () => styles.text,
    createPaintStyle: () => { const s = { name: '' }; styles.paint.push(s); return s; }, createTextStyle: () => { const s = { name: '' }; styles.text.push(s); return s; } };
  const code = fs.readFileSync(path.join(ROOT, 'code.js'), 'utf8');
  vm.runInNewContext(code, { figma, __html__: '', console });
  const ask = msg => new Promise(res => { const n = sent.length; figma.ui.onmessage(msg); const t = setInterval(() => { if (sent.length > n) { clearInterval(t); res(sent[sent.length - 1]); } }, 2); });
  return { figma, page, ask, loaded, styles };
}
const BRAND = { env: 'staging', slug: 'bica', name: 'Café Bica' };

test('C93: a font this computer lacks is said and nothing is placed; never Inter in its place', async () => {
  const f = fakeFigma({ fonts: [['Onest', 'Regular']] });
  const layout = C.layoutOf(brief({}), LOOK, { code: 'M #1', kind: 'static' });
  const r = await f.ask({ type: 'place', layout: plain(layout), piece: { id: 'pc_1', code: 'M #1' }, brand: BRAND });
  assert.deepEqual(plain(r.missing_fonts), ['Lilita One']);
  assert.equal(f.page.children.length, 0, 'nothing placed');
});

test('C89, C93: placed frames carry the brand\'s fonts and colours, named layers, no logo unless ticked, and the mark Send reads', async () => {
  const f = fakeFigma({ fonts: [['Lilita One', 'Regular'], ['Onest', 'Regular', 'Bold']] });
  const layout = C.layoutOf(brief({ slides: 5, blocks: ['headline', 'picture', 'cta'] }, 'approved', 'carousel'), LOOK, { code: 'M #2', kind: 'carousel' });
  const r = await f.ask({ type: 'place', layout: plain(layout), piece: { id: 'pc_2', code: 'M #2' }, brand: BRAND });
  assert.equal(r.placed, 5);
  const frames = f.page.children;
  assert.deepEqual(frames.map(fr => [fr.width, fr.height]), Array(5).fill([1080, 1350]));
  assert.deepEqual(frames[0].children.map(n => [n.type, n.name]), [['TEXT', 'headline'], ['FRAME', 'picture'], ['TEXT', 'cta']]);
  const head = frames[0].children[0];
  assert.deepEqual(plain([head.fontName, head.characters]), [{ family: 'Lilita One', style: 'Regular' }, 'Monday is on us.']);
  assert.deepEqual(plain(frames[0].children[2].fontName), { family: 'Lilita One', style: 'Regular' });
  assert.ok(!f.loaded.some(x => x.startsWith('Inter')), 'Inter never loaded');
  assert.ok(frames.every(fr => !fr.children.some(n => n.name === 'logo')));
  assert.deepEqual(JSON.parse(frames[0].getPluginData('vetto')), { env: 'staging', slug: 'bica', brand: 'Café Bica', piece: 'pc_2', code: 'M #2' });
  assert.ok(frames[1].x > frames[0].x + 1080, 'side by side, not on top of each other');

  f.page.selection = [frames[0], frames[1]];
  const sel = await f.ask({ type: 'selection:get' });
  const plan = C.sendPlan(sel.frames, { ...BRAND, role: 'editor' }, sel.fileKey);
  assert.deepEqual(plain(plan.send.map(s => [s.piece, s.url])), [['pc_2', `https://www.figma.com/design/FILE/?node-id=${frames[0].id.replace(':', '-')}`],
    ['pc_2', `https://www.figma.com/design/FILE/?node-id=${frames[1].id.replace(':', '-')}`]]);
});

test('the kit is added only on a click, and a second click updates the same styles', async () => {
  const f = fakeFigma({ fonts: [['Lilita One', 'Regular'], ['Onest', 'Regular']] });
  assert.equal(f.styles.paint.length, 0, 'nothing on opening');
  const kit = plain(C.kitOf(LOOK, 'Café Bica'));
  const r = await f.ask({ type: 'kit', kit });
  assert.deepEqual([r.paints, r.texts, r.missing_fonts.length], [3, 2, 0]);
  await f.ask({ type: 'kit', kit });
  assert.deepEqual([f.styles.paint.length, f.styles.text.length], [3, 2]);
  assert.deepEqual(plain(f.styles.text.map(s => [s.name, s.fontName.family, s.fontSize])), [['Vetto/Café Bica/display', 'Lilita One', 64], ['Vetto/Café Bica/reading', 'Onest', 28]]);
});
