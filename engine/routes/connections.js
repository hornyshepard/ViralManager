// A brand connects its TikTok for Business accounts here (lib/connections.js holds what is saved). Only a brand owner may.
//   GET /connections/tiktok-ads/start        → the advertiser authorisation page; /callback?auth_code&state → token → saved
//   GET /connections/tiktok-business/start   → the TikTok account sign-in;        /callback?auth_code&state → token → saved
// In demo mode (no TIKTOK_BIZ_APP_ID / TIKTOK_BIZ_APP_SECRET) a start route saves a demo connection and goes back, with no call.
// The state is signed, used once, and names brand, person and kind; a callback with another person's or brand's state is refused.
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { config, modes, bizRedirectUri } from '../lib/config.js';
import { membershipOf } from '../lib/onboarding.js';
import * as conns from '../lib/connections.js';
import '../lib/tiktok-store.js';

export const connectionsRouter = Router();

const BASE = 'https://business-api.tiktok.com';
const BACK = '/connect';   // where the person lands after a sign-in; the dashboard page replaces it
const back = (res, kind, text) => res.redirect(`${BACK}?${kind}=${encodeURIComponent(text)}`);

// The page and the token call of each kind. system/TIKTOK-ADS.md marks the ads token call verified; the rest is
// `// unconfirmed` (read it once more on the developer portal before the first real sign-in). One line each to fix.
const FLOWS = {
  tiktok_ads: {
    label: 'TikTok ad account',
    authorizeUrl: state => `${BASE}/portal/auth?${new URLSearchParams({ app_id: config.tiktokBiz.appId, state, redirect_uri: bizRedirectUri('tiktok_ads') })}`, // unconfirmed
    tokenPath: '/open_api/v1.3/oauth2/access_token/',
    tokenBody: code => ({ app_id: config.tiktokBiz.appId, secret: config.tiktokBiz.appSecret, auth_code: code }),
    // the answer's fields: { data: { access_token, advertiser_ids } }
    read: d => ({ token: d.access_token, ids: d.advertiser_ids }),
  },
  tiktok_business: {
    label: 'TikTok account',
    authorizeUrl: state => `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: config.tiktokBiz.appId, response_type: 'code', scope: 'user.info.basic', redirect_uri: bizRedirectUri('tiktok_business'), state })}`, // unconfirmed
    tokenPath: '/open_api/v1.3/tt_user/oauth2/token/',
    tokenBody: code => ({ client_id: config.tiktokBiz.appId, client_secret: config.tiktokBiz.appSecret, grant_type: 'authorization_code', auth_code: code, redirect_uri: bizRedirectUri('tiktok_business') }), // unconfirmed
    // unconfirmed: the field names of the answer
    read: d => ({ token: d.access_token, refresh: d.refresh_token, openId: d.open_id, name: d.display_name || null, expiresIn: d.expires_in }),
  },
};

// A TikTok answer is an error when the HTTP status says so, or when its own code is not 0 (also inside a 200).
// The message is TikTok's text only: never a token, and never the request.
async function exchange(kind, code) {
  const f = FLOWS[kind];
  let res, body;
  try {
    res = await fetch(BASE + f.tokenPath, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f.tokenBody(code)), signal: AbortSignal.timeout(20000) });
    body = await res.json().catch(() => ({}));
  } catch { throw new Error('TikTok did not answer. Try again in a minute.'); }
  if (!res.ok || (body.code !== undefined && Number(body.code) !== 0) || !body.data) {
    throw new Error(`TikTok: ${String(body.message || `HTTP ${res.status}`).slice(0, 200)}`);
  }
  return f.read(body.data);
}

// Who is asking, and may they connect? { brandId } or an answer already sent.
function owner(req, res) {
  const m = membershipOf(req.user, req.session);
  if (!m || m.role !== 'owner') { res.status(403).send('Only a brand owner can connect TikTok.'); return null; }
  return m.brand_id;
}

function save(brandId, kind, t, userId) {
  if (kind === 'tiktok_ads') {
    if (!t.token) throw new Error('TikTok sent no access token.');
    return conns.saveConnection(brandId, kind, { config: { advertiser_ids: (t.ids || []).map(String) }, secret: t.token }, userId);
  }
  if (!t.token || !t.openId) throw new Error('TikTok sent no access token.');
  // one entry per authorised account: connecting a second account adds to the first, the same account again renews it
  const old = conns.getConnection(brandId, kind);
  let tokens = {};
  try { tokens = old?.has_secret ? JSON.parse(conns.secretOf(brandId, kind) || '{}') : {}; } catch { /* unreadable (another key): start again from this sign-in */ }
  const accounts = (old?.config.accounts || []).filter(a => a.open_id !== t.openId && !a.demo);
  const exp = Number(t.expiresIn) > 0 ? new Date(Date.now() + Number(t.expiresIn) * 1000).toISOString() : null;
  accounts.push({ open_id: t.openId, display_name: t.name, expires_at: exp });
  const kept = Object.fromEntries(Object.entries(tokens).filter(([k]) => accounts.some(a => a.open_id === k)));
  kept[t.openId] = { access_token: t.token, refresh_token: t.refresh || null };
  return conns.saveConnection(brandId, kind, { config: { accounts }, secret: kept }, userId);
}

for (const kind of Object.keys(FLOWS)) {
  const slug = kind.replace('_', '-');
  const f = FLOWS[kind];

  connectionsRouter.get(`/connections/${slug}/start`, requireUser, (req, res) => {
    const brandId = owner(req, res);
    if (brandId === null) return;
    if (modes.tiktokBiz !== 'real') {
      const demo = kind === 'tiktok_ads' ? { config: { advertiser_ids: [], demo: true } } : { config: { accounts: [{ open_id: 'demo', display_name: 'Demo account', expires_at: null, demo: true }], demo: true } };
      conns.saveConnection(brandId, kind, demo, req.user.id);
      return back(res, 'ok', `${f.label} connected with demo data`);
    }
    res.redirect(f.authorizeUrl(conns.makeState(brandId, req.user.id, kind)));
  });

  connectionsRouter.get(`/connections/${slug}/callback`, requireUser, async (req, res) => {
    const brandId = owner(req, res);
    if (brandId === null) return;
    const { state, error, error_description: desc } = req.query;
    const st = conns.consumeState(String(state || ''));   // spent here, whatever happens next
    if (!st || st.kind !== kind || st.userId !== req.user.id || st.brandId !== brandId) return back(res, 'err', 'This sign-in link is not valid any more. Start again.');
    if (error) return back(res, 'err', `TikTok: ${String(desc || error).slice(0, 200)}`);
    const code = String(req.query.auth_code || req.query.code || '');
    if (!code) return back(res, 'err', 'TikTok sent no authorisation code. Start again.');
    try {
      save(brandId, kind, await exchange(kind, code), req.user.id);
      back(res, 'ok', `${f.label} connected`);
    } catch (e) { back(res, 'err', e.message); }
  });
}
