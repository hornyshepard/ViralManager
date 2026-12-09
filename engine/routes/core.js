import { Router } from 'express';
import crypto from 'node:crypto';
import { config, modes, redirectUri } from '../lib/config.js';
import { one, all, run, today } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { html, raw, page, pageHead, flash, localTime, tabs, ATLAS_TABS } from '../lib/html.js';
import { verifyLogin, sharedPasswordOn, setSession, requireUser, openSession, logout, revokeAllSessions, getPending, setPending, clearPending,
  signedOut, accessUser, normEmail, okEmail, issueCode, checkCode, RESEND_MS, sessionCookie, issueJoinCode, checkJoinCode, liveUserByEmail, WRONG_CODE } from '../lib/auth.js';
import { openInvitation, invitationById, acceptInvitation, nameProblem, NAME_MAX } from '../lib/invitations.js';
import { requestAccess, requestProblem, admins as platformAdmins, NOTE_MAX } from '../lib/access-requests.js';
import { accessEmail } from '../lib/access.js';
import { send as sendMail, mailConfigured, codeEmail, requestNoticeEmail } from '../lib/mail.js';
import * as tiktok from '../lib/tiktok.js';
import { instagramSection } from './instagram.js';
import * as accounts from '../lib/tiktok-accounts.js';
import { loginGuard, limit } from '../lib/ratelimit.js';
import * as scheduler from '../lib/scheduler.js';
import { contentFlow, brandNext, goalOf, needsYou, daysText, POST_QUEUE, NUMBERS_PAGE } from '../lib/next.js';
import { METRICS } from '../lib/goal-metrics.js';
import * as posted from '../lib/posted.js';
import * as numbers from '../lib/account-numbers.js';
import { accountsToday, mediaOf } from '../lib/ideas.js';
import * as proposals from '../lib/proposals.js';
import * as board from '../lib/board.js';
import { ideasCss, icon, pieceView } from './ideas.js';
import { canApprove } from '../lib/brand-request.js';

const guard = loginGuard();
// Where a sign-in lands when no other page was asked for: the welcome (GET /hub), where the opening logo plays.
const HOME = '/hub';

export const core = Router();

// ---------------------------------------------------------------- sign in (stage S2: email + one-time code)
// Decision of 3 Nov 2026: email and a code, no password; the code works 10 minutes, a new one after 30 s. The page never
// lists people and never says whether an email has an account ("If this email has access, a code is on its way").
// The old ways (name + own password, or the team's shared password) stay behind "Other ways to sign in" until stage S8.
// Cloudflare Access: a valid Access header with a live user's email signs the person in by itself (lib/auth.js);
// after "Log out" it waits for "Continue as …" here.
// The screen: round 16's start.html (signin and code steps): "vetto" in the corner, an empty artwork frame on the left,
// the step on the right (public/signin.css, public/fx/signin.js).
const safeNext = v => (/^\/(?![/\\])/.test(String(v || '')) ? String(v) : HOME);   // a path here, never //host or /\host
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
// The code may be shown on the page only on a copy on this machine without email: never on staging or production.
const localCopy = req => LOCAL.has(req.hostname) && LOCAL.has(new URL(config.baseUrl).hostname);

function signedIn(req, res, user, via) {
  openSession(req, res, user, via);
  clearPending(res);
  // the opening logo plays once on the welcome (/hub) after this (public/fx/portal.js); ten minutes, then it is gone
  res.cookie('vetto_hello', '1', { path: '/', maxAge: 10 * 60 * 1000, sameSite: 'lax', secure: req.secure });
}

const signinStep = async (req, out) => {
  const pending = getPending(req);
  const viaAccess = signedOut(req) ? await accessUser(req) : null;
  return html`
    <header class="si-head">
    ${out ? html`<p class="si-note" role="status">${out === 'all' ? 'You signed out on every device. Your work stays where it was.' : 'You signed out. Your work stays where it was.'}</p>` : ''}
    <h1>Sign in</h1><p class="si-line">We email you a one-time code. No password to remember.</p></header>
    <div class="si-body">
    ${flash(req)}
    ${viaAccess ? html`<form method="post" action="/login/access" class="si-form"><input type="hidden" name="next" value="${safeNext(req.query.next)}">
      <button class="si-full">Continue as ${viaAccess.email}</button></form><p class="si-or">or use another email</p>` : ''}
    <form method="post" action="/login/code" class="si-form" data-si="signin">
      <label><span class="si-lab">Email</span> <input type="email" name="email" value="${pending.email || ''}" placeholder="name@company.com" autocomplete="email" autocapitalize="off" spellcheck="false" required autofocus></label>
      <input type="hidden" name="next" value="${safeNext(req.query.next || pending.next)}">
      <button class="primary si-full">Email me a code</button>
    </form>
    <p class="si-foot"><b>New to Vetto?</b> Open the link in your invitation email, or <a href="/login?step=ask">ask for access</a>.</p>
    <p class="si-other"><a href="/login?step=other${req.query.next ? `&next=${encodeURIComponent(safeNext(req.query.next))}` : ''}">Other ways to sign in</a></p></div>`;
};

