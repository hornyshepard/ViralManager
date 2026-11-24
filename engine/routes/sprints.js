import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { brandFileForRead, multerDest } from '../lib/brand-files.js';
import { one, all, run, tx, json, today, addDays, CHANNELS, RUNGS, OUTCOMES } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { nameOf } from '../lib/brandbook.js';
import { currencySymbol } from '../lib/market.js';
import { html, raw, page, pageHead, flash, options, statusPill, statusLabel, pct, localTime, tabs, sprintTabs, signalTabs, nextBar, LEARN_TABS, notFound, copyField } from '../lib/html.js';
import { sprintNext } from '../lib/next.js';
import { requireUser } from '../lib/auth.js';
import { requireRole, atLeast } from '../lib/brand-request.js';
import { METRICS, evaluateSprint, latestMetrics, rate, currentRules, requiredSample, BASELINES } from '../lib/evaluate.js';
import * as playbook from '../lib/playbook.js';
import * as swaptest from '../lib/swaptest.js';
import { lint, scriptIssues, LINE_MAX_WORDS } from '../lib/copylint.js';
import { tagStats } from '../lib/learnings.js';
import { SCRIPT_DURATIONS } from '../lib/claude.js';
import * as shotlist from '../lib/shots.js';
import * as tiktok from '../lib/tiktok.js';
import * as jobs from '../lib/jobs.js';
import { sprintSection } from './skilltests.js';
import { lockView, shotDetail, produceForm, productionLine, endClipOf } from './productions.js';
import * as conceptProduction from '../lib/concept-production.js';
import { shotPrompt, framePrompt } from '../lib/hypit-source.js';
import * as ailabel from '../lib/ailabel.js';
import * as accounts from '../lib/tiktok-accounts.js';
import { accountPicker, sentLine } from './posting.js';

const cur = ctx => currencySymbol(ctx.market);

export const sprints = Router();

const MIME_EXT = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm',
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
export const upload = multer({
  storage: multer.diskStorage({
    destination: multerDest('uploads'),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + (MIME_EXT[file.mimetype] || '')),
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(MIME_EXT[file.mimetype])),
});

const ASSET_KINDS = ['AI prototype', 'real footage', 'static', 'poster', 'merch mockup'];
const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
const num = v => (v === '' || v === undefined || v === null || Number.isNaN(Number(v)) ? null : Number(v));
const getSprint = id => one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', Number(id), B());

// Slip-box tags on a concept (creative/4-create). Hook tests are Claude's self-assessment: hidden until Gate 1, like the pre-score.
const tagLine = c => [c.angle_type, c.hook_type && `${c.hook_type} hook`, c.awareness_stage].filter(Boolean).join(' · ');
const checksOf = c => json(c.hook_checks, null);
const testsText = c => { const k = checksOf(c); return k ? `${playbook.passCount(k)}/${playbook.HOOK_TESTS.length}` : '–'; };
const failedTests = c => { const k = checksOf(c); return k ? playbook.HOOK_TESTS.filter(t => !k[t]) : []; };
// The four hook killers with the words Claude quoted (create-hook-killers).
const auditText = c => {
  const audit = json(c.hook_audit, null);
  if (!audit) return '–';
  const flags = playbook.killerFlags(audit);
  return flags.length ? html`${flags.map(k => html`<span class="pill warn">${k}</span> "${audit[k].words}" `)}` : 'passes all four';
};
const canScript = c => !['proposed', 'brand_no'].includes(c.status);
// Where the sprint's concepts are, from proposal to test.
const PIPELINE = [['Proposed', ['proposed']], ['Passed Gate 1', ['brand_ok']], ['With the panel', ['panel']],
  ['Passed the panel', ['panel_ok']], ['In test', ['testing']], ['Rejected', ['brand_no', 'panel_no']]];
const LINE_LABELS = { campaign: 'Campaign lines', end_card: 'End cards', caption_opener: 'Caption openers' };
// How a concept or a line ties back to the brief: how it carries the Core Message and the rulebook sections it leans on.
const linkText = x => [x.message_link, json(x.rules_used, []).length && `leans on ${json(x.rules_used, []).join(', ')}`].filter(Boolean).join(' · ');

// ---------------------------------------------------------------- list & create
sprints.get('/sprints', requireUser, (req, res) => {
  const list = all(`SELECT s.*, (SELECT COUNT(*) FROM concepts c WHERE c.sprint_id = s.id AND c.brand_id = s.brand_id) AS nc,
                    (SELECT COUNT(*) FROM variants v WHERE v.sprint_id = s.id AND v.brand_id = s.brand_id) AS nv FROM sprints s WHERE s.brand_id = ? ORDER BY s.id DESC`, B());
  res.send(page(req, 'Sprints', html`
    ${flash(req)}
    ${pageHead({ title: 'Sprints', lead: 'A sprint tests one Core Message: ideas, two gates, a test, a decision.',
      actions: atLeast(req.membership?.role, 'owner') ? html`<a class="button primary" href="/sprints/new">New sprint</a>` : '' })}
    ${tabs(LEARN_TABS, req.path)}
    <div class="cards">${list.map(s => { const n = sprintNext(s, atLeast(req.membership?.role, 'owner')); return html`<a class="card item" href="/sprints/${s.id}">
      <div class="row between"><b>Sprint ${s.number}</b>${statusPill(s.status)}</div>
      <p class="clip">"${s.core_message}"</p>
      <p class="small muted">${s.nc} concepts · ${s.nv} variants in test</p>
      <p class="small item-next">${s.status === 'closed' ? 'Closed' : html`Next: ${n.label}`}</p></a>`; })}</div>
    ${list.length ? '' : html`<p class="muted">No sprint yet. Start one from <a href="/radar/tensions">Tensions</a> or directly.</p>`}`));
});

sprints.get('/sprints/new', requireUser, requireRole('owner'), (req, res) => {
  const ctx = brandCtx();
  const t = req.query.tension ? one('SELECT * FROM tensions WHERE id = ? AND brand_id = ?', Number(req.query.tension), B()) : null;
  // Start from a tension when there is one: pick it here instead of going back to the Radar.
  const lastRun = one(`SELECT id FROM tension_runs WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1`, B());
  const tensions = lastRun ? all('SELECT id, label, strength FROM tensions WHERE run_id = ? AND brand_id = ? ORDER BY strength DESC', lastRun.id, B()) : [];
  res.send(page(req, 'New sprint', html`
    ${pageHead({ back: ['/sprints', 'All sprints'], title: 'New sprint', lead: 'One Core Message to test. Start from a tension the Radar found, or write your own.' })}
    ${tensions.length ? html`<nav class="chips" aria-label="Start from a tension"><span class="small muted">Start from:</span>
      ${tensions.map(x => html`<a href="/sprints/new?tension=${x.id}" class="${t?.id === x.id ? 'on' : ''}">${x.label} · ${x.strength}</a>`)}
      ${t ? html`<a href="/sprints/new">None</a>` : ''}</nav>` : ''}
    <section class="card">
      ${t ? html`<p class="muted">From the tension: <b>${t.label}</b>. ${t.summary}</p>` : ''}
      <form method="post" action="/sprints" class="stack">
        <input type="hidden" name="tension_id" value="${t?.id || ''}">
        <label>Core Message (tension + promise)
          <input name="core_message" required maxlength="300" placeholder="The hardest part of food is choosing."></label>
        <label>Angles to test, one per line (the pains)
          <textarea name="angles" rows="4" placeholder="Choosing alone, 20 minutes of scrolling&#10;The group chat never decides&#10;Same 3 orders">${t ? t.label : ''}</textarea></label>
        <label>Hypothesis (written before the test)
          <textarea name="hypothesis" rows="3" required placeholder="We believe ___ beats ___, because ___. It wins if ___."></textarea></label>
        <label>Sprint budget cap (${ctx.market.currency}) <input name="budget_cap" type="number" min="0" step="1" value="150"></label>
        <button class="primary">Create the sprint</button>
      </form>
    </section>`));
});

