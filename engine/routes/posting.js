// A finished production to the TikTok drafts (lib/ailabel.js, lib/tiktok.js). For an AI-made video the AI label tick is
// optional: without it the page warns and the draft still goes. The page shows whether it was ticked, by whom and when.
// Once it is posted, a person pastes the post's link, so its numbers are pulled from TikTok (lib/posted.js).
// FeedMe's downloads per day (lib/downloads.js): typed on /downloads, and summed against the month's target.
import { Router } from 'express';
import { html, raw, localTime, page, pageHead, flash } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as ailabel from '../lib/ailabel.js';
import * as tiktok from '../lib/tiktok.js';
import * as posted from '../lib/posted.js';
import * as downloads from '../lib/downloads.js';

export const posting = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

// What a person adds in TikTok before posting: the AI label, and the TikTok sound when one is picked.
const inTikTok = (p, ai) => [ai && 'turns on the AI label', p.song_kind === 'tiktok' && `adds the sound "${p.song_title}"`].filter(Boolean);

// On a production's page, once its video is made.
export function draftCard(p) {
  const file = ailabel.draftFile(p);
  if (!file && !p.publish_id) return '';
  const ai = ailabel.isAi(p);
  const acct = tiktok.account();
  const steps = inTikTok(p, ai);
  return html`<section class="card" id="tiktok"><h2>TikTok draft</h2>
    ${p.publish_id ? html`<p class="small">Draft: <code>${p.publish_id}</code> · status: <b>${p.publish_status || '–'}</b></p>
      <form method="post" action="/productions/${p.id}/tiktok/status#tiktok"><button>Check the status</button></form>`
    : !acct ? html`<p class="muted">Connect an account on the <a href="/connect">TikTok</a> page to send this video to its drafts.</p>`
    : html`<form method="post" action="/productions/${p.id}/tiktok#tiktok" class="stack">
        <p class="small">Sends "${file.label}" to the TikTok inbox. Then a person opens the draft in TikTok${steps.length ? `, ${steps.join(' and ')}` : ''}, and posts it.</p>
        ${ai ? html`<label class="check"><input type="checkbox" name="ai_label" value="1"> ${ailabel.TICK}</label>
          <p class="small warn-text">${ailabel.WARNING}</p>
          <p class="small muted">A TikTok draft cannot carry the AI label, so a person turns it on in TikTok before posting. Without the tick it still goes, and this page records who sent it.</p>` : ''}
        <div class="form-actions"><button class="primary">Send to TikTok drafts</button></div></form>`}
    ${p.publish_id && acct?.mode === 'demo' && !p.tiktok_video_id && !posted.demoLink(p) ? html`<form method="post" action="/productions/${p.id}/tiktok/simulate#tiktok"><button>Demo: post the draft</button></form>` : ''}
    <p class="small">AI label: ${ailabel.labelText(p, ai)}.</p>
    ${p.publish_error ? html`<p class="bad-text small">${p.publish_error}</p>` : ''}
    ${file ? postBlock(p, acct) : ''}
  </section>`;
}

