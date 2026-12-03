// Lens for agents (2 Dec 2026): what Lens already knows about a brand's audience, read-only, in short answers an agent can
// use as they are (routes/api.js serves them under /api/v1/lens, tools/vetto-mcp wraps them as lens_* tools).
// Every answer is small (a few thousand characters at most), says what it rests on (n, the window, when it was read) and
// links each claim to its evidence (a save id, a video url). Nothing here calls Claude, and nothing spends money but
// scanNow with confirm (3 Dec 2026): the rest reads what the radar scan, the saves' analyses, the tension runs, the
// account profiles, the brand scan and the ads library already wrote; watch writes the kit's watch lists.
import { one, all, json } from './db.js';
import { B } from './brand-context.js';
import * as trends from './trends.js';
import * as patterns from './patterns.js';
import * as anatomy from './anatomy.js';
import * as focus from './radar-focus.js';
import * as brands from './brands.js';
import * as winning from './winning.js';
import * as library from './library.js';
import * as scans from './brand-scan.js';
import * as spend from './spend.js';
import { brandCtx, saveKitGroup } from './brand-kit-store.js';

const DAY = 86400;
const cut = (t, n) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s || null; };
const round = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const clamp = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const iso = sec => (sec ? new Date(sec * 1000).toISOString() : null);