sprints.post('/sprints', requireUser, requireRole('owner'), (req, res) => {
  const b = req.body;
  const angles = String(b.angles || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 6);
  const id = tx(() => {
    const n = one('SELECT COALESCE(MAX(number), 0) + 1 AS n FROM sprints WHERE brand_id = ?', B()).n;
    const r = run('INSERT INTO sprints (brand_id, number, core_message, tension_id, hypothesis, angles, budget_cap) VALUES (?, ?, ?, ?, ?, ?, ?)',
      B(), n, String(b.core_message).slice(0, 300), num(b.tension_id), String(b.hypothesis || '').slice(0, 2000),
      JSON.stringify(angles), Math.max(0, num(b.budget_cap) || 0));
    const sid = Number(r.lastInsertRowid);
    run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung, decide_on)
         VALUES (?, ?, 1, 'share_rate', 0.2, 1000, ?, ?, ?)`, B(), sid,
      'If no variant clears the bar, we rewrite the hypothesis and stop spending on this Core Message.', RUNGS[1], addDays(7));
    return sid;
  });
  res.redirect(`/sprints/${id}?ok=Sprint created. Check the rules and lock them before the test.`);
});

// ---------------------------------------------------------------- sprint overview
sprints.get('/sprints/:id', requireUser, (req, res, next) => {
  const ctx = brandCtx();
  if (!/^\d+$/.test(req.params.id)) return next();
  const s = getSprint(req.params.id);
  if (!s) return res.status(404).send(notFound(req));
  const rules = currentRules(s.id);
  const versions = one('SELECT COUNT(*) n FROM test_rules WHERE sprint_id = ? AND brand_id = ?', s.id, B()).n;
  const concepts = all(`SELECT c.*, (SELECT score FROM gate_votes g WHERE g.concept_id = c.id AND g.brand_id = c.brand_id AND g.gate = 1) AS g1 FROM concepts c WHERE sprint_id = ? AND c.brand_id = ? ORDER BY c.id DESC`, s.id, B());
  const admin = atLeast(req.membership?.role, 'owner');
  const locked = Boolean(rules.locked_at);
  const pending = s.concepts_status === 'pending';
  const lines = all('SELECT * FROM campaign_lines WHERE sprint_id = ? AND brand_id = ? ORDER BY id DESC', s.id, B());
  const linesPending = s.lines_status === 'pending';
  const sizes = (BASELINES[rules.primary_metric] || []).map(b => `${+(b * 100).toFixed(2)}% → ${requiredSample(b, rules.threshold_rel)?.toLocaleString('en') || '–'}`);
  res.send(page(req, `Sprint ${s.number}`, html`
    ${flash(req)}
    ${pageHead({ back: ['/sprints', 'All sprints'], title: `Sprint ${s.number}`, pill: statusPill(s.status), lead: `"${s.core_message}"` })}
    ${tabs(sprintTabs(s), req.path)}
    ${nextBar(sprintNext(s, admin), req.path)}
    <section class="card">
      <dl class="dl"><dt>Hypothesis</dt><dd><p class="clamp">${s.hypothesis || '–'}</p></dd>
        <dt>Angles</dt><dd>${json(s.angles, []).join(' · ')}</dd>
        <dt>Budget</dt><dd>${cur(ctx)}${s.budget_cap}</dd></dl>
      <ol class="pipeline">${PIPELINE.map(([label, st]) => { const n = concepts.filter(c => st.includes(c.status)).length;
        return html`<li class="${n ? 'has' : ''}"><b>${n}</b><span>${label}</span></li>`; })}</ol>
    </section>
    <nav class="seg sticky" aria-label="Sections"><a href="#rules">Test rules</a><a href="#concepts">Concepts <span class="n">${concepts.length}</span></a><a href="#lines">Lines <span class="n">${lines.length}</span></a><a href="#skills-test">Skills test</a></nav>

    <section class="card ${locked ? 'locked' : ''}" id="rules">
      <div class="card-head"><h2>Test rules · v${rules.version}</h2>
        ${locked ? html`<span class="pill ok">locked ${localTime(rules.locked_at)}</span>` : html`<span class="pill warn">not locked</span>`}</div>
      ${versions > 1 ? html`<p class="bad-text small">The rules were changed after locking (${versions} versions). The Lab evaluates against the latest locked version.</p>` : ''}
      ${locked || !admin ? html`<dl class="dl">
        <dt>Primary metric</dt><dd>${METRICS[rules.primary_metric].label} <span class="muted">(${METRICS[rules.primary_metric].help})</span></dd>
        <dt>Bar</dt><dd>the winner beats the runner-up by +${Math.round(rules.threshold_rel * 100)}% with p &lt; 0.05</dd>
        <dt>Minimum sample</dt><dd>${rules.min_sample.toLocaleString('en')} ${METRICS[rules.primary_metric].den} per variant</dd>
        <dt>Rung</dt><dd>${rules.rung}</dd><dt>Decision date</dt><dd>${rules.decide_on || '–'}</dd><dt>Kill rule</dt><dd>${rules.kill_rule}</dd></dl>` : ''}
      ${!admin ? '' : (() => {
        const form = html`<form method="post" action="/sprints/${s.id}/rules" class="grid-form">
          <label>Primary metric <select name="primary_metric">${Object.entries(METRICS).map(([k, m]) =>
            html`<option value="${k}" ${k === rules.primary_metric ? raw('selected') : ''}>${m.label} (${m.help})</option>`)}</select></label>
          <label>Bar: the winner beats the runner-up by at least +… % <input name="threshold" type="number" min="1" max="500" value="${Math.round(rules.threshold_rel * 100)}"></label>
          <label>Minimum sample per variant (the denominator) <input name="min_sample" type="number" min="1" value="${rules.min_sample}"></label>
          <label>Rung <select name="rung">${options(RUNGS, rules.rung)}</select></label>
          <label>Decision date (the verdict is provisional until then) <input name="decide_on" type="date" value="${rules.decide_on || addDays(7)}"></label>
          <label>Kill rule <input name="kill_rule" value="${rules.kill_rule}" maxlength="400"></label>
          <div class="span2 form-actions">${locked ? html`<button>Save as a new version</button><button class="primary" name="lock" value="1">Save and lock it</button>`
            : html`<button class="primary" name="lock" value="1">Save and lock the rules</button><button>Save without locking</button>`}</div>
        </form>`;
        return locked ? html`<details class="a-more"><summary>Change the rules (creates a new, visible version)</summary>${form}</details>`
          : html`<p class="small muted">Check the rules, then lock them: the test starts and the Lab judges against them. A later change makes a new, visible version.</p>${form}`;
      })()}
      ${['hook_rate', 'ctr', 'conversion', 'save_rate'].includes(rules.primary_metric) ? html`<p class="small bad-text">${METRICS[rules.primary_metric].label} is not in TikTok's API for organic posts (it gives views, likes, comments and shares). For organic variants, enter ${METRICS[rules.primary_metric].help.replace(' / ', ' and ')} by hand from TikTok analytics, or pick share rate / like rate.</p>` : ''}
      <details class="a-more"><summary>How many ${METRICS[rules.primary_metric].den} each variant needs</summary><p class="small muted">To detect +${Math.round(rules.threshold_rel * 100)}% at 95% confidence and 80% power, each variant needs about this many ${METRICS[rules.primary_metric].den}, by baseline ${METRICS[rules.primary_metric].label.toLowerCase()}: ${sizes.join(' · ')}. If a variant cannot reach it by the decision date, test a bigger difference or move the test to paid.</p></details>
    </section>

    <section class="card" id="concepts">
      <div class="card-head"><h2>Concepts <span class="count">${concepts.length}</span></h2>
        <form method="post" action="/sprints/${s.id}/generate"><button class="primary" ${pending ? raw('disabled') : ''}>${pending ? 'Claude is writing…' : 'Generate 12 concepts'}</button></form></div>
      ${s.concepts_status === 'error' ? html`<p class="bad-text">${s.concepts_error}</p>` : ''}
      ${concepts.length ? (() => {
        // Columns that would only show dashes stay out: scores appear after Gate 1, Gate 1 after a vote.
        const scored = concepts.some(c => c.status !== 'proposed'), voted = concepts.some(c => c.g1);
        return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Concept</th><th>Format</th>${scored ? html`<th class="num">Pre-score</th><th class="num">Hook tests</th>` : ''}${voted ? html`<th class="num">Gate 1</th>` : ''}<th>Status</th></tr></thead>
      <tbody>${concepts.map(c => { const flags = lint(c.hook, { onScreen: true }); const hidden = c.status === 'proposed'; return html`<tr>
        <td class="concept-cell"><a href="/concepts/${c.id}">${c.hook}</a>
          <span class="meta">${[c.angle, tagLine(c)].filter(Boolean).join(' · ')}${c.parent_id ? ` · variation of #${c.parent_id}${c.changed ? `, changes ${json(c.changed, []).join(' + ')}` : ''}` : ''}</span>
          ${linkText(c) ? html`<span class="meta">${linkText(c)}</span>` : ''}
          ${flags.length ? html`<span class="meta bad-text">${flags.join(', ')}</span>` : ''}
          ${c.anchor ? html`<span class="meta">anchor: ${swaptest.anchorText(c)}</span>` : ''}
          ${!hidden && c.swap_test ? html`<span class="meta">how branded: ${swaptest.badge(json(c.swap_test, null))}</span>` : ''}
          ${!hidden ? swaptest.rewriteNote(c.swap_rewrite) : ''}
          ${!hidden && (c.swap_test || c.swap_rewrite) ? swaptest.moreButton(`/concepts/${c.id}/more-feedme`, c.swap_rewrite, c.swap_test) : ''}</td>
        <td>${c.format}</td>${scored ? html`<td class="num">${hidden ? '–' : `${c.prescore}/5`}</td><td class="num">${hidden ? '–' : testsText(c)}</td>` : ''}
        ${voted ? html`<td class="num">${c.g1 ? `${c.g1}/5` : '–'}</td>` : ''}<td>${statusPill(c.status)}</td></tr>`; })}</tbody></table></div>
      <p class="small muted">Claude's pre-score, hook tests and swap test show only after Gate 1, so they do not sway the vote. How branded comes from the swap test: could another brand post it unchanged? It measures, it does not judge: branding is a choice per piece.</p>`; })()
      : html`<div class="empty">No concepts yet. Lock the rules, then let Claude write 12 from the Core Message and the Radar.</div>`}
      <details class="a-more"><summary>Add a concept by hand</summary>
        <form method="post" action="/sprints/${s.id}/concepts" class="grid-form">
          <label class="span2">Hook (the on-screen text) <input name="hook" required maxlength="400"></label>
          <label>Angle <select name="angle">${options(json(s.angles, []))}</select></label>
          <label>Format <input name="format" placeholder="Skit 9s"></label>
          <label class="span2">Mechanism <input name="mechanism"></label>
          <button>Add</button>
        </form></details>
    </section>

    <section class="card" id="lines">
      <div class="card-head"><h2>Lines and slogans</h2>
        <form method="post" action="/sprints/${s.id}/lines"><button ${linesPending ? raw('disabled') : ''}>${linesPending ? 'Claude is writing…' : 'Write 12 lines'}</button></form></div>
      <p class="small muted">Campaign lines, end cards and caption openers for this sprint. Copy flags come from the language check. How branded comes from the swap test: who else could post each line unchanged, any food app, any brand, or only ${ctx.core.name}. It measures, it does not judge.</p>
      ${s.lines_status === 'error' ? html`<p class="bad-text">${s.lines_error}</p>` : ''}
      ${playbook.LINE_FAMILIES.map(f => {
        const list = lines.filter(l => l.family === f);
        return list.length ? html`<h3>${LINE_LABELS[f]}</h3><ul class="plain">${list.map(l => {
          const flags = lint(l.text, { onScreen: f !== 'caption_opener', maxWords: LINE_MAX_WORDS[f] });
          return html`<li><b>${l.text}</b> <span class="small muted">${[l.angle && `for "${l.angle}"`, l.angle_type, l.hook_type && `${l.hook_type} hook`].filter(Boolean).join(' · ')}</span>
            ${linkText(l) ? html`<span class="meta">${linkText(l)}</span>` : ''}${l.why ? html`<span class="meta">${l.why}</span>` : ''}
            ${flags.length ? html`<span class="meta bad-text">${flags.join(', ')}</span>` : ''}
            ${l.anchor ? html`<span class="meta">anchor: ${swaptest.anchorText(l)}</span>` : ''}
            ${l.swap_test ? html`<span class="meta">how branded: ${swaptest.badge(json(l.swap_test, null))}</span>` : ''}
            ${swaptest.rewriteNote(l.swap_rewrite)}
            ${l.swap_test || l.swap_rewrite ? swaptest.moreButton(`/lines/${l.id}/more-feedme`, l.swap_rewrite, l.swap_test) : ''}</li>`;
        })}</ul>` : '';
      })}
      ${lines.length ? '' : html`<p class="muted">No lines yet.</p>`}
    </section>
    ${sprintSection(s, admin)}`, { refresh: pending || linesPending ? 4 : 0 }));
});

sprints.post('/sprints/:id/rules', requireUser, requireRole('owner'), (req, res) => {
  const s = getSprint(req.params.id);
  const cur = currentRules(s.id);
  const b = req.body;
  const decideOn = /^\d{4}-\d{2}-\d{2}$/.test(b.decide_on || '') ? b.decide_on : (cur.decide_on || addDays(7));
  const vals = [METRICS[b.primary_metric] ? b.primary_metric : cur.primary_metric,
    Math.max(0.01, (num(b.threshold) || 20) / 100), Math.max(1, Math.round(num(b.min_sample) || cur.min_sample)),
    String(b.kill_rule || cur.kill_rule).slice(0, 400), RUNGS.includes(b.rung) ? b.rung : cur.rung, decideOn];
  if (cur.locked_at) {
    run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung, decide_on)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), s.id, cur.version + 1, ...vals);
    if (b.lock === '1') return lockRules(req, res, s);
    return back(res, `/sprints/${s.id}`, `New version (v${cur.version + 1}). Lock it for it to count.`);
  }
  run('UPDATE test_rules SET primary_metric = ?, threshold_rel = ?, min_sample = ?, kill_rule = ?, rung = ?, decide_on = ? WHERE id = ? AND brand_id = ?', ...vals, cur.id, B());
  // "Save and lock" saves what is in the form first, so edits are never lost to a separate Lock button.
  if (b.lock === '1') return lockRules(req, res, s);
  back(res, `/sprints/${s.id}`, 'Rules saved');
});

function lockRules(req, res, s) {
  if (!s.hypothesis.trim()) return back(res, `/sprints/${s.id}`, 'Write the hypothesis before locking.', true);
  const cur = currentRules(s.id);
  if (!cur.decide_on || cur.decide_on < today()) return back(res, `/sprints/${s.id}`, 'Set a decision date (today or later) before locking.', true);
  run(`UPDATE test_rules SET locked_at = datetime('now'), locked_by = ? WHERE id = ? AND brand_id = ?`, req.user.id, cur.id, B());
  run(`UPDATE sprints SET status = 'live' WHERE id = ? AND brand_id = ? AND status = 'draft'`, s.id, B());
  back(res, `/sprints/${s.id}`, `Rules v${cur.version} are locked. Next: generate the concepts.`);
}

sprints.post('/sprints/:id/lock', requireUser, requireRole('owner'), (req, res) => lockRules(req, res, getSprint(req.params.id)));

sprints.post('/sprints/:id/generate', requireUser, (req, res) => {
  const s = getSprint(req.params.id);
  if (s.concepts_status !== 'pending') {
    run(`UPDATE sprints SET concepts_status = 'pending' WHERE id = ? AND brand_id = ?`, s.id, B());
    jobs.spawn(jobs.concepts(s.id));
  }
  res.redirect(`/sprints/${s.id}`);
});

sprints.post('/sprints/:id/lines', requireUser, (req, res) => {
  const s = getSprint(req.params.id);
  if (!s) return res.status(404).send(notFound(req));
  if (s.lines_status !== 'pending') {
    run(`UPDATE sprints SET lines_status = 'pending' WHERE id = ? AND brand_id = ?`, s.id, B());
    jobs.spawn(jobs.lines(s.id));
  }
  res.redirect(`/sprints/${s.id}`);
});

sprints.post('/sprints/:id/concepts', requireUser, (req, res) => {
  const s = getSprint(req.params.id);
  const b = req.body;
  if (!String(b.hook || '').trim()) return back(res, `/sprints/${s.id}`, 'The hook is required', true);
  run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, source, brand_version)
       VALUES (?, ?, ?, ?, ?, ?, 'manual', (SELECT MAX(id) FROM brand_versions WHERE brand_id = ?))`,
    B(), s.id, String(b.angle || '').slice(0, 200), String(b.hook).slice(0, 400), String(b.mechanism || '').slice(0, 300), String(b.format || '').slice(0, 120), B());
  back(res, `/sprints/${s.id}`, 'Concept added. It goes through Gate 1 like any other.');
});

// ---------------------------------------------------------------- concept
sprints.get('/concepts/:id', requireUser, (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!c) return res.status(404).send(notFound(req));
  const s = getSprint(c.sprint_id);
  const rules = currentRules(s.id);
  const votes = all(`SELECT g.*, u.name, p.first_name FROM gate_votes g LEFT JOIN users u ON u.id = g.user_id
                     LEFT JOIN panel_members p ON p.id = g.panel_member_id AND p.brand_id = g.brand_id WHERE concept_id = ? AND g.brand_id = ? ORDER BY gate, g.id`, c.id, B());
  const assets = all('SELECT * FROM assets WHERE concept_id = ? AND brand_id = ? ORDER BY id DESC', c.id, B());
  const variants = all('SELECT * FROM variants WHERE concept_id = ? AND brand_id = ? ORDER BY id', c.id, B());
  const radar = json(c.radar_item_ids, []);
  const canTest = ['panel_ok', 'testing'].includes(c.status);
  const sc = json(c.script, null);
  const scIssues = sc ? scriptIssues(sc) : [];
  const scRealism = sc ? shotlist.realism(sc) : [];
  const ctx = brandCtx();
  const tags = (ctx.identity.default_tags || []).join(' ');
  const caption = sc?.caption || `${c.hook}\n\n${[nameOf(ctx).everyday && `${nameOf(ctx).everyday}.`, ctx.identity.end_card].filter(Boolean).join(' ')}${tags ? `\n${tags}` : ''}`;
  const made = conceptProduction.latestFor(c.id);
  const canMake = conceptProduction.canDevelop(c, made);
  res.send(page(req, 'Concept', html`
    ${flash(req)}
    ${pageHead({ back: [`/sprints/${s.id}`, `Sprint ${s.number}`], title: c.hook, titleClass: 'hook', pill: statusPill(c.status) })}
    ${(() => {
      // Where the concept is in the loop: one line instead of empty sections.
      const order = ['proposed', 'brand_ok', 'panel_ok', 'testing', 'closed'];
      const labels = ['Proposed', 'Gate 1', 'Panel', 'In test', 'Closed'];
      const failed = c.status === 'brand_no' ? 1 : c.status === 'panel_no' ? 2 : -1;
      const at = failed >= 0 ? failed : Math.max(0, order.indexOf(c.status === 'panel' ? 'brand_ok' : c.status));
      return html`<ol class="stages">${labels.map((l, k) => html`<li class="${k < at || (k === at && failed < 0) ? 'done' : ''} ${k === at ? (failed >= 0 ? 'failed' : 'now') : ''}">${l}</li>`)}</ol>`;
    })()}
    ${canTest && !variants.length ? nextBar({ label: assets.length ? 'Start a variant' : 'Upload the video, then start a variant',
      why: 'This concept passed both gates. A variant is the version that goes on TikTok or in an ad.', href: assets.length ? '#variants' : '#assets' }, req.path) : ''}
    <section class="card">
      <dl class="dl"><dt>Angle</dt><dd>${c.angle || '–'}</dd>
        ${c.message_link ? html`<dt>Core Message link</dt><dd>${c.message_link}</dd>` : ''}
        ${json(c.rules_used, []).length ? html`<dt>Rulebook</dt><dd>leans on ${json(c.rules_used, []).join(', ')}</dd>` : ''}
        <dt>Mechanism</dt><dd>${c.mechanism || '–'}</dd>
        <dt>Format</dt><dd>${c.format || '–'}</dd>${c.codes_used ? html`<dt>Codes</dt><dd>${c.codes_used}</dd>` : ''}
        ${swaptest.anchorText(c) ? html`<dt>Anchor</dt><dd>${swaptest.anchorText(c)}</dd>` : ''}
        ${radar.length ? html`<dt>From the Radar</dt><dd>${radar.map(id => html`<a href="/radar/${id}">#${id}</a> `)}</dd>` : ''}
        <dt>Tags</dt><dd>${tagLine(c) || '–'} ${c.playbook_version ? html`<span class="small muted">(playbook ${c.playbook_version})</span>` : ''}</dd>
        ${c.parent_id ? html`<dt>Variation</dt><dd>of <a href="/concepts/${c.parent_id}">#${c.parent_id}</a>${c.changed ? ` · changes ${json(c.changed, []).join(' + ')}` : ''}${c.kept ? ` · keeps ${c.kept}` : ''}</dd>` : ''}
        <dt>Copy check</dt><dd>${lint(c.hook, { onScreen: true }).join(', ') || 'clean'}</dd>
        ${c.status === 'proposed' ? html`<dt>Hook audit</dt><dd>hidden until Gate 1, with Claude's pre-score and hook tests, so they do not sway the vote</dd>
        <dt>How branded</dt><dd>hidden until Gate 1</dd>` : html`
        <dt>Claude pre-score</dt><dd>${c.prescore ? `${c.prescore}/5 · ${c.prescore_reason}` : '–'} <span class="small muted">(rulebook v${c.brand_version}, ${c.source})</span></dd>
        <dt>Hook tests</dt><dd>${checksOf(c) ? `${testsText(c)}${failedTests(c).length ? ` · fails: ${failedTests(c).join(', ').replace(/_/g, ' ')}` : ''}` : '–'}</dd>
        <dt>Hook audit</dt><dd>${auditText(c)}</dd>
        <dt>How branded</dt><dd>${swaptest.badge(json(c.swap_test, null))} ${swaptest.rewriteNote(c.swap_rewrite)}
          ${c.swap_test || c.swap_rewrite ? swaptest.moreButton(`/concepts/${c.id}/more-feedme`, c.swap_rewrite, c.swap_test) : ''}</dd>`}</dl>
    </section>
    ${canScript(c) || sc ? html`<section class="card">
      <div class="card-head"><h2>Script</h2>
        ${canScript(c) ? html`<form method="post" action="/concepts/${c.id}/script" class="row">
          <select name="duration">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === (sc?.duration || 10) ? raw('selected') : ''}>${d} s</option>`)}</select>
          <button ${c.script_status === 'pending' ? raw('disabled') : ''}>${c.script_status === 'pending' ? 'Claude is writing…' : sc ? 'Rewrite the script' : 'Write the script'}</button></form>` : ''}</div>
      ${!canScript(c) ? html`<p class="muted">A script is written once the concept passes Gate 1.</p>` : ''}
      ${c.script_status === 'error' ? html`<p class="bad-text">${c.script_error}</p>` : ''}
      ${sc ? html`
        <p class="small muted">${sc.framework} · ${sc.duration} s · playbook ${sc.playbook_version || '–'}${sc.mode === 'demo' ? ' · demo' : ''}</p>
        <table class="tbl"><thead><tr><th>Time</th><th>On screen</th></tr></thead><tbody>${sc.beats.map(b => html`<tr><td>${b.start}–${b.end} s</td><td>${['pink', 'coral'].includes(b.style) ? html`<b>${b.text}</b>` : b.text}</td></tr>`)}</tbody></table>
        ${sc.voice.length ? html`<h3>Voice</h3><ul class="plain">${sc.voice.map(v => html`<li>${v.start}–${v.end} s · "${v.text}"</li>`)}</ul>` : ''}
        ${sc.locked ? html`<h3>The same in every shot</h3>${lockView(sc.locked)}` : ''}
        ${sc.shots.length ? html`<h3>Shots</h3>${sc.locked
          ? html`<table class="tbl"><thead><tr><th>Time</th><th>Shot</th><th>Voice</th></tr></thead><tbody>${sc.shots.map((v, i) => html`<tr>
            <td class="time">${v.start}–${v.end} s</td>
            <td class="concept-cell">${v.action}<span class="meta">${[v.camera, v.emotion].filter(Boolean).join(' · ')}</span>
              ${shotDetail(sc, v, i, sc.locked.cast.some(x => x.mascot))}</td>
            <td>${shotlist.voiceFor(sc, v).map(x => `"${x}"`).join(' ') || '–'}</td></tr>`)}</tbody></table>`
          : html`<ul class="plain">${sc.shots.map(v => html`<li>${v.start}–${v.end} s · ${v.action}</li>`)}</ul>`}` : ''}
        ${sc.locked && sc.shots.length ? html`<p class="small muted">Video to generate: ${sc.shots.reduce((a, v) => a + shotlist.billed(v), 0)} s for ${sc.shots.length} shot${sc.shots.length > 1 ? 's' : ''}. A video model renders at least ${shotlist.BILLED_MIN} s per shot, so a shorter shot is cut from a ${shotlist.BILLED_MIN} s clip and paid as one.</p>` : ''}
        <details><summary>Footage prompt for one continuous take (silent, no text in the picture)</summary><p>${sc.prompt}</p></details>
        <p><b>Caption:</b> ${sc.caption}</p><p><b>End card:</b> ${sc.cta}</p>
        ${scIssues.length ? html`<ul class="small bad-text">${scIssues.map(i => html`<li>${i}</li>`)}</ul>` : html`<p class="small">Timing and copy checks pass.</p>`}
        ${scRealism.length ? html`<details><summary class="small">${scRealism.length} realism check${scRealism.length > 1 ? 's' : ''} before generating</summary><ul class="small muted">${scRealism.map(i => html`<li>${i}</li>`)}</ul></details>` : ''}
        ${sc.locked ? html`<p class="row"><a class="button" href="/concepts/${c.id}/shots.json">Download the shot list</a></p>` : ''}
        ${sc.shots.length && !sc.locked ? html`<p class="small muted">Written before the shot list existed: write the script again for the lock and one prompt per shot.</p>` : ''}` : ''}
    </section>` : ''}
    ${conceptProduction.canProduce(c) || made ? html`<section class="card" id="video"><div class="card-head"><h2>Video</h2>
        ${canMake ? produceForm(c.id, made, sc?.duration || 10) : ''}</div>
      ${made ? productionLine(made) : ''}
      ${made && !canMake ? html`<p class="small"><a href="/productions/${made.id}">Open the production</a></p>` : ''}
      ${made ? html`<p class="small"><a href="/units/c${c.id}">Its content unit</a>: every piece made from this concept, its variants and the showcase.</p>` : ''}
      ${canMake ? html`<p class="small muted">Claude writes the shot list from this concept in one call. Its page then shows the estimate, and the owner approves the spend before anything is generated.${shotlist.mascotOf(ctx) ? ` ${shotlist.mascotOf(ctx).name} is in it only when you tick it.` : ''}</p>` : ''}
      ${c.status === 'brand_ok' ? html`<p class="small muted">Make it before the panel round opens: the panel then votes on the video. While the video is being made, the concept waits for it.</p>` : ''}
    </section>` : ''}
    ${votes.length ? html`<section class="card"><h2>Votes</h2>
      <ul class="plain">${votes.map(v => html`<li>Gate ${v.gate} · ${v.name || v.first_name || 'deleted member'}: ${v.vote ? 'YES' : 'NO'}${v.score ? ` · ${v.score}/5` : ''}${v.reason ? ` · "${v.reason}"` : ''}</li>`)}</ul>
    </section>` : ''}
    <section class="card" id="assets"><div class="card-head"><h2>Assets</h2><span class="muted small">${assets.length || ''}</span></div>
      ${assets.length ? '' : html`<p class="muted small">No assets yet. ${canTest ? 'Upload the video or image this concept is tested with.' : 'They come after Gate 1 and the panel.'}</p>`}
      <details class="a-more" ${canTest && !assets.length ? raw('open') : ''}><summary>Upload an asset</summary>
      <form method="post" action="/concepts/${c.id}/assets" enctype="multipart/form-data" class="grid-form">
        <label class="span2">File (mp4, mov, webm, jpg, png) <input type="file" name="file" required accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"></label>
        <label>Kind <select name="kind">${options(ASSET_KINDS)}</select></label>
        <label>Source <input name="provider" placeholder="Runway, phone, Figma…"></label>
        <label>Cost (${ctx.market.currency}) <input name="cost_eur" type="number" min="0" step="0.01" value="0"></label>
        <label class="check"><input type="checkbox" name="is_ai" value="1"> Made with AI (TikTok asks for its AI label on realistic AI content)</label>
        <button>Upload</button>
      </form></details>
      <div class="cards">${assets.map(a => html`<div class="card asset">
        ${a.mime?.startsWith('video/') ? html`<video src="/files/${a.filename}" controls playsinline preload="metadata"></video>` : html`<img src="/files/${a.filename}" alt="">`}
        <p class="small">#${a.id} · ${a.kind} · ${a.provider || '–'} · ${cur(ctx)}${a.cost_eur}${a.is_ai ? ' · AI' : ''}</p></div>`)}</div>
    </section>
    <section class="card" id="variants"><h2>Variants in test</h2>
      ${variants.map(v => html`<p><a href="/variants/${v.id}">${v.label}</a> · ${v.channel} ${v.publish_status ? html`· ${v.publish_status}` : ''}</p>`)}
      ${!rules.locked_at ? html`<p class="muted">The sprint rules are not locked yet, so no test can start.</p>`
      : !canTest ? html`<p class="muted">A concept enters a test only after Gate 1 and Gate 2 (status now: ${statusLabel(c.status)}).</p>`
      : html`<form method="post" action="/concepts/${c.id}/variants" class="grid-form">
          <label>Label <input name="label" required maxlength="80" value="${c.angle || 'Variant'} #${c.id}"></label>
          <label>Channel <select name="channel">${options(CHANNELS)}</select></label>
          <label>Asset <select name="asset_id">${assets.map((a, k) => html`<option value="${a.id}" ${k === 0 ? raw('selected') : ''}>#${a.id} ${a.kind}${k === 0 ? ' (newest)' : ''}</option>`)}<option value="">– no asset –</option></select></label>
          <label class="span2">Caption <textarea name="caption" rows="4">${caption}</textarea></label>
          <button class="primary">Start the variant</button></form>`}
      ${canTest ? html`<form method="post" action="/concepts/${c.id}/iterate"><button>Write 5 more ideas like this one</button></form>` : ''}
    </section>`, { refresh: c.script_status === 'pending' || made?.script_status === 'pending' ? 4 : 0 }));
});

sprints.post('/concepts/:id/script', requireUser, (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!c) return res.status(404).send(notFound(req));
  if (!canScript(c)) return back(res, `/concepts/${c.id}`, 'A script is written once the concept passes Gate 1.', true);
  if (c.script_status !== 'pending') {
    run(`UPDATE concepts SET script_status = 'pending' WHERE id = ? AND brand_id = ?`, c.id, B());
    jobs.spawn(jobs.script(c.id, num(req.body.duration)));
  }
  res.redirect(`/concepts/${c.id}`);
});

// "Make the video" (lib/concept-production.js): a production with its own shot list, written in the background. Its page
// takes over from there, as for a Radar adaptation: the estimate, the owner's approval and the build.
sprints.post('/concepts/:id/produce', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    const pid = conceptProduction.develop(id, { mascot: req.body.mascot === '1', duration: num(req.body.duration), userId: req.user.id,
      branding: req.body.branding, endClip: endClipOf(req.body) });
    jobs.spawn(conceptProduction.writeScript(pid));
    res.redirect(`/productions/${pid}`);
  } catch (e) { back(res, `/concepts/${id}`, e.message, true); }
});

