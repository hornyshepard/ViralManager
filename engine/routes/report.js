// Signal → Report (lib/monthly-report.js, 10 Dec 2026; PR 7 of research/strategy-next/PLAN.md): one month of the brand on
// one page, for a manager. Read-only and free.
//   GET /report             this month so far (?month=YYYY-MM for another), with a link to the month before and after
//   GET /report.txt         the same report as plain text, to paste in an email or a chat
import { Router } from 'express';
import { html, page, pageHead, chip } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as report from '../lib/monthly-report.js';

export const reportRouter = Router();

const nf = n => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }));
const usd = n => (n === null || n === undefined ? '–' : `$${Number(n).toFixed(2)}`);
const plural = (n, one1, many = `${one1}s`) => `${n} ${n === 1 ? one1 : many}`;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

function monthNav(p) {
  return html`<p class="small"><a href="/report?month=${p.prev}">← ${report.label(p.prev)}</a>${p.next ? html` · <a href="/report?month=${p.next}">${report.label(p.next)} →</a>` : ''}
    · <a href="/report.txt?month=${p.key}">As plain text</a></p>`;
}

function goalsCard(gs) {
  return html`<section class="card" id="goals"><h2>Goals</h2>
    ${gs.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Goal</th><th class="num">Started at</th><th class="num">Now</th><th class="num">Target</th><th>By</th></tr></thead><tbody>
      ${gs.map(g => html`<tr><td>${g.main ? html`<b>${g.name}</b>` : g.name}<span class="meta">${g.counts || ''}${g.share === null ? '' : ` · ${g.share}% of the way`}</span></td>
        <td class="num">${g.baseline === null ? 'unknown' : nf(g.baseline)}</td><td class="num">${nf(g.latest)}</td><td class="num">${nf(g.target)}</td><td>${g.until}</td></tr>`)}
    </tbody></table></div>` : html`<p class="small muted">No goal yet: the Goals stage of the test file sets it.</p>`}
  </section>`;
}

function workCard(w) {
  return html`<section class="card" id="work"><h2>What went out</h2>
    <p>${plural(w.posts, 'post')}, ${`${w.linked}`} with their link, ${`${w.measured}`} with numbers${w.views === null ? '' : `, ${nf(w.views)} views in all`}.${w.batches ? ` ${plural(w.batches, 'new batch', 'new batches')} on the board.` : ''}</p>
    ${w.top.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Post</th><th>Posted</th><th class="num">Views</th></tr></thead><tbody>
      ${w.top.map(t => html`<tr><td>${t.url ? html`<a href="${t.url}" target="_blank" rel="noopener noreferrer">${host(t.url)} ↗</a>` : 'no link'}</td><td>${t.posted_on}</td><td class="num">${nf(t.views)}</td></tr>`)}
    </tbody></table></div>` : html`<p class="small muted">${w.posts ? 'No post of the month has its numbers yet (Signal → Numbers).' : 'Nothing was marked as posted this month.'}</p>`}
  </section>`;
}

function earnedCard(e) {
  return html`<section class="card" id="earned"><h2>Press and outreach</h2>
    <div class="stats">
      <div class="stat"><b>${e.mentions === null ? '–' : `${e.mentions}`}</b><span>mentions</span></div>
      <div class="stat"><b>${e.pull_through ? `${e.pull_through.pct}%` : '–'}</b><span>${e.pull_through ? `key messages carried, ${e.pull_through.carried} of ${e.pull_through.scored}` : 'key messages carried (not scored)'}</span></div>
      <div class="stat"><b>${`${e.outreach.written}`}</b><span>people written to, ${`${e.outreach.covered}`} covered it</span></div>
    </div>
    ${e.share_of_voice?.share !== null && e.share_of_voice?.share !== undefined ? html`<p class="small">Share of voice: ${e.share_of_voice.share}% of the mentions of the brand and the named competitors, last 7 days.</p>` : ''}
    <p class="small muted">From Signal → Coverage (free sources and pasted links) and Stage → Outreach. Instagram, TikTok, paywalled print and broadcast are counted only when pasted.</p>
  </section>`;
}

