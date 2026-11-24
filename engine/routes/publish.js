// The send screen: a finished carousel to the TikTok inbox as a photo post (lib/publish.js), laid out to TikTok's content
// sharing guidelines (Reel Mill D142): the account, the slides, title and caption, who can see it (asked, never
// preset), comments, the disclosure, the AI label, the declaration, one send button. No script: a mistake comes back
// as the page with the problems. The history lists every send with its status, a status check and a give-up.
import { Router } from 'express';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { json } from '../lib/db.js';
import { requireUser } from '../lib/auth.js';
import { requireRole } from '../lib/brand-request.js';
import * as publish from '../lib/publish.js';
import * as ailabel from '../lib/ailabel.js';
import { accountPicker } from './posting.js';

export const publishRouter = Router();

const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
const roleOf = req => req.membership?.role ?? null;
const STATUS = { sending: 'sending (outcome unknown)', processing: 'TikTok is fetching the slides', in_inbox: 'in the TikTok inbox', published: 'posted', failed: 'not sent' };

function history(s) {
  if (!s.publications.length) return '';
  return html`<h3>Sends</h3><ul class="plain stack">${s.publications.map(r => html`<li class="small">
      <b>${STATUS[r.status] || r.status}</b> · sent by ${r.sender || 'someone'}, ${localTime(r.created_at)} · ${r.slide_count} slides
      ${r.status === 'processing' ? html`<br>TikTok is fetching the slides. It can take a few minutes; then the draft is in the TikTok inbox.` : ''}
      ${r.fail_reason ? html`<br><span class="warn-text">TikTok: ${r.fail_reason}</span>` : ''}
      ${r.error ? html`<br><span class="warn-text">${r.error}</span>` : ''}
      ${r.tiktok_post_ids ? html`<br>Post: ${json(r.tiktok_post_ids, []).join(', ')}` : ''}
      ${r.publish_id ? html`<form method="post" action="/publications/${r.id}/status"><button>Check the status</button></form>` : ''}
      ${r.status === 'sending' && !r.publish_id && s.canSend ? html`<form method="post" action="/publications/${r.id}/abandon"><button>Give up this send</button></form>
        <span>Check the TikTok inbox first: give up only when the draft is not there.</span>` : ''}
    </li>`)}</ul>`;
}

function form(s, body, userId) {
  const v = k => (body && k in body ? body[k] : null);
  const on = k => (v(k) === '1' ? raw('checked') : '');
  const options = s.creator?.privacy_level_options || [];
  const capped = s.recent >= s.limits.perDay;
  const why = !s.canSend ? 'Only an owner or an editor can send a post to TikTok.'
    : capped ? `TikTok allows ${s.limits.perDay} inbox sends per account in 24 hours.`
      : s.live ? 'This post was already sent.' : !s.sendable.ok ? s.sendable.why : null;
  const branded = v('disclose') === '1' && v('branded_content') === '1';
  const label = v('disclose') === '1' ? publish.disclosureLabel(v('your_brand') === '1', branded) : null;
  return html`<form method="post" action="/productions/${s.p.id}/send" class="stack">
    <ol class="slide-grid">${json(s.p.outputs, []).map((o, k) => ({ ...o, k })).filter(o => o.slide)
      .map(o => html`<li><img src="/productions/${s.p.id}/file/${o.k}" alt="${o.label || `Slide ${o.slide}`}" loading="lazy"></li>`)}</ol>
    <label>Title <input name="title" maxlength="${s.limits.title}" value="${v('title') ?? s.defaults.title}"></label>
    <label>Caption <textarea name="description" maxlength="${s.limits.description}" rows="5">${v('description') ?? s.defaults.description}</textarea></label>
    <label>Who can see this post <select name="privacy_level">
      <option value="" ${v('privacy_level') ? '' : raw('selected')}></option>
      ${options.map(o => html`<option value="${o}" ${v('privacy_level') === o ? raw('selected') : ''}>${o}</option>`)}</select></label>
    <p class="small">You choose this again in TikTok: a draft in the inbox is posted from the TikTok app.</p>
    <label class="check"><input type="checkbox" name="allow_comment" value="1" ${on('allow_comment')} ${s.creator?.comment_disabled ? raw('disabled') : ''}> Allow comments</label>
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
    <div class="form-actions">${accountPicker(userId, s.account?.id)}<button class="primary" ${why ? raw('disabled') : ''}>Send to TikTok inbox</button></div>
    ${why ? html`<p class="small">${why}</p>` : ''}
    <p class="small">Sends in the last 24 hours: ${s.recent} of ${s.limits.perDay}</p>
  </form>`;
}

