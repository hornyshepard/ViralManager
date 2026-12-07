// The Design MCP's engine half, steps 3-5 (7 Dec 2026, system/DESIGN-MCP.md): review a page, plan the changes, check the
// finished mock. Vetto is the design expert: all judgement and guidance comes from here; the person's agent only reads the
// page and writes the HTML the plan tells it to. The proper version: each step's output is stored, checks run in code,
// and Claude (lib/prompts/design.js) is asked only where judgement is needed.
//   review(page)   the page input (lib/design-input.js) -> findings, each with evidence that exists in the input. Claude's
//                  findings are checked in code (a real section, evidence found in the input) and joined by findings computed
//                  here with no Claude: contrast of text on background tokens, more than 3 font families, too many colours.
//   plan(review)   the findings -> changes, each tied to a finding id (or to the person's request, for a revision). The look
//                  "keep" (default) reuses the page's own colours and fonts; "bold" may propose new ones, each with a why.
//   check(review)  the HTML -> issues from code (sections kept, colours within the plan's tokens, the site's own images,
//                  viewport and responsive CSS, contrast of declared colour pairs), then a render at 1440 and 390 px with the
//                  headless Chrome of lib/carousel.js, given to a blind critic that has not seen the plan.
// Every run belongs to the key's brand and counts against the key: 20 reviews a day. The page input (screenshots included)
// and each step's output live in design_reviews and are deleted after 30 days. The brand's answers to the six brand
// questions are saved into its onboarding answers where it has none yet, never over one it has.
// ENGINE_DESIGN_RENDER=0 turns the render off (tests); without Chrome the check says rendered: false and the critic is skipped.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db, one, run, json } from './db.js';
import { brandSetting, QUESTIONS } from './onboarding.js';
import { parsePageInput } from './design-input.js';
import { checkAnswers, designQuestions } from './design-questions.js';
import * as P from './prompts/design.js';

