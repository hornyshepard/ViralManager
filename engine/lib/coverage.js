// Coverage (Signal → Coverage, 9 Dec 2026; PR 3 of research/strategy-next/PLAN.md). What the press and the web wrote
// about the brand, collected once a day from free sources only (research/strategy-next/pr-coverage.md §2):
//   gdelt        GDELT DOC 2.0, mode artlist: online news in 65 languages, no key, 250 items a call, one call every 5 s
//   google_news  Google News RSS search (when:7d): no key, undocumented by Google, so it may stop without notice
//   rss          the alert feeds the person gives (Google Alerts, Talkwalker Alerts: their RSS or Atom link)
//   hand         a link the person pastes: the journalists' articles, Instagram, TikTok, print, what no source searches
// Every item is kept once per brand (its canonical URL, then its title at its outlet, since Google News hides the URL),
// and goes through the brand-name gate: an item whose title or snippet names the brand is a mention; one a source
// matched but whose text we have does not name the brand waits for the person's yes ("unsure"). Nothing is paid and no
// model is called: pull-through against the key messages (lib/outreach.js) is PR 4, behind the money gate.
// Share of voice: on each collect, the same search for each competitor the person names; ours ÷ ours plus theirs.
import { db, one, all, run, today } from './db.js';
import { B } from './brand-context.js';
import './outreach.js';   // outreach_lists: an open list turns the daily collect on

db.exec(`CREATE TABLE IF NOT EXISTS coverage_items (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), url TEXT NOT NULL, canonical TEXT NOT NULL,
  title TEXT, title_key TEXT, outlet TEXT, published_on TEXT, source TEXT NOT NULL, gate TEXT NOT NULL DEFAULT 'named',
  checked TEXT, note TEXT, list_id INTEGER, created_by INTEGER, found_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS coverage_items_canonical ON coverage_items (brand_id, canonical)');
db.exec(`CREATE TABLE IF NOT EXISTS coverage_counts (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), day TEXT NOT NULL, term TEXT NOT NULL,
  ours INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0)`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS coverage_counts_day ON coverage_counts (brand_id, day, term)');

// Each mention × key message, scored by lib/coverage-score.js (pull-through, paid); here so the goal metrics can read it
// without importing the paid side (lib/spend.js imports what reads the goals).
db.exec(`CREATE TABLE IF NOT EXISTS coverage_scores (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), item_id INTEGER NOT NULL, run_id INTEGER,
  message TEXT NOT NULL, main INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL, kind TEXT NOT NULL, quote TEXT,
  found TEXT, checked_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS coverage_scores_pair ON coverage_scores (brand_id, item_id, message)');

export const SOURCES = { gdelt: 'GDELT news', google_news: 'Google News', rss: 'Alert feed', hand: 'Pasted' };
export const NOT_SEARCHED = 'Instagram and TikTok mentions, paywalled print and broadcast are not searched: paste them by hand.';
const MAX_TERMS = 3, MAX_COMPETITORS = 4, MAX_FEEDS = 5;
const GDELT_GAP_MS = 5500;   // GDELT asks for one call every 5 seconds
const GDELT_RETRY_MS = 8000; // after a 429, one more try once its window has passed

const fail = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const parse = (v, d) => { try { return JSON.parse(v) ?? d; } catch { return d; } };
const sget = (k, brandId) => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', brandId, k)?.value ?? null;
const sset = (k, v, brandId) => run('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value', brandId, k, v);
const brandName = brandId => one('SELECT name FROM brands WHERE id = ?', brandId)?.name || '';

// ---- the words searched, the competitors and the feeds (brand_settings coverage_settings) ----

