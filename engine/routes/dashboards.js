// The seven round 16 dashboards (rebrand stage 0b, 2 Nov 2026): the Hub and the six spaces each draw their own dashboard
// on their base page (/, /core, /lens, /studio, /signal, /stage, /atlas); ?tab=<Tab> shows only that tab's blocks.
// The approved design is creative/brand-book/round16 (README.md); its renderer lives in public/r16/ and draws from
// GET /r16/data.json (lib/r16-data.js, live numbers, zero when the engine has none). The server draws a still version
// (the head and one sentence) so the page says where you are before, or without, JavaScript.
// Each person's layout per space is kept in settings (layout:<user id>:<space>); the browser keeps a copy as a fallback.
// The old Now page (/now) and / itself send to Start, /light (phase 6, M10); every other old address is unchanged.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/config.js';
import { html, raw, page } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { one, run } from '../lib/db.js';
import { liveData } from '../lib/r16-data.js';
import { brandNext } from '../lib/next.js';
import { veilData } from '../lib/veil.js';
import { membershipOf } from '../lib/onboarding.js';

export const dashboards = Router();

export const R16_SPACES = {
  hub: { name: 'Hub', line: 'Taste is a veto.', fact: 'Everything, in one place.', path: '/' },
  core: { name: 'Core', line: 'Know who you are before you post.', fact: 'Who we are.', path: '/core' },
  lens: { name: 'Lens', line: 'See what your audience already sees.', fact: 'What we save and read.', path: '/lens' },
  studio: { name: 'Studio', line: 'From a saved post to a posted piece.', fact: 'What we make.', path: '/studio' },
  signal: { name: 'Signal', line: 'Stop counting posts. Start counting ideas.', fact: 'What we measure.', path: '/signal' },
  stage: { name: 'Stage', line: 'Your best idea deserves a bigger stage.', fact: 'What we scale.', path: '/stage' },
  atlas: { name: 'Atlas', line: 'Your whole brand, on one map.', fact: 'The whole map.', path: '/atlas' },
};
const CSS = ['cards4.css', 'cards5.css', 'cards5-alive.css', 'dash.css'];
const layoutKey = (user, space) => `layout:${user.id}:${space}`;
const readLayout = (user, space) => { try { return JSON.parse(one('SELECT value FROM settings WHERE key = ?', layoutKey(user, space))?.value || 'null'); } catch { return null; } };
// the tab asked for in the address: words only, as the space files name them ("Ads library")
const tabOf = q => (typeof q === 'string' && /^[A-Za-z][A-Za-z ]{0,30}$/.test(q) && !/^overview$/i.test(q) ? q : null);

// a version for the dashboard's files (the newest one's time), so an edit or a deploy reaches the browser at once
const R16_DIR = path.join(ROOT, 'public', 'r16');
const R16_FILES = [...CSS, 'boot.js', 'dash.js', 'icons.js', 'r5charts.js', 'spaces'];
const version = () => Math.max(...R16_FILES.map(f => { try { return fs.statSync(path.join(R16_DIR, f)).mtimeMs; } catch { return 0; } })).toString(36).replace('.', '');

function dashboard(space) {
  return (req, res) => {
    // One start page (phase 6, M10, decided 9 Dec 2026, A13): / sends to Start (/light). The Hub's dashboard is still
    // drawn for the tour (public/fx/tour.js), whose first stops live on it: /?tour=1 starts it, /?tour=on goes on.
    if (space === 'hub' && !('tour' in req.query)) return res.redirect('/light');
    const sp = R16_SPACES[space], tab = tabOf(req.query.tab), V = version();
    const still = tab
      ? html`<section class="r16-phead"><h1>${tab}</h1><p>${sp.name} · ${tab}. The blocks of this tab load with the page.</p></section>`
      : html`<section class="head"><div class="ht-l"><span class="mlabel">vetto · ${sp.name}</span><h1>${sp.name}</h1></div><div class="line"><b>${sp.line}</b><br>${sp.fact}</div></section>`;
    res.send(page(req, tab ? `${sp.name} · ${tab}` : sp.name, html`
${raw(CSS.map(f => `<link rel="stylesheet" href="/static/r16/${f}?v=${V}">`).join('\n'))}
<div id="r16" class="r16-root surf-glass sans-helvetica marks-ink space-${space} still" data-space="${space}" data-v="${V}" data-page-type="dashboard">
  <div class="b-shell r16-still">${still}
    <noscript><p class="r16-nojs">This dashboard needs JavaScript. The pages of ${sp.name} still work without it from the menu.</p></noscript>
  </div>
</div>
<script src="/static/r16/boot.js?v=${V}" defer></script>`));
  };
}
for (const [space, sp] of Object.entries(R16_SPACES)) dashboards.get(sp.path, requireUser, dashboard(space));

// the live data, in the shape of the prototype's VETTO_DATA, with this person's saved layout of the space asked for
dashboards.get('/r16/data.json', requireUser, async (req, res) => {
  const space = R16_SPACES[req.query.space] ? req.query.space : null;
  res.set('Cache-Control', 'no-store');
  // The Hub's "one thing today" is the brand's one next step (lib/next.js brandNext), the same as every other page.
  const nextStep = await brandNext().catch(() => null);
  res.json({ data: { ...liveData({ user: req.user, brandId: membershipOf(req.user, req.session)?.brand_id ?? null }), nextStep }, layout: space ? readLayout(req.user, space) : null });
});

// this person's layout of one space: order, sections, sizes, pinned, vetoed, added, tab
dashboards.put('/r16/layout/:space', requireUser, (req, res) => {
  const space = req.params.space;
  if (!R16_SPACES[space]) return res.status(404).json({ error: 'No such space.' });
  const layout = req.body && req.body.layout;
  if (layout !== null && (typeof layout !== 'object' || Array.isArray(layout))) return res.status(400).json({ error: 'A layout is an object.' });
  const text = JSON.stringify(layout);
  if (text.length > 20000) return res.status(413).json({ error: 'That layout is too big.' });
  if (layout === null) run('DELETE FROM settings WHERE key = ?', layoutKey(req.user, space));
  else run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', layoutKey(req.user, space), text);
  res.json({ ok: true });
});

// Veil, the hidden menu (lib/veil.js): the figure on each page row, the line under each verb, the card under the pointer.
dashboards.get('/veil.json', requireUser, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(veilData(liveData({ user: req.user, brandId: membershipOf(req.user, req.session)?.brand_id ?? null })));
});