const codeStep = (req, pending) => {
  const wait = Math.max(0, Math.ceil((RESEND_MS - (Date.now() - Number(pending.sentAt || 0))) / 1000));
  const join = Boolean(pending.join);
  return html`
    <header class="si-head">
    ${join ? html`<a class="si-back" href="${safeNext(pending.back)}">${icon('chev')}<span>Back to the invitation</span></a>`
    : html`<a class="si-back" href="/login?step=signin">${icon('chev')}<span>Use a different email</span></a>`}
    <span class="si-eyebrow">Step 2 of 2</span><h1>Check your email</h1>
    ${join ? html`<p class="si-line">A 6-digit code is on its way to <b>${pending.email}</b>. It works for 10 minutes.</p>`
    : html`<p class="si-line">If <b>${pending.email}</b> has access to Vetto, a 6-digit code is on its way. It works for 10 minutes.</p>`}
    ${pending.dev ? html`<p class="si-note si-dev" role="status">No email is set up on this copy, so the code is here: <b>${pending.dev}</b></p>` : ''}</header>
    <div class="si-body">
    ${flash(req)}
    <form method="post" action="/login/verify" class="si-form" data-si="code">
      <div class="si-field"><span class="si-label" id="si-cl">Code</span>
        <div class="si-code" role="group" aria-labelledby="si-cl">${[0, 1, 2, 3, 4, 5].map(i => html`<input name="d" inputmode="numeric" pattern="[0-9]*" required autocomplete="${i ? 'off' : 'one-time-code'}" aria-label="Digit ${i + 1}"${i ? '' : raw(' autofocus')}>`)}</div>
        <small class="si-hint" id="si-ch" aria-live="polite"></small></div>
      <button class="primary si-full">Sign in</button>
    </form>
    <form method="post" action="/login/resend" class="si-resend"><button class="link" data-wait="${wait}"${wait ? raw(' disabled') : ''}>Send a new code</button><small class="si-hint" aria-live="polite">${wait ? `in 0:${String(wait).padStart(2, '0')}` : ''}</small></form>
    <p class="si-foot">${join ? 'No email after a minute? Look in spam, or send a new code.' : 'No email after a minute? Look in spam. If this email has no Vetto account yet, you need an invitation first.'}</p></div>`;
};

// Asking for access (lib/access-requests.js): email, name, a line about the brand. Behind Cloudflare Access the email is
// the one Access checked. The answer is the same whatever happens, so the page never says who is in Vetto.
const askStep = async (req) => {
  const sent = req.query.sent === '1';
  const checked = normEmail(await accessEmail(req).catch(() => null));
  return html`
    <header class="si-head">
    <a class="si-back" href="/login?step=signin">${icon('chev')}<span>Sign in instead</span></a>
    <span class="si-eyebrow">New to Vetto</span><h1>${sent ? 'Thanks, we have it' : 'Ask for access'}</h1>
    <p class="si-line">${sent ? 'When someone on the Vetto team accepts, you get an email with a link to make your account. Nothing else to do now.'
      : 'Tell us who you are. Someone on the Vetto team reads every request; when they accept, you get an email with a link to make your account.'}</p></header>
    <div class="si-body">
    ${flash(req)}
    ${sent ? html`<p class="si-other"><a href="/login">Back to sign in</a></p>` : html`
    <form method="post" action="/login/ask" class="si-form" data-si="ask">
      <label><span class="si-lab">Your name</span> <input type="text" name="name" placeholder="Your name" maxlength="${NAME_MAX}" autocomplete="name" autocapitalize="words" required autofocus></label>
      <label><span class="si-lab">Email</span> <input type="email" name="email" value="${checked}" placeholder="name@company.com" autocomplete="email" autocapitalize="off" spellcheck="false" required${checked ? raw(' readonly') : ''}></label>
      <label><span class="si-lab">Your brand, in a line <small>(optional)</small></span> <input type="text" name="note" maxlength="${NOTE_MAX}" placeholder="For example: a coffee roaster in Utrecht"></label>
      <button class="primary si-full">Ask for access</button>
    </form>`}</div>`;
};

// The fallback until stage S8: a typed name (never a list of names) and a password.
const otherStep = req => {
  const shared = sharedPasswordOn();
  const noPass = !shared && !one('SELECT id FROM users WHERE password_hash IS NOT NULL LIMIT 1');
  return html`
    <header class="si-head">
    <a class="si-back" href="/login?step=signin">${icon('chev')}<span>Sign in with your email</span></a>
    <span class="si-eyebrow">Other ways</span><h1>Sign in with a password</h1>
    <p class="si-line">Your name and your own password${shared ? ', or the team\'s shared password until you have one' : ''}. This goes away once everyone signs in by email.</p></header>
    <div class="si-body">
    ${noPass ? html`<div class="flash bad">Nobody can log in with a password yet. Set <code>APP_PASSWORD</code> and restart the app, or set a password on this machine with <code>npm run password -- <name></code>.</div>` : ''}
    ${flash(req)}
    <form method="post" action="/login" class="si-form">
      <label><span class="si-lab">Your name</span> <input type="text" name="name" autocomplete="username" autocapitalize="words" spellcheck="false" required></label>
      <label><span class="si-lab">Password</span> <input type="password" name="password" autocomplete="current-password" required></label>
      <input type="hidden" name="next" value="${safeNext(req.query.next)}">
      <button class="primary si-full">Sign in</button>
    </form></div>`;
};

core.get('/login', async (req, res) => {
  if (req.user && !getPending(req).join) return res.redirect(safeNext(req.query.next));   // a join code step shows even when signed in
  const step = String(req.query.step || '');
  const pending = getPending(req);
  const body = step === 'other' ? otherStep(req)
    : step === 'ask' ? await askStep(req)
    : step === 'code' && pending.email ? codeStep(req, pending)
      : await signinStep(req, ['1', 'all'].includes(req.query.out) ? req.query.out : null);
  res.send(page(req, step === 'code' && pending.email ? 'Your code' : step === 'ask' ? 'Ask for access' : 'Sign in', body, { auth: true }));
});

