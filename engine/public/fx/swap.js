// swap.js: live pages without a reload (PLAN-DESIGN, D0). Vetto's own code, no library.
// Source: written for Vetto in Oct 2026, after the look picker's preview swap (#81, public/app.js). Version 1.
// The idea is the one of idiomorph (github.com/bigskysoftware/idiomorph, BSD-2): change the page in place, node by node,
// instead of replacing it. It is written from scratch, smaller and tuned to this app's server-rendered pages.
//
// What it does
// - A page with work in progress says so with <meta name="vetto-refresh" content="seconds"> (page() in lib/html.js).
//   Instead of reloading it, this fetches the same address in the background every few seconds and updates <main> in
//   place: only what changed is touched. The scroll position, the focus, what is being typed, the folds someone opened,
//   a video that plays and a pop-up that is open all stay. It stops by itself once the page no longer says it is working.
// - A form with data-swap (and any form in a look picker's place) is sent in the background. If the server answers with this same page, the answer is merged
//   in the same way (its ?ok= message shows as usual); if it answers with another page, that page opens.
// - Without JavaScript nothing changes: the page reloads itself (<noscript> refresh) and forms post as before.
//
// What pages can mark
// - data-keep: never updated by a swap (an editor, a player that must not move).
// - data-fx: made by the page's own scripts, not by the server: left where it is.
// What the page's scripts can use (window.VettoSwap)
// - prepare(fn): fn(root) gets each fetched page before it is merged, to shape it like the scripts shaped the page
//   (a wrapper, a class), so nothing flickers. It also runs once on the page itself.
// - added(fn): fn(elements) gets the elements a swap added, to bind them.
// - apply(doc): merge a page (a Document) into this one. page(url): fetch and parse one. touch(el): keep a field as typed.
// - Events on document: 'vetto:swapped' { doc, added } after each merge; 'vetto:live' { working } when work starts or ends.
(() => {
  if (!window.fetch || !window.DOMParser || window.VettoSwap) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const parse = text => new DOMParser().parseFromString(text, 'text/html');
  const preparers = [], binders = [];

  // ------------------------------------------------------------ what the person is doing: kept through every swap
  // A form someone typed in, ticked or picked in stays as it is until it is sent; so does a field outside a form.
  const touched = new WeakSet();
  const ownerOf = el => el.form || el.closest?.('form') || el;
  const touch = el => { if (el) touched.add(ownerOf(el)); };
  const onEdit = e => { if (e.target?.matches?.('input, textarea, select, [contenteditable]')) touch(e.target); };
  document.addEventListener('input', onEdit, true);
  document.addEventListener('change', onEdit, true);
  document.addEventListener('submit', e => touched.delete(e.target), true);

  // ------------------------------------------------------------ the merge
  const isFx = n => n?.nodeType === 1 && n.hasAttribute('data-fx');
  const skipFx = n => { while (n && isFx(n)) n = n.nextSibling; return n; };
  const sticky = n => n.nodeType === 1 && n.matches('.flash'); // a message stays until it leaves by itself
  // The id attribute, not the property: a form with a field named "id" answers form.id with that field.
  const idOf = n => (n.nodeType === 1 && n.getAttribute('id')) || '';
  const sameKind = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName
    && (a.nodeType !== 1 || (idOf(a) === idOf(b) && (a.tagName !== 'INPUT' || a.type === b.type)));
  // Attributes and classes the page's scripts set and the server never sends: kept when the server's copy has none.
  const OWN_ATTRS = new Set(['tabindex', 'data-more', 'data-keys', 'data-dir', 'style', 'title']);
  const OWN_CLASSES = new Set(['in', 'flow', 'dirty', 'opening', 'busy', 'need', 'drag', 'out-yes', 'out-no']);
  const abs = u => { try { return u ? new URL(u, location.href).href : ''; } catch { return u; } };
  const srcOf = el => abs(el.getAttribute('src') || el.querySelector('source[src]')?.getAttribute('src'));

  const keep = (old, next) => {
    if (old.hasAttribute('data-keep') || old.matches('dialog[open], [data-kinetic]')) return true;
    if (touched.has(old)) return true; // a form (or a lone field) with the person's edits
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(old.tagName) && old === document.activeElement) return true;
    if (old.isContentEditable && old.contains(document.activeElement)) return true;
    // The same video (or sound) keeps playing where it is; a new file replaces it.
    if (/^(VIDEO|AUDIO)$/.test(old.tagName)) return srcOf(old) === srcOf(next);
    return false;
  };

  function attrs(old, next) {
    const details = old.tagName === 'DETAILS'; // open or closed is the person's choice
    for (const { name, value } of [...next.attributes]) {
      if (name === 'class' || (details && name === 'open')) continue;
      if (old.getAttribute(name) !== value) old.setAttribute(name, value);
    }
    for (const { name } of [...old.attributes]) {
      if (name === 'class' || next.hasAttribute(name) || (details && name === 'open')) continue;
      if (OWN_ATTRS.has(name) || name.startsWith('data-fx')) continue;
      old.removeAttribute(name);
    }
    const want = [...next.classList];
    old.classList.forEach(c => { if (OWN_CLASSES.has(c) && !want.includes(c)) want.push(c); });
    const cls = want.join(' ');
    if ([...old.classList].join(' ') !== cls) { if (cls) old.setAttribute('class', cls); else old.removeAttribute('class'); }
  }

  function field(old, next) {
    if (old.tagName === 'TEXTAREA') {
      if (old.defaultValue !== next.defaultValue) old.defaultValue = next.defaultValue;
      if (old.value !== next.defaultValue) old.value = next.defaultValue;
    } else if (/^(checkbox|radio)$/.test(old.type)) old.checked = next.hasAttribute('checked');
    else if (old.type !== 'file') { const v = next.getAttribute('value') ?? ''; if (old.value !== v) old.value = v; }
  }

  const move = (parent, node, before) => {
    if (parent.moveBefore) { try { parent.moveBefore(node, before); return; } catch { /* not movable: insert */ } }
    parent.insertBefore(node, before);
  };
  const childById = (parent, id) => { for (const c of parent.children) if (idOf(c) === id) return c; return null; };

  // A row of a list (a save, a piece, a slide) is known by its first link, or else its first named value: when one goes
  // away or comes in, the others are matched to themselves, not shifted into their neighbour's place.
  const ROW = /^(TR|LI|ARTICLE|FIGURE|DETAILS)$/;
  const keyOf = el => {
    if (el.nodeType !== 1 || !(ROW.test(el.tagName) || el.classList.contains('card'))) return '';
    const k = el.getAttribute('data-key');
    if (k) return k;
    const a = el.querySelector('a[href]');
    if (a) return a.getAttribute('href');
    const i = el.querySelector('input[name][value]:not([type="hidden"])');
    return i ? `${i.getAttribute('name')}=${i.getAttribute('value')}` : '';
  };
  const ahead = (cur, test) => {
    for (let s = skipFx(cur.nextSibling), i = 0; s && i < 12; s = skipFx(s.nextSibling), i++) if (test(s)) return s;
    return null;
  };

  function children(from, to, added) {
    // What the new list still has: a row or an element with an id that is gone is taken out at once, so the ones after
    // it stay where they are.
    const ids = new Set(), keys = new Set();
    for (const c of to.children) { if (idOf(c)) ids.add(idOf(c)); else if (keyOf(c)) keys.add(keyOf(c)); }
    const gone = n => n.nodeType === 1 && !sticky(n) && (idOf(n) ? !ids.has(idOf(n)) : Boolean(keyOf(n)) && !keys.has(keyOf(n)));
    let cur = skipFx(from.firstChild);
    for (let next = to.firstChild; next; next = next.nextSibling) {
      if (isFx(next)) continue;
      // A gone element goes; so does the blank line next to it, when an element is due here (the new list's own blank
      // lines come in with it).
      while (cur && (gone(cur) || (next.nodeType === 1 && cur.nodeType === 3 && !cur.nodeValue.trim()))) {
        const after = skipFx(cur.nextSibling); cur.remove(); cur = after;
      }
      let match = null;
      if (idOf(next)) match = childById(from, idOf(next));
      else if (cur && sameKind(cur, next)) {
        const kn = keyOf(next), kc = kn && keyOf(cur);
        match = !kn || !kc || kn === kc ? cur : ahead(cur, s => sameKind(s, next) && keyOf(s) === kn);
      } else if (cur && next.nodeType === 1) {
        // Something went away before this one: look a little ahead for the same element.
        const kn = keyOf(next);
        match = ahead(cur, s => sameKind(s, next) && (kn ? keyOf(s) === kn : s.isEqualNode(next)));
      }
      if (match) {
        if (match === cur) cur = skipFx(cur.nextSibling);
        else move(from, match, cur);
        morph(match, next, added);
      } else {
        const node = document.importNode(next, true);
        from.insertBefore(node, cur);
        if (node.nodeType === 1) added.push(node);
      }
    }
    while (cur) { const after = skipFx(cur.nextSibling); if (!sticky(cur)) cur.remove(); cur = after; }
  }

  function morph(old, next, added) {
    if (old.nodeType !== 1) { if (old.nodeValue !== next.nodeValue) old.nodeValue = next.nodeValue; return; }
    if (keep(old, next)) return;
    attrs(old, next);
    if (old.tagName === 'TEXTAREA' || old.tagName === 'INPUT') { field(old, next); return; }
    if (old.tagName === 'TEMPLATE') return;
    children(old, next, added);
    if (old.tagName === 'SELECT') {
      const opts = [...next.options];
      if (old.multiple) [...old.options].forEach((o, i) => { o.selected = Boolean(opts[i]?.hasAttribute('selected')); });
      else { const i = opts.findIndex(o => o.hasAttribute('selected')); if (old.selectedIndex !== Math.max(0, i)) old.selectedIndex = Math.max(0, i); }
    }
  }

  // Safari has no scroll anchoring: keep the line at the top of the screen where it was when something above it grows.
  const anchored = CSS.supports?.('overflow-anchor', 'auto');
  const anchor = () => {
    if (anchored || scrollY < 1) return null;
    const el = document.elementFromPoint(innerWidth / 2, 96);
    return el && document.querySelector('main')?.contains(el) ? { el, top: el.getBoundingClientRect().top } : null;
  };
  const restore = a => {
    if (!a?.el.isConnected) return;
    const d = a.el.getBoundingClientRect().top - a.top;
    if (Math.abs(d) > 1) scrollBy({ top: d, behavior: 'instant' });
  };

  const metaOf = d => d.querySelector('head meta[name="vetto-refresh"]');
  function syncMeta(doc) {
    const now = metaOf(document), next = metaOf(doc);
    if (next && now) { if (now.content !== next.content) now.content = next.content; }
    else if (next) document.head.append(document.importNode(next, true));
    else if (now) now.remove();
  }

  const runAll = (list, arg) => list.forEach(fn => { try { fn(arg); } catch (e) { console.error(e); } });

  // Merge a fetched page into this one. Returns false when the page has no <main> to merge (then nothing changed).
  function apply(doc, { live = true } = {}) {
    const main = document.querySelector('main'), fresh = doc.querySelector('main');
    if (!main || !fresh) return false;
    runAll(preparers, fresh);
    // A new message replaces the one showing; without one, the one showing stays until it leaves by itself.
    const flash = fresh.querySelector('.flash');
    if (flash) document.querySelectorAll('main .flash, .toast-tray .flash').forEach(f => f.remove());
    const a = anchor(), added = [];
    attrs(main, fresh);
    children(main, fresh, added);
    restore(a);
    if (doc.title && document.title !== doc.title) document.title = doc.title;
    syncMeta(doc);
    if (!reduce.matches) added.forEach(el => { if (!sticky(el)) el.classList.add('swap-in'); });
    if (flash?.classList.contains('bad')) main.querySelector('.flash.bad')?.scrollIntoView({ block: 'nearest' });
    runAll(binders, added);
    document.dispatchEvent(new CustomEvent('vetto:swapped', { detail: { doc, added } }));
    if (live) state.update();
    return true;
  }

  const page = async (url = location.href) => {
    const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'text/html', 'X-Vetto-Swap': '1' } });
    return { res, url: new URL(res.url || url, location.href), doc: parse(await res.text()) };
  };

  // ------------------------------------------------------------ the note at the bottom while Vetto works
  const note = document.createElement('div');
  note.className = 'live-note toast';
  note.setAttribute('role', 'status');
  note.hidden = true;
  note.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="t"></span><button type="button" class="link" hidden>Reload</button>';
  const noteText = note.querySelector('.t'), noteBtn = note.querySelector('button');
  noteBtn.addEventListener('click', () => location.reload());
  let noteTimer = 0;
  const say = (text, { tone = 'work', reload = false, hideIn = 0 } = {}) => {
    if (!note.isConnected) { if (window.VettoToast) VettoToast.put(note); else document.body.append(note); }
    clearTimeout(noteTimer);
    noteText.textContent = text;
    note.dataset.tone = tone;
    noteBtn.hidden = !reload;
    note.hidden = false;
    note.classList.remove('leave');
    if (hideIn) noteTimer = setTimeout(() => { note.classList.add('leave'); noteTimer = setTimeout(() => { note.hidden = true; }, 300); }, hideIn);
  };

  // ------------------------------------------------------------ the live loop
  const state = (() => {
    let working = false, timer = 0, fails = 0, waiting = false, busy = false;
    const secs = () => Math.max(2, Number(metaOf(document)?.content) || 5);
    const emit = () => document.dispatchEvent(new CustomEvent('vetto:live', { detail: { working } }));
    const schedule = ms => { clearTimeout(timer); if (working) timer = setTimeout(tick, ms ?? secs() * 1000); };
    // A selection in the page would be lost if its words were replaced: wait for it to end.
    const selecting = () => { const s = getSelection?.(); return s && s.type === 'Range' && document.querySelector('main')?.contains(s.anchorNode); };
    async function tick() {
      if (!working || busy) return;
      if (document.hidden) { waiting = true; return; } // a tab in the background asks again when it is looked at
      if (selecting()) { schedule(1500); return; }
      busy = true;
      try {
        const { res, url, doc } = await page();
        if (url.pathname !== location.pathname || !res.ok) {
          working = false; emit();
          say(url.pathname === '/login' ? 'You were signed out.' : 'This page changed.', { tone: 'stop', reload: true });
          return;
        }
        fails = 0;
        if (!apply(doc)) { location.reload(); return; }
      } catch {
        fails++;
        if (fails > 1) say('Can’t reach Vetto. Trying again…', { tone: 'stop' });
        schedule(Math.min(30, secs() * 2 ** fails) * 1000);
      } finally { busy = false; }
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && waiting) { waiting = false; tick(); } });
    // The note names the step the page shows ("Vetto is working", working() in lib/html.js), when it shows one.
    const busyLine = () => {
      const step = document.querySelector('main [data-working][data-step]')?.dataset.step;
      return step ? `Vetto is working · ${step}` : 'Vetto is working. This page updates by itself.';
    };
    function update() {
      const on = Boolean(metaOf(document));
      if (on && !working) { working = true; fails = 0; say(busyLine()); emit(); }
      else if (!on && working) {
        working = false; clearTimeout(timer);
        // A file rendered again keeps its address, so a video that is not playing loads it again (one that plays, or
        // was paused part way, is left alone).
        document.querySelectorAll('main video, main audio').forEach(m => { if (m.paused && (m.currentTime === 0 || m.ended) && !m.closest('[data-keep]')) m.load(); });
        say('Done. The page is up to date.', { tone: 'done', hideIn: 2600 });
        emit();
      }
      else if (on && fails === 0 && (note.dataset.tone !== 'work' || noteText.textContent !== busyLine())) say(busyLine());
      if (working) schedule();
    }
    return { update, get working() { return working; }, now: () => { schedule(0); } };
  })();

  // ------------------------------------------------------------ forms sent in the background (data-swap)
  // Also every form in a look picker's place (data-look-picker, routes/productions.js): a look's background, a slide's look.
  const SWAP_FORMS = 'form[data-swap], [data-look-picker] form';
  const sending = new WeakSet();
  document.addEventListener('submit', async e => {
    const form = e.target;
    if (e.defaultPrevented || !form.matches?.(SWAP_FORMS) || (form.getAttribute('method') || '').toLowerCase() !== 'post') return;
    // Attributes, not properties: a field named "target" or "action" hides the form's own (the look forms have one).
    const by = e.submitter;
    const target = by?.getAttribute('formtarget') || form.getAttribute('target');
    if (target && target !== '_self') return;
    const action = new URL(by?.getAttribute('formaction') || form.getAttribute('action') || location.href, location.href).href;
    e.preventDefault();
    if (sending.has(form)) return; // never sent twice
    let data;
    try { data = new FormData(form, by); } catch { data = new FormData(form); if (by?.name) data.append(by.name, by.value); }
    const multipart = (form.getAttribute('enctype') || '').includes('multipart');
    sending.add(form);
    form.setAttribute('aria-busy', 'true');
    try {
      const res = await fetch(action, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'text/html', 'X-Vetto-Swap': '1' },
        body: multipart ? data : new URLSearchParams(data) });
      const url = new URL(res.url || action, location.href);
      const htmlPage = /text\/html/.test(res.headers.get('content-type') || '');
      if (url.pathname !== location.pathname || !htmlPage) { location.assign(url.href); return; } // another page: open it
      if (!apply(parse(await res.text()))) location.assign(url.href);
    } catch {
      say('Can’t reach Vetto. Nothing changed: try again.', { tone: 'stop', hideIn: 6000 });
    } finally {
      sending.delete(form);
      form.removeAttribute('aria-busy');
      form.classList.remove('busy');
      form.querySelectorAll('.busy-msg').forEach(m => m.remove());
    }
  });

  window.VettoSwap = {
    apply, page, touch, live: state,
    prepare(fn) { preparers.push(fn); try { fn(document.body); } catch (e) { console.error(e); } },
    added(fn) { binders.push(fn); },
    // Each element in `roots` (and inside them) that matches `sel`.
    each(roots, sel, fn) { for (const r of roots) { if (r.matches?.(sel)) fn(r); r.querySelectorAll?.(sel).forEach(fn); } },
  };

  const start = () => state.update();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