// "Make it more <brand>" on a concept's hook or a line (lib/jobs.js moreFeedMe): one Claude call, on request, and "Undo".
// It takes a few seconds, so the page waits.
const moreRoutes = (path, table, to) => {
  sprints.post(`${path}/:id/more-feedme`, requireUser, async (req, res) => {
    const row = one(`SELECT * FROM ${table} WHERE id = ? AND brand_id = ?`, Number(req.params.id), B());
    if (!row) return res.status(404).send('Not found');
    try { await jobs.moreFeedMe(table, row.id); back(res, to(row), `A more ${brandCtx().core.name} version is in. Undo brings the original back.`); } catch (e) { back(res, to(row), e.message, true); }
  });
  sprints.post(`${path}/:id/more-feedme/undo`, requireUser, (req, res) => {
    const row = one(`SELECT * FROM ${table} WHERE id = ? AND brand_id = ?`, Number(req.params.id), B());
    if (!row) return res.status(404).send('Not found');
    try { jobs.undoFeedMe(table, row.id); back(res, to(row), 'The original is back.'); } catch (e) { back(res, to(row), e.message, true); }
  });
};
moreRoutes('/concepts', 'concepts', c => `/concepts/${c.id}`);
moreRoutes('/lines', 'campaign_lines', l => `/sprints/${l.sprint_id}`);