async function render(req, res, body = null) {
  let s;
  try {
    s = await publish.screen(req.params.id, { userId: req.user?.id ?? null, role: roleOf(req), accountId: body?.account || req.query.account || null });
  } catch (e) {
    if (e instanceof publish.PublishError) return res.status(e.status).send(e.message);
    throw e;
  }
  const to = s.creator?.creator_nickname || (s.account ? s.account.display_name || s.account.open_id : null);
  const off = s.mode === 'off' || s.setupMissing.length;
  res.send(page(req, 'Send to TikTok', html`
    ${pageHead({ back: [`/productions/${s.p.id}#result`, s.p.title || 'The carousel'], title: 'Send to TikTok', lead: 'The slides go to the TikTok inbox as a photo post draft. Nothing is posted until someone posts it in the TikTok app.' })}
    ${flash(req)}
    <section class="card stack">
      ${to ? html`<p>Posting as <b>${to}</b></p>` : html`<p class="warn-text">${s.accountError || 'Connect a TikTok account first, on the TikTok page.'}</p>`}
      ${off ? html`<p><b>Posting is off</b></p>${s.setupMissing.length ? html`<p class="small">Missing: ${s.setupMissing.join(', ')}</p>` : ''}`
        : s.creatorError ? html`<p class="warn-text">TikTok says this account cannot post now: ${s.creatorError}</p>`
          : s.account ? form(s, body, req.user?.id ?? null) : ''}
      ${history(s)}
    </section>`));
}

publishRouter.get('/productions/:id/send', requireUser, (req, res) => render(req, res));

publishRouter.post('/productions/:id/send', requireUser, requireRole('editor'), async (req, res) => {
  const here = `/productions/${Number(req.params.id)}/send`;
  try {
    await publish.sendCarousel(req.params.id, { userId: req.user?.id ?? null, role: roleOf(req), accountId: req.body?.account || null, body: req.body || {} });
    back(res, here, 'Sent. TikTok is fetching the slides; then the draft is in the TikTok inbox.');
  } catch (e) {
    back(res, here, e instanceof publish.PublishError ? e.message : `Not sent: ${e.message}`, true);
  }
});

// The production of a send, for the way back; null when the send is not this brand's.
const productionOf = id => publish.publicationById(id)?.production_id ?? null;

publishRouter.post('/publications/:id/status', requireUser, async (req, res) => {
  const pid = productionOf(req.params.id);
  if (!pid) return res.status(404).send('This send does not exist.');
  try {
    const r = await publish.refresh(req.params.id);
    back(res, `/productions/${pid}/send`, `TikTok: ${r.tiktok_status || r.status}`);
  } catch (e) { back(res, `/productions/${pid}/send`, e.message, true); }
});

publishRouter.post('/publications/:id/abandon', requireUser, requireRole('editor'), (req, res) => {
  const pid = productionOf(req.params.id);
  if (!pid) return res.status(404).send('This send does not exist.');
  try {
    publish.abandon(req.params.id, { userId: req.user?.id ?? null, role: roleOf(req) });
    back(res, `/productions/${pid}/send`, 'Given up. The post can be sent again.');
  } catch (e) { back(res, `/productions/${pid}/send`, e.message, true); }
});
