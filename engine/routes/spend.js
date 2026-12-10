// Stage → Spend: what this brand's month has cost against its cap (lib/spend.js, the only spend cap), the three parts
// (text, media, trend data), the trend sub-cap, calls priced at the highest known rate, and the cost by task. Phase 3,
// PR D: the brand's second cap, for ads, with the month's ad spend; and the standing yes, the daily sum for paid work that
// starts by itself (lib/standing.js). The owner sets the caps; the owner or an approver gives the standing yes, with their
// own sign-in. The level is always said in words, never by colour alone.
//   POST /stage/spend           { cap, warn_percent, trend_cap, ads_cap, words? }: the caps (owner), a decision in the log
//   POST /stage/spend/standing  { usd_per_day, words? }: the standing yes (owner or approver, own sign-in)
//   POST /stage/spend/models    { kind, model, words? }: the owner's model for a text tier (model router PR 6), logged
import { Router } from 'express';
import { html, page, pageHead, flash } from '../lib/html.js';
import { requireUser, requireOwner, requireApprover, requireOwnLogin } from '../lib/auth.js';
import { canApprove } from '../lib/brand-request.js';
import * as standing from '../lib/standing.js';
import { all, one } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import * as spend from '../lib/spend.js';
import * as decisions from '../lib/decisions.js';
import * as router from '../lib/router.js';
import * as models from '../lib/models.js';
import * as bakeoffs from '../lib/bakeoffs.js';

export const spendRouter = Router();

const usd = n => `$${Number(n || 0).toFixed(2)}`;
const LEVEL = { ok: ['OK', 'ok'], warn: ['Near the cap', 'warn'], over: ['Over the cap', 'bad'] };
const levelPill = level => html`<span class="pill ${LEVEL[level][1]}">${LEVEL[level][0]}</span>`;
// 80 (percent) → 0.8; an empty field is not a number, so setLimits refuses it.
const percent = s => (String(s ?? '').trim() === '' ? NaN : Number(s) / 100);
// An empty field means the default brand cap (spend.DEFAULT_CAP), or no trend sub-cap; anything else is a number setLimits checks.
const usdOrNone = s => (String(s ?? '').trim() === '' ? null : Number(s));
const shown = v => (v === null || v === undefined ? '' : v);
// The text tiers in words, and the models a tier may take (every priced Claude model in lib/models.js).
const TIER_WORDS = { 'text.check': 'Checking, sorting, short answers', 'text.talk': 'The talk on Start', 'text.write': 'Writing: scripts, words, ads',
  'text.think': 'Thinking: profiles, comparisons, strategy', 'text.top': 'Only when asked' };
const textModels = () => Object.keys(models.MODELS).filter(id => models.MODELS[id].unit === 'tokens' && models.MODELS[id].provider === 'anthropic');
const perMillion = id => { const r = models.MODELS[id]?.rate || []; return `$${r[0]} / $${r[1]} per million tokens`; };
const SOURCE_WORDS = { default: 'Vetto\'s default', brand: 'chosen for this brand', bakeoff: 'a bake-off winner here', env: 'set on the machine' };

// The models card: each text tier's model now, where that choice came from, and the owner's form; then the bake-offs.
function modelsCard(admin) {
  const rows = router.TEXT_KINDS.map(k => ({ k, r: router.route(k) }));
  const recent = bakeoffs.list({ limit: 5 });
  const label = id => models.get(id)?.label || id;
  return html`<section class="card" id="models">
    <div class="card-head"><h2>Models for text</h2><span class="small muted">Text calls are cents, so they do not stop for a yes</span></div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>Tier</th><th>Model</th><th>Price</th><th>From</th></tr></thead><tbody>
      ${rows.map(({ k, r }) => html`<tr><th scope="row">${TIER_WORDS[k]}</th><td>${r.label}</td><td class="small">${perMillion(r.model)}</td><td class="small">${SOURCE_WORDS[r.source] || r.source}</td></tr>`)}
    </tbody></table></div>
    ${admin ? html`<form method="post" action="/stage/spend/models" class="grid-form">
      <label>Tier <select name="kind" required>${rows.map(({ k }) => html`<option value="${k}">${TIER_WORDS[k]}</option>`)}</select></label>
      <label>Model <select name="model"><option value="">Vetto's default</option>${textModels().map(id => html`<option value="${id}">${label(id)} (${perMillion(id)})</option>`)}</select></label>
      <label class="span2">In your words <input name="words" maxlength="300" placeholder="Why this model for this brand" autocomplete="off"></label>
      <p class="small muted span2">The choice stays at this brand and goes into the decision log. A bake-off (two or three models on the same input, a person picks) is the way to be sure: it is run from the chat, with its cost shown first.</p>
      <div class="form-actions span2"><button class="primary">Save the model</button></div>
    </form>` : html`<p class="small muted">The brand's owner chooses a tier's model.</p>`}
    ${recent.length ? html`<h3>Bake-offs</h3><ul class="small">${recent.map(b => html`<li>${b.kind}: ${b.candidates.map(c => label(c.model)).join(' vs ')}${b.winner ? html`, <b>${label(b.winner)}</b> picked${b.words ? html`: “${b.words}”` : ''}` : ', waiting for a pick'}</li>`)}</ul>` : ''}
  </section>`;
}