const exportId = (s, c) => `fm-s${String(s.number).padStart(2, '0')}-c${c.id}`;

// The script as one campaign.json item, in the shape of the old make_videos.py pipeline. Its button is gone (video_pipeline/
// is not in the repository): "Make the video" above makes the video. The download stays for scripts that read the shape.
sprints.get('/concepts/:id/campaign.json', requireUser, (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  const sc = c && json(c.script, null);
  if (!sc) return res.status(404).send('No script yet');
  const s = getSprint(c.sprint_id);
  const firstRadar = json(c.radar_item_ids, [])[0];
  const item = {
    id: exportId(s, c), title: String(c.hook).split('\n')[0].slice(0, 80),
    source_url: firstRadar ? one('SELECT url FROM radar_items WHERE id = ? AND brand_id = ?', firstRadar, B())?.url || '' : '',
    idea: c.hook, duration: sc.duration, seed: 100000 + c.id, prompt: sc.prompt, hook: sc.hook,
    beats: sc.beats, voice: sc.voice, caption: sc.caption, cta: sc.cta,
    provenance: { concept_id: c.id, framework: sc.framework, playbook_version: sc.playbook_version, brand_version: c.brand_version, tags: tagLine(c) },
  };
  res.set('Content-Disposition', `attachment; filename="${item.id}.json"`).json(item);
});

