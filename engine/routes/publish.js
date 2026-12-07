// The send screen: a finished carousel or video to TikTok (lib/publish.js), laid out to TikTok's content sharing guidelines
// (Reel Mill D142): the accounts, the slides, title and caption, who can see it (asked, never preset), comments, duet and
// stitch for a video, the disclosure, the AI label, the declaration, one send button. A post goes now or at a time in the
// brand's time zone, to one or several accounts; in inbox mode it is a draft, in direct mode it is posted (private until
// TikTok's audit). No script: a mistake comes back as the page with the problems. "Coming up" lists the brand's scheduled
// posts and recent sends per account, with cancel, a new time and retry. The history lists this piece's sends.
import { Router } from 'express';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { json } from '../lib/db.js';
import { requireUser } from '../lib/auth.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import * as publish from '../lib/publish.js';
import * as ailabel from '../lib/ailabel.js';
import * as accounts from '../lib/tiktok-accounts.js';

export const publishRouter = Router();

const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
const roleOf = req => req.membership?.role ?? null;
const STATUS = {
  scheduled: 'scheduled', sending: 'sending (outcome unknown)', processing: 'TikTok is fetching it', in_inbox: 'in the TikTok inbox',
  published: 'posted', failed: 'not sent', cancelled: 'cancelled',
};
const zoneOf = () => brandCtx()?.market?.timezone || 'UTC';
// A stored UTC time shown in the brand's time zone, with the zone's name.
function inZone(s, tz = zoneOf()) {
  if (!s) return '–';
  const d = new Date(publish.fromSql(s));
  if (Number.isNaN(d.getTime())) return String(s);
  try { return `${d.toLocaleString('en-GB', { timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} (${tz})`; } catch { return localTime(s); }
}
// The value of a datetime-local field for a stored UTC time, in the brand's zone.
function localValue(s, tz = zoneOf()) {
  const d = new Date(publish.fromSql(s));
  if (Number.isNaN(d.getTime())) return '';
  try {
    const x = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(q => [q.type, q.value]));
    return `${x.year}-${x.month}-${x.day}T${x.hour}:${x.minute}`;
  } catch { return ''; }
}
const idsOf = body => [].concat(body?.accounts ?? body?.account ?? []).map(String).filter(Boolean);

function history(s) {
  if (!s.publications.length) return '';
  return html`<h3>Sends of this piece</h3><ul class="plain stack">${s.publications.map(r => html`<li class="small">
      <b>${STATUS[r.status] || r.status}</b> · sent by ${r.sender || 'someone'}, ${localTime(r.created_at)} · ${r.media === 'video' ? 'video' : `${r.slide_count} slides`}
      ${r.status === 'processing' ? html`<br>TikTok is fetching the slides. It can take a few minutes; then the draft is in the TikTok inbox.` : ''}
      ${r.fail_reason ? html`<br><span class="warn-text">TikTok: ${r.fail_reason}</span>` : ''}
      ${r.error ? html`<br><span class="warn-text">${r.error}</span>` : ''}
      ${r.tiktok_post_ids ? html`<br>Post: ${json(r.tiktok_post_ids, []).join(', ')}` : ''}
      ${r.publish_id ? html`<form method="post" action="/publications/${r.id}/status"><button>Check the status</button></form>` : ''}
      ${r.status === 'sending' && !r.publish_id && s.canSend ? html`<form method="post" action="/publications/${r.id}/abandon"><button>Give up this send</button></form>
        <span>Check the TikTok inbox first: give up only when the draft is not there.</span>` : ''}
    </li>`)}</ul>`;
}

