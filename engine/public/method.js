// The content method on a piece's page (routes/method.js). A tick on a recipe step saves at once; without JavaScript
// the "Save the ticks" button does the same. In the review grid, a 0 or a 1 opens that check's notes.
(() => {
  if (window.__vettoMethod) return;
  window.__vettoMethod = true;
  document.addEventListener('change', async e => {
    const box = e.target;
    const form = box.closest?.('form[data-method-steps]');
    if (form && box.name === 'step') {
      const status = form.querySelector('[data-method-status]');
      const r = await fetch(form.action, {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ playbook: form.dataset.playbook, step: Number(box.value), done: box.checked }),
      }).catch(() => null);
      if (!r?.ok) {
        box.checked = !box.checked;
        if (status) status.textContent = 'Not saved. Try again.';
        return;
      }
      const j = await r.json().catch(() => ({}));
      const count = form.closest('section')?.querySelector('[data-method-count]');
      if (count && j.done !== null && j.done !== undefined) {
        count.textContent = `${j.done} of ${j.total} steps`;
        count.classList.toggle('ok', j.total > 0 && j.done === j.total);
      }
      if (status) status.textContent = 'Saved';
      return;
    }
    const row = box.closest?.('[data-qa-row]');
    if (row && box.type === 'radio') {
      const notes = row.querySelector('details');
      if (notes && (box.value === '0' || box.value === '1')) notes.open = true;
    }
  });
})();
