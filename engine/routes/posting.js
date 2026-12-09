// A finished production to the TikTok drafts (lib/ailabel.js, lib/tiktok.js). For an AI-made video the AI label tick is
// optional: without it the page warns and the draft still goes. The page shows whether it was ticked, by whom and when.
// Once it is posted, a person pastes the post's link, so its numbers are pulled from TikTok (lib/posted.js).
// With several TikTok accounts connected, the person picks the one the draft goes to (lib/tiktok-accounts.js).
// The brand's downloads per day (lib/downloads.js): typed on /downloads, and summed against the month's target.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { html, raw, localTime, page, pageHead, flash, copyField, tabs, STUDIO_TABS, signalTabs, ATLAS_TABS, notFound } from '../lib/html.js';
import { one, json, tx, today as todayIs } from '../lib/db.js';
import { requireUser } from '../lib/auth.js';
import { ROOT } from '../lib/config.js';
import * as ailabel from '../lib/ailabel.js';
import * as tiktok from '../lib/tiktok.js';
import * as accounts from '../lib/tiktok-accounts.js';
import * as posted from '../lib/posted.js';
import * as downloads from '../lib/downloads.js';
import * as production from '../lib/production.js';
import * as social from '../lib/social-accounts.js';
import * as accountNumbers from '../lib/account-numbers.js';
import * as followers from '../lib/followers.js';
import { B } from '../lib/brand-context.js';
import * as plans from '../lib/account-plans.js';
import { howItPosts } from './account-plans.js';
import * as log from '../lib/results-log.js';
import * as postCheckpoints from '../lib/post-checkpoints.js';
import * as statsImport from '../lib/stats-import.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { goalPageOf } from '../lib/goal-page.js';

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

// " · to the account · sent by Sam, 5 Oct, 14:02" for a sent draft (a production or a variant row), or ''.
export function sentLine(row) {
  const to = accounts.accountLine(row);
  const by = row?.publish_by ? one('SELECT name FROM users WHERE id = ?', row.publish_by)?.name : null;
  return [to && ` · to ${to}`, (by || row?.publish_at) && ` · sent${by ? ` by ${by}` : ''}${row.publish_at ? `, ${localTime(row.publish_at)}` : ''}`].filter(Boolean).join('');
}

// On a production's page, once its video is made.
export function draftCard(p, user = null, ctx = brandCtx()) {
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
    ${file ? postBlock(p, acct, ctx) : ''}
  </section>`;
}

// The post on TikTok: its link and its last numbers, or the field to paste the link once it is posted.
function postBlock(p, acct, ctx) {
  const m = p.tiktok_video_id ? posted.latest(p.id) : null;
  const demo = posted.demoLink(p);
  return html`<h3 id="tiktok-post">The post</h3>
    ${p.tiktok_video_id ? html`<p class="small">Posted: ${p.tiktok_share_url ? html`<a href="${p.tiktok_share_url}" target="_blank" rel="noopener noreferrer">${p.tiktok_video_id}</a>` : p.tiktok_video_id}
      ${accounts.accountLine(p) ? ` on ${accounts.accountLine(p)}` : ''} · ${posted.metricsText(m)}${m ? ` · ${localTime(m.taken_at)}` : ''}</p>
      ${acct ? html`<form method="post" action="/productions/${p.id}/tiktok/pull#tiktok"><button>Pull the numbers from TikTok</button></form>`
    : html`<p class="small muted">Connect the account on the <a href="/connect">TikTok</a> page to pull its numbers.</p>`}`
    : html`<p class="small">Once it is posted, paste the post's link here. TikTok gives the video id only after posting; then the engine pulls its views and shares every 6 hours.</p>`}
    <form method="post" action="/productions/${p.id}/tiktok/link#tiktok" class="row">
      <label class="inline">TikTok post link <input name="url" inputmode="url" required maxlength="500" placeholder="https://www.tiktok.com/@${ctx.core.slug}/video/…" value="${p.tiktok_video_id ? '' : demo || ''}"></label>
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
    const r = await posted.link(id, req.body?.url, { userId: req.user.id });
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
      <div class="stat"><b>${done ? 'Done' : n(s.perDay)}</b><span>${done ? 'the target is reached' : `${s.unit || 'downloads'} a day needed from now`}</span></div>
    </div>
    <p class="small">${s.last ? `Last day typed: ${day(s.last.day)}, ${plural(s.last.downloads, 'download', 'downloads')}.` : 'No day typed yet.'}${s.pace !== null && !done ? ` At the average so far (${n(s.average)} a day): about ${n(s.pace)} by ${day(s.until)}.` : ''}${s.signups || s.vouchers ? ` Sign-ups: ${n(s.signups)} · vouchers used: ${n(s.vouchers)}.` : ''}</p>
    ${s.missing.length ? missingLine(s) : ''}
    ${s.todayIn ? '' : html`<p class="small muted">Today's downloads are not typed yet: type them below, tonight.</p>`}
  </section>`;
}

// Days in a row as one range: "1-7 Oct", "1-3 Oct, 5 Oct", "30 Sep-2 Oct".
export function dayRanges(days) {
  const runs = [];
  for (const d of [...days].sort()) {
    const last = runs[runs.length - 1];
    if (last && downloads.daysBetween(last[1], d) === 1) last[1] = d; else runs.push([d, d]);
  }
  return runs.map(([a, b]) => (a === b ? downloads.dayLabel(a) : `${a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) : downloads.dayLabel(a)}-${downloads.dayLabel(b)}`)).join(', ');
}
// The past days with no downloads typed yet, and one button to type the first of them.
const missingLine = s => html`<p class="small warn-text dl-missing"><span>Missing: ${dayRanges(s.missing)}</span><a class="button" href="/downloads?day=${s.missing[0]}#type">Add</a></p>`;

// The month's downloads in one line, for Numbers: "0 of 1,500 · 24 days left · 63 a day needed", and what is missing.
// Nothing for a brand with no goal (summary null).
function downloadsLine(s = downloads.summary()) {
  if (!s || goalPageOf(brandCtx()).mode === 'goal') return '';   // a goal that is not downloads has its own page (F4)
  const done = s.left === 0;
  return html`<section class="card n-dl" id="downloads" aria-labelledby="dl-h">
    <div class="n-head"><h2 id="dl-h">Downloads this month</h2><a class="button" href="/downloads">All days</a></div>
    <p class="n-figs"><span><b>${n(s.total)}</b> of ${n(s.target)}</span><span><b>${s.daysLeft}</b> ${s.daysLeft === 1 ? 'day' : 'days'} left</span><span>${done ? html`<b>Done</b>` : html`<b>${n(s.perDay)}</b> a day needed`}</span></p>
    ${s.missing.length ? missingLine(s) : ''}
  </section>`;
}

// The goal's page (lib/goal-page.js): the Downloads page, or the goal's own name for a brand whose goal is another number
// typed by hand. A brand with neither has no /downloads.
const downloadsOn = (req, res, next) => (goalPageOf(brandCtx()).on ? next() : res.status(404).send(notFound(req)));
const isGoalMode = () => goalPageOf(brandCtx()).mode === 'goal';

// The goal's page for a brand whose goal is not downloads ("Orders a week" for Café Bica): the one place to type the goal's
// number (M11, 9 Dec 2026), the same store and the same rule as POST /api/v1/goal/number (lib/downloads.js typeGoalNumber):
// a day left out is the brand's today. A goal of the brand's own takes its total so far; a daily goal, the day's count.
function goalPage(req, { values = {}, error = '' } = {}) {
  const gp = goalPageOf(brandCtx());
  const today = downloads.todayOf();
  const pick = DAY.test(String(values.day || req.query.day || '')) ? String(values.day || req.query.day) : today;
  const now = downloads.goalNumber({ day: pick > today ? today : pick });
  const g = now.goal, total = now.typed === 'total', unit = g.unit || gp.title.toLowerCase();
  const rows = downloads.goalDays();
  const prog = now.progress;
  const left = prog === null ? null : Math.max(0, g.target - prog);
  const daysLeft = Math.max(0, downloads.daysBetween(today, g.until) + 1);
  const val = values.value !== undefined ? values.value : now.value ?? '';
  const note = values.note !== undefined ? values.note : now.note ?? '';
  return postingPage(req, '/downloads', html`${error ? html`<div class="flash bad" role="alert">${error}</div>` : ''}
    <section class="card" id="goal"><div class="card-head"><h2>Where it stands</h2></div>
      <div class="stats">
        <div class="stat"><b>${prog === null ? '–' : n(prog)}</b><span>of ${n(g.target)} ${unit}, counted from ${downloads.dayLabel(g.from)}</span></div>
        <div class="stat"><b>${daysLeft}</b><span>${daysLeft === 1 ? 'day' : 'days'} left until ${downloads.dayLabel(g.until)}, today included</span></div>
        <div class="stat"><b>${left === null ? '–' : left === 0 ? 'Done' : n(left)}</b><span>${left === null ? 'nothing typed yet' : left === 0 ? 'the target is reached' : `${unit} still to go`}</span></div>
      </div>
      <p class="small">${rows[0] ? `Last day typed: ${downloads.dayLabel(rows[0].day)}, ${n(rows[0].value)}${total ? ' so far' : ''}.` : 'No day typed yet.'}</p>
    </section>
    <section class="card" id="type"><h2>${now.value !== null && pick !== today ? `Change ${downloads.dayLabel(pick)}` : 'Type the number'}</h2>
      <form method="post" action="/downloads" class="grid-form metrics">
        <label>Day <input type="date" name="day" required value="${pick}" max="${today}"></label>
        <label>${total ? 'Total so far' : 'Count that day'}<input name="value" inputmode="numeric" maxlength="12" required value="${val}" placeholder="0"></label>
        <label class="span2">Note <input name="note" maxlength="${downloads.NOTE_MAX}" value="${note}" placeholder="e.g. test value"></label>
        <div class="form-actions"><button class="primary">Save the number</button></div>
      </form>
      <p class="small muted">${total ? `The total so far, as ${brandCtx().core.name} counts it: the latest day counts.` : 'The count of that day: the days are added up.'} Typing a day again replaces it. Claude types the same number through the MCP (vetto_goal_number), in the same place.</p>
    </section>
    <section class="card"><h2>Days typed</h2>
      ${rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Day</th><th class="num">${gp.title}${total ? ' so far' : ''}</th><th>Typed by</th></tr></thead><tbody>
        ${rows.map(r => html`<tr><td><a href="/downloads?day=${r.day}#type">${downloads.dayLabel(r.day)}</a>${r.note ? html`<span class="meta">${r.note}</span>` : ''}</td>
          <td class="num">${n(r.value)}</td><td>${r.entered_by_name || '–'}<span class="meta">${localTime(r.entered_at)}</span></td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">No day typed yet.</p>`}
    </section>`, { lead: ledeOf(`${gp.title}, one number a day. Goal: ${n(g.target)} by ${downloads.dayLabel(g.until)}.`, `The one place to type ${gp.title.toLowerCase()}: Numbers and the Signal dashboard link here. Typed by a person, from ${brandCtx().core.name}'s own count.`),
    counts: tabCounts(posted.toPost(), posted.recent()) });
}

