// The daily meme batch (lib/memes.js): one page for the Meme account, made for a phone in the morning. Start the batch with
// its cost on the button; the pictures come back in a grid with Use / Skip on each; one yes makes the clips of the ones
// kept; the finished memes wait in the account's queue on To post.
// Who spends: Dumitru or Alina, logged in with their own password (lib/auth.js requireOwnLogin), only on the meme budget
// and only for memes. The shared password never spends. Everyone logged in can look.
// memeCard(accountId) is the same in small, for the Meme account on To post (routes/posting.js, vetto-publish).
// The page's own styles are at the bottom (MEME_CSS): vetto-design moves them into style.css with the visual system.
import { Router } from 'express';
import { json } from '../lib/db.js';
import { html, raw, page, pageHead, flash, localTime, working } from '../lib/html.js';
import { requireUser, requireOwnLogin } from '../lib/auth.js';
import * as memes from '../lib/memes.js';
import * as production from '../lib/production.js';
import { look as lookNamed, pieceLook, paintCss, emojiHtml } from '../lib/text-looks.js';

export const memesRouter = Router();
const { usd } = memes;
const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
// Dumitru (admin) and Alina (editor) start the batch and give the yes. Other roles look only.
const MAKERS = ['admin', 'editor'];
const mayMake = user => MAKERS.includes(user?.role);
const requireMaker = (req, res, next) => (mayMake(req.user) ? next() : res.status(403).send('Only Dumitru or Alina start the meme batch.'));
const pageOf = a => `/memes${a ? `?account=${a.id}` : ''}`;
// Why this person cannot spend from here, or null.
function noSpend(req) {
  if (!mayMake(req.user)) return 'Dumitru or Alina start the meme batch.';
  if (req.session.via !== 'own') return 'own';
  return null;
}
const ownNote = next => html`<p class="small">Starting the batch spends from the meme budget, so it needs your own password, not the shared one.
  <a href="/account?next=${encodeURIComponent(next)}">Set your password</a> (one minute), then log in with it.</p>`;

// ---------------------------------------------------------------- the parts
const pct = b => Math.min(100, Math.round((b.total / (b.cap || 1)) * 100));
function budgetLine(b) {
  return html`<div class="meme-budget"><p><b>Meme budget:</b> ${memes.budgetText(b)} · <span class="muted">${usd(b.left)} left</span></p>
    <div class="meme-meter" role="img" aria-label="${pct(b)}% of the meme budget used"><i style="width:${pct(b)}%"></i></div>
    ${b.reserved ? html`<p class="small muted">${usd(b.reserved)} of it is held for what is still to come, not spent yet.</p>` : ''}</div>`;
}

// What the next batch costs, before anything is spent, and the button that starts it.
function startForm(t, req) {
  const c = t.wanted;
  const fits = t.fits;
  const blocked = noSpend(req);
  const n = fits && fits < t.n ? fits : t.n;
  const k = memes.costs(n);
  const options = Array.from({ length: memes.MAX }, (_, i) => i + 1);
  const pics = x => `now · ${x.n} picture${x.n === 1 ? '' : 's'} at ${usd(x.picture)}${x.writing ? `, and the writing, about ${usd(x.writing)}` : ''}`;
  return html`<section class="card meme-start" id="start"><h2>Start today's memes</h2>
    <p class="small muted">Food memes for ${t.account.name}: no person on camera, TikTok's own text, no brand colours. Made with AI: the AI label goes on when you post.</p>
    <dl class="meme-costs">
      <div><dt data-meme-now>${usd(k.now)}</dt><dd data-meme-pics>${pics(k)}</dd></div>
      <div><dt>${usd(k.clip)}</dt><dd>${/^(8|11|18)$/.test(String(memes.SECONDS)) ? 'an' : 'a'} ${memes.SECONDS}-second clip, after your yes, only for the memes you keep</dd></div></dl>
    ${fits < t.n ? html`<p class="warn-text small">${t.n} memes with their clips would cost about ${usd(c.total)}, and the budget has ${usd(t.budget.left)} left: ${fits ? `enough for ${fits}.` : 'not enough for one. It starts again on the 1st.'}</p>` : ''}
    ${!t.canStart ? html`<p class="muted">${t.why}</p>`
    : blocked === 'own' ? ownNote(pageOf(t.account))
    : blocked ? html`<p class="muted">${blocked}</p>`
    : html`<form method="post" action="/memes/start" class="meme-go" data-meme-start>
        <input type="hidden" name="account" value="${t.account.id}"><input type="hidden" name="shown" value="${k.now.toFixed(2)}">
        <label class="inline">How many <select name="n" data-meme-n>${options.filter(i => i <= Math.max(fits, 1)).map(i => {
          const x = memes.costs(i);
          return html`<option value="${i}" data-now="${x.now.toFixed(2)}" data-pics="${pics(x)}" ${i === n ? raw('selected') : ''}>${i}</option>`;
        })}</select></label>
        <button class="primary" data-meme-label="Start · {n} meme{s} · {usd} now">Start · ${n} meme${n === 1 ? '' : 's'} · ${usd(k.now)} now</button></form>
      <p class="small muted">Their clips are held in the budget until you choose, so the month can always finish what it starts.</p>`}
  </section>`;
}