db.exec(`CREATE TABLE IF NOT EXISTS design_reviews (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), key_id INTEGER NOT NULL REFERENCES memberships(id),
  page TEXT NOT NULL, summary TEXT, findings TEXT, plans TEXT, checks TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE INDEX IF NOT EXISTS design_reviews_key ON design_reviews (key_id, created_at)');

export const DAILY_CAP = 20;
export const KEEP_DAYS = 30;
const MAX_HTML = 1_000_000;
const BRAND_KEYS = ['sell', 'payer', 'for', 'why', 'stage', 'goals'];

const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// Rows older than 30 days go, screenshots with them. At startup, and on every new review.
export const purgeOld = () => run(`DELETE FROM design_reviews /* every brand */ WHERE created_at < datetime('now', ?)`, `-${KEEP_DAYS} days`).changes;
purgeOld();

// ---------------------------------------------------------------- colours
// #rgb, #rrggbb (alpha ignored) or rgb()/rgba() as [r, g, b], or null.
export function parseColour(s) {
  const t = String(s).trim().toLowerCase();
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(t);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map(x => x + x).join('');
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  }
  m = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)/.exec(t);
  if (m) return [m[1], m[2], m[3]].map(v => Math.min(255, Math.round(v.endsWith('%') ? parseFloat(v) * 2.55 : parseFloat(v))));
  return null;
}
const lum = ([r, g, b]) => { const f = v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
// WCAG 2 contrast ratio of two colours, 1 to 21.
export function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const ratio = (a, b) => Math.round(contrast(a, b) * 100) / 100;
const MIN_TEXT = 4.5, MIN_LARGE = 3;   // body text; the severity turns high under the large-text floor
const hexOf = rgb => `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`;
const isNeutral = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 16;
const MAX_FONTS = 3, MAX_COLOURS = 6;   // distinct font families; distinct colours that are not greys

// ---------------------------------------------------------------- findings computed in code
export function codeFindings(input) {
  const out = [];
  const { colours, fonts } = input.tokens;
  const texts = colours.filter(c => c.role === 'text'), grounds = colours.filter(c => c.role === 'background');
  for (const t of texts) for (const g of grounds) {
    const r = ratio(parseColour(t.value), parseColour(g.value));
    if (r < MIN_TEXT) {
      out.push({ gate: 'craft', section: 'page', severity: r < MIN_LARGE ? 'high' : 'medium', source: 'code',
        issue: `Text in ${t.value} on ${g.value} is hard to read: contrast ${r}:1, body text needs ${MIN_TEXT}:1.`, evidence: [`${t.value} on ${g.value}: ${r}:1`, t.value, g.value] });
    }
  }
  const families = [...new Set(fonts.map(f => f.family.trim().toLowerCase()))];
  if (families.length > MAX_FONTS) {
    out.push({ gate: 'craft', section: 'page', severity: 'medium', source: 'code',
      issue: `The page uses ${families.length} font families; more than ${MAX_FONTS} makes it look unplanned.`, evidence: fonts.map(f => f.family) });
  }
  const hues = [...new Set(colours.map(c => c.value))].filter(v => !isNeutral(parseColour(v)));
  if (hues.length > MAX_COLOURS) {
    out.push({ gate: 'craft', section: 'page', severity: 'medium', source: 'code',
      issue: `The page uses ${hues.length} different colours besides greys; the eye has no single accent to follow.`, evidence: hues });
  }
  return out;
}

// ---------------------------------------------------------------- claude's findings, checked
const norm = s => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
// What Claude may quote: the page's own copy, its colours and fonts. Section ids are matched exactly, never as copy.
function corpusOf(input) {
  const parts = [];
  for (const s of input.sections) {
    parts.push(s.heading, s.text, ...(s.ctas || []).map(c => c.label), ...(s.images || []).map(i => i.alt));
  }
  return norm(parts.filter(Boolean).join(' \n '));
}
// The evidence that can be found in the input, kept; the rest dropped.
function verifiedEvidence(list, input, corpus) {
  const ids = new Set(input.sections.map(s => s.id));
  const colours = new Set(input.tokens.colours.map(c => c.value));
  const fonts = new Set(input.tokens.fonts.map(f => norm(f.family)));
  const shots = new Set(input.screenshots.map(s => s.section || 'page'));
  const keep = [];
  for (const e of Array.isArray(list) ? list : []) {
    if (typeof e !== 'string') continue;
    const t = e.trim();
    const sh = /^screenshot:(.+)$/i.exec(t);
    const ok = ids.has(t) || colours.has(t.toLowerCase()) || fonts.has(norm(t))
      || (sh && shots.has(sh[1].trim()))
      || (norm(t).length >= 5 && corpus.includes(norm(t).replace(/^"|"$/g, '')));
    if (ok) keep.push(P.clip(t, 200));
  }
  return keep;
}

// Claude's findings, as cleaned findings, and how many were dropped: a section that is not on the page, a gate or severity
// out of the lists, or no evidence that exists in the input.
export function cleanFindings(answer, input) {
  const ids = new Set(input.sections.map(s => s.id));
  const corpus = corpusOf(input);
  const out = [];
  let dropped = 0;
  for (const f of Array.isArray(answer?.findings) ? answer.findings : []) {
    const evidence = verifiedEvidence(f?.evidence, input, corpus);
    const section = typeof f?.section === 'string' ? f.section.trim() : '';
    const issue = P.clip(f?.issue, 400);
    if (!issue || !(ids.has(section) || section === 'page') || !evidence.length
      || !P.SEVERITIES.includes(f.severity) || !P.GATES.includes(f.gate)) { dropped++; continue; }
    out.push({ gate: f.gate, section, issue, severity: f.severity, evidence, source: 'claude' });
  }
  return { findings: out.slice(0, 10), dropped: dropped + Math.max(0, out.length - 10) };
}

const RANK = { high: 0, medium: 1, low: 2 };
const numbered = list => list.map((f, i) => ({ id: `f${i + 1}`, ...f }));

// ---------------------------------------------------------------- the rows
const rowOf = (id, brandId) => {
  const r = Number.isInteger(Number(id)) ? one('SELECT * FROM design_reviews WHERE id = ? AND brand_id = ?', Number(id), brandId) : null;
  if (!r) throw fail(404, 'No such review for this brand. It may be older than 30 days.');
  return { ...r, page: json(r.page, {}), findings: json(r.findings, []), plans: json(r.plans, []), checks: json(r.checks, []) };
};
const todayCount = (brandId, keyId) => one(`SELECT COUNT(*) AS n FROM design_reviews WHERE brand_id = ? AND key_id = ? AND date(created_at) = date('now')`, brandId, keyId).n;

// ---------------------------------------------------------------- the brand's answers
const storedAnswers = brandId => { const a = json(brandSetting(brandId, 'answers'), {}); return isObj(a) ? a : {}; };
const filled = a => isObj(a) && ((Array.isArray(a.pick) && a.pick.length) || (typeof a.text === 'string' && a.text.trim()));
// The six brand questions the brand has answered already (in the onboarding or by an earlier review).
export const answeredKeys = brandId => BRAND_KEYS.filter(k => filled(storedAnswers(brandId)[k]));
// The design questions the brand still has to answer: the brand ones it has answered are left out.
export const questionsFor = brandId => { const done = new Set(answeredKeys(brandId)); return designQuestions().filter(q => !done.has(q.key)); };

// Saves the six brand answers of a review, only where the brand has none yet, in the shape of onboarding's answers. "For"
// has no options in the onboarding (it is a free text), so the audiences picked here are written into its text.
function saveBrandAnswers(brandId, answers) {
  const have = storedAnswers(brandId);
  const dq = designQuestions();
  let changed = false;
  for (const key of BRAND_KEYS) {
    const a = answers[key];
    if (!filled(a) || filled(have[key])) continue;
    const q = QUESTIONS.find(x => x.key === key), mine = dq.find(x => x.key === key);
    const pick = (a.pick || []).filter(v => q.options.some(([k]) => k === v));
    let text = typeof a.text === 'string' ? a.text.trim() : '';
    if (key === 'for') text = [...(a.pick || []).map(v => mine.options.find(o => o.value === v)?.label), text].filter(Boolean).join('; ');
    else if (q.text?.when && !pick.includes(q.text.when)) text = '';
    if (!pick.length && !text) continue;
    have[key] = { pick: key === 'for' ? [] : pick, text };
    changed = true;
  }
  if (changed) run('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value',
    brandId, 'answers', JSON.stringify(have));
  return changed;
}

const imagesOf = input => input.screenshots.map(s => { const m = /^data:(image\/[a-z]+);base64,(.*)$/s.exec(s.image); return { media_type: m[1], data: m[2] }; });

// ---------------------------------------------------------------- 1. review
// { review_id, summary, findings, dropped }. Throws with a status: 400 (the input's errors in `errors`), 429, 502.
export async function review(page, { brandId, keyId }) {
  const parsed = parsePageInput(page);
  if (!parsed.ok) throw fail(400, `The page input has ${parsed.errors.length} problem${parsed.errors.length === 1 ? '' : 's'}: ${parsed.errors.slice(0, 5).join('; ')}`, { errors: parsed.errors });
  const input = parsed.input;
  const ca = checkAnswers(input.answers);
  if (!ca.ok) throw fail(400, `The answers do not fit the questions: ${ca.errors.join('; ')}`, { errors: ca.errors });
  if (todayCount(brandId, keyId) >= DAILY_CAP) throw fail(429, `That is the ${DAILY_CAP} design reviews a day this key may run. Try again tomorrow.`);
  purgeOld();
  saveBrandAnswers(brandId, input.answers);
  // the row is made first, so two reviews at once cannot both slip under the cap; it goes again if the review fails
  const id = Number(run('INSERT INTO design_reviews (brand_id, key_id, page) VALUES (?, ?, ?)', brandId, keyId, JSON.stringify(input)).lastInsertRowid);
  try {
    const answer = await P.askReview({ input, questions: designQuestions(), images: imagesOf(input) });
    const { findings: mine, dropped } = cleanFindings(answer, input);
    const findings = numbered([...codeFindings(input), ...mine].sort((a, b) => RANK[a.severity] - RANK[b.severity]));
    const summary = P.clip(answer?.summary, 400) || 'Review done.';
    run('UPDATE design_reviews SET summary = ?, findings = ? WHERE id = ? AND brand_id = ?', summary, JSON.stringify(findings), id, brandId);
    return { review_id: id, summary, findings: findings.map(({ source, ...f }) => f), dropped };
  } catch (e) {
    run('DELETE FROM design_reviews WHERE id = ? AND brand_id = ?', id, brandId);
    throw e;
  }
}

// ---------------------------------------------------------------- 2. plan
const HEX = /^#[0-9a-f]{6}$/i;
const ownTokens = input => ({ colours: input.tokens.colours.map(({ value, role }) => ({ value, ...(role ? { role } : {}) })),
  fonts: input.tokens.fonts.map(({ family, role }) => ({ family, ...(role ? { role } : {}) })) });

// A bold look's tokens, as Claude gave them: valid colours and fonts, each with its why. Empty lists fall back to the page's.
function boldTokens(t, input) {
  const colours = (Array.isArray(t?.colours) ? t.colours : []).filter(c => HEX.test(c?.value) && P.clip(c.why, 200))
    .slice(0, 8).map(c => ({ value: c.value.toLowerCase(), ...(c.role ? { role: String(c.role).slice(0, 12) } : {}), why: P.clip(c.why, 200) }));
  const fonts = (Array.isArray(t?.fonts) ? t.fonts : []).filter(f => typeof f?.family === 'string' && f.family.trim() && f.family.length <= 100 && P.clip(f.why, 200))
    .slice(0, 3).map(f => ({ family: f.family.trim(), ...(f.role ? { role: String(f.role).slice(0, 12) } : {}), why: P.clip(f.why, 200) }));
  const own = ownTokens(input);
  return { colours: colours.length ? colours : own.colours, fonts: fonts.length ? fonts : own.fonts };
}

// { plan_id, changes, keep, look, tokens }. A change without a valid finding id is dropped, unless a request was given and
// the change cites "request". A change's section that is not on the page becomes its finding's section.
export async function plan({ review_id, request, look }, { brandId }) {
  const row = rowOf(review_id, brandId);
  if (look !== undefined && look !== null && look !== 'keep' && look !== 'bold') throw fail(400, 'look: keep or bold');
  if (request !== undefined && request !== null && (typeof request !== 'string' || request.length > 600)) throw fail(400, 'request: words, at most 600 characters');
  const lookIs = look || 'keep';
  const ask = typeof request === 'string' && request.trim() ? request.trim() : '';
  const input = row.page;
  const last = row.plans.at(-1) || null;
  const answer = await P.askPlan({ input, findings: row.findings, questions: designQuestions(), look: lookIs, request: ask, last });
  const ids = new Map(row.findings.map(f => [f.id, f]));
  const sections = new Set(input.sections.map(s => s.id));
  const changes = [];
  for (const c of Array.isArray(answer?.changes) ? answer.changes : []) {
    const f = typeof c?.finding === 'string' ? c.finding.trim() : '';
    const ties = ids.has(f) || (ask && f === 'request');
    const change = P.clip(c?.change, 500);
    if (!ties || !change) continue;
    const section = typeof c.section === 'string' && (sections.has(c.section) || c.section === 'page') ? c.section : (ids.get(f)?.section || 'page');
    changes.push({ id: `c${changes.length + 1}`, finding: f, section, change, why: P.clip(c.why, 300) });
    if (changes.length === 12) break;
  }
  const keep = (Array.isArray(answer?.keep) ? answer.keep : []).filter(k => typeof k === 'string' && k.trim()).slice(0, 6).map(k => P.clip(k, 200));
  const tokens = lookIs === 'bold' ? boldTokens(answer?.tokens, input) : ownTokens(input);   // keep: the page's own, whatever Claude said
  const plan_id = `${row.id}-${row.plans.length + 1}`;
  const made = { plan_id, request: ask || null, look: lookIs, changes, keep, tokens, created_at: new Date().toISOString() };
  run('UPDATE design_reviews SET plans = ? WHERE id = ? AND brand_id = ?', JSON.stringify([...row.plans, made]), row.id, brandId);
  return { plan_id, changes, keep, look: lookIs, tokens };
}

// ---------------------------------------------------------------- 3. check
// Code checks on the HTML. Each issue: { kind, severity, detail, evidence? }.
const stripTags = h => h.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'");
const cssOf = html => [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const styleAttrs = html => [...html.matchAll(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/gi)].map(m => m[2] ?? m[3]).join(';\n');
const COLOUR_RE = /#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{3,4}\b|rgba?\([^)]*\)/gi;

// A section is kept when, in this order: its heading is in the visible text; its id is an id or data-section on an element;
// its kind has a landmark (nav -> <nav> or <header>, hero -> <h1>, footer -> <footer>); the first words of its text are in the
// visible text. A section with a heading and none of these is missing. One with nothing to go by (no heading, no text, an
// unmarked kind) is not reported: there is no way to tell.
export function sectionsKept(html, sections) {
  const visible = norm(stripTags(html));
  const missing = [];
  for (const s of sections) {
    const byHeading = s.heading && visible.includes(norm(s.heading));
    const idRe = new RegExp(`\\b(?:id|data-section)\\s*=\\s*["']${s.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'i');
    const landmark = { nav: /<(nav|header)\b/i, hero: /<h1\b/i, footer: /<footer\b/i }[s.kind];
    const byText = s.text && visible.includes(norm(s.text).slice(0, 60));
    if (byHeading || idRe.test(html) || (landmark && landmark.test(html)) || byText) continue;
    if (!s.heading && !s.text && !landmark) continue;
    missing.push(s);
  }
  return missing;
}