// The shot list, for making the video shot by shot (Hypit): the lock, each shot
// with the prompt the video model gets and the voice spoken over it, the on-screen beats and the end card.
sprints.get('/concepts/:id/shots.json', requireUser, (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  const sc = c && json(c.script, null);
  if (!sc?.locked) return res.status(404).send('No shot list yet: write the script again.');
  const s = getSprint(c.sprint_id);
  const list = {
    id: exportId(s, c), title: String(c.hook).split('\n')[0].slice(0, 80), duration: sc.duration, hook: sc.hook, locked: sc.locked,
    billed_seconds: sc.shots.reduce((a, x) => a + shotlist.billed(x), 0),
    shots: sc.shots.map((x, i) => ({ n: i + 1, start: x.start, end: x.end, seconds: Math.round((x.end - x.start) * 10) / 10, billed_seconds: shotlist.billed(x),
      action: x.action, opening: x.opening, camera: x.camera, emotion: x.emotion, uses: x.uses, end_state: x.end_state,
      frame_prompt: framePrompt(sc, x, { mascot: sc.locked.cast.some(c => c.mascot), index: i }), prompt: shotPrompt(sc, x), voice: shotlist.voiceFor(sc, x) })),
    beats: sc.beats, voice: sc.voice, caption: sc.caption, cta: sc.cta, issues: scriptIssues(sc), realism: shotlist.realism(sc),
    provenance: { concept_id: c.id, framework: sc.framework, playbook_version: sc.playbook_version, brand_version: c.brand_version,
      written_at: sc.written_at, mode: sc.mode },
  };
  res.set('Content-Disposition', `attachment; filename="${list.id}-shots.json"`).json(list);
});

sprints.post('/concepts/:id/assets', requireUser, upload.single('file'), (req, res) => {
  const ctx = brandCtx();
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!req.file) return back(res, `/concepts/${c.id}`, 'File missing or type not accepted', true);
  const s = getSprint(c.sprint_id);
  const cost = Math.max(0, num(req.body.cost_eur) || 0);
  const spent = one(`SELECT COALESCE(SUM(a.cost_eur), 0) AS e FROM assets a JOIN concepts k ON k.id = a.concept_id AND k.brand_id = a.brand_id WHERE k.sprint_id = ? AND a.brand_id = ?`, s.id, B()).e;
  if (s.budget_cap > 0 && spent + cost > s.budget_cap) {
    fs.rmSync(req.file.path, { force: true });
    return back(res, `/concepts/${c.id}`, `Over the sprint budget (${cur(ctx)}${spent} of ${cur(ctx)}${s.budget_cap} already spent).`, true);
  }
  run(`INSERT INTO assets (brand_id, concept_id, kind, filename, original_name, mime, size, is_ai, provider, cost_eur)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), c.id, ASSET_KINDS.includes(req.body.kind) ? req.body.kind : 'static', req.file.filename,
    String(req.file.originalname).slice(0, 200), req.file.mimetype, req.file.size, req.body.is_ai ? 1 : 0,
    String(req.body.provider || '').slice(0, 80), cost);
  back(res, `/concepts/${c.id}`, 'Asset uploaded');
});

sprints.post('/concepts/:id/variants', requireUser, (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  const rules = one('SELECT * FROM test_rules WHERE sprint_id = ? AND brand_id = ? AND locked_at IS NOT NULL ORDER BY version DESC LIMIT 1', c.sprint_id, B());
  if (!rules) return back(res, `/concepts/${c.id}`, 'Lock the rules first.', true);
  if (!['panel_ok', 'testing'].includes(c.status)) return back(res, `/concepts/${c.id}`, 'The concept has not passed the gates.', true);
  const asset = num(req.body.asset_id) ? one('SELECT id FROM assets WHERE id = ? AND concept_id = ? AND brand_id = ?', num(req.body.asset_id), c.id, B()) : null;
  const r = tx(() => {
    const ins = run(`INSERT INTO variants (brand_id, sprint_id, concept_id, asset_id, channel, label, caption, rules_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      B(), c.sprint_id, c.id, asset?.id || null, CHANNELS.includes(req.body.channel) ? req.body.channel : CHANNELS[0],
      String(req.body.label || `Variant ${c.id}`).slice(0, 80), String(req.body.caption || '').slice(0, 2200), rules.version);
    run(`UPDATE concepts SET status = 'testing' WHERE id = ? AND brand_id = ?`, c.id, B());
    run(`UPDATE sprints SET status = 'live' WHERE id = ? AND brand_id = ? AND status = 'draft'`, c.sprint_id, B());
    return Number(ins.lastInsertRowid);
  });
  res.redirect(`/variants/${r}?ok=Variant started`);
});

sprints.post('/concepts/:id/iterate', requireUser, (req, res) => {
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  run(`UPDATE sprints SET concepts_status = 'pending' WHERE id = ? AND brand_id = ?`, c.sprint_id, B());
  jobs.spawn(jobs.concepts(c.sprint_id, { parentId: c.id, count: 5 }));
  res.redirect(`/sprints/${c.sprint_id}?ok=Claude is writing 5 more ideas like this one. They go through Gate 1 like any new concept.`);
});