const listOf = (v, max, field, each) => {
  const arr = (Array.isArray(v) ? v : String(v ?? '').split('\n')).map(x => text(x, 200)).filter(Boolean);
  if (arr.length > max) fail(`${field}: at most ${max}.`);
  return [...new Set(arr.map(each))];
};
function term(t) {
  if (t.length < 2 || t.length > 60) fail(`terms: "${t}" should be 2 to 60 characters, a name as people write it.`);
  return t.replace(/"/g, '');
}
// A feed the person gives: https, a public host (not this machine nor a private network).
export function feedUrl(u) {
  let url;
  try { url = new URL(u); } catch { fail(`feeds: "${u}" is not a link.`); }
  const h = url.hostname.toLowerCase();
  if (url.protocol !== 'https:') fail('feeds: an https link, the RSS link of a Google or Talkwalker alert.');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || /^(\d+\.){3}\d+$/.test(h) || h.includes(':')) fail(`feeds: ${h} is not a public feed host.`);
  return url.toString();
}

export function settings(brandId = B()) {
  const s = parse(sget('coverage_settings', brandId), {});
  const name = brandName(brandId);
  return { on: Boolean(s.on), terms: s.terms?.length ? s.terms : name ? [name] : [], competitors: s.competitors || [], feeds: s.feeds || [],
    last_run: sget('coverage_last_run', brandId), last_error: sget('coverage_last_error', brandId), last_calls: parse(sget('coverage_last_calls', brandId), []),
    share_sources: parse(sget('coverage_share_sources', brandId), ['gdelt', 'google_news']) };
}
// { on?, terms?, competitors?, feeds? }: what is not sent stays.
export function saveSettings(b = {}, brandId = B()) {
  const s = parse(sget('coverage_settings', brandId), {});
  if (b.on !== undefined) s.on = b.on === true || b.on === 'true' || b.on === '1' || b.on === 'on';
  if (b.terms !== undefined) s.terms = listOf(b.terms, MAX_TERMS, 'terms', term);
  if (b.competitors !== undefined) s.competitors = listOf(b.competitors, MAX_COMPETITORS, 'competitors', term);
  if (b.feeds !== undefined) s.feeds = listOf(b.feeds, MAX_FEEDS, 'feeds', feedUrl);
  sset('coverage_settings', JSON.stringify(s), brandId);
  return settings(brandId);
}
// Collected each day while it is on, or while the brand has an open outreach list (the push it measures).
export function due(brandId = B()) {
  const s = settings(brandId);
  if (!s.terms.length) return false;
  return s.on || Boolean(one('SELECT 1 FROM outreach_lists WHERE brand_id = ? AND archived_at IS NULL LIMIT 1', brandId));
}

// ---- reading the sources ----

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));
const strip = s => decode(decode(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1] : ''; };
const attr = (xml, name, a) => { const m = xml.match(new RegExp(`<${name}\\s[^>]*${a}="([^"]*)"`, 'i')); return m ? decode(m[1]) : ''; };
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const isoDay = d => { const t = new Date(d); return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10); };

