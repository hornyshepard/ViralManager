// The marketing skills' pages (4 Nov 2026, PR 190's skills in the app). Each sits in the space whose question it answers:
//   Stage → Store page   /stage/store       the App Store page read (free) and audited by the aso skill (one Claude call)
//   Signal → Experiments → Boost tests  /experiments/boost-tests  the ab-testing skill as arithmetic: a plan, its read
//                        point, the readings (free). Was Stage → Boost tests at /stage/tests, which sends here (M13, 9 Dec 2026).
//   Studio → Hooks       /studio/hooks      the ad-creative skill's hook matrix (one Claude call)
//   Signal → Diagnosis   /signal/diagnosis  the same post on two accounts minutes apart (free)
// A Claude call shows its rough cost on the button and keeps the real cost after. Keep and Veto are per item; a veto goes
// to the taste log. Nothing here changes the App Store, posts, or starts a boost: a person does, after a yes.
import { Router } from 'express';
import { html, raw, page, pageHead, flash, working, localTime, errorText, options, notFound } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { modes } from '../lib/config.js';
import { all } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { money } from '../lib/market.js';
import { limit } from '../lib/ratelimit.js';
import { spawn } from '../lib/jobs.js';
import * as store from '../lib/store-page.js';
import * as boost from '../lib/boost-tests.js';
import * as hooks from '../lib/hooks.js';
import * as diagnosis from '../lib/diagnosis.js';
import { STORE_PARTS, STORE_FIELDS } from '../lib/prompts/marketing.js';

export const marketingRouter = Router();
const callLimit = limit({ name: 'marketing-skills', max: 20, windowMs: 60 * 60 * 1000, message: 'Too many audits and matrices this hour. Try again later.' });
const back = (res, to, kind, text) => res.redirect(`${to}?${kind}=${encodeURIComponent(text)}`);
const usd = n => `${Number(n || 0).toFixed(2)} USD`;
const cost = estimate => (modes.claude === 'demo' ? 'free in demo mode' : `about ${usd(estimate)}`);
// 0.0146 → 1.46%, 0.5 → 50%: trailing zeros go only after a decimal point
const pct = (f, d = 2) => `${(Number(f) * 100).toFixed(d).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')}%`;
const n = x => (x === null || x === undefined ? '–' : Number(x).toLocaleString('en-GB'));
const spent = (row) => (row.mode === 'demo' ? 'Demo answer, free.' : `Cost ${usd(row.cost_usd)}.`);
const keepVeto = (action, fields, chosen) => html`<form method="post" action="${action}" class="cg-inline">
  ${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
  <button name="verdict" value="veto" class="button small" ${chosen === 'veto' ? raw('aria-pressed="true"') : ''}>${chosen === 'veto' ? 'Vetoed · undo' : 'Veto'}</button>
  <button name="verdict" value="keep" class="button small ${chosen === 'keep' ? '' : 'primary'}" ${chosen === 'keep' ? raw('aria-pressed="true"') : ''}>${chosen === 'keep' ? 'Kept · undo' : 'Keep'}</button>
</form>`;

// ---------------------------------------------------------------- Stage → Store page
// The store page only for a brand whose kit has one (store-page.js storeOf).
const storeOn = (req, res, next) => (store.storeOf() ? next() : res.status(404).send(notFound(req)));

