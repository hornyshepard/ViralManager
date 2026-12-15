// The one brand page (UX/UI proposal v10, Dec 2026): everything Vetto knows about a brand under one address,
// /brand/page, with a subpage per part. The web page and the Vetto MCP are meant to read and write the same rows.
//
// What is real and what is new:
// - Read from the tables that exist: batches (board_batches) and pieces (board_units), the Brand brain's entries
//   ("what we tried", brand_rules), Lens picks (reference_picks), strategy ideas (strategy_ideas), the step log (steps).
// - New and small: brand_page_items, one table for what had no home yet, one row per item with its source (by, how, at):
//     precedent  a choice with options and one default for the brand        { t, opts[], def, strength, why }
//     pick       a batch's own option for one precedent (none = default)    ref "<batch>:<precedent>" { o }
//     card       a "What Vetto knows" card                                   { chapter, t, p, src }
//     identity   logo, monogram, colours, fonts, look, chars                  ref = the part
//     ref        a picture to take inspiration from                          { k, src, why, st, reason, flag }
//     scanimg    a picture the scan took                                     { k, what, src }
//     idea       an idea not yet in a batch                                  { lv, t, st }
//     record     how a piece was made                                        ref "<batch>-<n>" { kind, route, ... }
//     change     a change made on the page (the chat's come from steps)     { t }
//   `how` is chat, page or scan: the page prints it as "via chat (MCP)", "on the page" or "by a scan".
// Nothing here spends money, posts or launches anything.
import { db, one, all, run, json } from './db.js';
import fs from 'node:fs';
import path from 'node:path';
import { B } from './brand-context.js';
import { ROOT } from './config.js';
import * as almanac from './almanac.js';
import * as scans from './brand-scan.js';
import { getBrandContext } from './brand-kit-store.js';
import { removedCards, removedScanIds } from './removed.js';

db.exec(`CREATE TABLE IF NOT EXISTS brand_page_items (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), section TEXT NOT NULL, ref TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}', by_name TEXT, how TEXT NOT NULL DEFAULT 'page', at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (brand_id, section, ref))`);
db.exec(`CREATE INDEX IF NOT EXISTS brand_page_items_brand ON brand_page_items (brand_id, section)`);

// In the order of what the Vetto MCP writes (so nothing it saves is invisible here): precedents (vetto_decide), pictures
// (vetto_reference_pick), identity (vetto_attach), what Vetto knows (vetto_save_stage, vetto_almanac), scan images
// (vetto_scan_*), pieces and their record (vetto_new_piece, vetto_generate), batches, ideas (vetto_strategy_idea), changes.
export const SECTIONS = [['precedents', 'Precedents'], ['references', 'Pictures'], ['identity', 'Identity'], ['knowledge', 'What Vetto knows'],
  ['scan', 'Images from the scan'], ['pieces', 'Pieces'], ['batches', 'Batches'], ['ideas', 'Ideas'], ['changes', 'Changes']];
export const SECTION_IDS = SECTIONS.map(s => s[0]);
export const CHAPTERS = [['strategy', 'Strategy', 'Comes from your answers: goal, offer, channel.'], ['research', 'Research', 'Comes from a scan of the site, Instagram and reviews.'],
  ['people', 'People', 'Comes from reviews and comments.'], ['market', 'Market', 'Comes from menus and prices nearby.'],
  ['competitors', 'Competitors', 'Comes from Lens accounts you watch.'], ['culture', 'Culture', 'Comes from posts people save in Lens.']];
export const VIA = { chat: 'via chat (MCP)', page: 'on the page', scan: 'by a scan', stage: 'from the test file', kit: 'from the Brand book' };
export const KINDS = { ai: ['AI-generated', 'warn'], adapted: ['Adapted from your photo', 'tint'], real: ['Your photo, not changed', 'ok'] };

