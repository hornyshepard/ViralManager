// Content units and ad suggestions (system/CONTENT-BRAIN.md, sections 2 and 6, phase 4).
// A content unit is one Radar save and everything made from it: the original's format, its adaptations (the deep ones
// from the Adapt step marked), every production and its variants (the Iterate step), and the ads suggested for it.
// Fields from the Adapt and Iterate steps (funnel, use, anchor, route on an adaptation; parent_id, variant_axis,
// variant_note on a production) are read when they exist, so units made before those steps still show.
// "Suggest ads" is one Claude call (task `ads`) and one swap check of the hooks (task `swap`), run in the background. The
// check says how branded each hook is; nothing is rewritten unless a person clicks "Make it more <brand>" on an ad
// (moreBrand below: one call, task `rewrite`), and "Undo" brings the original back.
// Claude reads the rulebook first (Offer and Audience win), the claims note, the Learnings, the ADC notes, the winning ads
// that fit the unit (lib/winning.js) and the unit itself. Nothing is published: the ads are suggestions to copy.
import { modes } from './config.js';
import { db, one, all, run, json, brandText } from './db.js';
import { B } from './brand-context.js';
import * as claude from './claude.js';
import { brandCtx } from './brand-kit-store.js';
import { money } from './market.js';
import { moneyPattern } from './prompts/ads.js';
import * as kb from './knowledge.js';
import * as trace from './trace.js';
import * as playbook from './playbook.js';
import * as production from './production.js';
import * as winning from './winning.js';
import * as library from './library.js';
import * as swaptest from './swaptest.js';
import { learningsText } from './learnings.js';
import { teamChoices } from './decisions.js';
import { lint } from './copylint.js';

db.exec(`CREATE TABLE IF NOT EXISTS ad_suggestions (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT, count INTEGER,
  data TEXT, swap TEXT, mode TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
)`);
const log = (...a) => console.log('[ads]', ...a);

export const DEFAULT_COUNT = Math.min(claude.AD_COUNT.max, Math.max(claude.AD_COUNT.min, Number(process.env.ENGINE_ADS_COUNT) || claude.AD_COUNT.default));
export const WINNING_LIMIT = 12;
// The ADC notes an ad gets: strategy, performance and copy first.
export const KB_SLOTS = { 'advertising-strategy': 4, 'digital-marketing': 3, copywriting: 4, 'consumer-insight': 2, 'social-influencer': 2 };

// ---------------------------------------------------------------- the unit
export const isDeep = a => a?.deep === true || Boolean(a?.funnel || a?.use || a?.anchor || a?.route);
// Beats and uses may be text or a list (the deep adaptations): one line either way.
export const textOf = v => (Array.isArray(v)
  ? v.map(x => (x && typeof x === 'object' ? [x.t, x.text ?? x.what ?? x.beat ?? x.name].filter(Boolean).join(' ') : String(x ?? ''))).filter(Boolean).join(' · ')
  : v && typeof v === 'object' ? Object.values(v).filter(x => typeof x === 'string').join(' · ') : String(v ?? ''));
// { anchor, anchor_words } from a piece, a script, a brief or an adaptation; the anchor may be text or an object.
export function anchorOf(x) {
  const a = x?.anchor;
  if (!a) return null;
  if (typeof a === 'object') return { anchor: String(a.anchor ?? a.text ?? ''), anchor_words: String(a.anchor_words ?? a.words ?? '') };
  return { anchor: String(a), anchor_words: String(x.anchor_words ?? '') };
}

// The worst result of a production's checks (lib/qa.js), or null when nothing was checked.
export function qaOf(p) {
  const list = Object.values(json(p.qa, null)?.videos || {}).map(v => v?.status);
  return !list.length ? null : list.includes('fail') ? 'fail' : list.includes('warn') ? 'warn' : 'pass';
}
const QA_RANK = { pass: 0, warn: 1, null: 2, fail: 3 };

