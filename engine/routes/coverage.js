// Signal → Coverage (lib/coverage.js, 9 Dec 2026): what the press and the web wrote about the brand, collected once a
// day from free sources, with the person's yes or no on what the gate was unsure of, and the share of voice.
//   GET  /coverage                     the list (?show=mentions|to_check|off), the share of voice, what is searched
//   POST /coverage                     a pasted link { url, title?, outlet?, published_on?, note? }
//   POST /coverage/settings            { on, terms, competitors, feeds } (one per line)
//   POST /coverage/collect             collect now (free)
//   POST /coverage/items/:id           the person's check { keep: yes|no, note? }
//   POST /coverage/score               pull-through, paid: { confirm: 1 } after the estimate (lib/coverage-score.js)
//   POST /coverage/scores/:id          the person's check on a verdict { found: yes|no }
import { Router } from 'express';
import { html, raw, page, pageHead, flash } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as coverage from '../lib/coverage.js';
import * as score from '../lib/coverage-score.js';

export const coverageRouter = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  const [p, qs] = to.split('?');
  res.redirect(`${p}?${qs ? `${qs}&` : ''}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const plural = (n, one1, many) => `${n} ${n === 1 ? one1 : many}`;
const SHOW = [['all', 'All'], ['mentions', 'Mentions'], ['to_check', 'To check'], ['off', 'Not about us']];
const secs = ms => `${(ms / 1000).toFixed(1)} s`;
const money = x => (Number(x) > 0 && Number(x) < 0.005 ? 'under $0.01' : `$${(Math.round(Number(x) * 100) / 100).toFixed(2)}`);

// The key messages card: pull-through, per message, the paid run behind its estimate, and the "lost" to check.
function scoreCard(sc) {
  const e = sc.estimate, r = sc.last_run, pt = sc.pull_through;
  return html`<section class="card" id="score"><h2>Key messages</h2>
    <div class="stats">
      <div class="stat"><b>${pt.pct === null ? '–' : `${pt.pct}%`}</b><span>pull-through</span></div>
      <div class="stat"><b>${pt.carried} of ${pt.scored}</b><span>scored mentions carry one</span></div>
      <div class="stat"><b>${sc.to_check.length}</b><span>lost, to check</span></div>
    </div>
    ${sc.by_message.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Message</th><th>Carried</th></tr></thead><tbody>
      ${sc.by_message.map(m => html`<tr><td>${m.main ? html`<b>Main:</b> ` : ''}${m.message}</td><td>${m.carried} of ${m.scored} (${m.pct}%)</td></tr>`)}
    </tbody></table></div>` : html`<p class="small muted">Each mention is read against its outreach list's key messages (Stage → Outreach): word for word, in other words, or lost.</p>`}
    ${r ? html`<p class="small muted">Last run: ${r.status === 'running' ? 'running' : r.status === 'error' ? html`<span class="warn">stopped: ${r.error}</span>` : 'done'}, ${r.pairs} checks${r.usd !== null && r.usd !== undefined ? `, ${money(r.usd)}` : `, estimate ${money(r.estimate_usd)}`}.</p>` : ''}
    ${e.pairs ? html`<form method="post" action="/coverage/score" class="grid-form">
      <p class="span2">${e.text}.${e.no_messages ? ` ${e.no_messages} more ${e.no_messages === 1 ? 'mention has' : 'mentions have'} no key messages to check.` : ''}</p>
      ${sc.keys ? html`<label class="check span2"><input type="checkbox" name="confirm" value="1" required> Yes, run it for about ${money(e.usd)}</label>
        <div class="form-actions"><button class="primary">Score them</button></div>`
        : html`<p class="small muted span2">Scoring needs the Cloudflare keys on this server.</p>`}
    </form>` : html`<p class="small muted">${e.text}${e.no_messages ? ` ${e.no_messages} ${e.no_messages === 1 ? 'mention has' : 'mentions have'} no key messages: write them on the outreach list.` : ''}</p>`}
    ${sc.to_check.length ? html`<h3>Lost, to check</h3><p class="small muted">The model can miss a message. Read the article: is it there?</p>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Article</th><th>Message</th><th>Check</th></tr></thead><tbody>
      ${sc.to_check.map(t => html`<tr><td><a href="${t.url}" target="_blank" rel="noopener noreferrer">${t.title || t.url}</a><span class="meta">${t.outlet || ''}</span></td>
        <td>${t.message}${t.quote ? html`<span class="meta">Closest: “${t.quote}”</span>` : ''}</td>
        <td><form method="post" action="/coverage/scores/${t.id}" class="inline-form"><button class="link" name="found" value="yes">It is there</button>
          <button class="link" name="found" value="no">Lost</button></form></td></tr>`)}
      </tbody></table></div>` : ''}
  </section>`;
}

const when = iso => (iso ? iso.slice(0, 16).replace('T', ' ') : 'never');

function checkForm(i, show) {
  return html`<form method="post" action="/coverage/items/${i.id}" class="inline-form">
    <input type="hidden" name="show" value="${show}">
    <button class="link" name="keep" value="yes" ${i.checked === 'yes' ? raw('disabled') : ''}>About us</button>
    <button class="link" name="keep" value="no" ${i.checked === 'no' ? raw('disabled') : ''}>Not about us</button></form>`;
}

function sovCard(sov, s) {
  if (!s.competitors.length) return html`<p class="small muted">Name 1 to 4 competitors below to see the share of voice: the same search for each, ours ÷ all.</p>`;
  if (!sov || sov.rows.length < 2) return html`<p class="small muted">The share of voice comes with the next collect.</p>`;
  return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Items, last 7 days</th></tr></thead><tbody>
    ${sov.rows.map(r => html`<tr><td>${r.ours ? html`<b>${r.term}</b> (us)` : r.term}</td><td>${r.n}</td></tr>`)}
  </tbody></table></div>
  <p class="small muted">Counted on ${sov.day} from ${s.share_sources.map(x => coverage.SOURCES[x]).join(' and ')}, the sources that answered for every name.${s.share_sources.length > 1 ? ' An article both found counts twice, for everyone alike.' : ''}</p>`;
}

coverageRouter.get('/coverage', requireUser, (req, res) => {
  const show = SHOW.some(([k]) => k === req.query.show) ? req.query.show : 'all';
  const d = coverage.list({ show });
  const s = d.settings, c = d.counts, sov = d.share_of_voice;
  const on = coverage.due();
  res.send(page(req, 'Coverage', html`
    ${flash(req)}
    ${pageHead({ title: 'Coverage', lead: `What the press and the web wrote about ${s.terms[0] || 'the brand'}, collected each day from free sources while a push is on. Vetto pays for nothing here.` })}
    <section class="card">
      <div class="stats">
        <div class="stat"><b>${c.mentions_7d}</b><span>mentions, last 7 days</span></div>
        <div class="stat"><b>${c.to_check}</b><span>to check</span></div>
        <div class="stat"><b>${sov?.share ?? '–'}${sov?.share !== null && sov?.share !== undefined ? '%' : ''}</b><span>share of voice</span></div>
      </div>
      <p class="small muted">${on ? 'Collected each day.' : 'Not collecting each day: turn it on below, or open an outreach list (Stage → Outreach).'} Last collect: ${when(s.last_run)}.</p>
      ${s.last_calls.length ? html`<p class="small muted">${s.last_calls.map((c, i) => html`${i ? ' · ' : ''}${coverage.SOURCES[c.source] || c.source}${c.source === 'rss' ? '' : ` for ${c.term}`}: ${c.error ? html`<span class="warn">${c.error}</span>` : plural(c.items, 'item', 'items')}, ${secs(c.ms)}${c.tries > 1 ? ', on the second try' : ''}`)}</p>` : ''}
      <form method="post" action="/coverage/collect"><button class="primary">Collect now</button> <span class="small muted">Free; it can take a minute with competitors.</span></form>
    </section>
    <section class="card" id="items">
      <div class="card-head"><h2>The list</h2>
        <nav class="chips">${SHOW.map(([k, l]) => html`<a href="/coverage?show=${k}#items" class="chip ${k === show ? 'on' : ''}" ${k === show ? raw('aria-current="page"') : ''}>${l}</a>`)}</nav></div>
      ${d.items.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>What</th><th>Day</th><th>Source</th><th>Check</th></tr></thead><tbody>
        ${d.items.map(i => html`<tr><td><a href="${i.url}" target="_blank" rel="noopener noreferrer">${i.title || i.url}</a><span class="meta">${i.outlet || ''}${i.to_check ? ' · the brand is not in the title: about us?' : ''}${i.checked === 'no' ? ' · not about us' : ''}</span>${i.note ? html`<span class="meta">${i.note}</span>` : ''}</td>
          <td>${i.published_on || i.found_at?.slice(0, 10) || '–'}</td><td>${i.source_label}</td><td>${checkForm(i, show)}</td></tr>`)}
      </tbody></table></div>` : html`<p class="small muted">${show === 'all' ? 'Nothing yet. Collect now, or paste a link below.' : 'Nothing here.'}</p>`}
      <p class="small muted">${coverage.NOT_SEARCHED}</p>
    </section>
    <section class="card" id="paste"><h2>Paste a link</h2>
      <form method="post" action="/coverage" class="grid-form">
        <label class="span2">Link <input name="url" type="url" required maxlength="1000" placeholder="https://"></label>
        <label>Title <input name="title" maxlength="300" placeholder="optional"></label>
        <label>Outlet <input name="outlet" maxlength="80" placeholder="optional, e.g. Time Out"></label>
        <label>Day it came out <input name="published_on" type="date"></label>
        <div class="form-actions"><button class="primary">Add to the list</button></div>
      </form>
    </section>
    ${scoreCard(score.summary())}
    <section class="card" id="sov"><h2>Share of voice</h2>${sovCard(sov, s)}</section>
    <section class="card" id="settings"><h2>What is searched</h2>
      <form method="post" action="/coverage/settings" class="grid-form">
        <label class="span2">The brand's name as people write it, one per line (at most 3)
          <textarea name="terms" rows="2" required>${s.terms.join('\n')}</textarea></label>
        <label class="span2">Competitors, one per line (at most 4)
          <textarea name="competitors" rows="3">${s.competitors.join('\n')}</textarea></label>
        <label class="span2">Alert feeds, one RSS link per line (Google Alerts or Talkwalker Alerts, delivered "to RSS feed"; at most 5)
          <textarea name="feeds" rows="2" placeholder="https://www.google.com/alerts/feeds/…">${s.feeds.join('\n')}</textarea></label>
        <label class="check"><input type="checkbox" name="on" value="1" ${s.on ? raw('checked') : ''}> Collect each day, even with no open outreach list</label>
        <div class="form-actions"><button class="primary">Save</button></div>
      </form>
    </section>`));
});

coverageRouter.post('/coverage', requireUser, (req, res) => {
  try {
    const i = coverage.add(req.body || {}, req.user.id);
    back(res, '/coverage#items', `Added ${i.title || i.outlet || 'the link'}.`);
  } catch (e) { back(res, '/coverage#paste', e.message, true); }
});

coverageRouter.post('/coverage/settings', requireUser, (req, res) => {
  try {
    const b = req.body || {};
    coverage.saveSettings({ terms: b.terms, competitors: b.competitors, feeds: b.feeds, on: b.on === '1' });
    back(res, '/coverage#settings', 'Saved what is searched.');
  } catch (e) { back(res, '/coverage#settings', e.message, true); }
});

coverageRouter.post('/coverage/collect', requireUser, async (req, res) => {
  try {
    const r = await coverage.collect();
    back(res, '/coverage#items', `Collected: ${plural(r.new, 'new item', 'new items')}${r.unsure ? `, ${r.unsure} to check` : ''}.${r.errors.length ? ` Not reached: ${r.errors.join(' · ')}` : ''}`, r.errors.length > 0 && !r.new);
  } catch (e) { back(res, '/coverage', e.message, true); }
});

coverageRouter.post('/coverage/items/:id', requireUser, (req, res) => {
  const show = SHOW.some(([k]) => k === req.body?.show) ? req.body.show : 'all';
  try {
    const i = coverage.check(req.params.id, req.body || {});
    back(res, `/coverage?show=${show}#items`, `${i.title || i.url}: ${i.checked === 'yes' ? 'about us' : 'not about us'}.`);
  } catch (e) { back(res, `/coverage?show=${show}#items`, e.message, true); }
});

coverageRouter.post('/coverage/score', requireUser, (req, res) => {
  try {
    const r = score.start({ confirm: req.body?.confirm === '1' ? true : req.body?.confirm, userId: req.user.id });
    back(res, '/coverage#score', `Scoring ${r.pairs} checks, about ${money(r.estimate_usd)}. Reload in a minute.`);
  } catch (e) { back(res, '/coverage#score', e.message, true); }
});

coverageRouter.post('/coverage/scores/:id', requireUser, (req, res) => {
  try {
    const s = score.check(req.params.id, req.body || {}, req.user.id);
    back(res, '/coverage#score', s.found === 'yes' ? 'Marked: the message is there.' : 'Marked: lost.');
  } catch (e) { back(res, '/coverage#score', e.message, true); }
});