// The email of this request: the form's on the sign-in step, the pending cookie's on "Send a new code".
const emailOf = req => normEmail(req.body?.email ?? getPending(req).email);
const toCode = (msg, keep = true) => (req, res, wait) => {
  const email = emailOf(req);
  if (keep && email) setPending(res, { ...getPending(req), email, next: safeNext(req.body?.next || getPending(req).next) });
  const m = typeof msg === 'function' ? msg(wait) : msg;
  res.redirect(`/login?step=${email ? 'code' : 'signin'}&err=${encodeURIComponent(m)}`);
};
const minutes = s => `${Math.ceil(s / 60)} minute${s > 60 ? 's' : ''}`;
const codeLimits = [
  (req, res, next) => (okEmail(emailOf(req)) ? next() : res.redirect(`/login?step=signin&err=${encodeURIComponent(emailOf(req) ? 'That does not look like an email. Check it and try again.' : 'Type your email first.')}`)),
  limit({ name: 'code-wait', max: 1, windowMs: RESEND_MS, key: emailOf, onLimit: toCode(s => `A new code can be sent in ${s} s.`) }),
  limit({ name: 'code-email', max: 3, windowMs: 15 * 60 * 1000, key: emailOf, onLimit: toCode(s => `Three codes in 15 minutes is the most for one email. Try again in ${minutes(s)}.`) }),
  limit({ name: 'code-ip', max: 10, windowMs: 60 * 60 * 1000, onLimit: toCode(s => `Too many codes from this network. Try again in ${minutes(s)}.`) }),
];

async function sendCode(req, res) {
  const email = emailOf(req);
  const pending = getPending(req);
  // "Send a new code" during a join: a new join code, while the invitation is still open
  if (req.path === '/login/resend' && pending.join) {
    const inv = invitationById(pending.join);
    if (!inv) { clearPending(res); return res.redirect(`/login?step=signin&err=${encodeURIComponent(GONE)}`); }
    return mailJoinCode(req, res, inv, pending);
  }
  const code = issueCode(email, { ip: req.ip });
  let dev = null;
  if (code) {
    if (mailConfigured()) {
      const r = await sendMail({ to: email, ...codeEmail(code) });
      if (!r.sent) console.error(`[login] the code email did not go out: ${r.reason}`);
    } else {
      console.log(`[login] no EMAIL_API_KEY: the code for ${email} is ${code}`);
      if (localCopy(req)) dev = code;
    }
  }
  setPending(res, { email, next: safeNext(req.body?.next || getPending(req).next), sentAt: Date.now(), ...(dev ? { dev } : {}) });
  res.redirect('/login?step=code');
}

core.post('/login/code', ...codeLimits, sendCode);
core.post('/login/resend', ...codeLimits, sendCode);

core.post('/login/verify', limit({ name: 'code-check', max: 30, windowMs: 15 * 60 * 1000, onLimit: toCode(s => `Too many tries from this network. Try again in ${minutes(s)}.`, false) }), (req, res) => {
  const pending = getPending(req);
  if (!pending.email) return res.redirect(`/login?step=signin&err=${encodeURIComponent('Ask for a code first.')}`);
  const typed = [].concat(req.body?.d ?? req.body?.code ?? []).join('');
  if (pending.join) {
    if (!checkJoinCode(pending.email, typed, pending.join)) return res.redirect(`/login?step=code&err=${encodeURIComponent(WRONG_CODE)}`);
    const joined = acceptInvitation(pending.join, { name: pending.name });
    if (!joined) { clearPending(res); return res.redirect(`/login?step=signin&err=${encodeURIComponent(GONE)}`); }
    signedIn(req, res, joined.user, 'code');
    return res.redirect(`/b/${joined.brandSlug}${HOME}`);
  }
  const r = checkCode(pending.email, typed);
  if (r.error) return res.redirect(`/login?step=code&err=${encodeURIComponent(r.error)}`);
  signedIn(req, res, r.user, 'code');
  res.redirect(safeNext(pending.next));
});

// After "Log out", Access is still there: one press signs the same person back in.
core.post('/login/access', async (req, res) => {
  const user = await accessUser(req);
  if (!user) return res.redirect('/login');
  signedIn(req, res, user, 'access');
  res.redirect(safeNext(req.body?.next));
});

// Ask for access: kept for the People page, and the platform admins get one short email. Same answer every time.
const askLimits = [
  limit({ name: 'ask-ip', max: 5, windowMs: 60 * 60 * 1000, onLimit: (req, res, s) => res.redirect(`/login?step=ask&err=${encodeURIComponent(`Too many requests from this network. Try again in ${minutes(s)}.`)}`) }),
];
core.post('/login/ask', ...askLimits, async (req, res) => {
  const checked = normEmail(await accessEmail(req).catch(() => null));
  const form = { email: checked || req.body?.email, name: req.body?.name, note: req.body?.note };
  const problem = requestProblem(form);
  if (problem) return res.redirect(`/login?step=ask&err=${encodeURIComponent(problem)}`);
  const r = requestAccess({ ...form, ip: req.ip });
  if (r.fresh && mailConfigured()) {
    const mail = requestNoticeEmail({ name: String(form.name).trim(), email: normEmail(form.email), note: String(form.note || '').trim(), link: `${config.baseUrl}/admin/people` });
    for (const a of platformAdmins()) {
      const sent = await sendMail({ to: a.email, ...mail });
      if (!sent.sent) console.error(`[ask] the notice to a platform admin did not go out: ${sent.reason}`);
    }
  }
  if (r.fresh) console.log(`[ask] a new access request (#${r.id})`);
  res.redirect('/login?step=ask&sent=1');
});

