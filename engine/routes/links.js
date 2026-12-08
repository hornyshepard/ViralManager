// Tracked links (lib/links.js) and the numbers the Signal dashboard saves (the measuring loop, 3 Nov 2026).
//   GET  /go/:code          public: counts a person's click and sends them on to the brand's link (Access bypass, like /d/*)
//   GET  /links             Signal → Links: every link, its address to copy, its clicks and its App Store downloads
//   POST /links             a new link; /links/bio makes the bio link of every account that has none; /links/:id/archive
//   POST /links/downloads   App Store Connect's downloads per code for a period, typed or pasted from its Campaigns CSV
//   POST /signal/goal.json     the brand's own goal (a number and a last day), set or removed from Signal
//   POST /signal/numbers.json  what the Signal dashboard types tonight: the day's downloads and each account's numbers,
//                              into the engine (lib/downloads.js, lib/account-numbers.js), not the browser
import { Router } from 'express';
import { html, raw, localTime, copyField, notFound } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { config } from '../lib/config.js';
import { all, today } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx, getBrandContext } from '../lib/brand-kit-store.js';
import * as links from '../lib/links.js';
import * as downloads from '../lib/downloads.js';
import * as accountNumbers from '../lib/account-numbers.js';
import { postingPage } from './posting.js';

export const linksRouter = Router();
const n = x => Number(x || 0).toLocaleString('en-GB');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
export const shortUrl = code => `${config.baseUrl}/go/${code}`;

// ---------------------------------------------------------------- the public address
// A brand without tracked links (capabilities.tracked_links) has no Links page and no /go addresses.
const linksOn = (req, res, next) => (brandCtx().capabilities.tracked_links ? next() : res.status(404).send(notFound(req)));

linksRouter.get('/go/:code', (req, res) => {
  const link = links.byCode(req.params.code);
  const ctx = link && getBrandContext(link.brand_id);
  const to = ctx?.capabilities.tracked_links && links.targetOf(link, ctx);
  if (!to) return res.status(404).type('text').send('This link does not exist.');
  links.click(link, { ua: req.get('user-agent') || '', ip: req.ip });
  res.set('Cache-Control', 'no-store');
  res.redirect(302, to);
});

// ---------------------------------------------------------------- Signal → Links
const accountsList = () => all(`SELECT id, name, ct FROM social_accounts WHERE brand_id = ? AND archived_at IS NULL ORDER BY position IS NULL, position, id`, B());
const trend = l => (l.clicks7 > l.clicksPrev ? '↑' : l.clicks7 < l.clicksPrev ? '↓' : '');

