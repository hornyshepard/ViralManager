// The Ads library (routes/library.js): the winning ads of lib/winning.js to browse, and to use for a content unit.
// - browse: the examples that match the filters and the search, strongest first (winning.strength);
// - patterns: what the examples have in common (their Spyglass category) and what each brand repeats, each with its examples;
// - pins: an example a person chose for a content unit. The unit's ad suggestions (lib/ads.js) build on its pinned examples
//   first. A copy of the example is kept with the pin, so it still shows, and still grounds, after the library changes;
// - imports: an upload of a Spyglass export from the page, checked and merged as the script does, and what it changed.
// The examples teach a mechanism only: never their words, footage, people, music or brand.
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as winning from './winning.js';

db.exec(`CREATE TABLE IF NOT EXISTS library_pins (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, example_id TEXT NOT NULL, example TEXT NOT NULL,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (radar_item_id, example_id)
);
CREATE TABLE IF NOT EXISTS library_imports (
  id INTEGER PRIMARY KEY, file TEXT, replace INTEGER NOT NULL DEFAULT 0, report TEXT NOT NULL,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

export const CHANNEL_NAMES = { META_AD: 'Meta ad', TIKTOK: 'TikTok', INSTAGRAM: 'Instagram' };
export const FORMAT_NAMES = { VIDEO: 'Video', IMAGE: 'Image', CAROUSEL: 'Carousel' };
export const channelName = c => CHANNEL_NAMES[c] || c || 'Unknown channel';
export const formatName = f => FORMAT_NAMES[f] || (f ? f.charAt(0) + f.slice(1).toLowerCase() : 'Unknown format');

// How each Spyglass category works, in one line, with the brand's rule where one applies. A category not listed shows none.
export const PATTERN_NOTES = {
  'Day in the life': 'A moment from the viewer\'s own day: they see themselves before they see the brand.',
  Announcement: 'Something new or changed, said plainly: the news is the reason to stop.',
  get Testimonial() { return `Someone like the viewer says it worked for them. For ${brandCtx().core.name}: real people by default. An AI customer or a made-up review can mislead viewers: check before you use it, the team decides.`; },
  Skit: 'A short scene with a turn: the product ends the joke.',
  Storytime: 'A story told in the first person: people stay to hear how it ends.',
  get 'Discount or Offer'() { return `The deal up front, for people who already know the product. For ${brandCtx().core.name}: only the sign-up voucher in the Offer section.`; },
  Explainer: 'How it works, step by step: it answers "how?" before anyone asks.',
  'Text Overlay': 'One line of text over simple footage: read in a second, with the sound off.',
  Reply: 'An answer to a comment or a question: it feels like a conversation, not an ad.',
  Question: 'It opens with a question the viewer answers in their head.',
  Meme: 'A meme people already know, with the brand\'s turn: the format needs no explaining.',
  Tutorial: 'It teaches one thing the viewer can use: the lesson earns the attention.',
};

export const byStrength = (a, b) => winning.strength(b) - winning.strength(a) || a.id.localeCompare(b.id);

// [value, count] pairs, most common first.
function tally(items, f) {
  const m = new Map();
  for (const x of items) for (const v of [].concat(f(x) ?? []).filter(Boolean)) m.set(v, (m.get(v) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

// What the filters can be set to. Funnel stages only when the export has them.
export function facets(lib) {
  const items = lib?.items || [];
  return { channels: tally(items, x => x.channel), patterns: tally(items, x => x.categories), formats: tally(items, x => x.format), funnels: tally(items, x => x.funnel) };
}

// The filters from a query string: a value the library does not have is no filter.
export function filtersOf(query = {}, f = facets(null)) {
  const pick = (v, list) => (list.some(([k]) => k === v) ? v : '');
  return { channel: pick(String(query.channel ?? ''), f.channels), pattern: pick(String(query.pattern ?? ''), f.patterns),
    format: pick(String(query.format ?? ''), f.formats), funnel: pick(String(query.funnel ?? ''), f.funnels),
    q: String(typeof query.q === 'string' ? query.q : '').replace(/\s+/g, ' ').trim().slice(0, 120) };
}

// Lower case, without accents, so "cafe" finds "café".
const fold = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const searchText = x => fold([x.brand, x.title, x.hook, x.categories.join(' '), x.query, x.why_winner, x.mechanism, x.format, formatName(x.format),
  x.channel, channelName(x.channel), x.funnel].filter(Boolean).join(' '));

// The examples that match every filter and every word of the search, strongest first.
export function browse(lib, f = {}) {
  const terms = fold(f.q).split(/\s+/).filter(Boolean);
  return (lib?.items || []).filter(x => (!f.channel || x.channel === f.channel) && (!f.pattern || x.categories.includes(f.pattern))
    && (!f.format || x.format === f.format) && (!f.funnel || x.funnel === f.funnel)
    && (!terms.length || terms.every(t => searchText(x).includes(t)))).sort(byStrength);
}

// The patterns, each with its examples, strongest first: the categories the examples share, then what each brand repeats
// across its ads (Spyglass counts them over its own window, not only the ads in this library).
export function patterns(lib) {
  const items = [...(lib?.items || [])].sort(byStrength);
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  return {
    categories: facets(lib).patterns.map(([name, n]) => ({ name, n, note: PATTERN_NOTES[name] || '', examples: items.filter(x => x.categories.includes(name)) })),
    brands: (lib?.patterns || []).map(p => ({ ...p, examples: items.filter(x => same(x.brand, p.brand)) })),
  };
}

// How old the library is. A person refreshes it about weekly: older than a week is due, older than a month is stale.
export const DUE_DAYS = 7;
export const STALE_DAYS = 30;
export function freshness(lib, now = Date.now()) {
  const at = Date.parse(lib?.collected_at || '');
  if (Number.isNaN(at)) return null;
  const days = Math.max(0, Math.floor((now - at) / 864e5));
  const level = days <= DUE_DAYS ? 'ok' : days <= STALE_DAYS ? 'warn' : 'bad';
  return { days, level, age: days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`,
    label: level === 'ok' ? 'Fresh' : level === 'warn' ? 'Due for a refresh' : 'Stale' };
}

