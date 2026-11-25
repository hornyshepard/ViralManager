// Onboarding (lib/onboarding.js has the why and the rules): the account steps, the brand steps, the tour's state, and
// the gate that sends a person to what they still have to do. The steps are drawn by public/onboarding.js from the
// approved prototype (creative/brand-book/round16/start.js); nothing is saved until the last step of each part.
//   GET  /onboarding/account   who you are · your role · what you will do      (?preview=1: an owner looks, nothing saved)
//   GET  /onboarding/brand     logo and name · headline · niche · audience · what Vetto will start from
//   POST /onboarding/account, /onboarding/brand   JSON, answers { next } or { error }
//   POST /onboarding/understood   the answers said back as six plain lines (piece 1c) and what Vetto would start with
//                                 (piece 1d): { rows, needs, states } or { error }; saves nothing
//   GET  /onboarding/tour.json, PUT /onboarding/tour   the tour offered once per person and brand (public/fx/tour.js)
// Any page with ?onboarding=account|brand opens the preview, for an owner, off the production address.
import { Router } from 'express';
import { html, raw, page, assetV } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as onb from '../lib/onboarding.js';
import { all, run } from '../lib/db.js';
import { addOwnBrand } from '../lib/invitations.js';

export const onboardingRouter = Router();

// What is never held back: the onboarding itself, signing in and out, the files, the legal pages, the password page
// (a shared-password login is sent there first), and anything that is not a page (JSON, pictures, the Shortcut).
const OPEN = /^\/(onboarding|login|logout|static|legal|health|account|r16|auth|welcome)(\/|$)/;
export function onboardingGate(req, res, next) {
  if (req.method !== 'GET' || !req.user || !req.session?.uid || OPEN.test(req.path)) return next();
  if (!/text\/html/.test(req.get('accept') || '')) return next();
  const ask = req.query.onboarding;
  if ((ask === 'account' || ask === 'brand') && onb.canPreview(req.user, req.session)) return res.redirect(`/onboarding/${ask}?preview=1`);
  const d = onb.due(req.user, req.session);
  if (d) return res.redirect(`/onboarding/${d}`);
  next();
}