posting.get('/downloads', requireUser, downloadsOn, (req, res) => {
  if (isGoalMode()) return res.send(goalPage(req));
  const s = downloads.summary();
  if (!s) return res.status(404).send(notFound(req));
  const sources = downloads.sourcesOf();
  const pick = DAY.test(String(req.query.day || '')) ? String(req.query.day) : s.today;
  const row = downloads.get(pick);
  const rows = downloads.list();
  const val = k => (row && row[k] !== null && row[k] !== undefined ? row[k] : '');
  res.send(postingPage(req, '/downloads', html`
    ${downloadsCard(s, { form: true })}
    <section class="card" id="type"><h2>${row ? `Change ${downloads.dayLabel(pick)}` : 'Type a day'}</h2>
      <form method="post" action="/downloads" class="grid-form metrics">
        <label>Day <input type="date" name="day" required value="${pick}" max="${s.today}"></label>
        ${Object.entries(downloads.FIELDS).map(([k, label]) => html`<label>${label}<input name="${k}" inputmode="numeric" maxlength="12" ${k === 'downloads' ? raw('required') : ''} value="${val(k)}" placeholder="${k === 'downloads' ? '0' : 'unknown'}"></label>`)}
        <label>From <select name="source"><option value="">–</option>${Object.entries(sources).map(([k, label]) => html`<option value="${k}" ${row?.source === k ? raw('selected') : ''}>${label}</option>`)}</select></label>
        <label class="span2">Note <input name="note" maxlength="200" value="${val('note')}" placeholder="e.g. first campaign live"></label>
        <div class="form-actions"><button class="primary">Save the day</button></div>
      </form>
      <p class="small muted">Only downloads are required. Leave unknowns empty: empty is not 0. Typing a day again replaces it.</p>
    </section>
    <section class="card"><h2>Days typed</h2>
      ${rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Day</th>${Object.values(downloads.FIELDS).map(l => html`<th class="num">${l}</th>`)}<th>From</th><th>Typed by</th><th></th></tr></thead><tbody>
        ${rows.map(r => html`<tr><td><a href="/downloads?day=${r.day}#type">${downloads.dayLabel(r.day)}</a>${r.note ? html`<span class="meta">${r.note}</span>` : ''}</td>
          ${Object.keys(downloads.FIELDS).map(k => html`<td class="num">${r[k] === null ? '–' : n(r[k])}</td>`)}
          <td>${sources[r.source] || '–'}</td><td>${r.entered_by_name || '–'}<span class="meta">${localTime(r.entered_at)}</span></td>
          <td><form method="post" action="/downloads/${r.day}/delete" onsubmit="return confirm('Remove the numbers of this day?')"><button class="link">Remove</button></form></td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">No day typed yet.</p>`}
    </section>`, { lead: ledeOf(`Downloads, one number a day. Goal: ${n(s.target)} by ${downloads.dayLabel(s.until)}.`, `From App Store Connect or ${brandCtx().core.name}'s data. The month is judged on them. This is the one place to type them: Numbers and the Signal dashboard link here.`),
    counts: tabCounts(posted.toPost(), posted.recent()) }));
});

posting.post('/downloads', requireUser, downloadsOn, (req, res) => {
  const day = String(req.body?.day || '');
  if (isGoalMode()) {
    try {
      const r = downloads.typeGoalNumber(req.body?.value, req.user.id, { day: day || undefined, note: req.body?.note });
      return back(res, '/downloads#goal', `Saved: ${downloads.dayLabel(r.day)}, ${n(r.value)}${r.typed === 'total' ? ' so far' : ''}.`);
    } catch (e) { return res.status(400).send(goalPage(req, { values: req.body || {}, error: e.message })); }
  }
  try {
    // a day left out is the brand's today, the same rule as POST /api/v1/goal/number (lib/downloads.js todayOf)
    const r = downloads.save({ ...(req.body || {}), day: day || downloads.todayOf() }, req.user.id);
    back(res, '/downloads#downloads', `${r.replaced ? 'Changed' : 'Saved'}: ${downloads.dayLabel(r.day)}, ${plural(r.downloads, 'download', 'downloads')}.`);
  } catch (e) { back(res, `/downloads${DAY.test(day) ? `?day=${day}` : ''}#type`, e.message, true); }
});

posting.post('/downloads/:day/delete', requireUser, downloadsOn, (req, res) => {
  if (isGoalMode()) return back(res, '/downloads#type', 'A day of the goal is changed by typing it again.', true);
  const ok = DAY.test(req.params.day) && downloads.remove(req.params.day);
  back(res, '/downloads#downloads', ok ? `Removed: ${downloads.dayLabel(req.params.day)}.` : 'That day had no numbers.', !ok);
});

