// Onboarding (lib/onboarding.js has the why and the rules): the account steps, the brand steps, the tour's state, and
// the gate that sends a person to what they still have to do. The steps are drawn by public/onboarding.js from the
// approved prototype (creative/brand-book/round16/start.js); nothing is saved until the last step of each part.
//   GET  /onboarding/account   who you are · your role · what you will do      (?preview=1: an owner looks, nothing saved)
//   GET  /onboarding/brand     logo and name · headline · niche · audience · what Vetto will start from
//   POST /onboarding/account, /onboarding/brand   JSON, answers { next } or { error }
//   POST /onboarding/understood   the answers said back as six plain lines (piece 1c) and what Vetto would start with
//                                 (piece 1d): { rows, needs, states } or { error }; saves nothing
//   POST /onboarding/scan         { answers, name?, paid? }: scans the website and accounts of question 7 in the background,
//                                 searching by the brand name typed at onboarding (name)
//                                 (lib/brand-scan.js): { scan } or { skip } with no website, app or account; a preview's scan is kept in memory only
//   GET  /onboarding/scan/:id.json   how it goes, and what we found: { scan, found, paidReady, maxCredits }
//   POST /onboarding/proposal     { answers }: what Vetto proposes (lib/intake.js): the goal, the two caps, 1-3 ways of
//                                 working, each with why; saves nothing, free (phase 3, PR E)
//   GET  /onboarding/brand?again=1   an owner answers a set-up brand's questions again, with today's answers filled in;
//                                 the last step saves them and the new goal, caps and way (phase 3, PR E)
//   GET  /onboarding/tour.json, PUT /onboarding/tour   the tour offered once per person and brand (public/fx/tour.js)
// Any page with ?onboarding=account|brand opens the preview, for an owner, off the production address.
import { Router } from 'express';
import { html, raw, page, assetV } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as onb from '../lib/onboarding.js';
import { run } from '../lib/db.js';
import { addOwnBrand } from '../lib/invitations.js';
import * as scans from '../lib/brand-scan.js';
import * as intake from '../lib/intake.js';
import * as steps from '../lib/steps.js';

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
const shell = (req, title, data) => page(req, title, html`<link rel="stylesheet" href="/static/onboarding.css?v=${assetV()}">
<div class="onb-page" id="onb-glass"><canvas class="si-bg" aria-hidden="true"></canvas>
  <div class="onb-stage" aria-hidden="true"></div>
  <div class="onb-frame" data-glass>
  <header class="onb-top"><span class="onb-lockup">vetto</span>${data.preview ? html`<span class="onb-preview">Preview · nothing you enter is saved</span>` : ''}</header>
  <div class="onb-side"><div class="onb-card" id="onb-card" aria-live="polite">
    <noscript><h1>${title}</h1><p class="onb-line">This step needs JavaScript. Turn it on and reload the page.</p></noscript>
  </div></div>
  </div>
</div>
${dataTag(data)}
<script src="/static/onboarding.js?v=${assetV()}" defer></script>
<script type="module" src="/static/fx/onboarding-glass.js?v=${assetV()}"></script>`, { start: true });

// Add a brand in place (25 Nov 2026, his ask: "why a page the person never sees?"): from the account menu the brand's
// onboarding opens as the sign-up's glass card over the page you are on (public/fx/add-brand.js), and nothing behind it
// changes. The brand is made when you give its name; closed half way, it waits in the menu ("Finish setting up") and holds
// nothing back; at the last step the session opens it. The brand being set up is named in each call (?brand=, body.brand).
const unfinishedOf = (user, id) => {
  const m = onb.membershipOf(user, { bid: Number(id) });
  return m && m.brand_id === Number(id) && m.role === 'owner' && !m.onboarded_at ? m : null;
};
const openBrand = (req, id) => {
  if (req.session?.sid) run('UPDATE sessions SET brand_id = ? WHERE id = ?', id, req.session.sid);
  if (req.session) req.session.bid = id;
  run('UPDATE users SET last_brand_id = ? WHERE id = ?', id, req.user.id);
};
const wantsJson = req => /application\/json/.test(req.get('accept') || '');
// Each call that names the brand being set up (?brand=, body.brand) is that brand's work: its step goes to its own log
// (lib/steps.js forBrand), not to the log of the page the card opened over.
onboardingRouter.use('/onboarding', (req, res, next) => {
  const named = req.body?.brand ?? req.query?.brand;
  if (named && req.user) { const u = unfinishedOf(req.user, named); if (u) steps.forBrand(u.brand_id); }
  next();
});

