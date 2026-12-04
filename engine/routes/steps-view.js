// What Vetto did (lib/steps.js, phase 2 of the ordering plan): the step log for a person, in Core.
//   GET /core/steps   the brand's work, newest first. One Claude conversation's calls are one piece of work; an action in
//                     the app is one on its own. Each line is a plain sentence from a fixed table; a piece opens to the
//                     full record of every step (request number, what it read, what it saved, cost, time, how it ended).
//                     ?source=app|mcp|api narrows it.
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { html, page, pageHead, tabs, BRAND_TABS, chip, localTime } from '../lib/html.js';
import { one } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import * as steps from '../lib/steps.js';

export const stepsViewRouter = Router();

const FROM = { app: 'In the app', mcp: 'From Claude (MCP)', api: 'Through the API' };
const TONE = { done: ['ok', 'Done'], refused: ['bad', 'Refused'], stopped: ['warn', 'Stopped'], failed: ['bad', 'Failed'], cut: ['warn', 'Cut off'], running: ['', 'Running'] };
const ended = s => { const [tone, word] = TONE[s] || ['', s]; return chip(tone, word); };
const usd = x => (x ? `$${x < 0.01 ? x.toFixed(4) : x.toFixed(2)}` : '$0');
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', id)?.name || `person ${id}` : 'nobody signed in');
const writesText = w => w.map(x => (x.more ? `+${x.more} more` : x.id ? `${x.table} #${x.id}` : `${x.table} (${x.op} ${x.n})`)).join(', ') || 'nothing';

function full(s) {
  return html`<details class="small"><summary class="muted">Full record</summary>
    <dl class="muted">
      <dt>Request</dt><dd><code>${s.request}</code> · ${s.method} <code>${s.action}</code> · HTTP ${s.http ?? '–'} · ${s.ms ?? '–'} ms</dd>
      ${s.tool ? html`<dt>Tool</dt><dd><code>${s.tool}</code>${s.skill ? html` · skill <code>${s.skill}</code>` : ''}</dd>` : ''}
      <dt>Read</dt><dd>${s.reads.join(', ') || 'nothing logged'}</dd>
      <dt>Saved</dt><dd>${writesText(s.writes)}</dd>
      <dt>Cost</dt><dd>${usd(s.cost_usd)}</dd>
      ${s.stop ? html`<dt>Why it ended</dt><dd>${s.stop}</dd>` : ''}
    </dl></details>`;
}

function piece(g) {
  const title = g.conversation ? `A conversation in Claude · ${g.steps.length} ${g.steps.length === 1 ? 'step' : 'steps'}` : g.steps[0].says;
  return html`<details class="card">
    <summary>${ended(g.ended)} <span>${title}</span>
      <small class="muted">${FROM[g.source] || g.source} · ${nameOf(g.user_id)} · ${localTime(g.from)}${g.skills.length ? ` · ${g.skills.join(', ')}` : ''} · ${usd(g.cost_usd)}</small></summary>
    <ol>${g.steps.map(s => html`<li>${s.says} <small class="muted">${localTime(s.at)}</small>${full(s)}</li>`)}</ol>
  </details>`;
}

stepsViewRouter.get('/core/steps', requireUser, (req, res) => {
  const source = FROM[req.query.source] ? req.query.source : null;
  const work = steps.work(B(), { limit: 40, source });
  const spent = work.reduce((a, g) => a + g.cost_usd, 0);
  const filters = [['', 'All'], ['app', 'App'], ['mcp', 'Claude'], ['api', 'API']]
    .map(([k, label]) => (k === (source || '') ? html`<b>${label}</b>` : html`<a href="/core/steps${k ? `?source=${k}` : ''}">${label}</a>`));
  const body = html`${tabs(BRAND_TABS, req.path)}
    ${pageHead({ title: 'What Vetto did', lead: 'Every action in this brand, from the app or from Claude: what was read, what was saved, what it cost and how it ended. A conversation in Claude is one piece of work; open it for every step.' })}
    <div class="stats">
      <div class="stat"><b>${work.length}</b><span>pieces of work shown</span></div>
      <div class="stat"><b>${work.filter(g => g.ended !== 'done').length}</b><span>did not end as done</span></div>
      <div class="stat"><b>${usd(spent)}</b><span>spent in them</span></div>
    </div>
    <p class="small">${filters.map((f, i) => html`${i ? ' · ' : ''}${f}`)}</p>
    ${work.length ? work.map(piece) : html`<div class="empty">Nothing logged yet. Every action that changes something, and every call from Claude, shows here.</div>`}`;
  res.send(page(req, 'What Vetto did', body));
});