// ---------------------------------------------------------------- Posting: To post · Posted · Numbers
// One place to post from (Option B, 8 Oct 2026), with three tabs: To post (the queue), Posted (the last 7 days and
// their numbers) and Numbers (tonight's numbers and the downloads). The old addresses stay: /to-post is To post,
// /to-post/tonight is Numbers, /downloads is the downloads day by day, and /posting opens To post.
// On To post and Posted the accounts sit on top, each with today's pace. The page opens on the account each person
// picked last (lib/social-accounts.js lastPick), with "All accounts" one click away. One next step, one primary button.
// Every finished piece with no post yet (lib/posted.js toPost) is a row: its poster, title, caption and one action.
// The rest (the caption to copy, the AI label and the sound to add, the TikTok draft, the link once it is posted) opens
// under the row, and in its "…" menu. Several pieces at once: Mark as posted, Send to TikTok drafts, Move to.
// Posting stays with a person: nothing here posts. Page-only styles and script: public/posting.css, public/posting.js.
const AIM = '5-10';
const NUMBERS_DUE_H = 48;
const hoursSince = s => (s ? (Date.now() - Date.parse(`${String(s).replace(' ', 'T')}${String(s).includes('Z') ? '' : 'Z'}`)) / 3.6e6 : null);
const KIND = { generate: 'Video', upload: 'Video', variant: 'Variant', carousel: 'Carousel', static: 'Static' };
const ROUTE_SHORT = { own: 'own material', ai: 'AI-made', original: 'on another creator\'s video' };
// Posting's pages sit in two spaces (rebrand stage 3): To post is Studio's last tab, Posted and Numbers are Signal's.
const tabsOf = tab => (tab === '/to-post' ? STUDIO_TABS : signalTabs());
// each Posting page is titled by what it is (rebrand, the spaces' look): the queue, the last posts, tonight's numbers
const TITLES = { '/to-post': 'To post', '/to-post/posted': 'Posted', '/to-post/tonight': 'Numbers', '/links': 'Links' };
const version = f => { try { return fs.statSync(path.join(ROOT, 'public', f)).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
const initial = name => [...String(name || '?').trim()][0]?.toUpperCase() || '?';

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
// Whether a person still has to add a sound in the app: a TikTok sound, or none at all on a silent video.
const needsSound = (p, f) => p.song_kind === 'tiktok' || (!p.song_kind && Boolean(f.video) && !production.expectFor(p, f.video).sound);

// The accounts to pick from, the piece's preselected: "Meme (@meme.feed) · TikTok, by hand".
const accountOptions = (list, current) => html`<option value="">–</option>${list.map(a => html`<option value="${a.id}" ${a.id === current?.id ? raw('selected') : ''}>${social.label(a)} · ${social.PLATFORMS[a.platform]}${a.platform === 'tiktok' && !social.isLinked(a) ? ', by hand' : ''}</option>`)}`;
// An account's name, marked the same way everywhere while it is not chosen yet.
const nameOf = a => (a ? html`${a.name}${a.provisional ? html` <span class="pill prov">provisional</span>` : ''}` : 'No account yet');
const avatarOf = a => html`<span class="av" aria-hidden="true">${a ? initial(a.name) : '?'}</span>`;

// The TikTok draft of a video: sent to the piece's account when it is connected through the API. A piece for an
// account posted by hand, or for an Instagram account, has no draft: its file is downloaded and posted in the app.
function draftPart(p, f, ai, acct, userId, own) {
  if (!f.video) return '';
  if (p.publish_id && p.publish_status === 'FAILED') return html`<p class="small bad-text">The TikTok draft failed${p.publish_error ? `: ${p.publish_error}` : ''}. Download the video and post it by hand.</p>`;
  if (p.publish_id) return html`<p class="small">In the TikTok drafts: open the draft in TikTok, post it, then paste its link below.</p>`;
  const api = social.apiOf(own);
  if (own && !api) return html`<p class="small muted">${own.name} ${own.platform === 'tiktok' ? 'is posted by hand: download the video and post it in TikTok' : `is on ${social.PLATFORMS[own.platform]}: download the video and post it there`}.</p>`;
  if (!acct) return html`<p class="small muted"><a href="/connect">Connect TikTok</a> to send it to the drafts, or download it and post it by hand.</p>`;
  return html`<form method="post" action="/productions/${p.id}/tiktok" class="stack" id="draft-${p.id}"><input type="hidden" name="back" value="queue">
    ${ai ? html`<label class="check"><input type="checkbox" name="ai_label" value="1"> ${ailabel.TICK}</label>` : ''}
    <div class="form-actions">${accountPicker(userId, api?.id)}<button>Send to TikTok drafts</button></div></form>`;
}
// Can this piece go to the TikTok drafts from here: a video, not sent yet, on an account connected through the API
// (or, with no account, while TikTok is connected).
const draftable = (x, f, acct) => Boolean(f.video && !x.p.publish_id && acct && (!x.account || social.isLinked(x.account)));

// The piece's poster: its first picture, else the video's first frame.
function poster(p, f) {
  if (f.image) return html`<img src="/productions/${p.id}/file/${f.image.k}" alt="" width="40" height="71" loading="lazy">`;
  if (f.video) return html`<video src="/productions/${p.id}/file/${f.video.k}#t=0.1" muted playsinline preload="metadata" tabindex="-1" aria-hidden="true" width="40" height="71"></video>`;
  return html`<span class="q-nopic" aria-hidden="true"></span>`;
}

// What the row says about the piece in one line: the kind and where it comes from, then what to do in the app.
function rowFacts(x, f) {
  const { p, ai, route, voucher } = x;
  const draftFailed = p.publish_id && p.publish_status === 'FAILED';
  const slides = p.kind === 'carousel' ? json(p.outputs, []).filter(o => o.kind === 'image').length : 0;
  return html`<p class="q-facts"><span>${KIND[p.kind] || p.kind}${slides ? ` · ${slides} slides` : ''} · ${ROUTE_SHORT[route]}</span>
    ${draftFailed ? html`<span class="pill bad">Draft failed</span>` : p.publish_id ? html`<span class="pill ok">In TikTok drafts</span>` : ''}
    ${ai ? html`<span class="pill warn" title="Turn on the AI label in the app when posting">Needs AI label</span>` : ''}
    ${needsSound(p, f) ? html`<span class="pill" title="Add the sound in the app when posting">Add the sound</span>` : ''}
    ${voucher ? html`<span class="pill">Voucher</span>` : ''}</p>`;
}

// The one action of a row, and what the "…" menu holds. `kind` is what the main button does: share (a video), paste
// (a video in the drafts), download (slides or statics) or move (a piece with no account yet).
function mainAction(x, f, { choices, next = false } = {}) {
  const { p } = x;
  const own = x.account && !x.account.archived_at ? x.account : null;
  if (!own && choices.length) return { kind: 'move', label: 'Move to…' };
  if (p.publish_id && p.publish_status !== 'FAILED' && f.video) return { kind: 'paste', label: 'Paste link' };
  if (f.video) return { kind: 'share', label: `Share${next ? ` to ${social.PLATFORMS[own?.platform || 'tiktok']}` : ''}`, on: social.PLATFORMS[own?.platform || 'tiktok'] };
  return { kind: 'download', label: 'Download' };
}
function actionButton(x, f, act, ctx, { primary = false } = {}) {
  const { p } = x;
  const cls = `button ${primary ? 'primary' : ''}`;
  if (act.kind === 'move') return html`<button type="button" class="${cls}" popovertarget="move-${p.id}">${act.label}</button>`;
  const file = act.kind === 'share' ? f.video : act.kind === 'download' ? f.zip || f.image : null;
  return html`<a class="${cls}" href="#piece-${p.id}" role="button" aria-controls="kit-${p.id}" aria-expanded="false" data-act="${act.kind}" data-piece="${p.id}"
    ${file ? html`data-file="/productions/${p.id}/file/${file.k}" data-name="${ctx.core.slug}-${p.id}${path.extname(file.file || '') || ''}" data-type="${file.mime || ''}"` : ''}
    ${act.kind === 'download' && file ? html`data-download="/productions/${p.id}/file/${file.k}?download=1"` : ''}>${act.label}${act.kind === 'share' && !primary ? html`<span class="on-touch"> to ${act.on}</span>` : ''}</a>`;
}

// Move a piece to an account: one button per account, in a pop-up (the row's main action when it has none yet).
const moveMenu = (p, choices, current) => html`<div popover id="move-${p.id}" class="q-menu" aria-label="Move #${p.id} to">
  <p class="q-menu-head">Move #${p.id} to</p>
  <form method="post" action="/to-post/${p.id}/account">${choices.filter(a => a.id !== current?.id).map(a => html`<button name="account" value="${a.id}" class="q-menu-item">${avatarOf(a)}<span><b>${a.name}</b><small>${social.howText(a)}</small></span></button>`)}
    ${current ? html`<button name="account" value="" class="q-menu-item quiet"><span class="av" aria-hidden="true">–</span><span><b>No account</b><small>Back to "No account yet"</small></span></button>` : ''}</form></div>`;

function moreMenu(x, f, acct, choices) {
  const { p } = x;
  const own = x.account && !x.account.archived_at ? x.account : null;
  const dl = f.video || f.zip;
  return html`<div popover id="more-${p.id}" class="q-menu" aria-label="More for #${p.id}">
    ${draftable(x, f, acct) ? html`<a class="q-menu-item" href="#piece-${p.id}" data-open="${p.id}" data-focus="draft-${p.id}"><span class="av" aria-hidden="true">↗</span><span><b>Send to TikTok drafts</b><small>Up to 5 waiting a day</small></span></a>` : ''}
    ${dl ? html`<a class="q-menu-item" href="/productions/${p.id}/file/${dl.k}?download=1"><span class="av" aria-hidden="true">↓</span><span><b>Download</b><small>${f.video ? 'The video' : p.kind === 'carousel' ? 'The slides' : 'The statics'}, to post by hand</small></span></a>` : ''}
    <a class="q-menu-item" href="#piece-${p.id}" data-open="${p.id}" data-focus="link-${p.id}"><span class="av" aria-hidden="true">✓</span><span><b>Mark as posted</b><small>Then paste its link</small></span></a>
    ${choices.length ? html`<button type="button" class="q-menu-item" popovertarget="move-${p.id}"><span class="av" aria-hidden="true">→</span><span><b>Move to…</b><small>${own ? `Now ${own.name}` : 'No account yet'}</small></span></button>` : ''}
    <a class="q-menu-item" href="/productions/${p.id}"><span class="av" aria-hidden="true">#</span><span><b>Open the piece</b><small>Its page, its versions</small></span></a>
  </div>`;
}

// Everything a person needs to post the piece, under its row: the caption to copy, what to add in the app, the
// files, the TikTok draft, and the field for the post's link.
function kit(x, f, acct, userId, choices, ctx) {
  const { p, ai, route, voucher } = x;
  const own = x.account && !x.account.archived_at ? x.account : null;
  const caption = posted.captionOf(p);
  const demo = posted.demoLink(p);
  const dl = (o, label) => html`<a class="button small" href="/productions/${p.id}/file/${o.k}?download=1">${label}</a>`;
  return html`<div class="q-kit" id="kit-${p.id}">
    ${caption ? html`<label>Caption ${copyField(html`<textarea class="copy" rows="3" readonly data-caption="${p.id}">${caption}</textarea>`)}</label>`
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
      <label>Posted? Paste the link <input name="url" id="link-${p.id}" inputmode="url" required maxlength="500" placeholder="https://www.tiktok.com/@${ctx.core.slug}/video/… or instagram.com/reel/…" value="${demo || ''}"></label>
      <details><summary class="small">Numbers, for Instagram or a post made by hand (optional)</summary>
        <div class="grid-form metrics">${Object.entries(posted.NUMBERS).map(([k, label]) => html`<label>${label}<input name="${k}" inputmode="numeric" maxlength="12"></label>`)}</div></details>
      <div class="form-actions"><button>Mark as posted</button></div>
    </form>
  </div>`;
}

function queueRow(x, acct, userId, choices, ctx) {
  const { p } = x;
  const f = filesOf(p);
  const caption = posted.captionOf(p);
  const act = mainAction(x, f, { choices });
  const own = x.account && !x.account.archived_at ? x.account : null;
  return html`<li class="q-row" id="piece-${p.id}" data-piece="${p.id}" data-ai="${x.ai ? '1' : ''}" data-video="${draftable(x, f, acct) ? '1' : ''}">
    <label class="q-tick"><input type="checkbox" name="ids" value="${p.id}" form="bulk" aria-label="Select #${p.id}"></label>
    <span class="q-pic">${poster(p, f)}</span>
    <div class="q-main">
      <p class="q-title"><span class="q-id">#${p.id}</span> <a href="/productions/${p.id}" title="${p.title || 'Untitled'}">${p.title || 'Untitled'}</a></p>
      ${caption ? html`<p class="q-cap" title="${caption}">${caption}</p>` : html`<p class="q-cap muted">No caption yet: write one when posting.</p>`}
      ${rowFacts(x, f)}
    </div>
    <div class="q-acts">${actionButton(x, f, act, ctx)}<button type="button" class="q-more" popovertarget="more-${p.id}" aria-label="More for #${p.id}"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="4.5" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="15.5" cy="10" r="1.5"/></svg></button></div>
    ${kit(x, f, acct, userId, choices, ctx)}
    ${moreMenu(x, f, acct, choices)}
    ${choices.length ? moveMenu(p, choices, own) : ''}
  </li>`;
}

// Today's pace of an account (or of all of them): what is posted, of what the plan aims for, and what waits. "Short"
// when what waits cannot reach today's aim.
function paceOf(today, target, waiting) {
  const due = target ? Math.max(0, target - today) : 0;
  return { today, target, waiting, short: Math.max(0, due - waiting) };
}
const pacedText = ({ today, target }) => (target ? html`<b>${today}</b> of ${target} posted today` : html`<b>${today}</b> posted today`);
const ticks = ({ today, target }) => html`<span class="ticks" aria-hidden="true">${Array.from({ length: Math.min(target || 0, 12) }, (_, i) => html`<i class="${i < today ? 'on' : ''}"></i>`)}</span>`;

// The accounts on top: All, then each account, with today's pace and the queue. A link each, so it works without
// JavaScript, and the pick is remembered for the person.
function accountStrip(base, pick, list, paces, all, { waitingWord = 'waiting' } = {}) {
  const tile = (key, a, pc, name, sub) => html`<a class="at" href="${base}?account=${key}" ${pick === key ? raw('aria-current="page"') : ''}>
    <span class="at-who">${a ? avatarOf(a) : html`<span class="av" aria-hidden="true">∑</span>`}<span class="at-name"><b>${name}</b><span class="at-sub">${sub}</span></span></span>
    <span class="at-today">${pacedText(pc)}</span>${ticks(pc)}
    <span class="at-q ${pc.short ? 'short' : ''}">${pc.waiting} ${waitingWord}${pc.short ? ` · ${pc.short} short` : ''}</span></a>`;
  return html`<nav class="at-strip" aria-label="Accounts">
    ${tile('all', null, all, 'All accounts', `${list.length} ${list.length === 1 ? 'account' : 'accounts'}`)}
    ${list.map(a => tile(String(a.id), a, paces.get(a.id), a.name, html`${a.provisional ? html`<span class="pill prov">provisional</span>` : ''}${a.handle ? ` @${a.handle}` : a.provisional ? '' : social.isLinked(a) ? 'TikTok, connected' : 'no handle yet'}`))}
  </nav>`;
}

// The account's plan, the team's card of five (vetto-flow, lib/account-plans.js FIELDS), when something is written.
// Folded under the tiles; written and changed on the plan page.
function planCard(a) {
  const c = plans.get(a.id);
  if (!c || !plans.written(c)) return '';
  const value = f => (f.number ? (a.daily_target ? `${a.daily_target} a day` : '') : c.plan[f.key] || '');
  return html`<details class="card q-plan"><summary><b>${a.name}: the plan</b></summary><dl>
    ${plans.FIELDS.filter(f => value(f)).map(f => html`<dt>${f.label}</dt><dd>${value(f)}</dd>`)}</dl>
    <p class="small"><a href="/to-post/accounts#how-${a.id}">Change how it posts</a></p></details>`;
}

// The one next step: the first piece of the first account still short of today's aim, else the first piece. Null with
// nothing to post.
function nextOf(items, list, paces) {
  const withAccount = items.filter(x => x.account);
  for (const a of list) {
    const first = withAccount.find(x => x.account.id === a.id);
    const pc = paces.get(a.id);
    if (first && pc?.target && pc.today < pc.target) return first;
  }
  return withAccount[0] || items[0] || null;
}
function nextCard(x, acct, choices, ctx) {
  if (!x) return '';
  const { p, route, ai, voucher } = x;
  const f = filesOf(p);
  const act = mainAction(x, f, { choices, next: true });
  const on = x.account ? x.account.name : null;
  const title = act.kind === 'move' ? `Pick an account for #${p.id}`
    : act.kind === 'paste' ? `Post #${p.id} from the TikTok drafts${on ? ` on ${on}` : ''}`
    : act.kind === 'share' ? `Share #${p.id}${on ? ` on ${on}` : ''}` : `Post #${p.id}${on ? ` on ${on}` : ''}`;
  const why = [act.kind === 'paste' ? 'Then paste its link here.' : act.kind === 'move' ? 'Made before the accounts: say where it goes.'
    : route === 'own' ? 'Own material goes first.' : route === 'original' ? 'Built on another creator\'s video.' : 'AI-made.',
  ai && act.kind !== 'move' ? 'Turn on the AI label.' : '', voucher ? 'A voucher post.' : '',
  p.song_kind === 'tiktok' ? `TikTok sound: ${p.song_title}.` : ''].filter(Boolean).join(' ');
  return html`<section class="card q-next" aria-labelledby="next-h"><div><p class="eyebrow">Next</p><h2 id="next-h">${title}</h2><p class="small muted">${why}</p></div>
    ${actionButton(x, f, act, ctx, { primary: true })}</section>`;
}

// The queue in one group per account (in the order of the Accounts page), then the pieces with no account yet.
function queueGroups(queue, choices) {
  const ids = new Set(choices.map(a => a.id));
  const groups = choices.map(a => ({ a, items: queue.filter(x => x.account?.id === a.id) }));
  const none = queue.filter(x => !ids.has(x.account?.id));
  return [...groups, ...(none.length ? [{ a: null, items: none }] : [])];
}

// The pick of this request: ?account= (remembered), else the person's last one.
function pickOf(req, list) {
  const q = req.query.account;
  if (q !== undefined) {
    const v = String(q);
    const ok = v === 'all' || list.some(a => String(a.id) === v);
    if (ok) social.rememberPick(req.user?.id, v);
    return ok ? v : 'all';
  }
  const last = social.lastPick(req.user?.id);
  return last === 'all' || list.some(a => String(a.id) === last) ? last : 'all';
}

// The page around each tab: the title, the lede of the tab, the tabs with their counts, then the tab.
export function postingPage(req, tab, body, { lead, counts = {}, refresh = 0 } = {}) {
  return page(req, 'Posting', html`${flash(req)}
    <link rel="stylesheet" href="/static/units.css">
    <link rel="stylesheet" href="/static/posting.css?v=${version('posting.css')}">
    ${pageHead({ title: tab === '/downloads' ? goalPageOf(brandCtx()).title : TITLES[tab] || 'Signal', actions: html`<a class="button" href="/to-post/accounts">Accounts</a>`, lead })}
    <nav class="tabs" aria-label="Section">${tabsOf(tab).map(([href, label]) => html`<a href="${href}" ${tab === href ? raw('aria-current="page"') : ''}>${label}${counts[href] !== undefined ? html`<span class="n">${counts[href]}</span>` : ''}</a>`)}</nav>
    <div class="posting" data-tab="${tab}">${body}</div>
    <script src="/static/posting.js?v=${version('posting.js')}" defer></script>`, { refresh });
}
// A tab's lede: one short line, and the rest behind an "i" (a pop-up, so it never pushes the page down).
const ledeOf = (line, more) => html`${line} <button type="button" class="q-info" popovertarget="tip-lede" aria-label="More about this">i</button><span popover id="tip-lede" class="q-tip">${more}</span>`;
const tabCounts = (queue, recent) => ({ '/to-post': queue.length, '/to-post/posted': recent.length });

// The paces of every account and of all of them together.
function pacesOf(list, queue) {
  const todayBy = posted.postedTodayBy();
  const paces = new Map(list.map(a => [a.id, paceOf(todayBy.get(a.id) || 0, a.daily_target, queue.filter(x => x.account?.id === a.id).length)]));
  const sum = k => list.reduce((n, a) => n + (paces.get(a.id)[k] || 0), 0);
  const all = { today: posted.postedToday(), target: sum('target') || null, waiting: queue.length, short: sum('short') };
  return { paces, all };
}

posting.get('/posting', requireUser, (req, res) => res.redirect(`/to-post${req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}`));

posting.get('/to-post', requireUser, (req, res) => {
  const ctx = brandCtx();
  const queue = posted.toPost();
  const recent = posted.recent();
  const acct = tiktok.account();
  const choices = social.list();
  const pick = choices.length ? pickOf(req, choices) : 'all';
  const { paces, all } = pacesOf(choices, queue);
  const shown = pick === 'all' ? queue : queue.filter(x => String(x.account?.id) === pick);
  const picked = pick === 'all' ? null : social.get(pick);
  const none = queue.filter(x => !x.account || x.account.archived_at).length;
  const row = x => queueRow(x, acct, req.user?.id, choices, ctx);
  const groups = choices.length ? queueGroups(shown, choices).filter(g => g.items.length) : [{ a: null, items: shown, flat: true }];
  const empty = picked ? html`<div class="card q-empty" role="status"><h3>Nothing waiting for ${picked.name}</h3>
      <p class="muted">${paces.get(picked.id)?.target ? `It aims for ${picked.daily_target} a day. ` : ''}The next piece for it comes from a batch.</p><a class="button" href="/batches">Open Batches</a></div>`
    : html`<div class="card q-empty" role="status"><h3>Nothing to post</h3><p class="muted">Every finished piece is posted. The next one comes from a batch.</p><a class="button" href="/batches">Open Batches</a></div>`;
  res.send(postingPage(req, '/to-post', html`
    ${choices.length ? accountStrip('/to-post', pick, choices, paces, all) : html`<div class="stats"><div class="stat"><b>${posted.postedToday()}</b><span>posted today, of the ${AIM} a day</span></div></div>`}
    ${shown.length ? nextCard(nextOf(shown, choices, paces), acct, choices, ctx) : ''}
    ${picked ? planCard(picked) : ''}
    ${!shown.length ? empty : html`<div class="q-groups ${picked ? 'solo' : ''}" id="queue"><div class="q-tools"><button type="button" class="button small" data-select aria-pressed="false">Select</button></div>${groups.map(g => html`<section class="q-group" id="account-${g.a ? g.a.id : 'none'}" aria-labelledby="g-${g.a ? g.a.id : 'none'}">
        ${g.flat ? '' : html`<div class="q-group-h">${avatarOf(g.a)}<h2 id="g-${g.a ? g.a.id : 'none'}">${g.a ? nameOf(g.a) : 'No account yet'}</h2>
          <span class="small muted">${g.a ? social.howText(g.a) : `Pick an account for ${g.items.length === 1 ? 'this one' : `these ${g.items.length}`}`}</span></div>`}
        <ul class="card q-list">${g.items.map(row)}</ul></section>`)}</div>`}
    ${picked && none ? html`<p class="small muted q-none-note">${none} ${none === 1 ? 'piece has' : 'pieces have'} no account yet. <a class="button small" href="/to-post?account=all#account-none">Show them</a></p>` : ''}
    ${shown.length ? bulkBar(choices, acct) : ''}
    <p class="small muted q-limit">TikTok keeps at most 5 drafts waiting per 24 h. Past that, download the file and post it by hand.</p>`,
  { lead: ledeOf('Ready pieces, in posting order. Nothing posts by itself.', 'Own material first, then AI-made, then vouchers, then remakes of other creators\' videos. Each account keeps its own order.'), counts: tabCounts(queue, recent) }));
});

// The bar for several pieces at once, shown once one is ticked. Without JavaScript it stays under the queue.
// Sending to the TikTok drafts asks first (a short dialog: how many, the 5-a-day limit, the AI label tick for the
// AI-made ones). Without JavaScript the button sends them straight away, without the tick, as a single send does.
const bulkBar = (choices, acct) => html`<form id="bulk" method="post" action="/to-post/bulk" class="bulk-bar" aria-label="Selected pieces">
  <p class="bulk-top"><b class="bulk-n" aria-live="polite">Tick pieces to act on several at once</b><button type="button" class="link small" data-clear>Clear</button></p>
  <div class="bulk-acts">
    <button name="do" value="posted">Mark as posted</button>
    ${acct ? html`<button name="do" value="drafts" data-ask="bulk-drafts">Send to TikTok drafts</button>` : ''}
    ${choices.length ? html`<button type="button" popovertarget="bulk-move">Move to…</button>` : ''}
  </div>
  ${choices.length ? html`<div popover id="bulk-move" class="q-menu" aria-label="Move the selected pieces to"><p class="q-menu-head">Move the selected pieces to</p>
    ${choices.map(a => html`<button name="do" value="move:${a.id}" class="q-menu-item">${avatarOf(a)}<span><b>${a.name}</b><small>${social.howText(a)}</small></span></button>`)}</div>` : ''}
  ${acct ? html`<dialog id="bulk-drafts" class="q-dialog" aria-labelledby="bulk-drafts-h"><h2 id="bulk-drafts-h">Send to the TikTok drafts?</h2>
    <p class="small" data-ask-n></p>
    <p class="small muted">TikTok keeps at most 5 drafts waiting per 24 h. A video on an account posted by hand is skipped.</p>
    <label class="check small bulk-ai"><input type="checkbox" name="ai_label" value="1"> ${ailabel.TICK.replace(' for this post', '')} on the AI-made ones</label>
    <div class="form-actions"><button name="do" value="drafts" class="q-send">Send</button><button type="button" class="link" data-close>Cancel</button></div></dialog>` : ''}
</form>`;

// Several pieces at once: marked as posted (their links come later, on Posted), sent to the TikTok drafts, or moved to
// an account. Each piece is tried on its own; what could not be done is said, piece by piece.
posting.post('/to-post/bulk', requireUser, async (req, res) => {
  const ids = [...new Set([req.body?.ids].flat().map(Number).filter(n => Number.isInteger(n) && n > 0))];
  const act = String(req.body?.do || '');
  if (!ids.length) return back(res, '/to-post', 'Tick one piece or more first.', true);
  const done = [], failed = [];
  const tryEach = async fn => { for (const id of ids) { try { await fn(id); done.push(id); } catch (e) { failed.push(`#${id}: ${e.message}`); } } };
  const list = xs => xs.map(id => `#${id}`).join(', ');
  let said = '';
  if (act.startsWith('move:')) {
    const a = social.get(act.slice(5));
    if (!a || a.archived_at) return back(res, '/to-post', 'Pick one of the accounts.', true);
    await tryEach(id => { if (!production.get(id)) throw new Error('it does not exist.'); social.setPiece(id, a.id); });
    said = `Moved to ${a.name}: ${list(done)}.`;
  } else if (act === 'posted') {
    await tryEach(id => posted.markWithoutLink(id, { userId: req.user.id }));
    said = `Marked as posted: ${list(done)}. Paste their links on Posted once they are up.`;
  } else if (act === 'drafts') {
    await tryEach(async id => {
      const p = production.get(id);
      if (!p) throw new Error('it does not exist.');
      const own = social.pieceAccount(p);
      if (own && !social.isLinked(own)) throw new Error(`${own.name} is posted by hand.`);
      await ailabel.sendProduction(id, { tick: req.body?.ai_label === '1', userId: req.user.id, accountId: social.apiOf(own)?.id || null });
    });
    said = `Sent to the TikTok drafts: ${list(done)}. Check the notifications in TikTok.`;
  } else return back(res, '/to-post', 'Pick what to do with them.', true);
  const msg = [done.length ? said : '', failed.length ? `Not done: ${failed.join(' · ')}` : ''].filter(Boolean).join(' ');
  back(res, '/to-post', msg, !done.length);
});

posting.post('/to-post/:id/posted', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const r = await posted.markPosted(id, req.body?.url, { userId: req.user.id, numbers: req.body || {}, accountId: Number(req.body?.account) || null });
    const where = r.account ? `${r.account.name} (${posted.PLATFORMS[r.platform]})` : posted.PLATFORMS[r.platform];
    back(res, '/to-post/posted', `#${id} is posted on ${where}.${r.note ? ` ${r.note}` : ''}${r.measured ? ' The first numbers were pulled.' : r.typed ? ' The numbers are saved.' : ' Type its numbers tonight, at 21:00.'}`);
  } catch (e) { back(res, `/to-post#piece-${id}`, e.message, true); }
});

