// Posting (routes/posting.js): what the queue and the posts do with JavaScript. Without it everything still works: a
// row's action is a link to the row (#piece-…), which opens what is under it (CSS :target); menus are native pop-ups;
// the bar for several pieces sits under the queue.
// - A row's action opens, or closes, what is under it: the caption to copy, the files, the draft and the link field.
// - On a phone, "Share to TikTok" hands the video to the phone's share sheet (Web Share), with the caption copied, so it
//   opens in TikTok; then the field for the post's link opens. Nothing is posted from here: the person posts in the app.
// - Pop-up menus sit next to their button on a laptop, and at the thumb on a phone (posting.css).
// - Tick pieces: the bar for several at once shows how many, and what fits them. On a phone, ticks show after "Select".
(() => {
  const touch = matchMedia('(pointer: coarse)');
  const rowOf = id => document.getElementById(String(id).startsWith('post-') ? id : `piece-${id}`);

  // ------------------------------------------------------------ what opens under a row
  function setOpen(row, open) {
    if (!row) return;
    row.classList.toggle('open', open);
    row.classList.toggle('closed', !open);
    row.querySelectorAll('[aria-controls]').forEach(b => b.setAttribute('aria-expanded', String(open)));
  }
  function openKit(id, focusId) {
    const row = rowOf(id);
    if (!row) return;
    setOpen(row, true);
    const target = focusId && document.getElementById(focusId);
    const field = target?.matches?.('input, textarea, select, button') ? target : target?.querySelector('input:not([type=hidden]), button');
    (field || row).scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (field) field.focus({ preventScroll: true });
  }
  // A row reached by its address (after a send, an error, or a link here) is open.
  const hashRow = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  if (hashRow?.classList.contains('q-row')) setOpen(hashRow, true);

  // ------------------------------------------------------------ Share: the phone's share sheet, with the file
  const files = new Map(), ready = new Map();
  const fileFor = a => {
    const id = a.dataset.piece;
    if (!files.has(id)) {
      files.set(id, fetch(a.dataset.file, { credentials: 'same-origin' })
        .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
        .then(b => { const f = new File([b], a.dataset.name || `feedme-${id}.mp4`, { type: a.dataset.type || b.type }); ready.set(id, f); return f; })
        .catch(e => { files.delete(id); throw e; }));
    }
    return files.get(id);
  };
  const canShareFiles = () => touch.matches && typeof navigator.canShare === 'function' && typeof navigator.share === 'function';
  const captionOf = id => document.querySelector(`textarea[data-caption="${id}"]`)?.value || '';
  // The file starts loading as the finger touches the button, so the share sheet can open on the tap itself.
  document.addEventListener('pointerdown', e => {
    const a = e.target.closest?.('[data-act="share"][data-file]');
    if (a && canShareFiles()) fileFor(a).catch(() => {});
  }, { passive: true });

  function share(a) {
    const id = a.dataset.piece;
    const caption = captionOf(id);
    if (caption) navigator.clipboard?.writeText(caption).catch(() => {});
    const f = ready.get(id);
    if (f) {
      if (!navigator.canShare({ files: [f] })) return openKit(id);
      navigator.share({ files: [f] }).then(() => openKit(id, `link-${id}`)).catch(err => { if (err?.name !== 'AbortError') openKit(id); });
      return;
    }
    // Not loaded yet: say so, and let the next tap share (a share sheet needs a fresh tap).
    const label = a.dataset.label || a.textContent;
    a.dataset.label = label;
    a.textContent = 'Preparing…';
    a.setAttribute('aria-busy', 'true');
    fileFor(a).then(() => { a.textContent = caption ? 'Share now · caption copied' : 'Share now'; })
      .catch(() => { a.textContent = label; openKit(id); })
      .finally(() => a.removeAttribute('aria-busy'));
  }

  document.addEventListener('click', e => {
    const a = e.target.closest?.('[data-act]');
    if (a) {
      const kind = a.dataset.act;
      const row = a.closest('.q-row') || rowOf(a.dataset.piece);
      if (kind === 'share' && a.dataset.file && canShareFiles()) { e.preventDefault(); share(a); return; }
      e.preventDefault();
      if (kind === 'download' && a.dataset.download) {
        const dl = Object.assign(document.createElement('a'), { href: a.dataset.download });
        dl.setAttribute('download', '');
        document.body.append(dl); dl.click(); dl.remove();
        openKit(a.dataset.piece);
        return;
      }
      const id = a.dataset.piece || row?.id;
      const open = !(row || rowOf(id))?.classList.contains('open');
      setOpen(row || rowOf(id), open);
      if (open) {
        const k = row || rowOf(id);
        const focus = kind === 'paste' ? `link-${a.dataset.piece}` : kind === 'open' ? k?.querySelector('.q-kit input:not([type=hidden])')?.id : null;
        openKit(k.id.replace(/^piece-/, ''), focus);
      }
      return;
    }
    const m = e.target.closest?.('[data-open]');
    if (m) {
      e.preventDefault();
      m.closest('[popover]')?.hidePopover?.();
      openKit(m.dataset.open, m.dataset.focus);
    }
  });

  // ------------------------------------------------------------ pop-ups next to the button that opened them
  let invoker = null;
  document.addEventListener('click', e => { const b = e.target.closest?.('[popovertarget]'); if (b) invoker = b; }, true);
  document.querySelectorAll('.q-menu, .q-tip').forEach(pop => pop.addEventListener('toggle', e => {
    if (e.newState !== 'open' || !invoker || matchMedia('(max-width: 720px)').matches && pop.classList.contains('q-menu')) return;
    const r = invoker.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8));
    const below = r.bottom + 6;
    pop.style.left = `${pop.classList.contains('q-tip') ? Math.max(8, Math.min(r.left - 8, innerWidth - w - 8)) : left}px`;
    pop.style.top = `${below + h > innerHeight - 8 && r.top - 6 - h > 8 ? r.top - 6 - h : below}px`;
  }));
  // A scroll moves the page under an open pop-up: close it rather than leave it floating.
  addEventListener('scroll', () => document.querySelectorAll('.q-menu:popover-open, .q-tip:popover-open').forEach(p => { if (!matchMedia('(max-width: 720px)').matches) p.hidePopover(); }), { passive: true });

  // ------------------------------------------------------------ several pieces at once
  const bar = document.getElementById('bulk');
  const queue = document.getElementById('queue');
  if (bar) {
    const boxes = () => [...document.querySelectorAll('input[name="ids"][form="bulk"]')];
    const count = bar.querySelector('.bulk-n');
    const update = () => {
      const on = boxes().filter(b => b.checked);
      bar.classList.toggle('on', on.length > 0);
      bar.classList.toggle('ai', on.some(b => { const r = b.closest('.q-row'); return r?.dataset.ai && r?.dataset.video; }));
      count.textContent = `${on.length} ${on.length === 1 ? 'piece' : 'pieces'} selected`;
      on.forEach(b => b.closest('.q-row')?.classList.add('picked'));
      boxes().filter(b => !b.checked).forEach(b => b.closest('.q-row')?.classList.remove('picked'));
    };
    document.addEventListener('change', e => { if (e.target.matches?.('input[name="ids"][form="bulk"]')) update(); });
    bar.querySelector('[data-clear]')?.addEventListener('click', () => { boxes().forEach(b => { b.checked = false; }); update(); setSelecting(false); });
    // "Send to TikTok drafts" asks first, in a dialog with the AI label tick when AI-made videos are among them.
    bar.addEventListener('click', e => {
      const ask = e.target.closest?.('[data-ask]');
      const dlg = ask && document.getElementById(ask.dataset.ask);
      if (dlg?.showModal) {
        e.preventDefault();
        const on = boxes().filter(b => b.checked).map(b => b.closest('.q-row'));
        const videos = on.filter(r => r?.dataset.video);
        dlg.querySelector('[data-ask-n]').textContent = videos.length
          ? `${videos.length} ${videos.length === 1 ? 'video' : 'videos'}: ${videos.map(r => `#${r.dataset.piece}`).join(', ')}.${on.length > videos.length ? ` ${on.length - videos.length} of the selected stay: posted by hand, not a video, or in the drafts already.` : ''}`
          : 'None of the selected can go to the drafts: they are posted by hand, not videos, or in the drafts already.';
        dlg.querySelector('.bulk-ai').hidden = !videos.some(r => r.dataset.ai);
        dlg.querySelector('.q-send').disabled = !videos.length;
        dlg.showModal();
      }
      if (e.target.closest?.('[data-close]')) e.target.closest('dialog')?.close();
    });
    const sel = document.querySelector('[data-select]');
    const setSelecting = on => { queue?.classList.toggle('selecting', on); sel?.setAttribute('aria-pressed', String(on)); if (sel) sel.textContent = on ? 'Done' : 'Select'; };
    sel?.addEventListener('click', () => {
      const on = !queue.classList.contains('selecting');
      if (!on) { boxes().forEach(b => { b.checked = false; }); update(); }
      setSelecting(on);
    });
    update();
  }
})();