// The words over a picture, as they will be drawn: the first on-screen text in the piece's look, at its place.
function wordsOver(p, sc) {
  const L = lookNamed(pieceLook(p));
  const [first] = sc?.beats || [];
  return first ? html`<div class="meme-words" style="${paintCss(L.beat, null)}"><span>${raw(emojiHtml(first.text))}</span></div>` : '';
}
const STATE = {
  draft: ['not made yet', 'muted'], making: ['being made', 'warn'], choose: ['use or skip?', 'warn'], queued: ['clip next', 'warn'],
  'use-later': ['clip not started', 'warn'], done: ['ready to post', 'ok'], skipped: ['skipped', 'muted'], error: ['did not come', 'bad'],
};
function memeTile(p, { maker }) {
  const sc = json(p.script, null);
  const [, then] = sc?.beats || [];
  const pic = json(p.pictures, null)?.frames?.[0];
  const video = json(p.outputs, []).findIndex(o => o.kind === 'video' && !o.song);
  const [label, cls] = STATE[p.state] || STATE.error;
  const faces = pic?.faces?.length;
  const again = memes.canRetry(p) && maker;
  const cost = again ? memes.retryCost(p) : 0;
  return html`<li class="meme" id="meme-${p.id}" data-state="${p.state}">
    <figure class="meme-pic">${p.state === 'done' && video >= 0
      ? html`<video src="/productions/${p.id}/file/${video}" width="1080" height="1920" controls playsinline preload="metadata"></video>`
      : pic ? html`<img src="/productions/${p.id}/pictures/1" width="${pic.width || 1080}" height="${pic.height || 1920}" alt="The picture of meme #${p.id}" loading="lazy">${wordsOver(p, sc)}`
      : html`<div class="meme-blank">${p.state === 'making' ? working({ step: p.stage || 'making the picture', label: 'Vetto is making it' }) : html`<p>${(sc?.beats || [])[0]?.text || p.title}</p>`}</div>`}</figure>
    <div class="meme-body">
      <p class="meme-head"><a href="/productions/${p.id}">#${p.id}</a>${p.state === 'choose' ? '' : html` <span class="pill ${cls}">${label}</span>`}</p>
      ${then ? html`<p class="small">Then: ${then.text}</p>` : ''}
      ${faces ? html`<p class="small warn-text">The picture seems to show a face: the clip may be refused or look AI. Skip it, or use it anyway.</p>` : ''}
      ${p.state === 'choose' ? html`<fieldset class="use-skip" ${maker ? '' : raw('disabled')}><legend class="sr-only">Meme #${p.id}</legend>
        <label><input type="radio" name="c${p.id}" value="use" data-meme-choice data-usd="${memes.clipCost(p).toFixed(2)}" required aria-label="Use: make its clip, ${usd(memes.clipCost(p))}"> Use · ${usd(memes.clipCost(p))}</label>
        <label><input type="radio" name="c${p.id}" value="skip" data-meme-choice data-usd="0" aria-label="Skip: no clip"> Skip</label></fieldset>` : ''}
      ${p.state === 'making' && p.step === 'clips' ? html`<p class="small muted">Making its clip: ${p.stage || 'starting'}.</p>` : ''}
      ${p.state === 'queued' ? html`<p class="small muted">Use: its clip is next, after the one being made.</p>` : ''}
      ${p.state === 'skipped' ? html`<p class="small muted">Its picture cost ${usd(p.paid_usd || 0)}; no clip.</p>` : ''}
      ${p.state === 'done' ? html`<p class="small"><a href="/to-post#account-${p.account_id}">In To post</a> · ${usd(p.cost_usd)} · AI label on when posting</p>` : ''}
      ${['error', 'draft', 'use-later'].includes(p.state) && p.error ? html`<p class="small bad-text">${p.error}</p>` : ''}
      ${again ? html`<form method="post" action="/memes/piece/${p.id}/retry"><input type="hidden" name="shown" value="${cost.toFixed(2)}">
        <button>${p.state === 'draft' ? 'Make its picture' : p.state === 'use-later' ? 'Make its clip' : 'Try again'} · ${usd(cost)}</button>
        <span class="small muted">${cost ? 'Pays only for what did not come back.' : 'Free: what it needs is paid already.'}</span></form>` : ''}
    </div></li>`;
}

