// The plugin's main thread (Figma's sandbox): it opens the panel, keeps the brand keys in figma.clientStorage (on this
// person's machine, never in the file, never shared with the team), places a piece's frames from the layout the panel
// sends (lib/core.js layoutOf), adds the brand's kit as styles only on a click, reads the selected frames for Send, and
// reads one frame for Check with the same reader Claude runs (engine/lib/figma-read-piece.txt, put in by build.mjs as
// readPiece). The network calls run in the panel. It never approves, posts or deletes.
/* global figma, __html__, VettoCore, readPiece, MARK, place, addKit */

var STORE = 'vetto.keys.v1';
// MARK, place and addKit come from engine/lib/figma-place.txt (build.mjs), the same code a Figma job gives Claude.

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

// The selected frames, with what Vetto wrote on them when they were placed.
function selectedFrames() {
  return figma.currentPage.selection.filter(function (n) { return n.type === 'FRAME' || n.type === 'COMPONENT' || n.type === 'INSTANCE'; }).map(function (n) {
    var v = null;
    try { v = JSON.parse(n.getPluginData(MARK) || 'null'); } catch (e) { v = null; }
    return { id: n.id, name: n.name, vetto: v };
  });
}