// Google Alerts wraps each link in google.com/url?url=…; the article's own link is kept.
function unwrap(u) {
  try {
    const url = new URL(u);
    if (/(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.pathname === '/url') return url.searchParams.get('url') || url.searchParams.get('q') || u;
  } catch { /* not a link */ }
  return u;
}
// The URL that names the article once: no tracking, no fragment, no trailing slash, no www, no mobile host.
export function canonical(u) {
  try {
    const url = new URL(unwrap(u));
    url.hash = '';
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|ref$|ocid$|cmpid$|oc$)/i.test(k)) url.searchParams.delete(k);
    const h = url.hostname.toLowerCase().replace(/^(www|m|amp|mobile)\./, '');
    const p = url.pathname.replace(/\/amp\/?$/, '/').replace(/\/+$/, '') || '';
    return `${h}${p}${url.search}`;
  } catch { return String(u).trim().toLowerCase(); }
}
const titleKey = (t, outlet) => `${String(outlet || '').toLowerCase()}|${String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;

// RSS 2.0 <item> and Atom <entry>, the two shapes alert feeds and Google News send.
export function parseFeed(xml, source) {
  const out = [];
  for (const m of String(xml).matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)) {
    const x = m[0];
    const link = (attr(x, 'link', 'href') || strip(tag(x, 'link'))).trim();
    if (!link) continue;
    let title = strip(tag(x, 'title'));
    const sourceName = strip(tag(x, 'source'));
    const sourceUrl = attr(x, 'source', 'url');
    // Google News titles end in " - Outlet"
    if (sourceName && title.endsWith(` - ${sourceName}`)) title = title.slice(0, -(sourceName.length + 3));
    out.push({ url: unwrap(link), title, snippet: strip(tag(x, 'description') || tag(x, 'summary') || tag(x, 'content')).slice(0, 400),
      outlet: sourceUrl ? host(sourceUrl) : sourceName || host(unwrap(link)), outlet_name: sourceName || null,
      published_on: isoDay(strip(tag(x, 'pubDate') || tag(x, 'published') || tag(x, 'updated'))), source });
  }
  return out;
}
// GDELT DOC 2.0 artlist: { articles: [{ url, title, seendate: "20261208T120000Z", domain, language }] }
export function parseGdelt(json) {
  const arts = (typeof json === 'string' ? parse(json, {}) : json)?.articles || [];
  return arts.filter(a => a?.url).map(a => ({ url: a.url, title: text(a.title, 300), snippet: '', outlet: a.domain || host(a.url),
    published_on: /^\d{8}/.test(a.seendate || '') ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}` : null, source: 'gdelt' }));
}

const q = terms => terms.map(t => `"${t}"`).join(' OR ');
export const gdeltUrl = terms => `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(terms.length > 1 ? `(${q(terms)})` : q(terms))}&mode=artlist&format=json&timespan=7d&maxrecords=250&sort=datedesc`;
export const newsUrl = terms => `https://news.google.com/rss/search?q=${encodeURIComponent(`${q(terms)} when:7d`)}&hl=en-US&gl=US&ceid=US:en`;

// The gate: the item's own words name the brand (a whole word, any case).
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const names = (item, terms) => terms.some(t => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(t)}($|[^\\p{L}\\p{N}])`, 'iu').test(`${item.title} ${item.snippet || ''}`));

async function get(url, fetchFn, kind) {
  const r = await fetchFn(url, { headers: { 'user-agent': 'Vetto coverage (+https://vetto.world)', accept: kind === 'json' ? 'application/json' : 'application/rss+xml, application/atom+xml, text/xml' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${host(url)} answered ${r.status}`);
  return kind === 'json' ? r.json().catch(() => { throw new Error(`${host(url)} sent no JSON (it may be asking to slow down)`); }) : r.text();
}

