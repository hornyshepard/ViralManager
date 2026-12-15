// The reference picker (research/figma-plugin/PLAN.md §2.6, decided 9 Dec 2026): one shared piece that shows references
// and keeps the person's picks, for the visual brief of a design piece or an AI avatar, and for the visual-onboarding
// taste game. Agreed between the two sessions on 9 Dec 2026: one card shape, sources as small adapters, one table.
//
// A card: { id, source, title, thumb, url, credit, licence, axes: { colour, type, layout, picture, energy, era }, brand_id,
// why, draw }. thumb is a picture Vetto may show (null when it may not); url is the original; why is one line, "why I show it".
// A source is an adapter: registerSource(name, { cards(brandId, opts) → [card] }). Here: brand (the approved visual
// language), lens (the brand's Radar saves), ads (the winning-ads library), picked (what the brand picked before).
// Other files add theirs (the taste game's drawn cards; Pinterest once its API is allowed).
//
// Pinterest: only what Pinterest allows. Its developer guidelines forbid scraping; searching it needs Pinterest's own
// API access (an app, then a beta endpoint Pinterest turns on per app). Until then a Pinterest reference is a link the
// person pasted: kept as source 'pinterest' with its url, no thumb, shown with Pinterest's own embed; the server never
// fetches or copies it.
//
// A pick: one row of reference_picks with its purpose (taste, brief, avatar), the verdict (yes, no, neither, more) and
// the person's reason. Only the person's own picks are kept: in the app, or their choice passed on by an agent with
// said_by "person". A yes or a no is a line of the one decision log; a yes for a brief lands in its references.
// What a brand picked is never shown to another brand.
import fs from 'node:fs';
import { db, one, all, run } from './db.js';
import { B } from './brand-context.js';
import * as stages from './stages.js';
import * as lens from './lens-api.js';
import * as ledger from './ledger.js';
import * as decisions from './decisions.js';
import * as briefs from './briefs.js';
import * as taste from './taste.js';
import * as pictures from './brand-pictures.js';

