// A finished production to the TikTok drafts (lib/ailabel.js, lib/tiktok.js). For an AI-made video the AI label tick is
// optional: without it the page warns and the draft still goes. The page shows whether it was ticked, by whom and when.
// Once it is posted, a person pastes the post's link, so its numbers are pulled from TikTok (lib/posted.js).
// With several TikTok accounts connected, the person picks the one the draft goes to (lib/tiktok-accounts.js).
// FeedMe's downloads per day (lib/downloads.js): typed on /downloads, and summed against the month's target.
import { Router } from 'express';
import { html, raw, localTime, page, pageHead, flash, copyField } from '../lib/html.js';
import { one, json, tx, today as todayIs } from '../lib/db.js';
import { requireUser } from '../lib/auth.js';
import * as ailabel from '../lib/ailabel.js';
import * as tiktok from '../lib/tiktok.js';
import * as accounts from '../lib/tiktok-accounts.js';
import * as posted from '../lib/posted.js';
import * as downloads from '../lib/downloads.js';
import * as production from '../lib/production.js';
import * as social from '../lib/social-accounts.js';
import * as accountNumbers from '../lib/account-numbers.js';

export const posting = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

// After a send or a link from the page to post from, back to that piece there; else back to the production's card.
const backTo = (req, id) => (req.body?.back === 'queue' ? `/to-post#piece-${id}` : `/productions/${id}#tiktok`);

// What a person adds in TikTok before posting: the AI label, and the TikTok sound when one is picked.
const inTikTok = (p, ai) => [ai && 'turns on the AI label', p.song_kind === 'tiktok' && `adds the sound "${p.song_title}"`].filter(Boolean);