// The fallback: a typed name and a password. `uid` still works (the tests and old bookmarks of the form).
core.post('/login', async (req, res) => {
  const named = req.body.name ? one('SELECT * FROM users WHERE name = ? COLLATE NOCASE', String(req.body.name).trim()) : null;
  const uid = named ? named.id : Number(req.body.uid) || 0;
  const back = m => res.redirect(`/login?step=other&err=${encodeURIComponent(m)}`);
  const wait = guard.blocked(req, uid);
  if (wait) return back(`Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} minute${wait > 60 ? 's' : ''}.`);
  const user = named || (uid ? one('SELECT * FROM users WHERE id = ?', uid) : null);
  const via = await verifyLogin(user, req.body.password || '');
  if (!via) { guard.fail(req, uid); return back('Wrong password'); }
  guard.clear(req, uid);
  signedIn(req, res, user, via === 'own' ? 'password' : 'shared');
  const next = safeNext(req.body.next);
  // The shared password is for the move to own logins: whoever uses it is asked to set their own first.
  res.redirect(via === 'shared' ? `/account?next=${encodeURIComponent(next)}` : next);
});

core.post('/logout', (req, res) => { logout(req, res); res.redirect('/login?out=1'); });
// Every session of this person ends: other browsers, phones, the iPad (the account menu, "Log out everywhere").
core.post('/logout/everywhere', requireUser, (req, res) => { revokeAllSessions(req.user.id); logout(req, res); res.redirect('/login?out=all'); });

// ---------------------------------------------------------------- joining by invitation (stage S6)
// /join/<token>: the link of an invitation email (lib/invitations.js). The page names the brand, who invited and the
// email; a person new to Vetto types their name. "Email me a code" sends a join code to that email only, and the code
// step is the sign-in's own (pending.join). The right code makes the account (or uses the email's own), adds the brand
// and signs in. Any link that does not work (unknown, used, replaced, out of date) gets the same page.
const GONE = 'That invitation no longer works. Ask the person who invited you for a new link.';
const ROLE_WORDS = { owner: 'an owner', editor: 'an editor', viewer: 'a viewer' };
const joinLimits = [
  limit({ name: 'join-wait', max: 1, windowMs: RESEND_MS, key: req => String(req.params.token).slice(0, 64), onLimit: (req, res, s) => res.redirect(`/join/${encodeURIComponent(req.params.token)}?err=${encodeURIComponent(`A new code can be sent in ${s} s.`)}`) }),
  limit({ name: 'join-ip', max: 10, windowMs: 60 * 60 * 1000, onLimit: (req, res, s) => res.redirect(`/join/${encodeURIComponent(req.params.token)}?err=${encodeURIComponent(`Too many codes from this network. Try again in ${minutes(s)}.`)}`) }),
];

const goneStep = req => html`
  <header class="si-head"><span class="si-eyebrow">Invitation</span><h1>This link does not work</h1>
  <p class="si-line">It may be used already, out of date, or replaced by a newer one. Ask the person who invited you for a new link.</p></header>
  <div class="si-body">${flash(req)}
  <p class="si-other"><a href="/login">Already in Vetto? Sign in</a></p></div>`;

// checked: Cloudflare Access already checked this email (the same one as the invitation), so no code is needed.
const joinStep = (req, inv, token, checked = false) => {
  const known = Boolean(liveUserByEmail(inv.email));
  const where = inv.brand_id ? inv.brand_name : 'Vetto';
  const button = checked ? `Join ${where}` : known ? `Join ${where}` : 'Email me a code';
  const foot = checked ? html`You are signed in to Cloudflare as <b>${inv.email}</b>, so no code is needed.`
    : known ? html`<b>${inv.email}</b> already has a Vetto account: we email it a code, and ${inv.brand_id ? `${inv.brand_name} joins your brands` : 'you set up your new brand'}.`
      : html`We email a code to <b>${inv.email}</b>. Only that inbox can use this invitation.`;
  return html`
    <header class="si-head"><span class="si-eyebrow">Invitation</span><h1>Join ${where}</h1>
    <p class="si-line">${inv.invited_by_name || 'Someone on the team'} invited <b>${inv.email}</b> ${inv.brand_id ? `to work on ${inv.brand_name} in Vetto, as ${ROLE_WORDS[inv.role] || 'a member'}.` : 'to Vetto. Next you set up your own brand: its name, then ten short questions.'}</p></header>
    <div class="si-body">
    ${flash(req)}
    <form method="post" action="/join/${token}" class="si-form" data-si="join">
      ${known ? '' : html`<label><span class="si-lab">Your name</span> <input type="text" name="name" placeholder="Your name" maxlength="${NAME_MAX}" autocomplete="name" autocapitalize="words" required autofocus></label>`}
      <button class="primary si-full">${button}</button>
    </form>
    <p class="si-foot">${foot}</p>
    <p class="si-other"><a href="/login">Already in Vetto? Sign in</a></p></div>`;
};
// Access vouches for this email on this request (a JWT for the invitation's own address).
const accessChecked = async (req, inv) => Boolean(inv) && normEmail(await accessEmail(req).catch(() => null)) === normEmail(inv.email);

async function mailJoinCode(req, res, inv, pending) {
  const code = issueJoinCode(inv.email, inv.id, { ip: req.ip });
  let dev = null;
  if (mailConfigured()) {
    const r = await sendMail({ to: inv.email, ...codeEmail(code) });
    if (!r.sent) console.error(`[join] the code email did not go out: ${r.reason}`);
  } else {
    console.log(`[join] no EMAIL_API_KEY: the code for ${inv.email} is ${code}`);
    if (localCopy(req)) dev = code;
  }
  setPending(res, { email: inv.email, join: inv.id, name: pending.name || '', back: pending.back, next: HOME, sentAt: Date.now(), ...(dev ? { dev } : {}) });
  res.redirect('/login?step=code');
}

core.get('/join/:token', async (req, res) => {
  const inv = openInvitation(req.params.token);
  res.send(page(req, inv ? `Join ${inv.brand_id ? inv.brand_name : 'Vetto'}` : 'Invitation',
    inv ? joinStep(req, inv, req.params.token, await accessChecked(req, inv)) : goneStep(req), { auth: true }));
});

