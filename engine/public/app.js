// A flash message is shown once: drop ?ok= / ?err= from the address so a reload or auto-refresh does not repeat it.
{
  const u = new URL(location.href);
  if (u.searchParams.has('ok') || u.searchParams.has('err')) {
    u.searchParams.delete('ok'); u.searchParams.delete('err');
    history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
  }
}

// On a phone the sections are a scrolling strip: bring the current one into view.
document.querySelector('.nav a.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });

// Swipe cards: drag right = yes, left = no. Buttons stay the accessible path and switch instantly.
// A vote counts on distance (35% of the card) or on a quick flick (> 0.11 px/ms); one finger only;
// the card follows the finger 1:1 and only leans once the drag passes 10 px.
document.querySelectorAll('[data-swipe]').forEach(card => {
  const form = card.parentElement.querySelector('form');
  if (!form) return;
  const yes = form.querySelector('button.yes');
  const no = form.querySelector('button.no');
  form.addEventListener('change', e => { if (e.target.name === 'score') { form.querySelector('.scores')?.classList.remove('need'); form.querySelector('.need-msg')?.remove(); } });
  let id = null, x0 = 0, t0 = 0, dx = 0;
  const reset = () => { card.style.transform = ''; card.dataset.dir = ''; };
  card.addEventListener('pointerdown', e => {
    if (id !== null) return;
    id = e.pointerId; x0 = e.clientX; t0 = performance.now(); dx = 0;
    card.setPointerCapture(id); card.classList.add('drag');
  });
  card.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    dx = e.clientX - x0;
    if (Math.abs(dx) < 10) return;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 24}deg)`;
    card.dataset.dir = dx > 40 ? 'yes' : dx < -40 ? 'no' : '';
  });
  const end = e => {
    if (e.pointerId !== id) return;
    id = null;
    card.classList.remove('drag');
    const v = Math.abs(dx) / Math.max(1, performance.now() - t0);
    const commit = e.type === 'pointerup' && Math.abs(dx) > 10 && (Math.abs(dx) > card.offsetWidth * 0.35 || v > 0.11);
    const target = commit ? (dx > 0 ? yes : no) : null;
    if (target && !form.checkValidity()) {
      reset();
      const scores = form.querySelector('.scores');
      if (scores && !form.querySelector('[name=score]:checked')) {
        scores.classList.add('need');
        if (!form.querySelector('.need-msg')) scores.insertAdjacentHTML('afterend', '<span class="need-msg" role="alert">Pick a score first, then swipe.</span>');
        scores.querySelector('input')?.focus();
      } else form.reportValidity();
      return;
    }
    if (target) { card.classList.add(target === yes ? 'out-yes' : 'out-no'); setTimeout(() => target.click(), 200); }
    else reset();
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
});

// Click on a read-only field selects it for copying.
document.querySelectorAll('.copy').forEach(el => el.addEventListener('focus', () => el.select()));

// Gate 1: a "no" needs a reason. Ask for it here instead of bouncing through the server.
const gate1 = document.getElementById('gate1');
if (gate1) {
  gate1.addEventListener('submit', e => {
    const reason = gate1.querySelector('[name=reason]');
    if (e.submitter?.value === '0' && !reason.value.trim()) {
      e.preventDefault();
      reason.classList.add('invalid');
      reason.placeholder = 'Write the reason for "no"';
      reason.focus();
      const card = document.querySelector('[data-swipe]');
      if (card) { card.className = 'swipe-card'; card.style.transform = ''; card.dataset.dir = ''; }
    }
  });
}

// A page with work in progress (an analysis, Claude writing) updates itself every few seconds,
// but never while you type, have a section open or a menu out: then it pauses and offers a button.
{
  const meta = document.querySelector('meta[name="vetto-refresh"]');
  if (meta) {
    const secs = Math.max(2, Number(meta.content) || 5);
    let touched = false;
    document.addEventListener('input', () => { touched = true; }, true);
    // Only a section someone opened counts: a page can load with one already open, and that is not editing.
    let acted = false;
    document.addEventListener('pointerdown', () => { acted = true; }, true);
    document.addEventListener('keydown', () => { acted = true; }, true);
    document.addEventListener('toggle', e => { if (acted && e.target.open) touched = true; }, true);
    const note = document.createElement('div');
    note.className = 'live-note';
    note.setAttribute('role', 'status');
    note.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="t">Working… this page updates by itself.</span><button type="button" class="link" hidden>Refresh</button>';
    document.body.append(note);
    const btn = note.querySelector('button');
    btn.addEventListener('click', () => location.reload());
    setInterval(() => {
      const busy = touched || document.activeElement?.matches('input, textarea, select') || document.querySelector('.dd.open, .sheet.open');
      if (!busy) return location.reload();
      note.querySelector('.t').textContent = 'Updates paused while you edit.';
      btn.hidden = false;
    }, secs * 1000);
  }
}

// The account menu closes on a click elsewhere or on Escape.
{
  const acct = document.querySelector('details.acct');
  if (acct) {
    document.addEventListener('click', e => { if (acct.open && !acct.contains(e.target)) acct.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && acct.open) { acct.open = false; acct.querySelector('summary').focus(); } });
  }
}

// A fold animates when someone opens it, not when a page loads with it already open.
document.addEventListener('click', e => {
  const d = e.target.closest('summary')?.parentElement;
  if (!d || d.tagName !== 'DETAILS' || d.open) return;
  d.classList.add('opening');
  setTimeout(() => d.classList.remove('opening'), 400);
});

// Toasts that carry instructions stay until closed.
document.querySelectorAll('.flash-x').forEach(b => b.addEventListener('click', () => b.closest('.flash').remove()));

// A form that takes a while (studying an account) says so while the page waits, and cannot be sent twice.
document.querySelectorAll('form[data-busy]').forEach(f => f.addEventListener('submit', () => {
  f.classList.add('busy');
  if (!f.querySelector('.busy-msg')) f.insertAdjacentHTML('beforeend', `<span class="busy-msg" role="status">${f.dataset.busy.replace(/[<&]/g, '')}</span>`);
}));

// A message being written survives the page's own refresh (it reloads while a job runs): kept in this tab only,
// and dropped once it is sent.
document.querySelectorAll('textarea[data-draft]').forEach(el => {
  const key = `draft:${el.dataset.draft}`;
  try { if (!el.value && sessionStorage.getItem(key)) el.value = sessionStorage.getItem(key); } catch { /* storage blocked */ }
  el.addEventListener('input', () => { try { sessionStorage.setItem(key, el.value); } catch { /* storage blocked */ } });
  el.form?.addEventListener('submit', () => { try { sessionStorage.removeItem(key); } catch { /* storage blocked */ } });
});