// The TikTok account a draft goes to: a choice when several are connected (the sender's last one first), its name
// when there is one. Inside a send form, as the field "account". `prefer` is the connection of the piece's account.
export function accountPicker(userId, prefer = null) {
  const list = tiktok.accounts();
  if (!list.length) return '';
  const pick = (prefer && tiktok.accountById(prefer)) || accounts.defaultFor(userId);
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
  return html`<section class="card" id="tiktok"><div class="card-head"><h2>TikTok draft</h2><a class="small" href="/to-post">See everything to post today</a></div>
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
    back(res, backTo(req, id), `Sent to ${accounts.label(account)}. Check the notification in TikTok (inbox).${warning ? ` ${warning} Sent without the tick: recorded.` : ''}`);
  } catch (e) { back(res, backTo(req, id), e.message, true); }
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

// ---------------------------------------------------------------- to post today
// Every finished piece with no post yet (lib/posted.js toPost), with what a person needs to post it: the file, the
// caption to copy, the AI label and the sound to add, the TikTok draft for a video, and the field for the post's link.
// Posting stays with a person: nothing here posts. Below, the posts of the last 7 days and their numbers.
const AIM = '5-10';
const NUMBERS_DUE_H = 48;
const hoursSince = s => (s ? (Date.now() - Date.parse(`${String(s).replace(' ', 'T')}${String(s).includes('Z') ? '' : 'Z'}`)) / 3.6e6 : null);
const KIND = { generate: 'Generated video', upload: 'Video', variant: 'Variant', carousel: 'Carousel', static: 'Static' };

// The file to post: the video (with its song when mixed in), the slides' zip for a carousel, the statics' zip.
function filesOf(p) {
  const out = json(p.outputs, []).map((o, k) => ({ ...o, k }));
  const video = ailabel.draftFile(p);
  const v = video ? out.find(o => o.file === video.file) : null;
  const image = out.find(o => o.kind === 'image' && (o.slide === 1 || o.ratio === '9:16' || p.kind === 'upload')) || out.find(o => o.kind === 'image');
  return { video: v, image, zip: out.find(o => o.kind === 'zip') || null };
}

// What to add in the app before posting. A TikTok sound is added there; a mixed song is in the file already.
function soundLine(p, f) {
  if (p.song_kind === 'tiktok') return html`<b>Sound:</b> add ${p.song_url ? html`<a href="${p.song_url}" target="_blank" rel="noopener noreferrer">"${p.song_title}"</a>` : html`"${p.song_title}"`} in the app.`;
  if (p.song_kind === 'file') return production.songVideo(p) ? html`<b>Sound:</b> the song "${p.song_title}" is in the file.`
    : html`<b>Sound:</b> the song is picked but not mixed in yet: <a href="/productions/${p.id}#song">mix it</a>.`;
  if (f.video && production.expectFor(p, f.video).sound) return html`<b>Sound:</b> the video keeps its own sound.`;
  const s = production.suggestedSound(p);
  return html`<b>Sound:</b> none picked. ${s ? html`The original's sound: ${s.url ? html`<a href="${s.url}" target="_blank" rel="noopener noreferrer">"${s.title}"</a>` : `"${s.title}"`}. ` : ''}A person picks one in the app.`;
}

// The accounts to pick from, the piece's preselected: "Meme (@meme.feed) · TikTok, by hand".
const accountOptions = (list, current) => html`<option value="">–</option>${list.map(a => html`<option value="${a.id}" ${a.id === current?.id ? raw('selected') : ''}>${social.label(a)} · ${social.PLATFORMS[a.platform]}${a.platform === 'tiktok' && !social.isLinked(a) ? ', by hand' : ''}</option>`)}`;

// The TikTok draft of a video: sent to the piece's account when it is connected through the API. A piece for an
// account posted by hand, or for an Instagram account, has no draft: its file is downloaded and posted in the app.
function draftPart(p, f, ai, acct, userId, own) {
  if (!f.video) return '';
  if (p.publish_id && p.publish_status === 'FAILED') return html`<p class="small bad-text">The TikTok draft failed${p.publish_error ? `: ${p.publish_error}` : ''}. Download the video and post it by hand.</p>`;
  if (p.publish_id) return html`<p class="small">In the TikTok drafts: open the draft in TikTok, post it, then paste its link below.</p>`;
  const api = social.apiOf(own);
  if (own && !api) return html`<p class="small muted">${own.name} ${own.platform === 'tiktok' ? 'is posted by hand: download the video and post it in TikTok' : `is on ${social.PLATFORMS[own.platform]}: download the video and post it there`}.</p>`;
  if (!acct) return html`<p class="small muted"><a href="/connect">Connect TikTok</a> to send it to the drafts, or download it and post it by hand.</p>`;
  return html`<form method="post" action="/productions/${p.id}/tiktok" class="stack"><input type="hidden" name="back" value="queue">
    ${ai ? html`<label class="check"><input type="checkbox" name="ai_label" value="1"> ${ailabel.TICK}</label>` : ''}
    <div class="form-actions">${accountPicker(userId, api?.id)}<button class="primary">Send to TikTok drafts</button></div></form>`;
}

function queueCard(x, acct, userId = null, choices = []) {
  const { p, ai, route, voucher } = x;
  const own = x.account && !x.account.archived_at ? x.account : null;
  const f = filesOf(p);
  const caption = posted.captionOf(p);
  const demo = posted.demoLink(p);
  const dl = (o, label) => html`<a class="button small" href="/productions/${p.id}/file/${o.k}?download=1">${label}</a>`;
  return html`<article class="card piece" id="piece-${p.id}">
    ${f.video ? html`<video class="piece-media" src="/productions/${p.id}/file/${f.video.k}#t=0.1" width="1080" height="1920" controls playsinline preload="metadata"></video>`
    : f.image ? html`<a href="/productions/${p.id}"><img class="piece-media ${p.kind === 'carousel' ? 'slides' : ''}" src="/productions/${p.id}/file/${f.image.k}" width="1080" height="1920" alt="${p.title || ''}" loading="lazy"></a>`
    : html`<div class="piece-empty small muted">No file</div>`}
    <a class="piece-title" href="/productions/${p.id}">#${p.id} ${p.title || 'Untitled'}</a>
    <p class="small muted">${[KIND[p.kind] || p.kind, posted.ROUTES[route], voucher ? 'voucher' : '', p.publish_id ? 'in the TikTok drafts' : ''].filter(Boolean).join(' · ')}</p>
    ${caption ? html`<label>Caption ${copyField(html`<textarea class="copy" rows="3" readonly>${caption}</textarea>`)}</label>`
    : html`<p class="small warn-text">No caption written for this piece: write one when posting.</p>`}
    <ul class="small plain">
      <li><b>AI label:</b> ${ai ? html`turn it on. TikTok: More options, AI-generated content. Instagram: Advanced settings, AI label.${ailabel.ticked(p) ? ` (${ailabel.ticked(p)})` : ''}` : 'not needed.'}</li>
      <li>${soundLine(p, f)}</li>
      ${route === 'original' ? html`<li class="warn-text">Built on another creator's video: the rule for these is not decided yet. Post your own material first.</li>` : ''}
      ${voucher ? html`<li>Voucher: keep these to 1-2 posts; the rest go on organic interest.</li>` : ''}
    </ul>
    <div class="row downloads">${f.video ? dl(f.video, 'Download the video') : ''}${f.zip ? dl(f.zip, p.kind === 'carousel' ? 'Download the slides' : 'Download the statics') : ''}</div>
    ${draftPart(p, f, ai, acct, userId, own)}
    <form method="post" action="/to-post/${p.id}/posted" class="stack">
      ${choices.length ? html`<label>Account <select name="account">${accountOptions(choices, own)}</select></label>` : ''}
      <label>Posted? Paste the post's link <input name="url" inputmode="url" required maxlength="500" placeholder="https://www.tiktok.com/@feedme/video/… or instagram.com/reel/…" value="${demo || ''}"></label>
      <details><summary class="small">Numbers, for Instagram or a post made by hand (optional)</summary>
        <div class="grid-form metrics">${Object.entries(posted.NUMBERS).map(([k, label]) => html`<label>${label}<input name="${k}" inputmode="numeric" maxlength="12"></label>`)}</div></details>
      <div class="form-actions"><button>Mark as posted</button>${choices.length ? html`<button class="link small" formaction="/to-post/${p.id}/account" formnovalidate>Only set the account</button>` : ''}</div>
    </form>
  </article>`;
}

// The queue in one group per account (in the order of the Accounts page), then the pieces with no account yet. Each
// group says the account's pace today against the posts a day it aims for.
function queueGroups(queue, choices, todayBy) {
  const ids = new Set(choices.map(a => a.id));
  const groups = choices.map(a => ({ a, items: queue.filter(x => x.account?.id === a.id) }));
  const none = queue.filter(x => !ids.has(x.account?.id));
  return [...groups, ...(none.length ? [{ a: null, items: none }] : [])].map(({ a, items }) => ({ a, items, today: todayBy.get(a ? a.id : null) || 0 }));
}
const paceText = (n, target) => (target ? `${n} of ${target} today` : `${n} today`);

// A post's numbers, or how long it has waited for them.
function numbersCell(x) {
  if (x.numbers) {
    const m = x.numbers;
    return html`${posted.metricsText(m)}${m.likes !== null && m.likes !== undefined ? ` · ${Number(m.likes).toLocaleString('en')} likes` : ''}<span class="meta">${m.source.startsWith('typed') ? 'typed' : 'from TikTok'}, ${localTime(m.taken_at)}</span>`;
  }
  const h = hoursSince(x.posted_at);
  return html`<span class="${h !== null && h >= NUMBERS_DUE_H ? 'warn-text' : 'muted'}">no numbers yet${h !== null ? ` · up ${Math.floor(h)} h` : ''}</span>`;
}

posting.get('/to-post', requireUser, (req, res) => {
  const queue = posted.toPost();
  const recent = posted.recent();
  const acct = tiktok.account();
  const late = recent.filter(x => !x.numbers && hoursSince(x.posted_at) >= NUMBERS_DUE_H).length;
  const today = posted.postedToday();
  const choices = social.list();
  const groups = choices.length ? queueGroups(queue, choices, posted.postedTodayBy()) : [];
  const card = x => queueCard(x, acct, req.user?.id, choices);
  const nameOf = id => social.get(id)?.name;
  res.send(page(req, 'To post today', html`${flash(req)}
    <link rel="stylesheet" href="/static/units.css">
    ${pageHead({ title: 'To post today', actions: html`<a class="button" href="/to-post/accounts">Accounts</a>`, lead: 'Every finished piece that is not posted yet, in the order to post it: your own material first, then AI-made, then vouchers, then pieces built on another creator\'s video. Posting stays with a person: nothing here posts.' })}
    <div class="stats">
      <div class="stat"><b>${today}</b><span>posted today, of the ${AIM} a day</span></div>
      <div class="stat"><b>${queue.length}</b><span>${queue.length === 1 ? 'piece' : 'pieces'} waiting</span></div>
      <div class="stat"><b>${late}</b><span>${late === 1 ? 'post' : 'posts'} with no numbers after ${NUMBERS_DUE_H} h</span></div>
    </div>
    ${groups.length ? html`<nav class="chips" aria-label="Accounts">${groups.map(g => html`<a href="#account-${g.a ? g.a.id : 'none'}">${g.a ? g.a.name : 'No account yet'} · ${g.a ? `${g.today}${g.a.daily_target ? `/${g.a.daily_target}` : ''} today` : `${g.items.length} waiting`}</a>`)}</nav>` : ''}
    ${downloadsCard()}
    <section class="card unit" id="queue"><div class="card-head"><h2>Waiting</h2><span class="small muted">TikTok keeps at most 5 drafts waiting per 24 h. Past that, download the file and post it by hand.</span></div>
      ${!queue.length ? html`<div class="empty"><p><b>Nothing waiting.</b></p><p>Every finished piece is posted.</p></div>`
      : groups.length ? groups.map(g => html`<div class="account-group" id="account-${g.a ? g.a.id : 'none'}">
          <h3>${g.a ? g.a.name : 'No account yet'} <span class="small muted">${g.a ? `${[g.a.handle && `@${g.a.handle}`, social.howText(g.a), paceText(g.today, g.a.daily_target)].filter(Boolean).join(' · ')}` : 'pick the account on each piece, or when you mark it as posted'}</span></h3>
          ${g.items.length ? html`<div class="unit-grid">${g.items.map(card)}</div>` : html`<p class="small muted">Nothing waiting for ${g.a.name}.</p>`}</div>`)
      : html`<div class="unit-grid">${queue.map(card)}</div>`}
    </section>
    <section class="card" id="posted"><div class="card-head"><h2>Posted in the last 7 days</h2><a class="button" href="/to-post/tonight">Tonight's numbers</a></div>
      ${recent.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Piece</th><th>Where</th><th>Numbers</th><th></th></tr></thead><tbody>
        ${recent.map(x => html`<tr><td><a href="/productions/${x.production_id}">#${x.production_id} ${x.title || 'Untitled'}</a><span class="meta">${localTime(x.posted_at)}</span></td>
          <td>${x.url ? html`<a href="${x.url}" target="_blank" rel="noopener noreferrer">${posted.PLATFORMS[x.platform]}</a>` : posted.PLATFORMS[x.platform]}${nameOf(x.account_id) ? html`<span class="meta">${nameOf(x.account_id)}</span>` : ''}</td>
          <td>${numbersCell(x)}</td>
          <td>${x.manual_id || !acct ? html`<details><summary class="small">Type numbers</summary>
              <form method="post" action="/to-post/${x.production_id}/numbers" class="grid-form metrics"><input type="hidden" name="platform" value="${x.platform}">
                ${Object.entries(posted.NUMBERS).map(([k, label]) => html`<label>${label}<input name="${k}" inputmode="numeric" maxlength="12"></label>`)}
                <button>Save</button></form></details>` : html`<span class="small muted">pulled every 6 h</span>`}
            ${x.manual_id ? html`<form method="post" action="/to-post/posts/${x.manual_id}/remove" onsubmit="return confirm('Not posted after all? The piece goes back to the queue.')"><button class="link small">Not posted</button></form>` : ''}</td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">Nothing posted in the last 7 days.</p>`}
    </section>`));
});

posting.post('/to-post/:id/posted', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const r = await posted.markPosted(id, req.body?.url, { userId: req.user.id, numbers: req.body || {}, accountId: Number(req.body?.account) || null });
    const where = r.account ? `${r.account.name} (${posted.PLATFORMS[r.platform]})` : posted.PLATFORMS[r.platform];
    back(res, '/to-post#posted', `#${id} is posted on ${where}.${r.note ? ` ${r.note}` : ''}${r.measured ? ' The first numbers were pulled.' : r.typed ? ' The numbers are saved.' : ' Type its numbers within 48 h.'}`);
  } catch (e) { back(res, `/to-post#piece-${id}`, e.message, true); }
});

