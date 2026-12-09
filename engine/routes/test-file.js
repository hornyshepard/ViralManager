// The test file in the app (lib/stages.js, 30 Nov 2026): the brand's eight stages from research to content, written from
// Claude (routes/api.js, tools/vetto-mcp), read and decided here. It sits in Core, after "What we found": the research
// stage starts from the brand scan, and the stages say who the brand is and how its test runs. Measure (the ninth row)
// is Signal → Experiments, where the numbers are.
//   GET  /core/test                  one row per stage (status as a dot and a word, version, summary, what is missing, the
//                                    last update, who saved it); a row opens to the latest version, readable, and its history
//                                    with every veto's reason (?open=<stage> opens one)
//   GET  /core/test/goals/:id        one goal, in the open (lib/goal-view.js, phase 5): baseline, target, last day, the
//                                    latest number and where it came from, its pieces with their numbers, the money against
//                                    the caps, the decisions with the person's words, the next step. The same answer as
//                                    GET /api/v1/goals/:id and the MCP's vetto_scoreboard { goal }.
//   POST /core/test/:stage/decide    { verdict: approved|vetoed, reason, version }: the team's word, through the same
//                                    stages.decide the API uses, so a veto goes to the taste log. Owner, editor or staff.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { html, raw, page, pageHead, tabs, BRAND_TABS, flash, chip, localTime, nextBar } from '../lib/html.js';
import { brandNext } from '../lib/next.js';
import { one } from '../lib/db.js';
import * as goals from '../lib/goals.js';
import * as goalView from '../lib/goal-view.js';
import * as stages from '../lib/stages.js';
import * as ex from '../lib/experiments.js';
import * as strategies from '../lib/strategies.js';

export const testFileRouter = Router();

const roleOf = req => req.membership?.role ?? null;
const canDecide = req => ['owner', 'editor', 'staff'].includes(roleOf(req));

const CSS_FILE = path.join(import.meta.dirname, '..', 'public', 'test-file.css');
const cssVersion = () => { try { return Math.round(fs.statSync(CSS_FILE).mtimeMs).toString(36); } catch { return '0'; } };
const css = () => raw(`<link rel="stylesheet" href="/static/test-file.css?v=${cssVersion()}">`);

// The state of a stage, as a dot and a word (DESIGN.md, "The Dot And Word Rule").
const STATUS = { empty: ['', 'Empty'], proposed: ['warn', 'Proposed'], approved: ['ok', 'Approved'], vetoed: ['bad', 'Vetoed'], skipped: ['', 'Not needed'] };
// Only the brand's owner (or the Vetto team) marks a stage as not needed (lib/stages.js skip).
const canSkip = req => ['owner', 'staff'].includes(roleOf(req));
const statusChip = s => { const [tone, word] = STATUS[s] || ['', s]; return html`<span class="tf-status">${chip(tone, word)}</span>`; };