// The account a piece is for, set from the queue (vetto-flow sets it at "Make it"); empty clears it.
posting.post('/to-post/:id/account', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    if (!production.get(id)) throw new Error('This production does not exist.');
    const a = social.setPiece(id, Number(req.body?.account) || null);
    back(res, `/to-post#piece-${id}`, a ? `#${id} is for ${a.name}.` : `#${id} has no account now.`);
  } catch (e) { back(res, `/to-post#piece-${id}`, e.message, true); }
});

// ---------------------------------------------------------------- Posted
// The posts of the last 7 days, newest first, each with its numbers or how long it has waited for them, and its link
// (a post marked without one gets it here).
function postedRow(x, acct, accountsById) {
  const p = production.get(x.production_id);
  const f = p ? filesOf(p) : { video: null, image: null, zip: null };
  const a = accountsById.get(x.account_id) || social.get(x.account_id);
  const typed = Boolean(x.manual_id) || !acct;
  const h = hoursSince(x.posted_at);
  const late = !x.numbers && h !== null && h >= NUMBERS_DUE_H;
  const m = x.numbers;
  const key = `${x.production_id}-${x.platform}`;
  const numbers = m ? html`${posted.metricsText(m)}${m.likes !== null && m.likes !== undefined ? ` · ${Number(m.likes).toLocaleString('en')} likes` : ''}<span class="meta">${m.source.startsWith('typed') ? 'typed' : 'from TikTok'}, ${localTime(m.taken_at)}</span>`
    : html`<span class="${late ? 'warn-text' : 'muted'}">No numbers yet${h !== null ? ` · up ${Math.floor(h)} h` : ''}</span>`;
  const main = !x.url && x.manual_id ? html`<a class="button" href="#post-${key}" role="button" aria-controls="pkit-${key}" aria-expanded="false" data-act="open">Add link</a>`
    : !m && typed ? html`<a class="button" href="/to-post/tonight?open=${key}#post-${key}">Add numbers</a>`
    : x.url ? html`<a class="button" href="${x.url}" target="_blank" rel="noopener noreferrer">Open post</a>` : '';
  return html`<li class="q-row" id="post-${key}">
    <span class="q-pic">${p ? poster(p, f) : html`<span class="q-nopic" aria-hidden="true"></span>`}</span>
    <div class="q-main">
      <p class="q-title"><span class="q-id">#${x.production_id}</span> <a href="/productions/${x.production_id}" title="${x.title || 'Untitled'}">${x.title || 'Untitled'}</a></p>
      <p class="q-cap">${[a?.name, posted.PLATFORMS[x.platform], localTime(x.posted_at)].filter(Boolean).join(' · ')}${x.url ? '' : ' · no link yet'}</p>
      <p class="q-facts">${numbers}</p>
    </div>
    <div class="q-acts">${main}<button type="button" class="q-more" popovertarget="pmore-${key}" aria-label="More for #${x.production_id}"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="4.5" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="15.5" cy="10" r="1.5"/></svg></button></div>
    <div class="q-kit" id="pkit-${key}">
      ${x.manual_id ? html`<form method="post" action="/to-post/posts/${x.manual_id}/link" class="stack"><label>${x.url ? 'Change the link' : 'The post\'s link'} <input name="url" id="plink-${key}" inputmode="url" required maxlength="500" placeholder="https://www.tiktok.com/@…/video/… or instagram.com/reel/…"></label>
        <div class="form-actions"><button>${x.url ? 'Change the link' : 'Add the link'}</button></div></form>` : ''}
      ${typed ? html`<p class="small muted">Its numbers are typed on <a href="/to-post/tonight?open=${key}#post-${key}">Numbers</a>, with the others.</p>` : html`<p class="small muted">Its numbers come from TikTok every 6 hours.</p>`}
    </div>
    <div popover id="pmore-${key}" class="q-menu" aria-label="More for #${x.production_id}">
      ${x.manual_id ? html`<a class="q-menu-item" href="#post-${key}" data-open="post-${key}" data-focus="plink-${key}"><span class="av" aria-hidden="true">↗</span><span><b>${x.url ? 'Change the link' : 'Add the link'}</b><small>So its numbers can be found</small></span></a>` : ''}
      ${typed ? html`<a class="q-menu-item" href="/to-post/tonight?open=${key}#post-${key}"><span class="av" aria-hidden="true">#</span><span><b>Type its numbers</b><small>On Numbers, with the others</small></span></a>` : ''}
      <a class="q-menu-item" href="/productions/${x.production_id}"><span class="av" aria-hidden="true">→</span><span><b>Open the piece</b><small>Its page, its versions</small></span></a>
      <a class="q-menu-item" href="/campaigns/new?piece=${x.production_id}"><span class="av" aria-hidden="true">✦</span><span><b>Make a campaign from this</b><small>If it worked: you say so</small></span></a>
      ${x.manual_id ? html`<form method="post" action="/to-post/posts/${x.manual_id}/remove" onsubmit="return confirm('Not posted after all? The piece goes back to the queue.')"><button class="q-menu-item"><span class="av" aria-hidden="true">↺</span><span><b>Not posted</b><small>Back to the queue</small></span></button></form>` : ''}
    </div>
  </li>`;
}

posting.get('/to-post/posted', requireUser, (req, res) => {
  const queue = posted.toPost();
  const recent = posted.recent();
  const acct = tiktok.account();
  const choices = social.list();
  const pick = choices.length ? pickOf(req, choices) : 'all';
  const shown = pick === 'all' ? recent : recent.filter(x => String(x.account_id) === pick);
  const late = shown.filter(x => !x.numbers && hoursSince(x.posted_at) >= NUMBERS_DUE_H).length;
  const noLink = shown.filter(x => x.manual_id && !x.url).length;
  const byId = new Map(social.list({ archived: true }).map(a => [a.id, a]));
  const { paces, all } = pacesOf(choices, queue);
  const postedBy = new Map(choices.map(a => [a.id, recent.filter(x => x.account_id === a.id).length]));
  for (const a of choices) paces.set(a.id, { ...paces.get(a.id), waiting: postedBy.get(a.id), short: 0 });
  res.send(postingPage(req, '/to-post/posted', html`
    ${choices.length ? accountStrip('/to-post/posted', pick, choices, paces, { ...all, waiting: recent.length, short: 0 }, { waitingWord: 'this week' }) : ''}
    ${late || noLink ? html`<p class="q-alert" role="status">${[late && `${late} ${late === 1 ? 'post has' : 'posts have'} no numbers after ${NUMBERS_DUE_H} h`, noLink && `${noLink} ${noLink === 1 ? 'post has' : 'posts have'} no link yet`].filter(Boolean).join(' · ')}.</p>` : ''}
    ${shown.length ? html`<ul class="card q-list" id="posted">${shown.map(x => postedRow(x, acct, byId))}</ul>`
    : html`<div class="card q-empty" role="status"><h3>Nothing posted in the last 7 days</h3><p class="muted">Posted pieces show here with their views and shares, per account.</p></div>`}`,
  { lead: ledeOf('The last 7 days and their numbers.', 'TikTok numbers come by themselves every 6 hours. The others are typed tonight, at 21:00, on Numbers.'), counts: tabCounts(queue, recent) }));
});

posting.post('/to-post/:id/numbers', requireUser, (req, res) => {
  try {
    const saved = posted.typeNumbers(req.params.id, req.body?.platform, req.body || {});
    back(res, '/to-post/posted', saved ? 'Numbers saved.' : 'Type at least one number.', !saved);
  } catch (e) { back(res, '/to-post/posted', e.message, true); }
});

// The link of a post marked without one (or a new link for it).
posting.post('/to-post/posts/:postId/link', requireUser, async (req, res) => {
  try {
    const r = await posted.addLink(req.params.postId, req.body?.url, { userId: req.user.id });
    back(res, '/to-post/posted', `#${r.productionId} has its link${r.account ? ` on ${r.account.name}` : ''}.${r.note ? ` ${r.note}` : ''}${r.measured ? ' The first numbers were pulled.' : ''}`);
  } catch (e) { back(res, '/to-post/posted', e.message, true); }
});

