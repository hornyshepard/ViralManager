// Connecting Instagram accounts (lib/instagram.js, system/INSTAGRAM.md). Only a brand owner (or Vetto staff) connects or disconnects.
//   GET  /auth/instagram/start      → Instagram's sign-in page, with a signed single-use state (lib/connections.js makeState)
//   GET  /auth/instagram/callback   → ?code&state: code -> tokens -> saved sealed -> back to the Connect page
//   POST /connect/instagram/disconnect { account } → the token is deleted
// The callback names no brand in its address: the brand comes from the signed state, and the person must still be an
// owner of it. Without INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET the feature is off and the page says which is missing.
import { Router } from 'express';
import { html, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { roleIn, brandById } from '../lib/brand-request.js';
import { withBrand } from '../lib/brand-context.js';
import * as conns from '../lib/connections.js';
import * as ig from '../lib/instagram.js';

export const instagramRouter = Router();

const canConnect = role => role === 'owner' || role === 'staff';
// Back to the Connect page of a brand, with a message.
const back = (res, brand, kind, text) => res.redirect(`/b/${brand.slug}/connect?${kind}=${encodeURIComponent(text)}#instagram`);

instagramRouter.get('/auth/instagram/start', requireUser, (req, res) => {
  const brand = req.brand;
  if (!brand) return res.redirect('/hub');
  const missing = ig.missingSecrets();
  if (missing.length) return back(res, brand, 'err', `${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not set, so Instagram cannot be connected.`);
  if (!canConnect(req.membership?.role)) return back(res, brand, 'err', 'Only a brand owner can connect Instagram.');
  res.redirect(ig.authorizeUrl(conns.makeState(brand.id, req.user.id, 'instagram')));
});

instagramRouter.get('/auth/instagram/callback', requireUser, async (req, res) => {
  const { state, code, error, error_description: desc, error_reason: reason } = req.query;
  const st = conns.consumeState(String(state || ''));   // spent here, whatever happens next
  const brand = st && st.kind === 'instagram' && st.userId === req.user.id ? brandById(st.brandId) : null;
  if (!brand) return res.redirect('/hub?err=' + encodeURIComponent('This Instagram sign-in link is not valid any more. Start again from the Connect page.'));
  if (!canConnect(roleIn(req.user, brand.id))) return back(res, brand, 'err', 'Only a brand owner can connect Instagram.');
  if (error) return back(res, brand, 'err', `Instagram: ${String(desc || reason || error).slice(0, 200)}`);
  if (!code) return back(res, brand, 'err', 'Instagram sent no authorisation code. Start again.');
  try {
    const row = await withBrand(brand, () => ig.connect(String(code), { userId: req.user.id }));
    const note = row.link?.error ? ` It has no Vetto account yet: ${row.link.error}` : '';
    back(res, brand, 'ok', `Instagram @${row.username || row.ig_user_id} connected.${note}`);
  } catch (e) { back(res, brand, 'err', e.message); }
});

instagramRouter.post('/connect/instagram/disconnect', requireUser, (req, res) => {
  const row = ig.accountById(req.body?.account);
  const to = text => res.redirect(`/connect?${text}#instagram`);
  if (!canConnect(req.membership?.role)) return to(`err=${encodeURIComponent('Only a brand owner can disconnect Instagram.')}`);
  if (!row) return to(`err=${encodeURIComponent('That Instagram account is not connected.')}`);
  ig.disconnect(row);
  to(`ok=${encodeURIComponent(`@${row.username || row.ig_user_id} disconnected. Its token was deleted.`)}`);
});

// The Instagram card of the Connect page (routes/core.js).
export function instagramSection(req) {
  const missing = ig.missingSecrets();
  const owner = canConnect(req.membership?.role);
  const list = missing.length ? [] : ig.accounts();
  const line = a => {
    const s = ig.socialOf(a);
    const state = ig.refreshState(a);
    return html`<div class="row account"><p><b>@${a.username || a.ig_user_id}</b>${a.account_type ? ` · ${a.account_type.toLowerCase().replace('_', ' ')}` : ''}<br>
        <span class="small muted">Connected ${localTime(a.connected_at)} · ${state === 'expired' ? 'the connection ran out, connect it again' : `valid until ${localTime(new Date(a.expires_at * 1000).toISOString())}`}${s ? ` · Vetto account: ${s.name}` : ' · no Vetto account yet'}</span>
        ${a.refresh_error ? html`<br><span class="small">The last renewal failed: ${a.refresh_error}</span>` : ''}</p>
      ${owner ? html`<form method="post" action="/connect/instagram/disconnect" onsubmit="return confirm(${JSON.stringify(`Disconnect @${a.username || a.ig_user_id}? Its token is deleted.`)})"><input type="hidden" name="account" value="${a.id}"><button class="danger">Disconnect</button></form>` : ''}</div>`;
  };
  return html`<section class="card" id="instagram"><div class="card-head"><h2>Instagram</h2></div>
    ${missing.length
      ? html`<p class="muted">${missing.map((n, i) => html`${i ? ' and ' : ''}<code>${n}</code>`)} ${missing.length > 1 ? 'are' : 'is'} not set, so Instagram cannot be connected.</p>`
      : html`${list.length ? list.map(line) : html`<p>No Instagram account connected.</p>`}
        ${owner ? html`<div class="row"><a class="button ${list.length ? '' : 'primary'}" href="/auth/instagram/start">${list.length ? 'Connect another Instagram account' : 'Connect Instagram'}</a></div>
          <p class="small muted">Instagram asks you to sign in. The account must be a Business or Creator account. Connecting one that is already here only renews it.</p>` : html`<p class="small muted">Ask a brand owner to connect Instagram.</p>`}`}
  </section>`;
}
