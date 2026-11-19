// The content method on a piece's page (lib/method.js): the Recipe card, the QA grid next to the automatic checks, the
// run manifest and the retries line at a new try. Plus a reader for method/ itself, so every [[note]] a step links to
// opens in the app: /method (the README), /method/p/P03 (a recipe), /method/n/<note id>, /method/t/11 (a template),
// /method/s/S11 (a source), /method/d/INDEX (a top page). Everything here is free and nothing blocks a piece.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { html, raw, esc, page, pageHead, localTime } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { one, json } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { ROOT } from '../lib/config.js';
import * as production from '../lib/production.js';
import * as method from '../lib/method.js';
import { NOTE_ID, note } from '../lib/method-checks.js';

export const methodRouter = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const plural = (n, one1, many = `${one1}s`) => `${n} ${n === 1 ? one1 : many}`;

// The card's own style and behaviour, versioned by the files' time so an edit reaches the browser without a restart.
const ASSETS = ['method.css', 'method.js'].map(f => path.join(ROOT, 'public', f));
const assetV = () => Math.max(...ASSETS.map(f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } })).toString(36).replace('.', '');
const assets = () => raw(`<link rel="stylesheet" href="/static/method.css?v=${assetV()}"><script src="/static/method.js?v=${assetV()}" defer></script>`);

