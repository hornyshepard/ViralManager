// Paid ads (lib/paid.js, lib/paid-metrics.js): the team's option to measure TikTok and Meta ads, after the Creative
// Measurement System of github.com/raneqbarber/creative-diversity-audit (MIT).
// - /paid, off: what it does and one "Turn on". The account menu links here; nothing else shows it.
// - /paid, on: a tab of Ideas. With no numbers yet, what to import. With numbers: the portfolio's reads (DSC, PWDS and
//   the notes), then each ad account with its "budget on one pattern" check (CCR), then each ad with its Layer 1
//   numbers, its lifecycle stage and the queue Vetto proposes, with the reason. A proposal waits for Accept or Reject;
//   neither changes anything in Ads Manager.
// - POST /paid/setting turns it on or off; /paid/defaults saves the default benchmarks; /paid/import reads an export
//   (CSV or JSON, at most 5 MB); /paid/choice records a yes or a no.
// Free: no TikTok, Meta or Claude call. Nothing is launched, paused or spent.
import { Router } from 'express';
import multer from 'multer';
import { html, raw, page, pageHead, flash, localTime, tabs, signalTabs, chip } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { one } from '../lib/db.js';
import * as paid from '../lib/paid.js';
import * as m from '../lib/paid-metrics.js';

