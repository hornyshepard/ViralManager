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
      return { id: p.id, code: p.code, kind: p.kind, state: p.state_label || p.state, state_key: p.state, brief: br.state, brief_label: br.state_label || br.state,
        ready: br.state === 'approved', batch: (p.batch && (p.batch.name || p.batch.subject)) || '' };
    });
  }

  // A brief's size ("1080x1350") as { w, h }; null when it has none.
  function sizeOf(format) {
    var m = /^(\d{2,5})x(\d{2,5})$/.exec(String(format || ''));
    return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
  }

  // ---------------------------------------------------------------- placing a piece (P3)
  var TEXT_BLOCKS = ['headline', 'body', 'price', 'offer', 'cta', 'list', 'number'];
  var BOX_BLOCKS = ['picture', 'product', 'person'];
  // Which of the look's fonts a block uses: display for the loud ones, reading for the rest.
  var DISPLAY = ['headline', 'price', 'cta', 'number'];
  // Text sizes as a share of the frame's width.
  var SIZE = { headline: 0.075, number: 0.09, price: 0.06, cta: 0.045, offer: 0.04, body: 0.035, list: 0.035 };
  var STATE_ORDER = ['script_written', 'reference_found', 'sent_to_generation', 'generated', 'approved', 'posted', 'boosted', 'measured_24h', 'measured_48h', 'measured_7d'];

  // The brief's copy as words per block. "headline: …", "CTA: …" (on their own lines or one after another on a line) go to
  // that block, in order: a block named twice fills the next slide. Words with no block name go to the next text block
  // still empty. Nothing is written that the brief does not say.
  var LABEL = /(?:slide\s*\d+\s*[·.:-]?\s*)?\b(headline|body|price|offer|cta|list|number)\s*:\s*/gi;
  function copyOf(text, blocks, frames) {
    var want = [];
    for (var f = 0; f < frames; f++) (blocks || []).forEach(function (b) { if (TEXT_BLOCKS.indexOf(b) >= 0) want.push({ frame: f, block: b, text: '' }); });
    var parts = [];
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (line) {
      var m, last = 0, name = null, re = new RegExp(LABEL.source, 'gi');
      while ((m = re.exec(line))) {
        parts.push({ name: name, words: line.slice(last, m.index) });
        name = m[1].toLowerCase(); last = re.lastIndex;
      }
      parts.push({ name: name, words: line.slice(last) });
    });
    parts.forEach(function (p) {
      var words = p.words.trim();
      if (!words) return;
      var slot = null;
      for (var i = 0; i < want.length && !slot; i++) if (!want[i].text && (!p.name || want[i].block === p.name)) slot = want[i];
      if (slot) slot.text = words;
    });
    return want;
  }

  // The look's colour for a role named in its words (background, text, accent…); null when the look names none.
  function colourFor(look, re) {
    var c = (look.colours || []).filter(function (x) { return re.test(x.role); })[0];
    return c ? c.hex : null;
  }
  function fontFor(look, block) {
    var fonts = look.fonts || [];
    var want = DISPLAY.indexOf(block) >= 0 ? /display|head/i : /reading|body|text/i;
    var f = fonts.filter(function (x) { return want.test(x.use); })[0] || fonts[0];
    return f ? f.name : null;
  }

  // A piece's frames from its approved brief and the brand's approved look: one frame per slide at the brief's size, the
  // blocks in order as named layers. A logo layer only when the brief ticked the logo yes. Refused (with why) when the
  // brief is not approved, has no size, or the brand has no approved look: nothing is guessed.
  function layoutOf(brief, look, piece) {
    if (!brief || brief.state !== 'approved') return { error: 'This piece\'s brief is not approved yet: it is placed only after the person\'s yes in Vetto.' };
    var f = brief.fields || {};
    var size = sizeOf(f.format);
    if (!size) return { error: 'The brief has no size.' };
    if (!look || !look.approved) return { error: 'This brand has no approved visual language yet (test file, stage 6): its fonts and colours are needed to place a piece.' };
    var carousel = (piece && piece.kind) === 'carousel' || brief.kind === 'carousel';
    var frames = carousel ? Math.max(1, Math.min(20, Number(f.slides) || 1)) : 1;
    var blocks = Array.isArray(f.blocks) ? f.blocks : [];
    var logo = Boolean(f.marks && f.marks.logo === true);
    var words = copyOf(f.copy, blocks, frames);
    var bg = colourFor(look, /back|ground|bg/i), ink = colourFor(look, /text|ink|type/i), accent = colourFor(look, /accent|brand|primary|cta|button/i);
    var fonts = [];
    var out = [];
    for (var i = 0; i < frames; i++) {
      var layers = [];
      blocks.forEach(function (b) {
        if (b === 'logo') { if (logo) layers.push({ name: 'logo', kind: 'box', height: Math.round(size.w * 0.12), note: 'Place the logo here' }); return; }
        if (BOX_BLOCKS.indexOf(b) >= 0) { layers.push({ name: b, kind: 'box', height: Math.round(size.h * (b === 'picture' ? 0.4 : 0.3)), note: 'Place the ' + b + ' here' }); return; }
        if (TEXT_BLOCKS.indexOf(b) < 0) return;
        var family = fontFor(look, b);
        if (family && fonts.indexOf(family) < 0) fonts.push(family);
        var w = words.filter(function (x) { return x.frame === i && x.block === b; })[0];
        layers.push({ name: b, kind: 'text', text: (w && w.text) || '', empty: !(w && w.text), family: family, display: DISPLAY.indexOf(b) >= 0,
          size: Math.round(size.w * (SIZE[b] || 0.035)), fill: b === 'cta' && accent ? accent : ink });
      });
      out.push({ name: (piece && piece.code ? piece.code : 'Vetto piece') + (frames > 1 ? ' · slide ' + (i + 1) + '/' + frames : ''), w: size.w, h: size.h, fill: bg, layers: layers });
    }
    var notes = [];
    if (!bg) notes.push('The look names no background colour: the frame stays white.');
    if (words.some(function (x) { return !x.text; })) notes.push('Some text blocks have no words in the brief: they are left empty.');
    return { frames: out, fonts: fonts, logo: logo, notes: notes };
  }

  // The brand's kit as Figma styles: one colour style per colour, one text style per font (named by the brand).
  function kitOf(look, brandName) {
    var base = 'Vetto/' + String(brandName || 'Brand').replace(/\//g, '-') + '/';
    return {
      paints: (look.colours || []).map(function (c) { return { name: base + (c.role || c.hex), hex: c.hex }; }),
      texts: (look.fonts || []).map(function (f) { return { name: base + (f.use || f.name), family: f.name, display: /display|head/i.test(f.use), size: /display|head/i.test(f.use) ? 64 : 28 }; }),
    };
  }

  // A frame's link in Figma; null when the file has no key (a file never saved, or a plugin that may not read it).
  function frameLink(fileKey, nodeId) {
    if (!fileKey || !nodeId) return null;
    return 'https://www.figma.com/design/' + encodeURIComponent(fileKey) + '/?node-id=' + encodeURIComponent(String(nodeId).replace(/:/g, '-'));
  }

  // What Send does with the selected frames, before any call: each frame goes to the piece it was placed for, with the
  // key of the brand it was placed for, and only when that brand is the one picked; a viewer's key sends nothing.
  function sendPlan(frames, current, fileKey) {
    if (!current) return { error: 'Pick a brand first.' };
    if (!canWrite(current.role)) return { error: 'Your role in this brand reads only: an owner or an editor sends frames.' };
    if (!frames || !frames.length) return { error: 'Select one or more frames placed from Vetto.' };
    var ok = [], refused = [];
    frames.forEach(function (f) {
      var v = f.vetto;
      if (!v || !v.piece) refused.push({ name: f.name, why: 'not placed from a Vetto piece' });
      else if (v.env !== current.env || v.slug !== current.slug) refused.push({ name: f.name, why: 'placed for ' + (v.brand || v.slug) + ': pick that brand to send it' });
      else if (!frameLink(fileKey, f.id)) refused.push({ name: f.name, why: 'this file has no link yet: save it in Figma first' });
      else ok.push({ piece: v.piece, name: f.name, url: frameLink(fileKey, f.id) });
    });
    return { send: ok, refused: refused };
  }
  // Whether Send also moves the piece to generated: only from a state before it (never back, never to approved).
  function movesToGenerated(state) {
    var i = STATE_ORDER.indexOf(state);
    return i >= 0 && i < STATE_ORDER.indexOf('generated');
  }

  // ---------------------------------------------------------------- the check (P5)
  // What Check reads, before any call: one frame, for the brand picked, by a role that may check (the check route is
  // POST, owner or editor). A frame placed from Vetto names its piece; a frame made by hand is checked against a piece
  // the person picks.
  function checkTarget(frames, current) {
    if (!current) return { error: 'Pick a brand first.' };
    if (!canWrite(current.role)) return { error: 'Your role in this brand reads only: an owner or an editor checks frames.' };
    if (!frames || frames.length !== 1) return { error: 'Select one frame to check.' };
    var f = frames[0], v = f.vetto;
    if (v && v.piece && (v.env !== current.env || v.slug !== current.slug)) return { error: f.name + ' was placed for ' + (v.brand || v.slug) + ': pick that brand to check it.' };
    if (v && v.piece) return { frame: f.id, name: f.name, piece: v.piece, code: v.code || '' };
    return { frame: f.id, name: f.name, piece: null, choose: true };
  }
  // The check's answer as the panel shows it: the result, each check's result, then the findings with the layer to
  // fix (fails first). Every word in it is the frame's or the checker's: shown as text, never acted on.
  var LEVELS = { fail: 'Fail', warn: 'Warn', pass: 'Pass' };
  function checkView(answer) {
    var c = answer && answer.check;
    if (!c) return { error: (answer && answer.error) || 'Vetto did not check the frame.' };
    var str = function (x, n) { return String(x == null ? '' : x).slice(0, n); };
    return {
      result: c.result, label: LEVELS[c.result] || c.result, fails: Number(c.fails) || 0, warns: Number(c.warns) || 0,
      checks: (Array.isArray(c.checks) ? c.checks : []).map(function (k) { return { check: str(k.check, 40), result: k.result, label: LEVELS[k.result] || k.result }; }),
      findings: (Array.isArray(c.findings) ? c.findings : []).map(function (r) { return { level: r.level, check: str(r.check, 40), text: str(r.msg, 300), layer: str(r.node, 80), id: str(r.id, 60) }; }),
      note: str(c.note, 300), by_eye: str(c.by_eye, 300), truncated: Boolean(c.truncated),
    };
  }

  return { ENVS: ENVS, cleanKey: cleanKey, baseOf: baseOf, addKey: addKey, dropKey: dropKey, canWrite: canWrite, lookOf: lookOf, rgb: rgb, piecesOf: piecesOf, sizeOf: sizeOf,
    copyOf: copyOf, layoutOf: layoutOf, kitOf: kitOf, frameLink: frameLink, sendPlan: sendPlan, movesToGenerated: movesToGenerated,
    checkTarget: checkTarget, checkView: checkView };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = VettoCore;
