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

// "Add the brand end clip" follows the branding level until a person ticks or unticks it: ticked only for Branded.
document.querySelectorAll('input[data-follows="branding"]').forEach(box => {
  const level = box.form?.querySelector('select[name=branding]');
  if (!level) return;
  box.addEventListener('change', () => { box.dataset.touched = '1'; });
  level.addEventListener('change', () => { if (!box.dataset.touched) box.checked = level.value === 'branded'; });
});

// Click on a read-only field selects it for copying.
document.querySelectorAll('.copy').forEach(el => el.addEventListener('focus', () => el.select()));

// A list of ticks with prices (data-usd): the total of the ticked ones, next to the button, before it is pressed.
document.querySelectorAll('form[data-sum]').forEach(form => {
  const line = form.querySelector('[data-sum-line]');
  if (!line) return;
  const empty = line.textContent;
  form.addEventListener('change', () => {
    const ticked = [...form.querySelectorAll('input[type="checkbox"][data-usd]:checked')];
    const usd = ticked.reduce((a, b) => a + Number(b.dataset.usd || 0), 0);
    line.textContent = ticked.length ? `${ticked.length} ticked, about $${usd.toFixed(2)}. ${empty}` : empty;
  });
});

// Part by part (lib/parts.js): a note shows only when its part says "My direction", the quick choices fill all four, and
// the button stays off until every part has a direction and every "My direction" has words. The server checks the same.
document.querySelectorAll('form[data-parts]').forEach(form => {
  const go = form.querySelector('[data-parts-go]');
  const off = go?.disabled;
  const sets = [...form.querySelectorAll('fieldset[data-part]')];
  const sync = () => {
    let ready = true;
    for (const f of sets) {
      const choice = f.querySelector('input[type="radio"]:checked')?.value;
      const note = f.querySelector('[data-note]');
      const box = note?.querySelector('textarea');
      if (note) note.hidden = choice !== 'mine';
      if (box) box.required = choice === 'mine';
      if (!choice || (choice === 'mine' && !box?.value.trim())) ready = false;
    }
    if (go && !off) go.disabled = !ready;
  };
  form.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
    const set = JSON.parse(b.dataset.preset);
    for (const f of sets) { const r = f.querySelector(`input[type="radio"][value="${set[f.dataset.part]}"]`); if (r) r.checked = true; }
    sync();
  }));
  form.addEventListener('change', sync);
  form.addEventListener('input', sync);
  sync();
});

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
      const busy = touched || document.activeElement?.matches('input, textarea, select') || document.querySelector('.dd.open, .sheet.open, dialog[open]');
      if (!busy) return location.reload();
      note.querySelector('.t').textContent = 'Updates paused while you edit.';
      btn.hidden = false;
    }, secs * 1000);
  }
}

// The account menu and the Tests menu close on a click elsewhere or on Escape. A section's hover preview
// (vetto-fx.js) closes the Tests menu, so the two never show at once.
document.querySelectorAll('details.acct, details.nav-more').forEach(d => {
  document.addEventListener('click', e => { if (d.open && !d.contains(e.target)) d.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && d.open) { d.open = false; d.querySelector('summary').focus(); } });
  if (d.matches('.nav-more')) document.querySelectorAll('.desktop-nav [data-menu]').forEach(l => l.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') d.open = false; }));
});

// Phone and tablet menu (under 1024 px): the button opens and closes the sheet. A tap outside it, Escape, or Tab past its last
// link closes it. While it is open, a light veil covers the page (the header's ::after), so a tap there only closes.
{
  const header = document.getElementById('header');
  const btn = document.getElementById('menu-btn');
  const sheet = document.getElementById('sheet');
  if (header && btn && sheet) {
    const isOpen = () => sheet.classList.contains('open');
    const set = open => {
      sheet.classList.toggle('open', open);
      header.classList.toggle('menu-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    btn.addEventListener('click', () => set(!isOpen()));
    // On the header, not the document: iOS Safari only sends a tap's click to an element that listens for it, and the
    // veil belongs to the header. With the veil up, every tap outside the sheet lands in the header.
    header.addEventListener('click', e => { if (isOpen() && !sheet.contains(e.target) && !btn.contains(e.target)) set(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) { set(false); btn.focus(); } });
    sheet.addEventListener('focusout', e => { if (isOpen() && e.relatedTarget && !sheet.contains(e.relatedTarget) && e.relatedTarget !== btn) set(false); });
    matchMedia('(max-width: 1023px)').addEventListener('change', e => { if (!e.matches) set(false); });
    addEventListener('pageshow', () => set(false)); // coming back with the Back button must not find it still open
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

// Carousel slides in a pop-up (routes/carousels.js slideViewer): swipe, the arrows or the keyboard; Escape or a click
// outside closes it. The counter and "Download this one" follow the slide in view.
{
  let opener = null;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-slides]');
    const d = b && document.getElementById(b.dataset.slides);
    if (!d?.showModal) return;
    e.preventDefault();
    opener = b;
    d.showModal();
    const track = d.querySelector('.sv-track');
    track.scrollTo({ left: track.clientWidth * (Number(b.dataset.start) || 0), behavior: 'instant' });
    track.focus({ preventScroll: true });
  });
  document.querySelectorAll('dialog.slideview').forEach(d => {
    const track = d.querySelector('.sv-track');
    const figs = [...track.children];
    // While a step is still sliding, the next press counts from where it is going, not from where it is.
    let aim = null, settle = 0;
    const at = () => aim ?? Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    const go = n => {
      aim = Math.max(0, Math.min(figs.length - 1, n));
      track.scrollTo({ left: track.clientWidth * aim, behavior: 'smooth' });
      clearTimeout(settle);
      settle = setTimeout(() => { aim = null; }, 450);
    };
    const sync = () => {
      const i = Math.max(0, Math.min(figs.length - 1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth))));
      d.querySelector('.sv-count').textContent = `${i + 1} / ${figs.length}`;
      d.querySelector('.sv-dl').href = figs[i].dataset.dl;
      d.querySelector('.sv-prev').disabled = i === 0;
      d.querySelector('.sv-next').disabled = i === figs.length - 1;
    };
    track.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
    d.querySelector('.sv-prev').addEventListener('click', () => go(at() - 1));
    d.querySelector('.sv-next').addEventListener('click', () => go(at() + 1));
    d.querySelector('.sv-close').addEventListener('click', () => d.close());
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(at() + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(at() - 1); }
    });
    d.addEventListener('close', () => { opener?.focus(); opener = null; });
    sync();
  });
}