const isPreview = req => req.query.preview === '1' && onb.canPreview(req.user, req.session);
const answer = (res, f) => {
  try { res.json({ next: f() }); } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
};

onboardingRouter.get('/onboarding/account', requireUser, (req, res) => {
  const preview = isPreview(req), d = onb.due(req.user, req.session);
  if (!preview && d !== 'account') return res.redirect(d === 'brand' ? '/onboarding/brand' : '/light');
  res.send(shell(req, 'Your account', { kind: 'account', preview, ...onb.accountState(req.user, req.session) }));
});

// The owner of a brand already set up, answering again (?again=1): the brands made before take the questions that
// branch with their answers of today filled in.
const againOf = (req) => {
  const m = onb.membershipOf(req.user, req.session);
  return m && m.role === 'owner' && m.onboarded_at ? m : null;
};
onboardingRouter.get('/onboarding/brand', requireUser, (req, res) => {
  const preview = isPreview(req), d = onb.due(req.user, req.session);
  // a brand added beside others is not due (it holds nothing back), but its owner can still set it up on this page
  const added = d === null && unfinishedOf(req.user, onb.membershipOf(req.user, req.session)?.brand_id);
  const again = !preview && d === null && req.query.again === '1' && againOf(req);
  if (!preview && d !== 'brand' && !added && !again) return res.redirect(d === 'account' ? '/onboarding/account' : '/light');
  res.send(shell(req, 'Your brand', { kind: 'brand', preview, again: Boolean(again), ...onb.brandState(req.user, req.session) }));
});

// What the card starts from: a brand not made yet (no ?brand), or one of yours not finished (?brand=<id>).
onboardingRouter.get('/onboarding/brand.json', requireUser, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const base = { kind: 'brand', inPlace: true, email: req.user.email || '' };
  if (!req.query.brand) return res.json({ ...base, id: null, name: '', logo: '', answers: {}, fixes: {}, lineOff: onb.LINE_OFF, foundReasons: onb.FOUND_OFF, questions: onb.QUESTIONS, shownMax: onb.SHOWN_MAX });
  const m = unfinishedOf(req.user, req.query.brand);
  if (!m) return res.status(404).json({ error: 'That brand is set up already, or it is not yours.' });
  res.json({ ...base, ...onb.brandState(req.user, { bid: m.brand_id }) });
});

// Add a brand: a new brand of your own, with the name you gave (JSON, from the card; the page you are on stays). Without
// JavaScript the form posts here: the brand opens now and its onboarding is its own page.
onboardingRouter.post('/onboarding/new-brand', requireUser, (req, res) => {
  if (!wantsJson(req)) {
    const b = addOwnBrand(req.user);
    openBrand(req, b.id);
    return res.redirect('/onboarding/brand');
  }
  const name = String(req.body?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'The brand needs a name.' });
  try {
    const b = addOwnBrand(req.user, { named: { name, slug: onb.slugFor(name, 0) }, open: false });
    steps.forBrand(b.id);
    res.json({ id: b.id, name: b.name });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});

onboardingRouter.post('/onboarding/account', requireUser, (req, res) => {
  if (req.body?.preview && onb.canPreview(req.user, req.session)) return res.json({ next: '/light', preview: true });
  if (onb.due(req.user, req.session) !== 'account') return res.status(409).json({ error: 'Your account is already set up.' });
  answer(res, () => onb.saveAccount(req.user, req.body || {}, req.session));
});

