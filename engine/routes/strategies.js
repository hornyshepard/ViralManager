// Core → Test file → Strategies (lib/strategies.js, 10 Dec 2026; PR 5 of research/strategy-next/PLAN.md): the ways to reach
// the goals, a part of the Goals stage. The criteria first, then Vetto's proposal (the PESO mix and 3 to 5 ideas, each
// scored on those criteria), the team's own ideas, and what was picked or vetoed before.
//   GET  /core/test/strategies                   the page
//   POST /core/test/strategies/propose           { confirm: 1, ask? }: Vetto proposes, one Claude call after the yes
//   POST /core/test/strategies/ideas             the team's own idea { kind, title, serves?, why?, headline?, key_messages?, measure? }
//   POST /core/test/strategies/ideas/:id/decide  { verdict: picked|vetoed, reason, account? }: owner, editor or staff
import { Router } from 'express';
import { html, raw, page, pageHead, tabs, BRAND_TABS, flash, chip } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as strategies from '../lib/strategies.js';
import * as goals from '../lib/goals.js';
import * as board from '../lib/board.js';

export const strategiesRouter = Router();

const HERE = '/core/test/strategies';
const roleOf = req => req.membership?.role ?? null;
const canDecide = req => ['owner', 'editor', 'staff'].includes(roleOf(req));
const back = (res, part, msg, bad = false) => res.redirect(`${HERE}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
const TONE = { open: 'warn', picked: 'ok', vetoed: 'bad' };
const money = x => `$${(Math.round(Number(x) * 100) / 100).toFixed(2)}`;
const shortLabel = { strategy: 'Fit', distinct: 'Distinct', brand_link: 'Brand', cost: 'Cost', risk: 'Risk' };

function scoreLine(s) {
  const parts = strategies.CRITERIA.filter(c => s?.[c.key]).map(c => `${shortLabel[c.key]} ${s[c.key]}`);
  return parts.length ? parts.join(' · ') : '';
}

function decideForms(i, accounts) {
  const many = i.kind === 'activation' && accounts.length > 1;
  return html`<div class="grid-form">
    <form method="post" action="${HERE}/ideas/${i.id}/decide" class="inline-form">
      <input type="hidden" name="verdict" value="picked">
      ${many ? html`<label>Batch on <select name="account">${accounts.map(a => html`<option value="${a.id}">${a.name}</option>`)}</select></label>` : ''}
      <button class="primary">Pick</button>
    </form>
    <form method="post" action="${HERE}/ideas/${i.id}/decide" class="inline-form">
      <input type="hidden" name="verdict" value="vetoed">
      <label>Why not <input name="reason" maxlength="200" required placeholder="e.g. Not now, the budget is for the launch"></label>
      <button>Veto</button>
    </form>
  </div>`;
}

function ideaCard(i, { accounts, decide }) {
  const sc = scoreLine(i.score);
  return html`<article class="card" id="idea-${i.id}">
    <p class="small muted">${chip('tint', i.kind_label)} ${chip(TONE[i.decision], strategies.DECISIONS[i.decision])}${i.origin === 'team' ? ' · the team\'s idea' : ''}</p>
    <h3>${i.title}</h3>
    ${i.serves ? html`<p class="small"><b>Serves:</b> ${i.serves}</p>` : ''}
    ${i.why ? html`<p>${i.why}</p>` : ''}
    ${i.format ? html`<p class="small"><b>Format:</b> ${i.format}</p>` : ''}
    ${i.headline ? html`<p class="small"><b>Headline it hopes to earn:</b> “${i.headline}”</p>` : ''}
    ${i.key_messages.length ? html`<p class="small"><b>Key messages</b></p><ol class="small">${i.key_messages.map(m => html`<li>${m}</li>`)}</ol>` : ''}
    ${sc ? html`<p class="small"><b>Scores:</b> ${sc}</p>` : ''}
    ${i.measure ? html`<p class="small"><b>Says it worked:</b> ${i.measure}</p>` : ''}
    ${i.notes.length ? html`<p class="small muted">Rests on ${i.notes.join(', ')}</p>` : ''}
    ${i.decision === 'vetoed' && i.reason ? html`<p class="small"><b>Why not:</b> ${i.reason}</p>` : ''}
    ${i.outreach_list_id ? html`<p class="small"><a href="/outreach#list-${i.outreach_list_id}">Its outreach list →</a></p>` : ''}
    ${i.batch_id ? html`<p class="small"><a href="/batches/${i.batch_id}">Its batch on the board →</a></p>` : ''}
    ${i.decision === 'open' && decide ? decideForms(i, accounts) : ''}
  </article>`;
}

function pesoTable(peso) {
  const rows = Object.entries(strategies.PESO).filter(([k]) => peso?.[k]);
  if (!rows.length) return '';
  return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Reach</th><th>From</th></tr></thead><tbody>
    ${rows.map(([k, label]) => html`<tr><td>${label}</td><td>${peso[k]}</td></tr>`)}
  </tbody></table></div>${peso.why ? html`<p class="small muted">${peso.why}</p>` : ''}`;
}