// The account a piece is for, set from the queue (vetto-flow sets it at "Make it"); "–" clears it.
posting.post('/to-post/:id/account', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    if (!production.get(id)) throw new Error('This production does not exist.');
    const a = social.setPiece(id, Number(req.body?.account) || null);
    back(res, `/to-post#piece-${id}`, a ? `#${id} is for ${a.name}.` : `#${id} has no account now.`);
  } catch (e) { back(res, `/to-post#piece-${id}`, e.message, true); }
});

posting.post('/to-post/:id/numbers', requireUser, (req, res) => {
  try {
    const saved = posted.typeNumbers(req.params.id, req.body?.platform, req.body || {});
    back(res, '/to-post#posted', saved ? 'Numbers saved.' : 'Type at least one number.', !saved);
  } catch (e) { back(res, '/to-post#posted', e.message, true); }
});

posting.post('/to-post/posts/:postId/remove', requireUser, (req, res) => {
  const m = posted.unmark(req.params.postId);
  back(res, m ? `/to-post#piece-${m.production_id}` : '/to-post', m ? `#${m.production_id} is back in the queue.` : 'That post was already removed.', !m);
});

// ---------------------------------------------------------------- accounts
// The accounts the pieces are posted on (lib/social-accounts.js): a name, a platform and an @handle, posted by hand or
// linked to a TikTok connection from the TikTok page. Names can change at any time: the 3 new ones are provisional.
const accountFields = (a = {}) => html`
  <label>Name <input name="name" required maxlength="40" value="${a.name || ''}" placeholder="Meme"></label>
  <label>Handle <input name="handle" maxlength="31" value="${a.handle ? `@${a.handle}` : ''}" placeholder="@ (from the first post's link)"></label>
  <label>Posts a day <input name="daily_target" inputmode="numeric" maxlength="2" value="${a.daily_target ?? ''}" placeholder="e.g. 2"></label>
  <label>App Store code (ct) <input name="ct" maxlength="40" value="${a.ct || ''}" placeholder="e.g. meme"></label>`;