export const paidRouter = Router();
// The page's own styles (public/paid.css), versioned per start like the library's.
const CSS_V = Date.now().toString(36);
const css = raw(`<link rel="stylesheet" href="/static/paid.css?v=${CSS_V}">`);
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const IMPORT_LIMIT = 5 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMPORT_LIMIT, files: 1 } });
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', id)?.name : null) || 'someone';
const plural = (n, word, many = `${word}s`) => `${n.toLocaleString('en')} ${n === 1 ? word : many}`;
const anchor = key => `ad-${String(key).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
// Every action needs the option on; off, the page itself says how to turn it on.
const needsOn = (req, res, next) => (paid.isOn() ? next() : back(res, '/paid', 'Paid measurement is off: turn it on first.', true));

// ---------------------------------------------------------------- numbers in words
const money = (v, cur) => {
  if (v === null || v === undefined) return '–';
  const s = Math.abs(v).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = v < 0 ? '−' : '';
  return cur === 'EUR' ? `${sign}€${s}` : cur === 'USD' ? `${sign}$${s}` : `${sign}${s}${cur ? ` ${cur}` : ''}`;
};
const signedMoney = (v, cur) => (v > 0 ? `+${money(v, cur)}` : money(v, cur));
const ratio = v => v.toFixed(2);
const signedPct = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.round(Math.abs(v) * 100)}%`;
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const score = v => String(Math.round(v));
const dayLabel = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const span = (a, b) => (!a ? '' : a === b ? dayLabel(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}-${dayLabel(b)}` : `${dayLabel(a)}-${dayLabel(b)}`);
const objectiveText = a => (a.objective === m.UNMAPPED ? `objective not mapped (${a.platform_objective || 'empty'})` : `${m.OBJECTIVES[a.objective]} objective`);

const SSS_READ = v => (v >= 80 ? 'stable as the spend grew' : v >= 60 ? 'moderate: watch before scaling' : 'fragile: do not scale before a look');
const IQP_READ = v => (v >= 70 ? 'likely high-intent clicks' : v >= 40 ? 'mixed: watch what happens after the click' : 'clickbait risk');
const STAGE_TONE = { peak: 'ok', plateau: 'warn', declining: 'bad', spike: 'bad' };
const TIER_TONE = { low: 'ok', moderate: 'warn', high: 'bad' };
const DSC_TONE = { healthy: 'ok', creative: 'warn', media: 'warn', strategy: 'warn' };

// The five Layer 1 numbers, with what each one says (the glossary on the page).
const L1 = [
  ['cas', 'CAS', 'Creative Action Strength: the click rate against the benchmark’s. Above 1, more clicks than expected where it ran.', v => ratio(v)],
  ['cdv', 'CDV', 'Creative Dollar Value: the clicks, valued at the benchmark’s cost per click. A value of the demand, not revenue.', (v, cur) => money(v, cur)],
  ['csr', 'CSR', 'Creative Spend Return: that value per 1 spent. Above 1, it brought more demand than it cost.', v => ratio(v)],
  ['cce', 'CCE', 'Creative Cost Efficiency: how much cheaper (+) or dearer (−) the clicks were than the benchmark’s.', v => signedPct(v)],
  ['cfc', 'CFC', 'Creative Financial Contribution: the money that saved (+) or lost (−), at the benchmark’s cost per click.', (v, cur) => signedMoney(v, cur)],
];
const MORE = [
  ['SSS', 'Signal Stability Score, 0-100: do the numbers hold from the first 30% of the spend to the last 30%?'],
  ['IQP', 'Intent Quality Proxy, 0-100: are the clicks worth having? Under 40, cheap curiosity clicks.'],
  ['CBR', 'Creative Burn Rate: how fast it falls from its peak, per 1,000 spent after it.'],
  ['CFR', 'Creative Fatigue Risk: tired after meaningful exposure, and under its peers.'],
  ['PCS', 'Profitability Confidence Score, 0-100: how far a modelled cost can be trusted. Under 40, directional only.'],
  ['mConv, mCPA, mRM', 'Conversions, cost per conversion and return, modelled from the clicks and the benchmark’s conversion rate.'],
  ['CVLS, CPALS, ROASL', 'The real conversion rate, cost per conversion and return against the benchmark’s, once there are conversions.'],
  ['CCR', 'Creative Concentration Risk: how much of an account’s budget sits on one pattern.'],
  ['DSC', 'Domain Signal Confidence: whether the ads, the delivery, or neither is the part to work on.'],
  ['PWDS', 'Diversity that carries budget: the variety score, times the share of diverse ads that run and the budget they get.'],
];

// ---------------------------------------------------------------- one ad
const benchText = (b, cur) => {
  const parts = [b.ctr.value && `click rate ${pct(b.ctr.value, 2)}`, b.cpc.value && `cost per click ${money(b.cpc.value, cur)}`, b.cvr.value && `conversion rate ${pct(b.cvr.value)}`].filter(Boolean);
  const what = parts.length ? parts.join(', ') : 'no rates yet';
  return b.source === 'account'
    ? `The account’s own: ${plural(b.history.ads, 'earlier ad')} of the same platform and objective, up to ${dayLabel(b.history.to)} (${what}; weight 1.00 in PCS).`
    : `Default (${what}; weight 0.40 in PCS): ${b.segmented ? 'not enough earlier ads of the same platform and objective yet' : 'its objective is not mapped or changed, so it is never compared with a pooled benchmark'}.`;
};
const cfrText = f => {
  if (f.value === null) return `Not enough data yet: ${f.why}.`;
  const p = f.parts;
  return `${f.value === 'high' ? 'High' : f.value === 'medium' ? 'Medium' : 'Low'}: ${[
    p.A ? 'click rate under 0.90 of the benchmark' : 'click rate at 0.90 of the benchmark or more',
    p.B ? 'meaningful exposure reached' : 'below meaningful exposure',
    f.peerMedian === null ? 'too few peers to compare with' : p.C ? `15% or more under its peers (median ${ratio(f.peerMedian)})` : `not 15% under its peers (median ${ratio(f.peerMedian)})`,
    p.D && 'its pattern is saturated',
  ].filter(Boolean).join('; ')}.`;
};
const cell = (x, fn, cur) => (x.value === null ? html`<span class="muted">Not enough data yet</span> <span class="small muted">(${x.why})</span>` : fn(x.value, cur));

function moreNumbers(x, cur) {
  const rows = [
    ['Benchmark', benchText(x.b, cur)],
    ['SSS', cell(x.sss, v => `${score(v)}: ${SSS_READ(v)}${x.sss.dCas !== undefined ? ` (CAS ${x.sss.dCas >= 0 ? '+' : '−'}${ratio(Math.abs(x.sss.dCas))} from the first 30% to the last)` : ''}`)],
    ['IQP', cell(x.iqp, v => `${score(v)}: ${IQP_READ(v)}`)],
    ['CBR', cell(x.cbr, v => `${v.toFixed(1)}: ${x.cbr.label}`)],
    ['CFR', cfrText(x.cfr)],
    ...(x.actual ? [['CVLS', cell(x.cvls, ratio)], ['CPALS', cell(x.cpals, ratio)], ['ROASL', cell(x.roasl, ratio)]] : []),
    ['PCS', cell(x.pcs, v => `${score(v)}: ${m.PCS_LABEL(v)}`)],
    [x.actual ? 'mConv (modelled, for context)' : 'mConv (modelled)', cell(x.mConv, v => v.toFixed(1))],
    ['mCPA', cell(x.mCpa, v => money(v, cur))],
    ['mRM', cell(x.mRm, ratio)],
    ...(x.actual ? [] : [['CVLS, CPALS, ROASL', html`<span class="muted">Not enough data yet</span> <span class="small muted">(${x.cvls.why})</span>`]]),
  ];
  const t = x.t;
  return html`<details class="paid-more"><summary>More numbers</summary>
    <p class="small muted">${t.impressions.toLocaleString('en')} impressions · ${t.clicks.toLocaleString('en')} clicks · ${money(t.spend, cur)} spent${t.conversions !== null ? ` · ${t.conversions.toLocaleString('en')} conversions` : ''} · ${plural(t.days, 'day')}</p>
    <div class="table-wrap"><table class="tbl paid-tbl"><tbody>${rows.map(([k, v]) => html`<tr><th scope="row">${k}</th><td>${v}</td></tr>`)}</tbody></table></div>
  </details>`;
}

function choiceForms(x, again = false) {
  const q = x.proposal.queue;
  const hidden = html`<input type="hidden" name="ad" value="${x.ad.key}"><input type="hidden" name="queue" value="${q}">`;
  return html`<div class="paid-choice">
    <form method="post" action="/paid/choice">${hidden}<input type="hidden" name="verdict" value="accepted"><button class="small">${again ? 'Accept instead' : 'Accept'}</button></form>
    <details class="paid-why"><summary class="button small">${again ? 'Reject instead' : 'Reject'}</summary>
      <form method="post" action="/paid/choice">${hidden}<input type="hidden" name="verdict" value="rejected">
        <label class="paid-note">Why not? (optional)<input name="note" maxlength="200" autocomplete="off"></label><button class="small">Reject</button></form></details>
  </div>`;
}

function proposalBlock(x, choice) {
  const p = x.proposal;
  // A stopped ad's stage line already says it: no second line.
  if (!p.queue) return p.type === 'stopped' ? '' : html`<p class="paid-none">${p.reason}</p>`;
  const q = m.QUEUES[p.queue];
  const chosen = choice?.queue === p.queue ? choice : null;
  return html`<div class="paid-prop">
    <p class="paid-prop-head"><span class="pill tint">Proposed: ${q.label}</span></p>
    <p>${p.reason}</p>
    <p class="small">${q.action} Vetto changes nothing in Ads Manager: a person does it there.</p>
    ${chosen ? html`<p class="small paid-chosen">${chip(chosen.verdict === 'accepted' ? 'ok' : '', paid.VERDICTS[chosen.verdict])} by ${chosen.name || 'someone'}, ${localTime(chosen.created_at)}${chosen.note ? `: “${chosen.note}”` : ''}.</p>
      <details class="paid-change"><summary>Change</summary>${choiceForms(x, true)}</details>` : choiceForms(x)}
  </div>`;
}

function adRow(x, choice) {
  const a = x.ad, cur = a.currency;
  const stage = x.stage.value ? m.STAGES[x.stage.value] : null;
  // The Layer 1 numbers that are not there yet, grouped by why: "CDV, CSR, CCE and CFC: no benchmark cost per click yet".
  const missing = [...Map.groupBy(L1.filter(([k]) => x[k].value === null), ([k]) => x[k].why)]
    .map(([why, list]) => `${list.map(([, label]) => label).join(', ').replace(/, ([^,]*)$/, ' and $1')}: ${why}`);
  return html`<li class="paid-ad" id="${anchor(a.key)}">
    <div class="paid-ad-head">
      <div><b>${a.name || `Ad ${a.ad_id}`}</b>
        <span class="meta">${[a.campaign, objectiveText(a), span(a.start, a.end), `${money(x.t.spend, cur)} spent`, a.pattern ? `pattern: ${a.pattern}` : 'no pattern'].filter(Boolean).join(' · ')}</span></div>
      <div class="paid-pills">${stage ? chip(STAGE_TONE[x.stage.value] || '', stage.label) : html`<span class="pill">No stage yet</span>`}
        ${x.cfr.value === 'high' ? chip('bad', 'Tired') : x.cfr.value === 'medium' ? chip('warn', 'Tiring') : ''}
        <span class="pill">${x.b.source === 'account' ? 'Account benchmark' : 'Default benchmark'}</span></div>
    </div>
    <dl class="paid-nums">${L1.map(([k, label, , fn]) => html`<div><dt>${label}</dt><dd class="${x[k].value === null ? 'none' : ''}">${x[k].value === null ? '–' : fn(x[k].value, cur)}</dd></div>`)}</dl>
    ${missing.length ? html`<p class="paid-missing">Not enough data yet for ${missing.join('; ')}.</p>` : ''}
    ${x.conversionsIgnored ? html`<p class="paid-missing">The ${x.t.conversions.toLocaleString('en')} conversions are ${m.PLATFORMS[a.platform] || a.platform}'s own optimisation event on a ${(m.OBJECTIVES[a.objective] || a.objective).toLowerCase()} ad, such as a click or a page view, not app installs: Vetto shows them and does not count them.</p>` : ''}
    <p class="paid-stage small">${stage ? html`<b>${stage.label}</b>${x.stage.reason ? `: ${x.stage.reason}.` : '.'} ${stage.action}` : html`<b>No stage yet</b>: ${x.stage.why}.`}</p>
    ${proposalBlock(x, choice)}
    ${moreNumbers(x, cur)}
  </li>`;
}

// ---------------------------------------------------------------- the page
function ccrLine(c, cur, spend) {
  if (c.value === null) return html`<p class="paid-ccr small"><b>Budget on one pattern:</b> not enough data yet (${c.why}).</p>`;
  return html`<p class="paid-ccr small">${chip(TIER_TONE[c.tier], `CCR ${c.tier}`)} <b>${pct(c.value, 0)} of the budget (${money(c.value * spend, cur)}) is on one pattern, “${c.pattern}”</b>, across ${plural(c.patterns, 'pattern')}. ${m.CCR_MANDATE[c.tier]}
    ${c.byValue.value !== null ? ` By demand value (CDV), ${pct(c.byValue.value, 0)} is on “${c.byValue.pattern}”.` : ''}</p>`;
}

// The accounts, the one with the most spend first.
const spendOf = a => a.ads.reduce((n, x) => n + x.t.spend, 0);
function accountCard(a, choices) {
  const spend = spendOf(a);
  const cur = a.ads[0]?.ad.currency;
  const list = [...a.ads].sort((x, y) => y.t.spend - x.t.spend);
  return html`<section class="card" id="acct-${anchor(a.key).slice(3)}" aria-labelledby="h-${anchor(a.key)}">
    <div class="card-head"><h2 id="h-${anchor(a.key)}">${a.name} <span class="muted">· ${m.PLATFORMS[a.platform] || a.platform}</span></h2><span class="count">${plural(a.ads.length, 'ad')} · ${money(spend, cur)}</span></div>
    ${ccrLine(a.ccr, cur, spend)}
    <ol class="paid-ads">${list.map(x => adRow(x, choices.get(x.ad.key)))}</ol>
  </section>`;
}

function summaryCard(r, choices) {
  const p = r.portfolio;
  const cur = r.ads[0]?.ad.currency;
  const waiting = r.ads.filter(x => x.proposal.queue && choices.get(x.ad.key)?.queue !== x.proposal.queue);
  const d = p.dsc;
  return html`<section class="card paid-sum" aria-labelledby="sum-h">
    <div class="card-head"><h2 id="sum-h">All paid ads</h2><span class="count">${plural(p.ads, 'ad')} · ${money(p.spend, cur)} · ${span(p.from, p.to)}</span></div>
    <p>${waiting.length ? html`<b>${plural(waiting.length, 'proposal')} ${waiting.length === 1 ? 'waits' : 'wait'} for a yes or a no.</b> <a href="#${anchor(waiting[0].ad.key)}">The first one</a>` : 'No proposal waits for you.'}</p>
    <dl class="paid-reads">
      <div><dt>Which part to work on (DSC)</dt><dd>${chip(DSC_TONE[d.value] || '', m.DSC_STATES[d.value].label)} ${m.DSC_STATES[d.value].text}
        ${d.reasons.length ? html`<ul>${d.reasons.map(x => html`<li>${x[0].toUpperCase()}${x.slice(1)}.</li>`)}</ul>` : ''}</dd></div>
      <div><dt>Diversity with budget (PWDS)</dt><dd>${p.pwds.value === null ? html`<span class="muted">Unavailable: ${p.pwds.why}.</span>`
        : html`${score(p.pwds.value)} <span class="muted">(target 55 or more; ${p.pwds.active} of ${plural(p.pwds.diverse, 'diverse ad')} running)</span>`}</dd></div>
    </dl>
    ${p.notes.length ? html`<ul class="paid-notes">${p.notes.map(n => html`<li>${n}</li>`)}</ul>` : ''}
    <p class="small muted">These numbers describe what the ads did, against a benchmark. The ads were not randomly assigned, so read them as signals to test, not as proof. A benchmark marked “default” is a starting guess until there is history.</p>
    <details class="paid-help"><summary>What the numbers mean</summary>
      <dl class="paid-gloss">${[...L1.map(([, k, text]) => [k, text]), ...MORE].map(([k, text]) => html`<div><dt>${k}</dt><dd>${text}</dd></div>`)}</dl>
      <p class="small muted">After the Creative Measurement System by Raneq Barber (creative-diversity-audit, MIT). Its thresholds are starting points, not laws.</p>
    </details>
  </section>`;
}

const COLUMN_HELP = [
  ['ad_id', true, 'The ad’s id. Export it as text, so a spreadsheet does not round it.'],
  ['day', true, 'One row per ad per day: 2026-10-14.'],
  ['impressions, clicks, spend', true, 'Spend in the account’s currency. Also read: cost, amount spent, link clicks.'],
  ['platform', false, 'tiktok or meta. Or choose it for the whole file below.'],
  ['objective', false, 'As the platform writes it (APP_PROMOTION, OUTCOME_TRAFFIC…). Kept as it is, and mapped to one of six.'],
  ['account, campaign, ad_name', false, 'Shown on the page. The account groups the ads.'],
  ['conversions, conversion_value, currency', false, 'When there are any. Also read: results.'],
  ['pattern', false, 'The idea the ad is built on, in your words. Without it, a Spark Ad on a Vetto post takes its save’s format.'],
  ['post_id', false, 'The TikTok post a Spark Ad runs on, to link it to its piece.'],
];

function importCard(open, primary) {
  return html`<details class="card" id="import" ${open ? raw('open') : ''}><summary>Import numbers <span class="muted">CSV or JSON from Ads Manager</span></summary>
    <p class="small muted">One row per ad per day. Importing the same file again changes nothing; a newer export replaces the days it has. Nothing is sent to TikTok or Meta.</p>
    <form method="post" action="/paid/import" enctype="multipart/form-data" class="stack" data-busy="Reading the file…">
      <label>Export file (.csv or .json, at most 5 MB)<input type="file" name="file" accept=".csv,.json,text/csv,application/json" required></label>
      <label>Platform <select name="platform"><option value="">From the file’s platform column</option>${Object.entries(m.PLATFORMS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label>
      <button class="${primary ? 'primary' : ''}">Import</button>
    </form>
    <details class="paid-cols"><summary>The columns Vetto reads</summary>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Column</th><th>Needed</th><th>What it is</th></tr></thead><tbody>
        ${COLUMN_HELP.map(([k, need, text]) => html`<tr><td><code>${k}</code></td><td>${need ? 'Yes' : 'No'}</td><td>${text}</td></tr>`)}
      </tbody></table></div></details>
  </details>`;
}

function settingsCard(s, open) {
  const field = (p, k, label, hint) => {
    const v = s.typed[p]?.[k];
    const shown = v === undefined ? '' : k === 'cpc' ? String(v) : String(Math.round(v * 10000) / 100);
    return html`<label>${label}<input name="${p}_${k}" inputmode="decimal" maxlength="12" value="${shown}" placeholder="${hint}"></label>`;
  };
  const guess = k => (paid.START[k] === null ? 'none' : String(paid.START[k] * 100));
  return html`<details class="card" id="settings" ${open ? raw('open') : ''}><summary>Settings <span class="muted">On since ${s.at ? localTime(s.at) : 'now'}, by ${nameOf(s.by)}</span></summary>
    <h3>Default benchmarks</h3>
    <p class="small muted">An ad is scored against the account’s own history once there is enough: ${m.MIN.bench.ads} earlier ads of the same platform and objective, with ${m.MIN.bench.impressions.toLocaleString('en')} impressions and ${m.MIN.bench.clicks} clicks. Before that, against these defaults. Empty fields keep Vetto’s starting guess: a ${guess('ctr')}% click rate and a ${guess('cvr')}% conversion rate, from its sample sizes. There is no starting cost per click, so the cost numbers wait for one.</p>
    <form method="post" action="/paid/defaults" class="paid-defaults">
      ${Object.entries(m.PLATFORMS).map(([p, name]) => html`<div class="paid-def-row"><b>${name}</b>
        ${field(p, 'ctr', 'Click rate (%)', guess('ctr'))}${field(p, 'cpc', 'Cost per click', 'none')}${field(p, 'cvr', 'Conversion rate (%)', guess('cvr'))}</div>`)}
      <div class="paid-def-row"><b>All</b><label>Value of one conversion<input name="value" inputmode="decimal" maxlength="12" value="${s.value ?? ''}" placeholder="none"></label></div>
      <div class="form-actions"><button>Save the defaults</button></div>
    </form>
    ${s.typedAt ? html`<p class="small muted">Last typed by ${nameOf(s.typedBy)}, ${localTime(s.typedAt)}.</p>` : ''}
    <h3>Turn off</h3>
    <p class="small muted">The page and its tab go away. The numbers and the choices stay, for when it is turned on again.</p>
    <form method="post" action="/paid/setting"><input type="hidden" name="on" value="0"><button>Turn off</button></form>
  </details>`;
}

function offPage(req) {
  return page(req, 'Paid ads', html`${css}${flash(req)}
    ${pageHead({ title: 'Paid ads', lead: 'Measure TikTok and Meta ads against a fair benchmark, with a proposal for each ad. Off until the team turns it on.' })}
    <section class="card paid-off">
      <h2>Paid measurement is off</h2>
      <p>Turn it on when the first TikTok or Meta ads run. It reads their numbers from an export (CSV or JSON from Ads Manager) and shows, for each ad:</p>
      <ul>
        <li>how it does against a fair benchmark: clicks, their cost and their value (CAS, CDV, CSR, CCE, CFC);</li>
        <li>where it is in its life (Emerging, Peak, Plateau, Declining) and whether it is tiring;</li>
        <li>a proposal: Scale, Replication, Validation, Optimization or Refresh, with the reason in plain words.</li>
      </ul>
      <p>For each account, whether the budget sits on one pattern.</p>
      <p class="small muted">Turning it on changes nothing in your ads. Vetto reads numbers: it never launches, pauses or spends, and every proposal waits for a yes or a no.</p>
      <form method="post" action="/paid/setting"><input type="hidden" name="on" value="1"><button class="primary">Turn on</button></form>
    </section>`);
}

paidRouter.get('/paid', requireUser, async (req, res) => {
  const s = paid.setting();
  if (!s.on) return res.send(offPage(req));
  const data = paid.hasData();
  const r = data ? await paid.report() : null;
  const choices = paid.choices();
  res.send(page(req, 'Paid ads', html`${css}
    ${req.query.import === '1' || req.query.settings === '1' ? '' : flash(req)}
    ${pageHead({ title: 'Paid ads', lead: 'What each ad did against a fair benchmark, and what Vetto proposes for it. Proposals only: Vetto launches and spends nothing.',
      actions: data ? html`<a class="button" href="/paid?import=1#import">Import numbers</a>` : '' })}
    ${tabs(signalTabs(), req.path)}
    ${data ? html`${summaryCard(r, choices)}${[...r.accounts].sort((a, b) => spendOf(b) - spendOf(a)).map(a => accountCard(a, choices))}`
      : html`<div class="empty paid-empty"><p><b>No paid numbers yet.</b></p>
        <p>Export the ads’ numbers from TikTok Ads Manager or Meta Ads Manager, one row per ad per day, and import the file here.</p>
        <ol class="paid-steps"><li>In Ads Manager, open the report of the ads and break it down by day.</li>
          <li>Keep at least the ad id, the day, impressions, clicks and spend (cost). The objective, the campaign and conversions help when they are there.</li>
          <li>Export it as CSV and import it below.</li></ol></div>`}
    ${req.query.import === '1' ? flash(req) : ''}
    ${importCard(!data || req.query.import === '1', !data)}
    ${req.query.settings === '1' ? flash(req) : ''}
    ${settingsCard(s, req.query.settings === '1')}`));
});

paidRouter.post('/paid/setting', requireUser, (req, res) => {
  const on = req.body?.on === '1';
  paid.turn(on, req.user.id);
  back(res, '/paid', on ? 'Paid measurement is on. Next: import an export from Ads Manager.' : 'Paid measurement is off. The numbers stay.');
});

paidRouter.post('/paid/defaults', requireUser, needsOn, (req, res) => {
  try {
    paid.saveDefaults(req.body || {}, req.user.id);
    back(res, '/paid?settings=1#settings', 'Saved the default benchmarks.');
  } catch (e) { back(res, '/paid?settings=1#settings', e.message, true); }
});

paidRouter.post('/paid/import', requireUser, needsOn, (req, res) => {
  const to = '/paid?import=1#import';
  upload.single('file')(req, res, async err => {
    if (err) return back(res, to, err.code === 'LIMIT_FILE_SIZE' ? 'The file is too large: an export is at most 5 MB.' : `The upload failed: ${err.message}`, true);
    if (!req.file?.size) return back(res, to, 'Choose the export file first.', true);
    try {
      const p = await paid.plan([{ name: req.file.originalname || 'export.csv', text: req.file.buffer.toString('utf8') }], { platform: req.body?.platform || null });
      if (p.problems.length) {
        const shown = p.problems.slice(0, 4).join(' ');
        return back(res, to, `Nothing imported. ${shown}${p.problems.length > 4 ? ` And ${p.problems.length - 4} more.` : ''}`, true);
      }
      const n = paid.apply(p, { userId: req.user.id });
      const note = p.unmapped.length ? ` Not mapped yet: ${p.unmapped.join(', ')} (scored on the defaults).` : '';
      back(res, '/paid', n.added || n.updated
        ? `Imported ${plural(n.ads, 'ad')}: ${plural(n.added, 'new day')}, ${plural(n.updated, 'day')} changed.${note}`
        : `Nothing new: every day of this file is already here.${note}`);
    } catch (e) { back(res, to, e.message, true); }
  });
});

paidRouter.post('/paid/choice', requireUser, needsOn, (req, res) => {
  const key = String(req.body?.ad || '');
  try {
    const verdict = String(req.body?.verdict || '');
    const queue = String(req.body?.queue || '');
    paid.choose(key, queue, verdict, { userId: req.user.id, note: req.body?.note });
    back(res, `/paid#${anchor(key)}`, `${paid.VERDICTS[verdict]}: ${m.QUEUES[queue].label}. Nothing changes in Ads Manager by itself.`);
  } catch (e) { back(res, `/paid#${anchor(key)}`, e.message, true); }
});
