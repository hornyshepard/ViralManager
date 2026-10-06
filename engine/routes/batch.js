// Batches (lib/batch.js) and the one-click variants: "Ready to generate" and the generate queue on /productions,
// "Ready to adapt in detail" on /radar, "Try 5 hooks" on a finished piece, and "5 headlines" on a finished static
// (lib/static-variants.js). Every batch shows its total first and needs a click.
import { Router } from 'express';
import { json } from '../lib/db.js';
import { html, raw, page, pageHead } from '../lib/html.js';
import { requireUser, requireAdmin, requireOwnLogin } from '../lib/auth.js';
import { BRANDING, brandingOf } from '../lib/claude.js';
import { limit } from '../lib/ratelimit.js';
import { spawn } from '../lib/jobs.js';
import * as production from '../lib/production.js';
import * as batch from '../lib/batch.js';
import * as headlines from '../lib/static-variants.js';

export const batchRouter = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const usd = x => `$${Number(x || 0).toFixed(2)}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const idsOf = body => [...new Set([body.id ?? []].flat().map(Number).filter(n => Number.isInteger(n) && n > 0))];
const hidden = ids => ids.map(id => html`<input type="hidden" name="id" value="${id}">`);
// "4 videos, about $5.36; this month $1.20 of the $30 cap"
export const generateLine = t => `${plural(t.count, 'video')}, about ${usd(t.usd)}; this month ${usd(t.spent)} of the $${t.cap} cap`;

// ---------------------------------------------------------------- /productions: ready to generate, and the queue
const STATE = { waiting: ['waiting', 'muted'], running: ['being made', 'warn'], done: ['made', 'ok'], failed: ['failed', 'bad'], held: ['waits for the cap', 'warn'], skipped: ['not started', 'muted'] };
function queueCard(admin) {
  const q = batch.jobs();
  if (!q.length) return '';
  const left = q.some(j => j.state === 'waiting' || j.state === 'held');
  return html`<section class="card" id="queue"><div class="card-head"><h2>Generate queue</h2>
      <span class="small muted">${q.filter(j => j.state === 'done').length} of ${q.length} made · one at a time</span></div>
    <ol class="plain small">${q.map(j => {
      const p = j.state === 'running' ? production.get(j.id) : null;
      return html`<li><span class="pill ${STATE[j.state][1]}">${STATE[j.state][0]}</span> <a href="/productions/${j.id}">#${j.id} ${j.title}</a> · ~${usd(j.usd)}${p?.stage ? ` · ${p.stage}` : ''}
        ${j.note ? html`<span class="${j.state === 'failed' ? 'bad-text' : j.state === 'held' ? 'warn-text' : 'muted'}">${j.note}</span>` : ''}</li>`;
    })}</ol>
    ${admin ? html`<form method="post" action="/batch/generate/clear"><button class="link">${left ? 'Take the waiting ones out of the queue' : 'Clear the list'}</button></form>` : ''}
    <p class="small muted">Each starts only when the one before it has finished, and only when it fits under this month's cap. A video being made goes on.</p></section>`;
}