db.exec(`CREATE TABLE IF NOT EXISTS reference_picks (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), set_id TEXT, purpose TEXT NOT NULL, brief_id TEXT, card_id TEXT NOT NULL,
  source TEXT NOT NULL, url TEXT, thumb TEXT, verdict TEXT NOT NULL, reason TEXT, round INTEGER, asked TEXT, user_id INTEGER, said_in TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
db.exec('CREATE INDEX IF NOT EXISTS reference_picks_brand ON reference_picks (brand_id, purpose, brief_id)');

export const PURPOSES = ['taste', 'brief', 'avatar'];
export const VERDICTS = ['yes', 'no', 'neither', 'more'];
export const AXES = ['colour', 'type', 'layout', 'picture', 'energy', 'era'];
export const PINTEREST_NOTE = 'Vetto cannot search Pinterest yet: that needs Pinterest\'s own access to its API, which the team has asked for. Paste a pin or a board link and Vetto keeps it, shown with Pinterest\'s own embed.';
const PINTEREST = /^https:\/\/(?:[a-z]{2,3}\.)?(?:www\.)?pinterest\.[a-z.]{2,6}\/(?:pin\/\d+\/?|[\w.-]+\/[\w.-]+\/?)(?:[?#].*)?$|^https:\/\/pin\.it\/[\w-]+\/?$/i;
const MAX = { ask: 200, reason: 500, url: 1000, id: 200 };

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);
const lower = v => String(v ?? '').trim().toLowerCase();
const https = v => (/^https:\/\//i.test(String(v || '')) ? String(v) : null);
// a link Vetto may show: https, or a picture the person gave (kept with the brand, lib/brand-pictures.js)
const shown = v => https(v) || (pictures.NAME.test(pictures.nameOfUrl(v) || '') ? String(v) : null);
export const isPinterest = url => PINTEREST.test(String(url || '').trim());

// ---------------------------------------------------------------- cards and sources
// draw: optional, for a card drawn without a picture (the taste game's drawn cards, public/fx/picker.js):
// { bg, ink, accent (#rrggbb), font (a CSS font family), layout, text }; anything else in it is dropped.
const HEX = /^#[0-9a-f]{6}$/i;
function drawOf(d) {
  if (!d || typeof d !== 'object') return null;
  const out = {};
  for (const k of ['bg', 'ink', 'accent']) if (HEX.test(String(d[k] || ''))) out[k] = String(d[k]);
  if (d.font) out.font = str(d.font, 120).replace(/[;{}<>]/g, '');
  if (d.layout) out.layout = str(d.layout, 40);
  if (d.text) out.text = str(d.text, 200);
  if (d.line) out.line = str(d.line, 200);   // the brand's sentence under its name: picker.js shows it small under text
  return Object.keys(out).length ? out : null;
}
export function card({ id, source, title = '', thumb = null, url = null, credit = null, licence = null, axes = null, why = '', draw = null }, brandId = B()) {
  const ax = {};
  for (const a of AXES) ax[a] = axes && axes[a] != null ? str(axes[a], 60) : null;
  return { id: str(id, MAX.id), source, title: str(title, 160), thumb: shown(thumb), url: shown(url), credit: credit ? str(credit, 120) : null,
    licence: licence ? str(licence, 120) : null, axes: ax, brand_id: brandId, why: str(why, 240), draw: drawOf(draw) };
}
const SOURCES = new Map();
export function registerSource(name, adapter) {
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(name) || typeof adapter?.cards !== 'function') throw new Error(`registerSource: a name and { cards(brandId, opts) } (${name}).`);
  SOURCES.set(name, adapter);
}
export const sources = () => [...SOURCES.keys()];

registerSource('brand', { cards(brandId) {
  let look = null;
  try { look = stages.approved('look'); } catch { look = null; }
  const b = look?.body || {};
  const out = [];
  for (const f of Array.isArray(b.from) ? b.from : []) if (f?.ref) out.push(card({ id: `brand:${f.ref}`, source: 'brand', url: f.ref, title: `Where your look was found (${f.kind || 'file'})`, why: 'Your approved visual language came from here.' }, brandId));
  for (const r of Array.isArray(b.references) ? b.references : []) {
    const ref = typeof r === 'string' ? r : r?.ref || r?.url;
    if (ref) out.push(card({ id: `brand:${ref}`, source: 'brand', url: ref, title: 'A reference of your visual language', why: 'It is in your approved visual language.' }, brandId));
  }
  return out;
} });
registerSource('lens', { cards(brandId, { limit = 9 } = {}) {
  let list = [];
  try { list = lens.saveList({ limit, kind: 'all' }).newest_first || []; } catch { list = []; }
  return list.map(s => card({ id: `lens:${s.id}`, source: 'lens', url: s.url, credit: s.author || null, title: s.format || s.hook || `A ${s.platform || ''} save`.trim(),
    why: `Your team saved it${s.saved_at ? ` on ${String(s.saved_at).slice(0, 10)}` : ''}${s.hook ? `: "${s.hook}"` : ''}.` }, brandId));
} });
registerSource('ads', { cards(brandId, { limit = 9, q = '' } = {}) {
  let list = [];
  try { list = lens.adList({ q, limit }).strongest_first || []; } catch { list = []; }
  return list.map(a => card({ id: `ad:${a.id}`, source: 'ads', url: a.media, thumb: a.media, credit: a.brand || null, title: [a.brand, a.format].filter(Boolean).join(' · ') || 'A winning ad',
    why: a.why_it_won ? `It ran long: ${a.why_it_won}` : `A real ad that ran ${a.days_run ? `${a.days_run} days` : 'long'}.` }, brandId));
} });
registerSource('picked', { cards(brandId, { brief = null } = {}) {
  return all(`SELECT card_id, source, url, thumb, reason, verdict, MAX(at) AS at FROM reference_picks WHERE brand_id = ? AND verdict IN ('yes','more')
    AND (? IS NULL OR brief_id IS NULL OR brief_id != ?) GROUP BY card_id ORDER BY verdict = 'more' DESC, at DESC LIMIT 12`, brandId, brief, brief)
    .map(r => card({ id: r.card_id, source: r.source, url: r.url, thumb: r.thumb, title: r.source === 'pinterest' ? 'A Pinterest pin you picked' : 'A reference you picked before',
      why: r.reason ? `You picked it before: "${r.reason}"` : 'You picked it before.' }, brandId));
} });

// Up to `limit` cards for one question, taken in turn from each source, with no card said no to in this brand and
// none already answered in this set or brief.
export function candidates({ purpose = 'brief', brief = null, set_id = null, ask = '', q = '', sources: only = null, limit = 9 } = {}) {
  if (!PURPOSES.includes(purpose)) throw bad(`purpose: one of ${PURPOSES.join(', ')}.`);
  if (brief) briefs.get(brief);   // this brand's brief, or 404
  const n = Math.max(3, Math.min(18, Number(limit) || 9));
  const names = (Array.isArray(only) ? only : only ? String(only).split(',') : sources()).map(lower).filter(x => SOURCES.has(x));
  const no = new Set(all("SELECT card_id FROM reference_picks WHERE brand_id = ? AND verdict = 'no'", B()).map(r => r.card_id));
  const seen = new Set(all('SELECT card_id FROM reference_picks WHERE brand_id = ? AND ((? IS NOT NULL AND brief_id = ?) OR (? IS NOT NULL AND set_id = ?))', B(), brief, brief, set_id, set_id).map(r => r.card_id));
  const pools = names.map(name => { try { return SOURCES.get(name).cards(B(), { limit: n, q: str(q, 80), brief, purpose }) || []; } catch { return []; } });
  const out = [], have = new Set();
  for (let i = 0; out.length < n && pools.some(p => p.length); i++) {
    const c = pools[i % pools.length].shift();
    if (!c || !c.id || no.has(c.id) || seen.has(c.id) || have.has(c.id)) continue;
    have.add(c.id);
    out.push(c);
  }
  return { ask: str(ask, MAX.ask) || 'Which of these feels like the brand?', purpose, cards: out, sources: names, pinterest: { search: false, note: PINTEREST_NOTE },
    how: 'Show the cards; the person taps yes, no (a few words why), neither, or more like this. One question at a time.' };
}

// ---------------------------------------------------------------- picks
// One verdict on one card. A card not from a source (a pasted link) needs its url; a Pinterest link is checked by its
// shape only, never fetched.
export function recordPick({ purpose = 'brief', brief = null, set_id = null, card_id = null, source = null, url = null, thumb = null, verdict, reason = '', round = null, ask = '' } = {},
  userId = null, { said_in = 'api', said_by = null, request = null } = {}) {
  if (!PURPOSES.includes(purpose)) throw bad(`purpose: one of ${PURPOSES.join(', ')}.`);
  const v = lower(verdict);
  if (!VERDICTS.includes(v)) throw bad(`verdict: one of ${VERDICTS.join(', ')}.`);
  const where = ['page', 'chat', 'api'].includes(said_in) ? said_in : 'api';
  if (where !== 'page' && lower(said_by) !== 'person') throw bad('Only the person picks: pass their choice with said_by "person" (and their reason, when they gave one).', 403);
  let src = lower(source), link = str(url, MAX.url) || null, id = str(card_id, MAX.id);
  if (!src && isPinterest(link)) src = 'pinterest';
  if (src === 'pinterest') {
    if (!isPinterest(link)) throw bad('A Pinterest link is a pin (pinterest.com/pin/…), a board (pinterest.com/<name>/<board>) or a pin.it link.');
    thumb = null;   // never copied: shown with Pinterest's own embed
    id = id || `pinterest:${link}`;
  }
  if (!src) throw bad('source: where the card came from (or url: a Pinterest link the person pasted).');
  if (!id) throw bad('card_id: the id of the card (or url, for a pasted link).');
  if (link && !shown(link)) throw bad('url: an https link.');
  if (brief) briefs.get(brief);
  const why = str(reason, MAX.reason);
  const pickId = Number(run(`INSERT INTO reference_picks (brand_id, set_id, purpose, brief_id, card_id, source, url, thumb, verdict, reason, round, asked, user_id, said_in)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), set_id ? str(set_id, 80) : null, purpose, brief || null, id, src, link, shown(thumb), v, why || null,
  Number.isInteger(Number(round)) && round !== null ? Number(round) : null, str(ask, MAX.ask) || null, userId, where).lastInsertRowid);
  const lid = ledger.record({ userId }, { kind: 'change', action: 'reference_pick', subject: { type: 'reference', id: String(pickId) },
    payload: { purpose, brief, set_id, card: id, source: src, verdict: v, reason: why || null, said_in: where, request } });
  // A taste-game pick is one tap of many: the person's word is their yes or veto on the look version the game proposes
  // (lib/taste-play.js), so a pick is not a line of the decision log by itself. Its no or neither with a reason goes to
  // the taste log (kind reference_pick), the way every no with a reason does (VETTO.md §12); taste.record keeps its line
  // in the decision log. A brief's or an avatar's yes and no stay lines of the decision log, as below.
  if (purpose === 'taste') {
    if ((v === 'no' || v === 'neither') && why) taste.record({ kind: 'reference_pick', refId: pickId, verdict: 'no', reason: why, userId,
      what: `Taste game: ${str(card_id, 80) || id}`, words: why, said_in: where, request });
  } else if (v === 'yes' || v === 'no') decisions.record({ about: 'brief', kind: 'reference_pick', subject: { type: 'reference', id }, what: `${v === 'yes' ? 'Picked' : 'Not this'}: ${link || id}`.slice(0, 200),
    verdict: v, words: v === 'yes' ? why || null : null, reason: v === 'no' ? why : '', said_in: where, request, userId,
    origin: lid ? `learning_events:${lid}` : null, writtenBy: where === 'page' ? 'person' : 'agent', wordsBy: 'person' });
  const out = { pick: { id: pickId, purpose, brief, set_id, card_id: id, source: src, url: link, verdict: v, reason: why || null, embed: src === 'pinterest' ? 'pinterest' : null } };
  if (brief && v === 'yes') out.brief = briefs.addReference(brief, { ref: link || id, source: src, words: why || null, pick: pickId }, userId, { said_in: where, request });
  return out;
}