function strategiesCard(s) {
  if (!s.picked.length && !s.vetoed.length && !s.open) return '';
  return html`<section class="card" id="strategies"><h2>Strategies</h2>
    ${s.picked.length ? html`<p><b>Picked:</b></p><ul>${s.picked.map(x => html`<li>${x.title}</li>`)}</ul>` : ''}
    ${s.vetoed.length ? html`<p><b>Vetoed:</b></p><ul>${s.vetoed.map(x => html`<li>${x.title}${x.reason ? html` <span class="muted">(${x.reason})</span>` : ''}</li>`)}</ul>` : ''}
    ${s.open ? html`<p class="small muted">${plural(s.open, 'idea')} still to decide on <a href="/core/test/strategies">Strategies</a>.</p>` : ''}
  </section>`;
}

function moneyCard(m) {
  return html`<section class="card" id="money"><h2>Money</h2>
    <div class="stats">
      <div class="stat"><b>${usd(m.spent_usd)}</b><span>Vetto's work${m.cap_usd === null ? '' : ` of a ${usd(m.cap_usd)} cap`}</span></div>
      <div class="stat"><b>${usd(m.ads_usd)}</b><span>ads${m.ads_cap_usd === null ? '' : ` of a ${usd(m.ads_cap_usd)} cap`}</span></div>
    </div>
    ${m.parts ? html`<p class="small muted">Words ${usd(m.parts.text)} · pictures and video ${usd(m.parts.media)} · scans ${usd(m.parts.trend)}.</p>` : ''}
  </section>`;
}

function decisionsCard(d) {
  return html`<section class="card" id="decisions"><h2>Decisions</h2>
    <p>${`${d.yes}`} yes, ${`${d.no}`} no${d.list.length < d.yes + d.no ? `; the latest ${d.list.length} below` : ''}.</p>
    ${d.list.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Day</th><th>Decision</th><th>In their words</th></tr></thead><tbody>
      ${d.list.map(x => html`<tr><td>${x.at}</td><td>${chip(x.verdict === 'yes' ? 'ok' : 'bad', x.verdict === 'yes' ? 'Yes' : 'No')} ${x.what}</td><td>${x.words ? `“${x.words}”` : '–'}${x.who ? html`<span class="meta">${x.who}</span>` : ''}</td></tr>`)}
    </tbody></table></div>` : ''}
  </section>`;
}

reportRouter.get('/report', requireUser, async (req, res) => {
  const r = await report.report({ month: req.query.month });
  const p = r.period;
  const body = html`
    ${pageHead({ title: `Report, ${p.label}`, lead: r.headline })}
    ${monthNav(p)}
    ${p.partial ? html`<p class="small muted">The month is not over: this is the report so far.</p>` : ''}
    ${goalsCard(r.goals)}
    ${workCard(r.work)}
    ${earnedCard(r.earned)}
    ${strategiesCard(r.strategies)}
    ${moneyCard(r.money)}
    ${decisionsCard(r.decisions)}
    ${r.next ? html`<section class="card" id="next"><h2>Next</h2><p><a href="${r.next.href}">${r.next.label}</a></p>${r.next.why ? html`<p class="small muted">${r.next.why}</p>` : ''}</section>` : ''}
    <section class="card" id="text"><h2>To send</h2>
      <p class="small muted">The same report in plain words, to paste in an email or a chat. Vetto sends nothing.</p>
      <textarea readonly rows="14" aria-label="The report as plain text">${report.text(r)}</textarea>
    </section>`;
  res.send(page(req, `Report, ${p.label}`, body));
});

reportRouter.get('/report.txt', requireUser, async (req, res) => {
  const r = await report.report({ month: req.query.month });
  res.type('text/plain; charset=utf-8').send(report.text(r));
});
