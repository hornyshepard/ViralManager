// The taste game in the app (lib/taste-game.js, lib/taste-play.js; research/visual-onboarding/PLAN.md): about two minutes
// of "which feels more like you?", so Vetto learns the brand's taste. The cards are drawn here from our own fonts and
// colours (public/fx/picker.js, the picker shared with the visual brief): nothing is fetched, generated or paid.
//   GET  /core/taste          the game: start, the next pair or the grid, or the last result
//   POST /core/taste/start    a new play (the older ones stay)
//   POST /core/taste/pick     one pick, JSON { n, pick, reason? } or { grid: [3 ids] }; answers what comes next
// The last pick proposes a look-stage version; the owner or an editor approves or vetoes it on the test file.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { html, raw, page, pageHead, assetV } from '../lib/html.js';
import * as play from '../lib/taste-play.js';
import * as game from '../lib/taste-game.js';

export const tasteGameRouter = Router();

const roleOf = req => req.membership?.role ?? null;
const canPlay = req => ['owner', 'editor', 'staff'].includes(roleOf(req));
const PUBLIC = path.join(import.meta.dirname, '..', 'public');
const v = f => { try { return Math.round(fs.statSync(path.join(PUBLIC, f)).mtimeMs).toString(36); } catch { return assetV(); } };
const assets = () => raw(`<link rel="stylesheet" href="/static/picker.css?v=${v('picker.css')}"><script src="/static/fx/picker.js?v=${v('fx/picker.js')}"></script>`);
// JSON in a <script type="application/json">: "<" escaped so it never closes the tag
const data = o => raw(`<script type="application/json" id="taste-data">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`);

const LEAD = 'Two minutes: pick the card that feels more like you, 12 times, then the 3 you would post. Vetto learns your taste and proposes a look you approve or veto. Nothing is paid.';

function resultView(r) {
  if (!r) return '';
  const p = r.profile;
  const rows = game.AXIS_KEYS.map(k => ({ k, label: game.AXES[k].label, a: p.axes[k] }));
  return html`<div class="card tg-result">
    <h3>What Vetto learned</h3>
    <p>${p.line}</p>
    <ul class="tg-axes">${rows.map(x => html`<li><span>${x.label}</span><b>${x.a.lean || '—'}</b><span class="muted">${x.a.state}</span></li>`)}</ul>
    ${p.consistent === false ? html`<p class="small muted">Two of your picks disagreed with themselves, so those stay open.</p>` : ''}
    ${p.neither.length ? html`<p class="small muted">Neither, ${p.neither.length} ${p.neither.length === 1 ? 'time' : 'times'}: ${[...new Set(p.neither.map(x => x.reason))].join(', ')}.</p>` : ''}
    ${r.version ? html`<p><a class="button" href="/core/test?open=look#s-look">Look at Visual language v${r.version} on the test file</a></p>` : ''}
  </div>`;
}

tasteGameRouter.get('/core/taste', requireUser, (req, res) => {
  const now = play.current();
  const head = pageHead({ back: ['/core/test', 'Test file'], title: 'Your taste', lead: LEAD });
  if (!canPlay(req)) return res.send(page(req, 'Your taste', html`${assets()}${head}<p class="small muted">The owner or an editor plays the taste game. You can read the result on the test file.</p>${resultView(play.result())}`));
  if (!now) {
    const r = play.result();
    return res.send(page(req, 'Your taste', html`${assets()}${head}
      <form method="post" action="/core/taste/start"><button type="submit" class="primary">${r ? 'Play again' : 'Start'}</button></form>
      ${play.hasLogo() ? html`<p class="small muted">Your logo and colours stay as they are: the game only shapes how your content feels.</p>` : ''}
      ${resultView(r)}`));
  }
  const first = play.view(now);
  res.send(page(req, 'Your taste', html`${assets()}${head}
    <p class="small muted tg-progress" id="tg-progress" aria-live="polite"></p>
    <div id="tg-game"></div>
    <p class="small muted" id="tg-err" role="alert"></p>
    ${data({ view: first, neither: game.NEITHER_REASONS })}
    <script>
    (() => {
      const { view, neither } = JSON.parse(document.getElementById('taste-data').textContent);
      const el = document.getElementById('tg-game'), bar = document.getElementById('tg-progress'), err = document.getElementById('tg-err');
      let p = null, busy = false;
      const show = v => {
        p?.destroy();
        if (v.done) { location.href = '/core/taste'; return; }
        bar.textContent = v.mode === 'pair' ? 'Which feels more like you? ' + v.n + ' of ' + v.of : 'Last one: pick the 3 you would post.';
        p = VettoPicker.picker(el, { mode: v.mode, cards: v.cards, pick: v.pick, neither: v.mode === 'pair' ? neither : null, onPick: r => send(v, r) });
      };
      const send = async (v, r) => {
        if (busy) return; busy = true; err.textContent = '';
        const body = v.mode === 'pair' ? { n: v.n, pick: r.pick, reason: r.reason } : { grid: r.cards.map(c => c.id) };
        try {
          const res = await fetch('/core/taste/pick', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
          const out = await res.json();
          if (!res.ok || out.ok === false) throw new Error(out.error || 'The pick was not saved.');
          show(out);
        } catch (e) { err.textContent = e.message; } finally { busy = false; }
      };
      show(view);
    })();
    </script>`));
});

tasteGameRouter.post('/core/taste/start', requireUser, (req, res) => {
  if (!canPlay(req)) return res.redirect('/core/taste');
  if (!play.current()) play.start(req.user.id);
  res.redirect('/core/taste');
});

tasteGameRouter.post('/core/taste/pick', requireUser, (req, res) => {
  if (!canPlay(req)) return res.status(403).json({ ok: false, error: 'The owner or an editor plays the taste game.' });
  try {
    const b = req.body || {};
    const p = Array.isArray(b.grid) ? { grid: b.grid } : { n: b.n, pick: b.pick, reason: b.reason };
    res.json({ ok: true, ...play.pick(p, req.user.id) });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message || 'The pick was not saved.' });
  }
});
