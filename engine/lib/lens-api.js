// Lens for agents (2 Dec 2026): what Lens already knows about a brand's audience, read-only, in short answers an agent can
// use as they are (routes/api.js serves them under /api/v1/lens, tools/vetto-mcp wraps them as lens_* tools).
// Every answer is small (a few thousand characters at most), says what it rests on (n, the window, when it was read) and
// links each claim to its evidence (a save id, a video url). Nothing here spends money or calls Claude: it reads what the
// radar scan, the saves' analyses, the tension runs, the account profiles and the ads library already wrote.
import { one, all, json } from './db.js';
import { B } from './brand-context.js';
import * as trends from './trends.js';
import * as patterns from './patterns.js';
import * as anatomy from './anatomy.js';
import * as focus from './radar-focus.js';
import * as brands from './brands.js';
import * as winning from './winning.js';
import * as library from './library.js';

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
  return {
    question: 'What does our audience already see?',
    saves: { total: saves.n, analysed: saves.done || 0, last_saved: saves.last || null },
    trends: { videos_30_days: trendN, last_scan: last ? iso(last.created_at) : null, watch_terms: watchTerms(nowSec).map(w => w.term) },
    tensions: t ? { found_at: t.created_at, n: t.n } : null,
    accounts: { total: accts.length, with_profile: accts.filter(a => a.profile?.status === 'done').length },
    ads_library: { ads: (lib.items || []).length, collected_at: lib.collected_at || null },
    in_focus: inFocus,
    next: 'lens_trends for what is rising now, lens_patterns for what the saves share, lens_tensions for the problems the audience lives, lens_accounts for who makes it, lens_ads for ads that won.',
  };
}
