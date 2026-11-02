import { Router } from 'express';
import crypto from 'node:crypto';
import { config, modes, redirectUri } from '../lib/config.js';
import { one, all, today } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime, tabs, ATLAS_TABS } from '../lib/html.js';
import { verifyLogin, sessionFor, sharedPasswordOn, setSession, clearSession, requireUser } from '../lib/auth.js';
import * as tiktok from '../lib/tiktok.js';
import * as accounts from '../lib/tiktok-accounts.js';
import { loginGuard } from '../lib/ratelimit.js';
import * as scheduler from '../lib/scheduler.js';
import { contentFlow, flowNext, goalOf, needsYou, daysText, POST_QUEUE, NUMBERS_PAGE } from '../lib/next.js';
import * as posted from '../lib/posted.js';
import * as numbers from '../lib/account-numbers.js';
import { accountsToday, mediaOf } from '../lib/ideas.js';
import { ideasCss, icon, pieceView } from './ideas.js';
import { lensBlocks } from './radar.js';
import { KIT_SPACES, spaceHead, spaceHero, figures, spaceAction, spaceName, spaceQuestion } from '../lib/space-kit.js';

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
  // the opening logo plays once on the hub after this (public/fx/portal.js); ten minutes, then it is gone
  res.cookie('vetto_hello', '1', { path: '/', maxAge: 10 * 60 * 1000, sameSite: 'lax', secure: req.secure });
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

const usd = x => `$${Number(x || 0).toFixed(2)}`;
// The sprint tests are off Now's path (6 Oct 2026; the menu moves them to the account menu): one quiet line for Dumitru,
// "Tests · 5 of 14", from this checklist.

// ---------------------------------------------------------------- Now (was Home; Option B, 8 Oct 2026)
// One next step (a single primary button), the day on each account, what needs a person (one action per row), the
// month's target from today, and where the work is. Different for Dumitru and Alina: the spend, the pictures' yes and
// the footage to edit are his; the plan cards and the footage to film show for both. Every number is read from the
// list its link opens (lib/next.js contentFlow), so a count and its page agree; nothing is a placeholder.
const fmt = n => Number(n).toLocaleString('en-GB');
const dayOf = ms => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const dateLine = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const EVENING = 21;   // the numbers are typed at 21:00 (PLAN-CONTURI; review of B, #11: one evening time)

