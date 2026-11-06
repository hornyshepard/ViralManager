/* Lens's two alive blocks on the saves page (PLAN-ALIVE.md parts 11 and 12; routes/radar.js draws the still version).
   - Latest saves: the still row of pictures becomes the ReactDrops Fan Gallery, only near the screen and never with
     reduced motion (public/fx/alive.js). If the library does not load, the row stays.
   - In focus: Focus opens the server's <dialog> (reeded glass, the save big, why it matters). Esc, Close or a click on
     the glass closes it. Without JavaScript, Focus is a link to the save. The glass is CSS only (style.css, .lf-reeds). */
(() => {
  const A = window.VettoAlive;
  const fan = () => {
    if (!A) return;
    for (const host of document.querySelectorAll('[data-alive="fan"]:not([data-on])')) {
      const items = [...host.querySelectorAll('a')].map((a) => { const img = a.querySelector('img');
        return { src: img.getAttribute('src'), alt: img.alt, href: a.getAttribute('href') }; });
      if (!items.length) continue;
      host.dataset.on = '1';
      A.mount(host, 'FanGallery', { items, radius: 18, trigger: 'auto', entrance: 'stack', showTitle: false, aspectRatio: 9 / 16, ariaLabel: 'Latest saves' });   // our saves are 9:16 phone videos
    }
  };
  fan();
  document.addEventListener('vetto:swapped', fan);

  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-focus-open]');
    if (go) {
      const d = document.getElementById(go.getAttribute('aria-controls'));
      if (!d || typeof d.showModal !== 'function' || e.metaKey || e.ctrlKey || e.shiftKey) return;   // the link opens the save
      e.preventDefault();
      d.showModal();
      return;
    }
    const d = e.target.closest('dialog.lf-fm');
    if (d && (e.target.closest('[data-focus-close]') || e.target.closest('.lf-reeds') || e.target === d)) d.close();
  });
})();
