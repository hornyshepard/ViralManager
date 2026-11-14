// The TikTok statistics dashboard (lib/tiktok-dashboard.js builds the numbers; this file only shows them).
//   GET  /tiktok?window=7d|28d|all&vetto=1  → the page: target and pace, organic tiles and daily charts, the post table
//        with hit/miss, paid tiles, the sources with their health. Owners and editors see the target form; only owners
//        see the connect buttons; viewers see no forms.
//   POST /tiktok/target.json { month: 'YYYY-MM', views }  → the brand's views-per-month target. Owners and editors only.
//        A fetch that wants JSON (wantsJson, lib/html.js) gets JSON back; the page's form gets a redirect to /tiktok with ?ok= or ?err=.
// A target is a whole number, 0 or more; no target is null (lib/tiktok-store.js), and no default number lives in code.
// Free: no TikTok call on this page. An unknown number shows as "Not available", never as 0.
import { Router } from 'express';
import { html, raw, page, pageHead, flash, wantsJson } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { membershipOf } from '../lib/onboarding.js';
import { one } from '../lib/db.js';
import * as store from '../lib/tiktok-store.js';
import { load, localDay, WINDOWS, DEFAULT_WINDOW, HIT, MISS, MIN_EARLIER } from '../lib/tiktok-dashboard.js';

export const tiktokRouter = Router();
const CSS_V = Date.now().toString(36);
const css = raw(`<link rel="stylesheet" href="/static/tiktok.css?v=${CSS_V}">`);
const canEdit = m => Boolean(m && ['owner', 'editor'].includes(m.role));

tiktokRouter.post('/tiktok/target.json', requireUser, (req, res) => {
  const form = !wantsJson(req);
  const back = (kind, text) => res.redirect(`/tiktok?${kind}=${encodeURIComponent(text)}`);
  const m = membershipOf(req.user, req.session);
  if (!canEdit(m)) return form ? back('err', 'Only a brand owner or editor can set the target.') : res.status(403).json({ error: 'Only a brand owner or editor can set the target.' });
  const { month, views } = req.body || {};
  try { store.setTarget(m.brand_id, 'views', month, views, req.user.id); }
  catch (e) { return form ? back('err', e.message) : res.status(400).json({ error: e.message }); }   // setTarget's sentences: "A month looks like 2026-11." / "A target is a whole number, 0 or more."
  if (form) return back('ok', `Target saved: ${Number(views).toLocaleString('en')} views in ${month}.`);
  res.json({ ok: true, month, views: Number(views) });
});

// ---------------------------------------------------------------- numbers in words
const NA = 'Not available';
const count = v => (v === null || v === undefined ? NA : Math.round(v).toLocaleString('en'));
const pct = (v, d = 1) => (v === null || v === undefined ? NA : `${(v * 100).toFixed(d)}%`);
const per1000 = v => (v === null || v === undefined ? NA : v.toFixed(1));
const money = (v, cur) => {
  if (v === null || v === undefined) return NA;
  const s = v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return cur === 'EUR' ? `€${s}` : cur === 'USD' ? `$${s}` : `${s}${cur && cur !== 'mixed' ? ` ${cur}` : ''}`;
};
const change = (t, label) => {
  if (!label) return 'No earlier period to compare';
  if (t.change === null) return `No comparison with ${label}`;
  const p = Math.round(Math.abs(t.change) * 100);
  return `${t.change > 0 ? '+' : t.change < 0 ? '−' : ''}${p}% vs ${label}`;
};
const dayLabel = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthLabel = m => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const when = iso => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : 'never');