// ---------------------------------------------------------------- trends: the radar scan's TikTok videos
export const SCORE_NOTE = `score = plays ÷ followers (followers floored at ${trends.MIN_FOLLOWERS}), halved every ${trends.HALF_LIFE_DAYS} days of video age; 1 = as many plays as followers today`;
export function trendList({ limit = 10, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const n = clamp(limit, 1, 25, 10);
  const rows = trends.radar({ nowSec, limit: n });
  const last = trends.lastScan();
  return {
    window: 'videos first seen in the last 30 days, best score first',
    score: SCORE_NOTE,
    last_scan: last ? { at: iso(last.created_at), videos: last.videos, cost_usd: round(last.costUsd, 4) } : null,
    watch_terms: watchTerms(nowSec),
    videos: rows.map(v => ({
      url: v.share_url, author: v.author, followers: v.followers, plays: v.plays, likes: v.likes, comments: v.comments, shares: v.shares, saves: v.saves,
      age_days: round((nowSec - v.created_at) / DAY, 1), score: round(v.score), term: v.term, caption: cut(v.desc, 160),
      hashtags: (v.hashtags || []).slice(0, 6), music: cut(v.music, 60), saved_in_lens: v.saved,
    })),
    ...(rows.length ? {} : { empty: 'No trend videos in the last 30 days: the brand has no watch terms, or the daily scan has not run (it needs TREG_TOKEN).' }),
  };
}
// The terms the scan searched in the last 30 days, with how many videos each brought.
function watchTerms(nowSec) {
  return all(`SELECT first_term AS term, COUNT(*) AS videos FROM trend_videos WHERE brand_id = ? AND first_seen >= ? GROUP BY first_term ORDER BY videos DESC`, B(), nowSec - 30 * DAY)
    .map(r => ({ term: r.term, videos: r.videos }));
}

// ---------------------------------------------------------------- saves: what the team saved, as Claude read it
const SAVE_COLS = 'id, url, platform, signal, author_name, title, territory, analysis, analysis_status, pack, duplicate_of, status, created_at';
const shortSave = (i, row) => {
  const a = json(i.analysis, {});
  return { id: i.id, url: i.url, platform: i.platform, author: i.author_name, saved_at: i.created_at, kind: i.signal === 'study' ? 'account study' : 'save',
    analysed: i.analysis_status === 'done', format: cut(a.format_name, 80), hook: cut(a.hook?.verbal || a.hook?.on_screen_text || a.hook?.visual, 140),
    hook_type: a.anatomy?.labels?.hook_type?.value || null, views: row?.views ?? null, outlier: round(row?.outlier), share_rate: round(row?.shareRate, 4) };
};
export function saveList({ limit = 15, kind = 'save' } = {}) {
  const n = clamp(limit, 1, 40, 15);
  const where = kind === 'study' ? "signal = 'study'" : kind === 'all' ? '1 = 1' : "signal != 'study'";
  const items = all(`SELECT ${SAVE_COLS} FROM radar_items WHERE brand_id = ? AND ${where} AND status IS NOT 'archived' ORDER BY id DESC LIMIT ?`, B(), n);
  const rows = new Map(patterns.rows().map(r => [r.id, r]));
  const total = one(`SELECT COUNT(*) AS n, SUM(analysis_status = 'done') AS done FROM radar_items WHERE brand_id = ? AND status IS NOT 'archived'`, B());
  return { total: total.n, analysed: total.done || 0, newest_first: items.map(i => shortSave(i, rows.get(i.id))),
    outlier: 'views ÷ the creator\'s usual views (median of their last 30 videos); null when not measured' };
}
export function saveOne(id) {
  const i = one(`SELECT ${SAVE_COLS} FROM radar_items WHERE id = ? AND brand_id = ?`, Number(id), B());
  if (!i) throw Object.assign(new Error('That save is not in this brand\'s Lens.'), { status: 404 });
  const a = json(i.analysis, {});
  const row = patterns.rows().find(r => r.id === i.id);
  const labels = Object.fromEntries(Object.entries(a.anatomy?.labels || {}).filter(([, l]) => l?.value && l.value !== 'unclear')
    .map(([k, l]) => [k, { value: l.value, meaning: anatomy.DIMENSIONS[k]?.values?.[l.value] || null, confidence: round(l.confidence) }]));
  return {
    ...shortSave(i, row), caption: cut(i.title, 300), curator_territory: i.territory || null, same_video_as: i.duplicate_of || null,
    ...(i.analysis_status === 'done' ? {
      format: { name: a.format_name || null, definition: cut(a.format_definition, 400) },
      mechanics: cut(a.mechanics, 400),
      hook: { verbal: cut(a.hook?.verbal, 200), on_screen_text: cut(a.hook?.on_screen_text, 200), visual: cut(a.hook?.visual, 200), why: cut(a.hook?.why, 300) },
      structure: (a.structure || []).slice(0, 6).map(b => ({ t: b.t, beat: anatomy.beat(b.block), what: cut(b.what, 140), job: cut(b.job, 100) })),
      keep: cut(a.keep, 300), avoid: cut(a.avoid, 300), weak_points: (a.weak_points || []).slice(0, 4).map(w => cut(w, 160)),
      labels, read_from: a.basis || null,
    } : { not_analysed: `Analysis is ${i.analysis_status}.` }),
  };
}

// ---------------------------------------------------------------- patterns: the saves grouped by one label
export const DIMENSION_NAMES = Object.keys(anatomy.DIMENSIONS);
export function patternGroups({ by = 'hook_type', source = 'all', examples = 3 } = {}) {
  if (!anatomy.DIMENSIONS[by]) throw Object.assign(new Error(`No label "${by}". One of: ${DIMENSION_NAMES.join(', ')}.`), { status: 400 });
  const src = ['save', 'study'].includes(source) ? source : 'all';
  const g = patterns.group(patterns.rows(), by, { source: src });
  const k = clamp(examples, 0, 5, 3);
  return {
    by, question: anatomy.DIMENSIONS[by].question || null,
    caution: 'Describes the saves in the sample (the team chose most of them); it does not prove what made a video work. Videos younger than 7 days are left out.',
    analysed_saves: g.all.n, left_out: Object.fromEntries(Object.entries(g.excluded).filter(([, v]) => v)),
    groups: g.groups.map(x => ({ value: x.value, meaning: anatomy.DIMENSIONS[by].values?.[x.value] || null, n: x.n,
      median_outlier: round(x.outlier.median), median_share_rate: round(x.shareRate.median, 4), median_views: x.views.median,
      examples: x.items.slice(0, k).map(r => ({ id: r.id, url: r.url, author: r.author, outlier: round(r.outlier) })) })),
  };
}

// ---------------------------------------------------------------- tensions: the lived problems found in the saves
export function tensionList({ evidence = 4 } = {}) {
  const run = one(`SELECT * FROM tension_runs WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1`, B());
  const pending = one(`SELECT id FROM tension_runs WHERE brand_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`, B());
  if (!run) return { tensions: [], empty: 'No tensions yet: the team groups the saves on Lens → Feelings (it needs at least 3 saves).', running: Boolean(pending) };
  const k = clamp(evidence, 0, 8, 4);
  const list = all('SELECT * FROM tensions WHERE run_id = ? AND brand_id = ? ORDER BY strength DESC', run.id, B());
  const ids = [...new Set(list.flatMap(t => json(t.item_ids, []).slice(0, k)))].map(Number).filter(Boolean);
  const items = new Map(ids.length ? all(`SELECT id, url, author_name FROM radar_items WHERE brand_id = ? AND id IN (${ids.map(() => '?').join(',')})`, B(), ...ids).map(i => [i.id, i]) : []);
  return {
    found_at: run.created_at, from: 'the saves of the 30 days before that date, grouped by Claude',
    running: Boolean(pending && pending.id > run.id),
    tensions: list.map(t => ({ id: t.id, label: t.label, summary: cut(t.summary, 400), strength: t.strength, saves: json(t.item_ids, []).length,
      evidence: json(t.item_ids, []).slice(0, k).map(Number).map(id => items.get(id)).filter(Boolean).map(i => ({ id: i.id, url: i.url, author: i.author_name })) })),
  };
}

// ---------------------------------------------------------------- accounts: who the saves come from, with written profiles
export function accountList({ limit = 15 } = {}) {
  const n = clamp(limit, 1, 40, 15);
  const list = brands.accounts();
  return { total: list.length, accounts: list.slice(0, n).map(a => ({ key: a.key, name: a.name, url: brands.profileUrl(a.key), videos: a.n, saves: a.saves, studied: a.studied,
    analysed: a.analyzed, median_outlier: round(a.outlier.median), median_share_rate: round(a.shareRate.median, 4),
    profile: a.profile ? a.profile.status : 'none' })), read_one: 'Ask for one account by key for its written profile and label mix.' };
}
export function accountOne(key) {
  const a = brands.account(String(key || ''));
  if (!a) throw Object.assign(new Error('No such account in this brand\'s Lens. Keys look like "tiktok:handle".'), { status: 404 });
  const p = one('SELECT status, profile, error, updated_at FROM brand_profiles WHERE key = ? AND brand_id = ?', a.key, B());
  const mix = Object.fromEntries(Object.entries(brands.labelMix(a.rows)).map(([k, list]) => [k, list.slice(0, 4).map(([value, count]) => ({ value, count }))]));
  return { key: a.key, name: a.name, url: brands.profileUrl(a.key), videos: a.n, analysed: a.analyzed,
    median_outlier: round(a.outlier.median), median_share_rate: round(a.shareRate.median, 4), label_mix: mix,
    profile: p?.status === 'done' ? { written_at: p.updated_at, ...json(p.profile, {}) } : { status: p?.status || 'none', error: p?.error || undefined },
    comparisons: all(`SELECT id, keys, result, created_at FROM brand_comparisons WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 5`, B())
      .filter(c => json(c.keys, []).includes(a.key)).map(c => ({ id: c.id, with: json(c.keys, []).filter(k => k !== a.key), created_at: c.created_at, result: json(c.result, {}) })) };
}

// ---------------------------------------------------------------- ads: the winning-ads library (shared by every brand)
export function adList({ q = '', channel = '', format = '', limit = 10 } = {}) {
  const lib = winning.load();
  const f = library.filtersOf({ q, channel: String(channel).toUpperCase(), format: String(format).toUpperCase() }, library.facets(lib));
  const n = clamp(limit, 1, 25, 10);
  const found = library.browse(lib, f);
  const fresh = library.freshness(lib);
  return {
    library: { source: lib.source || null, collected_at: lib.collected_at || null, ads: (lib.items || []).length, freshness: fresh,
      note: 'One library for every brand: real ads that ran long or reached many people. Learn the mechanism, never copy words, footage, people or brand.' },
    matched: found.length, strongest_first: found.slice(0, n).map(x => ({ id: x.id, brand: x.brand, channel: library.channelName(x.channel), format: library.formatName(x.format),
      hook: cut(x.hook, 200), title: cut(x.title, 160), patterns: x.categories, why_it_won: cut(x.why_winner, 200), mechanism: cut(x.mechanism, 200),
      funnel: x.funnel, days_run: x.days_run, active: x.active, media: x.media_url || x.thumbnail_url || null })),
    patterns: library.patterns(lib).categories.slice(0, 8).map(c => ({ name: c.name, ads: c.n, note: c.note || null })),
  };
}

// ---------------------------------------------------------------- the overview: what Lens has, and the one save in focus
export function overview({ nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const saves = one(`SELECT COUNT(*) AS n, SUM(analysis_status = 'done') AS done, MAX(created_at) AS last FROM radar_items WHERE brand_id = ? AND signal != 'study' AND status IS NOT 'archived'`, B());
  const trendN = one('SELECT COUNT(*) AS n FROM trend_videos WHERE brand_id = ? AND first_seen >= ?', B(), nowSec - 30 * DAY).n;
  const last = trends.lastScan();
  const t = one(`SELECT r.created_at, COUNT(t.id) AS n FROM tension_runs r LEFT JOIN tensions t ON t.run_id = r.id AND t.brand_id = r.brand_id
    WHERE r.brand_id = ? AND r.status = 'done' GROUP BY r.id ORDER BY r.id DESC LIMIT 1`, B());
  const accts = brands.accounts();
  let inFocus = null;
  try {
    const p = focus.pick();
    if (p) inFocus = { save: p.save.id, url: p.save.url, author: p.save.author_name, ...focus.why(p.save),
      chosen_because: p.why === 'radar' ? 'its video outperforms on the radar and other recent saves share its hook type' : 'the most recent saves share its hook type',
      look_alikes: p.seen ? { n: p.seen.n, of: p.seen.of, hook_type: p.seen.value, meaning: p.seen.meaning } : null };
  } catch { inFocus = null; }
  const lib = winning.load();
  const name = one('SELECT name FROM brands WHERE id = ?', B())?.name || 'the brand';
  return {
    question: 'What does our audience already see?',
    saves: { total: saves.n, analysed: saves.done || 0, last_saved: saves.last || null },
    trends: { videos_30_days: trendN, last_scan: last ? iso(last.created_at) : null, watch_terms: watchTerms(nowSec).map(w => w.term) },
    tensions: t ? { found_at: t.created_at, n: t.n } : null,
    accounts: { total: accts.length, with_profile: accts.filter(a => a.profile?.status === 'done').length },
    ads_library: { ads: (lib.items || []).length, collected_at: lib.collected_at || null },
    in_focus: inFocus,
    next: 'lens_trends for what is rising now, lens_patterns for what the saves share, lens_tensions for the problems the audience lives, lens_accounts for who makes it, lens_ads for ads that won.',
    try: menu(name, { trends: trendN, tensions: t?.n || 0, analysed: saves.done || 0, saves: saves.n, accounts: accts.length, ads: (lib.items || []).length }),
  };
}

// What the person can ask now (3 Dec 2026, system/LENS-MCP.md): a question appears only when Vetto holds the data behind
// it, with that count as its reason. The install line and the chat show this list as the first thing to do.
export function menu(name, n) {
  const out = [];
  if (n.trends) out.push({ ask: `What is rising on TikTok for ${name}?`, tool: 'lens_trends', because: `${n.trends} videos found in the last 30 days` });
  if (n.tensions) out.push({ ask: `What problems does ${name}'s audience talk about?`, tool: 'lens_tensions', because: `${n.tensions} tensions found` });
  if (n.analysed) out.push({ ask: `What do ${name}'s saved videos have in common?`, tool: 'lens_patterns', because: `${n.analysed} saves analysed` });
  if (n.accounts) out.push({ ask: `Who makes the videos ${name}'s audience watches?`, tool: 'lens_accounts', because: `${n.accounts} accounts followed` });
  if (n.ads) out.push({ ask: `Which ads won in ${name}'s market?`, tool: 'lens_ads', because: `${n.ads} ads in the library` });
  if (!n.trends && !n.saves) out.push({ ask: `Scan ${name}'s website and accounts`, tool: 'vetto_scan_start', because: `Lens has nothing on ${name} yet: the scan is where it starts` });
  out.push({ ask: `Widen ${name}'s radar`, tool: 'lens_suggest', because: 'search terms and creators from Vetto\'s own data, each with its source' });
  return out;
}

// ---------------------------------------------------------------- the radar widened (3 Dec 2026, system/LENS-MCP.md)
// Suggested watch terms and accounts, each built from Vetto's own rows and naming them: hashtags on the rising trend
// videos, the brand's own posts and sitemap in its latest scan, the kit's territories and audience segments, the tension
// labels. Every suggestion carries its source (kind, detail, count, evidence) and a check against the rising videos.
// Vetto makes no Claude call here and invents nothing: the chat may phrase and rank; only lens_watch adds (the person's yes).
const SUGGEST_MAX = 12, ACCOUNTS_MAX = 5, EVIDENCE_MAX = 4;
// Tags on nearly every TikTok, which say nothing of a niche.
const NOISE_TAGS = new Set(['fyp', 'foryou', 'foryoupage', 'fy', 'fypage', 'viral', 'viralvideo', 'trending', 'trend', 'tiktok', 'tiktokviral',
  'xyzbca', 'explore', 'explorepage', 'parati', 'capcut', 'duet', 'stitch', 'greenscreen']);
// Sitemap sections that are site plumbing, not a subject.
const NOISE_PATHS = new Set(['blog', 'blogs', 'news', 'about', 'help', 'support', 'legal', 'privacy', 'terms', 'careers', 'jobs', 'tag', 'tags', 'category',
  'categories', 'author', 'authors', 'page', 'pages', 'product', 'products', 'collections', 'shop', 'store', 'account', 'login', 'cdn', 'static', 'assets',
  'api', 'docs', 'wp content', 'search', 'cart', 'policies', 'press', 'en', 'de', 'fr', 'es', 'nl', 'it']);
const RISING_MIN_SCORE = 1;   // more plays than the account has followers, age-weighted (SCORE_NOTE)
const TAG_MIN_VIDEOS = 2;     // one video is not a pattern
const SEO_MIN_PAGES = 5;
const KIND_ORDER = ['trend_hashtag', 'scan_social', 'scan_seo', 'tension', 'kit_territory', 'kit_segment'];
const squash = t => String(t ?? '').toLowerCase().replace(/^#/, '').replace(/[\s_-]+/g, '');
const tagsIn = text => [...String(text ?? '').matchAll(/#([\p{L}\p{N}_]{2,60})/gu)].map(m => m[1]);
const playsText = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The check every term gets: the rising videos that carry it as a hashtag or say all its words in the caption.
function checkTerm(term, rising) {
  const sq = squash(term);
  const words = String(term).toLowerCase().split(/\s+/).filter(Boolean);
  const hit = rising.filter(v => (v.hashtags || []).some(h => squash(h) === sq) || words.every(w => String(v.desc ?? '').toLowerCase().includes(w)));
  return { rising_videos: hit.length, of: rising.length, plays: hit.reduce((n, v) => n + (v.plays || 0), 0), urls: hit.slice(0, 3).map(v => v.share_url).filter(Boolean) };
}

// (b) hashtags on at least TAG_MIN_VIDEOS rising videos: most videos, then most plays first.
export function hashtagCandidates(rising) {
  const by = new Map();
  for (const v of rising) {
    for (const tag of new Set((v.hashtags || []).map(h => String(h).toLowerCase()))) {
      if (NOISE_TAGS.has(tag) || tag.length < 2 || tag.length > 60) continue;
      if (!by.has(tag)) by.set(tag, []);
      by.get(tag).push(v);
    }
  }
  return [...by].filter(([, vs]) => vs.length >= TAG_MIN_VIDEOS)
    .map(([tag, vs]) => ({ tag, vs, plays: vs.reduce((n, v) => n + (v.plays || 0), 0) }))
    .sort((a, b) => b.vs.length - a.vs.length || b.plays - a.plays || a.tag.localeCompare(b.tag))
    .map(e => ({ term: e.tag, source: { kind: 'trend_hashtag', detail: `#${e.tag}: tag on ${e.vs.length} of ${rising.length} rising videos, ${playsText(e.plays)} plays`,
      count: e.vs.length, evidence: e.vs.slice(0, EVIDENCE_MAX).map(v => ({ url: v.share_url, score: round(v.score), plays: v.plays })) } }));
}

// (a) the brand's latest finished scan: hashtags on its own posts (not its ads) and its sitemap's sections. The scan keeps
// no keyword list; the sitemap's sections are the closest SEO data it has.
function scanCandidates() {
  const last = one(`SELECT id FROM brand_scans WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1`, B());
  const s = last ? scans.scan(last.id, B(), { bundle: true }) : null;
  if (!s?.bundle) return [];
  const out = [];
  const posts = (s.bundle.content || []).filter(c => c?.url && c.kind !== 'ad');
  const tags = new Map();
  for (const c of posts) {
    for (const t of new Set(tagsIn(c.text || c.title).map(x => x.toLowerCase()))) {
      if (NOISE_TAGS.has(t)) continue;
      if (!tags.has(t)) tags.set(t, []);
      tags.get(t).push(c.url);
    }
  }
  for (const [t, urls] of [...tags].filter(([, u]) => u.length >= TAG_MIN_VIDEOS).sort((a, b) => b[1].length - a[1].length)) {
    out.push({ term: t, source: { kind: 'scan_social', detail: `#${t}: on ${urls.length} of the brand's own ${posts.length} posts in scan ${s.id}`,
      count: urls.length, evidence: [{ scan: s.id }, ...urls.slice(0, EVIDENCE_MAX).map(url => ({ url }))] } });
  }
  for (const e of (s.bundle.evidence || []).filter(x => x?.source === 'seo' && Array.isArray(x.data?.sections))) {
    for (const sec of e.data.sections) {
      const name = String(sec.path || '').replace(/^\//, '').replace(/[-_]+/g, ' ').trim();
      if (name.length < 2 || name.length > 60 || name.startsWith('(') || NOISE_PATHS.has(name.toLowerCase()) || (sec.count || 0) < SEO_MIN_PAGES) continue;
      out.push({ term: name, source: { kind: 'scan_seo', detail: `${sec.path}: ${sec.count} pages in the site's sitemap (scan ${s.id})`, count: sec.count,
        evidence: [{ scan: s.id, evidence_id: e.id || null, url: e.url || null }, ...(sec.examples || []).slice(0, 2).map(p => ({ path: p }))] } });
    }
  }
  return out;
}

// (a) the kit's territories (with the saves filed under each) and its audience segments short enough to search.
function kitCandidates() {
  const ctx = brandCtx();
  const out = [];
  for (const t of ctx.content?.territories || []) {
    const term = String(t.label || t.key || '').trim();
    if (term.length < 2 || term.length > 60) continue;
    const saved = t.key ? all(`SELECT id, url FROM radar_items WHERE brand_id = ? AND territory = ? AND status IS NOT 'archived' ORDER BY id DESC`, B(), t.key) : [];
    out.push({ term, source: { kind: 'kit_territory', detail: `territory "${term}" in the brand kit, ${plural(saved.length, 'save')} filed under it`,
      count: saved.length, evidence: [{ kit: `content.territories.${t.key}` }, ...saved.slice(0, EVIDENCE_MAX).map(i => ({ id: i.id, url: i.url }))] } });
  }
  (ctx.audience?.segments || []).forEach((seg, i) => {
    const term = String(seg).trim();
    if (term.length < 2 || term.length > 60) return;
    out.push({ term, source: { kind: 'kit_segment', detail: `audience segment in the brand kit: "${term}"`, count: 1, evidence: [{ kit: `audience.segments[${i}]` }] } });
  });
  return out;
}

// (a) the latest tension run's labels, each with the saves it rests on (this brand's only).
function tensionCandidates() {
  const r = one(`SELECT id FROM tension_runs WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1`, B());
  if (!r) return [];
  return all('SELECT id, label, item_ids FROM tensions WHERE run_id = ? AND brand_id = ? ORDER BY strength DESC', r.id, B()).flatMap(t => {
    const term = String(t.label || '').trim();
    if (term.length < 2 || term.length > 60) return [];
    const ids = json(t.item_ids, []).map(Number).filter(Boolean);
    const items = ids.length ? all(`SELECT id, url FROM radar_items WHERE brand_id = ? AND id IN (${ids.map(() => '?').join(',')})`, B(), ...ids) : [];
    return [{ term, source: { kind: 'tension', detail: `tension "${term}", found in ${plural(items.length, 'save')}`, count: items.length,
      evidence: [{ tension: t.id }, ...items.slice(0, EVIDENCE_MAX).map(i => ({ id: i.id, url: i.url }))] } }];
  });
}

// (c) the creators whose videos beat their follower count, by their best score; those already followed left out.
export function accountCandidates(rows, followed = []) {
  const skip = new Set(followed.map(h => h.toLowerCase()));
  const by = new Map();
  for (const v of rows) {
    const h = trends.handleOf(v.author);
    if (!h || skip.has(h.toLowerCase()) || v.score < RISING_MIN_SCORE) continue;
    if (!by.has(h)) by.set(h, []);
    by.get(h).push(v);
  }
  return [...by].map(([handle, vs]) => ({ handle, vs, best: Math.max(...vs.map(v => v.score)), plays: vs.reduce((n, v) => n + (v.plays || 0), 0) }))
    .sort((a, b) => b.best - a.best || b.plays - a.plays)
    .slice(0, ACCOUNTS_MAX)
    .map(e => ({ handle: e.handle, url: `https://www.tiktok.com/@${e.handle}`, followers: e.vs[0].followers ?? null, best_score: round(e.best), videos: e.vs.length, plays: e.plays,
      source: { kind: 'trend_creator', detail: `@${e.handle}: best video ${round(e.best, 1)}× its followers, ${plural(e.vs.length, 'rising video')}, ${playsText(e.plays)} plays`,
        count: e.vs.length, evidence: e.vs.slice(0, EVIDENCE_MAX).map(v => ({ url: v.share_url, score: round(v.score), plays: v.plays })) } }));
}

export function suggest({ nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const watching = trends.planned();
  const have = new Set(watching.terms.map(squash));
  // the rising videos: the radar's last 30 days (this brand's only) scoring at least RISING_MIN_SCORE, best first
  const rows = trends.radar({ nowSec, limit: Infinity });
  const rising = rows.filter(v => v.score >= RISING_MIN_SCORE);
  const merged = new Map();
  for (const c of [...hashtagCandidates(rising), ...scanCandidates(), ...tensionCandidates(), ...kitCandidates()]) {
    const k = squash(c.term);
    if (!k || have.has(k)) continue;
    if (merged.has(k)) merged.get(k).sources.push(c.source);
    else merged.set(k, { term: c.term, sources: [c.source] });
  }
  const kind = x => Math.min(...x.sources.map(s => KIND_ORDER.indexOf(s.kind)));
  const most = x => Math.max(...x.sources.map(s => s.count));
  const terms = [...merged.values()].map(x => ({ ...x, check: checkTerm(x.term, rising) }))
    .sort((a, b) => b.check.rising_videos - a.check.rising_videos || b.check.plays - a.check.plays || kind(a) - kind(b) || most(b) - most(a))
    .slice(0, SUGGEST_MAX)
    .map(x => (x.check.rising_videos ? x : { ...x, check: { ...x.check, untested: 'No rising video carries it yet: lens_scan_now with this term is its test search.' } }));
  return {
    watching: { terms: watching.terms, accounts: watching.accounts },
    rising_videos: rising.length,
    rule: 'Each suggestion names the Vetto data it rests on (sources) and how the rising videos check it (check). Nothing is added until the person says yes: then lens_watch.',
    terms,
    accounts: accountCandidates(rows, watching.accounts),
    ...(terms.length ? {} : { empty: 'No source for a term yet: run the brand scan (vetto_scan_start), fill the kit\'s territories, or scan the typed terms first.' }),
  };
}

// The person's yes: add or remove watch terms and followed accounts in the brand kit. Answers with what is watched now.
export function watch({ add_terms = [], remove_terms = [], add_accounts = [], remove_accounts = [] } = {}) {
  const arr = v => (Array.isArray(v) ? v : v ? [v] : []);
  const bad = arr(add_accounts).filter(h => !trends.handleOf(h));
  if (bad.length) throw Object.assign(new Error(`Not a TikTok @handle: ${bad.slice(0, 3).join(', ')}.`), { status: 400 });
  const now = trends.planned();
  const dropT = new Set(arr(remove_terms).map(t => String(t).trim().toLowerCase()));
  const dropA = new Set(arr(remove_accounts).map(h => trends.handleOf(h).toLowerCase()));
  const wantT = [...now.terms.filter(t => !dropT.has(t.toLowerCase())), ...arr(add_terms)];
  const wantA = [...now.accounts.filter(h => !dropA.has(h.toLowerCase())), ...arr(add_accounts)];
  const terms = trends.cleanTerms(wantT), accounts = trends.cleanAccounts(wantA);
  saveKitGroup(B(), 'content', { ...brandCtx().content, watch_terms: terms, watch_accounts: accounts });
  return { watching: { terms, accounts },
    ...(terms.length < wantT.length || accounts.length < wantA.length ? { not_added: `Duplicates, terms outside 2-60 characters, or past the limit (${trends.MAX_WATCH_TERMS} terms, ${trends.MAX_WATCH_ACCOUNTS} accounts) were left out.` } : {}),
    next: 'The daily scan searches these; lens_scan_now shows what a scan now would cost.' };
}

// A scan on demand. The plan: the calls and what they cost. terms / accounts: a test search of those instead of the
// watched ones (nothing is added to the kit).
export function scanPlan(only = null) {
  const p = trends.planned(only);
  const calls = p.terms.length + p.accounts.length;
  const sub = spend.status().sub.trend;
  return { would_search: p.terms, would_follow: p.accounts.map(h => `@${h}`), calls,
    estimate_usd: round(calls * trends.CALL_USD, 4), at_most_usd: round(calls * trends.MAX_CALL_USD, 4),
    price: `$${trends.CALL_USD} a call at treg's catalog price (3 Dec 2026), never more than $${trends.MAX_CALL_USD}`,
    trend_month: { spent_usd: round(sub.spent, 4), cap_usd: sub.cap }, search_on: trends.enabled() };
}
// Without confirm: only the plan. With confirm: true, the scan, under the spend guard (trends.scan asks it before each call).
// setScanFetcher: the tests' stand-in for treg, like brand-scan.js setRunner (no test reaches the network).
let scanFetch = null;
export const setScanFetcher = f => { scanFetch = f; };
export async function scanNow({ terms, accounts, confirm = false } = {}, fetcher = scanFetch || fetch) {
  const only = terms !== undefined || accounts !== undefined ? { terms: terms || [], accounts: accounts || [] } : null;
  const plan = scanPlan(only);
  if (!plan.calls) throw Object.assign(new Error('Nothing to search: add a watch term or an account (lens_watch), or name terms for a test search.'), { status: 400 });
  if (confirm !== true) return { plan, confirm: 'Show the person the estimate; after their yes, call again with confirm: true.' };
  const r = await trends.scan('manual', fetcher, new Date(), only);
  return { plan, ran: { terms: r.terms, accounts: r.accounts, videos: r.videos, cost_usd: round(r.costUsd, 4), stopped: r.stopped,
    errors: r.errors.slice(0, 5), runs: r.runs.map(x => ({ term: x.term, videos: x.videos, cost_usd: round(x.costUsd, 4), ok: x.ok })) },
    next: 'lens_trends for what it found; lens_suggest for the terms and accounts it points to.' };
}