// Generated footage is AI; an upload is not; a carousel is when one of its slides is ticked as AI. A variant renders on its
// parent's footage, so it follows its parent. Unknown counts as AI, because the label is the safe side. An asset row
// (its own is_ai tick) answers for itself. `byId` holds the productions a variant's parents are looked up in.
export function aiOf(p, byId = new Map(), seen = new Set()) {
  if (p.is_ai !== undefined && p.is_ai !== null) return Boolean(p.is_ai);
  if (p.kind === 'generate') return true;
  if (p.kind === 'carousel') return (json(p.slides, []) || []).some(s => s?.ai);
  if (p.kind === 'static') return Object.values(json(p.design, null)?.pictures || {}).some(x => x?.ai);
  if (p.kind === 'upload') return false;
  const parent = byId.get(p.parent_id ?? null);
  if (parent && !seen.has(parent.id)) { seen.add(p.id); return aiOf(parent, byId, seen); }
  return true;
}

export function pieceOf(p, adaptations, byId) {
  const out = json(p.outputs, []);
  const at = f => { const k = out.findIndex(f); return k >= 0 ? k : null; };
  const video = at(o => o.kind === 'video' && o.song) ?? at(o => o.kind === 'video');
  const image = at(o => o.kind === 'image');
  const sc = json(p.script, null);
  const ov = json(p.overlay, null);
  const br = json(p.brief, null);
  const ad = Number.isInteger(p.adaptation) ? adaptations[p.adaptation] : null;
  const parent = p.parent_id ?? null;
  return {
    id: p.id, p, title: p.title || `Production #${p.id}`, outputs: out, video, image,
    parent, axis: p.variant_axis ?? null, note: p.variant_note ?? null, variant: p.kind === 'variant' || parent !== null,
    finished: p.status === 'done' && (video !== null || image !== null), qa: qaOf(p), ai: aiOf(p, byId),
    hook: String(p.hook || sc?.hook || ov?.beats?.[0]?.text || br?.hook || ''),
    caption: String(sc?.caption || ov?.caption || ''), cta: String(sc?.cta || ov?.cta || ''),
    anchor: anchorOf(p.anchor ? p : sc?.anchor ? sc : br?.anchor ? br : ad), adaptation: ad,
  };
}

// Variants grouped under the piece they come from (the first ancestor in this unit), oldest variant first.
// A variant whose parent is not in the unit stands on its own. Families are newest first.
export function families(pieces) {
  const byId = new Map(pieces.map(x => [x.id, x]));
  const rootOf = x => {
    let cur = x;
    const seen = new Set([x.id]);
    while (cur.parent !== null && byId.has(cur.parent) && !seen.has(cur.parent)) { cur = byId.get(cur.parent); seen.add(cur.id); }
    return cur;
  };
  const fams = new Map();
  for (const x of pieces) {
    const root = rootOf(x);
    if (!fams.has(root.id)) fams.set(root.id, { root, variants: [] });
    if (root !== x) fams.get(root.id).variants.push(x);
  }
  return [...fams.values()].sort((a, b) => b.root.id - a.root.id).map(f => ({ ...f, variants: f.variants.sort((a, b) => a.id - b.id) }));
}

export function unit(radarId) {
  const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(radarId), B());
  if (!item) return null;
  const analysis = json(item.analysis, null) || {};
  const adaptations = (Array.isArray(analysis.adaptations) ? analysis.adaptations : []).map((a, n) => ({ ...a, n, deep: isDeep(a) }));
  const rows = production.forItem(item.id);
  const byId = new Map(rows.map(p => [p.id, p]));
  const pieces = rows.map(p => pieceOf(p, adaptations, byId));
  return { id: item.id, item, analysis, pack: json(item.pack, null), adaptations, pieces, families: families(pieces) };
}

// The finished pieces, best first: checks passed, then warned, then not checked, then failed; newest first within each.
export const showcase = u => u.pieces.filter(x => x.finished).sort((a, b) => QA_RANK[a.qa] - QA_RANK[b.qa] || b.id - a.id);