// Keep an item once. Returns 'new', 'seen' (already there) or 'off' (gated out).
function keep(item, terms, brandId, { listId = null, userId = null, hand = false } = {}) {
  const canon = canonical(item.url);
  const tk = item.title ? titleKey(item.title, item.outlet) : null;
  if (one('SELECT 1 FROM coverage_items WHERE brand_id = ? AND canonical = ?', brandId, canon)) return 'seen';
  if (tk && one('SELECT 1 FROM coverage_items WHERE brand_id = ? AND title_key = ?', brandId, tk)) return 'seen';
  const gate = hand || names(item, terms) ? 'named' : 'unsure';
  run(`INSERT INTO coverage_items (brand_id, url, canonical, title, title_key, outlet, published_on, source, gate, checked, note, list_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, brandId, unwrap(item.url), canon, item.title || null, tk, item.outlet || null,
  item.published_on || null, item.source, gate, hand ? 'yes' : null, item.note || null, listId, userId);
  return 'new';
}
const openList = brandId => one('SELECT id FROM outreach_lists WHERE brand_id = ? AND archived_at IS NULL ORDER BY id DESC LIMIT 1', brandId)?.id ?? null;

// One collect: our terms from every source, then each competitor's count for share of voice. Free; fetchFn and
// sleep are the tests' stand-ins. One source failing does not stop the others; its error is kept on the run, and
// each call's time and answer too (coverage_last_calls), so the page says which source came back and how fast.
// GDELT answers 429 when its one-call-every-5-s limit is passed, which a shared address (a Cloudflare container) can
// hit with no call of ours before it: one more try after GDELT_RETRY_MS, then it is skipped for that name.
export async function collect({ now = new Date(), fetchFn = globalThis.fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), brandId = B() } = {}) {
  const s = settings(brandId);
  if (!s.terms.length) fail('No name to search for: give the brand\'s name as people write it.');
  const day = today(now);
  const listId = openList(brandId);
  const got = { new: 0, seen: 0, unsure: 0, sources: {}, errors: [], calls: [] };
  const take = (items, src) => {
    got.sources[src] = (got.sources[src] || 0) + items.length;
    for (const it of items) {
      const r = keep(it, s.terms, brandId, { listId });
      got[r] = (got[r] || 0) + 1;
    }
  };
  const ask = async (src, term, f) => {
    const t0 = Date.now();
    let tries = 0;
    for (;;) {
      tries += 1;
      try {
        const items = await f();
        got.calls.push({ source: src, term, ms: Date.now() - t0, items: items.length, tries });
        return items;
      } catch (e) {
        if (src === 'gdelt' && tries === 1 && /answered 429/.test(e.message)) { await sleep(GDELT_RETRY_MS); continue; }
        const why = `${String(e.message).slice(0, 160)}${e.cause?.code ? ` (${e.cause.code})` : ''}`;
        got.errors.push(`${SOURCES[src] || src}: ${why}`);
        got.calls.push({ source: src, term, ms: Date.now() - t0, error: why, tries });
        return null;
      }
    }
  };
  const gdelt = terms => ask('gdelt', terms[0], async () => parseGdelt(await get(gdeltUrl(terms), fetchFn, 'json')));
  const news = terms => ask('google_news', terms[0], async () => parseFeed(await get(newsUrl(terms), fetchFn, 'text'), 'google_news'));

  // share of voice: each name's items of the 7 days, per source, through the same gate for everyone: only items whose
  // title or snippet names it (a search for a short brand name also brings a newspaper column with the same words).
  // Only the sources that answered for every name are counted, so a GDELT refusal for one name cannot tilt the share.
  const sov = [];
  const tally = (term, ours, terms, g, n) => sov.push({ term, ours, by: {
    gdelt: g ? new Set(g.filter(i => names(i, terms)).map(i => canonical(i.url))).size : null,
    google_news: n ? new Set(n.filter(i => names(i, terms)).map(i => titleKey(i.title, i.outlet))).size : null } });

  const g = await gdelt(s.terms);
  if (g) take(g, 'gdelt');
  const n = await news(s.terms);
  if (n) take(n, 'google_news');
  tally(s.terms[0], 1, s.terms, g, n);
  for (const f of s.feeds) {
    const items = await ask('rss', f, async () => parseFeed(await get(f, fetchFn, 'text'), 'rss'));
    if (items) take(items, 'rss');
  }
  got.unsure = one('SELECT COUNT(*) AS n FROM coverage_items WHERE brand_id = ? AND gate = \'unsure\' AND checked IS NULL', brandId).n;

  for (const c of s.competitors) {
    await sleep(GDELT_GAP_MS);
    tally(c, 0, [c], await gdelt([c]), await news([c]));
  }
  const both = ['gdelt', 'google_news'].filter(src => sov.every(r => r.by[src] !== null));
  got.share_sources = both;
  if (both.length) sset('coverage_share_sources', JSON.stringify(both), brandId);
  if (both.length) {
    for (const c of sov) {
      run('INSERT INTO coverage_counts (brand_id, day, term, ours, n) VALUES (?, ?, ?, ?, ?) ON CONFLICT(brand_id, day, term) DO UPDATE SET n = excluded.n, ours = excluded.ours',
        brandId, day, c.term, c.ours, both.reduce((t, src) => t + c.by[src], 0));
    }
  }
  sset('coverage_last_calls', JSON.stringify(got.calls), brandId);
  sset('coverage_last_run', now.toISOString(), brandId);
  got.errors = [...new Set(got.errors)];
  sset('coverage_last_error', got.errors.join(' · '), brandId);
  return got;
}

// A link the person pastes: { url, title?, outlet?, published_on?, note? }. It counts as a mention (they said so).
export function add({ url, title, outlet, published_on, note } = {}, userId = null, brandId = B()) {
  const u = text(url, 1000);
  let parsed;
  try { parsed = new URL(u); } catch { fail('url: the link to the article or post.'); }
  if (!/^https?:$/.test(parsed.protocol)) fail('url: an http or https link.');
  const day = text(published_on, 10) || null;
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today())) fail('published_on: a day, YYYY-MM-DD, not in the future.');
  const item = { url: u, title: text(title, 300) || null, outlet: text(outlet, 80) || host(u), published_on: day, note: text(note, 300) || null, source: 'hand' };
  const r = keep(item, settings(brandId).terms, brandId, { listId: openList(brandId), userId, hand: true });
  if (r === 'seen') fail('That article is already on the coverage list.', 409);
  return itemOut(one('SELECT * FROM coverage_items WHERE brand_id = ? AND canonical = ?', brandId, canonical(u)));
}

// The person's check: keep = yes (it is about us) or no (not about us, kept out of the counts), with a note.
export function check(id, { keep: k, note } = {}, brandId = B()) {
  const it = one('SELECT * FROM coverage_items WHERE id = ? AND brand_id = ?', Number(id), brandId);
  if (!it) fail('That item is not on the coverage list of this brand.', 404);
  const v = k === true || k === 'yes' || k === 'true' || k === '1' ? 'yes' : k === false || k === 'no' || k === 'false' || k === '0' ? 'no' : null;
  if (!v) fail('keep: yes (it is about the brand) or no (it is not).');
  run('UPDATE coverage_items SET checked = ?, note = COALESCE(?, note) WHERE id = ? AND brand_id = ?', v, note === undefined ? null : text(note, 300) || null, it.id, brandId);
  return itemOut(one('SELECT * FROM coverage_items WHERE id = ? AND brand_id = ?', it.id, brandId));
}

// A mention: named by the gate or kept by the person, and not ruled out by the person.
export const MENTION = `(checked = 'yes' OR (gate = 'named' AND checked IS NULL))`;
const itemOut = i => i && ({ id: i.id, url: i.url, title: i.title, outlet: i.outlet, published_on: i.published_on, source: i.source,
  source_label: SOURCES[i.source] || i.source, gate: i.gate, checked: i.checked, note: i.note, found_at: i.found_at,
  mention: i.checked === 'yes' || (i.gate === 'named' && !i.checked), to_check: i.gate === 'unsure' && !i.checked });

const daysBack = (n, now) => { const d = new Date(now); d.setDate(d.getDate() - n); return today(d); };
export function mentions({ from, until, brandId = B() } = {}) {
  return one(`SELECT COUNT(*) AS n FROM coverage_items WHERE brand_id = ? AND ${MENTION} AND COALESCE(published_on, date(found_at)) BETWEEN ? AND ?`, brandId, from, until).n;
}
// Share of voice from the last collect: each name's 7-day count; ours ÷ all.
export function shareOfVoice(brandId = B()) {
  const day = one('SELECT MAX(day) AS d FROM coverage_counts WHERE brand_id = ?', brandId)?.d;
  if (!day) return null;
  const rows = all('SELECT term, ours, n FROM coverage_counts WHERE brand_id = ? AND day = ? ORDER BY ours DESC, n DESC', brandId, day);
  if (rows.length < 2) return { day, rows, share: null };
  const total = rows.reduce((s, r) => s + r.n, 0);
  const our = rows.filter(r => r.ours).reduce((s, r) => s + r.n, 0);
  return { day, rows: rows.map(r => ({ ...r, ours: Boolean(r.ours) })), share: total ? Math.round((our / total) * 100) : null };
}

// The coverage list: { items, counts, share_of_voice, settings }. show: 'all' | 'mentions' | 'to_check' | 'off'.
export function list({ show = 'all', limit = 200, now = new Date(), brandId = B() } = {}) {
  const where = { mentions: `AND ${MENTION}`, to_check: 'AND gate = \'unsure\' AND checked IS NULL', off: 'AND checked = \'no\'' }[show] || '';
  const items = all(`SELECT * FROM coverage_items WHERE brand_id = ? ${where} ORDER BY COALESCE(published_on, date(found_at)) DESC, id DESC LIMIT ?`, brandId, Math.min(Number(limit) || 200, 500)).map(itemOut);
  const from = daysBack(7, now), until = today(now);
  const c = one(`SELECT SUM(${MENTION}) AS mentions, SUM(gate = 'unsure' AND checked IS NULL) AS to_check, SUM(checked = 'no') AS off, COUNT(*) AS all_items FROM coverage_items WHERE brand_id = ?`, brandId);
  return { items, counts: { mentions: c.mentions || 0, to_check: c.to_check || 0, not_about_us: c.off || 0, all: c.all_items || 0, mentions_7d: mentions({ from, until, brandId }) },
    share_of_voice: shareOfVoice(brandId), settings: settings(brandId), sources: SOURCES, not_searched: NOT_SEARCHED };
}

// The measuring week's row (lib/measure.js): only for a brand that collects. Red when nothing was collected for 7 days.
export function weekRow({ now = new Date(), brandId = B() } = {}) {
  if (!due(brandId)) return null;
  const s = settings(brandId);
  const from = daysBack(7, now), until = daysBack(1, now);
  const n = mentions({ from, until, brandId });
  const toCheck = one('SELECT COUNT(*) AS n FROM coverage_items WHERE brand_id = ? AND gate = \'unsure\' AND checked IS NULL', brandId).n;
  const last = s.last_run ? s.last_run.slice(0, 10) : null;
  const fresh = last && last >= from;
  const state = !fresh ? 'red' : toCheck ? 'orange' : 'green';
  return { key: 'coverage', label: 'Coverage read', got: fresh ? 1 : 0, of: 1, value: `${n} ${n === 1 ? 'mention' : 'mentions'}`, state,
    line: !fresh ? 'Nothing collected this week. Collect now, or check the name searched.' : toCheck ? `${toCheck} found ${toCheck === 1 ? 'item waits' : 'items wait'} for your yes or no.` : 'Collected, and every item checked.',
    href: '/coverage', action: !fresh ? 'Collect' : 'Check them' };
}


// Pull-through (lib/coverage-score.js scores it): a mention carries a key message when the model found it word for word
// or in other words, or the person found it after a "lost".
// (Never NULL: found = 'yes' alone is NULL while found is NULL, and SUM over NULLs is NULL, not 0.)
export const CARRIES = `((found IS NOT NULL AND found = 'yes') OR (found IS NULL AND kind IN ('verbatim', 'paraphrase')))`;

// Pull-through between two days: { scored, carried, pct } over the mentions of those days that were scored.
export function pullThrough({ from = '0000-01-01', until = '9999-12-31', brandId = B() } = {}) {
  const r = one(`SELECT COUNT(DISTINCT i.id) AS scored, COUNT(DISTINCT CASE WHEN ${CARRIES.replace(/found|kind/g, m => `s.${m}`)} THEN i.id END) AS carried
    FROM coverage_items i JOIN coverage_scores s ON s.item_id = i.id AND s.brand_id = i.brand_id
    WHERE i.brand_id = ? AND ${MENTION.replace(/checked|gate/g, m => `i.${m}`)} AND COALESCE(i.published_on, date(i.found_at)) BETWEEN ? AND ?`, brandId, from, until);
  return { scored: r.scored, carried: r.carried, pct: r.scored ? Math.round((r.carried / r.scored) * 100) : null };
}
