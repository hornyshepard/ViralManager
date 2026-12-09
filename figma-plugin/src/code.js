// The plugin's main thread (Figma's sandbox): it opens the panel and keeps the brand keys in figma.clientStorage, which
// stays on this person's machine (never in the file, never shared with the team). It does not touch the file yet:
// placing frames comes in the next step (research/figma-plugin/PLAN.md §4, P3). The network calls run in the panel.
/* global figma, __html__, VettoCore */

var STORE = 'vetto.keys.v1';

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
  } else if (msg.type === 'notify') {
    figma.notify(String(msg.text || '').slice(0, 200));
  } else if (msg.type === 'close') {
    figma.closePlugin();
  }
};
