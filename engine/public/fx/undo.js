/* Undo with the seconds counting down. Vetto's own code, version 1 (8 Oct 2026).
   Source: the model of Watermelon's timed-undo-action (MIT, github.com/WatermelonCorp/watermellon-registry): a message,
   a countdown in words, a real Undo button. No code copied. The toast is rendered by the server (undoToast() in
   lib/html.js); this script counts "6 s, 5 s…" and lets it leave at 0. Hovering or focusing it holds the count, so
   nobody loses Undo while reaching for it. Without JavaScript the toast stays and Undo still works. A toast that a
   live update (public/fx/swap.js) brings in starts its own count. */
(() => {
  const start = el => {
    if (el.undoBound) return;
    el.undoBound = true;
    const out = el.querySelector('.count');
    let left = Number(el.dataset.seconds) || 6, held = false;
    const show = () => { if (out) out.textContent = `${left} s`; };
    const hold = on => () => { held = on; };
    el.addEventListener('pointerenter', hold(true)); el.addEventListener('pointerleave', hold(false));
    el.addEventListener('focusin', hold(true)); el.addEventListener('focusout', hold(false));
    show();
    const t = setInterval(() => {
      if (!el.isConnected) { clearInterval(t); return; }
      if (held) return;
      left -= 1;
      if (left > 0) { show(); return; }
      clearInterval(t);
      el.classList.add('leave');
      setTimeout(() => el.remove(), 250);
    }, 1000);
  };
  document.querySelectorAll('[data-undo]').forEach(start);
  window.VettoSwap?.added(roots => window.VettoSwap.each(roots, '[data-undo]', start));
})();