export function readySection(req) {
  const drafts = batch.readyDrafts();
  const admin = req.user?.role === 'admin';
  const own = req.session?.via === 'own';
  const ready = production.readiness();
  return html`${queueCard(admin)}${drafts.length ? html`<section class="card" id="ready"><div class="card-head"><h2>Ready to generate <span class="count">${drafts.length}</span></h2></div>
    <p class="small muted">Every draft whose shot list is written and passes its checks. Tick the ones to make: the next page shows the total and this month's cap before anything starts.</p>
    <form method="post" action="/batch/generate" class="stack" data-sum>
      <div class="table-wrap"><table class="tbl"><thead><tr><th><span class="sr-only">Tick</span></th><th>Draft</th><th>Branding</th><th class="num">Estimate</th></tr></thead><tbody>
      ${drafts.map(p => {
        const note = batch.noteOf(p);
        return html`<tr><td><input type="checkbox" name="id" value="${p.id}" data-usd="${batch.costOf(p)}" aria-label="Tick #${p.id}"></td>
          <td class="concept-cell"><a href="/productions/${p.id}">#${p.id} ${p.title || 'Untitled'}</a><span class="meta">${[`${p.duration} s`, p.mascot ? 'with BLOB' : '', p.voice_id ? `voice ${p.voice_id}` : '',
            p.parent_id ? `style variant of #${p.parent_id}` : p.radar_item_id ? `Radar #${p.radar_item_id}` : ''].filter(Boolean).join(' · ')}</span>${note ? html`<span class="meta warn-text">${note}</span>` : ''}</td>
          <td>${BRANDING[brandingOf(p.branding)]}</td><td class="num">~${usd(batch.costOf(p))}</td></tr>`;
      })}</tbody></table></div>
      ${!ready.generate ? html`<p class="small bad-text">Not set up on this machine yet: ${ready.missing.join(', ')}.</p>`
      : !admin ? html`<p class="small muted">Dumitru approves the spend and starts them.</p>`
      : !own ? html`<p class="small muted">Approving a spend needs your own password: <a href="/account">set it</a>, then log in with it.</p>`
      : html`<div class="form-actions row"><button class="primary">Generate the ticked ones</button><span class="small muted" data-sum-line>Nothing starts on this click: the total comes first.</span></div>`}
    </form></section>` : ''}`;
}

function generateConfirm(req, res, ids) {
  const t = batch.generateTotal(ids);
  if (!t.count) return back(res, '/productions#ready', 'Tick at least one draft that is ready.', true);
  res.send(page(req, 'Generate the ticked ones', html`
    ${pageHead({ back: ['/productions', 'Productions'], title: 'Generate the ticked ones', lead: generateLine(t) })}
    <section class="card"><ol class="small">${t.list.map(p => html`<li><a href="/productions/${p.id}">#${p.id} ${p.title || 'Untitled'}</a> · ${BRANDING[brandingOf(p.branding)]} · ~${usd(batch.costOf(p))}</li>`)}</ol>
      ${t.fit < t.count ? html`<p class="warn-text">The cap leaves room for ${plural(t.fit, 'of them', 'of them')}, in this order. The first that would pass it waits there and says so, and the ones after it wait too.</p>` : ''}
      <form method="post" action="/batch/generate" class="stack">${hidden(t.list.map(p => p.id))}<input type="hidden" name="confirm" value="1">
        <label class="check"><input type="checkbox" name="approve" value="1" required> I approve spending about ${usd(t.usd)} from the Cloudflare credits</label>
        <div class="form-actions row"><button class="primary">Start them, one after another</button><a href="/productions#ready">Back</a></div></form>
      <p class="small muted">Hypit makes one video at a time, about 2 minutes per shot. Each is checked against the cap before it starts. No automatic retries: a failed one is reported.</p></section>`));
}

batchRouter.post('/batch/generate', requireUser, requireAdmin, requireOwnLogin, (req, res) => {
  const ids = idsOf(req.body);
  if (req.body.confirm !== '1') return generateConfirm(req, res, ids);
  if (req.body.approve !== '1') return back(res, '/productions#ready', 'Tick the box to approve the spend.', true);
  const { added, skipped } = batch.enqueue(ids, req.user.id);
  const why = skipped.map(s => `#${s.id}: ${s.why}`).join('; ');
  if (!added.length) return back(res, '/productions#ready', `Nothing was added. ${why}`, true);
  back(res, '/productions#queue', `${plural(added.length, 'video')} in the queue, made one after another. The page updates by itself.${why ? ` Left out: ${why}.` : ''}`);
});

batchRouter.post('/batch/generate/clear', requireUser, requireAdmin, (req, res) => {
  const n = batch.clearWaiting();
  back(res, '/productions', n ? `${plural(n, 'draft')} taken out of the queue. Nothing was spent on them.` : 'The list is cleared.');
});

// ---------------------------------------------------------------- /radar: ready to adapt in detail
export function adaptSection(items) {
  const list = batch.adaptable(items);
  if (!list.length) return '';
  // Open when short; a long list stays folded so the Radar's own cards come first.
  return html`<details class="card" id="adapt" ${list.length <= 8 ? raw('open') : ''}><summary><b>Ready to adapt in detail</b> <span class="muted">· ${plural(list.length, 'analysed save')} with no detailed adaptations yet, about ${usd(batch.ADAPT_USD)} each</span></summary>
    <form method="post" action="/batch/adapt" class="stack" data-sum>
      <div class="table-wrap"><table class="tbl"><tbody>${list.map(i => {
        const a = json(i.analysis, {});
        return html`<tr><td><input type="checkbox" name="id" value="${i.id}" data-usd="${batch.ADAPT_USD}" aria-label="Tick #${i.id}"></td>
          <td class="concept-cell"><a href="/radar/${i.id}">#${i.id} ${i.author_name || (i.platform === 'instagram' ? 'Instagram' : 'TikTok')}</a><span class="meta">${[a.format_name, i.territory].filter(Boolean).join(' · ') || '–'}</span>
            ${i.adapt_status === 'error' ? html`<span class="meta warn-text">The last try failed (${i.adapt_error || 'no answer'}). Adapt it again.</span>` : ''}</td>
          <td class="num"><button name="only" value="${i.id}" class="small">Adapt in detail · about ${usd(batch.ADAPT_USD)}</button></td></tr>`;
      })}</tbody></table></div>
      <div class="form-actions row"><button class="primary">Adapt the ticked ones</button><span class="small muted" data-sum-line>The total comes first. ${batch.ADAPT_AT_ONCE} are written at a time.</span></div>
    </form></details>`;
}

// Every click is a paid Claude call: a generous cap per hour stops a runaway loop, not the team.
const adaptLimit = limit({ name: 'adapt-batch', max: 30, windowMs: 60 * 60 * 1000, message: 'Too many adaptation requests this hour. Try again later.' });
const adaptStarted = (res, r) => {
  const why = r.refused.map(s => `#${s.id}: ${s.why}`).join('; ');
  if (!r.started.length) return back(res, '/radar#adapt', `Nothing started. ${why}`, true);
  back(res, '/radar', `Claude is writing the adaptations for ${plural(r.started.length, 'save')}, ${batch.ADAPT_AT_ONCE} at a time. Each save's page shows them when they are done.${why ? ` Not started: ${why}.` : ''}`);
};
batchRouter.post('/batch/adapt', requireUser, adaptLimit, (req, res) => {
  // The button on one row: its price is on it, so the click starts it, as on the save's own page.
  if (req.body.only) {
    const r = batch.startAdapt([Number(req.body.only)]);
    spawn(r.done);
    return adaptStarted(res, r);
  }
  const ok = new Set(batch.adaptable().map(i => i.id));
  const ids = idsOf(req.body).filter(id => ok.has(id));
  if (!ids.length) return back(res, '/radar#adapt', 'Tick at least one save that is ready to adapt.', true);
  const list = ids.slice(0, batch.ADAPT_MAX);
  if (req.body.confirm !== '1') {
    const items = batch.adaptable().filter(i => list.includes(i.id));
    return res.send(page(req, 'Adapt the ticked ones', html`
      ${pageHead({ back: ['/radar', 'Radar'], title: 'Adapt the ticked ones', lead: batch.adaptLine(list.length) })}
      <section class="card"><ol class="small">${items.map(i => html`<li><a href="/radar/${i.id}">#${i.id} ${i.author_name || 'Save'}</a> · ${json(i.analysis, {}).format_name || '–'}</li>`)}</ol>
        ${ids.length > list.length ? html`<p class="warn-text small">At most ${batch.ADAPT_MAX} at once: the first ${batch.ADAPT_MAX} ticked.</p>` : ''}
        <form method="post" action="/batch/adapt" class="row">${hidden(list)}<input type="hidden" name="confirm" value="1">
          <button class="primary">Start: about ${usd(batch.adaptTotal(list.length).usd)}</button><a href="/radar#adapt">Back</a></form>
        <p class="small muted">Each is one Claude call and a swap test. ${batch.ADAPT_AT_ONCE} are written at a time, so Claude's rate limits hold.</p></section>`));
  }
  const r = batch.startAdapt(list);
  spawn(r.done);
  adaptStarted(res, r);
});

// ---------------------------------------------------------------- "Try 5 hooks" on a finished piece or a variant
// The Iterate form with the hook axis and five variants: production.createVariants and runVariants, free to render.
export const canTryHooks = p => p?.status === 'done' && ['generate', 'upload', 'variant'].includes(p.kind) && Boolean(production.footageOf(p)) && !production.variantsBusy(p.id);
export const hooksForm = (p, { small = false } = {}) => (canTryHooks(p) ? html`<form method="post" action="/productions/${p.id}/iterate" class="row small">
  <input type="hidden" name="axis" value="hook"><input type="hidden" name="count" value="5">
  <button class="${small ? 'link' : ''}">Try 5 hooks</button>${small ? '' : html`<span class="muted">One Claude call, about $0.05: five new opening lines for the first beat, every other beat word for word, each rendered over this footage at no charge. Keeps its branding level (${BRANDING[production.brandingOf(p)]}).</span>`}</form>` : '');

// ---------------------------------------------------------------- "5 headlines" on a finished static
export function headlinesCard(p) {
  const kids = headlines.variantsOf(p.id);
  const parent = p.parent_id && p.variant_axis === 'headline' ? production.get(p.parent_id) : null;
  if (p.status !== 'done' && !kids.length && !parent) return '';
  const busy = headlines.busy(p.id);
  return html`<section class="card" id="headlines"><div class="card-head"><h2>Headlines${kids.length ? html` <span class="count">${kids.length}</span>` : ''}</h2></div>
    ${parent ? html`<p class="small">A headline variant of <a href="/productions/${parent.id}">#${parent.id} ${parent.title || 'Static ad'}</a>${p.variant_note ? ` · ${p.variant_note}` : ''}: the same picture, layouts and sizes.</p>` : ''}
    ${p.status !== 'done' ? '' : busy ? html`<p class="small warn-text" role="status">New headlines are being drawn. The page updates by itself.</p>`
    : html`<form method="post" action="/productions/${p.id}/headlines" class="row" data-busy><button>5 headlines</button>
      <span class="small muted">One Claude call, ${headlines.COST}: five new headlines from this static's words and the brand. Each is drawn as a new static with the same picture, layouts and sizes, free.</span></form>`}
    ${kids.length ? html`<ol class="slide-grid">${kids.map(v => {
      const out = json(v.outputs, []);
      const k = out.findIndex(o => o.kind === 'image');
      const words = json(v.design, {})?.words?.headline || v.title;
      return html`<li>${k >= 0 ? html`<a href="/productions/${v.id}"><img src="/productions/${v.id}/file/${k}" alt="${words}" loading="lazy"></a>` : ''}
        <a class="small" href="/productions/${v.id}"><b>#${v.id}</b> ${words}</a> <span class="small muted">${v.status === 'running' ? 'drawing' : v.stage || (v.status === 'done' ? 'drawn' : 'draft')}</span>
        ${v.error ? html`<span class="small warn-text">${v.error}</span>` : ''}</li>`;
    })}</ol>` : ''}</section>`;
}

batchRouter.post('/productions/:id/headlines', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const { ids, draw } = await headlines.makeHeadlines(id, { userId: req.user.id });
    spawn(draw);
    back(res, `/productions/${id}#headlines`, `${plural(ids.length, 'new headline')}: each is drawn as a new static, free. The page updates by itself.`);
  } catch (e) { back(res, `/productions/${id}#headlines`, e.message, true); }
});

