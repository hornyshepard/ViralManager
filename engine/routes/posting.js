// A finished production to the TikTok drafts (lib/ailabel.js, lib/tiktok.js). An AI-made video needs the AI label tick,
// in the form and again on the server; the page shows who ticked it and when.
import { Router } from 'express';
import { html } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as ailabel from '../lib/ailabel.js';
import * as tiktok from '../lib/tiktok.js';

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
        ${ai ? html`<label class="check"><input type="checkbox" name="ai_label" value="1" required> ${ailabel.TICK}</label>
          <p class="small muted">This video is AI-made. A TikTok draft cannot carry the AI label, so it is turned on in TikTok before posting.</p>` : ''}
        <div class="form-actions"><button class="primary">Send to TikTok drafts</button></div></form>`}
    <p class="small">AI label: ${ailabel.labelText(p, ai)}.</p>
    ${p.publish_error ? html`<p class="bad-text small">${p.publish_error}</p>` : ''}
  </section>`;
}

posting.post('/productions/:id/tiktok', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    await ailabel.sendProduction(id, { tick: req.body?.ai_label === '1', userId: req.user.id });
    back(res, `/productions/${id}#tiktok`, 'Sent. Check the notification in TikTok (inbox).');
  } catch (e) { back(res, `/productions/${id}#tiktok`, e.message, true); }
});

posting.post('/productions/:id/tiktok/status', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try { back(res, `/productions/${id}#tiktok`, `Status: ${await ailabel.statusOf(id)}`); } catch (e) { back(res, `/productions/${id}#tiktok`, e.message, true); }
});