marketingRouter.get('/stage/store', requireUser, storeOn, (req, res) => {
  const r = store.lastRead(), a = store.lastAudit(), L = r?.data || {};
  const auditOfRead = a && r && a.read_id === r.id;
  const res2 = a?.result;
  const { name } = brandCtx().core;
  res.send(page(req, 'Store page', html`
    ${flash(req)}
    ${pageHead({ title: 'Store page', lead: `Every TikTok viewer who wants ${name} lands here before a download. Vetto reads the page and the aso skill proposes; a person changes the App Store.` })}
    <section class="card">
      <div class="card-head"><h2>The page as Apple shows it</h2>${r ? html`<span class="pill tint">Read ${localTime(r.read_at)}</span>` : html`<span class="pill">Not read yet</span>`}</div>
      ${r ? html`<div class="stats">
          <div class="stat"><b>${L.rating ?? '–'}</b><span>stars, from ${n(L.ratings)} ${L.ratings === 1 ? 'rating' : 'ratings'}</span></div>
          <div class="stat"><b>${L.screenshots}</b><span>screenshots · ${L.preview_video === null ? 'video unknown' : L.preview_video ? 'a preview video' : 'no preview video'}</span></div>
          <div class="stat"><b>${L.days_since_update ?? '–'}</b><span>days since version ${L.version}</span></div>
          <div class="stat"><b>${(L.languages || []).length}</b><span>${(L.languages || []).length === 1 ? 'language' : 'languages'}: ${(L.languages || []).join(', ') || '–'}</span></div>
        </div>
        <div class="table-wrap"><table class="tbl"><tbody>
          <tr><th scope="row">Title</th><td>${L.title} <span class="small muted">${[...String(L.title || '')].length} of 30</span></td></tr>
          <tr><th scope="row">Subtitle</th><td>${L.subtitle ?? 'not read'} ${L.subtitle ? html`<span class="small muted">${[...L.subtitle].length} of 30</span>` : ''}</td></tr>
          <tr><th scope="row">Category</th><td>${(L.genres || []).join(', ')}</td></tr>
          <tr><th scope="row">Store</th><td>${store.storeOf().country.toUpperCase()} · ${L.devices} · ${L.price || ''} · age ${L.age_rating} · iOS ${L.min_ios} or later</td></tr>
          <tr><th scope="row">Opening lines</th><td>${String(L.description || '').split('\n').filter(Boolean).slice(0, 2).join(' ')}</td></tr>
        </tbody></table></div>` : html`<p class="muted">Nothing read yet. Reading the page is free: Apple's public answer and the page itself, no key.</p>`}
      <div class="form-actions">
        <form method="post" action="/stage/store/read"><button class="${r ? 'button' : 'primary'}">Read it now · free</button></form>
        ${r && !(a?.status === 'pending' && auditOfRead) ? html`<form method="post" action="/stage/store/audit"><input type="hidden" name="read_id" value="${r.id}">
          <button class="primary">Audit it with the aso skill · ${cost(store.AUDIT_USD)}</button></form>` : ''}
      </div>
    </section>
    ${a?.status === 'pending' ? working({ label: 'The aso skill is reading the page', since: a.created_at, cost: store.AUDIT_USD }) : ''}
    ${a?.status === 'error' ? html`<div class="flash bad">${errorText(a.error)}</div>` : ''}
    ${a?.status === 'done' && res2 ? html`
      <section class="card">
        <div class="card-head"><h2>The audit</h2><span class="pill ${res2.total >= 70 ? 'ok' : res2.total >= 50 ? 'warn' : 'bad'}">${res2.total} of 100 · ${res2.grade}</span></div>
        <p class="small muted">Read of ${localTime(store.getRead(a.read_id)?.read_at)} · ${res2.tier} tier, scored ${res2.tier === 'challenger' ? 'strictly' : 'with the skill’s allowance for a known brand'} · ${spent(a)}${auditOfRead ? '' : ' · an older read: audit the new one when it matters.'}</p>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Part</th><th class="num">Weight</th><th class="num">Score</th><th>What the skill saw</th></tr></thead><tbody>
          ${STORE_PARTS.map(([k, label, w]) => html`<tr><td>${label}</td><td class="num">${w}%</td><td class="num">${res2.scores[k]}/10</td><td>${res2.saw[k]}</td></tr>`)}
        </tbody></table></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Proposed texts</h2><span class="small muted">Keep one and a person changes it in App Store Connect</span></div>
        ${res2.texts.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Field</th><th>Now → proposed</th><th class="num">Length</th><th></th></tr></thead><tbody>
          ${res2.texts.map(t => html`<tr><td>${STORE_FIELDS[t.field]}</td><td><s class="muted">${t.now || '(empty)'}</s> → <b>${t.next}</b><div class="small muted">${t.why}</div></td>
            <td class="num">${t.chars} of ${t.limit}</td><td>${keepVeto('/stage/store/choose', { audit_id: a.id, field: t.field }, a.choices[t.field])}</td></tr>`)}
        </tbody></table></div>` : html`<p class="muted">No text came within Apple's limits and the offer facts.</p>`}
      </section>
      <section class="card"><h2>Quick wins, bigger moves, blind spots</h2>
        ${res2.quick_wins.length ? html`<h3>Under an hour each</h3><ul>${res2.quick_wins.map(x => html`<li>${x}</li>`)}</ul>` : ''}
        ${res2.bigger.length ? html`<h3>Bigger</h3><ul>${res2.bigger.map(x => html`<li>${x}</li>`)}</ul>` : ''}
        ${res2.cannot_see.length ? html`<h3>What it cannot see</h3><ul>${res2.cannot_see.map(x => html`<li>${x}</li>`)}</ul>` : ''}
      </section>` : ''}
    ${!a && r ? html`<div class="empty"><p><b>No audit yet.</b></p><p>The audit scores the six parts the aso skill weighs and proposes texts within Apple's limits.</p></div>` : ''}`,
  { refresh: a?.status === 'pending' ? 4 : 0 }));
});

