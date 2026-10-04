// The library of winning ads (system/CONTENT-BRAIN.md, phase 4): real ads that ran long or reached many people, from
// Spyglass, the ad corpus the team reads through Claude Code (an MCP server the engine cannot call yet). A person refreshes
// the cached copy by hand, about weekly, with `npm run ads:library -- import <export.json>` or the upload on the Ads library
// page (/library, lib/library.js). It lives in the data folder
// and never goes into git. Ad suggestions (lib/ads.js) take the strongest examples that fit a content unit, learn their
// mechanism and cite them. This module has no database, so the script can run while the app does.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

export const LIBRARY_FILE = path.resolve(process.env.ENGINE_WINNING_ADS || path.join(DATA_DIR, 'winning-ads.json'));
export const CHANNELS = ['META_AD', 'TIKTOK', 'INSTAGRAM'];
export const FUNNELS = ['TOFU', 'MOFU', 'BOFU'];
export const EMPTY = Object.freeze({ source: '', collected_at: null, note: '', queries: [], items: [], patterns: [] });

const s = (v, n) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, n);
const link = v => (/^https?:\/\/[^\s"'<>]+$/i.test(s(v, 2000)) ? s(v, 2000) : '');
const isoOrNull = v => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

// "Top 3%" → 3 (lower is better). Null when the reach is unknown.
export const percentile = v => { const m = /(\d+(?:\.\d+)?)\s*%/.exec(String(v ?? '')); return m ? Number(m[1]) : null; };
// "572K views" → 572000, "2M views" → 2000000. Null when unknown.
export function viewCount(v) {
  const m = /(\d+(?:[.,]\d+)?)\s*([kmb])?/i.exec(String(v ?? ''));
  return m ? Math.round(Number(m[1].replace(',', '.')) * ({ k: 1e3, m: 1e6, b: 1e9 }[String(m[2] || '').toLowerCase()] || 1)) : null;
}
// How strong the proof is. For a paid ad, how long it ran is the main signal (log), then its reach percentile; for an
// organic post, its views (log). One that still runs counts a little more.
export function strength(x) {
  const pct = percentile(x.impressions);
  const views = viewCount(x.views);
  return (x.days_run === null || x.days_run === undefined ? 0 : Math.log1p(Math.max(0, Number(x.days_run) || 0)))
    + (pct === null ? 0 : Math.max(0, 100 - pct) / 40) + (views ? 0.8 * Math.log10(views) : 0) + (x.active ? 0.5 : 0);
}
export const proofText = x => [x.days_run !== null && x.days_run !== undefined && `ran ${x.days_run} days`,
  x.impressions && `impressions ${x.impressions}`, x.views, x.active && 'still running'].filter(Boolean).join(', ');

// One example as the library keeps it. Anything without an id or words to learn from is dropped.
export function cleanItem(x) {
  if (!x || typeof x !== 'object') return null;
  const id = s(x.id, 120);
  if (!/^[\w:.-]+$/.test(id)) return null;
  const days = Number(x.days_run);
  const item = {
    id, brand: s(x.brand, 80), channel: s(x.channel, 20).toUpperCase(), format: s(x.format, 20).toUpperCase(),
    categories: [...new Set((Array.isArray(x.categories) ? x.categories : []).map(c => s(c, 60)).filter(Boolean))].slice(0, 8),
    title: s(x.title, 300), hook: s(x.hook, 300) || null,
    days_run: x.days_run !== null && x.days_run !== undefined && x.days_run !== '' && Number.isFinite(days) && days >= 0 ? Math.round(days) : null,
    impressions: s(x.impressions, 40) || null, views: s(x.views, 40) || null, active: x.active === true, start: /^\d{4}-\d{2}-\d{2}$/.test(String(x.start)) ? String(x.start) : null,
    query: s(x.query, 200), why_winner: s(x.why_winner, 300), thumbnail_url: link(x.thumbnail_url), media_url: link(x.media_url),
    // Optional: the funnel stage and the mechanism in one line, when whoever collected the ad wrote them.
    funnel: FUNNELS.find(f => f === s(x.funnel ?? x.funnel_stage, 10).toUpperCase()) || null, mechanism: s(x.mechanism, 300) || null,
  };
  if (!item.why_winner) item.why_winner = proofText(item);
  return item.title || item.hook ? item : null;
}

// A brand's most common hooks, ad angles or personas across its ads.
export function cleanPattern(p) {
  if (!p || typeof p !== 'object' || !s(p.brand, 80)) return null;
  const groups = (Array.isArray(p.groups) ? p.groups : []).map(g => ({ name: s(g?.name, 120), count: Math.max(0, Math.round(Number(g?.count) || 0)) }))
    .filter(g => g.name).sort((a, b) => b.count - a.count).slice(0, 8);
  const days = Math.round(Number(p.window_days));
  return groups.length ? { brand: s(p.brand, 80), type: s(p.type, 30).toUpperCase() || 'HOOK', window_days: days > 0 ? days : null, groups } : null;
}

// An export (the library's shape, { items } or a bare list) checked and merged into `base`. The same ad (by its media link,
// else its id) is kept once: the stronger record wins, and the newer one on a tie. A brand's pattern of one type is replaced.
export function normalize(raw, base = null) {
  const src = Array.isArray(raw) ? { items: raw } : raw && typeof raw === 'object' ? raw : {};
  const keep = (map, key, x) => { const old = map.get(key); if (!old || strength(x) >= strength(old)) map.set(key, x); };
  const byMedia = new Map();
  for (const x of [...(base?.items || []), ...(Array.isArray(src.items) ? src.items : [])].map(cleanItem).filter(Boolean)) keep(byMedia, x.media_url || x.id, x);
  const byId = new Map();
  for (const x of byMedia.values()) keep(byId, x.id, x);
  const patterns = new Map();
  for (const p of [...(base?.patterns || []), ...(Array.isArray(src.patterns) ? src.patterns : [])].map(cleanPattern).filter(Boolean)) {
    patterns.set(`${p.brand.toLowerCase()}|${p.type}`, p);
  }
  const dates = [base?.collected_at, src.collected_at].map(isoOrNull).filter(Boolean).sort();
  const queries = [...new Set([...(base?.queries || []), ...(Array.isArray(src.queries) ? src.queries : [])].map(q => s(typeof q === 'object' ? q?.query : q, 200)).filter(Boolean))];
  return {
    source: s(src.source, 80) || base?.source || 'Spyglass', collected_at: dates.pop() || null, note: s(src.note, 600) || base?.note || '', queries,
    items: [...byId.values()].sort((a, b) => strength(b) - strength(a) || a.id.localeCompare(b.id)), patterns: [...patterns.values()],
  };
}

// The cached library, read again only when the file changes. A missing file is an empty library; a broken one says why.
let cache = null;
export function load(file = LIBRARY_FILE) {
  try {
    if (!fs.existsSync(file)) return EMPTY;
    const m = fs.statSync(file).mtimeMs;
    if (cache?.file !== file || cache.m !== m) cache = { file, m, lib: normalize(JSON.parse(fs.readFileSync(file, 'utf8'))) };
    return cache.lib;
  } catch (e) {
    return { ...EMPTY, error: `The winning-ads library could not be read: ${e.message}` };
  }
}

export function save(lib, file = LIBRARY_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(lib, null, 2)}\n`);
  fs.renameSync(tmp, file);
  cache = null;
}

// What an import did to the ads it brought: added, updated or unchanged, each matched to the old library by its id, else its
// media link. The other ads are kept, or removed when the import replaced the library. Lists of ids.
export function changes(before, after, brought = after.items) {
  const ids = new Set(brought.map(x => x.id));
  const media = new Set(brought.map(x => x.media_url).filter(Boolean));
  const byId = new Map(before.items.map(x => [x.id, x]));
  const byMedia = new Map(before.items.filter(x => x.media_url).map(x => [x.media_url, x]));
  const out = { added: [], updated: [], unchanged: [], kept: [], removed: [] };
  const seen = new Set();
  for (const x of after.items) {
    const old = byId.get(x.id) || (x.media_url && byMedia.get(x.media_url)) || null;
    if (old) seen.add(old.id);
    const list = !ids.has(x.id) && !media.has(x.media_url) ? out.kept : !old ? out.added : JSON.stringify(old) === JSON.stringify(x) ? out.unchanged : out.updated;
    list.push(x.id);
  }
  out.removed = before.items.filter(x => !seen.has(x.id)).map(x => x.id);
  return out;
}

// An export checked, merged into the library file (or replacing it) and saved: `npm run ads:library -- import` and the
// Ads library page (lib/library.js) both import through here. A file with no valid ad or pattern changes nothing. A broken
// library on disk is only overwritten by a replace (the error has code BROKEN).
export function importExport(raw, { replace = false, file = LIBRARY_FILE } = {}) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
  const items = list.map(cleanItem).filter(Boolean);
  const patterns = (Array.isArray(raw?.patterns) ? raw.patterns : []).map(cleanPattern).filter(Boolean);
  if (!items.length && !patterns.length) {
    throw new Error(list.length ? `None of the ${list.length} ads in this file can be used: each needs an id, and a title or a hook.`
      : 'This file holds no ads: an export is { "items": [...] } or a list of ads.');
  }
  const old = load(file);
  if (old.error && !replace) throw Object.assign(new Error(old.error), { code: 'BROKEN' });
  const before = old.error ? EMPTY : old;
  const lib = normalize(raw, replace ? EMPTY : before);
  save(lib, file);
  return { lib, before, given: list.length, valid: items.length, patterns: patterns.length, changes: changes(before, lib, items) };
}

// Counts for the page and the script.
export function status(lib = load()) {
  const count = (key, list = lib.items) => {
    const out = {};
    for (const x of list) for (const v of [].concat(x[key] ?? []).filter(Boolean)) out[v] = (out[v] || 0) + 1;
    return Object.entries(out).sort((a, b) => b[1] - a[1]);
  };
  return { count: lib.items.length, source: lib.source, collected_at: lib.collected_at, error: lib.error || null,
    brands: count('brand'), channels: count('channel'), categories: count('categories'), patterns: lib.patterns.length };
}

// Words cut to their first 6 letters, so "deliver" meets "delivery" and "order" meets "ordering".
const STOP = new Set('the and for with that this you are not but our your from what when how who why can will was were has have its into than then them they their there here about more most also only just very me my one get got out all'.split(' '));
export const words = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/)
  .filter(w => w.length > 2 && !STOP.has(w)).map(w => w.slice(0, 6));

// The examples that fit a unit best: the overlap of the unit's words with each ad's title, hook, categories and the search
// that found it (rarer words count more), plus the strength of its proof. At most `perBrand` per brand, so one brand's
// long-running ads do not fill the list. The brands' patterns come with them, those of the brands picked first.
export function forUnit(lib, query, { limit = 12, perBrand = 3 } = {}) {
  const items = lib?.items || [];
  if (!items.length) return { items: [], patterns: [] };
  const q = new Set(words(query));
  const docs = items.map(x => new Set(words([x.title, x.hook, x.categories.join(' '), x.query, x.format].join(' '))));
  const df = new Map();
  for (const d of docs) for (const w of d) df.set(w, (df.get(w) || 0) + 1);
  const scored = items.map((x, i) => {
    let rel = 0;
    for (const w of docs[i]) if (q.has(w)) rel += Math.log(1 + items.length / df.get(w));
    return { x, score: rel + 0.6 * strength(x) };
  }).sort((a, b) => b.score - a.score || a.x.id.localeCompare(b.x.id));
  const picked = [];
  const per = new Map();
  for (const { x } of scored) {
    const k = x.brand.toLowerCase();
    if ((per.get(k) || 0) >= perBrand) continue;
    per.set(k, (per.get(k) || 0) + 1);
    picked.push(x);
    if (picked.length >= limit) break;
  }
  // What the picked brands repeat first, then what the rest of the market repeats: few, so they all fit.
  const brands = new Set(picked.map(x => x.brand.toLowerCase()));
  const mine = p => (brands.has(p.brand.toLowerCase()) ? 0 : 1);
  return { items: picked, patterns: [...(lib.patterns || [])].sort((a, b) => mine(a) - mine(b)).slice(0, 4) };
}
