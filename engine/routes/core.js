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
import { contentFlow, flowNext, goalOf, needsYou, POST_QUEUE, NUMBERS_PAGE } from '../lib/next.js';
import * as numbers from '../lib/account-numbers.js';
import { accountsToday } from '../lib/ideas.js';
import { lensPicks, fanInner, focusInner } from './radar.js';
import { vetoInner } from './brand.js';
import * as bento from '../lib/bento.js';
import { esc } from '../lib/bento.js';
import { charts, dayLabel } from '../lib/bento-charts.js';
import { KIT_SPACES, spaceName, spaceQuestion } from '../lib/space-kit.js';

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

// ---------------------------------------------------------------- the hub (rebrand, 2 Nov 2026)
// Round 5's dashboard as Dumitru approved it on 1 Nov, with the alive parts he kept (the right side of round15/cards7.html),
// drawn by lib/bento.js with real data: Today (the next step and five counts), Make (the flow, what needs you, one
// proposal, the team, the vetoes), Measure (the chart gallery), Listen (Radar), Spaces. Every number is read from the list
// its link opens (lib/next.js contentFlow), so a count and its page agree; nothing is a placeholder. Dumitru's and
// Alina's differ where the app does: the spend and the proposals' yes are his.
const fmt = n => Number(n).toLocaleString('en-GB');
const dateLine = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const EVENING = 21;   // the numbers are typed at 21:00 (PLAN-CONTURI; review of B, #11: one evening time)

