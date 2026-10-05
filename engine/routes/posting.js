// A finished production to the TikTok drafts (lib/ailabel.js, lib/tiktok.js). For an AI-made video the AI label tick is
// optional: without it the page warns and the draft still goes. The page shows whether it was ticked, by whom and when.
// Once it is posted, a person pastes the post's link, so its numbers are pulled from TikTok (lib/posted.js).
// With several TikTok accounts connected, the person picks the one the draft goes to (lib/tiktok-accounts.js).
import { Router } from 'express';
import { one } from '../lib/db.js';
import { html, raw, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as ailabel from '../lib/ailabel.js';
import * as tiktok from '../lib/tiktok.js';
import * as accounts from '../lib/tiktok-accounts.js';
import * as posted from '../lib/posted.js';

export const posting = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

// What a person adds in TikTok before posting: the AI label, and the TikTok sound when one is picked.
const inTikTok = (p, ai) => [ai && 'turns on the AI label', p.song_kind === 'tiktok' && `adds the sound "${p.song_title}"`].filter(Boolean);

// The TikTok account a draft goes to: a choice when several are connected (the sender's last one first), its name
// when there is one. Inside a send form, as the field "account".
export function accountPicker(userId) {
  const list = tiktok.accounts();
  if (!list.length) return '';
  const pick = accounts.defaultFor(userId);
  if (list.length === 1) return html`<input type="hidden" name="account" value="${list[0].id}"><span class="small">To <b>${accounts.label(list[0])}</b></span>`;
  return html`<label class="inline">To the TikTok account <select name="account">${list.map(a => html`<option value="${a.id}" ${a.id === pick?.id ? raw('selected') : ''}>${accounts.label(a)}</option>`)}</select></label>`;
}

// " · to FeedMe · sent by Alina, 5 Oct, 14:02" for a sent draft (a production or a variant row), or ''.
export function sentLine(row) {
  const to = accounts.accountLine(row);
  const by = row?.publish_by ? one('SELECT name FROM users WHERE id = ?', row.publish_by)?.name : null;
  return [to && ` · to ${to}`, (by || row?.publish_at) && ` · sent${by ? ` by ${by}` : ''}${row.publish_at ? `, ${localTime(row.publish_at)}` : ''}`].filter(Boolean).join('');
}

// On a production's page, once its video is made.
export function draftCard(p, user = null) {
  const file = ailabel.draftFile(p);
  if (!file && !p.publish_id) return '';
  const ai = ailabel.isAi(p);
  const acct = tiktok.account();
  const steps = inTikTok(p, ai);
  return html`<section class="card" id="tiktok"><h2>TikTok draft</h2>
    ${p.publish_id ? html`<p class="small">Draft: <code>${p.publish_id}</code> · status: <b>${p.publish_status || '–'}</b>${sentLine(p)}</p>
      <form method="post" action="/productions/${p.id}/tiktok/status#tiktok"><button>Check the status</button></form>`
    : !acct ? html`<p class="muted">Connect an account on the <a href="/connect">TikTok</a> page to send this video to its drafts.</p>`
    : html`<form method="post" action="/productions/${p.id}/tiktok#tiktok" class="stack">
        <p class="small">Sends "${file.label}" to the TikTok inbox. Then a person opens the draft in TikTok${steps.length ? `, ${steps.join(' and ')}` : ''}, and posts it.</p>
        ${ai ? html`<label class="check"><input type="checkbox" name="ai_label" value="1"> ${ailabel.TICK}</label>
          <p class="small warn-text">${ailabel.WARNING}</p>
          <p class="small muted">A TikTok draft cannot carry the AI label, so a person turns it on in TikTok before posting. Without the tick it still goes, and this page records who sent it.</p>` : ''}
        <div class="form-actions">${accountPicker(user?.id)}<button class="primary">Send to TikTok drafts</button></div></form>`}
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
      ${accounts.accountLine(p) ? ` on ${accounts.accountLine(p)}` : ''} · ${posted.metricsText(m)}${m ? ` · ${localTime(m.taken_at)}` : ''}</p>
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
    const { warning, account } = await ailabel.sendProduction(id, { tick: req.body?.ai_label === '1', userId: req.user.id, accountId: Number(req.body?.account) || null });
    back(res, `/productions/${id}#tiktok`, `Sent to ${accounts.label(account)}. Check the notification in TikTok (inbox).${warning ? ` ${warning} Sent without the tick: recorded.` : ''}`);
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
