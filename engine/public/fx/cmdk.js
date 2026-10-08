/* Search and commands (⌘K or Ctrl+K, or the Search button in the bar). Vetto's own code, version 1 (8 Oct 2026).
   Source: the model of Watermelon's command-search (MIT, github.com/WatermelonCorp/watermellon-registry): groups, arrows,
   Enter, Esc. No code copied. Built on a native <dialog> (lib/html.js renders it with the places and the commands), so
   focus, Esc and the backdrop come from the browser.
   - Before anything is typed: the places, the Radar tabs, what can be started.
   - Typing filters those, and adds the saves (an idea's page) and the pieces, from /search.json, fetched on the first
     open. "#72" or "72" finds save 72 and piece 72; a name or a title finds them too. At most 8 of each.
   - Nothing found says so, with a hint. ↑ ↓ move, Enter opens, Esc closes. */
(() => {
  const dlg = document.getElementById('cmdk');
  if (!dlg || !dlg.showModal) return;
  const input = dlg.querySelector('input');
  const list = dlg.querySelector('.list');
  const none = dlg.querySelector('.none');
  const fixed = [...list.children];
  let data = null, loading = null, sel = 0;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  fixed.filter(el => el.classList.contains('opt')).forEach((o, i) => { o.id = `cmdk-o${i}`; });

  const load = () => loading || (loading = fetch('/search.json', { headers: { accept: 'application/json' }, credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : { saves: [], pieces: [] })).then(d => { data = d; if (dlg.open) filter(); })
    .catch(() => { data = { saves: [], pieces: [] }; }));

  const words = q => q.toLowerCase().replace(/#/g, ' #').split(/\s+/).filter(Boolean);
  const hit = (text, ws) => ws.every(w => (w.startsWith('#') ? new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(text) : text.includes(w)));
  const row = (x, i, kind) => `<a class="opt" role="option" data-found id="cmdk-${kind}${i}" href="${esc(x.href)}"><span class="gl n">${esc(x.n)}</span><span class="t">${esc(x.title)}</span><span class="sub">${esc(x.sub)}</span></a>`;

  function filter() {
    const q = input.value.trim();
    const ws = words(q);
    list.querySelectorAll('[data-found]').forEach(el => el.remove());
    let group = null, any = false;
    for (const el of fixed) {
      if (el.classList.contains('grp')) { group = el; el.hidden = true; continue; }
      const show = !ws.length || hit(el.dataset.text || '', ws);
      el.hidden = !show;
      if (show) { any = true; if (group) group.hidden = false; }
    }
    if (ws.length && data) {
      const num = ws.map(w => w.replace('#', '')).find(w => /^\d+$/.test(w));
      const pick = (arr, key) => arr.filter(x => hit(`#${x[key].replace(/\D/g, '')} ${x.n.toLowerCase()} ${x.title.toLowerCase()} ${x.sub.toLowerCase()}`, ws)
        || (num && x.n.replace(/\D/g, '') === num)).slice(0, 8);
      const saves = pick(data.saves, 'n'), pieces = pick(data.pieces, 'n');
      const html = (saves.length ? `<p class="grp" role="presentation" data-found>Ideas</p>${saves.map((x, i) => row(x, i, 's')).join('')}` : '')
        + (pieces.length ? `<p class="grp" role="presentation" data-found>Pieces</p>${pieces.map((x, i) => row(x, i, 'p')).join('')}` : '');
      if (html) { list.insertAdjacentHTML('beforeend', html); any = true; }
    }
    none.hidden = any;
    if (!any) none.textContent = data || !ws.length ? `Nothing for “${q}”. Try #72, a creator or a title.` : 'Looking…';
    sel = 0; mark();
  }
  function shown() { return [...list.querySelectorAll('.opt')].filter(o => !o.hidden); }
  function mark(scroll = true) {
    const vis = shown();
    list.querySelectorAll('.opt[aria-selected]').forEach(o => o.removeAttribute('aria-selected'));
    if (!vis.length) { input.removeAttribute('aria-activedescendant'); return; }
    sel = Math.max(0, Math.min(sel, vis.length - 1));
    vis[sel].setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', vis[sel].id);
    if (scroll) vis[sel].scrollIntoView({ block: 'nearest' });
  }
  function open() {
    if (dlg.open) return;
    input.value = '';
    filter();
    dlg.showModal();
    input.focus();
    load();
  }
  input.addEventListener('input', filter);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel += e.key === 'ArrowDown' ? 1 : -1; mark(); }
    else if (e.key === 'Enter') { const o = shown()[sel]; if (o) { e.preventDefault(); dlg.close(); location.assign(o.href); } }
  });
  list.addEventListener('pointermove', e => { const o = e.target.closest('.opt'); if (!o) return; const i = shown().indexOf(o); if (i !== sel) { sel = i; mark(false); } });
  list.addEventListener('click', () => dlg.close());
  dlg.querySelector('[data-close]')?.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // the backdrop
  document.addEventListener('click', e => { if (e.target.closest?.('[data-cmdk]')) { e.preventDefault(); open(); } });
  document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); open(); } });
  // Open menus in the bar close when the search opens.
  dlg.addEventListener('toggle', () => { if (dlg.open) document.querySelectorAll('.header details[open]').forEach(d => { d.open = false; }); });
  window.VettoSearch = { open };
})();