posting.post('/to-post/posts/:postId/remove', requireUser, (req, res) => {
  const m = posted.unmark(req.params.postId, { userId: req.user.id });
  back(res, m ? `/to-post#piece-${m.production_id}` : '/to-post/posted', m ? `#${m.production_id} is back in the queue.` : 'That post was already removed.', !m);
});

// ---------------------------------------------------------------- accounts
// The accounts the pieces are posted on (lib/social-accounts.js): a name, a platform and an @handle, posted by hand or
// linked to a TikTok connection from the TikTok page. Names can change at any time: the 3 new ones are provisional.
const accountFields = (a = {}) => html`
  <label>Name <input name="name" required maxlength="40" value="${a.name || ''}" placeholder="e.g. Main account"></label>
  <label>Handle <input name="handle" maxlength="31" value="${a.handle ? `@${a.handle}` : ''}" placeholder="@ (from the first post's link)"></label>
  <label>Posts a day <input name="daily_target" inputmode="numeric" maxlength="2" value="${a.daily_target ?? ''}" placeholder="e.g. 2"></label>
  <label>App Store code (ct) <input name="ct" maxlength="40" value="${a.ct || ''}" placeholder="e.g. main"></label>
  <label class="check span2"><input type="hidden" name="provisional" value="0"><input type="checkbox" name="provisional" value="1" ${a.provisional ? raw('checked') : ''}> The name is provisional: not chosen yet</label>`;

