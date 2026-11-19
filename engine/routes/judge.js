// Studio → Judge test (lib/judge-run.js): which model orders the brand's past posts the way people did. Each candidate scores
// every post's cover from the picture and the caption alone; Spearman's rho with the real views ranks the models. Paid
// (one text call per post per model), so only an admin with their own login starts one; the spend cap speaks for itself.
import { Router } from 'express';
import { html, raw, page, pageHead, flash, working, localTime, errorText } from '../lib/html.js';
import { requireUser, requireAdmin, requireOwnLogin } from '../lib/auth.js';
import { modes } from '../lib/config.js';
import { json } from '../lib/db.js';
import * as judge from '../lib/judge-run.js';

export const judgeRouter = Router();
const back = (res, kind, text) => res.redirect(`/studio/judge?${kind}=${encodeURIComponent(text)}`);
const usd = x => `$${Number(x || 0).toFixed(2)}`;
const rho = x => (x === null || x === undefined || Number.isNaN(Number(x)) ? '–' : Number(x).toFixed(2));

function resultTable(r) {
  const res = json(r.result, null);
  if (!res?.models?.length) return '';
  return html`<div class="table-wrap"><table><thead><tr><th>Model</th><th>ρ views</th><th>ρ engagement</th><th>Scored / failed</th><th>Cost</th></tr></thead><tbody>
    ${res.models.map(m => html`<tr><td>${m.model}${m.model === res.winner ? html` <span class="pill">winner</span>` : ''}</td>
      <td>${rho(m.rho_views)}</td><td>${rho(m.rho_engagement)}</td><td>${m.n} / ${m.failed}</td><td>${usd(m.cost_usd)}</td></tr>`)}
  </tbody></table></div>
  <p class="small muted">${res.winner ? 'The winner has the best ρ with views; within 0.05 of the best, the cheapest wins.' : 'No winner: no model could be ranked.'} This test cost ${usd(res.cost_usd)}.</p>`;
}

judgeRouter.get('/studio/judge', requireUser, requireAdmin, (req, res) => {
  const models = judge.CANDIDATES();
  const n = judge.postsFor().length;
  const list = judge.runs();
  const running = list.find(r => r.status === 'running');
  const latest = judge.latest();
  const enough = n >= judge.MIN_POSTS && models.length >= 2;
  const estimate = modes.claude === 'demo' ? 'free in demo mode' : `about ${usd(judge.estimate(models, n))}: one call per post per model`;
  res.send(page(req, 'Judge test', html`
    ${flash(req)}
    ${pageHead({ title: 'Judge test', lead: 'Each model scores the cover of the account\'s past posts from the picture and the caption alone, never a number. The one whose scores follow the real views best judges new covers.' })}
    <section class="card"><h2>A new test</h2>
      <p>${n === 0 ? `0 posts have views yet. The test needs ${judge.MIN_POSTS}.` : `${n} ${n === 1 ? 'post has' : 'posts have'} views${n < judge.MIN_POSTS ? `; the test needs ${judge.MIN_POSTS}` : ''}.`}</p>
      ${models.length < 2 ? html`<p class="small muted">Only 1 model is on the list (${models[0]}). Name 2 or more in ENGINE_JUDGE_MODELS to compare them.</p>` : ''}
      <form method="post" action="/studio/judge" class="grid-form">
        <fieldset class="span2"><legend>Models</legend>
          ${models.map(m => html`<label><input type="checkbox" name="models" value="${m}" checked> ${m}</label>`)}
        </fieldset>
        <div class="form-actions"><button class="primary" ${enough && !running ? '' : raw('disabled')}>Run the test · ${estimate}</button></div>
      </form>
      <p class="small muted">Boosted posts are left out. The picture is the post's first slide, else TikTok's cover, which is read once and never kept.</p>
    </section>
    ${running ? html`<section class="card">${working({ label: 'The models are scoring the posts', since: running.created_at })}</section>` : ''}
    ${latest ? html`<section class="card"><div class="card-head"><h2>The latest result</h2><span class="small muted">${localTime(latest.finished_at)}</span></div>${resultTable(latest)}</section>` : ''}
    ${list.length ? html`<section class="card"><h2>Tests</h2><ul>${list.map(r => html`<li>${localTime(r.created_at)} · ${json(r.models, []).join(', ')} · ${r.n} posts ·
      ${r.status === 'done' ? `done, ${usd(r.cost_usd)}` : r.status === 'running' ? 'running' : html`error: ${errorText(r.error)}`}</li>`)}</ul></section>`
      : html`<div class="empty"><p><b>0 tests yet.</b></p><p>Nothing is posted from here.</p></div>`}`,
  { refresh: running ? 4 : 0 }));
});

judgeRouter.post('/studio/judge', requireUser, requireAdmin, requireOwnLogin, (req, res) => {
  const models = [].concat(req.body.models || []);
  try { judge.launch(judge.start({ models, userId: req.user.id })); back(res, 'ok', 'The test is running.'); }
  catch (e) { back(res, 'err', e.message); }
});
