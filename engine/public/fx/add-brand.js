/* Add a brand (account menu → Brand), 25 Nov 2026: it opens like In focus on Lens. The reeded glass drops over the page
   you are on, from the middle out (style.css, .lf-reeds), then the new brand's onboarding comes up as a sheet over the
   same glass (routes/onboarding.js, focus mode; the page change is a View Transition, so the glass stays). Without
   JavaScript, or with reduced motion, the form simply posts. */
(() => {
  const DROP_MS = 640;
  document.addEventListener('submit', e => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || form.getAttribute('action') !== '/onboarding/new-brand' || form.dataset.going) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    e.preventDefault();
    form.dataset.going = '1';
    form.closest('details')?.removeAttribute('open');
    const reeds = document.createElement('div');
    reeds.className = 'lf-reeds add-brand-reeds';
    reeds.setAttribute('aria-hidden', 'true');
    for (let n = 0; n < 36; n++) {
      const i = document.createElement('i');
      i.style.setProperty('--i', Math.abs(n - 17.5).toFixed(1));
      reeds.append(i);
    }
    document.body.append(reeds);
    setTimeout(() => form.submit(), DROP_MS);
  });
})();
