import { Router } from 'express';
import { one, all, json } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { brandVersionOf, whyForBrandOf } from '../lib/legacy-names.js';
import { html, raw, page, pageHead, flash, localTime, tabs, RADAR_TABS, notFound } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as anatomy from '../lib/anatomy.js';
import * as brands from '../lib/brands.js';
import { analysisUsd } from '../lib/analysis-cost.js';
import { modes } from '../lib/config.js';
// A study reads every video it lists, one analysis each: the estimate is on the choice, so pressing Study is the yes to it.
const studyUsd = n => (modes.claude === 'demo' ? '' : `, about $${(n * analysisUsd()).toFixed(2)}`);

export const brandsRouter = Router();

const x = s => (s.median === null ? '–' : `${s.median.toFixed(1)}×`);
// Paid reach makes tiny share rates (190 shares on 7.4M views): show them, not 0.00%.
const pc = s => (s.median === null ? '–' : s.median > 0 && s.median < 0.0001 ? `${(s.median * 100).toPrecision(2)}%` : `${(s.median * 100).toFixed(2)}%`);
const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
const pathOf = key => { const { platform, handle } = brands.splitKey(key); return `/radar/brands/${platform}/${encodeURIComponent(handle)}`; };
const ids = list => html`${(list || []).map(id => html`<a href="/radar/${id}">#${id}</a> `)}`;
const statusOf = p => (!p ? html`<span class="muted">no profile</span>` : p.status === 'pending' ? 'writing…' : p.status === 'error' ? html`<span class="bad-text">failed</span>` : `profile ${localTime(p.updated_at)}`);

// ---------------------------------------------------------------- list, study, compare
brandsRouter.get('/radar/brands', requireUser, (req, res) => {
  const me = brandCtx().core.name;
  const list = brands.accounts();
  const comparisons = all('SELECT * FROM brand_comparisons WHERE brand_id = ? ORDER BY id DESC LIMIT 10', B());
  const pending = list.some(a => a.profile?.status === 'pending') || all(`SELECT id FROM radar_items WHERE brand_id = ? AND signal = 'study' AND analysis_status = 'pending'`, B()).length > 0;
  res.send(page(req, 'Accounts', html`
    ${pageHead({ title: 'Accounts', lead: `Brands and creators, by account: what they post, how they win, and what ${me} can remake.` })}
    ${tabs(RADAR_TABS, req.path)}
    ${flash(req)}
    <section class="card">
      <h2>Study a TikTok account</h2>
      <form method="post" action="/radar/brands/study" class="row" data-busy="Listing the account's videos. This can take up to 2 minutes; keep this page open.">
        <input name="account" placeholder="@barstoolsports or the account link" required>
        <select name="count">${[6, 12, 20, 30].map(n => html`<option value="${n}" ${n === 12 ? raw('selected') : ''}>last ${n} videos${studyUsd(n)}</option>`)}</select>
        <button class="primary">Study</button>
      </form>
      <details class="a-more"><summary>How a study works</summary><p class="small muted">Each video is downloaded, measured and analysed like a save (about a minute and one Claude call each, about $${analysisUsd().toFixed(2)} a video: the total is on the choice before you press Study), then the video file is deleted. Studied videos stay out of Tensions and of the concepts' inspiration, which keep to your saves. Instagram accounts cannot be listed without a logged-in session. Every claim in a profile cites the videos it rests on.</p></details>
    </section>
    ${(() => {
      const isStudied = a => a.studied > 0 || a.profile;
      const studied = list.filter(isStudied), others = list.filter(a => !isStudied(a));
      const head = withPick => html`<thead><tr>${withPick ? html`<th></th>` : ''}<th>Account</th><th class="num">Videos</th><th class="num"><abbr title="The video's views divided by the median views of the creator's last 30 videos. 10× = ten times their usual.">× creator median</abbr></th><th class="num"><abbr title="Shares divided by views.">Share rate</abbr></th><th>Profile</th></tr></thead>`;
      const row = (a, withPick) => html`<tr>
          ${withPick ? html`<td>${a.profile?.status === 'done' ? html`<input type="checkbox" name="keys" value="${a.key}" aria-label="Compare ${a.name}">` : ''}</td>` : ''}
          <td><a href="${pathOf(a.key)}"><b>${a.name}</b></a><br><span class="small muted">${a.platform} @${a.handle}</span></td>
          <td class="num">${a.n}<br><span class="small muted">${a.saves} saved · ${a.studied} studied</span></td>
          <td class="num">${x(a.outlier)}<span class="n">n=${a.outlier.n}</span></td>
          <td class="num">${pc(a.shareRate)}<span class="n">n=${a.shareRate.n}</span></td>
          <td class="small">${statusOf(a.profile)}</td></tr>`;
      if (!list.length) return html`<section class="card"><h2>Accounts</h2><p class="muted">No accounts yet. Save videos to the Radar or study an account.</p></section>`;
      return html`
      <section class="card">
        <div class="card-head"><h2>Studied accounts</h2><span class="muted small">${studied.length}</span></div>
        ${studied.length ? html`<form method="post" action="/radar/brands/compare">
          <div class="table-wrap"><table class="tbl">${head(true)}<tbody>${studied.map(a => row(a, true))}</tbody></table></div>
          <div class="row compare-row"><button>Compare the ticked accounts (2-4)</button><span class="small muted">Only accounts with a written profile can be compared.</span></div>
        </form>` : html`<p class="muted">None yet. Study an account above.</p>`}
      </section>
      ${others.length ? html`<details class="card"><summary>Accounts from your saves <span class="muted">· ${others.length}</span></summary>
        <div class="table-wrap"><table class="tbl">${head(false)}<tbody>${others.map(a => row(a, false))}</tbody></table></div></details>` : ''}`;
    })()}
    ${comparisons.length ? html`<section class="card"><h2>Comparisons</h2><ul class="plain">${comparisons.map(c => html`<li>
      <a href="/radar/brands/compare/${c.id}">${json(c.keys, []).map(k => brands.splitKey(k).handle).join(' · ')}</a>
      <span class="small muted">${c.status === 'done' ? localTime(c.created_at) : c.status}</span></li>`)}</ul></section>` : ''}
  `, { refresh: pending ? 6 : 0 }));
});