// ---------------------------------------------------------------- variant = publish kit + metrics
sprints.get('/variants/:id', requireUser, async (req, res) => {
  const ctx = brandCtx();
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!v) return res.status(404).send(notFound(req));
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', v.concept_id, B());
  const a = v.asset_id ? one('SELECT * FROM assets WHERE id = ? AND brand_id = ?', v.asset_id, B()) : null;
  const m = latestMetrics(v.id);
  const acct = tiktok.account();
  // The picker lists the latest posts of every connected account, the variant's own account first.
  let videos = [];
  let videosErr = '';
  if (req.query.pick && acct) {
    const own = accounts.accountOf(v);
    const list = tiktok.accounts().sort((x, y) => (y.id === own?.id) - (x.id === own?.id));
    for (const acc of list) {
      try { videos.push(...(await tiktok.listVideos(acc)).map(x => ({ ...x, account: acc }))); } catch (e) { videosErr += `${accounts.label(acc)}: ${e.message} `; }
    }
  }
  const isVideo = a?.mime?.startsWith('video/');
  const fields = [['impressions', 'Impressions'], ['views', 'Views'], ['views_2s', '2s views'], ['likes', 'Likes'], ['comments', 'Comments'],
    ['shares', 'Shares'], ['saves', 'Saves'], ['clicks', 'Clicks'], ['results', 'Results'], ['spend', `Spend ${ctx.market.currency}`]];
  res.send(page(req, v.label, html`
    ${flash(req)}
    ${pageHead({ back: [`/sprints/${v.sprint_id}/lab`, 'Lab'], title: v.label, pill: html`<span class="pill">${v.channel}</span>`,
      actions: html`<a class="button" href="/concepts/${c.id}">Concept →</a>`, lead: c.hook })}
    <section class="card"><h2>Posting kit</h2>
      ${a ? (isVideo ? html`<video src="/files/${a.filename}" controls playsinline class="kit"></video>` : html`<img src="/files/${a.filename}" alt="" class="kit">`) : html`<p class="muted">No asset.</p>`}
      ${a ? html`<p><a class="button" href="/files/${a.filename}" download="${a.original_name || a.filename}">Download the file</a></p>` : ''}
      <label>Caption ${copyField(html`<textarea rows="5" readonly class="copy">${v.caption}${a?.is_ai ? '\n\n(Turn on the "AI-generated" label in TikTok before posting.)' : ''}</textarea>`)}</label>
      ${a?.is_ai ? html`<p class="bad-text small">AI content: turn on the AI label in TikTok when posting.</p>` : ''}
      ${v.channel === 'TikTok organic' ? html`
        <h3>TikTok</h3>
        ${!acct ? html`<p class="muted">Connect an account on the <a href="/connect">TikTok</a> page.</p>`
        : !isVideo ? html`<p class="muted">A draft needs a video asset.</p>`
        : html`<div class="row">
            <form method="post" action="/variants/${v.id}/publish" class="row">${v.publish_id ? '' : accountPicker(req.user?.id)}${a.is_ai && !v.publish_id ? html`<label class="check"><input type="checkbox" name="ai_label" value="1"> ${ailabel.TICK}</label>` : ''}<button class="primary" ${v.publish_id ? raw('disabled') : ''}>Send to TikTok drafts</button></form>
            ${v.publish_id ? html`<form method="post" action="/variants/${v.id}/status"><button>Check the status</button></form>` : ''}
            ${v.publish_id && acct.mode === 'demo' ? html`<form method="post" action="/variants/${v.id}/simulate"><button>Demo: simulate posting from TikTok</button></form>` : ''}
          </div>`}
        ${v.publish_id ? html`<p class="small">Draft: <code>${v.publish_id}</code> · status: <b>${v.publish_status || '–'}</b>${sentLine(v)}</p>
          <p class="small muted">After the TikTok notification: open the draft, pick the sound (the Commercial Music Library on a business account), post. Then link the post here.</p>` : ''}
        ${a?.is_ai && !v.publish_id ? html`<p class="small warn-text">${ailabel.WARNING}</p>` : ''}
        ${a?.is_ai ? html`<p class="small">AI label: ${ailabel.labelText(v, true)}.</p>` : ''}
        ${v.publish_error ? html`<p class="bad-text small">${v.publish_error}</p>` : ''}
        <p>${v.tiktok_video_id ? html`Linked to post <a href="${v.tiktok_share_url}" target="_blank" rel="noopener">${v.tiktok_video_id}</a>${accounts.accountLine(v) ? ` on ${accounts.accountLine(v)}` : ''} · ` : ''}
          <a class="button" href="/variants/${v.id}?pick=1">${v.tiktok_video_id ? 'Change the post' : 'Link to the TikTok post'}</a></p>
        ${videosErr ? html`<p class="bad-text">${videosErr}</p>` : ''}
        ${videos.length ? html`<form method="post" action="/variants/${v.id}/link" class="stack">
          ${videos.map(x => html`<label class="check"><input type="radio" name="video_id" value="${x.account.id}:${x.id}" required>
            <span>${tiktok.accounts().length > 1 ? html`<b>${accounts.label(x.account)}</b> · ` : ''}${(x.title || x.video_description || x.id).slice(0, 80)} · ${new Date((x.create_time || 0) * 1000).toLocaleString('en-GB')} · ${x.view_count ?? '?'} views</span></label>`)}
          <button>Link</button></form>` : ''}
        ${v.tiktok_video_id ? html`<form method="post" action="/variants/${v.id}/pull"><button>Pull the metrics from TikTok</button></form>` : ''}` : ''}
    </section>
    <section class="card"><h2>Metrics</h2>
      <p class="small muted">${m.snapshots} records · last ${localTime(m.updated)}. Fields left empty are not overwritten.</p>
      <form method="post" action="/variants/${v.id}/metrics" class="grid-form metrics">
        ${fields.map(([k, label]) => html`<label>${label}<input name="${k}" type="number" min="0" step="any" placeholder="${m[k] ?? ''}"></label>`)}
        <button>Add by hand</button>
      </form>
      <p class="small">Share rate ${pct(rate(m, 'share_rate').value)} · Hook rate ${pct(rate(m, 'hook_rate').value)} · CTR ${pct(rate(m, 'ctr').value)} · Results ${m.results ?? '–'}</p>
      <p class="small muted">For a drop page, use the UTM <code>v${v.id}</code>: reservations count automatically as results here.</p>
    </section>
    ${(() => {
      const assets = all('SELECT id, kind FROM assets WHERE concept_id = ? AND brand_id = ? ORDER BY id DESC', c.id, B());
      const posted = Boolean(v.publish_id || v.tiktok_video_id);
      return html`<details class="card"><summary>Change or remove this variant</summary>
        <form method="post" action="/variants/${v.id}/edit" class="grid-form">
          <label>Label <input name="label" required maxlength="80" value="${v.label}"></label>
          <label>Channel <select name="channel">${options(CHANNELS, v.channel)}</select></label>
          <label class="span2">Asset <select name="asset_id">${assets.map(x => html`<option value="${x.id}" ${x.id === v.asset_id ? raw('selected') : ''}>#${x.id} ${x.kind}</option>`)}<option value="" ${v.asset_id ? '' : raw('selected')}>– no asset –</option></select></label>
          <label class="span2">Caption <textarea name="caption" rows="4">${v.caption}</textarea></label>
          <div class="span2 form-actions"><button>Save the changes</button></div>
        </form>
        ${posted ? html`<p class="small muted">This variant is already on TikTok, so it stays in the test. To leave it out, stop adding numbers: a variant without numbers is not compared.</p>`
        : html`<form method="post" action="/variants/${v.id}/delete" onsubmit="return confirm('Remove this variant from the test? Its numbers are deleted too.')"><button class="danger">Remove from the test</button></form>`}
      </details>`;
    })()}`));
});

sprints.post('/variants/:id/edit', requireUser, (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!v) return res.status(404).send(notFound(req));
  const asset = num(req.body.asset_id) ? one('SELECT id FROM assets WHERE id = ? AND concept_id = ? AND brand_id = ?', num(req.body.asset_id), v.concept_id, B()) : null;
  run('UPDATE variants SET label = ?, channel = ?, asset_id = ?, caption = ? WHERE id = ? AND brand_id = ?', String(req.body.label || v.label).slice(0, 80),
    CHANNELS.includes(req.body.channel) ? req.body.channel : v.channel, asset?.id || null, String(req.body.caption ?? v.caption).slice(0, 2200), v.id, B());
  back(res, `/variants/${v.id}`, 'Variant saved');
});

// Only a variant that never reached TikTok can be removed; its concept goes back to "passed the panel" when it has no other variant.
sprints.post('/variants/:id/delete', requireUser, (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!v) return res.status(404).send(notFound(req));
  if (v.publish_id || v.tiktok_video_id) return back(res, `/variants/${v.id}`, 'This variant is on TikTok, so it stays in the test.', true);
  tx(() => {
    run('DELETE FROM metric_snapshots WHERE variant_id = ? AND brand_id = ?', v.id, B());
    run('DELETE FROM variants WHERE id = ? AND brand_id = ?', v.id, B());
    if (!one('SELECT id FROM variants WHERE concept_id = ? AND brand_id = ?', v.concept_id, B())) run(`UPDATE concepts SET status = 'panel_ok' WHERE id = ? AND brand_id = ? AND status = 'testing'`, v.concept_id, B());
  });
  back(res, `/sprints/${v.sprint_id}/lab`, 'Variant removed from the test');
});