// The link and the name are checked first, so a dead link or an empty name never uses up the wait between two codes.
function joinable(req, res, next) {
  const token = req.params.token;
  const inv = openInvitation(token);
  if (!inv) return res.redirect(`/join/${encodeURIComponent(token)}`);
  const known = Boolean(liveUserByEmail(inv.email));
  const name = known ? '' : String(req.body?.name ?? '').trim();
  const problem = known ? null : nameProblem(name);
  if (problem) return res.redirect(`/join/${encodeURIComponent(token)}?err=${encodeURIComponent(problem)}`);
  req.join = { inv, name, back: `/join/${token}` };
  next();
}

core.post('/join/:token', joinable, ...joinLimits, async (req, res) => {
  const { inv, name, back } = req.join;
  if (await accessChecked(req, inv)) {
    const joined = acceptInvitation(inv.id, { name });
    if (!joined) return res.redirect(`/join/${encodeURIComponent(req.params.token)}`);
    signedIn(req, res, joined.user, 'access');
    return res.redirect(`/b/${joined.brandSlug}${HOME}`);
  }
  await mailJoinCode(req, res, inv, { name, back });
});

// ---------------------------------------------------------------- legal pages (needed for the TikTok developer app)
core.get(['/legal/privacy', '/legal/privacy.html'], (req, res) => res.send(page(req, 'Privacy policy', html`<section class="card narrow prose">
  <h1>Privacy policy</h1>
  <p>Vetto is an internal work tool for the teams that use it. It is not a public product.</p>
  <p>When you connect a TikTok account, the app stores the account identifier (open_id), the display name, the access tokens
  and the public statistics of your videos (views, likes, comments, shares). It uses them only to show test results
  and to send videos and photo posts to your TikTok drafts inbox when you ask it to.</p>
  <p>For a photo post, TikTok reaches the images through a private link. The link carries a secret and stops working
  2 hours after the send. The images are not listed anywhere public. TikTok tokens are encrypted at rest. Nothing is
  posted until a person finishes the post in the TikTok app.</p>
  <p>Members of the test panel give explicit consent; we store only their first name, email and votes. Reservation pages store
  the email and the chosen size, only to measure interest in a product.</p>
  <p>Disconnecting the TikTok account deletes the tokens. To delete any other data, write to the Vetto team.</p>
</section>`, { bare: true })));

core.get(['/legal/terms', '/legal/terms.html'], (req, res) => res.send(page(req, 'Terms of service', html`<section class="card narrow prose">
  <h1>Terms of service</h1>
  <p>Vetto is an internal tool for testing content ideas. Access is limited to team members and the invited panel.
  The app never publishes anything publicly without an explicit action by a team member inside the TikTok app.
  A video or photo post sent from Vetto lands in the TikTok drafts inbox, and it goes live only when a person posts it in the TikTok app.</p>
</section>`, { bare: true })));

const usd = x => `$${Number(x || 0).toFixed(2)}`;
// The "Tests · n of 14" line left the Hub on 2 Nov 2026 (Q13): the sprint tests sit behind one door on Signal › Posted.

// ---------------------------------------------------------------- Now (was Home; Option B, 8 Oct 2026)
// One next step (a single primary button), the day on each account, what needs a person (one action per row), the
// month's target from today, and where the work is. Different for the admin and the others: the spend, the pictures' yes
// and the footage to edit are the admin's; the plan cards and the footage to film show for both. Every number is read from the
// list its link opens (lib/next.js contentFlow), so a count and its page agree; nothing is a placeholder.
const fmt = n => Number(n).toLocaleString('en-GB');
const dayOf = ms => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const dateLine = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const EVENING = 21;   // the numbers are typed at 21:00 (PLAN-CONTURI; review of B, #11: one evening time)

