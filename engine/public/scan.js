// What we found (routes/brand-scan.js): the team's yes and veto on each finding save at once, without leaving the
// page (26 Nov 2026). The row shows the mark; the Update bar appears with how many marks wait to be put in the words.
// Without this file each mark is a form that comes back to the same place.
(() => {
  const bar = document.querySelector('[data-scan-update]');
  const plural = (n) => `${n} mark${n === 1 ? '' : 's'}`;
  function paint(form, mark) {
    const row = form.closest('[data-finding]');
    if (row) { row.classList.toggle('is-vetoed', mark === 'veto'); row.classList.toggle('is-kept', mark === 'yes'); }
    for (const b of form.querySelectorAll('button[data-mark]')) {
      const on = b.dataset.mark === mark;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.value = on ? '' : b.dataset.mark;
    }
  }
  function say(form, text) {
    let note = form.querySelector('.scan-mark-note');
    if (!note && text) { note = document.createElement('small'); note.className = 'scan-mark-note'; note.setAttribute('role', 'status'); form.append(note); }
    if (note) note.textContent = text || '';
  }
  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('form.scan-mark');
    if (!form || !e.submitter) return;
    e.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    form.setAttribute('aria-busy', 'true');
    say(form, '');
    const f = form.elements;
    try {
      const r = await fetch(form.action, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ kind: f.kind.value, key: f.key.value, label: f.label.value, mark: e.submitter.value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Not saved. Try again.');
      paint(form, j.mark);
      if (bar) {
        bar.hidden = !(j.changed > 0);
        const n = bar.querySelector('[data-n]');
        if (n) n.textContent = plural(j.changed);
      }
    } catch (err) {
      say(form, err.message);
    } finally {
      form.removeAttribute('aria-busy');
    }
  });
})();