brandsRouter.post('/radar/brands/study', requireUser, async (req, res) => {
  try {
    const r = await brands.study(req.body.account, req.body.count, req.user.id);
    back(res, pathOf(r.key), `${r.added} new video${r.added === 1 ? '' : 's'} of ${r.listed} listed are being analysed, one at a time${r.listed > r.added ? ` (${r.listed - r.added} were already in the Radar)` : ''}.`);
  } catch (e) { back(res, '/radar/brands', e.message, true); }
});

brandsRouter.post('/radar/brands/compare', requireUser, (req, res) => {
  try {
    const keys = [].concat(req.body.keys || []);
    if (keys.length > 4) throw new Error('Compare at most 4 accounts at a time.');
    res.redirect(`/radar/brands/compare/${brands.startComparison(keys)}`);
  } catch (e) { back(res, '/radar/brands', e.message, true); }
});

// before /radar/brands/:platform/:handle, which would read "compare" as a platform
brandsRouter.get('/radar/brands/compare/:id', requireUser, (req, res) => {
  const c = one('SELECT * FROM brand_comparisons WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!c) return res.status(404).send(notFound(req));
  const r = json(c.result, null);
  const me = brandCtx().core.name;
  const name = k => { const a = brands.account(k); return a ? html`<a href="${pathOf(k)}">${a.name}</a>` : k; };
  res.send(page(req, 'Comparison', html`
    ${pageHead({ back: ['/radar/brands', 'Accounts'], title: `Comparing ${json(c.keys, []).map(k => brands.splitKey(k).handle).join(', ')}` })}
    ${c.status === 'pending' ? html`<p class="muted">Claude is comparing the profiles…</p>` : ''}
    ${c.status === 'error' ? html`<p class="bad-text">${c.error}</p>` : ''}
    ${r ? html`
      <section class="card"><h2>What they share</h2><ul>${r.shared.map(s => html`<li>${s.pattern} <span class="small muted">· ${s.accounts.map(name)}</span></li>`)}</ul></section>
      <section class="card"><h2>Where they split</h2>${r.divergences.map(d => html`<h3>${d.topic}</h3><ul>${d.positions.map(p => html`<li>${name(p.account)}: ${p.stance}</li>`)}</ul>`)}</section>
      <section class="card"><h2>Only one of them does it</h2><ul>${r.unique.map(u => html`<li>${name(u.account)}: ${u.move}</li>`)}</ul></section>
      <section class="card"><h2>What ${me} takes</h2><ul>${r.take.map(t => html`<li><b>${t.move}</b> <span class="small muted">from ${t.from.map(name)}</span><br>${whyForBrandOf(t)}</li>`)}</ul>
        <p class="small muted">Remade with ${me}'s own situations and codes, never their footage, sound or characters (${c.mode === 'demo' ? 'demo mode' : 'Claude'}).</p></section>` : ''}
  `, { refresh: c.status === 'pending' ? 5 : 0 }));
});

// ---------------------------------------------------------------- one account
brandsRouter.get('/radar/brands/:platform/:handle', requireUser, (req, res) => {
  const key = `${req.params.platform}:${String(req.params.handle).toLowerCase()}`;
  const a = brands.account(key);
  if (!a) return res.status(404).send(page(req, 'Brands', html`<a class="crumb" href="/radar/brands">← Accounts</a><p>No videos from ${key} in the Radar.</p>`));
  const me = brandCtx().core.name;
  const pr = one('SELECT * FROM brand_profiles WHERE key = ? AND brand_id = ?', key, B());
  const p = json(pr?.profile, null);
  const mix = brands.labelMix(a.rows);
  const fresh = pr ? a.rows.filter(r => !json(pr.item_ids, []).includes(r.id)).length : 0;
  const studying = all(`SELECT id FROM radar_items WHERE brand_id = ? AND id IN (${a.ids.map(() => '?').join(',')}) AND analysis_status = 'pending'`, B(), ...a.ids).length;
  const items = new Map(all(`SELECT id, analysis FROM radar_items WHERE brand_id = ? AND id IN (${a.ids.map(() => '?').join(',')})`, B(), ...a.ids).map(i => [i.id, json(i.analysis, {})]));
  res.send(page(req, 'Accounts', html`
    ${pageHead({ back: ['/radar/brands', 'Accounts'], title: a.name,
      lead: html`<a href="${brands.profileUrl(key)}" target="_blank" rel="noopener">${a.platform} @${a.handle}</a> · ${a.n} video${a.n === 1 ? '' : 's'} (${a.saves} saved, ${a.studied} studied)${studying ? ` · ${studying} still being analysed` : ''}` })}
    ${flash(req)}
    <div class="p-kpis acct-kpis">
      <div><b>${x(a.outlier)}</b><span>the creator's median · n=${a.outlier.n}</span></div>
      <div><b>${pc(a.shareRate)}</b><span>share rate · n=${a.shareRate.n}</span></div>
      <div><b>${a.analyzed}/${a.n}</b><span>analysed</span></div>
      ${a.platform === 'tiktok' ? html`<form method="post" action="/radar/brands/study" class="row acct-study"><input type="hidden" name="account" value="@${a.handle}">
        <select name="count" aria-label="How many videos">${[6, 12, 20, 30].map(n => html`<option value="${n}" ${n === 12 ? raw('selected') : ''}>last ${n} videos${studyUsd(n)}</option>`)}</select>
        <button class="small">Study this account</button></form>` : ''}
    </div>
    <section class="card">
      <div class="row between"><h2>Profile</h2>
        <form method="post" action="${pathOf(key)}/profile"><button class="${p ? '' : 'primary'}" ${pr?.status === 'pending' || !a.rows.length ? raw('disabled') : ''}>${p ? 'Write again' : 'Write the profile'}</button></form></div>
      ${pr?.status === 'pending' ? html`<p class="muted">Claude is reading the ${a.rows.length} analysed videos…</p>` : ''}
      ${pr?.status === 'error' ? html`<p class="bad-text">${pr.error}</p>` : ''}
      ${fresh ? html`<p class="small warn-text">${fresh} video${fresh === 1 ? ' was' : 's were'} analysed after this profile was written.</p>` : ''}
      ${p ? html`
        <p class="lead">${p.summary}</p>
        ${p.confidence === 'thin' ? html`<p class="small warn-text">Thin evidence: fewer than 5 videos. Study the account for a profile worth acting on.</p>` : ''}
        <h3>How they win</h3><ul>${p.how_they_win.map(w => html`<li>${w.claim} <span class="small muted">${w.evidence}</span> ${ids(w.ids)}</li>`)}</ul>
        <h3>Playbook: what ${me} can remake</h3>
        <div class="a-adapt">${p.playbook.map((s, k) => html`<div><span class="a-n">${k + 1}</span><b>${s.structure}</b>
          <p class="small">${s.how_it_goes}</p><p class="small"><span class="muted">${me} version:</span> ${brandVersionOf(s)}</p><p class="small muted">${ids(s.ids)}</p></div>`)}</div>
        <div class="a-keep"><div><h4>Only they do</h4><p>${p.signature}</p></div><div><h4>They never do</h4><p>${p.never_do}</p></div></div>
        <p class="small muted">Written ${localTime(pr.updated_at)} from ${json(pr.item_ids, []).length} videos (${pr.mode === 'demo' ? 'demo mode' : 'Claude'}).</p>`
      : pr?.status !== 'pending' ? html`<p class="muted">No profile yet. One Claude call reads the analysed videos and writes how they win, a playbook and the white space.</p>` : ''}
    </section>
    <details class="card"><summary>Label mix</summary>
      ${Object.keys(mix).length ? html`<table class="tbl"><tbody>${Object.entries(mix).map(([k, l]) => html`<tr><th>${anatomy.DIMENSIONS[k].label}</th>
        <td>${l.map(([v, n]) => html`<a class="pill" href="/radar/patterns?d=${k}">${anatomy.label(v)} ×${n}</a> `)}</td></tr>`)}</tbody></table>`
      : html`<p class="muted">No labelled videos yet.</p>`}
    </details>
    <section class="card"><h2>Videos</h2><ul class="plain small">${a.ids.map(id => { const r = a.rows.find(z => z.id === id); const an = items.get(id);
      return html`<li><a href="/radar/${id}">#${id}</a> ${an?.format_name || html`<span class="muted">not analysed yet</span>`}${r?.outlier != null ? ` · ${r.outlier}× creator median` : ''}${r?.source === 'study' ? html` <span class="pill">studied</span>` : ''}</li>`; })}</ul></section>
  `, { refresh: pr?.status === 'pending' || studying ? 6 : 0 }));
});

brandsRouter.post('/radar/brands/:platform/:handle/profile', requireUser, (req, res) => {
  const key = `${req.params.platform}:${String(req.params.handle).toLowerCase()}`;
  try { brands.startProfile(key); back(res, pathOf(key), 'Writing the profile.'); } catch (e) { back(res, pathOf(key), e.message, true); }
});