const WINDOW_LABEL = { '7d': 'Last 7 days', '28d': 'Last 28 days', all: 'All time' };
const PREVIOUS_LABEL = { '7d': 'the 7 days before', '28d': 'the 28 days before' };
const SOURCE = {
  tiktok_business: ['TikTok for Business', 'Organic numbers of the business account: views, reach, followers, saves.'],
  tiktok_ads: ['TikTok ads', 'Paid numbers: spend, impressions, views bought.'],
  tiktok_display: ['TikTok accounts (Display)', 'Public counts of each connected account’s posts: views, likes, comments, shares.'],
};
const HEALTH = { ok: ['ok', 'Working'], stale: ['warn', 'No new numbers for 36 hours'], failing: ['bad', 'The last pull failed'], never: ['warn', 'No pull yet'] };
const LABEL = { hit: ['ok', 'Hit'], miss: ['bad', 'Miss'], normal: ['tint', 'Normal'], boosted: ['warn', 'Boosted'] };
// Why a post has no score, in plain words (the note lib/tiktok-dashboard.js gives each post).
const NOTE = {
  'too new': 'Under 48 hours old: the score comes once it has had 48 hours.',
  'too few earlier posts': `Fewer than ${MIN_EARLIER} earlier posts in this format to compare with.`,
  'no snapshot near 48 h': 'No view count was taken near its 48th hour.',
  'no post time': 'TikTok gave no post time, so its 48 hours cannot be found.',
  'earlier posts have 0 views': 'The earlier posts have 0 views, so there is nothing to compare with.',
  'boosted: paid views': 'Boosted: paid views would skew the score, so it is not scored.',
};
// A post's link only when it is https on a TikTok host; anything else (javascript:, http:, another site) is no link.
const safeUrl = u => { try { const x = new URL(String(u)); return x.protocol === 'https:' && /(^|\.)tiktok\.com$/i.test(x.hostname) ? x.href : null; } catch { return null; } };
const noteText = n => NOTE[n] || (n ? `No score: ${n}.` : 'No score yet.');

// ---------------------------------------------------------------- parts of the page
const link = (q, over) => {
  const p = new URLSearchParams();
  const next = { ...q, ...over };
  if (next.window && next.window !== DEFAULT_WINDOW) p.set('window', next.window);
  if (next.vetto) p.set('vetto', '1');
  const s = p.toString();
  return `/tiktok${s ? `?${s}` : ''}`;
};

function targetCard(t, month, m) {
  const form = canEdit(m) ? html`<form method="post" action="/tiktok/target.json" class="tt-target-form">
      <input type="hidden" name="month" value="${month}">
      <label>Views in ${monthLabel(month)} <input type="number" name="views" min="0" step="1" inputmode="numeric" required value="${t ? t.target : ''}"></label>
      <button class="small">${t ? 'Change target' : 'Set target'}</button></form>` : '';
  if (!t) {
    return html`<section class="card" id="target"><div class="card-head"><h2>Target</h2></div>
      <p class="tt-ask">No target for ${monthLabel(month)}. Set the views this month should reach, and the page shows the pace to get there.</p>
      ${form || html`<p class="tt-muted">Ask a brand owner or editor to set it.</p>`}</section>`;
  }
  const done = t.so_far === null ? null : Math.min(100, t.target ? (t.so_far / t.target) * 100 : 100);
  return html`<section class="card" id="target"><div class="card-head"><h2>Target: ${count(t.target)} views in ${monthLabel(t.month)}</h2>
      ${t.reached ? html`<span class="pill ok">Reached</span>` : ''}</div>
    ${done === null ? html`<p class="tt-muted">No views counted this month yet.</p>` : html`<div class="bar" role="img" aria-label="${Math.round(done)}% of the target"><i style="width:${done}%"></i></div>`}
    <div class="stats">
      <div class="stat"><b>${count(t.so_far)}</b><span>So far</span></div>
      <div class="stat"><b>${count(t.remaining)}</b><span>Remaining</span></div>
      <div class="stat"><b>${t.days_left}</b><span>Days left, today included</span></div>
      <div class="stat"><b>${count(t.per_day_needed)}</b><span>Views a day needed</span></div>
    </div>
    ${form}</section>`;
}

const tileOf = (label, t, fmt, prev) => html`<div class="stat"><b class="${t.value === null ? 'tt-na' : ''}">${fmt(t.value)}</b><span>${label}</span><span>${change(t, prev)}</span></div>`;

function organicCard(o, prev) {
  return html`<section class="card" id="organic"><div class="card-head"><h2>Organic</h2></div>
    <div class="stats">
      ${tileOf('Views', o.views, count, prev)}
      ${tileOf('Reach', o.reach, count, prev)}
      ${tileOf('Net followers', o.net_followers, count, prev)}
      ${tileOf('Profile views', o.profile_views, count, prev)}
      ${tileOf('Engagement: (likes + comments + shares) / views', o.engagement_rate, v => pct(v), prev)}
      ${tileOf('Saves per 1,000 views', o.saves_per_1000, per1000, prev)}
    </div></section>`;
}

