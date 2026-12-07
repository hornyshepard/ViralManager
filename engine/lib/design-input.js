// Design input: the check on what an outside agent sends after reading one web page (system/DESIGN-MCP.md, "The page
// input"). Decided 7 Dec 2026. This is the trust boundary of the Design MCP: nothing the agent says reaches a design
// decision before it passes here. Everything it says it saw, nothing concluded.
//
// parsePageInput(raw) gives { ok: true, input } with a fresh, normalised object (colours as lowercase #rrggbb, default
// viewport, empty lists where nothing was sent), or { ok: false, errors } with every problem found, each naming its path
// (for example "tokens.colours[3].value: not a #rrggbb colour"). Unknown fields are dropped without a word. Text that is
// too long is an error, never cut. The answers keys are not checked against a list yet (the question set is step 6).

const KINDS = ['nav', 'hero', 'features', 'social-proof', 'pricing', 'faq', 'cta', 'footer', 'other'];
const COLOUR_ROLES = ['text', 'background', 'accent', 'border', 'other'];
const FONT_ROLES = ['heading', 'body', 'other'];
const DEFAULT_VIEWPORT = { width: 1440, height: 900 };
const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isInteger(v);

// Each reader takes the value, its path and the errors list, and returns the clean value (or undefined after an error).
function readString(v, path, errors, max, { required = false } = {}) {
  if (v === undefined || v === null) {
    if (required) errors.push(`${path}: required`);
    return undefined;
  }
  if (typeof v !== 'string') { errors.push(`${path}: not a string`); return undefined; }
  if (required && !v.trim()) { errors.push(`${path}: empty`); return undefined; }
  if (v.length > max) { errors.push(`${path}: longer than ${max} characters`); return undefined; }
  return v;
}

function readEnum(v, path, errors, allowed) {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string' || !allowed.includes(v)) { errors.push(`${path}: not one of ${allowed.join('|')}`); return undefined; }
  return v;
}

function readCount(v, path, errors) {
  if (v === undefined || v === null) return undefined;
  if (!isInt(v) || v < 0) { errors.push(`${path}: not a non-negative integer`); return undefined; }
  return v;
}

function readList(v, path, errors, max) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) { errors.push(`${path}: not a list`); return []; }
  if (v.length > max) { errors.push(`${path}: more than ${max} items`); return []; }
  return v;
}

function readUrl(v, path, errors) {
  if (typeof v !== 'string' || !v) { errors.push(`${path}: required`); return undefined; }
  let u;
  try { u = new URL(v); } catch { errors.push(`${path}: not a web address`); return undefined; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') { errors.push(`${path}: not http or https`); return undefined; }
  return u.href;
}

function readHref(v, path, errors) {
  const s = readString(v, path, errors, 2000);
  if (s === undefined) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (scheme && !['http', 'https', 'mailto', 'tel'].includes(scheme[1].toLowerCase())) {
    errors.push(`${path}: scheme not allowed (http, https, mailto, tel or a relative link)`);
    return undefined;
  }
  return s;
}

function readViewport(v, errors) {
  if (v === undefined || v === null) return { ...DEFAULT_VIEWPORT };
  if (!isObject(v)) { errors.push('viewport: not an object'); return { ...DEFAULT_VIEWPORT }; }
  const out = {};
  for (const k of ['width', 'height']) {
    if (!isInt(v[k]) || v[k] < 1 || v[k] > 10000) errors.push(`viewport.${k}: not a positive integer up to 10000`);
    else out[k] = v[k];
  }
  return out;
}

function readColour(c, path, errors) {
  if (!isObject(c)) { errors.push(`${path}: not an object`); return null; }
  const out = {};
  const m = typeof c.value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.value);
  if (!m) errors.push(`${path}.value: not a #rrggbb colour`);
  else {
    const h = m[1].toLowerCase();
    out.value = '#' + (h.length === 3 ? [...h].map((x) => x + x).join('') : h);
  }
  const role = readEnum(c.role, `${path}.role`, errors, COLOUR_ROLES);
  if (role) out.role = role;
  const uses = readCount(c.uses, `${path}.uses`, errors);
  if (uses !== undefined) out.uses = uses;
  return out;
}