onboardingRouter.post('/onboarding/brand', requireUser, (req, res) => {
  if (req.body?.preview && onb.canPreview(req.user, req.session)) return res.json({ next: '/light', preview: true });
  // the card names its brand; the page's own onboarding is the session's brand
  const named = req.body?.brand != null && req.body.brand !== '';
  const session = named ? { ...req.session, bid: Number(req.body.brand) } : req.session;
  const m = onb.membershipOf(req.user, session);
  if (named && m?.brand_id !== Number(req.body.brand)) return res.status(404).json({ error: 'That brand is not yours.' });
  if (!m || m.role !== 'owner') return res.status(403).json({ error: 'Only the brand\'s owner sets it up.' });
  // answering again (?again=1) is the owner's own choice; otherwise a brand is set up once
  if (m.onboarded_at && !(req.body?.again === true && !named)) return res.status(409).json({ error: `${m.name} is already set up.` });
  answer(res, () => {
    const next = onb.saveBrand(req.user, req.body || {}, session);
    if (named) openBrand(req, m.brand_id);
    return next;
  });
});

// What we understood (piece 1c): the draft answers in, the six lines out. Nothing is saved; free (no Claude call).
onboardingRouter.post('/onboarding/understood', requireUser, (req, res) => {
  try { const a = onb.answers(req.body?.answers); res.json({ rows: onb.understood(a), needs: onb.needs(a), states: onb.NEED_STATES }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// What Vetto proposes (phase 3, PR E): the draft answers in, the goal, caps and ways out. Nothing is saved; free.
onboardingRouter.post('/onboarding/proposal', requireUser, (req, res) => {
  try { const a = onb.answers(req.body?.answers); res.json({ ...intake.proposal(a), market: intake.marketOf(a) }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// What we found (25 Nov 2026): the brand's owner, while the brand is being set up, or an owner looking at the preview.
// The scan is free; the paid part (ad libraries, social numbers) only when the owner taps it, and never in a preview.
// In place (Add a brand), the brand being set up is named in the call (body.brand, ?brand=): not the page's brand.
function scanner(req) {
  const named = req.body?.brand ?? req.query.brand;
  if (named) { const u = unfinishedOf(req.user, named); return u ? { brand: u.brand_id, preview: false } : null; }
  const m = onb.membershipOf(req.user, req.session);
  const preview = Boolean(req.body?.preview || req.query.preview === '1') && onb.canPreview(req.user, req.session);
  if (!m || m.role !== 'owner' || (!preview && m.onboarded_at)) return null;
  return { brand: m.brand_id, preview };
}
onboardingRouter.post('/onboarding/scan', requireUser, async (req, res) => {
  const who = scanner(req);
  if (!who) return res.status(403).json({ error: 'Only the brand\'s owner, while setting it up.' });
  try {
    const { link, accounts } = onb.scanInput(onb.answers(req.body?.answers));
    // a website, an app link, or only the brand's accounts (phase 3, PR E); with none of them there is nothing to read
    if (!link && !accounts) return res.json({ skip: 'no website or accounts' });
    const scan = await scans.start(who.brand, { link, handles: accounts, name: req.body?.name, paid: !who.preview && Boolean(req.body?.paid), userId: req.user.id, preview: who.preview });
    res.json({ scan: { id: scan.id, status: scan.status, handles: scan.handles, paid: scan.paid } });
  } catch (e) { res.status(e.name === 'SpendCapError' ? 402 : e.status || 400).json({ error: e.message }); }
});
onboardingRouter.get('/onboarding/scan/:id.json', requireUser, (req, res) => {
  const who = scanner(req);
  const s = who && scans.scan(req.params.id, who.brand);
  if (!s) return res.status(404).json({ error: 'No such scan.' });
  res.set('Cache-Control', 'no-store');
  res.json({ scan: { id: s.id, status: s.status, stages: s.stages, paid: s.paid, error: s.error, input: s.input, writtenStatus: s.writtenStatus,
    writtenError: s.written?.error || null }, found: scans.found(s),
    stages: scans.STAGES, paidReady: !who.preview && scans.paidReady(), maxCredits: scans.maxCredits(), paidNote: scans.paidNote() });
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