const LINK = /^https?:\/\/[^\s]+$/i;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const ext = href => html`<a href="${href}" target="_blank" rel="noopener noreferrer">${host(href)} ↗</a>`;
const words = k => { const s = String(k).replace(/_/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', Number(id))?.name || null : null);
const savedBy = v => (v.status === 'skipped' ? `Marked not needed${nameOf(v.decided_by) ? ` by ${nameOf(v.decided_by)}` : ''}`
  : v.author === 'vetto' ? 'Vetto, its own proposal' : `From the chat${nameOf(v.made_by) ? `, ${nameOf(v.made_by)}` : ''}`);

// ---------------------------------------------------------------- a body, readable
// Lists and objects become sections, a link becomes a link, a finding is its text with its source after it. Nothing
// is shown as JSON, past a depth the rest is cut.
function value(v, depth = 0) {
  if (v === null || v === undefined || v === '') return html`<span class="muted">–</span>`;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') return v.toLocaleString('en-GB');
  if (typeof v === 'string') return LINK.test(v.trim()) ? ext(v.trim()) : v;
  if (depth > 5) return html`<span class="muted">…</span>`;
  if (Array.isArray(v)) {
    if (!v.length) return html`<span class="muted">none</span>`;
    return html`<ul class="tf-list">${v.map(x => html`<li>${item(x, depth + 1)}</li>`)}</ul>`;
  }
  return fields(v, depth + 1);
}
function item(x, depth) {
  if (x && typeof x === 'object' && !Array.isArray(x)) {
    const keys = Object.keys(x);
    // a finding, an ad message: the words, then where they come from
    if ('text' in x && keys.every(k => ['text', 'source', 'brand'].includes(k))) {
      return html`${x.brand ? html`<b>${x.brand}</b>: ` : ''}${value(x.text, depth)}${x.source ? html` <span class="tf-src">${value(x.source, depth)}</span>` : ''}`;
    }
    return fields(x, depth);
  }
  return value(x, depth);
}
function fields(o, depth) {
  const entries = Object.entries(o);
  if (!entries.length) return html`<span class="muted">–</span>`;
  return html`<dl class="tf-fields">${entries.map(([k, v]) => html`<dt>${words(k)}</dt><dd>${value(v, depth)}</dd>`)}</dl>`;
}
const countOf = v => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : null);
// The top parts of a body, each its own fold. A long body (a research with many findings) opens with every part closed.
function bodyParts(body) {
  const entries = Object.entries(body || {});
  if (!entries.length) return html`<p class="muted">The body is empty.</p>`;
  const long = JSON.stringify(body).length > 3000;
  return entries.map(([k, v]) => {
    const n = countOf(v);
    return html`<details class="tf-part" ${long ? '' : raw('open')}><summary><b>${words(k)}</b>${n !== null ? html` <span class="muted">${n}</span>` : ''}</summary>
      <div class="tf-part-body">${Array.isArray(v) || (v && typeof v === 'object') ? value(v) : html`<p>${value(v)}</p>`}</div></details>`;
  });
}

// What Vetto added to a version it wrote itself (lib/prompts/stage.js): its recommendations, what it noticed, what it asks.
function vettoSaid(v) {
  const x = v.vetto || {};
  const recs = x.recommendations || [], ins = x.insights || [], qs = x.questions || [];
  if (!recs.length && !ins.length && !qs.length) return '';
  return html`<div class="tf-vetto">
    ${recs.length ? html`<h4>Vetto recommends</h4><ul class="tf-list">${recs.map(r => html`<li>${r.text}${r.why ? html`<small class="muted">Why: ${r.why}</small>` : ''}${r.rests_on ? html`<small class="muted">Rests on: ${r.rests_on}</small>` : ''}</li>`)}</ul>` : ''}
    ${ins.length ? html`<h4>Vetto noticed</h4><ul class="tf-list">${ins.map(s => html`<li>${s}</li>`)}</ul>` : ''}
    ${qs.length ? html`<h4>Vetto asks</h4><ul class="tf-list">${qs.map(s => html`<li>${s}</li>`)}</ul>` : ''}
  </div>`;
}

const SAID = { page: 'on this page', chat: 'in the chat with Claude', api: 'through the API' };

// The owner's "not needed": the stage is skipped, with why; saving a version later brings it back.
function skipForm(req, k, v) {
  if (!canSkip(req) || v?.status === 'skipped') return '';
  const label = stages.STAGES[k].label;
  return html`<form method="post" action="/core/test/${k}/decide" class="tf-veto"><input type="hidden" name="verdict" value="skipped">
      <label class="tf-why"><span>Not needed for this brand</span><input name="reason" required maxlength="500" placeholder="Why, in your own words" autocomplete="off"></label>
      <button type="submit" class="small" aria-label="Mark ${label} as not needed">Mark not needed</button></form>`;
}

// The yes and the veto, on the version shown (so a version saved meanwhile is never decided by mistake).
function decideForms(req, k, v) {
  if (v.status === 'skipped') return html`<p class="small muted">The owner marked this stage as not needed. Saving a new version from the chat brings it back.</p>`;
  if (!canDecide(req)) return html`<p class="small muted">An owner or an editor approves or vetoes a stage.</p>`;
  const label = stages.STAGES[k].label;
  return html`<div class="tf-decide">
    ${v.status !== 'approved' ? html`<form method="post" action="/core/test/${k}/decide"><input type="hidden" name="version" value="${v.version}">
      <button type="submit" name="verdict" value="approved" class="small" aria-label="Approve ${label} version ${v.version}">Approve v${v.version}</button></form>` : ''}
    ${v.status !== 'vetoed' ? html`<form method="post" action="/core/test/${k}/decide" class="tf-veto"><input type="hidden" name="version" value="${v.version}"><input type="hidden" name="verdict" value="vetoed">
      <label class="tf-why"><span>Why not</span><input name="reason" required maxlength="500" placeholder="In your own words" autocomplete="off"></label>
      <button type="submit" class="small danger" aria-label="Veto ${label} version ${v.version}">Veto v${v.version}</button></form>` : ''}
    ${skipForm(req, k, v)}
  </div>`;
}

function historyList(hist) {
  if (hist.length < 2 && !hist.some(h => h.reason)) return '';
  return html`<details class="tf-part"><summary><b>History</b> <span class="muted">${hist.length} ${hist.length === 1 ? 'version' : 'versions'}</span></summary>
    <ol class="tf-history">${hist.map(h => html`<li>
      <span class="tf-hist-h"><b>v${h.version}</b>${statusChip(h.status)}<span class="meta">${localTime(h.created_at)} · ${savedBy(h)}</span></span>
      ${h.summary ? html`<span>${h.summary}</span>` : ''}
      ${h.decided_at ? html`<small class="muted">${STATUS[h.status]?.[1] || h.status} ${localTime(h.decided_at)}${nameOf(h.decided_by) ? ` by ${nameOf(h.decided_by)}` : ''}${h.said_in ? ` · ${SAID[h.said_in] || h.said_in}` : ''}</small>` : ''}
      ${h.decided_at && h.words && h.words !== h.reason ? html`<small class="muted">“${h.words}”</small>` : ''}
      ${h.reason ? html`<small class="tf-reason">Why: ${h.reason}</small>` : ''}
    </li>`)}</ol></details>`;
}

// One stage: the row, and when it opens, the latest version and its history.
function stageRow(req, s, open) {
  const k = s.stage;
  const hist = s.status === 'empty' ? [] : stages.history(k);
  const v = hist[0] || null;
  const head = html`<span class="tf-n">${s.n}</span>
    <span class="tf-h"><b>${s.label}</b>${statusChip(s.status)}${s.version ? html`<span class="meta">v${s.version}${s.approved_version && s.approved_version !== s.version ? ` · v${s.approved_version} approved` : ''}</span>` : ''}</span>
    <span class="tf-sum">${s.summary || html`<span class="muted">${s.status === 'empty' ? 'Nothing saved yet. Claude writes it in the chat.' : 'No summary.'}</span>`}
      ${v ? html`<small class="muted">${localTime(s.updated_at)} · ${savedBy(v)}</small>` : ''}
      ${v && v.status === 'vetoed' && v.reason ? html`<small class="tf-reason">Vetoed: ${v.reason}</small>` : ''}
      ${v && s.missing.length ? html`<small class="tf-missing">Missing: ${s.missing.join(' · ')}</small>` : ''}</span>`;
  if (!v && !canSkip(req)) return html`<li class="tf-row is-empty" id="s-${k}"><div class="tf-line"><span class="tf-gap"></span>${head}</div></li>`;
  if (!v) return html`<li class="tf-row is-empty" id="s-${k}"><details ${open ? raw('open') : ''}><summary class="tf-line">${head}</summary>
    <div class="tf-open"><div class="tf-decide">${skipForm(req, k, null)}</div></div></details></li>`;
  return html`<li class="tf-row is-${s.status}" id="s-${k}"><details ${open ? raw('open') : ''}><summary class="tf-line">${head}</summary>
    <div class="tf-open">
      ${decideForms(req, k, v)}
      ${s.missing.length ? html`<div class="tf-gaps"><h4>What is missing</h4><ul class="tf-list">${s.missing.map(m => html`<li>${m}</li>`)}</ul></div>` : ''}
      ${v.status === 'skipped' ? '' : html`<h3>Version ${v.version}</h3>
      ${bodyParts(v.body)}`}
      ${vettoSaid(v)}
      ${v.sources?.length ? html`<details class="tf-part"><summary><b>Sources</b> <span class="muted">${v.sources.length}</span></summary><div class="tf-part-body">${value(v.sources)}</div></details>` : ''}
      ${v.notes?.length ? html`<p class="small muted">Method notes used: ${v.notes.join(', ')}</p>` : ''}
      ${v.cost_usd ? html`<p class="small muted">Making it cost ${v.cost_usd.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}.</p>` : ''}
      ${historyList(hist)}
    </div></details></li>`;
}

function measureRow() {
  let n = 0;
  try { n = ex.reports().length; } catch { n = 0; }
  return html`<li class="tf-row" id="s-measure"><div class="tf-line"><span class="tf-gap"></span><span class="tf-n">9</span>
    <span class="tf-h"><b>Measure</b></span>
    <span class="tf-sum">Revenue per ad dollar for each batch's arms, and the A/B call of each round.
      <small class="muted">${n ? `${n} ${n === 1 ? 'experiment' : 'experiments'} in this brand · ` : ''}<a href="/experiments">Open Experiments in Signal</a></small></span></div></li>`;
}

// The brand's goals (lib/goals.js): the main one first, each against where it started and its target. They come from the
// approved Goals stage, or from the target typed on Signal.
const nf = n => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }));
function goalsTable() {
  const gs = goals.withProgress();
  if (!gs.length) return html`<p class="small muted">No goal yet. Approving the Goals stage sets the main one, with where it starts and its target.</p>`;
  return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Goal</th><th>Counts</th><th class="num">Started at</th><th class="num">Now</th><th class="num">Target</th><th>By</th></tr></thead><tbody>
    ${gs.map(g => html`<tr><td><a href="/core/test/goals/${g.id}">${g.main ? html`<b>${g.name}</b>` : g.name}</a>${g.main ? html` <span class="small muted">main</span>` : ''}</td><td>${g.label}</td>
      <td class="num">${g.baseline === null ? 'unknown' : nf(g.baseline)}</td><td class="num">${nf(g.progress?.value)}</td><td class="num">${nf(g.target)}</td>
      <td>${g.until}${g.progress ? html` <span class="small muted">· ${g.progress.days_left} days left</span>` : ''}</td></tr>`)}
  </tbody></table></div>`;
}

// The ways to reach the goals (routes/strategies.js): a part of the Goals stage, one line here with what waits.
function strategiesLine() {
  const c = strategies.overview().counts;
  const open = c.ideas - c.picked - c.vetoed;
  return html`<p class="small"><a href="/core/test/strategies">Strategies: the ways to reach the goals →</a> <span class="muted">${c.ideas ? `${c.ideas} ideas, ${c.picked} picked${open ? `, ${open} to decide` : ''}` : 'no ideas yet'}</span></p>`;
}

testFileRouter.get('/core/test', requireUser, async (req, res) => {
  const o = stages.overview();
  // The brand's one next step (lib/next.js brandNext): the same as Now's and the MCP's, not only the next stage.
  const step = await brandNext();
  const open = String(req.query.open || '');
  // A goal already confirmed decides the Goals stage, as lib/next.js reads it (nextFacts): its stage, still "proposed" or
  // empty, is not counted as waiting, and counts as approved.
  const confirmed = Boolean(goals.main() || goals.list().find(g => g.status === 'approved'));
  const decided = s => confirmed && s.stage === 'goals' && s.status !== 'skipped';
  const count = st => o.stages.filter(s => (st === 'approved' ? s.status === st || decided(s) : s.status === st && !decided(s))).length;
  const firstOpen = o.stages.find(s => !decided(s) && s.status !== 'approved' && s.status !== 'skipped') || null;
  const body = html`${css()}${tabs(BRAND_TABS, req.path)}
    ${pageHead({ title: 'Test file', lead: 'The brand\'s way from research to content, in eight stages. Claude writes each stage in the chat; here the team reads the latest version and approves or vetoes it. A veto always says why.' })}
    ${flash(req)}
    ${nextBar(step, req.path)}
    <div class="stats">
      <div class="stat"><b>${count('approved')} of ${o.stages.length - count('skipped')}</b><span>stages approved${count('skipped') ? `, ${count('skipped')} not needed` : ''}</span></div>
      <div class="stat"><b>${count('proposed')}</b><span>waiting for a decision</span></div>
      <div class="stat"><b>${firstOpen ? firstOpen.label : 'None'}</b><span>${firstOpen ? 'first stage not approved' : 'every stage approved'}</span></div>
    </div>
    ${goalsTable()}
    ${strategiesLine()}
    <ol class="card tf-rows">${o.stages.map(s => stageRow(req, s, open === s.stage))}${measureRow()}</ol>
    <p class="small muted">Stages are written from Claude with the Vetto MCP (<code>vetto_save_stage</code>). ${canDecide(req) ? 'A decision here is the same as one in the chat: a veto goes to the taste log, so the next version starts from it.' : 'You can read the file; an owner or an editor decides.'}</p>`;
  res.send(page(req, 'Test file', body));
});

// ---------------------------------------------------------------- one goal, in the open
const usd = n => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
const CAP_TONE = { ok: 'ok', near: 'warn', over: 'bad', 'no cap': '' };
const VERDICT_TONE = { yes: 'ok', veto: 'bad', 'not needed': '', edit: '' };
const VERDICT_WORD = { yes: 'Yes', veto: 'Veto', 'not needed': 'Not needed', edit: 'Edited' };
const day = s => (s ? String(s).slice(0, 10) : '–');
const dateWords = s => (s ? new Date(`${String(s).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–');
const NUMBER_WORDS = [['views', 'views'], ['likes', 'likes'], ['comments', 'comments'], ['shares', 'shares'], ['saves', 'saves']];
// A piece's checkpoints, in words: "24 h: 340 views (1.2× usual)" once taken, else its state ("24 h due now", "48 h at 10 Dec").
const CP_STATE = { due: 'due now', waiting: 'waiting for TikTok', missed: 'missed' };
const cpWords = c => (c.state === 'taken' ? `${c.label}: ${c.views === null ? 'in' : `${nf(c.views)} views`}${c.against_usual ? ` (${nf(c.against_usual)}× usual)` : ''}`
  : `${c.label} ${CP_STATE[c.state] || `at ${dateWords(c.due_at)}`}`);
function pieceNumbers(n) {
  const cps = n?.checkpoints?.length ? n.checkpoints.map(cpWords).join(' · ') : '';
  if (!n?.measured) return cps ? html`<span class="muted">not measured yet</span><small class="muted">${cps}</small>` : html`<span class="muted">not measured yet</span>`;
  const line = NUMBER_WORDS.filter(([k]) => n.latest[k] !== undefined).map(([k, w]) => `${nf(n.latest[k])} ${w}`).join(', ');
  return html`${line}<small class="muted">${n.from}, ${day(n.at)}${cps ? ` · ${cps}` : ''}</small>`;
}
function capCell(c) {
  return html`${usd(c.spent_usd)} of ${c.cap_usd === null ? 'no cap' : usd(c.cap_usd)} <span class="tf-status">${chip(CAP_TONE[c.state], c.state === 'no cap' ? 'No cap' : c.state === 'ok' ? 'Within' : c.state === 'near' ? 'Near the cap' : 'Over the cap')}</span>`;
}

testFileRouter.get('/core/test/goals/:id', requireUser, async (req, res) => {
  const v = await goalView.view(req.params.id);
  if (!v) return res.status(404).send(page(req, 'Goal', html`${css()}${pageHead({ back: ['/core/test', 'Test file'], title: 'No such goal', lead: 'This goal is not in this brand. The brand\'s goals are on the test file.' })}`));
  const g = v.goal, l = v.latest;
  const body = html`${css()}${pageHead({ back: ['/core/test', 'Test file'], title: g.name,
    lead: `${g.main ? 'The main goal. ' : ''}${g.counts[0].toUpperCase()}${g.counts.slice(1)}: ${g.baseline === null ? 'starting point unknown' : `from ${nf(g.baseline)}`} to ${nf(g.target)} by ${dateWords(g.until)}.` })}
    <p class="lead">${v.why}</p>
    <div class="stats">
      <div class="stat"><b>${g.baseline === null ? 'Unknown' : nf(g.baseline)}</b><span>baseline</span></div>
      <div class="stat"><b>${l.value === null ? 'Not known yet' : nf(l.value)}</b><span>latest${l.at ? `, ${dateWords(l.at)}` : ''}</span></div>
      <div class="stat"><b>${nf(g.target)}</b><span>target</span></div>
      <div class="stat"><b>${dateWords(g.until)}</b><span>${g.days_left === null ? 'last day' : `last day, ${g.days_left} ${g.days_left === 1 ? 'day' : 'days'} left`}</span></div>
    </div>
    ${v.next ? nextBar({ label: v.next.what, why: v.next.why, href: v.next.where }, req.path) : ''}

    <h2>Pieces</h2>
    <p class="small muted">${v.pieces_rule}</p>
    ${v.pieces.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Piece</th><th>State</th><th class="num">Cost</th><th>Post</th><th>Numbers</th></tr></thead><tbody>
      ${v.pieces.map(p => html`<tr><td><b>${p.code}</b> <span class="small muted">${p.kind || ''}${p.made_with ? ` · ${p.made_with}` : ''} · ${p.made_on}</span></td>
        <td>${p.state_label || '–'}</td><td class="num">${usd(p.cost_usd)}</td>
        <td>${p.posts.length ? p.posts.map(x => html`<div>${x.url ? html`<a href="${x.url}" target="_blank" rel="noopener noreferrer">${x.channel} ↗</a>` : x.channel} <span class="small muted">${x.account}, ${day(x.posted_at)}</span></div>`) : html`<span class="muted">not posted</span>`}</td>
        <td class="tf-sum">${pieceNumbers(p.numbers)}</td></tr>`)}
    </tbody></table></div>` : html`<p class="small muted">No piece made for this goal yet.</p>`}

    <h2>Money</h2>
    <div class="table-wrap"><table class="tbl"><tbody>
      <tr><td>What this goal's pieces cost</td><td class="num">${usd(v.money.pieces_usd)}</td></tr>
      <tr><td>Content, this month (${v.money.month})</td><td>${capCell(v.money.content)}</td></tr>
      <tr><td>Ads, this month</td><td>${capCell(v.money.ads)}</td></tr>
    </tbody></table></div>

    <h2>Decisions</h2>
    ${v.decisions.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>When</th><th>What</th><th>Word</th><th>Their words</th></tr></thead><tbody>
      ${v.decisions.map(d => html`<tr><td>${localTime(d.at)}</td><td>${d.what}${d.made_this_goal ? html` <span class="small muted">made this goal</span>` : ''}</td>
        <td><span class="tf-status">${chip(VERDICT_TONE[d.verdict], VERDICT_WORD[d.verdict] || d.verdict)}</span></td>
        <td class="tf-sum">${d.words ? `“${d.words}”` : html`<span class="muted">no words kept</span>`}<small class="muted">${[d.by, d.said_in ? `in the ${d.said_in}` : ''].filter(Boolean).join(', ')}</small></td></tr>`)}
    </tbody></table></div>` : html`<p class="small muted">No decision yet.</p>`}
    <p class="small muted">The same view is in the API (<code>GET /api/v1/goals/${g.id}</code>) and in Claude (<code>vetto_scoreboard</code> with goal ${g.id}).</p>`;
  res.send(page(req, g.name, body));
});

// What an approval handed off (lib/stage-handoff.js), in one sentence after "Approved".
function handedOff(h) {
  if (!h) return '';
  if (h.error) return ` The hand-off did not finish: ${h.error}`;
  const out = [];
  if (h.kit === 'look') out.push(`The brand kit now has its ${[h.colours ? 'colours' : '', h.fonts?.length ? 'fonts' : ''].filter(Boolean).join(' and ')}.`);
  if (h.fonts_needed?.length) out.push(`Upload the font ${h.fonts_needed.length === 1 ? 'file' : 'files'} for ${h.fonts_needed.map(f => f.family).join(', ')} on the brand book.`);
  if (h.kit === 'audience') out.push(`Prompts now aim at ${h.focus}.`);
  if (h.board?.made?.length) out.push(`${h.board.made.length} ${h.board.made.length === 1 ? 'batch is' : 'batches are'} on the Board.`);
  if (h.board?.skipped?.length) out.push(`Not on the Board: ${h.board.skipped.join('; ')}.`);
  return out.length ? ` ${out.join(' ')}` : '';
}

testFileRouter.post('/core/test/:stage/decide', requireUser, (req, res) => {
  const k = String(req.params.stage || '').toLowerCase();
  const to = (kind, msg) => res.redirect(`/core/test?${stages.STAGES[k] ? `open=${k}&` : ''}${kind}=${encodeURIComponent(msg)}${stages.STAGES[k] ? `#s-${k}` : ''}`);
  if (!canDecide(req)) return to('err', 'Only the brand\'s owner or an editor approves or vetoes a stage.');
  const b = req.body || {};
  try {
    const said = b.verdict === 'approved' ? `Approve v${b.version || ''}`.trim() : null;
    const r = stages.decide(k, { verdict: b.verdict, reason: b.reason, version: b.version || null, said_in: 'page', words: b.reason || said,
      request: res.get('X-Vetto-Request') || null, role: roleOf(req) }, req.user.id);
    const d = r.decided;
    const label = stages.STAGES[k].label;
    if (d.status === 'skipped') return to('ok', `${label} is marked not needed.`);
    if (d.status === 'vetoed') return to('ok', `Vetoed ${label} v${d.version}. The reason is in the taste log.`);
    to('ok', `Approved ${label} v${d.version}.${r.approved_with_gaps ? ` Still missing: ${r.approved_with_gaps.length}.` : ''}${r.goals?.length ? ` Main goal: ${r.goals[0].name}.` : ''}${r.goals_skipped?.length ? ` Not made a goal: ${r.goals_skipped.join('; ')}.` : ''}${handedOff(r.handed_off)}`);
  } catch (e) {
    to('err', e.message || 'The decision was not saved.');
  }
});