strategiesRouter.get(HERE, requireUser, (req, res) => {
  const o = strategies.overview();
  const decide = canDecide(req);
  const accounts = board.accounts().filter(a => !a.archived_at);
  const gs = goals.list().filter(g => g.status === 'approved');
  const p = o.latest;
  const body = html`${tabs(BRAND_TABS, '/core/test')}
    ${pageHead({ back: ['/core/test', 'Test file'], title: 'Strategies', lead: 'The ways to reach the goals: content, ads, activation, PR, partnership, creators. Vetto proposes 3 to 5, scored on criteria fixed first; the team picks or vetoes each, a veto with a reason. Nothing is sent or paid from here.' })}
    ${flash(req)}
    <div class="stats">
      <div class="stat"><b>${`${o.counts.ideas}`}</b><span>ideas</span></div>
      <div class="stat"><b>${`${o.counts.picked}`}</b><span>picked</span></div>
      <div class="stat"><b>${`${o.counts.vetoed}`}</b><span>vetoed</span></div>
    </div>
    <section class="card" id="criteria"><h2>The criteria</h2>
      <p class="small muted">Fixed before any idea is scored. Each is 1 to 5, and higher is better.</p>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Criterion</th><th>Means</th></tr></thead><tbody>
        ${o.criteria.map(c => html`<tr><td>${c.label}</td><td>${c.means}</td></tr>`)}
      </tbody></table></div>
    </section>
    <section class="card" id="proposal"><h2>Vetto's proposal</h2>
      ${p ? html`<p class="small muted">${p.created_at ? p.created_at.slice(0, 16).replace('T', ' ') : ''}${p.cost_usd !== null && p.cost_usd !== undefined ? ` · ${money(p.cost_usd)}` : ''}${p.asked ? ` · asked: “${p.asked}”` : ''}</p>
        ${p.summary ? html`<p>${p.summary}</p>` : ''}
        ${pesoTable(p.peso)}
        ${p.no_ideas_why ? html`<p><b>No ideas this time:</b> ${p.no_ideas_why}</p>` : ''}`
    : html`<p class="small muted">${gs.length ? 'No proposal yet.' : 'Set the goals first (Test file → Goals): every idea serves a goal.'}</p>`}
      ${decide && o.can_propose && gs.length ? html`<form method="post" action="${HERE}/propose" class="grid-form">
        <label class="span2">Anything Vetto should know (optional) <input name="ask" maxlength="500" placeholder="e.g. We open a second shop in March"></label>
        <label class="check span2"><input type="checkbox" name="confirm" value="1" required> Yes, one Claude call for about ${money(o.estimate_usd)}, under the brand's cap</label>
        <div class="form-actions"><button class="primary">${p ? 'Propose again' : 'Propose ideas'}</button></div>
      </form>` : decide && gs.length ? html`<p class="small muted">Proposing needs a Claude key on this server. In Claude, the Vetto MCP can do it.</p>` : ''}
    </section>
    ${p?.ideas.length ? p.ideas.map(i => ideaCard(i, { accounts, decide })) : ''}
    <section class="card" id="own"><h2>Your own idea</h2>
      ${decide ? html`<form method="post" action="${HERE}/ideas" class="grid-form">
        <label>Kind <select name="kind">${Object.entries(strategies.KINDS).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
        <label>Serves <select name="serves">${gs.length ? gs.map(g => html`<option value="${g.id}" ${g.main ? raw('selected') : ''}>${g.name}</option>`) : html`<option value="">no goal yet</option>`}</select></label>
        <label class="span2">The idea in one line <input name="title" maxlength="120" required placeholder="e.g. A pop-up stand at the spring market"></label>
        <label class="span2">Why it moves the goal <input name="why" maxlength="600"></label>
        <label class="span2">For PR: the headline it hopes to earn <input name="headline" maxlength="160"></label>
        <label class="span2">For PR: key messages, one per line, the main one first (at most 4)
          <textarea name="key_messages" rows="3"></textarea></label>
        <label class="span2">What says it worked <input name="measure" maxlength="200" placeholder="e.g. 40 sign-ups from the stand's link"></label>
        <div class="form-actions"><button class="primary">Add the idea</button></div>
      </form>` : html`<p class="small muted">An owner or an editor adds ideas.</p>`}
    </section>
    ${o.team.map(i => ideaCard(i, { accounts, decide }))}
    ${o.earlier.length ? html`<section class="card" id="earlier"><h2>Decided before</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Idea</th><th>Decision</th><th>Why not</th></tr></thead><tbody>
        ${o.earlier.map(i => html`<tr><td>${i.kind_label}: ${i.title}</td><td>${chip(TONE[i.decision], strategies.DECISIONS[i.decision])}</td><td>${i.reason || '–'}</td></tr>`)}
      </tbody></table></div></section>` : ''}
    <p class="small muted">A pick or a veto here is the same as one in the chat: both go to the decision log and the taste log, and Vetto reads the vetoes before it proposes again. A picked PR idea opens an outreach list with its key messages; a picked activation opens a batch on the board.</p>`;
  res.send(page(req, 'Strategies', body));
});

strategiesRouter.post(`${HERE}/propose`, requireUser, async (req, res) => {
  if (!canDecide(req)) return back(res, 'proposal', 'Only the brand\'s owner or an editor asks Vetto for ideas.', true);
  const b = req.body || {};
  if (String(b.confirm) !== '1') return back(res, 'proposal', `Tick the yes first: it is one Claude call, about ${money(strategies.PROPOSE_USD)}.`, true);
  try {
    const r = await strategies.propose({ ask: b.ask }, req.user.id);
    const n = r.proposal.ideas.length;
    back(res, 'proposal', n ? `Vetto proposed ${n} idea${n === 1 ? '' : 's'}.${r.dropped.length ? ` ${r.dropped.length} dropped for breaking a rule.` : ''}` : `No ideas: ${r.proposal.no_ideas_why}`);
  } catch (e) { back(res, 'proposal', e.message || 'Vetto could not propose.', true); }
});

strategiesRouter.post(`${HERE}/ideas`, requireUser, (req, res) => {
  if (!canDecide(req)) return back(res, 'own', 'Only the brand\'s owner or an editor adds ideas.', true);
  try {
    const i = strategies.addOwn(req.body || {}, req.user.id);
    back(res, `idea-${i.id}`, `Added: ${i.title}.`);
  } catch (e) { back(res, 'own', e.message, true); }
});

strategiesRouter.post(`${HERE}/ideas/:id/decide`, requireUser, (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!canDecide(req)) return back(res, `idea-${id}`, 'Only the brand\'s owner or an editor picks or vetoes an idea.', true);
  const b = req.body || {};
  try {
    const r = strategies.decide(id, { verdict: b.verdict, reason: b.reason, account: b.account || null, said_in: 'page',
      words: b.reason || (b.verdict === 'picked' ? 'Pick' : null), request: res.get('X-Vetto-Request') || null }, req.user.id);
    const made = r.outreach_list_id ? ' Its outreach list is open: add the people to write to.' : r.batch_id ? ' Its batch is on the board.' : r.batch_note ? ` ${r.batch_note}` : '';
    back(res, `idea-${id}`, r.idea.decision === 'picked' ? `Picked: ${r.idea.title}.${made}` : `Vetoed: ${r.idea.title}. The reason is in the taste log.`);
  } catch (e) { back(res, `idea-${id}`, e.message, true); }
});
