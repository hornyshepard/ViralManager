// What Vetto did: the trace of every request (lib/runs.js), in two views (VETTO.md section 13, phase 2). It sits in
// Core, after the test file.
//   GET /core/trace          the brand's last requests that changed something, from the app or from Claude: when, where it
//                            came from, who, what, how many steps, what it cost and how long it took
//   GET /core/trace/:id      one request, step by step: the readable view ("here is what I did and why"), and for an
//                            admin the full one (what ran, what it read and saved, the row behind each step, errors)
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { html, page, pageHead, tabs, BRAND_TABS, chip, localTime } from '../lib/html.js';
import { one } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import * as runs from '../lib/runs.js';

export const traceRouter = Router();

const usd = n => (n ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n < 1 ? 4 : 2 }) : 'free');
const secs = ms => (ms == null ? '' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', id)?.name || null : null);
const isAdmin = req => req.user?.role === 'admin';
const WHERE = { web: 'In the app', mcp: 'From Claude (MCP)', api: 'Through the API', job: 'A background job' };

// The action, in words. An action not listed keeps its route's words.
const ACTION_WORDS = {
  'stage.decide': 'Decided on a stage', 'stage.save': 'Saved a stage', 'stage.recommend': 'Asked Vetto for its view of a stage',
  'spend.check': 'Checked the budget before paying', 'cost.add': 'Wrote down a cost', 'brand.create': 'Added a brand',
  'scan.start': 'Started the brand scan', 'scan.mark': 'Marked a scan finding', 'scan.update': 'Updated the scan',
  'link.make': 'Made a tracked link', 'experiment.start': 'Started an experiment', 'experiment.update': 'Changed an experiment',
  'experiment.arm.add': 'Added an arm to an experiment', 'experiment.arm.stop': 'Stopped an arm', 'experiment.day.save': 'Saved a day\'s numbers',
  'lens.watch': 'Changed what the radar watches', 'lens.scan': 'Ran a trend scan',
};
export const actionWords = a => ACTION_WORDS[a] || a;

// A step, in words: what kind of thing happened, then what it was about.
const VERB = {
  claude: s => `Claude wrote: ${s.name.replace(/_/g, ' ')}`,
  picture: s => `Made a picture (${s.name.replace(/_/g, ' ')})`,
  decide: s => ({ 'decide/keep': 'Recorded a yes', 'decide/veto': 'Recorded a veto', 'decide/why': 'Kept the reason', 'decide/pick': 'Recorded a pick', 'decide/undo': 'Undid a decision' }[s.name] || `Recorded a decision (${s.name.split('/')[1]})`),
  change: s => `Changed something (${s.name.split('/')[1]})`,
  cost: s => ({ 'cost/outside': 'Wrote down an outside cost', 'cost/trend_scan': 'Paid for a trend scan' }[s.name] || 'Recorded a cost'),
  outcome: s => `Recorded a result (${s.name.split('/')[1]})`,
  save: s => `Saved (${s.name})`,
};
export const stepWords = s => (VERB[s.kind] || (x => x.name))(s);
const about = s => {
  if (!s.subject) return '';
  const [type, id] = String(s.subject).split(':');
  return `${type.replace(/_/g, ' ')}${id ? ` ${id}` : ''}`;
};

traceRouter.get('/core/trace', requireUser, (req, res) => {
  const list = runs.list({ brandId: B(), limit: 100 });
  const total = list.reduce((a, r) => a + (r.usd || 0), 0);
  const fromClaude = list.filter(r => r.path === 'mcp').length;
  const body = html`${tabs(BRAND_TABS, req.path)}
    ${pageHead({ title: 'What Vetto did', lead: 'Every request that changed something, in the app or from Claude, with each step it took, what it cost and how long it took. The same request shows the same steps, wherever it was made.' })}
    <div class="stats">
      <div class="stat"><b>${list.length}</b><span>requests shown (the last 100)</span></div>
      <div class="stat"><b>${fromClaude}</b><span>from Claude through the MCP</span></div>
      <div class="stat"><b>${usd(total)}</b><span>spent in them</span></div>
    </div>
    ${list.length ? html`<div class="card table-wrap"><table>
      <thead><tr><th>When</th><th>Where</th><th>Who</th><th>What</th><th>Steps</th><th>Cost</th><th>Time</th></tr></thead>
      <tbody>${list.map(r => html`<tr>
        <td><a href="/core/trace/${r.id}">${localTime(r.started_at)}</a></td>
        <td>${WHERE[r.path] || r.path}</td>
        <td>${nameOf(r.actor_id) || html`<span class="muted">–</span>`}</td>
        <td>${actionWords(r.action)}${r.status >= 400 ? html` ${chip('bad', 'stopped')}` : ''}</td>
        <td>${r.steps}</td><td>${usd(r.usd)}</td><td>${secs(r.ms)}</td></tr>`)}</tbody></table></div>`
    : html`<p class="card empty">Nothing yet. Every request that changes something will show here, with its steps.</p>`}`;
  res.send(page(req, 'What Vetto did', body));
});

traceRouter.get('/core/trace/:id', requireUser, (req, res) => {
  const r = runs.get(String(req.params.id), B());
  if (!r) return res.status(404).send(page(req, 'Not found', html`<p class="card empty">This request is not in this brand's trace.</p>`));
  const st = runs.steps(r.id);
  const full = isAdmin(req) && req.query.view === 'full';
  const body = html`${tabs(BRAND_TABS, '/core/trace')}
    ${pageHead({ back: '/core/trace', title: actionWords(r.action), lead: `${WHERE[r.path] || r.path}${nameOf(r.actor_id) ? `, by ${nameOf(r.actor_id)}` : ''}, ${localTime(r.started_at)}. ${st.length} ${st.length === 1 ? 'step' : 'steps'}, ${usd(r.usd)}, ${secs(r.ms) || 'still running'}.` })}
    ${isAdmin(req) ? html`<p class="small"><a href="/core/trace/${r.id}${full ? '' : '?view=full'}">${full ? 'Show the readable view' : 'Show the full view'}</a></p>` : ''}
    ${!st.length ? html`<p class="card empty">No step was recorded: the request saved nothing and paid nothing.</p>`
    : full ? html`<div class="card table-wrap"><table>
        <thead><tr><th>#</th><th>Kind</th><th>Name</th><th>Subject</th><th>Read</th><th>Saved</th><th>Cost</th><th>Time</th><th>Row</th><th>Error</th></tr></thead>
        <tbody>${st.map(s => html`<tr><td>${s.n}</td><td>${s.kind}</td><td><code>${s.name}</code></td><td>${s.subject || ''}</td><td>${s.read || ''}</td>
          <td>${s.saved || ''}</td><td>${s.usd == null ? '' : usd(s.usd)}</td><td>${secs(s.ms)}</td><td><code>${s.ref || ''}</code></td><td>${s.ok ? '' : s.error || 'failed'}</td></tr>`)}</tbody>
      </table></div>
      <p class="small muted">Request <code>${r.id}</code> · route <code>${r.route || ''}</code> · answer ${r.status ?? 'none yet'} · client ${r.client || 'browser'}</p>`
    : html`<ol class="card">${st.map(s => html`<li>${stepWords(s)}${about(s) ? html` <span class="muted">· ${about(s)}</span>` : ''}
        <small class="muted"> ${[s.usd ? usd(s.usd) : '', secs(s.ms)].filter(Boolean).join(', ')}</small>${s.ok ? '' : html` ${chip('bad', 'stopped here')}`}</li>`)}</ol>`}`;
  res.send(page(req, actionWords(r.action), body));
});