// The account files in the repository (creative/accounts/, lib/stats-import.js), for the brand its accounts.json names:
// what importing them would add, said per account, with one Import button. Another brand sees no card. The same file twice adds nothing, so the card goes quiet once they are in.
const fmtCount = n => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en'));
async function filesCard() {
  const { files, names } = statsImport.brandFiles(brandCtx().core.slug);
  if (!files.length) return '';
  const p = await statsImport.plan(files, { names });
  const todo = p.posts.filter(x => x.action !== 'same');
  const followers = p.followers.filter(x => x.action !== 'same');
  const days = [...new Set(p.files.map(f => f.taken.day))].sort();
  const per = [...new Map(todo.map(x => [x.key, x.account])).values()].map(a => {
    const mine = todo.filter(x => x.key === a.key);
    return html`<li><b>${a.name}</b> (@${a.handle}${a.platform === 'instagram' ? ', Instagram' : ''})${a.isNew ? html` <span class="pill">new account</span>` : ''}:
      ${mine.filter(x => x.action === 'new').length} new posts, ${mine.filter(x => x.action !== 'new').length} newer numbers</li>`;
  });
  return html`<section class="card" id="files"><h2>Numbers from the account files</h2>
    <p class="small muted">${p.files.length} files read from the public posts, ${days.length > 1 ? `${days[0]} to ${days.at(-1)}` : days[0]}. TikTok gives views, likes, saves, comments and shares; Instagram only likes and comments without a login.</p>
    ${p.problems.length ? html`<p><b>Nothing can come in until these are fixed:</b></p><ul>${p.problems.map(x => html`<li>${x}</li>`)}</ul>`
      : todo.length || followers.length ? html`<ul>${per}</ul>${followers.length ? html`<p class="small">Followers: ${followers.map(x => `${x.account.name} ${fmtCount(x.followers)} on ${x.day}`).join(' · ')}</p>` : ''}
        <form method="post" action="/to-post/accounts/import"><button class="primary">Import</button></form>
        <p class="small muted">Each post comes in as a piece made outside Vetto, on its account, with its numbers on the day they were read. A new account is provisional: rename it above.</p>`
      : html`<p class="small">Everything in the files is in.</p>`}
  </section>`;
}

// The TikTok accounts Vetto pulls that are tied to no account here (lib/followers.js, M4): their followers count only on
// the TikTok page until the account is linked to its connection below, or its @handle is set.
function unmatchedLine() {
  const rows = followers.unmatched(B());
  return rows.length ? html`<p class="small muted" id="unmatched">Pulled from TikTok but not tied to an account here, so their followers do not count on Signal yet: ${rows.map(r => `${r.handle ? `@${r.handle}` : r.account_ref} (${r.why})`).join('; ')}. Link the account to its TikTok connection under Change, or give it the same @handle.</p>` : '';
}

