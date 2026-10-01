import { Router } from 'express';
import crypto from 'node:crypto';
import { config, modes, redirectUri } from '../lib/config.js';
import { one, all } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime, statusLabel } from '../lib/html.js';
import { checkPassword, setSession, clearSession, requireUser } from '../lib/auth.js';
import * as tiktok from '../lib/tiktok.js';
import { loginGuard } from '../lib/ratelimit.js';
import * as scheduler from '../lib/scheduler.js';
import { toolStatus } from '../lib/videopack.js';
import * as kb from '../lib/knowledge.js';

const guard = loginGuard();

export const core = Router();

// ---------------------------------------------------------------- login
core.get('/login', (req, res) => {
  const users = all('SELECT id, name, role FROM users ORDER BY id');
  const noPass = !config.appPassword;
  res.send(page(req, 'Log in', html`
    <section class="card narrow">
      <h1>FeedMe Engine</h1>
      ${noPass ? html`<div class="flash bad">Set <code>APP_PASSWORD</code> in the <code>.env</code> file and restart the app.</div>` : ''}
      ${flash(req)}
      <form method="post" action="/login" class="stack">
        <label>Who are you
          <select name="uid">${users.map(u => html`<option value="${u.id}">${u.name}${u.role === 'admin' ? ' (brand)' : ''}</option>`)}</select>
        </label>
        <label>App password <input type="password" name="password" autocomplete="current-password" required></label>
        <input type="hidden" name="next" value="${req.query.next || '/'}">
        <button class="primary">Log in</button>
      </form>
    </section>`, { bare: true }));
});

