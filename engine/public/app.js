// A flash message is shown once: drop ?ok= / ?err= from the address so a reload or auto-refresh does not repeat it.
{
  const u = new URL(location.href);
  if (u.searchParams.has('ok') || u.searchParams.has('err')) {
    u.searchParams.delete('ok'); u.searchParams.delete('err');
    history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
  }
}

// A tap shows its press: hover styles are for a mouse only (style.css), and on a phone the press is :active, which iOS
// Safari draws only once the page listens for touches. The listener does nothing else and never blocks a scroll.
document.addEventListener('touchstart', () => {}, { passive: true });

// A row of tabs or a choice scrolls sideways on a phone: bring the current one into view.
// Only sideways: the page itself does not move (a page opened at #section stays there).
for (const t of document.querySelectorAll('.tabs a[aria-current], .seg a[aria-current]')) { const n = t?.parentElement; if (n && n.scrollWidth > n.clientWidth) n.scrollLeft = Math.max(0, t.offsetLeft - n.offsetLeft - (n.clientWidth - t.offsetWidth) / 2); }
// ...and fades at an edge while there is more past it (style.css, data-more); a table on a phone too. One listener for
// every row, so rows a live update brings in (swap.js) are marked as well.
{
  const ROWS = '.tabs, .seg, .table-wrap, .tbl';
  const ends = row => {
    const max = row.scrollWidth - row.clientWidth;
    const more = max > 1 ? [row.scrollLeft > 4 && 'left', row.scrollLeft < max - 4 && 'right'].filter(Boolean).join(' ') : '';
    if (row.dataset.more !== more) row.dataset.more = more;
  };
  const all = () => document.querySelectorAll(ROWS).forEach(ends);
  all();
  document.addEventListener('scroll', e => { if (e.target instanceof Element && e.target.matches(ROWS)) ends(e.target); }, { capture: true, passive: true });
  addEventListener('resize', all, { passive: true });
  addEventListener('load', all);
  document.addEventListener('vetto:swapped', all);
}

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
        if (!form.querySelector('.need-msg')) scores.insertAdjacentHTML('afterend', '<span class="need-msg" role="alert" data-fx>Pick a score first, then swipe.</span>');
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
// Listened for on the page, so a form that a live update brings in works the same (public/fx/swap.js).
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches?.('input[data-follows="branding"]')) t.dataset.touched = '1';
  if (t.matches?.('select[name=branding]')) t.form?.querySelectorAll('input[data-follows="branding"]').forEach(box => { if (!box.dataset.touched) box.checked = t.value === 'branded'; });
});

// Click on a read-only field selects it for copying.
document.addEventListener('focusin', e => { if (e.target.matches?.('.copy')) e.target.select(); });

// A list of ticks with prices (data-usd): the total of the ticked ones, next to the button, before it is pressed.
document.addEventListener('change', e => {
  const form = e.target.closest?.('form[data-sum]');
  const line = form?.querySelector('[data-sum-line]');
  if (!line) return;
  line.dataset.empty ??= line.textContent;
  const ticked = [...form.querySelectorAll('input[type="checkbox"][data-usd]:checked')];
  const usd = ticked.reduce((a, b) => a + Number(b.dataset.usd || 0), 0);
  line.textContent = ticked.length ? `${ticked.length} ticked, about $${usd.toFixed(2)}. ${line.dataset.empty}` : line.dataset.empty;
});

// What a live update adds (public/fx/swap.js) gets the same behaviour as the page had from the start.
const onAdded = (sel, fn) => window.VettoSwap?.added(roots => window.VettoSwap.each(roots, sel, fn));