function linksTable(rows) {
  if (!rows.length) return html`<p class="muted">No tracked link yet. Make the bio links first: one per account, in one click.</p>`;
  return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Link</th><th>Address to paste</th><th class="num">Taps, 7 days</th><th class="num">All taps</th><th class="num">Downloads (App Store)</th><th></th></tr></thead><tbody>
    ${rows.map(l => html`<tr><td><b>${l.code}</b><span class="meta">${links.KINDS[l.kind]}${l.account_name ? ` · ${l.account_name}` : ''}${l.label && l.kind === 'ad' ? ` · ${l.label}` : ''}</span></td>
      <td>${copyField(html`<input class="copy" readonly value="${shortUrl(l.code)}" aria-label="Address of ${l.code}">`)}</td>
      <td class="num">${n(l.clicks7)} ${trend(l)}<span class="meta">${n(l.clicksPrev)} the week before</span></td>
      <td class="num">${n(l.clicks)}${l.lastClick ? html`<span class="meta">last ${l.lastClick}</span>` : ''}</td>
      <td class="num">${l.downloads ? html`${n(l.downloads.downloads)}<span class="meta">${l.downloads.from_day} to ${l.downloads.until_day}</span>` : '–'}</td>
      <td><form method="post" action="/links/${l.id}/archive" onsubmit="return confirm('Archive ${l.code}? The address stops working; its taps stay.')"><button class="link">Archive</button></form></td></tr>`)}
  </tbody></table></div>`;
}

function downloadsSection(rows, { from, until }) {
  const periods = links.periods();
  return html`<section class="card" id="downloads"><h2>Downloads per link</h2>
    <p class="small">App Store Connect counts the downloads of each code: App Analytics → Sources → Campaigns. Pick the same days there and here, then paste its CSV or type the numbers.</p>
    <form method="post" action="/links/downloads" class="grid-form metrics">
      <label>First day <input type="date" name="from" required value="${from}" max="${today()}"></label>
      <label>Last day <input type="date" name="until" required value="${until}" max="${today()}"></label>
      <label class="span2">Paste from App Store Connect <textarea name="csv" rows="4" placeholder="Campaign,Impressions,Product Page Views,First-Time Downloads&#10;tt_fmpt2_bio,1204,310,42"></textarea></label>
      ${rows.length ? html`<div class="span2"><p class="small muted">Or type them, one line per link:</p>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Link</th><th class="num">Impressions</th><th class="num">Page views</th><th class="num">Downloads</th></tr></thead><tbody>
        ${rows.map((l, i) => html`<tr><td><b>${l.code}</b><input type="hidden" name="code_${i}" value="${l.code}"></td>
          <td><input name="impressions_${i}" inputmode="numeric" maxlength="12" placeholder="unknown" aria-label="Impressions of ${l.code}"></td>
          <td><input name="page_views_${i}" inputmode="numeric" maxlength="12" placeholder="unknown" aria-label="Page views of ${l.code}"></td>
          <td><input name="downloads_${i}" inputmode="numeric" maxlength="12" placeholder="–" aria-label="Downloads of ${l.code}"></td></tr>`)}
        </tbody></table></div></div>` : ''}
      <div class="form-actions"><button class="primary">Save the period</button></div>
    </form>
    <p class="small muted">A pasted CSV wins over the typed lines. Empty is unknown, not 0. The same link and the same days typed again replace the old numbers.</p>
    ${periods.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Period</th><th class="num">Links</th><th class="num">Downloads</th><th>Saved</th><th></th></tr></thead><tbody>
      ${periods.map(p => html`<tr><td>${p.from_day} to ${p.until_day}<span class="meta">${links.ofPeriod(p.from_day, p.until_day).map(r => `${r.code} ${n(r.downloads)}`).join(' · ')}</span></td>
        <td class="num">${n(p.codes)}</td><td class="num">${n(p.downloads)}</td><td>${localTime(p.entered_at)}</td>
        <td><form method="post" action="/links/downloads/delete" onsubmit="return confirm('Remove the numbers of this period?')"><input type="hidden" name="from" value="${p.from_day}"><input type="hidden" name="until" value="${p.until_day}"><button class="link">Remove</button></form></td></tr>`)}
    </tbody></table></div>` : html`<p class="muted">No period typed yet.</p>`}
  </section>`;
}

linksRouter.get('/links', requireUser, linksOn, (req, res) => {
  const rows = links.list();
  const accounts = accountsList();
  const missingBio = accounts.filter(a => !rows.some(l => l.account_id === a.id && l.kind === 'bio'));
  const week = new Date(); week.setDate(week.getDate() - 7);
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const clicks7 = rows.reduce((s, l) => s + l.clicks7, 0);
  res.send(postingPage(req, '/links', html`
    <section class="card" id="links"><div class="card-head"><h2>Tracked links</h2>${missingBio.length ? html`<form method="post" action="/links/bio"><button class="primary">Make the bio links (${missingBio.length})</button></form>` : ''}</div>
      <div class="stats">
        <div class="stat"><b>${n(rows.length)}</b><span>${rows.length === 1 ? 'link' : 'links'} in use</span></div>
        <div class="stat"><b>${n(clicks7)}</b><span>taps in the last 7 days, people only</span></div>
        <div class="stat"><b>${n(missingBio.length)}</b><span>${missingBio.length === 1 ? 'account has' : 'accounts have'} no bio link</span></div>
      </div>
      ${linksTable(rows)}
      <p class="small muted">Paste an address in the account's bio or in the ad. A tap is counted here, then the person goes to ${rows[0] ? html`<code>${links.targetOf(rows[0]).replace(/\?.*/, '')}</code>` : 'the brand’s link'} with the code as its ct, so App Store Connect counts the downloads of that code too. Bots and link previews are not counted; no address is kept.</p>
    </section>
    <section class="card" id="new"><h2>A new link</h2>
      <form method="post" action="/links" class="grid-form">
        <label>Code <input name="code" required maxlength="30" pattern="[a-z0-9_]{1,30}" placeholder="tt_fmpt2_p3v1"></label>
        <label>Kind <select name="kind">${Object.entries(links.KINDS).map(([k, l]) => html`<option value="${k}" ${k === 'ad' ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label>Account <select name="account_id"><option value="">–</option>${accounts.map(a => html`<option value="${a.id}">${a.name}</option>`)}</select></label>
        <label>Name <input name="label" maxlength="80" placeholder="e.g. P3 V1, Chief Food Decider"></label>
        <label class="span2">Sends to (optional) <input name="target" maxlength="400" placeholder="${(brandCtx().links.target || 'https://').replace('{code}', '<code>')}"></label>
        <div class="form-actions"><button class="primary">Make the link</button></div>
      </form>
      <p class="small muted">The code is the whole ct: lower-case letters, digits and "_", at most 30 characters. Gowtham's format: tt_&lt;account&gt;_bio for a bio, tt_&lt;account&gt;_&lt;ad&gt; for an ad.</p>
    </section>
    ${downloadsSection(rows, { from: today(week), until: today(yesterday) })}`, {
    lead: html`Every tap on a link, and the downloads each link brings.` }));
});

linksRouter.post('/links', requireUser, linksOn, (req, res) => {
  try {
    const l = links.add(req.body || {}, req.user.id);
    back(res, '/links#links', `Made ${l.code}. Paste ${shortUrl(l.code)} where it goes.`);
  } catch (e) { back(res, '/links#new', e.message, true); }
});

linksRouter.post('/links/bio', requireUser, linksOn, (req, res) => {
  const made = links.makeBioLinks(req.user.id);
  back(res, '/links#links', made.length ? `Made ${made.map(l => l.code).join(', ')}. Paste each in its account's bio.` : 'Every account already has its bio link.', !made.length);
});

linksRouter.post('/links/:id/archive', requireUser, linksOn, (req, res) => {
  const ok = links.archive(req.params.id);
  back(res, '/links#links', ok ? 'Archived. The address no longer sends anyone on; its taps stay.' : 'That link was already archived.', !ok);
});

linksRouter.post('/links/downloads', requireUser, linksOn, (req, res) => {
  const b = req.body || {};
  try {
    const pasted = String(b.csv || '').trim();
    const rows = pasted ? links.parseCampaigns(pasted)
      : Object.keys(b).filter(k => /^code_\d+$/.test(k)).map(k => { const i = k.slice(5); return { code: b[k], impressions: b[`impressions_${i}`], page_views: b[`page_views_${i}`], downloads: b[`downloads_${i}`] }; });
    const r = links.saveDownloads({ from: b.from, until: b.until, rows, source: pasted ? 'csv' : 'asc' }, req.user.id);
    back(res, '/links#downloads', `Saved ${r.saved} ${r.saved === 1 ? 'link' : 'links'} for ${b.from} to ${b.until}${r.replaced ? ` (${r.replaced} replaced)` : ''}.`);
  } catch (e) { back(res, '/links#downloads', e.message, true); }
});

linksRouter.post('/links/downloads/delete', requireUser, linksOn, (req, res) => {
  const k = links.removePeriod(req.body?.from, req.body?.until);
  back(res, '/links#downloads', k ? 'Removed the numbers of that period.' : 'That period had no numbers.', !k);
});

// ---------------------------------------------------------------- the brand's goal, set on Signal
// { metric?, name?, value: "1500", until: "YYYY-MM-DD", from? } sets this brand's target (lib/downloads.js saveGoal;
// metric from lib/goal-metrics.js, name for a goal of its own); { clear: true } removes it. Each brand has its own: a new
// brand starts with none.
linksRouter.post('/signal/goal.json', requireUser, (req, res) => {
  const b = req.body || {};
  try {
    if (b.clear) { downloads.clearGoal(); return res.json({ ok: true, goal: null }); }
    res.json({ ok: true, goal: downloads.saveGoal({ metric: b.metric || undefined, name: b.name, value: b.value, until: b.until, from: b.from }) });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

// ---------------------------------------------------------------- what the Signal dashboard types tonight
// { day?, downloads?: "52" | "", goal?: "120", daily?: "9", accounts?: { <id>: { followers, vouchers } } }. goal is the total so far of a
// goal of the brand's own (lib/downloads.js saveProgress), saved under today. The fields not sent keep their value:
// the dashboard has no place for store visits or link clicks, so they are never wiped from here.
linksRouter.post('/signal/numbers.json', requireUser, (req, res) => {
  const b = req.body || {};
  const day = DAY.test(String(b.day || '')) ? String(b.day) : today();
  try {
    const saved = {};
    if (b.downloads !== undefined && String(b.downloads).trim() !== '') {
      const old = downloads.get(day) || {};
      const r = downloads.save({ ...old, day, downloads: b.downloads, source: old.source }, req.user.id);
      saved.downloads = r.downloads;
    }
    if (b.goal !== undefined && String(b.goal).trim() !== '') saved.goal = downloads.saveProgress(b.goal, req.user.id, { note: b.note }).value;
    // a daily goal that is not downloads (sign-ups, store visits, vouchers): its count of the day, in the same place
    if (b.daily !== undefined && String(b.daily).trim() !== '') saved.daily = downloads.typeGoalNumber(b.daily, req.user.id, { day, note: b.note }).value;
    const accs = b.accounts && typeof b.accounts === 'object' ? b.accounts : {};
    saved.accounts = 0;
    for (const [id, v] of Object.entries(accs)) {
      if (!/^\d+$/.test(id) || !v || typeof v !== 'object') continue;
      const typed = { followers: accountNumbers.countOf(v.followers, 'Followers'), vouchers: accountNumbers.countOf(v.vouchers, 'Vouchers') };
      if (typed.followers === null && typed.vouchers === null) continue;
      const old = accountNumbers.get(id, day) || {};
      accountNumbers.save(id, day, { followers: typed.followers ?? old.followers ?? null, link_clicks: old.link_clicks ?? null, vouchers: typed.vouchers ?? old.vouchers ?? null }, req.user.id);
      saved.accounts++;
    }
    // the goal's number answers from the same function as POST /api/v1/goal/number, so the step reads the same tables
    if (saved.goal !== undefined || saved.daily !== undefined) downloads.goalNumber({ day });
    res.json({ ok: true, day, saved });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
