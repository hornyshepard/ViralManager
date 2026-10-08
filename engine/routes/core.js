import { Router } from 'express';
import crypto from 'node:crypto';
import { config, modes, redirectUri } from '../lib/config.js';
import { one, all } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime } from '../lib/html.js';
import { verifyLogin, sessionFor, sharedPasswordOn, setSession, clearSession, requireUser } from '../lib/auth.js';
import * as tiktok from '../lib/tiktok.js';
import * as accounts from '../lib/tiktok-accounts.js';
import { loginGuard } from '../lib/ratelimit.js';
import * as scheduler from '../lib/scheduler.js';
import { toolStatus } from '../lib/videopack.js';
import { sprintNext, currentSprint, contentFlow, flowNext, goalLine, attentionKind, POST_QUEUE } from '../lib/next.js';
import * as downloads from '../lib/downloads.js';
import { downloadsCard } from './posting.js';

const guard = loginGuard();

export const core = Router();

// ---------------------------------------------------------------- login
core.get('/login', (req, res) => {
  const users = all('SELECT id, name, role FROM users ORDER BY id');
  const shared = sharedPasswordOn();
  const noPass = !shared && !one('SELECT id FROM users WHERE password_hash IS NOT NULL LIMIT 1');
  res.send(page(req, 'Log in', html`
    <section class="auth-card">
      <h1 class="statement" data-kinetic>vetto</h1>
      <p class="tagline">You decide, AI follows</p>
      ${noPass ? html`<div class="flash bad">Nobody can log in yet. Set <code>APP_PASSWORD</code> in the <code>.env</code> file and restart the app, or set a password on this machine with <code>npm run password -- Dumitru</code>.</div>` : ''}
      ${flash(req)}
      <form method="post" action="/login" class="stack">
        <label>Who are you
          <select name="uid">${users.map(u => html`<option value="${u.id}">${u.name}${u.role === 'admin' ? ' (brand)' : ''}</option>`)}</select>
        </label>
        <label>Password <input type="password" name="password" autocomplete="current-password" required></label>
        ${shared ? html`<p class="small muted">Your own password. Until you have one, the team's shared password still works.</p>` : ''}
        <input type="hidden" name="next" value="${req.query.next || '/'}">
        <button class="primary">Log in</button>
      </form>
    </section>`, { bare: true, auth: true }));
});

core.post('/login', async (req, res) => {
  const uid = Number(req.body.uid);
  const wait = guard.blocked(req, uid);
  if (wait) return res.redirect(`/login?err=${encodeURIComponent(`Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} minute${wait > 60 ? 's' : ''}.`)}`);
  const user = one('SELECT * FROM users WHERE id = ?', uid);
  const via = await verifyLogin(user, req.body.password || '');
  if (!via) { guard.fail(req, uid); return res.redirect('/login?err=Wrong password'); }
  guard.clear(req, uid);
  setSession(req, res, sessionFor(user, via));
  const asked = String(req.body.next || '/');
  const next = /^\/(?![/\\])/.test(asked) ? asked : '/';   // a path here, never //host or /\host
  // The shared password is for the move to own passwords: whoever uses it is asked to set their own first.
  res.redirect(via === 'shared' ? `/account?next=${encodeURIComponent(next)}` : next);
});

core.post('/logout', (req, res) => { clearSession(res); res.redirect('/login'); });

// ---------------------------------------------------------------- legal pages (needed for the TikTok developer app)
core.get('/legal/privacy', (req, res) => res.send(page(req, 'Privacy policy', html`<section class="card narrow prose">
  <h1>Privacy policy</h1>
  <p>FeedMe Engine is an internal work tool for the FeedMe team. It is not a public product.</p>
  <p>When you connect a TikTok account, the app stores the account identifier (open_id), the display name, the access tokens
  and the public statistics of your videos (views, likes, comments, shares). It uses them only to show test results
  and to send videos to your TikTok drafts when you ask it to.</p>
  <p>Members of the test panel give explicit consent; we store only their first name, email and votes. Reservation pages store
  the email and the chosen size, only to measure interest in a product.</p>
  <p>Disconnecting the TikTok account deletes the tokens. To delete any other data, write to the FeedMe team.</p>
</section>`, { bare: true })));

core.get('/legal/terms', (req, res) => res.send(page(req, 'Terms of service', html`<section class="card narrow prose">
  <h1>Terms of service</h1>
  <p>FeedMe Engine is an internal tool for testing FeedMe content ideas. Access is limited to team members and the invited panel.
  The app never publishes anything publicly without an explicit action by a team member inside the TikTok app.</p>
</section>`, { bare: true })));

// ---------------------------------------------------------------- dashboard
function checklist() {
  const c = (sql, ...p) => one(sql, ...p)?.n || 0;
  const sprint = one(`SELECT * FROM sprints ORDER BY id DESC LIMIT 1`);
  const sid = sprint?.id || 0;
  const s = sid ? `/sprints/${sid}` : '/sprints';
  const lab = sid ? `${s}/lab` : s;
  return [
    ['TikTok account connected', !!tiktok.account(), '/connect'],
    ['Rulebook started (a working draft is enough)', c(`SELECT COUNT(*) n FROM brand_rules WHERE TRIM(rule) != ''`) > 0, '/brand'],
    ['3+ saves analyzed in the Radar', c(`SELECT COUNT(*) n FROM radar_items WHERE analysis_status = 'done'`) >= 3, '/radar'],
    ['Tensions grouped', c(`SELECT COUNT(*) n FROM tension_runs WHERE status = 'done'`) > 0, '/radar/tensions'],
    ['Sprint with locked rules', c(`SELECT COUNT(*) n FROM test_rules WHERE sprint_id = ? AND locked_at IS NOT NULL`, sid) > 0, s],
    ['Concepts generated', c(`SELECT COUNT(*) n FROM concepts WHERE sprint_id = ?`, sid) > 0, s],
    ['At least one concept passed Gate 1', c(`SELECT COUNT(*) n FROM concepts WHERE sprint_id = ? AND status NOT IN ('proposed','brand_no')`, sid) > 0, '/gates'],
    ['Gate 2 closed with the panel', c(`SELECT COUNT(*) n FROM panel_rounds WHERE sprint_id = ? AND status = 'closed'`, sid) > 0, '/gates/panel'],
    ['Variant with an asset in test', c(`SELECT COUNT(*) n FROM variants WHERE sprint_id = ? AND asset_id IS NOT NULL`, sid) > 0, lab],
    ['Sent to TikTok drafts', c(`SELECT COUNT(*) n FROM variants WHERE sprint_id = ? AND publish_id IS NOT NULL`, sid) > 0, lab],
    ['Metrics pulled from TikTok', c(`SELECT COUNT(*) n FROM metric_snapshots m JOIN variants v ON v.id = m.variant_id WHERE v.sprint_id = ? AND m.source = 'tiktok'`, sid) > 0, lab],
    ['Decision made', c(`SELECT COUNT(*) n FROM decisions WHERE sprint_id = ?`, sid) > 0, lab],
    ['Drop with at least one reservation (optional)', c(`SELECT COUNT(*) n FROM reservations r JOIN drops d ON d.id = r.drop_id JOIN concepts k ON k.id = d.concept_id WHERE k.sprint_id = ?`, sid) > 0, '/drops'],
    ['Sprint closed with a learning', sprint?.status === 'closed', lab],
  ];
}

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const usd = x => `$${Number(x || 0).toFixed(2)}`;
const ATTENTION_PILL = { pickup: 'warn', error: 'bad', cap: 'warn', waits: 'warn', stuck: 'warn', fix: 'warn' };

// The sprint loop, folded at the bottom for Dumitru: the tests are off Home's main path (6 Oct 2026).
function testsCard() {
  const steps = checklist();
  const done = steps.filter(s => s[1]).length;
  const sprint = currentSprint();
  const sn = sprint && sprintNext(sprint, true);
  return html`<details class="card steps" id="tests">
    <summary><span class="steps-title">Tests: sprints and gates</span><span class="muted">${done === steps.length ? 'The whole flow has run' : `${done} of ${steps.length}`}</span>
      <span class="bar"><i style="${raw(`width:${Math.round(done / steps.length * 100)}%`)}"></i></span></summary>
    ${sprint ? html`<p class="small">Sprint ${sprint.number}: “${sprint.core_message}” · next in the sprint: <a href="${sn.href}">${sn.label}</a></p>` : ''}
    <ol class="checklist">${steps.map(([label, ok, href]) => html`<li class="${ok ? 'ok' : ''}"><a href="${href}">${label}</a></li>`)}</ol>
  </details>`;
}

// Home: the content flow, from a Radar save to a post (lib/next.js). The next step for the person looking; the saves,
// the ready pieces and the posts; where the work waits between a save and a piece; what needs attention.
core.get('/', requireUser, async (req, res) => {
  const admin = req.user.role === 'admin';
  const f = await contentFlow();
  const next = flowNext(f, admin);
  const month = downloads.summary();
  const inDrafts = f.ready.filter(x => x.inDrafts).length;
  const plans = [...f.waiting, ...f.toMake].sort((a, b) => a.at - b.at);
  const since = ms => (ms ? ` · since ${localTime(new Date(ms).toISOString())}` : '');
  res.send(page(req, 'Home', html`
    ${flash(req)}
    <section class="hero">
      <div class="hero-art" aria-hidden="true"></div>
      <div class="hero-copy">
        <h1 class="statement" data-kinetic="once">Taste is a veto</h1>
        <p class="lead">Hi, ${req.user.name}. ${goalLine(month)}</p>
      </div>
      <div class="hero-next">
        <div><span>Next</span><b>${next.label}</b><span>${next.why}</span></div>
        <a class="button primary" href="${next.href}">Go</a>
      </div>
    </section>
    <div class="kpis">
      <a href="/radar"><b>${f.saves}</b><span>saves in the Radar</span></a>
      <a href="${POST_QUEUE}"><b>${f.ready.length}</b><span>ready to post${inDrafts ? `, ${inDrafts} in TikTok drafts` : ''}</span></a>
      <a href="${POST_QUEUE}#posted"><b>${f.posted}</b><span>posted</span></a>
    </div>
    ${month.today > month.until ? '' : downloadsCard(month)}
    <section class="card" id="flow">
      <div class="card-head"><h2>Where the work waits</h2><span class="small muted">between a save and a piece</span></div>
      <div class="stats">
        <a class="stat" href="/radar#adapt"><b>${f.toAdapt.length}</b><span>${f.toAdapt.length === 1 ? 'save' : 'saves'} to adapt</span></a>
        <a class="stat" href="${plans.length ? '#plans' : '/units'}"><b>${f.waiting.length}</b><span>${f.waiting.length === 1 ? 'plan waits' : 'plans wait'} for footage or photos</span></a>
        <a class="stat" href="${plans.length ? '#plans' : '/units'}"><b>${f.toMake.length}</b><span>${f.toMake.length === 1 ? 'plan' : 'plans'} ready to make</span></a>
        <a class="stat" href="/productions#ready"><b>${f.drafts.list.length}</b><span>${f.drafts.list.length === 1 ? 'draft' : 'drafts'} ${admin ? 'to approve' : 'wait for Dumitru'}${f.drafts.list.length ? `, about ${usd(f.drafts.usd)}` : ''}</span></a>
      </div>
      ${plans.length ? html`<ul class="jobs" id="plans">${plans.map(x => html`<li><span class="pill ${x.material ? 'warn' : 'ok'}">${x.material ? 'Needs material' : 'Ready to make'}</span>
        <a href="${x.href}">${x.title}</a>${x.saved ? '' : html` <span class="pill muted">not saved yet</span>`}
        <span class="meta">${x.save.name} · ${x.material ? x.what : 'Make it from its page.'}</span></li>`)}</ul>` : ''}
    </section>
    <section class="card" id="attention">
      <div class="card-head"><h2>Needs attention${f.attention.length ? html` <span class="count">${f.attention.length}</span>` : ''}</h2></div>
      ${f.attention.length ? html`<ul class="jobs">${f.attention.map(x => html`<li><span class="pill ${ATTENTION_PILL[x.kind] || 'muted'}">${attentionKind(x.kind)}</span>
        <a href="${x.href}">${x.label}</a><span class="meta">${x.why}${x.kind === 'cap' ? '' : since(x.at)}</span></li>`)}</ul>`
      : html`<p class="muted">Nothing is stuck: no errors, no paid video waiting, nothing stopped by the cap.</p>`}
    </section>
    ${admin ? testsCard() : ''}
    ${(() => {
      const st = scheduler.status();
      const t = toolStatus();
      const when = d => (d ? d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet');
      return html`<section class="system" aria-label="Running by itself"><h2>Running by itself</h2><ul>
        <li>TikTok metrics every 6 h · last ${when(st.lastPull)}${st.lastPullError ? html` · <span class="bad-text">${st.lastPullError}</span>` : ''}</li>
        <li>Tensions on Mondays, with 3+ new saves · next ${when(st.nextTensions)}</li>
        <li>Backup daily · last ${st.lastBackup || 'not yet'}</li>
        <li>Video research ${t.enabled ? `on${t.transcribe ? ', with transcript' : ''}` : 'off (tools missing)'}</li>
      </ul></section>`;
    })()}`));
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
    </section>`));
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
  setSession(req, res, { ...req.session, oauthState: state });
  res.redirect(tiktok.authorizeUrl(state));
});

core.get('/auth/tiktok/callback', requireUser, async (req, res) => {
  const { code, state, error, error_description: desc } = req.query;
  if (error) return res.redirect(`/connect?err=${encodeURIComponent(`TikTok: ${desc || error}`)}`);
  if (!state || state !== req.session.oauthState) return res.redirect('/connect?err=Invalid OAuth state. Try again.');
  setSession(req, res, { uid: req.session.uid, via: req.session.via, sv: req.session.sv });
  try {
    const a = await tiktok.exchangeCode(String(code), { userId: req.user.id });
    res.redirect(`/connect?ok=${encodeURIComponent(`${accounts.label(a)} connected`)}`);
  } catch (e) { res.redirect(`/connect?err=${encodeURIComponent(e.message)}`); }
});