// No card for a brand with no goal (goalOf null), nor after its last day.
function goalCard(g) {
  if (!g || g.over) return '';
  const pct = x => `${Math.max(0, Math.min(100, Math.round(x * 1000) / 10))}%`;
  const from = new Date(`${g.from}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return html`<section class="card fb-goal" aria-labelledby="h-goal">
    <div class="top"><h2 id="h-goal">${g.label}</h2><button class="fb-i" type="button" popovertarget="tip-goal" aria-label="About this number">i</button></div>
    <p class="fig"><b>${fmt(g.total)}</b><span class="fb-muted">of ${fmt(g.target)}</span></p>
    <div class="fb-meter" role="img" aria-label="${fmt(g.total)} of ${fmt(g.target)} ${g.unit}.${g.pace > 0 ? ` Where we should be today: ${pct(g.pace)}.` : ''}"><i style="width:${pct(g.done)}"></i>${g.pace > 0 ? html`<span class="pace" style="left:${pct(g.pace)}" title="Where we should be today"></span>` : ''}</div>
    <p class="pace-line">${g.started ? '' : html`From ${from} · `}<b>${g.daysLeft}</b> ${g.daysLeft === 1 ? 'day' : 'days'} left · <b>${fmt(g.perDay)}</b> a day</p>
    <div class="miss">${!g.daily ? html`<span>${METRICS[g.kind]?.from || ''}</span>${g.kind === 'custom' ? html`<a class="button" href="/downloads#type">Type it</a>` : html`<a class="button" href="/signal">Open Signal</a>`}`
      : g.missing.length ? html`<span>Missing: ${daysText(g.missing)}</span><a class="button" href="/downloads">Add</a>`
      : html`<span>${g.todayIn ? 'Today is typed.' : `Today's number, from ${EVENING}:00`}</span><a class="button" href="/downloads">Add</a>`}</div>
  </section>
  <div popover id="tip-goal" class="fb-tip">${g.kind === 'vouchers' ? `Vouchers used, counted from ${from}` : `Counted from ${from}`}, ${g.daily ? `from the numbers typed on ${g.kind === 'downloads' ? 'Downloads' : 'the goal\'s page'}` : METRICS[g.kind]?.from || ''}. The line marks where we should be today.</div>`;
}

// The old Now page; / is the Hub's dashboard since rebrand stage 0b (routes/dashboards.js).
core.get('/now', requireUser, async (req, res) => {
  const admin = canApprove(req);
  const now = new Date();
  const f = await contentFlow();
  const step = await brandNext({ flow: f });
  const goal = await goalOf({ now });
  const st = scheduler.status();
  // The day on each account (posts today against its pace), the person's own account first.
  const days = accountsToday(req.user.id).filter(r => r.target).sort((a, b) => Number(b.account.name === req.user.name) - Number(a.account.name === req.user.name));
  const typed = days.length && days.every(r => numbers.get(r.account.id, today(now)));
  const evening = now.getHours() >= EVENING && days.length > 0 && !typed;
  const pull = st.lastPullError ? { error: st.lastPullError, at: st.lastPull ? st.lastPull.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null } : null;
  // When the next step is already the numbers (posts about 24 h old), the evening's row would send to the same page.
  const rows = needsYou(f, { admin, pull, evening: evening && step.href !== NUMBERS_PAGE });
  const strip = posted.toPost().slice(0, 5).map(x => mediaOf(x.p));
  const more = f.ready.length - strip.length;
  const pipe = [
    [f.toAdapt.length, 'to adapt', '/radar#adapt'],
    [f.waiting.length, f.waiting.length === 1 ? 'needs footage' : 'need footage', '/ideas?show=footage'],
    [f.toMake.length, 'ready to make', f.toMake[0]?.href || '/ideas'],
    [f.drafts.list.length, `${admin ? 'to approve' : 'with an approver'}${f.drafts.list.length ? ` · ${usd(f.drafts.usd)}` : ''}`, '/productions#ready'],
    [f.ready.length, 'ready to post', POST_QUEUE],
    [f.posted, 'posted', `${POST_QUEUE}#posted`],
  ];
  res.send(page(req, 'Now', html`${ideasCss()}<div class="fb fb-now">
    ${flash(req)}
    <div class="fb-hello"><h1>Hi, ${req.user.name}.</h1><span class="fb-meta">${dateLine(now)}</span></div>
    <div class="fb-layout">
      <div class="fb-main">
        <section class="card fb-now-next" aria-labelledby="h-next">
          <div class="row">
            <div style="min-width:0"><p class="fb-eyebrow">Next</p><h2 id="h-next">${step.label}</h2><p class="why">${step.why}${step.by === 'approver' && !admin ? ' An approver does this.' : ''}</p></div>
            <a class="button primary" href="${step.href}">${step.button}</a>
          </div>
          ${f.ready.length && step.href === POST_QUEUE ? html`<div class="fb-strip" aria-label="The ready pieces, first ${strip.length} of ${f.ready.length}">
            ${strip.map(x => pieceView(x, { small: true, id: false }))}${more > 0 ? html`<span class="more" aria-label="and ${more} more">+${more}</span>` : ''}</div>` : ''}
          ${days.length ? html`<dl class="fb-today" aria-label="Posted today, per account">${days.map(r => html`<div><dt>${r.account.name}</dt>
            <dd class="${r.today < r.target ? '' : 'done'}"><b>${r.today}</b> of ${r.target} posted today</dd></div>`)}</dl>` : ''}
        </section>
        <section id="attention" aria-labelledby="h-you">
          <div class="fb-sec-head"><h2 id="h-you">Needs you${rows.length ? html` <span class="fb-count">${rows.length}</span>` : ''}</h2></div>
          ${rows.length ? html`<ul class="card fb-list">${rows.map(x => html`<li>
            <span class="fb-glyph ${x.tone}">${icon(x.glyph)}</span>
            <div style="min-width:0"><div class="t"><b class="fb-clip" title="${x.name}">${x.name}</b><span class="pill ${x.tone}">${x.chip}</span></div>
              <p class="d fb-clip2" title="${x.why}">${x.what ? `${x.what[0].toUpperCase()}${x.what.slice(1)}. ` : ''}${x.why}${x.at ? html` <span class="when">· ${dayOf(x.at)}</span>` : ''}</p>
              ${x.code ? html`<details><summary>Details</summary><code>${x.code}</code></details>` : ''}</div>
            <a class="button" href="${x.href}">${x.button}</a></li>`)}</ul>`
          : html`<div class="card fb-ok" role="status"><span class="fb-glyph">${icon('check')}</span><p>Nothing needs you.</p></div>`}
        </section>
      </div>
      <aside class="fb-side">
        ${goalCard(goal)}
        <section aria-labelledby="h-flow">
          <div class="fb-sec-head"><h2 id="h-flow">In progress</h2></div>
          <ol class="card fb-pipe">${pipe.map(([n, label, href]) => html`<li class="${n ? '' : 'zero'}"><a href="${href}"><b>${n}</b><span>${label}</span>${icon('chev', true)}</a></li>`)}</ol>
        </section>
      </aside>
    </div>
  </div>`));
});

