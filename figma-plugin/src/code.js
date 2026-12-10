// The plugin's main thread (Figma's sandbox): it opens the panel, keeps the brand keys in figma.clientStorage (on this
// person's machine, never in the file, never shared with the team), places a piece's frames from the layout the panel
// sends (lib/core.js layoutOf), adds the brand's kit as styles only on a click, reads the selected frames for Send, and
// reads one frame for Check with the same reader Claude runs (engine/lib/figma-read-piece.txt, put in by build.mjs as
// readPiece). The network calls run in the panel. It never approves, posts or deletes.
/* global figma, __html__, VettoCore, readPiece */

var STORE = 'vetto.keys.v1';
var MARK = 'vetto';   // plugin data on a placed frame: { env, slug, brand, piece, code }

figma.showUI(__html__, { width: 360, height: 560, themeColors: true });

function send(msg) { figma.ui.postMessage(msg); }

function readKeys() {
  return figma.clientStorage.getAsync(STORE).then(function (v) { return Array.isArray(v) ? v : []; });
}

figma.ui.onmessage = function (msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'keys:get') {
    readKeys().then(function (keys) { send({ type: 'keys', keys: keys }); });
  } else if (msg.type === 'keys:add') {
    readKeys().then(function (keys) {
      var next = VettoCore.addKey(keys, msg.entry);
      return figma.clientStorage.setAsync(STORE, next).then(function () { send({ type: 'keys', keys: next, added: msg.entry.slug }); });
    });
  } else if (msg.type === 'keys:drop') {
    readKeys().then(function (keys) {
      var next = VettoCore.dropKey(keys, msg.env, msg.slug);
      return figma.clientStorage.setAsync(STORE, next).then(function () { send({ type: 'keys', keys: next }); });
    });
  } else if (msg.type === 'place') {
    place(msg).then(function (r) { send(Object.assign({ type: 'placed' }, r)); }, function (e) { send({ type: 'placed', error: String(e && e.message || e) }); });
  } else if (msg.type === 'kit') {
    addKit(msg.kit).then(function (r) { send(Object.assign({ type: 'kit:done' }, r)); }, function (e) { send({ type: 'kit:done', error: String(e && e.message || e) }); });
  } else if (msg.type === 'selection:get') {
    send({ type: 'selection', fileKey: figma.fileKey || null, frames: selectedFrames() });
  } else if (msg.type === 'check:read') {
    var sel = selectedFrames();
    if (sel.length !== 1) { send({ type: 'check:spec', frames: sel }); return; }
    readPiece(sel[0].id).then(function (spec) { send({ type: 'check:spec', frames: sel, spec: spec }); },
      function (e) { send({ type: 'check:spec', frames: sel, error: String(e && e.message || e) }); });
  } else if (msg.type === 'focus') {
    figma.getNodeByIdAsync(String(msg.id || '')).then(function (n) {
      if (!n || !('visible' in n)) return;
      var page = n; while (page && page.type !== 'PAGE') page = page.parent;
      return (page && page !== figma.currentPage ? figma.setCurrentPageAsync(page) : Promise.resolve()).then(function () {
        figma.currentPage.selection = [n]; figma.viewport.scrollAndZoomIntoView([n]);
      });
    });
  } else if (msg.type === 'notify') {
    figma.notify(String(msg.text || '').slice(0, 200));
  } else if (msg.type === 'close') {
    figma.closePlugin();
  }
};

// ---------------------------------------------------------------- fonts: the brand's own, never Inter in its place
var fontList = null;
function stylesOf(family) {
  return (fontList ? Promise.resolve(fontList) : figma.listAvailableFontsAsync().then(function (l) { fontList = l; return l; })).then(function (l) {
    return l.filter(function (f) { return f.fontName.family === family; }).map(function (f) { return f.fontName.style; });
  });
}
function pickStyle(styles, display) {
  var order = display ? ['Bold', 'Black', 'ExtraBold', 'SemiBold', 'Regular'] : ['Regular', 'Book', 'Medium', 'Normal'];
  for (var i = 0; i < order.length; i++) if (styles.indexOf(order[i]) >= 0) return order[i];
  return styles[0] || null;
}
// The font names to use, one per family and weight; the families this computer does not have are listed, and then nothing
// is placed: the person installs them (a silent swap to Inter would look like the brand and not be it).
function fontsFor(families) {
  var out = {}, missing = [];
  return Promise.all(families.map(function (fam) {
    return stylesOf(fam).then(function (styles) {
      if (!styles.length) { missing.push(fam); return; }
      return Promise.all([true, false].map(function (display) {
        var fn = { family: fam, style: pickStyle(styles, display) };
        out[fam + '|' + display] = fn;
        return figma.loadFontAsync(fn);
      }));
    });
  })).then(function () { return { fonts: out, missing: missing }; });
}