// A bar per day; a day with no number is a gap marked "no data", never a 0 bar. The table under it says the same.
function chart(daily, field, title) {
  const max = Math.max(0, ...daily.map(d => d[field] ?? 0));
  const known = daily.some(d => d[field] !== null);
  return html`<figure class="tt-chart"><figcaption>${title}</figcaption>
    ${known ? html`<div class="tt-bars" role="img" aria-label="${title}, one bar per day">${daily.map(d => d[field] === null
      ? html`<span class="tt-col none" title="${dayLabel(d.day)}: no data"></span>`
      : html`<span class="tt-col" title="${dayLabel(d.day)}: ${count(d[field])}"><i style="--h:${max ? (d[field] / max) * 100 : 0}%"></i></span>`)}</div>`
      : html`<p class="tt-muted">No data in this window.</p>`}</figure>`;
}

function dailyCard(daily) {
  if (!daily.length) return '';
  const cell = v => (v === null ? html`<span class="tt-muted">no data</span>` : count(v));
  return html`<section class="card" id="daily"><div class="card-head"><h2>Day by day</h2></div>
    <div class="tt-charts">${chart(daily, 'views', 'Views gained')}${chart(daily, 'followers_gained', 'Followers gained')}</div>
    <details class="tt-more"><summary>The numbers</summary><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Day</th><th class="num">Views</th><th class="num">Followers gained</th><th class="num">Followers lost</th></tr></thead>
      <tbody>${daily.map(d => html`<tr><td class="time">${dayLabel(d.day)}</td><td class="num">${cell(d.views)}${d.views_corrected ? html`<span class="n">TikTok counted down</span>` : ''}</td>
        <td class="num">${cell(d.followers_gained)}</td><td class="num">${cell(d.followers_lost)}</td></tr>`)}</tbody></table></div></details></section>`;
}

function postsCard(posts, q) {
  const filter = html`<nav class="seg" aria-label="Which posts">
    <a href="${link(q, { vetto: false })}" ${!q.vetto ? raw('aria-current="true"') : ''}>All posts</a>
    <a href="${link(q, { vetto: true })}" ${q.vetto ? raw('aria-current="true"') : ''}>Vetto’s pieces only</a></nav>`;
  const head = html`<div class="card-head"><h2>Posts</h2>${filter}</div>
    <p class="tt-muted">Score: views at 48 hours divided by the usual of the earlier posts in the same format (a weighted median, recent posts count more). Hit at ${HIT}× or more, miss at ${MISS}× or less. Boosted posts are flagged and not scored.</p>`;
  if (!posts.length) return html`<section class="card" id="posts">${head}<p class="tt-muted">${q.vetto ? 'No post made with Vetto in this window.' : 'No post in this window.'}</p></section>`;
  return html`<section class="card" id="posts">${head}<div class="table-wrap"><table class="tbl tt-posts">
    <thead><tr><th>Post</th><th class="num">Views</th><th class="num">Engagement</th><th class="num">Shares / view</th><th class="num">Saves</th><th>Score</th></tr></thead>
    <tbody>${posts.map(p => {
      const l = LABEL[p.label];
      return html`<tr>
        <td>${safeUrl(p.share_url) ? html`<a href="${safeUrl(p.share_url)}" rel="noopener" target="_blank">${p.caption || 'Untitled post'}</a>` : (p.caption || 'Untitled post')}
          <span class="n">${p.created_at ? dayLabel(p.created_at.slice(0, 10)) : 'no post time'} · ${p.format}${p.vetto ? ' · made with Vetto' : ''}${p.boosted ? ' · boosted' : ''}</span></td>
        <td class="num">${count(p.views)}</td><td class="num">${pct(p.engagement_rate)}</td><td class="num">${pct(p.share_rate, 2)}</td>
        <td class="num">${count(p.saves)}</td>
        <td>${p.score !== null && p.score !== undefined ? html`${l ? html`<span class="pill ${l[0]}">${l[1]}</span>` : ''} <span class="tt-score">${p.score.toFixed(2)}×</span>`
          : html`${p.label === 'boosted' ? html`<span class="pill warn">Boosted</span>` : ''}<span class="tt-note">${noteText(p.note)}</span>`}</td></tr>`;
    })}</tbody></table></div></section>`;
}