function readFont(f, path, errors) {
  if (!isObject(f)) { errors.push(`${path}: not an object`); return null; }
  const out = {};
  const family = readString(f.family, `${path}.family`, errors, 100, { required: true });
  if (family !== undefined) out.family = family;
  if (f.weights !== undefined && f.weights !== null) {
    if (!Array.isArray(f.weights)) errors.push(`${path}.weights: not a list`);
    else {
      const bad = f.weights.findIndex((w) => !isInt(w) || w < 100 || w > 900 || w % 100 !== 0);
      if (bad >= 0) errors.push(`${path}.weights[${bad}]: not 100 to 900 in steps of 100`);
      else out.weights = [...f.weights];
    }
  }
  const role = readEnum(f.role, `${path}.role`, errors, FONT_ROLES);
  if (role) out.role = role;
  const uses = readCount(f.uses, `${path}.uses`, errors);
  if (uses !== undefined) out.uses = uses;
  return out;
}

function readPxList(v, path, errors, max) {
  const out = [];
  readList(v, path, errors, max).forEach((n, i) => {
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1000) errors.push(`${path}[${i}]: not a number from 0 to 1000`);
    else out.push(n);
  });
  return out;
}

function readTokens(t, errors) {
  if (t !== undefined && t !== null && !isObject(t)) { errors.push('tokens: not an object'); t = undefined; }
  t = t || {};
  const colours = [];
  readList(t.colours, 'tokens.colours', errors, 40).forEach((c, i) => {
    const x = readColour(c, `tokens.colours[${i}]`, errors);
    if (x) colours.push(x);
  });
  const fonts = [];
  readList(t.fonts, 'tokens.fonts', errors, 10).forEach((f, i) => {
    const x = readFont(f, `tokens.fonts[${i}]`, errors);
    if (x) fonts.push(x);
  });
  return {
    colours,
    fonts,
    spacing: readPxList(t.spacing, 'tokens.spacing', errors, 30),
    radii: readPxList(t.radii, 'tokens.radii', errors, 20),
  };
}

function readCta(c, path, errors) {
  if (!isObject(c)) { errors.push(`${path}: not an object`); return null; }
  const out = {};
  const label = readString(c.label, `${path}.label`, errors, 100, { required: true });
  if (label !== undefined) out.label = label;
  const href = readHref(c.href, `${path}.href`, errors);
  if (href !== undefined) out.href = href;
  return out;
}

function readImage(im, path, errors) {
  if (!isObject(im)) { errors.push(`${path}: not an object`); return null; }
  const out = {};
  const src = readString(im.src, `${path}.src`, errors, 2000);
  if (src !== undefined) out.src = src;
  const alt = readString(im.alt, `${path}.alt`, errors, 300);
  if (alt !== undefined) out.alt = alt;
  return out;
}

function readBox(b, path, errors) {
  if (!isObject(b)) { errors.push(`${path}: not an object`); return undefined; }
  const out = {};
  for (const k of ['x', 'y', 'width', 'height']) {
    const min = k === 'width' || k === 'height' ? 0 : -Infinity;
    if (typeof b[k] !== 'number' || !Number.isFinite(b[k]) || b[k] < min) {
      errors.push(`${path}.${k}: not a ${min === 0 ? 'non-negative ' : ''}finite number`);
    } else out[k] = b[k];
  }
  return out;
}

function readSection(s, path, errors, seen) {
  if (!isObject(s)) { errors.push(`${path}: not an object`); return null; }
  const out = {};
  const id = readString(s.id, `${path}.id`, errors, 60, { required: true });
  if (id !== undefined) {
    if (seen.has(id)) errors.push(`${path}.id: duplicate id "${id}"`);
    seen.add(id);
    out.id = id;
  }
  const kind = readEnum(s.kind, `${path}.kind`, errors, KINDS);
  if (kind) out.kind = kind;
  const heading = readString(s.heading, `${path}.heading`, errors, 300);
  if (heading !== undefined) out.heading = heading;
  const text = readString(s.text, `${path}.text`, errors, 4000);
  if (text !== undefined) out.text = text;
  if (s.ctas !== undefined && s.ctas !== null) {
    out.ctas = [];
    readList(s.ctas, `${path}.ctas`, errors, 10).forEach((c, i) => {
      const x = readCta(c, `${path}.ctas[${i}]`, errors);
      if (x) out.ctas.push(x);
    });
  }
  if (s.images !== undefined && s.images !== null) {
    out.images = [];
    readList(s.images, `${path}.images`, errors, 30).forEach((im, i) => {
      const x = readImage(im, `${path}.images[${i}]`, errors);
      if (x) out.images.push(x);
    });
  }
  if (s.box !== undefined && s.box !== null) {
    const box = readBox(s.box, `${path}.box`, errors);
    if (box) out.box = box;
  }
  return out;
}