core.post('/login', (req, res) => {
  if (guard.blocked(req)) return res.redirect('/login?err=Too many wrong passwords. Wait 15 minutes.');
  const user = one('SELECT * FROM users WHERE id = ?', Number(req.body.uid));
  if (!user || !checkPassword(req.body.password || '')) { guard.fail(req); return res.redirect('/login?err=Wrong password'); }
  guard.clear(req);
  setSession(req, res, { uid: user.id });
  const next = String(req.body.next || '/');
  res.redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/');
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
    ['Rulebook has no "to fill" fields', c(`SELECT COUNT(*) n FROM brand_rules WHERE status = 'to fill'`) === 0, '/brand'],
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

core.get('/', requireUser, (req, res) => {
  const steps = checklist();
  const done = steps.filter(s => s[1]).length;
  const next = steps.find(s => !s[1]);
  const sprint = one('SELECT * FROM sprints ORDER BY id DESC LIMIT 1');
  const counts = {
    radar: one('SELECT COUNT(*) n FROM radar_items').n,
    concepts: one('SELECT COUNT(*) n FROM concepts').n,
    gate1: one(`SELECT COUNT(*) n FROM concepts c JOIN sprints s ON s.id = c.sprint_id WHERE c.status = 'proposed' AND s.status != 'closed'`).n,
  };
  res.send(page(req, 'Home', html`
    ${flash(req)}
    ${pageHead({ title: `Hi, ${req.user.name}.`, lead: sprint ? html`Sprint ${sprint.number}: "${sprint.core_message}" · ${statusLabel(sprint.status)}` : 'No sprint yet.' })}
    <section class="card next ${next ? '' : 'done'}">
      ${next ? html`<div><span class="eyebrow">Next step · ${done + 1} of ${steps.length}</span><h2>${next[0]}</h2></div><a class="button primary" href="${next[2]}">Go there →</a>`
      : html`<div><span class="eyebrow">${done} of ${steps.length} steps</span><h2>The whole flow has run.</h2><p class="muted">You can connect the FeedMe account.</p></div>`}
    </section>
    <div class="stats">
      <a class="stat" href="/radar"><b>${counts.radar}</b><span>in the Radar</span></a>
      <a class="stat" href="/gates"><b>${counts.gate1}</b><span>waiting for Gate 1</span></a>
      <a class="stat" href="/sprints"><b>${counts.concepts}</b><span>concepts</span></a>
    </div>
    <div class="grid2">
    <section class="card">
      <div class="card-head"><h2>The test flow, end to end</h2><span class="muted">${done} / ${steps.length}</span></div>
      <div class="bar"><i style="${raw(`width:${Math.round(done / steps.length * 100)}%`)}"></i></div>
      <ol class="checklist">${steps.map(([label, ok, href]) => html`<li class="${ok ? 'ok' : ''}"><a href="${href}">${label}</a></li>`)}</ol>
    </section>
    ${(() => {
      const st = scheduler.status();
      const t = toolStatus();
      const when = d => (d ? d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet');
      return html`<section class="card"><div class="card-head"><h2>Running by itself</h2></div><ul class="jobs">
        <li>TikTok metrics for live sprints: every 6 hours · last ${when(st.lastPull)}${st.lastPullError ? html` · <span class="bad-text">${st.lastPullError}</span>` : ''}</li>
        <li>Tension grouping: Mondays from 08:00, when there are 3+ new saves · next ${when(st.nextTensions)}</li>
        <li>Database backup: daily, last 14 kept · last ${st.lastBackup || 'not yet'}</li>
        ${(() => { const k = kb.status(); return html`<li>Knowledge base from GitHub: every 6 hours · ${k.counts.zettel || 0} notes · last ${k.lastSync ? localTime(k.lastSync) : 'not yet'}${k.error ? html` · <span class="bad-text">${k.error}</span>` : ''}</li>`; })()}
        <li>Video research on new saves: ${t.enabled ? `on${t.transcribe ? ', with transcript' : ''}` : 'off (tools missing)'}</li>
      </ul></section>`;
    })()}
    </div>`));
});

// ---------------------------------------------------------------- TikTok connection
core.get('/connect', requireUser, (req, res) => {
  const a = tiktok.account();
  const wrongHost = req.get('host') !== new URL(config.baseUrl).host;
  res.send(page(req, 'TikTok', html`
    ${flash(req)}
    ${wrongHost && modes.tiktok === 'real' ? html`<div class="flash bad">Open the app at <a href="${config.baseUrl}/connect">${config.baseUrl}</a>, not at the current address. Otherwise the app will not recognise you when TikTok sends you back.</div>` : ''}
    ${pageHead({ title: 'TikTok account', lead: 'The account the Engine reads videos from and sends drafts to.' })}
    <section class="card">
      ${a ? html`<div class="row account">${a.avatar_url ? html`<img src="${a.avatar_url}" alt="" class="avatar" referrerpolicy="no-referrer">` : ''}
        <p>Connected: <b>${a.display_name || a.open_id}</b> · mode <b>${a.mode}</b> · scope: <code>${a.scope}</code></p></div>
        <div class="row">
          <form method="post" action="/connect/test"><button>Test: read my latest videos</button></form>
          <form method="post" action="/connect/disconnect"><button class="danger">Disconnect</button></form>
        </div>`
      : html`<p>No account connected.</p>`}
      <div class="row">
        ${modes.tiktok === 'real'
          ? html`<a class="button ${a ? '' : 'primary'}" href="/auth/tiktok/start">${a ? 'Reconnect with TikTok' : 'Connect with TikTok'}</a>`
          : html`<p class="muted"><code>TIKTOK_CLIENT_KEY</code> and <code>TIKTOK_CLIENT_SECRET</code> are missing from <code>.env</code>, so the real connection is not available.</p>`}
        ${a?.mode === 'real' ? '' : html`<form method="post" action="/connect/demo"><button>Connect a demo account</button></form>`}
      </div>
    </section>
    <section class="card prose">
      <h2>What you need in TikTok for Developers</h2>
      <ol>
        <li>Create an app and add the products <b>Login Kit</b> (Web), <b>Display API</b> and <b>Content Posting API</b>.</li>
        <li>Redirect URI: <code>${redirectUri()}</code> (it must start with https; see the README).</li>
        <li>Terms of Service: <code>${config.baseUrl}/legal/terms</code> · Privacy Policy: <code>${config.baseUrl}/legal/privacy</code></li>
        <li>Scopes: <code>${config.tiktok.scopes}</code></li>
        <li>In the Sandbox, add your personal account as a target user, then press "Connect with TikTok".</li>
      </ol>
      <p class="muted">Demo mode simulates the same calls (video list, draft, status), so you can test the flow before any approval.</p>
    </section>`));
});

core.post('/connect/demo', requireUser, (req, res) => { tiktok.connectDemo(); res.redirect('/connect?ok=Demo account connected'); });

core.post('/connect/disconnect', requireUser, async (req, res) => {
  await tiktok.disconnect();
  res.redirect('/connect?ok=Disconnected. The tokens were deleted.');
});

core.post('/connect/test', requireUser, async (req, res) => {
  try {
    const vids = await tiktok.listVideos();
    const names = vids.slice(0, 3).map(v => `${(v.title || v.video_description || v.id).slice(0, 40)} (${v.view_count ?? '?'} views)`).join(' · ');
    res.redirect(`/connect?ok=${encodeURIComponent(`Read ${vids.length} videos. ${names}`)}`);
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
  setSession(req, res, { uid: req.session.uid });
  try {
    await tiktok.exchangeCode(String(code));
    res.redirect('/connect?ok=TikTok account connected');
  } catch (e) { res.redirect(`/connect?err=${encodeURIComponent(e.message)}`); }
});
