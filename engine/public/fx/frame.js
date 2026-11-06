/* The round 16 frame (rebrand stage 0a, 2 Nov 2026). The server draws the whole bar; this only adds what needs a script:
   - "Customize" (page types A–E) toggles the customizing state on <body>. Stage 0b brings what it shows (Arrange, Pin,
     Veto, + Add, Reset) and may take the button over: it sets data-bound on it, and this handler steps aside.
   - The switcher and the account menu are <details>: a click elsewhere or Esc closes them. */
(() => {
  const btn = document.querySelector('[data-customize]');
  if (btn) btn.addEventListener('click', () => {
    if (btn.dataset.bound || document.getElementById('r16')) return; // a round 16 dashboard runs its own Customize
    const on = document.body.classList.toggle('customizing');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('on', on);
  });
  const pops = () => document.querySelectorAll('.r16-top details[open]');
  document.addEventListener('click', (e) => { for (const d of pops()) if (!d.contains(e.target)) d.open = false; });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const d of pops()) { d.open = false; d.querySelector('summary')?.focus(); }
  });
})();