function paidCard(p, prev) {
  const keys = ['spend', 'impressions', 'cpm', 'cost_per_1000_views', 'hook_rate', 'rate_6s'];
  const any = keys.some(k => p[k].value !== null);
  const cur = p.currency;
  return html`<section class="card" id="paid"><div class="card-head"><h2>Paid</h2></div>
    ${!any ? html`<p class="tt-muted">No paid numbers in this window.</p>` : html`
    ${cur === 'mixed' ? html`<p class="tt-muted">The ads spent in more than one currency, so the money is not added up.</p>` : ''}
    <div class="stats">
      ${tileOf('Spend', p.spend, v => money(v, cur), prev)}
      ${tileOf('Impressions', p.impressions, count, prev)}
      ${tileOf('Cost per 1,000 impressions', p.cpm, v => money(v, cur), prev)}
      ${tileOf('Cost per 1,000 views', p.cost_per_1000_views, v => money(v, cur), prev)}
      ${tileOf('Hook rate: watched 2 s / impressions', p.hook_rate, v => pct(v), prev)}
      ${tileOf('Watched 6 s / impressions', p.rate_6s, v => pct(v), prev)}
    </div>`}</section>`;
}

function sourcesCard(sources, m) {
  const owner = m?.role === 'owner';
  const has = k => sources.some(s => s.kind === k);
  const connect = owner ? html`<div class="tt-connect">
      <a class="button small" href="/connections/tiktok-business/start">${has('tiktok_business') ? 'Reconnect TikTok for Business' : 'Connect TikTok for Business'}</a>
      <a class="button small" href="/connections/tiktok-ads/start">${has('tiktok_ads') ? 'Reconnect TikTok ads' : 'Connect TikTok ads'}</a></div>`
    : html`<p class="tt-muted">Only a brand owner can connect a source.</p>`;
  return html`<section class="card" id="sources"><div class="card-head"><h2>Sources</h2></div>
    ${sources.length ? html`<ul class="tt-sources">${sources.map(s => {
      const [name, what] = SOURCE[s.kind] || [s.kind, ''];
      const [tone, word] = HEALTH[s.health] || ['warn', s.health];
      return html`<li><div><b>${name}</b>${s.demo ? html` <span class="pill tint">Demo</span>` : ''}<span class="tt-muted">${what}</span>
          <span class="tt-muted">Last good pull: ${when(s.last_update)}${s.kind === 'tiktok_display' ? ` · ${s.accounts} account${s.accounts === 1 ? '' : 's'}` : ''}</span>
          ${s.error ? html`<span class="tt-error">${s.error}</span>` : ''}</div><span class="pill ${tone}">${word}</span></li>`;
    })}</ul>` : html`<p class="tt-muted">No source connected yet. The page fills in once TikTok for Business or a TikTok account is connected.</p>`}
    ${connect}</section>`;
}

// ---------------------------------------------------------------- the page
tiktokRouter.get('/tiktok', requireUser, (req, res) => {
  const m = membershipOf(req.user, req.session);
  const head = pageHead({ title: 'TikTok', lead: 'Views, followers and posts on TikTok, organic and paid, against this month’s target.' });
  if (!m) return res.send(page(req, 'TikTok', html`${css}${head}${flash(req)}<div class="empty"><b>No brand yet</b><p>Join or set up a brand to see its TikTok numbers.</p></div>`));
  const name = Object.hasOwn(WINDOWS, req.query.window) ? req.query.window : DEFAULT_WINDOW;
  const q = { window: name, vetto: req.query.vetto === '1' };
  const d = load(m.brand_id, name, Date.now(), { vettoOnly: q.vetto });
  const month = d.target?.month || localDay(Date.now(), one('SELECT timezone FROM brands WHERE id = ?', m.brand_id)?.timezone || null).slice(0, 7);
  const prev = d.window.previous ? PREVIOUS_LABEL[d.window.name] : null;
  const switcher = html`<nav class="seg" aria-label="Window">${Object.keys(WINDOWS).map(w =>
    html`<a href="${link(q, { window: w })}" ${w === name ? raw('aria-current="true"') : ''}>${WINDOW_LABEL[w]}</a>`)}</nav>`;
  res.send(page(req, 'TikTok', html`${css}${head}${flash(req)}
    ${d.demo ? html`<p class="tt-demo" role="note"><b>Demo data.</b> These numbers are made up to show the page. They change once a real account is connected.</p>` : ''}
    <div class="tt-window">${switcher}<span class="tt-muted">${dayLabel(d.window.from)} – ${dayLabel(d.window.to)}</span></div>
    ${targetCard(d.target, month, m)}
    ${organicCard(d.organic, prev)}
    ${dailyCard(d.daily)}
    ${postsCard(d.posts, q)}
    ${paidCard(d.paid, prev)}
    ${sourcesCard(d.sources, m)}`));
});