// The sprint tests are off the hub's path (6 Oct 2026; the menu moves them to the account menu): one quiet row for
// Dumitru, "Tests · 5 of 14", from this checklist.
function sprintChecks() {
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

const n0 = (sql, ...a) => { try { return Number(one(sql, ...a)?.n || 0); } catch { return 0; } };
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

// The flow's five steps, and which one a next step belongs to (by where it sends you)
const STEPS = [['listen', 'Listen', '/radar'], ['adapt', 'Adapt', '/radar#adapt'], ['make', 'Make', '/ideas'], ['post', 'Post', POST_QUEUE], ['measure', 'Measure', NUMBERS_PAGE]];
const stepOf = href => (href === NUMBERS_PAGE || /^\/(downloads|to-post\/tonight)/.test(href) ? 4 : href.startsWith(POST_QUEUE) ? 3 : /^\/radar/.test(href) ? 1 : 2);

core.get('/', requireUser, async (req, res) => {
  const admin = req.user.role === 'admin';
  const now = new Date();
  const f = await contentFlow();
  const step = flowNext(f, admin);
  const goal = await goalOf({ now });
  const st = scheduler.status();
  // The day on each account (posts today against its pace): the evening's numbers are due when one is not typed yet.
  const days = accountsToday(req.user.id).filter(r => r.target);
  const typed = days.length && days.every(r => numbers.get(r.account.id, today(now)));
  const evening = now.getHours() >= EVENING && days.length > 0 && !typed;
  const pull = st.lastPullError ? { error: st.lastPullError, at: st.lastPull ? st.lastPull.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null } : null;
  // When the next step is already the numbers (posts about 24 h old), the evening's row would send to the same page.
  const rows = needsYou(f, { admin, pull, evening: evening && step.href !== NUMBERS_PAGE });
  const D = bento.data(now), C = charts(D);
  const at = stepOf(step.href);
  Object.assign(D, { steps: { names: STEPS.map(x => x[1]), at }, goal: { total: goal.total, target: goal.target },
    funnel: [['Ideas', D.units.idea || 0], ['Scripted', D.units.scripted || 0], ['Made', D.units.made || 0], ['Posted', D.units.posted || 0]] });
  // what waits at each step of the flow (the same lists the links open)
  const waits = [D.savesWeek ? 0 : 1, f.toAdapt.length, f.toMake.length + f.drafts.list.length, f.ready.length, D.measured ? 0 : f.posted];
  const stepWords = [
    `${D.savesWeek} saved this week`,
    f.toAdapt.length ? `${f.toAdapt.length} to adapt` : 'nothing to adapt',
    `${f.toMake.length} to make${f.drafts.list.length ? `, ${f.drafts.list.length} to approve` : ''}`,
    `${f.ready.length} ready to post`,
    D.measured ? `${D.measured} measured` : 'nothing measured yet',
  ];
  const lvl = l => D.levels[l] || 0, batches = Object.values(D.levels).reduce((x, y) => x + y, 0);
  const carry = D.accounts.filter(a => a.batches), none = D.accounts.filter(a => !a.batches);
  const insight = !D.accounts.length ? 'No account yet. Add one in Atlas to plan batches on it.'
    : !carry.length ? 'No batch is planned on any account yet.'
    : `${carry.map(a => a.name).join(' and ')} ${carry.length === 1 ? 'carries' : 'carry'} every batch.${none.length ? ` ${none.map(a => a.name.replace(/ \(.*\)/, '')).join(' and ')} ${none.length === 1 ? 'has' : 'have'} none yet.` : ''}`;
  const { fanned, picked } = lensPicks();
  const tests = admin ? sprintChecks() : null;
  const T = bento.T;

  const today_ = [
    T.hero({ big: esc(step.label), status: esc(`${f.ready.length} ready · ${f.posted} posted`), p: at / 4, toLabel: 'next',
      action: `<a class="b-pill solid sm" href="${esc(step.href)}">${esc(step.button)}</a>`, line: esc(step.why) }),
    T.kpis([['Ready to post', f.ready.length, '', POST_QUEUE], ['Posted', f.posted, D.postedWeek ? `+${D.postedWeek}` : '', `${POST_QUEUE}#posted`], ['To adapt', f.toAdapt.length, D.savesWeek ? `+${D.savesWeek}` : '', '/radar#adapt'],
      ['To make', f.toMake.length, '', f.toMake[0]?.href || '/ideas'], [`${admin ? 'To approve' : 'With Dumitru'}${f.drafts.list.length ? ` · $${f.drafts.usd.toFixed(2)}` : ''}`, f.drafts.list.length, '', '/productions#ready']],
    f.ready.length ? 'Made and checked, in posting order. Downloads come from posts.' : 'Nothing is ready yet. What is made and checked lands here, in posting order.'),
  ];
  const make = [
    T.flow('The content flow', `${waits.filter(Boolean).length} of 5 steps have work`, STEPS.map(([g, name, href], i) => [g, name, stepWords[i], i === at ? 'now' : waits[i] ? '' : 'done', i === 2 ? (f.toMake[0]?.href || href) : href])),
    T.checklist('Needs you', rows.length ? `${rows.length} ${rows.length === 1 ? 'thing waits' : 'things wait'} for you. The first one first.` : 'Nothing needs you. Everything is on its way.',
      [...(rows.length ? rows.map((x, i) => [esc(x.name), i ? '' : 'now', esc(x.href), esc([x.chip, x.what && `${x.what[0].toUpperCase()}${x.what.slice(1)}.`, x.why, x.code].filter(Boolean).join(' · '))]) : [['Nothing waits', 'done', '/']]),
        // the sprint tests, off the path: one quiet row for Dumitru
        ...(tests ? [[`Tests · ${tests.filter(x => x[1]).length} of ${tests.length}`, tests.every(x => x[1]) ? 'done' : '', '/sprints']] : [])], 'attention'),
    T.deck(D, admin),
    T.people(D.people, 'span8'),
    D.measured ? '' : T.empty('Measurement', 'Vetto only learns from what is measured.', 'Nothing measured yet', 'Add numbers', NUMBERS_PAGE),
    bento.card('Vetoes', 'What you vetoed', 'Every no, kept as taste', String(vetoInner(admin)), `${D.measured ? 'span8' : 'span4'} al-pile b5-vetoes`),
  ];
  const goalSub = goal.over ? 'The goal is over' : `${fmt(goal.target)} ${goal.unit || 'downloads'} by ${new Date(`${goal.until}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
  const since = D.days.length ? `Since ${dayLabel(D.days[0][0])}` : 'The last 30 days';
  const measure = [
    T.numbers(D.measured, D.measured ? 'Measured posts teach Vetto' : 'Sleeping until the next measurement'),
    T.gc(C, 'line', 'Saves added up', since, 'span6'),
    T.gc(C, 'bullet', 'Accounts this week', 'Posted against target', 'span6'),
    T.gc(C, 'lolli', 'Saves per day', since, 'span4'),
    T.gc(C, 'waffle', 'Saves on the shelf', 'Of all saved', 'span4'),
    T.gc(C, 'ticks', 'The content flow', 'Where the next step is', 'span4'),
    T.gc(C, 'funnel', 'From idea to posted', 'Where units stop', 'span6'),
    T.gc(C, 'spark', 'Saves', since, 'span6'),
    T.gc(C, 'cal', now.toLocaleDateString('en-GB', { month: 'long' }), 'Saves per day', 'span4'),
    T.gc(C, 'split', 'Topics in the saves', 'By count', 'span4'),
    T.gc(C, 'gauge', 'The goal', goalSub, 'span4'),
    T.insight(esc(insight), [['Ideas', D.units.idea || 0], ['Scripted', D.units.scripted || 0], ['Posted', D.units.posted || 0]]),
    T.gc(C, 'dumb', 'Posted and target', 'This week', 'span4'),
    T.gc(C, 'steps', 'The content flow', 'Where it stands', 'span4'),
  ];
  const listen = [
    T.pulse([['Radar', D.lastSave && D.lastSave >= today(new Date(now.getTime() - 2 * 864e5)) ? 'listening' : 'quiet', 'cream', 'wave', D.lastSave ? `last save ${dayLabel(D.lastSave)}` : 'no save yet', '/radar'],
      ['Studio', D.running ? 'making' : 'resting', 'solid', 'blob', D.running ? `${D.running} in work` : `${f.toMake.length} to make`, '/productions'],
      ['Numbers', D.measured ? 'awake' : 'sleeping', 'deep', 'bar', D.measured ? `${D.measured} measured` : 'wakes at the first number', NUMBERS_PAGE]]),
    T.calendar(D.thumbs),
    T.chips(D.topics),
    T.table(D.recentProds),
    fanned.length ? bento.card('Saves', 'Latest saves', 'From Radar', `<div class="al-stage">${fanInner(fanned)}</div>`, 'span8 al-saves') : '',
    picked ? bento.card('In focus', 'In focus', 'Today’s pick from Radar', `<div class="al-stage">${focusInner(picked)}</div>`, 'span4 al-focus') : '',
  ];
  res.send(page(req, 'Hub', html`<div class="bento surf-glass marks-ink space-atlas" data-kit="hub">
    ${bento.assets()}${bento.defs()}
    ${flash(req)}
    <section class="head"><div class="ht-l"><span class="mlabel">vetto · Hub · ${dateLine(now)}</span><h1 data-b5="title">Hub</h1></div>
      <div class="line"><b>Hi, ${req.user.name}.</b><br>Everything in one place: what moved, what needs you, where to go.</div></section>
    ${raw(bento.section('today', 'Today', 'What moved, and the one thing to do next.', today_.join('')))}
    ${raw(bento.section('make', 'Make', 'What needs you, and what is on its way.', make.join('')))}
    ${raw(bento.section('measure', 'Measure', 'What the numbers say, in the chart gallery’s structures.', measure.join('')))}
    ${raw(bento.section('listen', 'Listen', 'What you save, and how it sounds.', listen.join('')))}
    ${raw(bento.section('spaces', 'Spaces', 'Where to go from here. Each one answers one question.', T.doors(doors(), 'hub')))}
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