// Rules of the CSS as { sel, decl: { color, background } }, the first colour of each, from the plain rule blocks (media
// queries included: their inner blocks are plain too).
function cssPairs(css) {
  const first = v => { const m = v && v.match(COLOUR_RE); return m ? parseColour(m[0]) : null; };
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => {
    const get = p => { const r = new RegExp(`(?:^|;)\\s*${p}\\s*:([^;]+)`, 'i').exec(m[2]); return r ? r[1] : null; };
    return { sel: m[1].trim(), fg: first(get('color')), bg: first(get('background(?:-color)?')) };
  });
  const page = rules.filter(r => /^(html|body|:root|html\s*,\s*body)$/i.test(r.sel) && r.bg).at(-1)?.bg || null;
  const pairs = [];
  for (const r of rules) {
    if (!r.fg) continue;
    const bg = r.bg || page;
    if (bg) pairs.push({ sel: r.sel, fg: r.fg, bg });
  }
  return pairs;
}

const PLACEHOLDER = /(^|\.)(placehold\.co|placeholder\.com|via\.placeholder\.com|picsum\.photos|dummyimage\.com|lorempixel\.com|loremflickr\.com|placekitten\.com|placebear\.com|fakeimg\.pl|source\.unsplash\.com|placeimg\.com)$/i;
const PLACEHOLDER_WORDS = /placeholder|placehold|dummy|lorem|your[-_ ]?image|image[-_ ]?here|sample[-_ ]?image/i;
const dropHash = u => { try { const x = new URL(u); x.hash = ''; return x.href; } catch { return null; } };
function imageRefs(html, css) {
  const refs = [];
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[0]);
    refs.push(src ? (src[1] ?? src[2]).trim() : '');
  }
  for (const m of html.matchAll(/<(?:img|source)\b[^>]*\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    for (const part of (m[1] ?? m[2]).split(',')) { const u = part.trim().split(/\s+/)[0]; if (u) refs.push(u); }
  }
  for (const m of `${css}\n${styleAttrs(html)}`.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) {
    const u = m[2].trim();
    if (u && !/^(data:|#)/i.test(u)) refs.push(u);   // a data: URL in CSS is a pattern or an icon, not a stand-in picture
  }
  return refs;
}

export function checkHtml(html, { input, tokens }) {
  const issues = [];
  const add = (kind, severity, detail, evidence) => issues.push({ kind, severity, detail, ...(evidence ? { evidence } : {}) });
  const css = cssOf(html);

  for (const s of sectionsKept(html, input.sections)) {
    add('section_missing', 'high', `The section "${s.id}"${s.heading ? ` ("${P.clip(s.heading, 60)}")` : ''} is not in the mock.`, [s.id, ...(s.heading ? [s.heading] : [])]);
  }

  // colours within the plan's tokens (white and black are always allowed; 8 per channel of room for rounding; named colours
  // and gradients' keywords are not read)
  const allowed = [...tokens.colours.map(c => parseColour(c.value)), [255, 255, 255], [0, 0, 0]].filter(Boolean);
  const used = new Map();
  for (const m of `${css}\n${styleAttrs(html)}`.matchAll(COLOUR_RE)) {
    const c = parseColour(m[0]);
    if (c) used.set(hexOf(c), c);
  }
  const off = [...used].filter(([, c]) => !allowed.some(a => a.every((v, i) => Math.abs(v - c[i]) <= 8)));
  for (const [hex] of off.slice(0, 5)) add('token', 'medium', `The colour ${hex} is not one of the plan's colours.`, [hex]);
  if (off.length > 5) add('token', 'medium', `${off.length - 5} more colours are outside the plan's tokens.`, off.slice(5, 15).map(([h]) => h));

  // images: the site's own, from their original URLs, never a stand-in
  const originals = new Set(input.sections.flatMap(s => s.images || []).map(i => i.src && dropHash(new URL(i.src, input.url).href)).filter(Boolean));
  for (const ref of new Set(imageRefs(html, css))) {
    let abs = null;
    try { abs = new URL(ref, input.url); } catch { /* not a URL */ }
    const holder = !ref || ref === '#' || !abs || PLACEHOLDER_WORDS.test(ref) || PLACEHOLDER.test(abs.hostname);
    if (holder) add('image', 'high', `An image is a stand-in, not one of the site's pictures: ${ref ? P.clip(ref, 120) : 'it has no address'}.`, ref ? [ref] : undefined);
    else if (originals.size && !originals.has(dropHash(abs.href))) add('image', 'medium', `An image is not one of the page's own pictures: ${P.clip(abs.href, 120)}.`, [abs.href]);
  }

  if (!/<meta\b[^>]*\bname\s*=\s*["']viewport["'][^>]*\bwidth\s*=\s*device-width/i.test(html) && !/<meta\b[^>]*\bwidth\s*=\s*device-width[^>]*\bname\s*=\s*["']viewport["']/i.test(html)) {
    add('token', 'high', 'There is no <meta name="viewport" content="width=device-width, initial-scale=1">, so a phone shows the desktop page shrunk.');
  }
  const responsive = /@media[^{]*\b(?:min|max)-width|@media[^{]*\bwidth\s*[<>]=?|@container\b/i.test(css) || (/\bclamp\(/i.test(css) && /auto-(?:fit|fill)|flex-wrap\s*:\s*wrap/i.test(css));
  if (!responsive) add('token', 'high', 'There is no responsive CSS (no @media width rule, and no clamp() with a wrapping grid): the 390 px render cannot be right.');

  for (const p of cssPairs(css)) {
    const r = ratio(p.fg, p.bg);
    if (r < MIN_TEXT) add('contrast', r < MIN_LARGE ? 'high' : 'medium', `${p.sel.slice(0, 60)}: ${hexOf(p.fg)} on ${hexOf(p.bg)} is ${r}:1; body text needs ${MIN_TEXT}:1.`, [hexOf(p.fg), hexOf(p.bg)]);
  }
  return issues;
}

// The mock drawn at 1440 and 390 px by headless Chrome (lib/carousel.js). The HTML is an outside agent's, so before Chrome
// opens it its scripts, frames, objects and inline handlers are removed and a content security policy forbids scripts and
// connections: it can draw, and fetch pictures, fonts and styles, and do nothing else. null when Chrome is not here.
export const SIZES = [[1440, 2400], [390, 2400]];
const CSP = `<meta http-equiv="Content-Security-Policy" content="script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'">`;
export function safeHtml(html) {
  const clean = html.replace(/<(script|iframe|object|embed|base)\b[\s\S]*?(<\/\1>|$)/gi, ' ').replace(/<(?:embed|base)\b[^>]*>/gi, ' ')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/javascript:/gi, 'blocked:');
  return /<head\b[^>]*>/i.test(clean) ? clean.replace(/<head\b[^>]*>/i, m => `${m}${CSP}`) : `${CSP}${clean}`;
}
export async function render(html) {
  if (process.env.ENGINE_DESIGN_RENDER === '0') return { note: 'rendering is switched off here (ENGINE_DESIGN_RENDER=0)' };
  const car = await import('./carousel.js');
  if (!car.ready()) return { note: 'Chrome is not on this machine' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-'));
  try {
    const page = path.join(dir, 'mock.html');
    fs.writeFileSync(page, safeHtml(html));
    const images = [];
    for (const [i, size] of SIZES.entries()) {
      const png = await car.shoot(page, path.join(dir, `${size[0]}.png`), size, path.join(dir, `profile-${i}`));
      images.push({ media_type: 'image/png', data: fs.readFileSync(png).toString('base64') });
    }
    return { images };
  } catch (e) { return { note: `the render failed: ${e.message}` }; }
  finally { setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 2000).unref(); }
}

function criticOf(a) {
  const scores = isObj(a?.scores) ? Object.fromEntries(Object.entries(a.scores).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, Math.min(5, Math.max(1, v))])) : {};
  const vals = Object.values(scores);
  const mean = vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
  // a verdict out of the list is read from the scores; a mean under 2.5 is a fail whatever was said
  let verdict = P.VERDICTS.includes(a?.verdict) ? a.verdict : mean === null ? 'revise' : mean >= 4 ? 'pass' : mean >= 2.5 ? 'revise' : 'fail';
  if (mean !== null && mean < 2.5) verdict = 'fail';
  return { verdict, notes: P.clip(a?.notes, 600), ...(vals.length ? { scores } : {}) };
}

// { pass, issues, critic, rendered, plan_id }. pass: no issue of severity high and a critic verdict that is not "fail".
// Without a render the critic is skipped (verdict "skipped") and `rendered` is false: pass then rests on the code checks only.
export async function check({ review_id, html, plan_id }, { brandId }) {
  const row = rowOf(review_id, brandId);
  if (typeof html !== 'string' || !html.trim()) throw fail(400, 'html: required');
  if (html.length > MAX_HTML) throw fail(400, `html: longer than ${MAX_HTML} characters`);
  const plan = plan_id ? row.plans.find(p => p.plan_id === String(plan_id)) : row.plans.at(-1);
  if (plan_id && !plan) throw fail(400, 'plan_id: no such plan in this review');
  const tokens = plan?.tokens || ownTokens(row.page);   // no plan yet: the page's own colours
  const issues = checkHtml(html, { input: row.page, tokens });
  const drawn = await render(html);
  let critic;
  if (drawn.images) {
    critic = criticOf(await P.askCritic({ input: row.page, questions: designQuestions(), images: drawn.images }));
    if (critic.verdict !== 'pass') issues.push({ kind: 'critic', severity: critic.verdict === 'fail' ? 'high' : 'medium', detail: critic.notes || `The critic's verdict is ${critic.verdict}.` });
  } else critic = { verdict: 'skipped', notes: `Not rendered: ${drawn.note}. The critic did not run.` };
  const pass = !issues.some(i => i.severity === 'high') && critic.verdict !== 'fail';
  run('UPDATE design_reviews SET checks = ? WHERE id = ? AND brand_id = ?', JSON.stringify([...row.checks, { plan_id: plan?.plan_id || null, pass, issues, critic, rendered: Boolean(drawn.images), created_at: new Date().toISOString() }]), row.id, brandId);
  return { pass, issues, critic, rendered: Boolean(drawn.images), plan_id: plan?.plan_id || null };
}