// "Coming up": the brand's scheduled posts and recent sends, per account.
function comingUp(s) {
  if (!s.comingUp.length) return '';
  const byAccount = new Map();
  for (const r of s.comingUp) {
    const key = r.tiktok_account_id;
    if (!byAccount.has(key)) byAccount.set(key, { account: r.account, rows: [] });
    byAccount.get(key).rows.push(r);
  }
  const failedIn = g => s.comingUp.filter(x => x.group_id === g && x.status === 'failed').length;
  const row = r => html`<li class="small stack">
    <span><b>${STATUS[r.status] || r.status}</b> · ${r.piece} · ${r.mode === 'direct' ? 'direct post' : 'inbox draft'}
      · ${r.status === 'scheduled' ? `for ${inZone(r.scheduled_for)}` : localTime(r.sent_at || r.created_at)}</span>
    ${r.uncertain ? html`<span class="warn-text">This send may have reached TikTok. Check the TikTok app before you retry it.</span>` : ''}
    ${r.error ? html`<span class="warn-text">${r.error}</span>` : ''}
    ${r.fail_reason ? html`<span class="warn-text">TikTok: ${r.fail_reason}</span>` : ''}
    ${s.canSend && r.status === 'scheduled' ? html`<form method="post" action="/publications/${r.id}/reschedule" class="form-actions">
        <label class="inline">New time <input type="datetime-local" name="at" value="${localValue(r.scheduled_for)}" required></label>
        <button>Change the time</button></form>
      <form method="post" action="/publications/${r.id}/cancel"><button>Cancel this post</button></form>` : ''}
    ${s.canSend && r.status === 'failed' ? html`<form method="post" action="/publications/${r.id}/retry" class="form-actions">
        ${r.uncertain ? html`<label class="check"><input type="checkbox" name="confirm" value="1"> I checked TikTok: the post is not there</label>` : ''}
        <button>Retry this send</button></form>` : ''}
    ${s.canSend && r.status === 'failed' && r.group_id && failedIn(r.group_id) > 1 ? html`<form method="post" action="/publications/group/${r.group_id}/retry" class="form-actions">
        ${s.comingUp.some(x => x.group_id === r.group_id && x.status === 'failed' && x.uncertain) ? html`<label class="check"><input type="checkbox" name="confirm" value="1"> I checked TikTok: none of these posts is there</label>` : ''}
        <button>Retry every failed send of this group</button></form>` : ''}
  </li>`;
  return html`<h3>Coming up</h3>${[...byAccount.values()].map(g => html`<div class="stack">
    <p><b>${g.account ? accounts.label(g.account) : 'An account that is not connected any more'}</b></p>
    <ul class="plain stack">${g.rows.map(row)}</ul></div>`)}`;
}