// ---------------------------------------------------------------- the items table
const rowItem = r => ({ id: r.id, ref: r.ref, by: r.by_name || '', how: r.how, at: r.at, ...json(r.data, {}) });
export const items = section => all('SELECT * FROM brand_page_items WHERE brand_id = ? AND section = ? ORDER BY id', B(), section).map(rowItem);
export const item = (section, ref) => { const r = one('SELECT * FROM brand_page_items WHERE brand_id = ? AND section = ? AND ref = ?', B(), section, String(ref)); return r ? rowItem(r) : null; };
export function put(section, ref, data, { by = '', how = 'page' } = {}) {
  run(`INSERT INTO brand_page_items (brand_id, section, ref, data, by_name, how) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (brand_id, section, ref) DO UPDATE SET data = excluded.data, by_name = excluded.by_name, how = excluded.how, at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
  B(), section, String(ref), JSON.stringify(data), by, how);
}
export const merge = (section, ref, patch, who) => put(section, ref, { ...(item(section, ref) || {}), ...patch, id: undefined, ref: undefined, by: undefined, how: undefined, at: undefined }, who);
export const drop = (section, ref) => run('DELETE FROM brand_page_items WHERE brand_id = ? AND section = ? AND ref = ?', B(), section, String(ref));
export const logChange = (t, who) => put('change', `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, { t }, who);

// ---------------------------------------------------------------- precedents: one set of rules of thumb, for the page and the MCP
// A precedent is a choice with options; the brand has a default, a batch can pick another. Not a rule: any can be broken.
const fail = (m, status = 400) => Object.assign(new Error(m), { status });
export const slugOf = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || `p${Date.now()}`;
const clean = (v, n = 300) => String(v ?? '').trim().slice(0, n);
export function addPrecedent({ t, opts, def, why } = {}, who = {}) {
  const name = clean(t), list = (Array.isArray(opts) ? opts : clean(opts).split(',')).map(x => clean(x, 80)).filter(Boolean);
  if (!name) throw fail('Give the choice a name.');
  if (list.length < 2) throw fail('Give at least two options.');
  const ref = slugOf(name);
  if (item('precedent', ref)) throw fail('That precedent already exists.', 409);
  const d = def ? clean(def, 80) : list[0];
  if (!list.includes(d)) throw fail(`The default must be one of the options: ${list.join(', ')}.`);
  put('precedent', ref, { t: name[0].toUpperCase() + name.slice(1), opts: list, def: d, strength: 'Open', why: clean(why) || 'Just added. Nothing tried yet.' }, who);
  logChange(`${who.by || 'Someone'} added the precedent ${name}`, who);
  return item('precedent', ref);
}
export function setDefault(ref, o, who = {}) {
  const p = item('precedent', ref), v = clean(o, 80);
  if (!p) throw fail(`No precedent ${clean(ref, 60)}. Read them first.`, 404);
  if (!p.opts.includes(v)) throw fail(`${p.t}: one of ${p.opts.join(', ')}.`);
  merge('precedent', p.ref, { def: v }, who);
  logChange(`${who.by || 'Someone'} set the default for ${p.t} to ${v}`, who);
  return item('precedent', p.ref);
}
// A batch by its id or its code, in this brand.
export const batchId = v => one('SELECT id FROM board_batches WHERE brand_id = ? AND deleted_at IS NULL AND (id = ? OR code = ?)', B(), Number(v) || -1, String(v))?.id || null;
export function pickFor(batch, ref, o, who = {}) {
  const b = batchId(batch), p = item('precedent', ref), v = clean(o, 80);
  if (!b) throw fail(`No batch ${clean(batch, 40)} in this brand (vetto_batches).`, 404);
  if (!p) throw fail(`No precedent ${clean(ref, 60)}.`, 404);
  if (!p.opts.includes(v)) throw fail(`${p.t}: one of ${p.opts.join(', ')}.`);
  if (v === p.def) drop('pick', `${b}:${p.ref}`); else put('pick', `${b}:${p.ref}`, { o: v }, who);
  return { batch: b, precedent: p.ref, value: v, default: p.def };
}
export function resetBatch(batch) {
  const b = batchId(batch) || Number(batch);
  for (const p of items('precedent')) drop('pick', `${b}:${p.ref}`);
  return b;
}
// What a batch follows now: every precedent with the brand's default and the batch's own pick (value). The chat reads this
// before it makes anything for the batch, and what it follows goes into the piece's record.
export function followedBy(batch) {
  const b = batchId(batch);
  const picks = new Map(items('pick').map(p => [p.ref, p.o]));
  return items('precedent').map(p => { const v = (b && picks.get(`${b}:${p.ref}`)) || p.def; return { ref: p.ref, t: p.t, options: p.opts, default: p.def, value: v, differs: v !== p.def, strength: p.strength || 'Open', why: p.why || '' }; });
}
// The precedents as one line a prompt can carry. Precedents, not rules: the line says so.
export const followedLine = list => (list.length ? `House choices for this batch (precedents, not rules; a person can break one for a piece): ${list.map(p => `${p.t}: ${p.value}`).join('; ')}.` : '');

// ---------------------------------------------------------------- reading the page
const dayOf = s => { if (!s) return ''; const d = new Date(`${String(s).replace(' ', 'T')}${/Z|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z'}`); return Number.isNaN(+d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
// Two things on the page have no writer yet: nothing in the app or the MCP writes a 'suggested' picture (a ref item with
// st 'suggested'), and nothing sets a precedent's strength to 'Learned' (learned from picks). The page does not show them,
// so no section promises what does not happen. The code stays: when a writer exists, set the flag to true and they come back
// (the filter chip, the "Keep / No" buttons, the Needs you rows, the captions), with a test that says so.
export const HAS_WRITER = { suggestedPictures: false, learnedPrecedents: false };
export const LEVELS = { TOFU: 'TOF', MOFU: 'MOF', BOFU: 'BOF' };

function batches(precs, picks) {
  const units = all('SELECT batch_id, n, status, posted_on, final_file, final_link, caption, tactic, kind, made_with FROM board_units WHERE brand_id = ? AND removed_at IS NULL ORDER BY batch_id, n', B());
  return all('SELECT * FROM board_batches WHERE brand_id = ? AND deleted_at IS NULL ORDER BY id DESC', B()).map(b => {
    const us = units.filter(u => u.batch_id === b.id);
    const posted = us.filter(u => u.posted_on || u.status === 'posted').length;
    const made = us.filter(u => u.final_file || u.final_link || ['made', 'posted'].includes(u.status)).length;
    const state = us.length && posted === us.length ? 'Posted' : made ? 'Made' : 'Planned';
    const over = {};
    for (const p of precs) { const k = picks.get(`${b.id}:${p.ref}`); if (k && k.o !== p.def) over[p.ref] = k.o; }
    return { id: b.id, n: [b.subject, b.angle].filter(Boolean).join(' · ') || `Batch ${b.code || `${b.letter || 'P'}${b.id}`}`, lv: LEVELS[b.level] || b.level, pieces: us.length, state, made: state !== 'Planned', over };
  });
}

function pieces(bs, records) {
  const out = [];
  for (const u of all('SELECT * FROM board_units WHERE brand_id = ? AND removed_at IS NULL AND (final_file IS NOT NULL OR final_link != \'\' OR status IN (\'made\', \'posted\')) ORDER BY batch_id DESC, n', B())) {
    const b = bs.find(x => x.id === u.batch_id); if (!b) continue;
    const rec = records.get(`${u.batch_id}-${u.n}`) || null;
    out.push({ id: `${u.batch_id}-${u.n}`, t: (u.caption || u.tactic || `Piece ${u.n}`).split('\n')[0].slice(0, 120), batch: u.batch_id, rec });
  }
  // a record can also exist for a piece the chat made before the board knew it
  for (const [ref, rec] of records) if (!out.some(p => p.id === ref) && rec.t) out.push({ id: ref, t: rec.t, batch: Number(ref.split('-')[0]), rec });
  return out;
}

const dayStr = at => dayOf(at);
// Identity as the Brand book holds it (the kit's look group: colours, fonts, logo), so the page and the pieces read one thing.
// What the chat proposed and the person has not said yes to yet (items 'identity') fills a part the kit has empty, marked as such.
function identity() {
  const m = new Map(items('identity').map(i => [i.ref, { ...i, proposed: true }]));
  let look = null;
  try { look = getBrandContext(B()).look; } catch { look = null; }
  const kit = { how: 'kit', by: '', at: '' };
  // a proposal from the chat waits for the person's yes and shows in place of what the Brand book has, marked as proposed
  if (look?.colours?.length && !m.has('colours')) m.set('colours', { ...kit, ref: 'colours', list: look.colours.map(c => [c.name || c.hex, c.hex]) });
  const f = look?.fonts || {};
  if ((f.display?.family || f.reading?.family) && !m.has('fonts')) m.set('fonts', { ...kit, ref: 'fonts', display: f.display?.family || '', reading: f.reading?.family || '' });
  if (look?.logo?.face) m.set('logo', { ...kit, ref: 'logo', name: look.logo.face });
  return m;
}
// The brand's own pictures from its latest finished scan (the posts and videos with a picture), each with where it came from.
function scanImages() {
  const r = one("SELECT id FROM brand_scans WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1", B());
  if (!r) return [];
  let bundle = null;
  try { bundle = scans.scan(r.id, B(), { bundle: true })?.bundle; } catch { bundle = null; }
  return scans.content(bundle, '').filter(c => c.thumb && ['instagram', 'tiktok', 'youtube'].includes(c.platform)).slice(0, 24)
    .map(c => ({ ref: c.id, thumb: c.thumb, what: c.kind === 'video' ? 'Video cover' : 'Post picture', src: `${scans.CONTENT_LABELS[c.platform] || c.platform}${c.author ? ` · ${c.author}` : ''}`, url: c.url, how: 'scan', by: '', at: '', real: true }));
}
export function load() {
  const brand = one('SELECT id, slug, name FROM brands WHERE id = ?', B());
  const precs = items('precedent').map(p => ({ ...p, ref: p.ref, soft: HAS_WRITER.learnedPrecedents && p.strength === 'Learned' }));
  const picks = new Map(items('pick').map(p => [p.ref, p]));
  const bs = batches(precs, picks);
  const records = new Map(items('record').map(r => [r.ref, r]));
  const ps = pieces(bs, records);
  const id = identity();
  const cards = items('card');
  // What Vetto knows is the almanac the MCP reads (lib/almanac.js): the stages saved in the test file, the scan, what was sent
  // in the chat. Cards written on the page itself ('card' items) join them.
  let alm = [];
  try { alm = almanac.chapters({ withRemoved: true }); } catch { alm = []; }
  const fromAlm = key => (alm.find(c => c.key === key)?.cards || []).map(c => ({ ref: c.id, chapter: key, t: c.title, p: c.text, items: c.items || [], src: c.source?.label || '', at: c.source?.at || '',
    how: c.source?.kind === 'scan' ? 'scan' : 'stage', by: '', almanac: true }));
  const chapters = CHAPTERS.map(([cid, name, why]) => ({ id: cid, name, why, cards: [...fromAlm(cid), ...cards.filter(c => c.chapter === cid)] }));
  const real = all(`SELECT id, card_id, source, url, thumb, verdict, reason, at, said_in FROM reference_picks WHERE brand_id = ? ORDER BY id DESC LIMIT 40`, B()).map(r => ({
    ref: `lens-${r.id}`, real: true, thumb: r.thumb || r.url || '', src: r.source || 'Lens save', why: r.reason || '', st: /no|veto|skip|reject/i.test(r.verdict) ? 'no' : 'picked', how: r.said_in === 'chat' ? 'chat' : 'page', at: r.at, by: '' }));
  const refs = [...items('ref'), ...real].filter(r => HAS_WRITER.suggestedPictures || r.st !== 'suggested');
  const scan = [...items('scanimg'), ...scanImages()];
  const stored = items('idea');
  const ideas = [...stored, ...all('SELECT id, title, decision, batch_id FROM strategy_ideas WHERE brand_id = ? ORDER BY id DESC LIMIT 30', B()).map(i => ({ ref: `s${i.id}`, lv: '', t: i.title, st: i.batch_id ? 'In a batch' : i.decision === 'open' ? 'Idea' : 'Made', real: true }))];
  // Changes: what was written on the page (brand_page_items 'change') and what came through the API (the step log).
  const log = [...items('change').map(c => ({ at: c.at, t: c.t, how: c.how, by: c.by })),
    ...all(`SELECT at, action, source, tool, skill FROM steps WHERE brand_id = ? AND method != 'GET' ORDER BY id DESC LIMIT 30`, B()).map(s => ({ at: s.at, t: s.action, how: /mcp|api|chat/i.test(s.source) ? 'chat' : 'page', by: '' }))]
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const tried = all(`SELECT section, rule, status FROM brand_rules WHERE brand_id = ? AND TRIM(rule) != '' AND status IN ('ok','fixed','did not work')`, B()).slice(0, 5);
  return { brand, precs, picks, bs, ps, id, chapters, refs, scan, ideas, log, tried, name: brand?.name || 'This brand',
    lede: id.get('lede')?.text || '' };
}

// The cards of a chapter the person has not removed (a removed one still shows on the page, with Undo, but is not counted).
export const liveCards = c => c.cards.filter(k => !removedCards().has(String(k.ref)));
export const valueOf = (b, p) => b.over[p.ref] || p.def;
export const differs = (S, b) => S.precs.filter(p => valueOf(b, p) !== p.def);
export const usedIn = (S, p) => S.bs.filter(b => valueOf(b, p) !== p.def).length;
export const count = (S, id) => ({
  precedents: S.precs.length, batches: S.bs.length, knowledge: S.chapters.reduce((a, c) => a + liveCards(c).length, 0), pieces: S.ps.length,
  identity: ['logo', 'monogram', 'colours', 'fonts', 'look'].filter(k => S.id.get(k)).length,
  scan: S.scan.filter(i => i.st !== 'removed' && !removedScanIds().has(String(i.ref))).length, references: S.refs.filter(r => r.st !== 'no').length, ideas: S.ideas.length, changes: S.log.length,
}[id]);
export const day = dayStr;

// What waits for the person: the same list the "Needs you" card shows.
export function needs(S) {
  const rows = [];
  const sug = S.refs.filter(r => r.st === 'suggested').length;
  if (sug) rows.push([`${sug} picture${sug === 1 ? '' : 's'} Vetto suggests ${sug === 1 ? 'is' : 'are'} waiting for a yes or a no`, 'references', 'Choose']);
  for (const p of S.precs.filter(x => x.soft)) rows.push([`A precedent was learned from your picks: “${p.t}”. Keep it, or not`, 'precedents', 'Review']);
  for (const b of S.bs.filter(x => !x.made)) rows.push([`“${b.n}” is planned. Choose its precedents before it is made`, 'batches', 'Choose']);
  return rows;
}

// ---------------------------------------------------------------- the pictures of a sample brand
// A picture the page draws itself when there is no file: a plain shape in a few colours (a placeholder, never a photo).
// Colours are data (a sample brand's own palette), so they are not part of the app's system.
const P = { forest: '#254a37', cream: '#f2ead8', clay: '#c06a3c', olive: '#8a8a3c', sand: '#dcc7a0', tomato: '#b8402e', leaf: '#5c8a4a' };
const SHAPES = {
  pita: [300, `<rect width="300" height="300" fill="${P.sand}"/><ellipse cx="150" cy="170" rx="118" ry="86" fill="${P.cream}"/><ellipse cx="150" cy="150" rx="92" ry="64" fill="${P.clay}" opacity=".85"/><circle cx="118" cy="140" r="16" fill="${P.leaf}"/><circle cx="170" cy="126" r="14" fill="${P.tomato}"/><circle cx="188" cy="160" r="12" fill="${P.olive}"/>`],
  bowl: [380, `<rect width="300" height="380" fill="${P.forest}"/><circle cx="150" cy="190" r="104" fill="${P.cream}"/><circle cx="150" cy="190" r="78" fill="${P.sand}"/><circle cx="124" cy="172" r="22" fill="${P.tomato}"/><circle cx="176" cy="182" r="20" fill="${P.leaf}"/><circle cx="150" cy="218" r="18" fill="${P.clay}"/>`],
  fries: [240, `<rect width="300" height="240" fill="${P.clay}"/><rect x="92" y="40" width="116" height="168" rx="10" fill="${P.cream}"/><g fill="${P.sand}"><rect x="106" y="22" width="14" height="80" rx="4"/><rect x="128" y="14" width="14" height="90" rx="4"/><rect x="150" y="26" width="14" height="76" rx="4"/><rect x="172" y="18" width="14" height="86" rx="4"/></g>`],
  hands: [320, `<rect width="300" height="320" fill="${P.cream}"/><path d="M40 300c10-90 52-140 120-150 40-6 76 12 100 40v110z" fill="${P.sand}"/><ellipse cx="170" cy="150" rx="74" ry="44" fill="${P.clay}"/><circle cx="150" cy="140" r="14" fill="${P.leaf}"/><circle cx="188" cy="150" r="12" fill="${P.tomato}"/>`],
  street: [260, `<rect width="300" height="260" fill="${P.sand}"/><rect x="0" y="160" width="300" height="100" fill="${P.forest}"/><rect x="30" y="50" width="60" height="110" fill="${P.clay}"/><rect x="104" y="30" width="70" height="130" fill="${P.cream}"/><rect x="188" y="60" width="80" height="100" fill="${P.tomato}" opacity=".8"/><circle cx="220" cy="210" r="18" fill="${P.cream}"/>`],
  poster: [340, `<rect width="300" height="340" fill="${P.forest}"/><rect x="24" y="28" width="252" height="14" fill="${P.cream}"/><rect x="24" y="52" width="180" height="14" fill="${P.cream}"/><ellipse cx="150" cy="212" rx="96" ry="72" fill="${P.cream}"/><ellipse cx="150" cy="200" rx="70" ry="48" fill="${P.clay}"/><circle cx="130" cy="192" r="12" fill="${P.leaf}"/>`],
};
export const SAMPLE_PALETTE = P;
export const artSvg = kind => { const [h, body] = SHAPES[kind] || SHAPES.pita; return `<svg viewBox="0 0 300 ${h}" role="img" aria-label="placeholder picture: ${kind}" preserveAspectRatio="xMidYMid slice">${body}</svg>`; };
export const artKinds = Object.keys(SHAPES);

// The stylesheet's version follows the file, so an edit shows on the next reload.
export const version = () => { try { return fs.statSync(path.join(ROOT, 'public', 'brandpage.css')).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