// The post on TikTok: its link and its last numbers, or the field to paste the link once it is posted.
function postBlock(p, acct) {
  const m = p.tiktok_video_id ? posted.latest(p.id) : null;
  const demo = posted.demoLink(p);
  return html`<h3 id="tiktok-post">The post</h3>
    ${p.tiktok_video_id ? html`<p class="small">Posted: ${p.tiktok_share_url ? html`<a href="${p.tiktok_share_url}" target="_blank" rel="noopener noreferrer">${p.tiktok_video_id}</a>` : p.tiktok_video_id}
      · ${posted.metricsText(m)}${m ? ` · ${localTime(m.taken_at)}` : ''}</p>
      ${acct ? html`<form method="post" action="/productions/${p.id}/tiktok/pull#tiktok"><button>Pull the numbers from TikTok</button></form>`
    : html`<p class="small muted">Connect the account on the <a href="/connect">TikTok</a> page to pull its numbers.</p>`}`
    : html`<p class="small">Once it is posted, paste the post's link here. TikTok gives the video id only after posting; then the engine pulls its views and shares every 6 hours.</p>`}
    <form method="post" action="/productions/${p.id}/tiktok/link#tiktok" class="row">
      <label class="inline">TikTok post link <input name="url" inputmode="url" required maxlength="500" placeholder="https://www.tiktok.com/@feedme/video/…" value="${p.tiktok_video_id ? '' : demo || ''}"></label>
      <button ${p.tiktok_video_id ? '' : raw('class="primary"')}>${p.tiktok_video_id ? 'Change the post' : 'Link the post'}</button></form>
    ${demo && !p.tiktok_video_id ? html`<p class="small muted">Demo: the draft is posted on the demo account, at the link above.</p>` : ''}`;
}

posting.post('/productions/:id/tiktok', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const { warning } = await ailabel.sendProduction(id, { tick: req.body?.ai_label === '1', userId: req.user.id });
    back(res, `/productions/${id}#tiktok`, `Sent. Check the notification in TikTok (inbox).${warning ? ` ${warning} Sent without the tick: recorded.` : ''}`);
  } catch (e) { back(res, `/productions/${id}#tiktok`, e.message, true); }
});

posting.post('/productions/:id/tiktok/status', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try { back(res, `/productions/${id}#tiktok`, `Status: ${await ailabel.statusOf(id)}`); } catch (e) { back(res, `/productions/${id}#tiktok`, e.message, true); }
});

posting.post('/productions/:id/tiktok/link', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const r = await posted.link(id, req.body?.url);
    back(res, `/productions/${id}#tiktok`, r.measured ? 'Linked. The first numbers were pulled.' : 'Linked. Connect the TikTok account to pull its numbers.');
  } catch (e) { back(res, `/productions/${id}#tiktok`, e.message, true); }
});

posting.post('/productions/:id/tiktok/pull', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try { await posted.pullOne(id); back(res, `/productions/${id}#tiktok`, 'Numbers updated.'); } catch (e) { back(res, `/productions/${id}#tiktok`, e.message, true); }
});

posting.post('/productions/:id/tiktok/simulate', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try { posted.simulate(id); back(res, `/productions/${id}#tiktok`, 'Demo: the draft is posted. Link the post below.'); } catch (e) { back(res, `/productions/${id}#tiktok`, e.message, true); }
});

