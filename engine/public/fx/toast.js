/* The bottom of the screen: one tray (U6, 19 Oct 2026). Vetto's own code.
   A confirmation (.flash.ok), an Undo (.undo-toast), the look picker's message (.look-toast) and the "Vetto is working"
   note (.live-note) are one thing, .toast. They all sit in one tray, .toast-tray, that stacks them with the working note
   at the bottom, so none can cover another or the words under it. The server writes a confirmation and an Undo into the
   page; this script moves them into the tray. Without JavaScript they stay where they were written, fixed at the bottom.
   window.VettoToast.put(el) puts a message in the tray; .leave(el) fades it and takes it out. Loaded before the other
   scripts, which use it. */
(() => {
  if (window.VettoToast) return;
  const tray = () => {
    let t = document.querySelector('.toast-tray');
    if (!t) { t = document.createElement('div'); t.className = 'toast-tray'; document.body.append(t); }
    return t;
  };
  const put = el => { const t = tray(); if (el.parentElement !== t) t.append(el); return el; };
  const leave = el => { el.classList.add('leave'); setTimeout(() => el.remove(), 250); };

  // A confirmation leaves after about 4 s unless it asks for something (.stays). The pointer or the focus on it holds
  // the count, as on the Undo and the look picker's message.
  const keep = el => {
    if (el.classList.contains('stays')) return;
    let timer = 0, held = false;
    const later = ms => { clearTimeout(timer); if (!held) timer = setTimeout(() => leave(el), ms); };
    const hold = on => () => { held = on; if (on) clearTimeout(timer); else later(2500); };
    el.addEventListener('pointerenter', hold(true)); el.addEventListener('pointerleave', hold(false));
    el.addEventListener('focusin', hold(true)); el.addEventListener('focusout', hold(false));
    later(4000);
  };
  // "What's off?" after a no (whyToast() in lib/html.js): it stays until it is answered or closed, and it is sent in
  // the background, so the page does not move. The address loses ?why= at once, so a live update or a reload does not
  // ask again; a live update that brings the same one back is dropped. Without JavaScript the form posts as usual.
  const why = el => {
    if ([...document.querySelectorAll('.toast-tray > .why-toast')].some(x => x !== el && x.dataset.why === el.dataset.why)) { el.remove(); return; }
    put(el);
    const url = new URL(location.href);
    if (url.searchParams.has('why')) { url.searchParams.delete('why'); history.replaceState(history.state, '', url); }
    const form = el.querySelector('form');
    el.querySelector('.why-x')?.addEventListener('click', () => leave(el));
    el.addEventListener('keydown', e => { if (e.key === 'Escape') leave(el); });
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const data = new FormData(form);
      if (e.submitter?.name) data.set(e.submitter.name, e.submitter.value);
      if (!data.getAll('pick').length && !data.getAll('chip').length && !String(data.get('reason') || '').trim()) { leave(el); return; }
      form.setAttribute('aria-busy', 'true');
      try {
        const res = await fetch(form.action, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', 'X-Vetto-Why': '1' }, body: new URLSearchParams(data) });
        const r = await res.json();
        const t = document.createElement('span');
        t.className = 't';
        t.setAttribute('role', 'status');
        t.textContent = r.text || 'Noted.';
        el.replaceChildren(t);
        el.classList.add('said');
        setTimeout(() => leave(el), 2500);
      } catch { form.removeAttribute('aria-busy'); form.submit(); }
    });
  };
  const take = el => { if (el.matches('.why-toast')) { why(el); return; } put(el); if (el.matches('.flash.ok')) keep(el); };
  const sweep = () => document.querySelectorAll('.flash.ok.toast:not(.toast-tray > *), .undo-toast.toast:not(.toast-tray > *), .why-toast.toast:not(.toast-tray > *)').forEach(take);

  window.VettoToast = { put, leave };
  sweep();
  document.addEventListener('vetto:swapped', sweep); // what a live update or a background save brings in
})();