posting.get('/to-post/accounts', requireUser, (req, res) => {
  const rows = social.list({ archived: true });
  const apis = tiktok.accounts();
  const todayBy = posted.postedTodayBy();
  const apiSelect = a => html`<label class="span2">TikTok connection <select name="tiktok_account_id"><option value="">None: posted by hand</option>
    ${apis.map(x => html`<option value="${x.id}" ${x.id === a.tiktok_account_id ? raw('selected') : ''}>${accounts.label(x)}</option>`)}</select></label>`;
  res.send(page(req, 'Accounts', html`${flash(req)}
    ${pageHead({ back: ['/to-post', 'To post today'], title: 'Accounts', lead: 'The accounts the pieces are posted on. An account needs no TikTok connection: its posts are marked on To post today and their numbers typed. A TikTok account connected on the TikTok page can be linked here, so its drafts go there and its numbers are pulled.' })}
    <section class="card" id="accounts"><h2>Accounts</h2>
      ${rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Account</th><th>Where</th><th class="num">Today</th><th>ct</th><th></th></tr></thead><tbody>
        ${rows.map(a => html`<tr id="account-${a.id}" class="${a.archived_at ? 'muted' : ''}"><td><b>${a.name}</b><span class="meta">${a.handle ? `@${a.handle}` : 'no handle yet'}</span></td>
          <td>${a.archived_at ? 'archived' : social.howText(a)}</td>
          <td class="num">${todayBy.get(a.id) || 0}${a.daily_target ? ` / ${a.daily_target}` : ''}</td>
          <td>${a.ct ? html`<code>${a.ct}</code>` : '–'}</td>
          <td><details><summary class="small">Change</summary>
              <form method="post" action="/to-post/accounts/${a.id}" class="grid-form">${accountFields(a)}${a.platform === 'tiktok' ? apiSelect(a) : ''}
                <div class="form-actions span2"><button class="primary">Save</button></div></form></details>
            <form method="post" action="/to-post/accounts/${a.id}/${a.archived_at ? 'restore' : 'archive'}" ${a.archived_at ? '' : raw(`onsubmit="return confirm('Archive this account? Its pieces and posts keep its name; it leaves the choices.')"`)}><button class="link small">${a.archived_at ? 'Restore' : 'Archive'}</button></form></td></tr>`)}
      </tbody></table></div>` : html`<div class="empty"><p><b>No account yet.</b></p><p>Add the accounts of the test below (FeedMe, Dublura, Meme, Alina), or run <code>node scripts/add-test-accounts.js --dry-run</code>.</p></div>`}
    </section>
    <section class="card" id="add"><h2>Add an account</h2>
      <form method="post" action="/to-post/accounts" class="grid-form">
        ${accountFields()}
        <label>Platform <select name="platform">${Object.entries(social.PLATFORMS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
        <div class="form-actions span2"><button class="primary">Add the account</button></div>
      </form>
      <p class="small muted">The handle can stay empty: the first post marked with a link from this account fills it in. Posts a day is the pace shown on To post today; the account's plan will set it later.</p>
    </section>`));
});

posting.post('/to-post/accounts', requireUser, (req, res) => {
  try {
    const id = social.add(req.body || {}, req.user.id);
    back(res, `/to-post/accounts#account-${id}`, `${social.get(id).name} is added.`);
  } catch (e) { back(res, '/to-post/accounts#add', e.message, true); }
});

posting.post('/to-post/accounts/:id', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    const a = social.update(id, req.body || {});
    if (req.body?.tiktok_account_id !== undefined) social.linkApi(id, Number(req.body.tiktok_account_id) || null);
    back(res, `/to-post/accounts#account-${id}`, `${a.name} is saved.`);
  } catch (e) { back(res, `/to-post/accounts#account-${id}`, e.message, true); }
});