marketingRouter.post('/stage/store/read', requireUser, storeOn, async (req, res) => {
  try { await store.read(req.user.id); back(res, '/stage/store', 'ok', 'Read. The numbers are as Apple shows them now.'); }
  catch (e) { back(res, '/stage/store', 'err', e.message); }
});
marketingRouter.post('/stage/store/audit', requireUser, storeOn, callLimit, (req, res) => {
  try { const id = store.start(Number(req.body.read_id), req.user.id); spawn(store.audit(id)); res.redirect('/stage/store'); }
  catch (e) { back(res, '/stage/store', 'err', e.message); }
});
marketingRouter.post('/stage/store/choose', requireUser, storeOn, (req, res) => {
  const ok = store.choose(Number(req.body.audit_id), String(req.body.field || ''), String(req.body.verdict || ''), req.user.id);
  ok ? res.redirect('/stage/store') : back(res, '/stage/store', 'err', 'That text is not in the audit any more.');
});

// ---------------------------------------------------------------- Signal → Experiments → Boost tests
// One place for a test (M13, 9 Dec 2026): the boost tests sit under Experiments. The old address and its forms still work.
const BOOST = '/experiments/boost-tests';
const field = (name, label, value, step) => html`<label>${label} <input type="number" name="${name}" value="${value}" step="${step}" min="0" required></label>`;
function planFacts(p) {
  return html`<div class="stats">
    <div class="stat"><b>${n(p.need)}</b><span>impressions per version to see a ${pct(p.inputs.lift, 0)} lift</span></div>
    <div class="stat"><b>${n(p.readAt)}</b><span>the read point: read once, not earlier · again at ${n(p.readAgainAt)}</span></div>
    <div class="stat"><b>≥ ${pct(p.scaleAt)}</b><span>6-second views: scale, after a yes</span></div>
    <div class="stat"><b>≤ ${pct(p.killAt)}</b><span>6-second views: stop it</span></div>
  </div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Question</th><th>At this budget</th><th>What it would need</th></tr></thead><tbody>
    <tr><td>Did the hook hold people 6 seconds?</td><td><span class="pill ok">Yes</span></td><td>${n(p.need)} impressions per version: ${p.days} ${p.days === 1 ? 'day' : 'days'} at ${usd(p.inputs.daily)} a day, about ${usd(p.spendPerVersion)} per version</td></tr>
    <tr><td>Did it bring followers?</td><td><span class="pill ${p.follows.days <= 14 ? 'ok' : 'bad'}">${p.follows.days <= 14 ? 'Yes' : 'No'}</span></td><td>${n(p.follows.need)} impressions per version (${n(p.follows.days)} days); a week brings about ${p.follows.expected} follows</td></tr>
    <tr><td>Did it bring downloads?</td><td><span class="pill bad">No</span></td><td>A traffic ad with its own ct= link, and the TikTok SDK checked in the app</td></tr>
  </tbody></table></div>
  <p class="small muted">${p.inputs.posts} ${p.inputs.posts === 1 ? 'post' : 'posts'} read: about ${pct(p.falseWinner, 0)} chance that one looks like a winner by luck; the lines above already move out for it.</p>`;
}
marketingRouter.get('/stage/tests', requireUser, (req, res) => res.redirect(301, `${BOOST}${req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}`));
marketingRouter.get(BOOST, requireUser, (req, res) => {
  const tests = boost.list(), d = boost.DEFAULTS;
  res.send(page(req, 'Boost tests', html`
    ${flash(req)}
    ${pageHead({ back: ['/experiments', 'Experiments'], title: 'Boost tests', lead: 'One variable, a read point fixed before the money, and an honest list of what the budget cannot see. Free: the ab-testing skill as arithmetic. Vetto starts no boost.' })}
    <section class="card"><h2>Plan a test</h2>
      <form method="post" action="${BOOST}/new" class="grid-form">
        <label>Name <input name="name" maxlength="80" placeholder="Pain hook vs app-first hook"></label>
        <label>What changes, and only that <select name="variable">${options(boost.VARIABLES, boost.VARIABLES[0])}</select></label>
        <label class="span2">Hypothesis, so it can lose <input name="hypothesis" maxlength="300" placeholder="The pain hook keeps 50% more people for 6 seconds than the app-first hook"></label>
        ${field('baseline', 'Today’s 6-second view rate, %', d.baseline * 100, '0.01')}
        ${field('lift', 'The smallest lift worth seeing, %', d.lift * 100, '1')}
        ${field('cpm', 'Price per 1,000 impressions, USD', d.cpm, '0.01')}
        ${field('daily', 'Budget per version per day, USD', d.daily, '1')}
        ${field('posts', 'Posts read in this round', d.posts, '1')}
        ${field('followRate', 'Follows per impression, %', d.followRate * 100, '0.0001')}
        <p class="small muted span2">Filled from Ads Manager, 2–10 Oct: 1.2% 6-second views, 0.003% follows. A boost has its own price per 1,000: type yours. More posts read in one round means stricter lines.</p>
        <div class="form-actions span2"><button class="primary">Plan it · free</button></div>
      </form>
    </section>
    ${tests.map(t => html`<section class="card">
      <div class="card-head"><h2>${t.name}</h2><span class="pill ${t.status === 'scaled' ? 'ok' : t.status === 'killed' ? 'bad' : 'tint'}">${boost.STATUSES[t.status]}</span></div>
      <p class="small muted">Changes ${t.variable} · planned ${localTime(t.created_at)}${t.hypothesis ? html` · <b>${t.hypothesis}</b>` : ''}</p>
      ${planFacts(t.plan)}
      ${t.reads.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Version</th><th class="num">Impressions</th><th class="num">6-second views</th><th class="num">Rate</th><th>Verdict</th></tr></thead><tbody>
        ${t.reads.map(r => html`<tr><td>${r.label}</td><td class="num">${n(r.impressions)}</td><td class="num">${n(r.views_6s)}</td><td class="num">${r.impressions ? pct(r.views_6s / r.impressions) : '–'}</td>
          <td><span class="pill ${r.verdict === 'scale' ? 'ok' : r.verdict === 'kill' ? 'bad' : 'warn'}">${boost.VERDICTS[r.verdict]}</span></td></tr>`)}
      </tbody></table></div>` : ''}
      <form method="post" action="${BOOST}/${t.id}/read" class="grid-form">
        <label>Version <input name="label" maxlength="60" placeholder="A · pain hook" required></label>
        <label>Impressions <input type="number" name="impressions" min="0" step="1" required></label>
        <label>6-second views <input type="number" name="views6s" min="0" step="1" required></label>
        <div class="form-actions"><button class="button">Add the reading</button></div>
      </form>
      <form method="post" action="${BOOST}/${t.id}/status" class="cg-inline">
        <label class="small">Mark it <select name="status">${Object.entries(boost.STATUSES).map(([k, l]) => html`<option value="${k}" ${k === t.status ? raw('selected') : ''}>${l}</option>`)}</select></label><button class="button small">Save</button>
      </form>
    </section>`)}
    ${tests.length ? '' : html`<section class="card"><h2>With last month’s numbers</h2><p class="small muted">What the default inputs give, before anything is planned.</p>${planFacts(boost.plan(d))}</section>`}`));
});
marketingRouter.post(['/stage/tests', `${BOOST}/new`], requireUser, (req, res) => {
  const b = req.body, frac = k => Number(b[k]) / 100;
  boost.create({ name: b.name, variable: b.variable, hypothesis: b.hypothesis,
    inputs: { baseline: frac('baseline'), lift: frac('lift'), cpm: b.cpm, daily: b.daily, posts: b.posts, followRate: frac('followRate') } }, req.user.id);
  back(res, BOOST, 'ok', 'Planned. Start the boost in TikTok after a yes, then type the numbers here at the read point.');
});
marketingRouter.post(['/stage/tests/:id/read', `${BOOST}/:id/read`], requireUser, (req, res) => {
  try {
    const v = boost.read(Number(req.params.id), { label: req.body.label, impressions: req.body.impressions, views6s: req.body.views6s }, req.user.id);
    v ? back(res, BOOST, 'ok', boost.VERDICTS[v]) : back(res, BOOST, 'err', 'No such test.');
  } catch (e) { back(res, BOOST, 'err', e.message); }
});
marketingRouter.post(['/stage/tests/:id/status', `${BOOST}/:id/status`], requireUser, (req, res) => {
  boost.setStatus(Number(req.params.id), String(req.body.status || '')) ? res.redirect(BOOST) : back(res, BOOST, 'err', 'No such test or status.');
});

// ---------------------------------------------------------------- Studio → Hooks
function matrix(m, market) {
  const r = m.result;
  const at = (s, f) => r.cells.find(c => c.segment === s && c.format === f);
  return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Who</th>${r.formats.map(f => html`<th>${f.name}<div class="small muted">${f.how}</div></th>`)}</tr></thead><tbody>
    ${r.segments.map((s, si) => html`<tr><td><b>${s.name}</b><div class="small muted">${s.who}</div><div class="small">${s.motivation}</div><div class="small muted">${s.source}</div></td>
      ${r.formats.map((_, fi) => { const c = at(si, fi), key = hooks.cellKey(si, fi);
        return c ? html`<td><div class="small"><b>${key}</b>${c.voucher ? html` <span class="pill warn">Voucher test · ${money(c.voucher, market, { grouping: false })}</span>` : ''}</div>
          <div class="small muted">You see</div><div>${c.see}</div><div class="small muted">You hear</div><div><b>“${c.hear}”</b></div><div class="small muted">You read</div><div>${c.read}</div>
          <div class="small muted">Ad text · ${[...c.ad_text].length} of 80</div><div>${c.ad_text}</div>
          ${keepVeto('/studio/hooks/choose', { matrix_id: m.id, cell: key }, m.choices[key])}</td>` : html`<td class="muted">–</td>`; })}</tr>`)}
  </tbody></table></div>
  ${r.hypotheses.length ? html`<h3>Hypotheses that can lose</h3><ul>${r.hypotheses.map(h => html`<li>${h}</li>`)}</ul>` : ''}
  ${r.note ? html`<p class="small muted">${r.note}</p>` : ''}`;
}
marketingRouter.get('/studio/hooks', requireUser, (req, res) => {
  const ctx = brandCtx();
  const briefHint = ctx.words.example_brief || [ctx.words.example_strategy && `Next ad: ${ctx.words.example_strategy}.`, ctx.capabilities.vouchers && 'One voucher test at most.'].filter(Boolean).join(' ');
  const list = hooks.list(), accounts = all('SELECT id, name FROM social_accounts WHERE brand_id = ? AND archived_at IS NULL ORDER BY position IS NULL, position, id', B());
  const pending = list.some(m => m.status === 'pending');
  res.send(page(req, 'Hooks', html`
    ${flash(req)}
    ${pageHead({ title: 'Hooks', lead: 'Three people × three formats, every hook in three parts that never repeat each other: what you see in the first 3 seconds, what you hear, what you read. The ad-creative skill writes them; you keep or veto each one.' })}
    <section class="card"><h2>A new matrix</h2>
      <form method="post" action="/studio/hooks" class="grid-form">
        <label class="span2">The brief <textarea name="brief" rows="3" maxlength="${hooks.BRIEF_MAX}" required placeholder="${briefHint}"></textarea></label>
        <label>For the account <select name="account_id"><option value="">All accounts</option>${accounts.map(a => html`<option value="${a.id}">${a.name}</option>`)}</select></label>
        <div class="form-actions"><button class="primary" ${pending ? raw('disabled') : ''}>Write the hooks · ${cost(hooks.HOOKS_USD)}</button></div>
      </form>
      <p class="small muted">The account's most and least viewed posts go in. The people come from the audience sheets the team uses in the Brand brain: guesses to test. Claims stay within the confirmed offer facts.</p>
    </section>
    ${list.map(m => html`<section class="card">
      <div class="card-head"><h2>${m.brief.length > 90 ? `${m.brief.slice(0, 89)}…` : m.brief}</h2><span class="small muted">${localTime(m.created_at)}</span></div>
      ${m.status === 'pending' ? working({ label: 'The ad-creative skill is writing the hooks', since: m.created_at, cost: hooks.HOOKS_USD })
        : m.status === 'error' ? html`<div class="flash bad">${errorText(m.error)}</div>`
        : html`${matrix(m, ctx.market)}<p class="small muted">${spent(m)}</p>`}
    </section>`)}
    ${list.length ? '' : html`<div class="empty"><p><b>No matrix yet.</b></p><p>Write a brief above. Nothing is filmed, posted or paid from here.</p></div>`}`,
  { refresh: pending ? 4 : 0 }));
});
marketingRouter.post('/studio/hooks', requireUser, callLimit, (req, res) => {
  try { const id = hooks.start({ brief: req.body.brief, accountId: req.body.account_id || null }, req.user.id); spawn(hooks.make(id)); res.redirect('/studio/hooks'); }
  catch (e) { back(res, '/studio/hooks', 'err', e.message); }
});
marketingRouter.post('/studio/hooks/choose', requireUser, (req, res) => {
  hooks.choose(Number(req.body.matrix_id), String(req.body.cell || ''), String(req.body.verdict || ''), req.user.id)
    ? res.redirect('/studio/hooks') : back(res, '/studio/hooks', 'err', 'That hook is not in the matrix any more.');
});

// ---------------------------------------------------------------- Signal → Diagnosis
marketingRouter.get('/signal/diagnosis', requireUser, (req, res) => {
  const list = diagnosis.posts(), groups = diagnosis.groups(list), gaps = groups.filter(g => g.gap);
  const views = c => (c.views === null ? 'unknown' : n(c.views));
  res.send(page(req, 'Diagnosis', html`
    ${pageHead({ title: 'Diagnosis', lead: 'Why a post did not travel, before anyone blames the hook. The same caption on two accounts or more within two hours: TikTok may show only one copy.' })}
    <div class="stats">
      <div class="stat"><b>${n(list.length)}</b><span>TikTok posts with an account and a time</span></div>
      <div class="stat"><b>${n(groups.length)}</b><span>${groups.length === 1 ? 'caption' : 'captions'} posted on several accounts within ${diagnosis.WINDOW_MIN / 60} hours</span></div>
      <div class="stat"><b>${n(gaps.length)}</b><span>where one copy got ${diagnosis.GAP} times another's views or more</span></div>
    </div>
    ${groups.length ? html`<section class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>Caption</th><th>Copies, in the order posted</th><th class="num">Within</th><th></th></tr></thead><tbody>
      ${groups.map(g => html`<tr><td>${g.caption.length > 70 ? `${g.caption.slice(0, 69)}…` : g.caption}</td>
        <td>${g.copies.map((c, i) => html`${i ? ' · ' : ''}${c.url ? html`<a href="${c.url}" rel="noopener" target="_blank">${c.account}</a>` : c.account} <b class="tnum">${views(c)}</b>`)}</td>
        <td class="num">${g.minutes} min</td><td>${g.gap ? html`<span class="pill warn">A copy held back?</span>` : ''}</td></tr>`)}
    </tbody></table></div>
    <p class="small muted">Views as last read. A hypothesis, not a finding: the files are not compared. The ad-creative skill alone would have blamed the hook; its funnel has no row for “the platform did not show it”.</p></section>`
    : html`<div class="empty"><p><b>No caption went out twice.</b></p><p>No caption is on two accounts within ${diagnosis.WINDOW_MIN / 60} hours, among the posts Vetto knows. Posts come in from To post → Posted, or the account files on Accounts.</p></div>`}`));
});