// ---------------------------------------------------------------- pins
// "#12 Calm Flex Walk": how the pages name a unit.
export function unitName(radarId) {
  const i = one('SELECT id, author_name, analysis FROM radar_items WHERE id = ? AND brand_id = ?', Number(radarId), B());
  return i ? `#${i.id} ${json(i.analysis, null)?.format_name || i.author_name || 'Radar save'}` : null;
}

// Pins an example of the library to a unit. False when it was already pinned.
export function pin(radarId, exampleId, { lib = winning.load(), userId = null } = {}) {
  const item = one('SELECT id FROM radar_items WHERE id = ? AND brand_id = ?', Number(radarId), B());
  if (!item) throw new Error('This content unit does not exist.');
  const x = (lib?.items || []).find(w => w.id === String(exampleId));
  if (!x) throw new Error('This example is not in the library any more. Reload the page.');
  return Number(run(`INSERT INTO library_pins (brand_id, radar_item_id, example_id, example, created_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (radar_item_id, example_id) DO NOTHING`, B(), item.id, x.id, JSON.stringify(x), userId).changes) > 0;
}

export const unpin = (radarId, exampleId) =>
  Number(run('DELETE FROM library_pins WHERE radar_item_id = ? AND example_id = ? AND brand_id = ?', Number(radarId), String(exampleId), B()).changes) > 0;

// A unit's pins, oldest first, each with the library's current record, or the copy kept with the pin when the library lost it.
export function pins(radarId, lib = winning.load()) {
  const byId = new Map((lib?.items || []).map(x => [x.id, x]));
  return all('SELECT * FROM library_pins WHERE radar_item_id = ? AND brand_id = ? ORDER BY id', Number(radarId), B()).map(p => {
    const now = byId.get(p.example_id);
    return { id: p.id, example_id: p.example_id, created_at: p.created_at, inLibrary: Boolean(now), example: now || json(p.example, null) };
  }).filter(p => p.example);
}