// Every save with adaptations or productions, newest first. Account studies only once something was made from them.
export function units() {
  const prods = new Map();
  for (const p of all('SELECT * FROM productions WHERE brand_id = ? AND radar_item_id IS NOT NULL', B())) {
    if (!prods.has(p.radar_item_id)) prods.set(p.radar_item_id, []);
    prods.get(p.radar_item_id).push(p);
  }
  const sets = new Map(all(`SELECT radar_item_id, COUNT(*) AS n FROM ad_suggestions WHERE brand_id = ? AND status = 'done' GROUP BY radar_item_id`, B()).map(r => [r.radar_item_id, r.n]));
  return all('SELECT id, url, platform, author_name, title, why, territory, signal, analysis, pack, created_at FROM radar_items WHERE brand_id = ? ORDER BY id DESC', B()).map(i => {
    const a = json(i.analysis, null) || {};
    const list = Array.isArray(a.adaptations) ? a.adaptations : [];
    const ps = prods.get(i.id) || [];
    const pack = json(i.pack, null);
    return {
      id: i.id, url: i.url, platform: i.platform, author: i.author_name, title: i.title, why: i.why, territory: i.territory, signal: i.signal,
      created_at: i.created_at, format: a.format_name || '', adaptations: list.length, deep: list.filter(isDeep).length,
      pieces: ps.length, variants: ps.filter(p => p.kind === 'variant' || (p.parent_id ?? null) !== null).length,
      finished: ps.filter(p => p.status === 'done' && json(p.outputs, []).some(o => o.kind === 'video' || o.kind === 'image')).length,
      adSets: sets.get(i.id) || 0, sheet: pack && !pack.failed && pack.sheets?.hook ? `/radar/${pack.from_item || i.id}/media/${pack.sheets.hook}` : null,
    };
  }).filter(u => u.pieces || (u.adaptations && u.signal !== 'study'));
}

// ---------------------------------------------------------------- what Claude reads
const oneLine = t => String(t ?? '').replace(/\s*\n+\s*/g, ' / ').trim();
const kindOf = x => (x.variant ? 'variant' : x.p.kind === 'generate' ? 'generated video' : x.p.kind === 'upload' ? (x.p.upload_source === 'original' ? 'the original video with our words' : `own ${x.p.upload_kind || 'footage'}`) : x.p.kind);

export function unitBrief(u, ctx = brandCtx()) {
  const a = u.analysis || {};
  const i = u.item;
  const out = [
    `The original: a ${i.platform === 'instagram' ? 'Instagram post' : 'TikTok'} saved by the curator (Radar #${i.id}). By default keep its mechanism and remake the rest (its footage, sound, people and words): reusing them needs the rights checked first.`,
    `- Curator's note: ${i.why || '-'}`,
    `- Format: ${a.format_name || i.mechanism || '-'}. ${a.format_definition || ''}`.trim(),
    `- Why it holds attention: ${a.mechanics || '-'}`,
    `- Hook: ${[a.hook?.on_screen_text && `on screen "${a.hook.on_screen_text}"`, a.hook?.visual && `visual: ${a.hook.visual}`, a.hook?.verbal && `spoken: ${a.hook.verbal}`].filter(Boolean).join('; ') || '-'}`,
    `- Timed structure: ${(a.structure || []).map(b => `${b.t} ${b.block}: ${b.what}`).join(' | ') || '-'}`,
    `- Keep: ${a.keep || '-'}`, `- Avoid: ${a.avoid || '-'}`,
    '', `${ctx.core.name} adaptations of it:`,
    ...(u.adaptations.length ? u.adaptations.map(x => {
      const anchor = anchorOf(x);
      return `${x.n + 1}. ${x.deep ? '[deep] ' : ''}"${oneLine(x.title)}": hook "${oneLine(x.hook)}" | beats: ${oneLine(textOf(x.beats)) || '-'}${x.funnel ? ` | funnel: ${textOf(x.funnel)}` : ''}${x.use ? ` | use: ${textOf(x.use)}` : ''}${x.route ? ` | route: ${textOf(x.route)}` : ''}${anchor?.anchor ? ` | anchor: ${anchor.anchor}` : ''} | why: ${oneLine(x.why) || '-'}`;
    }) : ['None yet.']),
    '', 'Pieces made in this unit (an ad\'s creative uses a piece by its id):',
    ...(u.pieces.length ? u.pieces.map(x => [
      `#${x.id} ${x.finished ? 'finished' : `not finished (${x.p.status})`}`, kindOf(x), x.ai ? 'AI-generated footage' : 'real footage or photo',
      x.variant && x.parent !== null && `variant of #${x.parent}${x.axis ? `, axis: ${x.axis}` : ''}${x.note ? ` (${oneLine(x.note)})` : ''}`,
      x.adaptation && `from adaptation ${x.adaptation.n + 1}`, x.qa && `checks: ${x.qa}`, `"${oneLine(x.title)}"`,
      x.hook && `hook: "${oneLine(x.hook)}"`, x.caption && `caption: "${oneLine(x.caption)}"`, x.cta && `end card: "${oneLine(x.cta)}"`,
    ].filter(Boolean).join(' · ')) : ['None yet: every ad\'s creative is "new", with a one-line brief.']),
  ];
  return out.join('\n');
}