function form(s, body) {
  const v = k => (body && k in body ? body[k] : null);
  const on = k => (v(k) === '1' ? raw('checked') : '');
  const direct = s.mode === 'direct';
  const video = s.media === 'video';
  const tz = zoneOf();
  const withCreator = s.creators.filter(c => c.creator);
  const options = [...new Set(withCreator.flatMap(c => c.creator.privacy_level_options || []))];
  const anyCreator = s.creator || withCreator[0]?.creator || null;
  const picked = idsOf(body);
  const connected = s.creators.length ? s.creators.map(c => c.account) : (s.account ? [s.account] : []);
  const capped = s.recent >= s.limits.perDay;
  const why = !s.canSend ? 'Only an owner or an editor can send a post to TikTok.'
    : capped ? `TikTok allows ${s.limits.perDay} ${direct ? 'direct posts' : 'inbox sends'} per account in 24 hours.`
      : s.live && !connected.some(a => !s.liveOn.includes(a.id)) ? 'This post was already sent.' : !s.sendable.ok ? s.sendable.why : null;
  const branded = v('disclose') === '1' && v('branded_content') === '1';
  const label = v('disclose') === '1' ? publish.disclosureLabel(v('your_brand') === '1', branded) : null;
  const slides = video ? '' : html`<ol class="slide-grid">${json(s.p.outputs, []).map((o, k) => ({ ...o, k })).filter(o => o.slide)
    .map(o => html`<li><img src="/productions/${s.p.id}/file/${o.k}" alt="${o.label || `Slide ${o.slide}`}" loading="lazy"></li>`)}</ol>`;
  const who = connected.length > 1
    ? html`<fieldset class="stack"><legend>Post to these TikTok accounts</legend>${connected.map(a => html`<label class="check"><input type="checkbox" name="accounts" value="${a.id}"
        ${(picked.length ? picked.includes(String(a.id)) : a.id === s.account?.id) ? raw('checked') : ''} ${s.liveOn.includes(a.id) ? raw('disabled') : ''}> ${accounts.label(a)}${s.liveOn.includes(a.id) ? ' (already sent)' : ''}</label>`)}</fieldset>`
    : html`${connected[0] ? html`<input type="hidden" name="accounts" value="${connected[0].id}"><span class="small">To <b>${accounts.label(connected[0])}</b></span>` : ''}`;
  return html`<form method="post" action="/productions/${s.p.id}/send" class="stack">
    ${slides}
    <p class="small">Mode: <b>${direct ? 'direct post' : 'inbox draft'}</b>. ${direct ? 'The post goes live on TikTok.' : 'The post is a draft in the TikTok inbox; a person posts it in the TikTok app.'}</p>
    ${direct && !s.audited ? html`<p class="small warn-text">${publish.PRIVATE_NOTE}</p>` : ''}
    <label>Title <input name="title" maxlength="${s.limits.title}" value="${v('title') ?? s.defaults.title}"></label>
    <label>Caption <textarea name="description" maxlength="${s.limits.description}" rows="5">${v('description') ?? s.defaults.description}</textarea></label>
    ${direct && !s.audited ? html`<input type="hidden" name="privacy_level" value="SELF_ONLY"><p class="small">Who can see this post: only you (private until TikTok's audit).</p>`
      : html`<label>Who can see this post <select name="privacy_level">
        <option value="" ${v('privacy_level') ? '' : raw('selected')}></option>
        ${(options.length ? options : anyCreator?.privacy_level_options || []).map(o => html`<option value="${o}" ${v('privacy_level') === o ? raw('selected') : ''}>${o}</option>`)}</select></label>
      ${direct ? '' : html`<p class="small">You choose this again in TikTok: a draft in the inbox is posted from the TikTok app.</p>`}`}
    <label class="check"><input type="checkbox" name="allow_comment" value="1" ${on('allow_comment')} ${anyCreator?.comment_disabled ? raw('disabled') : ''}> Allow comments</label>
    ${video && direct ? html`<label class="check"><input type="checkbox" name="allow_duet" value="1" ${on('allow_duet')} ${anyCreator?.duet_disabled ? raw('disabled') : ''}> Allow duets</label>
      <label class="check"><input type="checkbox" name="allow_stitch" value="1" ${on('allow_stitch')} ${anyCreator?.stitch_disabled ? raw('disabled') : ''}> Allow stitches</label>` : ''}
    <label class="check"><input type="checkbox" name="disclose" value="1" ${on('disclose')}> Disclose post content</label>
    <div class="stack">
      <label class="check"><input type="checkbox" name="your_brand" value="1" ${on('your_brand')}> Your brand: you are promoting yourself or your own business</label>
      <label class="check"><input type="checkbox" name="branded_content" value="1" ${on('branded_content')}> Branded content: you are promoting another brand or a third party</label>
      ${label ? html`<p class="small">${label}</p>` : ''}
    </div>
    ${s.ai ? html`<label class="check"><input type="checkbox" name="ai_label" value="1" ${on('ai_label')}> ${ailabel.TICK}</label>
      <p class="small warn-text">${ailabel.WARNING}</p>` : ''}
    ${s.needsCheck ? html`<label class="check"><input type="checkbox" name="checked" value="1" ${on('checked')}> I checked the slides</label>` : ''}
    <label class="check"><input type="checkbox" name="consent" value="1"> ${publish.declaration(branded)}</label>
    <fieldset class="stack"><legend>When</legend>
      <label class="check"><input type="radio" name="when" value="now" ${v('when') === 'later' ? '' : raw('checked')}> Now</label>
      <label class="check"><input type="radio" name="when" value="later" ${v('when') === 'later' ? raw('checked') : ''}> Schedule</label>
      <label class="inline">Time in ${tz} <input type="datetime-local" name="at" value="${v('at') ?? ''}"></label>
      <p class="small">A scheduled post is checked again with TikTok just before it goes, and is sent within a few minutes of its time.</p>
    </fieldset>
    <div class="form-actions"><button class="primary" ${why ? raw('disabled') : ''}>${direct ? 'Post to TikTok' : 'Send to TikTok inbox'}</button></div>
    ${why ? html`<p class="small">${why}</p>` : ''}
    <p class="small">Sends in the last 24 hours: ${s.recent} of ${s.limits.perDay}</p>
  </form>`;
}

async function render(req, res, body = null) {
  let s;
  try {
    s = await publish.screen(req.params.id, { userId: req.user?.id ?? null, role: roleOf(req), accountId: idsOf(body)[0] || req.query.account || null });
  } catch (e) {
    if (e instanceof publish.PublishError) return res.status(e.status).send(e.message);
    throw e;
  }
  const to = s.creator?.creator_nickname || (s.account ? s.account.display_name || s.account.open_id : null);
  const off = s.mode === 'off' || s.setupMissing.length;
  const video = s.media === 'video';
  const direct = s.mode === 'direct';
  const lead = direct ? `The ${video ? 'video' : 'slides'} are posted on TikTok, now or at the time you pick.`
    : video ? 'The video goes to the TikTok inbox as a draft, now or at the time you pick. Nothing is posted until someone posts it in the TikTok app.'
      : 'The slides go to the TikTok inbox as a photo post draft. Nothing is posted until someone posts it in the TikTok app.';
  res.send(page(req, 'Send to TikTok', html`
    ${pageHead({ back: [`/productions/${s.p.id}#result`, s.p.title || (video ? 'The video' : 'The carousel')], title: 'Send to TikTok', lead })}
    ${flash(req)}
    <section class="card stack">
      ${to ? html`<p>Posting as <b>${to}</b></p>` : html`<p class="warn-text">${s.accountError || 'Connect a TikTok account first, on the TikTok page.'}</p>`}
      ${off ? html`<p><b>Posting is off</b></p>${s.setupMissing.length ? html`<p class="small">Missing: ${s.setupMissing.join(', ')}</p>` : ''}`
        : s.creatorError ? html`<p class="warn-text">TikTok says this account cannot post now: ${s.creatorError}</p>`
          : s.account ? form(s, body) : ''}
      ${history(s)}
    </section>
    ${s.comingUp.length ? html`<section class="card stack">${comingUp(s)}</section>` : ''}`));
}

publishRouter.get('/productions/:id/send', requireUser, (req, res) => render(req, res));

publishRouter.post('/productions/:id/send', requireUser, async (req, res) => {
  const here = `/productions/${Number(req.params.id)}/send`;
  const user = { userId: req.user?.id ?? null, role: roleOf(req) };
  try {
    const later = req.body?.when === 'later';
    let at = null;
    if (later) {
      at = publish.zonedToUtc(req.body.at, zoneOf());
      if (Number.isNaN(at)) throw new publish.PublishError(400, 'Pick the date and time to send it.');
    }
    const rows = await publish.schedule(req.params.id, { ...user, accountIds: idsOf(req.body), body: req.body || {}, at });
    if (later) return back(res, here, rows.length > 1 ? `Scheduled for ${rows.length} accounts, ${inZone(rows[0].scheduled_for)}.` : `Scheduled for ${inZone(rows[0].scheduled_for)}.`);
    const { errors } = await publish.sendGroup(rows.map(r => r.id));
    if (errors.length) return back(res, here, `Not sent to ${errors.length} of ${rows.length}: ${errors.map(e => e.error.message).join('; ')}`, true);
    back(res, here, isDirect() ? 'Sent to TikTok. It can take a few minutes to show.' : 'Sent. TikTok is fetching it; then the draft is in the TikTok inbox.');
  } catch (e) {
    back(res, here, e instanceof publish.PublishError ? e.message : `Not sent: ${e.message}`, true);
  }
});
const isDirect = () => publish.postingMode() === 'direct';

// The production of a send, for the way back; null when the send is not this brand's.
const productionOf = id => publish.publicationById(id)?.production_id ?? null;

// One handler for the actions on a row: it finds the page to go back to, runs `fn`, and says what happened.
function rowAction(path, fn, done) {
  publishRouter.post(path, requireUser, async (req, res) => {
    const pid = productionOf(req.params.id);
    if (!pid) return res.status(404).send('This send does not exist.');
    const here = `/productions/${pid}/send`;
    try {
      const r = await fn(req);
      const failed = r?.error;
      back(res, here, failed ? `Not sent: ${failed.message}` : done(r, req), Boolean(failed));
    } catch (e) { back(res, here, e instanceof publish.PublishError ? e.message : e.message, true); }
  });
}

publishRouter.post('/publications/:id/status', requireUser, async (req, res) => {
  const pid = productionOf(req.params.id);
  if (!pid) return res.status(404).send('This send does not exist.');
  try {
    const r = await publish.refresh(req.params.id);
    back(res, `/productions/${pid}/send`, `TikTok: ${r.tiktok_status || r.status}`);
  } catch (e) { back(res, `/productions/${pid}/send`, e.message, true); }
});

publishRouter.post('/publications/:id/abandon', requireUser, (req, res) => {
  const pid = productionOf(req.params.id);
  if (!pid) return res.status(404).send('This send does not exist.');
  try {
    publish.abandon(req.params.id, { userId: req.user?.id ?? null, role: roleOf(req) });
    back(res, `/productions/${pid}/send`, 'Given up. The post can be sent again.');
  } catch (e) { back(res, `/productions/${pid}/send`, e.message, true); }
});

rowAction('/publications/:id/cancel', req => publish.cancel(req.params.id, { role: roleOf(req) }), () => 'Cancelled. It will not be sent.');
rowAction('/publications/:id/reschedule', req => {
  const at = publish.zonedToUtc(req.body?.at, zoneOf());
  if (Number.isNaN(at)) throw new publish.PublishError(400, 'Pick the date and time to send it.');
  return publish.reschedule(req.params.id, at, { role: roleOf(req) });
}, r => `Moved to ${inZone(r.scheduled_for)}.`);
rowAction('/publications/:id/retry', req => publish.retry(req.params.id, { role: roleOf(req), confirm: req.body?.confirm === '1' }), () => 'Sent again.');

// A group: the rows that failed go again; the others are left alone. Its page is the one of any row of the group.
publishRouter.post('/publications/group/:group/retry', requireUser, async (req, res) => {
  const row = publish.groupRow(req.params.group);
  if (!row) return res.status(404).send('This group does not exist.');
  const here = `/productions/${row.production_id}/send`;
  try {
    const { errors } = await publish.retryGroup(req.params.group, { role: roleOf(req), confirm: req.body?.confirm === '1' });
    back(res, here, errors.length ? `Not sent again to ${errors.length}: ${errors.map(e => e.error.message).join('; ')}` : 'Sent again.', Boolean(errors.length));
  } catch (e) { back(res, here, e.message, true); }
});