sprints.post('/variants/:id/publish', requireUser, async (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  const a = v.asset_id ? one('SELECT * FROM assets WHERE id = ? AND brand_id = ?', v.asset_id, B()) : null;
  if (!a?.mime?.startsWith('video/')) return back(res, `/variants/${v.id}`, 'A video asset is missing', true);
  // An asset uploaded as "Made with AI": the AI label tick is optional. Without it the draft still goes, with the
  // warning, and the send is recorded as an override (lib/ailabel.js).
  const ai = ailabel.isAi(a);
  const tick = req.body?.ai_label === '1';
  try {
    if (v.publish_id) return back(res, `/variants/${v.id}`, 'This variant is already in the TikTok drafts.', true);
    const account = accounts.chosen(Number(req.body?.account) || null, req.user.id);
    const c = one('SELECT hook FROM concepts WHERE id = ? AND brand_id = ?', v.concept_id, B());
    const pid = await tiktok.uploadDraft(brandFileForRead('uploads', path.basename(a.filename)), a.mime, c.hook, account);
    accounts.recordSend('variants', v.id, { publishId: pid, accountId: account.id, userId: req.user.id });
    if (ai) ailabel.record('variants', v.id, req.user.id, tick);
    const warning = ailabel.warning(ai, tick);
    back(res, `/variants/${v.id}`, `Sent to ${accounts.label(account)}. Check the notification in TikTok (inbox).${warning ? ` ${warning} Sent without the tick: recorded.` : ''}`);
  } catch (e) {
    run('UPDATE variants SET publish_error = ? WHERE id = ? AND brand_id = ?', e.message, v.id, B());
    back(res, `/variants/${v.id}`, e.message, true);
  }
});

sprints.post('/variants/:id/status', requireUser, async (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  try {
    const st = await accounts.statusOf('variants', v);
    run('UPDATE variants SET publish_status = ?, publish_error = ? WHERE id = ? AND brand_id = ?', st.status, st.fail_reason || null, v.id, B());
    back(res, `/variants/${v.id}`, `Status: ${st.status}`);
  } catch (e) { back(res, `/variants/${v.id}`, e.message, true); }
});

sprints.post('/variants/:id/simulate', requireUser, (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (tiktok.account()?.mode !== 'demo') return back(res, `/variants/${v.id}`, 'Demo mode only', true);
  tiktok.simulatePost(v.publish_id);
  back(res, `/variants/${v.id}`, 'Demo: the post is now on the account. Link it to the variant.');
});

sprints.post('/variants/:id/link', requireUser, async (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  try {
    // "account id:video id" from the picker; a bare video id is looked for on every connected account.
    const [accountId, videoId] = String(req.body.video_id || '').includes(':') ? String(req.body.video_id).split(':') : [null, String(req.body.video_id || '')];
    const preferred = tiktok.accountById(accountId) || accounts.accountOf(v);
    const found = await accounts.findPost(videoId, preferred);
    const vid = found.video;
    if (!vid) return back(res, `/variants/${v.id}`, 'That video is not on a connected TikTok account', true);
    run('UPDATE variants SET tiktok_video_id = ?, tiktok_share_url = ?, tiktok_account_id = ? WHERE id = ? AND brand_id = ?', vid.id, vid.share_url || null, found.account.id, v.id, B());
    saveTikTokSnapshot(v.id, vid);
    back(res, `/variants/${v.id}`, 'Linked. The first metrics were pulled.');
  } catch (e) { back(res, `/variants/${v.id}`, e.message, true); }
});

function saveTikTokSnapshot(variantId, vid) {
  run(`INSERT INTO metric_snapshots (brand_id, variant_id, source, views, likes, comments, shares) VALUES (?, ?, 'tiktok', ?, ?, ?, ?)`,
    B(), variantId, vid.view_count ?? null, vid.like_count ?? null, vid.comment_count ?? null, vid.share_count ?? null);
}

// Each variant's post is read with the token of the account it is on (lib/tiktok-accounts.js).
export async function pullSprint(sprintId) {
  const vs = all('SELECT id, tiktok_video_id, tiktok_account_id FROM variants WHERE sprint_id = ? AND brand_id = ? AND tiktok_video_id IS NOT NULL', sprintId, B());
  return accounts.pullGrouped(vs, (v, vid) => saveTikTokSnapshot(v.id, vid));
}

sprints.post('/variants/:id/pull', requireUser, async (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  try {
    const acct = v.tiktok_account_id ? accounts.accountOf(v) : tiktok.account();
    if (!acct) return back(res, `/variants/${v.id}`, `This post is on ${accounts.accountLine(v)}. Connect that account again to pull its metrics.`, true);
    const [vid] = await tiktok.queryVideos([v.tiktok_video_id], acct);
    if (vid) saveTikTokSnapshot(v.id, vid);
    back(res, `/variants/${v.id}`, vid ? 'Metrics updated' : 'TikTok did not return the video', !vid);
  } catch (e) { back(res, `/variants/${v.id}`, e.message, true); }
});