// A picture the person gives as a reference (a file from their machine): kept with the brand, then picked like any card
// (a yes, with their words), so it shows as a thumbnail where references show (the picker, the brief). Same rule as a pick:
// only the person's own, said_by "person".
export function addPicture(file, { purpose = 'brief', brief = null, reason = '', said_by = null } = {}, userId = null, ctx = {}) {
  if (!PURPOSES.includes(purpose)) throw bad(`purpose: one of ${PURPOSES.join(', ')}.`);
  if (lower(said_by) !== 'person') throw bad('Only the person picks: pass their picture with said_by "person" (and their words, when they gave some).', 403);
  if (brief) briefs.get(brief);
  const pic = pictures.savePicture(file, 'rf');
  try {
    const out = recordPick({ purpose, brief, card_id: `upload:${pic.file}`, source: 'upload', url: pic.url, thumb: pic.url, verdict: 'yes', reason }, userId, { ...ctx, said_in: 'chat', said_by: 'person' });
    return { ...out, picture: { url: pic.url, name: pic.name, bytes: pic.bytes } };
  } catch (e) { fs.rmSync(pictures.picturePath(pic.file) || '', { force: true }); throw e; }
}

// The picks of a brief or a set, newest first (or the brand's, without one).
export function picks({ brief = null, set_id = null, purpose = null, limit = 50 } = {}) {
  const n = Math.max(1, Math.min(200, Number(limit) || 50));
  const rows = all(`SELECT * FROM reference_picks WHERE brand_id = ? AND (? IS NULL OR brief_id = ?) AND (? IS NULL OR set_id = ?) AND (? IS NULL OR purpose = ?) ORDER BY id DESC LIMIT ?`,
    B(), brief, brief, set_id, set_id, purpose, purpose, n);
  return rows.map(p => ({ id: p.id, purpose: p.purpose, brief: p.brief_id, set_id: p.set_id, card_id: p.card_id, source: p.source, url: p.url, thumb: p.thumb, verdict: p.verdict,
    reason: p.reason, round: p.round, asked: p.asked, by: p.user_id ? one('SELECT name FROM users WHERE id = ?', p.user_id)?.name || null : null, at: p.at,
    embed: p.source === 'pinterest' ? 'pinterest' : null }));
}