function paint(hex) {
  var c = VettoCore.rgb(hex);
  return c ? [{ type: 'SOLID', color: c }] : null;
}
// Free room on the page: to the right of everything already there.
function freeX() {
  var right = 0;
  figma.currentPage.children.forEach(function (n) { if ('x' in n && 'width' in n) right = Math.max(right, n.x + n.width); });
  return figma.currentPage.children.length ? Math.round(right + 200) : 0;
}

function place(msg) {
  var layout = msg.layout;
  if (!layout || !layout.frames || !layout.frames.length) return Promise.reject(new Error('Nothing to place.'));
  return go();
  function go() {
    return fontsFor(layout.fonts || []).then(function (f) {
      if (f.missing.length) return { missing_fonts: f.missing };
      var x = freeX(), made = [];
      layout.frames.forEach(function (spec) {
        var fr = figma.createFrame();
        fr.name = spec.name;
        fr.resize(spec.w, spec.h);
        fr.x = x; fr.y = 0;
        x += spec.w + 120;
        if (spec.fill) fr.fills = paint(spec.fill);
        fr.layoutMode = 'VERTICAL';
        var pad = Math.round(spec.w * 0.08);
        fr.paddingLeft = fr.paddingRight = fr.paddingTop = fr.paddingBottom = pad;
        fr.itemSpacing = Math.round(spec.w * 0.03);
        fr.primaryAxisSizingMode = 'FIXED'; fr.counterAxisSizingMode = 'FIXED';
        spec.layers.forEach(function (l) {
          var n;
          if (l.kind === 'text') {
            n = figma.createText();
            var fn = f.fonts[l.family + '|' + Boolean(l.display)];
            if (fn) n.fontName = fn;
            n.characters = l.text || '';
            n.fontSize = l.size;
            if (l.fill) n.fills = paint(l.fill);
            n.textAutoResize = 'HEIGHT';
          } else {
            n = figma.createFrame();
            n.resize(spec.w - 2 * pad, l.height);
            n.fills = [];
            n.strokes = [{ type: 'SOLID', color: { r: 0.6, g: 0.6, b: 0.6 } }];
            n.dashPattern = [8, 8];
          }
          n.name = l.name;
          fr.appendChild(n);
          n.layoutAlign = 'STRETCH';
          if (l.note) n.setPluginData('note', l.note);
        });
        fr.setPluginData(MARK, JSON.stringify({ env: msg.brand.env, slug: msg.brand.slug, brand: msg.brand.name, piece: msg.piece.id, code: msg.piece.code }));
        figma.currentPage.appendChild(fr);
        made.push(fr);
      });
      figma.currentPage.selection = made;
      figma.viewport.scrollAndZoomIntoView(made);
      return { placed: made.length };
    });
  }
}

// The kit: a colour style per colour and a text style per font. A style of the same name is updated, not made twice.
function addKit(kit) {
  var families = [];
  (kit.texts || []).forEach(function (t) { if (families.indexOf(t.family) < 0) families.push(t.family); });
  return Promise.all([figma.getLocalPaintStylesAsync(), figma.getLocalTextStylesAsync(), fontsFor(families)]).then(function (rs) {
    var paints = rs[0], texts = rs[1], f = rs[2];
    var n = { paints: 0, texts: 0, missing_fonts: f.missing };
    (kit.paints || []).forEach(function (p) {
      var s = paints.filter(function (x) { return x.name === p.name; })[0] || figma.createPaintStyle();
      s.name = p.name; s.paints = paint(p.hex) || []; n.paints++;
    });
    (kit.texts || []).forEach(function (t) {
      var fn = f.fonts[t.family + '|' + Boolean(t.display)];
      if (!fn) return;
      var s = texts.filter(function (x) { return x.name === t.name; })[0] || figma.createTextStyle();
      s.name = t.name; s.fontName = fn; s.fontSize = t.size; n.texts++;
    });
    return n;
  });
}

// The selected frames, with what Vetto wrote on them when they were placed.
function selectedFrames() {
  return figma.currentPage.selection.filter(function (n) { return n.type === 'FRAME' || n.type === 'COMPONENT' || n.type === 'INSTANCE'; }).map(function (n) {
    var v = null;
    try { v = JSON.parse(n.getPluginData(MARK) || 'null'); } catch (e) { v = null; }
    return { id: n.id, name: n.name, vetto: v };
  });
}
