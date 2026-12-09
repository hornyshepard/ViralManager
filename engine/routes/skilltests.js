// The skills test pages: start one from a sprint, vote blind, and read the result once the vote is closed (lib/skilltests.js).
import { Router } from 'express';
import { one, json } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { html, raw, page, pageHead, flash, pct, localTime } from '../lib/html.js';
import { requireUser, requireApprover } from '../lib/auth.js';
import * as skilltests from '../lib/skilltests.js';
import { ARMS, SETS, FAMILY_LABELS } from '../lib/skilltests.js';
import { usd, secs } from '../lib/trace.js';
import * as swaptest from '../lib/swaptest.js';
import { canApprove } from '../lib/brand-request.js';
import { RETIRED_NOTE } from './sprints.js';

export const skillTestsRouter = Router();
const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);

const STATUS = { pending: ['writing', 'warn'], voting: ['voting', 'warn'], closed: ['closed', 'ok'], error: ['failed', 'bad'] };
export const testPill = t => html`<span class="pill ${STATUS[t.status]?.[1] || 'muted'}">${STATUS[t.status]?.[0] || t.status}</span>`;
export const testName = t => `${t.task === 'lines' ? 'Lines' : 'Concepts'}: ${json(t.arms, []).map(a => ARMS[a].label).join(' vs ')}`;
const tokens = n => (n === null || n === undefined ? '–' : Math.round(n).toLocaleString('en'));

// One item as voters see it: the text and its kind, never the side that wrote it.
export function itemCard(i) {
  const d = json(i.detail, {});
  return i.kind === 'line'
    ? html`<article class="swipe-card" data-swipe><p class="small muted">${FAMILY_LABELS[d.family] || 'Line'}</p><h2 class="hook">${i.text}</h2></article>`
    : html`<article class="swipe-card" data-swipe><p class="small muted">${d.format || ''}</p><h2 class="hook">${i.text}</h2>${d.mechanism ? html`<p class="muted">${d.mechanism}</p>` : ''}</article>`;
}

// The sprint page's section: past tests and, for an admin, the form to start one.
export function sprintSection(s, admin) {
  const tests = skilltests.forSprint(s.id);
  const busy = skilltests.running();
  return html`<section class="card" id="skills-test">
    <div class="card-head"><h2>Skills test <span class="count">${tests.length}</span></h2></div>
    <p class="small muted">This sprint written with and without the skill system (the slip-box and the ADC knowledge base), then voted blind by the panel and the team. It shows whether the skills make the work better, and what each side costs and how long it takes.</p>
    ${tests.length ? html`<ul class="plain">${tests.map(t => html`<li><a href="/skill-tests/${t.id}">#${t.id} · ${testName(t)}</a> ${testPill(t)} <span class="small muted">${localTime(t.created_at)}</span></li>`)}</ul>` : ''}
    ${admin ? html`<form method="post" action="/sprints/${s.id}/skill-tests" class="grid-form">
      <label>What to write <select name="task"><option value="lines">Lines: 12 per side, about a minute each</option><option value="concepts">Concepts: 12 per side, 2-3 minutes each</option></select></label>
      <label>Sides <select name="set"><option value="two">Without skills vs with skills</option><option value="three">Without, slip-box only, with skills</option></select></label>
      <label>Runs per side <select name="runs">${[1, 2, 3].map(n => html`<option value="${n}">${n}</option>`)}</select></label>
      <label>The vote closes after (hours) <input name="hours" type="number" min="1" max="168" value="48"></label>
      <div class="span2 form-actions"><button class="primary" ${busy ? raw('disabled') : ''}>${busy ? 'A test is being written…' : 'Write every side and open the vote'}</button></div>
    </form>` : ''}
  </section>`;
}

skillTestsRouter.post('/sprints/:id/skill-tests', requireUser, requireApprover, (req, res) => {
  const s = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!s) return res.status(404).send('Not found');
  if (skilltests.running()) return back(res, `/sprints/${s.id}#skills-test`, 'A test is already being written. Wait for it to finish.', true);
  const id = skilltests.create(s.id, req.body, req.user.id);
  res.redirect(`/skill-tests/${id}`);
});