// The unit's words, for choosing the ADC notes and the winning ads.
export const queryOf = (u, ctx = brandCtx()) => [u.analysis?.format_name, u.analysis?.format_definition, u.analysis?.mechanics, u.analysis?.hook?.on_screen_text,
  u.item.territory, u.item.mechanism, u.item.why, ...u.adaptations.flatMap(x => [x.title, x.hook, textOf(x.funnel), textOf(x.use)]),
  ...u.pieces.map(x => x.hook), ctx.words.ad_search || `${ctx.words.category} sign up`].filter(Boolean).join(' ');

// The examples a person pinned to the unit on the Ads library page (lib/library.js) come first, then the ones that fit best.
export const winningFor = (u, lib = winning.load()) => library.withPins(lib, u.id, winning.forUnit(lib, queryOf(u), { limit: WINNING_LIMIT }), WINNING_LIMIT);

// The team's claims note (creative/4-create/create-claims.md), as Claude reads it.
export const claimsNote = () => (playbook.notes().find(n => n.id === 'create-claims')?.body || '').replace(/\[\[([^\]]+)\]\]/g, '$1');

// ---------------------------------------------------------------- copy checks on a suggested ad
// The patterns are shared with the statics (lib/statics.js), which check the words drawn on the picture.
// The brand's competitor names (kit words.competitor_names), any case, longest first; null with none. A space in a name also matches no space.
export const COMPETITORS = (ctx = brandCtx()) => {
  const names = [...(ctx.words.competitor_names || [])].filter(Boolean).sort((a, b) => b.length - a.length);
  return names.length ? new RegExp(`\\b(${names.map(n => n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s?')).join('|')})\\b`, 'i') : null;
};
// A competitor or code word the copy names, or undefined: the names in any case, the codes in their exact case.
export const rivalIn = (text, ctx = brandCtx(), { codes = true } = {}) => COMPETITORS(ctx)?.exec(text)?.[0]
  || (codes ? (ctx.words.competitor_codes || []).filter(Boolean).map(c => new RegExp(`\\b${c.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).exec(text)?.[0]).find(Boolean) : undefined);
// Every amount in the brand's currency, the number in group 1 or 2. A new regex each call: a global one keeps its position.
export const MONEY = (ctx = brandCtx()) => moneyPattern(ctx);
// The brand's own claim patterns (kit words.claim_patterns) first, then the ones every brand shares.
const GENERIC_CLAIMS = [
  [/\b(cheapest|lowest prices?|cheaper)\b|\d+ ?% off/i, 'a price'], [/#1\b|\bnumber one\b/i, '"#1"'],
  [/\b\d[\d.,]*k?\+? (?:users|people|orders|downloads)\b/i, 'a user count'], [/\b\d(?:\.\d)? ?(?:stars?|★)|\brated\b/i, 'a rating']];
export const CLAIMS = (ctx = brandCtx()) => [...(ctx.words.claim_patterns || []).map(c => [new RegExp(c.pattern, 'i'), c.label]), ...GENERIC_CLAIMS];
export const FAKE_PEOPLE = /\b(testimonials?|reviews?|reviewed|customers? (?:say|love)|real customers?)\b/i;

// What a person should read before using an ad. It flags; it never rewrites.
export function review(ad, ctx = brandCtx()) {
  const issues = [];
  for (const x of lint(ad.hook, { onScreen: true })) issues.push(`hook: ${x}`);
  for (const x of lint(ad.primary_text)) issues.push(`primary text: ${x}`);
  for (const x of lint(ad.headline)) issues.push(`headline: ${x}`);
  const copy = [ad.hook, ad.primary_text, ad.headline].join('\n');
  const rival = rivalIn(copy, ctx);
  if (rival) issues.push(`names a competitor ("${rival}"): say "${ctx.words.competitors}"`);
  const values = [...new Set([...copy.matchAll(MONEY(ctx))].map(m => Number(String(m[1] ?? m[2]).replace(',', '.'))))];
  const other = values.filter(v => v !== ad.voucher);
  const named = other.map(v => money(v, ctx.market)).join(' and ');
  if (other.length) issues.push(ad.voucher ? `names ${named}, but its voucher is ${money(ad.voucher, ctx.market)}: an ad names only its own value` : `names ${named} but carries no voucher`);
  if (values.length && /\bup to\b/i.test(copy)) issues.push('says "up to": name only this ad\'s own value');
  for (const [re, what] of CLAIMS(ctx)) if (re.test(copy)) issues.push(`claims ${what}, which the Offer section does not verify`);
  if (FAKE_PEOPLE.test(copy)) issues.push('sounds like a testimonial or a review: a made-up customer can mislead viewers, check before you use it');
  if (ad.creative.use === 'new' && /\b(ai|generated)\b/i.test(ad.creative.brief) && /\b(customer|person|people|user|woman|man|girl|guy)\b/i.test(ad.creative.brief)) {
    issues.push('the brief puts an AI person in the ad: shown as a customer, it can mislead viewers. The team decides');
  }
  return issues;
}

// ---------------------------------------------------------------- the job
export const get = id => one('SELECT * FROM ad_suggestions WHERE id = ? AND brand_id = ?', Number(id), B());
export const pending = radarId => one(`SELECT * FROM ad_suggestions WHERE radar_item_id = ? AND brand_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`, Number(radarId), B());
export const latest = radarId => one(`SELECT * FROM ad_suggestions WHERE radar_item_id = ? AND brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1`, Number(radarId), B());
export const lastRun = radarId => one('SELECT * FROM ad_suggestions WHERE radar_item_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 1', Number(radarId), B());
export const history = radarId => all(`SELECT id, status, count, mode, created_at, finished_at FROM ad_suggestions WHERE radar_item_id = ? AND brand_id = ? AND status = 'done' ORDER BY id DESC`, Number(radarId), B());

export function start(radarId, { count = DEFAULT_COUNT, userId = null } = {}) {
  const item = one('SELECT id FROM radar_items WHERE id = ? AND brand_id = ?', Number(radarId), B());
  if (!item) throw new Error('This Radar save does not exist.');
  if (pending(item.id)) throw new Error('Claude is already writing ad suggestions for this unit.');
  const n = Math.min(claude.AD_COUNT.max, Math.max(claude.AD_COUNT.min, Math.round(Number(count) || DEFAULT_COUNT)));
  return Number(run(`INSERT INTO ad_suggestions (brand_id, radar_item_id, status, count, created_by) VALUES (?, ?, 'pending', ?, ?)`, B(), item.id, n, userId).lastInsertRowid);
}

// The swap test on the hooks, once. A failed check leaves them unchecked and never loses the ads.
async function swapHooks(ads, radarId) {
  try {
    return await trace.context({ task: 'swap', ref_id: radarId }, () =>
      claude.swapTest(ads.map(a => ({ kind: 'concept', text: a.hook, format: `${a.funnel} ad` })), brandText()));
  } catch (e) { log('swap test', radarId, e.message); return ads.map(() => null); }
}

// "Make it more <brand>" on one ad of a set: its hook is written again in one Claude call, kept within the ad's limit
// (100 characters), and its swap verdict is cleared, since it was the original's. The original stays for "Undo".
const hookChecks = (issues, hook) => [...issues.filter(x => !/^hook/.test(x)), ...lint(hook, { onScreen: true }).map(x => `hook: ${x}`)];
function adAt(setId, i) {
  const row = get(setId);
  const data = json(row?.data, null);
  const ad = data?.ads?.[Number(i)];
  if (row?.status !== 'done' || !ad) throw new Error('This ad does not exist.');
  return { row, data, ad, swap: json(row.swap, []) };
}
const saveSet = (row, data, swap) => run('UPDATE ad_suggestions SET data = ?, swap = ? WHERE id = ? AND brand_id = ?', JSON.stringify(data), JSON.stringify(swap), row.id, B());
export async function moreBrand(setId, i) {
  const { row, ad, swap } = adAt(setId, i);
  if (swaptest.parseRecord(ad.swap_rewrite)?.kept === 'rewrite') throw new Error(`It was already made more ${brandCtx().core.name}: undo it first.`);
  const r = await swaptest.moreBrand({ kind: 'concept', text: ad.hook, format: `${ad.funnel} ad`, anchor: ad.anchor, anchor_words: ad.anchor_words }, swap[Number(i)] || null,
    list => trace.context({ task: 'rewrite', ref_id: row.radar_item_id }, () => claude.rewriteGeneric(list, brandText())));
  const text = Array.from(r.text).slice(0, claude.AD_LIMITS.hook).join('');
  const now = adAt(setId, i);
  Object.assign(now.ad, { hook: text, anchor: r.anchor || now.ad.anchor, anchor_words: r.anchor_words || now.ad.anchor_words,
    swap_rewrite: { ...r.record, to: text }, issues: hookChecks(now.ad.issues || [], text) });
  now.swap[Number(i)] = null;
  saveSet(now.row, now.data, now.swap);
}
export function undoBrand(setId, i) {
  const { row, data, ad, swap } = adAt(setId, i);
  const r = swaptest.parseRecord(ad.swap_rewrite);
  if (r?.kept !== 'rewrite') throw new Error('There is nothing to undo.');
  Object.assign(ad, { hook: r.from, anchor: r.anchor ?? ad.anchor, anchor_words: r.anchor_words ?? ad.anchor_words, swap_rewrite: null,
    issues: hookChecks(ad.issues || [], r.from) });
  swap[Number(i)] = r.before || null;
  saveSet(row, data, swap);
  return r; // the rewrite taken back: a no to it (lib/taste.js)
}

export async function suggest(id) {
  const row = get(id);
  if (!row) return;
  try {
    const u = unit(row.radar_item_id);
    if (!u) throw new Error('The Radar save is gone.');
    const lib = winning.load();
    const { items: examples, patterns } = winningFor(u, lib);
    const kbNotes = await kb.inspiration('ads', queryOf(u), { slots: KB_SLOTS });
    const pieces = u.pieces.map(x => ({ id: x.id, finished: x.finished, ai: x.ai }));
    const out = await trace.context({ task: 'ads', ref_id: u.id, kb_offered: kbNotes.map(n => n.id) }, async () => {
      const r = await claude.suggestAds({ brand: brandText({ look: true }), unit: unitBrief(u), pieces, claims: claimsNote(), learnings: learningsText(), teamChoices: teamChoices(),
        kbNotes, winning: examples, patterns, count: row.count });
      trace.finish({ kb_cited: r.ads.flatMap(a => a.kb_refs), items: r.ads.length });
      return r;
    });
    if (!out.ads.length) throw new Error('Claude did not suggest any ad.');
    const swap = await swapHooks(out.ads, u.id);
    for (const ad of out.ads) ad.issues = [...ad.issues, ...review(ad)];
    // The examples offered are kept with the set, so its cards still show them after the library changes.
    const data = { ...out, winning: examples, library: { count: lib.items.length, source: lib.source, collected_at: lib.collected_at },
      written_at: new Date().toISOString() };
    run(`UPDATE ad_suggestions SET status = 'done', error = NULL, data = ?, swap = ?, mode = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
      JSON.stringify(data), JSON.stringify(swap), modes.claude, id, B());
  } catch (e) {
    log(id, e.message);
    run(`UPDATE ad_suggestions SET status = 'error', error = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), id, B());
  }
}

// Jobs live in memory, so a suggestion still marked as running when the app loads was cut off by a restart: its button
// works again. This runs once, when the app loads this module (routes/units.js), before any new job can start.
export function recover() {
  return Number(run(`UPDATE ad_suggestions SET status = 'error', error = 'Interrupted by a restart. Suggest again.', finished_at = CURRENT_TIMESTAMP
    WHERE status = 'pending' /* every brand */`).changes);
}
recover();
