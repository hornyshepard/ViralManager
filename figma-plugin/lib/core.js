// The Vetto plugin's pure part (research/figma-plugin/PLAN.md §1): no Figma, no network, so Node tests it
// (figma-plugin/test). build.mjs puts it in front of src/code.js and inside ui.html, as one plain script each.
// Plain ES2017 on purpose: Figma's plugin sandbox is not a full browser.

var VettoCore = (function () {
  'use strict';
  var ENVS = { staging: 'https://staging.vetto.world', production: 'https://vetto.world' };
  var KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;

  // A brand key as the person pasted it: trimmed, "Bearer " dropped. null when it cannot be a key.
  function cleanKey(v) {
    var k = String(v == null ? '' : v).trim().replace(/^Bearer\s+/i, '');
    return KEY_RE.test(k) ? k : null;
  }
  function baseOf(env) { return ENVS[env] || null; }

  // The saved keys: [{ env, key, slug, name, role }], one per brand and environment. Adding one replaces the same brand's.
  function addKey(list, entry) {
    var out = (Array.isArray(list) ? list : []).filter(function (e) { return !(e.env === entry.env && e.slug === entry.slug); });
    out.push({ env: entry.env, key: entry.key, slug: entry.slug, name: entry.name, role: entry.role });
    return out.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  }
  function dropKey(list, env, slug) {
    return (Array.isArray(list) ? list : []).filter(function (e) { return !(e.env === env && e.slug === slug); });
  }
  // What a role may do in the plugin: a viewer reads; an owner or an editor also sends and checks.
  function canWrite(role) { return role === 'owner' || role === 'editor'; }

  // The approved visual language (test file stage 6, GET /api/v1/stages/look) as the plugin shows it.
  function lookOf(stage) {
    var a = stage && stage.approved;
    var b = (a && a.body) || {};
    var colours = (Array.isArray(b.colours) ? b.colours : []).filter(function (c) { return c && /^#[0-9a-f]{6}$/i.test(String(c.hex || '').trim()); })
      .map(function (c) { return { hex: String(c.hex).trim().toUpperCase(), role: String(c.role || '') }; });
    var fonts = (Array.isArray(b.fonts) ? b.fonts : []).filter(function (f) { return f && f.name; }).map(function (f) { return { name: String(f.name), use: String(f.use || '') }; });
    var voice = b.voice || {};
    return {
      approved: Boolean(a), version: a ? a.version : null, colours: colours, fonts: fonts,
      tone: voice.tone || '', says: Array.isArray(voice.says) ? voice.says : [], never: Array.isArray(voice.never) ? voice.never : [],
      logo: b.logo || null,
      note: a ? '' : 'This brand has no approved visual language yet (test file, stage 6). The plugin shows nothing it would have to guess.',
    };
  }
  // "#FF2F89" → Figma's { r, g, b } from 0 to 1.
  function rgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    return { r: parseInt(m[1], 16) / 255, g: parseInt(m[2], 16) / 255, b: parseInt(m[3], 16) / 255 };
  }

  // The pieces the plugin lists: statics and carousels, each with the state of its brief.
  var DESIGN = ['static', 'carousel'];
  function piecesOf(answer) {
    var list = (answer && Array.isArray(answer.pieces)) ? answer.pieces : [];
    return list.filter(function (p) { return DESIGN.indexOf(p.kind) >= 0; }).map(function (p) {
      var br = p.brief || { state: 'missing', state_label: 'brief missing' };
      return { id: p.id, code: p.code, kind: p.kind, state: p.state_label || p.state, brief: br.state, brief_label: br.state_label || br.state,
        ready: br.state === 'approved', batch: (p.batch && (p.batch.name || p.batch.subject)) || '' };
    });
  }

  // A brief's size ("1080x1350") as { w, h }; null when it has none.
  function sizeOf(format) {
    var m = /^(\d{2,5})x(\d{2,5})$/.exec(String(format || ''));
    return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
  }

  return { ENVS: ENVS, cleanKey: cleanKey, baseOf: baseOf, addKey: addKey, dropKey: dropKey, canWrite: canWrite, lookOf: lookOf, rgb: rgb, piecesOf: piecesOf, sizeOf: sizeOf };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = VettoCore;