// Archived: out of the choices and the queue's groups; its pieces and posts keep its name. Restore brings it back.
const shelve = act => (req, res) => {
  const a = social.get(req.params.id);
  if (!a) return back(res, '/to-post/accounts', 'That account does not exist.', true);
  if (act === 'archive') social.archive(a.id); else social.restore(a.id);
  back(res, `/to-post/accounts#account-${a.id}`, `${a.name} is ${act === 'archive' ? 'archived' : 'back'}.`);
};
posting.post('/to-post/accounts/:id/archive', requireUser, shelve('archive'));
posting.post('/to-post/accounts/:id/restore', requireUser, shelve('restore'));

// ---------------------------------------------------------------- tonight's numbers
// The evening's numbers in one screen and one Save (PLAN-CONTURI.md, "seara, 21:00, 2 minutes"): Views, Likes and
// Shares of each post whose numbers are typed (made by hand, or with no TikTok connection), then Followers, Link clicks
// and Vouchers of each account for the day. Last numbers stay in grey in the fields. An empty field is unknown, never 0,
// and saves nothing. One number that cannot be read saves nothing at all, and the page keeps what was typed.
const POST_FIELDS = { views: 'Views', likes: 'Likes', shares: 'Shares' };
const fmt = v => (v === null || v === undefined ? '' : Number(v).toLocaleString('en'));
const typedPosts = () => { const api = Boolean(tiktok.account()); return posted.recent().filter(x => x.manual_id || !api); };
const postKey = x => `post-${x.production_id}-${x.platform}-`;
// Three numbers side by side, on the phone too (the shared .metrics grid has 5 columns, 2 on a phone).
const THREE = 'grid-template-columns: repeat(3, minmax(0, 1fr))';

