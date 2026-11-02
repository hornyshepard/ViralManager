// The batch board (routes/board.js): what JavaScript adds. Without it, each card and each line of the calendar has its
// own Save, and everything still works. With it:
// - a card's fields save on their own: the field that changed is sent alone (words after a short pause, a choice at
//   once) and the batch comes back, so the letter, the types and tactics, the posted day, the Radar save, the files and
//   the account's type mix show what Vetto kept. The word next to the title says where it is: Saving…, Saved, or Not saved (and why);
// - "+ New angle…" and "+ New tactic…" open a field for the name; Enter adds it, Esc goes back;
// - a file uploads as soon as it is picked; an account picked in "Copy to…" gets the copy. Both send the whole card in
//   the background and the page updates in place (public/fx/swap.js), like the card's other buttons;
// - a line of Status is a small card: its day and its status save the same way, and Late or Today follows;
// - a line of the calendar saves when it changes, and the week updates in place.
(() => {
  if (!window.fetch || window.VettoBoard) return;
  window.VettoBoard = true;
  document.documentElement.classList.add('bd-auto');

  const sync = () => document.querySelector('[data-sync]');
  const say = (tone, text) => {
    const el = sync();
    if (!el) return;
    el.hidden = false;
    el.className = `pill bd-sync${tone ? ` ${tone}` : ''}`;
    el.textContent = text;
  };
  const isCard = f => Boolean(f?.matches?.('form[data-board]'));
  const isUrl = s => /^https?:\/\/\S+$/i.test(String(s || '').trim());
  // The fields a card saves on its own; Copy to…, a file and the buttons go with the whole card.
  const saves = el => isCard(el?.form) && el.name && el.type !== 'file' && !/^(copy_to)$/.test(el.name) && !el.matches('button');

  // ------------------------------------------------------------ saving a card's fields
  const queue = new Map(); // form → { fields: Map(name → value), timer, chain }
  let failed = '';
  const busy = () => [...queue.values()].some(q => q.fields.size || q.sending);
  function later(form, name, value, now = false) {
    const q = queue.get(form) || { fields: new Map(), timer: 0, chain: Promise.resolve(), sending: 0 };
    queue.set(form, q);
    q.fields.set(name, value);
    clearTimeout(q.timer);
    say('', 'Saving…');
    q.timer = setTimeout(() => send(form), now ? 0 : 700);
  }
  function send(form) {
    const q = queue.get(form);
    if (!q || !q.fields.size) return q?.chain;
    clearTimeout(q.timer);
    const body = new URLSearchParams([...q.fields]);
    q.fields = new Map();
    q.sending++;
    // one request at a time per card, in the order typed
    q.chain = q.chain.then(async () => {
      try {
        const res = await fetch(form.getAttribute('action'), { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { Accept: 'application/json' }, body });
        const data = await res.json().catch(() => ({ ok: false, error: res.redirected ? 'You were signed out. Reload the page.' : '' }));
        if (!res.ok || !data.ok) throw new Error(data.error || '');
        failed = '';
        apply(form, data);
      } catch (e) {
        failed = e?.message && !/fetch|network|load failed/i.test(e.message) ? `Not saved: ${e.message}` : 'Not saved. Check the connection and edit again';
        say('bad', failed);
      } finally {
        q.sending--;
        if (!failed && !busy()) say('ok', 'Saved');
      }
    });
    return q.chain;
  }
  const flushAll = () => queue.forEach((q, form) => { if (q.fields.size) send(form); });
  addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });

  // ------------------------------------------------------------ the batch that came back
  const before = select => select.querySelector('option[value="__new"]');
  function ensure(select, value, group = null) {
    if (!value || [...select.options].some(o => o.value === value)) return;
    const o = new Option(value, value);
    const g = group ? [...select.querySelectorAll('optgroup')].find(x => x.label === group) : null;
    if (g) g.append(o); else select.insertBefore(o, before(select));
  }
  // New angles and tactics are for every card.
  function lists(data) {
    document.querySelectorAll('form[data-board] select[name="angle"]').forEach(s => (data.angles || []).forEach(a => ensure(s, a)));
    document.querySelectorAll('form[data-board] select[name$="_tactic"]').forEach(s => Object.entries(data.tactics || {}).forEach(([lv, ts]) => ts.forEach(t => ensure(s, t, lv))));
  }
  const codes = (form, letter) => form.querySelectorAll('[data-code]').forEach(c => { c.textContent = `${String(letter || '').toUpperCase() || '?'}${c.dataset.code}`; });
  function dim(form) {
    const who = document.querySelector('[data-board-root]')?.dataset.who;
    if (!who) return;
    form.querySelectorAll('.bd-unit').forEach(u => u.classList.toggle('dim', u.querySelector('select[name$="_owner"]')?.value !== who));
  }
  function apply(form, data) {
    const active = document.activeElement;
    const waiting = queue.get(form)?.fields;
    lists(data);
    for (const [name, value] of Object.entries(data.values || {})) {
      if (waiting?.has(name)) continue;
      form.querySelectorAll(`[name="${CSS.escape(name)}"]`).forEach(el => {
        if (el === active) return;
        if (el.type === 'radio') el.checked = el.value === value;
        else { if (el.tagName === 'SELECT') ensure(el, value); if (el.value !== value) el.value = value; }
      });
    }
    codes(form, data.values?.letter);
    const feel = form.querySelector('[data-feel]');
    if (feel && data.feel) feel.textContent = data.feel;
    const hint = form.querySelector('[data-caption-hint]');
    if (hint && data.captionHint !== undefined && hint.textContent !== data.captionHint) hint.textContent = data.captionHint;
    for (const [slot, markup] of Object.entries(data.live || {})) {
      const box = form.querySelector(`[data-live="${CSS.escape(slot)}"]`);
      if (box && !box.contains(active) && box.innerHTML !== markup) box.innerHTML = markup;
    }
    // the type mix of the account, when its counts changed
    const mix = document.querySelector('[data-mix]');
    if (mix && data.mix && !mix.contains(active)) {
      const t = document.createElement('template');
      t.innerHTML = data.mix;
      const next = t.content.firstElementChild;
      if (next && next.dataset.mix !== mix.dataset.mix) mix.replaceWith(next);
    }
    form.querySelectorAll('.bd-new.open input').forEach(i => { if (i !== active) { i.value = ''; i.closest('.bd-new').classList.remove('open'); } });
    dim(form);
  }

  // ------------------------------------------------------------ "+ New angle…", "+ New tactic…"
  const boxOf = el => el.closest('.bd-angle, .bd-tactic')?.querySelector('.bd-new');
  const selectOf = el => el.closest('.bd-angle, .bd-tactic')?.querySelector('select');
  document.addEventListener('focusin', e => { if (e.target.matches?.('form[data-board] select')) e.target.dataset.prev = e.target.value; });
  function open(select) {
    const box = boxOf(select);
    if (!box) return;
    box.classList.add('open');
    box.querySelector('input')?.focus();
  }
  function close(input, { keep = false } = {}) {
    const select = selectOf(input);
    input.closest('.bd-new')?.classList.remove('open');
    input.value = '';
    if (select && !keep) { select.value = select.dataset.prev ?? ''; select.focus(); }
  }
  function add(input) {
    const name = input.value.trim();
    const select = selectOf(input);
    if (!name || !select) return close(input);
    later(input.form, select.name, '__new');
    later(input.form, input.name, name, true);
    ensure(select, name, select.name === 'angle' ? null : input.form.querySelector('input[name="level"]:checked')?.value);
    select.value = name;
    select.dataset.prev = name;
    close(input, { keep: true });
    select.focus();
  }

  // ------------------------------------------------------------ what the person does
  document.addEventListener('input', e => {
    const el = e.target;
    if (!isCard(el.form)) return;
    if (el.name === 'letter') codes(el.form, el.value.replace(/[^a-z0-9]/gi, '').slice(0, 2));
    if (el.closest('.bd-link')) {
      const a = el.closest('.bd-link').querySelector('[data-open]');
      if (a) { a.hidden = !isUrl(el.value); if (isUrl(el.value)) a.href = el.value.trim(); }
    }
    if (el.closest('.bd-new') || !saves(el)) return;
    if (el.matches('textarea, input[type="text"], input:not([type])')) later(el.form, el.name, el.value);
  });
  document.addEventListener('change', e => {
    const el = e.target;
    const form = el.form;
    if (form?.matches?.('form[data-autosubmit]')) { if (el.tagName === 'SELECT') form.requestSubmit(); return; }
    if (!isCard(form)) return;
    if (el.type === 'file') {
      if (!el.files?.length) return;
      queue.get(form) && clearTimeout(queue.get(form).timer);
      say('', `Uploading ${el.files[0].name}…`);
      form.requestSubmit(form.querySelector('.bd-default'));
      return;
    }
    if (el.name === 'copy_to') { if (el.value) form.querySelector('[data-copy]')?.click(); return; }
    if (el.tagName === 'SELECT' && el.value === '__new') { open(el); return; }
    if (el.closest('.bd-new')) { if (el.value.trim()) add(el); return; }
    if (!saves(el)) return;
    if (el.type === 'radio' && !el.checked) return;
    later(form, el.name, el.value, true);
    dim(form);
  });
  document.addEventListener('keydown', e => {
    const el = e.target;
    if (!isCard(el.form) || !el.matches('input')) return;
    if (el.closest('.bd-new')) {
      if (e.key === 'Enter') { e.preventDefault(); add(el); }
      if (e.key === 'Escape') { e.preventDefault(); close(el); }
      return;
    }
    // Enter saves the field, and never sends the card
    if (e.key === 'Enter' && saves(el) && el.type !== 'file') { e.preventDefault(); later(el.form, el.name, el.value, true); }
  });
  // A card sent whole (a button, an upload) carries every field: nothing is left waiting for it.
  document.addEventListener('submit', e => {
    const q = queue.get(e.target);
    if (q) { clearTimeout(q.timer); q.fields.clear(); }
  }, true);
  document.addEventListener('vetto:swapped', () => { if (!busy() && !failed && sync() && !sync().hidden) say('ok', 'Saved'); });

  // ------------------------------------------------------------ the calendar: the number of videos, after a pause
  const timers = new WeakMap();
  document.addEventListener('input', e => {
    const el = e.target;
    const form = el.form;
    if (!form?.matches?.('form[data-autosubmit]') || el.name !== 'videos') return;
    clearTimeout(timers.get(form));
    timers.set(form, setTimeout(() => form.requestSubmit(), 600));
  });

  // ------------------------------------------------------------ removing a video asks once (Undo still brings it back)
  document.addEventListener('click', e => {
    const b = e.target.closest?.('button[data-confirm]');
    if (b && !window.confirm(b.dataset.confirm)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // ------------------------------------------------------------ a new batch: its subject is next
  const fresh = location.hash.startsWith('#b-') ? document.getElementById(location.hash.slice(1)) : null;
  const subject = fresh?.querySelector('input[name="subject"]');
  if (subject && !subject.value) subject.focus();
})();
