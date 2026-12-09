// Signal → Experiments (lib/experiments.js): the three tests on one number, revenue per ad dollar, and the A/B call of
// each round by the rule written before the ads start.
//   GET  /experiments                 every experiment of the brand, and one line per experiment of every brand you are in
//   POST /experiments                 a new experiment; /experiments/:id (settings); /experiments/:id/arms (a new arm)
//   POST /experiments/arms/:id/stop   the arm leaves the running list, its days stay
//   POST /experiments/days            one arm, one day (spend, impressions, clicks, outcomes, revenue); /experiments/days/delete
// Nothing here spends or starts an ad: Vetto counts.
import { Router } from 'express';
import { html, raw, page, pageHead, flash, tabs, signalTabs, localTime, copyField } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { one, run, today, token } from '../lib/db.js';
import { config } from '../lib/config.js';
import { withBrand, B } from '../lib/brand-context.js';
import { brandChoices } from '../lib/brand-request.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { amount } from '../lib/market.js';
import * as ex from '../lib/experiments.js';
import { shortUrl } from './links.js';
import * as boost from '../lib/boost-tests.js';

export const experimentsRouter = Router();

const n = x => (x === null || x === undefined ? '–' : Number(x).toLocaleString('en-GB'));
const r2 = x => (x === null || x === undefined ? '–' : (Math.round(x * 100) / 100).toLocaleString('en-GB'));
const roasText = x => (x === null || x === undefined ? '–' : `${r2(x)}×`);
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const PILL = { winner: 'ok', no_winner: 'warn', wait: 'tint', single: 'tint' };
const STATUS_PILL = { running: 'ok', paused: 'warn', stopped: 'bad' };

// ---------------------------------------------------------------- one line per experiment, across your brands
// Each brand is read inside its own withBrand: the same queries as its own page, never a query over every brand.
function acrossBrands(req) {
  const brands = brandChoices(req.user);
  if (brands.length < 2) return [];
  return brands.flatMap(b => withBrand(b, () => ex.reports().map(r => ({ brand: b, r }))));
}

function acrossCard(rows, money) {
  if (!rows.length) return '';
  return html`<section class="card" id="all"><h2>Every experiment, all your brands</h2>
    <p class="small muted">The one number: revenue ÷ ad spend. A week runs Monday to Sunday.</p>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>Experiment</th><th class="num">Spend</th><th class="num">Revenue</th><th class="num">ROAS</th>
      <th class="num">This week</th><th class="num">Last week</th></tr></thead><tbody>
    ${rows.map(({ brand: b, r }) => html`<tr><td><a href="/b/${b.slug}/experiments#e${r.experiment.id}"><b>${r.experiment.name}</b></a><span class="meta">${b.name} · ${ex.STATUSES[r.experiment.status]}</span></td>
      <td class="num">${money(r.total.spend)}</td><td class="num">${money(r.total.revenue)}</td><td class="num"><b>${roasText(r.total.roas)}</b></td>
      <td class="num">${roasText(r.thisWeek.roas)}<span class="meta">${money(r.thisWeek.spend)} spent</span></td>
      <td class="num">${roasText(r.lastWeek.roas)}<span class="meta">${money(r.lastWeek.spend)} spent</span></td></tr>`)}
    </tbody></table></div></section>`;
}

// ---------------------------------------------------------------- one experiment
function armRow(a, money, call) {
  const mark = call.winner === a.id ? html` <span class="pill ok">Winner</span>` : call.keep === a.id ? html` <span class="pill warn">Keep</span>` : '';
  return html`<tr><td><b>${a.label}</b>${mark}<span class="meta">${ex.KINDS[a.kind]}${a.stopped_at ? ` · stopped ${localTime(a.stopped_at)}` : ''}</span></td>
    <td>${a.code ? html`<code>${a.code}</code><span class="meta">${shortUrl(a.code)}</span>` : html`<span class="muted">no link</span>`}</td>
    <td class="num">${money(a.t.spend)}</td><td class="num">${n(a.t.impressions)}</td><td class="num">${n(a.t.clicks)}</td>
    <td class="num"><b>${r2(a.t.clicksPerUsd)}</b></td><td class="num">${n(a.t.outcomes)}</td><td class="num">${money(a.t.revenue)}</td><td class="num">${roasText(a.t.roas)}</td>
    <td>${a.stopped_at ? '' : html`<form method="post" action="/experiments/arms/${a.id}/stop" onsubmit="return confirm('Stop ${a.label}? Its days stay.')"><button class="link">Stop</button></form>`}</td></tr>`;
}