function tonightPage(req, { values = {}, error = '' } = {}) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(values.day || '')) ? values.day : todayIs();
  const posts = typedPosts();
  const accs = social.list();
  const val = (k, fallback = '') => (values[k] !== undefined ? values[k] : fallback);
  const field = (name, label, hint, value = '') => html`<label>${label}<input name="${name}" inputmode="numeric" maxlength="12" value="${val(name, value)}" placeholder="${hint || ''}"></label>`;
  return page(req, 'Tonight\'s numbers', html`${flash(req)}${error ? html`<div class="flash bad">${error}</div>` : ''}
    ${pageHead({ back: ['/to-post', 'To post today'], title: 'Tonight\'s numbers', lead: 'The day\'s numbers, read from the apps, in one go: each post typed by hand, then each account. Grey is the last number typed. Leave a field empty when you do not know it.' })}
    <form method="post" action="/to-post/tonight" class="stack">
      <section class="card" id="posts"><h2>Posts</h2>
        ${posts.length ? posts.map(x => {
          const m = x.numbers;
          const known = posted.lastKnown(x.production_id, x.platform);
          return html`<div class="tonight-row"><p><a href="/productions/${x.production_id}">#${x.production_id} ${x.title || 'Untitled'}</a>
            <span class="small muted">${[posted.PLATFORMS[x.platform], social.get(x.account_id)?.name, `posted ${localTime(x.posted_at)}`, m ? `last typed ${localTime(m.taken_at)}` : 'no numbers yet'].filter(Boolean).join(' · ')}</span></p>
            <div class="grid-form metrics" style="${THREE}">${Object.entries(POST_FIELDS).map(([k, label]) => field(`${postKey(x)}${k}`, label, fmt(known?.[k])))}</div></div>`;
        }) : html`<p class="muted">No post made by hand in the last 7 days. TikTok posts linked through the API are pulled every 6 hours.</p>`}
      </section>
      <section class="card" id="accounts"><div class="card-head"><h2>Accounts</h2><label class="inline">Day <input type="date" name="day" value="${day}" max="${todayIs()}"></label></div>
        ${accs.length ? accs.map(a => {
          const now = accountNumbers.get(a.id, day);
          const last = accountNumbers.before(a.id, day);
          return html`<div class="tonight-row"><p><b>${a.name}</b> <span class="small muted">${[a.handle && `@${a.handle}`, social.PLATFORMS[a.platform], now ? `typed ${localTime(now.entered_at)}` : last ? `last typed for ${last.day}` : 'nothing typed yet'].filter(Boolean).join(' · ')}</span></p>
            <div class="grid-form metrics" style="${THREE}">${Object.entries(accountNumbers.FIELDS).map(([k, label]) => field(`acct-${a.id}-${k}`, label, fmt(last?.[k]), now?.[k] ?? ''))}</div></div>`;
        }) : html`<p class="muted">No account yet: add them on <a href="/to-post/accounts">Accounts</a>.</p>`}
      </section>
      <div class="form-actions"><button class="primary">Save tonight's numbers</button></div>
    </form>`);
}