// ---------------------------------------------------------------- downloads per day
const n = x => Number(x || 0).toLocaleString('en-GB');
const plural = (k, one, many) => `${n(k)} ${k === 1 ? one : many}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Where the month stands against the target (lib/downloads.js summary), with the past days still to type.
export function downloadsCard(s = downloads.summary(), { form = false } = {}) {
  const day = downloads.dayLabel;
  const done = s.left === 0;
  return html`<section class="card" id="downloads"><div class="card-head"><h2>${form ? 'This month' : 'Downloads'}</h2>${form ? '' : html`<a class="button" href="/downloads#type">Type a day</a>`}</div>
    <div class="stats">
      <div class="stat"><b>${n(s.total)}</b><span>of ${n(s.target)}, counted from ${day(s.from)}</span></div>
      <div class="stat"><b>${s.daysLeft}</b><span>${s.daysLeft === 1 ? 'day' : 'days'} left until ${day(s.until)}${s.todayIn ? ', from tomorrow' : ', today included'}</span></div>
      <div class="stat"><b>${done ? 'Done' : n(s.perDay)}</b><span>${done ? 'the target is reached' : 'downloads a day needed from now'}</span></div>
    </div>
    <p class="small">${s.last ? `Last day typed: ${day(s.last.day)}, ${plural(s.last.downloads, 'download', 'downloads')}.` : 'No day typed yet.'}${s.pace !== null && !done ? ` At the average so far (${n(s.average)} a day): about ${n(s.pace)} by ${day(s.until)}.` : ''}${s.signups || s.vouchers ? ` Sign-ups: ${n(s.signups)} · vouchers used: ${n(s.vouchers)}.` : ''}</p>
    ${s.missing.length ? html`<p class="small warn-text">No numbers yet for ${s.missing.map((d, i) => html`${i ? ', ' : ''}<a href="/downloads?day=${d}#type">${day(d)}</a>`)}.</p>` : ''}
    ${s.todayIn ? '' : html`<p class="small muted">Today's downloads are typed in the evening, at 18:00.</p>`}
  </section>`;
}

posting.get('/downloads', requireUser, (req, res) => {
  const s = downloads.summary();
  const pick = DAY.test(String(req.query.day || '')) ? String(req.query.day) : s.today;
  const row = downloads.get(pick);
  const rows = downloads.list();
  const val = k => (row && row[k] !== null && row[k] !== undefined ? row[k] : '');
  res.send(page(req, 'Downloads', html`${flash(req)}
    ${pageHead({ title: 'Downloads', lead: `FeedMe's downloads, one day at a time, read from App Store Connect or FeedMe's data. The month is judged on them: ${n(s.target)} by ${downloads.dayLabel(s.until)}.` })}
    ${downloadsCard(s, { form: true })}
    <section class="card" id="type"><h2>${row ? `Change ${downloads.dayLabel(pick)}` : 'Type a day'}</h2>
      <form method="post" action="/downloads" class="grid-form metrics">
        <label>Day <input type="date" name="day" required value="${pick}" max="${s.today}"></label>
        ${Object.entries(downloads.FIELDS).map(([k, label]) => html`<label>${label}<input name="${k}" inputmode="numeric" maxlength="12" ${k === 'downloads' ? raw('required') : ''} value="${val(k)}" placeholder="${k === 'downloads' ? '0' : 'unknown'}"></label>`)}
        <label>From <select name="source"><option value="">–</option>${Object.entries(downloads.SOURCES).map(([k, label]) => html`<option value="${k}" ${row?.source === k ? raw('selected') : ''}>${label}</option>`)}</select></label>
        <label class="span2">Note <input name="note" maxlength="200" value="${val('note')}" placeholder="e.g. first campaign live"></label>
        <div class="form-actions"><button class="primary">Save the day</button></div>
      </form>
      <p class="small muted">Downloads are required. Leave another number empty when you do not know it, so it does not count as 0. A day typed again replaces that day.</p>
    </section>
    <section class="card"><h2>Days typed</h2>
      ${rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Day</th>${Object.values(downloads.FIELDS).map(l => html`<th class="num">${l}</th>`)}<th>From</th><th>Typed by</th><th></th></tr></thead><tbody>
        ${rows.map(r => html`<tr><td><a href="/downloads?day=${r.day}#type">${downloads.dayLabel(r.day)}</a>${r.note ? html`<span class="meta">${r.note}</span>` : ''}</td>
          ${Object.keys(downloads.FIELDS).map(k => html`<td class="num">${r[k] === null ? '–' : n(r[k])}</td>`)}
          <td>${downloads.SOURCES[r.source] || '–'}</td><td>${r.entered_by_name || '–'}<span class="meta">${localTime(r.entered_at)}</span></td>
          <td><form method="post" action="/downloads/${r.day}/delete" onsubmit="return confirm('Remove the numbers of this day?')"><button class="link">Remove</button></form></td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">No day typed yet.</p>`}
    </section>`));
});

posting.post('/downloads', requireUser, (req, res) => {
  const day = String(req.body?.day || '');
  try {
    const r = downloads.save(req.body || {}, req.user.id);
    back(res, '/downloads#downloads', `${r.replaced ? 'Changed' : 'Saved'}: ${downloads.dayLabel(r.day)}, ${plural(r.downloads, 'download', 'downloads')}.`);
  } catch (e) { back(res, `/downloads${DAY.test(day) ? `?day=${day}` : ''}#type`, e.message, true); }
});

posting.post('/downloads/:day/delete', requireUser, (req, res) => {
  const ok = DAY.test(req.params.day) && downloads.remove(req.params.day);
  back(res, '/downloads#downloads', ok ? `Removed: ${downloads.dayLabel(req.params.day)}.` : 'That day had no numbers.', !ok);
});