function roundBlock(round, e, money) {
  return html`<div>
    <div class="card-head"><h3>Round ${round.round}</h3><span class="pill ${PILL[round.call.verdict]}">${ex.VERDICTS[round.call.verdict]}</span></div>
    <p class="small">${round.call.why}</p>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>Arm</th><th>Link</th><th class="num">Spend</th><th class="num">Impressions</th><th class="num">Clicks</th>
      <th class="num">Clicks / ${money.code}</th><th class="num">${e.outcome}</th><th class="num">Revenue</th><th class="num">ROAS</th><th></th></tr></thead><tbody>
      ${round.arms.map(a => armRow(a, money, round.call))}</tbody></table></div></div>`;
}

function daysTable(r, money) {
  const rows = r.arms.flatMap(a => a.days.map(d => ({ ...d, arm: a }))).sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : x.arm.id - y.arm.id)).slice(0, 21);
  if (!rows.length) return html`<p class="muted">No day yet. Clicks come in by themselves once a link is tapped; type the spend and what came back each evening.</p>`;
  return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Day</th><th>Arm</th><th class="num">Spend</th><th class="num">Impressions</th><th class="num">Clicks</th>
    <th class="num">${r.experiment.outcome}</th><th class="num">Revenue</th><th></th></tr></thead><tbody>
    ${rows.map(d => html`<tr><td>${d.day}</td><td>${d.arm.label}<span class="meta">round ${d.arm.round}</span></td><td class="num">${money(d.spend)}</td><td class="num">${n(d.impressions)}</td>
      <td class="num">${n(d.clicks)}<span class="meta">${d.clicksFrom === 'typed' ? 'typed' : 'link taps'}</span></td><td class="num">${n(d.outcomes)}</td><td class="num">${money(d.revenue)}</td>
      <td>${d.source ? html`<form method="post" action="/experiments/days/delete" onsubmit="return confirm('Remove what was typed for ${d.arm.label} on ${d.day}? The link taps stay.')"><input type="hidden" name="arm" value="${d.arm.id}"><input type="hidden" name="day" value="${d.day}"><button class="link">Remove</button></form><span class="meta">${d.source}</span>` : ''}</td></tr>`)}
  </tbody></table></div><p class="small muted">The latest 21 lines. Empty is unknown, not 0.</p>`;
}

function experimentCard(r, money) {
  const e = r.experiment, live = r.arms.filter(a => !a.stopped_at);
  const nextRound = Math.max(1, ...r.arms.map(a => a.round));
  return html`<section class="card" id="e${e.id}">
    <div class="card-head"><h2>${e.name}</h2><span class="pill ${STATUS_PILL[e.status]}">${ex.STATUSES[e.status]}</span></div>
    ${e.question ? html`<p>${e.question}</p>` : ''}
    <div class="stats">
      <div class="stat"><b>${roasText(r.total.roas)}</b><span>ROAS, revenue ÷ ad spend</span></div>
      <div class="stat"><b>${money(r.total.spend)}</b><span>spent on ads</span></div>
      <div class="stat"><b>${money(r.total.revenue)}</b><span>revenue${e.value_each != null ? `, ${money(e.value_each)} per ${e.outcome.toLowerCase()}` : ''}</span></div>
      ${r.organic.revenue ? `<div class="stat"><b>${money(r.organic.revenue)}</b><span>from organic posts, not in the ROAS</span></div>` : ''}
      <div class="stat"><b>${roasText(r.thisWeek.roas)}</b><span>this week, ${roasText(r.lastWeek.roas)} last week</span></div>
    </div>
    ${r.rounds.length ? r.rounds.map(round => roundBlock(round, e, money)) : html`<p class="muted">No arm yet. Add A and B below, each with its own link code.</p>`}

    ${live.length ? html`<h3>Add a day</h3>
    <form method="post" action="/experiments/days" class="grid-form metrics">
      <label>Arm <select name="arm">${live.map(a => html`<option value="${a.id}">Round ${a.round} · ${a.label}</option>`)}</select></label>
      <label>Day <input type="date" name="day" required value="${today()}" max="${today()}"></label>
      <label>Spend (${money.code}) <input name="spend" inputmode="decimal" maxlength="12" placeholder="unknown"></label>
      <label>Impressions <input name="impressions" inputmode="numeric" maxlength="12" placeholder="unknown"></label>
      <label>${e.outcome} <input name="outcomes" inputmode="numeric" maxlength="12" placeholder="unknown"></label>
      <label>Revenue (${money.code}) <input name="revenue" inputmode="decimal" maxlength="12" placeholder="${e.value_each != null ? 'from the count' : 'unknown'}"></label>
      <label>Clicks, only to replace the link taps <input name="clicks" inputmode="numeric" maxlength="12" placeholder="from the link"></label>
      <div class="form-actions"><button class="primary">Save the day</button></div>
    </form>
    <p class="small muted">The same arm and day typed again replace the numbers. Revenue left empty is the count × ${e.value_each != null ? money(e.value_each) : 'the value of one (set it below)'}.</p>` : ''}

    <h3>Days</h3>
    ${daysTable(r, money)}

    <details><summary>Add an arm</summary>
      <form method="post" action="/experiments/${e.id}/arms" class="grid-form">
        <label>Name <input name="label" required maxlength="40" placeholder="A · character"></label>
        <label>Round <input name="round" inputmode="numeric" maxlength="2" value="${nextRound}"></label>
        <label>Kind <select name="kind">${Object.entries(ex.KINDS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
        <label>Link code <input name="code" maxlength="30" pattern="[a-z0-9_]{1,30}" placeholder="hr_r1_a"></label>
        <label class="span2">Sends to, for a new code (optional) <input name="target" maxlength="400" placeholder="${(ex.defaultTarget() || 'https://').replace('{code}', '<code>')}"></label>
        <div class="form-actions"><button class="primary">Add the arm</button></div>
      </form>
      <p class="small muted">A code that is not a link yet is made here, under Links. One code per arm, so each arm's clicks are its own.</p>
    </details>
    <details><summary>Settings</summary>
      <form method="post" action="/experiments/${e.id}" class="grid-form">
        <label>Name <input name="name" required maxlength="80" value="${e.name}"></label>
        <label>Status <select name="status">${Object.entries(ex.STATUSES).map(([k, l]) => html`<option value="${k}" ${k === e.status ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label>What counts <input name="outcome" maxlength="60" value="${e.outcome}"></label>
        <label>Worth of one (${money.code}) <input name="value_each" inputmode="decimal" maxlength="12" value="${e.value_each ?? ''}" placeholder="unknown"></label>
        <label class="span2">Research question <input name="question" maxlength="300" value="${e.question}"></label>
        <div class="form-actions"><button>Save</button></div>
      </form>
    </details>
  </section>`;
}

// The brand is the test and its onboarding is the brief (25 Nov 2026): the first experiment starts from what Vetto
// understood about this brand, named after it, its links sending to the website the onboarding gave.
function newCard(first, brandName) {
  const { lines, site } = ex.brief();
  return html`<section class="card" id="new"><details ${first ? raw('open') : ''}><summary><b>${first ? `Start ${brandName}'s test` : 'Another experiment in this brand'}</b></summary>
  ${first && lines.length ? html`<p class="small">What Vetto understood from the onboarding, the brief of this test:</p>
    <ul class="small">${lines.map(l => html`<li><b>${l.label}</b>: ${l.text}</li>`)}</ul>` : ''}
  ${first && !lines.length ? html`<p class="small muted">This brand has no onboarding answers yet. The owner answers them first, so Vetto knows what the brand is for: <a href="/onboarding/brand">the brand onboarding</a>.</p>` : ''}
  <form method="post" action="/experiments" class="grid-form">
    <label>Name <input name="name" required maxlength="80" value="${first ? brandName : ''}" placeholder="${brandName}"></label>
    <label>What counts as revenue <input name="outcome" maxlength="60" placeholder="Buy with an email, a sale, a Plus tap"></label>
    <label>Worth of one <input name="value_each" inputmode="decimal" maxlength="12" placeholder="the price, or the commission"></label>
    <label class="span2">Research question <input name="question" maxlength="300" placeholder="What this test answers with a number"></label>
    <div class="form-actions"><button class="primary">Start the test</button></div>
  </form>
  <p class="small muted">${site ? html`Its links send to <code>${site}</code> unless an arm says otherwise. ` : ''}The A/B rule, fixed before the ads: both arms past ${n(ex.RULE.minImpressions)} impressions, and one with at least ${ex.RULE.ratio}× the clicks per dollar of the other. Otherwise “no winner yet”, and the cheaper arm stays.</p>
</details></section>`;
}

// ---------------------------------------------------------------- Boost tests (routes/marketing.js)
// The plan of a small paid boost, with its read point fixed before the money: was Stage → Boost tests, now one card here
// and its own page under Experiments (M13, 9 Dec 2026), so every test of the brand starts from this page.
function boostCard() {
  const tests = boost.list();
  const open = tests.filter(t => t.status === 'planned' || t.status === 'running').length;
  return html`<section class="card" id="boost-tests"><div class="card-head"><h2>Boost tests</h2><a class="button" href="/experiments/boost-tests">${tests.length ? 'Open' : 'Plan one · free'}</a></div>
    <p class="small muted">${tests.length ? `${tests.length} planned${open ? `, ${open} still open` : ''}. ` : ''}A small paid boost of a post that already works: one variable, a read point fixed before the money. Vetto starts no boost.</p></section>`;
}

// ---------------------------------------------------------------- Claude's key (routes/api.js, tools/vetto-mcp)
// The person's own key in this brand: memberships.api_token. The same token is the iPhone Shortcut's in this brand.
const membershipOf = req => one('SELECT id, role, api_token FROM memberships WHERE user_id = ? AND brand_id = ? AND removed_at IS NULL', req.user.id, B());

function keyCard(req) {
  const m = membershipOf(req);
  const slug = req.brand?.slug || 'brand';
  return html`<section class="card" id="key"><h2>Claude's key</h2>
    ${!m ? html`<p class="muted">Only a member of this brand has a key here.</p>`
    : m.api_token ? html`<p class="small">Claude reads and writes this brand's links and experiments with it (Vetto MCP, <code>tools/vetto-mcp</code>). It is yours, in this brand only${m.role === 'viewer' ? ', and reads only' : ''}.</p>
      ${copyField(html`<input class="copy" readonly value="${m.api_token}" aria-label="Your key for this brand">`)}
      <p class="small muted">In <code>VETTO_KEYS</code>: <code>${slug}=&lt;this key&gt;</code>, with <code>VETTO_URL=${config.baseUrl}</code>. A new key ends this one, and your iPhone Shortcut in this brand with it.</p>
      <form method="post" action="/experiments/key" onsubmit="return confirm('Make a new key? This one stops working, for Claude and for your Shortcut in this brand.')"><button class="small">Make a new key</button></form>`
    : html`<p class="small">Claude can write this brand's links, experiments and daily numbers through Vetto, with a key that is yours in this brand.</p>
      <form method="post" action="/experiments/key"><button class="primary">Make my key</button></form>`}
  </section>`;
}

experimentsRouter.post('/experiments/key', requireUser, (req, res) => {
  const m = membershipOf(req);
  if (!m) return back(res, '/experiments#key', 'Only a member of this brand has a key here.', true);
  run('UPDATE memberships SET api_token = ? WHERE id = ? AND brand_id = ?', token(), m.id, B());
  back(res, '/experiments#key', 'Made your key. Copy it into Claude.');
});

experimentsRouter.get('/experiments', requireUser, (req, res) => {
  const m = brandCtx().market;
  const money = Object.assign(v => amount(v, m.currency || 'USD', m), { code: m.currency || 'USD' });
  const list = ex.reports();
  const across = acrossBrands(req);
  res.send(page(req, 'Experiments', html`${flash(req)}
    ${pageHead({ title: 'Experiments', lead: 'Revenue per ad dollar for each test, and the A/B call of each round by a rule fixed before the money. Each test is its own brand: add one from your account menu, and its onboarding is the brief. Vetto counts; it spends nothing.' })}
    ${tabs(signalTabs(), req.path)}
    ${acrossCard(across, money)}
    ${list.map(r => experimentCard(r, money))}
    ${newCard(!list.length, req.brand?.name || 'this brand')}
    ${boostCard()}
    ${keyCard(req)}`));
});

// ---------------------------------------------------------------- the forms
const guard = fn => (req, res) => {
  try { fn(req, res); } catch (e) { back(res, req.body?.back || '/experiments', e.message, true); }
};

experimentsRouter.post('/experiments', requireUser, guard((req, res) => {
  const e = ex.create(req.body || {}, req.user.id);
  back(res, `/experiments#e${e.id}`, `Started ${e.name}. Add its arms A and B, each with a link code.`);
}));
experimentsRouter.post('/experiments/days', requireUser, guard((req, res) => {
  const b = req.body || {};
  const blank = k => (String(b[k] ?? '').trim() === '' ? null : b[k]);
  const d = ex.saveDay(b.arm, { day: b.day, spend: blank('spend'), impressions: blank('impressions'), clicks: blank('clicks'), outcomes: blank('outcomes'), revenue: blank('revenue') }, { userId: req.user.id });
  const a = ex.arm(d.arm);
  back(res, `/experiments#e${a.experiment_id}`, `Saved ${a.label} for ${d.day}.`);
}));
experimentsRouter.post('/experiments/days/delete', requireUser, guard((req, res) => {
  const a = ex.arm(req.body?.arm);
  if (!a) return back(res, '/experiments', 'That arm is not in Vetto.', true);
  ex.removeDay(a.id, req.body?.day);
  back(res, `/experiments#e${a.experiment_id}`, `Removed what was typed for ${a.label} on ${req.body?.day}.`);
}));
experimentsRouter.post('/experiments/arms/:id/stop', requireUser, guard((req, res) => {
  const a = ex.arm(req.params.id);
  if (!a) return back(res, '/experiments', 'That arm is not in Vetto.', true);
  ex.stopArm(a.id);
  back(res, `/experiments#e${a.experiment_id}`, `Stopped ${a.label}. Its days stay.`);
}));
experimentsRouter.post('/experiments/:id/arms', requireUser, guard((req, res) => {
  const a = ex.addArm(req.params.id, req.body || {}, req.user.id);
  back(res, `/experiments#e${a.experiment_id}`, `Added ${a.label}${a.code ? ` with ${a.code}` : ''}.`);
}));
experimentsRouter.post('/experiments/:id', requireUser, guard((req, res) => {
  const e = ex.update(req.params.id, req.body || {});
  if (!e) return back(res, '/experiments', 'That experiment is not in Vetto.', true);
  back(res, `/experiments#e${e.id}`, `Saved ${e.name}.`);
}));

