/* The round 16 dashboards in the engine (rebrand stage 0b, 2 Nov 2026). Reads the live data (/r16/data.json), then loads
   the renderer in order: icons, charts, the frame (dash.js, which loads the space's own file), forms. The alive parts use
   the engine's one copy of ReactDrops (public/vendor/reactdrops, the same bundle as public/fx/alive.js), loaded first so
   the renderer finds window.RD; with reduced motion it is not loaded and the still version stays. */
(() => {
  const root = document.getElementById('r16'); if (!root) return;
  const v = root.dataset.v || '', base = '/static/r16/';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const script = (src) => new Promise((done) => { const s = document.createElement('script'); s.src = src; s.onload = s.onerror = done; document.head.append(s); });
  const style = (href) => { if (document.querySelector(`link[href^="${href.split('?')[0]}"]`)) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); };
  const say = (text) => { const p = document.createElement('p'); p.className = 'r16-nojs'; p.textContent = text; (root.querySelector('.r16-still') || root).append(p); };
  const drops = still || window.RD ? Promise.resolve() : (style('/static/vendor/reactdrops/reactdrops.css'), script('/static/vendor/reactdrops/reactdrops.js'));
  fetch(`/r16/data.json?space=${encodeURIComponent(root.dataset.space)}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then(async ({ data, layout }) => {
      window.VETTO_DATA = data; window.VETTO_LAYOUT = layout;
      await script(`${base}icons.js?v=${v}`); await script(`${base}r5charts.js?v=${v}`);
      await drops;
      await script(`${base}dash.js?v=${v}`);
    })
    .catch(() => say('The dashboard could not read its numbers. Reload the page to try again.'));
})();
