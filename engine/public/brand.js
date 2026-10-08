// The Brand brain page (routes/brand.js). Without this file everything still works: the groups are links (?g=), a
// strength is set with its "Set" button, and an "i" opens and closes on a click.
// With it: a group opens without a reload, a link to an entry (#rule-12, #pieces-casing, #end-clip) opens the group it
// is in, a strength saves as soon as it is picked, and an open "i" closes on a click elsewhere or on Esc.
(() => {
  document.documentElement.classList.add('bb-js');
  const nav = document.querySelector('.bb-groups');
  const groups = [...document.querySelectorAll('.bb-group[data-group]')];
  if (!nav || !groups.length) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // Keep the current group's chip in view in the phone's sideways row, without moving the page.
  const keepInView = () => {
    const a = nav.querySelector('[aria-current]');
    if (!a || nav.scrollWidth <= nav.clientWidth) return;
    const left = a.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    if (left < 0 || left + a.offsetWidth > nav.clientWidth - 40) nav.scrollLeft = Math.max(0, nav.scrollLeft + left - (nav.clientWidth - a.offsetWidth) / 2);
  };
  // Scrolled sideways: both ends fade, so a cut chip reads as "more this way".
  const ends = () => nav.classList.toggle('bb-scrolled', nav.scrollLeft > 4);
  nav.addEventListener('scroll', ends, { passive: true });
  const show = (id, { push = true } = {}) => {
    if (!groups.some(s => s.dataset.group === id)) return false;
    const swap = () => {
      for (const s of groups) s.hidden = s.dataset.group !== id;
      for (const a of nav.querySelectorAll('a[data-g]')) { if (a.dataset.g === id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
    };
    if (document.startViewTransition && !reduce.matches) document.startViewTransition(swap); else swap();
    if (push) {
      const url = new URL(location.href);
      url.searchParams.set('g', id);
      for (const k of ['ok', 'err', 'entry', 'edit']) url.searchParams.delete(k);
      url.hash = '';
      history.replaceState(null, '', url);
    }
    keepInView();
    return true;
  };
  nav.addEventListener('click', e => {
    const a = e.target.closest('a[data-g]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    if (show(a.dataset.g)) { e.preventDefault(); a.focus({ preventScroll: true }); }
  });
  // A link to something inside a closed group opens that group, then goes there.
  const follow = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    const group = el?.closest('.bb-group[data-group]');
    if (group?.hidden) { show(group.dataset.group, { push: false }); requestAnimationFrame(() => el.scrollIntoView()); }
  };
  follow();
  addEventListener('hashchange', follow);
  keepInView();
  ends();
  addEventListener('load', () => requestAnimationFrame(() => { keepInView(); ends(); }), { once: true }); // the page's styles may land after this script

  // A strength saves as soon as it is picked.
  document.addEventListener('change', e => {
    const sel = e.target.closest('.bb-strength select');
    if (sel) sel.form.requestSubmit();
  });

  // One "i" open at a time; a click elsewhere or Esc closes it.
  const closeAll = except => document.querySelectorAll('.bb-i[open]').forEach(d => { if (d !== except) d.open = false; });
  document.addEventListener('click', e => closeAll(e.target.closest('.bb-i')));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = document.querySelector('.bb-i[open]');
    if (open) { open.open = false; open.querySelector('summary').focus(); }
  });
})();