// This brand's generations this month by task. trace.summary() reads every brand, so this is a brand-scoped query.
const byTask = () => {
  const [when, at] = spend.inMonth('created_at', spend.monthKey());
  return all(`SELECT task, COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS usd, SUM(cost_usd IS NULL) AS unpriced
    FROM generations WHERE brand_id = ? AND ${when} GROUP BY task ORDER BY usd DESC, task`, B(), ...at);
};

function render(req, res, { bad = null, values = null, code = 200 } = {}) {
  const s = spend.status(), { month: m, limits: l } = s;
  const admin = req.membership?.role === 'owner';
  const v = values || { cap: shown(l.cap), warn: Math.round(l.warnShare * 1000) / 10, trend: shown(l.subcaps.trend), ads: shown(s.ads.cap) };
  const yes = standing.current(), auto = standing.todayByKind(), autoUsed = standing.spentToday();
  const who = id => (id ? one('SELECT name FROM users WHERE id = ?', id)?.name : null) || 'someone';
  const tasks = byTask();
  res.status(code).send(page(req, 'Spend', html`
    ${bad ? html`<div class="flash bad" role="alert">${bad}</div>` : flash(req)}
    ${pageHead({ title: 'Spend', lead: 'What this brand has spent this month, against the cap. Counted at published rates: the real bill is in the provider dashboards.' })}
    <section class="card">
      <div class="card-head"><h2>This month</h2>${levelPill(s.level)}</div>
      <div class="stats">
        <div class="stat"><b>${usd(m.total)}</b><span>of ${usd(l.cap)} · warns at ${Math.round(l.warnShare * 100)}%</span></div>
        <div class="stat"><b>${usd(m.parts.text)}</b><span>Text</span></div>
        <div class="stat"><b>${usd(m.parts.media)}</b><span>Media</span></div>
        <div class="stat"><b>${usd(m.parts.trend)}</b><span>Trend data</span></div>
      </div>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Cap</th><th class="num">Spent</th><th class="num">Cap</th><th>Level</th></tr></thead><tbody>
        <tr><th scope="row">Brand, all parts</th><td class="num">${usd(m.total)}</td><td class="num">${usd(l.cap)}</td><td>${LEVEL[s.level][0]}</td></tr>
        <tr><th scope="row">Trend data</th><td class="num">${usd(s.sub.trend.spent)}</td><td class="num">${s.sub.trend.cap === null ? 'none' : usd(s.sub.trend.cap)}</td><td>${s.sub.trend.cap === null ? 'No sub-cap' : LEVEL[s.sub.trend.level][0]}</td></tr>
        <tr><th scope="row">Ads, the second cap</th><td class="num">${usd(s.ads.spent)}</td><td class="num">${s.ads.cap === null ? 'none' : usd(s.ads.cap)}</td><td>${s.ads.cap === null ? 'No ads cap' : LEVEL[s.ads.level][0]}</td></tr>
      </tbody></table></div>
      <p class="small muted">Ads are paid to TikTok or Meta, so they have their own cap: ${usd(s.ads.parts.experiments)} from the experiments' ad arms and ${usd(s.ads.parts.imported)} from ads imported from Ads Manager this month${s.ads.parts.same_ad ? `, less ${usd(s.ads.parts.same_ad)} counted in both (an arm that names its imported ad counts once a day)` : ''}. Vetto launches nothing past it.</p>
      <p class="small muted">At the cap, text, media and trend calls stop until the month ends or the cap is raised.</p>
      ${m.unpriced.calls ? html`<p class="small muted">${m.unpriced.calls} ${m.unpriced.calls === 1 ? 'call has' : 'calls have'} no price yet (${usd(m.unpriced.usd)} in all), counted at the highest known rate.</p>`
    : html`<p class="small muted">Every call this month has a price. A call without one is counted at the highest known rate.</p>`}
    </section>
    <section class="card">
      <div class="card-head"><h2>Cost by task</h2><span class="small muted">This month, this brand</span></div>
      ${tasks.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Task</th><th class="num">Calls</th><th class="num">Cost</th></tr></thead><tbody>
        ${tasks.map(t => html`<tr><td>${t.task}</td><td class="num">${t.calls}${t.unpriced ? html` <span class="small muted">(${t.unpriced} unpriced)</span>` : ''}</td><td class="num">${usd(t.usd)}</td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">No calls yet this month.</p>`}
    </section>
    <section class="card" id="standing">
      <div class="card-head"><h2>Standing yes for automatic work</h2><span class="small muted">${usd(autoUsed)} of ${usd(yes?.usd_per_day || 0)} used today</span></div>
      <p class="small">Some paid work starts by itself: ${Object.values(standing.KINDS).join(', ')}. It runs only inside this daily sum. At 0, nothing starts by itself: a person starts each one, with its cost.</p>
      ${yes ? html`<p class="small muted">${usd(yes.usd_per_day)} a day, given by ${who(yes.given_by)} on ${yes.given_at}${yes.words ? html`: “${yes.words}”` : ''}.</p>` : html`<p class="small muted">None yet: 0 USD a day.</p>`}
      ${auto.length ? html`<ul class="small">${auto.map(a => html`<li>${standing.KINDS[a.kind] || a.kind}: ${a.n} today, ${usd(a.usd)}</li>`)}</ul>` : ''}
      ${canApprove(req) ? html`<form method="post" action="/stage/spend/standing" class="grid-form">
        <label>USD a day, at most ${standing.MAX_PER_DAY} <input type="number" name="usd_per_day" value="${yes?.usd_per_day ?? 0}" step="0.01" min="0" max="${standing.MAX_PER_DAY}" required></label>
        <label>In your words <input name="words" maxlength="300" placeholder="Yes, up to this a day" autocomplete="off"></label>
        <div class="form-actions span2"><button class="primary">Save the standing yes</button></div>
      </form>` : html`<p class="small muted">The owner, or an approver the owner named, sets it.</p>`}
    </section>
    ${modelsCard(admin)}
    ${admin ? html`<section class="card"><h2>Caps for this brand</h2>
      <form method="post" action="/stage/spend" class="grid-form">
        <label>Brand cap per month, USD <input type="number" name="cap" value="${v.cap}" step="0.01" min="0.01" placeholder="Empty: ${usd(spend.DEFAULT_CAP)}"></label>
        <label>Warn at, % of the cap <input type="number" name="warn_percent" value="${v.warn}" step="1" min="1" max="100" required></label>
        <label>Trend data cap per month, USD <input type="number" name="trend_cap" value="${v.trend}" step="0.01" min="0" placeholder="Empty: no sub-cap"></label>
        <label>Ads cap per month, USD <input type="number" name="ads_cap" value="${v.ads}" step="0.01" min="0" placeholder="Empty: no ads cap"></label>
        <label>In your words <input name="words" maxlength="300" placeholder="Yes, these caps" autocomplete="off"></label>
        <p class="small muted span2">An empty brand cap means the default, ${usd(spend.DEFAULT_CAP)}; it cannot be 0. A trend cap of 0 stops all trend searches.</p>
        <div class="form-actions span2"><button class="primary">Save caps</button></div>
      </form></section>` : html`<p class="small muted">The brand's owner sets the caps.</p>`}
  `));
}

spendRouter.get('/stage/spend', requireUser, (req, res) => render(req, res));

spendRouter.post('/stage/spend', requireUser, requireOwner, (req, res) => {
  const b = req.body || {};
  try {
    spend.setLimits(B(), { cap: usdOrNone(b.cap), warnShare: percent(b.warn_percent), subcaps: { trend: usdOrNone(b.trend_cap) }, adsCap: usdOrNone(b.ads_cap) });
    // the caps are a decision: the one decision log keeps the amounts and the owner's words (lib/decisions.js)
    decisions.record(decisions.capsRow({ brandId: B(), monthly_usd: spend.limits(B()).cap, ads_usd: spend.adsCap(B()), words: String(b.words ?? '').trim() || null,
      userId: req.user.id, said_in: 'page', how: 'set' }));
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return render(req, res, { bad: e.message, code: 400, values: { cap: String(b.cap ?? ''), warn: String(b.warn_percent ?? ''), trend: String(b.trend_cap ?? ''), ads: String(b.ads_cap ?? '') } });
  }
  res.redirect(`/stage/spend?ok=${encodeURIComponent('Caps saved.')}`);
});

spendRouter.post('/stage/spend/standing', requireUser, requireApprover, requireOwnLogin, (req, res) => {
  const b = req.body || {};
  try {
    const y = standing.give(String(b.usd_per_day ?? '').trim() === '' ? NaN : Number(b.usd_per_day), { userId: req.user.id, words: b.words, saidIn: 'page' });
    res.redirect(`/stage/spend?ok=${encodeURIComponent(y.usd_per_day > 0 ? `Standing yes saved: up to ${usd(y.usd_per_day)} a day for automatic work.` : 'Standing yes set to 0: nothing paid starts by itself.')}#standing`);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    res.redirect(`/stage/spend?err=${encodeURIComponent(e.message)}#standing`);
  }
});

spendRouter.post('/stage/spend/models', requireUser, requireOwner, (req, res) => {
  const b = req.body || {};
  try {
    bakeoffs.setTier(String(b.kind || ''), String(b.model || '') || null, { userId: req.user.id, words: b.words, said_in: 'page' });
  } catch (e) {
    if (e.status !== 400) throw e;
    return res.redirect(`/stage/spend?err=${encodeURIComponent(e.message)}#models`);
  }
  res.redirect(`/stage/spend?ok=${encodeURIComponent('Model saved for this brand.')}#models`);
});