// For the cards: example id → the ids of the units it is pinned to. A deleted Radar save's pins do not count.
export function pinMap() {
  const m = new Map();
  for (const r of all('SELECT p.example_id, p.radar_item_id FROM library_pins p JOIN radar_items r ON r.id = p.radar_item_id AND r.brand_id = p.brand_id WHERE p.brand_id = ?', B())) {
    if (!m.has(r.example_id)) m.set(r.example_id, new Set());
    m.get(r.example_id).add(r.radar_item_id);
  }
  return m;
}

// The examples that ground a unit's ad suggestions: the pinned ones first (a person chose them), then the ones that fit
// best (`found`, from winning.forUnit), up to `limit`. The brands' patterns follow the same order. A pinned example is
// marked `pinned`, so the ads prompt asks for at least one ad on it (claude.js winningLine).
export function withPins(lib, radarId, found, limit) {
  const pinned = pins(radarId, lib).map(p => ({ ...p.example, pinned: true })).slice(0, limit);
  if (!pinned.length) return found;
  const ids = new Set(pinned.map(x => x.id));
  const items = [...pinned, ...found.items.filter(x => !ids.has(x.id))].slice(0, limit);
  const rank = new Map();
  for (const x of items) if (!rank.has(x.brand.toLowerCase())) rank.set(x.brand.toLowerCase(), rank.size);
  const at = p => rank.get(p.brand.toLowerCase()) ?? rank.size;
  return { items, patterns: [...(lib?.patterns || [])].sort((a, b) => at(a) - at(b)).slice(0, 4) };
}

// ---------------------------------------------------------------- imports
const label = x => [x.brand, x.title || x.hook].filter(Boolean).join(' · ').slice(0, 160);

// An upload from the page: read as JSON, then checked and merged by winning.importExport, the same as the script.
// What it changed is kept, with the ads' names, so the page can list them.
export function importUpload(buf, { name = '', replace = false, userId = null } = {}) {
  let raw;
  try { raw = JSON.parse(String(buf ?? '').replace(/^﻿/, '')); } catch (e) { throw new Error(`This file is not valid JSON: ${e.message}`); }
  const r = winning.importExport(raw, { replace });
  const byId = new Map(r.lib.items.map(x => [x.id, x]));
  const named = ids => ids.slice(0, 200).map(id => ({ id, label: label(byId.get(id) || { brand: id }) }));
  const oldById = new Map(r.before.items.map(x => [x.id, x]));
  const report = {
    given: r.given, valid: r.valid, patterns: r.patterns, before: r.before.items.length, after: r.lib.items.length, collected_at: r.lib.collected_at,
    added: named(r.changes.added), updated: named(r.changes.updated), unchanged: r.changes.unchanged.length, kept: r.changes.kept.length,
    removed: r.changes.removed.slice(0, 200).map(id => ({ id, label: label(oldById.get(id) || { brand: id }) })),
  };
  const id = Number(run('INSERT INTO library_imports (file, replace, report, created_by) VALUES (?, ?, ?, ?)',
    String(name).slice(0, 200), replace ? 1 : 0, JSON.stringify(report), userId).lastInsertRowid);
  return { id, ...report };
}

// "Read 5 ads: 1 added, 2 updated, 2 unchanged. The library now has 38."
export function importSummary(r) {
  const dropped = r.given - r.valid;
  return [`Read ${r.given} ad${r.given === 1 ? '' : 's'}: ${r.added.length} added, ${r.updated.length} updated, ${r.unchanged} unchanged`,
    r.kept ? `, ${r.kept} others kept` : '', r.removed.length ? `, ${r.removed.length} removed` : '', '.',
    dropped ? ` ${dropped} left out: no id, or no title or hook.` : '', ` The library now has ${r.after}.`].join('');
}

export function lastImport() {
  const r = one('SELECT i.*, u.name FROM library_imports i LEFT JOIN users u ON u.id = i.created_by ORDER BY i.id DESC LIMIT 1');
  return r ? { ...r, report: json(r.report, null) } : null;
}
