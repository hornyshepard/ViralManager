// The live data of the round 16 dashboards (rebrand stage 0b, 2 Nov 2026). It builds the same shape as the prototype's
// window.VETTO_DATA (creative/brand-book/round16/data.js) from the live database, so the seven space files
// (public/r16/spaces/*.js) draw real numbers. A value the engine does not hold is zero or empty, never a sample: the
// blocks say zero as zero. Read by GET /r16/data.json (routes/dashboards.js), signed-in only.
import { one, all, run, today, pieceRows } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { goalOf, progress, todayOf } from './downloads.js';
import { goalPageOf } from './goal-page.js';
import { METRICS } from './goal-metrics.js';
import { week } from './measure.js';
import * as links from './links.js';
import { followerDays } from './followers.js';
import { hubCard } from './tiktok-dashboard.js';
import * as dailySet from './daily-set.js';
import { todayIn } from './market.js';
import { brandingOf } from './prompts/shared.js';
import { learningOn } from './learning/store.js';
import { learningData } from './learning/hub.js';
import * as board from './board.js';

const safe = (f, d) => { try { return f(); } catch { return d; } };
const day = v => (v ? String(v).slice(0, 10) : null);

// every table and its row count (the spaces read a few of them: brand_rules, precedents, kb_notes, board_*…). A table
// with a brand_id counts only this brand's rows: a new brand never shows another brand's 74 snapshots or 77 posts
// (25 Nov 2026). Shared tables (users, kb_notes…) count all their rows. A view counts too: hand_posts, the posts kept by
// hand (lib/post-records.js, M3 of 9 Dec 2026), which Signal shows since manual_posts is no longer written.
function tables(brandId = B()) {
  const names = all("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name").map(r => r.name);
  return Object.fromEntries(names.map(n => {
    const t = `"${n.replace(/"/g, '')}"`;
    const branded = safe(() => all(`PRAGMA table_info(${t})`).some(c => c.name === 'brand_id'), false);
    return [n, safe(() => (branded ? one(`SELECT COUNT(*) AS n FROM ${t} WHERE brand_id = ?`, brandId) : one(`SELECT COUNT(*) AS n FROM ${t}`)).n, 0)];
  }));
}

// The day before today that this person last opened a dashboard ("since you were here"), kept in settings.
function lastSeen(userId, now) {
  const key = `r16:seen:${userId}`, t = today(now);
  const v = safe(() => JSON.parse(one('SELECT value FROM settings WHERE key = ?', key)?.value || 'null'), null) || {};
  if (v.day !== t) safe(() => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify({ day: t, prev: v.day || null })));
  return (v.day !== t ? v.day : v.prev) || t;
}

// The native share: of the pieces made in the last `days` days (the brand's time zone), the share whose branding is not
// the brand look (lib/prompts/shared.js BRANDING; a piece with none stored has the default), against the kit's
// content.native_share. With no piece, `actual` is null: "No pieces yet", not 0%.
export function nativeShare(ctx = brandCtx(), days = 30, now = new Date()) {
  const from = todayIn(ctx.market?.timezone, new Date(now.getTime() - days * 86400000));
  const rows = all('SELECT branding FROM productions WHERE brand_id = ? AND date(created_at) >= ?', ctx.core.id, from);
  const native = rows.filter(r => brandingOf(r.branding) !== 'branded').length;
  return { target: ctx.content.native_share, actual: rows.length ? Math.round((native / rows.length) * 1000) / 1000 : null, pieces: rows.length };
}

// Tonight's numbers per account: { followers, vouchers } as typed, plus pulled (TikTok's count today, linked accounts
// only) and counted (the number the goal reads: pulled when there is one, else typed). An account with neither is absent.
export function tonightAccounts(day) {
  const out = Object.fromEntries(safe(() => all('SELECT account_id, followers, vouchers FROM account_days WHERE day = ? AND brand_id = ?', day, B()), [])
    .map(r => [r.account_id, { followers: r.followers, vouchers: r.vouchers }]));
  for (const r of safe(() => followerDays(B(), { from: day, to: day }), [])) {
    if (r.source !== 'pulled') continue;
    out[r.account_id] = { followers: null, vouchers: null, ...out[r.account_id], pulled: r.pulled, counted: r.followers };
  }
  return out;
}