// ---------------------------------------------------------------- the welcome (/hub)
// Dumitru, 2 Nov 2026: "vetto.world/hub should be the welcome page I made in the first version, which sends you to the
// space you choose" (creative/brand-book/round15/app.js, welcome()). A still, soft field of the brand's colours; "Since"
// the person's last visit here; the greeting by the hour; one sentence whose numbers are chips, each with its space's
// drawing and each a link that plays the space switch (data-space, public/fx/portal.js); two ways on. Every number is
// real, and a zero is said as one ("No post is measured yet"). The last visit is kept per person in settings.
const seenKey = uid => `last_seen:${uid}`;
const greeting = h => (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
const hhmm = d => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
// "Since 14:05 today", "Since yesterday, 21:40", "Since Sunday 1 Nov"
function sinceText(then, now) {
  const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const gap = Math.round((day(now) - day(then)) / 864e5);
  if (gap <= 0) return `Since ${hhmm(then)} today`;
  if (gap === 1) return `Since yesterday, ${hhmm(then)}`;
  return `Since ${then.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}`;
}
// A post is measured once it has numbers: a snapshot of a piece's post or of a sprint variant, typed or pulled.
const postsMeasured = () => one(`SELECT COUNT(DISTINCT COALESCE('p' || production_id, 'v' || variant_id)) AS n FROM metric_snapshots WHERE brand_id = ?`, B()).n;
// One chip of the sentence: the space's drawing and its words, a link into that space.
const chip = (space, href, words) => html`<a class="hw-chip" href="${href}" data-space="${space}"><img src="/static/brand/spaces/${space}.svg" alt="" width="24" height="24"><span>${words}</span></a>`;
const counted = (n, word, words, none) => (n === 0 ? none : n === 1 ? `1 ${word}` : `${fmt(n)} ${words}`);

core.get('/hub', requireUser, async (req, res) => {
  // The clear map (vetto-clar, 16 Nov 2026): the way in is Start (/light). The old welcome stays at /hub?welcome.
  if (!('welcome' in req.query)) return res.redirect('/light');
  const now = new Date();
  const key = seenKey(req.user.id);
  const last = one('SELECT value FROM settings WHERE key = ?', key)?.value;
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, now.toISOString());
  const then = last ? new Date(last) : null;
  const f = await contentFlow();
  const saves = f.toAdapt.length, scripts = board.scriptedCount(), props = proposals.pending().length, measured = postsMeasured();
  const name = String(req.user.name || '').trim().split(/\s+/)[0];
  res.send(page(req, 'Welcome', html`<div class="hw-field" aria-hidden="true"></div>
  <section class="hw" aria-labelledby="hw-hello">
    ${then && !Number.isNaN(then.getTime()) ? html`<p class="hw-when">${sinceText(then, now)}</p>` : ''}
    <h1 id="hw-hello">${greeting(now.getHours())}, ${name}.</h1>
    <p class="hw-sentence"><span class="soft">Radar holds</span> ${chip('lens', '/radar#adapt', counted(saves, 'save', 'saves', 'no saves'))} <span class="soft">waiting for a direction,</span>
      ${chip('studio', '/batches', counted(scripts, 'script', 'scripts', 'no script'))} <span class="soft">${scripts > 1 ? 'are' : 'is'} ready to make, and</span>
      ${chip('core', '/brand', counted(props, 'proposal', 'proposals', 'no proposal'))} <span class="soft">${props > 1 ? 'wait' : 'waits'} for your veto.</span>
      ${measured ? html`${chip('signal', NUMBERS_PAGE, counted(measured, 'post', 'posts', ''))} <span class="soft">${measured > 1 ? 'are' : 'is'} measured.</span>`
        : html`<span class="soft">No post is</span> ${chip('signal', NUMBERS_PAGE, 'measured yet')}<span class="soft">.</span>`}</p>
    <div class="hw-actions"><a class="button primary" href="/">Enter Vetto ${raw('<span aria-hidden="true">→</span>')}</a><a class="hw-link" href="/brand" data-space="core">Start with the veto</a></div>
  </section>`));
});

// ---------------------------------------------------------------- TikTok connection
// Several accounts at once (lib/tiktok-accounts.js): each with its drafts and posts, who sent them, and the last views.
const pieceLine = x => {
  const what = x.tiktok_video_id
    ? html`${x.tiktok_share_url ? html`<a href="${x.tiktok_share_url}" target="_blank" rel="noopener noreferrer">posted</a>` : 'posted'}${x.views === null || x.views === undefined ? '' : ` · ${Number(x.views).toLocaleString('en')} views`}`
    : html`draft · ${x.publish_status || '–'}`;
  const sent = x.sent_by || x.publish_at ? ` · sent${x.sent_by ? ` by ${x.sent_by}` : ''}${x.publish_at ? `, ${localTime(x.publish_at)}` : ''}` : '';
  return html`<li><a href="${x.kind === 'variant' ? `/variants/${x.id}` : `/productions/${x.id}`}">${x.kind === 'variant' ? 'Variant' : 'Production'} #${x.id}</a> ${x.title} · ${what}${sent}</li>`;
};

function accountCard(a) {
  const pieces = accounts.piecesOf(a.id);
  const by = a.added_by ? one('SELECT name FROM users WHERE id = ?', a.added_by)?.name : null;
  return html`<section class="card">
    <div class="row account">${a.avatar_url ? html`<img src="${a.avatar_url}" alt="" class="avatar" referrerpolicy="no-referrer">` : ''}
      <p><b>${accounts.label(a)}</b> · mode <b>${a.mode}</b> · scope: <code>${a.scope}</code><br>
        <span class="small muted">Connected${by ? ` by ${by}` : ''}, ${localTime(a.connected_at)}</span></p></div>
    <div class="row">
      <form method="post" action="/connect/test"><input type="hidden" name="account" value="${a.id}"><button>Test: read the latest videos</button></form>
      <form method="post" action="/connect/disconnect" onsubmit="return confirm(${JSON.stringify(`Disconnect ${accounts.label(a)}? Its tokens are deleted. Its drafts and posts stay here, but their numbers stop until it is connected again.`)})"><input type="hidden" name="account" value="${a.id}"><button class="danger">Disconnect</button></form>
    </div>
    <h3>Drafts and posts</h3>
    ${pieces.length ? html`<ul class="small">${pieces.map(pieceLine)}</ul>` : html`<p class="small muted">Nothing sent to this account yet.</p>`}
  </section>`;
}

