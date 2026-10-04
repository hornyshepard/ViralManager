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
    if (target && !form.checkValidity()) { reset(); form.reportValidity(); return; }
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

// A message being written survives the page's own refresh (it reloads while a job runs): kept in this tab only,
// and dropped once it is sent.
document.querySelectorAll('textarea[data-draft]').forEach(el => {
  const key = `draft:${el.dataset.draft}`;
  try { if (!el.value && sessionStorage.getItem(key)) el.value = sessionStorage.getItem(key); } catch { /* storage blocked */ }
  el.addEventListener('input', () => { try { sessionStorage.setItem(key, el.value); } catch { /* storage blocked */ } });
  el.form?.addEventListener('submit', () => { try { sessionStorage.removeItem(key); } catch { /* storage blocked */ } });
});