// ---------------------------------------------------------------- Markdown of method/, as a page
// Small on purpose: headings, paragraphs, lists, tables, code, bold, [[note]] links, links between the files, and the
// templates named T01 to T16. Everything is escaped first; only these tags are added.
function resolveLink(url) {
  if (/^https?:\/\//.test(url)) return { href: url, external: true };
  const clean = url.split('#')[0].replace(/^(\.\.\/)+/, '');
  if (!clean || clean === 'playbooks/' || clean === 'notes/') return { href: '/method' };
  const base = path.basename(clean).replace(/\.(md|json)$/, '');
  const t = /templates\/(\d{2})-/.exec(clean);
  if (t) return method.pageOf('t', t[1]) ? { href: `/method/t/${t[1]}` } : null;
  const pb = /^(P\d{2})/.exec(base);
  if (pb && method.pageOf('p', pb[1])) return { href: `/method/p/${pb[1]}` };
  const s = /^(S\d{2})/.exec(base);
  if (s && method.pageOf('s', s[1])) return { href: `/method/s/${s[1]}` };
  if (method.pageOf('n', base)) return { href: `/method/n/${encodeURIComponent(base)}` };
  if (method.pageOf('d', base)) return { href: `/method/d/${base}` };
  return null;
}
export function inline(text) {
  const keep = [];
  const hold = s => { keep.push(s); return `\u0001${keep.length - 1}\u0001`; };
  let t = esc(text);
  t = t.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${c}</code>`));
  t = t.replace(/\[\[([^\]]+)\]\]/g, (_, id) => { const h = method.hrefFor(id); return hold(h ? `<a href="${h}">${id}</a>` : `<span class="method-ref">${id}</span>`); });
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const to = resolveLink(url.replace(/&amp;/g, '&'));
    return hold(!to ? label : to.external ? `<a href="${esc(to.href)}" target="_blank" rel="noopener noreferrer">${label}</a>` : `<a href="${to.href}">${label}</a>`);
  });
  t = t.replace(/\bT(\d{2})\b/g, (m, n) => (method.pageOf('t', n) ? hold(`<a href="/method/t/${n}">${m}</a>`) : m));
  t = t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return t.replace(/\u0001(\d+)\u0001/g, (_, i) => keep[Number(i)]);
}
export function markdown(text) {
  const out = [];
  const lines = String(text).replace(/\r/g, '').split('\n');
  let para = [];
  let listTag = null;
  const flush = () => { if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`); para = []; };
  const closeList = () => { if (listTag) out.push(`</${listTag}>`); listTag = null; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flush(); closeList();
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      out.push(`<pre>${esc(code.join('\n'))}</pre>`);
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flush(); closeList();
      const rows = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(lines[i]);
      i--;
      const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const body = rows.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      const [head, ...rest] = body;
      out.push(`<div class="table-wrap"><table class="method-table"><thead><tr>${cells(head).map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead>
        <tbody>${rest.map(r => `<tr>${cells(r).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const h = /^(#{1,4})\s+(.+)$/.exec(line);
    if (h) { flush(); closeList(); const n = Math.min(4, h[1].length + 1); out.push(`<h${n}>${inline(h[2])}</h${n}>`); continue; }
    const li = /^\s*(\d+\.|[-*])\s+(.+)$/.exec(line);
    if (li) {
      flush();
      const tag = /\d/.test(li[1]) ? 'ol' : 'ul';
      if (listTag !== tag) { closeList(); out.push(`<${tag}>`); listTag = tag; }
      out.push(`<li>${inline(li[2])}</li>`);
      continue;
    }
    if (!line.trim()) { flush(); closeList(); continue; }
    closeList();
    para.push(line.replace(/^>\s?/, '').trim());
  }
  flush(); closeList();
  return out.join('\n');
}
// A note's frontmatter (between the first two "---" lines) and its body.
export function splitFront(text) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(String(text).replace(/\r/g, ''));
  if (!m) return { meta: {}, body: String(text) };
  const meta = Object.fromEntries(m[1].split('\n').map(l => /^(\w+):\s*(.*)$/.exec(l)).filter(Boolean).map(x => [x[1], x[2].trim()]));
  return { meta, body: String(text).slice(m[0].length) };
}

const KIND_NAME = { p: 'Recipe', n: 'Note', t: 'Template', s: 'Source', d: 'Method' };
function methodPage(req, res, kind, id) {
  const pg = method.pageOf(kind, id);
  let text = null;
  try { text = pg ? fs.readFileSync(pg.file, 'utf8') : null; } catch { text = null; }
  if (!pg || text === null) return res.status(404).send(page(req, 'Not found', html`<div class="empty"><p><b>This page of the method is not here.</b></p><p><a href="/method">The method</a></p></div>`));
  const { meta, body } = splitFront(text);
  const sources = String(meta.sources || '').split(',').map(s => s.trim()).filter(Boolean);
  const content = pg.file.endsWith('.json') ? raw(`<pre>${esc(text)}</pre>`) : raw(markdown(body));
  const from = /^\/productions\/\d+$/.test(String(req.query.from || '')) ? String(req.query.from) : null;
  res.send(page(req, meta.title || pg.title, html`
    ${pageHead({ back: from ? [`${from}#recipe`, 'Back to the piece'] : ['/method', 'The method'], title: meta.title || pg.title, lead: `${KIND_NAME[kind]}${meta.stage ? ` · ${meta.stage}` : ''}${meta.status ? ` · ${meta.status}` : ''}` })}
    ${assets()}
    <article class="card method-doc">${content}
      ${sources.length ? html`<p class="small muted">Sources: ${sources.map((s, i) => html`${i ? ', ' : ''}${/^S\d{2}$/.test(s) && method.pageOf('s', s) ? html`<a href="/method/s/${s}">${s}</a>` : s}`)}</p>` : ''}
      ${meta.links ? html`<p class="small">Read next: ${raw(String(meta.links).split(',').map(x => x.trim()).filter(Boolean).map(x => inline(`[[${x}]]`)).join(', '))}</p>` : ''}
    </article>
    <p class="small muted">A starting point, not a rule: the team decides, and a test card turns what we try into a precedent.</p>`));
}
methodRouter.get('/method', requireUser, (req, res) => methodPage(req, res, 'd', 'README'));
methodRouter.get('/method/:kind/:id', requireUser, (req, res) => {
  const { kind, id } = req.params;
  if (!KIND_NAME[kind]) return res.status(404).send(page(req, 'Not found', html`<div class="empty"><p><b>This page of the method is not here.</b></p></div>`));
  methodPage(req, res, kind, id);
});

// ---------------------------------------------------------------- the Recipe card
const contextOf = p => ({
  item: p.radar_item_id ? one('SELECT id, analysis FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B()) : null,
  account: p.account_id ? one('SELECT id, name FROM social_accounts WHERE id = ? AND brand_id = ?', p.account_id, B()) : null,
});
// A recipe is offered on a piece the team makes; a variant follows its parent's.
const offered = p => Boolean(p) && p.kind !== 'variant';

// The step's own words, linked: [[notes]] and T templates open in the method reader, with the way back to this piece.
const stepText = (s, from) => raw(inline(s.text).replace(/href="\/method\/([^"]+)"/g, (_, x) => `href="/method/${x}${x.includes('?') ? '&' : '?'}from=${encodeURIComponent(from)}"`));

export function recipeCard(p) {
  if (!offered(p)) return '';
  const st = method.recipeState(p, contextOf(p));
  const from = `/productions/${p.id}`;
  if (!st.recipe && !st.proposed) return '';
  if (st.hidden) {
    return html`<section class="card method-hidden" id="recipe">${assets()}<form method="post" action="/productions/${p.id}/method/recipe" class="row between">
      <span class="small muted">Recipe hidden${st.recipe ? ` (${st.recipe.id}, ${st.done} of ${st.total} steps)` : ''}.</span>
      <input type="hidden" name="hidden" value="0"><button class="quiet">Show the recipe</button></form></section>`;
  }
  const pb = st.recipe;
  if (!pb) return '';
  const isProposal = !st.chosen || st.chosen === st.proposed?.id;
  return html`<section class="card method-recipe" id="recipe">${assets()}
    <div class="card-head"><h2>Recipe</h2><span class="pill ${st.done === st.total && st.total ? 'ok' : ''}" data-method-count>${st.done} of ${st.total} steps</span></div>
    <p class="method-pb"><a href="/method/p/${pb.id}?from=${encodeURIComponent(from)}"><b>${pb.id}</b> · ${pb.title}</a></p>
    <p class="small muted">${isProposal && st.proposed ? html`Proposed because ${st.proposed.why}.` : 'Picked by the team.'} A guide, not a rule: tick what is done, change the recipe or hide it. Nothing here blocks the piece or spends anything.</p>
    <form method="post" action="/productions/${p.id}/method/steps" data-method-steps data-playbook="${pb.id}">
      <input type="hidden" name="playbook" value="${pb.id}">
      <ol class="method-steps">${pb.steps.map(s => html`<li><label class="check"><input type="checkbox" name="step" value="${s.n}" ${st.ticks.has(s.n) ? raw('checked') : ''}>
        <span><b>${s.label}.</b> ${stepText(s, from)}</span></label></li>`)}</ol>
      <div class="row method-save"><button data-nojs>Save the ticks</button><span class="small muted" data-method-status role="status"></span></div>
    </form>
    ${pb.cost ? html`<p class="small"><b>Cost on our route:</b> ${raw(inline(pb.cost))}</p>` : ''}
    ${pb.watch ? html`<p class="small"><b>Watch:</b> ${stepText({ text: pb.watch }, from)}</p>` : ''}
    <details class="method-change"><summary class="small">Change the recipe</summary>
      <form method="post" action="/productions/${p.id}/method/recipe" class="row">
        <label class="small">Recipe <select name="playbook">
          <option value="">${st.proposed ? `Proposed: ${st.proposed.id}` : 'None'}</option>
          ${method.playbooks().map(x => html`<option value="${x.id}" ${st.chosen === x.id ? raw('selected') : ''}>${x.id} · ${x.title}</option>`)}</select></label>
        <button>Use this recipe</button></form>
      ${st.proposed?.also?.length ? html`<p class="small muted">Also close: ${st.proposed.also.map((id, i) => html`${i ? ', ' : ''}<a href="/method/p/${id}?from=${encodeURIComponent(from)}">${id} · ${method.playbook(id)?.title || ''}</a>`)}.</p>` : ''}
      <form method="post" action="/productions/${p.id}/method/recipe"><input type="hidden" name="hidden" value="1"><button class="link">Hide the recipe on this piece</button></form>
      <p class="small muted">Ticks are kept per recipe, so switching back loses nothing. <a href="/method">The whole method</a>.</p>
    </details>
  </section>`;
}
// One line on a unit's piece card: the recipe and how far it is.
export function recipeLine(p) {
  if (!offered(p)) return '';
  const st = method.recipeState(p, contextOf(p));
  if (!st.recipe || st.hidden) return '';
  return html`<dt>Recipe</dt><dd><a href="/productions/${p.id}#recipe">${st.recipe.id}</a> · ${st.done} of ${st.total} steps</dd>`;
}

// ---------------------------------------------------------------- retries (the repair protocol)
// At the estimate of a new try: how many tries this shot list had, against two. A warning only.
// `quiet`: nothing on a first try (no failed or redone build yet).
export function retriesLine(p, { quiet = false } = {}) {
  const n = method.retriesOf(p);
  if (quiet && !n && p.status !== 'error') return '';
  const shots = json(p.script, null)?.shots?.length || 0;
  const over = n >= method.MAX_RETRIES;
  const help = html`<a href="/method/n/repair-protocol?from=${encodeURIComponent(`/productions/${p.id}`)}">the repair protocol</a>`;
  return html`<p class="small method-retries ${over ? 'warn-text' : ''}" data-retries="${n}"><b>Retries on ${shots > 1 ? 'these shots' : 'this shot'}: ${n} / ${method.MAX_RETRIES}.</b>
    ${over ? html`Two tries did not fix it. The method suggests changing the plan (the framing, the action or the first frame) instead of trying again: see ${help}. You decide.`
    : n === 1 ? html`One more try is fine: change one input only (${help}).` : html`Before a new try, change one input only (${help}).`}</p>`;
}

// ---------------------------------------------------------------- the QA grid and the manifest
const GRADE = { 0: 'bad', 1: 'warn', 2: 'ok' };
export function qaGridCard(p) {
  if (!p || p.status !== 'done' || !(json(p.outputs, []) || []).some(o => o.kind === 'video')) return '';
  const reviews = method.qaReviews(p.id);
  const last = reviews[0]?.record || { checks: {} };
  const sum = reviews[0] ? method.qaSummary(last) : null;
  const counted = method.retriesOf(p);
  const manifest = method.manifestFor(p);
  const from = `/productions/${p.id}`;
  return html`<section class="card method-qa" id="qa-grid">${assets()}
    <div class="card-head"><h2>Your review</h2>${sum ? html`<span class="pill ${sum.zeros ? 'bad' : sum.low ? 'warn' : 'ok'}">${sum.graded} of 7 graded${sum.low ? ` · ${sum.low} below 2` : ''}</span>` : html`<span class="pill muted">not reviewed yet</span>`}</div>
    <p class="small muted">Seven checks on the video itself (<a href="/method/n/qa-rubric?from=${encodeURIComponent(from)}">the QA rubric</a>): 2 passes, 1 works with a visible flaw, 0 fails, nothing when it does not apply.
      For a 0 or a 1, write the time, what you saw, the input that probably caused it and one repair. A person fills this in; the platform does not, and it blocks nothing.</p>
    ${reviews[0] ? html`<p class="small">Last saved by ${reviews[0].reviewer || 'a person'}, ${localTime(reviews[0].created_at)}${last.decision ? html` · decision: <b>${method.DECISIONS[last.decision]}</b>` : ''}.
      ${sum.missing.length ? html`<span class="warn-text">No time or repair yet for: ${sum.missing.join(', ')}.</span>` : ''}</p>` : ''}
    <form method="post" action="/productions/${p.id}/method/qa" class="stack">
      <ol class="method-grid">${method.QA_CHECKS.map(c => {
        const r = last.checks?.[c.key] || {};
        const low = r.score === 0 || r.score === 1;
        return html`<li data-qa-row><fieldset><legend><b>${c.name}</b> <span class="small muted">${c.hint}</span></legend>
          <span class="scores">${['', 0, 1, 2].map(v => html`<label><input type="radio" name="score_${c.key}" value="${v}" ${String(r.score ?? '') === String(v) ? raw('checked') : ''}><span title="${v === '' ? 'Does not apply' : `Grade ${v}`}">${v === '' ? '–' : v}</span></label>`)}</span>
          <details ${low || r.time || r.seen || r.input || r.repair ? raw('open') : ''}><summary class="small">Notes for a 0 or 1</summary>
            <div class="method-notes">
              <label class="small">Time <input name="time_${c.key}" value="${r.time || ''}" placeholder="e.g. 4.2 s" maxlength="300"></label>
              <label class="small">What was seen <input name="seen_${c.key}" value="${r.seen || ''}" maxlength="300"></label>
              <label class="small">Likely input <input name="input_${c.key}" value="${r.input || ''}" placeholder="the prompt line, the first frame, the reference" maxlength="300"></label>
              <label class="small">One repair <input name="repair_${c.key}" value="${r.repair || ''}" placeholder="change one thing only" maxlength="300"></label>
            </div></details></fieldset>
          ${r.score !== undefined && r.score !== null ? html`<span class="pill ${GRADE[r.score]} method-last">${r.score}</span>` : ''}</li>`;
      })}</ol>
      <div class="row method-decide">
        <label class="small">Retries used (max 2) <input type="number" name="retries" min="0" max="9" value="${last.retries ?? ''}" inputmode="numeric"></label>
        <fieldset class="row"><legend class="small">Decision</legend>${Object.entries(method.DECISIONS).map(([k, v]) => html`<label class="check small"><input type="radio" name="decision" value="${k}" ${last.decision === k ? raw('checked') : ''}> ${v}</label>`)}</fieldset>
      </div>
      <p class="small muted">The builds counted ${plural(counted, 'retry', 'retries')} on this shot list. After two, the method suggests changing the plan rather than trying again.</p>
      <div><button class="primary">Save the review</button></div>
    </form>
    ${reviews.length > 1 ? html`<details class="small"><summary>${reviews.length} reviews</summary><ul class="plain">${reviews.map(r => { const s = method.qaSummary(r.record); return html`<li>${localTime(r.created_at)} · ${r.reviewer || 'a person'} · ${s.graded} graded, ${s.low} below 2${r.record.decision ? ` · ${method.DECISIONS[r.record.decision]}` : ''}</li>`; })}</ul></details>` : ''}
    ${manifest ? html`<p class="small muted method-manifest">Run manifest: ${[manifest.model, manifest.resolution, `${manifest.duration_seconds} s`, `$${Number(manifest.cost_usd).toFixed(2)}`, manifest.prompt_sha256 ? `prompt ${manifest.prompt_sha256.slice(0, 12)}…` : '', manifest.is_ai ? 'AI' : 'not AI', manifest.human_review].filter(Boolean).join(' · ')}.
      <a href="/productions/${p.id}/manifest.json">Download it (JSON)</a></p>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- the routes
const pieceOr404 = (req, res) => {
  const p = production.get(req.params.id);
  if (!p) res.status(404).send('Not found');
  return p;
};
const wantsJson = req => req.is('application/json') || /json/.test(req.get('accept') || '');

methodRouter.post('/productions/:id/method/recipe', requireUser, (req, res) => {
  const p = pieceOr404(req, res);
  if (!p) return;
  try {
    const hidden = req.body.hidden === undefined ? undefined : req.body.hidden === '1';
    const pick = req.body.playbook === undefined ? undefined : String(req.body.playbook || '');
    method.chooseRecipe(p.id, { playbook: pick, hidden }, req.user.id);
    back(res, `/productions/${p.id}#recipe`, hidden === true ? 'Recipe hidden on this piece.' : hidden === false ? 'Recipe shown.' : pick ? `Recipe ${pick} in use.` : 'Back to the proposed recipe.');
  } catch (e) { back(res, `/productions/${p.id}#recipe`, e.message, true); }
});

methodRouter.post('/productions/:id/method/steps', requireUser, (req, res) => {
  const p = pieceOr404(req, res);
  if (!p) return;
  const id = String(req.body.playbook || '');
  try {
    if (wantsJson(req) && req.body.step !== undefined && !Array.isArray(req.body.step)) method.tickStep(p.id, id, Number(req.body.step), Boolean(req.body.done), req.user.id);
    else method.setSteps(p.id, id, [req.body.step ?? []].flat(), req.user.id);
    const st = method.recipeState(p, contextOf(p));
    if (wantsJson(req)) return res.json({ ok: true, done: st.recipe?.id === id ? st.done : null, total: st.total });
    back(res, `/productions/${p.id}#recipe`, 'Ticks saved.');
  } catch (e) {
    if (wantsJson(req)) return res.status(400).json({ ok: false, error: e.message });
    back(res, `/productions/${p.id}#recipe`, e.message, true);
  }
});

methodRouter.post('/productions/:id/method/qa', requireUser, (req, res) => {
  const p = pieceOr404(req, res);
  if (!p) return;
  try {
    method.saveQa(p.id, method.qaFromForm(req.body), req.user.id);
    back(res, `/productions/${p.id}#qa-grid`, 'Review saved. It changes nothing on the piece: it is the team\'s record.');
  } catch (e) { back(res, `/productions/${p.id}#qa-grid`, e.message, true); }
});

methodRouter.get('/productions/:id/manifest.json', requireUser, (req, res) => {
  const p = pieceOr404(req, res);
  if (!p) return;
  const m = method.manifestFor(p);
  if (!m) return res.status(404).json({ error: 'The piece is not finished yet, so it has no run manifest.' });
  // The brand's name in the file name, kept to characters a header can carry ("Test Brand" gives TestBrand).
  const name = brandCtx().core.name.replace(/[^\w.-]+/g, '') || 'brand';
  res.set('content-disposition', `attachment; filename="${name}-${p.id}-manifest.json"`).json(m);
});

// ---------------------------------------------------------------- Notes and "before you pay" hints (vetto-production, lib/method-checks.js)
// What a note's status says about how sure it is (method/README.md "Status is honesty").
export const STATUS_WORDS = {
  converged: 'two or more sources agree', 'single-source': 'one source: a hypothesis', contested: 'sources disagree: a test settles it',
  ours: 'from our own work', 'time-sensitive': 'vendor facts and prices that age', dated: 'vendor facts and prices that age',
};
export const statusWord = s => STATUS_WORDS[s] || s || '';

methodRouter.get('/api/method/note/:id', requireUser, (req, res) => {
  const id = String(req.params.id || '');
  const n = NOTE_ID.test(id) ? note(id) : null;
  const wantsPage = req.accepts(['json', 'html']) === 'html';
  if (!n) return wantsPage ? res.status(404).send('No such note in the content method.') : res.status(404).json({ error: 'No such note.' });
  if (wantsPage) {
    return res.send(page(req, n.title, html`${pageHead({ back: ['/productions', 'Productions'], title: n.title, lead: `Content method · ${n.stage} · ${statusWord(n.status)}` })}
      <section class="card method-note">${raw(n.html)}
        ${n.links.length ? html`<p class="small muted">Read next: ${n.links.map((l, k) => html`${k ? ', ' : ''}<a href="/api/method/note/${l}">${l}</a>`)}</p>` : ''}
        <p class="small muted">A starting point, not a rule: the team decides, and a test can change it (method/notes/${n.stage}/${n.id}.md).</p></section>`));
  }
  res.json({ id: n.id, title: n.title, status: n.status, stage: n.stage, kind: n.kind, links: n.links, body: n.body });
});

// "why": a small button next to a hint that opens its note in a panel (the Popover API, placed by app.js like the "i"
// tips). The note is written into the page, so it opens without a request. `key` is unique on the page. Nothing when
// the note is missing (no method folder, or an id the notes do not have).
export function why(id, key) {
  const n = id ? note(id) : null;
  if (!n) return '';
  return html` <button type="button" class="link small" popovertarget="why-${key}" aria-label="Why: ${n.title}">why</button><div popover id="why-${key}" class="tip method-tip" role="dialog" aria-label="${n.title}">
    <b>${n.title}</b><span class="meta">${statusWord(n.status)}</span>${raw(n.html)}<span class="meta"><a href="/api/method/note/${n.id}">Open the note</a></span></div>`;
}

// The hints before a paid step (lib/production.js beforePaying), out in the open next to the approval: each with its
// "why". A suggestion (a contested note: try it or not) is marked as one. They never block: the tick says "Use anyway".
export function beforePayingView(list, place) {
  if (!list?.length) return '';
  const end = t => (/[.!?]$/.test(t) ? t : `${t}.`);
  return html`<div class="before-pay" id="before-pay-${place}"><p class="small"><span class="pill warn">${list.length} hint${list.length > 1 ? 's' : ''}</span>
      <b>Before you pay:</b> what may make a picture or a clip come back wrong. None of them stops it; you decide.</p>
    <ul class="small">${list.map((h, k) => html`<li>${h.kind === 'suggestion' ? html`<span class="pill tint">suggestion</span> ` : ''}${end(h.text)}${why(h.note, `${place}-${k}`)}</li>`)}</ul></div>`;
}