export function liveData({ user = null, brandId = null, now = new Date() } = {}) {
  const T = tables();
  const has = n => T[n] !== undefined;
  const q = (sql, d = [], ...p) => safe(() => all(sql, ...p), d);
  const n1 = (sql, ...p) => safe(() => Number(one(sql, ...p)?.n) || 0, 0);

  // Lens: the saves (archived ones apart), their topics, the latest ones
  const saves = has('radar_items') ? n1('SELECT COUNT(*) AS n FROM radar_items WHERE brand_id = ? AND archived_at IS NULL', B()) : 0;
  const archived = has('radar_items') ? n1('SELECT COUNT(*) AS n FROM radar_items WHERE brand_id = ? AND archived_at IS NOT NULL', B()) : 0;
  const radar = {
    saves, archived,
    last: has('radar_items') ? day(safe(() => one('SELECT MAX(created_at) AS d FROM radar_items WHERE brand_id = ?', B())?.d, null)) : null,
    topics: q(`SELECT territory AS t, COUNT(*) AS n FROM radar_items WHERE brand_id = ? AND archived_at IS NULL AND territory IS NOT NULL AND territory NOT IN ('', 'Other')
      GROUP BY territory ORDER BY n DESC, territory LIMIT 12`, [], B()).map(r => [r.t, r.n]),
    recent: q(`SELECT author_name, territory, created_at FROM radar_items WHERE brand_id = ? AND archived_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 8`, [], B())
      .map(r => ({ author: r.author_name || 'unknown', topic: r.territory || 'Other', day: day(r.created_at) })),
  };

  // Studio: the board's units by stage, the live batches, the productions
  const units = { idea: 0, scripted: 0, made: 0, posted: 0 };
  q(`SELECT u.status AS s, COUNT(*) AS n FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id WHERE u.brand_id = ? AND b.deleted_at IS NULL GROUP BY u.status`, [], B())
    .forEach(r => { if (r.s in units) units[r.s] = r.n; });
  const batches = q('SELECT id, account_id, letter, level, subject, code, created_at FROM board_batches WHERE brand_id = ? AND deleted_at IS NULL ORDER BY id', [], B())
    .map(b => ({ id: b.id, account: b.account_id, name: board.batchName(b), level: board.levelLabel(b.level), subject: b.subject }));
  const status = {};
  q('SELECT status AS s, COUNT(*) AS n FROM productions WHERE brand_id = ? GROUP BY status', [], B()).forEach(r => { status[r.s] = r.n; });
  const productions = {
    all: Object.values(status).reduce((a, n) => a + n, 0), status,
    recent: q('SELECT id, title, status FROM productions WHERE brand_id = ? ORDER BY id DESC LIMIT 8', [], B()).map(p => ({ id: p.id, title: p.title || `Production #${p.id}`, status: p.status })),
  };

  // Core: the proposals that wait for a decision
  const proposals = q(`SELECT id, section, text FROM brand_proposals WHERE brand_id = ? AND status = 'pending' ORDER BY id`, [], B());

  // Atlas: the accounts the pieces are posted on
  const accounts = q('SELECT id, name, platform, handle, daily_target FROM social_accounts WHERE brand_id = ? AND archived_at IS NULL ORDER BY position IS NULL, position, id', [], B());

  // Signal: what was measured, the downloads typed, the goal. Downloads are read only for a brand that counts them
  // (lib/goal-page.js: the Downloads page, F4 of 9 Dec 2026); another brand's goal has its own page and words.
  const g = goalOf();
  const page = goalPageOf(brandCtx());
  const dlOn = page.on && page.mode === 'days';
  const dl = g && dlOn && has('daily_downloads') ? safe(() => one('SELECT COUNT(*) AS rows, SUM(downloads) AS n FROM daily_downloads WHERE brand_id = ? AND day BETWEEN ? AND ?', B(), g.from, g.until), null) : null;
  const metrics = {
    postsMeasured: has('metric_snapshots') ? n1(`SELECT COUNT(DISTINCT production_id) AS n FROM metric_snapshots WHERE brand_id = ? AND production_id IS NOT NULL AND ${pieceRows()}`, B()) : 0,
    downloads: dl && dl.rows ? Number(dl.n) || 0 : null,
    // null for a brand with no goal of its own: the pages say "No goal yet" and offer to set one, never another brand's
    goal: g?.target ?? null, goalDay: g?.until ?? null, goalFrom: g?.from ?? null,
    // what the goal counts (lib/goal-metrics.js) and where it stands: progress null = nothing has come in yet
    goalMetric: g?.metric ?? null, goalLabel: g?.label ?? null, goalUnit: g?.unit ?? null, goalDaily: g ? g.daily : null,
    progress: g ? safe(() => progress({ now, goal: g }), null) : null,
  };
  // the choices of the goal form on Signal
  const goalMetrics = Object.entries(METRICS).map(([key, m]) => ({ key, label: m.label, unit: m.unit, from: m.from }));

  // Signal: tonight's numbers as the engine holds them (typed on the dashboard or on Numbers), and what came back this
  // week (lib/measure.js), the first red row first
  // the brand's day (market.timezone), the same rule as POST /api/v1/goal/number and the goal's page
  const t = safe(() => todayOf(now instanceof Date ? now : new Date(now)), today(now));
  const tonight = {
    day: t,
    downloads: !dlOn ? null : safe(() => one('SELECT downloads FROM daily_downloads WHERE day = ? AND brand_id = ?', t, B())?.downloads ?? null, null),
    // a goal of the brand's own: the total so far typed today (lib/goal-metrics.js goal_days)
    goal: g?.metric === 'custom' ? safe(() => one('SELECT value FROM goal_days WHERE day = ? AND brand_id = ?', t, B())?.value ?? null, null) : null,
    // a daily goal that is not downloads: its count of today (lib/goal-metrics.js METRICS col)
    daily: g?.daily && g.metric !== 'downloads' ? safe(() => one(`SELECT ${METRICS[g.metric].col} AS v FROM daily_downloads WHERE day = ? AND brand_id = ?`, t, B())?.v ?? null, null) : null,
    // followers and vouchers as typed tonight (the form's values), and the followers TikTok gave for a linked account
    // today (pulled), which count over a typed one (lib/followers.js, M4 of 9 Dec 2026)
    accounts: tonightAccounts(t),
    posted: Object.fromEntries(q(`SELECT account_id, COUNT(*) AS n FROM hand_posts WHERE brand_id = ? AND date(posted_at, 'localtime') = ? AND account_id IS NOT NULL GROUP BY account_id`, [], B(), t).map(r => [r.account_id, r.n])),
  };
  const downloadDays = !dlOn ? [] : q('SELECT day, downloads FROM daily_downloads WHERE brand_id = ? ORDER BY day DESC LIMIT 14', [], B()).reverse().map(r => [r.day, r.downloads]);
  const linkRows = safe(() => links.list({ now }), []);
  const tracked = {
    count: linkRows.length, clicks7: linkRows.reduce((a, l) => a + l.clicks7, 0), byDay: safe(() => links.clicksByDay({ now }), []),
    rows: linkRows.slice(0, 8).map(l => ({ code: l.code, kind: l.kind, account: l.account_name || null, clicks7: l.clicks7, downloads: l.downloads ? l.downloads.downloads : null })),
  };

  const paidOn = safe(() => JSON.parse(one("SELECT value FROM settings WHERE key = 'paid_measurement'")?.value || '{}').on === true, false);

  // the brand's own words and faces for the client copy (public/r16): a kit field left empty comes out empty, and the client hides it
  const kit = brandCtx();
  const brand = {
    name: kit.core.name, slug: kit.core.slug, everyday: kit.identity.everyday_name,
    territories: kit.content.territories.map(t => ({ key: t.key, label: t.label, short: t.short || '' })),
    characters: kit.characters.map(c => ({ name: c.name, role: c.role || '', look: c.look || '', tag: c.tag || '', image: c.image || '' })),
    capabilities: { ...kit.capabilities },
  };

  return {
    asOf: today(now), brand,
    lastSeen: user ? lastSeen(user.id, now) : today(now),
    people: q('SELECT name FROM users ORDER BY id').map(r => r.name),
    me: user ? user.name : null,
    radar, units, batches, productions, proposals, accounts, metrics, goalMetrics,
    campaigns: has('campaigns') ? n1('SELECT COUNT(*) AS n FROM campaigns WHERE brand_id = ? AND archived_at IS NULL', B()) : 0,
    // the latest saves' covers (routes/radar.js /radar/:id/cover), for the fan and the thumbs
    thumbs: q('SELECT id FROM radar_items WHERE brand_id = ? AND archived_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 6', [], B()).map(r => `/radar/${r.id}/cover`),
    savesByDay: q('SELECT date(created_at) AS d, COUNT(*) AS n FROM radar_items WHERE brand_id = ? AND created_at IS NOT NULL GROUP BY d ORDER BY d', [], B()).map(r => [r.d, r.n]),
    postedOn: q(`SELECT u.posted_on AS d FROM board_units u JOIN board_batches b ON b.id = u.batch_id AND b.brand_id = u.brand_id WHERE u.brand_id = ? AND b.deleted_at IS NULL AND u.status = 'posted' AND u.posted_on IS NOT NULL ORDER BY u.posted_on`, [], B()).map(r => day(r.d)),
    prodByDay: q('SELECT date(created_at) AS d, COUNT(*) AS n FROM productions WHERE brand_id = ? AND created_at IS NOT NULL GROUP BY d ORDER BY d', [], B()).map(r => [r.d, r.n]),
    paid: { on: paidOn, ads: [] },
    // the Hub's TikTok card (lib/tiktok-dashboard.js hubCard): the signed-in person's brand only; no brand, no card
    tiktok: brandId ? safe(() => hubCard(brandId, now instanceof Date ? now.getTime() : now), null) : null,
    // the Hub's "Today's options" card (lib/daily-set.js hubCard): null for a brand with no daily options
    today: brandId ? safe(() => dailySet.hubCard(brandId, now), null) : null,
    nativeShare: safe(() => nativeShare(kit, 30, now instanceof Date ? now : new Date(now)), null),
    // the goal's page (lib/goal-page.js): the one place to type the goal's number, under its own name
    goalPage: { ...page, href: '/downloads' },
    tonight, downloadDays, links: tracked, measure: safe(() => week({ now }), { rows: [], red: 0, first: null }),
    // the Hub's learning card (lib/learning/hub.js): only a brand with learning on has the key
    ...(safe(() => learningOn(), false) ? { learning: safe(() => learningData(now instanceof Date ? now.getTime() : now), null) } : {}),
    tables: T,
  };
}
