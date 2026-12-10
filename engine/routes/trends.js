// Lens → Trends: the videos TikTok search found for the brand's watch terms, best outperformance first (lib/trends.js).
// Save puts one into Ideas with its lineage (source 'trend:<id>'). Everything from treg is untrusted web text: it only
// goes through html`` (escaped), never raw.
import { Router } from 'express';
import { all } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx, saveKitGroup } from '../lib/brand-kit-store.js';
import { html, page, pageHead, flash, tabs, RADAR_TABS, notFound } from '../lib/html.js';
import { requireUser, requireApprover, requireOwnLogin } from '../lib/auth.js';
import { isRadarUrl } from '../lib/platforms.js';
import * as shelf from '../lib/radar-archive.js';
import * as spend from '../lib/spend.js';
import * as trends from '../lib/trends.js';
import { addItem, savedMessage } from './radar.js';
import { canApprove } from '../lib/brand-request.js';

export const trendsRouter = Router();

const usd = n => `$${Number(n).toFixed(2)}`;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const back = (res, kind, msg) => res.redirect(`/radar/trends?${kind}=${encodeURIComponent(msg)}`);
const cut = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const age = created => {
  const h = Math.max(0, Math.floor((Date.now() / 1000 - created) / 3600));
  return h < 48 ? `${h}h` : `${Math.floor(h / 24)}d`;
};

// The scan's stop reason as the sentence a person reads. A cap stop says what the cap guard says: asking it again
// (it throws the same SpendCapError that stopped the scan) keeps one wording for it.
function scanMessage(r) {
  if (r.stopped === 'no_token') return ['err', 'Trend search is off: TREG_TOKEN is not set.'];
  if (r.stopped === 'no_terms') return ['err', 'Add a watch term first.'];
  const found = `${count(r.videos, 'video')} from ${count(r.terms, 'term')}, ${usd(r.costUsd)}`;
  if (r.stopped === 'cap') {
    let why = 'Trend data cap reached.';
    try { spend.guard('trend'); } catch (e) { if (e instanceof spend.SpendCapError) why = e.message; else throw e; }
    return ['err', `${why} Stopped after ${found}.`];
  }
  if (r.errors.length) return [r.videos ? 'ok' : 'err', `Scan finished with ${count(r.errors.length, 'failed term')}: ${r.errors[0]}. Found ${found}.`];
  return ['ok', `Scan done: ${found}.`];
}