// Part by part (lib/parts.js): a note shows only when its part says "My direction", the quick choices fill all four, and
// the button stays off until every part has a direction and every "My direction" has words. The server checks the same.
// The same state is given to a fetched page before a live update merges it (VettoSwap.prepare), so nothing flips back.
const partsSync = form => {
  const go = form.querySelector('[data-parts-go]');
  form.partsOff ??= Boolean(go?.disabled); // a button the server turned off stays off
  let ready = true;
  for (const f of form.querySelectorAll('fieldset[data-part]')) {
    const choice = f.querySelector('input[type="radio"]:checked')?.value;
    const note = f.querySelector('[data-note]');
    const box = note?.querySelector('textarea');
    if (note) note.hidden = choice !== 'mine';
    if (box) box.required = choice === 'mine';
    if (!choice || (choice === 'mine' && !box?.value.trim())) ready = false;
  }
  if (go && !form.partsOff) go.disabled = !ready;
};
const partsForm = form => {
  const sync = () => partsSync(form);
  form.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
    const set = JSON.parse(b.dataset.preset);
    for (const f of form.querySelectorAll('fieldset[data-part]')) { const r = f.querySelector(`input[type="radio"][value="${set[f.dataset.part]}"]`); if (r) r.checked = true; }
    sync();
  }));
  form.addEventListener('change', sync);
  form.addEventListener('input', sync);
  sync();
};
document.querySelectorAll('form[data-parts]').forEach(partsForm);
onAdded('form[data-parts]', partsForm);
window.VettoSwap?.prepare(root => root.querySelectorAll('form[data-parts]').forEach(partsSync));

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

// A page with work in progress (an analysis, Claude writing) updates in place while it runs, without a reload, and
// keeps what is being typed, the open folds and a playing video: public/fx/swap.js.

// The menus in the bar ("+ Create", the account with Tests and settings) close on a click elsewhere, on Escape, or when
// the other one opens: one open at a time. They are <details>, so they work without this script too.
// The account menu, "Whisper" (lib/html.js accountMenu, public/veil.css): the word under the pointer (or the focus)
// opens its pages after a short pause, so a pass over the words does not flicker; it opens on the group of the page you
// are on. The page you point at shows a small picture of what is inside under the list; it goes when you leave.
{
  const me = document.querySelector('.r16-me');
  if (me) {
    me.classList.add('me-js');
    const grps = [...me.querySelectorAll('.me-grp')];
    const slotOf = g => g.querySelector('.me-slot');
    const S = 'style';
    const dots = (n, c = '') => Array.from({ length: n }, (_, k) => `<i ${S}="--k:${k}${c}"></i>`).join('');
    const SP = ['core', 'lens', 'studio', 'signal', 'stage', 'atlas'];
    const PICS = {
      password: () => `<span class="mp">${dots(6)}</span>`,
      shortcut: () => '<span class="mp"><span class="mp-phone"></span></span>',
      atlas: () => `<span class="mp"><svg viewBox="0 0 64 48"><path class="ln" pathLength="1" d="M6 34 20 12 34 26 48 8 60 30 34 26 30 42"/>${[[6, 34], [20, 12], [34, 26], [48, 8], [60, 30], [30, 42]].map(([x, y], k) => `<circle class="pt" ${S}="--k:${k}" cx="${x}" cy="${y}" r="4" fill="var(--space-${SP[k]}-2)"/>`).join('')}</svg></span>`,
      brand: a => `<span class="mp"><span class="mono">${(a.querySelector('.me-n')?.textContent || '?').trim()[0]}</span></span>`,
      tiktok: () => `<span class="mp">${dots(4).replaceAll('<i ', '<i class="ring" ')}</span>`,
      paid: () => `<span class="mp mp-bars">${[30, 45, 25, 60, 50, 70, 40, 90].map((h, k) => `<i class="bar" ${S}="--k:${k};--h:${h}%"></i>`).join('')}</span>`,
      people: () => `<span class="mp">${['core', 'studio', 'signal'].map((c, k) => `<i class="face" ${S}="--k:${k};--c:var(--space-${c}-2)"></i>`).join('')}</span>`,
      keys: () => `<span class="mp">${dots(3, ';background:var(--muted)')}</span>`,
      glossary: () => '<span class="mp"><span class="word">Hook</span></span>',
      design: () => `<span class="mp">${SP.map((c, k) => `<i class="sw" ${S}="--k:${k};--c:var(--space-${c}-2)"></i>`).join('')}</span>`,
      machine: () => '<span class="mp"><svg viewBox="0 0 64 48"><path class="pulse" pathLength="1" d="M0 28h14l5-14 7 24 6-16 5 6h27"/></svg></span>',
      tour: () => `<span class="mp"><svg viewBox="0 0 64 48"><path class="path" d="M4 36C20 36 18 12 32 12s14 24 28 24"/>${[[4, 36], [18, 22], [32, 12], [46, 22], [60, 36]].map(([x, y], k) => `<circle class="pt" ${S}="--k:${k}" cx="${x}" cy="${y}" r="3.5" fill="var(--data)"/>`).join('')}</svg></span>`,
    };
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const openG = g => grps.forEach(x => { const on = x === g; x.classList.toggle('hot', on); x.querySelector('.me-head').setAttribute('aria-expanded', String(on)); if (!on) hide(x); });
    const hide = g => { g.querySelectorAll('.me-row.on').forEach(a => a.classList.remove('on')); slotOf(g).classList.remove('on'); };
    const show = (g, a) => {
      g.querySelectorAll('.me-row').forEach(x => x.classList.toggle('on', x === a));
      const s = slotOf(g);
      s.firstElementChild.innerHTML = `<span class="me-pic">${(PICS[a.dataset.pic] || PICS.keys)(a)}<span class="me-say"><b>${esc(a.querySelector('.me-n').textContent)}</b>${esc(a.dataset.say || '')}</span></span>`;
      s.classList.add('on');
    };
    openG(grps.find(g => g.querySelector('[aria-current]')) || grps[0]);
    me.addEventListener('toggle', () => { if (me.open) openG(grps.find(g => g.querySelector('[aria-current]')) || grps[0]); });
    let wait = 0;
    grps.forEach(g => {
      const head = g.querySelector('.me-head');
      g.addEventListener('mouseenter', () => { clearTimeout(wait); wait = setTimeout(() => openG(g), 120); });
      g.addEventListener('mouseleave', () => clearTimeout(wait));
      head.addEventListener('click', () => openG(g));
      head.addEventListener('focus', () => openG(g));
      g.querySelectorAll('.me-row').forEach(a => { a.addEventListener('mouseenter', () => show(g, a)); a.addEventListener('focus', () => show(g, a)); });
      g.querySelector('.me-pages').addEventListener('mouseleave', () => hide(g));
    });
  }
}