posting.get('/to-post/tonight', requireUser, (req, res) => res.send(tonightPage(req, { values: { day: req.query.day } })));

posting.post('/to-post/tonight', requireUser, (req, res) => {
  const body = req.body || {};
  const day = String(body.day || todayIs());
  try {
    const result = tx(() => {
      let posts = 0, accs = 0;
      for (const x of typedPosts()) {
        const n = Object.fromEntries(Object.keys(POST_FIELDS).map(k => [k, body[`${postKey(x)}${k}`]]));
        if (posted.typeNumbers(x.production_id, x.platform, n)) posts++;
      }
      for (const a of social.list()) {
        const pre = `acct-${a.id}-`;
        // Not on the form (an account added since the page opened): left as it is. Emptied on the form: cleared.
        if (!Object.keys(accountNumbers.FIELDS).some(k => body[`${pre}${k}`] !== undefined)) continue;
        const n = accountNumbers.read(body, pre);
        if (accountNumbers.isEmpty(n) && !accountNumbers.get(a.id, day)) continue;
        accountNumbers.save(a.id, day, n, req.user.id);
        accs++;
      }
      return { posts, accs };
    });
    const said = [result.posts && `${result.posts} ${result.posts === 1 ? 'post' : 'posts'}`, result.accs && `${result.accs} ${result.accs === 1 ? 'account' : 'accounts'}`].filter(Boolean);
    back(res, `/to-post/tonight?day=${encodeURIComponent(day)}`, said.length ? `Saved: ${said.join(' and ')}.` : 'Nothing typed, so nothing saved.', !said.length);
  } catch (e) { res.status(400).send(tonightPage(req, { values: body, error: `${e.message} Nothing was saved; fix it and save again.` })); }
});