function readSections(v, errors) {
  if (!Array.isArray(v)) { errors.push('sections: ' + (v === undefined ? 'required' : 'not a list')); return []; }
  if (v.length < 1) { errors.push('sections: at least 1 section'); return []; }
  if (v.length > 40) { errors.push('sections: more than 40 items'); return []; }
  const seen = new Set();
  const out = [];
  v.forEach((s, i) => {
    const x = readSection(s, `sections[${i}]`, errors, seen);
    if (x) out.push(x);
  });
  return out;
}

// The decoded size of a base64 string, from its length and padding.
function base64Bytes(b64) {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor(b64.length / 4) * 3 - pad;
}

function readScreenshot(s, path, errors, ids) {
  if (!isObject(s)) { errors.push(`${path}: not an object`); return null; }
  const out = {};
  const m = typeof s.image === 'string' && /^data:image\/(png|jpeg|webp);base64,(.*)$/s.exec(s.image);
  if (!m) errors.push(`${path}.image: not a data:image/(png|jpeg|webp);base64 URL`);
  else if (!m[2] || m[2].length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(m[2])) errors.push(`${path}.image: not valid base64`);
  else if (base64Bytes(m[2]) > MAX_SCREENSHOT_BYTES) errors.push(`${path}.image: larger than 2 MB`);
  else out.image = s.image;
  if (s.section !== undefined && s.section !== null) {
    if (typeof s.section !== 'string') errors.push(`${path}.section: not a string`);
    else if (!ids.has(s.section)) errors.push(`${path}.section: no section with id "${s.section}"`);
    else out.section = s.section;
  }
  return out;
}

function readAnswers(v, errors) {
  const out = {};
  if (v === undefined || v === null) return out;
  if (!isObject(v)) { errors.push('answers: not an object'); return out; }
  for (const [key, a] of Object.entries(v)) {
    const path = `answers.${key}`;
    if (!/^[a-z_]{1,30}$/.test(key)) { errors.push(`${path}: key not a-z or _, 1 to 30 characters`); continue; }
    if (!isObject(a)) { errors.push(`${path}: not an object`); continue; }
    const clean = {};
    if (a.pick !== undefined && a.pick !== null) {
      if (!Array.isArray(a.pick)) errors.push(`${path}.pick: not a list`);
      else if (a.pick.length > 10) errors.push(`${path}.pick: more than 10 items`);
      else if (a.pick.some((p) => typeof p !== 'string')) errors.push(`${path}.pick: not a list of strings`);
      else clean.pick = [...a.pick];
    }
    const text = readString(a.text, `${path}.text`, errors, 600);
    if (text !== undefined) clean.text = text;
    out[key] = clean;
  }
  return out;
}

export function parsePageInput(raw) {
  if (!isObject(raw)) return { ok: false, errors: ['input: not an object'] };
  const errors = [];
  const input = {};
  const url = readUrl(raw.url, 'url', errors);
  if (url !== undefined) input.url = url;
  if (raw.captured_at !== undefined && raw.captured_at !== null) {
    if (typeof raw.captured_at !== 'string' || Number.isNaN(Date.parse(raw.captured_at))) errors.push('captured_at: not an ISO date');
    else input.captured_at = raw.captured_at;
  }
  input.viewport = readViewport(raw.viewport, errors);
  input.tokens = readTokens(raw.tokens, errors);
  input.sections = readSections(raw.sections, errors);
  const ids = new Set(input.sections.map((s) => s.id).filter(Boolean));
  input.screenshots = [];
  readList(raw.screenshots, 'screenshots', errors, 12).forEach((s, i) => {
    const x = readScreenshot(s, `screenshots[${i}]`, errors, ids);
    if (x) input.screenshots.push(x);
  });
  input.answers = readAnswers(raw.answers, errors);
  return errors.length ? { ok: false, errors } : { ok: true, input };
}