skillTestsRouter.get('/skill-tests/:id', requireUser, (req, res) => {
  skilltests.closeExpired();
  const t = skilltests.get(Number(req.params.id));
  if (!t) return res.status(404).send('Not found');
  const s = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', t.sprint_id, B());
  const { core, words } = brandCtx();
  const admin = canApprove(req);
  const arms = json(t.arms, []);
  const r = ['voting', 'closed'].includes(t.status) ? skilltests.results(t.id) : null;
  const p = skilltests.progress(t.id);
  const mine = skilltests.nextItem({ userId: req.user.id }, { testId: t.id });
  res.send(page(req, `Skills test #${t.id}`, html`
    ${flash(req)}
    ${pageHead({ back: [`/sprints/${s.id}#skills-test`, `Sprint ${s.number}`], title: `Skills test #${t.id}`, pill: testPill(t),
      lead: `${testName(t)} · ${t.task === 'lines' ? '12 lines' : '12 concepts'} per side${t.runs > 1 ? `, ${t.runs} runs` : ''} · "${s.core_message}"` })}
    ${RETIRED_NOTE}
    <section class="card"><h2>What each side got</h2>
      <ul class="plain">${arms.map(a => html`<li><b>${ARMS[a].label}</b>: ${ARMS[a].help}.</li>`)}</ul>
      <p class="small muted">Every side gets the same rulebook, sprint, Radar saves, test evidence and base instructions, and the same model. Only the skill system changes. The copy check and the votes are applied the same way to every side.</p>
    </section>
    ${t.status === 'pending' ? html`<section class="card"><p><b>In progress:</b> ${t.stage || 'starting'}.</p><p class="small muted">The vote opens by itself when every side is written.</p></section>` : ''}
    ${t.status === 'error' ? html`<section class="card"><p class="bad-text">${t.error}</p>
      ${admin ? html`<form method="post" action="/skill-tests/${t.id}/delete"><button class="link danger">Delete this test</button></form>` : ''}</section>` : ''}
    ${t.status === 'voting' ? html`<section class="card"><div class="card-head"><h2>The vote</h2><span class="small muted">closes ${localTime(t.closes_at)}</span></div>
      <div class="stats"><div class="stat"><b>${p.votes}</b><span>votes</span></div><div class="stat"><b>${p.voters}</b><span>voters</span></div><div class="stat"><b>${p.items}</b><span>items</span></div></div>
      <p>${mine.item ? html`<a class="button primary" href="/skill-tests/${t.id}/vote">Vote (${mine.left} left for you)</a>` : 'You have voted on every item.'}</p>
      <p class="small muted">The panel votes through their personal links from the <a href="/gates/panel">Gate 2 page</a>: after any open concepts, they get this test's items, one at a time, in their own order, with no side shown. The sides and the result show only when the vote is closed.</p>
      ${admin ? html`<form method="post" action="/skill-tests/${t.id}/close"><button>Close the vote now</button></form>` : ''}</section>` : ''}
    ${t.status === 'closed' && r ? html`
      <section class="card"><h2>Result</h2>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Side</th><th class="num">Items</th><th class="num">Votes</th><th class="num">"Yes"</th><th class="num">Copy flags</th><th class="num">Only ${core.name}</th><th class="num">ADC notes per item</th></tr></thead>
        <tbody>${r.byArm.map(a => html`<tr><td><b>${a.label}</b><br><span class="small muted">${a.help}</span></td><td class="num">${a.items}</td><td class="num">${a.votes}</td>
          <td class="num"><b>${pct(a.share)}</b> <span class="small muted">${a.yes}/${a.votes}</span></td><td class="num">${a.flagged}/${a.items}</td>
          <td class="num"><b>${pct(a.swap.share)}</b> <span class="small muted">${a.swap.ours}/${a.swap.clear}${a.swap.unclear ? `, ${a.swap.unclear} unclear` : ''}</span></td><td class="num">${a.cited.toFixed(1)}</td></tr>`)}</tbody></table></div>
        ${r.pairs.map(x => { const n = x.wins + x.losses; const cls = x.p !== null && x.p < 0.05 ? (x.wins > x.losses ? 'ok' : 'bad') : 'muted';
          return html`<div class="verdict ${cls}">${n + x.ties ? html`${x.wins} of ${n + x.ties} voters said yes more often to <b>${ARMS[x.a].label}</b>, ${x.losses} to ${ARMS[x.b].label}${x.ties ? `, ${x.ties} the same to both` : ''}.${x.p !== null ? ` Sign test p = ${x.p.toFixed(3)}.` : ''}` : `No voter has voted on both ${ARMS[x.a].label} and ${ARMS[x.b].label}.`}</div>`; })}
        <p class="small muted">Each voter counts once per pair of sides: did they say yes more often to one side? One person's many votes are still one person. The sign test gives how likely a split this uneven would be if neither side were better: under 0.05 is the usual bar, and with 8 voters a 7 to 1 split is p = 0.070. Copy flags are the deterministic copy check (generic words, dashes, dead openers and the rest). They follow the slip-box, so the side with the slip-box is expected to have fewer.</p>
        <p class="small muted"><b>Only ${core.name}</b> is the swap test, a measure of how branded each side writes, not a goal: branding is a choice per piece, and a human piece with no brand is fine. Claude judged every item in calls of its own, all sides mixed and none named, and asked whether another brand could post it unchanged (any ${words.domain} app, or any brand). ${core.name}'s name was hidden from it, since brand codes can be put on anything. A verdict without the quoted words that cause it is unclear and left out of the share. ${r.swapCost.n ? `The check took ${r.swapCost.n} call${r.swapCost.n > 1 ? 's' : ''}, ${usd(r.swapCost.total)}.` : ''}</p>
      </section>
      <section class="card"><h2>Best rated</h2>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Item</th><th>Side</th><th class="num">"Yes"</th></tr></thead>
        <tbody>${r.top.map(i => html`<tr><td class="concept-cell"><b>${i.text}</b><span class="meta">${i.kind === 'line' ? FAMILY_LABELS[i.detail.family] || 'Line' : i.detail.format || ''}${i.detail.angle ? ` · ${i.detail.angle}` : ''}</span></td>
          <td>${ARMS[i.arm].label}</td><td class="num">${pct(i.share)} <span class="small muted">${i.yes}/${i.n}</span></td></tr>`)}</tbody></table></div>
      </section>
      ${arms.map(a => { const its = r.items.filter(i => i.arm === a); return html`<details class="card add"><summary><b>${ARMS[a].label}</b>: all ${its.length} items</summary>
        <ul class="plain">${its.map(i => html`<li><b>${i.text}</b> <span class="small muted">${i.n ? `${pct(i.share)} yes of ${i.n}` : 'no votes'}${i.detail.angle ? ` · ${i.detail.angle}` : ''}</span>
          ${i.detail.message_link ? html`<span class="meta">${i.detail.message_link}</span>` : ''}
          ${i.flags.length ? html`<span class="meta bad-text">${i.flags.join(', ')}</span>` : ''}
          ${i.swap_test ? html`<span class="meta">swap test: ${swaptest.badge(i.swap_test)}</span>` : ''}</li>`)}</ul></details>`; })}` : ''}
    ${r ? html`<section class="card"><h2>Cost and speed</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Side</th><th class="num">Generations</th><th class="num">Time (median)</th><th class="num">Tokens in</th><th class="num">Tokens out</th><th class="num">Cost per generation</th></tr></thead>
      <tbody>${r.byArm.map(a => html`<tr><td>${a.label}</td><td class="num">${a.generations}</td><td class="num">${secs(a.ms)}</td><td class="num">${tokens(a.input)}</td><td class="num">${tokens(a.output)}</td><td class="num">${usd(a.cost)}</td></tr>`)}</tbody></table></div>
      <p class="small muted">From the generation log. Tokens out include Claude's thinking. Cost at Anthropic's list prices, in US dollars. Demo runs call no model, so they are not logged. <code>npm run gen:report</code> in <code>engine</code> prints the same for every task.</p>
    </section>` : ''}
    ${admin && t.status === 'closed' ? html`<form method="post" action="/skill-tests/${t.id}/delete"><button class="link danger">Delete this test and its votes</button></form>` : ''}
  `, { refresh: t.status === 'pending' ? 5 : 0 }));
});

skillTestsRouter.get('/skill-tests/:id/vote', requireUser, (req, res) => {
  const t = skilltests.get(Number(req.params.id));
  if (!t) return res.status(404).send('Not found');
  const { item, left } = skilltests.nextItem({ userId: req.user.id }, { testId: t.id });
  res.send(page(req, `Vote · skills test #${t.id}`, html`
    ${flash(req)}
    ${pageHead({ back: [`/skill-tests/${t.id}`, `Skills test #${t.id}`], title: 'Would you send this to your group chat?',
      lead: item ? `${left} left. Each item on its own; you do not see which side wrote it.` : '' })}
    ${item ? html`<section class="swipe-wrap">${itemCard(item)}
      <form method="post" action="/skill-tests/${t.id}/vote" class="stack">
        <input type="hidden" name="item_id" value="${item.id}">
        <input name="reason" maxlength="300" placeholder="Why? (optional)">
        <div class="row swipe-buttons"><button class="no" name="vote" value="0">No</button><button class="yes" name="vote" value="1">Yes, I'd send it</button></div>
      </form></section>`
    : html`<section class="card"><p>${t.status === 'voting' ? 'You have voted on every item. Thank you.' : 'This vote is not open.'}</p><p><a href="/skill-tests/${t.id}">Back to the test</a></p></section>`}`));
});

skillTestsRouter.post('/skill-tests/:id/vote', requireUser, (req, res) => {
  const ok = skilltests.vote(req.body.item_id, { userId: req.user.id }, req.body.vote === '1', req.body.reason);
  if (!ok) return back(res, `/skill-tests/${Number(req.params.id)}`, 'This vote is closed.', true);
  res.redirect(`/skill-tests/${Number(req.params.id)}/vote`);
});

skillTestsRouter.post('/skill-tests/:id/close', requireUser, requireApprover, (req, res) => {
  skilltests.close(Number(req.params.id));
  back(res, `/skill-tests/${Number(req.params.id)}`, 'The vote is closed. The result is below.');
});

skillTestsRouter.post('/skill-tests/:id/delete', requireUser, requireApprover, (req, res) => {
  const t = skilltests.get(Number(req.params.id));
  if (!t) return res.status(404).send('Not found');
  if (t.status === 'pending' || t.status === 'voting') return back(res, `/skill-tests/${t.id}`, 'Close the vote first.', true);
  skilltests.remove(t.id);
  back(res, `/sprints/${t.sprint_id}#skills-test`, `Skills test #${t.id} deleted.`);
});