core.get('/connect', requireUser, (req, res) => {
  const list = tiktok.accounts();
  const real = list.some(a => a.mode === 'real');
  const before = accounts.piecesOf(null);
  const wrongHost = req.get('host') !== new URL(config.baseUrl).host;
  res.send(page(req, 'TikTok', html`
    ${flash(req)}
    ${wrongHost && modes.tiktok === 'real' ? html`<div class="flash bad">Open the app at <a href="${config.baseUrl}/connect">${config.baseUrl}</a>, not at the current address. Otherwise the app will not recognise you when TikTok sends you back.</div>` : ''}
    ${pageHead({ title: 'TikTok', lead: 'The TikTok accounts Vetto sends drafts to and reads posts from. Each keeps its own drafts, posts and numbers.' })}
    ${tabs(ATLAS_TABS, req.path)}
    ${list.length ? list.map(accountCard) : html`<section class="card"><p>No account connected.</p></section>`}
    ${before.length ? html`<section class="card"><h2>Sent before accounts were kept</h2>
      <p class="small muted">These went to the account connected at the time. "Check the status" on a draft finds its account among the connected ones.</p>
      <ul class="small">${before.map(pieceLine)}</ul></section>` : ''}
    <section class="card">
      <div class="row">
        ${modes.tiktok === 'real'
          ? html`<a class="button ${list.length ? '' : 'primary'}" href="/auth/tiktok/start">${list.length ? 'Connect another account' : 'Connect with TikTok'}</a>`
          : html`<p class="muted"><code>TIKTOK_CLIENT_KEY</code> and <code>TIKTOK_CLIENT_SECRET</code> are missing from <code>.env</code>, so the real connection is not available.</p>`}
        ${real ? '' : html`<form method="post" action="/connect/demo"><button>Connect a demo account</button></form>`}
      </div>
      ${modes.tiktok === 'real' ? html`<p class="small muted">TikTok connects the account you are logged into on tiktok.com in this browser. To add another one, log out there, log in with it, then press the button. Connecting an account that is already here only renews it.</p>` : ''}
    </section>
    <section class="card prose">
      <h2>What you need in TikTok for Developers</h2>
      <ol>
        <li>Create an app and add the products <b>Login Kit</b> (Web), <b>Display API</b> and <b>Content Posting API</b>.</li>
        <li>Redirect URI: <code>${redirectUri()}</code> (it must start with https; see the README).</li>
        <li>Terms of Service: <code>${config.baseUrl}/legal/terms</code> · Privacy Policy: <code>${config.baseUrl}/legal/privacy</code></li>
        <li>Scopes: <code>${config.tiktok.scopes}</code></li>
        <li>In the Sandbox, add every account you want to connect as a target user, then press "Connect with TikTok" for each.</li>
      </ol>
      <p class="muted">Demo mode simulates the same calls (video list, draft, status), so you can test the flow before any approval.</p>
    </section>
    ${instagramSection(req)}`));
});

core.post('/connect/demo', requireUser, (req, res) => { tiktok.connectDemo(); res.redirect('/connect?ok=Demo account connected'); });

// `account` is the account's id; without it, the first connected account.
core.post('/connect/disconnect', requireUser, async (req, res) => {
  const a = req.body?.account ? tiktok.accountById(req.body.account) : tiktok.account();
  if (!a) return res.redirect('/connect?err=That account is not connected.');
  await tiktok.disconnect(a);
  res.redirect(`/connect?ok=${encodeURIComponent(`${accounts.label(a)} disconnected. Its tokens were deleted.`)}`);
});

core.post('/connect/test', requireUser, async (req, res) => {
  try {
    const a = req.body?.account ? tiktok.accountById(req.body.account) : tiktok.account();
    if (!a) throw new Error('That account is not connected.');
    const vids = await tiktok.listVideos(a);
    const names = vids.slice(0, 3).map(v => `${(v.title || v.video_description || v.id).slice(0, 40)} (${v.view_count ?? '?'} views)`).join(' · ');
    res.redirect(`/connect?ok=${encodeURIComponent(`${accounts.label(a)}: read ${vids.length} videos. ${names}`)}`);
  } catch (e) { res.redirect(`/connect?err=${encodeURIComponent(e.message)}`); }
});

core.get('/auth/tiktok/start', requireUser, (req, res) => {
  if (modes.tiktok !== 'real') return res.redirect('/connect?err=The TikTok keys are missing from .env');
  const state = crypto.randomBytes(16).toString('hex');
  setSession(req, res, { ...sessionCookie(req.session), oauthState: state, oauthBrand: req.brand?.id ?? null });
  res.redirect(tiktok.authorizeUrl(state));
});

core.get('/auth/tiktok/callback', requireUser, async (req, res) => {
  const { code, state, error, error_description: desc } = req.query;
  if (error) return res.redirect(`/connect?err=${encodeURIComponent(`TikTok: ${desc || error}`)}`);
  if (!state || state !== req.session.oauthState) return res.redirect('/connect?err=Invalid OAuth state. Try again.');
  // The brand it was started in comes back in the signed state (lib/brand-request.js); one started before that has none.
  if (!req.brand) return res.redirect('/connect?err=Connect TikTok again from the brand it is for.');
  setSession(req, res, sessionCookie(req.session));
  try {
    const a = await tiktok.exchangeCode(String(code), { userId: req.user.id });
    res.redirect(`/connect?ok=${encodeURIComponent(`${accounts.label(a)} connected`)}`);
  } catch (e) { res.redirect(`/connect?err=${encodeURIComponent(e.message)}`); }
});