posting.get('/to-post/accounts', requireUser, async (req, res) => {
  const rows = social.list({ archived: true });
  const apis = tiktok.accounts();
  const todayBy = posted.postedTodayBy();
  const totals = accountNumbers.totals();
  const files = await filesCard().catch(e => html`<section class="card" id="files"><h2>Numbers from the account files</h2><p>${e.message}</p></section>`);
  const apiSelect = a => html`<label class="span2">TikTok connection <select name="tiktok_account_id"><option value="">None: posted by hand</option>
    ${apis.map(x => html`<option value="${x.id}" ${x.id === a.tiktok_account_id ? raw('selected') : ''}>${accounts.label(x)}</option>`)}</select></label>`;
  res.send(page(req, 'Accounts', html`${flash(req)}
    ${pageHead({ title: 'Accounts', lead: 'The accounts the pieces are posted on. An account needs no TikTok connection: its posts are marked on Posting and their numbers typed. A TikTok account connected on the TikTok page can be linked here, so its drafts go there and its numbers are pulled.' })}
    ${tabs(ATLAS_TABS, req.path)}
    <section class="card" id="accounts"><h2>Accounts</h2>
      ${rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Account</th><th>Where</th><th class="num">Today</th><th class="num">Posts</th><th class="num">Views</th><th class="num">Likes</th><th class="num">Followers</th><th>ct</th><th></th></tr></thead><tbody>
        ${rows.map(a => { const t = totals.get(a.id) || {}; return html`<tr id="account-${a.id}" class="${a.archived_at ? 'muted' : ''}"><td><b>${a.name}</b>${a.provisional ? html` <span class="pill">provisional</span>` : ''}<span class="meta">${a.handle ? `@${a.handle}` : 'no handle yet'}</span></td>
          <td>${a.archived_at ? 'archived' : social.howText(a)}</td>
          <td class="num">${todayBy.get(a.id) || 0}${a.daily_target ? ` / ${a.daily_target}` : ''}</td>
          <td class="num">${t.posts || 0}</td><td class="num">${fmtCount(t.views)}</td><td class="num">${fmtCount(t.likes)}</td>
          <td class="num">${fmtCount(t.followers)}${t.followersDay ? html`<span class="meta">${t.followersDay}${t.followersFrom === 'pulled' ? ' · from TikTok' : ''}</span>` : ''}</td>
          <td>${a.ct ? html`<code>${a.ct}</code>` : '–'}</td>
          <td>${a.archived_at ? '' : html`<a class="small" href="#how-${a.id}">How it posts</a>`}<details><summary class="small">Change</summary>
              <form method="post" action="/to-post/accounts/${a.id}" class="grid-form">${accountFields(a)}${a.platform === 'tiktok' ? apiSelect(a) : ''}
                <div class="form-actions span2"><button class="primary">Save</button></div></form></details>
            <form method="post" action="/to-post/accounts/${a.id}/${a.archived_at ? 'restore' : 'archive'}" ${a.archived_at ? '' : raw(`onsubmit="return confirm('Archive this account? Its pieces and posts keep its name; it leaves the choices.')"`)}><button class="link small">${a.archived_at ? 'Restore' : 'Archive'}</button></form></td></tr>`; })}
      </tbody></table></div>` : html`<div class="empty"><p><b>No account yet.</b></p><p>Add the accounts you post on.</p></div>`}
      ${unmatchedLine()}
    </section>
    ${files}
    <section class="card" id="add"><h2>Add an account</h2>
      <form method="post" action="/to-post/accounts" class="grid-form">
        ${accountFields()}
        <label>Platform <select name="platform">${Object.entries(social.PLATFORMS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
        <div class="form-actions span2"><button class="primary">Add the account</button></div>
      </form>
      <p class="small muted">The handle can stay empty: the first post marked with a link from this account fills it in. Posts a day is the pace shown on Posting; How it posts can set it too.</p>
    </section>
    ${howItPosts()}`));
});

posting.post('/to-post/accounts', requireUser, (req, res) => {
  try {
    const id = social.add(req.body || {}, req.user.id);
    back(res, `/to-post/accounts#account-${id}`, `${social.get(id).name} is added.`);
  } catch (e) { back(res, '/to-post/accounts#add', e.message, true); }
});

posting.post('/to-post/accounts/import', requireUser, async (req, res) => {
  try {
    const { files, names } = statsImport.brandFiles(brandCtx().core.slug);
    if (!files.length) throw new Error('This brand has no account files to import.');
    const p = await statsImport.plan(files, { names });
    const r = statsImport.apply(p, { userId: req.user.id });
    back(res, '/to-post/accounts#accounts', `Imported: ${r.pieces} new posts, ${r.snapshots + r.updated} numbers, ${r.followers} followers counts${r.accounts ? `, ${r.accounts} new accounts (provisional)` : ''}.`);
  } catch (e) { back(res, '/to-post/accounts#files', e.message, true); }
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

// ---------------------------------------------------------------- Numbers: the daily results log
// The day's results in one screen and one Save (the plan of 8 Oct: "seara, 21:00, 2 minutes"; the 2-minute log of
// 20 Oct, lib/results-log.js), the Numbers tab of Posting. On top, a post made outside Vetto is added with its link
// (its own small form). Then the one form: Views, Likes, Comments, Shares and Saves of each post whose numbers are typed
// (made by hand or outside Vetto, or with no TikTok connection), the ones due at about 24 h first and the others folded;
// then Followers, Link clicks and Vouchers of each account for the day. The goal's number (the app's downloads, for
// a downloads goal) is typed on its own page, /downloads (M11, 9 Dec 2026): here one row says where it stands and links there.
// Under it, the month's downloads in one line.
// Last numbers stay in grey in the fields. An empty field is unknown, never 0, and saves nothing. One number that cannot
// be read saves nothing at all, and the page keeps what was typed.
const POST_FIELDS = posted.NUMBERS;
// What each account number counts, said next to it.
const ACCOUNT_SAYS = { followers: 'total', link_clicks: 'today', vouchers: 'today' };
const fmt = v => (v === null || v === undefined ? '' : Number(v).toLocaleString('en'));
const postKey = x => `post-${x.production_id}-${x.platform}-`;
// The posts in three groups: due now (open), posted in the last hours (folded: due tomorrow), typed already (folded).
const POST_GROUPS = [
  ['due', 'Due: about 24 h old', ''],
  ['early', 'Posted in the last 18 h', 'due tomorrow, at about 24 h'],
  ['done', 'Typed at about 24 h', 'update them when you like'],
];
const weekday = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// A post made outside Vetto, added with its link (lib/results-log.js addPost): its own small form, above the numbers.
// Folded until it is asked for (?add=1) or an add failed; then it keeps what was typed.
function addCard({ values = {}, error = '', open = false } = {}) {
  const v = k => (values[k] === undefined || values[k] === null ? '' : String(values[k]));
  const t = todayIs();
  const accs = social.list();
  const pieces = log.pieces();
  const formats = log.formats();
  return html`<details class="card add n-add" id="add" ${error || open ? raw('open') : ''}>
    <summary>Add a post made outside Vetto <span class="muted">its link, account, hook and format</span></summary>
    ${error ? html`<div class="flash bad" role="alert">${error} Nothing was added.</div>` : ''}
    <form method="post" action="/to-post/tonight/post" class="grid-form n-add-form">
      <label class="span2">Link <input name="url" inputmode="url" required maxlength="500" value="${v('url')}" placeholder="https://www.tiktok.com/@…/video/… or instagram.com/reel/…"></label>
      ${accs.length ? html`<label>Account <select name="account">${accountOptions(accs, social.get(v('account')))}</select></label>` : ''}
      <label>Posted on <input type="date" name="day" value="${v('day') || t}" max="${t}"></label>
      <label class="span2">Hook <input name="hook" maxlength="150" value="${v('hook')}" placeholder="The first words, on screen or said"></label>
      <label>Format <input name="format" maxlength="60" list="n-formats" value="${v('format')}" placeholder="e.g. POV, skit, meme">${formats.length ? html`<datalist id="n-formats">${formats.map(f => html`<option value="${f}"></option>`)}</datalist>` : ''}</label>
      <label>From a save <select name="save"><option value="">–</option>${log.saves().map(s => html`<option value="${s.id}" ${String(s.id) === v('save') ? raw('selected') : ''}>#${s.id} ${s.author_name || s.title || 'Radar save'}</option>`)}</select></label>
      ${pieces.length ? html`<label class="span2">Or it is a Vetto piece <select name="piece"><option value="">No: made outside Vetto</option>${pieces.map(p => html`<option value="${p.id}" ${String(p.id) === v('piece') ? raw('selected') : ''}>#${p.id} ${p.title || 'Untitled'}</option>`)}</select></label>` : ''}
      <div class="form-actions span2"><button>Add the post</button></div>
    </form>
    <p class="small muted">A TikTok link carries its account and its time; for Instagram, pick the account and the day. Its numbers are typed below once it is about 24 h old.</p>
  </details>`;
}

// One post's card: its picture, name, account and age, and its five numbers, the last known ones in grey.
function postCard(x, field) {
  const m = x.numbers;
  const known = posted.lastKnown(x.production_id, x.platform);
  const a = social.get(x.account_id);
  const p = production.get(x.production_id);
  const age = x.hours === null ? localTime(x.posted_at) : x.hours < 48 ? `${x.hours} h ago` : `${Math.floor(x.hours / 24)} days ago`;
  return html`<fieldset class="card n-card n-post" id="post-${x.production_id}-${x.platform}"><legend class="sr-only">#${x.production_id} ${x.title || 'Untitled'}</legend>
    <span class="n-who"><span class="q-pic n-pic">${p ? poster(p, filesOf(p)) : ''}</span><span><b title="${x.title || 'Untitled'}"><span class="q-id">#${x.production_id}</span> ${x.title || 'Untitled'}</b>
    <span class="n-meta">${[a?.name, posted.PLATFORMS[x.platform], `posted ${age}`, m ? `${m.source.startsWith('typed') ? 'typed' : 'read'} ${localTime(m.taken_at)}` : 'no numbers yet'].filter(Boolean).join(' · ')}</span></span></span>
    ${Object.entries(POST_FIELDS).map(([k, label]) => field(`${postKey(x)}${k}`, label, fmt(known?.[k])))}</fieldset>`;
}

// The checkpoints that ask for numbers (lib/post-checkpoints.js): every post Vetto cannot read by itself asks at 24 h,
// 48 h and 7 days. Each has its own small form, so one is saved at a time; numbers typed in a post's card below, while a
// checkpoint is open, count for it too.
function checkpointsCard() {
  const { due } = postCheckpoints.due();
  if (!due.length) return '';
  return html`<section class="n-form" id="checkpoints"><h3 class="n-sub">Checkpoints due · ${due.length} <small>numbers Vetto cannot read by itself, kept as typed by hand</small></h3>
    ${due.map(c => html`<form method="post" action="/to-post/checkpoints" id="cp-${c.post}-${c.mark}">
      <input type="hidden" name="post" value="${c.post}"><input type="hidden" name="mark" value="${c.mark}">
      <fieldset class="card n-card n-post"><legend class="sr-only">${c.label} of ${c.piece?.code || c.post}</legend>
        <span class="n-who"><span class="av" aria-hidden="true">${c.label.split(' ')[0]}</span><span><b>${c.label} · ${c.piece ? `${c.piece.code}` : c.production_id ? `#${c.production_id}` : c.post}</b>
        <span class="n-meta">${[c.channel, c.account, `posted ${localTime(c.posted_at)}`, `open until ${localTime(c.closes_at)}`].filter(Boolean).join(' · ')}${c.url ? html` · <a href="${c.url}" target="_blank" rel="noopener">the post</a>` : ''}</span></span></span>
        ${Object.entries(postCheckpoints.NUMBERS).map(([k, label]) => html`<label class="n-field"><span>${label}</span><input name="${k}" inputmode="numeric" maxlength="12" placeholder="–"></label>`)}</fieldset>
      <div class="n-foot"><span class="small muted">Only what the app shows; empty means not known.</span><button>Save the ${c.label} numbers</button></div>
    </form>`)}</section>`;
}

function tonightPage(req, { values = {}, error = '', open = '', add = {} } = {}) {
  const ctx = brandCtx();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(values.day || '')) ? values.day : todayIs();
  const posts = log.posts();
  const accs = social.list();
  const val = (k, fallback = '') => (values[k] !== undefined ? values[k] : fallback);
  const field = (name, label, hint, value = '', says = '') => html`<label class="n-field"><span>${label}${says ? html` <small>${says}</small>` : ''}</span><input name="${name}" inputmode="numeric" maxlength="12" value="${val(name, value)}" placeholder="${hint || '–'}"></label>`;
  const typedIn = x => Object.keys(POST_FIELDS).some(k => String(values[`${postKey(x)}${k}`] ?? '').trim() !== '');
  const groups = POST_GROUPS.map(([state, title, sub]) => ({ state, title, sub, items: posts.filter(x => x.state === state) })).filter(g => g.items.length);
  const dl = downloads.get(day);
  return postingPage(req, '/to-post/tonight', html`${error ? html`<div class="flash bad" role="alert">${error}</div>` : ''}
    ${addCard({ ...add, open: add.open || req.query.add === '1' })}
    ${checkpointsCard()}
    <form method="post" action="/to-post/tonight" class="n-form">
      <div class="n-head"><h2>${day === todayIs() ? 'Tonight · ' : ''}${weekday(day)}</h2>
        <label class="n-day">Day <input type="date" name="day" value="${day}" max="${todayIs()}"></label></div>
      ${posts.length && !groups.some(g => g.state === 'due') ? html`<p class="small muted n-none">No post is due now: each has its numbers at about 24 h, or is not a day old yet.</p>` : ''}
      ${groups.map(g => (g.state === 'due' ? html`<h3 class="n-sub">${g.title} · ${g.items.length}</h3>${g.items.map(x => postCard(x, field))}`
    : html`<details class="n-more" ${g.items.some(x => typedIn(x) || `${x.production_id}-${x.platform}` === open) ? raw('open') : ''}><summary class="n-sub">${g.title} · ${g.items.length} <small>${g.sub}</small></summary>
        ${g.items.map(x => postCard(x, field))}</details>`))}
      <h3 class="n-sub">Accounts</h3>
      ${accs.length ? accs.map(a => {
        const now = accountNumbers.get(a.id, day);
        const last = accountNumbers.before(a.id, day);
        return html`<fieldset class="card n-card"><legend class="sr-only">${a.name}</legend>
          <span class="n-who"><span class="av" aria-hidden="true">${initial(a.name)}</span><span><b>${a.name}${a.provisional ? html` <span class="pill prov">provisional</span>` : ''}</b>
          <span class="n-meta">${[a.handle && `@${a.handle}`, a.platform !== 'tiktok' && social.PLATFORMS[a.platform], now ? `typed ${localTime(now.entered_at)}` : last ? `last typed ${downloads.dayLabel(last.day)}` : 'nothing typed yet'].filter(Boolean).join(' · ')}</span></span></span>
          ${Object.entries(accountNumbers.FIELDS).filter(([k]) => k !== 'vouchers' || ctx.capabilities.vouchers).map(([k, label]) => {
            // link clicks: an account with a tracked link shows the clicks Vetto counted, not a field (M4, 9 Dec 2026)
            if (k === 'link_clicks') {
              const c = followers.clicksOn(B(), a.id, day);
              if (c.tracked !== null) return html`<p class="n-field small"><span>${label} <small>today</small></span> <b>${fmt(c.tracked)}</b> <span class="muted">counted on the tracked link${c.links === 1 ? '' : 's'} by Vetto, click by click, so this is the number shown.${c.typed !== null ? ` The ${fmt(c.typed)} typed before is kept, not used.` : ''}</span></p>`;
            }
            const f = field(`acct-${a.id}-${k}`, label, fmt(last?.[k]), now?.[k] ?? '', ACCOUNT_SAYS[k]);
            const p = k === 'followers' ? followers.followersOn(B(), a.id, day) : null;
            return p?.source === 'pulled' ? html`${f}<p class="small muted">TikTok gave ${fmt(p.pulled)} followers for this day. That one counts, since it comes from TikTok itself; a number typed here is kept but not used.</p>` : f;
          })}</fieldset>`;
      }) : html`<p class="muted">No account yet: add them on <a href="/to-post/accounts">Accounts</a>.</p>`}
      ${goalLink(dl)}
      <div class="n-foot"><span class="small muted">Only fill in what you know. Type 0 when it was zero; empty means not known.</span><button class="primary">Save tonight's numbers</button></div>
    </form>
    ${downloadsLine()}`, { lead: ledeOf('The day\'s results, in one go: about 2 minutes, at 21:00.', 'Add the posts made outside Vetto, then from each app: each post\'s numbers at about 24 h and each account. The goal\'s number has its own page, one click away. Grey is the last number typed. A day typed again replaces that day.'), counts: tabCounts(posted.toPost(), posted.recent()) });
}

// The goal's number is typed on its own page (lib/goal-page.js, M11 of 9 Dec 2026): Numbers only shows where it stands
// today and links there. Nothing when the brand has no such page.
function goalLink(dl) {
  const gp = goalPageOf(brandCtx());
  if (!gp.on) return '';
  let said = '';
  if (gp.mode === 'goal') {
    const g = downloads.goalNumber();
    said = g.value === null ? 'not typed today' : `${n(g.value)}${g.typed === 'total' ? ' so far' : ''}, typed ${localTime(g.at)}`;
  } else said = dl ? `${plural(dl.downloads, 'download', 'downloads')} today, typed ${localTime(dl.entered_at)}` : 'not typed today';
  return html`<div class="card n-card n-goal" id="goal-number">
    <span class="n-who"><span class="av" aria-hidden="true">↓</span><span><b>${gp.title}</b><span class="n-meta">${said}</span></span></span>
    <a class="button" href="/downloads#type">Type the number</a></div>`;
}

posting.get('/to-post/tonight', requireUser, (req, res) => res.send(tonightPage(req, { values: { day: req.query.day }, open: String(req.query.open || '') })));

// A post made outside Vetto (or a Vetto piece's post), added from the log. Back on its card; a failure keeps what was typed.
posting.post('/to-post/tonight/post', requireUser, async (req, res) => {
  try {
    const r = await log.addPost(req.body || {}, { userId: req.user.id });
    const key = `${r.productionId}-${r.platform}`;
    const where = r.account ? `${r.account.name} (${posted.PLATFORMS[r.platform]})` : posted.PLATFORMS[r.platform];
    const then = !r.postedAt ? ' Its numbers come from TikTok.' : log.stateOf({ posted_at: r.postedAt }) === 'early' ? ' Its numbers are due at about 24 h.' : ' Type its numbers below.';
    back(res, `/to-post/tonight?open=${key}#post-${key}`, `#${r.productionId} is in, on ${where}${r.postedAt ? `, posted ${localTime(r.postedAt)}` : ''}.${r.note ? ` ${r.note}` : ''}${then}`);
  } catch (e) { res.status(400).send(tonightPage(req, { add: { values: req.body || {}, error: e.message } })); }
});

// Numbers entered at one due checkpoint (lib/post-checkpoints.js enter): source "hand". Back on Numbers.
posting.post('/to-post/checkpoints', requireUser, (req, res) => {
  try {
    const r = postCheckpoints.enter(req.body || {}, req.user.id, { said_in: 'page' });
    back(res, '/to-post/tonight#checkpoints', `Saved: the ${r.checkpoint.label} numbers of ${r.piece?.code || r.post.key}${r.replaced ? ', in place of the earlier ones' : ''}.`);
  } catch (e) { back(res, '/to-post/tonight#checkpoints', `${e.message}`, true); }
});

// Tonight's numbers have one place: this form, all accounts in one go, one Save (the team, 2 Nov 2026, Q8).
// Later hook: once the accounts are linked, their numbers arrive by themselves into the same tables
// (posted.typeNumbers, accountNumbers.save) and this form keeps only what is still typed by hand.
posting.post('/to-post/tonight', requireUser, (req, res) => {
  const body = req.body || {};
  const day = String(body.day || todayIs());
  try {
    const result = tx(() => {
      let posts = 0, accs = 0;
      for (const x of log.posts()) {
        const n = Object.fromEntries(Object.keys(POST_FIELDS).map(k => [k, body[`${postKey(x)}${k}`]]));
        if (posted.typeNumbers(x.production_id, x.platform, n)) posts++;
      }
      for (const a of social.list()) {
        const pre = `acct-${a.id}-`;
        // Not on the form (an account added since the page opened): left as it is. Emptied on the form: cleared.
        if (!Object.keys(accountNumbers.FIELDS).some(k => body[`${pre}${k}`] !== undefined)) continue;
        // a field not on the form (vouchers off, link clicks counted on a tracked link) keeps what was typed before
        const had = accountNumbers.get(a.id, day) || {};
        const n = Object.fromEntries(Object.entries(accountNumbers.read(body, pre)).map(([k, v]) => [k, body[`${pre}${k}`] === undefined ? had[k] ?? null : v]));
        if (accountNumbers.isEmpty(n) && !accountNumbers.get(a.id, day)) continue;
        accountNumbers.save(a.id, day, n, req.user.id);
        accs++;
      }
      return { posts, accs };
    });
    const said = [result.posts && `${result.posts} ${result.posts === 1 ? 'post' : 'posts'}`, result.accs && `${result.accs} ${result.accs === 1 ? 'account' : 'accounts'}`].filter(Boolean);
    const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said[0];
    back(res, `/to-post/tonight?day=${encodeURIComponent(day)}`, said.length ? `Saved: ${list}.` : 'Nothing typed, so nothing saved.', !said.length);
  } catch (e) { res.status(400).send(tonightPage(req, { values: body, error: `${e.message} Nothing was saved; fix it and save again.` })); }
});
