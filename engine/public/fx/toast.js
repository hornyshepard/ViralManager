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
  const take = el => { put(el); if (el.matches('.flash.ok')) keep(el); };
  const sweep = () => document.querySelectorAll('.flash.ok.toast:not(.toast-tray > *), .undo-toast.toast:not(.toast-tray > *)').forEach(take);

  window.VettoToast = { put, leave };
  sweep();
  document.addEventListener('vetto:swapped', sweep); // what a live update or a background save brings in
})();