function batchSection(b, req, t) {
  if (!b) return '';
  const maker = !noSpend(req);
  const choosing = b.pieces.filter(p => p.state === 'choose');
  const when = localTime(b.created_at);
  const title = b.status === 'error' ? 'The last batch' : choosing.length ? 'Use or skip' : memes.busy(b) ? 'Being made' : 'The last batch';
  return html`<section class="card meme-batch" id="batch-${b.id}"><div class="card-head"><h2>${title}</h2>
      <span class="small muted">Batch #${b.id} · ${b.n} asked · ${when}${b.write_usd ? ` · writing ${usd(b.write_usd)}` : ''}</span></div>
    ${b.status === 'writing' ? working({ step: b.stage || 'writing the memes', since: b.created_at, label: 'Vetto is writing the memes' }) : ''}
    ${b.status === 'starting' && !b.pieces.length ? working({ step: b.stage || 'making the pictures', since: b.created_at, label: 'Vetto is making the pictures' }) : ''}
    ${b.status === 'error' ? html`<p class="bad-text">${b.error}</p>` : ''}
    ${b.pieces.length ? html`<form method="post" action="/memes/${b.id}/choose" class="meme-form" data-meme-form>
      <ol class="meme-grid">${b.pieces.map(p => memeTile(p, { maker }))}</ol>
      ${choosing.length ? (maker ? html`<div class="meme-bar">
          <input type="hidden" name="shown" value="" data-meme-shown>
          <button class="primary" data-meme-yes data-label-none="Pick Use or Skip on each picture" data-label-skip="Skip {k} · no clip" data-label-use="Make {u} clip{s} · {usd}">Make the clips for the ones marked Use</button>
          <span class="small muted">Only the ones marked Use get a clip. Skip pays nothing more.</span></div>`
        : html`<p class="muted">${noSpend(req) === 'own' ? ownNote(pageOf(t.account)) : noSpend(req)}</p>`) : ''}
    </form>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- the page
memesRouter.get('/memes', requireUser, (req, res) => {
  const t = memes.today(Number(req.query.account) || null);
  const b = t.batch;
  const live = Boolean(b) && memes.busy(b);
  res.send(page(req, 'Today\'s memes', html`${flash(req)}
    <style>${raw(MEME_CSS)}</style>
    ${pageHead({ back: ['/to-post', 'To post'], title: 'Today\'s memes', pill: t.account ? html`<span class="pill">${t.account.name}${t.account.handle ? ` · @${t.account.handle}` : ''}</span>` : '',
      lead: !t.account ? '' : t.made <= t.pace ? `${t.made} of ${t.pace} made today.` : `${t.made} made today; the pace is ${t.pace} a day.` })}
    ${!t.account ? html`<section class="card"><p>${t.why}</p><p class="small"><a href="/to-post/accounts">Accounts</a></p></section>` : html`
      ${b && memes.open(b) ? batchSection(b, req, t) : ''}
      <section class="card">${budgetLine(t.budget)}</section>
      ${b && memes.open(b) ? '' : html`${startForm(t, req)}${batchSection(b, req, t)}`}`}
    <script>${raw(MEME_JS)}</script>`, { refresh: live ? 5 : 0 }));
});

memesRouter.post('/memes/start', requireUser, requireMaker, requireOwnLogin, (req, res) => {
  const a = memes.accountFor(Number(req.body.account) || null);
  try {
    const { done } = memes.start(a?.id ?? Number(req.body.account), { n: Number(req.body.n) || null, userId: req.user.id, shown: req.body.shown });
    done.catch(() => {});
    back(res, pageOf(a), 'Started: Vetto is writing the memes, then their pictures. The page updates by itself.');
  } catch (e) { back(res, pageOf(a), e.message, true); }
});

// The yes: Use / Skip for each picture, then the clips of the ones kept.
memesRouter.post('/memes/:id/choose', requireUser, requireMaker, requireOwnLogin, (req, res) => {
  const b = memes.get(req.params.id);
  const a = b ? memes.accountFor(b.account_id) : null;
  const choices = Object.fromEntries(Object.entries(req.body).filter(([k]) => /^c\d+$/.test(k)).map(([k, v]) => [k.slice(1), String(v)]));
  try {
    const r = memes.choose(Number(req.params.id), choices, { userId: req.user.id, shown: req.body.shown });
    r.done.catch(() => {});
    back(res, pageOf(a), r.used.length ? `Making ${r.used.length} clip${r.used.length === 1 ? '' : 's'}, about ${usd(r.usd)}.${r.skipped.length ? ` ${r.skipped.length} skipped.` : ''} The page updates by itself.` : `${r.skipped.length} skipped. No clip is made.`);
  } catch (e) { back(res, pageOf(a), e.message, true); }
});

memesRouter.post('/memes/piece/:id/retry', requireUser, requireMaker, requireOwnLogin, (req, res) => {
  const p = production.get(req.params.id);
  const a = p?.account_id ? memes.accountFor(p.account_id) : null;
  try {
    const r = memes.retry(Number(req.params.id), { userId: req.user.id, shown: req.body.shown });
    r.done.catch(() => {});
    back(res, pageOf(a), `Trying #${p.id} again${r.usd ? `, about ${usd(r.usd)}` : ', free'}. The page updates by itself.`);
  } catch (e) { back(res, pageOf(a), e.message, true); }
});

// ---------------------------------------------------------------- the card for To post (vetto-publish)
// The batch in a few lines, on the Meme account's group: today's count, the budget, and the one next step with its cost.
export function memeCard(accountId) {
  const t = memes.today(accountId);
  if (!t.account) return '';
  const b = t.batch;
  const next = b?.counts.choose ? html`<a class="button primary" href="${pageOf(t.account)}#batch-${b.id}">Choose · ${b.counts.choose} picture${b.counts.choose === 1 ? '' : 's'}</a>`
    : b && memes.busy(b) ? html`<a class="button" href="${pageOf(t.account)}">Being made · see it</a>`
    : t.canStart ? html`<a class="button primary" href="${pageOf(t.account)}#start">Start · ${t.costs.n} meme${t.costs.n === 1 ? '' : 's'} · ${usd(t.costs.now)} now</a>`
    : html`<a class="button" href="${pageOf(t.account)}">Open</a>`;
  return html`<div class="card meme-card"><div><h3>Today's memes · ${t.made} of ${t.pace}</h3>
    <p class="small muted">Pictures first; clips only after your yes, ${usd(memes.clipUsd())} each. Meme budget: ${memes.budgetText(t.budget)}.</p></div>${next}</div>`;
}

// ---------------------------------------------------------------- styles and the button's live label
// In Option B's system (theme.css, PR #96): the 8 px grid (--g*), the six type sizes (--t-*), corners 12 / 8 / pill, the
// one data colour for the budget bar, and the chosen state in indigo (--selected), never ink. Phone first: on a phone the
// memes sit in one row that scrolls sideways (one picture and a bit of the next in view); from 700 px they are a grid.
// The words take the look's paint (lib/text-looks.js paintCss) at the size they have in the video, 6.7% of its width.
// vetto-design may move these rules into style.css.
const MEME_CSS = `
.meme-budget p { margin: 0; }
.meme-meter { height: 8px; border-radius: var(--r-pill); background: var(--sunken); overflow: hidden; margin: var(--g1) 0 0; }
.meme-meter i { display: block; height: 100%; background: var(--data); border-radius: inherit; }
.meme-costs { margin: var(--g2) 0; display: grid; gap: var(--g1); }
.meme-costs div { display: grid; grid-template-columns: 4.5em minmax(0, 1fr); gap: var(--g1); align-items: baseline; }
.meme-costs dt { font: var(--t-16); font-weight: 500; font-variant-numeric: tabular-nums; }
.meme-costs dd { margin: 0; font: var(--t-14); color: var(--muted); }
.meme-go { display: flex; flex-wrap: wrap; align-items: end; gap: var(--g1) var(--g2); }
.meme-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--g3) var(--g2); }
.meme { display: grid; gap: var(--g1); align-content: start; }
.meme-pic { position: relative; margin: 0; aspect-ratio: 9 / 16; border-radius: var(--r-sm); overflow: hidden; background: var(--sunken); container-type: inline-size; }
.meme-pic img, .meme-pic video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.meme-words { position: absolute; left: 8%; right: 12%; top: 16%; bottom: 64%; display: flex; align-items: center; justify-content: center; text-align: center;
  font-size: 6.7cqw; line-height: 1.12; overflow-wrap: anywhere; pointer-events: none; }
.meme-blank { position: absolute; inset: 0; display: grid; place-items: center; padding: var(--g2); text-align: center; }
.meme-body { display: grid; gap: var(--g-half); }
.meme-body p { margin: 0; }
.meme-head { display: flex; align-items: center; gap: var(--g1); }
.use-skip { border: 0; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: var(--g1); }
.use-skip label { position: relative; display: flex; flex-direction: row; align-items: center; justify-content: center; min-height: 44px; padding: 0 var(--g1);
  border: 1px solid var(--line-strong); border-radius: var(--r-pill); font: var(--t-14); font-weight: 500; cursor: pointer; text-align: center; }
.use-skip input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
.use-skip label:has(input:checked) { border-color: var(--selected); box-shadow: var(--ring-selected); color: var(--selected); }
.use-skip label:has(input:focus-visible) { outline: 2px solid var(--focus-ring); outline-offset: 4px; }
.meme-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--g1) var(--g2); margin-top: var(--g3); }
.meme-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--g2); }
.meme-card h3 { margin: 0 0 var(--g-half); }
@media (max-width: 699px) {
  .meme-grid { grid-auto-flow: column; grid-auto-columns: min(74%, calc(56svh * 9 / 16)); grid-template-columns: none; overflow-x: auto;
    scroll-snap-type: x mandatory; gap: var(--g2); padding-bottom: var(--g1); }
  .meme { scroll-snap-align: start; }
  .meme-bar .primary, .meme-go .primary { width: 100%; }
}`;
// The cost on the buttons follows the choices: "Make 2 clips · $1.44", "Start · 4 memes · $0.66 now". The server checks the
// same figure (`shown`) before it spends. Bound on the document, so it keeps working when the page updates in place.
const MEME_JS = `(() => {
  if (window.memeBound) return; window.memeBound = true;
  const money = x => '$' + (Math.round(x * 100) / 100).toFixed(2);
  document.addEventListener('change', e => {
    const n = e.target.closest('[data-meme-n]');
    if (n) {
      const f = n.form, o = n.selectedOptions[0], b = f.querySelector('button.primary'), k = Number(n.value);
      f.querySelector('[name=shown]').value = o.dataset.now;
      const card = f.closest('.meme-start');
      card.querySelector('[data-meme-now]').textContent = money(Number(o.dataset.now));
      card.querySelector('[data-meme-pics]').textContent = o.dataset.pics;
      b.textContent = b.dataset.memeLabel.replace('{n}', k).replace('{s}', k === 1 ? '' : 's').replace('{usd}', money(Number(o.dataset.now)));
      return;
    }
    if (!e.target.matches('[data-meme-choice]')) return;
    const f = e.target.form, b = f.querySelector('[data-meme-yes]');
    if (!b) return;
    const picked = [...f.querySelectorAll('[data-meme-choice]:checked')];
    const use = picked.filter(x => x.value === 'use'), total = use.reduce((a, x) => a + Number(x.dataset.usd), 0);
    f.querySelector('[data-meme-shown]').value = total.toFixed(2);
    b.textContent = !picked.length ? b.dataset.labelNone : !use.length ? b.dataset.labelSkip.replace('{k}', picked.length)
      : b.dataset.labelUse.replace('{u}', use.length).replace('{s}', use.length === 1 ? '' : 's').replace('{usd}', money(total));
  });
})();`;