sprints.post('/variants/:id/metrics', requireUser, (req, res) => {
  const v = one('SELECT * FROM variants WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  const f = ['impressions', 'views', 'views_2s', 'likes', 'comments', 'shares', 'saves', 'clicks', 'results', 'spend'];
  const vals = f.map(k => { const n = num(req.body[k]); return n === null ? null : Math.max(0, n); });
  if (vals.every(x => x === null)) return back(res, `/variants/${v.id}`, 'No field filled in', true);
  run(`INSERT INTO metric_snapshots (brand_id, variant_id, source, ${f.join(', ')}) VALUES (?, ?, 'manual', ${f.map(() => '?').join(', ')})`, B(), v.id, ...vals);
  back(res, `/variants/${v.id}`, 'Metrics saved');
});

// ---------------------------------------------------------------- lab
sprints.get('/sprints/:id/lab', requireUser, (req, res) => {
  const ctx = brandCtx();
  const s = getSprint(req.params.id);
  if (!s) return res.status(404).send(notFound(req));
  const ev = evaluateSprint(s.id);
  const decisions = all('SELECT d.*, u.name, v.label FROM decisions d LEFT JOIN users u ON u.id = d.decided_by LEFT JOIN variants v ON v.id = d.variant_id AND v.brand_id = d.brand_id WHERE d.sprint_id = ? AND d.brand_id = ? ORDER BY d.id', s.id, B());
  const spend = one(`SELECT COALESCE(SUM(a.cost_eur), 0) AS e FROM assets a JOIN concepts k ON k.id = a.concept_id AND k.brand_id = a.brand_id WHERE k.sprint_id = ? AND a.brand_id = ?`, s.id, B()).e
    + ev.rows.reduce((t, x) => t + (x.metrics.spend || 0), 0);
  const admin = atLeast(req.membership?.role, 'owner');
  const verdictCls = { winner: 'ok', inconclusive: 'bad', insufficient: 'warn', baseline: 'warn' }[ev.status] || 'muted';
  res.send(page(req, `Lab · sprint ${s.number}`, html`
    ${flash(req)}
    ${pageHead({ back: ['/sprints', 'All sprints'], title: 'Lab', pill: statusPill(s.status), lead: 'The test of this sprint: the numbers, the verdict under the locked rules, the decision.' })}
    ${tabs(sprintTabs(s), req.path)}
    ${!ev.rows.length && !decisions.length ? (() => {
      // Nothing in test yet: say what comes first and link straight to it.
      const ready = all(`SELECT id, hook FROM concepts WHERE sprint_id = ? AND brand_id = ? AND status = 'panel_ok' ORDER BY id`, s.id, B());
      return html`<section class="card empty-lab"><h2>No variant in test yet</h2>${ready.length
        ? html`<p>These concepts passed both gates. Open one, upload its video and start a variant:</p><ul class="plain">${ready.map(c => html`<li><a href="/concepts/${c.id}">${c.hook}</a> →</li>`)}</ul>`
        : html`<p class="muted">A concept reaches the test after Gate 1 and the panel (Gate 2).</p><a class="button" href="/gates">Go to the gates</a>`}</section>`;
    })() : ''}
    <section class="card">
      ${ev.rules ? html`<p class="small">Rules v${ev.rules.version}, locked ${localTime(ev.rules.locked_at)}: <b>${ev.metric.label}</b> (${ev.metric.help}),
        wins with ≥ +${Math.round(ev.rules.threshold_rel * 100)}% and p &lt; 0.05, at least ${ev.rules.min_sample} in the denominator. Rung: ${ev.rules.rung}.</p>` : ''}
      ${ev.decide_on ? html`<p class="small"><b>Decision date: ${ev.decide_on}</b>${ev.provisional ? ` · until then every verdict is provisional` : ' · reached: the verdict counts'}</p>` : ''}
      <p class="small">Spent: ${cur(ctx)}${spend.toFixed(2)} of ${cur(ctx)}${s.budget_cap}${s.budget_cap && spend > s.budget_cap ? html` <b class="bad-text">· over budget</b>` : ''}</p>
    </section>
    ${!ev.rows.length && !decisions.length ? '' : html`<section class="card">
      <div class="card-head"><h2>Variants</h2><form method="post" action="/sprints/${s.id}/pull"><button>Pull the metrics from TikTok</button></form></div>
      <table class="tbl"><thead><tr><th>Variant</th><th>Channel</th><th>Views</th><th>Impressions</th><th>Shares</th><th>Share rate</th><th>Hook rate</th><th>CTR</th><th>Results</th><th>${ev.metric?.label || 'Metric'}</th></tr></thead>
      <tbody>${ev.rows.map(x => html`<tr class="${ev.winners?.includes(x.variant.id) ? 'win' : ''}">
        <td><a href="/variants/${x.variant.id}">${x.variant.label}</a></td><td>${x.variant.channel}</td>
        <td>${x.metrics.views ?? '–'}</td><td>${x.metrics.impressions ?? '–'}</td><td>${x.metrics.shares ?? '–'}</td>
        <td>${pct(rate(x.metrics, 'share_rate').value)}</td><td>${pct(rate(x.metrics, 'hook_rate').value)}</td><td>${pct(rate(x.metrics, 'ctr').value)}</td>
        <td>${x.metrics.results ?? '–'}</td><td><b>${pct(x.r.value)}</b> <span class="small muted">${x.r.num}/${x.r.den}</span></td></tr>`)}</tbody></table>
      ${ev.groups?.length ? ev.groups.map(g => html`<div class="verdict ${{ winner: 'ok', inconclusive: 'bad', insufficient: 'warn', baseline: 'warn' }[g.status] || 'muted'}">${ev.groups.length > 1 ? html`<b>${g.channel}.</b> ` : ''}${g.text}</div>`)
        : html`<div class="verdict ${verdictCls}">${ev.text}</div>`}
      ${ev.groups?.length > 1 ? html`<p class="small muted">Each channel is judged on its own: organic posts and ads reach different people and are counted differently.</p>` : ''}
      <p class="small muted">The verdict is computed from the locked rules. A person makes the decision.</p>
    </section>
    <section class="card"><h2>Decision</h2>
      ${decisions.map(d => html`<p><b>${d.outcome}</b>${json(d.evaluation, {})?.early ? html` <span class="pill warn">before the decision date</span>` : ''}${d.label ? ` · ${d.label}` : ''} · ${d.name} · ${localTime(d.created_at)}${d.note ? html`<br><span class="muted">${d.note}</span>` : ''}</p>`)}
      ${admin && s.status !== 'closed' ? html`<form method="post" action="/sprints/${s.id}/decide" class="grid-form" onsubmit="return confirm('Record this decision? It cannot be changed afterwards.')">
        <label>Decision <select name="outcome">${options(OUTCOMES, ev.status === 'winner' && !ev.provisional ? 'Iterate ×5' : 'Kill')}</select></label>
        <label>Variant <select name="variant_id"><option value="">–</option>${ev.rows.map(x => html`<option value="${x.variant.id}" ${!ev.provisional && ev.winner?.id === x.variant.id ? raw('selected') : ''}>${x.variant.label}</option>`)}</select></label>
        <label class="span2">Why (one sentence) <input name="note" maxlength="500" required></label>
        ${ev.provisional ? html`<label class="check span2"><input type="checkbox" name="early" value="1"> Decide before the decision date (${ev.decide_on}). Needed for anything but Kill: early winners are the ones most often wrong.</label>` : ''}
        <button class="primary">Record the decision</button></form>` : ''}
      ${!admin ? html`<p class="muted">The owner confirms the decision.</p>` : ''}
    </section>
    <section class="card" id="close"><h2>Close the sprint</h2>
      ${s.status === 'closed' ? html`<p><b>What we learned:</b> ${s.learning}</p>`
      : admin ? html`<form method="post" action="/sprints/${s.id}/close" class="stack" onsubmit="return confirm('Close the sprint? A closed sprint cannot be reopened.')">
          <label>What we learned about the audience (one sentence, required) <textarea name="learning" rows="2" required maxlength="1000"></textarea></label>
          <button ${decisions.length ? '' : raw('disabled')}>Close the sprint</button>
          ${decisions.length ? '' : html`<p class="small muted">Make a decision first.</p>`}</form>` : ''}
    </section>`}`));
});

sprints.post('/sprints/:id/pull', requireUser, async (req, res) => {
  try {
    const n = await pullSprint(Number(req.params.id));
    back(res, `/sprints/${req.params.id}/lab`, `${n} variants updated from TikTok`);
  } catch (e) { back(res, `/sprints/${req.params.id}/lab`, e.message, true); }
});

sprints.post('/sprints/:id/decide', requireUser, requireRole('owner'), (req, res) => {
  const s = getSprint(req.params.id);
  const outcome = OUTCOMES.includes(req.body.outcome) ? req.body.outcome : null;
  if (!outcome) return back(res, `/sprints/${s.id}/lab`, 'Choose a decision', true);
  const v = num(req.body.variant_id) ? one('SELECT * FROM variants WHERE id = ? AND sprint_id = ? AND brand_id = ?', num(req.body.variant_id), s.id, B()) : null;
  if (outcome !== 'Kill' && !v) return back(res, `/sprints/${s.id}/lab`, 'Choose the variant you take forward', true);
  const ev = evaluateSprint(s.id);
  const early = Boolean(ev.provisional);
  if (early && outcome !== 'Kill' && !req.body.early) {
    return back(res, `/sprints/${s.id}/lab`, `The decision date is ${ev.decide_on}. To decide before it, tick "Decide before the decision date".`, true);
  }
  run('INSERT INTO decisions (brand_id, sprint_id, variant_id, outcome, evaluation, note, decided_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    B(), s.id, v?.id || null, outcome, JSON.stringify({ status: ev.status, text: ev.text, early, decide_on: ev.decide_on }), String(req.body.note || '').slice(0, 500), req.user.id);
  run(`UPDATE sprints SET status = 'review' WHERE id = ? AND brand_id = ? AND status != 'closed'`, s.id, B());
  if (outcome === 'Iterate ×5') {
    run(`UPDATE sprints SET concepts_status = 'pending' WHERE id = ? AND brand_id = ?`, s.id, B());
    jobs.spawn(jobs.concepts(s.id, { parentId: v.concept_id, count: 5 }));
    return back(res, `/sprints/${s.id}`, 'Decision saved. Claude is writing 5 more ideas like the winner; they go through Gate 1.');
  }
  if (outcome === 'Graduate → merch') return res.redirect(`/drops/new?concept=${v.concept_id}&variant=${v.id}`);
  back(res, `/sprints/${s.id}/lab`, 'Decision saved');
});

sprints.post('/sprints/:id/close', requireUser, requireRole('owner'), (req, res) => {
  const s = getSprint(req.params.id);
  const learning = String(req.body.learning || '').trim();
  if (!learning) return back(res, `/sprints/${s.id}/lab`, 'Write what you learned', true);
  if (!one('SELECT id FROM decisions WHERE sprint_id = ? AND brand_id = ?', s.id, B())) return back(res, `/sprints/${s.id}/lab`, 'Make a decision first', true);
  run(`UPDATE sprints SET status = 'closed', learning = ?, closed_at = datetime('now') WHERE id = ? AND brand_id = ?`, learning.slice(0, 1000), s.id, B());
  back(res, `/learnings`, `Sprint ${s.number} is closed`);
});

// ---------------------------------------------------------------- learnings
sprints.get('/learnings', requireUser, (req, res) => {
  const list = all(`SELECT * FROM sprints WHERE brand_id = ? AND status = 'closed' ORDER BY closed_at DESC`, B());
  res.send(page(req, 'Learnings', html`
    ${flash(req)}
    ${pageHead({ title: 'Learnings', lead: 'What each closed sprint taught, and what works by tag. Claude learns your taste from this history.' })}
    ${tabs(LEARN_TABS, req.path)}
    <section class="card"><h2>What works, by tag</h2>
      <p class="small muted">Share rate of organic variants with at least 500 views, grouped by the concept's tags. Signal, not proof: organic reach is not controlled. This table goes into every new concept generation.</p>
      ${tagStats().length ? html`<table class="tbl"><thead><tr><th>Tag</th><th>Value</th><th class="num">Variants</th><th class="num">Views</th><th class="num">Share rate</th></tr></thead>
        <tbody>${tagStats().map(t => html`<tr><td>${t.dimension}</td><td>${t.value}</td><td class="num">${t.variants}</td><td class="num">${t.views.toLocaleString('en')}</td><td class="num">${pct(t.rate)}</td></tr>`)}</tbody></table>`
      : html`<p class="muted">No tagged variant has 500 views yet.</p>`}
    </section>
    ${list.map(s => {
      const ds = all('SELECT d.*, v.label FROM decisions d LEFT JOIN variants v ON v.id = d.variant_id AND v.brand_id = d.brand_id WHERE d.sprint_id = ? AND d.brand_id = ?', s.id, B());
      return html`<section class="card"><div class="card-head"><h2>Sprint ${s.number}</h2><span class="muted small">${localTime(s.closed_at)}</span></div>
        <p class="lead">"${s.core_message}"</p><p><b>Hypothesis:</b> ${s.hypothesis}</p>
        <p><b>Decisions:</b> ${ds.map(d => `${d.outcome}${d.label ? ` (${d.label})` : ''}`).join(' · ')}</p>
        <p class="learning">${s.learning}</p><a href="/sprints/${s.id}/lab">Lab →</a></section>`;
    })}
    ${list.length ? '' : html`<p class="muted">No closed sprint yet.</p>`}`));
});

// ---------------------------------------------------------------- uploaded files (logged-in only)
sprints.get('/files/:name', requireUser, (req, res) => {
  const name = path.basename(req.params.name);
  if (!one('SELECT id FROM assets WHERE filename = ? AND brand_id = ?', name, B()) && !one('SELECT id FROM drops WHERE image = ? AND brand_id = ?', name, B())) return res.status(404).end();
  const file = brandFileForRead('uploads', name);
  res.sendFile(path.basename(file), { root: path.dirname(file) });
});
