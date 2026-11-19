// Stage → Spend: what this brand's month has cost against its cap (lib/spend.js, the only spend cap), the three parts
// (text, media, trend data), the trend sub-cap, calls priced at the highest known rate, and the cost by task. Staff (a
// platform admin) set the caps here; they are this brand's own. A brand owner reads them. The level is always said in words, never by colour alone.
import { Router } from 'express';
import { html, page, pageHead, flash } from '../lib/html.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import { requirePlatformAdmin } from '../lib/brand-request.js';
import { all } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import * as spend from '../lib/spend.js';

export const spendRouter = Router();

const usd = n => `$${Number(n || 0).toFixed(2)}`;
const LEVEL = { ok: ['OK', 'ok'], warn: ['Near the cap', 'warn'], over: ['Over the cap', 'bad'] };
const levelPill = level => html`<span class="pill ${LEVEL[level][1]}">${LEVEL[level][0]}</span>`;
// 80 (percent) → 0.8; an empty field is not a number, so setLimits refuses it.
const percent = s => (String(s ?? '').trim() === '' ? NaN : Number(s) / 100);
// An empty field means the default brand cap (spend.DEFAULT_CAP), or no trend sub-cap; anything else is a number setLimits checks.
const usdOrNone = s => (String(s ?? '').trim() === '' ? null : Number(s));
const shown = v => (v === null || v === undefined ? '' : v);

// This brand's generations this month by task. trace.summary() reads every brand, so this is a brand-scoped query.
const byTask = () => {
  const [when, at] = spend.inMonth('created_at', spend.monthKey());
  return all(`SELECT task, COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS usd, SUM(cost_usd IS NULL) AS unpriced
    FROM generations WHERE brand_id = ? AND ${when} GROUP BY task ORDER BY usd DESC, task`, B(), ...at);
};

function render(req, res, { bad = null, values = null, code = 200 } = {}) {
  const s = spend.status(), { month: m, limits: l } = s;
  const admin = Boolean(req.user?.platform_admin);
  const v = values || { cap: shown(l.cap), warn: Math.round(l.warnShare * 1000) / 10, trend: shown(l.subcaps.trend) };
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
      </tbody></table></div>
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
    ${admin ? html`<section class="card"><h2>Caps for this brand</h2>
      <form method="post" action="/stage/spend" class="grid-form">
        <label>Brand cap per month, USD <input type="number" name="cap" value="${v.cap}" step="0.01" min="0.01" placeholder="Empty: ${usd(spend.DEFAULT_CAP)}"></label>
        <label>Warn at, % of the cap <input type="number" name="warn_percent" value="${v.warn}" step="1" min="1" max="100" required></label>
        <label>Trend data cap per month, USD <input type="number" name="trend_cap" value="${v.trend}" step="0.01" min="0" placeholder="Empty: no sub-cap"></label>
        <p class="small muted span2">An empty brand cap means the default, ${usd(spend.DEFAULT_CAP)}; it cannot be 0. A trend cap of 0 stops all trend searches.</p>
        <div class="form-actions span2"><button class="primary">Save caps</button></div>
      </form></section>` : html`<p class="small muted">Staff set the caps.</p>`}
  `));
}

spendRouter.get('/stage/spend', requireUser, (req, res) => render(req, res));

spendRouter.post('/stage/spend', requireUser, requirePlatformAdmin, requireOwnLogin, (req, res) => {
  const b = req.body || {};
  try {
    spend.setLimits(B(), { cap: usdOrNone(b.cap), warnShare: percent(b.warn_percent), subcaps: { trend: usdOrNone(b.trend_cap) } });
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return render(req, res, { bad: e.message, code: 400, values: { cap: String(b.cap ?? ''), warn: String(b.warn_percent ?? ''), trend: String(b.trend_cap ?? '') } });
  }
  res.redirect(`/stage/spend?ok=${encodeURIComponent('Caps saved.')}`);
});