// The account menu closes the way it opened: its circle goes back into the button (.shut, public/veil.css), then it shuts.
{
  const menus = [...document.querySelectorAll('.header details.menu')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const shut = d => {
    if (!d.open || d.classList.contains('shut')) return;
    if (!d.classList.contains('r16-me') || still.matches) { d.open = false; return; }
    d.classList.add('shut');
    setTimeout(() => { d.open = false; d.classList.remove('shut'); }, 280);
  };
  menus.forEach(d => {
    d.addEventListener('toggle', () => { if (d.open) menus.forEach(o => { if (o !== d) shut(o); }); });
    d.addEventListener('focusout', e => { if (d.open && e.relatedTarget && !d.contains(e.relatedTarget)) shut(d); });
    d.querySelector('summary').addEventListener('click', e => { if (d.open && d.classList.contains('r16-me')) { e.preventDefault(); shut(d); } });
  });
  document.addEventListener('click', e => menus.forEach(d => { if (d.open && !d.contains(e.target)) shut(d); }));
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const d = menus.find(m => m.open); if (d) { shut(d); d.querySelector('summary').focus(); } });
  addEventListener('pageshow', () => menus.forEach(d => { d.open = false; d.classList.remove('shut'); })); // back with the Back button: nothing left open
}

// "i" and other popovers (.tip, Popover API): the browser opens and closes them; here they are placed next to their
// button, inside the screen (below it, or above when there is no room). Without this script they open in the middle.
document.addEventListener('toggle', e => {
  const tip = e.target;
  if (e.newState !== 'open' || !tip.matches?.('.tip[popover]')) return;
  const btn = document.querySelector(`[popovertarget="${CSS.escape(tip.id)}"]`);
  if (!btn) return;
  const r = btn.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.max(16, Math.min(r.left, innerWidth - w - 16))}px`;
  tip.style.top = `${r.bottom + 8 + h > innerHeight - 16 ? Math.max(16, r.top - h - 8) : r.bottom + 8}px`;
}, true);

// A fold animates when someone opens it, not when a page loads with it already open.
document.addEventListener('click', e => {
  const d = e.target.closest('summary')?.parentElement;
  if (!d || d.tagName !== 'DETAILS' || d.open) return;
  d.classList.add('opening');
  setTimeout(() => d.classList.remove('opening'), 400);
});

// Toasts that carry instructions stay until closed.
document.addEventListener('click', e => e.target.closest?.('.flash-x')?.closest('.flash')?.remove());

// A form that takes a while (studying an account, an upload) says so while the page waits, and cannot be sent twice:
// the same "Vetto is working" line as everywhere (the breathing dot), with the seconds counting. An upload says so
// without being marked.
document.addEventListener('submit', e => {
  const f = e.target;
  if (!f.matches?.('form[data-busy], form[enctype="multipart/form-data"]')) return;
  if (f.classList.contains('busy')) { e.preventDefault(); return; }
  f.classList.add('busy');
  const say = (f.dataset.busy || (f.querySelector('input[type="file"]')?.files?.length ? 'Uploading… keep this page open.' : 'Working…')).replace(/[<&]/g, '');
  f.querySelector('.busy-msg')?.remove();
  f.insertAdjacentHTML('beforeend', `<span class="busy-msg working" role="status" data-fx><span class="dot" aria-hidden="true"></span><span>${say}</span><span class="since" aria-hidden="true"></span></span>`);
  const since = f.querySelector('.busy-msg .since'), t0 = Date.now();
  const tick = () => { if (!since.isConnected) return; const s = Math.round((Date.now() - t0) / 1000); since.textContent = s >= 3 ? ` · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : ''; setTimeout(tick, 1000); };
  tick();
});
// Back on a page from the browser's cache: a form sent from it can be sent again.
addEventListener('pageshow', e => { if (e.persisted) document.querySelectorAll('form.busy').forEach(f => { f.classList.remove('busy'); f.querySelector('.busy-msg')?.remove(); }); });
// "Vetto is working" (working() in lib/html.js): the time since the step started counts on the page, once a second.
setInterval(() => document.querySelectorAll('[data-working][data-since]').forEach(w => {
  const t = Date.parse(w.dataset.since), out = w.querySelector('.since');
  if (!out || Number.isNaN(t)) return;
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  out.textContent = ` · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}), 1000);
// The way back on an error page (lib/html.js errorPage).
document.addEventListener('click', e => { if (e.target.closest?.('[data-back]')) history.length > 1 ? history.back() : location.assign('/'); });

// A message being written survives a reload or leaving the page: kept in this tab only, and dropped once it is sent.
// A restored draft counts as typed, so a live update keeps it (public/fx/swap.js).
const draft = el => {
  const key = `draft:${el.dataset.draft}`;
  try { if (!el.value && sessionStorage.getItem(key)) { el.value = sessionStorage.getItem(key); window.VettoSwap?.touch(el); } } catch { /* storage blocked */ }
  el.addEventListener('input', () => { try { sessionStorage.setItem(key, el.value); } catch { /* storage blocked */ } });
  el.form?.addEventListener('submit', () => { try { sessionStorage.removeItem(key); } catch { /* storage blocked */ } });
};
document.querySelectorAll('textarea[data-draft]').forEach(draft);
onAdded('textarea[data-draft]', draft);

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
  // The slides are read on each step: a live update (public/fx/swap.js) can add one while the page is open.
  const viewer = d => {
    const track = d.querySelector('.sv-track');
    const figs = { get length() { return track.children.length; }, at: i => track.children[i] };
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
      d.querySelector('.sv-dl').href = figs.at(i)?.dataset.dl || '';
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
  };
  document.querySelectorAll('dialog.slideview').forEach(viewer);
  onAdded('dialog.slideview', viewer);
}

// The look picker (lookBar in lib/html.js): a click on a chip, or its key, applies a text look. The choice goes in the
// background and the page the server answers with is merged in place (public/fx/swap.js): the preview changes, the
// rest stays where it is. A message says the new look and can undo it (Undo, or Cmd/Ctrl+Z while it
// shows). Keys never fire while typing in a field, with Cmd, Ctrl or Alt held, or with a menu or a pop-up open.
// Several bars on a page: the keys go to the bar in focus, or to the bar of the data-look-scope in focus, else to the
// last one used. A burst of keys sends only the last look; the next choice waits for the one being sent.
{
  const bars = [...document.querySelectorAll('form[data-look-bar]')];
  if (bars.length && window.VettoSwap) {
    const chipsOf = bar => [...bar.querySelectorAll('.look-chip')];
    const chipOf = (bar, id) => chipsOf(bar).find(c => c.value === id);
    const press = (bar, id) => chipsOf(bar).forEach(c => c.setAttribute('aria-pressed', String(c.value === id)));
    const state = new Map(bars.map(b => [b, { server: b.dataset.current, want: b.dataset.current, busy: false, again: false, timer: 0, wake: null }]));
    const shown = el => el.getClientRects().length > 0;

    // Which bar the keys go to. With more than one, the others' keys fade (data-keys, style.css).
    let last = bars.find(shown) || bars[0];
    const barIn = el => el?.closest?.('form[data-look-bar]') || el?.closest?.('[data-look-scope]')?.querySelector('form[data-look-bar]') || null;
    const mark = bar => { last = bar; if (bars.length > 1) bars.forEach(b => { b.dataset.keys = b === bar ? 'on' : 'off'; }); };
    mark(last);
    const follow = e => { const b = barIn(e.target); if (b) mark(b); };
    document.addEventListener('focusin', follow);
    document.addEventListener('pointerdown', follow);
    const keyBar = () => {
      const b = barIn(document.activeElement) || last;
      return b && shown(b) ? b : bars.find(shown) || null;
    };

    // A chip out of view in a phone's sideways row scrolls into it, without moving the page.
    const reveal = (bar, chip) => {
      const row = bar.querySelector('.look-row');
      if (!row || row.scrollWidth <= row.clientWidth) return;
      const r = row.getBoundingClientRect(), c = chip.getBoundingClientRect();
      if (c.left < r.left + 8 || c.right > r.right - 32) row.scrollLeft += c.left - r.left - (r.width - c.width) / 2;
    };

    // The message: one for the page, at the bottom. It stays 5 s, or while the pointer or the focus is on it.
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const toast = document.createElement('div');
    toast.className = 'look-toast toast';
    toast.hidden = true;
    toast.setAttribute('role', 'status');
    toast.innerHTML = `<span class="t"></span><button type="button" hidden>Undo<kbd>${mac ? '⌘Z' : 'Ctrl Z'}</kbd></button>`;
    if (window.VettoToast) VettoToast.put(toast); else document.body.append(toast);
    const line = toast.querySelector('.t'), undoBtn = toast.querySelector('button');
    let hideTimer = 0, undo = null, held = false;
    const hide = () => { toast.hidden = true; undo = null; undoBtn.hidden = true; };
    const later = ms => { clearTimeout(hideTimer); if (!held) hideTimer = setTimeout(hide, ms); };
    const say = (text, { note = '', back = null, stay = false, bad = false } = {}) => {
      line.textContent = text;
      if (note) { const g = document.createElement('span'); g.className = 'g'; g.textContent = ` · ${note}`; line.append(g); }
      toast.classList.toggle('bad', bad);
      undo = back;
      undoBtn.hidden = !back;
      toast.hidden = false;
      if (stay) clearTimeout(hideTimer); else later(bad ? 8000 : 5000);
    };
    undoBtn.addEventListener('click', () => undo?.());
    toast.addEventListener('pointerenter', () => { held = true; clearTimeout(hideTimer); });
    toast.addEventListener('pointerleave', () => { held = false; later(2500); });
    toast.addEventListener('focusin', () => { held = true; clearTimeout(hideTimer); });
    toast.addEventListener('focusout', () => { held = false; later(2500); });
    const named = (bar, id) => {
      const c = chipOf(bar, id);
      const where = bar.dataset.target === 'piece' ? '' : bar.querySelector('.look-head span')?.textContent || '';
      return { text: `Look: ${c?.dataset.label || id}`, note: [c?.dataset.group, where].filter(Boolean).join(' · ') };
    };

    // The preview: the server's answer is merged into the page (public/fx/swap.js), so what shows is what was saved.
    // The elements marked data-look-preview are dimmed while a new look is on its way.
    const VS = window.VettoSwap;
    const previews = () => [...document.querySelectorAll('[data-look-preview]')];
    let following = null;
    const setBusy = on => previews().forEach(p => (on ? p.setAttribute('aria-busy', 'true') : p.removeAttribute('aria-busy')));
    // After each merge: the bars follow the server (another tab may have changed a look), unless a choice is on its
    // way; then the chip the person pressed stays pressed, and a preview being rendered stays dimmed.
    document.addEventListener('vetto:swapped', ({ detail: { doc } }) => {
      if (following) setBusy(true);
      bars.forEach(b => {
        const s = state.get(b);
        if (s.busy) b.setAttribute('aria-busy', 'true');
        if (s.busy || s.want !== s.server) { press(b, s.want); return; }
        const f = [...doc.querySelectorAll('form[data-look-bar]')].find(x => x.dataset.target === b.dataset.target && x.getAttribute('action') === b.getAttribute('action'));
        if (f?.dataset.current && f.dataset.current !== s.server) { s.server = s.want = b.dataset.current = f.dataset.current; press(b, s.server); }
      });
    });
    const refresh = async (res, bar) => {
      const s = state.get(bar);
      const at = new URL(res.url || bar.action, location.href);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      doc.querySelectorAll('main .flash.ok').forEach(f => f.remove()); // the look's own message says it, with Undo
      if (at.pathname !== location.pathname || !VS.apply(doc)) {
        const fresh = await VS.page();
        if (!VS.apply(fresh.doc)) { location.reload(); return; }
      }
      // A look that needs a new render: the page says it is working and swap.js follows it. The message says so until
      // the preview is ready, or until another look is chosen.
      if (!VS.live.working || s.again) return;
      following = bar;
      setBusy(true);
      say(named(bar, s.server).text, { note: 'updating the preview…', stay: true });
      await new Promise(done => {
        const end = () => { document.removeEventListener('vetto:live', on); clearTimeout(cap); s.wake = null; done(); };
        const on = e => { if (!e.detail.working) end(); };
        const cap = setTimeout(end, 5 * 60 * 1000);
        s.wake = end;
        document.addEventListener('vetto:live', on);
      });
      following = null;
    };

    const send = async bar => {
      const s = state.get(bar);
      if (s.busy) { s.again = true; s.wake?.(); return; }
      if (s.want === s.server) return;
      const id = s.want, prev = s.server;
      s.busy = true;
      bar.setAttribute('aria-busy', 'true');
      setBusy(true);
      try {
        const res = await fetch(bar.action, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'text/html' },
          body: new URLSearchParams({ look: id, target: bar.dataset.target }) });
        const url = new URL(res.url || bar.action, location.href);
        if (url.pathname === '/login') { location.href = url.href; return; } // signed out meanwhile
        const err = url.searchParams.get('err');
        if (!res.ok || err) throw new Error(err || 'The look was not saved. Try again.');
        s.server = bar.dataset.current = id;
        await refresh(res, bar);
        const { text, note } = named(bar, id);
        if (!s.again) say(text, { note, back: prev && chipOf(bar, prev) ? () => choose(bar, prev, 0) : null });
      } catch (e) {
        s.want = s.server;
        press(bar, s.server);
        say(e instanceof TypeError ? 'No connection: the look was not saved.' : e.message, { bad: true });
      } finally {
        s.busy = false;
        bar.removeAttribute('aria-busy');
        setBusy(false);
        if (s.again) { s.again = false; send(bar); }
      }
    };
    // The chip answers at once; the send waits a moment after a key, so a run of keys sends only the last look.
    const choose = (bar, id, wait) => {
      const s = state.get(bar), chip = chipOf(bar, id);
      if (!s || !chip) return;
      press(bar, id);
      // When the focus is in this bar, it follows the choice, so one chip is ringed, not two.
      if (bar.contains(document.activeElement) && document.activeElement !== chip) chip.focus({ preventScroll: true });
      reveal(bar, chip);
      s.want = id;
      mark(bar);
      clearTimeout(s.timer);
      s.timer = setTimeout(() => send(bar), wait);
    };

    bars.forEach(bar => {
      const chips = chipsOf(bar);
      // One tab stop per bar, on the chosen chip; ← → Home End move along the chips, Enter or Space applies.
      const rove = chip => chips.forEach(c => { c.tabIndex = c === chip ? 0 : -1; });
      const on = chips.find(c => c.getAttribute('aria-pressed') === 'true');
      rove(on || chips[0]);
      if (on) reveal(bar, on);
      // A sideways row fades at an edge only while there are more chips past it.
      const row = bar.querySelector('.look-row');
      const ends = () => {
        const max = row.scrollWidth - row.clientWidth;
        row.dataset.more = [row.scrollLeft > 4 && 'left', row.scrollLeft < max - 4 && 'right'].filter(Boolean).join(' ');
      };
      if (row) { ends(); row.addEventListener('scroll', ends, { passive: true }); addEventListener('resize', ends); }
      bar.addEventListener('focusin', e => { if (chips.includes(e.target)) rove(e.target); });
      bar.querySelector('[role="toolbar"]')?.addEventListener('keydown', e => {
        const i = chips.indexOf(document.activeElement);
        const to = i < 0 ? undefined : { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: chips.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        const c = chips[Math.max(0, Math.min(chips.length - 1, to))];
        c.focus({ preventScroll: true });
        reveal(bar, c);
        c.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
      bar.addEventListener('submit', e => {
        const chip = e.submitter?.closest?.('.look-chip');
        if (!chip) return;
        e.preventDefault();
        choose(bar, chip.value, 0);
      });
    });

    const typing = el => Boolean(el?.closest?.('textarea, select, [contenteditable]:not([contenteditable="false"])')
      || (el?.matches?.('input') && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/.test(el.type)));
    document.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.isComposing || typing(e.target)) return;
      if (document.querySelector('dialog[open], .sheet.open, details.acct[open], details.nav-more[open], .dd.open')) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (undo && !toast.hidden) { e.preventDefault(); undo(); }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.key.length !== 1) return;
      const bar = keyBar();
      const chip = bar?.querySelector(`.look-chip[data-key="${CSS.escape(e.key.toLowerCase())}"]`);
      if (!chip) return;
      e.preventDefault();
      const k = chip.querySelector('kbd');
      k?.classList.add('on');
      setTimeout(() => k?.classList.remove('on'), 160);
      choose(bar, chip.value, 250);
    });
  }
}

// A chat that asks one thing at a time ("Put a character in", routes/characters-view.js): a turn with data-wait="file",
// "who" or both stays hidden until a file is chosen or a character is picked, then comes in. Without this script every
// turn shows at once and the form works the same. data-fill="<field id>" on a button puts its words in that field.
{
  const form = document.querySelector('form:has([data-wait])');
  if (form) {
    const file = form.querySelector('input[type=file]');
    const met = { file: () => !file || file.files.length > 0, who: () => Boolean(form.querySelector('[name=character]:checked, input[type=hidden][name=character]')) };
    const turns = [...form.querySelectorAll('[data-wait]')];
    const update = first => {
      let shown = null;
      turns.forEach(t => {
        const ok = t.dataset.wait.split(/\s+/).every(w => !met[w] || met[w]());
        if (ok && t.hidden && !first) { t.classList.add('new'); shown ||= t; }
        t.hidden = !ok;
      });
      if (!shown) return;
      shown.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      form.querySelector('.composer-turn:not([hidden]) textarea')?.focus({ preventScroll: true });
    };
    form.addEventListener('change', () => update(false));
    update(true);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-fill]');
    const field = b && document.getElementById(b.dataset.fill);
    if (!field) return;
    field.value = b.textContent.trim();
    field.focus();
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