// the data the steps start from, in the page (</script> cannot close it: < is written as \u003c)
const dataTag = data => raw(`<script type="application/json" id="onb-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
// The frame (17 Nov 2026, his corrections): Paper's Heatmap, clear, on the left (.onb-stage); on the right a narrow
// panel of the sign-in's animated glass (data-glass) with the step's words on it, as on the sign-in
// (public/fx/onboarding-glass.js). Light or dark as the device is.
// Focus mode (25 Nov 2026, his ask: "ca la In focus, nu neapărat heatwave"): a brand added by someone already in Vetto
// opens like In focus on Lens. Their brands stand on the paper, the new one's place empty among them; the reeded glass
// (style.css .lf-reeds) is over them, and the step comes up as a sheet on it. Arriving from the account menu the glass
// is already down (public/fx/add-brand.js dropped it on the page before); opened any other way it drops here.
// No Heatmap and no sign-in clips in this mode.
const reeds = down => html`<div class="lf-reeds${down ? ' is-down' : ''}" aria-hidden="true">${Array.from({ length: 36 }, (_, n) => html`<i style="--i:${Math.abs(n - 17.5).toFixed(1)}"></i>`)}</div>`;
const shelf = brands => html`<ul class="onb-shelf" aria-hidden="true">
  ${brands.map(b => html`<li><span class="onb-shelf-logo">${b.logo ? html`<img src="${b.logo}" alt="">` : [...b.name][0]?.toUpperCase() || '·'}</span><span class="onb-shelf-name">${b.name}</span></li>`)}
  <li class="is-new"><span class="onb-shelf-logo">+</span><span class="onb-shelf-name">New brand</span></li></ul>`;

const shell = (req, title, data, focus = null) => page(req, title, html`<link rel="stylesheet" href="/static/onboarding.css?v=${assetV()}">
<div class="onb-page${focus ? ' onb-focus' : ''}" id="onb-glass">${focus ? html`${shelf(focus.brands)}${reeds(focus.down)}` : html`<canvas class="si-bg" aria-hidden="true"></canvas>
  <div class="onb-stage" aria-hidden="true"></div>`}
  <div class="onb-frame" data-glass>
  <header class="onb-top"><span class="onb-lockup">vetto</span>${data.preview ? html`<span class="onb-preview">Preview · nothing you enter is saved</span>` : ''}</header>
  <div class="onb-side"><div class="onb-card" id="onb-card" aria-live="polite">
    <noscript><h1>${title}</h1><p class="onb-line">This step needs JavaScript. Turn it on and reload the page.</p></noscript>
  </div></div>
  </div>
</div>
${dataTag(data)}
<script src="/static/onboarding.js?v=${assetV()}" defer></script>
${focus ? '' : html`<script type="module" src="/static/fx/onboarding-glass.js?v=${assetV()}"></script>`}`, { start: true });

// The brands a person already has, when the brand being set up is one they added: focus mode. null for a newcomer.
function addedFrom(req) {
  const m = onb.membershipOf(req.user, req.session);
  const others = all(`SELECT b.id, b.name FROM memberships x JOIN brands b ON b.id = x.brand_id
    WHERE x.user_id = ? AND x.removed_at IS NULL AND b.archived_at IS NULL AND b.onboarded_at IS NOT NULL AND b.id != ? ORDER BY b.id LIMIT 6`, req.user.id, m?.brand_id ?? 0);
  if (!others.length) return null;
  return { brands: others.map(b => ({ name: b.name, logo: onb.brandSetting(b.id, 'logo') || '' })), down: req.query.in === 'focus' };
}

const isPreview = req => req.query.preview === '1' && onb.canPreview(req.user, req.session);
const answer = (res, f) => {
  try { res.json({ next: f() }); } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
};

onboardingRouter.get('/onboarding/account', requireUser, (req, res) => {
  const preview = isPreview(req), d = onb.due(req.user, req.session);
  if (!preview && d !== 'account') return res.redirect(d === 'brand' ? '/onboarding/brand' : '/');
  res.send(shell(req, 'Your account', { kind: 'account', preview, ...onb.accountState(req.user, req.session) }));
});

onboardingRouter.get('/onboarding/brand', requireUser, (req, res) => {
  const preview = isPreview(req), d = onb.due(req.user, req.session);
  if (!preview && d !== 'brand') return res.redirect(d === 'account' ? '/onboarding/account' : '/');
  res.send(shell(req, 'Your brand', { kind: 'brand', preview, ...onb.brandState(req.user, req.session) }, addedFrom(req)));
});

// Add a brand (the account menu): a new brand of your own, then its whole onboarding. The session opens it now.
onboardingRouter.post('/onboarding/new-brand', requireUser, (req, res) => {
  const b = addOwnBrand(req.user);
  if (req.session?.sid) run('UPDATE sessions SET brand_id = ? WHERE id = ?', b.id, req.session.sid);
  if (req.session) req.session.bid = b.id;
  res.redirect('/onboarding/brand?in=focus');
});

onboardingRouter.post('/onboarding/account', requireUser, (req, res) => {
  if (req.body?.preview && onb.canPreview(req.user, req.session)) return res.json({ next: '/', preview: true });
  if (onb.due(req.user, req.session) !== 'account') return res.status(409).json({ error: 'Your account is already set up.' });
  answer(res, () => onb.saveAccount(req.user, req.body || {}, req.session));
});

onboardingRouter.post('/onboarding/brand', requireUser, (req, res) => {
  if (req.body?.preview && onb.canPreview(req.user, req.session)) return res.json({ next: '/', preview: true });
  const m = onb.membershipOf(req.user, req.session);
  if (!m || m.role !== 'owner') return res.status(403).json({ error: 'Only the brand\'s owner sets it up.' });
  if (m.onboarded_at) return res.status(409).json({ error: `${m.name} is already set up.` });
  answer(res, () => onb.saveBrand(req.user, req.body || {}, req.session));
});

// What we understood (piece 1c): the draft answers in, the six lines out. Nothing is saved; free (no Claude call).
onboardingRouter.post('/onboarding/understood', requireUser, (req, res) => {
  try { const a = onb.answers(req.body?.answers); res.json({ rows: onb.understood(a), needs: onb.needs(a), states: onb.NEED_STATES }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// the tour: offered once after an onboarding; the step a person is on stays in their browser (public/fx/tour.js)
onboardingRouter.get('/onboarding/tour.json', requireUser, (req, res) => {
  const m = onb.membershipOf(req.user, req.session), t = onb.tourState(req.user.id, m?.brand_id);
  res.set('Cache-Control', 'no-store');
  res.json({ offer: !t.offered, finished: t.finished, uid: req.user.id, bid: m?.brand_id || null, me: req.user.name, brand: m?.name || null });
});

onboardingRouter.put('/onboarding/tour', requireUser, (req, res) => {
  const m = onb.membershipOf(req.user, req.session);
  if (!m) return res.status(409).json({ error: 'You have no brand yet.' });
  const b = req.body || {}, patch = {};
  if ('offered' in b) patch.offered = Boolean(b.offered);
  if ('finished' in b) patch.finished = Boolean(b.finished);
  res.json(onb.setTour(req.user.id, m.brand_id, patch));
});