trendsRouter.get('/radar/trends', requireUser, (req, res) => {
  const on = trends.enabled();
  const terms = trends.cleanTerms(brandCtx().content?.watch_terms);
  const list = trends.radar();
  const last = trends.lastScan();
  const sub = spend.status().sub.trend;
  res.send(page(req, 'Trends', html`
    ${flash(req)}
    ${pageHead({ title: 'Trends', lead: 'TikTok videos that beat their account, found by searching your watch terms. Save the ones worth remaking.',
      actions: on && terms.length && canApprove(req) ? html`<form method="post" action="/radar/trends/scan"><button class="primary">Scan now</button></form>` : '' })}
    ${tabs(RADAR_TABS, req.path)}
    ${on ? '' : html`<p class="muted"><b>Trend search is off: TREG_TOKEN is not set.</b> Set it on the server to search TikTok.</p>`}
    <p class="small muted">${last ? html`Last scan ${new Date(last.created_at * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${count(last.videos, 'video')} · ${usd(last.costUsd)}` : 'No scan yet'}
      · ${usd(sub.spent)} of ${sub.cap === null ? 'no cap' : usd(sub.cap)} this month</p>
    <section class="card"><h2>Watch terms</h2>
      <form method="post" action="/radar/trends/terms">
        <label for="terms">One search term per line (up to ${trends.MAX_WATCH_TERMS}, 2-60 characters each)</label>
        <textarea id="terms" name="terms" rows="5">${terms.join('\n')}</textarea>
        <div class="form-actions row"><button>Save terms</button></div>
      </form></section>
    ${!list.length ? (!terms.length ? html`<div class="empty"><p><b>Add a watch term</b></p><p>Write what your audience searches for in the form above, then scan.</p></div>`
      : html`<div class="empty"><p><b>No videos yet.</b></p><p>${on ? 'Scan now to search TikTok for your terms.' : 'They come once the search is on.'}</p></div>`)
        : html`<section class="card"><div class="table-wrap"><table class="tbl">
          <thead><tr><th>#</th><th>Author</th><th>Description</th><th class="num">Plays</th><th class="num">Followers</th><th class="num">Age</th><th class="num">Score</th><th>Term</th><th></th></tr></thead>
          <tbody>${list.map((v, i) => html`<tr>
            <td class="num">${i + 1}</td>
            <td>${v.share_url && isRadarUrl(v.share_url) ? html`<a href="${v.share_url}" target="_blank" rel="noopener noreferrer">@${v.author || '?'}</a>` : html`@${v.author || '?'}`}</td>
            <td>${cut(v.desc, 120)}</td>
            <td class="num">${(v.plays ?? 0).toLocaleString('en-US')}</td>
            <td class="num">${v.followers === null || v.followers === undefined ? '–' : v.followers.toLocaleString('en-US')}</td>
            <td class="num">${age(v.created_at)}</td>
            <td class="num">${v.score.toFixed(1)}×</td>
            <td>${v.term}</td>
            <td class="num">${v.saved ? html`<span class="pill ok">Saved</span>`
              : html`<form method="post" action="/radar/trends/save"><input type="hidden" name="id" value="${v.id}"><button class="small">Save</button></form>`}</td>
          </tr>`)}</tbody></table></div></section>`}
  `));
});

trendsRouter.post('/radar/trends/terms', requireUser, (req, res) => {
  const terms = trends.cleanTerms(String(req.body?.terms ?? '').split(/\r?\n/));
  try { saveKitGroup(B(), 'content', { ...brandCtx().content, watch_terms: terms }); } catch (e) { return back(res, 'err', e.message); }
  back(res, 'ok', terms.length ? `Watching ${count(terms.length, 'term')}.` : 'No watch terms: nothing is searched.');
});

// A scan is paid, so only the approver runs it, signed in with their own login (product ruling), like the other paid routes.
trendsRouter.post('/radar/trends/scan', requireUser, requireApprover, requireOwnLogin, async (req, res) => {
  const [kind, msg] = scanMessage(await trends.scan('manual'));
  back(res, kind, msg);
});

// The idea this brand already has for a TikTok id, whatever the url form (?lang=en, a short link made long): by its
// lineage tag, or by /video/<id> in the url with no longer number after it. ids come from trend_videos: digits only.
function savedAs(id) {
  return all(`SELECT id, url, source FROM radar_items WHERE brand_id = ? AND (source = ? OR url LIKE ?) ORDER BY id`, B(), `trend:${id}`, `%/video/${id}%`)
    .find(r => r.source === `trend:${id}` || new RegExp(`/video/${id}(?!\\d)`).test(r.url));
}

trendsRouter.post('/radar/trends/save', requireUser, (req, res) => {
  const id = String(req.body?.id ?? '');
  const v = /^\d+$/.test(id) ? trends.radar({ limit: Infinity }).find(x => x.id === id) : null;
  if (!v) return res.status(404).send(notFound(req));
  // Never a second save or a second paid analysis for a video the brand already has.
  const have = savedAs(id);
  if (have) {
    const restored = shelf.restore(have.id).length > 0;
    return back(res, 'ok', restored ? 'Already in Ideas. It was archived: it is back in the list.' : 'Already in Ideas.');
  }
  const url = isRadarUrl(v.share_url) ? v.share_url : `https://www.tiktok.com/@${v.author || 'tiktok'}/video/${id}`;
  try {
    // saved, not read: its reading waits for a yes to its estimate on its page (routes/radar.js addItem)
    const r = addItem({ url, why: `${v.term} · ${v.score.toFixed(1)}× outperformance`, signal: 'save', source: `trend:${id}` }, req.user.id);
    return back(res, 'ok', savedMessage(r));
  } catch (e) { return back(res, 'err', e.message); }
});
