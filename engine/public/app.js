// Swipe cards: drag right = yes, left = no. Buttons stay the accessible path.
document.querySelectorAll('[data-swipe]').forEach(card => {
  const form = card.parentElement.querySelector('form');
  if (!form) return;
  const yes = form.querySelector('button.yes');
  const no = form.querySelector('button.no');
  let x0 = null, dx = 0;
  card.addEventListener('pointerdown', e => { x0 = e.clientX; card.setPointerCapture(e.pointerId); card.classList.add('drag'); });
  card.addEventListener('pointermove', e => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
    card.dataset.dir = dx > 40 ? 'yes' : dx < -40 ? 'no' : '';
  });
  const end = () => {
    if (x0 === null) return;
    card.classList.remove('drag');
    const target = dx > 110 ? yes : dx < -110 ? no : null;
    x0 = null; dx = 0;
    if (target && !form.checkValidity()) { card.style.transform = ''; card.dataset.dir = ''; form.reportValidity(); return; }
    if (target) { card.classList.add(target === yes ? 'out-yes' : 'out-no'); setTimeout(() => target.click(), 180); }
    else { card.style.transform = ''; card.dataset.dir = ''; }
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