function goalCard(g) {
  if (g.over) return '';
  const pct = x => `${Math.max(0, Math.min(100, Math.round(x * 1000) / 10))}%`;
  const from = new Date(`${g.from}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return html`<section class="card fb-goal" aria-labelledby="h-goal">
    <div class="top"><h2 id="h-goal">${g.label}</h2><button class="fb-i" type="button" popovertarget="tip-goal" aria-label="About this number">i</button></div>
    <p class="fig"><b>${fmt(g.total)}</b><span class="fb-muted">of ${fmt(g.target)}</span></p>
    <div class="fb-meter" role="img" aria-label="${fmt(g.total)} of ${fmt(g.target)} ${g.unit}.${g.pace > 0 ? ` Where we should be today: ${pct(g.pace)}.` : ''}"><i style="width:${pct(g.done)}"></i>${g.pace > 0 ? html`<span class="pace" style="left:${pct(g.pace)}" title="Where we should be today"></span>` : ''}</div>
    <p class="pace-line">${g.started ? '' : html`From ${from} · `}<b>${g.daysLeft}</b> ${g.daysLeft === 1 ? 'day' : 'days'} left · <b>${fmt(g.perDay)}</b> a day</p>
    <div class="miss">${g.missing.length ? html`<span>Missing: ${daysText(g.missing)}</span><a class="button" href="/downloads">Add</a>`
      : html`<span>${g.todayIn ? 'Today is typed.' : `Today's number, from ${EVENING}:00`}</span><a class="button" href="/downloads">Add</a>`}</div>
  </section>
  <div popover id="tip-goal" class="fb-tip">${g.kind === 'vouchers' ? `Vouchers used, counted from ${from}` : `Counted from ${from}`}, from the numbers typed on Downloads. The line marks where we should be today.</div>`;
}

// ---------------------------------------------------------------- the hub (rebrand: round 5's dashboard, real data)
// Measure: saves per day (radar_items) as hatched bars, and the days a post went out (manual_posts) as dots under them.
const n0 = (sql, ...a) => { try { return Number(one(sql, ...a)?.n || 0); } catch { return 0; } };
const perDay = (sql, days) => { const m = new Map(); try { for (const r of all(sql, days[0])) m.set(r.d, Number(r.n)); } catch { /* no table yet */ } return m; };
function weekChart(now) {
  const days = Array.from({ length: 14 }, (_, i) => new Date(now.getTime() - (13 - i) * 864e5).toISOString().slice(0, 10));
  const saves = perDay(`SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS n FROM radar_items WHERE substr(created_at, 1, 10) >= ? GROUP BY d`, days);
  const posts = perDay(`SELECT substr(posted_at, 1, 10) AS d, COUNT(*) AS n FROM manual_posts WHERE substr(posted_at, 1, 10) >= ? GROUP BY d`, days);
  const max = Math.max(1, ...days.map(d => saves.get(d) || 0)), top = days.reduce((a, d) => ((saves.get(d) || 0) > (saves.get(a) || 0) ? d : a), days[0]);
  const W = 1080, H = 180, bw = W / days.length, label = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const total = days.reduce((a, d) => a + (saves.get(d) || 0), 0), postDays = days.filter(d => posts.get(d)).length;
  return html`<div class="card hb-chart"><p class="hb-say"><b>${total}</b> saves · <b>${postDays}</b> ${postDays === 1 ? 'day' : 'days'} with a post</p>
    <svg viewBox="0 0 ${W} ${H + 40}" role="img" aria-label="Saves per day for the last 14 days, and the days a post went out">
      <defs><pattern id="hb-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" class="hb-hatch"/></pattern></defs>
      ${days.map((d, i) => { const v = saves.get(d) || 0, h = Math.round((v / max) * (H - 20)), x = i * bw + 4;
        return raw(`<rect class="hb-bar${d === top && v ? ' top' : ''}" x="${x}" y="${H - h}" width="${bw - 8}" height="${Math.max(h, v ? 2 : 0)}" rx="3"><title>${label(d)}: ${v} saves</title></rect>`
          + `<circle class="hb-post${posts.get(d) ? ' on' : ''}" cx="${x + (bw - 8) / 2}" cy="${H + 12}" r="4"><title>${label(d)}: ${posts.get(d) || 0} posts</title></circle>`
          + (i % 3 === 0 || i === 13 ? `<text class="hb-day" x="${x + (bw - 8) / 2}" y="${H + 34}" text-anchor="middle">${label(d)}</text>` : '')); })}
      <line class="hb-base" x1="0" y1="${H}" x2="${W}" y2="${H}"/>
    </svg></div>`;
}
// Spaces: one door each, with one live number from its own tables
function doors() {
  const week = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const lines = {
    core: `${n0('SELECT COUNT(*) AS n FROM brand_rules')} rules in the brain`,
    lens: `${n0('SELECT COUNT(*) AS n FROM radar_items WHERE substr(created_at, 1, 10) >= ?', week)} saves this week`,
    studio: `${n0(`SELECT COUNT(*) AS n FROM board_units WHERE status != 'posted'`)} units on the boards`,
    signal: `${n0('SELECT COUNT(DISTINCT production_id) AS n FROM metric_snapshots')} posts measured`,
    stage: `${n0('SELECT COUNT(*) AS n FROM campaigns WHERE archived_at IS NULL')} campaigns`,
    atlas: `${n0('SELECT COUNT(*) AS n FROM social_accounts WHERE archived_at IS NULL')} accounts`,
  };
  return KIT_SPACES.map(space => ({ space, name: spaceName(space), q: spaceQuestion(space), line: lines[space], href: `/${space}` }));
}

core.get('/', requireUser, async (req, res) => {
  const admin = req.user.role === 'admin';
  const now = new Date();
  const f = await contentFlow();
  const step = flowNext(f, admin);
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
    [f.drafts.list.length, `${admin ? 'to approve' : 'with Dumitru'}${f.drafts.list.length ? ` · ${usd(f.drafts.usd)}` : ''}`, '/productions#ready'],
    [f.ready.length, 'ready to post', POST_QUEUE],
    [f.posted, 'posted', `${POST_QUEUE}#posted`],
  ];
  const tests = admin ? checklist() : null;
  res.send(page(req, 'Hub', html`${ideasCss()}<div class="fb fb-now hb">
    ${flash(req)}
    ${spaceHead({ space: 'hub', label: dateLine(now), title: `Hi, ${req.user.name}.`, line: 'Everything in one place: what moved, what needs you, where to go.' })}

    <section class="hb-sec" aria-labelledby="h-today">
      <header class="hb-sec-h"><h2 id="h-today">Today</h2><p>What moved, and the one thing to do next.</p></header>
      <div class="hb-grid">
        ${spaceHero({ space: 'hub', id: 'h-next', eyebrow: 'Next', title: step.label, line: step.why, action: spaceAction('hub', step.button, step.href) })}
        ${(() => { const g = goalCard(goal); return g ? html`<div class="hb-side">${g}</div>` : ''; })()}
        ${figures('hub', [[String(f.ready.length), 'ready to post', f.ready.length ? 'in posting order' : ''], [String(f.posted), 'posted'], [String(f.toAdapt.length), 'saves to adapt'],
          [String(f.drafts.list.length), admin ? 'to approve' : 'with Dumitru', f.drafts.list.length ? usd(f.drafts.usd) : '']])}
        ${f.ready.length && step.href === POST_QUEUE ? html`<div class="card hb-wide fb-now-next"><div class="fb-strip" aria-label="The ready pieces, first ${strip.length} of ${f.ready.length}">
          ${strip.map(x => pieceView(x, { small: true, id: false }))}${more > 0 ? html`<span class="more" aria-label="and ${more} more">+${more}</span>` : ''}</div>
          ${days.length ? html`<dl class="fb-today" aria-label="Posted today, per account">${days.map(r => html`<div><dt>${r.account.name}</dt>
            <dd class="${r.today < r.target ? '' : 'done'}"><b>${r.today}</b> of ${r.target} posted today</dd></div>`)}</dl>` : ''}</div>` : ''}
      </div>
    </section>

    <section class="hb-sec" aria-labelledby="h-you">
      <header class="hb-sec-h"><h2 id="h-you">Make</h2><p>What needs you, and what is on its way.</p></header>
      <div class="hb-grid">
        <div class="hb-main" id="attention">
          <div class="fb-sec-head"><h3>Needs you${rows.length ? html` <span class="fb-count">${rows.length}</span>` : ''}</h3></div>
          ${rows.length ? html`<ul class="card fb-list">${rows.map(x => html`<li>
            <span class="fb-glyph ${x.tone}">${icon(x.glyph)}</span>
            <div style="min-width:0"><div class="t"><b class="fb-clip" title="${x.name}">${x.name}</b><span class="pill ${x.tone}">${x.chip}</span></div>
              <p class="d fb-clip2" title="${x.why}">${x.what ? `${x.what[0].toUpperCase()}${x.what.slice(1)}. ` : ''}${x.why}${x.at ? html` <span class="when">· ${dayOf(x.at)}</span>` : ''}</p>
              ${x.code ? html`<details><summary>Details</summary><code>${x.code}</code></details>` : ''}</div>
            <a class="button" href="${x.href}">${x.button}</a></li>`)}</ul>`
          : html`<div class="card fb-ok" role="status"><span class="fb-glyph">${icon('check')}</span><p>Nothing needs you.</p></div>`}
        </div>
        <div class="hb-side">
          <div class="fb-sec-head"><h3 id="h-flow">In progress</h3></div>
          <ol class="card fb-pipe">${pipe.map(([n, label, href]) => html`<li class="${n ? '' : 'zero'}"><a href="${href}"><b>${n}</b><span>${label}</span>${icon('chev', true)}</a></li>`)}</ol>
          ${tests ? html`<p class="fb-quiet-link"><a href="/sprints">Tests · ${tests.filter(s => s[1]).length} of ${tests.length}</a></p>` : ''}
        </div>
      </div>
    </section>

    <section class="hb-sec" aria-labelledby="h-measure">
      <header class="hb-sec-h"><h2 id="h-measure">Measure</h2><p>The last 14 days: what the team saved, and the days something went out.</p></header>
      ${weekChart(now)}
    </section>

    ${(() => { const l = lensBlocks(); return l ? html`<section class="hb-sec" aria-labelledby="h-listen">
      <header class="hb-sec-h"><h2 id="h-listen">Listen</h2><p>From Radar: the newest saves, and the one worth your eye today.</p></header>${l}</section>` : ''; })()}

    <section class="hb-sec" aria-labelledby="h-spaces">
      <header class="hb-sec-h"><h2 id="h-spaces">Spaces</h2><p>Where to go from here. Each one answers one question.</p></header>
      <div class="hb-doors">${doors().map(d => html`<a class="hb-door" data-space="${d.space}" href="${d.href}">
        <img src="/static/brand/spaces/${d.space}.svg" alt="" width="48" height="48"><span><b>${d.name}</b><small>${d.q}</small></span><em>${d.line}</em></a>`)}</div>
    </section>
  </div>`));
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

// A short address for each space (rebrand stage 3, 2 Nov 2026): it opens the space's first page. No old address changed.
const SPACE_HOME = { core: '/brand', lens: '/radar', studio: '/units', signal: '/to-post/posted', stage: '/campaigns', atlas: '/to-post/accounts' };
for (const [space, home] of Object.entries(SPACE_HOME)) core.get(`/${space}`, (req, res) => res.redirect(302, home));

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
